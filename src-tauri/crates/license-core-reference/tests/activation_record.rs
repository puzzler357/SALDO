use license_core::storage::{
    ACTIVATION_ACTIVE, ACTIVATION_INTENT, ACTIVATION_PENDING, ACTIVATION_PENDING_SENTINEL,
    LICENSE_ACTIVE, LICENSE_PENDING,
};
use license_core::{
    encode_activation_intent, encode_activation_pending_sentinel, encode_activation_record,
    parse_activation_record, AbandonedActivationPending, ActivationCommitAuthorization,
    ActivationIntentV1, ActivationJournal, ActivationPendingSentinelV1, ActivationRecordV1,
    ActivationResourcesV1, CommittedActivationV1, CoreErrorCode, CounterResourceRefV1,
    FirstInstallationRecovery, InstallationSlotV1, KeyResourceRefV1, StagedActivationV1,
    ACTIVATION_RECORD_VERSION, MAX_ACTIVATION_RECORD_BYTES,
};
use license_core_reference::MemoryDurableStore;

const INSTALLATION_ID: &str = "5f3ebefa-858d-4d88-a61b-e65df680d99b";
const ACTIVATION_A: &str = "550e8400-e29b-41d4-a716-446655440000";
const ACTIVATION_B: &str = "67e55044-10b1-426f-9247-bb680e5fe0c8";
const ACTIVATION_C: &str = "73b32c13-a9db-4a84-9c2e-f17c10725f20";
const LICENSE_A: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const LICENSE_B: &str = "9f1c0d32-1fb2-4a17-b663-237d871a1ba4";
const LICENSE_C: &str = "a45c78c1-86f8-4ed1-b1ab-919a79f3fd2e";
const KEY_PROVIDER: &str = "windows-cng-p256-platform";
const COUNTER_PROVIDER: &str = "windows-tpm2-nv";

fn key(alias: String) -> KeyResourceRefV1 {
    KeyResourceRefV1 {
        provider_id: KEY_PROVIDER.to_string(),
        alias,
    }
}

fn resources(activation_id: &str, suffix: &str) -> ActivationResourcesV1 {
    ActivationResourcesV1 {
        activation_id: activation_id.to_string(),
        binding_key: key(format!("license-core/{activation_id}/license-binding")),
        state_signing_key: key(format!("license-core/{activation_id}/state-signing")),
        state_key_id: format!("{suffix:0<32}"),
        counter: CounterResourceRefV1 {
            provider_id: COUNTER_PROVIDER.to_string(),
            counter_id: format!("tpm-nv:01000010:{suffix}"),
        },
    }
}

fn installation() -> InstallationSlotV1 {
    InstallationSlotV1::Ready {
        installation_id: INSTALLATION_ID.to_string(),
        identity_key: key(format!("license-core/{INSTALLATION_ID}/identity")),
        device_id: "11".repeat(32),
    }
}

fn committed_record(activation_id: &str, license_id: &str, suffix: &str) -> ActivationRecordV1 {
    ActivationRecordV1 {
        record_version: ACTIVATION_RECORD_VERSION,
        installation: installation(),
        committed: Some(CommittedActivationV1 {
            resources: resources(activation_id, suffix),
            license_id: license_id.to_string(),
        }),
        staging: None,
        retired: None,
    }
}

fn first_installation_record() -> ActivationRecordV1 {
    ActivationRecordV1 {
        record_version: ACTIVATION_RECORD_VERSION,
        installation: InstallationSlotV1::Planned {
            installation_id: INSTALLATION_ID.to_string(),
            identity_key: key(format!("license-core/{INSTALLATION_ID}/identity")),
        },
        committed: None,
        staging: None,
        retired: None,
    }
}

