#![forbid(unsafe_code)]

mod provisioning;

use std::fmt;
use std::time::Duration;

pub use license_protocol::{
    AttestationLevel, KeyAlgorithm, KeyProtection, RollbackProtection, SecurityCapabilities,
    Virtualization,
};
pub use provisioning::{
    provision_device_key, release_device_key, CounterReleaseReceipt, CounterSlot,
    DeviceKeyRegistry, IdentifiedProvider, KeyReleaseReceipt, OsRandomSource, ProvisionOutcome,
    RandomSource, RollbackCounterRegistry, RollbackCounterSlotFactory,
};
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyPurpose {
    Identity,
    LicenseBinding,
    StateSigning,
}

#[derive(Clone, PartialEq, Eq, Hash)]
pub struct KeyHandle {
    provider: String,
    opaque_id: String,
}

impl KeyHandle {
    pub fn from_provider(provider: impl Into<String>, opaque_id: impl Into<String>) -> Self {
        Self {
            provider: provider.into(),
            opaque_id: opaque_id.into(),
        }
    }

    pub fn provider(&self) -> &str {
        &self.provider
    }

    pub fn opaque_id(&self) -> &str {
        &self.opaque_id
    }
}

impl fmt::Debug for KeyHandle {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("KeyHandle")
            .field("provider", &self.provider)
            .field("opaque_id", &"<redacted>")
            .finish()
    }
}

#[derive(Clone, PartialEq, Eq, Hash)]
pub struct CounterHandle {
    provider: String,
    opaque_id: String,
}

impl CounterHandle {
    pub fn from_provider(provider: impl Into<String>, opaque_id: impl Into<String>) -> Self {
        Self {
            provider: provider.into(),
            opaque_id: opaque_id.into(),
        }
    }

    pub fn provider(&self) -> &str {
        &self.provider
    }

    pub fn opaque_id(&self) -> &str {
        &self.opaque_id
    }
}

