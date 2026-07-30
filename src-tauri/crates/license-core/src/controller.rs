//! The component that owns a store, providers and a lease authority, and turns
//! them into a single fail-closed decision.
//!
//! Everything below this module is a mechanism: recovery, effective time, the
//! capability composer, the state machine, the lease authority. None of them is
//! authoritative on its own. `LicenseController` is the one place that runs them
//! in the normative order of §4.4.2 → §4.4.3 → §5 and decides whether a
//! protected operation may proceed.
//!
//! Two properties matter more than convenience here:
//!
//! * **one writer session per decision** — recovery, checkpointing and the
//!   activation journal share the store's exclusive writer lock, so a check
//!   never races a concurrent import;
//! * **the lease is issued last** — every anomaly, fail-closed result and
//!   import revokes outstanding leases *before* touching the filesystem.

use std::sync::Arc;

use license_core_platform::{
    BootSource, CapabilityProbe, CounterSlot, DeviceKeyRegistry, ProviderError, RandomSource,
    RollbackCapabilityObservation, RollbackCounterRegistry, RollbackProtection,
    SecurityCapabilities, TimeSource,
};
use license_protocol::{
    timestamp_to_unix_seconds, unix_seconds_to_timestamp, LicenseState, PendingAnomaly,
    StatePayload,
};

use crate::activation::{
    ActivationJournal, ActivationRecordV1, CommittedActivationV1, FirstInstallationRecovery,
    InstallationSlotV1, KeyResourceRefV1, StagedActivationV1,
};
use crate::capabilities::{
    BoundUniformDeviceKeyCapabilityProbe, CapabilityComposer, NoAttestationProbe,
    UnknownVirtualizationProbe,
};
use crate::commit::{
    witness_bootstrap_commit, ActivationCommitAuthorization, BootstrapCommitEvidence,
};
use crate::effective_time::{
    compute_effective_time, EffectiveTimeAnchor, EffectiveTimeDecision, EffectiveTimeError,
    EffectiveTimeInput, ValidityStatus,
};
use crate::lease::{
    anomaly_action, AnomalyAction, AnomalyCondition, AuthorizationLease, LeaseAuthority,
    LeaseErrorCode,
};
use crate::lifecycle::{
    create_activation_request, create_renewal_request, ActivationRequestInput, RenewalRequestInput,
};
use crate::lifecycle::{plan_policy_import, plan_renewal_import};
use crate::provisioning::{
    open_committed_activation, provision_installation_identity, provision_staged_activation,
    ProvisionedActivation,
};
use crate::storage::DurableStore;
use crate::storage::{state_pending_path, LICENSE_PENDING, POLICY_ACTIVE, POLICY_PENDING};
use crate::transaction::sha256_hex;
use crate::transaction::{CheckpointEngine, ConfirmedSet, RecoveryBindings};
use crate::verification::{OfflineVerifier, PinnedReleaseKey, RevisionMode, VerificationConfig};
use crate::{CoreError, CoreErrorCode};

/// Compiled, non-negotiable identity of the integrating product.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ControllerConfig {
    pub product_id: String,
    pub current_client_version: String,
    pub pinned_release_keys: Vec<PinnedReleaseKey>,
    /// Sequence-0 Policy Bundle compiled into the binary (§4.3). It is the only
    /// policy in force until an offline update installs a newer one.
    pub factory_policy_bundle: Vec<u8>,
    /// Provider that owns this installation's device keys.
    pub device_key_provider_id: String,
    /// Provider that allocates this installation's rollback counters.
    pub counter_provider_id: String,
}

/// A signed offline activation request plus the identities it commits to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActivationRequest {
    pub request_id: String,
    pub activation_id: String,
    pub device_id: String,
    pub bytes: Vec<u8>,
}

/// What the last full check concluded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LicenseDecision {
    pub state: LicenseState,
    pub protected_operations_allowed: bool,
    pub license_id: Option<String>,
    pub license_revision: Option<u64>,
    pub valid_until: Option<String>,
    pub modules: Vec<String>,
    pub capabilities: Option<SecurityCapabilities>,
    pub effective_now_utc: String,
}

impl LicenseDecision {
    fn blocked(state: LicenseState, effective_now_utc: String) -> Self {
        Self {
            state,
            protected_operations_allowed: false,
            license_id: None,
            license_revision: None,
            valid_until: None,
            modules: Vec::new(),
            capabilities: None,
            effective_now_utc,
        }
    }
}

/// Owns one activation's runtime and is the only source of leases.
pub struct LicenseController {
    store: Arc<dyn DurableStore>,
    keys: Arc<dyn DeviceKeyRegistry>,
    counters: Arc<dyn RollbackCounterRegistry>,
    time: Arc<dyn TimeSource>,
    boot: Arc<dyn BootSource>,
    random: Arc<dyn RandomSource>,
    lease: LeaseAuthority,
    config: ControllerConfig,
}

impl std::fmt::Debug for LicenseController {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("LicenseController")
            .field("product_id", &self.config.product_id)
            .field("lease_epoch", &self.lease.current_epoch())
            .finish_non_exhaustive()
    }
}

impl LicenseController {
    pub fn new(
        store: Arc<dyn DurableStore>,
        keys: Arc<dyn DeviceKeyRegistry>,
        counters: Arc<dyn RollbackCounterRegistry>,
        time: Arc<dyn TimeSource>,
        boot: Arc<dyn BootSource>,
        random: Arc<dyn RandomSource>,
        config: ControllerConfig,
    ) -> Result<Self, CoreError> {
        // The process nonce binds every lease to this exact process; it comes
        // from the injected CSPRNG so no build can accidentally ship a constant.
        let mut process_nonce = [0_u8; 32];
        random
            .fill(&mut process_nonce)
            .map_err(CoreError::from_provider)?;
        Ok(Self {
            store,
            keys,
            counters,
            time,
            boot,
            random,
            lease: LeaseAuthority::new(process_nonce),
            config,
        })
    }

