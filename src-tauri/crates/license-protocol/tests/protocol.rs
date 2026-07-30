use base64::prelude::{Engine as _, BASE64_STANDARD};
use ed25519_dalek::SigningKey as Ed25519SigningKey;
use license_protocol::{
    canonicalize_value, decode_padded_base64, derive_device_id, derive_key_id,
    encode_padded_base64, parse_signed, parse_strict_value, validate_module_id, validate_semver,
    validate_tagged_public_key, validate_timestamp, validate_uuid_v4, verify_p256_sha256_raw,
    ActivationRequestPayload, AttestationLevel, KeyAlgorithm, KeyProtection, LicensePayload,
    ProtocolErrorCode, RollbackProtection, SecurityCapabilities, SignatureAlgorithm,
    TaggedPublicKey, Validate, Virtualization, MAX_LICENSE_BYTES, REQUEST_VERSION,
};
use p256::ecdsa::{signature::Signer as _, Signature as P256Signature, SigningKey};
use p256::elliptic_curve::sec1::ToSec1Point;
use serde_json::{json, Value};

const SIGNED_LICENSE: &[u8] =
    include_bytes!("../../../protocol-artifacts/test-vectors/license-v2/signed-license.json");
const CANONICAL_LICENSE: &[u8] =
    include_bytes!("../../../protocol-artifacts/test-vectors/license-v2/canonical-payload.json");
const VECTOR: &str =
    include_str!("../../../protocol-artifacts/test-vectors/license-v2/vector.json");
const DUPLICATE: &[u8] =
    include_bytes!("../../../protocol-artifacts/test-vectors/invalid/duplicate-key.json");
const NON_INTEGER: &[u8] =
    include_bytes!("../../../protocol-artifacts/test-vectors/invalid/non-integer.json");
const TRAILING: &[u8] =
    include_bytes!("../../../protocol-artifacts/test-vectors/invalid/trailing-data.json");

#[test]
fn golden_license_vector_is_byte_exact_and_signature_valid() {
    let parsed = parse_signed::<LicensePayload>(SIGNED_LICENSE, MAX_LICENSE_BYTES)
        .expect("committed golden license must parse");
    assert_eq!(
        parsed.canonical_payload,
        trim_single_newline(CANONICAL_LICENSE)
    );

    let vector: Value = serde_json::from_str(VECTOR).expect("vector metadata must be JSON");
    let authority_public = decode_padded_base64(
        vector["authority_public_key_base64"]
            .as_str()
            .expect("public key string"),
    )
    .expect("public key Base64");
    license_protocol::verify_ed25519(
        &authority_public,
        &parsed.canonical_payload,
        &parsed.signature,
    )
    .expect("golden signature must verify");

    let identity = decode_padded_base64(
        vector["identity_tagged_public_key_base64"]
            .as_str()
            .expect("identity string"),
    )
    .expect("identity Base64");
    assert_eq!(
        derive_device_id(&identity).expect("device ID derivation"),
        vector["device_id"].as_str().expect("device ID string")
    );

    let mut authority_tagged = vec![0x01];
    authority_tagged.extend_from_slice(&authority_public);
    assert_eq!(
        derive_key_id(&authority_tagged).expect("key ID derivation"),
        vector["authority_key_id"].as_str().expect("key ID string")
    );
}

#[test]
fn tampered_golden_payload_fails_signature_verification() {
    let mut value = parse_strict_value(SIGNED_LICENSE, MAX_LICENSE_BYTES)
        .expect("golden license is strict JSON");
    value["features"]["max_users"] = json!(26);
    let bytes = serde_json::to_vec(&value).expect("serialize mutation");
    let parsed =
        parse_signed::<LicensePayload>(&bytes, MAX_LICENSE_BYTES).expect("schema remains valid");
    let vector: Value = serde_json::from_str(VECTOR).expect("vector metadata");
    let public_key = decode_padded_base64(
        vector["authority_public_key_base64"]
            .as_str()
            .expect("public key string"),
    )
    .expect("public key Base64");
    let error =
        license_protocol::verify_ed25519(&public_key, &parsed.canonical_payload, &parsed.signature)
            .expect_err("tampering must invalidate the signature");
    assert_eq!(error.code, ProtocolErrorCode::InvalidSignature);
}

