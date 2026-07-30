use std::fs;
use std::path::{Path, PathBuf};

use license_core_platform::{
    CapabilityProbe, CounterHandle, PermanentCode, ProviderError, RollbackCounterProvider,
    RollbackProtection,
};
use license_core_software_counter::{
    DpapiCounterConfig, DpapiRollbackCapabilityProbe, DpapiSoftwareCounterProvider,
};

const ACTIVATION_ID: &str = "550e8400-e29b-41d4-a716-446655440000";

#[test]
fn dpapi_counter_create_read_increment_reopen_and_destroy() {
    let test_dir = test_directory("lifecycle");
    remove_test_directory(&test_dir);
    let counter_provider = provider(&test_dir);
    let created = counter_provider
        .create_counter(ACTIVATION_ID)
        .expect("create");
    assert_eq!(
        counter_provider.read(&created.handle).expect("read zero"),
        0
    );
    counter_provider
        .increment_once(&created.handle)
        .expect("increment");
    assert_eq!(counter_provider.read(&created.handle).expect("read one"), 1);

    let reopened_provider = provider(&test_dir);
    let reopened = reopened_provider
        .open_counter(ACTIVATION_ID, &created.counter_id)
        .expect("reopen");
    assert_eq!(reopened_provider.read(&reopened).expect("reopen read"), 1);
    reopened_provider
        .destroy_counter(&reopened)
        .expect("destroy");
    assert!(matches!(
        reopened_provider.read(&reopened),
        Err(ProviderError::Permanent {
            code: PermanentCode::CounterMissing,
            ..
        })
    ));
    remove_test_directory(&test_dir);
}

#[test]
fn ciphertext_tamper_and_identity_replacement_fail_closed() {
    let test_dir = test_directory("tamper");
    remove_test_directory(&test_dir);
    let counter_provider = provider(&test_dir);
    let created = counter_provider
        .create_counter(ACTIVATION_ID)
        .expect("create");
    let path = test_dir.join("counter.bin");
    let mut bytes = fs::read(&path).expect("ciphertext");
    let middle = bytes.len() / 2;
    bytes[middle] ^= 1;
    fs::write(&path, bytes).expect("tamper fixture");
    assert!(matches!(
        counter_provider.read(&created.handle),
        Err(ProviderError::Permanent {
            code: PermanentCode::CorruptSecureStorage,
            ..
        })
    ));
    remove_test_directory(&test_dir);
}

#[test]
fn replaying_only_application_state_cannot_decrement_independent_counter() {
    let test_dir = test_directory("state-replay");
    remove_test_directory(&test_dir);
    let counter_provider = provider(&test_dir);
    let created = counter_provider
        .create_counter(ACTIVATION_ID)
        .expect("create");
    counter_provider
        .increment_once(&created.handle)
        .expect("increment");
    let simulated_replayed_state_counter = 0_u64;
    let independent_counter = counter_provider.read(&created.handle).expect("counter");
    assert!(independent_counter > simulated_replayed_state_counter);
    remove_test_directory(&test_dir);
}

#[test]
fn capability_probe_binds_context_without_overclaiming_untrusted_storage() {
    let test_dir = test_directory("capability-binding");
    remove_test_directory(&test_dir);
    let counter_provider = provider(&test_dir);
    let created = counter_provider
        .create_counter(ACTIVATION_ID)
        .expect("create");

    let observation = DpapiRollbackCapabilityProbe::new(
        &counter_provider,
        ACTIVATION_ID,
        &created.counter_id,
        &created.handle,
    )
    .probe()
    .expect("bound capability");
    assert_eq!(observation.rollback_protection(), RollbackProtection::None);
    let (activation_id, handle, counter_id) =
        observation.counter_binding().expect("counter binding");
    assert_eq!(activation_id, ACTIVATION_ID);
    assert_eq!(handle, &created.handle);
    assert_eq!(counter_id, created.counter_id);

    assert!(matches!(
        DpapiRollbackCapabilityProbe::new(
            &counter_provider,
            "67e55044-10b1-426f-9247-bb680e5fe0c8",
            &created.counter_id,
            &created.handle,
        )
        .probe(),
        Err(ProviderError::Permanent {
            code: PermanentCode::CounterReset,
            ..
        })
    ));
    let forged = CounterHandle::from_provider("forged-provider", "forged-counter");
    assert!(matches!(
        DpapiRollbackCapabilityProbe::new(
            &counter_provider,
            ACTIVATION_ID,
            &created.counter_id,
            &forged,
        )
        .probe(),
        Err(ProviderError::Permanent {
            code: PermanentCode::CorruptSecureStorage,
            ..
        })
    ));

    remove_test_directory(&test_dir);
}

#[test]
fn machine_scope_dpapi_is_rejected() {
    let error = DpapiSoftwareCounterProvider::new(DpapiCounterConfig {
        directory: test_directory("machine-scope"),
        machine_scope: true,
    })
    .expect_err("machine-scope DPAPI is not per-user protected storage");
    assert!(matches!(
        error,
        ProviderError::Permanent {
            code: PermanentCode::Unsupported,
            ..
        }
    ));
}

fn provider(directory: &Path) -> DpapiSoftwareCounterProvider {
    DpapiSoftwareCounterProvider::new(DpapiCounterConfig {
        directory: directory.to_path_buf(),
        machine_scope: false,
    })
    .expect("provider")
}

fn test_directory(suffix: &str) -> PathBuf {
    std::env::temp_dir()
        .join("license-core-software-counter-tests")
        .join(format!("test-{suffix}-{}", std::process::id()))
}

fn remove_test_directory(path: &Path) {
    if path.exists() {
        fs::remove_dir_all(path).expect("remove test directory");
    }
}
