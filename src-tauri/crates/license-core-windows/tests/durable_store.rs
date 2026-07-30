#![cfg(windows)]

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use license_core::storage::{
    DurableStore, StoreErrorKind, ACTIVATION_ACTIVE, ACTIVATION_PENDING, LICENSE_ACTIVE,
    LICENSE_PENDING, POLICY_PENDING,
};
use license_core::MAX_ACTIVATION_RECORD_BYTES;
use license_core_windows::WindowsDurableStore;

static TEMP_DIRECTORY_SEQUENCE: AtomicU64 = AtomicU64::new(0);

#[derive(Debug)]
struct TestDirectory {
    path: PathBuf,
}

impl TestDirectory {
    fn new(label: &str) -> io::Result<Self> {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let base = std::env::temp_dir();
        for _ in 0..1_024 {
            let sequence = TEMP_DIRECTORY_SEQUENCE.fetch_add(1, Ordering::Relaxed);
            let path = base.join(format!(
                "license-core-{label}-{}-{timestamp}-{sequence}",
                std::process::id()
            ));
            match fs::create_dir(&path) {
                Ok(()) => return Ok(Self { path }),
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
                Err(error) => return Err(error),
            }
        }
        Err(io::Error::new(
            io::ErrorKind::AlreadyExists,
            "could not allocate a unique durable-store test directory",
        ))
    }

    fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TestDirectory {
    fn drop(&mut self) {
        let temp = std::env::temp_dir();
        if self.path.starts_with(&temp) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }
}

#[test]
fn store_enforces_lock_allowlist_limits_replace_and_remove() {
    let root = TestDirectory::new("store").expect("temporary test directory");
    let first = WindowsDurableStore::open(root.path()).expect("first store");
    let second = WindowsDurableStore::open(root.path()).expect("second store");
    let store_root = root.path().join("license-core");
    assert!(
        fs::rename(&store_root, root.path().join("license-core.moved")).is_err(),
        "store root must remain bound while a store instance is live"
    );
    assert!(
        fs::rename(root.path(), root.path().with_extension("moved")).is_err(),
        "app-data ancestor must remain bound while a store instance is live"
    );

    let guard = first.try_writer_lock().expect("first writer lock");
    let busy = match second.try_writer_lock() {
        Ok(_) => panic!("second writer must fail closed"),
        Err(error) => error,
    };
    assert_eq!(busy.kind, StoreErrorKind::WriterBusy);
    assert!(
        fs::remove_file(store_root.join("writer.lock")).is_err(),
        "writer lock file must not be replaceable while its guard is live"
    );
    assert!(
        fs::rename(
            store_root.join("writer.lock"),
            store_root.join("writer.lock.moved")
        )
        .is_err(),
        "writer lock file must not be renameable while its guard is live"
    );
    drop(guard);
    drop(second.try_writer_lock().expect("lock released by RAII"));

    first.create_new(LICENSE_PENDING).expect("create pending");
    first
        .write_all(LICENSE_PENDING, b"old")
        .expect("write pending");
    first.fsync_file(LICENSE_PENDING).expect("flush pending");
    first
        .rename_replace(LICENSE_PENDING, LICENSE_ACTIVE)
        .expect("initial promote");
    first.fsync_directory().expect("directory barrier");
    assert_eq!(
        first.read_limited(LICENSE_ACTIVE, 16).expect("read active"),
        Some(b"old".to_vec())
    );

    first
        .create_new(LICENSE_PENDING)
        .expect("create replacement");
    first
        .write_all(LICENSE_PENDING, b"new")
        .expect("write replacement");
    first
        .fsync_file(LICENSE_PENDING)
        .expect("flush replacement");
    first
        .rename_replace(LICENSE_PENDING, LICENSE_ACTIVE)
        .expect("replace active");
    assert_eq!(
        first
            .read_limited(LICENSE_ACTIVE, 16)
            .expect("read replacement"),
        Some(b"new".to_vec())
    );
    assert_eq!(
        first
            .read_limited(LICENSE_ACTIVE, 2)
            .expect_err("bounded read rejects oversized artifact")
            .kind,
        StoreErrorKind::Permanent
    );

    first
        .create_new(POLICY_PENDING)
        .expect("create removable pending");
    first
        .write_all(POLICY_PENDING, b"policy")
        .expect("write removable pending");
    first
        .fsync_file(POLICY_PENDING)
        .expect("flush removable pending");
    assert!(first
        .remove_if_exists(POLICY_PENDING)
        .expect("remove pending"));
    assert!(!first
        .remove_if_exists(POLICY_PENDING)
        .expect("pending already absent"));

    first
        .create_new(ACTIVATION_PENDING)
        .expect("create activation metadata pending");
    first
        .write_all(ACTIVATION_PENDING, b"{}")
        .expect("write activation metadata");
    first
        .fsync_file(ACTIVATION_PENDING)
        .expect("flush activation metadata");
    first
        .rename_replace(ACTIVATION_PENDING, ACTIVATION_ACTIVE)
        .expect("promote activation metadata");
    first.fsync_directory().expect("activation barrier");
    assert_eq!(
        first
            .read_limited(ACTIVATION_ACTIVE, MAX_ACTIVATION_RECORD_BYTES)
            .expect("read activation metadata"),
        Some(b"{}".to_vec())
    );

    assert_eq!(
        first
            .create_new("../license.pending")
            .expect_err("path traversal must be rejected")
            .kind,
        StoreErrorKind::Permanent
    );
    first
        .create_new(LICENSE_PENDING)
        .expect("create size-test pending");
    let oversized = vec![0_u8; 1024 * 1024 + 1];
    assert_eq!(
        first
            .write_all(LICENSE_PENDING, &oversized)
            .expect_err("write limit must be enforced")
            .kind,
        StoreErrorKind::Permanent
    );
    assert_eq!(
        first
            .read_limited(LICENSE_PENDING, 1024 * 1024)
            .expect("failed write must close its private pending handle"),
        Some(Vec::new())
    );
    assert!(first
        .remove_if_exists(LICENSE_PENDING)
        .expect("cleanup size-test pending"));

    first
        .create_new(ACTIVATION_PENDING)
        .expect("create activation size-test pending");
    assert_eq!(
        first
            .write_all(
                ACTIVATION_PENDING,
                &vec![0_u8; MAX_ACTIVATION_RECORD_BYTES + 1],
            )
            .expect_err("activation metadata write limit must be enforced")
            .kind,
        StoreErrorKind::Permanent
    );
    assert!(first
        .remove_if_exists(ACTIVATION_PENDING)
        .expect("cleanup activation size-test pending"));

    let unwind = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let _guard = first.try_writer_lock().expect("panic-test writer lock");
        first
            .create_new(LICENSE_PENDING)
            .expect("panic-test create pending");
        first
            .write_all(LICENSE_PENDING, b"recoverable")
            .expect("panic-test write pending");
        first
            .fsync_file(LICENSE_PENDING)
            .expect("panic-test flush pending");
        panic!("simulated unwinding between checkpoint operations");
    }));
    assert!(unwind.is_err());
    drop(
        second
            .try_writer_lock()
            .expect("RAII writer lock must recover after unwind"),
    );
    assert_eq!(
        first
            .read_limited(LICENSE_PENDING, 1024)
            .expect("retained pending must be readable after unwind"),
        Some(b"recoverable".to_vec())
    );
    assert!(first
        .remove_if_exists(LICENSE_PENDING)
        .expect("retained pending must be removable after unwind"));

    fs::create_dir(store_root.join(POLICY_PENDING)).expect("directory at artifact path");
    assert_eq!(
        first
            .read_limited(POLICY_PENDING, 1024)
            .expect_err("directory at an artifact path must fail closed")
            .kind,
        StoreErrorKind::Permanent
    );
}

