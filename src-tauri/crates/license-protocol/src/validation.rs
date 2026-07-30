use std::collections::BTreeSet;

use base64::prelude::{Engine as _, BASE64_STANDARD};
use p256::elliptic_curve::sec1::ToSec1Point;
use regex::Regex;
use semver::Version;
use time::format_description::well_known::Rfc3339;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{ProtocolError, ProtocolErrorCode};

pub trait Validate {
    fn validate(&self) -> Result<(), ProtocolError>;
}

pub fn decode_padded_base64(value: &str) -> Result<Vec<u8>, ProtocolError> {
    let decoded = BASE64_STANDARD.decode(value).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidBase64,
            format!("invalid standard padded Base64: {error}"),
        )
    })?;
    if BASE64_STANDARD.encode(&decoded) != value {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidBase64,
            "Base64 must use the standard alphabet and canonical padding",
        ));
    }
    Ok(decoded)
}

pub fn encode_padded_base64(value: &[u8]) -> String {
    BASE64_STANDARD.encode(value)
}

fn validate_ascii_id(value: &str, code: ProtocolErrorCode) -> Result<(), ProtocolError> {
    let expression = Regex::new(r"^[a-z0-9][a-z0-9._-]{0,63}$").map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            format!("internal ID regex failed: {error}"),
        )
    })?;
    if expression.is_match(value) {
        Ok(())
    } else {
        Err(ProtocolError::new(
            code,
            format!("invalid ASCII identifier: {value}"),
        ))
    }
}

pub fn validate_product_id(value: &str) -> Result<(), ProtocolError> {
    validate_ascii_id(value, ProtocolErrorCode::InvalidProductId)
}

pub fn validate_module_id(value: &str) -> Result<(), ProtocolError> {
    validate_ascii_id(value, ProtocolErrorCode::InvalidModuleId)
}

pub fn validate_modules(values: &[String]) -> Result<(), ProtocolError> {
    let mut previous: Option<&str> = None;
    let mut unique = BTreeSet::new();
    for value in values {
        validate_module_id(value)?;
        if !unique.insert(value.as_str()) {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidModuleId,
                format!("duplicate module ID: {value}"),
            ));
        }
        if previous.is_some_and(|item| item >= value.as_str()) {
            return Err(ProtocolError::new(
                ProtocolErrorCode::InvalidModuleId,
                "module IDs must be unique and strictly sorted",
            ));
        }
        previous = Some(value);
    }
    Ok(())
}

pub fn validate_uuid_v4(value: &str) -> Result<(), ProtocolError> {
    let parsed = Uuid::parse_str(value).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidUuid,
            format!("invalid UUID: {error}"),
        )
    })?;
    if parsed.get_version_num() != 4 || parsed.hyphenated().to_string() != value {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidUuid,
            "UUID must be lowercase canonical UUID v4",
        ));
    }
    Ok(())
}

pub fn validate_timestamp(value: &str) -> Result<(), ProtocolError> {
    let bytes = value.as_bytes();
    let exact_shape = bytes.len() == 20
        && bytes.get(4) == Some(&b'-')
        && bytes.get(7) == Some(&b'-')
        && bytes.get(10) == Some(&b'T')
        && bytes.get(13) == Some(&b':')
        && bytes.get(16) == Some(&b':')
        && bytes.get(19) == Some(&b'Z');
    if !exact_shape {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidTimestamp,
            "timestamp must be exactly YYYY-MM-DDTHH:MM:SSZ",
        ));
    }
    let parsed = OffsetDateTime::parse(value, &Rfc3339).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidTimestamp,
            format!("invalid UTC timestamp: {error}"),
        )
    })?;
    if parsed.offset() != time::UtcOffset::UTC || parsed.nanosecond() != 0 {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidTimestamp,
            "timestamp must be UTC Z with whole seconds",
        ));
    }
    Ok(())
}

/// Converts a validated protocol timestamp to whole Unix seconds.
///
/// The strict `YYYY-MM-DDTHH:MM:SSZ` shape is enforced first, so this never
/// accepts an input the signed formats would reject.
pub fn timestamp_to_unix_seconds(value: &str) -> Result<i64, ProtocolError> {
    validate_timestamp(value)?;
    let parsed = OffsetDateTime::parse(value, &Rfc3339).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidTimestamp,
            format!("invalid UTC timestamp: {error}"),
        )
    })?;
    Ok(parsed.unix_timestamp())
}

/// Renders whole Unix seconds as the canonical protocol timestamp.
pub fn unix_seconds_to_timestamp(value: i64) -> Result<String, ProtocolError> {
    let moment = OffsetDateTime::from_unix_timestamp(value).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidTimestamp,
            format!("Unix timestamp is outside the representable range: {error}"),
        )
    })?;
    // Rendered by component rather than through a formatter feature, so the
    // output can only ever be the exact whole-second UTC protocol shape.
    let rendered = format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        moment.year(),
        u8::from(moment.month()),
        moment.day(),
        moment.hour(),
        moment.minute(),
        moment.second(),
    );
    validate_timestamp(&rendered)?;
    Ok(rendered)
}

pub fn validate_semver(value: &str) -> Result<(), ProtocolError> {
    Version::parse(value).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSemver,
            format!("invalid semantic version: {error}"),
        )
    })?;
    Ok(())
}

pub fn validate_hex(value: &str, bytes: usize) -> Result<(), ProtocolError> {
    if value.len() != bytes * 2
        || !value
            .bytes()
            .all(|item| item.is_ascii_digit() || (b'a'..=b'f').contains(&item))
    {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidHex,
            format!("expected {} lowercase hex characters", bytes * 2),
        ));
    }
    Ok(())
}

pub fn validate_tagged_public_key(value: &str) -> Result<(), ProtocolError> {
    let decoded = decode_padded_base64(value)?;
    match decoded.as_slice() {
        [0x01, key @ ..] if key.len() == 32 => {
            let key: &[u8; 32] = key.try_into().map_err(|_| {
                ProtocolError::new(
                    ProtocolErrorCode::InvalidTaggedPublicKey,
                    "invalid Ed25519 public key length",
                )
            })?;
            let verifying_key = ed25519_dalek::VerifyingKey::from_bytes(key).map_err(|error| {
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
            Ok(())
        }
        [0x02, key @ ..] if key.len() == 33 => {
            let public_key = p256::PublicKey::from_sec1_bytes(key).map_err(|error| {
                ProtocolError::new(
                    ProtocolErrorCode::InvalidTaggedPublicKey,
                    format!("invalid P-256 SEC1 point: {error}"),
                )
            })?;
            if public_key.to_sec1_point(true).as_bytes() != key {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::InvalidTaggedPublicKey,
                    "P-256 key is not canonical compressed SEC1",
                ));
            }
            Ok(())
        }
        _ => Err(ProtocolError::new(
            ProtocolErrorCode::InvalidTaggedPublicKey,
            "tagged key must be 0x01+32-byte Ed25519 or 0x02+33-byte compressed P-256",
        )),
    }
}
