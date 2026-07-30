use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum MachineState {
    Uninitialized,
    Initialized,
    Normal,
    ClockAnomaly,
    CapabilityWarning,
    Expired,
    UpdateRequired,
    LicenseReissueRequired,
    Revoked,
    Locked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum MachineEvent {
    BootstrapSucceeded,
    FullCheckPassed,
    TransientProviderFailure,
    ClockViolation,
    CapabilityMismatch,
    AnomalyCleared,
    RepeatedAnomaly,
    ExpiryObserved,
    CompatibleRenewalImported,
    ClientOrFormatIncompatible,
    CompatibleClientAndPolicyInstalled,
    LicenseEpochTooOld,
    LicenseRevoked,
    IntegrityFailure,
    Reactivated,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RuntimeStatus {
    Stable,
    TemporarilyUnavailable,
    ProtectedOperationsBlocked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransitionEffect {
    None,
    BootstrapGenerationZero,
    DurableCheckpoint,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Transition {
    pub from: MachineState,
    pub event: MachineEvent,
    pub to: MachineState,
    pub runtime_status: RuntimeStatus,
    pub effect: TransitionEffect,
    pub described: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum DecisionPriority {
    Normal,
    ClockOrCapabilityAnomaly,
    Validity,
    LicenseReissueRequired,
    UpdateRequired,
    Revoked,
    IntegrityFailure,
}

pub fn apply_event(from: MachineState, event: MachineEvent) -> Transition {
    let stable = |to, effect| Transition {
        from,
        event,
        to,
        runtime_status: if to == MachineState::Normal {
            RuntimeStatus::Stable
        } else {
            RuntimeStatus::ProtectedOperationsBlocked
        },
        effect,
        described: true,
    };
    let no_transition = || Transition {
        from,
        event,
        to: from,
        runtime_status: if from == MachineState::Normal {
            RuntimeStatus::Stable
        } else {
            RuntimeStatus::ProtectedOperationsBlocked
        },
        effect: TransitionEffect::None,
        described: true,
    };

    match (from, event) {
        (MachineState::Uninitialized, MachineEvent::BootstrapSucceeded) => stable(
            MachineState::Initialized,
            TransitionEffect::BootstrapGenerationZero,
        ),
        (MachineState::Initialized, MachineEvent::FullCheckPassed) => {
            stable(MachineState::Normal, TransitionEffect::DurableCheckpoint)
        }
        (_, MachineEvent::TransientProviderFailure) => Transition {
            from,
            event,
            to: from,
            runtime_status: RuntimeStatus::TemporarilyUnavailable,
            effect: TransitionEffect::None,
            described: true,
        },
        (MachineState::Normal, MachineEvent::ClockViolation) => stable(
            MachineState::ClockAnomaly,
            TransitionEffect::DurableCheckpoint,
        ),
        (MachineState::Normal, MachineEvent::CapabilityMismatch) => stable(
            MachineState::CapabilityWarning,
            TransitionEffect::DurableCheckpoint,
        ),
        (MachineState::ClockAnomaly, MachineEvent::AnomalyCleared)
        | (MachineState::CapabilityWarning, MachineEvent::AnomalyCleared) => {
            stable(MachineState::Normal, TransitionEffect::DurableCheckpoint)
        }
        (MachineState::ClockAnomaly, MachineEvent::RepeatedAnomaly)
        | (MachineState::CapabilityWarning, MachineEvent::RepeatedAnomaly) => {
            stable(MachineState::Locked, TransitionEffect::DurableCheckpoint)
        }
        (
            MachineState::Initialized
            | MachineState::Normal
            | MachineState::ClockAnomaly
            | MachineState::CapabilityWarning,
            MachineEvent::ExpiryObserved,
        ) => stable(MachineState::Expired, TransitionEffect::DurableCheckpoint),
        (MachineState::Expired, MachineEvent::CompatibleRenewalImported) => {
            stable(MachineState::Normal, TransitionEffect::DurableCheckpoint)
        }
        (
            MachineState::Initialized
            | MachineState::Normal
            | MachineState::ClockAnomaly
            | MachineState::CapabilityWarning
            | MachineState::Expired
            | MachineState::LicenseReissueRequired,
            MachineEvent::ClientOrFormatIncompatible,
        ) => stable(
            MachineState::UpdateRequired,
            TransitionEffect::DurableCheckpoint,
        ),
        (MachineState::UpdateRequired, MachineEvent::CompatibleClientAndPolicyInstalled) => stable(
            MachineState::Initialized,
            TransitionEffect::DurableCheckpoint,
        ),
        (
            MachineState::Initialized
            | MachineState::Normal
            | MachineState::ClockAnomaly
            | MachineState::CapabilityWarning
            | MachineState::Expired
            | MachineState::UpdateRequired,
            MachineEvent::LicenseEpochTooOld,
        ) => stable(
            MachineState::LicenseReissueRequired,
            TransitionEffect::DurableCheckpoint,
        ),
        (
            MachineState::Initialized
            | MachineState::Normal
            | MachineState::ClockAnomaly
            | MachineState::CapabilityWarning
            | MachineState::Expired
            | MachineState::UpdateRequired
            | MachineState::LicenseReissueRequired,
            MachineEvent::LicenseRevoked,
        ) => stable(MachineState::Revoked, TransitionEffect::DurableCheckpoint),
        (
            MachineState::Initialized
            | MachineState::Normal
            | MachineState::ClockAnomaly
            | MachineState::CapabilityWarning
            | MachineState::Expired
            | MachineState::UpdateRequired
            | MachineState::LicenseReissueRequired
            | MachineState::Revoked,
            MachineEvent::IntegrityFailure,
        ) => stable(MachineState::Locked, TransitionEffect::DurableCheckpoint),
        (MachineState::Locked, MachineEvent::Reactivated) => stable(
            MachineState::Initialized,
            TransitionEffect::DurableCheckpoint,
        ),
        _ => no_transition(),
    }
}

pub fn priority_for(event: MachineEvent) -> DecisionPriority {
    match event {
        MachineEvent::IntegrityFailure => DecisionPriority::IntegrityFailure,
        MachineEvent::LicenseRevoked => DecisionPriority::Revoked,
        MachineEvent::ClientOrFormatIncompatible => DecisionPriority::UpdateRequired,
        MachineEvent::LicenseEpochTooOld => DecisionPriority::LicenseReissueRequired,
        MachineEvent::ExpiryObserved => DecisionPriority::Validity,
        MachineEvent::ClockViolation
        | MachineEvent::CapabilityMismatch
        | MachineEvent::RepeatedAnomaly => DecisionPriority::ClockOrCapabilityAnomaly,
        _ => DecisionPriority::Normal,
    }
}

pub const fn all_states() -> [MachineState; 10] {
    [
        MachineState::Uninitialized,
        MachineState::Initialized,
        MachineState::Normal,
        MachineState::ClockAnomaly,
        MachineState::CapabilityWarning,
        MachineState::Expired,
        MachineState::UpdateRequired,
        MachineState::LicenseReissueRequired,
        MachineState::Revoked,
        MachineState::Locked,
    ]
}

pub const fn all_events() -> [MachineEvent; 15] {
    [
        MachineEvent::BootstrapSucceeded,
        MachineEvent::FullCheckPassed,
        MachineEvent::TransientProviderFailure,
        MachineEvent::ClockViolation,
        MachineEvent::CapabilityMismatch,
        MachineEvent::AnomalyCleared,
        MachineEvent::RepeatedAnomaly,
        MachineEvent::ExpiryObserved,
        MachineEvent::CompatibleRenewalImported,
        MachineEvent::ClientOrFormatIncompatible,
        MachineEvent::CompatibleClientAndPolicyInstalled,
        MachineEvent::LicenseEpochTooOld,
        MachineEvent::LicenseRevoked,
        MachineEvent::IntegrityFailure,
        MachineEvent::Reactivated,
    ]
}
