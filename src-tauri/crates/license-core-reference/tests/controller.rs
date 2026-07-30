//! Behaviour of the component that decides whether a protected operation runs.
//!
//! These tests use real signed artifacts and the real `OfflineVerifier`, so a
//! pass here means the whole chain — recovery, effective time, capability
//! composition, the state machine and the lease authority — agreed.

use std::sync::Arc;
use std::time::Duration;

use ed25519_dalek::{Signer, SigningKey};
use license_core::storage::{
    state_pending_path, DurableStore, ACTIVATION_ACTIVE, LICENSE_PENDING, POLICY_PENDING,
};
use license_core::{
    open_committed_activation, parse_activation_record, provision_installation_identity,
    provision_staged_activation, sha256_hex, witness_bootstrap_commit,
    ActivationCommitAuthorization, ActivationJournal, ActivationRecordV1, BootstrapCommitEvidence,
    CommittedActivationV1, ControllerConfig, CoreErrorCode, InstallationSlotV1, KeyResourceRefV1,
    LicenseController, PinnedReleaseKey, StagedActivationV1, ACTIVATION_RECORD_VERSION,
};
use license_core_platform::{
    BootSource, DeviceKeyProvider, DeviceKeyRegistry, KeyPurpose, RandomSource,
    RollbackCounterRegistry, StateSigner, TimeSnapshot, TimeSource,
};
use license_core_reference::{
    DeterministicRandomSource, MemoryDurableStore, ReferenceProvider, ReferenceProviderRegistry,
    PROVIDER_ID,
};
use license_protocol::{
    assemble_signed, canonicalize, derive_key_id, encode_padded_base64, tagged_key_from_bytes,
    AttestationLevel, KeyProtection, LaKeyStatus, LaTrustStoreEntry, LicenseFeatures,
    LicensePayload, LicenseState, MinimumCapabilities, PolicyPayload, ReleaseUpdateKey,
    RollbackProtection, StatePayload, Virtualization, LICENSE_VERSION, POLICY_VERSION,
    STATE_SCHEMA_VERSION,
};
use serde::Serialize;

const PRODUCT_ID: &str = "com.gas.accounting";
const CLIENT_VERSION: &str = "1.0.0";
const INSTALLATION_ID: &str = "5f3ebefa-858d-4d88-a61b-e65df680d99b";
const ACTIVATION_ID: &str = "550e8400-e29b-41d4-a716-446655440000";
const LICENSE_ID: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const VALID_FROM: &str = "2026-01-01T00:00:00Z";
const VALID_UNTIL: &str = "2027-01-01T00:00:00Z";
/// Wall clock used for activation; inside the license validity window.
const ACTIVATION_WALL_SECONDS: i64 = 1_785_920_400;
const BOOT_ID: &str = "reference-boot-0";

struct Harness {
    store: Arc<MemoryDurableStore>,
    registry: Arc<ReferenceProviderRegistry>,
    provider: Arc<ReferenceProvider>,
    release: SigningKey,
    authority: SigningKey,
    record: ActivationRecordV1,
    device_id: String,
}