#[test]
fn activation_record_codec_is_strict_and_versioned() {
    let record = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    let bytes = encode_activation_record(&record).expect("encode activation record");
    assert_eq!(
        parse_activation_record(&bytes).expect("strict activation record"),
        record
    );

    let text = std::str::from_utf8(&bytes).expect("record UTF-8");
    let duplicate = text.replacen(
        "\"record_version\":1",
        "\"record_version\":1,\"record_version\":1",
        1,
    );
    assert_eq!(
        parse_activation_record(duplicate.as_bytes())
            .expect_err("duplicate key")
            .code,
        CoreErrorCode::TamperDetected
    );

    let mut trailing = bytes.clone();
    trailing.extend_from_slice(b" trailing");
    assert_eq!(
        parse_activation_record(&trailing)
            .expect_err("trailing bytes")
            .code,
        CoreErrorCode::TamperDetected
    );
    let mut bom = b"\xef\xbb\xbf".to_vec();
    bom.extend_from_slice(&bytes);
    assert_eq!(
        parse_activation_record(&bom).expect_err("BOM").code,
        CoreErrorCode::TamperDetected
    );
    assert_eq!(
        parse_activation_record(&vec![b' '; MAX_ACTIVATION_RECORD_BYTES + 1])
            .expect_err("oversized record")
            .code,
        CoreErrorCode::TamperDetected
    );

    let future_bytes = text
        .replacen("\"record_version\":1", "\"record_version\":2", 1)
        .into_bytes();
    assert_eq!(
        parse_activation_record(&future_bytes)
            .expect_err("future record")
            .code,
        CoreErrorCode::UpdateRequired
    );
}

#[test]
fn activation_record_rejects_noncanonical_ids_aliases_and_lifecycle_overlap() {
    let mut record = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    if let Some(committed) = &mut record.committed {
        committed.resources.binding_key.alias =
            format!("license-core/{ACTIVATION_A}/state-signing");
    }
    assert_eq!(
        encode_activation_record(&record)
            .expect_err("wrong binding alias")
            .code,
        CoreErrorCode::InvalidState
    );

    let mut record = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    record.staging = Some(StagedActivationV1::ResourcesReady {
        resources: resources(ACTIVATION_A, "bb"),
    });
    assert_eq!(
        encode_activation_record(&record)
            .expect_err("duplicate lifecycle activation ID")
            .code,
        CoreErrorCode::InvalidState
    );

    let mut record = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    if let Some(committed) = &mut record.committed {
        committed.resources.counter.provider_id = "Windows TPM".to_string();
    }
    assert_eq!(
        encode_activation_record(&record)
            .expect_err("invalid provider ID")
            .code,
        CoreErrorCode::InvalidState
    );
}

#[test]
fn planned_installation_rejects_staged_activation() {
    let mut record = first_installation_record();
    record.staging = Some(StagedActivationV1::ResourcesReady {
        resources: resources(ACTIVATION_A, "aa"),
    });

    assert_eq!(
        encode_activation_record(&record)
            .expect_err("planned installation cannot own staged activation resources")
            .code,
        CoreErrorCode::InvalidState
    );
}

#[test]
fn retired_activation_requires_a_committed_activation() {
    let old = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    let mut record = ActivationRecordV1 {
        record_version: ACTIVATION_RECORD_VERSION,
        installation: installation(),
        committed: None,
        staging: None,
        retired: old.committed,
    };

    assert_eq!(
        encode_activation_record(&record)
            .expect_err("retired activation without committed activation")
            .code,
        CoreErrorCode::InvalidState
    );

    record.retired = None;
    encode_activation_record(&record).expect("empty ready installation remains valid");
}

#[test]
fn retirement_blocks_staging_and_a_second_commit() {
    let old = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    let mut invalid = committed_record(ACTIVATION_B, LICENSE_B, "bb");
    invalid.retired = old.committed.clone();
    invalid.staging = Some(StagedActivationV1::ResourcesReady {
        resources: resources(ACTIVATION_C, "cc"),
    });
    assert_eq!(
        encode_activation_record(&invalid)
            .expect_err("staging must not coexist with retirement cleanup")
            .code,
        CoreErrorCode::InvalidState
    );

    let mut post_commit = committed_record(ACTIVATION_B, LICENSE_B, "bb");
    post_commit.retired = old.committed;
    let store = MemoryDurableStore::new();
    store
        .seed_durable([(
            ACTIVATION_ACTIVE.to_string(),
            encode_activation_record(&post_commit).expect("valid post-commit record"),
        )])
        .expect("seed post-commit record");
    let error = ActivationJournal::new(&store)
        .lock()
        .expect("writer")
        .prepare_staged_commit(LICENSE_C)
        .expect_err("retirement must block another activation commit");
    assert_eq!(error.code, CoreErrorCode::InvalidState);
    assert!(
        error.detail.contains("retired activation resources"),
        "unexpected second-commit rejection: {error}"
    );
}

