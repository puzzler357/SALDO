#![cfg(windows)]

//! Generation-0 bootstrap and reactivation against the real Windows store.
//!
//! The memory-store matrix proves the algorithm. This one proves it survives
//! the Win32 create-new/flush/replace/remove path, retained pending handles and
//! a genuine store reopen — nothing is reverted to a snapshot between attempts,
//! so recovery sees exactly what the filesystem kept.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use license_core::storage::{
    state_pending_path, DurableStore, StoreError, StoreErrorKind, WriterGuard, ACTIVATION_ACTIVE,
    ACTIVATION_INTENT, ACTIVATION_PENDING, LICENSE_PENDING, POLICY_PENDING,
};
use license_core::{
    open_committed_activation, provision_installation_identity, provision_staged_activation,
    release_retired_activation, sha256_hex, witness_activation_commit, witness_bootstrap_commit,
    ActivationCommitAuthorization, ActivationCommitEvidence, ActivationJournal, ActivationRecordV1,
    ArtifactVerifier, BootstrapCommitEvidence, CheckpointEngine, CommittedActivationV1, CoreError,
    CoreErrorCode, FirstInstallationRecovery, InstallationSlotV1, KeyResourceRefV1,
    RecoveryBindings, StagedActivationV1, VerifiedLicense, VerifiedPolicy,
    ACTIVATION_RECORD_VERSION,
};
use license_core_platform::{
    DeviceKeyProvider, DeviceKeyRegistry, KeyPurpose, ProvisionOutcome, RollbackCounterProvider,
    RollbackCounterRegistry, RollbackCounterSlotFactory, StateSigner,
};
use license_core_reference::{ReferenceProvider, ReferenceProviderRegistry, PROVIDER_ID};
use license_core_windows::WindowsDurableStore;
use license_protocol::{
    assemble_signed, canonicalize, LicenseState, StatePayload, STATE_SCHEMA_VERSION,
};

const INSTALLATION_ID: &str = "5f3ebefa-858d-4d88-a61b-e65df680d99b";
const ACTIVATION_A: &str = "550e8400-e29b-41d4-a716-446655440000";
const ACTIVATION_B: &str = "67e55044-10b1-426f-9247-bb680e5fe0c8";
const LICENSE_A: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const LICENSE_B: &str = "9f1c0d32-1fb2-4a17-b663-237d871a1ba4";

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
                "license-core-bootstrap-{}-{timestamp}-{sequence}",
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
            "could not allocate a unique bootstrap test directory",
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

/// Fails the caller immediately after a chosen store mutation has really
/// happened, which is the durable-state equivalent of losing the process there.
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

impl<S: DurableStore> DurableStore for FaultAfterMutation<S> {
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

struct Harness {
    root: TestDirectory,
    registry: ReferenceProviderRegistry,
    provider: Arc<ReferenceProvider>,
}

impl Harness {
    fn new() -> Self {
        let provider = Arc::new(ReferenceProvider::new());
        Self {
            root: TestDirectory::new().expect("temporary bootstrap directory"),
            registry: ReferenceProviderRegistry::new(Arc::clone(&provider)),
            provider,
        }
    }

    fn open_store(&self) -> WindowsDurableStore {
        WindowsDurableStore::open(self.root.path()).expect("open Windows durable store")
    }

    /// The store places artifacts in its own subdirectory of the app-data root.
    fn artifact_directory(&self) -> PathBuf {
        self.root.path().join("license-core")
    }

    fn artifact_exists(&self, name: &str) -> bool {
        self.artifact_directory().join(name).exists()
    }

    fn keys(&self) -> &dyn DeviceKeyRegistry {
        &self.registry
    }

