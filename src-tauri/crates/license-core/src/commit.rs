//! Typed authorization for activation-metadata commits.
//!
//! `activation.json` is the record that tells every later boot which resources
//! and artifacts are authoritative. Promoting it is therefore the moment where
//! a partially-provisioned activation would become permanent. This module makes
//! that impossible to do by accident:
//!
//! * a commit that changes the committed activation requires an
//!   [`ActivationCommitWitness`], which can only be produced by re-verifying the
//!   external counter generation *and* the exact durable state/license/policy
//!   bytes that the new generation refers to;
//! * a commit that clears a retired activation requires a [`RetirementReceipt`],
//!   which can only be produced from provider-verified release receipts.

use license_core_platform::{
    CounterReleaseReceipt, CounterSlot, DeviceKeyRegistry, KeyPurpose, KeyReleaseReceipt,
    RollbackCounterRegistry, StateSigner,
};
use license_protocol::{
    parse_signed, StatePayload, MAX_LICENSE_BYTES, MAX_POLICY_BYTES, MAX_STATE_BYTES,
};

use crate::activation::{ActivationRecordV1, CommittedActivationV1};
use crate::storage::{
    state_active_path, state_pending_path, DurableStore, LICENSE_ACTIVE, LICENSE_PENDING,
    POLICY_ACTIVE, POLICY_PENDING,
};
use crate::transaction::sha256_hex;
use crate::{encode_activation_record, CoreError, CoreErrorCode};

/// Proof that one exact activation record is backed by durable artifacts and a
/// matching external counter generation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActivationCommitWitness {
    record_sha256: String,
    activation_id: String,
    license_id: String,
    counter_id: String,
    counter_value: u64,
    state_sha256: String,
    license_sha256: String,
    policy_sha256: String,
}

impl ActivationCommitWitness {
    pub fn record_sha256(&self) -> &str {
        &self.record_sha256
    }

    pub fn activation_id(&self) -> &str {
        &self.activation_id
    }

    pub fn license_id(&self) -> &str {
        &self.license_id
    }

    pub fn counter_value(&self) -> u64 {
        self.counter_value
    }

    pub fn counter_id(&self) -> &str {
        &self.counter_id
    }

    pub fn state_sha256(&self) -> &str {
        &self.state_sha256
    }

    pub fn license_sha256(&self) -> &str {
        &self.license_sha256
    }

    pub fn policy_sha256(&self) -> &str {
        &self.policy_sha256
    }
}

/// A witness that proves a bootstrap (generation-zero) commit is backed by
/// durable artifacts whose flushes completed before the metadata rename.
///
/// This type can *only* be produced by [`witness_bootstrap_commit`], which
/// re-verifies the exact durable state, license, and policy bytes and the live
/// counter generation. It is the controller-private proof that artifact
/// preparation and flushes finished before the `activation.pending` rename, so
/// a partially-prepared bootstrap can never become authoritative.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BootstrapCommitWitness {
    inner: ActivationCommitWitness,
}

impl BootstrapCommitWitness {
    pub fn inner(&self) -> &ActivationCommitWitness {
        &self.inner
    }

    pub fn record_sha256(&self) -> &str {
        self.inner.record_sha256()
    }

    pub fn activation_id(&self) -> &str {
        self.inner.activation_id()
    }

    pub fn license_id(&self) -> &str {
        self.inner.license_id()
    }

    pub fn counter_value(&self) -> u64 {
        self.inner.counter_value()
    }

    pub fn counter_id(&self) -> &str {
        self.inner.counter_id()
    }

    pub fn state_sha256(&self) -> &str {
        self.inner.state_sha256()
    }

    pub fn license_sha256(&self) -> &str {
        self.inner.license_sha256()
    }

    pub fn policy_sha256(&self) -> &str {
        self.inner.policy_sha256()
    }
}

/// Inputs for [`witness_activation_commit`].
pub struct ActivationCommitEvidence<'a, S: DurableStore + ?Sized, K: StateSigner + ?Sized> {
    pub store: &'a S,
    /// The exact record that is about to become authoritative.
    pub record: &'a ActivationRecordV1,
    /// The live slot for the record's committed activation.
    pub counter: &'a CounterSlot,
    pub state_signer: &'a K,
    /// Tagged public key of the committed activation's State Signing Key.
    pub state_public_key: &'a [u8],
    pub device_id: &'a str,
    /// Generation the committed state must carry. Bootstrap and reactivation
    /// both commit generation `0`.
    pub expected_state_counter: u64,
}

