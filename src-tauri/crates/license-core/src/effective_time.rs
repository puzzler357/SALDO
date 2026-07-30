use thiserror::Error;

pub const CLOCK_ROLLBACK_TOLERANCE_SECONDS: i64 = 600;
pub const FORWARD_JUMP_DURABLE_THRESHOLD_SECONDS: i64 = 600;
pub const RUNTIME_RECHECK_INTERVAL_SECONDS: i64 = 300;
pub const DURABLE_CHECKPOINT_INTERVAL_SECONDS: i64 = 6 * 60 * 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EffectiveTimeAnchor<'a> {
    pub boot_id: &'a str,
    pub last_effective_unix_seconds: i64,
    pub last_monotonic_millis: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EffectiveTimeInput<'a> {
    pub boot_id: &'a str,
    pub now_wall_unix_seconds: i64,
    pub now_monotonic_millis: u64,
    pub valid_from_unix_seconds: i64,
    pub valid_until_unix_seconds: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ValidityStatus {
    Valid,
    NotYetValid,
    Expired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EffectiveTimeDecision {
    pub expected_effective_unix_seconds: i64,
    pub effective_now_unix_seconds: i64,
    pub clock_backward: bool,
    pub requires_immediate_checkpoint: bool,
    pub validity: ValidityStatus,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum EffectiveTimeError {
    #[error("monotonic clock moved backwards within one boot session")]
    MonotonicAnomaly,
    #[error("clock arithmetic overflow or invalid source")]
    ClockSourceInvalid,
}

pub fn compute_effective_time(
    anchor: EffectiveTimeAnchor<'_>,
    input: EffectiveTimeInput<'_>,
) -> Result<EffectiveTimeDecision, EffectiveTimeError> {
    if input.valid_from_unix_seconds > input.valid_until_unix_seconds {
        return Err(EffectiveTimeError::ClockSourceInvalid);
    }

    let expected = if anchor.boot_id == input.boot_id {
        let elapsed_millis = input
            .now_monotonic_millis
            .checked_sub(anchor.last_monotonic_millis)
            .ok_or(EffectiveTimeError::MonotonicAnomaly)?;
        let elapsed_seconds = i64::try_from(elapsed_millis / 1_000)
            .map_err(|_| EffectiveTimeError::ClockSourceInvalid)?;
        anchor
            .last_effective_unix_seconds
            .checked_add(elapsed_seconds)
            .ok_or(EffectiveTimeError::ClockSourceInvalid)?
    } else {
        anchor.last_effective_unix_seconds
    };

    let rollback_boundary = expected
        .checked_sub(CLOCK_ROLLBACK_TOLERANCE_SECONDS)
        .unwrap_or(i64::MIN);
    let clock_backward = input.now_wall_unix_seconds < rollback_boundary;
    let effective_now = input
        .now_wall_unix_seconds
        .max(expected)
        .max(anchor.last_effective_unix_seconds);

    let forward_boundary = expected
        .checked_add(FORWARD_JUMP_DURABLE_THRESHOLD_SECONDS)
        .ok_or(EffectiveTimeError::ClockSourceInvalid)?;
    let requires_immediate_checkpoint = input.now_wall_unix_seconds > forward_boundary;

    let validity = if effective_now < input.valid_from_unix_seconds {
        ValidityStatus::NotYetValid
    } else if effective_now > input.valid_until_unix_seconds {
        ValidityStatus::Expired
    } else {
        ValidityStatus::Valid
    };

    Ok(EffectiveTimeDecision {
        expected_effective_unix_seconds: expected,
        effective_now_unix_seconds: effective_now,
        clock_backward,
        requires_immediate_checkpoint,
        validity,
    })
}
