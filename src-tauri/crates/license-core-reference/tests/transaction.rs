use license_core::storage::{
    state_active_path, state_pending_path, DurableStore, LICENSE_ACTIVE, LICENSE_PENDING,
    POLICY_ACTIVE,
};
use license_core::{
    sha256_hex, ActivationJournal, ArtifactVerifier, CheckpointEngine, CheckpointHook,
    CheckpointPlan, CoreError, CoreErrorCode, LeaseAuthority, LeaseErrorCode, RecoveryBindings,
    VerifiedLicense, VerifiedPolicy,
};
use license_core_platform::{
    CounterHandle, CreatedCounter, DeviceKeyProvider, KeyHandle, KeyPurpose, ProviderError,
    RollbackCounterProvider, StateSigner,
};
use license_core_reference::{FaultAction, FaultPoint, MemoryDurableStore, ReferenceProvider};
use license_protocol::{
    assemble_signed, canonicalize, derive_device_id, derive_key_id, LicenseState, StatePayload,
    STATE_SCHEMA_VERSION,
};

const ACTIVATION_ID: &str = "550e8400-e29b-41d4-a716-446655440000";
const LICENSE_ID: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

#[derive(Debug)]
struct TestVerifier;

impl ArtifactVerifier for TestVerifier {
    fn verify_policy(&self, bytes: &[u8]) -> Result<VerifiedPolicy, CoreError> {
        let text = std::str::from_utf8(bytes)
            .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "policy UTF-8"))?;
        let sequence = text
            .strip_prefix("policy:")
            .and_then(|value| value.parse::<u64>().ok())
            .ok_or_else(|| CoreError::new(CoreErrorCode::TamperDetected, "invalid test policy"))?;
        Ok(VerifiedPolicy {
            policy_sequence: sequence,
            payload: None,
        })
    }

    fn verify_license(
        &self,
        bytes: &[u8],
        _policy: &VerifiedPolicy,
    ) -> Result<VerifiedLicense, CoreError> {
        let text = std::str::from_utf8(bytes)
            .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "license UTF-8"))?;
        let parts: Vec<_> = text.split(':').collect();
        if parts.len() != 4 || parts[0] != "license" {
            return Err(CoreError::new(
                CoreErrorCode::TamperDetected,
                "invalid test license",
            ));
        }
        Ok(VerifiedLicense {
            license_id: parts[1].to_string(),
            license_revision: parts[2]
                .parse()
                .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "revision"))?,
            license_epoch: parts[3]
                .parse()
                .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "epoch"))?,
            payload: None,
        })
    }
}

struct Fixture {
    store: MemoryDurableStore,
    provider: ReferenceProvider,
    verifier: TestVerifier,
    counter: license_core_platform::CounterHandle,
    state_key: license_core_platform::KeyHandle,
    bindings: RecoveryBindings,
    initial_state: StatePayload,
}

struct CounterOnly<'a>(&'a ReferenceProvider);

impl RollbackCounterProvider for CounterOnly<'_> {
    fn create_counter(&self, activation_id: &str) -> Result<CreatedCounter, ProviderError> {
        self.0.create_counter(activation_id)
    }

    fn open_counter(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterHandle, ProviderError> {
        self.0.open_counter(activation_id, counter_id)
    }

    fn discover_counter(&self, counter_id: &str) -> Result<Option<CounterHandle>, ProviderError> {
        self.0.discover_counter(counter_id)
    }

    fn counter_id(&self, handle: &CounterHandle) -> Result<String, ProviderError> {
        self.0.counter_id(handle)
    }

    fn read(&self, handle: &CounterHandle) -> Result<u64, ProviderError> {
        self.0.read(handle)
    }

    fn increment_once(&self, handle: &CounterHandle) -> Result<(), ProviderError> {
        self.0.increment_once(handle)
    }

    fn destroy_counter(&self, handle: &CounterHandle) -> Result<(), ProviderError> {
        self.0.destroy_counter(handle)
    }
}

struct SignerOnly<'a>(&'a ReferenceProvider);

impl StateSigner for SignerOnly<'_> {
    fn sign_state(
        &self,
        handle: &KeyHandle,
        canonical_bytes: &[u8],
    ) -> Result<Vec<u8>, ProviderError> {
        self.0.sign_state(handle, canonical_bytes)
    }

    fn verify_state(
        &self,
        public_key: &[u8],
        canonical_bytes: &[u8],
        signature: &[u8],
    ) -> Result<(), ProviderError> {
        self.0.verify_state(public_key, canonical_bytes, signature)
    }
}

