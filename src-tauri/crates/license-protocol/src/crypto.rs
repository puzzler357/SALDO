use base64::prelude::{Engine as _, BASE64_STANDARD};
use ed25519_dalek::{Signature, VerifyingKey};
use p256::ecdsa::{
    signature::Verifier as _, Signature as P256Signature, VerifyingKey as P256VerifyingKey,
};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::{validate_tagged_public_key, ProtocolError, ProtocolErrorCode};

const KEY_ID_DOMAIN: &[u8] = b"license-core/key-id/v1";
const DEVICE_ID_DOMAIN: &[u8] = b"license-core/device-id/v1";

pub fn derive_key_id(tagged_public_key: &[u8]) -> Result<String, ProtocolError> {
    validate_tagged_public_key(&BASE64_STANDARD.encode(tagged_public_key))?;
    let digest = Sha256::new()
        .chain_update(KEY_ID_DOMAIN)
        .chain_update(tagged_public_key)
        .finalize();
    Ok(hex::encode(&digest[..16]))
}

pub fn derive_device_id(tagged_identity_public_key: &[u8]) -> Result<String, ProtocolError> {
    validate_tagged_public_key(&BASE64_STANDARD.encode(tagged_identity_public_key))?;
    let digest = Sha256::new()
        .chain_update(DEVICE_ID_DOMAIN)
        .chain_update(tagged_identity_public_key)
        .finalize();
    Ok(hex::encode(digest))
}

pub fn constant_time_tagged_key_eq(expected: &[u8], actual: &[u8]) -> bool {
    if expected.len() != actual.len() {
        return false;
    }
    bool::from(expected.ct_eq(actual))
}

pub fn verify_ed25519(
    public_key: &[u8],
    message: &[u8],
    signature: &[u8],
) -> Result<(), ProtocolError> {
    let public_key: &[u8; 32] = public_key.try_into().map_err(|_| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidTaggedPublicKey,
            "Ed25519 public key must be 32 bytes",
        )
    })?;
    let verifying_key = VerifyingKey::from_bytes(public_key).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidTaggedPublicKey,
            format!("invalid Ed25519 public key: {error}"),
        )
    })?;
    if verifying_key.is_weak() {
        return Err(ProtocolError::new(
            ProtocolErrorCode::WeakPublicKey,
            "weak Ed25519 public key is forbidden",
        ));
    }
    let signature = Signature::try_from(signature).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSignature,
            format!("invalid Ed25519 signature bytes: {error}"),
        )
    })?;
    verifying_key
        .verify_strict(message, &signature)
        .map_err(|_| {
            ProtocolError::new(
                ProtocolErrorCode::InvalidSignature,
                "Ed25519 signature verification failed",
            )
        })
}

pub fn verify_p256_sha256_raw(
    public_key_compressed: &[u8],
    message: &[u8],
    signature_raw: &[u8],
) -> Result<(), ProtocolError> {
    if public_key_compressed.len() != 33
        || !matches!(public_key_compressed.first(), Some(0x02 | 0x03))
    {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidTaggedPublicKey,
            "P-256 public key must be a 33-byte compressed SEC1 point",
        ));
    }
    let verifying_key = P256VerifyingKey::from_sec1_bytes(public_key_compressed).map_err(|_| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidTaggedPublicKey,
            "invalid compressed P-256 public key",
        )
    })?;
    let signature = P256Signature::try_from(signature_raw).map_err(|_| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSignature,
            "P-256 signature must be raw 64-byte r || s",
        )
    })?;
    if signature.normalize_s() != signature {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidSignature,
            "high-S P-256 signatures are forbidden",
        ));
    }
    verifying_key.verify(message, &signature).map_err(|_| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSignature,
            "P-256/SHA-256 signature verification failed",
        )
    })
}
