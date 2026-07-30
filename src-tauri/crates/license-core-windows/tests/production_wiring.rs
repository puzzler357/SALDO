#![cfg(windows)]
#![cfg(test)]

use license_core_platform::{
    BootSource, DeviceKeyRegistry, ProviderError, RollbackCounterRegistry, TimeSource,
};
use license_core_windows::{
    WindowsBootSource, WindowsCngKeyProvider, WindowsCngKeyRegistry, WindowsTimeSource,
    WindowsTpmCounterRegistry, WindowsTpmNvConfig, WindowsTpmNvSlotFactory,
};

// ---------------------------------------------------------------------------
// WindowsCngKeyRegistry
// ---------------------------------------------------------------------------

fn test_keys() -> WindowsCngKeyRegistry {
    // `open()` uses the Platform KSP available on every Windows install.
    let provider = WindowsCngKeyProvider::open().expect("open Platform KSP");
    WindowsCngKeyRegistry::new(provider)
}

#[test]
fn cng_registry_resolves_device_keys_for_matching_provider() {
    let registry = test_keys();
    let resolved = registry
        .resolve_device_keys("windows-cng-p256")
        .expect("resolve device keys");
    let report = resolved.probe_capabilities().expect("probe capabilities");
    assert_eq!(
        report.key_algorithm,
        license_core_platform::KeyAlgorithm::P256
    );
}

#[test]
fn cng_registry_rejects_unknown_provider_id() {
    let registry = test_keys();
    let result = registry.resolve_device_keys("unknown-provider");
    let error = result.err().expect("unknown provider must fail");
    match error {
        ProviderError::Permanent { code, .. } => {
            assert_eq!(code, license_core_platform::PermanentCode::KeyMissing);
        }
        other => panic!("expected permanent KeyMissing, got {other:?}"),
    }
}

#[test]
fn cng_registry_resolves_state_signer_for_matching_provider() {
    let registry = test_keys();
    let signer = registry
        .resolve_state_signer("windows-cng-p256")
        .expect("resolve state signer");
    let canonical = b"test canonical bytes";
    let signature = signer.sign_state(
        &license_core_platform::KeyHandle::from_provider("windows-cng-p256", "test-alias"),
        canonical,
    );
    // The signer is the CNG provider itself; signing with an arbitrary handle
    // will fail because the key does not exist, but the resolution succeeds.
    assert!(signature.is_err());
}

#[test]
fn cng_registry_state_signer_rejects_unknown_provider_id() {
    let registry = test_keys();
    let result = registry.resolve_state_signer("unknown-provider");
    let error = result.err().expect("unknown provider must fail");
    match error {
        ProviderError::Permanent { code, .. } => {
            assert_eq!(code, license_core_platform::PermanentCode::KeyMissing);
        }
        other => panic!("expected permanent KeyMissing, got {other:?}"),
    }
}

// ---------------------------------------------------------------------------
// WindowsTpmCounterRegistry
// ---------------------------------------------------------------------------

fn test_counters() -> WindowsTpmCounterRegistry {
    // The factory needs at least two configs. Construction validates configs
    // but does not touch the TPM, so these tests can run without physical
    // hardware. Authorization values must satisfy the config validation
    // (non-empty owner, 32-byte index).
    let configs = [
        WindowsTpmNvConfig {
            nv_index: 0x0100_0010,
            owner_authorization: zeroize::Zeroizing::new(vec![0x01; 16]),
            index_authorization: zeroize::Zeroizing::new(vec![0x02; 32]),
        },
        WindowsTpmNvConfig {
            nv_index: 0x0100_0011,
            owner_authorization: zeroize::Zeroizing::new(vec![0x03; 16]),
            index_authorization: zeroize::Zeroizing::new(vec![0x04; 32]),
        },
    ];
    let factory = WindowsTpmNvSlotFactory::new(configs.to_vec()).expect("factory");
    WindowsTpmCounterRegistry::new(factory)
}

#[test]
fn tpm_registry_resolves_counters_for_matching_provider() {
    let registry = test_counters();
    let resolved = registry
        .resolve_counters("windows-tpm2-nv")
        .expect("resolve counters");
    assert_eq!(
        resolved.rollback_protection(),
        license_core_platform::RollbackProtection::HardwareCounter
    );
}

#[test]
fn tpm_registry_rejects_unknown_provider_id() {
    let registry = test_counters();
    let result = registry.resolve_counters("unknown-provider");
    let error = result.err().expect("unknown provider must fail");
    match error {
        ProviderError::Permanent { code, .. } => {
            assert_eq!(code, license_core_platform::PermanentCode::CounterMissing);
        }
        other => panic!("expected permanent CounterMissing, got {other:?}"),
    }
}

// ---------------------------------------------------------------------------
// WindowsTimeSource
// ---------------------------------------------------------------------------

#[test]
fn time_source_returns_valid_timestamps() {
    let source = WindowsTimeSource::new();
    let snapshot1 = source.now().expect("first timestamp");
    assert!(snapshot1.wall_unix_seconds > 0);
    assert!(snapshot1.monotonic >= std::time::Duration::ZERO);

    std::thread::sleep(std::time::Duration::from_millis(10));
    let snapshot2 = source.now().expect("second timestamp");
    assert!(snapshot2.wall_unix_seconds >= snapshot1.wall_unix_seconds);
    assert!(snapshot2.monotonic >= snapshot1.monotonic);
}

#[test]
fn time_source_default_is_valid() {
    let source: WindowsTimeSource = Default::default();
    let snapshot = source.now().expect("default time source");
    assert!(snapshot.wall_unix_seconds > 0);
}

// ---------------------------------------------------------------------------
// WindowsBootSource
// ---------------------------------------------------------------------------

#[test]
fn boot_source_returns_stable_per_boot_id() {
    let source = WindowsBootSource::new().expect("boot source");
    let id1 = source.boot_id().expect("first boot id");
    let id2 = source.boot_id().expect("second boot id");
    assert_eq!(id1, id2, "boot ID must be stable within a boot session");
    assert!(!id1.is_empty());
}

#[test]
fn boot_source_id_contains_machine_guid() {
    let source = WindowsBootSource::new().expect("boot source");
    let id = source.boot_id().expect("boot id");
    // Format is "{machine_guid}:{uptime_ms}"
    let colon = id.rfind(':').expect("boot ID must contain a colon");
    let guid = &id[..colon];
    assert!(!guid.is_empty(), "machine GUID part must not be empty");
    assert_ne!(guid, "0", "machine GUID must not be zero");
}