impl Fixture {
    fn new() -> Self {
        let provider = ReferenceProvider::new();
        let identity_key = provider
            .generate_key("installation-a", KeyPurpose::Identity)
            .expect("identity key");
        let identity_public = provider.public_key(&identity_key).expect("identity public");
        let device_id = derive_device_id(&identity_public).expect("device ID");

        let state_key = provider
            .generate_key(ACTIVATION_ID, KeyPurpose::StateSigning)
            .expect("state key");
        let state_public = provider.public_key(&state_key).expect("state public");
        let state_key_id = derive_key_id(&state_public).expect("state key ID");
        let created = provider
            .create_counter(ACTIVATION_ID)
            .expect("reference counter");

        let policy = b"policy:0".to_vec();
        let license = format!("license:{LICENSE_ID}:1:3").into_bytes();
        let initial_state = StatePayload {
            schema_version: STATE_SCHEMA_VERSION,
            activation_id: ACTIVATION_ID.to_string(),
            device_id: device_id.clone(),
            state_key_id: state_key_id.clone(),
            license_id: LICENSE_ID.to_string(),
            license_revision: 1,
            license_epoch: 3,
            license_sha256: sha256_hex(&license),
            policy_sequence: 0,
            policy_sha256: sha256_hex(&policy),
            counter_id: created.counter_id.clone(),
            state_counter: 0,
            license_state: LicenseState::Initialized,
            pending_anomaly: None,
            boot_id: "reference-boot-0".to_string(),
            last_effective_time: "2026-07-28T09:00:00Z".to_string(),
            last_monotonic: 0,
        };
        let state_bytes = sign_state(&provider, &state_key, &initial_state);
        let store = MemoryDurableStore::new();
        store
            .seed_durable([
                (LICENSE_ACTIVE.to_string(), license),
                (POLICY_ACTIVE.to_string(), policy),
                (state_active_path(LICENSE_ID), state_bytes),
            ])
            .expect("seed durable store");

        Self {
            store,
            provider,
            verifier: TestVerifier,
            counter: created.handle,
            state_key,
            bindings: RecoveryBindings {
                activation_id: ACTIVATION_ID.to_string(),
                device_id,
                state_key_id,
                license_id: LICENSE_ID.to_string(),
                counter_id: created.counter_id,
                state_public_key: state_public,
            },
            initial_state,
        }
    }

    fn engine(&self) -> CheckpointEngine<'_, MemoryDurableStore, ReferenceProvider, TestVerifier> {
        CheckpointEngine::new(
            &self.store,
            &self.provider,
            &self.verifier,
            &self.counter,
            &self.state_key,
            &self.bindings,
        )
    }

    fn renewal_plan(&self) -> CheckpointPlan {
        let mut next_state = self.initial_state.clone();
        next_state.license_state = LicenseState::Normal;
        next_state.last_monotonic = 1;
        CheckpointPlan {
            next_state,
            license_bytes: Some(format!("license:{LICENSE_ID}:2:4").into_bytes()),
            policy_bytes: Some(b"policy:1".to_vec()),
        }
    }
}

#[test]
fn checkpoint_accepts_separate_counter_and_state_signer_types() {
    let fixture = Fixture::new();
    let counter_provider = CounterOnly(&fixture.provider);
    let state_signer = SignerOnly(&fixture.provider);
    let engine = CheckpointEngine::new_with_providers(
        &fixture.store,
        &counter_provider,
        &state_signer,
        &fixture.verifier,
        &fixture.counter,
        &fixture.state_key,
        &fixture.bindings,
    );

    let confirmed = engine
        .checkpoint(fixture.renewal_plan())
        .expect("checkpoint with independently typed providers");
    assert_eq!(confirmed.counter_value, 1);
    assert_eq!(
        engine
            .recover()
            .expect("recover with independently typed providers")
            .counter_value,
        1
    );
}

#[test]
fn mismatched_state_signing_key_is_rejected_before_counter_increment() {
    let fixture = Fixture::new();
    let wrong_key = fixture
        .provider
        .generate_key(ACTIVATION_ID, KeyPurpose::LicenseBinding)
        .expect("wrong-purpose key");
    let engine = CheckpointEngine::new(
        &fixture.store,
        &fixture.provider,
        &fixture.verifier,
        &fixture.counter,
        &wrong_key,
        &fixture.bindings,
    );

    assert_eq!(
        engine
            .checkpoint(fixture.renewal_plan())
            .expect_err("mismatched signer/key binding")
            .code,
        CoreErrorCode::TamperDetected
    );
    assert_eq!(
        fixture
            .provider
            .read(&fixture.counter)
            .expect("counter remains readable"),
        0
    );
}

