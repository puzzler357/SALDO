use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

use subtle::ConstantTimeEq;
use thiserror::Error;

use crate::effective_time::RUNTIME_RECHECK_INTERVAL_SECONDS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum LeaseErrorCode {
    #[error("license core is fail-closed")]
    FailClosed,
    #[error("lease belongs to another process")]
    ProcessMismatch,
    #[error("lease epoch is stale")]
    StaleEpoch,
    #[error("lease expired")]
    Expired,
    #[error("lease does not grant this entitlement")]
    EntitlementMismatch,
    #[error("lease epoch exhausted")]
    EpochExhausted,
    #[error("invalid lease expiry input")]
    InvalidExpiry,
}

/// A short-lived, process-bound authorization capability.
///
/// It is intentionally impossible for another crate to construct this value.
///
/// ```compile_fail
/// use license_core::AuthorizationLease;
///
/// let forged = AuthorizationLease {
///     process_nonce: [0; 32],
///     lease_epoch: 0,
///     entitlement: "reports".to_owned(),
///     expires_at_unix_seconds: 300,
/// };
/// ```
pub struct AuthorizationLease {
    process_nonce: [u8; 32],
    lease_epoch: u64,
    entitlement: String,
    expires_at_unix_seconds: i64,
}

impl std::fmt::Debug for AuthorizationLease {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("AuthorizationLease")
            .field("process_nonce", &"<redacted>")
            .field("lease_epoch", &self.lease_epoch)
            .field("entitlement", &self.entitlement)
            .field("expires_at_unix_seconds", &self.expires_at_unix_seconds)
            .finish()
    }
}

#[derive(Debug)]
pub struct LeaseAuthority {
    process_nonce: [u8; 32],
    epoch: AtomicU64,
    fail_closed: AtomicBool,
}

impl LeaseAuthority {
    pub fn new(process_nonce: [u8; 32]) -> Self {
        Self {
            process_nonce,
            epoch: AtomicU64::new(0),
            fail_closed: AtomicBool::new(false),
        }
    }

    pub fn issue(
        &self,
        entitlement: impl Into<String>,
        effective_now_unix_seconds: i64,
        valid_until_unix_seconds: i64,
    ) -> Result<AuthorizationLease, LeaseErrorCode> {
        if self.fail_closed.load(Ordering::Acquire) {
            return Err(LeaseErrorCode::FailClosed);
        }
        if effective_now_unix_seconds > valid_until_unix_seconds {
            return Err(LeaseErrorCode::Expired);
        }
        let interval_expiry = effective_now_unix_seconds
            .checked_add(RUNTIME_RECHECK_INTERVAL_SECONDS)
            .ok_or(LeaseErrorCode::InvalidExpiry)?;
        let expires_at = interval_expiry.min(valid_until_unix_seconds);
        let epoch = self.epoch.load(Ordering::Acquire);
        if self.fail_closed.load(Ordering::Acquire) {
            return Err(LeaseErrorCode::FailClosed);
        }
        Ok(AuthorizationLease {
            process_nonce: self.process_nonce,
            lease_epoch: epoch,
            entitlement: entitlement.into(),
            expires_at_unix_seconds: expires_at,
        })
    }

    pub fn validate(
        &self,
        lease: &AuthorizationLease,
        required_entitlement: &str,
        effective_now_unix_seconds: i64,
    ) -> Result<(), LeaseErrorCode> {
        if self.fail_closed.load(Ordering::Acquire) {
            return Err(LeaseErrorCode::FailClosed);
        }
        if !bool::from(self.process_nonce.ct_eq(&lease.process_nonce)) {
            return Err(LeaseErrorCode::ProcessMismatch);
        }
        if self.epoch.load(Ordering::Acquire) != lease.lease_epoch {
            return Err(LeaseErrorCode::StaleEpoch);
        }
        if effective_now_unix_seconds > lease.expires_at_unix_seconds {
            return Err(LeaseErrorCode::Expired);
        }
        if lease.entitlement != required_entitlement {
            return Err(LeaseErrorCode::EntitlementMismatch);
        }
        Ok(())
    }

    pub fn invalidate_all_before_io(&self) -> Result<u64, LeaseErrorCode> {
        let mut current = self.epoch.load(Ordering::Acquire);
        loop {
            let next = match current.checked_add(1) {
                Some(value) => value,
                None => {
                    self.fail_closed.store(true, Ordering::Release);
                    return Err(LeaseErrorCode::EpochExhausted);
                }
            };
            match self.epoch.compare_exchange_weak(
                current,
                next,
                Ordering::AcqRel,
                Ordering::Acquire,
            ) {
                Ok(_) => return Ok(next),
                Err(observed) => current = observed,
            }
        }
    }

    pub fn enter_fail_closed(&self) -> Result<u64, LeaseErrorCode> {
        let result = self.invalidate_all_before_io();
        self.fail_closed.store(true, Ordering::Release);
        result
    }

    pub fn clear_fail_closed_after_recovery(&self) {
        self.fail_closed.store(false, Ordering::Release);
    }

    pub fn current_epoch(&self) -> u64 {
        self.epoch.load(Ordering::Acquire)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AnomalyCondition {
    None,
    ClockBackward,
    CapabilityMismatch,
    TransientProviderFailure,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AnomalyAction {
    NoChange,
    MarkClockAnomaly,
    MarkCapabilityWarning,
    Lock,
    RecoverNormal,
    TemporarilyUnavailable,
}

pub fn anomaly_action(
    current: license_protocol::LicenseState,
    condition: AnomalyCondition,
) -> AnomalyAction {
    use license_protocol::LicenseState;

    match condition {
        AnomalyCondition::TransientProviderFailure => AnomalyAction::TemporarilyUnavailable,
        AnomalyCondition::ClockBackward => match current {
            LicenseState::Normal => AnomalyAction::MarkClockAnomaly,
            LicenseState::ClockAnomaly => AnomalyAction::Lock,
            _ => AnomalyAction::NoChange,
        },
        AnomalyCondition::CapabilityMismatch => match current {
            LicenseState::Normal => AnomalyAction::MarkCapabilityWarning,
            LicenseState::CapabilityWarning => AnomalyAction::Lock,
            _ => AnomalyAction::NoChange,
        },
        AnomalyCondition::None => match current {
            LicenseState::ClockAnomaly | LicenseState::CapabilityWarning => {
                AnomalyAction::RecoverNormal
            }
            _ => AnomalyAction::NoChange,
        },
    }
}