impl Harness {
    /// Builds a fully activated device at generation 0.
    fn activated() -> Self {
        let provider = Arc::new(ReferenceProvider::new());
        let registry = Arc::new(ReferenceProviderRegistry::new(Arc::clone(&provider)));
        let store = Arc::new(MemoryDurableStore::new());
        let release = SigningKey::from_bytes(&[1_u8; 32]);
        let authority = SigningKey::from_bytes(&[2_u8; 32]);

        provider
            .set_time(TimeSnapshot {
                wall_unix_seconds: ACTIVATION_WALL_SECONDS,
                monotonic: Duration::ZERO,
            })
            .expect("seed time");

        let mut record = planned_installation();
        let installation = provision_installation_identity(&record, registry.as_ref())
            .expect("identity provisioning");
        record.installation = InstallationSlotV1::Ready {
            installation_id: INSTALLATION_ID.to_string(),
            identity_key: key_ref(format!("license-core/{INSTALLATION_ID}/identity")),
            device_id: installation.device_id.clone(),
        };
        record.staging = Some(StagedActivationV1::Planned {
            activation_id: ACTIVATION_ID.to_string(),
            binding_key: key_ref(format!("license-core/{ACTIVATION_ID}/license-binding")),
            state_signing_key: key_ref(format!("license-core/{ACTIVATION_ID}/state-signing")),
            counter_provider_id: PROVIDER_ID.to_string(),
        });
        let provisioned =
            provision_staged_activation(&record, registry.as_ref(), registry.as_ref())
                .expect("staging");

        let policy = signed_policy(&release, &authority, 0, Vec::new(), 1);
        let license = signed_license(
            &authority,
            &installation.device_id,
            &provisioned.binding_public_key,
            1,
            1,
            VALID_UNTIL,
        );
        let state = StatePayload {
            schema_version: STATE_SCHEMA_VERSION,
            activation_id: ACTIVATION_ID.to_string(),
            device_id: installation.device_id.clone(),
            state_key_id: provisioned.resources.state_key_id.clone(),
            license_id: LICENSE_ID.to_string(),
            license_revision: 1,
            license_epoch: 1,
            license_sha256: sha256_hex(&license),
            policy_sequence: 0,
            policy_sha256: sha256_hex(&policy),
            counter_id: provisioned.resources.counter.counter_id.clone(),
            state_counter: 0,
            license_state: LicenseState::Initialized,
            pending_anomaly: None,
            boot_id: BOOT_ID.to_string(),
            last_effective_time: "2026-07-28T09:00:00Z".to_string(),
            last_monotonic: 0,
        };
        let canonical = canonicalize(&state).expect("canonical state");
        let signature = provider
            .sign_state(&provisioned.state_signing_key, &canonical)
            .expect("sign state");
        let state_bytes = assemble_signed(&state, &signature).expect("signed state");

        record.committed = Some(CommittedActivationV1 {
            resources: provisioned.resources.clone(),
            license_id: LICENSE_ID.to_string(),
        });
        record.staging = None;

        let journal = ActivationJournal::new(store.as_ref());
        let writer = journal.lock().expect("writer");
        writer
            .begin_first_installation(&planned_installation())
            .expect("stage one");
        for (path, bytes) in [
            (POLICY_PENDING.to_string(), policy.clone()),
            (LICENSE_PENDING.to_string(), license.clone()),
            (state_pending_path(LICENSE_ID), state_bytes.clone()),
        ] {
            store.create_new(&path).expect("create pending");
            store.write_all(&path, &bytes).expect("write pending");
            store.fsync_file(&path).expect("flush pending");
        }
        store.fsync_directory().expect("flush directory");
        writer.prepare_record(&record).expect("prepare record");
        let counter = open_committed_activation(&record, registry.as_ref(), registry.as_ref())
            .expect("open committed")
            .counter;
        let proof = witness_bootstrap_commit(BootstrapCommitEvidence {
            store: store.as_ref(),
            record: &record,
            counter: &counter,
            state_signer: provider.as_ref(),
            state_public_key: &provisioned.state_public_key,
            device_id: &installation.device_id,
        })
        .expect("commit witness");
        writer
            .commit_prepared(&record, ActivationCommitAuthorization::bootstrap(&proof))
            .expect("generation-0 commit");
        drop(writer);

        Self {
            store,
            registry,
            provider,
            release,
            authority,
            record,
            device_id: installation.device_id,
        }
    }

    fn controller(&self) -> LicenseController {
        LicenseController::new(
            Arc::clone(&self.store) as Arc<dyn DurableStore>,
            Arc::clone(&self.registry) as Arc<dyn DeviceKeyRegistry>,
            Arc::clone(&self.registry) as Arc<dyn RollbackCounterRegistry>,
            Arc::clone(&self.provider) as Arc<dyn TimeSource>,
            Arc::clone(&self.provider) as Arc<dyn BootSource>,
            Arc::new(DeterministicRandomSource::new()) as Arc<dyn RandomSource>,
            controller_config(&self.release, &self.authority),
        )
        .expect("controller")
    }