#[test]
fn mismatched_verified_license_id_is_rejected_before_writes_or_counter_increment() {
    let fixture = Fixture::new();
    let mut plan = fixture.renewal_plan();
    plan.license_bytes = Some(b"license:9f1c0d32-1fb2-4a17-b663-237d871a1ba4:2:4".to_vec());

    assert_eq!(
        fixture
            .engine()
            .checkpoint(plan)
            .expect_err("a different license ID cannot enter this activation")
            .code,
        CoreErrorCode::StateBindingMismatch
    );
    assert_eq!(
        fixture
            .provider
            .read(&fixture.counter)
            .expect("counter remains readable"),
        0
    );
    assert!(fixture
        .store
        .current_file(LICENSE_PENDING)
        .expect("pending license lookup")
        .is_none());
}

#[test]
fn recovery_can_share_the_activation_writer_session_for_the_same_store_only() {
    let fixture = Fixture::new();
    let writer = ActivationJournal::new(&fixture.store)
        .lock()
        .expect("activation writer");
    assert_eq!(
        fixture
            .engine()
            .recover_with_activation_writer(&writer)
            .expect("recover inside activation writer session")
            .counter_value,
        0
    );

    let other_store = MemoryDurableStore::new();
    let other_writer = ActivationJournal::new(&other_store)
        .lock()
        .expect("other activation writer");
    assert_eq!(
        fixture
            .engine()
            .recover_with_activation_writer(&other_writer)
            .expect_err("writer for another store must be rejected")
            .code,
        CoreErrorCode::InvalidState
    );
}

#[test]
fn checkpoint_uses_pending_increment_and_state_last_promotion() {
    let fixture = Fixture::new();
    let confirmed = fixture
        .engine()
        .checkpoint(fixture.renewal_plan())
        .expect("checkpoint");
    assert_eq!(confirmed.counter_value, 1);
    assert_eq!(confirmed.state.state_counter, 1);
    assert_eq!(confirmed.state.license_revision, 2);
    assert_eq!(confirmed.state.policy_sequence, 1);
    assert_eq!(
        confirmed.license_bytes,
        format!("license:{LICENSE_ID}:2:4").into_bytes()
    );
    assert_eq!(confirmed.policy_bytes, b"policy:1");

    let operations = fixture.store.operations().expect("operation log");
    let rename_targets: Vec<_> = operations
        .iter()
        .filter_map(|operation| match operation {
            license_core_reference::StoreOperation::Rename { to, .. } => Some(to.as_str()),
            _ => None,
        })
        .collect();
    let state_active = state_active_path(LICENSE_ID);
    assert!(
        rename_targets.ends_with(&[POLICY_ACTIVE, LICENSE_ACTIVE, state_active.as_str()]),
        "policy/license must promote before state: {rename_targets:?}"
    );
}

#[test]
fn crash_after_every_store_operation_recovers_old_or_new_exact_set() {
    let baseline = Fixture::new();
    baseline
        .engine()
        .checkpoint(baseline.renewal_plan())
        .expect("baseline checkpoint");
    let operation_count = baseline.store.operation_count().expect("operation count");
    assert!(operation_count >= 15, "matrix unexpectedly small");

    for crash_after in 1..=operation_count {
        let fixture = Fixture::new();
        fixture
            .store
            .set_crash_after_operation(crash_after)
            .expect("set crash point");
        let error = fixture
            .engine()
            .checkpoint(fixture.renewal_plan())
            .expect_err("injected crash must interrupt checkpoint");
        assert_eq!(
            error.code,
            CoreErrorCode::SimulatedCrash,
            "crash point {crash_after}"
        );
        fixture
            .store
            .simulate_process_crash()
            .expect("restore durable snapshot");
        let recovered = fixture
            .engine()
            .recover()
            .unwrap_or_else(|error| panic!("recovery failed at {crash_after}: {error}"));
        match recovered.counter_value {
            0 => {
                assert_eq!(recovered.state.license_revision, 1);
                assert_eq!(recovered.state.policy_sequence, 0);
            }
            1 => {
                assert_eq!(recovered.state.license_revision, 2);
                assert_eq!(recovered.state.policy_sequence, 1);
            }
            other => panic!("unexpected generation {other} at crash point {crash_after}"),
        }
    }
}

#[derive(Debug)]
struct CrashAfterIncrement;

