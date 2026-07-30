use std::collections::BTreeMap;

use license_protocol::{
    constant_time_tagged_key_eq, decode_padded_base64, derive_key_id, parse_signed, verify_ed25519,
    AttestationLevel, KeyProtection, LaKeyStatus, LicensePayload, MinimumCapabilities,
    PolicyPayload, RollbackProtection, SecurityCapabilities, Virtualization, MAX_LICENSE_BYTES,
    MAX_POLICY_BYTES,
};
use semver::Version;

use crate::{ArtifactVerifier, CoreError, CoreErrorCode, VerifiedLicense, VerifiedPolicy};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PinnedReleaseKey {
    pub key_id: String,
    pub public_key: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerificationConfig {
    pub product_id: String,
    pub current_client_version: String,
    pub effective_now_utc: String,
    pub device_id: String,
    pub binding_public_key: Vec<u8>,
    pub pinned_release_keys: Vec<PinnedReleaseKey>,
}

#[derive(Debug, Clone)]
pub struct OfflineVerifier {
    product_id: String,
    current_client_version: Version,
    effective_now_utc: String,
    device_id: String,
    binding_public_key: Vec<u8>,
    release_keys: BTreeMap<String, Vec<u8>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RevisionMode {
    Recovery,
    Check { accepted_revision: u64 },
    RenewalImport { accepted_revision: u64 },
}

impl OfflineVerifier {
    pub fn new(config: VerificationConfig) -> Result<Self, CoreError> {
        license_protocol::validate_product_id(&config.product_id).map_err(protocol_as_tamper)?;
        license_protocol::validate_timestamp(&config.effective_now_utc)
            .map_err(protocol_as_tamper)?;
        license_protocol::validate_hex(&config.device_id, 32).map_err(protocol_as_tamper)?;
        license_protocol::validate_tagged_public_key(&license_protocol::encode_padded_base64(
            &config.binding_public_key,
        ))
        .map_err(protocol_as_tamper)?;
        let current_client_version =
            Version::parse(&config.current_client_version).map_err(|error| {
                CoreError::new(
                    CoreErrorCode::UpdateRequired,
                    format!("invalid compiled client version: {error}"),
                )
            })?;

        let mut release_keys = BTreeMap::new();
        for key in config.pinned_release_keys {
            if key.public_key.len() != 32 {
                return Err(CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "pinned release key must be raw Ed25519 32 bytes",
                ));
            }
            let mut tagged = vec![0x01];
            tagged.extend_from_slice(&key.public_key);
            let derived = derive_key_id(&tagged).map_err(protocol_as_tamper)?;
            if derived != key.key_id {
                return Err(CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "pinned release key_id mismatch",
                ));
            }
            if release_keys.insert(key.key_id, key.public_key).is_some() {
                return Err(CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "duplicate pinned release key_id",
                ));
            }
        }
        if release_keys.is_empty() {
            return Err(CoreError::new(
                CoreErrorCode::RevokedOrUntrusted,
                "at least one pinned release key is required",
            ));
        }

        Ok(Self {
            product_id: config.product_id,
            current_client_version,
            effective_now_utc: config.effective_now_utc,
            device_id: config.device_id,
            binding_public_key: config.binding_public_key,
            release_keys,
        })
    }

    pub fn verify_policy_artifact(&self, bytes: &[u8]) -> Result<VerifiedPolicy, CoreError> {
        let parsed =
            parse_signed::<PolicyPayload>(bytes, MAX_POLICY_BYTES).map_err(protocol_as_core)?;
        if parsed.payload.product_id != self.product_id {
            return Err(CoreError::new(
                CoreErrorCode::WrongProduct,
                "Policy Bundle product_id mismatch",
            ));
        }
        self.require_client_version(&parsed.payload.minimum_client_version)?;
        let release_key = self
            .release_keys
            .get(&parsed.payload.release_key_id)
            .ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "Policy Bundle release key is not pinned/delegated",
                )
            })?;
        verify_ed25519(release_key, &parsed.canonical_payload, &parsed.signature).map_err(
            |_| {
                CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "Policy Bundle signature verification failed",
                )
            },
        )?;
        Ok(VerifiedPolicy {
            policy_sequence: parsed.payload.policy_sequence,
            payload: Some(parsed.payload),
        })
    }

    pub fn verify_license_for_runtime(
        &self,
        bytes: &[u8],
        policy: &VerifiedPolicy,
        observed_capabilities: &SecurityCapabilities,
        revision_mode: RevisionMode,
    ) -> Result<VerifiedLicense, CoreError> {
        let verified = self.verify_license_recovery(bytes, policy)?;
        let payload = verified.payload.as_ref().ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "verified license payload is unavailable",
            )
        })?;
        let policy_payload = policy.payload.as_ref().ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "verified policy payload is unavailable",
            )
        })?;

        // §4.2 steps 3, 6 and 7. These are policy- and time-dependent
        // judgements, so they belong to the check and never to candidate
        // selection: a newly revoked license must still be *recoverable* in
        // order to be reported as revoked.
        let trust_entry = policy_payload
            .la_trust_store
            .iter()
            .find(|entry| entry.key_id == payload.key_id)
            .ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "license signing key is unknown",
                )
            })?;
        match trust_entry.status {
            LaKeyStatus::Revoked => {
                return Err(CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "license signing key is revoked",
                ));
            }
            LaKeyStatus::Deprecated
                if trust_entry
                    .accept_until
                    .as_ref()
                    .is_none_or(|until| self.effective_now_utc > *until) =>
            {
                return Err(CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "deprecated license signing key is past accept_until",
                ));
            }
            LaKeyStatus::Active | LaKeyStatus::Standby | LaKeyStatus::Deprecated => {}
        }
        self.require_client_version(&policy_payload.minimum_client_version)?;
        if let Some(version) = &payload.minimum_client_version {
            self.require_client_version(version)?;
        }
        if policy_payload
            .revoked_licenses
            .binary_search(&payload.license_id)
            .is_ok()
        {
            return Err(CoreError::new(
                CoreErrorCode::Revoked,
                "license_id is revoked by installed policy",
            ));
        }
        if payload.license_epoch < policy_payload.min_license_epoch {
            return Err(CoreError::new(
                CoreErrorCode::LicenseReissueRequired,
                "license epoch is below installed minimum",
            ));
        }

        match revision_mode {
            RevisionMode::Recovery => {}
            RevisionMode::Check { accepted_revision } => {
                if payload.license_revision < accepted_revision {
                    return Err(CoreError::new(
                        CoreErrorCode::LicenseRollbackDetected,
                        "license revision is below accepted high-water mark",
                    ));
                }
                if payload.license_revision > accepted_revision {
                    return Err(CoreError::new(
                        CoreErrorCode::ArtifactStateMismatch,
                        "newer license revision requires transactional import",
                    ));
                }
            }
            RevisionMode::RenewalImport { accepted_revision } => {
                if payload.license_revision <= accepted_revision {
                    return Err(CoreError::new(
                        CoreErrorCode::LicenseRollbackDetected,
                        "renewal revision must be strictly greater than accepted revision",
                    ));
                }
            }
        }

        if self.effective_now_utc < payload.valid_from {
            return Err(CoreError::new(
                CoreErrorCode::NotYetValid,
                "license is not yet valid",
            ));
        }
        if self.effective_now_utc > payload.valid_until {
            return Err(CoreError::new(CoreErrorCode::Expired, "license is expired"));
        }
        if !capabilities_satisfy(&payload.features.min_capabilities, observed_capabilities) {
            return Err(CoreError::new(
                CoreErrorCode::CapabilityMismatch,
                "observed capabilities do not satisfy license minimums",
            ));
        }
        Ok(verified)
    }

    /// Signature, schema and immutable identity bindings only.
    ///
    /// §4.4.2 requires exactly this much to *select* a consistent candidate
    /// set. Policy- and time-dependent judgements — key status, revocation,
    /// epoch, client version, validity, capabilities — are the check's job. A
    /// license that a newer Policy Bundle revokes must still be recoverable,
    /// otherwise installing that bundle would strand the device in
    /// `ARTIFACT_STATE_MISMATCH` instead of reporting `REVOKED`.
    fn verify_license_recovery(
        &self,
        bytes: &[u8],
        policy: &VerifiedPolicy,
    ) -> Result<VerifiedLicense, CoreError> {
        let policy_payload = policy.payload.as_ref().ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "verified policy payload is unavailable",
            )
        })?;
        let parsed =
            parse_signed::<LicensePayload>(bytes, MAX_LICENSE_BYTES).map_err(protocol_as_core)?;
        let license = &parsed.payload;
        let trust_entry = policy_payload
            .la_trust_store
            .iter()
            .find(|entry| entry.key_id == license.key_id)
            .ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "license signing key is unknown",
                )
            })?;

        let la_public =
            decode_padded_base64(&trust_entry.public_key).map_err(protocol_as_tamper)?;
        verify_ed25519(&la_public, &parsed.canonical_payload, &parsed.signature).map_err(|_| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "license signature verification failed",
            )
        })?;
        if license.product_id != self.product_id {
            return Err(CoreError::new(
                CoreErrorCode::WrongProduct,
                "license product_id mismatch",
            ));
        }
        if license.device_id != self.device_id {
            return Err(CoreError::new(
                CoreErrorCode::DeviceMismatch,
                "device identity binding mismatch",
            ));
        }
        let binding =
            decode_padded_base64(&license.device_public_key.0).map_err(protocol_as_tamper)?;
        if !constant_time_tagged_key_eq(&binding, &self.binding_public_key) {
            return Err(CoreError::new(
                CoreErrorCode::DeviceMismatch,
                "license binding public key mismatch",
            ));
        }

        Ok(VerifiedLicense {
            license_id: license.license_id.clone(),
            license_revision: license.license_revision,
            license_epoch: license.license_epoch,
            payload: Some(parsed.payload),
        })
    }

    fn require_client_version(&self, minimum: &str) -> Result<(), CoreError> {
        let minimum = Version::parse(minimum).map_err(|error| {
            CoreError::new(
                CoreErrorCode::UpdateRequired,
                format!("invalid minimum client version: {error}"),
            )
        })?;
        if self.current_client_version < minimum {
            return Err(CoreError::new(
                CoreErrorCode::UpdateRequired,
                "client version is below required minimum",
            ));
        }
        Ok(())
    }
}

