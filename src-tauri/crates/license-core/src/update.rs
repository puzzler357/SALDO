use std::collections::BTreeSet;

use license_protocol::{
    canonicalize, decode_padded_base64, parse_signed, verify_ed25519, PayloadType, PolicyPayload,
    ReleaseUpdateKey, UpdateManifestPayload, Validate, MAX_POLICY_BYTES, MAX_REQUEST_BYTES,
};
use semver::Version;
use serde::Serialize;

use crate::{sha256_hex, CoreError, CoreErrorCode};

pub const UPDATE_MAGIC: &[u8; 8] = b"LCUPD01\0";
pub const MAX_UPDATE_BYTES: usize = 512 * 1024 * 1024 + MAX_POLICY_BYTES + MAX_REQUEST_BYTES;
const DELEGATION_DOMAIN: &[u8] = b"license-core/update-delegation/v1\0";

#[derive(Debug, Clone)]
pub struct UpdateContext<'a> {
    pub product_id: &'a str,
    pub target_platform: &'a str,
    pub architecture: &'a str,
    pub installed_client_version: &'a str,
    pub effective_now_utc: &'a str,
    pub accepted_policy_sequence: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifiedUpdatePayload {
    pub name: String,
    pub payload_type: PayloadType,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifiedUpdatePackage {
    pub manifest: UpdateManifestPayload,
    pub payloads: Vec<VerifiedUpdatePayload>,
}

#[derive(Debug, Clone)]
pub struct UpdatePkiVerifier {
    recovery_root: [u8; 32],
}

impl UpdatePkiVerifier {
    pub fn new(recovery_root: [u8; 32]) -> Result<Self, CoreError> {
        let mut tagged = Vec::with_capacity(33);
        tagged.push(0x01);
        tagged.extend_from_slice(&recovery_root);
        license_protocol::validate_tagged_public_key(&license_protocol::encode_padded_base64(
            &tagged,
        ))
        .map_err(protocol_error)?;
        Ok(Self { recovery_root })
    }

    pub fn verify_policy(
        &self,
        bytes: &[u8],
        expected_product_id: &str,
        effective_now_utc: &str,
    ) -> Result<PolicyPayload, CoreError> {
        let parsed =
            parse_signed::<PolicyPayload>(bytes, MAX_POLICY_BYTES).map_err(protocol_error)?;
        if parsed.payload.product_id != expected_product_id {
            return Err(CoreError::new(
                CoreErrorCode::WrongProduct,
                "Policy Bundle product_id mismatch",
            ));
        }
        let release = parsed
            .payload
            .release_update_keys
            .iter()
            .find(|entry| entry.key_id == parsed.payload.release_key_id)
            .ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "Policy Bundle signer is not present in release key set",
                )
            })?;
        self.verify_release_authority(
            release,
            expected_product_id,
            parsed.payload.policy_sequence,
            effective_now_utc,
        )?;
        let public_key = decode_padded_base64(&release.public_key).map_err(protocol_error)?;
        verify_ed25519(&public_key, &parsed.canonical_payload, &parsed.signature).map_err(
            |_| {
                CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "Policy Bundle release signature failed",
                )
            },
        )?;

        let mut ids = BTreeSet::new();
        for candidate in &parsed.payload.release_update_keys {
            if !ids.insert(candidate.key_id.as_str()) {
                return Err(CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "duplicate release key",
                ));
            }
            self.verify_delegation(candidate)?;
        }
        Ok(parsed.payload)
    }

    pub fn verify_container(
        &self,
        bytes: &[u8],
        trusted_policy: &PolicyPayload,
        context: UpdateContext<'_>,
    ) -> Result<VerifiedUpdatePackage, CoreError> {
        if bytes.len() > MAX_UPDATE_BYTES {
            return Err(CoreError::new(
                CoreErrorCode::TamperDetected,
                "update package exceeds configured maximum",
            ));
        }
        let mut cursor = Cursor::new(bytes);
        if cursor.take(UPDATE_MAGIC.len())? != UPDATE_MAGIC {
            return Err(CoreError::new(
                CoreErrorCode::TamperDetected,
                "invalid update package magic",
            ));
        }
        let manifest_length = usize::try_from(cursor.u32_be()?).map_err(|_| {
            CoreError::new(CoreErrorCode::TamperDetected, "manifest length overflow")
        })?;
        if manifest_length > MAX_REQUEST_BYTES {
            return Err(CoreError::new(
                CoreErrorCode::TamperDetected,
                "update manifest exceeds 1 MiB",
            ));
        }
        let manifest_bytes = cursor.take(manifest_length)?;
        let parsed = parse_signed::<UpdateManifestPayload>(manifest_bytes, MAX_REQUEST_BYTES)
            .map_err(protocol_error)?;
        let manifest = parsed.payload;
        self.verify_manifest_fields(&manifest, &context)?;
        let release = trusted_policy
            .release_update_keys
            .iter()
            .find(|entry| entry.key_id == manifest.release_key_id)
            .ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::RevokedOrUntrusted,
                    "manifest release key is not trusted by installed policy",
                )
            })?;
        self.verify_release_authority(
            release,
            context.product_id,
            manifest.policy_sequence,
            context.effective_now_utc,
        )?;
        let public_key = decode_padded_base64(&release.public_key).map_err(protocol_error)?;
        verify_ed25519(&public_key, &parsed.canonical_payload, &parsed.signature).map_err(
            |_| {
                CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "update manifest signature failed",
                )
            },
        )?;

        let mut payloads = Vec::with_capacity(manifest.payloads.len());
        let mut policy_payload = None;
        for expected in &manifest.payloads {
            let name_length = usize::from(cursor.u16_be()?);
            let name_bytes = cursor.take(name_length)?;
            let name = std::str::from_utf8(name_bytes).map_err(|_| {
                CoreError::new(CoreErrorCode::TamperDetected, "payload name is not ASCII")
            })?;
            if !name.is_ascii() || name != expected.name {
                return Err(CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "payload order or name differs from manifest",
                ));
            }
            let payload_length = cursor.u64_be()?;
            if payload_length != expected.size {
                return Err(CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "payload length differs from manifest",
                ));
            }
            let payload_length = usize::try_from(payload_length).map_err(|_| {
                CoreError::new(CoreErrorCode::TamperDetected, "payload length overflow")
            })?;
            let payload_bytes = cursor.take(payload_length)?.to_vec();
            if sha256_hex(&payload_bytes) != expected.sha256 {
                return Err(CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "payload hash differs from manifest",
                ));
            }
            if expected.payload_type == PayloadType::PolicyBundle {
                if policy_payload.is_some() {
                    return Err(CoreError::new(
                        CoreErrorCode::TamperDetected,
                        "multiple Policy Bundle payloads",
                    ));
                }
                let verified = self.verify_policy(
                    &payload_bytes,
                    context.product_id,
                    context.effective_now_utc,
                )?;
                if verified.policy_sequence != manifest.policy_sequence
                    || verified.product_id != manifest.product_id
                    || expected.sha256 != manifest.new_policy_sha256
                {
                    return Err(CoreError::new(
                        CoreErrorCode::ArtifactStateMismatch,
                        "Policy Bundle does not match signed manifest",
                    ));
                }
                policy_payload = Some(verified);
            }
            payloads.push(VerifiedUpdatePayload {
                name: expected.name.clone(),
                payload_type: expected.payload_type,
                bytes: payload_bytes,
            });
        }
        if cursor.remaining() != 0 {
            return Err(CoreError::new(
                CoreErrorCode::TamperDetected,
                "trailing update payload data",
            ));
        }
        if policy_payload.is_none() {
            return Err(CoreError::new(
                CoreErrorCode::ArtifactStateMismatch,
                "manifest does not contain its declared Policy Bundle",
            ));
        }
        Ok(VerifiedUpdatePackage { manifest, payloads })
    }

    pub fn verify_delegation(&self, key: &ReleaseUpdateKey) -> Result<(), CoreError> {
        key.validate().map_err(protocol_error)?;
        let signature =
            decode_padded_base64(&key.recovery_root_delegation).map_err(protocol_error)?;
        let message = release_delegation_message(key)?;
        verify_ed25519(&self.recovery_root, &message, &signature).map_err(|_| {
            CoreError::new(
                CoreErrorCode::RevokedOrUntrusted,
                "release key lacks a valid Recovery Root delegation",
            )
        })
    }

    fn verify_release_authority(
        &self,
        release: &ReleaseUpdateKey,
        product_id: &str,
        policy_sequence: u64,
        effective_now_utc: &str,
    ) -> Result<(), CoreError> {
        self.verify_delegation(release)?;
        if release.product_id != product_id {
            return Err(CoreError::new(
                CoreErrorCode::WrongProduct,
                "release key product scope mismatch",
            ));
        }
        if effective_now_utc < release.valid_from.as_str()
            || effective_now_utc > release.valid_until.as_str()
        {
            return Err(CoreError::new(
                CoreErrorCode::RevokedOrUntrusted,
                "release key is outside its validity interval",
            ));
        }
        if policy_sequence > release.max_policy_sequence {
            return Err(CoreError::new(
                CoreErrorCode::RevokedOrUntrusted,
                "release key policy_sequence authority exceeded",
            ));
        }
        Ok(())
    }

    fn verify_manifest_fields(
        &self,
        manifest: &UpdateManifestPayload,
        context: &UpdateContext<'_>,
    ) -> Result<(), CoreError> {
        if manifest.product_id != context.product_id {
            return Err(CoreError::new(
                CoreErrorCode::WrongProduct,
                "manifest product_id mismatch",
            ));
        }
        if manifest.policy_sequence <= context.accepted_policy_sequence {
            return Err(CoreError::new(
                CoreErrorCode::UpdateRollbackDetected,
                "manifest policy_sequence is not above accepted high-water mark",
            ));
        }
        if !manifest
            .target_platforms
            .iter()
            .any(|value| value == context.target_platform)
            || !manifest
                .architectures
                .iter()
                .any(|value| value == context.architecture)
        {
            return Err(CoreError::new(
                CoreErrorCode::UpdateRequired,
                "update target does not match this client",
            ));
        }
        let installed = Version::parse(context.installed_client_version).map_err(|error| {
            CoreError::new(
                CoreErrorCode::UpdateRequired,
                format!("invalid installed client version: {error}"),
            )
        })?;
        let minimum = Version::parse(&manifest.min_installed_client_version).map_err(|error| {
            CoreError::new(
                CoreErrorCode::UpdateRequired,
                format!("invalid upgrade-path version: {error}"),
            )
        })?;
        if installed < minimum {
            return Err(CoreError::new(
                CoreErrorCode::UpdateRequired,
                "installed client is below update upgrade path",
            ));
        }
        Ok(())
    }
}