/// Re-derives the cross-artifact witness for an activation commit.
///
/// Every check is performed against durable bytes and the live provider, never
/// against caller-supplied summaries.
pub fn witness_activation_commit<S: DurableStore + ?Sized, K: StateSigner + ?Sized>(
    evidence: ActivationCommitEvidence<'_, S, K>,
) -> Result<ActivationCommitWitness, CoreError> {
    let committed = evidence.record.committed.as_ref().ok_or_else(|| {
        CoreError::new(
            CoreErrorCode::InvalidState,
            "commit witness requires a committed activation",
        )
    })?;
    let resources = &committed.resources;

    if evidence.counter.provider_id() != resources.counter.provider_id
        || evidence.counter.counter_id() != resources.counter.counter_id
    {
        return Err(CoreError::new(
            CoreErrorCode::StateBindingMismatch,
            "counter slot does not match the committed activation locator",
        ));
    }
    evidence
        .counter
        .confirm_identity()
        .map_err(CoreError::from_provider)?;
    let counter_value = evidence.counter.read().map_err(CoreError::from_provider)?;
    if counter_value != evidence.expected_state_counter {
        return Err(CoreError::new(
            CoreErrorCode::CounterRollbackOrReset,
            format!(
                "counter generation {counter_value} differs from the committed generation {}",
                evidence.expected_state_counter
            ),
        ));
    }

    let state_bytes = read_first_present(
        evidence.store,
        &[
            state_pending_path(&committed.license_id),
            state_active_path(&committed.license_id),
        ],
        MAX_STATE_BYTES,
    )?
    .ok_or_else(|| {
        CoreError::new(
            CoreErrorCode::ArtifactStateMismatch,
            "committed activation has no durable state artifact",
        )
    })?;
    let parsed = parse_signed::<StatePayload>(&state_bytes, MAX_STATE_BYTES).map_err(|error| {
        CoreError::new(
            CoreErrorCode::TamperDetected,
            format!("committed state artifact is invalid: {}", error.detail),
        )
    })?;
    evidence
        .state_signer
        .verify_state(
            evidence.state_public_key,
            &parsed.canonical_payload,
            &parsed.signature,
        )
        .map_err(CoreError::from_provider)?;
    let state = parsed.payload;

    if state.state_counter != evidence.expected_state_counter {
        return Err(CoreError::new(
            CoreErrorCode::StateBindingMismatch,
            "committed state generation differs from the counter generation",
        ));
    }
    if state.activation_id != resources.activation_id
        || state.state_key_id != resources.state_key_id
        || state.counter_id != resources.counter.counter_id
        || state.license_id != committed.license_id
        || state.device_id != evidence.device_id
    {
        return Err(CoreError::new(
            CoreErrorCode::StateBindingMismatch,
            "committed state bindings differ from the activation record",
        ));
    }

    let license_sha256 = require_artifact(
        evidence.store,
        &[LICENSE_PENDING.to_string(), LICENSE_ACTIVE.to_string()],
        MAX_LICENSE_BYTES,
        &state.license_sha256,
        "license",
    )?;
    let policy_sha256 = require_artifact(
        evidence.store,
        &[POLICY_PENDING.to_string(), POLICY_ACTIVE.to_string()],
        MAX_POLICY_BYTES,
        &state.policy_sha256,
        "policy",
    )?;

    Ok(ActivationCommitWitness {
        record_sha256: sha256_hex(&encode_activation_record(evidence.record)?),
        activation_id: resources.activation_id.clone(),
        license_id: committed.license_id.clone(),
        counter_id: resources.counter.counter_id.clone(),
        counter_value,
        state_sha256: sha256_hex(&state_bytes),
        license_sha256,
        policy_sha256,
    })
}

/// Inputs for [`witness_bootstrap_commit`].
pub struct BootstrapCommitEvidence<'a, S: DurableStore + ?Sized, K: StateSigner + ?Sized> {
    pub store: &'a S,
    /// The exact record that is about to become authoritative.
    pub record: &'a ActivationRecordV1,
    /// The live slot for the record's committed activation.
    pub counter: &'a CounterSlot,
    pub state_signer: &'a K,
    /// Tagged public key of the committed activation's State Signing Key.
    pub state_public_key: &'a [u8],
    pub device_id: &'a str,
}