    /// Runs one full check in the normative order and returns its decision.
    pub fn check(&self) -> Result<LicenseDecision, CoreError> {
        // A full check re-derives every decision from durable artifacts, so it
        // starts from a clean latch and re-establishes it if the condition
        // still holds. Latching permanently would hide the real state — a
        // revoked or expired license would be reported as merely "invalid" —
        // without making the gate any tighter, because no lease is ever issued
        // without a fresh successful check.
        self.lease.clear_fail_closed_after_recovery();
        // Any full check may change durable state, so outstanding leases stop
        // being valid before the first byte of I/O.
        self.lease
            .invalidate_all_before_io()
            .map_err(lease_error_as_core)?;
        match self.run_check() {
            Ok(decision) => Ok(decision),
            Err(error) => {
                if is_fail_closed(error.code) {
                    let _ = self.lease.enter_fail_closed();
                }
                Err(error)
            }
        }
    }

    /// Issues a short-lived lease for `module` after a fresh full check.
    ///
    /// There is no cached-decision path: §4.4 requires a recheck before every
    /// new lease, so a stale success can never authorize an operation.
    pub fn entitlement(&self, module: &str) -> Result<AuthorizationLease, CoreError> {
        let decision = self.check()?;
        if !decision.protected_operations_allowed {
            return Err(CoreError::new(
                state_error_code(decision.state),
                "protected operations are not allowed in the current license state",
            ));
        }
        if !decision.modules.iter().any(|entry| entry == module) {
            return Err(CoreError::new(
                CoreErrorCode::CapabilityMismatch,
                "the active license does not grant this module",
            ));
        }
        let effective_now = timestamp_to_unix_seconds(&decision.effective_now_utc)
            .map_err(|error| CoreError::new(CoreErrorCode::InvalidState, error.detail))?;
        let valid_until = decision
            .valid_until
            .as_deref()
            .ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::InvalidState,
                    "an allowed decision must carry a validity bound",
                )
            })
            .and_then(|value| {
                timestamp_to_unix_seconds(value)
                    .map_err(|error| CoreError::new(CoreErrorCode::InvalidState, error.detail))
            })?;
        self.lease
            .issue(module, effective_now, valid_until)
            .map_err(lease_error_as_core)
    }

    /// Validates a lease at a protected entry point.
    pub fn validate_lease(
        &self,
        lease: &AuthorizationLease,
        module: &str,
        effective_now_utc: &str,
    ) -> Result<(), CoreError> {
        let effective_now = timestamp_to_unix_seconds(effective_now_utc)
            .map_err(|error| CoreError::new(CoreErrorCode::InvalidState, error.detail))?;
        self.lease
            .validate(lease, module, effective_now)
            .map_err(lease_error_as_core)
    }

    /// Transactionally imports a renewal for the committed license.
    pub fn import_renewal(&self, license_bytes: &[u8]) -> Result<LicenseDecision, CoreError> {
        self.import(|context| {
            plan_renewal_import(
                &context.verifier,
                license_bytes,
                &context.policy,
                &context.capabilities,
                &context.confirmed.state,
            )
        })
    }

    /// Builds the signed offline renewal request for the committed license.
    pub fn create_renewal_request(&self) -> Result<ActivationRequest, CoreError> {
        let session = self.open_session()?;
        let committed_license_id = session.confirmed.state.license_id.clone();
        let request_id = self.random.uuid_v4().map_err(CoreError::from_provider)?;
        let requested_at = self.now_utc()?;
        let key_provider = self
            .keys
            .resolve_device_keys(&self.config.device_key_provider_id)
            .map_err(CoreError::from_provider)?;
        let bytes = create_renewal_request(
            key_provider.as_ref(),
            RenewalRequestInput {
                request_id: &request_id,
                product_id: &self.config.product_id,
                license_id: &committed_license_id,
                current_license_revision: session.confirmed.state.license_revision,
                device_id: &session.bindings.device_id,
                requested_at: &requested_at,
                binding_key: &session.activation.binding_key,
            },
        )?;
        Ok(ActivationRequest {
            request_id,
            activation_id: session.bindings.activation_id.clone(),
            device_id: session.bindings.device_id.clone(),
            bytes,
        })
    }

    /// Imports a license, choosing activation or renewal from durable state.
    ///
    /// The caller never selects the mode: a staged activation means the license
    /// answers an activation request, anything else is a renewal of the
    /// committed license.
    pub fn import_license(&self, license_bytes: &[u8]) -> Result<LicenseDecision, CoreError> {
        let has_staged_activation = {
            let journal = ActivationJournal::new(self.store.as_ref());
            let writer = journal.lock()?;
            let recovery = writer.recover_record()?;
            recovery.active.is_some_and(|record| {
                matches!(
                    record.staging,
                    Some(StagedActivationV1::ResourcesReady { .. })
                )
            })
        };
        if has_staged_activation {
            self.import_activation_license(license_bytes)
        } else {
            self.import_renewal(license_bytes)
        }
    }

    /// Transactionally imports a strictly newer Policy Bundle.
    pub fn import_policy(&self, policy_bytes: &[u8]) -> Result<LicenseDecision, CoreError> {
        self.import(|context| {
            let verified = context.verifier.verify_policy_artifact(policy_bytes)?;
            plan_policy_import(policy_bytes, &verified, &context.confirmed.state)
        })
    }

    pub fn config(&self) -> &ControllerConfig {
        &self.config
    }

    /// Prepares this device for activation and returns the signed offline
    /// request the operator carries to the License Authority.
    ///
    /// Resumable by construction: the stage-one intent is durable before any
    /// resource exists, and every provisioning call rediscovers rather than
    /// duplicates, so calling this again after a crash yields a request for the
    /// same resources.
    pub fn create_activation_request(&self) -> Result<ActivationRequest, CoreError> {
        self.lease
            .invalidate_all_before_io()
            .map_err(lease_error_as_core)?;
        let journal = ActivationJournal::new(self.store.as_ref());
        let writer = journal.lock()?;
        let recovery = writer.recover_record()?;

        // A staged activation that is already planned keeps its identity, so a
        // repeated request never strands the previous attempt's resources.
        let mut record = match (recovery.active, recovery.first_installation) {
            (Some(active), _) => active,
            (None, Some(FirstInstallationRecovery::Unfinished(intent))) => {
                let planned = first_installation_record(&intent);
                writer.begin_first_installation(&planned)?;
                planned
            }
            (None, _) => {
                let installation_id = self.random.uuid_v4().map_err(CoreError::from_provider)?;
                let planned = planned_installation_record(
                    &installation_id,
                    &self.config.device_key_provider_id,
                );
                writer.begin_first_installation(&planned)?;
                planned
            }
        };

        let installation = provision_installation_identity(&record, self.keys.as_ref())?;
        record.installation = InstallationSlotV1::Ready {
            installation_id: record.installation.installation_id().to_owned(),
            identity_key: record.installation.identity_key().clone(),
            device_id: installation.device_id.clone(),
        };
        if record.staging.is_none() {
            let activation_id = self.random.uuid_v4().map_err(CoreError::from_provider)?;
            record.staging = Some(StagedActivationV1::Planned {
                activation_id: activation_id.clone(),
                binding_key: KeyResourceRefV1 {
                    provider_id: self.config.device_key_provider_id.clone(),
                    alias: format!("license-core/{activation_id}/license-binding"),
                },
                state_signing_key: KeyResourceRefV1 {
                    provider_id: self.config.device_key_provider_id.clone(),
                    alias: format!("license-core/{activation_id}/state-signing"),
                },
                counter_provider_id: self.config.counter_provider_id.clone(),
            });
        }

        let provisioned =
            provision_staged_activation(&record, self.keys.as_ref(), self.counters.as_ref())?;
        record.staging = Some(StagedActivationV1::ResourcesReady {
            resources: provisioned.resources.clone(),
        });
        // The plan is durable before the request leaves the device, so the
        // Authority can never be handed resources this device forgot.
        writer.replace_record(&record, ActivationCommitAuthorization::metadata_only())?;

        let request_id = self.random.uuid_v4().map_err(CoreError::from_provider)?;
        let created_at = self.now_utc()?;
        let key_provider = self
            .keys
            .resolve_device_keys(&self.config.device_key_provider_id)
            .map_err(CoreError::from_provider)?;
        let counter_factory = self
            .counters
            .resolve_counters(&self.config.counter_provider_id)
            .map_err(CoreError::from_provider)?;
        let capabilities = probe_activation_capabilities(
            key_provider.as_ref(),
            record.installation.installation_id(),
            &provisioned,
            &installation.identity_key,
            counter_factory.rollback_protection(),
        )?;

        let bytes = create_activation_request(
            key_provider.as_ref(),
            ActivationRequestInput {
                request_id: &request_id,
                installation_id: record.installation.installation_id(),
                activation_id: &provisioned.resources.activation_id,
                product_id: &self.config.product_id,
                created_at: &created_at,
                identity_key: &installation.identity_key,
                binding_key: &provisioned.binding_key,
                state_signing_key: &provisioned.state_signing_key,
                counter: provisioned.counter.handle(),
                counter_id: provisioned.counter.counter_id(),
                capabilities: &capabilities,
                attestation: None,
            },
        )?;
        Ok(ActivationRequest {
            request_id,
            activation_id: provisioned.resources.activation_id.clone(),
            device_id: installation.device_id,
            bytes,
        })
    }

    /// Installs the Authority's answer to [`Self::create_activation_request`]
    /// and commits generation 0.
    pub fn import_activation_license(
        &self,
        license_bytes: &[u8],
    ) -> Result<LicenseDecision, CoreError> {
        self.lease
            .invalidate_all_before_io()
            .map_err(lease_error_as_core)?;
        let result = self.run_activation_import(license_bytes);
        if let Err(error) = result {
            if is_fail_closed(error.code) {
                let _ = self.lease.enter_fail_closed();
            }
            return Err(error);
        }
        self.check()
    }

    fn run_activation_import(&self, license_bytes: &[u8]) -> Result<(), CoreError> {
        let journal = ActivationJournal::new(self.store.as_ref());
        let writer = journal.lock()?;
        let recovery = writer.recover_record()?;
        let mut record = recovery.active.ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                "activation requires a prepared activation request",
            )
        })?;
        let staged = match record.staging.as_ref() {
            Some(StagedActivationV1::ResourcesReady { resources }) => resources.clone(),
            _ => {
                return Err(CoreError::new(
                    CoreErrorCode::InvalidState,
                    "activation requires staged resources from an activation request",
                ));
            }
        };
        let device_id = record
            .installation
            .device_id()
            .ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::InvalidState,
                    "activation requires a ready installation identity",
                )
            })?
            .to_owned();

        let provisioned =
            provision_staged_activation(&record, self.keys.as_ref(), self.counters.as_ref())?;
        let counter_generation = provisioned
            .counter
            .read()
            .map_err(CoreError::from_provider)?;
        if counter_generation != 0 {
            return Err(CoreError::new(
                CoreErrorCode::CounterRollbackOrReset,
                "a staged activation counter must still read generation 0",
            ));
        }

        // The policy in force for a first activation is the factory bundle
        // compiled into the binary; a reactivation keeps the installed one.
        let policy_bytes = self
            .store
            .read_limited(POLICY_ACTIVE, license_protocol::MAX_POLICY_BYTES)
            .map_err(CoreError::from_store)?
            .unwrap_or_else(|| self.config.factory_policy_bundle.clone());

        let now = self.time.now().map_err(CoreError::from_provider)?;
        let effective_now_utc = unix_seconds_to_timestamp(now.wall_unix_seconds)
            .map_err(|error| CoreError::new(CoreErrorCode::TamperDetected, error.detail))?;
        let verifier = OfflineVerifier::new(VerificationConfig {
            product_id: self.config.product_id.clone(),
            current_client_version: self.config.current_client_version.clone(),
            effective_now_utc: effective_now_utc.clone(),
            device_id: device_id.clone(),
            binding_public_key: provisioned.binding_public_key.clone(),
            pinned_release_keys: self.config.pinned_release_keys.clone(),
        })?;
        let policy = verifier.verify_policy_artifact(&policy_bytes)?;
        let key_provider = self
            .keys
            .resolve_device_keys(&self.config.device_key_provider_id)
            .map_err(CoreError::from_provider)?;
        let identity_key = key_provider
            .open_key(
                record.installation.installation_id(),
                license_core_platform::KeyPurpose::Identity,
            )
            .map_err(CoreError::from_provider)?;
        let counter_factory = self
            .counters
            .resolve_counters(&staged.counter.provider_id)
            .map_err(CoreError::from_provider)?;
        let capabilities = probe_activation_capabilities(
            key_provider.as_ref(),
            record.installation.installation_id(),
            &provisioned,
            &identity_key,
            counter_factory.rollback_protection(),
        )?;
        // A brand-new activation has no revision high-water mark yet, so the
        // license is judged on validity and capabilities alone.
        let license = verifier.verify_license_for_runtime(
            license_bytes,
            &policy,
            capabilities.snapshot(),
            RevisionMode::Recovery,
        )?;
        let payload = license.payload.as_ref().ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "verified license payload is unavailable",
            )
        })?;

        let boot_id = self.boot.boot_id().map_err(CoreError::from_provider)?;
        let now_monotonic_millis = u64::try_from(now.monotonic.as_millis()).map_err(|_| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "monotonic clock exceeds the representable range",
            )
        })?;
        let state = StatePayload {
            schema_version: license_protocol::STATE_SCHEMA_VERSION,
            activation_id: staged.activation_id.clone(),
            device_id: device_id.clone(),
            state_key_id: staged.state_key_id.clone(),
            license_id: payload.license_id.clone(),
            license_revision: payload.license_revision,
            license_epoch: payload.license_epoch,
            license_sha256: sha256_hex(license_bytes),
            policy_sequence: policy.policy_sequence,
            policy_sha256: sha256_hex(&policy_bytes),
            counter_id: staged.counter.counter_id.clone(),
            state_counter: 0,
            license_state: LicenseState::Initialized,
            pending_anomaly: None,
            boot_id,
            last_effective_time: effective_now_utc,
            last_monotonic: now_monotonic_millis,
        };
        let canonical = license_protocol::canonicalize(&state).map_err(|error| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                format!("state canonicalization failed: {}", error.detail),
            )
        })?;
        let state_signer = self
            .keys
            .resolve_state_signer(&staged.state_signing_key.provider_id)
            .map_err(CoreError::from_provider)?;
        let signature = state_signer
            .sign_state(&provisioned.state_signing_key, &canonical)
            .map_err(CoreError::from_provider)?;
        state_signer
            .verify_state(&provisioned.state_public_key, &canonical, &signature)
            .map_err(CoreError::from_provider)?;
        let state_bytes =
            license_protocol::assemble_signed(&state, &signature).map_err(|error| {
                CoreError::new(
                    CoreErrorCode::InvalidState,
                    format!("state assembly failed: {}", error.detail),
                )
            })?;

        self.write_pending(POLICY_PENDING, &policy_bytes)?;
        self.write_pending(LICENSE_PENDING, license_bytes)?;
        self.write_pending(&state_pending_path(&payload.license_id), &state_bytes)?;
        self.store
            .fsync_directory()
            .map_err(CoreError::from_store)?;

        record.retired = record.committed.take();
        record.committed = Some(CommittedActivationV1 {
            resources: staged,
            license_id: payload.license_id.clone(),
        });
        record.staging = None;
        writer.prepare_record(&record)?;

        let bootstrap = witness_bootstrap_commit(BootstrapCommitEvidence {
            store: self.store.as_ref(),
            record: &record,
            counter: &provisioned.counter,
            state_signer: state_signer.as_ref(),
            state_public_key: &provisioned.state_public_key,
            device_id: &device_id,
        })?;
        writer.commit_prepared(
            &record,
            ActivationCommitAuthorization::bootstrap(&bootstrap),
        )
    }

    fn write_pending(&self, path: &str, bytes: &[u8]) -> Result<(), CoreError> {
        self.store
            .remove_if_exists(path)
            .map_err(CoreError::from_store)?;
        self.store.create_new(path).map_err(CoreError::from_store)?;
        self.store
            .write_all(path, bytes)
            .map_err(CoreError::from_store)?;
        self.store.fsync_file(path).map_err(CoreError::from_store)
    }

    fn now_utc(&self) -> Result<String, CoreError> {
        let now = self.time.now().map_err(CoreError::from_provider)?;
        unix_seconds_to_timestamp(now.wall_unix_seconds)
            .map_err(|error| CoreError::new(CoreErrorCode::TamperDetected, error.detail))
    }

    fn import<F>(&self, plan: F) -> Result<LicenseDecision, CoreError>
    where
        F: FnOnce(&ImportContext) -> Result<crate::CheckpointPlan, CoreError>,
    {
        self.lease
            .invalidate_all_before_io()
            .map_err(lease_error_as_core)?;
        let result: Result<(), CoreError> = (|| {
            let session = self.open_session()?;
            let context = ImportContext {
                verifier: session.verifier,
                policy: session.policy,
                capabilities: session.capabilities.snapshot().clone(),
                confirmed: session.confirmed,
            };
            let mut checkpoint_plan = plan(&context)?;
            checkpoint_plan.next_state.last_effective_time = session.effective_now_utc.clone();
            checkpoint_plan.next_state.last_monotonic = session.now_monotonic_millis;
            checkpoint_plan.next_state.boot_id = session.boot_id.clone();

            let engine = CheckpointEngine::new_with_providers(
                self.store.as_ref(),
                session.activation.counter.provider(),
                session.state_signer.as_ref(),
                &context.verifier,
                session.activation.counter.handle(),
                &session.activation.state_signing_key,
                &session.bindings,
            );
            engine.checkpoint(checkpoint_plan)?;
            Ok(())
        })();
        if let Err(error) = result {
            if is_fail_closed(error.code) {
                let _ = self.lease.enter_fail_closed();
            }
            return Err(error);
        }
        self.check()
    }

    fn run_check(&self) -> Result<LicenseDecision, CoreError> {
        let session = self.open_session()?;
        let CheckSession {
            confirmed,
            capabilities,
            verifier,
            policy,
            effective_now_utc,
            effective_time,
            ..
        } = &session;

        // §4.4.3 step 11-12: validity and capability minimums are decided at the
        // true effective time, never at the recovery anchor.
        let license = verifier.verify_license_for_runtime(
            &confirmed.license_bytes,
            policy,
            capabilities.snapshot(),
            RevisionMode::Check {
                accepted_revision: confirmed.state.license_revision,
            },
        );

        let payload = match license {
            Ok(verified) => verified.payload.ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "verified license payload is unavailable",
                )
            })?,
            Err(error) => {
                // A soft anomaly is a two-observation protocol; the persistent
                // §5 states are a decision the caller must be able to render.
                // Everything else is a hard failure.
                return match error.code {
                    CoreErrorCode::CapabilityMismatch => {
                        self.apply_anomaly(&session, AnomalyCondition::CapabilityMismatch, error)
                    }
                    CoreErrorCode::TemporarilyUnavailable => self.apply_anomaly(
                        &session,
                        AnomalyCondition::TransientProviderFailure,
                        error,
                    ),
                    CoreErrorCode::Expired => self.blocked(LicenseState::Expired, &session),
                    CoreErrorCode::Revoked => self.blocked(LicenseState::Revoked, &session),
                    CoreErrorCode::UpdateRequired => {
                        self.blocked(LicenseState::UpdateRequired, &session)
                    }
                    CoreErrorCode::LicenseReissueRequired => {
                        self.blocked(LicenseState::LicenseReissueRequired, &session)
                    }
                    _ => Err(error),
                };
            }
        };

        if effective_time.clock_backward {
            return self.apply_anomaly(
                &session,
                AnomalyCondition::ClockBackward,
                CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "wall clock moved backwards beyond tolerance",
                ),
            );
        }
        if matches!(effective_time.validity, ValidityStatus::Expired) {
            return self.blocked(LicenseState::Expired, &session);
        }
        if matches!(effective_time.validity, ValidityStatus::NotYetValid) {
            // Not a persistent §5 state: it is a runtime result that resolves
            // by itself once effective time reaches `valid_from`.
            return Err(CoreError::new(
                CoreErrorCode::NotYetValid,
                "license is not yet valid at the current effective time",
            ));
        }

        // A soft anomaly recorded in durable state must be cleared by a durable
        // checkpoint before any new lease, and a large forward jump must record
        // its new high-water mark first.
        if confirmed.state.pending_anomaly.is_some()
            || effective_time.requires_immediate_checkpoint
            || confirmed.state.license_state != LicenseState::Normal
        {
            self.durable_checkpoint(&session, LicenseState::Normal, None)?;
        }

        Ok(LicenseDecision {
            state: LicenseState::Normal,
            protected_operations_allowed: true,
            license_id: Some(payload.license_id.clone()),
            license_revision: Some(payload.license_revision),
            valid_until: Some(payload.valid_until.clone()),
            modules: payload.features.modules.clone(),
            capabilities: Some(capabilities.snapshot().clone()),
            effective_now_utc: effective_now_utc.clone(),
        })
    }

    /// Records a persistent §5 blocking state and revokes any outstanding lease.
    ///
    /// The verdict is re-derived from durable artifacts on every check, so the
    /// checkpoint is not what closes the gate — the epoch bump and the refusal
    /// to issue a lease are. It is what makes the state observable to the
    /// caller and to an audit between checks, which §5 requires.
    ///
    /// A checkpoint failure is propagated rather than swallowed: it is
    /// fail-closed and retryable, and hiding it would mean reporting a durable
    /// state the store never accepted.
    fn blocked(
        &self,
        state: LicenseState,
        session: &CheckSession,
    ) -> Result<LicenseDecision, CoreError> {
        let _ = self.lease.enter_fail_closed();
        if session.confirmed.state.license_state != state
            || session.confirmed.state.pending_anomaly.is_some()
        {
            self.durable_checkpoint(session, state, None)?;
        }
        Ok(LicenseDecision::blocked(
            state,
            session.effective_now_utc.clone(),
        ))
    }

    /// Applies the two-observation soft-anomaly protocol of §4.4.6.
    fn apply_anomaly(
        &self,
        session: &CheckSession,
        condition: AnomalyCondition,
        error: CoreError,
    ) -> Result<LicenseDecision, CoreError> {
        let action = anomaly_action(session.confirmed.state.license_state, condition);
        let next_state = match action {
            AnomalyAction::TemporarilyUnavailable => {
                return Err(CoreError::new(
                    CoreErrorCode::TemporarilyUnavailable,
                    error.detail,
                ));
            }
            AnomalyAction::MarkClockAnomaly => LicenseState::ClockAnomaly,
            AnomalyAction::MarkCapabilityWarning => LicenseState::CapabilityWarning,
            AnomalyAction::Lock => LicenseState::Locked,
            AnomalyAction::NoChange | AnomalyAction::RecoverNormal => {
                session.confirmed.state.license_state
            }
        };
        let marker = match next_state {
            LicenseState::ClockAnomaly | LicenseState::CapabilityWarning => {
                anomaly_marker(condition, session)?
            }
            _ => None,
        };
        if next_state != session.confirmed.state.license_state
            || session.confirmed.state.pending_anomaly.is_some()
        {
            self.durable_checkpoint(session, next_state, marker)?;
        }
        let _ = self.lease.enter_fail_closed();
        Ok(LicenseDecision::blocked(
            next_state,
            session.effective_now_utc.clone(),
        ))
    }

    fn durable_checkpoint(
        &self,
        session: &CheckSession,
        license_state: LicenseState,
        pending_anomaly: Option<PendingAnomaly>,
    ) -> Result<ConfirmedSet, CoreError> {
        let mut next_state = session.confirmed.state.clone();
        next_state.license_state = license_state;
        next_state.pending_anomaly = pending_anomaly;
        next_state.last_effective_time = session.effective_now_utc.clone();
        next_state.last_monotonic = session.now_monotonic_millis;
        next_state.boot_id = session.boot_id.clone();
        let engine = CheckpointEngine::new_with_providers(
            self.store.as_ref(),
            session.activation.counter.provider(),
            session.state_signer.as_ref(),
            &session.verifier,
            session.activation.counter.handle(),
            &session.activation.state_signing_key,
            &session.bindings,
        );
        engine.checkpoint(crate::CheckpointPlan {
            next_state,
            license_bytes: None,
            policy_bytes: None,
        })
    }

    /// Opens the activation, recovers the confirmed artifact set and computes
    /// the effective time, in the normative order.
    fn open_session(&self) -> Result<CheckSession, CoreError> {
        let journal = ActivationJournal::new(self.store.as_ref());
        let writer = journal.lock()?;
        let recovery = writer.recover_record()?;
        if recovery.first_installation.is_some() {
            return Err(CoreError::new(
                CoreErrorCode::InvalidState,
                "an unfinished first installation must be completed before any check",
            ));
        }
        let record = recovery.active.ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                "this device has no committed activation",
            )
        })?;
        let committed = record.committed.as_ref().ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                "this device has no committed activation",
            )
        })?;
        let device_id = record
            .installation
            .device_id()
            .ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::InvalidState,
                    "committed activation has no ready installation identity",
                )
            })?
            .to_owned();
        let license_id = committed.license_id.clone();

        let activation =
            open_committed_activation(&record, self.keys.as_ref(), self.counters.as_ref())?;
        let state_signer = self
            .keys
            .resolve_state_signer(&committed.resources.state_signing_key.provider_id)
            .map_err(CoreError::from_provider)?;
        let identity_provider = self
            .keys
            .resolve_device_keys(&record.installation.identity_key().provider_id)
            .map_err(CoreError::from_provider)?;
        let identity_key = identity_provider
            .open_key(
                record.installation.installation_id(),
                license_core_platform::KeyPurpose::Identity,
            )
            .map_err(CoreError::from_provider)?;

        let bindings = RecoveryBindings {
            activation_id: committed.resources.activation_id.clone(),
            device_id: device_id.clone(),
            state_key_id: committed.resources.state_key_id.clone(),
            license_id: license_id.clone(),
            counter_id: committed.resources.counter.counter_id.clone(),
            state_public_key: activation.state_public_key.clone(),
        };

        // The recovery verifier is anchored at the highest durable effective
        // time this activation ever recorded. Effective time never decreases,
        // so this is the conservative choice for time-dependent trust-store
        // windows, and every runtime decision is remade below at the exact
        // effective time.
        let anchor = self.durable_anchor(&bindings, &license_id)?;
        let verifier = self.build_verifier(&device_id, &activation, &anchor.anchor_utc)?;

        let engine = CheckpointEngine::new_with_providers(
            self.store.as_ref(),
            activation.counter.provider(),
            state_signer.as_ref(),
            &verifier,
            activation.counter.handle(),
            &activation.state_signing_key,
            &bindings,
        );
        let confirmed = engine.recover_with_activation_writer(&writer)?;
        drop(writer);

        let policy = verifier.verify_policy_artifact(&confirmed.policy_bytes)?;
        let license =
            crate::ArtifactVerifier::verify_license(&verifier, &confirmed.license_bytes, &policy)?;
        let payload = license.payload.ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "confirmed license payload is unavailable",
            )
        })?;

        let now = self.time.now().map_err(CoreError::from_provider)?;
        let boot_id = self.boot.boot_id().map_err(CoreError::from_provider)?;
        let now_monotonic_millis = u64::try_from(now.monotonic.as_millis()).map_err(|_| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "monotonic clock exceeds the representable range",
            )
        })?;
        let effective_time = compute_effective_time(
            EffectiveTimeAnchor {
                boot_id: &confirmed.state.boot_id,
                last_effective_unix_seconds: timestamp_to_unix_seconds(
                    &confirmed.state.last_effective_time,
                )
                .map_err(|error| CoreError::new(CoreErrorCode::TamperDetected, error.detail))?,
                last_monotonic_millis: confirmed.state.last_monotonic,
            },
            EffectiveTimeInput {
                boot_id: &boot_id,
                now_wall_unix_seconds: now.wall_unix_seconds,
                now_monotonic_millis,
                valid_from_unix_seconds: timestamp_to_unix_seconds(&payload.valid_from)
                    .map_err(|error| CoreError::new(CoreErrorCode::TamperDetected, error.detail))?,
                valid_until_unix_seconds: timestamp_to_unix_seconds(&payload.valid_until)
                    .map_err(|error| CoreError::new(CoreErrorCode::TamperDetected, error.detail))?,
            },
        )
        .map_err(effective_time_error_as_core)?;
        let effective_now_utc =
            unix_seconds_to_timestamp(effective_time.effective_now_unix_seconds)
                .map_err(|error| CoreError::new(CoreErrorCode::TamperDetected, error.detail))?;

        // Rebuild at the exact effective time; the recovery anchor never
        // decides validity, revocation windows or capabilities.
        let verifier = self.build_verifier(&device_id, &activation, &effective_now_utc)?;
        let policy = verifier.verify_policy_artifact(&confirmed.policy_bytes)?;
        let capabilities = self.probe_capabilities(&record, &activation, &identity_key)?;

        Ok(CheckSession {
            confirmed,
            capabilities,
            verifier,
            policy,
            activation,
            state_signer,
            bindings,
            effective_now_utc,
            effective_time,
            boot_id,
            now_monotonic_millis,
            now_wall_unix_seconds: now.wall_unix_seconds,
        })
    }

    fn build_verifier(
        &self,
        device_id: &str,
        activation: &ProvisionedActivation,
        effective_now_utc: &str,
    ) -> Result<OfflineVerifier, CoreError> {
        OfflineVerifier::new(VerificationConfig {
            product_id: self.config.product_id.clone(),
            current_client_version: self.config.current_client_version.clone(),
            effective_now_utc: effective_now_utc.to_owned(),
            device_id: device_id.to_owned(),
            binding_public_key: activation.binding_public_key.clone(),
            pinned_release_keys: self.config.pinned_release_keys.clone(),
        })
    }

    fn probe_capabilities(
        &self,
        record: &crate::ActivationRecordV1,
        activation: &ProvisionedActivation,
        identity_key: &license_core_platform::KeyHandle,
    ) -> Result<crate::ProbedSecurityCapabilities, CoreError> {
        let committed = record.committed.as_ref().ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                "capability probing requires a committed activation",
            )
        })?;
        let key_provider = self
            .keys
            .resolve_device_keys(&committed.resources.binding_key.provider_id)
            .map_err(CoreError::from_provider)?;
        let key_probe = BoundUniformDeviceKeyCapabilityProbe::new(
            key_provider.as_ref(),
            record.installation.installation_id(),
            &committed.resources.activation_id,
            identity_key,
            &activation.binding_key,
            &activation.state_signing_key,
        );
        // The slot factory owns the honest strength of its own resource. Key
        // protection never implies counter strength (§4.1).
        let counter_factory = self
            .counters
            .resolve_counters(&committed.resources.counter.provider_id)
            .map_err(CoreError::from_provider)?;
        let rollback_probe = SlotRollbackProbe {
            slot: &activation.counter,
            activation_id: &committed.resources.activation_id,
            rollback_protection: counter_factory.rollback_protection(),
        };
        CapabilityComposer::new(
            &key_probe,
            &rollback_probe,
            &NoAttestationProbe,
            &UnknownVirtualizationProbe,
        )
        .probe()
    }

    /// Greatest durable effective time this activation ever signed.
    fn durable_anchor(
        &self,
        bindings: &RecoveryBindings,
        license_id: &str,
    ) -> Result<DurableAnchor, CoreError> {
        use crate::storage::{state_active_path, state_pending_path};
        use license_protocol::{parse_signed, MAX_STATE_BYTES};

        let mut best: Option<(i64, String)> = None;
        for path in [
            state_active_path(license_id),
            state_pending_path(license_id),
        ] {
            let Some(bytes) = self
                .store
                .read_limited(&path, MAX_STATE_BYTES)
                .map_err(CoreError::from_store)?
            else {
                continue;
            };
            let Ok(parsed) = parse_signed::<StatePayload>(&bytes, MAX_STATE_BYTES) else {
                continue;
            };
            // Only a state this activation actually signed may move the anchor.
            if parsed.payload.state_key_id != bindings.state_key_id
                || parsed.payload.activation_id != bindings.activation_id
            {
                continue;
            }
            let Ok(seconds) = timestamp_to_unix_seconds(&parsed.payload.last_effective_time) else {
                continue;
            };
            if best.as_ref().is_none_or(|(current, _)| seconds > *current) {
                best = Some((seconds, parsed.payload.last_effective_time.clone()));
            }
        }
        let (_, anchor_utc) = best.ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::ArtifactStateMismatch,
                "no durable state carries an effective-time anchor",
            )
        })?;
        Ok(DurableAnchor { anchor_utc })
    }
}

