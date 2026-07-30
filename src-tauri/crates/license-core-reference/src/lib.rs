#![forbid(unsafe_code)]

mod store;

use std::collections::{BTreeMap, VecDeque};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use ed25519_dalek::{Signer, SigningKey};
use license_core_platform::{
    AttestationLevel, AttestationObject, AttestationPolicy, AttestationResult, BootSource,
    CounterHandle, CounterReleaseReceipt, CounterSlot, CreatedCounter, DeviceKeyProvider,
    DeviceKeyRegistry, IdentifiedProvider, KeyAlgorithm, KeyHandle, KeyProtection, KeyPurpose,
    PermanentCode, PlatformAttestation, ProviderError, ProvisionOutcome, RollbackCounterProvider,
    RollbackCounterRegistry, RollbackCounterSlotFactory, RollbackProtection, SecurityCapabilities,
    StateSigner, TimeSnapshot, TimeSource, TransientCode, Virtualization,
};
use license_protocol::verify_ed25519;
use sha2::{Digest, Sha256};

pub use store::{MemoryDurableStore, StoreOperation};

pub const PROVIDER_ID: &str = "license-core-reference";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FaultPoint {
    ProbeCapabilities,
    GenerateKey,
    OpenKey,
    ReadPublicKey,
    Sign,
    DestroyKey,
    ProvisionCounter,
    CreateCounter,
    OpenCounter,
    DiscoverCounter,
    CounterId,
    ReadCounter,
    IncrementCounter,
    DestroyCounter,
    Attest,
    VerifyAttestation,
    ReadTime,
    ReadBootId,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FaultAction {
    TransientBefore,
    PermanentBefore,
    IncrementCommittedThenTransient,
}

#[derive(Debug, Clone)]
struct CounterRecord {
    counter_id: String,
    value: u64,
}

#[derive(Debug)]
struct Inner {
    keys: BTreeMap<String, [u8; 32]>,
    counters: BTreeMap<String, CounterRecord>,
    faults: VecDeque<(FaultPoint, FaultAction)>,
    capabilities: SecurityCapabilities,
    time: TimeSnapshot,
    boot_id: String,
}

#[derive(Debug)]
pub struct ReferenceProvider {
    inner: Mutex<Inner>,
}

impl Default for ReferenceProvider {
    fn default() -> Self {
        Self::new()
    }
}

impl ReferenceProvider {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(Inner {
                keys: BTreeMap::new(),
                counters: BTreeMap::new(),
                faults: VecDeque::new(),
                capabilities: SecurityCapabilities {
                    key_protection: KeyProtection::SoftwareOnly,
                    rollback_protection: RollbackProtection::ProtectedSoftwareCounter,
                    attestation: AttestationLevel::None,
                    virtualization: Virtualization::Unknown,
                    key_algorithm: KeyAlgorithm::Ed25519,
                    attestation_crl_as_of: None,
                },
                time: TimeSnapshot {
                    wall_unix_seconds: 0,
                    monotonic: Duration::ZERO,
                },
                boot_id: "reference-boot-0".to_string(),
            }),
        }
    }

    pub fn inject_fault(
        &self,
        point: FaultPoint,
        action: FaultAction,
    ) -> Result<(), ProviderError> {
        self.lock()?.faults.push_back((point, action));
        Ok(())
    }

    pub fn set_capabilities(
        &self,
        capabilities: SecurityCapabilities,
    ) -> Result<(), ProviderError> {
        self.lock()?.capabilities = capabilities;
        Ok(())
    }

    pub fn set_time(&self, snapshot: TimeSnapshot) -> Result<(), ProviderError> {
        self.lock()?.time = snapshot;
        Ok(())
    }

    pub fn set_boot_id(&self, boot_id: impl Into<String>) -> Result<(), ProviderError> {
        self.lock()?.boot_id = boot_id.into();
        Ok(())
    }

    pub fn force_counter_value(
        &self,
        activation_id: &str,
        value: u64,
    ) -> Result<(), ProviderError> {
        let mut inner = self.lock()?;
        let record = inner.counters.get_mut(activation_id).ok_or_else(|| {
            ProviderError::permanent(PermanentCode::CounterMissing, "reference counter missing")
        })?;
        record.value = value;
        Ok(())
    }

    fn lock(&self) -> Result<MutexGuard<'_, Inner>, ProviderError> {
        self.inner.lock().map_err(|_| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "reference provider mutex poisoned",
            )
        })
    }

    fn take_fault(inner: &mut Inner, point: FaultPoint) -> Option<FaultAction> {
        if inner.faults.front().is_some_and(|item| item.0 == point) {
            inner.faults.pop_front().map(|item| item.1)
        } else {
            None
        }
    }

    fn apply_before_fault(action: Option<FaultAction>) -> Result<(), ProviderError> {
        match action {
            Some(FaultAction::TransientBefore) => Err(ProviderError::transient(
                TransientCode::TemporaryIo,
                "injected reference transient fault",
            )),
            Some(FaultAction::PermanentBefore) => Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "injected reference permanent fault",
            )),
            Some(FaultAction::IncrementCommittedThenTransient) | None => Ok(()),
        }
    }

    fn key_alias(scope_id: &str, purpose: KeyPurpose) -> String {
        format!("{scope_id}:{}", purpose_name(purpose))
    }

    fn validate_key_handle(handle: &KeyHandle) -> Result<&str, ProviderError> {
        if handle.provider() != PROVIDER_ID {
            return Err(ProviderError::permanent(
                PermanentCode::KeyMissing,
                "key handle belongs to another provider",
            ));
        }
        Ok(handle.opaque_id())
    }

    fn validate_counter_handle(handle: &CounterHandle) -> Result<&str, ProviderError> {
        if handle.provider() != PROVIDER_ID {
            return Err(ProviderError::permanent(
                PermanentCode::CounterMissing,
                "counter handle belongs to another provider",
            ));
        }
        Ok(handle.opaque_id())
    }
}

