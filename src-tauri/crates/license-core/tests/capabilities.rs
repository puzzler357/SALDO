use std::sync::atomic::{AtomicUsize, Ordering};

use license_core::{
    ActiveKeyCapabilities, AttestationCapabilityObservation, CapabilityComposer, CoreErrorCode,
    KeyCapabilityObservation, RollbackCapabilityObservation, VirtualizationCapabilityObservation,
};
use license_core_platform::{
    CapabilityProbe, CounterHandle, KeyHandle, PermanentCode, ProviderError, TransientCode,
};
use license_protocol::{
    AttestationLevel, KeyAlgorithm, KeyProtection, RollbackProtection, SecurityCapabilities,
    Virtualization,
};

const INSTALLATION_ID: &str = "5f3ebefa-858d-4d88-a61b-e65df680d99b";
const ACTIVATION_ID: &str = "550e8400-e29b-41d4-a716-446655440000";
const COUNTER_ID: &str = "test-counter-id";

fn key(protection: KeyProtection, algorithm: KeyAlgorithm) -> KeyCapabilityObservation {
    KeyCapabilityObservation::new(protection, algorithm)
}

struct Probe<T>(Result<T, ProviderError>);

impl<T> CapabilityProbe<T> for Probe<T>
where
    T: Clone + Send + Sync,
{
    fn probe(&self) -> Result<T, ProviderError> {
        self.0.clone()
    }
}

struct CountingProbe<'a, T> {
    calls: &'a AtomicUsize,
    result: Result<T, ProviderError>,
}

impl<T> CapabilityProbe<T> for CountingProbe<'_, T>
where
    T: Clone + Send + Sync,
{
    fn probe(&self) -> Result<T, ProviderError> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        self.result.clone()
    }
}

fn bound_active_keys(capabilities: ActiveKeyCapabilities) -> ActiveKeyCapabilities {
    capabilities.bind_to_resources(
        INSTALLATION_ID,
        ACTIVATION_ID,
        &KeyHandle::from_provider("test-keys", "identity"),
        &KeyHandle::from_provider("test-keys", "binding"),
        &KeyHandle::from_provider("test-keys", "state"),
    )
}

fn bound_rollback(observation: RollbackCapabilityObservation) -> RollbackCapabilityObservation {
    observation.bind_to_counter(
        ACTIVATION_ID,
        &CounterHandle::from_provider("test-counter", "counter"),
        COUNTER_ID,
    )
}

fn valid_active_keys() -> ActiveKeyCapabilities {
    bound_active_keys(ActiveKeyCapabilities::uniform(key(
        KeyProtection::HardwareBacked,
        KeyAlgorithm::P256,
    )))
}

fn valid_rollback() -> RollbackCapabilityObservation {
    bound_rollback(RollbackCapabilityObservation::new(
        RollbackProtection::ProtectedSoftwareCounter,
    ))
}

fn valid_attestation() -> AttestationCapabilityObservation {
    AttestationCapabilityObservation::none()
}

fn valid_virtualization() -> VirtualizationCapabilityObservation {
    VirtualizationCapabilityObservation::new(Virtualization::Unknown)
}