#[test]
fn activation_slots_cannot_reuse_counter_or_state_signing_resources() {
    let committed = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    let committed_resources = committed
        .committed
        .as_ref()
        .expect("committed resources")
        .resources
        .clone();

    let mut duplicate_counter = committed.clone();
    let mut staged = resources(ACTIVATION_B, "bb");
    staged.counter = committed_resources.counter.clone();
    duplicate_counter.staging = Some(StagedActivationV1::ResourcesReady { resources: staged });
    assert_eq!(
        encode_activation_record(&duplicate_counter)
            .expect_err("activation slots cannot share one counter")
            .code,
        CoreErrorCode::InvalidState
    );

    let mut duplicate_state_key = committed;
    let mut staged = resources(ACTIVATION_B, "bb");
    staged.state_key_id = committed_resources.state_key_id;
    duplicate_state_key.staging = Some(StagedActivationV1::ResourcesReady { resources: staged });
    assert_eq!(
        encode_activation_record(&duplicate_state_key)
            .expect_err("activation slots cannot share one state-signing key")
            .code,
        CoreErrorCode::InvalidState
    );
}

/// The staging plan is metadata-only: it changes neither the committed
/// activation nor the retired slot, so it needs no cross-artifact witness.
fn staging_plan_record(base: &ActivationRecordV1, activation_id: &str) -> ActivationRecordV1 {
    let mut record = base.clone();
    record.staging = Some(StagedActivationV1::Planned {
        activation_id: activation_id.to_string(),
        binding_key: key(format!("license-core/{activation_id}/license-binding")),
        state_signing_key: key(format!("license-core/{activation_id}/state-signing")),
        counter_provider_id: COUNTER_PROVIDER.to_string(),
    });
    record
}

#[test]
fn metadata_replacement_crash_matrix_recovers_exactly_old_or_new() {
    let old = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    let new = staging_plan_record(&old, ACTIVATION_B);
    let old_bytes = encode_activation_record(&old).expect("old bytes");

    let baseline = MemoryDurableStore::new();
    baseline
        .seed_durable([(ACTIVATION_ACTIVE.to_string(), old_bytes.clone())])
        .expect("seed baseline");
    ActivationJournal::new(&baseline)
        .lock()
        .expect("writer")
        .replace_record(&new, ActivationCommitAuthorization::metadata_only())
        .expect("baseline replacement");
    let operation_count = baseline.operation_count().expect("operation count");
    // prepare_record writes pending + sentinel (8 ops), commit_prepared renames
    // and removes the sentinel (3 ops) = 11 ops.
    assert_eq!(operation_count, 11);

    for crash_after in 1..=operation_count {
        let store = MemoryDurableStore::new();
        store
            .seed_durable([(ACTIVATION_ACTIVE.to_string(), old_bytes.clone())])
            .expect("seed old record");
        store
            .set_crash_after_operation(crash_after)
            .expect("set crash");
        let writer = ActivationJournal::new(&store).lock().expect("writer");
        assert_eq!(
            writer
                .replace_record(&new, ActivationCommitAuthorization::metadata_only())
                .expect_err("injected crash")
                .code,
            CoreErrorCode::SimulatedCrash
        );
        drop(writer);
        store.simulate_process_crash().expect("process crash");

        let recovered = ActivationJournal::new(&store)
            .lock()
            .expect("recovery writer")
            .recover_record()
            .expect("record recovery");
        let active = recovered.active.expect("record exists");
        assert!(
            active == old || active == new,
            "hybrid record at crash point {crash_after}: {active:?}"
        );
        if recovered.abandoned_pending.is_some() {
            ActivationJournal::new(&store)
                .lock()
                .expect("cleanup writer")
                .discard_prepared_record()
                .expect("discard abandoned metadata");
        }
        assert!(store
            .current_file(ACTIVATION_PENDING)
            .expect("pending read")
            .is_none());
    }
}

