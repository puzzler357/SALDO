use ed25519_dalek::{Signer, SigningKey};
use license_core::{
    release_delegation_message, CoreErrorCode, UpdateContext, UpdatePkiVerifier, UPDATE_MAGIC,
};
use license_protocol::{
    assemble_signed, canonicalize, derive_key_id, encode_padded_base64, LaKeyStatus,
    LaTrustStoreEntry, PayloadType, PolicyPayload, ReleaseUpdateKey, UpdateManifestPayload,
    UpdatePayloadDescriptor, Validate, POLICY_VERSION,
};
use sha2::{Digest, Sha256};

const PRODUCT_ID: &str = "com.gas.accounting";
const NOW: &str = "2026-07-28T00:00:00Z";

struct Fixture {
    root: SigningKey,
    release: SigningKey,
    release_entry: ReleaseUpdateKey,
    policy: PolicyPayload,
}

impl Fixture {
    fn new() -> Self {
        let root = SigningKey::from_bytes(&[91; 32]);
        let release = SigningKey::from_bytes(&[92; 32]);
        let release_public = release.verifying_key().to_bytes();
        let mut tagged = vec![0x01];
        tagged.extend_from_slice(&release_public);
        let key_id = derive_key_id(&tagged).expect("release key id");
        let mut release_entry = ReleaseUpdateKey {
            key_id: key_id.clone(),
            public_key: encode_padded_base64(&release_public),
            valid_from: "2026-01-01T00:00:00Z".to_owned(),
            valid_until: "2027-01-01T00:00:00Z".to_owned(),
            product_id: PRODUCT_ID.to_owned(),
            max_policy_sequence: 100,
            recovery_root_delegation: encode_padded_base64(&[0; 64]),
        };
        release_entry.recovery_root_delegation = encode_padded_base64(
            &root
                .sign(&release_delegation_message(&release_entry).expect("delegation message"))
                .to_bytes(),
        );
        let policy = PolicyPayload {
            policy_version: POLICY_VERSION,
            policy_sequence: 2,
            product_id: PRODUCT_ID.to_owned(),
            la_trust_store: vec![LaTrustStoreEntry {
                key_id: key_id.clone(),
                public_key: encode_padded_base64(&release_public),
                status: LaKeyStatus::Active,
                since: "2026-01-01T00:00:00Z".to_owned(),
                accept_until: None,
            }],
            release_update_keys: vec![release_entry.clone()],
            revoked_licenses: vec![],
            min_license_epoch: 1,
            minimum_client_version: "0.1.0".to_owned(),
            android_attestation_roots: vec![],
            android_crl_snapshot: None,
            android_crl_as_of: None,
            release_key_id: key_id,
        };
        Self {
            root,
            release,
            release_entry,
            policy,
        }
    }

    fn verifier(&self) -> UpdatePkiVerifier {
        UpdatePkiVerifier::new(self.root.verifying_key().to_bytes()).expect("root verifier")
    }

    fn signed_policy(&self, policy: &PolicyPayload) -> Vec<u8> {
        signed(policy, &self.release)
    }

