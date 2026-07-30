use std::collections::BTreeSet;
use std::fmt;
use std::marker::PhantomData;

use serde::de::{DeserializeOwned, Error as DeError, MapAccess, SeqAccess, Visitor};
use serde::{Deserialize, Deserializer};
use serde_json::{Map, Number, Value};

use crate::{canonicalize, ProtocolError, ProtocolErrorCode, Validate};

pub const MAX_STATE_BYTES: usize = 1024 * 1024;
pub const MAX_REQUEST_BYTES: usize = 1024 * 1024;
pub const MAX_LICENSE_BYTES: usize = 1024 * 1024;
pub const MAX_POLICY_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug)]
struct StrictValue(Value);

impl<'de> Deserialize<'de> for StrictValue {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        deserializer.deserialize_any(StrictVisitor)
    }
}

struct StrictVisitor;

impl<'de> Visitor<'de> for StrictVisitor {
    type Value = StrictValue;

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("strict JSON containing integer numbers only")
    }

    fn visit_bool<E>(self, value: bool) -> Result<Self::Value, E> {
        Ok(StrictValue(Value::Bool(value)))
    }

    fn visit_i64<E>(self, value: i64) -> Result<Self::Value, E>
    where
        E: DeError,
    {
        if value < -9_007_199_254_740_991 {
            return Err(E::custom("integer outside exact I-JSON range"));
        }
        Ok(StrictValue(Value::Number(Number::from(value))))
    }

    fn visit_u64<E>(self, value: u64) -> Result<Self::Value, E>
    where
        E: DeError,
    {
        if value > 9_007_199_254_740_991 {
            return Err(E::custom("integer outside exact I-JSON range"));
        }
        Ok(StrictValue(Value::Number(Number::from(value))))
    }

    fn visit_f64<E>(self, _value: f64) -> Result<Self::Value, E>
    where
        E: DeError,
    {
        Err(E::custom("non-integer JSON number"))
    }

    fn visit_str<E>(self, value: &str) -> Result<Self::Value, E>
    where
        E: DeError,
    {
        self.visit_string(value.to_owned())
    }

    fn visit_string<E>(self, value: String) -> Result<Self::Value, E> {
        Ok(StrictValue(Value::String(value)))
    }

    fn visit_none<E>(self) -> Result<Self::Value, E> {
        Ok(StrictValue(Value::Null))
    }

    fn visit_unit<E>(self) -> Result<Self::Value, E> {
        Ok(StrictValue(Value::Null))
    }

    fn visit_seq<A>(self, mut sequence: A) -> Result<Self::Value, A::Error>
    where
        A: SeqAccess<'de>,
    {
        let mut values = Vec::new();
        while let Some(value) = sequence.next_element::<StrictValue>()? {
            values.push(value.0);
        }
        Ok(StrictValue(Value::Array(values)))
    }

    fn visit_map<A>(self, mut access: A) -> Result<Self::Value, A::Error>
    where
        A: MapAccess<'de>,
    {
        let mut keys = BTreeSet::new();
        let mut object = Map::new();
        while let Some(key) = access.next_key::<String>()? {
            if !keys.insert(key.clone()) {
                return Err(A::Error::custom(format!("duplicate key: {key}")));
            }
            let value = access.next_value::<StrictValue>()?;
            object.insert(key, value.0);
        }
        Ok(StrictValue(Value::Object(object)))
    }
}

fn classify_json_error(error: &serde_json::Error) -> ProtocolErrorCode {
    let message = error.to_string();
    if message.contains("duplicate key") {
        ProtocolErrorCode::DuplicateKey
    } else if message.contains("non-integer JSON number") {
        ProtocolErrorCode::NonIntegerNumber
    } else if message.contains("integer outside exact I-JSON range") {
        ProtocolErrorCode::IJsonIntegerOutOfRange
    } else if message.contains("trailing characters") {
        ProtocolErrorCode::TrailingData
    } else if message.contains("invalid unicode code point")
        || message.contains("invalid escape")
        || error.classify() == serde_json::error::Category::Io
    {
        ProtocolErrorCode::InvalidUtf8
    } else {
        ProtocolErrorCode::InvalidJson
    }
}

