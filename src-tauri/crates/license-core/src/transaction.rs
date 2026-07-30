use std::collections::BTreeSet;

use license_core_platform::{
    CounterHandle, KeyHandle, ProviderError, RollbackCounterProvider, StateSigner,
};
use license_protocol::{
    assemble_signed, canonicalize, parse_signed, LicensePayload, PolicyPayload, StatePayload,
    MAX_LICENSE_BYTES, MAX_POLICY_BYTES, MAX_STATE_BYTES,
};
use sha2::{Digest, Sha256};

use crate::activation::ActivationWriter;
use crate::error::{CoreError, CoreErrorCode};
use crate::storage::{
    state_active_path, state_pending_path, DurableStore, LICENSE_ACTIVE, LICENSE_PENDING,
    POLICY_ACTIVE, POLICY_PENDING,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifiedPolicy {
    pub policy_sequence: u64,
    pub payload: Option<PolicyPayload>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifiedLicense {
    pub license_id: String,
    pub license_revision: u64,
    pub license_epoch: u32,
    pub payload: Option<LicensePayload>,
}

pub trait ArtifactVerifier: Send + Sync {
    fn verify_policy(&self, bytes: &[u8]) -> Result<VerifiedPolicy, CoreError>;

    fn verify_license(
        &self,
        bytes: &[u8],
        policy: &VerifiedPolicy,
    ) -> Result<VerifiedLicense, CoreError>;
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecoveryBindings {
    pub activation_id: String,
    pub device_id: String,
    pub state_key_id: String,
    pub license_id: String,
    pub counter_id: String,
    pub state_public_key: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfirmedSet {
    pub state: StatePayload,
    pub state_bytes: Vec<u8>,
    pub license_bytes: Vec<u8>,
    pub policy_bytes: Vec<u8>,
    pub counter_value: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CheckpointPlan {
    pub next_state: StatePayload,
    pub license_bytes: Option<Vec<u8>>,
    pub policy_bytes: Option<Vec<u8>>,
}

pub trait CheckpointHook {
    fn after_increment_command(&self) -> Result<(), CoreError> {
        Ok(())
    }
}

#[derive(Debug, Default)]
pub struct NoopCheckpointHook;

impl CheckpointHook for NoopCheckpointHook {}

/// Providers are held by reference and may be trait objects: a controller
/// resolves them from registries, so their concrete types are not known at the
/// checkpoint call site.
pub struct CheckpointEngine<'a, S, R, V, K = R>
where
    S: DurableStore + ?Sized,
    R: RollbackCounterProvider + ?Sized,
    K: StateSigner + ?Sized,
    V: ArtifactVerifier + ?Sized,
{
    store: &'a S,
    counter_provider: &'a R,
    state_signer: &'a K,
    verifier: &'a V,
    counter: &'a CounterHandle,
    state_signing_key: &'a KeyHandle,
    bindings: &'a RecoveryBindings,
}

impl<'a, S, R, V, K> CheckpointEngine<'a, S, R, V, K>
where
    S: DurableStore + ?Sized,
    R: RollbackCounterProvider + ?Sized,
    K: StateSigner + ?Sized,
    V: ArtifactVerifier + ?Sized,
{
    pub fn new_with_providers(
        store: &'a S,
        counter_provider: &'a R,
        state_signer: &'a K,
        verifier: &'a V,
        counter: &'a CounterHandle,
        state_signing_key: &'a KeyHandle,
        bindings: &'a RecoveryBindings,
    ) -> Self {
        Self {
            store,
            counter_provider,
            state_signer,
            verifier,
            counter,
            state_signing_key,
            bindings,
        }
    }

    pub fn recover(&self) -> Result<ConfirmedSet, CoreError> {
        let _guard = self
            .store
            .try_writer_lock()
            .map_err(CoreError::from_store)?;
        self.recover_unlocked()
    }

    /// Recovers artifacts while an activation transaction already owns the
    /// same store's exclusive writer lock.
    pub fn recover_with_activation_writer(
        &self,
        writer: &ActivationWriter<'_, S>,
    ) -> Result<ConfirmedSet, CoreError> {
        if !writer.owns_store(self.store) {
            return Err(CoreError::new(
                CoreErrorCode::InvalidState,
                "activation writer belongs to a different durable store",
            ));
        }
        self.recover_unlocked()
    }

    pub fn checkpoint(&self, plan: CheckpointPlan) -> Result<ConfirmedSet, CoreError> {
        self.checkpoint_with_hook(plan, &NoopCheckpointHook)
    }

    pub fn checkpoint_with_hook<H: CheckpointHook>(
        &self,
        plan: CheckpointPlan,
        hook: &H,
    ) -> Result<ConfirmedSet, CoreError> {
        let _guard = self
            .store
            .try_writer_lock()
            .map_err(CoreError::from_store)?;
        let confirmed = self.recover_unlocked()?;
        let current = confirmed.counter_value;
        if current == u64::MAX {
            return Err(CoreError::new(
                CoreErrorCode::CounterExhausted,
                "rollback counter is exhausted",
            ));
        }
        let next = current + 1;

        let policy_bytes = plan
            .policy_bytes
            .as_deref()
            .unwrap_or(&confirmed.policy_bytes);
        let policy = self.verifier.verify_policy(policy_bytes)?;
        let license_bytes = plan
            .license_bytes
            .as_deref()
            .unwrap_or(&confirmed.license_bytes);
        let license = self.verifier.verify_license(license_bytes, &policy)?;
        if license.license_id != self.bindings.license_id {
            return Err(CoreError::new(
                CoreErrorCode::StateBindingMismatch,
                "verified license ID does not match the activation context",
            ));
        }

        let mut next_state = plan.next_state;
        self.enforce_static_bindings(&next_state)?;
        next_state.state_counter = next;
        next_state.policy_sequence = policy.policy_sequence;
        next_state.policy_sha256 = sha256_hex(policy_bytes);
        next_state.license_id = license.license_id;
        next_state.license_revision = license.license_revision;
        next_state.license_epoch = license.license_epoch;
        next_state.license_sha256 = sha256_hex(license_bytes);
        self.enforce_static_bindings(&next_state)?;

        if plan.policy_bytes.is_some() {
            self.write_pending(POLICY_PENDING, policy_bytes)?;
        }
        if plan.license_bytes.is_some() {
            self.write_pending(LICENSE_PENDING, license_bytes)?;
        }

        let canonical_state = canonicalize(&next_state).map_err(|error| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                format!("state canonicalization failed: {error}"),
            )
        })?;
        let signature = self
            .state_signer
            .sign_state(self.state_signing_key, &canonical_state)
            .map_err(CoreError::from_provider)?;
        self.state_signer
            .verify_state(
                &self.bindings.state_public_key,
                &canonical_state,
                &signature,
            )
            .map_err(CoreError::from_provider)?;
        let state_bytes = assemble_signed(&next_state, &signature).map_err(|error| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                format!("state assembly failed: {error}"),
            )
        })?;
        let state_pending = state_pending_path(&self.bindings.license_id);
        self.write_pending(&state_pending, &state_bytes)?;
        self.store
            .fsync_directory()
            .map_err(CoreError::from_store)?;

        let before = self
            .counter_provider
            .read(self.counter)
            .map_err(CoreError::from_provider)?;
        if before != current {
            self.remove_own_pending()?;
            let code = if before < current {
                CoreErrorCode::CounterRollbackOrReset
            } else {
                CoreErrorCode::CounterAdvancedUnexpectedly
            };
            return Err(CoreError::new(
                code,
                format!("pre-increment counter {before} differs from confirmed {current}"),
            ));
        }

        let increment_result = self.counter_provider.increment_once(self.counter);
        hook.after_increment_command()?;
        let after = match self.counter_provider.read(self.counter) {
            Ok(value) => value,
            Err(error) => {
                return Err(CoreError::new(
                    CoreErrorCode::TemporarilyUnavailable,
                    format!("increment outcome unknown; pending preserved: {error}"),
                ));
            }
        };

        if after == next {
            self.promote_checkpoint(
                plan.policy_bytes.is_some(),
                plan.license_bytes.is_some(),
                &state_pending,
            )?;
            return self.recover_unlocked();
        }
        if after == current {
            self.remove_own_pending()?;
            return match increment_result {
                Err(error) => Err(CoreError::from_provider(error)),
                Ok(()) => Err(CoreError::new(
                    CoreErrorCode::CounterRollbackOrReset,
                    "increment reported success but counter did not advance",
                )),
            };
        }

        self.remove_own_pending()?;
        let code = if after < current {
            CoreErrorCode::CounterRollbackOrReset
        } else {
            CoreErrorCode::CounterAdvancedUnexpectedly
        };
        Err(CoreError::new(
            code,
            format!("post-increment counter {after} outside [{current}, {next}]"),
        ))
    }

    fn recover_unlocked(&self) -> Result<ConfirmedSet, CoreError> {
        let counter_id = self
            .counter_provider
            .counter_id(self.counter)
            .map_err(CoreError::from_provider)?;
        if counter_id != self.bindings.counter_id {
            return Err(CoreError::new(
                CoreErrorCode::CounterRollbackOrReset,
                "counter_id differs from activation binding",
            ));
        }
        let counter_value = self
            .counter_provider
            .read(self.counter)
            .map_err(CoreError::from_provider)?;

        let state_active = state_active_path(&self.bindings.license_id);
        let state_pending = state_pending_path(&self.bindings.license_id);
        let state_candidates =
            self.read_unique_candidates(&state_active, &state_pending, MAX_STATE_BYTES)?;
        let policy_candidates =
            self.read_unique_candidates(POLICY_ACTIVE, POLICY_PENDING, MAX_POLICY_BYTES)?;
        let license_candidates =
            self.read_unique_candidates(LICENSE_ACTIVE, LICENSE_PENDING, MAX_LICENSE_BYTES)?;

        let mut valid_states = Vec::new();
        let mut saw_binding_mismatch_at_counter = false;
        for candidate in state_candidates {
            let parsed = match parse_signed::<StatePayload>(&candidate.bytes, MAX_STATE_BYTES) {
                Ok(value) => value,
                Err(_) => continue,
            };
            match self.state_signer.verify_state(
                &self.bindings.state_public_key,
                &parsed.canonical_payload,
                &parsed.signature,
            ) {
                Ok(()) => {}
                Err(error) if error.is_transient() => {
                    return Err(CoreError::from_provider(error));
                }
                Err(_) => continue,
            }
            if parsed.payload.state_counter == counter_value
                && self.enforce_static_bindings(&parsed.payload).is_err()
            {
                saw_binding_mismatch_at_counter = true;
            }
            valid_states.push((candidate, parsed.payload));
        }

        let mut confirmed = Vec::new();
        for (state_candidate, state) in &valid_states {
            if state.state_counter != counter_value || self.enforce_static_bindings(state).is_err()
            {
                continue;
            }
            for policy_candidate in policy_candidates
                .iter()
                .filter(|candidate| sha256_hex(&candidate.bytes) == state.policy_sha256)
            {
                let policy = match self.verifier.verify_policy(&policy_candidate.bytes) {
                    Ok(value) if value.policy_sequence == state.policy_sequence => value,
                    _ => continue,
                };
                for license_candidate in license_candidates
                    .iter()
                    .filter(|candidate| sha256_hex(&candidate.bytes) == state.license_sha256)
                {
                    let valid_license = self
                        .verifier
                        .verify_license(&license_candidate.bytes, &policy)
                        .is_ok_and(|license| {
                            license.license_id == state.license_id
                                && license.license_revision == state.license_revision
                                && license.license_epoch == state.license_epoch
                        });
                    if valid_license {
                        confirmed.push(CandidateSet {
                            state: state.clone(),
                            state_candidate: state_candidate.clone(),
                            policy_candidate: policy_candidate.clone(),
                            license_candidate: license_candidate.clone(),
                        });
                    }
                }
            }
        }

        deduplicate_confirmed(&mut confirmed);
        match confirmed.len() {
            1 => self.promote_recovered(confirmed.remove(0), counter_value),
            count if count > 1 => Err(CoreError::new(
                CoreErrorCode::AmbiguousConfirmedState,
                "multiple byte-distinct confirmed state/artifact sets",
            )),
            _ => self.classify_no_confirmed(
                &valid_states,
                counter_value,
                saw_binding_mismatch_at_counter,
            ),
        }
    }

    fn classify_no_confirmed(
        &self,
        valid_states: &[(ByteCandidate, StatePayload)],
        counter_value: u64,
        saw_binding_mismatch_at_counter: bool,
    ) -> Result<ConfirmedSet, CoreError> {
        if saw_binding_mismatch_at_counter {
            return Err(CoreError::new(
                CoreErrorCode::StateBindingMismatch,
                "state generation matches counter but static bindings differ",
            ));
        }
        if !valid_states.is_empty()
            && valid_states
                .iter()
                .all(|(_, state)| state.state_counter < counter_value)
        {
            return Err(CoreError::new(
                CoreErrorCode::StateRollbackDetected,
                "every valid state generation is older than the counter",
            ));
        }
        if valid_states
            .iter()
            .any(|(_, state)| state.state_counter > counter_value)
        {
            return Err(CoreError::new(
                CoreErrorCode::CounterRollbackOrReset,
                "a valid state generation is newer than the counter",
            ));
        }
        if valid_states
            .iter()
            .any(|(_, state)| state.state_counter == counter_value)
        {
            return Err(CoreError::new(
                CoreErrorCode::ArtifactStateMismatch,
                "exact policy/license bytes for confirmed state are absent or invalid",
            ));
        }
        Err(CoreError::new(
            CoreErrorCode::TamperDetected,
            "no valid signed state candidate",
        ))
    }

    fn promote_recovered(
        &self,
        selected: CandidateSet,
        counter_value: u64,
    ) -> Result<ConfirmedSet, CoreError> {
        let state_active = state_active_path(&self.bindings.license_id);
        let state_pending = state_pending_path(&self.bindings.license_id);
        promote_if_pending_only(
            self.store,
            &selected.policy_candidate,
            POLICY_PENDING,
            POLICY_ACTIVE,
        )?;
        promote_if_pending_only(
            self.store,
            &selected.license_candidate,
            LICENSE_PENDING,
            LICENSE_ACTIVE,
        )?;
        promote_if_pending_only(
            self.store,
            &selected.state_candidate,
            &state_pending,
            &state_active,
        )?;
        self.store
            .fsync_directory()
            .map_err(CoreError::from_store)?;

        self.remove_stale_pending(&selected)?;
        self.store
            .fsync_directory()
            .map_err(CoreError::from_store)?;

        Ok(ConfirmedSet {
            state: selected.state,
            state_bytes: selected.state_candidate.bytes,
            license_bytes: selected.license_candidate.bytes,
            policy_bytes: selected.policy_candidate.bytes,
            counter_value,
        })
    }

    fn read_unique_candidates(
        &self,
        active_path: &str,
        pending_path: &str,
        limit: usize,
    ) -> Result<Vec<ByteCandidate>, CoreError> {
        let active = self
            .store
            .read_limited(active_path, limit)
            .map_err(CoreError::from_store)?;
        let pending = self
            .store
            .read_limited(pending_path, limit)
            .map_err(CoreError::from_store)?;
        let mut candidates: Vec<ByteCandidate> = Vec::new();
        for (bytes, source) in [(active, Source::Active), (pending, Source::Pending)] {
            let Some(bytes) = bytes else {
                continue;
            };
            if let Some(existing) = candidates.iter_mut().find(|item| item.bytes == bytes) {
                existing.sources.insert(source);
            } else {
                candidates.push(ByteCandidate {
                    bytes,
                    sources: BTreeSet::from([source]),
                });
            }
        }
        Ok(candidates)
    }

    fn write_pending(&self, path: &str, bytes: &[u8]) -> Result<(), CoreError> {
        self.store.create_new(path).map_err(CoreError::from_store)?;
        self.store
            .write_all(path, bytes)
            .map_err(CoreError::from_store)?;
        self.store.fsync_file(path).map_err(CoreError::from_store)
    }

    fn promote_checkpoint(
        &self,
        policy_changed: bool,
        license_changed: bool,
        state_pending: &str,
    ) -> Result<(), CoreError> {
        if policy_changed {
            self.store
                .rename_replace(POLICY_PENDING, POLICY_ACTIVE)
                .map_err(CoreError::from_store)?;
        }
        if license_changed {
            self.store
                .rename_replace(LICENSE_PENDING, LICENSE_ACTIVE)
                .map_err(CoreError::from_store)?;
        }
        self.store
            .rename_replace(state_pending, &state_active_path(&self.bindings.license_id))
            .map_err(CoreError::from_store)?;
        self.store.fsync_directory().map_err(CoreError::from_store)
    }

    fn remove_own_pending(&self) -> Result<(), CoreError> {
        self.store
            .remove_if_exists(POLICY_PENDING)
            .map_err(CoreError::from_store)?;
        self.store
            .remove_if_exists(LICENSE_PENDING)
            .map_err(CoreError::from_store)?;
        self.store
            .remove_if_exists(&state_pending_path(&self.bindings.license_id))
            .map_err(CoreError::from_store)?;
        self.store.fsync_directory().map_err(CoreError::from_store)
    }

    fn remove_stale_pending(&self, selected: &CandidateSet) -> Result<(), CoreError> {
        if !selected.policy_candidate.sources.contains(&Source::Pending)
            || selected.policy_candidate.sources.contains(&Source::Active)
        {
            self.store
                .remove_if_exists(POLICY_PENDING)
                .map_err(CoreError::from_store)?;
        }
        if !selected
            .license_candidate
            .sources
            .contains(&Source::Pending)
            || selected.license_candidate.sources.contains(&Source::Active)
        {
            self.store
                .remove_if_exists(LICENSE_PENDING)
                .map_err(CoreError::from_store)?;
        }
        if !selected.state_candidate.sources.contains(&Source::Pending)
            || selected.state_candidate.sources.contains(&Source::Active)
        {
            self.store
                .remove_if_exists(&state_pending_path(&self.bindings.license_id))
                .map_err(CoreError::from_store)?;
        }
        Ok(())
    }

    fn enforce_static_bindings(&self, state: &StatePayload) -> Result<(), CoreError> {
        if state.activation_id != self.bindings.activation_id
            || state.device_id != self.bindings.device_id
            || state.state_key_id != self.bindings.state_key_id
            || state.license_id != self.bindings.license_id
            || state.counter_id != self.bindings.counter_id
        {
            return Err(CoreError::new(
                CoreErrorCode::StateBindingMismatch,
                "state static bindings do not match the activation context",
            ));
        }
        Ok(())
    }
}

impl<'a, S, P, V> CheckpointEngine<'a, S, P, V, P>
where
    S: DurableStore + ?Sized,
    P: RollbackCounterProvider + StateSigner + ?Sized,
    V: ArtifactVerifier + ?Sized,
{
    /// Convenience constructor for providers that intentionally implement both
    /// rollback-counter and state-signing capabilities.
    pub fn new(
        store: &'a S,
        provider: &'a P,
        verifier: &'a V,
        counter: &'a CounterHandle,
        state_signing_key: &'a KeyHandle,
        bindings: &'a RecoveryBindings,
    ) -> Self {
        Self::new_with_providers(
            store,
            provider,
            provider,
            verifier,
            counter,
            state_signing_key,
            bindings,
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Source {
    Active,
    Pending,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ByteCandidate {
    bytes: Vec<u8>,
    sources: BTreeSet<Source>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct CandidateSet {
    state: StatePayload,
    state_candidate: ByteCandidate,
    license_candidate: ByteCandidate,
    policy_candidate: ByteCandidate,
}

fn deduplicate_confirmed(sets: &mut Vec<CandidateSet>) {
    let mut unique = Vec::new();
    for set in sets.drain(..) {
        if !unique.iter().any(|existing: &CandidateSet| {
            existing.state_candidate.bytes == set.state_candidate.bytes
                && existing.license_candidate.bytes == set.license_candidate.bytes
                && existing.policy_candidate.bytes == set.policy_candidate.bytes
        }) {
            unique.push(set);
        }
    }
    *sets = unique;
}

fn promote_if_pending_only<S: DurableStore + ?Sized>(
    store: &S,
    candidate: &ByteCandidate,
    pending_path: &str,
    active_path: &str,
) -> Result<(), CoreError> {
    if candidate.sources.contains(&Source::Pending) && !candidate.sources.contains(&Source::Active)
    {
        store
            .rename_replace(pending_path, active_path)
            .map_err(CoreError::from_store)?;
    }
    Ok(())
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut output = String::with_capacity(64);
    const HEX: &[u8; 16] = b"0123456789abcdef";
    for byte in digest {
        output.push(char::from(HEX[usize::from(byte >> 4)]));
        output.push(char::from(HEX[usize::from(byte & 0x0f)]));
    }
    output
}

impl From<ProviderError> for CoreError {
    fn from(error: ProviderError) -> Self {
        Self::from_provider(error)
    }
}