#[derive(Serialize)]
struct DelegationPayload<'a> {
    key_id: &'a str,
    public_key: &'a str,
    valid_from: &'a str,
    valid_until: &'a str,
    product_id: &'a str,
    max_policy_sequence: u64,
}

pub fn release_delegation_message(key: &ReleaseUpdateKey) -> Result<Vec<u8>, CoreError> {
    let canonical = canonicalize(&DelegationPayload {
        key_id: &key.key_id,
        public_key: &key.public_key,
        valid_from: &key.valid_from,
        valid_until: &key.valid_until,
        product_id: &key.product_id,
        max_policy_sequence: key.max_policy_sequence,
    })
    .map_err(protocol_error)?;
    let mut message = Vec::with_capacity(DELEGATION_DOMAIN.len() + canonical.len());
    message.extend_from_slice(DELEGATION_DOMAIN);
    message.extend_from_slice(&canonical);
    Ok(message)
}

fn protocol_error(error: license_protocol::ProtocolError) -> CoreError {
    let code = if matches!(
        error.code,
        license_protocol::ProtocolErrorCode::UpdateRequired
    ) {
        CoreErrorCode::UpdateRequired
    } else {
        CoreErrorCode::TamperDetected
    };
    CoreError::new(code, error.detail)
}

struct Cursor<'a> {
    bytes: &'a [u8],
    position: usize,
}

