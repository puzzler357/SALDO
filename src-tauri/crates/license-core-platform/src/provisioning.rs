//! Resumable activation-resource provisioning and provider-verified release.
//!
//! The normative traits in [`crate`] describe how a controller *uses* an
//! already-recorded key or counter. They deliberately do not describe how a
//! resource is first brought into existence, which is where the crash window
//! lives: a provider can succeed in creating a counter and the process can die
//! before its provider-generated `counter_id` reaches durable metadata.
//!
//! This module adds the missing seam without weakening the normative contract:
//!
//! * provisioning is **idempotent and discoverable**, so repeating it after a
//!   crash returns the same identity instead of orphaning or resetting it;
//! * every provider instance is reachable through a stable `provider_id`, so
//!   locators recorded in activation metadata can be resolved after restart;
//! * a slot factory can hold a committed activation's resource open while a
//!   second, distinct resource is provisioned for a staged activation;
//! * release produces a **typed receipt that cannot be constructed without the
//!   provider's own post-destroy absence probe**.

use std::sync::Arc;

use crate::{
    CounterHandle, DeviceKeyProvider, KeyHandle, KeyPurpose, PermanentCode, ProviderError,
    RollbackCounterProvider, RollbackProtection,
};

/// Source of unpredictable bytes for identifiers and process nonces.
///
/// Injected rather than called globally so tests can be deterministic and so a
/// platform can substitute its own vetted CSPRNG.
pub trait RandomSource: Send + Sync {
    /// Fills `buffer` completely with cryptographically strong random bytes.
    ///
    /// A partial fill is a failure, never a silently shorter result.
    fn fill(&self, buffer: &mut [u8]) -> Result<(), ProviderError>;

    /// Draws a lowercase canonical UUID v4.
    fn uuid_v4(&self) -> Result<String, ProviderError> {
        let mut bytes = [0_u8; 16];
        self.fill(&mut bytes)?;
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        let hex = |slice: &[u8]| {
            slice
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<String>()
        };
        Ok(format!(
            "{}-{}-{}-{}-{}",
            hex(&bytes[0..4]),
            hex(&bytes[4..6]),
            hex(&bytes[6..8]),
            hex(&bytes[8..10]),
            hex(&bytes[10..16]),
        ))
    }
}

/// The operating system CSPRNG.
#[derive(Debug, Default, Clone, Copy)]
pub struct OsRandomSource;

impl RandomSource for OsRandomSource {
    fn fill(&self, buffer: &mut [u8]) -> Result<(), ProviderError> {
        getrandom::fill(buffer).map_err(|error| {
            ProviderError::transient(
                crate::TransientCode::TemporaryIo,
                format!("operating system CSPRNG is unavailable: {error}"),
            )
        })
    }
}

/// Whether provisioning created the resource or rediscovered an existing one.
///
/// `Discovered` is the normal outcome when a previous attempt was interrupted
/// after the provider committed the resource but before its identity was
/// durably recorded.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProvisionOutcome {
    Created,
    Discovered,
}

/// A provider instance addressed by the stable identifier recorded in
/// activation metadata.
pub trait IdentifiedProvider {
    /// Stable, bounded ASCII identifier persisted in activation locators.
    fn provider_id(&self) -> &str;
}

/// One rollback counter dedicated to exactly one activation.
///
/// Holding two live slots at once is required for reactivation: the committed
/// activation keeps its counter until the new generation commits.
#[derive(Clone)]
pub struct CounterSlot {
    provider_id: String,
    provider: Arc<dyn RollbackCounterProvider>,
    handle: CounterHandle,
    counter_id: String,
    outcome: ProvisionOutcome,
}

impl CounterSlot {
    pub fn new(
        provider_id: impl Into<String>,
        provider: Arc<dyn RollbackCounterProvider>,
        handle: CounterHandle,
        counter_id: impl Into<String>,
        outcome: ProvisionOutcome,
    ) -> Self {
        Self {
            provider_id: provider_id.into(),
            provider,
            handle,
            counter_id: counter_id.into(),
            outcome,
        }
    }

    pub fn provider_id(&self) -> &str {
        &self.provider_id
    }

    pub fn provider(&self) -> &dyn RollbackCounterProvider {
        self.provider.as_ref()
    }

    pub fn handle(&self) -> &CounterHandle {
        &self.handle
    }

    pub fn counter_id(&self) -> &str {
        &self.counter_id
    }