#[test]
fn strict_boundary_rejects_duplicate_non_integer_and_trailing_data() {
    assert_code(
        parse_strict_value(DUPLICATE, MAX_LICENSE_BYTES),
        ProtocolErrorCode::DuplicateKey,
    );
    assert_code(
        parse_strict_value(NON_INTEGER, MAX_LICENSE_BYTES),
        ProtocolErrorCode::NonIntegerNumber,
    );
    assert_code(
        parse_strict_value(TRAILING, MAX_LICENSE_BYTES),
        ProtocolErrorCode::TrailingData,
    );
}

#[test]
fn strict_boundary_rejects_bom_invalid_utf8_and_oversize_before_schema() {
    assert_code(
        parse_strict_value(b"\xef\xbb\xbf{}", MAX_LICENSE_BYTES),
        ProtocolErrorCode::BomForbidden,
    );
    assert_code(
        parse_strict_value(
            &[b'{', b'"', 0xff, b'"', b':', b'1', b'}'],
            MAX_LICENSE_BYTES,
        ),
        ProtocolErrorCode::InvalidUtf8,
    );
    let oversized = vec![b' '; MAX_LICENSE_BYTES + 1];
    assert_code(
        parse_strict_value(&oversized, MAX_LICENSE_BYTES),
        ProtocolErrorCode::InputTooLarge,
    );
}

#[test]
fn signed_parser_rejects_unknown_fields_and_versions() {
    let mut value =
        parse_strict_value(SIGNED_LICENSE, MAX_LICENSE_BYTES).expect("golden strict JSON");
    value
        .as_object_mut()
        .expect("license object")
        .insert("future_field".to_string(), Value::Bool(true));
    let bytes = serde_json::to_vec(&value).expect("serialize unknown field");
    assert_code(
        parse_signed::<LicensePayload>(&bytes, MAX_LICENSE_BYTES),
        ProtocolErrorCode::UnknownField,
    );

    for (version, expected) in [
        (3_u64, ProtocolErrorCode::UpdateRequired),
        (1_u64, ProtocolErrorCode::UnsupportedFormat),
    ] {
        let mut value =
            parse_strict_value(SIGNED_LICENSE, MAX_LICENSE_BYTES).expect("golden strict JSON");
        value["license_version"] = Value::Number(version.into());
        let bytes = serde_json::to_vec(&value).expect("serialize version mutation");
        assert_code(
            parse_signed::<LicensePayload>(&bytes, MAX_LICENSE_BYTES),
            expected,
        );
    }
}

#[test]
fn canonicalization_uses_jcs_property_order_and_utf8() {
    let value = json!({"z": 2, "a": "€", "nested": {"b": true, "a": 1}});
    let canonical = canonicalize_value(&value).expect("JCS canonicalization");
    assert_eq!(
        canonical,
        r#"{"a":"€","nested":{"a":1,"b":true},"z":2}"#.as_bytes()
    );
}

