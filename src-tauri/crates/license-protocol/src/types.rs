use std::collections::{BTreeMap, BTreeSet};

use base64::prelude::{Engine as _, BASE64_STANDARD};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use time::format_description::well_known::Rfc3339;
use time::OffsetDateTime;

use crate::validation::validate_modules;
use crate::{
    decode_padded_base64, derive_device_id, derive_key_id, validate_hex, validate_module_id,
    validate_product_id, validate_semver, validate_tagged_public_key, validate_timestamp,
    validate_uuid_v4, ProtocolError, ProtocolErrorCode, Validate, LICENSE_VERSION,
    MANIFEST_VERSION, POLICY_VERSION, REQUEST_VERSION, STATE_SCHEMA_VERSION,
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct TaggedPublicKey(pub String);

impl Validate for TaggedPublicKey {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_tagged_public_key(&self.0)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyProtection {
    HardwareBacked,
    OsProtected,
    SoftwareOnly,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RollbackProtection {
    HardwareCounter,
    ProtectedSoftwareCounter,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AttestationLevel {
    VerifiedHardware,
    LocalUnverified,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Virtualization {
    Physical,
    Virtual,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyAlgorithm {
    P256,
    Ed25519,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SecurityCapabilities {
    pub key_protection: KeyProtection,
    pub rollback_protection: RollbackProtection,
    pub attestation: AttestationLevel,
    pub virtualization: Virtualization,
    pub key_algorithm: KeyAlgorithm,
    pub attestation_crl_as_of: Option<String>,
}

impl Validate for SecurityCapabilities {
    fn validate(&self) -> Result<(), ProtocolError> {
        if matches!(self.attestation, AttestationLevel::None)
            && self.attestation_crl_as_of.is_some()
        {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "attestation_crl_as_of cannot accompany attestation=none",
            ));
        }
        if let Some(timestamp) = &self.attestation_crl_as_of {
            validate_timestamp(timestamp)?;
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MinimumCapabilities {
    pub key_protection: KeyProtection,
    pub rollback_protection: RollbackProtection,
    pub attestation: AttestationLevel,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub virtualization: Option<Virtualization>,
}

impl Validate for MinimumCapabilities {
    fn validate(&self) -> Result<(), ProtocolError> {
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LicenseFeatures {
    pub max_users: u32,
    pub modules: Vec<String>,
    pub min_capabilities: MinimumCapabilities,
}

impl Validate for LicenseFeatures {
    fn validate(&self) -> Result<(), ProtocolError> {
        if !(1..=100_000).contains(&self.max_users) {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "max_users must be in 1..=100000",
            ));
        }
        validate_modules(&self.modules)?;
        self.min_capabilities.validate()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LicensePayload {
    pub license_version: u16,
    pub key_id: String,
    pub license_id: String,
    pub license_revision: u64,
    pub issued_at: String,
    pub product_id: String,
    pub device_id: String,
    pub device_public_key: TaggedPublicKey,
    pub valid_from: String,
    pub valid_until: String,
    pub features: LicenseFeatures,
    pub license_epoch: u32,
    pub minimum_client_version: Option<String>,
}

impl Validate for LicensePayload {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_version(self.license_version, LICENSE_VERSION, "license_version")?;
        validate_hex(&self.key_id, 16)?;
        validate_uuid_v4(&self.license_id)?;
        if self.license_revision == 0 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "license_revision must be at least 1",
            ));
        }
        validate_timestamp(&self.issued_at)?;
        validate_product_id(&self.product_id)?;
        validate_hex(&self.device_id, 32)?;
        self.device_public_key.validate()?;
        validate_timestamp(&self.valid_from)?;
        validate_timestamp(&self.valid_until)?;
        let issued = parse_timestamp(&self.issued_at)?;
        let valid_from = parse_timestamp(&self.valid_from)?;
        let valid_until = parse_timestamp(&self.valid_until)?;
        if valid_from > valid_until || issued > valid_until {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "license timestamps are inconsistent",
            ));
        }
        self.features.validate()?;
        if let Some(version) = &self.minimum_client_version {
            validate_semver(version)?;
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum LicenseState {
    Initialized,
    Normal,
    ClockAnomaly,
    CapabilityWarning,
    Expired,
    UpdateRequired,
    LicenseReissueRequired,
    Revoked,
    Locked,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum PendingAnomaly {
    ClockBackward {
        first_observed_effective_time: String,
        observed_wall_time: String,
        expected_effective_time: String,
    },
    Capability {
        first_observed_effective_time: String,
        evidence_sha256: String,
    },
}

impl Validate for PendingAnomaly {
    fn validate(&self) -> Result<(), ProtocolError> {
        match self {
            Self::ClockBackward {
                first_observed_effective_time,
                observed_wall_time,
                expected_effective_time,
            } => {
                validate_timestamp(first_observed_effective_time)?;
                validate_timestamp(observed_wall_time)?;
                validate_timestamp(expected_effective_time)
            }
            Self::Capability {
                first_observed_effective_time,
                evidence_sha256,
            } => {
                validate_timestamp(first_observed_effective_time)?;
                validate_hex(evidence_sha256, 32)
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StatePayload {
    pub schema_version: u16,
    pub activation_id: String,
    pub device_id: String,
    pub state_key_id: String,
    pub license_id: String,
    pub license_revision: u64,
    pub license_epoch: u32,
    pub license_sha256: String,
    pub policy_sequence: u64,
    pub policy_sha256: String,
    pub counter_id: String,
    pub state_counter: u64,
    pub license_state: LicenseState,
    pub pending_anomaly: Option<PendingAnomaly>,
    pub boot_id: String,
    pub last_effective_time: String,
    pub last_monotonic: u64,
}

impl Validate for StatePayload {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_version(self.schema_version, STATE_SCHEMA_VERSION, "schema_version")?;
        validate_uuid_v4(&self.activation_id)?;
        validate_hex(&self.device_id, 32)?;
        validate_hex(&self.state_key_id, 16)?;
        validate_uuid_v4(&self.license_id)?;
        if self.license_revision == 0 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "state license_revision must be at least 1",
            ));
        }
        validate_hex(&self.license_sha256, 32)?;
        validate_hex(&self.policy_sha256, 32)?;
        validate_bounded_identifier(&self.counter_id, "counter_id")?;
        validate_bounded_identifier(&self.boot_id, "boot_id")?;
        validate_timestamp(&self.last_effective_time)?;
        if let Some(anomaly) = &self.pending_anomaly {
            anomaly.validate()?;
        }
        match (&self.license_state, &self.pending_anomaly) {
            (LicenseState::ClockAnomaly, Some(PendingAnomaly::ClockBackward { .. }))
            | (LicenseState::CapabilityWarning, Some(PendingAnomaly::Capability { .. }))
            | (LicenseState::Normal, None)
            | (LicenseState::Initialized, None)
            | (LicenseState::Expired, None)
            | (LicenseState::UpdateRequired, None)
            | (LicenseState::LicenseReissueRequired, None)
            | (LicenseState::Revoked, None)
            | (LicenseState::Locked, _)
            | (LicenseState::ClockAnomaly, None)
            | (LicenseState::CapabilityWarning, None) => Ok(()),
            _ => Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "pending_anomaly kind conflicts with license_state",
            )),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LaKeyStatus {
    Active,
    Standby,
    Deprecated,
    Revoked,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LaTrustStoreEntry {
    pub key_id: String,
    pub public_key: String,
    pub status: LaKeyStatus,
    pub since: String,
    pub accept_until: Option<String>,
}

impl Validate for LaTrustStoreEntry {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_hex(&self.key_id, 16)?;
        let public_key = decode_padded_base64(&self.public_key)?;
        if public_key.len() != 32 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidTaggedPublicKey,
                "LA Ed25519 public key must be 32 bytes",
            ));
        }
        let mut tagged = Vec::with_capacity(33);
        tagged.push(0x01);
        tagged.extend_from_slice(&public_key);
        let derived = derive_key_id(&tagged)?;
        if derived != self.key_id {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "LA key_id does not match the full public key",
            ));
        }
        validate_timestamp(&self.since)?;
        if let Some(timestamp) = &self.accept_until {
            validate_timestamp(timestamp)?;
        }
        if matches!(self.status, LaKeyStatus::Deprecated) && self.accept_until.is_none() {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "deprecated key requires accept_until",
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReleaseUpdateKey {
    pub key_id: String,
    pub public_key: String,
    pub valid_from: String,
    pub valid_until: String,
    pub product_id: String,
    pub max_policy_sequence: u64,
    pub recovery_root_delegation: String,
}

impl Validate for ReleaseUpdateKey {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_hex(&self.key_id, 16)?;
        let public_key = decode_padded_base64(&self.public_key)?;
        if public_key.len() != 32 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidTaggedPublicKey,
                "release Ed25519 public key must be 32 bytes",
            ));
        }
        let mut tagged = vec![0x01];
        tagged.extend_from_slice(&public_key);
        if derive_key_id(&tagged)? != self.key_id {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "release key_id does not match public key",
            ));
        }
        validate_timestamp(&self.valid_from)?;
        validate_timestamp(&self.valid_until)?;
        if parse_timestamp(&self.valid_from)? > parse_timestamp(&self.valid_until)? {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "release key validity interval is inverted",
            ));
        }
        validate_product_id(&self.product_id)?;
        let delegation = decode_padded_base64(&self.recovery_root_delegation)?;
        if delegation.len() != 64 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSignature,
                "Recovery Root delegation must be a 64-byte Ed25519 signature",
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PolicyPayload {
    pub policy_version: u16,
    pub policy_sequence: u64,
    pub product_id: String,
    pub la_trust_store: Vec<LaTrustStoreEntry>,
    pub release_update_keys: Vec<ReleaseUpdateKey>,
    pub revoked_licenses: Vec<String>,
    pub min_license_epoch: u32,
    pub minimum_client_version: String,
    pub android_attestation_roots: Vec<String>,
    pub android_crl_snapshot: Option<String>,
    pub android_crl_as_of: Option<String>,
    pub release_key_id: String,
}

impl Validate for PolicyPayload {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_version(self.policy_version, POLICY_VERSION, "policy_version")?;
        validate_product_id(&self.product_id)?;
        if self.la_trust_store.is_empty() {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "la_trust_store must not be empty",
            ));
        }
        let mut key_ids: BTreeMap<&str, &str> = BTreeMap::new();
        for entry in &self.la_trust_store {
            entry.validate()?;
            if let Some(existing_key) =
                key_ids.insert(entry.key_id.as_str(), entry.public_key.as_str())
            {
                if existing_key != entry.public_key {
                    return Err(ProtocolError::new(
                        ProtocolErrorCode::InvalidSchema,
                        "two distinct LA public keys have the same key_id",
                    ));
                }
                return Err(ProtocolError::new(
                    ProtocolErrorCode::InvalidSchema,
                    "duplicate LA trust-store entry",
                ));
            }
        }
        let mut release_ids = BTreeSet::new();
        for entry in &self.release_update_keys {
            entry.validate()?;
            if !release_ids.insert(entry.key_id.as_str()) {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::InvalidSchema,
                    "duplicate release key_id",
                ));
            }
        }
        validate_unique_sorted_uuids(&self.revoked_licenses)?;
        validate_semver(&self.minimum_client_version)?;
        for root in &self.android_attestation_roots {
            if decode_padded_base64(root)?.is_empty() {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::InvalidBase64,
                    "Android attestation root must not be empty",
                ));
            }
        }
        match (&self.android_crl_snapshot, &self.android_crl_as_of) {
            (Some(snapshot), Some(timestamp)) => {
                if decode_padded_base64(snapshot)?.is_empty() {
                    return Err(ProtocolError::new(
                        ProtocolErrorCode::InvalidBase64,
                        "Android CRL snapshot must not be empty",
                    ));
                }
                validate_timestamp(timestamp)?;
            }
            (None, None) => {}
            _ => {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::InvalidSchema,
                    "Android CRL snapshot and crl_as_of must occur together",
                ));
            }
        }
        validate_hex(&self.release_key_id, 16)?;
        if !release_ids.contains(self.release_key_id.as_str()) && self.policy_sequence != 0 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "release_key_id is absent from release_update_keys",
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SignatureAlgorithm {
    P256Sha256Raw,
    Ed25519,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AttestationEnvelope {
    pub format: String,
    pub evidence_base64: String,
}

impl Validate for AttestationEnvelope {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_bounded_identifier(&self.format, "attestation format")?;
        if decode_padded_base64(&self.evidence_base64)?.is_empty() {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidBase64,
                "attestation evidence must not be empty",
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActivationRequestPayload {
    pub request_version: u16,
    pub request_id: String,
    pub activation_id: String,
    pub product_id: String,
    pub device_id: String,
    pub identity_public_key: TaggedPublicKey,
    pub device_public_key: TaggedPublicKey,
    pub state_signing_public_key: TaggedPublicKey,
    pub capabilities: SecurityCapabilities,
    pub attestation: Option<AttestationEnvelope>,
    pub created_at: String,
    pub signature_algorithm: SignatureAlgorithm,
}

impl Validate for ActivationRequestPayload {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_version(self.request_version, REQUEST_VERSION, "request_version")?;
        validate_uuid_v4(&self.request_id)?;
        validate_uuid_v4(&self.activation_id)?;
        validate_product_id(&self.product_id)?;
        validate_hex(&self.device_id, 32)?;
        self.identity_public_key.validate()?;
        self.device_public_key.validate()?;
        self.state_signing_public_key.validate()?;
        let identity_public_key = decode_padded_base64(&self.identity_public_key.0)?;
        let binding_public_key = decode_padded_base64(&self.device_public_key.0)?;
        let state_signing_public_key = decode_padded_base64(&self.state_signing_public_key.0)?;
        if derive_device_id(&identity_public_key)? != self.device_id {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "device_id does not match identity_public_key",
            ));
        }
        if identity_public_key == binding_public_key
            || identity_public_key == state_signing_public_key
            || binding_public_key == state_signing_public_key
        {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "activation public keys must be pairwise distinct",
            ));
        }
        self.capabilities.validate()?;
        let identity_algorithm = tagged_key_algorithm(&self.identity_public_key)?;
        let binding_algorithm = tagged_key_algorithm(&self.device_public_key)?;
        let state_algorithm = tagged_key_algorithm(&self.state_signing_public_key)?;
        if identity_algorithm != binding_algorithm
            || identity_algorithm != state_algorithm
            || identity_algorithm != self.capabilities.key_algorithm
        {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "activation key tags and capabilities.key_algorithm must agree",
            ));
        }
        if let Some(attestation) = &self.attestation {
            attestation.validate()?;
        }
        validate_timestamp(&self.created_at)?;
        validate_signature_algorithm(&self.device_public_key, self.signature_algorithm)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RenewalRequestPayload {
    pub request_version: u16,
    pub request_id: String,
    pub product_id: String,
    pub license_id: String,
    pub current_license_revision: u64,
    pub device_id: String,
    pub device_public_key: TaggedPublicKey,
    pub requested_at: String,
    pub signature_algorithm: SignatureAlgorithm,
}