impl DeviceKeyProvider for ReferenceProvider {
    fn probe_capabilities(&self) -> Result<SecurityCapabilities, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::ProbeCapabilities);
        Self::apply_before_fault(fault)?;
        Ok(inner.capabilities.clone())
    }

    fn generate_key(
        &self,
        scope_id: &str,
        purpose: KeyPurpose,
    ) -> Result<KeyHandle, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::GenerateKey);
        Self::apply_before_fault(fault)?;
        let alias = Self::key_alias(scope_id, purpose);
        if inner.keys.contains_key(&alias) {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "reference key alias already exists",
            ));
        }
        let digest = Sha256::new()
            .chain_update(b"license-core/reference-key/v1")
            .chain_update(scope_id.as_bytes())
            .chain_update([purpose_tag(purpose)])
            .finalize();
        let mut seed = [0_u8; 32];
        seed.copy_from_slice(&digest);
        inner.keys.insert(alias.clone(), seed);
        Ok(KeyHandle::from_provider(PROVIDER_ID, alias))
    }

    fn open_key(&self, scope_id: &str, purpose: KeyPurpose) -> Result<KeyHandle, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::OpenKey);
        Self::apply_before_fault(fault)?;
        let alias = Self::key_alias(scope_id, purpose);
        if !inner.keys.contains_key(&alias) {
            return Err(ProviderError::permanent(
                PermanentCode::KeyMissing,
                "reference key missing",
            ));
        }
        Ok(KeyHandle::from_provider(PROVIDER_ID, alias))
    }

    fn public_key(&self, handle: &KeyHandle) -> Result<Vec<u8>, ProviderError> {
        let alias = Self::validate_key_handle(handle)?;
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::ReadPublicKey);
        Self::apply_before_fault(fault)?;
        let seed = inner.keys.get(alias).ok_or_else(|| {
            ProviderError::permanent(PermanentCode::KeyMissing, "reference key missing")
        })?;
        let signing_key = SigningKey::from_bytes(seed);
        let mut tagged = Vec::with_capacity(33);
        tagged.push(0x01);
        tagged.extend_from_slice(signing_key.verifying_key().as_bytes());
        Ok(tagged)
    }

    fn sign(&self, handle: &KeyHandle, message: &[u8]) -> Result<Vec<u8>, ProviderError> {
        let alias = Self::validate_key_handle(handle)?;
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::Sign);
        Self::apply_before_fault(fault)?;
        let seed = inner.keys.get(alias).ok_or_else(|| {
            ProviderError::permanent(PermanentCode::KeyMissing, "reference key missing")
        })?;
        let signing_key = SigningKey::from_bytes(seed);
        Ok(signing_key.sign(message).to_bytes().to_vec())
    }

    fn destroy_key(&self, handle: &KeyHandle) -> Result<(), ProviderError> {
        let alias = Self::validate_key_handle(handle)?;
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::DestroyKey);
        Self::apply_before_fault(fault)?;
        if inner.keys.remove(alias).is_none() {
            return Err(ProviderError::permanent(
                PermanentCode::KeyMissing,
                "reference key missing",
            ));
        }
        Ok(())
    }
}