#[test]
fn canonicalization_rejects_integers_that_rfc8785_would_collapse() {
    assert_code(
        canonicalize_value(&json!({"counter": u64::MAX})),
        ProtocolErrorCode::IJsonIntegerOutOfRange,
    );
    assert_code(
        parse_strict_value(br#"{"counter":9007199254740992}"#, MAX_LICENSE_BYTES),
        ProtocolErrorCode::IJsonIntegerOutOfRange,
    );
    canonicalize_value(&json!({"counter": 9_007_199_254_740_991_u64}))
        .expect("largest exact I-JSON integer remains valid");
}

#[test]
fn base64_must_be_standard_and_canonically_padded() {
    assert_eq!(
        decode_padded_base64("AQID").expect("canonical Base64"),
        vec![1, 2, 3]
    );
    assert_eq!(
        decode_padded_base64("AQI=").expect("canonical padded Base64"),
        vec![1, 2]
    );
    for invalid in ["AQI", "AQI-", "AQI===", " AQI="] {
        let error = decode_padded_base64(invalid).expect_err("non-canonical Base64");
        assert_eq!(error.code, ProtocolErrorCode::InvalidBase64);
    }
}

#[test]
fn uuid_timestamp_semver_and_module_ids_are_strict() {
    validate_uuid_v4("7c9e6679-7425-40de-944b-e07fc1f90ae7").expect("canonical UUID v4");
    validate_timestamp("2026-07-28T09:00:00Z").expect("whole-second UTC timestamp");
    validate_semver("1.2.3").expect("semver");
    validate_module_id("reports.v2").expect("module ID");

    assert_eq!(
        validate_uuid_v4("7C9E6679-7425-40DE-944B-E07FC1F90AE7")
            .expect_err("uppercase UUID")
            .code,
        ProtocolErrorCode::InvalidUuid
    );
    for invalid in [
        "2026-07-28T09:00:00.1Z",
        "2026-07-28T09:00:00+00:00",
        "2026-02-30T09:00:00Z",
    ] {
        assert_eq!(
            validate_timestamp(invalid)
                .expect_err("non-exact timestamp")
                .code,
            ProtocolErrorCode::InvalidTimestamp
        );
    }
    assert_eq!(
        validate_module_id("Reports")
            .expect_err("uppercase module")
            .code,
        ProtocolErrorCode::InvalidModuleId
    );
}

#[test]
fn tagged_ed25519_and_p256_keys_are_canonical() {
    let vector: Value = serde_json::from_str(VECTOR).expect("vector metadata");
    validate_tagged_public_key(
        vector["binding_tagged_public_key_base64"]
            .as_str()
            .expect("binding key"),
    )
    .expect("tagged Ed25519 key");

    let secret = p256::SecretKey::from_slice(&[1_u8; 32]).expect("valid scalar");
    let encoded = secret.public_key().to_sec1_point(true);
    let mut tagged = vec![0x02];
    tagged.extend_from_slice(encoded.as_bytes());
    validate_tagged_public_key(&BASE64_STANDARD.encode(&tagged))
        .expect("tagged compressed P-256 key");

    let mut uncompressed = vec![0x02];
    uncompressed.extend_from_slice(secret.public_key().to_sec1_point(false).as_bytes());
    assert_eq!(
        validate_tagged_public_key(&BASE64_STANDARD.encode(uncompressed))
            .expect_err("uncompressed P-256 key")
            .code,
        ProtocolErrorCode::InvalidTaggedPublicKey
    );
}

#[test]
fn p256_raw_verification_requires_compressed_key_and_low_s() {
    let signing_key = SigningKey::from_slice(&[7_u8; 32]).expect("valid test scalar");
    let message = b"license-core P-256 wire-format test";
    let signature: P256Signature = signing_key.sign(message);
    let signature = signature.normalize_s();
    let public_key = signing_key.verifying_key().to_sec1_point(true);

    verify_p256_sha256_raw(
        public_key.as_bytes(),
        message,
        signature.to_bytes().as_ref(),
    )
    .expect("valid low-S signature");
    assert_eq!(
        verify_p256_sha256_raw(
            public_key.as_bytes(),
            b"tampered",
            signature.to_bytes().as_ref()
        )
        .expect_err("message tampering")
        .code,
        ProtocolErrorCode::InvalidSignature
    );

    let mut high_s = signature.to_bytes().to_vec();
    let reflected_s = subtract_from_p256_order(&high_s[32..]);
    high_s[32..].copy_from_slice(&reflected_s);
    assert_eq!(
        verify_p256_sha256_raw(public_key.as_bytes(), message, &high_s)
            .expect_err("high-S malleable signature")
            .code,
        ProtocolErrorCode::InvalidSignature
    );

    let uncompressed = signing_key.verifying_key().to_sec1_point(false);
    assert_eq!(
        verify_p256_sha256_raw(
            uncompressed.as_bytes(),
            message,
            signature.to_bytes().as_ref()
        )
        .expect_err("uncompressed key")
        .code,
        ProtocolErrorCode::InvalidTaggedPublicKey
    );
}

#[test]
fn activation_request_rejects_mixed_or_misreported_key_algorithms() {
    let tagged_ed25519 = |fill: u8| {
        let mut bytes = vec![0x01];
        bytes.extend_from_slice(
            &Ed25519SigningKey::from_bytes(&[fill; 32])
                .verifying_key()
                .to_bytes(),
        );
        TaggedPublicKey(encode_padded_base64(&bytes))
    };
    let identity = tagged_ed25519(0x33);
    let binding = tagged_ed25519(0x44);
    let state = tagged_ed25519(0x55);
    let p256 = {
        let signing_key = SigningKey::from_slice(&[7_u8; 32]).expect("valid test scalar");
        let mut bytes = vec![0x02];
        bytes.extend_from_slice(signing_key.verifying_key().to_sec1_point(true).as_bytes());
        TaggedPublicKey(encode_padded_base64(&bytes))
    };
    let identity_bytes = decode_padded_base64(&identity.0).expect("identity key");
    let mut payload = ActivationRequestPayload {
        request_version: REQUEST_VERSION,
        request_id: "67e55044-10b1-426f-9247-bb680e5fe0c8".to_string(),
        activation_id: "550e8400-e29b-41d4-a716-446655440000".to_string(),
        product_id: "com.gas.accounting".to_string(),
        device_id: derive_device_id(&identity_bytes).expect("device ID"),
        identity_public_key: identity.clone(),
        device_public_key: binding,
        state_signing_public_key: p256,
        capabilities: SecurityCapabilities {
            key_protection: KeyProtection::SoftwareOnly,
            rollback_protection: RollbackProtection::None,
            attestation: AttestationLevel::None,
            virtualization: Virtualization::Unknown,
            key_algorithm: KeyAlgorithm::Ed25519,
            attestation_crl_as_of: None,
        },
        attestation: None,
        created_at: "2026-07-29T00:00:00Z".to_string(),
        signature_algorithm: SignatureAlgorithm::Ed25519,
    };
    assert_eq!(
        payload.validate().expect_err("mixed active keys").code,
        ProtocolErrorCode::InvalidSchema
    );

    payload.state_signing_public_key = state;
    payload.capabilities.key_algorithm = KeyAlgorithm::P256;
    assert_eq!(
        payload
            .validate()
            .expect_err("misreported capability algorithm")
            .code,
        ProtocolErrorCode::InvalidSchema
    );

    payload.capabilities.key_algorithm = KeyAlgorithm::Ed25519;
    payload.device_id = "00".repeat(32);
    assert_eq!(
        payload.validate().expect_err("device ID mismatch").code,
        ProtocolErrorCode::InvalidSchema
    );

    payload.device_id = derive_device_id(&identity_bytes).expect("device ID");
    payload.state_signing_public_key = identity;
    assert_eq!(
        payload
            .validate()
            .expect_err("duplicate active public key")
            .code,
        ProtocolErrorCode::InvalidSchema
    );
}

#[test]
fn all_committed_schemas_are_strict_json_objects() {
    let schemas = [
        include_bytes!("../../../protocol-artifacts/schemas/license-v2.schema.json").as_slice(),
        include_bytes!("../../../protocol-artifacts/schemas/state-v2.schema.json").as_slice(),
        include_bytes!("../../../protocol-artifacts/schemas/policy-v1.schema.json").as_slice(),
        include_bytes!("../../../protocol-artifacts/schemas/activation-request-v1.schema.json")
            .as_slice(),
        include_bytes!("../../../protocol-artifacts/schemas/renewal-request-v1.schema.json")
            .as_slice(),
        include_bytes!("../../../protocol-artifacts/schemas/transfer-certificate-v1.schema.json")
            .as_slice(),
        include_bytes!("../../../protocol-artifacts/schemas/update-manifest-v1.schema.json")
            .as_slice(),
    ];
    let mut ids = std::collections::BTreeSet::new();
    for schema in schemas {
        let value =
            parse_strict_value(schema, MAX_LICENSE_BYTES).expect("schema must be strict JSON");
        assert_eq!(
            value["$schema"],
            "https://json-schema.org/draft/2020-12/schema"
        );
        assert_eq!(value["type"], "object");
        assert_eq!(value["additionalProperties"], false);
        assert!(ids.insert(
            value["$id"]
                .as_str()
                .expect("schema must have a string $id")
                .to_string()
        ));
    }
}

fn assert_code<T: std::fmt::Debug>(
    result: Result<T, license_protocol::ProtocolError>,
    expected: ProtocolErrorCode,
) {
    let error = result.expect_err("operation must fail");
    assert_eq!(error.code, expected, "unexpected error: {error}");
}

fn trim_single_newline(bytes: &[u8]) -> Vec<u8> {
    bytes
        .strip_suffix(b"\r\n")
        .or_else(|| bytes.strip_suffix(b"\n"))
        .unwrap_or(bytes)
        .to_vec()
}

fn subtract_from_p256_order(value: &[u8]) -> [u8; 32] {
    const ORDER: [u8; 32] = [
        0xff, 0xff, 0xff, 0xff, 0x00, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
        0xff, 0xbc, 0xe6, 0xfa, 0xad, 0xa7, 0x17, 0x9e, 0x84, 0xf3, 0xb9, 0xca, 0xc2, 0xfc, 0x63,
        0x25, 0x51,
    ];
    let value: &[u8; 32] = value.try_into().expect("P-256 scalar is 32 bytes");
    let mut result = [0_u8; 32];
    let mut borrow = 0_i16;
    for index in (0..32).rev() {
        let difference = i16::from(ORDER[index]) - i16::from(value[index]) - borrow;
        if difference < 0 {
            result[index] = u8::try_from(difference + 256).expect("byte");
            borrow = 1;
        } else {
            result[index] = u8::try_from(difference).expect("byte");
            borrow = 0;
        }
    }
    assert_eq!(borrow, 0);
    result
}