/// Re-derives the cross-artifact witness for a bootstrap (generation-zero)
/// commit.
///
/// Unlike [`witness_activation_commit`], this function additionally enforces
/// that the committed generation is `0` — the defining property of a bootstrap
/// commit. The returned [`BootstrapCommitWitness`] can only be produced here,
/// making it a controller-private proof that artifact preparation and flushes
/// finished before the metadata rename.
pub fn witness_bootstrap_commit<S: DurableStore + ?Sized, K: StateSigner + ?Sized>(
    evidence: BootstrapCommitEvidence<'_, S, K>,
) -> Result<BootstrapCommitWitness, CoreError> {
    let committed = evidence.record.committed.as_ref().ok_or_else(|| {
        CoreError::new(
            CoreErrorCode::InvalidState,
            "bootstrap witness requires a committed activation",
        )
    })?;
    let resources = &committed.resources;

    if evidence.counter.provider_id() != resources.counter.provider_id
        || evidence.counter.counter_id() != resources.counter.counter_id
    {
        return Err(CoreError::new(
            CoreErrorCode::StateBindingMismatch,
            "counter slot does not match the committed activation locator",
        ));
    }
    evidence
        .counter
        .confirm_identity()
        .map_err(CoreError::from_provider)?;
    let counter_value = evidence.counter.read().map_err(CoreError::from_provider)?;
    if counter_value != 0 {
        return Err(CoreError::new(
            CoreErrorCode::CounterRollbackOrReset,
            format!("bootstrap commit requires generation 0, found generation {counter_value}"),
        ));
    }

    let state_bytes = read_first_present(
        evidence.store,
        &[
            state_pending_path(&committed.license_id),
            state_active_path(&committed.license_id),
        ],
        MAX_STATE_BYTES,
    )?
    .ok_or_else(|| {
        CoreError::new(
            CoreErrorCode::ArtifactStateMismatch,
            "bootstrap activation has no durable state artifact",
        )
    })?;
    let parsed = parse_signed::<StatePayload>(&state_bytes, MAX_STATE_BYTES).map_err(|error| {
        CoreError::new(
            CoreErrorCode::TamperDetected,
            format!("bootstrap state artifact is invalid: {}", error.detail),
        )
    })?;
    evidence
        .state_signer
        .verify_state(
            evidence.state_public_key,
            &parsed.canonical_payload,
            &parsed.signature,
        )
        .map_err(CoreError::from_provider)?;
    let state = parsed.payload;

    if state.state_counter != 0 {
        return Err(CoreError::new(
            CoreErrorCode::StateBindingMismatch,
            format!(
                "bootstrap state must carry generation 0, found generation {}",
                state.state_counter
            ),
        ));
    }
    if state.activation_id != resources.activation_id
        || state.state_key_id != resources.state_key_id
        || state.counter_id != resources.counter.counter_id
        || state.license_id != committed.license_id
        || state.device_id != evidence.device_id
    {
        return Err(CoreError::new(
            CoreErrorCode::StateBindingMismatch,
            "bootstrap state bindings differ from the activation record",
        ));
    }

    let license_sha256 = require_artifact(
        evidence.store,
        &[LICENSE_PENDING.to_string(), LICENSE_ACTIVE.to_string()],
        MAX_LICENSE_BYTES,
        &state.license_sha256,
        "license",
    )?;
    let policy_sha256 = require_artifact(
        evidence.store,
        &[POLICY_PENDING.to_string(), POLICY_ACTIVE.to_string()],
        MAX_POLICY_BYTES,
        &state.policy_sha256,
        "policy",
    )?;

    Ok(BootstrapCommitWitness {
        inner: ActivationCommitWitness {
            record_sha256: sha256_hex(&encode_activation_record(evidence.record)?),
            activation_id: resources.activation_id.clone(),
            license_id: committed.license_id.clone(),
            counter_id: resources.counter.counter_id.clone(),
            counter_value,
            state_sha256: sha256_hex(&state_bytes),
            license_sha256,
            policy_sha256,
        },
    })
}

/// Provider-verified proof that every retired activation resource is gone.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RetirementReceipt {
    activation_id: String,
    counter: CounterReleaseReceipt,
    binding_key: KeyReleaseReceipt,
    state_signing_key: KeyReleaseReceipt,
}

impl RetirementReceipt {
    pub fn activation_id(&self) -> &str {
        &self.activation_id
    }

    pub fn counter(&self) -> &CounterReleaseReceipt {
        &self.counter
    }

