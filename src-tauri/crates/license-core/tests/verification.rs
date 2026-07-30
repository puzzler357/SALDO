use ed25519_dalek::{Signer, SigningKey};
use license_core::{
    CoreErrorCode, OfflineVerifier, PinnedReleaseKey, RevisionMode, VerificationConfig,
};
use license_protocol::{
    assemble_signed, canonicalize, derive_device_id, derive_key_id, encode_padded_base64,
    tagged_key_from_bytes, AttestationLevel, KeyAlgorithm, KeyProtection, LaKeyStatus,
    LaTrustStoreEntry, LicenseFeatures, LicensePayload, MinimumCapabilities, PolicyPayload,
    RollbackProtection, SecurityCapabilities, Virtualization, LICENSE_VERSION, POLICY_VERSION,
};
use serde::Serialize;

const LICENSE_ID: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

struct Fixture {
    release: SigningKey,
    authority: SigningKey,
    binding_tagged: Vec<u8>,
    device_id: String,
    policy: PolicyPayload,
    license: LicensePayload,
}

impl Fixture {
    fn new() -> Self {
        let release = SigningKey::from_bytes(&[1_u8; 32]);
        let authority = SigningKey::from_bytes(&[2_u8; 32]);
        let identity = tagged_public(&SigningKey::from_bytes(&[3_u8; 32]));
        let binding_tagged = tagged_public(&SigningKey::from_bytes(&[4_u8; 32]));
        let release_tagged = tagged_public(&release);
        let authority_tagged = tagged_public(&authority);
        let release_id = derive_key_id(&release_tagged).expect("release key ID");
        let authority_id = derive_key_id(&authority_tagged).expect("authority key ID");
        let device_id = derive_device_id(&identity).expect("device ID");

        let policy = PolicyPayload {
            policy_version: POLICY_VERSION,
            policy_sequence: 0,
            product_id: "com.gas.accounting".to_string(),
            la_trust_store: vec![LaTrustStoreEntry {
                key_id: authority_id.clone(),
                public_key: encode_padded_base64(authority.verifying_key().as_bytes()),
                status: LaKeyStatus::Active,
                since: "2026-01-01T00:00:00Z".to_string(),
                accept_until: None,
            }],
            release_update_keys: Vec::new(),
            revoked_licenses: Vec::new(),
            min_license_epoch: 1,
            minimum_client_version: "1.0.0".to_string(),
            android_attestation_roots: Vec::new(),
            android_crl_snapshot: None,
            android_crl_as_of: None,
            release_key_id: release_id,
        };
        let license = LicensePayload {
            license_version: LICENSE_VERSION,
            key_id: authority_id,
            license_id: LICENSE_ID.to_string(),
            license_revision: 1,
            issued_at: "2026-01-01T00:00:00Z".to_string(),
            product_id: "com.gas.accounting".to_string(),
            device_id: device_id.clone(),
            device_public_key: tagged_key_from_bytes(&binding_tagged),
            valid_from: "2026-01-01T00:00:00Z".to_string(),
            valid_until: "2027-01-01T00:00:00Z".to_string(),
            features: LicenseFeatures {
                max_users: 25,
                modules: vec!["reports".to_string(), "treasury".to_string()],
                min_capabilities: MinimumCapabilities {
                    key_protection: KeyProtection::OsProtected,
                    rollback_protection: RollbackProtection::ProtectedSoftwareCounter,
                    attestation: AttestationLevel::None,
                    virtualization: Some(Virtualization::Unknown),
                },
            },
            license_epoch: 1,
            minimum_client_version: Some("1.0.0".to_string()),
        };
        Self {
            release,
            authority,
            binding_tagged,
            device_id,
            policy,
            license,
        }
    }

    fn verifier(&self) -> OfflineVerifier {
        self.verifier_with(self.device_id.clone(), self.binding_tagged.clone(), "1.0.0")
    }

    fn verifier_with(
        &self,
        device_id: String,
        binding_public_key: Vec<u8>,
        client_version: &str,
    ) -> OfflineVerifier {
        let release_tagged = tagged_public(&self.release);
        OfflineVerifier::new(VerificationConfig {
            product_id: "com.gas.accounting".to_string(),
            current_client_version: client_version.to_string(),
            effective_now_utc: "2026-07-28T00:00:00Z".to_string(),
            device_id,
            binding_public_key,
            pinned_release_keys: vec![PinnedReleaseKey {
                key_id: derive_key_id(&release_tagged).expect("release key ID"),
                public_key: self.release.verifying_key().as_bytes().to_vec(),
            }],
        })
        .expect("offline verifier")
    }