impl StateSigner for ReferenceProvider {
    fn sign_state(
        &self,
        handle: &KeyHandle,
        canonical_bytes: &[u8],
    ) -> Result<Vec<u8>, ProviderError> {
        self.sign(handle, canonical_bytes)
    }

    fn verify_state(
        &self,
        public_key: &[u8],
        canonical_bytes: &[u8],
        signature: &[u8],
    ) -> Result<(), ProviderError> {
        let raw = public_key.strip_prefix(&[0x01]).ok_or_else(|| {
            ProviderError::permanent(
                PermanentCode::Unsupported,
                "reference signer only supports tagged Ed25519 keys",
            )
        })?;
        verify_ed25519(raw, canonical_bytes, signature).map_err(|error| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                format!("state signature verification failed: {}", error.code as u8),
            )
        })
    }
}

impl RollbackCounterProvider for ReferenceProvider {
    fn create_counter(&self, activation_id: &str) -> Result<CreatedCounter, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::CreateCounter);
        Self::apply_before_fault(fault)?;
        if inner.counters.contains_key(activation_id) {
            return Err(ProviderError::permanent(
                PermanentCode::CounterAlreadyExists,
                "reference counter already exists",
            ));
        }
        let digest = Sha256::new()
            .chain_update(b"license-core/reference-counter-id/v1")
            .chain_update(activation_id.as_bytes())
            .finalize();
        let counter_id = format!("ref-counter:{}", hex_prefix(&digest[..16]));
        inner.counters.insert(
            activation_id.to_string(),
            CounterRecord {
                counter_id: counter_id.clone(),
                value: 0,
            },
        );
        Ok(CreatedCounter {
            handle: CounterHandle::from_provider(PROVIDER_ID, activation_id),
            counter_id,
        })
    }

    fn open_counter(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterHandle, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::OpenCounter);
        Self::apply_before_fault(fault)?;
        let record = inner.counters.get(activation_id).ok_or_else(|| {
            ProviderError::permanent(PermanentCode::CounterMissing, "reference counter missing")
        })?;
        if record.counter_id != counter_id {
            return Err(ProviderError::permanent(
                PermanentCode::CounterReset,
                "reference counter ID mismatch",
            ));
        }
        Ok(CounterHandle::from_provider(PROVIDER_ID, activation_id))
    }

    fn discover_counter(&self, counter_id: &str) -> Result<Option<CounterHandle>, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::DiscoverCounter);
        Self::apply_before_fault(fault)?;
        let activation_id = inner
            .counters
            .iter()
            .find(|(_, record)| record.counter_id == counter_id)
            .map(|(activation_id, _)| activation_id.clone());
        match activation_id {
            Some(activation_id) => Ok(Some(CounterHandle::from_provider(
                PROVIDER_ID,
                &activation_id,
            ))),
            None => Ok(None),
        }
    }

    fn counter_id(&self, handle: &CounterHandle) -> Result<String, ProviderError> {
        let activation_id = Self::validate_counter_handle(handle)?;
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::CounterId);
        Self::apply_before_fault(fault)?;
        inner
            .counters
            .get(activation_id)
            .map(|record| record.counter_id.clone())
            .ok_or_else(|| {
                ProviderError::permanent(PermanentCode::CounterMissing, "reference counter missing")
            })
    }

    fn read(&self, handle: &CounterHandle) -> Result<u64, ProviderError> {
        let activation_id = Self::validate_counter_handle(handle)?;
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::ReadCounter);
        Self::apply_before_fault(fault)?;
        inner
            .counters
            .get(activation_id)
            .map(|record| record.value)
            .ok_or_else(|| {
                ProviderError::permanent(PermanentCode::CounterMissing, "reference counter missing")
            })
    }

    fn increment_once(&self, handle: &CounterHandle) -> Result<(), ProviderError> {
        let activation_id = Self::validate_counter_handle(handle)?;
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::IncrementCounter);
        if matches!(
            fault,
            Some(FaultAction::TransientBefore | FaultAction::PermanentBefore)
        ) {
            return Self::apply_before_fault(fault);
        }
        let record = inner.counters.get_mut(activation_id).ok_or_else(|| {
            ProviderError::permanent(PermanentCode::CounterMissing, "reference counter missing")
        })?;
        record.value = record.value.checked_add(1).ok_or_else(|| {
            ProviderError::permanent(
                PermanentCode::CounterExhausted,
                "reference counter exhausted",
            )
        })?;
        if fault == Some(FaultAction::IncrementCommittedThenTransient) {
            return Err(ProviderError::transient(
                TransientCode::TemporaryIo,
                "injected error after committed increment",
            ));
        }
        Ok(())
    }

    fn destroy_counter(&self, handle: &CounterHandle) -> Result<(), ProviderError> {
        let activation_id = Self::validate_counter_handle(handle)?;
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::DestroyCounter);
        Self::apply_before_fault(fault)?;
        if inner.counters.remove(activation_id).is_none() {
            return Err(ProviderError::permanent(
                PermanentCode::CounterMissing,
                "reference counter missing",
            ));
        }
        Ok(())
    }
}