#[test]
fn active_record_wins_and_corrupt_active_never_falls_back_to_pending() {
    let store = MemoryDurableStore::new();
    let old = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    let new = committed_record(ACTIVATION_B, LICENSE_B, "bb");
    store
        .seed_durable([
            (
                ACTIVATION_ACTIVE.to_string(),
                encode_activation_record(&old).expect("old"),
            ),
            (
                ACTIVATION_PENDING.to_string(),
                encode_activation_record(&new).expect("new"),
            ),
        ])
        .expect("seed candidates");
    let recovered = ActivationJournal::new(&store)
        .lock()
        .expect("writer")
        .recover_record()
        .expect("recover");
    assert_eq!(recovered.active, Some(old.clone()));
    assert_eq!(
        recovered.abandoned_pending,
        Some(AbandonedActivationPending::Valid(Box::new(new.clone())))
    );
    assert!(store
        .current_file(ACTIVATION_PENDING)
        .expect("pending")
        .is_some());
    ActivationJournal::new(&store)
        .lock()
        .expect("cleanup writer")
        .discard_prepared_record()
        .expect("discard abandoned record");

    store
        .seed_durable([
            (
                ACTIVATION_ACTIVE.to_string(),
                encode_activation_record(&old).expect("valid active"),
            ),
            (ACTIVATION_PENDING.to_string(), Vec::new()),
        ])
        .expect("seed interrupted create");
    let interrupted = ActivationJournal::new(&store)
        .lock()
        .expect("writer")
        .recover_record()
        .expect("active survives incomplete pending");
    assert_eq!(interrupted.active, Some(old));
    assert_eq!(
        interrupted.abandoned_pending,
        Some(AbandonedActivationPending::IncompleteOrInvalid)
    );
    ActivationJournal::new(&store)
        .lock()
        .expect("cleanup writer")
        .discard_prepared_record()
        .expect("discard incomplete pending");

    store
        .seed_durable([
            (ACTIVATION_ACTIVE.to_string(), b"{".to_vec()),
            (
                ACTIVATION_PENDING.to_string(),
                encode_activation_record(&new).expect("valid pending"),
            ),
        ])
        .expect("seed corrupt active");
    assert_eq!(
        ActivationJournal::new(&store)
            .lock()
            .expect("writer")
            .recover_record()
            .expect_err("corrupt active must fail")
            .code,
        CoreErrorCode::TamperDetected
    );
    assert!(store
        .current_file(ACTIVATION_PENDING)
        .expect("pending remains")
        .is_some());
}

fn first_installation_intent_bytes() -> Vec<u8> {
    let intent = ActivationIntentV1::for_first_installation(&first_installation_record())
        .expect("first-installation intent");
    encode_activation_intent(&intent).expect("intent bytes")
}

fn first_installation_sentinel_bytes(record_bytes: &[u8]) -> Vec<u8> {
    let sentinel = ActivationPendingSentinelV1::for_pending(record_bytes);
    encode_activation_pending_sentinel(&sentinel).expect("sentinel bytes")
}