struct DurableAnchor {
    anchor_utc: String,
}

struct CheckSession {
    confirmed: ConfirmedSet,
    capabilities: crate::ProbedSecurityCapabilities,
    verifier: OfflineVerifier,
    policy: crate::VerifiedPolicy,
    activation: ProvisionedActivation,
    state_signer: Arc<dyn license_core_platform::StateSigner>,
    bindings: RecoveryBindings,
    effective_now_utc: String,
    effective_time: EffectiveTimeDecision,
    boot_id: String,
    now_monotonic_millis: u64,
    now_wall_unix_seconds: i64,
}

struct ImportContext {
    verifier: OfflineVerifier,
    policy: crate::VerifiedPolicy,
    capabilities: SecurityCapabilities,
    confirmed: ConfirmedSet,
}

fn planned_installation_record(
    installation_id: &str,
    device_key_provider_id: &str,
) -> ActivationRecordV1 {
    ActivationRecordV1 {
        record_version: crate::ACTIVATION_RECORD_VERSION,
        installation: InstallationSlotV1::Planned {
            installation_id: installation_id.to_owned(),
            identity_key: KeyResourceRefV1 {
                provider_id: device_key_provider_id.to_owned(),
                alias: format!("license-core/{installation_id}/identity"),
            },
        },
        committed: None,
        staging: None,
        retired: None,
    }
}