impl IdentifiedProvider for ReferenceProvider {
    fn provider_id(&self) -> &str {
        PROVIDER_ID
    }
}

/// Deterministic byte source for tests.
///
/// Never use outside tests: the sequence is reproducible by design, which is
/// the opposite of what a process nonce or an activation identifier needs.
#[derive(Debug)]
pub struct DeterministicRandomSource {
    counter: Mutex<u64>,
}

impl Default for DeterministicRandomSource {
    fn default() -> Self {
        Self::new()
    }
}

impl DeterministicRandomSource {
    pub fn new() -> Self {
        Self {
            counter: Mutex::new(0),
        }
    }
}

impl license_core_platform::RandomSource for DeterministicRandomSource {
    fn fill(&self, buffer: &mut [u8]) -> Result<(), ProviderError> {
        let mut counter = self.counter.lock().map_err(|_| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "deterministic random mutex poisoned",
            )
        })?;
        for chunk in buffer.chunks_mut(32) {
            *counter = counter.wrapping_add(1);
            let digest = Sha256::new()
                .chain_update(b"license-core/deterministic-random/v1")
                .chain_update(counter.to_be_bytes())
                .finalize();
            let length = chunk.len();
            chunk.copy_from_slice(&digest[..length]);
        }
        Ok(())
    }
}