#[test]
fn composition_keeps_independent_capability_ownership() {
    let overclaiming_key_report = SecurityCapabilities {
        key_protection: KeyProtection::HardwareBacked,
        rollback_protection: RollbackProtection::HardwareCounter,
        attestation: AttestationLevel::VerifiedHardware,
        virtualization: Virtualization::Physical,
        key_algorithm: KeyAlgorithm::P256,
        attestation_crl_as_of: Some("2026-07-29T00:00:00Z".to_string()),
    };
    let active_keys = bound_active_keys(ActiveKeyCapabilities::uniform(
        KeyCapabilityObservation::from_provider_report(&overclaiming_key_report),
    ));

    let keys = Probe(Ok(active_keys));
    let rollback = Probe(Ok(bound_rollback(RollbackCapabilityObservation::new(
        RollbackProtection::ProtectedSoftwareCounter,
    ))));
    let attestation = Probe(Ok(AttestationCapabilityObservation::none()));
    let virtualization = Probe(Ok(VirtualizationCapabilityObservation::new(
        Virtualization::Unknown,
    )));
    let composed = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect("independent composition");
    let composed = composed.snapshot();

    assert_eq!(composed.key_protection, KeyProtection::HardwareBacked);
    assert_eq!(
        composed.rollback_protection,
        RollbackProtection::ProtectedSoftwareCounter
    );
    assert_eq!(composed.attestation, AttestationLevel::None);
    assert_eq!(composed.virtualization, Virtualization::Unknown);
    assert_eq!(composed.attestation_crl_as_of, None);
}

#[test]
fn weakest_active_key_protection_is_reported() {
    let keys = Probe(Ok(bound_active_keys(ActiveKeyCapabilities::new(
        key(KeyProtection::HardwareBacked, KeyAlgorithm::P256),
        key(KeyProtection::OsProtected, KeyAlgorithm::P256),
        key(KeyProtection::SoftwareOnly, KeyAlgorithm::P256),
    ))));
    let rollback = Probe(Ok(bound_rollback(RollbackCapabilityObservation::new(
        RollbackProtection::HardwareCounter,
    ))));
    let attestation = Probe(Ok(AttestationCapabilityObservation::none()));
    let virtualization = Probe(Ok(VirtualizationCapabilityObservation::new(
        Virtualization::Physical,
    )));
    let composed = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect("weakest key composition");

    assert_eq!(
        composed.snapshot().key_protection,
        KeyProtection::SoftwareOnly
    );
}

#[test]
fn mixed_key_algorithms_fail_closed() {
    let keys = Probe(Ok(bound_active_keys(ActiveKeyCapabilities::new(
        key(KeyProtection::HardwareBacked, KeyAlgorithm::P256),
        key(KeyProtection::HardwareBacked, KeyAlgorithm::Ed25519),
        key(KeyProtection::HardwareBacked, KeyAlgorithm::P256),
    ))));
    let rollback = Probe(Ok(bound_rollback(RollbackCapabilityObservation::new(
        RollbackProtection::HardwareCounter,
    ))));
    let attestation = Probe(Ok(AttestationCapabilityObservation::none()));
    let virtualization = Probe(Ok(VirtualizationCapabilityObservation::new(
        Virtualization::Physical,
    )));
    let error = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect_err("mixed algorithms must not be flattened");

    assert_eq!(error.code, CoreErrorCode::TamperDetected);
}

#[test]
fn provider_errors_are_not_converted_to_capability_downgrades() {
    let keys = Probe::<ActiveKeyCapabilities>(Err(ProviderError::transient(
        TransientCode::TpmBusy,
        "counter probe is busy",
    )));
    let rollback = Probe(Ok(bound_rollback(RollbackCapabilityObservation::new(
        RollbackProtection::None,
    ))));
    let attestation = Probe(Ok(AttestationCapabilityObservation::none()));
    let virtualization = Probe(Ok(VirtualizationCapabilityObservation::new(
        Virtualization::Unknown,
    )));
    let transient = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect_err("transient probe must propagate");
    assert_eq!(transient.code, CoreErrorCode::TemporarilyUnavailable);

    let keys = Probe(Ok(bound_active_keys(ActiveKeyCapabilities::uniform(key(
        KeyProtection::HardwareBacked,
        KeyAlgorithm::P256,
    )))));
    let rollback = Probe::<RollbackCapabilityObservation>(Err(ProviderError::permanent(
        PermanentCode::CounterMissing,
        "counter probe failed",
    )));
    let permanent = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect_err("permanent probe must propagate");
    assert_eq!(permanent.code, CoreErrorCode::CounterMissing);
}