/// Rebuilds the exact record an unfinished stage-one intent authorized.
fn first_installation_record(intent: &crate::ActivationIntentV1) -> ActivationRecordV1 {
    ActivationRecordV1 {
        record_version: crate::ACTIVATION_RECORD_VERSION,
        installation: InstallationSlotV1::Planned {
            installation_id: intent.installation_id.clone(),
            identity_key: intent.identity_key.clone(),
        },
        committed: None,
        staging: None,
        retired: None,
    }
}

/// Composes the capability snapshot bound to a staged activation's resources.
fn probe_activation_capabilities(
    key_provider: &dyn license_core_platform::DeviceKeyProvider,
    installation_id: &str,
    provisioned: &ProvisionedActivation,
    identity_key: &license_core_platform::KeyHandle,
    rollback_protection: RollbackProtection,
) -> Result<crate::ProbedSecurityCapabilities, CoreError> {
    let key_probe = BoundUniformDeviceKeyCapabilityProbe::new(
        key_provider,
        installation_id,
        &provisioned.resources.activation_id,
        identity_key,
        &provisioned.binding_key,
        &provisioned.state_signing_key,
    );
    let rollback_probe = SlotRollbackProbe {
        slot: &provisioned.counter,
        activation_id: &provisioned.resources.activation_id,
        rollback_protection,
    };
    CapabilityComposer::new(
        &key_probe,
        &rollback_probe,
        &NoAttestationProbe,
        &UnknownVirtualizationProbe,
    )
    .probe()
}