#[test]
fn only_intent_authorized_first_installation_pending_can_become_active() {
    let planned = first_installation_record();
    let planned_bytes = encode_activation_record(&planned).expect("planned");

    // Stage two without stage one is unauthorized metadata, not a first
    // installation.
    let store = MemoryDurableStore::new();
    store
        .seed_durable([(ACTIVATION_PENDING.to_string(), planned_bytes.clone())])
        .expect("seed unauthorized pending");
    assert_eq!(
        ActivationJournal::new(&store)
            .lock()
            .expect("writer")
            .recover_record()
            .expect_err("pending without intent must fail closed")
            .code,
        CoreErrorCode::TamperDetected
    );
    assert!(
        store
            .current_file(ACTIVATION_ACTIVE)
            .expect("active record read")
            .is_none(),
        "unauthorized metadata must not become authoritative"
    );

    // A complete intent plus its exact pending record is NOT promotable
    // without the pending's durability sentinel.
    let store_no_sentinel = MemoryDurableStore::new();
    store_no_sentinel
        .seed_durable([
            (
                ACTIVATION_INTENT.to_string(),
                first_installation_intent_bytes(),
            ),
            (ACTIVATION_PENDING.to_string(), planned_bytes.clone()),
        ])
        .expect("seed authorized first installation without sentinel");
    let recovered = ActivationJournal::new(&store_no_sentinel)
        .lock()
        .expect("writer")
        .recover_record()
        .expect("pending without sentinel is unfinished, not authoritative");
    assert!(recovered.active.is_none());
    assert!(matches!(
        recovered.first_installation,
        Some(FirstInstallationRecovery::Unfinished(_))
    ));

    // With the sentinel, the pending is provably complete and promotable.
    let store_with_sentinel = MemoryDurableStore::new();
    store_with_sentinel
        .seed_durable([
            (
                ACTIVATION_INTENT.to_string(),
                first_installation_intent_bytes(),
            ),
            (ACTIVATION_PENDING.to_string(), planned_bytes.clone()),
            (
                ACTIVATION_PENDING_SENTINEL.to_string(),
                first_installation_sentinel_bytes(&planned_bytes),
            ),
        ])
        .expect("seed authorized first installation with sentinel");
    assert_eq!(
        ActivationJournal::new(&store_with_sentinel)
            .lock()
            .expect("writer")
            .recover_record()
            .expect("promote first installation"),
        license_core::ActivationRecovery {
            active: Some(planned.clone()),
            abandoned_pending: None,
            first_installation: None,
        }
    );
    assert!(store_with_sentinel
        .current_file(ACTIVATION_ACTIVE)
        .expect("active")
        .is_some());
    assert!(
        store_with_sentinel
            .current_file(ACTIVATION_INTENT)
            .expect("intent read")
            .is_none(),
        "a committed installation must not keep its stage-one intent"
    );

    // An intent never authorizes a record it does not name byte-for-byte.
    let committed = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    store
        .seed_durable([
            (
                ACTIVATION_INTENT.to_string(),
                first_installation_intent_bytes(),
            ),
            (
                ACTIVATION_PENDING.to_string(),
                encode_activation_record(&committed).expect("committed"),
            ),
        ])
        .expect("seed mismatched pending");
    let recovered = ActivationJournal::new(&store)
        .lock()
        .expect("writer")
        .recover_record()
        .expect("mismatched pending is unfinished, not authoritative");
    assert!(recovered.active.is_none());
    assert!(matches!(
        recovered.first_installation,
        Some(FirstInstallationRecovery::Unfinished(_))
    ));

    // An existing license contradicts a first installation.
    store
        .seed_durable([
            (
                ACTIVATION_INTENT.to_string(),
                first_installation_intent_bytes(),
            ),
            (ACTIVATION_PENDING.to_string(), planned_bytes),
            (LICENSE_ACTIVE.to_string(), b"license".to_vec()),
        ])
        .expect("seed conflicting license");
    assert_eq!(
        ActivationJournal::new(&store)
            .lock()
            .expect("writer")
            .recover_record()
            .expect_err("active license blocks first-install promotion")
            .code,
        CoreErrorCode::TamperDetected
    );
}