    fn signed_policy(&self, payload: &PolicyPayload) -> Vec<u8> {
        sign(payload, &self.release)
    }

    fn signed_license(&self, payload: &LicensePayload) -> Vec<u8> {
        sign(payload, &self.authority)
    }
}

#[test]
fn verifies_policy_then_license_with_all_static_bindings() {
    let fixture = Fixture::new();
    let verifier = fixture.verifier();
    let policy = verifier
        .verify_policy_artifact(&fixture.signed_policy(&fixture.policy))
        .expect("verified policy");
    let verified = verifier
        .verify_license_for_runtime(
            &fixture.signed_license(&fixture.license),
            &policy,
            &observed_capabilities(),
            RevisionMode::Check {
                accepted_revision: 1,
            },
        )
        .expect("verified license");
    assert_eq!(verified.license_id, LICENSE_ID);
    assert_eq!(verified.license_revision, 1);
}

#[test]
fn tamper_wrong_product_and_device_mismatch_are_distinct_fail_closed_results() {
    let fixture = Fixture::new();
    let verifier = fixture.verifier();
    let policy = verifier
        .verify_policy_artifact(&fixture.signed_policy(&fixture.policy))
        .expect("policy");

    let mut tampered = fixture.signed_license(&fixture.license);
    let position = tampered
        .windows(b"max_users\":25".len())
        .position(|window| window == b"max_users\":25")
        .expect("max_users bytes");
    let digit = position + b"max_users\":2".len();
    tampered[digit] = b'6';
    assert_eq!(
        verifier
            .verify_license_for_runtime(
                &tampered,
                &policy,
                &observed_capabilities(),
                RevisionMode::Recovery,
            )
            .expect_err("tamper")
            .code,
        CoreErrorCode::TamperDetected
    );

    let mut wrong_product = fixture.license.clone();
    wrong_product.product_id = "other.product".to_string();
    assert_eq!(
        verifier
            .verify_license_for_runtime(
                &fixture.signed_license(&wrong_product),
                &policy,
                &observed_capabilities(),
                RevisionMode::Recovery,
            )
            .expect_err("wrong product")
            .code,
        CoreErrorCode::WrongProduct
    );

    let other_device = "11".repeat(32);
    let wrong_device_verifier =
        fixture.verifier_with(other_device, fixture.binding_tagged.clone(), "1.0.0");
    assert_eq!(
        wrong_device_verifier
            .verify_license_for_runtime(
                &fixture.signed_license(&fixture.license),
                &policy,
                &observed_capabilities(),
                RevisionMode::Recovery,
            )
            .expect_err("device mismatch")
            .code,
        CoreErrorCode::DeviceMismatch
    );
}

#[test]
fn policy_revocation_key_revocation_and_epoch_are_enforced() {
    let fixture = Fixture::new();
    let verifier = fixture.verifier();

    let mut revoked_license_policy = fixture.policy.clone();
    revoked_license_policy.revoked_licenses = vec![LICENSE_ID.to_string()];
    let policy = verifier
        .verify_policy_artifact(&fixture.signed_policy(&revoked_license_policy))
        .expect("revocation policy");
    assert_eq!(
        verifier
            .verify_license_for_runtime(
                &fixture.signed_license(&fixture.license),
                &policy,
                &observed_capabilities(),
                RevisionMode::Recovery,
            )
            .expect_err("revoked license")
            .code,
        CoreErrorCode::Revoked
    );

    let mut revoked_key_policy = fixture.policy.clone();
    revoked_key_policy.la_trust_store[0].status = LaKeyStatus::Revoked;
    let policy = verifier
        .verify_policy_artifact(&fixture.signed_policy(&revoked_key_policy))
        .expect("key revocation policy");
    assert_eq!(
        verifier
            .verify_license_for_runtime(
                &fixture.signed_license(&fixture.license),
                &policy,
                &observed_capabilities(),
                RevisionMode::Recovery,
            )
            .expect_err("revoked key")
            .code,
        CoreErrorCode::RevokedOrUntrusted
    );

    let mut epoch_policy = fixture.policy.clone();
    epoch_policy.min_license_epoch = 2;
    let policy = verifier
        .verify_policy_artifact(&fixture.signed_policy(&epoch_policy))
        .expect("epoch policy");
    assert_eq!(
        verifier
            .verify_license_for_runtime(
                &fixture.signed_license(&fixture.license),
                &policy,
                &observed_capabilities(),
                RevisionMode::Recovery,
            )
            .expect_err("old epoch")
            .code,
        CoreErrorCode::LicenseReissueRequired
    );
}