/// Deterministic activation-scoped counter slots.
///
/// Each activation owns its own record, so a staged activation can be
/// provisioned while the committed activation's counter stays live.
#[derive(Debug, Clone)]
pub struct ReferenceCounterSlots {
    provider: Arc<ReferenceProvider>,
}

impl ReferenceCounterSlots {
    pub fn new(provider: Arc<ReferenceProvider>) -> Self {
        Self { provider }
    }

    pub fn provider(&self) -> &Arc<ReferenceProvider> {
        &self.provider
    }
}

impl IdentifiedProvider for ReferenceCounterSlots {
    fn provider_id(&self) -> &str {
        PROVIDER_ID
    }
}

impl RollbackCounterSlotFactory for ReferenceCounterSlots {
    fn rollback_protection(&self) -> RollbackProtection {
        RollbackProtection::ProtectedSoftwareCounter
    }

    fn provision_slot(&self, activation_id: &str) -> Result<CounterSlot, ProviderError> {
        let existing = {
            let mut inner = self.provider.lock()?;
            let fault = ReferenceProvider::take_fault(&mut inner, FaultPoint::ProvisionCounter);
            ReferenceProvider::apply_before_fault(fault)?;
            inner
                .counters
                .get(activation_id)
                .map(|record| record.counter_id.clone())
        };
        if let Some(counter_id) = existing {
            // Rediscovery after an interrupted attempt: never reset, never
            // replace, and never lose the provider-generated identity.
            return Ok(CounterSlot::new(
                PROVIDER_ID,
                Arc::clone(&self.provider) as Arc<dyn RollbackCounterProvider>,
                CounterHandle::from_provider(PROVIDER_ID, activation_id),
                counter_id,
                ProvisionOutcome::Discovered,
            ));
        }
        let created = self.provider.create_counter(activation_id)?;
        Ok(CounterSlot::new(
            PROVIDER_ID,
            Arc::clone(&self.provider) as Arc<dyn RollbackCounterProvider>,
            created.handle,
            created.counter_id,
            ProvisionOutcome::Created,
        ))
    }

    fn discover_slot(&self, activation_id: &str) -> Result<Option<CounterSlot>, ProviderError> {
        let mut inner = self.provider.lock()?;
        let fault = ReferenceProvider::take_fault(&mut inner, FaultPoint::ProvisionCounter);
        ReferenceProvider::apply_before_fault(fault)?;
        let counter_id = inner
            .counters
            .get(activation_id)
            .map(|record| record.counter_id.clone());
        match counter_id {
            Some(counter_id) => Ok(Some(CounterSlot::new(
                PROVIDER_ID,
                Arc::clone(&self.provider) as Arc<dyn RollbackCounterProvider>,
                CounterHandle::from_provider(PROVIDER_ID, activation_id),
                counter_id,
                ProvisionOutcome::Discovered,
            ))),
            None => Ok(None),
        }
    }

    fn open_slot(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterSlot, ProviderError> {
        let handle = self.provider.open_counter(activation_id, counter_id)?;
        Ok(CounterSlot::new(
            PROVIDER_ID,
            Arc::clone(&self.provider) as Arc<dyn RollbackCounterProvider>,
            handle,
            counter_id,
            ProvisionOutcome::Discovered,
        ))
    }

    fn release_slot(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterReleaseReceipt, ProviderError> {
        match self.provider.open_counter(activation_id, counter_id) {
            Ok(handle) => self.provider.destroy_counter(&handle)?,
            Err(ProviderError::Permanent {
                code: PermanentCode::CounterMissing,
                ..
            }) => {}
            Err(other) => return Err(other),
        }
        CounterReleaseReceipt::from_absence_probe(
            PROVIDER_ID,
            activation_id,
            counter_id,
            self.provider.open_counter(activation_id, counter_id),
        )
    }
}

/// Resolves the reference `provider_id` for both device keys and counters.
#[derive(Debug, Clone)]
pub struct ReferenceProviderRegistry {
    provider: Arc<ReferenceProvider>,
    slots: Arc<ReferenceCounterSlots>,
}

impl ReferenceProviderRegistry {
    pub fn new(provider: Arc<ReferenceProvider>) -> Self {
        let slots = Arc::new(ReferenceCounterSlots::new(Arc::clone(&provider)));
        Self { provider, slots }
    }

    pub fn provider(&self) -> &Arc<ReferenceProvider> {
        &self.provider
    }

    pub fn slots(&self) -> &Arc<ReferenceCounterSlots> {
        &self.slots
    }
}

impl DeviceKeyRegistry for ReferenceProviderRegistry {
    fn resolve_device_keys(
        &self,
        provider_id: &str,
    ) -> Result<Arc<dyn DeviceKeyProvider>, ProviderError> {
        if provider_id != PROVIDER_ID {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "unknown device-key provider_id",
            ));
        }
        Ok(Arc::clone(&self.provider) as Arc<dyn DeviceKeyProvider>)
    }