    fn counters(&self) -> &dyn RollbackCounterRegistry {
        &self.registry
    }
}

fn key_ref(alias: String) -> KeyResourceRefV1 {
    KeyResourceRefV1 {
        provider_id: PROVIDER_ID.to_string(),
        alias,
    }
}

fn planned_installation() -> ActivationRecordV1 {
    ActivationRecordV1 {
        record_version: ACTIVATION_RECORD_VERSION,
        installation: InstallationSlotV1::Planned {
            installation_id: INSTALLATION_ID.to_string(),
            identity_key: key_ref(format!("license-core/{INSTALLATION_ID}/identity")),
        },
        committed: None,
        staging: None,
        retired: None,
    }
}

fn staging_plan(activation_id: &str) -> StagedActivationV1 {
    StagedActivationV1::Planned {
        activation_id: activation_id.to_string(),
        binding_key: key_ref(format!("license-core/{activation_id}/license-binding")),
        state_signing_key: key_ref(format!("license-core/{activation_id}/state-signing")),
        counter_provider_id: PROVIDER_ID.to_string(),
    }
}

struct Generation0 {
    record: ActivationRecordV1,
    license: Vec<u8>,
    policy: Vec<u8>,
    state: Vec<u8>,
    state_public_key: Vec<u8>,
    device_id: String,
}

fn stage_generation_0(
    harness: &Harness,
    base: ActivationRecordV1,
    activation_id: &str,
    license_id: &str,
) -> Result<Generation0, CoreError> {
    let mut record = base;
    record.staging = Some(staging_plan(activation_id));

    let installation = provision_installation_identity(&record, harness.keys())?;
    record.installation = InstallationSlotV1::Ready {
        installation_id: INSTALLATION_ID.to_string(),
        identity_key: key_ref(format!("license-core/{INSTALLATION_ID}/identity")),
        device_id: installation.device_id.clone(),
    };

    let provisioned = provision_staged_activation(&record, harness.keys(), harness.counters())?;
    let license = format!("license:{license_id}:1:3").into_bytes();
    let policy = b"policy:0".to_vec();
    let state = StatePayload {
        schema_version: STATE_SCHEMA_VERSION,
        activation_id: activation_id.to_string(),
        device_id: installation.device_id.clone(),
        state_key_id: provisioned.resources.state_key_id.clone(),
        license_id: license_id.to_string(),
        license_revision: 1,
        license_epoch: 3,
        license_sha256: sha256_hex(&license),
        policy_sequence: 0,
        policy_sha256: sha256_hex(&policy),
        counter_id: provisioned.resources.counter.counter_id.clone(),
        state_counter: 0,
        license_state: LicenseState::Initialized,
        pending_anomaly: None,
        boot_id: "reference-boot-0".to_string(),
        last_effective_time: "2026-07-28T09:00:00Z".to_string(),
        last_monotonic: 0,
    };
    let canonical = canonicalize(&state).map_err(|error| {
        CoreError::new(CoreErrorCode::InvalidState, format!("canonical: {error}"))
    })?;
    let signature = harness
        .provider
        .sign_state(&provisioned.state_signing_key, &canonical)
        .map_err(CoreError::from_provider)?;
    let state_bytes = assemble_signed(&state, &signature).map_err(|error| {
        CoreError::new(CoreErrorCode::InvalidState, format!("assemble: {error}"))
    })?;

    record.retired = record.committed.take();
    record.committed = Some(CommittedActivationV1 {
        resources: provisioned.resources,
        license_id: license_id.to_string(),
    });
    record.staging = None;

    Ok(Generation0 {
        record,
        license,
        policy,
        state: state_bytes,
        state_public_key: provisioned.state_public_key,
        device_id: installation.device_id,
    })
}

fn write_pending_artifacts<S: DurableStore>(
    store: &S,
    generation: &Generation0,
) -> Result<(), CoreError> {
    let license_id = &generation
        .record
        .committed
        .as_ref()
        .expect("committed")
        .license_id;
    for (path, bytes) in [
        (POLICY_PENDING.to_string(), generation.policy.clone()),
        (LICENSE_PENDING.to_string(), generation.license.clone()),
        (state_pending_path(license_id), generation.state.clone()),
    ] {
        store.create_new(&path).map_err(CoreError::from_store)?;
        store
            .write_all(&path, &bytes)
            .map_err(CoreError::from_store)?;
        store.fsync_file(&path).map_err(CoreError::from_store)?;
    }
    store.fsync_directory().map_err(CoreError::from_store)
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
                .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "revision"))?,
            license_epoch: parts[3]
                .parse()
                .map_err(|_| CoreError::new(CoreErrorCode::TamperDetected, "epoch"))?,
            payload: None,
        })
    }
}

/// Runs the checkpoint engine's own recovery over a committed generation-0
/// bootstrap.
///
/// This is what a controller does before its first check: it turns the
/// bootstrap's pending artifacts into the confirmed active set, and it is the
/// only thing that proves the activation record and the artifacts agree.
fn confirm_generation_0<S: DurableStore>(
    harness: &Harness,
    store: &S,
    generation: &Generation0,
) -> Result<(), CoreError> {
    let committed = generation
        .record
        .committed
        .as_ref()
        .expect("committed activation");
    let provisioned =
        open_committed_activation(&generation.record, harness.keys(), harness.counters())?;
    let bindings = RecoveryBindings {
        activation_id: committed.resources.activation_id.clone(),
        device_id: generation.device_id.clone(),
        state_key_id: committed.resources.state_key_id.clone(),
        license_id: committed.license_id.clone(),
        counter_id: committed.resources.counter.counter_id.clone(),
        state_public_key: generation.state_public_key.clone(),
    };
    let engine = CheckpointEngine::new_with_providers(
        store,
        provisioned.counter.provider(),
        harness.provider.as_ref(),
        &TestVerifier,
        provisioned.counter.handle(),
        &provisioned.state_signing_key,
        &bindings,
    );
    let confirmed = engine.recover()?;
    if confirmed.counter_value != 0 || confirmed.state.state_counter != 0 {
        return Err(CoreError::new(
            CoreErrorCode::StateBindingMismatch,
            "bootstrap did not confirm generation 0",
        ));
    }
    Ok(())
}