    fn package(&self) -> Vec<u8> {
        let policy_bytes = self.signed_policy(&self.policy);
        let binary = b"signed-by-platform-test-binary".to_vec();
        let payloads = vec![
            (
                UpdatePayloadDescriptor {
                    name: "policy.bundle".to_owned(),
                    payload_type: PayloadType::PolicyBundle,
                    size: u64::try_from(policy_bytes.len()).expect("policy length"),
                    sha256: sha256_hex(&policy_bytes),
                },
                policy_bytes.clone(),
            ),
            (
                UpdatePayloadDescriptor {
                    name: "client.bin".to_owned(),
                    payload_type: PayloadType::ClientBinary,
                    size: u64::try_from(binary.len()).expect("binary length"),
                    sha256: sha256_hex(&binary),
                },
                binary,
            ),
        ];
        let manifest = UpdateManifestPayload {
            manifest_version: license_protocol::MANIFEST_VERSION,
            product_id: PRODUCT_ID.to_owned(),
            policy_sequence: self.policy.policy_sequence,
            package_id: "67e55044-10b1-426f-9247-bb680e5fe0c8".to_owned(),
            created_at: NOW.to_owned(),
            target_platforms: vec!["windows".to_owned()],
            architectures: vec!["x86_64".to_owned()],
            min_installed_client_version: "0.1.0".to_owned(),
            payloads: payloads
                .iter()
                .map(|(descriptor, _)| descriptor.clone())
                .collect(),
            new_policy_sha256: sha256_hex(&policy_bytes),
            release_key_id: self.release_entry.key_id.clone(),
        };
        encode_container(&signed(&manifest, &self.release), &payloads)
    }
}

#[test]
fn verifies_root_delegation_release_signature_and_exact_container() {
    let fixture = Fixture::new();
    let installed_policy = fixture
        .verifier()
        .verify_policy(&fixture.signed_policy(&fixture.policy), PRODUCT_ID, NOW)
        .expect("installed policy");
    let package = fixture
        .verifier()
        .verify_container(&fixture.package(), &installed_policy, context(1))
        .expect("verified package");
    assert_eq!(package.manifest.policy_sequence, 2);
    assert_eq!(package.payloads.len(), 2);
    assert_eq!(package.payloads[0].name, "policy.bundle");
}

#[test]
fn blocks_sequence_replay_wrong_target_tamper_truncation_and_trailing_data() {
    let fixture = Fixture::new();
    let verifier = fixture.verifier();
    let trusted = verifier
        .verify_policy(&fixture.signed_policy(&fixture.policy), PRODUCT_ID, NOW)
        .expect("policy");
    let package = fixture.package();
    assert_eq!(
        verifier
            .verify_container(&package, &trusted, context(2))
            .expect_err("replay")
            .code,
        CoreErrorCode::UpdateRollbackDetected
    );
    let mut wrong_target = context(1);
    wrong_target.architecture = "aarch64";
    assert_eq!(
        verifier
            .verify_container(&package, &trusted, wrong_target)
            .expect_err("target")
            .code,
        CoreErrorCode::UpdateRequired
    );

    let mut tampered = package.clone();
    let last = tampered.len() - 1;
    tampered[last] ^= 1;
    assert_eq!(
        verifier
            .verify_container(&tampered, &trusted, context(1))
            .expect_err("payload hash")
            .code,
        CoreErrorCode::TamperDetected
    );
    assert_eq!(
        verifier
            .verify_container(&package[..package.len() - 1], &trusted, context(1))
            .expect_err("truncated")
            .code,
        CoreErrorCode::TamperDetected
    );
    let mut trailing = package;
    trailing.push(0);
    assert_eq!(
        verifier
            .verify_container(&trailing, &trusted, context(1))
            .expect_err("trailing")
            .code,
        CoreErrorCode::TamperDetected
    );
}

#[test]
fn release_key_cannot_self_rotate_without_recovery_root_delegation() {
    let fixture = Fixture::new();
    let successor = SigningKey::from_bytes(&[93; 32]);
    let successor_public = successor.verifying_key().to_bytes();
    let mut tagged = vec![0x01];
    tagged.extend_from_slice(&successor_public);
    let mut forged = fixture.policy.clone();
    forged.policy_sequence = 3;
    forged.release_update_keys.push(ReleaseUpdateKey {
        key_id: derive_key_id(&tagged).expect("successor id"),
        public_key: encode_padded_base64(&successor_public),
        valid_from: "2026-01-01T00:00:00Z".to_owned(),
        valid_until: "2027-01-01T00:00:00Z".to_owned(),
        product_id: PRODUCT_ID.to_owned(),
        max_policy_sequence: 100,
        recovery_root_delegation: encode_padded_base64(&fixture.release.sign(b"forged").to_bytes()),
    });
    forged
        .release_update_keys
        .sort_by(|left, right| left.key_id.cmp(&right.key_id));
    assert_eq!(
        fixture
            .verifier()
            .verify_policy(&fixture.signed_policy(&forged), PRODUCT_ID, NOW)
            .expect_err("self rotation")
            .code,
        CoreErrorCode::RevokedOrUntrusted
    );
}