#[test]
fn interrupted_intent_is_repairable_and_unfinished_intent_names_its_resources() {
    // Stage one died mid-write. Provisioning starts only after a durable
    // intent, so no provider resource can exist and the fragment is safe to
    // discard without any cleanup proof.
    let store = MemoryDurableStore::new();
    store
        .seed_durable([(ACTIVATION_INTENT.to_string(), Vec::new())])
        .expect("seed interrupted intent");
    let recovered = ActivationJournal::new(&store)
        .lock()
        .expect("writer")
        .recover_record()
        .expect("interrupted intent is not tamper");
    assert_eq!(
        recovered.first_installation,
        Some(FirstInstallationRecovery::InterruptedIntent)
    );
    assert!(recovered.active.is_none());
    assert!(ActivationJournal::new(&store)
        .lock()
        .expect("writer")
        .discard_first_installation_intent()
        .expect("discard repairable fragment"));

    // Stage one completed but stage two never did. The intent names exactly
    // which identity key an interrupted attempt may have created.
    store
        .seed_durable([(
            ACTIVATION_INTENT.to_string(),
            first_installation_intent_bytes(),
        )])
        .expect("seed unfinished installation");
    let recovered = ActivationJournal::new(&store)
        .lock()
        .expect("writer")
        .recover_record()
        .expect("unfinished installation");
    let Some(FirstInstallationRecovery::Unfinished(intent)) = recovered.first_installation else {
        panic!("expected an unfinished first installation");
    };
    assert_eq!(intent.installation_id, INSTALLATION_ID);
    assert_eq!(
        intent.identity_key.alias,
        format!("license-core/{INSTALLATION_ID}/identity")
    );
    assert_eq!(intent.identity_key.provider_id, KEY_PROVIDER);
}

#[test]
fn pending_license_blocks_missing_active_first_installation_promotion() {
    let store = MemoryDurableStore::new();
    let planned_bytes = encode_activation_record(&first_installation_record()).expect("planned");
    store
        .seed_durable([
            (
                ACTIVATION_INTENT.to_string(),
                first_installation_intent_bytes(),
            ),
            (ACTIVATION_PENDING.to_string(), planned_bytes),
            (LICENSE_PENDING.to_string(), b"uncommitted-license".to_vec()),
        ])
        .expect("seed conflicting pending license");

    assert_eq!(
        ActivationJournal::new(&store)
            .lock()
            .expect("writer")
            .recover_record()
            .expect_err("pending license blocks first-install promotion")
            .code,
        CoreErrorCode::TamperDetected
    );
    assert!(
        store
            .current_file(ACTIVATION_ACTIVE)
            .expect("active record read")
            .is_none(),
        "conflicting first-install intent must not become authoritative"
    );
}

#[test]
fn begin_first_installation_writes_stage_one_before_any_pending_record() {
    let store = MemoryDurableStore::new();
    let planned = first_installation_record();
    let writer = ActivationJournal::new(&store).lock().expect("writer");
    let intent = writer
        .begin_first_installation(&planned)
        .expect("stage one");
    assert_eq!(intent.installation_id, INSTALLATION_ID);
    assert!(
        store
            .durable_snapshot()
            .expect("durable snapshot")
            .contains_key(ACTIVATION_INTENT),
        "stage one must be durable before provisioning"
    );
    assert!(
        store
            .current_file(ACTIVATION_PENDING)
            .expect("pending read")
            .is_none(),
        "stage one must not write the record itself"
    );

    // Only a planned, activation-free record can be a first installation.
    assert_eq!(
        writer
            .begin_first_installation(&committed_record(ACTIVATION_A, LICENSE_A, "aa"))
            .expect_err("committed record is not a first installation")
            .code,
        CoreErrorCode::InvalidState
    );
}