/// Reports the rollback capability of an already-open activation slot.
///
/// The slot's identity is re-read from the provider on every probe, so a
/// counter that was replaced under the controller cannot keep its capability.
struct SlotRollbackProbe<'a> {
    slot: &'a CounterSlot,
    activation_id: &'a str,
    rollback_protection: RollbackProtection,
}

impl CapabilityProbe<RollbackCapabilityObservation> for SlotRollbackProbe<'_> {
    fn probe(&self) -> Result<RollbackCapabilityObservation, ProviderError> {
        self.slot.confirm_identity()?;
        let _ = self.slot.read()?;
        Ok(
            RollbackCapabilityObservation::new(self.rollback_protection).bind_to_counter(
                self.activation_id,
                self.slot.handle(),
                self.slot.counter_id(),
            ),
        )
    }
}

/// Builds the durable marker for a first soft-anomaly observation.
fn anomaly_marker(
    condition: AnomalyCondition,
    session: &CheckSession,
) -> Result<Option<PendingAnomaly>, CoreError> {
    let first_observed_effective_time = session.effective_now_utc.clone();
    Ok(match condition {
        AnomalyCondition::ClockBackward => Some(PendingAnomaly::ClockBackward {
            first_observed_effective_time,
            observed_wall_time: unix_seconds_to_timestamp(session.now_wall_unix_seconds)
                .map_err(|error| CoreError::new(CoreErrorCode::TamperDetected, error.detail))?,
            expected_effective_time: unix_seconds_to_timestamp(
                session.effective_time.expected_effective_unix_seconds,
            )
            .map_err(|error| CoreError::new(CoreErrorCode::TamperDetected, error.detail))?,
        }),
        AnomalyCondition::CapabilityMismatch => Some(PendingAnomaly::Capability {
            first_observed_effective_time,
            evidence_sha256: capability_evidence_digest(session),
        }),
        AnomalyCondition::None | AnomalyCondition::TransientProviderFailure => None,
    })
}