    pub fn outcome(&self) -> ProvisionOutcome {
        self.outcome
    }

    /// Re-reads the provider-reported identity and rejects any drift.
    pub fn confirm_identity(&self) -> Result<(), ProviderError> {
        let reported = self.provider.counter_id(&self.handle)?;
        if reported != self.counter_id {
            return Err(ProviderError::permanent(
                PermanentCode::CounterReset,
                "counter slot identity changed after provisioning",
            ));
        }
        Ok(())
    }

    pub fn read(&self) -> Result<u64, ProviderError> {
        self.confirm_identity()?;
        self.provider.read(&self.handle)
    }
}

impl std::fmt::Debug for CounterSlot {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("CounterSlot")
            .field("provider_id", &self.provider_id)
            .field("handle", &self.handle)
            .field("counter_id", &self.counter_id)
            .field("outcome", &self.outcome)
            .finish()
    }
}

/// Allocates and reopens activation-scoped counter slots.
///
/// Implementations that own a single physical resource per instance (one TPM
/// NV index, one protected record) must allocate a distinct resource per
/// activation here, otherwise a staged activation cannot be provisioned while
/// the committed activation is still authoritative.
pub trait RollbackCounterSlotFactory: IdentifiedProvider + Send + Sync {
    /// Honest rollback strength of the resources this factory allocates.
    ///
    /// Owned here and nowhere else. §4.1 is explicit that
    /// `key_protection=hardware_backed` does **not** imply
    /// `rollback_protection=hardware_counter`, so a controller must never infer
    /// this from a device-key provider.
    fn rollback_protection(&self) -> RollbackProtection;

    /// Declares every slot identity that durable metadata still names.
    ///
    /// Factories backed by a fixed physical pool — a TPM NV index range, for
    /// instance — need this to avoid handing a staged activation the index that
    /// the committed or retired activation still owns. Factories whose slots are
    /// keyed by activation identity have nothing to reserve.
    ///
    /// A controller must call this with the committed and retired locators
    /// before provisioning a staged slot.
    fn reserve_slots(&self, _counter_ids: &[&str]) -> Result<(), ProviderError> {
        Ok(())
    }

    /// Idempotently provisions the slot that belongs to `activation_id`.
    ///
    /// Contract:
    ///
    /// * a fresh slot starts at logical `0`;
    /// * repeating the call for the same `activation_id` MUST return the same
    ///   `counter_id` with [`ProvisionOutcome::Discovered`];
    /// * a discovered slot MUST NOT be reset and MUST NOT be replaced;
    /// * a slot already bound to a different activation MUST fail with
    ///   [`PermanentCode::CounterAlreadyExists`] rather than be reused.
    fn provision_slot(&self, activation_id: &str) -> Result<CounterSlot, ProviderError>;

    /// Read-only discovery of an existing slot for `activation_id`.
    ///
    /// Unlike [`Self::provision_slot`], this method MUST NOT create a new slot.
    /// It returns `Ok(None)` when no slot exists for `activation_id`, and
    /// `Ok(Some(slot))` with [`ProvisionOutcome::Discovered`] when one does.
    ///
    /// This is the recovery seam for the crash window between a successful
    /// provider-side counter creation and the durable recording of its
    /// `counter_id`: a controller can investigate provider state without
    /// risking an orphaned counter.
    fn discover_slot(&self, activation_id: &str) -> Result<Option<CounterSlot>, ProviderError>;

