use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProtocolErrorCode {
    InputTooLarge,
    InvalidUtf8,
    BomForbidden,
    TrailingData,
    DuplicateKey,
    UnknownField,
    NonIntegerNumber,
    IJsonIntegerOutOfRange,
    InvalidJson,
    InvalidSchema,
    UnsupportedFormat,
    UpdateRequired,
    InvalidBase64,
    InvalidUuid,
    InvalidTimestamp,
    InvalidSemver,
    InvalidProductId,
    InvalidModuleId,
    InvalidHex,
    InvalidTaggedPublicKey,
    InvalidSignature,
    WeakPublicKey,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
#[error("{code:?}: {detail}")]
pub struct ProtocolError {
    pub code: ProtocolErrorCode,
    pub detail: String,
}

impl ProtocolError {
    pub fn new(code: ProtocolErrorCode, detail: impl Into<String>) -> Self {
        Self {
            code,
            detail: detail.into(),
        }
    }
}