#[test]
fn commit_prepared_is_idempotent_after_rename_with_unknown_result() {
    let store = MemoryDurableStore::new();
    let old = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    let expected = staging_plan_record(&old, ACTIVATION_B);
    store
        .seed_durable([(
            ACTIVATION_ACTIVE.to_string(),
            encode_activation_record(&old).expect("old record"),
        )])
        .expect("seed old record");

    let writer = ActivationJournal::new(&store).lock().expect("writer");
    writer
        .prepare_record(&expected)
        .expect("durably prepare expected record");
    store
        .set_crash_after_operation(1)
        .expect("fail immediately after rename");
    assert_eq!(
        writer
            .commit_prepared(&expected, ActivationCommitAuthorization::metadata_only())
            .expect_err("rename outcome is reported as unknown")
            .code,
        CoreErrorCode::SimulatedCrash
    );
    assert!(
        store
            .current_file(ACTIVATION_PENDING)
            .expect("pending record read")
            .is_none(),
        "the rename completed before the injected error"
    );
    assert_eq!(
        parse_activation_record(
            &store
                .current_file(ACTIVATION_ACTIVE)
                .expect("active record read")
                .expect("active record exists")
        )
        .expect("renamed active record"),
        expected
    );

    writer
        .commit_prepared(&expected, ActivationCommitAuthorization::metadata_only())
        .expect("exact active record makes commit retry idempotent");
}

#[test]
fn unwitnessed_generation_and_retirement_commits_are_refused() {
    let store = MemoryDurableStore::new();
    let old = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    let mut staged = old.clone();
    staged.staging = Some(StagedActivationV1::ResourcesReady {
        resources: resources(ACTIVATION_B, "bb"),
    });
    store
        .seed_durable([(
            ACTIVATION_ACTIVE.to_string(),
            encode_activation_record(&staged).expect("staged"),
        )])
        .expect("seed staged record");

    let writer = ActivationJournal::new(&store).lock().expect("writer");
    let committed = writer
        .prepare_staged_commit(LICENSE_B)
        .expect("prepare staged commit");
    assert_eq!(
        writer
            .commit_prepared(&committed, ActivationCommitAuthorization::metadata_only())
            .expect_err("a new committed generation needs a cross-artifact witness")
            .code,
        CoreErrorCode::InvalidState
    );
    assert_eq!(
        parse_activation_record(
            &store
                .current_file(ACTIVATION_ACTIVE)
                .expect("active read")
                .expect("active exists")
        )
        .expect("active after refusal"),
        staged,
        "a refused commit must not change the authoritative record"
    );
    drop(writer);

    // Clearing a retired activation needs provider release receipts.
    let mut retiring = committed_record(ACTIVATION_B, LICENSE_B, "bb");
    retiring.retired = Some(CommittedActivationV1 {
        resources: resources(ACTIVATION_A, "aa"),
        license_id: LICENSE_A.to_string(),
    });
    let cleaned = committed_record(ACTIVATION_B, LICENSE_B, "bb");
    store
        .seed_durable([(
            ACTIVATION_ACTIVE.to_string(),
            encode_activation_record(&retiring).expect("retiring"),
        )])
        .expect("seed retiring record");
    let writer = ActivationJournal::new(&store).lock().expect("writer");
    writer.prepare_record(&cleaned).expect("prepare cleanup");
    assert_eq!(
        writer
            .commit_prepared(&cleaned, ActivationCommitAuthorization::metadata_only())
            .expect_err("dropping retired resources needs release receipts")
            .code,
        CoreErrorCode::InvalidState
    );
}

#[test]
fn a_first_installation_cannot_commit_without_its_stage_one_intent() {
    let store = MemoryDurableStore::new();
    let planned = first_installation_record();
    let writer = ActivationJournal::new(&store).lock().expect("writer");
    writer.prepare_record(&planned).expect("prepare record");
    assert_eq!(
        writer
            .commit_prepared(&planned, ActivationCommitAuthorization::metadata_only())
            .expect_err("stage two alone cannot create the first record")
            .code,
        CoreErrorCode::InvalidState
    );
    assert!(store
        .current_file(ACTIVATION_ACTIVE)
        .expect("active read")
        .is_none());
}