impl fmt::Debug for CounterHandle {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("CounterHandle")
            .field("provider", &self.provider)
            .field("opaque_id", &"<redacted>")
            .finish()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CreatedCounter {
    pub handle: CounterHandle,
    pub counter_id: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TransientCode {
    DeviceLocked,
    TpmBusy,
    WriterBusy,
    TemporaryIo,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum PermanentCode {
    KeyMissing,
    CounterMissing,
    CounterAlreadyExists,
    CounterReset,
    CounterAdvancedUnexpectedly,
    CounterExhausted,
    Unsupported,
    CorruptSecureStorage,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ProviderError {
    #[error("transient provider error {code:?}: {detail}")]
    Transient { code: TransientCode, detail: String },
    #[error("permanent provider error {code:?}: {detail}")]
    Permanent { code: PermanentCode, detail: String },
}

impl ProviderError {
    pub fn transient(code: TransientCode, detail: impl Into<String>) -> Self {
        Self::Transient {
            code,
            detail: detail.into(),
        }
    }

    pub fn permanent(code: PermanentCode, detail: impl Into<String>) -> Self {
        Self::Permanent {
            code,
            detail: detail.into(),
        }
    }

    pub fn is_transient(&self) -> bool {
        matches!(self, Self::Transient { .. })
    }
}

pub trait DeviceKeyProvider: Send + Sync {
    fn probe_capabilities(&self) -> Result<SecurityCapabilities, ProviderError>;

    fn generate_key(&self, scope_id: &str, purpose: KeyPurpose)
        -> Result<KeyHandle, ProviderError>;

    fn open_key(&self, scope_id: &str, purpose: KeyPurpose) -> Result<KeyHandle, ProviderError>;

    fn public_key(&self, handle: &KeyHandle) -> Result<Vec<u8>, ProviderError>;

    fn sign(&self, handle: &KeyHandle, message: &[u8]) -> Result<Vec<u8>, ProviderError>;

    fn destroy_key(&self, handle: &KeyHandle) -> Result<(), ProviderError>;
}

/// Auxiliary seam for independently-owned security capability observations.
///
/// This does not replace the normative provider traits. A controller composes
/// one authoritative snapshot only after every selected probe succeeds.
pub trait CapabilityProbe<T>: Send + Sync {
    fn probe(&self) -> Result<T, ProviderError>;
}

/// Key-only fragment returned by a device-key capability probe.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KeyCapabilityObservation {
    key_protection: KeyProtection,
    key_algorithm: KeyAlgorithm,
}

impl KeyCapabilityObservation {
    pub fn new(key_protection: KeyProtection, key_algorithm: KeyAlgorithm) -> Self {
        Self {
            key_protection,
            key_algorithm,
        }
    }

    pub fn from_provider_report(report: &SecurityCapabilities) -> Self {
        Self::new(report.key_protection, report.key_algorithm)
    }

    pub fn key_protection(self) -> KeyProtection {
        self.key_protection
    }

    pub fn key_algorithm(self) -> KeyAlgorithm {
        self.key_algorithm
    }
}

/// Independent observations for the three active key roles.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActiveKeyCapabilities {
    observations: [KeyCapabilityObservation; 3],
    binding: Option<ActiveKeyCapabilityBinding>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ActiveKeyCapabilityBinding {
    installation_id: String,
    activation_id: String,
    handles: [KeyHandle; 3],
}

impl ActiveKeyCapabilities {
    pub fn new(
        identity: KeyCapabilityObservation,
        license_binding: KeyCapabilityObservation,
        state_signing: KeyCapabilityObservation,
    ) -> Self {
        Self {
            observations: [identity, license_binding, state_signing],
            binding: None,
        }
    }

    /// Use only when one successful provider probe applies equally to all
    /// three active keys.
    pub fn uniform(observation: KeyCapabilityObservation) -> Self {
        Self::new(observation, observation, observation)
    }

    pub fn observations(&self) -> [KeyCapabilityObservation; 3] {
        self.observations
    }

    pub fn bind_to_resources(
        mut self,
        installation_id: impl Into<String>,
        activation_id: impl Into<String>,
        identity: &KeyHandle,
        license_binding: &KeyHandle,
        state_signing: &KeyHandle,
    ) -> Self {
        self.binding = Some(ActiveKeyCapabilityBinding {
            installation_id: installation_id.into(),
            activation_id: activation_id.into(),
            handles: [
                identity.clone(),
                license_binding.clone(),
                state_signing.clone(),
            ],
        });
        self
    }

    pub fn matches_resources(
        &self,
        installation_id: &str,
        activation_id: &str,
        identity: &KeyHandle,
        license_binding: &KeyHandle,
        state_signing: &KeyHandle,
    ) -> bool {
        self.binding.as_ref().is_some_and(|binding| {
            binding.installation_id == installation_id
                && binding.activation_id == activation_id
                && binding.handles
                    == [
                        identity.clone(),
                        license_binding.clone(),
                        state_signing.clone(),
                    ]
        })
    }

    pub fn resource_binding(&self) -> Option<(String, String, [KeyHandle; 3])> {
        self.binding.as_ref().map(|binding| {
            (
                binding.installation_id.clone(),
                binding.activation_id.clone(),
                binding.handles.clone(),
            )
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RollbackCapabilityObservation {
    rollback_protection: RollbackProtection,
    counter_binding: Option<RollbackCounterBinding>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct RollbackCounterBinding {
    activation_id: String,
    handle: CounterHandle,
    counter_id: String,
}

impl RollbackCapabilityObservation {
    pub fn new(rollback_protection: RollbackProtection) -> Self {
        Self {
            rollback_protection,
            counter_binding: None,
        }
    }

    pub fn bind_to_counter(
        mut self,
        activation_id: impl Into<String>,
        handle: &CounterHandle,
        counter_id: impl Into<String>,
    ) -> Self {
        self.counter_binding = Some(RollbackCounterBinding {
            activation_id: activation_id.into(),
            handle: handle.clone(),
            counter_id: counter_id.into(),
        });
        self
    }

    pub fn rollback_protection(&self) -> RollbackProtection {
        self.rollback_protection
    }

    pub fn counter_binding(&self) -> Option<(&str, &CounterHandle, &str)> {
        self.counter_binding.as_ref().map(|binding| {
            (
                binding.activation_id.as_str(),
                &binding.handle,
                binding.counter_id.as_str(),
            )
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttestationCapabilityObservation {
    attestation: AttestationLevel,
    attestation_crl_as_of: Option<String>,
    evidence_binding: Option<AttestationEvidenceBinding>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct AttestationEvidenceBinding {
    evidence_sha256: [u8; 32],
    challenge_sha256: [u8; 32],
    product_id: String,
}

impl AttestationCapabilityObservation {
    pub fn new(
        attestation: AttestationLevel,
        attestation_crl_as_of: Option<String>,
    ) -> Result<Self, ProviderError> {
        if matches!(attestation, AttestationLevel::None) && attestation_crl_as_of.is_some() {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "attestation CRL metadata cannot accompany attestation=none",
            ));
        }
        Ok(Self {
            attestation,
            attestation_crl_as_of,
            evidence_binding: None,
        })
    }

    pub fn none() -> Self {
        Self {
            attestation: AttestationLevel::None,
            attestation_crl_as_of: None,
            evidence_binding: None,
        }
    }

    pub fn attestation(&self) -> AttestationLevel {
        self.attestation
    }

    pub fn attestation_crl_as_of(&self) -> Option<&str> {
        self.attestation_crl_as_of.as_deref()
    }

    pub fn into_parts(self) -> (AttestationLevel, Option<String>) {
        (self.attestation, self.attestation_crl_as_of)
    }

    pub fn bind_to_evidence(
        mut self,
        evidence_sha256: [u8; 32],
        challenge_sha256: [u8; 32],
        product_id: impl Into<String>,
    ) -> Self {
        self.evidence_binding = Some(AttestationEvidenceBinding {
            evidence_sha256,
            challenge_sha256,
            product_id: product_id.into(),
        });
        self
    }

    pub fn evidence_binding(&self) -> Option<([u8; 32], [u8; 32], &str)> {
        self.evidence_binding.as_ref().map(|binding| {
            (
                binding.evidence_sha256,
                binding.challenge_sha256,
                binding.product_id.as_str(),
            )
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VirtualizationCapabilityObservation {
    virtualization: Virtualization,
}

impl VirtualizationCapabilityObservation {
    pub fn new(virtualization: Virtualization) -> Self {
        Self { virtualization }
    }

    pub fn virtualization(self) -> Virtualization {
        self.virtualization
    }
}

pub trait StateSigner: Send + Sync {
    fn sign_state(
        &self,
        handle: &KeyHandle,
        canonical_bytes: &[u8],
    ) -> Result<Vec<u8>, ProviderError>;

    fn verify_state(
        &self,
        public_key: &[u8],
        canonical_bytes: &[u8],
        signature: &[u8],
    ) -> Result<(), ProviderError>;
}

pub trait RollbackCounterProvider: Send + Sync {
    fn create_counter(&self, activation_id: &str) -> Result<CreatedCounter, ProviderError>;

    fn open_counter(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterHandle, ProviderError>;

    /// Read-only discovery of a counter by its identity.
    ///
    /// Returns `Ok(None)` when no counter with `counter_id` exists, and
    /// `Ok(Some(handle))` when one does. This is the recovery seam for the
    /// crash window between a successful provider-side counter creation and
    /// the durable recording of its identity.
    fn discover_counter(&self, counter_id: &str) -> Result<Option<CounterHandle>, ProviderError>;

    fn counter_id(&self, handle: &CounterHandle) -> Result<String, ProviderError>;

    fn read(&self, handle: &CounterHandle) -> Result<u64, ProviderError>;

    fn increment_once(&self, handle: &CounterHandle) -> Result<(), ProviderError>;

    fn destroy_counter(&self, handle: &CounterHandle) -> Result<(), ProviderError>;
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AttestationObject {
    pub format: String,
    pub evidence: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AttestationPolicy {
    pub product_id: String,
    pub challenge_sha256: [u8; 32],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AttestationResult {
    pub level: AttestationLevel,
    pub crl_as_of: Option<String>,
}

pub trait PlatformAttestation: Send + Sync {
    fn attest(&self, challenge: &[u8]) -> Result<AttestationObject, ProviderError>;

    fn verify_local(
        &self,
        challenge: &[u8],
        object: &AttestationObject,
        policy: &AttestationPolicy,
    ) -> Result<AttestationResult, ProviderError>;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TimeSnapshot {
    pub wall_unix_seconds: i64,
    pub monotonic: Duration,
}

pub trait TimeSource: Send + Sync {
    fn now(&self) -> Result<TimeSnapshot, ProviderError>;
}

pub trait BootSource: Send + Sync {
    fn boot_id(&self) -> Result<String, ProviderError>;
}