#[test]
fn recovery_root_delegated_successor_is_accepted() {
    let fixture = Fixture::new();
    let successor = SigningKey::from_bytes(&[94; 32]);
    let successor_public = successor.verifying_key().to_bytes();
    let mut tagged = vec![0x01];
    tagged.extend_from_slice(&successor_public);
    let mut successor_entry = ReleaseUpdateKey {
        key_id: derive_key_id(&tagged).expect("successor id"),
        public_key: encode_padded_base64(&successor_public),
        valid_from: "2026-01-01T00:00:00Z".to_owned(),
        valid_until: "2027-01-01T00:00:00Z".to_owned(),
        product_id: PRODUCT_ID.to_owned(),
        max_policy_sequence: 100,
        recovery_root_delegation: encode_padded_base64(&[0; 64]),
    };
    successor_entry.recovery_root_delegation = encode_padded_base64(
        &fixture
            .root
            .sign(
                &release_delegation_message(&successor_entry)
                    .expect("successor delegation message"),
            )
            .to_bytes(),
    );
    let mut rotated = fixture.policy.clone();
    rotated.policy_sequence = 3;
    rotated.release_key_id = successor_entry.key_id.clone();
    rotated.release_update_keys = vec![successor_entry];
    let verified = fixture
        .verifier()
        .verify_policy(&signed(&rotated, &successor), PRODUCT_ID, NOW)
        .expect("root rotation");
    assert_eq!(verified.policy_sequence, 3);
}

#[test]
fn unsafe_payload_name_is_rejected_before_container_creation() {
    let descriptor = UpdatePayloadDescriptor {
        name: "../policy".to_owned(),
        payload_type: PayloadType::PolicyBundle,
        size: 1,
        sha256: sha256_hex(&[1]),
    };
    assert!(descriptor.validate().is_err());
}

fn signed<T: serde::Serialize + Validate>(payload: &T, key: &SigningKey) -> Vec<u8> {
    let canonical = canonicalize(payload).expect("canonical");
    assemble_signed(payload, &key.sign(&canonical).to_bytes()).expect("signed")
}

fn encode_container(manifest: &[u8], payloads: &[(UpdatePayloadDescriptor, Vec<u8>)]) -> Vec<u8> {
    let mut bytes = UPDATE_MAGIC.to_vec();
    bytes.extend_from_slice(
        &u32::try_from(manifest.len())
            .expect("manifest length")
            .to_be_bytes(),
    );
    bytes.extend_from_slice(manifest);
    for (descriptor, payload) in payloads {
        bytes.extend_from_slice(
            &u16::try_from(descriptor.name.len())
                .expect("name length")
                .to_be_bytes(),
        );
        bytes.extend_from_slice(descriptor.name.as_bytes());
        bytes.extend_from_slice(
            &u64::try_from(payload.len())
                .expect("payload length")
                .to_be_bytes(),
        );
        bytes.extend_from_slice(payload);
    }
    bytes
}

fn context(accepted_policy_sequence: u64) -> UpdateContext<'static> {
    UpdateContext {
        product_id: PRODUCT_ID,
        target_platform: "windows",
        architecture: "x86_64",
        installed_client_version: "0.1.0",
        effective_now_utc: NOW,
        accepted_policy_sequence,
    }
}

fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut output = String::with_capacity(64);
    for byte in digest {
        use std::fmt::Write as _;
        write!(&mut output, "{byte:02x}").expect("String write");
    }
    output
}
