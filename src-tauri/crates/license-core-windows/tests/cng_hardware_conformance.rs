#![cfg(windows)]

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use license_core_platform::{
    AttestationLevel, DeviceKeyProvider, KeyAlgorithm, KeyHandle, KeyProtection, KeyPurpose,
    PermanentCode, ProviderError, RollbackProtection, StateSigner, Virtualization,
};
use license_core_windows::WindowsCngKeyProvider;
use license_protocol::verify_p256_sha256_raw;

static UNIQUE_ID: AtomicU64 = AtomicU64::new(0);

#[test]
#[ignore = "requires an explicitly verified physical TPM; mutates the current user's Platform KSP"]
fn platform_cng_generate_sign_reopen_and_destroy() {
    let provider = WindowsCngKeyProvider::open().expect("open hardware Platform KSP");
    let capabilities = provider
        .probe_capabilities()
        .expect("probe hardware capabilities");
    assert_eq!(capabilities.key_protection, KeyProtection::HardwareBacked);
    assert_eq!(capabilities.key_algorithm, KeyAlgorithm::P256);
    assert_eq!(capabilities.rollback_protection, RollbackProtection::None);
    assert_eq!(capabilities.attestation, AttestationLevel::None);
    assert_eq!(capabilities.virtualization, Virtualization::Unknown);

    let mut cleanup = KeyCleanup::new(provider);
    let installation_id = unique_uuid();
    let activation_id = unique_uuid();
    let identity = cleanup.generate(&installation_id, KeyPurpose::Identity);
    let binding = cleanup.generate(&activation_id, KeyPurpose::LicenseBinding);
    let state = cleanup.generate(&activation_id, KeyPurpose::StateSigning);

    let identity_public = provider.public_key(&identity).expect("identity public key");
    let binding_public = provider.public_key(&binding).expect("binding public key");
    let state_public = provider.public_key(&state).expect("state public key");
    for public_key in [&identity_public, &binding_public, &state_public] {
        assert_eq!(public_key.len(), 34);
        assert_eq!(public_key[0], 0x02);
        p256::PublicKey::from_sec1_bytes(&public_key[1..]).expect("compressed P-256 point");
    }
    assert_ne!(identity_public, binding_public);
    assert_ne!(binding_public, state_public);

    for (handle, public_key, message) in [
        (&identity, &identity_public, b"hardware identity".as_slice()),
        (&binding, &binding_public, b"hardware binding".as_slice()),
        (&state, &state_public, b"hardware state".as_slice()),
    ] {
        let signature = provider.sign(handle, message).expect("hardware sign");
        assert_eq!(signature.len(), 64);
        verify_p256_sha256_raw(&public_key[1..], message, &signature)
            .expect("hardware signature verifies");
    }
    provider
        .sign_state(&state, b"hardware canonical state")
        .expect("hardware state signer");

    let reopened_provider = WindowsCngKeyProvider::open().expect("reopen Platform KSP");
    for (scope_id, purpose, expected_public) in [
        (
            installation_id.as_str(),
            KeyPurpose::Identity,
            &identity_public,
        ),
        (
            activation_id.as_str(),
            KeyPurpose::LicenseBinding,
            &binding_public,
        ),
        (
            activation_id.as_str(),
            KeyPurpose::StateSigning,
            &state_public,
        ),
    ] {
        let reopened = reopened_provider
            .open_key(scope_id, purpose)
            .expect("reopen persisted hardware key");
        assert_eq!(
            reopened_provider
                .public_key(&reopened)
                .expect("reopened public key"),
            *expected_public
        );
        let signature = reopened_provider
            .sign(&reopened, b"hardware provider-handle reopen")
            .expect("sign with reopened hardware key");
        verify_p256_sha256_raw(
            &expected_public[1..],
            b"hardware provider-handle reopen",
            &signature,
        )
        .expect("reopened hardware signature verifies");
    }

    reopened_provider
        .destroy_key(&state)
        .expect("destroy state key");
    cleanup.forget(&state);
    assert!(matches!(
        reopened_provider.open_key(&activation_id, KeyPurpose::StateSigning),
        Err(ProviderError::Permanent {
            code: PermanentCode::KeyMissing,
            ..
        })
    ));
}

struct KeyCleanup {
    provider: WindowsCngKeyProvider,
    handles: Vec<KeyHandle>,
}

impl KeyCleanup {
    fn new(provider: WindowsCngKeyProvider) -> Self {
        Self {
            provider,
            handles: Vec::new(),
        }
    }

    fn generate(&mut self, scope_id: &str, purpose: KeyPurpose) -> KeyHandle {
        let handle = self
            .provider
            .generate_key(scope_id, purpose)
            .expect("generate cleanup-tracked hardware key");
        self.handles.push(handle.clone());
        handle
    }

    fn forget(&mut self, handle: &KeyHandle) {
        self.handles.retain(|candidate| candidate != handle);
    }
}

impl Drop for KeyCleanup {
    fn drop(&mut self) {
        for handle in self.handles.drain(..) {
            let _ = self.provider.destroy_key(&handle);
        }
    }
}

fn unique_uuid() -> String {
    let time = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system clock after epoch")
        .as_nanos() as u64;
    let sequence = UNIQUE_ID.fetch_add(1, Ordering::Relaxed);
    let suffix = (time ^ sequence ^ u64::from(std::process::id())) & 0x0000_ffff_ffff_ffff;
    format!("2be774ea-f262-4ed7-a1d4-{suffix:012x}")
}