#[test]
fn transient_rollback_probe_stops_before_attestation_and_virtualization() {
    let key_calls = AtomicUsize::new(0);
    let rollback_calls = AtomicUsize::new(0);
    let attestation_calls = AtomicUsize::new(0);
    let virtualization_calls = AtomicUsize::new(0);
    let keys = CountingProbe {
        calls: &key_calls,
        result: Ok(valid_active_keys()),
    };
    let rollback = CountingProbe::<RollbackCapabilityObservation> {
        calls: &rollback_calls,
        result: Err(ProviderError::transient(
            TransientCode::TpmBusy,
            "rollback provider is busy",
        )),
    };
    let attestation = CountingProbe {
        calls: &attestation_calls,
        result: Ok(valid_attestation()),
    };
    let virtualization = CountingProbe {
        calls: &virtualization_calls,
        result: Ok(valid_virtualization()),
    };

    let error = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect_err("transient rollback probe must stop composition");

    assert_eq!(error.code, CoreErrorCode::TemporarilyUnavailable);
    assert_eq!(key_calls.load(Ordering::SeqCst), 1);
    assert_eq!(rollback_calls.load(Ordering::SeqCst), 1);
    assert_eq!(attestation_calls.load(Ordering::SeqCst), 0);
    assert_eq!(virtualization_calls.load(Ordering::SeqCst), 0);
}

#[test]
fn transient_attestation_probe_stops_before_virtualization() {
    let key_calls = AtomicUsize::new(0);
    let rollback_calls = AtomicUsize::new(0);
    let attestation_calls = AtomicUsize::new(0);
    let virtualization_calls = AtomicUsize::new(0);
    let keys = CountingProbe {
        calls: &key_calls,
        result: Ok(valid_active_keys()),
    };
    let rollback = CountingProbe {
        calls: &rollback_calls,
        result: Ok(valid_rollback()),
    };
    let attestation = CountingProbe::<AttestationCapabilityObservation> {
        calls: &attestation_calls,
        result: Err(ProviderError::transient(
            TransientCode::TemporaryIo,
            "attestation provider is temporarily unavailable",
        )),
    };
    let virtualization = CountingProbe {
        calls: &virtualization_calls,
        result: Ok(valid_virtualization()),
    };

    let error = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect_err("transient attestation probe must stop composition");

    assert_eq!(error.code, CoreErrorCode::TemporarilyUnavailable);
    assert_eq!(key_calls.load(Ordering::SeqCst), 1);
    assert_eq!(rollback_calls.load(Ordering::SeqCst), 1);
    assert_eq!(attestation_calls.load(Ordering::SeqCst), 1);
    assert_eq!(virtualization_calls.load(Ordering::SeqCst), 0);
}

#[test]
fn transient_virtualization_probe_returns_no_synthetic_snapshot() {
    let key_calls = AtomicUsize::new(0);
    let rollback_calls = AtomicUsize::new(0);
    let attestation_calls = AtomicUsize::new(0);
    let virtualization_calls = AtomicUsize::new(0);
    let keys = CountingProbe {
        calls: &key_calls,
        result: Ok(valid_active_keys()),
    };
    let rollback = CountingProbe {
        calls: &rollback_calls,
        result: Ok(valid_rollback()),
    };
    let attestation = CountingProbe {
        calls: &attestation_calls,
        result: Ok(valid_attestation()),
    };
    let virtualization = CountingProbe::<VirtualizationCapabilityObservation> {
        calls: &virtualization_calls,
        result: Err(ProviderError::transient(
            TransientCode::TemporaryIo,
            "virtualization probe is temporarily unavailable",
        )),
    };

    let error = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect_err("transient virtualization probe must not become unknown");

    assert_eq!(error.code, CoreErrorCode::TemporarilyUnavailable);
    assert_eq!(key_calls.load(Ordering::SeqCst), 1);
    assert_eq!(rollback_calls.load(Ordering::SeqCst), 1);
    assert_eq!(attestation_calls.load(Ordering::SeqCst), 1);
    assert_eq!(virtualization_calls.load(Ordering::SeqCst), 1);
}

