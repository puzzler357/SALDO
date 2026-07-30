#![cfg(windows)]

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use license_core::storage::{
    state_active_path, DurableStore, StoreError, StoreErrorKind, WriterGuard, LICENSE_ACTIVE,
    POLICY_ACTIVE,
};
use license_core::{
    sha256_hex, ArtifactVerifier, CheckpointEngine, CheckpointHook, CheckpointPlan, ConfirmedSet,
    CoreError, CoreErrorCode, RecoveryBindings, VerifiedLicense, VerifiedPolicy,
};
use license_core_platform::{
    CounterHandle, DeviceKeyProvider, KeyHandle, KeyPurpose, RollbackCounterProvider, StateSigner,
};
use license_core_reference::ReferenceProvider;
use license_core_windows::WindowsDurableStore;
use license_protocol::{
    assemble_signed, canonicalize, derive_device_id, derive_key_id, LicenseState, StatePayload,
    STATE_SCHEMA_VERSION,
};

const ACTIVATION_ID: &str = "550e8400-e29b-41d4-a716-446655440000";
const LICENSE_ID: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const INITIAL_POLICY: &[u8] = b"policy:0";
const NEXT_POLICY: &[u8] = b"policy:1";

static TEMP_DIRECTORY_SEQUENCE: AtomicU64 = AtomicU64::new(0);

#[derive(Debug)]
struct TestDirectory {
    path: PathBuf,
}

impl TestDirectory {
    fn new() -> io::Result<Self> {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let base = std::env::temp_dir();

        for _ in 0..1_024 {
            let sequence = TEMP_DIRECTORY_SEQUENCE.fetch_add(1, Ordering::Relaxed);
            let path = base.join(format!(
                "license-core-windows-{}-{timestamp}-{sequence}",
                std::process::id()
            ));
            match fs::create_dir(&path) {
                Ok(()) => return Ok(Self { path }),
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
                Err(error) => return Err(error),
            }
        }

        Err(io::Error::new(
            io::ErrorKind::AlreadyExists,
            "could not allocate a unique durable-store test directory",
        ))
    }

    fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TestDirectory {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

#[derive(Debug)]
struct TestVerifier;

impl ArtifactVerifier for TestVerifier {
    fn verify_policy(&self, bytes: &[u8]) -> Result<VerifiedPolicy, CoreError> {
        let text = std::str::from_utf8(bytes)
            .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "policy UTF-8"))?;
        let policy_sequence = text
            .strip_prefix("policy:")
            .and_then(|value| value.parse::<u64>().ok())
            .ok_or_else(|| CoreError::new(CoreErrorCode::TamperDetected, "invalid test policy"))?;
        Ok(VerifiedPolicy {
            policy_sequence,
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
                .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "license revision"))?,
            license_epoch: parts[3]
                .parse()
                .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "license epoch"))?,
            payload: None,
        })
    }
}

struct Fixture {
    root: TestDirectory,
    provider: ReferenceProvider,
    verifier: TestVerifier,
    counter: CounterHandle,
    state_key: KeyHandle,
    bindings: RecoveryBindings,
    initial_state: StatePayload,
}

impl Fixture {
    fn new() -> Self {
        let root = TestDirectory::new().expect("temporary test directory");
        let provider = ReferenceProvider::new();
        let identity_key = provider
            .generate_key("installation-a", KeyPurpose::Identity)
            .expect("identity key");
        let identity_public = provider
            .public_key(&identity_key)
            .expect("identity public key");
        let device_id = derive_device_id(&identity_public).expect("device ID");

        let state_key = provider
            .generate_key(ACTIVATION_ID, KeyPurpose::StateSigning)
            .expect("state key");
        let state_public = provider.public_key(&state_key).expect("state public key");
        let state_key_id = derive_key_id(&state_public).expect("state key ID");
        let created = provider
            .create_counter(ACTIVATION_ID)
            .expect("reference counter");

        let license = initial_license();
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
            policy_sha256: sha256_hex(INITIAL_POLICY),
            counter_id: created.counter_id.clone(),
            state_counter: 0,
            license_state: LicenseState::Initialized,
            pending_anomaly: None,
            boot_id: "reference-boot-0".to_string(),
            last_effective_time: "2026-07-28T09:00:00Z".to_string(),
            last_monotonic: 0,
        };
        let state = sign_state(&provider, &state_key, &initial_state);
        let store = WindowsDurableStore::open(root.path()).expect("open Windows durable store");
        let state_path = state_active_path(LICENSE_ID);
        seed_bootstrap(
            &store,
            [
                (LICENSE_ACTIVE, license.as_slice()),
                (POLICY_ACTIVE, INITIAL_POLICY),
                (state_path.as_str(), state.as_slice()),
            ],
        )
        .expect("seed bootstrap generation through DurableStore");
        drop(store);