impl ArtifactVerifier for OfflineVerifier {
    fn verify_policy(&self, bytes: &[u8]) -> Result<VerifiedPolicy, CoreError> {
        self.verify_policy_artifact(bytes)
    }

    fn verify_license(
        &self,
        bytes: &[u8],
        policy: &VerifiedPolicy,
    ) -> Result<VerifiedLicense, CoreError> {
        self.verify_license_recovery(bytes, policy)
    }
}

pub fn capabilities_satisfy(
    required: &MinimumCapabilities,
    observed: &SecurityCapabilities,
) -> bool {
    protection_rank(observed.key_protection) >= protection_rank(required.key_protection)
        && rollback_rank(observed.rollback_protection)
            >= rollback_rank(required.rollback_protection)
        && attestation_rank(observed.attestation) >= attestation_rank(required.attestation)
        && required.virtualization.is_none_or(|minimum| {
            virtualization_rank(observed.virtualization) >= virtualization_rank(minimum)
        })
}

fn protection_rank(value: KeyProtection) -> u8 {
    match value {
        KeyProtection::SoftwareOnly => 0,
        KeyProtection::OsProtected => 1,
        KeyProtection::HardwareBacked => 2,
    }
}

fn rollback_rank(value: RollbackProtection) -> u8 {
    match value {
        RollbackProtection::None => 0,
        RollbackProtection::ProtectedSoftwareCounter => 1,
        RollbackProtection::HardwareCounter => 2,
    }
}

fn attestation_rank(value: AttestationLevel) -> u8 {
    match value {
        AttestationLevel::None => 0,
        AttestationLevel::LocalUnverified => 1,
        AttestationLevel::VerifiedHardware => 2,
    }
}

fn virtualization_rank(value: Virtualization) -> u8 {
    match value {
        Virtualization::Unknown => 0,
        Virtualization::Virtual => 1,
        Virtualization::Physical => 2,
    }
}

fn protocol_as_core(error: license_protocol::ProtocolError) -> CoreError {
    use license_protocol::ProtocolErrorCode;
    let code = match error.code {
        ProtocolErrorCode::UpdateRequired => CoreErrorCode::UpdateRequired,
        _ => CoreErrorCode::TamperDetected,
    };
    CoreError::new(code, error.detail)
}

fn protocol_as_tamper(error: license_protocol::ProtocolError) -> CoreError {
    CoreError::new(CoreErrorCode::TamperDetected, error.detail)
}