#[test]
fn permanent_probe_corruption_maps_to_tamper_and_stops_composition() {
    let virtualization_calls = AtomicUsize::new(0);
    let keys = Probe(Ok(valid_active_keys()));
    let rollback = Probe(Ok(valid_rollback()));
    let attestation = Probe::<AttestationCapabilityObservation>(Err(ProviderError::permanent(
        PermanentCode::CorruptSecureStorage,
        "attestation provider returned corrupt evidence",
    )));
    let virtualization = CountingProbe {
        calls: &virtualization_calls,
        result: Ok(valid_virtualization()),
    };

    let error = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect_err("provider corruption must fail closed");

    assert_eq!(error.code, CoreErrorCode::TamperDetected);
    assert_eq!(virtualization_calls.load(Ordering::SeqCst), 0);
}

#[test]
fn invalid_composed_attestation_metadata_maps_to_tamper() {
    let keys = Probe(Ok(valid_active_keys()));
    let rollback = Probe(Ok(valid_rollback()));
    let attestation = Probe(Ok(AttestationCapabilityObservation::new(
        AttestationLevel::LocalUnverified,
        Some("not-a-timestamp".to_string()),
    )
    .expect("non-none attestation may carry CRL metadata")));
    let virtualization = Probe(Ok(valid_virtualization()));

    let error = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect_err("invalid provider metadata must fail closed");

    assert_eq!(error.code, CoreErrorCode::TamperDetected);
}

#[test]
fn unbound_non_none_attestation_is_rejected_as_provider_corruption() {
    let keys = Probe(Ok(valid_active_keys()));
    let rollback = Probe(Ok(valid_rollback()));
    let attestation = Probe(Ok(AttestationCapabilityObservation::new(
        AttestationLevel::LocalUnverified,
        None,
    )
    .expect("valid unbound local attestation observation")));
    let virtualization = Probe(Ok(valid_virtualization()));
    let error = CapabilityComposer::new(&keys, &rollback, &attestation, &virtualization)
        .probe()
        .expect_err("non-none attestation without an evidence binding must be rejected");

    assert_eq!(error.code, CoreErrorCode::TamperDetected);
}

#[test]
fn unbound_key_or_counter_observations_are_rejected() {
    let unbound_keys = Probe(Ok(ActiveKeyCapabilities::uniform(key(
        KeyProtection::HardwareBacked,
        KeyAlgorithm::P256,
    ))));
    let rollback = Probe(Ok(valid_rollback()));
    let attestation = Probe(Ok(valid_attestation()));
    let virtualization = Probe(Ok(valid_virtualization()));
    assert_eq!(
        CapabilityComposer::new(&unbound_keys, &rollback, &attestation, &virtualization,)
            .probe()
            .expect_err("key observations require exact resource bindings")
            .code,
        CoreErrorCode::TamperDetected
    );

    let keys = Probe(Ok(valid_active_keys()));
    let unbound_rollback = Probe(Ok(RollbackCapabilityObservation::new(
        RollbackProtection::ProtectedSoftwareCounter,
    )));
    assert_eq!(
        CapabilityComposer::new(&keys, &unbound_rollback, &attestation, &virtualization,)
            .probe()
            .expect_err("rollback observations require exact activation bindings")
            .code,
        CoreErrorCode::TamperDetected
    );
}

#[test]
fn attestation_none_rejects_crl_metadata() {
    let error = AttestationCapabilityObservation::new(
        AttestationLevel::None,
        Some("2026-07-29T00:00:00Z".to_string()),
    )
    .expect_err("CRL metadata without attestation");
    assert!(matches!(
        error,
        ProviderError::Permanent {
            code: PermanentCode::CorruptSecureStorage,
            ..
        }
    ));
}