impl Validate for RenewalRequestPayload {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_version(self.request_version, REQUEST_VERSION, "request_version")?;
        validate_uuid_v4(&self.request_id)?;
        validate_product_id(&self.product_id)?;
        validate_uuid_v4(&self.license_id)?;
        if self.current_license_revision == 0 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "current_license_revision must be at least 1",
            ));
        }
        validate_hex(&self.device_id, 32)?;
        self.device_public_key.validate()?;
        validate_timestamp(&self.requested_at)?;
        validate_signature_algorithm(&self.device_public_key, self.signature_algorithm)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TransferCertificate {
    pub request_version: u16,
    pub request_id: String,
    pub product_id: String,
    pub license_id: String,
    pub license_revision: u64,
    pub old_device_id: String,
    pub old_device_public_key: TaggedPublicKey,
    pub new_activation_request_sha256: String,
    pub declared_deactivated_at: String,
    pub identity_signature: String,
    pub binding_signature: String,
}

impl Validate for TransferCertificate {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_version(self.request_version, REQUEST_VERSION, "request_version")?;
        validate_uuid_v4(&self.request_id)?;
        validate_product_id(&self.product_id)?;
        validate_uuid_v4(&self.license_id)?;
        if self.license_revision == 0 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "license_revision must be at least 1",
            ));
        }
        validate_hex(&self.old_device_id, 32)?;
        self.old_device_public_key.validate()?;
        validate_hex(&self.new_activation_request_sha256, 32)?;
        validate_timestamp(&self.declared_deactivated_at)?;
        for signature in [&self.identity_signature, &self.binding_signature] {
            if decode_padded_base64(signature)?.len() != 64 {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::InvalidSignature,
                    "transfer signatures must decode to 64 bytes",
                ));
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PayloadType {
    PolicyBundle,
    ClientBinary,
    InstallerMetadata,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdatePayloadDescriptor {
    pub name: String,
    pub payload_type: PayloadType,
    pub size: u64,
    pub sha256: String,
}

impl Validate for UpdatePayloadDescriptor {
    fn validate(&self) -> Result<(), ProtocolError> {
        let bytes = self.name.as_bytes();
        let valid_name = !bytes.is_empty()
            && bytes.len() <= 128
            && bytes[0].is_ascii_lowercase_or_digit()
            && bytes
                .iter()
                .all(|item| item.is_ascii_lowercase_or_digit() || b"._-".contains(item))
            && self.name != "."
            && self.name != ".."
            && !self.name.contains(['/', '\\', '\0']);
        if !valid_name {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "update payload name is not a safe ASCII identifier",
            ));
        }
        validate_hex(&self.sha256, 32)
    }
}