#[test]
fn renewal_revision_is_strict_and_removed_entitlements_do_not_return() {
    let fixture = Fixture::new();
    let verifier = fixture.verifier();
    let policy = verifier
        .verify_policy_artifact(&fixture.signed_policy(&fixture.policy))
        .expect("policy");

    assert_eq!(
        verifier
            .verify_license_for_runtime(
                &fixture.signed_license(&fixture.license),
                &policy,
                &observed_capabilities(),
                RevisionMode::RenewalImport {
                    accepted_revision: 1,
                },
            )
            .expect_err("same revision replay")
            .code,
        CoreErrorCode::LicenseRollbackDetected
    );

    let mut renewal = fixture.license.clone();
    renewal.license_revision = 2;
    renewal.features.modules = vec!["reports".to_string()];
    let verified = verifier
        .verify_license_for_runtime(
            &fixture.signed_license(&renewal),
            &policy,
            &observed_capabilities(),
            RevisionMode::RenewalImport {
                accepted_revision: 1,
            },
        )
        .expect("strictly newer renewal");
    let modules = &verified.payload.expect("payload").features.modules;
    assert_eq!(modules, &["reports"]);

    assert_eq!(
        verifier
            .verify_license_for_runtime(
                &fixture.signed_license(&fixture.license),
                &policy,
                &observed_capabilities(),
                RevisionMode::Check {
                    accepted_revision: 2,
                },
            )
            .expect_err("old entitlement replay")
            .code,
        CoreErrorCode::LicenseRollbackDetected
    );
}

#[test]
fn minimum_client_and_capabilities_are_independent_fail_closed_checks() {
    let fixture = Fixture::new();
    let old_client = fixture.verifier_with(
        fixture.device_id.clone(),
        fixture.binding_tagged.clone(),
        "0.9.0",
    );
    assert_eq!(
        old_client
            .verify_policy_artifact(&fixture.signed_policy(&fixture.policy))
            .expect_err("old client")
            .code,
        CoreErrorCode::UpdateRequired
    );

    let verifier = fixture.verifier();
    let policy = verifier
        .verify_policy_artifact(&fixture.signed_policy(&fixture.policy))
        .expect("policy");
    let mut required_hardware = fixture.license.clone();
    required_hardware.features.min_capabilities.key_protection = KeyProtection::HardwareBacked;
    assert_eq!(
        verifier
            .verify_license_for_runtime(
                &fixture.signed_license(&required_hardware),
                &policy,
                &observed_capabilities(),
                RevisionMode::Recovery,
            )
            .expect_err("capability mismatch")
            .code,
        CoreErrorCode::CapabilityMismatch
    );
}

#[test]
fn tampered_policy_signature_is_rejected_before_license_lookup() {
    let fixture = Fixture::new();
    let verifier = fixture.verifier();
    let mut bytes = fixture.signed_policy(&fixture.policy);
    let position = bytes
        .windows(b"min_license_epoch\":1".len())
        .position(|window| window == b"min_license_epoch\":1")
        .expect("epoch bytes");
    let digit = position + b"min_license_epoch\":".len();
    bytes[digit] = b'2';
    assert_eq!(
        verifier
            .verify_policy_artifact(&bytes)
            .expect_err("tampered policy")
            .code,
        CoreErrorCode::TamperDetected
    );
}

fn sign<T: Serialize + license_protocol::Validate>(
    payload: &T,
    signing_key: &SigningKey,
) -> Vec<u8> {
    let canonical = canonicalize(payload).expect("canonical payload");
    let signature = signing_key.sign(&canonical).to_bytes();
    assemble_signed(payload, &signature).expect("signed artifact")
}

fn tagged_public(signing_key: &SigningKey) -> Vec<u8> {
    let mut tagged = vec![0x01];
    tagged.extend_from_slice(signing_key.verifying_key().as_bytes());
    tagged
}

fn observed_capabilities() -> SecurityCapabilities {
    SecurityCapabilities {
        key_protection: KeyProtection::OsProtected,
        rollback_protection: RollbackProtection::ProtectedSoftwareCounter,
        attestation: AttestationLevel::None,
        virtualization: Virtualization::Unknown,
        key_algorithm: KeyAlgorithm::Ed25519,
        attestation_crl_as_of: None,
    }
}
