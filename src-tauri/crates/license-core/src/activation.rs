use std::collections::BTreeSet;

use license_protocol::{
    canonicalize, parse_document, validate_hex, validate_uuid_v4, ProtocolError, ProtocolErrorCode,
    Validate, MAX_LICENSE_BYTES,
};
use serde::{Deserialize, Serialize};

use crate::commit::{ActivationCommitAuthorization, RetirementReceipt};
use crate::storage::{
    DurableStore, WriterGuard, ACTIVATION_ACTIVE, ACTIVATION_INTENT, ACTIVATION_PENDING,
    ACTIVATION_PENDING_SENTINEL, LICENSE_ACTIVE, LICENSE_PENDING,
};
use crate::transaction::sha256_hex;
use crate::{CoreError, CoreErrorCode};

pub const ACTIVATION_RECORD_VERSION: u16 = 1;
pub const ACTIVATION_INTENT_VERSION: u16 = 1;
pub const ACTIVATION_PENDING_SENTINEL_VERSION: u16 = 1;
pub const MAX_ACTIVATION_RECORD_BYTES: usize = 64 * 1024;
pub const MAX_ACTIVATION_INTENT_BYTES: usize = 8 * 1024;
pub const MAX_ACTIVATION_PENDING_SENTINEL_BYTES: usize = 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActivationRecordV1 {
    pub record_version: u16,
    pub installation: InstallationSlotV1,
    pub committed: Option<CommittedActivationV1>,
    pub staging: Option<StagedActivationV1>,
    pub retired: Option<CommittedActivationV1>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "phase", rename_all = "snake_case", deny_unknown_fields)]
pub enum InstallationSlotV1 {
    Planned {
        installation_id: String,
        identity_key: KeyResourceRefV1,
    },
    Ready {
        installation_id: String,
        identity_key: KeyResourceRefV1,
        device_id: String,
    },
}

impl InstallationSlotV1 {
    pub fn installation_id(&self) -> &str {
        match self {
            Self::Planned {
                installation_id, ..
            }
            | Self::Ready {
                installation_id, ..
            } => installation_id,
        }
    }

    pub fn identity_key(&self) -> &KeyResourceRefV1 {
        match self {
            Self::Planned { identity_key, .. } | Self::Ready { identity_key, .. } => identity_key,
        }
    }

    pub fn device_id(&self) -> Option<&str> {
        match self {
            Self::Planned { .. } => None,
            Self::Ready { device_id, .. } => Some(device_id),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "phase", rename_all = "snake_case", deny_unknown_fields)]
pub enum StagedActivationV1 {
    Planned {
        activation_id: String,
        binding_key: KeyResourceRefV1,
        state_signing_key: KeyResourceRefV1,
        counter_provider_id: String,
    },
    ResourcesReady {
        resources: ActivationResourcesV1,
    },
}

impl StagedActivationV1 {
    pub fn activation_id(&self) -> &str {
        match self {
            Self::Planned { activation_id, .. } => activation_id,
            Self::ResourcesReady { resources } => &resources.activation_id,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CommittedActivationV1 {
    pub resources: ActivationResourcesV1,
    pub license_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActivationResourcesV1 {
    pub activation_id: String,
    pub binding_key: KeyResourceRefV1,
    pub state_signing_key: KeyResourceRefV1,
    pub state_key_id: String,
    pub counter: CounterResourceRefV1,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KeyResourceRefV1 {
    pub provider_id: String,
    pub alias: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CounterResourceRefV1 {
    pub provider_id: String,
    pub counter_id: String,
}

/// Stage one of a first installation.
///
/// Written and flushed *before* the identity key is provisioned. Its presence
/// is the only authorization for provisioning installation resources, and its
/// contents name exactly which planned resources an interrupted attempt may
/// have created.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActivationIntentV1 {
    pub intent_version: u16,
    pub installation_id: String,
    pub identity_key: KeyResourceRefV1,
    /// Lowercase hex SHA-256 of the exact planned record bytes.
    pub record_sha256: String,
}

impl ActivationIntentV1 {
    /// Derives the intent that authorizes `record` as a first installation.
    pub fn for_first_installation(record: &ActivationRecordV1) -> Result<Self, CoreError> {
        if !is_exact_first_installation(record) {
            return Err(CoreError::new(
                CoreErrorCode::InvalidState,
                "first-installation intent requires a planned installation with no activation",
            ));
        }
        let bytes = encode_activation_record(record)?;
        Ok(Self {
            intent_version: ACTIVATION_INTENT_VERSION,
            installation_id: record.installation.installation_id().to_owned(),
            identity_key: record.installation.identity_key().clone(),
            record_sha256: sha256_hex(&bytes),
        })
    }

    fn authorizes(&self, record: &ActivationRecordV1) -> Result<bool, CoreError> {
        if !is_exact_first_installation(record) {
            return Ok(false);
        }
        let bytes = encode_activation_record(record)?;
        Ok(
            self.installation_id == record.installation.installation_id()
                && self.identity_key == *record.installation.identity_key()
                && self.record_sha256 == sha256_hex(&bytes),
        )
    }
}

impl Validate for ActivationIntentV1 {
    fn validate(&self) -> Result<(), ProtocolError> {
        match self.intent_version.cmp(&ACTIVATION_INTENT_VERSION) {
            std::cmp::Ordering::Equal => {}
            std::cmp::Ordering::Greater => {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::UpdateRequired,
                    "activation intent requires a newer client",
                ));
            }
            std::cmp::Ordering::Less => {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::UnsupportedFormat,
                    "activation intent version is obsolete",
                ));
            }
        }
        validate_uuid_v4(&self.installation_id)?;
        validate_provider_id(&self.identity_key.provider_id)?;
        validate_exact_alias(
            &self.identity_key.alias,
            &format!("license-core/{}/identity", self.installation_id),
            "identity key",
        )?;
        validate_hex(&self.record_sha256, 32)
    }
}

/// Durable proof that the accompanying [`ACTIVATION_PENDING`] record is
/// complete and was fully flushed.
///
/// Without this sentinel, an empty or truncated `activation.pending` left by a
/// crash between `create_new` and the final `fsync_file` cannot be
/// distinguished from a deleted `activation.json`. The sentinel is therefore
/// written *after* the pending record is durably flushed: its presence means
/// the pending is complete and promotable when paired with a matching intent,
/// while its absence means the pending must be treated as suspect.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActivationPendingSentinelV1 {
    pub sentinel_version: u16,
    /// Lowercase hex SHA-256 of the accompanying pending record bytes.
    pub record_sha256: String,
}

impl ActivationPendingSentinelV1 {
    pub fn for_pending(record_bytes: &[u8]) -> Self {
        Self {
            sentinel_version: ACTIVATION_PENDING_SENTINEL_VERSION,
            record_sha256: sha256_hex(record_bytes),
        }
    }