    fn resolve_state_signer(
        &self,
        provider_id: &str,
    ) -> Result<Arc<dyn StateSigner>, ProviderError> {
        if provider_id != PROVIDER_ID {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "unknown state-signer provider_id",
            ));
        }
        Ok(Arc::clone(&self.provider) as Arc<dyn StateSigner>)
    }
}

impl RollbackCounterRegistry for ReferenceProviderRegistry {
    fn resolve_counters(
        &self,
        provider_id: &str,
    ) -> Result<Arc<dyn RollbackCounterSlotFactory>, ProviderError> {
        if provider_id != PROVIDER_ID {
            return Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "unknown rollback-counter provider_id",
            ));
        }
        Ok(Arc::clone(&self.slots) as Arc<dyn RollbackCounterSlotFactory>)
    }
}

impl PlatformAttestation for ReferenceProvider {
    fn attest(&self, challenge: &[u8]) -> Result<AttestationObject, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::Attest);
        Self::apply_before_fault(fault)?;
        Ok(AttestationObject {
            format: "reference".to_string(),
            evidence: Sha256::digest(challenge).to_vec(),
        })
    }

    fn verify_local(
        &self,
        challenge: &[u8],
        object: &AttestationObject,
        _policy: &AttestationPolicy,
    ) -> Result<AttestationResult, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::VerifyAttestation);
        Self::apply_before_fault(fault)?;
        if object.format != "reference" || object.evidence != Sha256::digest(challenge).as_slice() {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "reference attestation mismatch",
            ));
        }
        Ok(AttestationResult {
            level: AttestationLevel::None,
            crl_as_of: None,
        })
    }
}

impl TimeSource for ReferenceProvider {
    fn now(&self) -> Result<TimeSnapshot, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::ReadTime);
        Self::apply_before_fault(fault)?;
        Ok(inner.time)
    }
}

impl BootSource for ReferenceProvider {
    fn boot_id(&self) -> Result<String, ProviderError> {
        let mut inner = self.lock()?;
        let fault = Self::take_fault(&mut inner, FaultPoint::ReadBootId);
        Self::apply_before_fault(fault)?;
        Ok(inner.boot_id.clone())
    }
}

fn purpose_name(purpose: KeyPurpose) -> &'static str {
    match purpose {
        KeyPurpose::Identity => "identity",
        KeyPurpose::LicenseBinding => "license-binding",
        KeyPurpose::StateSigning => "state-signing",
    }
}

fn purpose_tag(purpose: KeyPurpose) -> u8 {
    match purpose {
        KeyPurpose::Identity => 1,
        KeyPurpose::LicenseBinding => 2,
        KeyPurpose::StateSigning => 3,
    }
}

fn hex_prefix(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        output.push(char::from(HEX[usize::from(byte >> 4)]));
        output.push(char::from(HEX[usize::from(byte & 0x0f)]));
    }
    output
}