    fn set_wall_clock(&self, seconds: i64, monotonic_millis: u64) {
        self.provider
            .set_time(TimeSnapshot {
                wall_unix_seconds: seconds,
                monotonic: Duration::from_millis(monotonic_millis),
            })
            .expect("set time");
    }
}

fn controller_config(release: &SigningKey, authority: &SigningKey) -> ControllerConfig {
    ControllerConfig {
        product_id: PRODUCT_ID.to_string(),
        current_client_version: CLIENT_VERSION.to_string(),
        pinned_release_keys: vec![PinnedReleaseKey {
            key_id: derive_key_id(&tagged_public(release)).expect("release key ID"),
            public_key: release.verifying_key().as_bytes().to_vec(),
        }],
        factory_policy_bundle: signed_policy(release, authority, 0, Vec::new(), 1),
        device_key_provider_id: PROVIDER_ID.to_string(),
        counter_provider_id: PROVIDER_ID.to_string(),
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

fn tagged_public(key: &SigningKey) -> Vec<u8> {
    let mut tagged = vec![0x01];
    tagged.extend_from_slice(key.verifying_key().as_bytes());
    tagged
}

fn sign<T: Serialize + license_protocol::Validate>(payload: &T, key: &SigningKey) -> Vec<u8> {
    let canonical = canonicalize(payload).expect("canonical payload");
    let signature = key.sign(&canonical).to_bytes().to_vec();
    assemble_signed(payload, &signature).expect("signed artifact")
}

fn signed_policy(
    release: &SigningKey,
    authority: &SigningKey,
    policy_sequence: u64,
    revoked_licenses: Vec<String>,
    min_license_epoch: u32,
) -> Vec<u8> {
    let authority_tagged = tagged_public(authority);
    let release_key_id = derive_key_id(&tagged_public(release)).expect("release key ID");
    // Only the factory bundle may omit its own release key; every later
    // sequence must carry the delegation that authorized it.
    let release_update_keys = if policy_sequence == 0 {
        Vec::new()
    } else {
        vec![ReleaseUpdateKey {
            key_id: release_key_id.clone(),
            public_key: encode_padded_base64(release.verifying_key().as_bytes()),
            valid_from: "2026-01-01T00:00:00Z".to_string(),
            valid_until: "2030-01-01T00:00:00Z".to_string(),
            product_id: PRODUCT_ID.to_string(),
            max_policy_sequence: 100,
            recovery_root_delegation: encode_padded_base64(&[7_u8; 64]),
        }]
    };
    let payload = PolicyPayload {
        policy_version: POLICY_VERSION,
        policy_sequence,
        product_id: PRODUCT_ID.to_string(),
        la_trust_store: vec![LaTrustStoreEntry {
            key_id: derive_key_id(&authority_tagged).expect("authority key ID"),
            public_key: encode_padded_base64(authority.verifying_key().as_bytes()),
            status: LaKeyStatus::Active,
            since: "2026-01-01T00:00:00Z".to_string(),
            accept_until: None,
        }],
        release_update_keys,
        revoked_licenses,
        min_license_epoch,
        minimum_client_version: CLIENT_VERSION.to_string(),
        android_attestation_roots: Vec::new(),
        android_crl_snapshot: None,
        android_crl_as_of: None,
        release_key_id,
    };
    sign(&payload, release)
}

fn signed_license(
    authority: &SigningKey,
    device_id: &str,
    binding_public_key: &[u8],
    license_revision: u64,
    license_epoch: u32,
    valid_until: &str,
) -> Vec<u8> {
    let payload = LicensePayload {
        license_version: LICENSE_VERSION,
        key_id: derive_key_id(&tagged_public(authority)).expect("authority key ID"),
        license_id: LICENSE_ID.to_string(),
        license_revision,
        issued_at: "2026-01-01T00:00:00Z".to_string(),
        product_id: PRODUCT_ID.to_string(),
        device_id: device_id.to_string(),
        device_public_key: tagged_key_from_bytes(binding_public_key),
        valid_from: VALID_FROM.to_string(),
        valid_until: valid_until.to_string(),
        features: LicenseFeatures {
            max_users: 25,
            modules: vec!["reports".to_string(), "treasury".to_string()],
            min_capabilities: MinimumCapabilities {
                key_protection: KeyProtection::SoftwareOnly,
                rollback_protection: RollbackProtection::ProtectedSoftwareCounter,
                attestation: AttestationLevel::None,
                virtualization: Some(Virtualization::Unknown),
            },
        },
        license_epoch,
        minimum_client_version: Some(CLIENT_VERSION.to_string()),
    };
    sign(&payload, authority)
}

#[test]
fn an_activated_device_checks_normal_and_issues_module_scoped_leases() {
    let harness = Harness::activated();
    let controller = harness.controller();

    let decision = controller.check().expect("check");
    assert_eq!(decision.state, LicenseState::Normal);
    assert!(decision.protected_operations_allowed);
    assert_eq!(decision.license_id.as_deref(), Some(LICENSE_ID));
    assert_eq!(decision.license_revision, Some(1));
    assert_eq!(decision.valid_until.as_deref(), Some(VALID_UNTIL));
    assert_eq!(decision.modules, vec!["reports", "treasury"]);

    // The composed snapshot is the honest one, not an upgrade.
    let capabilities = decision.capabilities.expect("capabilities");
    assert_eq!(capabilities.key_protection, KeyProtection::SoftwareOnly);
    assert_eq!(
        capabilities.rollback_protection,
        RollbackProtection::ProtectedSoftwareCounter
    );
    assert_eq!(capabilities.attestation, AttestationLevel::None);

    let lease = controller.entitlement("reports").expect("lease");
    controller
        .validate_lease(&lease, "reports", &decision.effective_now_utc)
        .expect("fresh lease validates");
    assert_eq!(
        controller
            .validate_lease(&lease, "treasury", &decision.effective_now_utc)
            .expect_err("wrong module")
            .code,
        CoreErrorCode::CapabilityMismatch
    );
    assert_eq!(
        controller
            .entitlement("payroll")
            .expect_err("module is not licensed")
            .code,
        CoreErrorCode::CapabilityMismatch
    );
}

#[test]
fn every_new_check_revokes_previously_issued_leases() {
    let harness = Harness::activated();
    let controller = harness.controller();
    let first = controller.check().expect("first check");
    let lease = controller.entitlement("reports").expect("lease");

    // A later full check bumps the process epoch before any I/O.
    controller.check().expect("second check");
    assert_eq!(
        controller
            .validate_lease(&lease, "reports", &first.effective_now_utc)
            .expect_err("stale epoch")
            .code,
        CoreErrorCode::InvalidState
    );
}

/// A device that has never been activated, with a live controller over it.
fn fresh_device() -> (
    Arc<MemoryDurableStore>,
    Arc<ReferenceProvider>,
    Arc<ReferenceProviderRegistry>,
    LicenseController,
) {
    let provider = Arc::new(ReferenceProvider::new());
    let registry = Arc::new(ReferenceProviderRegistry::new(Arc::clone(&provider)));
    let store = Arc::new(MemoryDurableStore::new());
    let release = SigningKey::from_bytes(&[1_u8; 32]);
    let authority = SigningKey::from_bytes(&[2_u8; 32]);
    provider
        .set_time(TimeSnapshot {
            wall_unix_seconds: ACTIVATION_WALL_SECONDS,
            monotonic: Duration::ZERO,
        })
        .expect("seed time");
    let controller = LicenseController::new(
        Arc::clone(&store) as Arc<dyn DurableStore>,
        Arc::clone(&registry) as Arc<dyn DeviceKeyRegistry>,
        Arc::clone(&registry) as Arc<dyn RollbackCounterRegistry>,
        Arc::clone(&provider) as Arc<dyn TimeSource>,
        Arc::clone(&provider) as Arc<dyn BootSource>,
        Arc::new(DeterministicRandomSource::new()) as Arc<dyn RandomSource>,
        controller_config(&release, &authority),
    )
    .expect("controller");
    (store, provider, registry, controller)
}

#[test]
fn an_unactivated_device_never_issues_a_lease() {
    let (_store, _provider, _registry, controller) = fresh_device();

    assert_eq!(
        controller.check().expect_err("no activation").code,
        CoreErrorCode::InvalidState
    );
    assert!(controller.entitlement("reports").is_err());
}

#[test]
fn a_device_activates_end_to_end_through_the_controller() {
    let (store, _provider, registry, controller) = fresh_device();
    let authority = SigningKey::from_bytes(&[2_u8; 32]);

    let request = controller
        .create_activation_request()
        .expect("activation request");
    assert!(!request.bytes.is_empty());
    assert_eq!(request.device_id.len(), 64);

    // The Authority answers with a license bound to exactly the identities the
    // request committed to.
    let binding_public_key = {
        let record = parse_activation_record(
            &store
                .current_file(ACTIVATION_ACTIVE)
                .expect("active read")
                .expect("the request must durably record its plan"),
        )
        .expect("activation record");
        provision_staged_activation(&record, registry.as_ref(), registry.as_ref())
            .expect("staged resources")
            .binding_public_key
    };
    let license = signed_license(
        &authority,
        &request.device_id,
        &binding_public_key,
        1,
        1,
        VALID_UNTIL,
    );

    let decision = controller
        .import_activation_license(&license)
        .expect("activation import");
    assert_eq!(decision.state, LicenseState::Normal);
    assert!(decision.protected_operations_allowed);
    assert_eq!(decision.license_id.as_deref(), Some(LICENSE_ID));
    controller
        .entitlement("reports")
        .expect("lease after activation");

    // The activation is durable, so a fresh controller over the same store
    // reaches the same decision.
    let restarted = LicenseController::new(
        Arc::clone(&store) as Arc<dyn DurableStore>,
        Arc::clone(&registry) as Arc<dyn DeviceKeyRegistry>,
        Arc::clone(&registry) as Arc<dyn RollbackCounterRegistry>,
        Arc::clone(registry.provider()) as Arc<dyn TimeSource>,
        Arc::clone(registry.provider()) as Arc<dyn BootSource>,
        Arc::new(DeterministicRandomSource::new()) as Arc<dyn RandomSource>,
        controller_config(&SigningKey::from_bytes(&[1_u8; 32]), &authority),
    )
    .expect("restarted controller");
    assert_eq!(
        restarted.check().expect("restarted check").state,
        LicenseState::Normal
    );
}

#[test]
fn a_repeated_activation_request_keeps_the_same_staged_resources() {
    let (_store, _provider, _registry, controller) = fresh_device();

    let first = controller
        .create_activation_request()
        .expect("first request");
    // Simulates the operator losing the exported file and asking again: the
    // staged resources must not be duplicated or replaced.
    let second = controller
        .create_activation_request()
        .expect("second request");

    assert_eq!(first.activation_id, second.activation_id);
    assert_eq!(first.device_id, second.device_id);
    assert_ne!(
        first.request_id, second.request_id,
        "each request is separately idempotency-keyed at the Authority"
    );
}

#[test]
fn activation_refuses_a_license_bound_to_another_device() {
    let (_store, _provider, registry, controller) = fresh_device();
    let authority = SigningKey::from_bytes(&[2_u8; 32]);
    let request = controller
        .create_activation_request()
        .expect("activation request");

    // Correct binding key, but a device_id from somewhere else.
    let binding_public_key = {
        let other = ReferenceProvider::new();
        let handle = other
            .generate_key("other-activation", KeyPurpose::LicenseBinding)
            .expect("other binding key");
        other.public_key(&handle).expect("other public key")
    };
    let foreign = signed_license(
        &authority,
        &request.device_id,
        &binding_public_key,
        1,
        1,
        VALID_UNTIL,
    );
    assert_eq!(
        controller
            .import_activation_license(&foreign)
            .expect_err("binding key mismatch")
            .code,
        CoreErrorCode::DeviceMismatch
    );
    assert!(controller.entitlement("reports").is_err());
    let _ = registry;
}

#[test]
fn expiry_blocks_protected_operations_without_a_lease() {
    let harness = Harness::activated();
    let controller = harness.controller();
    controller.check().expect("baseline check");

    // Walk the wall clock past valid_until. A positive jump is not an anomaly.
    harness.set_wall_clock(1_900_000_000, 60_000);
    let decision = controller.check().expect("expired check");
    assert_eq!(decision.state, LicenseState::Expired);
    assert!(!decision.protected_operations_allowed);
    assert_eq!(
        controller
            .entitlement("reports")
            .expect_err("expired license grants nothing")
            .code,
        CoreErrorCode::Expired
    );
}

#[test]
fn a_repeated_clock_rollback_marks_then_locks() {
    let harness = Harness::activated();
    let controller = harness.controller();
    controller.check().expect("baseline check");

    // More than CLOCK_ROLLBACK_TOLERANCE behind the durable anchor.
    harness.set_wall_clock(ACTIVATION_WALL_SECONDS - 5_000, 1_000);
    let first = controller.check().expect("first anomaly observation");
    assert_eq!(first.state, LicenseState::ClockAnomaly);
    assert!(!first.protected_operations_allowed);
    assert!(controller.entitlement("reports").is_err());

    // The marker is durable, so a restart cannot turn this into a "first"
    // observation again.
    let restarted = harness.controller();
    let second = restarted.check().expect("second observation");
    assert_eq!(second.state, LicenseState::Locked);
    assert!(!second.protected_operations_allowed);
    assert!(restarted.entitlement("reports").is_err());
}

#[test]
fn a_corrected_clock_recovers_to_normal_through_a_durable_checkpoint() {
    let harness = Harness::activated();
    let controller = harness.controller();
    controller.check().expect("baseline check");

    harness.set_wall_clock(ACTIVATION_WALL_SECONDS - 5_000, 1_000);
    assert_eq!(
        controller.check().expect("anomaly observation").state,
        LicenseState::ClockAnomaly
    );

    harness.set_wall_clock(ACTIVATION_WALL_SECONDS + 120, 2_000);
    let recovered = harness.controller().check().expect("recovered check");
    assert_eq!(recovered.state, LicenseState::Normal);
    assert!(recovered.protected_operations_allowed);
    harness
        .controller()
        .entitlement("reports")
        .expect("lease after recovery");
}

#[test]
fn a_revoking_policy_import_blocks_the_license_from_the_next_check() {
    let harness = Harness::activated();
    let controller = harness.controller();
    assert!(
        controller
            .check()
            .expect("baseline")
            .protected_operations_allowed
    );

    let revoking = signed_policy(
        &harness.release,
        &harness.authority,
        1,
        vec![LICENSE_ID.to_string()],
        1,
    );
    // The bundle installs — it is validly signed and strictly newer. Revocation
    // is then a reportable decision, not a recovery failure: the device must be
    // able to say REVOKED rather than become unreadable.
    let decision = controller
        .import_policy(&revoking)
        .expect("a validly signed newer bundle installs");
    assert_eq!(decision.state, LicenseState::Revoked);
    assert!(!decision.protected_operations_allowed);
    assert_eq!(
        controller.entitlement("reports").expect_err("revoked").code,
        CoreErrorCode::Revoked
    );

    // The verdict survives a restart, because it is re-derived from the
    // installed bundle rather than from process memory.
    let restarted = harness.controller();
    assert_eq!(
        restarted.check().expect("restarted check").state,
        LicenseState::Revoked
    );
}

#[test]
fn a_renewal_import_advances_the_revision_high_water_mark() {
    let harness = Harness::activated();
    let controller = harness.controller();
    assert_eq!(
        controller.check().expect("baseline").license_revision,
        Some(1)
    );

    let binding_public_key = open_committed_activation(
        &harness.record,
        harness.registry.as_ref(),
        harness.registry.as_ref(),
    )
    .expect("open committed")
    .binding_public_key;
    let renewal = signed_license(
        &harness.authority,
        &harness.device_id,
        &binding_public_key,
        2,
        1,
        "2028-01-01T00:00:00Z",
    );
    let decision = controller.import_renewal(&renewal).expect("renewal import");
    assert_eq!(decision.license_revision, Some(2));
    assert_eq!(
        decision.valid_until.as_deref(),
        Some("2028-01-01T00:00:00Z")
    );
    assert!(decision.protected_operations_allowed);

    // Replaying the superseded revision is a rollback.
    let stale = signed_license(
        &harness.authority,
        &harness.device_id,
        &binding_public_key,
        1,
        1,
        VALID_UNTIL,
    );
    assert_eq!(
        controller
            .import_renewal(&stale)
            .expect_err("stale renewal")
            .code,
        CoreErrorCode::LicenseRollbackDetected
    );
    assert_eq!(
        controller.check().expect("after refusal").license_revision,
        Some(2)
    );
}

#[test]
fn a_policy_replay_is_refused_and_leaves_the_installed_sequence_intact() {
    let harness = Harness::activated();
    let controller = harness.controller();
    let newer = signed_policy(&harness.release, &harness.authority, 1, Vec::new(), 1);
    controller.import_policy(&newer).expect("policy import");

    let replay = signed_policy(&harness.release, &harness.authority, 1, Vec::new(), 1);
    assert_eq!(
        controller
            .import_policy(&replay)
            .expect_err("policy replay")
            .code,
        CoreErrorCode::PolicyRollbackDetected
    );
    assert!(
        controller
            .check()
            .expect("after refusal")
            .protected_operations_allowed
    );
}

#[test]
fn a_transient_provider_failure_is_retryable_and_never_locks() {
    use license_core_reference::{FaultAction, FaultPoint};

    let harness = Harness::activated();
    let controller = harness.controller();
    controller.check().expect("baseline check");

    harness
        .provider
        .inject_fault(FaultPoint::ReadCounter, FaultAction::TransientBefore)
        .expect("inject transient");
    let error = controller.check().expect_err("transient failure");
    assert_eq!(error.code, CoreErrorCode::TemporarilyUnavailable);

    // Retry succeeds; a transient fault must not have entered fail-closed.
    let recovered = controller.check().expect("retry after transient failure");
    assert_eq!(recovered.state, LicenseState::Normal);
    controller
        .entitlement("reports")
        .expect("lease after transient recovery");
}

#[test]
fn controller_errors_never_expose_authorization_material() {
    let harness = Harness::activated();
    let controller = harness.controller();
    let lease = controller.entitlement("reports").expect("lease");
    let rendered = format!("{lease:?}");
    assert!(rendered.contains("<redacted>"));
    assert!(!rendered.contains("process_nonce: ["));

    let debug = format!("{controller:?}");
    assert!(!debug.contains("nonce"));
    assert!(debug.contains(PRODUCT_ID));
}

/// Compile-time proof that the controller cannot hand a lease to another crate
/// by construction.
///
/// ```compile_fail
/// use license_core::AuthorizationLease;
///
/// fn forge() -> AuthorizationLease {
///     AuthorizationLease {
///         process_nonce: [0; 32],
///         lease_epoch: 0,
///         entitlement: "reports".to_owned(),
///         expires_at_unix_seconds: 0,
///     }
/// }
/// ```
fn _lease_is_unforgeable_outside_license_core() {}