    pub fn matches_bytes(&self, record_bytes: &[u8]) -> bool {
        self.record_sha256 == sha256_hex(record_bytes)
    }
}

impl Validate for ActivationPendingSentinelV1 {
    fn validate(&self) -> Result<(), ProtocolError> {
        match self
            .sentinel_version
            .cmp(&ACTIVATION_PENDING_SENTINEL_VERSION)
        {
            std::cmp::Ordering::Equal => {}
            std::cmp::Ordering::Greater => {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::UpdateRequired,
                    "activation pending sentinel requires a newer client",
                ));
            }
            std::cmp::Ordering::Less => {
                return Err(ProtocolError::new(
                    ProtocolErrorCode::UnsupportedFormat,
                    "activation pending sentinel version is obsolete",
                ));
            }
        }
        validate_hex(&self.record_sha256, 32)
    }
}

fn is_exact_first_installation(record: &ActivationRecordV1) -> bool {
    matches!(record.installation, InstallationSlotV1::Planned { .. })
        && record.committed.is_none()
        && record.staging.is_none()
        && record.retired.is_none()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActivationRecovery {
    pub active: Option<ActivationRecordV1>,
    /// A valid but uncommitted metadata update. The controller must reconcile
    /// any matching artifact/resource staging before discarding this record.
    pub abandoned_pending: Option<AbandonedActivationPending>,
    /// State of an unfinished first installation when no active record exists.
    pub first_installation: Option<FirstInstallationRecovery>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AbandonedActivationPending {
    Valid(Box<ActivationRecordV1>),
    /// An interrupted create/write cannot have matching activation artifacts:
    /// artifact preparation starts only after the pending record is fully
    /// written and durably flushed.
    IncompleteOrInvalid,
}

/// Outcome of resolving an interrupted two-stage first installation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FirstInstallationRecovery {
    /// The intent was never completed. Provisioning starts only after a durable
    /// intent, so no installation resource can exist; discarding the fragment
    /// is safe and needs no provider cleanup.
    InterruptedIntent,
    /// A complete intent exists without a matching committed record. The named
    /// identity key may or may not have been created; the controller must
    /// either resume with the same plan or release exactly this locator.
    Unfinished(Box<ActivationIntentV1>),
}

impl Validate for ActivationRecordV1 {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_record_version(self.record_version)?;
        validate_uuid_v4(self.installation.installation_id())?;
        validate_provider_id(&self.installation.identity_key().provider_id)?;
        let expected_identity_alias = format!(
            "license-core/{}/identity",
            self.installation.installation_id()
        );
        validate_exact_alias(
            &self.installation.identity_key().alias,
            &expected_identity_alias,
            "identity key",
        )?;
        if let Some(device_id) = self.installation.device_id() {
            validate_hex(device_id, 32)?;
        }

        if (!matches!(self.installation, InstallationSlotV1::Ready { .. }))
            && (self.committed.is_some() || self.staging.is_some() || self.retired.is_some())
        {
            return Err(invalid_record(
                "activation lifecycle state requires a ready installation identity",
            ));
        }
        if self.retired.is_some() && (self.committed.is_none() || self.staging.is_some()) {
            return Err(invalid_record(
                "retired activation requires one committed activation and no staging activation",
            ));
        }

        if let Some(committed) = &self.committed {
            committed.validate()?;
        }
        if let Some(staging) = &self.staging {
            staging.validate()?;
        }
        if let Some(retired) = &self.retired {
            retired.validate()?;
        }

        let mut activation_ids = BTreeSet::new();
        for activation_id in [
            self.committed
                .as_ref()
                .map(|activation| activation.resources.activation_id.as_str()),
            self.staging.as_ref().map(StagedActivationV1::activation_id),
            self.retired
                .as_ref()
                .map(|activation| activation.resources.activation_id.as_str()),
        ]
        .into_iter()
        .flatten()
        {
            if !activation_ids.insert(activation_id) {
                return Err(invalid_record(
                    "committed, staging and retired activation IDs must be distinct",
                ));
            }
        }

        let resource_sets = [
            self.committed
                .as_ref()
                .map(|activation| &activation.resources),
            self.staging
                .as_ref()
                .and_then(|activation| match activation {
                    StagedActivationV1::Planned { .. } => None,
                    StagedActivationV1::ResourcesReady { resources } => Some(resources),
                }),
            self.retired
                .as_ref()
                .map(|activation| &activation.resources),
        ];
        let mut counter_resources = BTreeSet::new();
        let mut state_key_ids = BTreeSet::new();
        for resources in resource_sets.into_iter().flatten() {
            if !counter_resources.insert((
                resources.counter.provider_id.as_str(),
                resources.counter.counter_id.as_str(),
            )) {
                return Err(invalid_record(
                    "committed, staging and retired counters must be distinct resources",
                ));
            }
            if !state_key_ids.insert(resources.state_key_id.as_str()) {
                return Err(invalid_record(
                    "committed, staging and retired state-signing keys must be distinct",
                ));
            }
        }
        Ok(())
    }
}

