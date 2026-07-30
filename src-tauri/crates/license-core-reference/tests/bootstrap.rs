//! Generation-0 bootstrap, resumable provisioning and reactivation coverage.
//!
//! Everything here runs against the deterministic reference provider and the
//! in-memory durable store, so each scenario can be interrupted at an exact
//! operation and replayed.

use std::sync::Arc;

use license_core::storage::{
    state_pending_path, DurableStore, ACTIVATION_ACTIVE, ACTIVATION_INTENT, ACTIVATION_PENDING,
    LICENSE_PENDING, POLICY_PENDING,
};
use license_core::{
    encode_activation_record, open_committed_activation, parse_activation_record,
    provision_installation_identity, provision_staged_activation, release_retired_activation,
    sha256_hex, witness_bootstrap_commit, ActivationCommitAuthorization, ActivationJournal,
    ActivationRecordV1, BootstrapCommitEvidence, CommittedActivationV1, CoreErrorCode,
    FirstInstallationRecovery, InstallationSlotV1, KeyResourceRefV1, StagedActivationV1,
    ACTIVATION_RECORD_VERSION,
};
use license_core_platform::{
    DeviceKeyProvider, DeviceKeyRegistry, KeyPurpose, ProvisionOutcome, RollbackCounterProvider,
    RollbackCounterRegistry, StateSigner,
};
use license_core_reference::{
    FaultAction, FaultPoint, MemoryDurableStore, ReferenceProvider, ReferenceProviderRegistry,
    PROVIDER_ID,
};
use license_protocol::{
    assemble_signed, canonicalize, LicenseState, StatePayload, STATE_SCHEMA_VERSION,
};

const INSTALLATION_ID: &str = "5f3ebefa-858d-4d88-a61b-e65df680d99b";
const ACTIVATION_A: &str = "550e8400-e29b-41d4-a716-446655440000";
const ACTIVATION_B: &str = "67e55044-10b1-426f-9247-bb680e5fe0c8";
const LICENSE_A: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const LICENSE_B: &str = "9f1c0d32-1fb2-4a17-b663-237d871a1ba4";

struct Harness {
    store: MemoryDurableStore,
    registry: ReferenceProviderRegistry,
    provider: Arc<ReferenceProvider>,
}