/// The whole first installation, from stage-one intent to the witnessed commit
/// and the confirmed generation-0 artifact set.
fn run_first_installation<S: DurableStore>(
    harness: &Harness,
    store: &S,
) -> Result<Generation0, CoreError> {
    let journal = ActivationJournal::new(store);
    let writer = journal.lock()?;
    writer.begin_first_installation(&planned_installation())?;
    let generation = stage_generation_0(harness, planned_installation(), ACTIVATION_A, LICENSE_A)?;
    write_pending_artifacts(store, &generation)?;
    writer.prepare_record(&generation.record)?;
    let counter =
        open_committed_activation(&generation.record, harness.keys(), harness.counters())?.counter;
    let proof = witness_bootstrap_commit(BootstrapCommitEvidence {
        store,
        record: &generation.record,
        counter: &counter,
        state_signer: harness.provider.as_ref(),
        state_public_key: &generation.state_public_key,
        device_id: &generation.device_id,
    })?;
    writer.commit_prepared(
        &generation.record,
        ActivationCommitAuthorization::bootstrap(&proof),
    )?;
    drop(writer);
    confirm_generation_0(harness, store, &generation)?;
    Ok(generation)
}

#[test]
fn first_installation_survives_a_windows_store_reopen() {
    let harness = Harness::new();
    let store = harness.open_store();
    let generation = run_first_installation(&harness, &store).expect("first installation");
    drop(store);

    let reopened = harness.open_store();
    let recovered = ActivationJournal::new(&reopened)
        .lock()
        .expect("writer")
        .recover_record()
        .expect("recover after reopen");
    assert_eq!(recovered.active, Some(generation.record));
    assert!(recovered.first_installation.is_none());
    assert!(
        !harness.artifact_exists(ACTIVATION_INTENT),
        "the committed installation must not keep its stage-one intent on disk"
    );
    assert!(harness.artifact_exists(ACTIVATION_ACTIVE));
}

#[test]
fn crash_after_each_store_mutation_never_commits_a_partial_installation() {
    let baseline = Harness::new();
    let counting = FaultAfterMutation::counting(baseline.open_store());
    run_first_installation(&baseline, &counting).expect("baseline first installation");
    let mutation_count = counting.mutation_count();
    assert!(
        mutation_count >= 15,
        "bootstrap mutation matrix unexpectedly small: {mutation_count}"
    );
    drop(counting);

    for crash_after in 1..=mutation_count {
        let harness = Harness::new();
        let crashing = FaultAfterMutation::crashing(harness.open_store(), crash_after);
        let outcome = run_first_installation(&harness, &crashing);
        drop(crashing);

        let reopened = harness.open_store();
        let recovered = ActivationJournal::new(&reopened)
            .lock()
            .expect("recovery writer")
            .recover_record()
            .unwrap_or_else(|error| {
                panic!("recovery failed after store mutation {crash_after}: {error}")
            });

        match recovered.active {
            Some(active) => {
                let committed = active
                    .committed
                    .unwrap_or_else(|| panic!("mutation {crash_after} committed no activation"));
                assert_eq!(committed.resources.activation_id, ACTIVATION_A);
                assert_eq!(committed.license_id, LICENSE_A);
                assert!(
                    active.staging.is_none() && active.retired.is_none(),
                    "mutation {crash_after} committed a partial activation"
                );
            }
            None => {
                assert!(
                    outcome.is_err(),
                    "mutation {crash_after} reported success without an active record"
                );
                assert!(
                    matches!(
                        recovered.first_installation,
                        Some(
                            FirstInstallationRecovery::InterruptedIntent
                                | FirstInstallationRecovery::Unfinished(_)
                        )
                    ) || recovered.first_installation.is_none(),
                    "mutation {crash_after} left an unclassified fragment"
                );
                ActivationJournal::new(&reopened)
                    .lock()
                    .expect("cleanup writer")
                    .discard_first_installation_intent()
                    .unwrap_or_else(|error| {
                        panic!("repair failed after store mutation {crash_after}: {error}")
                    });
                assert!(
                    !harness.artifact_exists(ACTIVATION_INTENT),
                    "mutation {crash_after} left an intent behind after repair"
                );
                assert!(
                    !harness.artifact_exists(ACTIVATION_PENDING),
                    "mutation {crash_after} left a pending record behind after repair"
                );
                assert!(
                    !harness.artifact_exists(ACTIVATION_ACTIVE),
                    "mutation {crash_after} made a partial installation authoritative"
                );
            }
        }
    }
}