impl Validate for StagedActivationV1 {
    fn validate(&self) -> Result<(), ProtocolError> {
        match self {
            Self::Planned {
                activation_id,
                binding_key,
                state_signing_key,
                counter_provider_id,
            } => {
                validate_uuid_v4(activation_id)?;
                validate_activation_key(
                    binding_key,
                    activation_id,
                    "license-binding",
                    "license binding key",
                )?;
                validate_activation_key(
                    state_signing_key,
                    activation_id,
                    "state-signing",
                    "state signing key",
                )?;
                validate_provider_id(counter_provider_id)
            }
            Self::ResourcesReady { resources } => resources.validate(),
        }
    }
}

impl Validate for CommittedActivationV1 {
    fn validate(&self) -> Result<(), ProtocolError> {
        self.resources.validate()?;
        validate_uuid_v4(&self.license_id)
    }
}

impl Validate for ActivationResourcesV1 {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_uuid_v4(&self.activation_id)?;
        validate_activation_key(
            &self.binding_key,
            &self.activation_id,
            "license-binding",
            "license binding key",
        )?;
        validate_activation_key(
            &self.state_signing_key,
            &self.activation_id,
            "state-signing",
            "state signing key",
        )?;
        validate_hex(&self.state_key_id, 16)?;
        self.counter.validate()
    }
}

impl Validate for CounterResourceRefV1 {
    fn validate(&self) -> Result<(), ProtocolError> {
        validate_provider_id(&self.provider_id)?;
        validate_printable_id(&self.counter_id, 256, "counter_id")
    }
}

pub fn parse_activation_record(bytes: &[u8]) -> Result<ActivationRecordV1, CoreError> {
    parse_document(bytes, MAX_ACTIVATION_RECORD_BYTES).map_err(record_parse_error)
}

