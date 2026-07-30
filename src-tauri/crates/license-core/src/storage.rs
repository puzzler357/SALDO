use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StoreErrorKind {
    Transient,
    Permanent,
    WriterBusy,
    SimulatedCrash,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
#[error("{kind:?}: {detail}")]
pub struct StoreError {
    pub kind: StoreErrorKind,
    pub detail: String,
}

impl StoreError {
    pub fn new(kind: StoreErrorKind, detail: impl Into<String>) -> Self {
        Self {
            kind,
            detail: detail.into(),
        }
    }
}

pub trait WriterGuard: Send {}

pub trait DurableStore: Send + Sync {
    fn try_writer_lock(&self) -> Result<Box<dyn WriterGuard + '_>, StoreError>;

    fn read_limited(&self, path: &str, limit: usize) -> Result<Option<Vec<u8>>, StoreError>;

    fn create_new(&self, path: &str) -> Result<(), StoreError>;

    fn write_all(&self, path: &str, bytes: &[u8]) -> Result<(), StoreError>;

    fn fsync_file(&self, path: &str) -> Result<(), StoreError>;

    fn rename_replace(&self, from: &str, to: &str) -> Result<(), StoreError>;

    fn remove_if_exists(&self, path: &str) -> Result<bool, StoreError>;

    fn fsync_directory(&self) -> Result<(), StoreError>;
}

pub const ACTIVATION_ACTIVE: &str = "activation.json";
pub const ACTIVATION_PENDING: &str = "activation.pending";
/// Stage one of the first-installation commit.
///
/// The intent is durable *before* any provider resource is provisioned, so an
/// interrupted intent proves that no activation resource can exist yet, while a
/// complete intent names exactly which planned resources to reclaim.
pub const ACTIVATION_INTENT: &str = "activation.intent";
/// Durable proof that the accompanying `activation.pending` is complete.
///
/// Written and flushed *after* `activation.pending` is fully written and
/// flushed. Its presence distinguishes a complete pending record (promotable
/// when paired with a matching first-installation intent) from a partial or
/// truncated pending left by a crash between `create_new` and the final
/// `fsync_file`. Without this sentinel, an empty pending is indistinguishable
/// from a deleted `activation.json` and must fail closed.
pub const ACTIVATION_PENDING_SENTINEL: &str = "activation.pending.sentinel";
pub const LICENSE_ACTIVE: &str = "license.dat";
pub const LICENSE_PENDING: &str = "license.pending";
pub const POLICY_ACTIVE: &str = "policy.bundle";
pub const POLICY_PENDING: &str = "policy.pending";

pub fn state_active_path(license_id: &str) -> String {
    format!("state-{license_id}.dat")
}

pub fn state_pending_path(license_id: &str) -> String {
    format!("state-{license_id}.pending")
}
