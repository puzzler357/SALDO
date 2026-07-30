use license_core::{
    compute_effective_time, EffectiveTimeAnchor, EffectiveTimeError, EffectiveTimeInput,
    ValidityStatus,
};

fn anchor() -> EffectiveTimeAnchor<'static> {
    EffectiveTimeAnchor {
        boot_id: "boot-a",
        last_effective_unix_seconds: 1_000,
        last_monotonic_millis: 10_000,
    }
}

fn input() -> EffectiveTimeInput<'static> {
    EffectiveTimeInput {
        boot_id: "boot-a",
        now_wall_unix_seconds: 1_100,
        now_monotonic_millis: 110_000,
        valid_from_unix_seconds: 0,
        valid_until_unix_seconds: 100_000,
    }
}

#[test]
fn matching_boot_uses_checked_monotonic_elapsed_time() {
    let decision = compute_effective_time(anchor(), input()).expect("effective time");
    assert_eq!(decision.expected_effective_unix_seconds, 1_100);
    assert_eq!(decision.effective_now_unix_seconds, 1_100);
    assert!(!decision.clock_backward);
    assert_eq!(decision.validity, ValidityStatus::Valid);
}

#[test]
fn monotonic_rollback_in_same_boot_fails_closed() {
    let mut current = input();
    current.now_monotonic_millis = 9_999;
    assert_eq!(
        compute_effective_time(anchor(), current).expect_err("monotonic rollback"),
        EffectiveTimeError::MonotonicAnomaly
    );
}

#[test]
fn wall_rollback_tolerance_is_strictly_greater_than_600_seconds() {
    let mut at_boundary = input();
    at_boundary.now_wall_unix_seconds = 500;
    let boundary = compute_effective_time(anchor(), at_boundary).expect("600-second correction");
    assert!(!boundary.clock_backward);
    assert_eq!(boundary.effective_now_unix_seconds, 1_100);

    let mut beyond = at_boundary;
    beyond.now_wall_unix_seconds = 499;
    let anomaly = compute_effective_time(anchor(), beyond).expect("clock anomaly decision");
    assert!(anomaly.clock_backward);
    assert_eq!(anomaly.effective_now_unix_seconds, 1_100);
}

#[test]
fn repeated_599_second_corrections_never_move_effective_time_backwards() {
    let mut last_effective = 10_000_i64;
    let mut last_monotonic = 0_u64;
    for _ in 0..100 {
        let expected = last_effective + 1;
        let decision = compute_effective_time(
            EffectiveTimeAnchor {
                boot_id: "boot-a",
                last_effective_unix_seconds: last_effective,
                last_monotonic_millis: last_monotonic,
            },
            EffectiveTimeInput {
                boot_id: "boot-a",
                now_wall_unix_seconds: expected - 599,
                now_monotonic_millis: last_monotonic + 1_000,
                valid_from_unix_seconds: 0,
                valid_until_unix_seconds: i64::MAX - 1,
            },
        )
        .expect("correction");
        assert!(!decision.clock_backward);
        assert!(decision.effective_now_unix_seconds >= last_effective);
        last_effective = decision.effective_now_unix_seconds;
        last_monotonic += 1_000;
    }
    assert_eq!(last_effective, 10_100);
}

#[test]
fn positive_jump_expires_immediately_or_requires_checkpoint() {
    let mut expires = input();
    expires.now_wall_unix_seconds = 2_000;
    expires.valid_until_unix_seconds = 1_500;
    let expired = compute_effective_time(anchor(), expires).expect("expiry decision");
    assert_eq!(expired.validity, ValidityStatus::Expired);
    assert!(!expired.clock_backward);

    let mut still_valid = input();
    still_valid.now_wall_unix_seconds = 1_701;
    still_valid.valid_until_unix_seconds = 2_000;
    let checkpoint = compute_effective_time(anchor(), still_valid).expect("forward jump");
    assert!(checkpoint.requires_immediate_checkpoint);
    assert_eq!(checkpoint.validity, ValidityStatus::Valid);
}

#[test]
fn changed_boot_does_not_compare_monotonic_values() {
    let mut restarted = input();
    restarted.boot_id = "boot-b";
    restarted.now_monotonic_millis = 0;
    restarted.now_wall_unix_seconds = 900;
    let decision = compute_effective_time(anchor(), restarted).expect("new boot");
    assert_eq!(decision.expected_effective_unix_seconds, 1_000);
    assert_eq!(decision.effective_now_unix_seconds, 1_000);
}

#[test]
fn arithmetic_overflow_and_invalid_interval_fail_closed() {
    let overflow_anchor = EffectiveTimeAnchor {
        boot_id: "boot-a",
        last_effective_unix_seconds: i64::MAX,
        last_monotonic_millis: 0,
    };
    assert_eq!(
        compute_effective_time(
            overflow_anchor,
            EffectiveTimeInput {
                boot_id: "boot-a",
                now_wall_unix_seconds: i64::MAX,
                now_monotonic_millis: 1_000,
                valid_from_unix_seconds: 0,
                valid_until_unix_seconds: i64::MAX,
            }
        )
        .expect_err("overflow"),
        EffectiveTimeError::ClockSourceInvalid
    );

    let mut invalid = input();
    invalid.valid_from_unix_seconds = 2;
    invalid.valid_until_unix_seconds = 1;
    assert_eq!(
        compute_effective_time(anchor(), invalid).expect_err("invalid interval"),
        EffectiveTimeError::ClockSourceInvalid
    );
}