        Self {
            root,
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

    fn open_store(&self) -> WindowsDurableStore {
        WindowsDurableStore::open(self.root.path()).expect("reopen Windows durable store")
    }

    fn engine<'a, S>(
        &'a self,
        store: &'a S,
    ) -> CheckpointEngine<'a, S, ReferenceProvider, TestVerifier>
    where
        S: DurableStore,
    {
        CheckpointEngine::new(
            store,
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
            license_bytes: Some(next_license()),
            policy_bytes: Some(NEXT_POLICY.to_vec()),
        }
    }
}

fn seed_bootstrap<'a>(
    store: &impl DurableStore,
    files: impl IntoIterator<Item = (&'a str, &'a [u8])>,
) -> Result<(), StoreError> {
    for (path, bytes) in files {
        store.create_new(path)?;
        store.write_all(path, bytes)?;
        store.fsync_file(path)?;
    }
    store.fsync_directory()
}

struct FaultAfterMutation<S> {
    inner: S,
    fail_after: Option<usize>,
    mutation_count: AtomicUsize,
}

impl<S> FaultAfterMutation<S> {
    fn counting(inner: S) -> Self {
        Self {
            inner,
            fail_after: None,
            mutation_count: AtomicUsize::new(0),
        }
    }

    fn crashing(inner: S, fail_after: usize) -> Self {
        Self {
            inner,
            fail_after: Some(fail_after),
            mutation_count: AtomicUsize::new(0),
        }
    }

    fn mutation_count(&self) -> usize {
        self.mutation_count.load(Ordering::Relaxed)
    }

    fn after_mutation<T>(&self, result: Result<T, StoreError>) -> Result<T, StoreError> {
        let value = result?;
        let operation = self.mutation_count.fetch_add(1, Ordering::Relaxed) + 1;
        if self.fail_after == Some(operation) {
            return Err(StoreError::new(
                StoreErrorKind::SimulatedCrash,
                format!("simulated crash after durable-store mutation {operation}"),
            ));
        }
        Ok(value)
    }
}

impl<S> DurableStore for FaultAfterMutation<S>
where
    S: DurableStore,
{
    fn try_writer_lock(&self) -> Result<Box<dyn WriterGuard + '_>, StoreError> {
        self.inner.try_writer_lock()
    }

    fn read_limited(&self, path: &str, limit: usize) -> Result<Option<Vec<u8>>, StoreError> {
        self.inner.read_limited(path, limit)
    }

    fn create_new(&self, path: &str) -> Result<(), StoreError> {
        self.after_mutation(self.inner.create_new(path))
    }

    fn write_all(&self, path: &str, bytes: &[u8]) -> Result<(), StoreError> {
        self.after_mutation(self.inner.write_all(path, bytes))
    }

    fn fsync_file(&self, path: &str) -> Result<(), StoreError> {
        self.after_mutation(self.inner.fsync_file(path))
    }

    fn rename_replace(&self, from: &str, to: &str) -> Result<(), StoreError> {
        self.after_mutation(self.inner.rename_replace(from, to))
    }

    fn remove_if_exists(&self, path: &str) -> Result<bool, StoreError> {
        self.after_mutation(self.inner.remove_if_exists(path))
    }

    fn fsync_directory(&self) -> Result<(), StoreError> {
        self.after_mutation(self.inner.fsync_directory())
    }
}

#[test]
fn checkpoint_survives_store_reopen() {
    let fixture = Fixture::new();
    let store = fixture.open_store();
    let confirmed = fixture
        .engine(&store)
        .checkpoint(fixture.renewal_plan())
        .expect("checkpoint");
    assert_generation(&confirmed, 1, "checkpoint");
    drop(store);

    let reopened = fixture.open_store();
    let recovered = fixture
        .engine(&reopened)
        .recover()
        .expect("recover after reopening store");
    assert_generation(&recovered, 1, "reopen");
}