impl CheckpointHook for CrashAfterIncrement {
    fn after_increment_command(&self) -> Result<(), CoreError> {
        Err(CoreError::new(
            CoreErrorCode::SimulatedCrash,
            "simulated process death after increment",
        ))
    }
}

#[test]
fn crash_immediately_after_increment_recovers_pending_generation() {
    let fixture = Fixture::new();
    let error = fixture
        .engine()
        .checkpoint_with_hook(fixture.renewal_plan(), &CrashAfterIncrement)
        .expect_err("hook simulates crash");
    assert_eq!(error.code, CoreErrorCode::SimulatedCrash);
    fixture
        .store
        .simulate_process_crash()
        .expect("simulate process restart");
    let recovered = fixture.engine().recover().expect("recover pending");
    assert_eq!(recovered.counter_value, 1);
    assert_eq!(recovered.state.license_revision, 2);
    assert_eq!(recovered.state.policy_sequence, 1);
}

#[test]
fn increment_error_with_committed_counter_promotes_after_recovery_read() {
    let fixture = Fixture::new();
    fixture
        .provider
        .inject_fault(
            FaultPoint::IncrementCounter,
            FaultAction::IncrementCommittedThenTransient,
        )
        .expect("inject committed transient");
    let recovered = fixture
        .engine()
        .checkpoint(fixture.renewal_plan())
        .expect("post-read confirms commit");
    assert_eq!(recovered.counter_value, 1);
    assert_eq!(recovered.state.license_revision, 2);
}

#[test]
fn rollback_and_artifact_mismatch_classify_fail_closed() {
    let fixture = Fixture::new();
    fixture
        .provider
        .force_counter_value(ACTIVATION_ID, 1)
        .expect("advance counter externally");
    assert_eq!(
        fixture.engine().recover().expect_err("old state").code,
        CoreErrorCode::StateRollbackDetected
    );

    let fixture = Fixture::new();
    let mut snapshot = fixture.store.durable_snapshot().expect("snapshot");
    snapshot.remove(LICENSE_ACTIVE);
    fixture
        .store
        .seed_durable(snapshot)
        .expect("remove license artifact");
    assert_eq!(
        fixture
            .engine()
            .recover()
            .expect_err("missing artifact")
            .code,
        CoreErrorCode::ArtifactStateMismatch
    );
}

#[test]
fn multiple_byte_distinct_confirmed_states_are_ambiguous() {
    let fixture = Fixture::new();
    let mut alternate = fixture.initial_state.clone();
    alternate.last_monotonic = 1;
    let alternate_bytes = sign_state(&fixture.provider, &fixture.state_key, &alternate);
    let mut snapshot = fixture.store.durable_snapshot().expect("snapshot");
    snapshot.insert(state_pending_path(LICENSE_ID), alternate_bytes);
    fixture
        .store
        .seed_durable(snapshot)
        .expect("seed ambiguous pending");
    assert_eq!(
        fixture
            .engine()
            .recover()
            .expect_err("ambiguous state")
            .code,
        CoreErrorCode::AmbiguousConfirmedState
    );
}

#[test]
fn writer_lock_is_exclusive_and_released_by_raii() {
    let fixture = Fixture::new();
    let guard = fixture.store.try_writer_lock().expect("first writer");
    assert_eq!(
        fixture.engine().recover().expect_err("second writer").code,
        CoreErrorCode::WriterBusy
    );
    drop(guard);
    fixture.engine().recover().expect("writer lock released");
}

#[test]
fn checkpoint_failure_after_revocation_never_restores_old_lease() {
    let fixture = Fixture::new();
    let leases = LeaseAuthority::new([0x44; 32]);
    let old = leases.issue("reports", 10, 1_000).expect("old lease");

    leases
        .invalidate_all_before_io()
        .expect("epoch advances before storage I/O");
    fixture
        .store
        .set_crash_after_operation(1)
        .expect("crash on first I/O");
    assert_eq!(
        fixture
            .engine()
            .checkpoint(fixture.renewal_plan())
            .expect_err("checkpoint fails")
            .code,
        CoreErrorCode::SimulatedCrash
    );
    assert_eq!(
        leases
            .validate(&old, "reports", 11)
            .expect_err("old lease stays revoked"),
        LeaseErrorCode::StaleEpoch
    );
}

fn sign_state(
    provider: &ReferenceProvider,
    state_key: &license_core_platform::KeyHandle,
    state: &StatePayload,
) -> Vec<u8> {
    let canonical = canonicalize(state).expect("canonical state");
    let signature = provider
        .sign_state(state_key, &canonical)
        .expect("state signature");
    assemble_signed(state, &signature).expect("signed state")
}
