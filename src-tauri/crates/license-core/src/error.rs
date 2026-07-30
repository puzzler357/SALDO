use license_core_platform::{PermanentCode, ProviderError};
use thiserror::Error;

use crate::storage::{StoreError, StoreErrorKind};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CoreErrorCode {
    TemporarilyUnavailable,
    WriterBusy,
    StorageFailure,
    SimulatedCrash,
    InvalidState,
    StateBindingMismatch,
    StateRollbackDetected,
    CounterRollbackOrReset,
    CounterAdvancedUnexpectedly,
    CounterExhausted,
    CounterMissing,
    ArtifactStateMismatch,
    AmbiguousConfirmedState,
    TamperDetected,
    RevokedOrUntrusted,
    WrongProduct,
    UpdateRequired,
    LicenseReissueRequired,
    Revoked,
    DeviceMismatch,
    LicenseRollbackDetected,
    PolicyRollbackDetected,
    UpdateRollbackDetected,
    NotYetValid,
    Expired,
    CapabilityMismatch,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
#[error("{code:?}: {detail}")]
pub struct CoreError {
    pub code: CoreErrorCode,
    pub detail: String,
}

impl CoreError {
    pub fn new(code: CoreErrorCode, detail: impl Into<String>) -> Self {
        Self {
            code,
            detail: detail.into(),
        }
    }

    pub fn from_provider(error: ProviderError) -> Self {
        match error {
            ProviderError::Transient { detail, .. } => {
                Self::new(CoreErrorCode::TemporarilyUnavailable, detail)
            }
            ProviderError::Permanent { code, detail } => {
                let core_code = match code {
                    PermanentCode::CounterMissing => CoreErrorCode::CounterMissing,
                    PermanentCode::CounterReset => CoreErrorCode::CounterRollbackOrReset,
                    PermanentCode::CounterAdvancedUnexpectedly => {
                        CoreErrorCode::CounterAdvancedUnexpectedly
                    }
                    PermanentCode::CounterExhausted => CoreErrorCode::CounterExhausted,
                    _ => CoreErrorCode::TamperDetected,
                };
                Self::new(core_code, detail)
            }
        }
    }

    pub fn from_store(error: StoreError) -> Self {
        let code = match error.kind {
            StoreErrorKind::Transient => CoreErrorCode::TemporarilyUnavailable,
            StoreErrorKind::Permanent => CoreErrorCode::StorageFailure,
            StoreErrorKind::WriterBusy => CoreErrorCode::WriterBusy,
            StoreErrorKind::SimulatedCrash => CoreErrorCode::SimulatedCrash,
        };
        Self::new(code, error.detail)
    }
}