impl<'a> Cursor<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, position: 0 }
    }

    fn take(&mut self, length: usize) -> Result<&'a [u8], CoreError> {
        let end = self.position.checked_add(length).ok_or_else(|| {
            CoreError::new(CoreErrorCode::TamperDetected, "container offset overflow")
        })?;
        let value = self.bytes.get(self.position..end).ok_or_else(|| {
            CoreError::new(CoreErrorCode::TamperDetected, "truncated update package")
        })?;
        self.position = end;
        Ok(value)
    }

    fn u16_be(&mut self) -> Result<u16, CoreError> {
        let bytes: [u8; 2] = self
            .take(2)?
            .try_into()
            .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "truncated u16"))?;
        Ok(u16::from_be_bytes(bytes))
    }

    fn u32_be(&mut self) -> Result<u32, CoreError> {
        let bytes: [u8; 4] = self
            .take(4)?
            .try_into()
            .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "truncated u32"))?;
        Ok(u32::from_be_bytes(bytes))
    }

    fn u64_be(&mut self) -> Result<u64, CoreError> {
        let bytes: [u8; 8] = self
            .take(8)?
            .try_into()
            .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "truncated u64"))?;
        Ok(u64::from_be_bytes(bytes))
    }

    fn remaining(&self) -> usize {
        self.bytes.len().saturating_sub(self.position)
    }
}