/// Digest of the required/observed capability pair, per §4.4.6.
fn capability_evidence_digest(session: &CheckSession) -> String {
    let observed = session.capabilities.snapshot();
    crate::transaction::sha256_hex(
        format!(
            "license-core/capability-evidence/v1|{:?}|{:?}|{:?}|{:?}|{:?}",
            observed.key_protection,
            observed.rollback_protection,
            observed.attestation,
            observed.virtualization,
            observed.key_algorithm,
        )
        .as_bytes(),
    )
}

fn state_error_code(state: LicenseState) -> CoreErrorCode {
    match state {
        LicenseState::Expired => CoreErrorCode::Expired,
        LicenseState::Revoked => CoreErrorCode::Revoked,
        LicenseState::UpdateRequired => CoreErrorCode::UpdateRequired,
        LicenseState::LicenseReissueRequired => CoreErrorCode::LicenseReissueRequired,
        LicenseState::CapabilityWarning => CoreErrorCode::CapabilityMismatch,
        _ => CoreErrorCode::InvalidState,
    }
}

fn is_fail_closed(code: CoreErrorCode) -> bool {
    !matches!(
        code,
        CoreErrorCode::TemporarilyUnavailable | CoreErrorCode::WriterBusy
    )
}

fn lease_error_as_core(error: LeaseErrorCode) -> CoreError {
    let code = match error {
        LeaseErrorCode::Expired => CoreErrorCode::Expired,
        LeaseErrorCode::FailClosed
        | LeaseErrorCode::EpochExhausted
        | LeaseErrorCode::ProcessMismatch
        | LeaseErrorCode::StaleEpoch => CoreErrorCode::InvalidState,
        LeaseErrorCode::EntitlementMismatch => CoreErrorCode::CapabilityMismatch,
        LeaseErrorCode::InvalidExpiry => CoreErrorCode::TamperDetected,
    };
    CoreError::new(code, error.to_string())
}

fn effective_time_error_as_core(error: EffectiveTimeError) -> CoreError {
    match error {
        EffectiveTimeError::MonotonicAnomaly => CoreError::new(
            CoreErrorCode::TamperDetected,
            "monotonic clock moved backwards within one boot session",
        ),
        EffectiveTimeError::ClockSourceInvalid => CoreError::new(
            CoreErrorCode::TamperDetected,
            "clock arithmetic overflow or invalid source",
        ),
    }
}
