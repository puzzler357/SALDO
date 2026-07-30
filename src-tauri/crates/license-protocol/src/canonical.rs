use serde::Serialize;
use serde_json::Value;

use crate::{ProtocolError, ProtocolErrorCode};

pub fn canonicalize<T: Serialize>(value: &T) -> Result<Vec<u8>, ProtocolError> {
    let value = serde_json::to_value(value).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            format!("JSON projection failed: {error}"),
        )
    })?;
    reject_unsafe_i_json_numbers(&value)?;
    serde_json_canonicalizer::to_vec(&value).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            format!("canonical serialization failed: {error}"),
        )
    })
}

pub fn canonicalize_value(value: &Value) -> Result<Vec<u8>, ProtocolError> {
    canonicalize(value)
}

fn reject_unsafe_i_json_numbers(value: &Value) -> Result<(), ProtocolError> {
    const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
    const MIN_SAFE_INTEGER: i64 = -9_007_199_254_740_991;

    match value {
        Value::Number(number) => {
            let is_safe = number.as_u64().is_some_and(|item| item <= MAX_SAFE_INTEGER)
                || number.as_i64().is_some_and(|item| item >= MIN_SAFE_INTEGER);
            if !is_safe {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::IJsonIntegerOutOfRange,
                    "integer is not exactly representable by the RFC 8785 I-JSON number model",
                ));
            }
        }
        Value::Array(items) => {
            for item in items {
                reject_unsafe_i_json_numbers(item)?;
            }
        }
        Value::Object(items) => {
            for item in items.values() {
                reject_unsafe_i_json_numbers(item)?;
            }
        }
        Value::Null | Value::Bool(_) | Value::String(_) => {}
    }
    Ok(())
}