trait AsciiByteExt {
    fn is_ascii_lowercase_or_digit(&self) -> bool;
}

impl AsciiByteExt for u8 {
    fn is_ascii_lowercase_or_digit(&self) -> bool {
        self.is_ascii_lowercase() || self.is_ascii_digit()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct UpdateManifestPayload {
    pub manifest_version: u16,
    pub product_id: String,
    pub policy_sequence: u64,
    pub package_id: String,
    pub created_at: String,
    pub target_platforms: Vec<String>,
    pub architectures: Vec<String>,
    pub min_installed_client_version: String,
    pub payloads: Vec<UpdatePayloadDescriptor>,
    pub new_policy_sha256: String,
    pub release_key_id: String,
}

impl Validate for UpdateManifestPayload {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_version(self.manifest_version, MANIFEST_VERSION, "manifest_version")?;
        validate_product_id(&self.product_id)?;
        validate_uuid_v4(&self.package_id)?;
        validate_timestamp(&self.created_at)?;
        validate_unique_ascii_list(&self.target_platforms, "target_platforms")?;
        validate_unique_ascii_list(&self.architectures, "architectures")?;
        validate_semver(&self.min_installed_client_version)?;
        if self.payloads.is_empty() || self.payloads.len() > 128 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "manifest must contain 1..=128 payloads",
            ));
        }
        let mut names = BTreeSet::new();
        let mut total_size = 0_u64;
        for payload in &self.payloads {
            payload.validate()?;
            if !names.insert(payload.name.as_str()) {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::InvalidSchema,
                    "duplicate update payload name",
                ));
            }
            total_size = total_size.checked_add(payload.size).ok_or_else(|| {
                ProtocolError::new(
                    ProtocolErrorCode::InvalidSchema,
                    "update payload total size overflow",
                )
            })?;
        }
        if total_size > 512 * 1024 * 1024 {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InputTooLarge,
                "unpacked update payload exceeds 512 MiB",
            ));
        }
        validate_hex(&self.new_policy_sha256, 32)?;
        validate_hex(&self.release_key_id, 16)
    }
}

