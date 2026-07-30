#![forbid(unsafe_code)]

mod canonical;
mod crypto;
mod error;
mod strict;
mod types;
mod validation;

pub use canonical::{canonicalize, canonicalize_value};
pub use crypto::{
    constant_time_tagged_key_eq, derive_device_id, derive_key_id, verify_ed25519,
    verify_p256_sha256_raw,
};
pub use error::{ProtocolError, ProtocolErrorCode};
pub use strict::{
    assemble_signed, parse_document, parse_signed, parse_strict_value, ParsedSigned,
    MAX_LICENSE_BYTES, MAX_POLICY_BYTES, MAX_REQUEST_BYTES, MAX_STATE_BYTES,
};
pub use types::*;
pub use validation::{
    decode_padded_base64, encode_padded_base64, timestamp_to_unix_seconds,
    unix_seconds_to_timestamp, validate_hex, validate_module_id, validate_product_id,
    validate_semver, validate_tagged_public_key, validate_timestamp, validate_uuid_v4, Validate,
};

pub const LICENSE_VERSION: u16 = 2;
pub const STATE_SCHEMA_VERSION: u16 = 2;
pub const POLICY_VERSION: u16 = 1;
pub const REQUEST_VERSION: u16 = 1;
pub const MANIFEST_VERSION: u16 = 1;

pub const PROTOCOL_ARTIFACT_VERSION: &str = "license-protocol/0.1.0";