pub fn parse_strict_value(bytes: &[u8], limit: usize) -> Result<Value, ProtocolError> {
    if bytes.len() > limit {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InputTooLarge,
            format!("input is {} bytes; limit is {limit}", bytes.len()),
        ));
    }
    if bytes.starts_with(&[0xef, 0xbb, 0xbf]) {
        return Err(ProtocolError::new(
            ProtocolErrorCode::BomForbidden,
            "UTF-8 BOM is forbidden",
        ));
    }
    if std::str::from_utf8(bytes).is_err() {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidUtf8,
            "input is not valid UTF-8",
        ));
    }

    let mut deserializer = serde_json::Deserializer::from_slice(bytes);
    let value = StrictValue::deserialize(&mut deserializer)
        .map_err(|error| ProtocolError::new(classify_json_error(&error), error.to_string()))?;
    deserializer
        .end()
        .map_err(|error| ProtocolError::new(ProtocolErrorCode::TrailingData, error.to_string()))?;
    Ok(value.0)
}

pub fn parse_document<T>(bytes: &[u8], limit: usize) -> Result<T, ProtocolError>
where
    T: DeserializeOwned + Validate,
{
    let value = parse_strict_value(bytes, limit)?;
    let document = serde_json::from_value::<T>(value).map_err(|error| {
        let code = if error.to_string().contains("unknown field") {
            ProtocolErrorCode::UnknownField
        } else {
            ProtocolErrorCode::InvalidSchema
        };
        ProtocolError::new(code, error.to_string())
    })?;
    document.validate()?;
    Ok(document)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedSigned<T> {
    pub payload: T,
    pub canonical_payload: Vec<u8>,
    pub signature: Vec<u8>,
    marker: PhantomData<T>,
}

pub fn parse_signed<T>(bytes: &[u8], limit: usize) -> Result<ParsedSigned<T>, ProtocolError>
where
    T: DeserializeOwned + serde::Serialize + Validate,
{
    let value = parse_strict_value(bytes, limit)?;
    let mut object = value.as_object().cloned().ok_or_else(|| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            "signed artifact must be a JSON object",
        )
    })?;
    let signature_value = object.remove("signature").ok_or_else(|| {
        ProtocolError::new(ProtocolErrorCode::InvalidSchema, "missing signature field")
    })?;
    let signature_text = signature_value.as_str().ok_or_else(|| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            "signature must be a Base64 string",
        )
    })?;
    let signature = crate::decode_padded_base64(signature_text)?;
    if signature.len() != 64 {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidSignature,
            "signature must decode to 64 bytes",
        ));
    }

    let payload_value = Value::Object(object);
    let payload_bytes = serde_json::to_vec(&payload_value)
        .map_err(|error| ProtocolError::new(ProtocolErrorCode::InvalidSchema, error.to_string()))?;
    let payload = parse_document::<T>(&payload_bytes, limit)?;
    let canonical_payload = canonicalize(&payload)?;
    Ok(ParsedSigned {
        payload,
        canonical_payload,
        signature,
        marker: PhantomData,
    })
}

pub fn assemble_signed<T>(payload: &T, signature: &[u8]) -> Result<Vec<u8>, ProtocolError>
where
    T: serde::Serialize + Validate,
{
    payload.validate()?;
    if signature.len() != 64 {
        return Err(ProtocolError::new(
            ProtocolErrorCode::InvalidSignature,
            "signature must be exactly 64 bytes",
        ));
    }
    let mut value = serde_json::to_value(payload).map_err(|error| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            format!("signed payload projection failed: {error}"),
        )
    })?;
    let object = value.as_object_mut().ok_or_else(|| {
        ProtocolError::new(
            ProtocolErrorCode::InvalidSchema,
            "signed payload must serialize as an object",
        )
    })?;
    object.insert(
        "signature".to_string(),
        Value::String(crate::encode_padded_base64(signature)),
    );
    canonicalize(&value)
}