fn validate_version(actual: u16, supported: u16, field: &str) -> Result<(), ProtocolError> {
    if actual > supported {
        Err(ProtocolError::new(
            ProtocolErrorCode::UpdateRequired,
            format!("{field} {actual} is newer than supported {supported}"),
        ))
    } else if actual < supported {
        Err(ProtocolError::new(
            ProtocolErrorCode::UnsupportedFormat,
            format!("{field} {actual} is older than supported {supported}"),
        ))
    } else {
        Ok(())
    }
}

fn parse_timestamp(value: &str) -> Result<OffsetDateTime, ProtocolError> {
    OffsetDateTime::parse(value, &Rfc3339).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidTimestamp,
            format!("invalid timestamp: {error}"),
        )
    })
}

fn validate_bounded_identifier(value: &str, field: &str) -> Result<(), ProtocolError> {
    if value.is_empty()
        || value.len() > 256
        || !value.is_ascii()
        || value.bytes().any(|item| item.is_ascii_control())
    {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            format!("{field} must be 1..=256 printable ASCII bytes"),
        ));
    }
    Ok(())
}

fn validate_unique_sorted_uuids(values: &[String]) -> Result<(), ProtocolError> {
    let mut previous: Option<&str> = None;
    for value in values {
        validate_uuid_v4(value)?;
        if previous.is_some_and(|item| item >= value.as_str()) {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                "UUID list must be unique and strictly sorted",
            ));
        }
        previous = Some(value);
    }
    Ok(())
}

