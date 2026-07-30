use license_core_platform::{
    AttestationLevel, DeviceKeyProvider, KeyPurpose, PermanentCode, ProviderError,
    RollbackCounterProvider, RollbackProtection, StateSigner,
};
use license_core_reference::{FaultAction, FaultPoint, ReferenceProvider};

#[test]
fn counter_starts_at_zero_increments_once_and_reopens_stably() {
    let provider = ReferenceProvider::new();
    let created = provider
        .create_counter("activation-a")
        .expect("create reference counter");
    assert_eq!(provider.read(&created.handle).expect("initial read"), 0);
    assert_eq!(
        provider.counter_id(&created.handle).expect("counter ID"),
        created.counter_id
    );

    provider
        .increment_once(&created.handle)
        .expect("increment once");
    assert_eq!(
        provider
            .read(&created.handle)
            .expect("read after increment"),
        1
    );

    let reopened = provider
        .open_counter("activation-a", &created.counter_id)
        .expect("reopen reference counter");
    assert_eq!(provider.read(&reopened).expect("reopened read"), 1);

    let duplicate = provider
        .create_counter("activation-a")
        .expect_err("duplicate counter must fail");
    assert!(matches!(
        duplicate,
        ProviderError::Permanent {
            code: PermanentCode::CounterAlreadyExists,
            ..
        }
    ));
}

#[test]
fn increment_error_after_commit_is_observable_by_independent_read() {
    let provider = ReferenceProvider::new();
    let created = provider
        .create_counter("activation-b")
        .expect("create counter");
    provider
        .inject_fault(
            FaultPoint::IncrementCounter,
            FaultAction::IncrementCommittedThenTransient,
        )
        .expect("inject committed transient");
    let error = provider
        .increment_once(&created.handle)
        .expect_err("increment reports injected error");
    assert!(error.is_transient());
    assert_eq!(
        provider.read(&created.handle).expect("recovery read"),
        1,
        "recovery read, not the command result, determines commit"
    );
}

#[test]
fn pre_increment_fault_does_not_change_counter() {
    let provider = ReferenceProvider::new();
    let created = provider
        .create_counter("activation-c")
        .expect("create counter");
    provider
        .inject_fault(FaultPoint::IncrementCounter, FaultAction::TransientBefore)
        .expect("inject transient");
    provider
        .increment_once(&created.handle)
        .expect_err("increment must fail");
    assert_eq!(provider.read(&created.handle).expect("read unchanged"), 0);
}

#[test]
fn external_advance_is_visible_and_counter_exhaustion_never_wraps() {
    let provider = ReferenceProvider::new();
    let created = provider
        .create_counter("activation-d")
        .expect("create counter");
    provider
        .force_counter_value("activation-d", 7)
        .expect("force external advance");
    assert_eq!(provider.read(&created.handle).expect("advanced read"), 7);

    provider
        .force_counter_value("activation-d", u64::MAX)
        .expect("force exhaustion");
    let error = provider
        .increment_once(&created.handle)
        .expect_err("exhausted counter");
    assert!(matches!(
        error,
        ProviderError::Permanent {
            code: PermanentCode::CounterExhausted,
            ..
        }
    ));
    assert_eq!(provider.read(&created.handle).expect("no wrap"), u64::MAX);
}

#[test]
fn deterministic_keys_reopen_and_state_signatures_verify() {
    let provider = ReferenceProvider::new();
    let key = provider
        .generate_key("activation-e", KeyPurpose::StateSigning)
        .expect("generate state key");
    let public = provider.public_key(&key).expect("public key");
    let signature = provider
        .sign_state(&key, b"canonical-state")
        .expect("state signature");
    provider
        .verify_state(&public, b"canonical-state", &signature)
        .expect("verify state signature");
    provider
        .verify_state(&public, b"changed-state", &signature)
        .expect_err("tampered state must fail");

    let reopened = provider
        .open_key("activation-e", KeyPurpose::StateSigning)
        .expect("reopen state key");
    assert_eq!(
        provider.public_key(&reopened).expect("reopened public"),
        public
    );
    assert!(
        !format!("{key:?}").contains(&hex_prefix(&signature)),
        "handle debug must not reveal secret/signature material"
    );
}

#[test]
fn reference_capabilities_never_claim_hardware() {
    let provider = ReferenceProvider::new();
    let capabilities = provider.probe_capabilities().expect("capability probe");
    assert_eq!(
        capabilities.rollback_protection,
        RollbackProtection::ProtectedSoftwareCounter
    );
    assert_eq!(capabilities.attestation, AttestationLevel::None);
}

#[test]
fn queued_faults_are_deterministic_and_typed() {
    let provider = ReferenceProvider::new();
    provider
        .inject_fault(FaultPoint::CreateCounter, FaultAction::PermanentBefore)
        .expect("inject permanent fault");
    let error = provider
        .create_counter("activation-f")
        .expect_err("fault must fire");
    assert!(!error.is_transient());

    provider
        .create_counter("activation-f")
        .expect("fault is consumed exactly once");
}

fn hex_prefix(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>()
}
