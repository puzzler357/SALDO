#![forbid(unsafe_code)]

mod activation;
mod capabilities;
mod commit;
mod controller;
mod effective_time;
mod error;
mod lease;
mod lifecycle;
mod provisioning;
mod state_machine;
pub mod storage;
mod transaction;
mod update;
mod verification;

pub use activation::{
    encode_activation_intent, encode_activation_pending_sentinel, encode_activation_record,
    parse_activation_intent, parse_activation_pending_sentinel, parse_activation_record,
    AbandonedActivationPending, ActivationIntentV1, ActivationJournal, ActivationPendingSentinelV1,
    ActivationRecordV1, ActivationRecovery, ActivationResourcesV1, ActivationWriter,
    CommittedActivationV1, CounterResourceRefV1, FirstInstallationRecovery, InstallationSlotV1,
    KeyResourceRefV1, StagedActivationV1, ACTIVATION_INTENT_VERSION,
    ACTIVATION_PENDING_SENTINEL_VERSION, ACTIVATION_RECORD_VERSION, MAX_ACTIVATION_INTENT_BYTES,
    MAX_ACTIVATION_PENDING_SENTINEL_BYTES, MAX_ACTIVATION_RECORD_BYTES,
};
pub use capabilities::{
    ActiveKeyCapabilities, AttestationCapabilityObservation, BoundUniformDeviceKeyCapabilityProbe,
    CapabilityComposer, KeyCapabilityObservation, LocalAttestationCapabilityProbe,
    NoAttestationProbe, ProbedSecurityCapabilities, RollbackCapabilityObservation,
    UnknownVirtualizationProbe, VirtualizationCapabilityObservation,
};
pub use commit::{
    release_retired_activation, witness_activation_commit, witness_bootstrap_commit,
    ActivationCommitAuthorization, ActivationCommitEvidence, ActivationCommitWitness,
    BootstrapCommitEvidence, BootstrapCommitWitness, RetirementReceipt,
};
pub use controller::{ActivationRequest, ControllerConfig, LicenseController, LicenseDecision};
pub use effective_time::{
    compute_effective_time, EffectiveTimeAnchor, EffectiveTimeDecision, EffectiveTimeError,
    EffectiveTimeInput, ValidityStatus, CLOCK_ROLLBACK_TOLERANCE_SECONDS,
    DURABLE_CHECKPOINT_INTERVAL_SECONDS, FORWARD_JUMP_DURABLE_THRESHOLD_SECONDS,
    RUNTIME_RECHECK_INTERVAL_SECONDS,
};
pub use error::{CoreError, CoreErrorCode};
pub use lease::{
    anomaly_action, AnomalyAction, AnomalyCondition, AuthorizationLease, LeaseAuthority,
    LeaseErrorCode,
};
pub use lifecycle::{
    activation_challenge, create_activation_request, create_renewal_request, plan_policy_import,
    plan_renewal_import, ActivationRequestInput, RenewalRequestInput,
};
pub use provisioning::{
    open_committed_activation, provision_installation_identity, provision_staged_activation,
    ProvisionedActivation, ProvisionedInstallation,
};
pub use state_machine::{
    all_events, all_states, apply_event, priority_for, DecisionPriority, MachineEvent,
    MachineState, RuntimeStatus, Transition, TransitionEffect,
};
pub use transaction::{
    sha256_hex, ArtifactVerifier, CheckpointEngine, CheckpointHook, CheckpointPlan, ConfirmedSet,
    NoopCheckpointHook, RecoveryBindings, VerifiedLicense, VerifiedPolicy,
};
pub use update::{
    release_delegation_message, UpdateContext, UpdatePkiVerifier, VerifiedUpdatePackage,
    VerifiedUpdatePayload, MAX_UPDATE_BYTES, UPDATE_MAGIC,
};
pub use verification::{
    capabilities_satisfy, OfflineVerifier, PinnedReleaseKey, RevisionMode, VerificationConfig,
};