    pub fn binding_key(&self) -> &KeyReleaseReceipt {
        &self.binding_key
    }

    pub fn state_signing_key(&self) -> &KeyReleaseReceipt {
        &self.state_signing_key
    }

    fn covers(&self, retired: &CommittedActivationV1) -> bool {
        let resources = &retired.resources;
        self.activation_id == resources.activation_id
            && self.counter.provider_id() == resources.counter.provider_id
            && self.counter.activation_id() == resources.activation_id
            && self.counter.counter_id() == resources.counter.counter_id
            && self.binding_key.provider_id() == resources.binding_key.provider_id
            && self.binding_key.scope_id() == resources.activation_id
            && self.binding_key.purpose() == KeyPurpose::LicenseBinding
            && self.state_signing_key.provider_id() == resources.state_signing_key.provider_id
            && self.state_signing_key.scope_id() == resources.activation_id
            && self.state_signing_key.purpose() == KeyPurpose::StateSigning
    }
}

/// Releases every resource named by the record's retired activation.
///
/// Resumable: an already-absent resource still yields a valid receipt, so a
/// crash between release and metadata commit is recoverable by repeating the
/// call. The Device Identity Key is installation-scoped and is deliberately
/// never released here.
pub fn release_retired_activation(
    record: &ActivationRecordV1,
    keys: &dyn DeviceKeyRegistry,
    counters: &dyn RollbackCounterRegistry,
) -> Result<RetirementReceipt, CoreError> {
    let retired = record.retired.as_ref().ok_or_else(|| {
        CoreError::new(
            CoreErrorCode::InvalidState,
            "activation record has no retired activation to release",
        )
    })?;
    let resources = &retired.resources;
    if record
        .committed
        .as_ref()
        .is_some_and(|committed| committed.resources.activation_id == resources.activation_id)
    {
        return Err(CoreError::new(
            CoreErrorCode::InvalidState,
            "retired and committed activations must be distinct resources",
        ));
    }

    let counter_factory = counters
        .resolve_counters(&resources.counter.provider_id)
        .map_err(CoreError::from_provider)?;
    let counter = counter_factory
        .release_slot(&resources.activation_id, &resources.counter.counter_id)
        .map_err(CoreError::from_provider)?;

    let binding_provider = keys
        .resolve_device_keys(&resources.binding_key.provider_id)
        .map_err(CoreError::from_provider)?;
    let binding_key = license_core_platform::release_device_key(
        binding_provider.as_ref(),
        &resources.binding_key.provider_id,
        &resources.activation_id,
        KeyPurpose::LicenseBinding,
    )
    .map_err(CoreError::from_provider)?;

    let state_provider = keys
        .resolve_device_keys(&resources.state_signing_key.provider_id)
        .map_err(CoreError::from_provider)?;
    let state_signing_key = license_core_platform::release_device_key(
        state_provider.as_ref(),
        &resources.state_signing_key.provider_id,
        &resources.activation_id,
        KeyPurpose::StateSigning,
    )
    .map_err(CoreError::from_provider)?;

    Ok(RetirementReceipt {
        activation_id: resources.activation_id.clone(),
        counter,
        binding_key,
        state_signing_key,
    })
}

/// What a caller is allowed to make authoritative.
///
/// The journal compares this against the actual difference between the active
/// and expected records and rejects any unproven change.
#[derive(Debug, Default, Clone, Copy)]
pub struct ActivationCommitAuthorization<'a> {
    generation: Option<&'a ActivationCommitWitness>,
    bootstrap: Option<&'a BootstrapCommitWitness>,
    retirement: Option<&'a RetirementReceipt>,
}

impl<'a> ActivationCommitAuthorization<'a> {
    /// Only planning, installation-readiness or staging metadata changes.
    pub fn metadata_only() -> Self {
        Self::default()
    }

    /// Authorizes a new committed activation generation.
    pub fn generation(witness: &'a ActivationCommitWitness) -> Self {
        Self {
            generation: Some(witness),
            bootstrap: None,
            retirement: None,
        }
    }

    /// Authorizes a bootstrap (generation-zero) commit.
    ///
    /// The bootstrap witness proves that artifact preparation and flushes
    /// finished before the metadata rename, and that the committed generation
    /// is exactly `0`. This is the only way to authorize a first-installation
    /// commit.
    pub fn bootstrap(witness: &'a BootstrapCommitWitness) -> Self {
        Self {
            generation: None,
            bootstrap: Some(witness),
            retirement: None,
        }
    }

