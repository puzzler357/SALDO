use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};

use license_core::storage::{DurableStore, StoreError, StoreErrorKind, WriterGuard};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StoreOperation {
    CreateNew(String),
    Write(String),
    FsyncFile(String),
    Rename { from: String, to: String },
    Remove(String),
    FsyncDirectory,
}

#[derive(Debug, Default)]
struct MemoryFs {
    current: BTreeMap<String, Vec<u8>>,
    durable: BTreeMap<String, Vec<u8>>,
    operations: Vec<StoreOperation>,
    crash_after_operation: Option<usize>,
}

#[derive(Debug, Default)]
pub struct MemoryDurableStore {
    fs: Mutex<MemoryFs>,
    writer_locked: AtomicBool,
}

impl MemoryDurableStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn seed_durable(
        &self,
        files: impl IntoIterator<Item = (String, Vec<u8>)>,
    ) -> Result<(), StoreError> {
        let mut fs = self.lock_fs()?;
        fs.current = files.into_iter().collect();
        fs.durable = fs.current.clone();
        fs.operations.clear();
        fs.crash_after_operation = None;
        Ok(())
    }

    pub fn set_crash_after_operation(&self, operation: usize) -> Result<(), StoreError> {
        let mut fs = self.lock_fs()?;
        fs.crash_after_operation = Some(operation);
        fs.operations.clear();
        Ok(())
    }

    pub fn simulate_process_crash(&self) -> Result<(), StoreError> {
        let mut fs = self.lock_fs()?;
        fs.current = fs.durable.clone();
        fs.operations.clear();
        fs.crash_after_operation = None;
        self.writer_locked.store(false, Ordering::Release);
        Ok(())
    }

    pub fn operation_count(&self) -> Result<usize, StoreError> {
        Ok(self.lock_fs()?.operations.len())
    }

    pub fn operations(&self) -> Result<Vec<StoreOperation>, StoreError> {
        Ok(self.lock_fs()?.operations.clone())
    }

    pub fn current_file(&self, path: &str) -> Result<Option<Vec<u8>>, StoreError> {
        Ok(self.lock_fs()?.current.get(path).cloned())
    }

    pub fn durable_snapshot(&self) -> Result<BTreeMap<String, Vec<u8>>, StoreError> {
        Ok(self.lock_fs()?.durable.clone())
    }

    fn lock_fs(&self) -> Result<MutexGuard<'_, MemoryFs>, StoreError> {
        self.fs.lock().map_err(|_| {
            StoreError::new(
                StoreErrorKind::Permanent,
                "memory durable store mutex poisoned",
            )
        })
    }

    fn record_and_maybe_crash(
        fs: &mut MemoryFs,
        operation: StoreOperation,
    ) -> Result<(), StoreError> {
        fs.operations.push(operation);
        if fs.crash_after_operation == Some(fs.operations.len()) {
            return Err(StoreError::new(
                StoreErrorKind::SimulatedCrash,
                format!("simulated crash after operation {}", fs.operations.len()),
            ));
        }
        Ok(())
    }
}

struct MemoryWriterGuard<'a> {
    lock: &'a AtomicBool,
}

impl WriterGuard for MemoryWriterGuard<'_> {}

impl Drop for MemoryWriterGuard<'_> {
    fn drop(&mut self) {
        self.lock.store(false, Ordering::Release);
    }
}

impl DurableStore for MemoryDurableStore {
    fn try_writer_lock(&self) -> Result<Box<dyn WriterGuard + '_>, StoreError> {
        self.writer_locked
            .compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed)
            .map_err(|_| StoreError::new(StoreErrorKind::WriterBusy, "writer lock is busy"))?;
        Ok(Box::new(MemoryWriterGuard {
            lock: &self.writer_locked,
        }))
    }

    fn read_limited(&self, path: &str, limit: usize) -> Result<Option<Vec<u8>>, StoreError> {
        let fs = self.lock_fs()?;
        let value = fs.current.get(path).cloned();
        if value.as_ref().is_some_and(|bytes| bytes.len() > limit) {
            return Err(StoreError::new(
                StoreErrorKind::Permanent,
                format!("{path} exceeds {limit} bytes"),
            ));
        }
        Ok(value)
    }

    fn create_new(&self, path: &str) -> Result<(), StoreError> {
        let mut fs = self.lock_fs()?;
        if fs.current.contains_key(path) {
            return Err(StoreError::new(
                StoreErrorKind::Permanent,
                format!("create-new target already exists: {path}"),
            ));
        }
        fs.current.insert(path.to_string(), Vec::new());
        Self::record_and_maybe_crash(&mut fs, StoreOperation::CreateNew(path.to_string()))
    }

    fn write_all(&self, path: &str, bytes: &[u8]) -> Result<(), StoreError> {
        let mut fs = self.lock_fs()?;
        let target = fs.current.get_mut(path).ok_or_else(|| {
            StoreError::new(
                StoreErrorKind::Permanent,
                format!("write target is absent: {path}"),
            )
        })?;
        target.clear();
        target.extend_from_slice(bytes);
        Self::record_and_maybe_crash(&mut fs, StoreOperation::Write(path.to_string()))
    }

    fn fsync_file(&self, path: &str) -> Result<(), StoreError> {
        let mut fs = self.lock_fs()?;
        let bytes = fs.current.get(path).cloned().ok_or_else(|| {
            StoreError::new(
                StoreErrorKind::Permanent,
                format!("fsync target is absent: {path}"),
            )
        })?;
        if fs.durable.contains_key(path) {
            fs.durable.insert(path.to_string(), bytes);
        }
        Self::record_and_maybe_crash(&mut fs, StoreOperation::FsyncFile(path.to_string()))
    }

    fn rename_replace(&self, from: &str, to: &str) -> Result<(), StoreError> {
        let mut fs = self.lock_fs()?;
        let bytes = fs.current.remove(from).ok_or_else(|| {
            StoreError::new(
                StoreErrorKind::Permanent,
                format!("rename source is absent: {from}"),
            )
        })?;
        fs.current.insert(to.to_string(), bytes);
        Self::record_and_maybe_crash(
            &mut fs,
            StoreOperation::Rename {
                from: from.to_string(),
                to: to.to_string(),
            },
        )
    }

    fn remove_if_exists(&self, path: &str) -> Result<bool, StoreError> {
        let mut fs = self.lock_fs()?;
        let removed = fs.current.remove(path).is_some();
        if removed {
            Self::record_and_maybe_crash(&mut fs, StoreOperation::Remove(path.to_string()))?;
        }
        Ok(removed)
    }

    fn fsync_directory(&self) -> Result<(), StoreError> {
        let mut fs = self.lock_fs()?;
        fs.durable = fs.current.clone();
        Self::record_and_maybe_crash(&mut fs, StoreOperation::FsyncDirectory)
    }
}