impl Harness {
    fn new() -> Self {
        let provider = Arc::new(ReferenceProvider::new());
        Self {
            store: MemoryDurableStore::new(),
            registry: ReferenceProviderRegistry::new(Arc::clone(&provider)),
            provider,
        }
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

fn ready_installation(device_id: &str) -> InstallationSlotV1 {
    InstallationSlotV1::Ready {
        installation_id: INSTALLATION_ID.to_string(),
        identity_key: key_ref(format!("license-core/{INSTALLATION_ID}/identity")),
        device_id: device_id.to_string(),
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

/// Runs the full plan → provision → artifact → record sequence for one
/// activation, leaving every artifact staged as a pending file.
fn stage_generation_0(
    harness: &Harness,
    base: ActivationRecordV1,
    activation_id: &str,
    license_id: &str,
) -> Generation0 {
    let mut record = base;
    record.staging = Some(staging_plan(activation_id));

    let installation =
        provision_installation_identity(&record, harness.keys()).expect("identity provisioning");
    record.installation = ready_installation(&installation.device_id);

    let provisioned =
        provision_staged_activation(&record, harness.keys(), harness.counters()).expect("staging");
    record.staging = Some(StagedActivationV1::ResourcesReady {
        resources: provisioned.resources.clone(),
    });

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
    let canonical = canonicalize(&state).expect("canonical state");
    let signature = harness
        .provider
        .sign_state(&provisioned.state_signing_key, &canonical)
        .expect("sign generation 0");
    let state_bytes = assemble_signed(&state, &signature).expect("signed state");

    record.retired = record.committed.take();
    record.committed = Some(CommittedActivationV1 {
        resources: provisioned.resources,
        license_id: license_id.to_string(),
    });
    record.staging = None;

    Generation0 {
        record,
        license,
        policy,
        state: state_bytes,
        state_public_key: provisioned.state_public_key,
        device_id: installation.device_id,
    }
}

fn write_pending_artifacts(store: &MemoryDurableStore, generation: &Generation0) {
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
        store.create_new(&path).expect("create pending");
        store.write_all(&path, &bytes).expect("write pending");
        store.fsync_file(&path).expect("flush pending");
    }
    store.fsync_directory().expect("flush directory");
}

fn witness<'a>(
    harness: &'a Harness,
    generation: &'a Generation0,
    counter: &'a license_core_platform::CounterSlot,
) -> BootstrapCommitEvidence<'a, MemoryDurableStore, ReferenceProvider> {
    BootstrapCommitEvidence {
        store: &harness.store,
        record: &generation.record,
        counter,
        state_signer: harness.provider.as_ref(),
        state_public_key: &generation.state_public_key,
        device_id: &generation.device_id,
    }
}

#[test]
fn first_installation_commits_generation_zero_end_to_end() {
    let harness = Harness::new();
    let journal = ActivationJournal::new(&harness.store);

    let writer = journal.lock().expect("writer");
    writer
        .begin_first_installation(&planned_installation())
        .expect("stage one");
    let generation = stage_generation_0(&harness, planned_installation(), ACTIVATION_A, LICENSE_A);
    write_pending_artifacts(&harness.store, &generation);
    writer
        .prepare_record(&generation.record)
        .expect("prepare committed record");

    let counter = open_committed_activation(&generation.record, harness.keys(), harness.counters())
        .expect("open committed")
        .counter;
    let proof = witness_bootstrap_commit(witness(&harness, &generation, &counter))
        .expect("cross-artifact witness");
    assert_eq!(proof.counter_value(), 0);
    assert_eq!(proof.activation_id(), ACTIVATION_A);
    assert_eq!(proof.state_sha256(), sha256_hex(&generation.state));

    writer
        .commit_prepared(
            &generation.record,
            ActivationCommitAuthorization::bootstrap(&proof),
        )
        .expect("generation-0 commit");
    drop(writer);

    assert_eq!(
        parse_activation_record(
            &harness
                .store
                .current_file(ACTIVATION_ACTIVE)
                .expect("active read")
                .expect("active exists")
        )
        .expect("active record"),
        generation.record
    );
    assert!(
        harness
            .store
            .current_file(ACTIVATION_INTENT)
            .expect("intent read")
            .is_none(),
        "a committed first installation must consume its stage-one intent"
    );
}

#[test]
fn commit_witness_rejects_wrong_record_generation_and_missing_artifacts() {
    let harness = Harness::new();
    let generation = stage_generation_0(&harness, planned_installation(), ACTIVATION_A, LICENSE_A);
    let counter = open_committed_activation(&generation.record, harness.keys(), harness.counters())
        .expect("open committed")
        .counter;

    // No durable state artifact yet.
    assert_eq!(
        witness_bootstrap_commit(witness(&harness, &generation, &counter))
            .expect_err("state artifact is absent")
            .code,
        CoreErrorCode::ArtifactStateMismatch
    );

    write_pending_artifacts(&harness.store, &generation);
    let proof = witness_bootstrap_commit(witness(&harness, &generation, &counter))
        .expect("witness with artifacts");

    // A witness is bound to exact record bytes.
    let mut other = generation.record.clone();
    other.staging = Some(staging_plan(ACTIVATION_B));
    let writer = ActivationJournal::new(&harness.store)
        .lock()
        .expect("writer");
    writer.prepare_record(&other).expect("prepare other record");
    assert_eq!(
        writer
            .commit_prepared(&other, ActivationCommitAuthorization::bootstrap(&proof))
            .expect_err("witness covers different bytes")
            .code,
        CoreErrorCode::StateBindingMismatch
    );
    drop(writer);

    // A counter that already advanced is not generation 0.
    harness
        .provider
        .force_counter_value(ACTIVATION_A, 1)
        .expect("advance counter");
    assert_eq!(
        witness_bootstrap_commit(witness(&harness, &generation, &counter))
            .expect_err("counter is no longer generation 0")
            .code,
        CoreErrorCode::CounterRollbackOrReset
    );
}

#[test]
fn interrupted_counter_provisioning_rediscovers_the_same_identity() {
    let harness = Harness::new();
    let mut record = planned_installation();
    let installation =
        provision_installation_identity(&record, harness.keys()).expect("identity provisioning");
    record.installation = ready_installation(&installation.device_id);
    record.staging = Some(staging_plan(ACTIVATION_A));

    let first =
        provision_staged_activation(&record, harness.keys(), harness.counters()).expect("first");
    let counter_id = first.resources.counter.counter_id.clone();
    assert_eq!(first.counter.outcome(), ProvisionOutcome::Created);
    drop(first);

    // The process died before the counter_id reached durable metadata. The plan
    // is still `Planned`, so provisioning runs again.
    let second =
        provision_staged_activation(&record, harness.keys(), harness.counters()).expect("resume");
    assert_eq!(second.counter.outcome(), ProvisionOutcome::Discovered);
    assert_eq!(second.resources.counter.counter_id, counter_id);
    assert_eq!(second.counter.read().expect("generation"), 0);

    // Keys are rediscovered rather than regenerated.
    assert_eq!(
        license_core_platform::provision_device_key(
            harness.provider.as_ref(),
            ACTIVATION_A,
            KeyPurpose::StateSigning,
        )
        .expect("resume key")
        .1,
        ProvisionOutcome::Discovered
    );
}

#[test]
fn resumed_provisioning_never_reuses_a_committed_or_advanced_counter() {
    let harness = Harness::new();
    let generation = stage_generation_0(&harness, planned_installation(), ACTIVATION_A, LICENSE_A);

    // Staging a second activation must allocate a distinct slot while the
    // committed activation keeps its own.
    let mut record = generation.record.clone();
    record.staging = Some(staging_plan(ACTIVATION_B));
    let staged =
        provision_staged_activation(&record, harness.keys(), harness.counters()).expect("stage B");
    assert_ne!(
        staged.resources.counter.counter_id,
        generation
            .record
            .committed
            .as_ref()
            .expect("committed")
            .resources
            .counter
            .counter_id
    );
    let committed =
        open_committed_activation(&generation.record, harness.keys(), harness.counters())
            .expect("committed slot stays live");
    assert_eq!(committed.counter.read().expect("committed generation"), 0);

    // A staged slot that somehow reports a used generation is refused.
    harness
        .provider
        .force_counter_value(ACTIVATION_B, 4)
        .expect("advance staged counter");
    assert_eq!(
        provision_staged_activation(&record, harness.keys(), harness.counters())
            .expect_err("staged counter must be unused")
            .code,
        CoreErrorCode::CounterRollbackOrReset
    );
}

#[test]
fn staged_provisioning_reports_transient_provider_failures() {
    let harness = Harness::new();
    let mut record = planned_installation();
    let installation =
        provision_installation_identity(&record, harness.keys()).expect("identity provisioning");
    record.installation = ready_installation(&installation.device_id);
    record.staging = Some(staging_plan(ACTIVATION_A));

    harness
        .provider
        .inject_fault(FaultPoint::ProvisionCounter, FaultAction::TransientBefore)
        .expect("inject transient");
    assert_eq!(
        provision_staged_activation(&record, harness.keys(), harness.counters())
            .expect_err("transient provisioning failure")
            .code,
        CoreErrorCode::TemporarilyUnavailable
    );

    // Retrying after the transient condition clears still yields one slot.
    let resumed =
        provision_staged_activation(&record, harness.keys(), harness.counters()).expect("retry");
    assert_eq!(resumed.counter.outcome(), ProvisionOutcome::Created);
}

#[test]
fn retirement_cleanup_requires_and_accepts_provider_release_receipts() {
    let harness = Harness::new();
    let first = stage_generation_0(&harness, planned_installation(), ACTIVATION_A, LICENSE_A);
    let second = stage_generation_0(&harness, first.record.clone(), ACTIVATION_B, LICENSE_B);
    let retired = second.record.retired.clone().expect("retired slot");
    assert_eq!(retired.resources.activation_id, ACTIVATION_A);

    harness
        .store
        .seed_durable([(
            ACTIVATION_ACTIVE.to_string(),
            encode_activation_record(&second.record).expect("record bytes"),
        )])
        .expect("seed reactivated record");

    let receipt = release_retired_activation(&second.record, harness.keys(), harness.counters())
        .expect("release retired resources");
    assert_eq!(receipt.activation_id(), ACTIVATION_A);
    assert_eq!(
        receipt.counter().counter_id(),
        retired.resources.counter.counter_id
    );
    assert_eq!(receipt.binding_key().purpose(), KeyPurpose::LicenseBinding);
    assert_eq!(
        receipt.state_signing_key().purpose(),
        KeyPurpose::StateSigning
    );

    // The provider really destroyed them.
    assert!(harness
        .provider
        .open_key(ACTIVATION_A, KeyPurpose::StateSigning)
        .is_err());
    assert!(harness
        .provider
        .open_counter(ACTIVATION_A, &retired.resources.counter.counter_id)
        .is_err());

    // Releasing again is idempotent, which makes cleanup crash-resumable.
    release_retired_activation(&second.record, harness.keys(), harness.counters())
        .expect("release is idempotent");

    let writer = ActivationJournal::new(&harness.store)
        .lock()
        .expect("writer");
    let cleaned = writer
        .prepare_retirement_cleanup(&receipt)
        .expect("prepare cleanup");
    assert!(cleaned.retired.is_none());
    writer
        .commit_prepared(
            &cleaned,
            ActivationCommitAuthorization::retirement(&receipt),
        )
        .expect("cleanup commit");
    drop(writer);

    let durable = parse_activation_record(
        &harness
            .store
            .current_file(ACTIVATION_ACTIVE)
            .expect("active read")
            .expect("active exists"),
    )
    .expect("durable record");
    assert!(durable.retired.is_none());
    assert_eq!(
        durable
            .committed
            .expect("committed")
            .resources
            .activation_id,
        ACTIVATION_B
    );

    // The committed activation's own resources survived cleanup.
    open_committed_activation(
        &durable_record(&harness),
        harness.keys(),
        harness.counters(),
    )
    .expect("committed activation is intact");
}

fn durable_record(harness: &Harness) -> ActivationRecordV1 {
    parse_activation_record(
        &harness
            .store
            .current_file(ACTIVATION_ACTIVE)
            .expect("active read")
            .expect("active exists"),
    )
    .expect("durable record")
}

#[test]
fn first_installation_crash_matrix_never_commits_a_partial_activation() {
    let planned = planned_installation();

    // Establish the operation count of an uninterrupted stage one plus record
    // preparation and commit.
    let baseline = Harness::new();
    let baseline_journal = ActivationJournal::new(&baseline.store);
    let baseline_writer = baseline_journal.lock().expect("writer");
    baseline_writer
        .begin_first_installation(&planned)
        .expect("stage one");
    let baseline_generation =
        stage_generation_0(&baseline, planned.clone(), ACTIVATION_A, LICENSE_A);
    write_pending_artifacts(&baseline.store, &baseline_generation);
    baseline_writer
        .prepare_record(&baseline_generation.record)
        .expect("prepare");
    let counter = open_committed_activation(
        &baseline_generation.record,
        baseline.keys(),
        baseline.counters(),
    )
    .expect("open committed")
    .counter;
    let proof = witness_bootstrap_commit(witness(&baseline, &baseline_generation, &counter))
        .expect("witness");
    baseline_writer
        .commit_prepared(
            &baseline_generation.record,
            ActivationCommitAuthorization::bootstrap(&proof),
        )
        .expect("commit");
    let operation_count = baseline.store.operation_count().expect("operation count");
    drop(baseline_writer);
    assert!(operation_count > 10, "bootstrap must exercise many steps");

    for crash_after in 1..=operation_count {
        let harness = Harness::new();
        harness
            .store
            .set_crash_after_operation(crash_after)
            .expect("set crash");
        let journal = ActivationJournal::new(&harness.store);
        let writer = journal.lock().expect("writer");

        let outcome = run_first_installation(&harness, &writer, &planned);
        drop(writer);
        harness.store.simulate_process_crash().expect("crash");

        let recovered = ActivationJournal::new(&harness.store)
            .lock()
            .expect("recovery writer")
            .recover_record()
            .expect("recovery must classify every crash point");

        match recovered.active {
            Some(active) => {
                // A crash injected *after* the promoting rename leaves the
                // commit durable while the caller only learns the outcome is
                // unknown. What must never happen is a partial commit.
                let committed = active.committed.expect("committed activation");
                assert_eq!(committed.resources.activation_id, ACTIVATION_A);
                assert_eq!(committed.license_id, LICENSE_A);
                assert!(
                    active.staging.is_none() && active.retired.is_none(),
                    "crash point {crash_after} committed a partial activation"
                );
            }
            None => {
                assert!(
                    outcome.is_err(),
                    "crash point {crash_after} reported success without an active record"
                );
                // Nothing is authoritative, and the fragment is always
                // classified rather than left ambiguous.
                assert!(
                    matches!(
                        recovered.first_installation,
                        Some(
                            FirstInstallationRecovery::InterruptedIntent
                                | FirstInstallationRecovery::Unfinished(_)
                        )
                    ) || recovered.first_installation.is_none(),
                    "crash point {crash_after} left an unclassified fragment"
                );
                ActivationJournal::new(&harness.store)
                    .lock()
                    .expect("cleanup writer")
                    .discard_first_installation_intent()
                    .expect("repair");
                assert!(harness
                    .store
                    .current_file(ACTIVATION_PENDING)
                    .expect("pending read")
                    .is_none());
                assert!(harness
                    .store
                    .current_file(ACTIVATION_INTENT)
                    .expect("intent read")
                    .is_none());
            }
        }
    }
}

fn run_first_installation(
    harness: &Harness,
    writer: &license_core::ActivationWriter<'_, MemoryDurableStore>,
    planned: &ActivationRecordV1,
) -> Result<(), license_core::CoreError> {
    writer.begin_first_installation(planned)?;
    let generation = stage_generation_0(harness, planned.clone(), ACTIVATION_A, LICENSE_A);
    write_pending_artifacts_checked(&harness.store, &generation)?;
    writer.prepare_record(&generation.record)?;
    let counter =
        open_committed_activation(&generation.record, harness.keys(), harness.counters())?.counter;
    let proof = witness_bootstrap_commit(witness(harness, &generation, &counter))?;
    writer.commit_prepared(
        &generation.record,
        ActivationCommitAuthorization::bootstrap(&proof),
    )
}

fn write_pending_artifacts_checked(
    store: &MemoryDurableStore,
    generation: &Generation0,
) -> Result<(), license_core::CoreError> {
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
        store
            .create_new(&path)
            .map_err(license_core::CoreError::from_store)?;
        store
            .write_all(&path, &bytes)
            .map_err(license_core::CoreError::from_store)?;
        store
            .fsync_file(&path)
            .map_err(license_core::CoreError::from_store)?;
    }
    store
        .fsync_directory()
        .map_err(license_core::CoreError::from_store)
}