#[test]
fn crash_after_each_store_mutation_recovers_generation_zero_or_one() {
    let baseline = Fixture::new();
    let counting_store = FaultAfterMutation::counting(baseline.open_store());
    baseline
        .engine(&counting_store)
        .checkpoint(baseline.renewal_plan())
        .expect("baseline checkpoint");
    let mutation_count = counting_store.mutation_count();
    assert!(
        mutation_count >= 10,
        "checkpoint mutation matrix unexpectedly small: {mutation_count}"
    );
    drop(counting_store);

    for crash_after in 1..=mutation_count {
        let fixture = Fixture::new();
        let crashing_store = FaultAfterMutation::crashing(fixture.open_store(), crash_after);
        let error = fixture
            .engine(&crashing_store)
            .checkpoint(fixture.renewal_plan())
            .expect_err("fault decorator must interrupt checkpoint");
        assert_eq!(
            error.code,
            CoreErrorCode::SimulatedCrash,
            "wrong error at mutation {crash_after}"
        );
        drop(crashing_store);

        let reopened = fixture.open_store();
        let recovered = fixture.engine(&reopened).recover().unwrap_or_else(|error| {
            panic!("recovery failed after store mutation {crash_after}: {error}")
        });
        match recovered.counter_value {
            0 => assert_generation(&recovered, 0, &format!("mutation {crash_after}")),
            1 => assert_generation(&recovered, 1, &format!("mutation {crash_after}")),
            generation => {
                panic!("unexpected generation {generation} after mutation {crash_after}")
            }
        }
    }
}

#[derive(Debug)]
struct CrashAfterIncrement;

impl CheckpointHook for CrashAfterIncrement {
    fn after_increment_command(&self) -> Result<(), CoreError> {
        Err(CoreError::new(
            CoreErrorCode::SimulatedCrash,
            "simulated process death immediately after counter increment",
        ))
    }
}

#[test]
fn crash_immediately_after_counter_increment_promotes_pending_on_reopen() {
    let fixture = Fixture::new();
    let store = fixture.open_store();
    let error = fixture
        .engine(&store)
        .checkpoint_with_hook(fixture.renewal_plan(), &CrashAfterIncrement)
        .expect_err("checkpoint hook must simulate a crash");
    assert_eq!(error.code, CoreErrorCode::SimulatedCrash);
    assert_eq!(
        fixture
            .provider
            .read(&fixture.counter)
            .expect("read incremented counter"),
        1
    );
    drop(store);

    let reopened = fixture.open_store();
    let recovered = fixture
        .engine(&reopened)
        .recover()
        .expect("recover pending generation after increment");
    assert_generation(&recovered, 1, "post-increment hook");
}

fn assert_generation(confirmed: &ConfirmedSet, generation: u64, context: &str) {
    assert_eq!(
        confirmed.counter_value, generation,
        "counter generation mismatch ({context})"
    );
    assert_eq!(
        confirmed.state.state_counter, generation,
        "state generation mismatch ({context})"
    );

    match generation {
        0 => {
            assert_eq!(confirmed.state.license_revision, 1, "{context}");
            assert_eq!(confirmed.state.policy_sequence, 0, "{context}");
            assert_eq!(confirmed.license_bytes, initial_license(), "{context}");
            assert_eq!(confirmed.policy_bytes, INITIAL_POLICY, "{context}");
        }
        1 => {
            assert_eq!(confirmed.state.license_revision, 2, "{context}");
            assert_eq!(confirmed.state.policy_sequence, 1, "{context}");
            assert_eq!(confirmed.license_bytes, next_license(), "{context}");
            assert_eq!(confirmed.policy_bytes, NEXT_POLICY, "{context}");
        }
        other => panic!("unsupported test generation {other} ({context})"),
    }
}

fn initial_license() -> Vec<u8> {
    format!("license:{LICENSE_ID}:1:3").into_bytes()
}

fn next_license() -> Vec<u8> {
    format!("license:{LICENSE_ID}:2:4").into_bytes()
}

fn sign_state(
    provider: &ReferenceProvider,
    state_key: &KeyHandle,
    state: &StatePayload,
) -> Vec<u8> {
    let canonical = canonicalize(state).expect("canonical state");
    let signature = provider
        .sign_state(state_key, &canonical)
        .expect("state signature");
    assemble_signed(state, &signature).expect("signed state")
}