    /// Authorizes clearing the retired activation slot.
    pub fn retirement(receipt: &'a RetirementReceipt) -> Self {
        Self {
            generation: None,
            bootstrap: None,
            retirement: Some(receipt),
        }
    }

    pub fn with_generation(mut self, witness: &'a ActivationCommitWitness) -> Self {
        self.generation = Some(witness);
        self
    }

    pub fn with_bootstrap(mut self, witness: &'a BootstrapCommitWitness) -> Self {
        self.bootstrap = Some(witness);
        self
    }

    pub fn with_retirement(mut self, receipt: &'a RetirementReceipt) -> Self {
        self.retirement = Some(receipt);
        self
    }

    pub(crate) fn authorize(
        &self,
        active: Option<&ActivationRecordV1>,
        expected: &ActivationRecordV1,
        expected_bytes: &[u8],
    ) -> Result<(), CoreError> {
        let active_committed = active.and_then(|record| record.committed.as_ref());
        if expected.committed.as_ref() != active_committed {
            // A bootstrap commit establishes the very first committed
            // activation: either there is no active record, or the active record
            // has no committed activation yet (only a staged one). Its witness
            // proves generation-zero artifacts are durable and flushed.
            if active_committed.is_none() {
                let bootstrap = self.bootstrap.ok_or_else(|| {
                    CoreError::new(
                        CoreErrorCode::InvalidState,
                        "a bootstrap commit requires a bootstrap witness",
                    )
                })?;
                if bootstrap.record_sha256() != sha256_hex(expected_bytes) {
                    return Err(CoreError::new(
                        CoreErrorCode::StateBindingMismatch,
                        "bootstrap witness was produced for different activation record bytes",
                    ));
                }
                return Ok(());
            }
            let witness = self.generation.ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::InvalidState,
                    "changing the committed activation requires a commit witness",
                )
            })?;
            if witness.record_sha256 != sha256_hex(expected_bytes) {
                return Err(CoreError::new(
                    CoreErrorCode::StateBindingMismatch,
                    "commit witness was produced for different activation record bytes",
                ));
            }
        }

        let active_retired = active.and_then(|record| record.retired.as_ref());
        if expected.retired.as_ref() != active_retired {
            match (active_retired, expected.retired.as_ref()) {
                // Dropping the slot needs proof the resources are really gone.
                (Some(retired), None) => {
                    let receipt = self.retirement.ok_or_else(|| {
                        CoreError::new(
                            CoreErrorCode::InvalidState,
                            "clearing a retired activation requires provider release receipts",
                        )
                    })?;
                    if !receipt.covers(retired) {
                        return Err(CoreError::new(
                            CoreErrorCode::StateBindingMismatch,
                            "retirement receipts do not cover the retired activation resources",
                        ));
                    }
                }
                // A slot may only start retiring the activation it replaces, so
                // cleanup can never be aimed at an unrelated resource.
                (None, Some(newly_retired)) => {
                    if active_committed != Some(newly_retired) {
                        return Err(CoreError::new(
                            CoreErrorCode::StateBindingMismatch,
                            "only the replaced committed activation may become retired",
                        ));
                    }
                }
                _ => {
                    return Err(CoreError::new(
                        CoreErrorCode::StateBindingMismatch,
                        "a retired activation cannot be replaced by a different one",
                    ));
                }
            }
        }
        Ok(())
    }
}

fn read_first_present<S: DurableStore + ?Sized>(
    store: &S,
    paths: &[String],
    limit: usize,
) -> Result<Option<Vec<u8>>, CoreError> {
    for path in paths {
        if let Some(bytes) = store
            .read_limited(path, limit)
            .map_err(CoreError::from_store)?
        {
            return Ok(Some(bytes));
        }
    }
    Ok(None)
}

fn require_artifact<S: DurableStore + ?Sized>(
    store: &S,
    paths: &[String],
    limit: usize,
    expected_sha256: &str,
    label: &str,
) -> Result<String, CoreError> {
    for path in paths {
        let Some(bytes) = store
            .read_limited(path, limit)
            .map_err(CoreError::from_store)?
        else {
            continue;
        };
        if sha256_hex(&bytes) == expected_sha256 {
            return Ok(expected_sha256.to_owned());
        }
    }
    Err(CoreError::new(
        CoreErrorCode::ArtifactStateMismatch,
        format!("no durable {label} artifact matches the committed state digest"),
    ))
}