pub fn encode_activation_record(record: &ActivationRecordV1) -> Result<Vec<u8>, CoreError> {
    record.validate().map_err(record_input_error)?;
    let bytes = canonicalize(record).map_err(record_input_error)?;
    if bytes.len() > MAX_ACTIVATION_RECORD_BYTES {
        return Err(CoreError::new(
            CoreErrorCode::InvalidState,
            "activation record exceeds its encoded size limit",
        ));
    }
    Ok(bytes)
}

pub fn parse_activation_intent(bytes: &[u8]) -> Result<ActivationIntentV1, CoreError> {
    parse_document(bytes, MAX_ACTIVATION_INTENT_BYTES).map_err(record_parse_error)
}

pub fn encode_activation_intent(intent: &ActivationIntentV1) -> Result<Vec<u8>, CoreError> {
    intent.validate().map_err(record_input_error)?;
    let bytes = canonicalize(intent).map_err(record_input_error)?;
    if bytes.len() > MAX_ACTIVATION_INTENT_BYTES {
        return Err(CoreError::new(
            CoreErrorCode::InvalidState,
            "activation intent exceeds its encoded size limit",
        ));
    }
    Ok(bytes)
}

pub fn parse_activation_pending_sentinel(
    bytes: &[u8],
) -> Result<ActivationPendingSentinelV1, CoreError> {
    parse_document(bytes, MAX_ACTIVATION_PENDING_SENTINEL_BYTES).map_err(record_parse_error)
}

pub fn encode_activation_pending_sentinel(
    sentinel: &ActivationPendingSentinelV1,
) -> Result<Vec<u8>, CoreError> {
    sentinel.validate().map_err(record_input_error)?;
    let bytes = canonicalize(sentinel).map_err(record_input_error)?;
    if bytes.len() > MAX_ACTIVATION_PENDING_SENTINEL_BYTES {
        return Err(CoreError::new(
            CoreErrorCode::InvalidState,
            "activation pending sentinel exceeds its encoded size limit",
        ));
    }
    Ok(bytes)
}

pub struct ActivationJournal<'a, S: DurableStore + ?Sized> {
    store: &'a S,
}

impl<'a, S: DurableStore + ?Sized> ActivationJournal<'a, S> {
    pub fn new(store: &'a S) -> Self {
        Self { store }
    }

    pub fn lock(&self) -> Result<ActivationWriter<'a, S>, CoreError> {
        let guard = self
            .store
            .try_writer_lock()
            .map_err(CoreError::from_store)?;
        Ok(ActivationWriter {
            store: self.store,
            _guard: guard,
        })
    }
}

/// A journal writer that holds the process/file writer lock for its lifetime.
///
/// A future production bootstrap controller can retain this session while it
/// prepares provider resources and artifact pending files.
pub struct ActivationWriter<'a, S: DurableStore + ?Sized> {
    store: &'a S,
    _guard: Box<dyn WriterGuard + 'a>,
}