#[test]
fn reparse_artifact_is_rejected_before_read() {
    use std::os::windows::fs::symlink_file;

    let root = TestDirectory::new("reparse-artifact").expect("temporary test directory");
    let store = WindowsDurableStore::open(root.path()).expect("store");
    let outside = root.path().join("outside.bin");
    fs::write(&outside, b"outside").expect("outside target");
    let link = root.path().join("license-core").join(LICENSE_ACTIVE);
    symlink_file(&outside, &link).expect("create file symlink for reparse test");

    assert_eq!(
        store
            .read_limited(LICENSE_ACTIVE, 1024)
            .expect_err("reparse artifact must be rejected")
            .kind,
        StoreErrorKind::Permanent
    );
}

#[test]
fn missing_leaf_is_created_but_reparse_root_is_rejected() {
    use std::os::windows::fs::symlink_dir;

    let parent = TestDirectory::new("root-security").expect("temporary test directory");
    let app_data = parent.path().join("app-data");
    fs::create_dir(&app_data).expect("existing trusted app-data base");
    let store = WindowsDurableStore::open(&app_data).expect("secure leaf creation");
    assert!(app_data.join("license-core").is_dir());
    drop(store);

    let target = parent.path().join("target");
    fs::create_dir(&target).expect("reparse target");
    let link = parent.path().join("linked-app-data");
    symlink_dir(&target, &link).expect("create directory symlink for reparse test");
    assert_eq!(
        WindowsDurableStore::open(&link)
            .expect_err("reparse root must be rejected")
            .kind,
        StoreErrorKind::Permanent
    );
}