    /// Reopens a slot whose identity is already durably recorded.
    fn open_slot(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterSlot, ProviderError>;

    /// Destroys the slot and proves it no longer resolves.
    fn release_slot(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterReleaseReceipt, ProviderError>;
}

/// Resolves the `provider_id` recorded in activation metadata.
pub trait RollbackCounterRegistry: Send + Sync {
    fn resolve_counters(
        &self,
        provider_id: &str,
    ) -> Result<Arc<dyn RollbackCounterSlotFactory>, ProviderError>;
}

/// Resolves the `provider_id` recorded in key locators.
pub trait DeviceKeyRegistry: Send + Sync {
    fn resolve_device_keys(
        &self,
        provider_id: &str,
    ) -> Result<Arc<dyn DeviceKeyProvider>, ProviderError>;

    /// Resolves the same provider's state-signing surface.
    ///
    /// Separate from [`Self::resolve_device_keys`] because signing Authenticated
    /// State is a distinct capability: a provider may hold activation keys
    /// without being the component that signs state.
    fn resolve_state_signer(
        &self,
        provider_id: &str,
    ) -> Result<Arc<dyn crate::StateSigner>, ProviderError>;
}

/// Proof that a counter no longer exists.
///
/// Constructible only from the provider's own post-destroy probe, so a
/// controller cannot fabricate cleanup evidence.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CounterReleaseReceipt {
    provider_id: String,
    activation_id: String,
    counter_id: String,
}

impl CounterReleaseReceipt {
    /// Accepts the receipt only when `absence_probe` is the provider's own
    /// failed reopen carrying [`PermanentCode::CounterMissing`].
    pub fn from_absence_probe(
        provider_id: impl Into<String>,
        activation_id: impl Into<String>,
        counter_id: impl Into<String>,
        absence_probe: Result<CounterHandle, ProviderError>,
    ) -> Result<Self, ProviderError> {
        match absence_probe {
            Err(ProviderError::Permanent {
                code: PermanentCode::CounterMissing,
                ..
            }) => Ok(Self {
                provider_id: provider_id.into(),
                activation_id: activation_id.into(),
                counter_id: counter_id.into(),
            }),
            Ok(_) => Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "counter still resolves after release",
            )),
            Err(other) => Err(other),
        }
    }

    pub fn provider_id(&self) -> &str {
        &self.provider_id
    }

    pub fn activation_id(&self) -> &str {
        &self.activation_id
    }

    pub fn counter_id(&self) -> &str {
        &self.counter_id
    }
}

/// Proof that one activation-scoped key no longer exists.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeyReleaseReceipt {
    provider_id: String,
    scope_id: String,
    purpose: KeyPurpose,
}

impl KeyReleaseReceipt {
    /// Accepts the receipt only when `absence_probe` is the provider's own
    /// failed reopen carrying [`PermanentCode::KeyMissing`].
    pub fn from_absence_probe(
        provider_id: impl Into<String>,
        scope_id: impl Into<String>,
        purpose: KeyPurpose,
        absence_probe: Result<KeyHandle, ProviderError>,
    ) -> Result<Self, ProviderError> {
        match absence_probe {
            Err(ProviderError::Permanent {
                code: PermanentCode::KeyMissing,
                ..
            }) => Ok(Self {
                provider_id: provider_id.into(),
                scope_id: scope_id.into(),
                purpose,
            }),
            Ok(_) => Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "key still resolves after release",
            )),
            Err(other) => Err(other),
        }
    }

    pub fn provider_id(&self) -> &str {
        &self.provider_id
    }

    pub fn scope_id(&self) -> &str {
        &self.scope_id
    }

    pub fn purpose(&self) -> KeyPurpose {
        self.purpose
    }
}

/// Destroys one activation-scoped key and returns provider-verified proof.
///
/// An already-absent key is a success: retirement cleanup must be resumable
/// after a crash between destroy and metadata commit.
pub fn release_device_key(
    provider: &dyn DeviceKeyProvider,
    provider_id: &str,
    scope_id: &str,
    purpose: KeyPurpose,
) -> Result<KeyReleaseReceipt, ProviderError> {
    match provider.open_key(scope_id, purpose) {
        Ok(handle) => provider.destroy_key(&handle)?,
        Err(ProviderError::Permanent {
            code: PermanentCode::KeyMissing,
            ..
        }) => {}
        Err(other) => return Err(other),
    }
    KeyReleaseReceipt::from_absence_probe(
        provider_id,
        scope_id,
        purpose,
        provider.open_key(scope_id, purpose),
    )
}

/// Opens an activation-scoped key, generating it only when it is absent.
///
/// This is the key-side counterpart of [`RollbackCounterSlotFactory::provision_slot`]:
/// a crash between generation and durable metadata must not strand the key.
pub fn provision_device_key(
    provider: &dyn DeviceKeyProvider,
    scope_id: &str,
    purpose: KeyPurpose,
) -> Result<(KeyHandle, ProvisionOutcome), ProviderError> {
    match provider.open_key(scope_id, purpose) {
        Ok(handle) => Ok((handle, ProvisionOutcome::Discovered)),
        Err(ProviderError::Permanent {
            code: PermanentCode::KeyMissing,
            ..
        }) => provider
            .generate_key(scope_id, purpose)
            .map(|handle| (handle, ProvisionOutcome::Created)),
        Err(other) => Err(other),
    }
}