impl<S: DurableStore + ?Sized> ActivationWriter<'_, S> {
    pub(crate) fn owns_store(&self, store: &S) -> bool {
        std::ptr::eq(self.store, store)
    }

    /// Resolves an interrupted metadata replacement.
    ///
    /// A valid active record is always authoritative. When no active record
    /// exists, a pending record is promoted only if a complete durable
    /// first-installation intent authorizes exactly those bytes *and* the
    /// pending's durability sentinel is present and matches. A pending without
    /// its sentinel is treated as an unfinished first installation rather than
    /// promoted, so a crash between `create_new` and the final `fsync_file`
    /// cannot leave a partial pending that would be mistaken for a promotable
    /// record.
    pub fn recover_record(&self) -> Result<ActivationRecovery, CoreError> {
        let active = self
            .store
            .read_limited(ACTIVATION_ACTIVE, MAX_ACTIVATION_RECORD_BYTES)
            .map_err(CoreError::from_store)?;
        let pending = self
            .store
            .read_limited(ACTIVATION_PENDING, MAX_ACTIVATION_RECORD_BYTES)
            .map_err(CoreError::from_store)?;
        let intent = self
            .store
            .read_limited(ACTIVATION_INTENT, MAX_ACTIVATION_INTENT_BYTES)
            .map_err(CoreError::from_store)?;
        let sentinel = self
            .store
            .read_limited(
                ACTIVATION_PENDING_SENTINEL,
                MAX_ACTIVATION_PENDING_SENTINEL_BYTES,
            )
            .map_err(CoreError::from_store)?;

        if let Some(active_bytes) = active {
            let active_record = parse_activation_record(&active_bytes)?;
            let abandoned_pending = pending.as_deref().map(|bytes| {
                parse_activation_record(bytes)
                    .map_or(AbandonedActivationPending::IncompleteOrInvalid, |record| {
                        AbandonedActivationPending::Valid(Box::new(record))
                    })
            });
            // A committed installation cannot also be a first installation. Any
            // surviving intent or sentinel is a stale fragment of the committed
            // bootstrap.
            if intent.is_some() || sentinel.is_some() {
                self.store
                    .remove_if_exists(ACTIVATION_INTENT)
                    .map_err(CoreError::from_store)?;
                self.store
                    .remove_if_exists(ACTIVATION_PENDING_SENTINEL)
                    .map_err(CoreError::from_store)?;
                self.store
                    .fsync_directory()
                    .map_err(CoreError::from_store)?;
            }
            return Ok(ActivationRecovery {
                active: Some(active_record),
                abandoned_pending,
                first_installation: None,
            });
        }

        let Some(intent_bytes) = intent else {
            if pending.is_some() {
                // Provisioning is authorized by the intent alone. A pending
                // record without one is unauthorized metadata.
                return Err(CoreError::new(
                    CoreErrorCode::TamperDetected,
                    "pending activation metadata has no first-installation intent",
                ));
            }
            return Ok(ActivationRecovery {
                active: None,
                abandoned_pending: None,
                first_installation: None,
            });
        };

        let Ok(intent) = parse_activation_intent(&intent_bytes) else {
            // Stage one never completed, so no provider resource can exist.
            return Ok(ActivationRecovery {
                active: None,
                abandoned_pending: None,
                first_installation: Some(FirstInstallationRecovery::InterruptedIntent),
            });
        };
        if intent.validate().is_err() {
            return Ok(ActivationRecovery {
                active: None,
                abandoned_pending: None,
                first_installation: Some(FirstInstallationRecovery::InterruptedIntent),
            });
        }

        let unfinished = ActivationRecovery {
            active: None,
            abandoned_pending: None,
            first_installation: Some(FirstInstallationRecovery::Unfinished(Box::new(
                intent.clone(),
            ))),
        };
        let Some(pending_bytes) = pending else {
            return Ok(unfinished);
        };
        let Ok(pending_record) = parse_activation_record(&pending_bytes) else {
            return Ok(unfinished);
        };
        if !intent.authorizes(&pending_record)? {
            return Ok(unfinished);
        }

        // A license that contradicts the first installation is tamper evidence
        // regardless of the pending's completeness: a first installation by
        // definition has no prior license.
        let active_license_exists = self
            .store
            .read_limited(LICENSE_ACTIVE, MAX_LICENSE_BYTES)
            .map_err(CoreError::from_store)?
            .is_some();
        let pending_license_exists = self
            .store
            .read_limited(LICENSE_PENDING, MAX_LICENSE_BYTES)
            .map_err(CoreError::from_store)?
            .is_some();
        if active_license_exists || pending_license_exists {
            return Err(CoreError::new(
                CoreErrorCode::TamperDetected,
                "first-installation metadata conflicts with an active license",
            ));
        }

        // The pending matches the intent, but promotion requires proof that the
        // pending was fully flushed. Without its sentinel, a partial pending
        // left by a crash is indistinguishable from a complete one.
        let Some(sentinel_bytes) = sentinel else {
            return Ok(unfinished);
        };
        let Ok(sentinel) = parse_activation_pending_sentinel(&sentinel_bytes) else {
            return Ok(unfinished);
        };
        if !sentinel.matches_bytes(&pending_bytes) {
            return Ok(unfinished);
        }
        self.store
            .rename_replace(ACTIVATION_PENDING, ACTIVATION_ACTIVE)
            .map_err(CoreError::from_store)?;
        self.store
            .fsync_directory()
            .map_err(CoreError::from_store)?;
        self.store
            .remove_if_exists(ACTIVATION_INTENT)
            .map_err(CoreError::from_store)?;
        self.store
            .remove_if_exists(ACTIVATION_PENDING_SENTINEL)
            .map_err(CoreError::from_store)?;
        self.store
            .fsync_directory()
            .map_err(CoreError::from_store)?;
        Ok(ActivationRecovery {
            active: Some(pending_record),
            abandoned_pending: None,
            first_installation: None,
        })
    }

    /// Durably records stage one of a first installation.
    ///
    /// Must be called before any installation resource is provisioned.
    pub fn begin_first_installation(
        &self,
        record: &ActivationRecordV1,
    ) -> Result<ActivationIntentV1, CoreError> {
        if self
            .store
            .read_limited(ACTIVATION_ACTIVE, MAX_ACTIVATION_RECORD_BYTES)
            .map_err(CoreError::from_store)?
            .is_some()
        {
            return Err(CoreError::new(
                CoreErrorCode::InvalidState,
                "an active activation record already exists",
            ));
        }
        let intent = ActivationIntentV1::for_first_installation(record)?;
        let bytes = encode_activation_intent(&intent)?;
        self.store
            .remove_if_exists(ACTIVATION_INTENT)
            .map_err(CoreError::from_store)?;
        self.store
            .create_new(ACTIVATION_INTENT)
            .map_err(CoreError::from_store)?;
        self.store
            .write_all(ACTIVATION_INTENT, &bytes)
            .map_err(CoreError::from_store)?;
        self.store
            .fsync_file(ACTIVATION_INTENT)
            .map_err(CoreError::from_store)?;
        self.store
            .fsync_directory()
            .map_err(CoreError::from_store)?;
        Ok(intent)
    }

    /// Removes an unfinished first-installation intent.
    ///
    /// The caller must already hold provider release receipts for every
    /// resource the intent names.
    pub fn discard_first_installation_intent(&self) -> Result<bool, CoreError> {
        let removed_sentinel = self
            .store
            .remove_if_exists(ACTIVATION_PENDING_SENTINEL)
            .map_err(CoreError::from_store)?;
        let removed_pending = self
            .store
            .remove_if_exists(ACTIVATION_PENDING)
            .map_err(CoreError::from_store)?;
        let removed_intent = self
            .store
            .remove_if_exists(ACTIVATION_INTENT)
            .map_err(CoreError::from_store)?;
        if removed_pending || removed_intent || removed_sentinel {
            self.store
                .fsync_directory()
                .map_err(CoreError::from_store)?;
        }
        Ok(removed_intent)
    }

    pub fn replace_record(
        &self,
        next: &ActivationRecordV1,
        authorization: ActivationCommitAuthorization<'_>,
    ) -> Result<(), CoreError> {
        self.prepare_record(next)?;
        self.commit_prepared(next, authorization)
    }

    /// Durably writes a complete next record without changing the active
    /// activation commit witness.
    ///
    /// After the pending record is fully flushed, a durable sentinel is written
    /// and flushed. The sentinel proves the pending is complete: recovery can
    /// safely promote a pending only when its sentinel is present and matches,
    /// so a crash between `create_new` and the final `fsync_file` cannot leave
    /// a partial pending that would be mistaken for a promotable record.
    pub fn prepare_record(&self, next: &ActivationRecordV1) -> Result<(), CoreError> {
        let bytes = encode_activation_record(next)?;
        self.store
            .create_new(ACTIVATION_PENDING)
            .map_err(CoreError::from_store)?;
        self.store
            .write_all(ACTIVATION_PENDING, &bytes)
            .map_err(CoreError::from_store)?;
        self.store
            .fsync_file(ACTIVATION_PENDING)
            .map_err(CoreError::from_store)?;
        self.store
            .fsync_directory()
            .map_err(CoreError::from_store)?;
        self.write_pending_sentinel(&bytes)
    }

    fn write_pending_sentinel(&self, record_bytes: &[u8]) -> Result<(), CoreError> {
        let sentinel = ActivationPendingSentinelV1::for_pending(record_bytes);
        let sentinel_bytes = encode_activation_pending_sentinel(&sentinel)?;
        self.store
            .create_new(ACTIVATION_PENDING_SENTINEL)
            .map_err(CoreError::from_store)?;
        self.store
            .write_all(ACTIVATION_PENDING_SENTINEL, &sentinel_bytes)
            .map_err(CoreError::from_store)?;
        self.store
            .fsync_file(ACTIVATION_PENDING_SENTINEL)
            .map_err(CoreError::from_store)?;
        self.store.fsync_directory().map_err(CoreError::from_store)
    }

    /// Makes the already-durable pending record authoritative.
    ///
    /// `authorization` must cover every difference between the currently active
    /// record and `expected`: a new committed generation needs a cross-artifact
    /// [`ActivationCommitWitness`], and clearing a retired activation needs
    /// provider-verified release receipts.
    pub fn commit_prepared(
        &self,
        expected: &ActivationRecordV1,
        authorization: ActivationCommitAuthorization<'_>,
    ) -> Result<(), CoreError> {
        let expected_bytes = encode_activation_record(expected)?;
        let active_bytes = self
            .store
            .read_limited(ACTIVATION_ACTIVE, MAX_ACTIVATION_RECORD_BYTES)
            .map_err(CoreError::from_store)?;
        let active_record = active_bytes
            .as_deref()
            .map(parse_activation_record)
            .transpose()?;
        authorization.authorize(active_record.as_ref(), expected, &expected_bytes)?;
        if active_record.is_none() {
            // Nothing may become the very first authoritative record unless a
            // durable stage-one intent authorized the provisioning behind it.
            let intent = self
                .store
                .read_limited(ACTIVATION_INTENT, MAX_ACTIVATION_INTENT_BYTES)
                .map_err(CoreError::from_store)?
                .ok_or_else(|| {
                    CoreError::new(
                        CoreErrorCode::InvalidState,
                        "a first installation requires its durable stage-one intent",
                    )
                })?;
            let intent = parse_activation_intent(&intent)?;
            intent.validate().map_err(record_input_error)?;
            if intent.installation_id != expected.installation.installation_id()
                || intent.identity_key != *expected.installation.identity_key()
            {
                return Err(CoreError::new(
                    CoreErrorCode::StateBindingMismatch,
                    "stage-one intent does not authorize this installation identity",
                ));
            }
        }

        let pending = self
            .store
            .read_limited(ACTIVATION_PENDING, MAX_ACTIVATION_RECORD_BYTES)
            .map_err(CoreError::from_store)?;
        let Some(pending) = pending else {
            let active = active_bytes.ok_or_else(|| {
                CoreError::new(
                    CoreErrorCode::InvalidState,
                    "prepared and active activation records are absent",
                )
            })?;
            if active == expected_bytes && active_record.as_ref() == Some(expected) {
                return self.store.fsync_directory().map_err(CoreError::from_store);
            }
            return Err(CoreError::new(
                CoreErrorCode::StateBindingMismatch,
                "active activation record differs from the expected commit",
            ));
        };
        let parsed_pending = parse_activation_record(&pending)?;
        if pending != expected_bytes || parsed_pending != *expected {
            return Err(CoreError::new(
                CoreErrorCode::StateBindingMismatch,
                "prepared activation record differs from the expected commit",
            ));
        }
        self.store
            .rename_replace(ACTIVATION_PENDING, ACTIVATION_ACTIVE)
            .map_err(CoreError::from_store)?;
        self.store
            .fsync_directory()
            .map_err(CoreError::from_store)?;
        // The pending sentinel has served its purpose: the pending is now the
        // authoritative active record.
        self.store
            .remove_if_exists(ACTIVATION_PENDING_SENTINEL)
            .map_err(CoreError::from_store)?;
        if active_record.is_none() {
            // The first installation's stage-one intent has served its purpose.
            self.store
                .remove_if_exists(ACTIVATION_INTENT)
                .map_err(CoreError::from_store)?;
            self.store
                .fsync_directory()
                .map_err(CoreError::from_store)?;
        }
        Ok(())
    }

    fn require_clean_active(&self) -> Result<ActivationRecordV1, CoreError> {
        let recovery = self.recover_record()?;
        if recovery.abandoned_pending.is_some() {
            return Err(CoreError::new(
                CoreErrorCode::InvalidState,
                "an abandoned activation metadata update must be reconciled first",
            ));
        }
        if recovery.first_installation.is_some() {
            return Err(CoreError::new(
                CoreErrorCode::InvalidState,
                "an unfinished first installation must be resolved first",
            ));
        }
        recovery.active.ok_or_else(|| {
            CoreError::new(CoreErrorCode::InvalidState, "activation record is absent")
        })
    }

    /// Durably prepares the record that drops the retired activation slot.
    ///
    /// The receipt proves the retired counter and both activation-scoped keys
    /// no longer resolve, so the locators can finally be forgotten.
    pub fn prepare_retirement_cleanup(
        &self,
        receipt: &RetirementReceipt,
    ) -> Result<ActivationRecordV1, CoreError> {
        let mut record = self.require_clean_active()?;
        let retired = record.retired.take().ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                "activation record has no retired activation",
            )
        })?;
        if receipt.activation_id() != retired.resources.activation_id {
            return Err(CoreError::new(
                CoreErrorCode::StateBindingMismatch,
                "retirement receipt targets a different activation",
            ));
        }
        self.prepare_record(&record)?;
        Ok(record)
    }

    /// Confirms retired resource cleanup and durably removes the retired
    /// locator.
    ///
    /// Combines [`Self::prepare_retirement_cleanup`] and
    /// [`Self::commit_prepared`] into one atomic operation within this writer
    /// session: the retired resources are proven released by the receipt
    /// before the metadata forgets their locators. Resumable by construction:
    /// if the process dies after resource release but before this call, the
    /// still-present retired locator lets the controller retry; if it dies
    /// after this call, the resources are already gone and the locator is
    /// already forgotten.
    pub fn commit_retirement_cleanup(
        &self,
        receipt: &RetirementReceipt,
        authorization: ActivationCommitAuthorization<'_>,
    ) -> Result<(), CoreError> {
        let record = self.prepare_retirement_cleanup(receipt)?;
        self.commit_prepared(&record, authorization)
    }

    pub fn discard_prepared_record(&self) -> Result<bool, CoreError> {
        let removed_sentinel = self
            .store
            .remove_if_exists(ACTIVATION_PENDING_SENTINEL)
            .map_err(CoreError::from_store)?;
        let removed = self
            .store
            .remove_if_exists(ACTIVATION_PENDING)
            .map_err(CoreError::from_store)?;
        if removed || removed_sentinel {
            self.store
                .fsync_directory()
                .map_err(CoreError::from_store)?;
        }
        Ok(removed)
    }

    /// Builds and durably prepares the reactivation commit record.
    ///
    /// The returned record is not authoritative until [`Self::commit_prepared`]
    /// succeeds.
    pub fn prepare_staged_commit(&self, license_id: &str) -> Result<ActivationRecordV1, CoreError> {
        validate_uuid_v4(license_id).map_err(record_input_error)?;
        let mut record = self.require_clean_active()?;
        if record.retired.is_some() {
            return Err(CoreError::new(
                CoreErrorCode::InvalidState,
                "retired activation resources must be cleaned before another commit",
            ));
        }
        let staged = record.staging.take().ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                "activation record has no staged activation",
            )
        })?;
        let resources = match staged {
            StagedActivationV1::ResourcesReady { resources } => resources,
            StagedActivationV1::Planned { .. } => {
                return Err(CoreError::new(
                    CoreErrorCode::InvalidState,
                    "staged activation resources are not ready",
                ));
            }
        };
        record.retired = record.committed.take();
        record.committed = Some(CommittedActivationV1 {
            resources,
            license_id: license_id.to_owned(),
        });
        self.prepare_record(&record)?;
        Ok(record)
    }
}

