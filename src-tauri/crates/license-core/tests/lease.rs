use license_core::{
    anomaly_action, AnomalyAction, AnomalyCondition, LeaseAuthority, LeaseErrorCode,
};
use license_protocol::LicenseState;

#[test]
fn lease_is_process_epoch_entitlement_and_expiry_bound() {
    let authority = LeaseAuthority::new([1_u8; 32]);
    let lease = authority
        .issue("reports", 1_000, 10_000)
        .expect("issue lease");
    authority
        .validate(&lease, "reports", 1_300)
        .expect("lease valid through exact 300-second boundary");
    assert_eq!(
        authority
            .validate(&lease, "reports", 1_301)
            .expect_err("runtime recheck expiry"),
        LeaseErrorCode::Expired
    );
    assert_eq!(
        authority
            .validate(&lease, "treasury", 1_100)
            .expect_err("wrong entitlement"),
        LeaseErrorCode::EntitlementMismatch
    );

    let other_process = LeaseAuthority::new([2_u8; 32]);
    assert_eq!(
        other_process
            .validate(&lease, "reports", 1_100)
            .expect_err("process mismatch"),
        LeaseErrorCode::ProcessMismatch
    );
}

#[test]
fn license_expiry_shortens_lease_below_runtime_interval() {
    let authority = LeaseAuthority::new([3_u8; 32]);
    let lease = authority
        .issue("reports", 1_000, 1_020)
        .expect("short lease");
    authority
        .validate(&lease, "reports", 1_020)
        .expect("valid_until remains inclusive");
    assert_eq!(
        authority
            .validate(&lease, "reports", 1_021)
            .expect_err("license expiry"),
        LeaseErrorCode::Expired
    );
}

#[test]
fn invalidation_happens_before_any_caller_io_and_stales_old_lease() {
    let authority = LeaseAuthority::new([4_u8; 32]);
    let old = authority.issue("reports", 10, 1_000).expect("old lease");
    let next_epoch = authority
        .invalidate_all_before_io()
        .expect("revoke before I/O");
    assert_eq!(next_epoch, 1);
    assert_eq!(
        authority
            .validate(&old, "reports", 11)
            .expect_err("stale lease"),
        LeaseErrorCode::StaleEpoch
    );
    let replacement = authority
        .issue("reports", 11, 1_000)
        .expect("replacement lease");
    authority
        .validate(&replacement, "reports", 12)
        .expect("replacement epoch");
}

#[test]
fn fail_closed_blocks_old_and_new_leases_until_recovery() {
    let authority = LeaseAuthority::new([5_u8; 32]);
    let lease = authority.issue("reports", 10, 1_000).expect("lease");
    authority.enter_fail_closed().expect("enter fail closed");
    assert_eq!(
        authority
            .validate(&lease, "reports", 11)
            .expect_err("old blocked"),
        LeaseErrorCode::FailClosed
    );
    assert_eq!(
        authority
            .issue("reports", 11, 1_000)
            .expect_err("new blocked"),
        LeaseErrorCode::FailClosed
    );
    authority.clear_fail_closed_after_recovery();
    authority
        .issue("reports", 12, 1_000)
        .expect("issuance after explicit recovery");
}

#[test]
fn soft_anomaly_requires_durable_first_marker_and_second_observation_locks() {
    assert_eq!(
        anomaly_action(LicenseState::Normal, AnomalyCondition::ClockBackward),
        AnomalyAction::MarkClockAnomaly
    );
    assert_eq!(
        anomaly_action(LicenseState::ClockAnomaly, AnomalyCondition::ClockBackward),
        AnomalyAction::Lock
    );
    assert_eq!(
        anomaly_action(LicenseState::ClockAnomaly, AnomalyCondition::None),
        AnomalyAction::RecoverNormal
    );
    assert_eq!(
        anomaly_action(LicenseState::Normal, AnomalyCondition::CapabilityMismatch),
        AnomalyAction::MarkCapabilityWarning
    );
    assert_eq!(
        anomaly_action(
            LicenseState::CapabilityWarning,
            AnomalyCondition::CapabilityMismatch
        ),
        AnomalyAction::Lock
    );
    assert_eq!(
        anomaly_action(
            LicenseState::Normal,
            AnomalyCondition::TransientProviderFailure
        ),
        AnomalyAction::TemporarilyUnavailable
    );
}

#[test]
fn debug_output_redacts_process_nonce() {
    let authority = LeaseAuthority::new([0xab_u8; 32]);
    let lease = authority.issue("reports", 10, 1_000).expect("lease");
    let debug = format!("{lease:?}");
    assert!(debug.contains("<redacted>"));
    assert!(!debug.contains("abababab"));
}