fn validate_unique_ascii_list(values: &[String], field: &str) -> Result<(), ProtocolError> {
    if values.is_empty() {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            format!("{field} must not be empty"),
        ));
    }
    let mut previous: Option<&str> = None;
    for value in values {
        validate_module_id(value)?;
        if previous.is_some_and(|item| item >= value.as_str()) {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidSchema,
                format!("{field} must be unique and strictly sorted"),
            ));
        }
        previous = Some(value);
    }
    Ok(())
}

fn validate_signature_algorithm(
    key: &TaggedPublicKey,
    algorithm: SignatureAlgorithm,
) -> Result<(), ProtocolError> {
    let decoded = decode_padded_base64(&key.0)?;
    let matches = matches!(
        (decoded.first(), algorithm),
        (Some(0x01), SignatureAlgorithm::Ed25519) | (Some(0x02), SignatureAlgorithm::P256Sha256Raw)
    );
    if matches {
        Ok(())
    } else {
        Err(ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            "signature_algorithm does not match tagged public key",
        ))
    }
}

fn tagged_key_algorithm(key: &TaggedPublicKey) -> Result<KeyAlgorithm, ProtocolError> {
    let decoded = decode_padded_base64(&key.0)?;
    match decoded.first() {
        Some(0x01) => Ok(KeyAlgorithm::Ed25519),
        Some(0x02) => Ok(KeyAlgorithm::P256),
        _ => Err(ProtocolError::new(
            ProtocolErrorCode::InvalidTaggedPublicKey,
            "unsupported tagged public-key algorithm",
        )),
    }
}

pub fn capability_evidence_sha256(
    required: &MinimumCapabilities,
    observed: &SecurityCapabilities,
) -> Result<String, ProtocolError> {
    #[derive(Serialize)]
    struct Evidence<'a> {
        required: &'a MinimumCapabilities,
        observed: &'a SecurityCapabilities,
    }
    let canonical = crate::canonicalize(&Evidence { required, observed })?;
    Ok(hex::encode(Sha256::digest(canonical)))
}

pub fn tagged_key_from_bytes(bytes: &[u8]) -> TaggedPublicKey {
    TaggedPublicKey(BASE64_STANDARD.encode(bytes))
}