#[test]
fn an_interrupted_installation_resumes_onto_the_same_resources() {
    let harness = Harness::new();

    // Interrupt at the very first mutation after the intent is durable, so the
    // identity key may already exist while nothing else does.
    let crashing = FaultAfterMutation::crashing(harness.open_store(), 4);
    let interrupted = run_first_installation(&harness, &crashing);
    assert!(interrupted.is_err(), "the decorator must interrupt the run");
    drop(crashing);

    let reopened = harness.open_store();
    let recovered = ActivationJournal::new(&reopened)
        .lock()
        .expect("writer")
        .recover_record()
        .expect("classify interrupted installation");
    assert!(recovered.active.is_none());
    assert!(recovered.first_installation.is_some());
    drop(reopened);

    // Resuming with the same plan rediscovers rather than duplicating.
    let store = harness.open_store();
    let resumed = run_first_installation(&harness, &store).expect("resumed installation");
    drop(store);

    let committed = resumed.record.committed.as_ref().expect("committed");
    assert_eq!(committed.resources.activation_id, ACTIVATION_A);
    assert_eq!(
        license_core_platform::provision_device_key(
            harness.provider.as_ref(),
            INSTALLATION_ID,
            KeyPurpose::Identity,
        )
        .expect("identity resolution")
        .1,
        ProvisionOutcome::Discovered,
        "the resumed run must not have created a second identity key"
    );
    assert_eq!(
        harness
            .registry
            .slots()
            .provision_slot(ACTIVATION_A)
            .expect("counter slot")
            .counter_id(),
        committed.resources.counter.counter_id,
        "the resumed run must keep the original counter identity"
    );
}

#[test]
fn reactivation_retires_and_releases_the_previous_activation_on_disk() {
    let harness = Harness::new();
    let store = harness.open_store();
    let first = run_first_installation(&harness, &store).expect("first installation");

    // Stage and commit a second generation-0 activation.
    let second = stage_generation_0(&harness, first.record.clone(), ACTIVATION_B, LICENSE_B)
        .expect("stage reactivation");
    let journal = ActivationJournal::new(&store);
    let writer = journal.lock().expect("writer");
    write_pending_artifacts(&store, &second).expect("write reactivation artifacts");
    writer
        .prepare_record(&second.record)
        .expect("prepare reactivation record");
    let counter = open_committed_activation(&second.record, harness.keys(), harness.counters())
        .expect("open staged committed")
        .counter;
    let proof = witness_activation_commit(ActivationCommitEvidence {
        store: &store,
        record: &second.record,
        counter: &counter,
        state_signer: harness.provider.as_ref(),
        state_public_key: &second.state_public_key,
        device_id: &second.device_id,
        expected_state_counter: 0,
    })
    .expect("reactivation witness");
    // Reactivation is not a bootstrap: an active record already exists, so
    // the commit uses the generation witness, not the bootstrap witness.
    writer
        .commit_prepared(
            &second.record,
            ActivationCommitAuthorization::generation(&proof),
        )
        .expect("reactivation commit");
    drop(writer);

    let retired = second.record.retired.clone().expect("retired slot");
    assert_eq!(retired.resources.activation_id, ACTIVATION_A);

    // Cleanup needs provider-verified release, then drops the locators.
    let receipt = release_retired_activation(&second.record, harness.keys(), harness.counters())
        .expect("release retired resources");
    let writer = journal.lock().expect("cleanup writer");
    let cleaned = writer
        .prepare_retirement_cleanup(&receipt)
        .expect("prepare cleanup");
    writer
        .commit_prepared(
            &cleaned,
            ActivationCommitAuthorization::retirement(&receipt),
        )
        .expect("cleanup commit");
    drop(writer);
    drop(store);

    let reopened = harness.open_store();
    let recovered = ActivationJournal::new(&reopened)
        .lock()
        .expect("writer")
        .recover_record()
        .expect("recover after cleanup");
    let active = recovered.active.expect("active record");
    assert!(active.retired.is_none());
    assert_eq!(
        active.committed.expect("committed").resources.activation_id,
        ACTIVATION_B
    );

    assert!(
        harness
            .provider
            .open_key(ACTIVATION_A, KeyPurpose::StateSigning)
            .is_err(),
        "retired state-signing key must be gone"
    );
    assert!(
        harness
            .provider
            .open_counter(ACTIVATION_A, &retired.resources.counter.counter_id)
            .is_err(),
        "retired counter must be gone"
    );
    assert!(
        harness
            .provider
            .open_key(ACTIVATION_B, KeyPurpose::StateSigning)
            .is_ok(),
        "the committed activation's own key must survive cleanup"
    );
}
