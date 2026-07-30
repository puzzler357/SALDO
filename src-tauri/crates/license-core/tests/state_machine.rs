use license_core::{
    all_events, all_states, apply_event, MachineEvent, MachineState, RuntimeStatus,
    TransitionEffect,
};

#[test]
fn every_state_event_pair_has_an_explicit_model_result() {
    let mut visited = 0;
    for state in all_states() {
        for event in all_events() {
            let transition = apply_event(state, event);
            assert!(transition.described);
            assert_eq!(transition.from, state);
            assert_eq!(transition.event, event);
            visited += 1;
        }
    }
    assert_eq!(visited, 150);
}

#[test]
fn normative_happy_path_requires_bootstrap_and_checkpoint() {
    let initialized = apply_event(
        MachineState::Uninitialized,
        MachineEvent::BootstrapSucceeded,
    );
    assert_eq!(initialized.to, MachineState::Initialized);
    assert_eq!(
        initialized.effect,
        TransitionEffect::BootstrapGenerationZero
    );

    let normal = apply_event(MachineState::Initialized, MachineEvent::FullCheckPassed);
    assert_eq!(normal.to, MachineState::Normal);
    assert_eq!(normal.effect, TransitionEffect::DurableCheckpoint);
    assert_eq!(normal.runtime_status, RuntimeStatus::Stable);
}

#[test]
fn anomalies_are_persistent_two_observation_transitions() {
    for (first, warning) in [
        (MachineEvent::ClockViolation, MachineState::ClockAnomaly),
        (
            MachineEvent::CapabilityMismatch,
            MachineState::CapabilityWarning,
        ),
    ] {
        let observed = apply_event(MachineState::Normal, first);
        assert_eq!(observed.to, warning);
        assert_eq!(observed.effect, TransitionEffect::DurableCheckpoint);
        assert_eq!(
            observed.runtime_status,
            RuntimeStatus::ProtectedOperationsBlocked
        );

        let repeated = apply_event(warning, MachineEvent::RepeatedAnomaly);
        assert_eq!(repeated.to, MachineState::Locked);
        let recovered = apply_event(warning, MachineEvent::AnomalyCleared);
        assert_eq!(recovered.to, MachineState::Normal);
    }
}

#[test]
fn transient_provider_failure_never_mutates_persistent_state() {
    for state in all_states() {
        let transition = apply_event(state, MachineEvent::TransientProviderFailure);
        assert_eq!(transition.to, state);
        assert_eq!(transition.effect, TransitionEffect::None);
        assert_eq!(
            transition.runtime_status,
            RuntimeStatus::TemporarilyUnavailable
        );
    }
}

#[test]
fn terminal_states_do_not_bypass_without_normative_recovery() {
    for event in all_events() {
        let revoked = apply_event(MachineState::Revoked, event);
        if event == MachineEvent::IntegrityFailure {
            assert_eq!(revoked.to, MachineState::Locked);
        } else {
            assert_eq!(revoked.to, MachineState::Revoked);
        }

        let locked = apply_event(MachineState::Locked, event);
        if event == MachineEvent::Reactivated {
            assert_eq!(locked.to, MachineState::Initialized);
        } else {
            assert_eq!(locked.to, MachineState::Locked);
        }
    }
}

#[test]
fn fail_closed_priority_matches_specification() {
    use license_core::{priority_for, DecisionPriority};

    let ordered = [
        MachineEvent::ClockViolation,
        MachineEvent::ExpiryObserved,
        MachineEvent::LicenseEpochTooOld,
        MachineEvent::ClientOrFormatIncompatible,
        MachineEvent::LicenseRevoked,
        MachineEvent::IntegrityFailure,
    ];
    let priorities: Vec<_> = ordered.into_iter().map(priority_for).collect();
    assert_eq!(
        priorities,
        vec![
            DecisionPriority::ClockOrCapabilityAnomaly,
            DecisionPriority::Validity,
            DecisionPriority::LicenseReissueRequired,
            DecisionPriority::UpdateRequired,
            DecisionPriority::Revoked,
            DecisionPriority::IntegrityFailure,
        ]
    );
    assert!(priorities.windows(2).all(|pair| pair[0] < pair[1]));
}