#[test]
fn the_retired_slot_can_only_hold_the_activation_it_replaced() {
    let store = MemoryDurableStore::new();
    let active = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    store
        .seed_durable([(
            ACTIVATION_ACTIVE.to_string(),
            encode_activation_record(&active).expect("active"),
        )])
        .expect("seed active record");

    // Retiring an activation that was never committed here would aim later
    // provider cleanup at unrelated resources.
    let mut forged = active.clone();
    forged.retired = Some(CommittedActivationV1 {
        resources: resources(ACTIVATION_C, "cc"),
        license_id: LICENSE_C.to_string(),
    });
    let writer = ActivationJournal::new(&store).lock().expect("writer");
    writer
        .prepare_record(&forged)
        .expect("prepare forged record");
    assert_eq!(
        writer
            .commit_prepared(&forged, ActivationCommitAuthorization::metadata_only())
            .expect_err("only the replaced committed activation may become retired")
            .code,
        CoreErrorCode::StateBindingMismatch
    );
    drop(writer);

    // Swapping one retired activation for another is equally refused.
    let mut retiring = committed_record(ACTIVATION_B, LICENSE_B, "bb");
    retiring.retired = active.committed.clone();
    let mut swapped = committed_record(ACTIVATION_B, LICENSE_B, "bb");
    swapped.retired = Some(CommittedActivationV1 {
        resources: resources(ACTIVATION_C, "cc"),
        license_id: LICENSE_C.to_string(),
    });
    store
        .seed_durable([(
            ACTIVATION_ACTIVE.to_string(),
            encode_activation_record(&retiring).expect("retiring"),
        )])
        .expect("seed retiring record");
    let writer = ActivationJournal::new(&store).lock().expect("writer");
    writer
        .prepare_record(&swapped)
        .expect("prepare swapped record");
    assert_eq!(
        writer
            .commit_prepared(&swapped, ActivationCommitAuthorization::metadata_only())
            .expect_err("a retired activation cannot be replaced by a different one")
            .code,
        CoreErrorCode::StateBindingMismatch
    );
}

#[test]
fn staged_commit_preparation_retains_the_old_activation_as_retired() {
    let store = MemoryDurableStore::new();
    let old = committed_record(ACTIVATION_A, LICENSE_A, "aa");
    let mut staged = old.clone();
    staged.staging = Some(StagedActivationV1::ResourcesReady {
        resources: resources(ACTIVATION_B, "bb"),
    });
    store
        .seed_durable([(
            ACTIVATION_ACTIVE.to_string(),
            encode_activation_record(&staged).expect("staged"),
        )])
        .expect("seed staged record");

    let writer = ActivationJournal::new(&store).lock().expect("writer");
    let committed = writer
        .prepare_staged_commit(LICENSE_B)
        .expect("prepare staged commit");
    assert_eq!(
        committed
            .committed
            .as_ref()
            .expect("new committed")
            .resources
            .activation_id,
        ACTIVATION_B
    );
    assert_eq!(
        committed
            .retired
            .as_ref()
            .expect("old retained")
            .resources
            .activation_id,
        ACTIVATION_A
    );
    assert!(committed.staging.is_none());
    assert_eq!(
        parse_activation_record(
            &store
                .current_file(ACTIVATION_ACTIVE)
                .expect("active read")
                .expect("active exists")
        )
        .expect("active before commit"),
        staged,
        "preparation must not change the active commit witness"
    );
    assert!(store
        .current_file(ACTIVATION_PENDING)
        .expect("prepared record")
        .is_some());
    drop(writer);

    let durable = store
        .current_file(ACTIVATION_PENDING)
        .expect("read prepared")
        .expect("prepared exists");
    let durable = parse_activation_record(&durable).expect("durable prepared record");
    assert_eq!(
        durable
            .committed
            .expect("committed")
            .resources
            .activation_id,
        ACTIVATION_B
    );
    assert_eq!(
        durable
            .retired
            .expect("retirement witness remains until provider cleanup")
            .resources
            .activation_id,
        ACTIVATION_A
    );
}

#[test]
fn activation_journal_writer_lock_is_exclusive() {
    let store = MemoryDurableStore::new();
    let first = ActivationJournal::new(&store).lock().expect("first writer");
    let busy = match ActivationJournal::new(&store).lock() {
        Ok(_) => panic!("second writer must fail"),
        Err(error) => error,
    };
    assert_eq!(busy.code, CoreErrorCode::WriterBusy);
    drop(first);
    ActivationJournal::new(&store)
        .lock()
        .expect("lock released");
}