fn validate_record_version(version: u16) -> Result<(), ProtocolError> {
    match version.cmp(&ACTIVATION_RECORD_VERSION) {
        std::cmp::Ordering::Equal => Ok(()),
        std::cmp::Ordering::Greater => Err(ProtocolError::new(
            ProtocolErrorCode::UpdateRequired,
            "activation record requires a newer client",
        )),
        std::cmp::Ordering::Less => Err(ProtocolError::new(
            ProtocolErrorCode::UnsupportedFormat,
            "activation record version is obsolete",
        )),
    }
}

fn validate_activation_key(
    key: &KeyResourceRefV1,
    activation_id: &str,
    purpose: &str,
    field: &str,
) -> Result<(), ProtocolError> {
    validate_provider_id(&key.provider_id)?;
    validate_exact_alias(
        &key.alias,
        &format!("license-core/{activation_id}/{purpose}"),
        field,
    )
}

fn validate_exact_alias(actual: &str, expected: &str, field: &str) -> Result<(), ProtocolError> {
    if actual == expected {
        Ok(())
    } else {
        Err(invalid_record(format!("{field} alias is not canonical")))
    }
}

fn validate_provider_id(value: &str) -> Result<(), ProtocolError> {
    let bytes = value.as_bytes();
    let valid = !bytes.is_empty()
        && bytes.len() <= 64
        && (bytes[0].is_ascii_lowercase() || bytes[0].is_ascii_digit())
        && bytes.iter().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'.' | b'_' | b'-')
        });
    if valid {
        Ok(())
    } else {
        Err(invalid_record(
            "provider_id is not a bounded ASCII identifier",
        ))
    }
}

fn validate_printable_id(
    value: &str,
    maximum_bytes: usize,
    field: &str,
) -> Result<(), ProtocolError> {
    if !value.is_empty()
        && value.len() <= maximum_bytes
        && value.bytes().all(|byte| (0x21..=0x7e).contains(&byte))
    {
        Ok(())
    } else {
        Err(invalid_record(format!(
            "{field} must be non-empty bounded printable ASCII"
        )))
    }
}

fn invalid_record(detail: impl Into<String>) -> ProtocolError {
    ProtocolError::new(ProtocolErrorCode::InvalidSchema, detail)
}

fn record_parse_error(error: ProtocolError) -> CoreError {
    let code = if error.code == ProtocolErrorCode::UpdateRequired {
        CoreErrorCode::UpdateRequired
    } else {
        CoreErrorCode::TamperDetected
    };
    CoreError::new(code, format!("invalid activation record: {}", error.detail))
}

fn record_input_error(error: ProtocolError) -> CoreError {
    let code = if error.code == ProtocolErrorCode::UpdateRequired {
        CoreErrorCode::UpdateRequired
    } else {
        CoreErrorCode::InvalidState
    };
    CoreError::new(code, format!("invalid activation record: {}", error.detail))
}
