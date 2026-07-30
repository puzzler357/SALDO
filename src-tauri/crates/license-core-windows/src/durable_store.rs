use std::collections::BTreeMap;
use std::ffi::c_void;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom, Write};
use std::mem::{offset_of, size_of};
use std::os::windows::ffi::OsStrExt;
use std::os::windows::fs::MetadataExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle};
use std::path::{Component, Path, PathBuf, Prefix};
use std::ptr;
use std::sync::{Mutex, MutexGuard};

use license_core::storage::{DurableStore, StoreError, StoreErrorKind, WriterGuard};
use license_core::{
    MAX_ACTIVATION_INTENT_BYTES, MAX_ACTIVATION_PENDING_SENTINEL_BYTES, MAX_ACTIVATION_RECORD_BYTES,
};
use windows_sys::Win32::Foundation::{
    CloseHandle, GetLastError, LocalFree, ERROR_ACCESS_DENIED, ERROR_ALREADY_EXISTS,
    ERROR_FILE_EXISTS, ERROR_FILE_NOT_FOUND, ERROR_INSUFFICIENT_BUFFER, ERROR_INVALID_FUNCTION,
    ERROR_INVALID_HANDLE, ERROR_LOCK_VIOLATION, ERROR_NOT_SUPPORTED, ERROR_PATH_NOT_FOUND,
    ERROR_SHARING_VIOLATION, GENERIC_READ, GENERIC_WRITE, HANDLE, INVALID_HANDLE_VALUE,
};
use windows_sys::Win32::Security::Authorization::{
    ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW, GetSecurityInfo,
    SetSecurityInfo, SDDL_REVISION_1, SE_FILE_OBJECT,
};
use windows_sys::Win32::Security::{
    GetSecurityDescriptorDacl, GetTokenInformation, TokenUser, ACL, DACL_SECURITY_INFORMATION,
    OWNER_SECURITY_INFORMATION, PROTECTED_DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, PSID,
    SECURITY_ATTRIBUTES, TOKEN_QUERY, TOKEN_USER,
};
use windows_sys::Win32::Storage::FileSystem::{
    CreateDirectoryW, CreateFileW, FileDispositionInfo, FileRenameInfo, FlushFileBuffers,
    GetDriveTypeW, LockFileEx, SetFileInformationByHandle, UnlockFileEx, CREATE_NEW, DELETE,
    FILE_ATTRIBUTE_NORMAL, FILE_ATTRIBUTE_REPARSE_POINT, FILE_DISPOSITION_INFO,
    FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_FLAG_WRITE_THROUGH,
    FILE_READ_ATTRIBUTES, FILE_RENAME_INFO, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE,
    LOCKFILE_EXCLUSIVE_LOCK, LOCKFILE_FAIL_IMMEDIATELY, OPEN_ALWAYS, OPEN_EXISTING,
};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
use windows_sys::Win32::System::IO::OVERLAPPED;

const LOCK_FILE: &str = "writer.lock";
const STORE_DIRECTORY: &str = "license-core";
const DRIVE_FIXED: u32 = 3;
const READ_CONTROL: u32 = 0x0002_0000;
const WRITE_DAC: u32 = 0x0004_0000;
const MAX_LICENSE_OR_STATE_BYTES: usize = 1024 * 1024;
const MAX_POLICY_BYTES: usize = 16 * 1024 * 1024;

/// Windows implementation of the License Core artifact store.
///
/// The root is a per-user, local fixed-disk app-data directory. Artifact paths
/// are an exact allowlist and never leave this directory. The implementation
/// uses a protected DACL, handle-level owner/reparse checks, create-new files,
/// file flushes, and write-through replacement.
pub struct WindowsDurableStore {
    root: PathBuf,
    current_user_sid: String,
    pending_handles: Mutex<BTreeMap<String, PendingFile>>,
    root_handle: File,
    _path_guards: Vec<File>,
}

struct PendingFile {
    file: File,
    synced: bool,
}

impl std::fmt::Debug for WindowsDurableStore {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("WindowsDurableStore")
            .field("root", &"<redacted-app-data-path>")
            .finish_non_exhaustive()
    }
}

impl WindowsDurableStore {
    /// Opens the dedicated `license-core` child of a trusted platform app-data
    /// directory. The app-data directory must already exist.
    pub fn open(app_data_directory: impl AsRef<Path>) -> Result<Self, StoreError> {
        let app_data_directory = app_data_directory.as_ref();
        validate_app_data_path(app_data_directory)?;
        ensure_fixed_disk(app_data_directory)?;
        let current_user_sid = current_user_sid()?;
        let path_guards = open_path_guards(app_data_directory)?;
        let app_data_handle = path_guards
            .last()
            .ok_or_else(|| permanent("platform app-data path has no stable directory handle"))?;
        verify_directory(app_data_handle, "platform app-data directory")?;
        if owner_sid_string(app_data_handle)? != current_user_sid {
            return Err(permanent(
                "platform app-data directory owner differs from the current app user",
            ));
        }

        let root = app_data_directory.join(STORE_DIRECTORY);
        ensure_store_directory(&root, &current_user_sid)?;

        // First acquire only metadata/DACL access. This stable no-delete-share
        // handle lets us verify ownership before changing an existing DACL.
        let security_handle = open_directory_path(
            &root,
            READ_CONTROL | WRITE_DAC | FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
        )?;
        verify_directory(&security_handle, "durable-store root")?;
        if owner_sid_string(&security_handle)? != current_user_sid {
            return Err(permanent(
                "license-core object owner differs from the current app user",
            ));
        }
        apply_protected_dacl_for_user(&security_handle, &current_user_sid)?;
        let root_handle = open_directory_path(
            &root,
            GENERIC_READ | GENERIC_WRITE | READ_CONTROL | WRITE_DAC,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
        )?;

        let store = Self {
            root,
            current_user_sid,
            pending_handles: Mutex::new(BTreeMap::new()),
            root_handle,
            _path_guards: path_guards,
        };
        store.verify_directory_handle(&store.root_handle)?;
        store.verify_owner(&store.root_handle)?;
        store.apply_protected_dacl(&store.root_handle)?;
        Ok(store)
    }

    fn lock_pending(&self) -> Result<MutexGuard<'_, BTreeMap<String, PendingFile>>, StoreError> {
        self.pending_handles
            .lock()
            .map_err(|_| permanent("durable-store pending-handle registry is unavailable"))
    }

    fn artifact_path(&self, name: &str) -> Result<PathBuf, StoreError> {
        validate_artifact_name(name)?;
        Ok(self.root.join(name))
    }

    fn ensure_root(&self) -> Result<(), StoreError> {
        self.verify_directory_handle(&self.root_handle)?;
        self.verify_owner(&self.root_handle)
    }

    fn open_existing_artifact(
        &self,
        name: &str,
        access: u32,
        share_mode: u32,
    ) -> Result<Option<File>, StoreError> {
        self.ensure_root()?;
        let path = self.artifact_path(name)?;
        let Some(security_handle) = open_artifact_path(
            &path,
            READ_CONTROL | WRITE_DAC | FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        )?
        else {
            return Ok(None);
        };
        self.verify_artifact_handle(&security_handle)?;
        self.verify_owner(&security_handle)?;
        self.apply_protected_dacl(&security_handle)?;

        let file = open_artifact_path(
            &path,
            access | READ_CONTROL | WRITE_DAC | FILE_READ_ATTRIBUTES,
            share_mode,
        )?
        .ok_or_else(|| {
            permanent(format!(
                "license artifact disappeared while opening: {name}"
            ))
        })?;
        self.verify_artifact_handle(&file)?;
        self.verify_owner(&file)?;
        self.apply_protected_dacl(&file)?;
        Ok(Some(file))
    }

    fn create_artifact(&self, name: &str) -> Result<File, StoreError> {
        self.ensure_root()?;
        let path = self.artifact_path(name)?;
        let path = wide_path(&path)?;
        let descriptor = LocalSecurityDescriptor::for_user(&self.current_user_sid)?;
        let attributes = descriptor.security_attributes();
        // SAFETY: path and security descriptor remain live for the call. CREATE_NEW
        // and share-mode zero prevent an insecure replace/open window.
        let handle = unsafe {
            CreateFileW(
                path.as_ptr(),
                GENERIC_READ | GENERIC_WRITE | DELETE | READ_CONTROL | WRITE_DAC,
                0,
                &attributes,
                CREATE_NEW,
                FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_WRITE_THROUGH,
                ptr::null_mut(),
            )
        };
        if handle == INVALID_HANDLE_VALUE {
            // SAFETY: GetLastError has no preconditions.
            let code = unsafe { GetLastError() };
            return Err(
                if matches!(code, ERROR_ALREADY_EXISTS | ERROR_FILE_EXISTS) {
                    permanent(format!("create-new artifact already exists: {name}"))
                } else {
                    win32_error("creating license artifact", code)
                },
            );
        }
        // SAFETY: a successful CreateFileW result is an owned file handle.
        let file = unsafe { File::from_raw_handle(handle.cast()) };
        self.verify_artifact_handle(&file)?;
        self.verify_owner(&file)?;
        self.apply_protected_dacl(&file)?;
        Ok(file)
    }

    fn open_lock_file(&self) -> Result<File, StoreError> {
        self.ensure_root()?;
        let path = wide_path(&self.root.join(LOCK_FILE))?;
        let descriptor = LocalSecurityDescriptor::for_user(&self.current_user_sid)?;
        let attributes = descriptor.security_attributes();
        // First acquire a metadata-only handle so a current-user-owned legacy
        // lock file can be normalized without opening it for data access.
        let security_handle = unsafe {
            CreateFileW(
                path.as_ptr(),
                READ_CONTROL | WRITE_DAC | FILE_READ_ATTRIBUTES,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                &attributes,
                OPEN_ALWAYS,
                FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_WRITE_THROUGH,
                ptr::null_mut(),
            )
        };
        let security_handle = owned_file(security_handle, "opening writer-lock metadata")?;
        self.verify_artifact_handle(&security_handle)?;
        self.verify_owner(&security_handle)?;
        self.apply_protected_dacl(&security_handle)?;

        // Keep security_handle live until this second no-delete-share handle is
        // acquired, closing the delete/recreate split-lock window.
        let handle = unsafe {
            CreateFileW(
                path.as_ptr(),
                GENERIC_READ | GENERIC_WRITE | READ_CONTROL,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                ptr::null(),
                OPEN_EXISTING,
                FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_WRITE_THROUGH,
                ptr::null_mut(),
            )
        };
        let file = owned_file(handle, "opening writer lock")?;
        self.verify_artifact_handle(&file)?;
        self.verify_owner(&file)?;
        Ok(file)
    }

    fn verify_directory_handle(&self, file: &File) -> Result<(), StoreError> {
        let metadata = file
            .metadata()
            .map_err(|error| io_transient("reading directory metadata", error))?;
        if !metadata.is_dir() || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return Err(permanent(
                "durable-store root is not a regular non-reparse directory",
            ));
        }
        Ok(())
    }

    fn verify_artifact_handle(&self, file: &File) -> Result<(), StoreError> {
        let metadata = file
            .metadata()
            .map_err(|error| io_transient("reading artifact metadata", error))?;
        if !metadata.is_file() || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return Err(permanent(
                "license artifact is not a regular non-reparse file",
            ));
        }
        Ok(())
    }

    fn verify_owner(&self, file: &File) -> Result<(), StoreError> {
        let owner = owner_sid_string(file)?;
        if owner != self.current_user_sid {
            return Err(permanent(
                "license-core object owner differs from the current app user",
            ));
        }
        Ok(())
    }

    fn apply_protected_dacl(&self, file: &File) -> Result<(), StoreError> {
        apply_protected_dacl_for_user(file, &self.current_user_sid)
    }
}

impl DurableStore for WindowsDurableStore {
    fn try_writer_lock(&self) -> Result<Box<dyn WriterGuard + '_>, StoreError> {
        let file = self.open_lock_file()?;
        let mut overlapped = OVERLAPPED::default();
        // SAFETY: file and OVERLAPPED are live. The one-byte range is held until
        // the returned guard explicitly unlocks or closes the handle.
        let locked = unsafe {
            LockFileEx(
                raw_handle(&file),
                LOCKFILE_EXCLUSIVE_LOCK | LOCKFILE_FAIL_IMMEDIATELY,
                0,
                1,
                0,
                &mut overlapped,
            )
        };
        if locked == 0 {
            // SAFETY: GetLastError has no preconditions.
            let code = unsafe { GetLastError() };
            return Err(
                if matches!(code, ERROR_LOCK_VIOLATION | ERROR_SHARING_VIOLATION) {
                    StoreError::new(
                        StoreErrorKind::WriterBusy,
                        "license-core writer lock is busy",
                    )
                } else {
                    win32_transient("acquiring license-core writer lock", code)
                },
            );
        }
        Ok(Box::new(WindowsWriterGuard { file }))
    }

    fn read_limited(&self, path: &str, limit: usize) -> Result<Option<Vec<u8>>, StoreError> {
        let effective_limit = limit.min(maximum_artifact_bytes(path)?);
        {
            let mut pending = self.lock_pending()?;
            if let Some(retained) = pending.get_mut(path) {
                self.verify_artifact_handle(&retained.file)?;
                self.verify_owner(&retained.file)?;
                return read_bounded_file(&mut retained.file, effective_limit).map(Some);
            }
        }
        let Some(mut file) =
            self.open_existing_artifact(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE)?
        else {
            return Ok(None);
        };
        read_bounded_file(&mut file, effective_limit).map(Some)
    }

    fn create_new(&self, path: &str) -> Result<(), StoreError> {
        let mut pending = self.lock_pending()?;
        if pending.contains_key(path) {
            return Err(permanent(format!(
                "create-new artifact is already open: {path}"
            )));
        }
        let file = self.create_artifact(path)?;
        pending.insert(
            path.to_string(),
            PendingFile {
                file,
                synced: false,
            },
        );
        Ok(())
    }

    fn write_all(&self, path: &str, bytes: &[u8]) -> Result<(), StoreError> {
        let maximum = maximum_artifact_bytes(path)?;
        let mut retained = self.lock_pending()?.remove(path).ok_or_else(|| {
            permanent(format!(
                "write target was not created by this store instance: {path}"
            ))
        })?;
        if bytes.len() > maximum {
            return Err(permanent(format!(
                "license artifact exceeds its {maximum}-byte limit"
            )));
        }
        retained
            .file
            .seek(SeekFrom::Start(0))
            .map_err(|error| io_transient("seeking license artifact", error))?;
        retained
            .file
            .set_len(0)
            .map_err(|error| io_transient("truncating license artifact", error))?;
        retained
            .file
            .write_all(bytes)
            .map_err(|error| io_transient("writing license artifact", error))?;
        retained.synced = false;
        self.lock_pending()?.insert(path.to_string(), retained);
        Ok(())
    }

    fn fsync_file(&self, path: &str) -> Result<(), StoreError> {
        validate_artifact_name(path)?;
        let retained = self.lock_pending()?.remove(path);
        if let Some(mut retained) = retained {
            retained
                .file
                .sync_all()
                .map_err(|error| io_transient("flushing license artifact", error))?;
            retained.synced = true;
            if is_pending_artifact(path) {
                self.lock_pending()?.insert(path.to_string(), retained);
            }
            return Ok(());
        }
        let file = self
            .open_existing_artifact(
                path,
                GENERIC_READ | GENERIC_WRITE,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
            )?
            .ok_or_else(|| permanent(format!("flush target does not exist: {path}")))?;
        file.sync_all()
            .map_err(|error| io_transient("flushing license artifact", error))
    }

    fn rename_replace(&self, from: &str, to: &str) -> Result<(), StoreError> {
        validate_artifact_name(from)?;
        validate_artifact_name(to)?;
        self.ensure_root()?;
        let retained = self.lock_pending()?.remove(from);
        let source = if let Some(retained) = retained {
            if !retained.synced {
                self.lock_pending()?.insert(from.to_string(), retained);
                return Err(permanent(
                    "rename source must be flushed before atomic replacement",
                ));
            }
            retained.file
        } else {
            self.open_existing_artifact(from, DELETE | GENERIC_READ | GENERIC_WRITE, 0)?
                .ok_or_else(|| permanent(format!("rename source does not exist: {from}")))?
        };
        rename_by_handle(&source, &self.root, to)?;
        source
            .sync_all()
            .map_err(|error| io_transient("flushing promoted license artifact", error))?;
        self.verify_artifact_handle(&source)?;
        self.verify_owner(&source)?;
        drop(source);

        let destination = self
            .open_existing_artifact(to, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE)?
            .ok_or_else(|| {
                permanent("atomic replacement returned success without a destination")
            })?;
        self.verify_artifact_handle(&destination)
    }

    fn remove_if_exists(&self, path: &str) -> Result<bool, StoreError> {
        validate_artifact_name(path)?;
        let retained = self.lock_pending()?.remove(path);
        let file = if let Some(retained) = retained {
            retained.file
        } else {
            let Some(file) = self.open_existing_artifact(path, DELETE | GENERIC_WRITE, 0)? else {
                return Ok(false);
            };
            file
        };
        delete_by_handle(&file)?;
        file.sync_all()
            .map_err(|error| io_transient("flushing removed license artifact", error))?;
        drop(file);
        Ok(true)
    }

    fn fsync_directory(&self) -> Result<(), StoreError> {
        self.ensure_root()?;
        // SAFETY: root_handle is a valid live directory handle opened for
        // writing. A rejected metadata barrier is fail-closed: reporting
        // success here could acknowledge a counter commit whose namespace
        // updates are not durable.
        if unsafe { FlushFileBuffers(raw_handle(&self.root_handle)) } != 0 {
            return Ok(());
        }
        // SAFETY: GetLastError has no preconditions.
        let code = unsafe { GetLastError() };
        if matches!(
            code,
            ERROR_INVALID_FUNCTION
                | ERROR_ACCESS_DENIED
                | ERROR_INVALID_HANDLE
                | ERROR_NOT_SUPPORTED
        ) {
            return Err(win32_permanent(
                "filesystem does not provide the required directory metadata barrier",
                code,
            ));
        }
        Err(win32_transient(
            "flushing license-core directory metadata",
            code,
        ))
    }
}

struct WindowsWriterGuard {
    file: File,
}

impl WriterGuard for WindowsWriterGuard {}

impl Drop for WindowsWriterGuard {
    fn drop(&mut self) {
        let mut overlapped = OVERLAPPED::default();
        // SAFETY: the file handle remains live throughout the call; failure still
        // releases the byte-range lock when File is dropped immediately after.
        let _ = unsafe { UnlockFileEx(raw_handle(&self.file), 0, 1, 0, &mut overlapped) };
    }
}

struct LocalSecurityDescriptor(PSECURITY_DESCRIPTOR);

impl LocalSecurityDescriptor {
    fn for_user(user_sid: &str) -> Result<Self, StoreError> {
        let sddl =
            format!("O:{user_sid}D:P(A;OICI;FA;;;{user_sid})(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)");
        let encoded = wide_string(&sddl)?;
        let mut descriptor = ptr::null_mut();
        // SAFETY: encoded is a live NUL-terminated SDDL string and output points
        // to writable storage for the LocalAlloc-owned descriptor.
        let success = unsafe {
            ConvertStringSecurityDescriptorToSecurityDescriptorW(
                encoded.as_ptr(),
                SDDL_REVISION_1,
                &mut descriptor,
                ptr::null_mut(),
            )
        };
        if success == 0 || descriptor.is_null() {
            // SAFETY: GetLastError has no preconditions.
            let code = unsafe { GetLastError() };
            return Err(win32_permanent(
                "building protected license-core DACL",
                code,
            ));
        }
        Ok(Self(descriptor))
    }

    fn dacl(&self) -> Result<*mut ACL, StoreError> {
        let mut present = 0;
        let mut defaulted = 0;
        let mut dacl = ptr::null_mut();
        // SAFETY: self.0 is a live security descriptor and all output pointers
        // refer to initialized writable stack values.
        let success =
            unsafe { GetSecurityDescriptorDacl(self.0, &mut present, &mut dacl, &mut defaulted) };
        if success == 0 || present == 0 || dacl.is_null() {
            return Err(permanent(
                "protected license-core security descriptor has no DACL",
            ));
        }
        Ok(dacl)
    }

    fn security_attributes(&self) -> SECURITY_ATTRIBUTES {
        SECURITY_ATTRIBUTES {
            nLength: u32::try_from(size_of::<SECURITY_ATTRIBUTES>()).unwrap_or(u32::MAX),
            lpSecurityDescriptor: self.0,
            bInheritHandle: 0,
        }
    }
}

impl Drop for LocalSecurityDescriptor {
    fn drop(&mut self) {
        // SAFETY: ConvertStringSecurityDescriptor allocated self.0 with LocalAlloc.
        let _ = unsafe { LocalFree(self.0.cast()) };
    }
}

fn apply_protected_dacl_for_user(file: &File, user_sid: &str) -> Result<(), StoreError> {
    let descriptor = LocalSecurityDescriptor::for_user(user_sid)?;
    let dacl = descriptor.dacl()?;
    // SAFETY: file is live, dacl belongs to the live descriptor, and null
    // owner/group/SACL pointers mean those fields are not modified.
    let status = unsafe {
        SetSecurityInfo(
            raw_handle(file),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            ptr::null_mut(),
            ptr::null_mut(),
            dacl,
            ptr::null(),
        )
    };
    if status != 0 {
        return Err(win32_permanent(
            "applying protected license-core DACL",
            status,
        ));
    }
    Ok(())
}

fn validate_app_data_path(path: &Path) -> Result<(), StoreError> {
    if !path.is_absolute() || path.as_os_str().is_empty() {
        return Err(permanent(
            "platform app-data directory must be an absolute local path",
        ));
    }
    let mut components = path.components();
    match components.next() {
        Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::Disk(_)) => {}
        _ => {
            return Err(permanent(
                "platform app-data directory must use a local drive-letter path",
            ));
        }
    }
    let mut normal_components = 0usize;
    if components.any(|component| {
        if matches!(component, Component::Normal(_)) {
            normal_components += 1;
        }
        matches!(
            component,
            Component::ParentDir | Component::CurDir | Component::Prefix(_)
        )
    }) {
        return Err(permanent(
            "platform app-data directory contains a non-canonical path component",
        ));
    }
    if normal_components == 0 || path.file_name().is_none() {
        return Err(permanent(
            "platform app-data directory must not be a volume root",
        ));
    }
    Ok(())
}

fn open_path_guards(path: &Path) -> Result<Vec<File>, StoreError> {
    let mut paths: Vec<_> = path.ancestors().map(Path::to_path_buf).collect();
    paths.reverse();
    let mut guards = Vec::with_capacity(paths.len());
    for component_path in paths {
        let guard = open_directory_path(
            &component_path,
            READ_CONTROL | FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
        )?;
        verify_directory(&guard, "platform app-data path component")?;
        guards.push(guard);
    }
    Ok(guards)
}

fn ensure_store_directory(root: &Path, user_sid: &str) -> Result<(), StoreError> {
    if root.file_name().and_then(|name| name.to_str()) != Some(STORE_DIRECTORY) {
        return Err(permanent(
            "durable-store root must be the dedicated license-core directory",
        ));
    }
    let path = wide_path(root)?;
    let descriptor = LocalSecurityDescriptor::for_user(user_sid)?;
    let attributes = descriptor.security_attributes();
    // SAFETY: path and descriptor remain live throughout CreateDirectoryW.
    let created = unsafe { CreateDirectoryW(path.as_ptr(), &attributes) };
    if created == 0 {
        // SAFETY: GetLastError has no preconditions.
        let code = unsafe { GetLastError() };
        if code != ERROR_ALREADY_EXISTS {
            return Err(win32_error(
                "creating dedicated license-core directory",
                code,
            ));
        }
    }
    Ok(())
}

fn open_directory_path(path: &Path, access: u32, share_mode: u32) -> Result<File, StoreError> {
    let path = wide_path(path)?;
    // SAFETY: path is a live NUL-terminated UTF-16 buffer and the flags request
    // the directory object itself rather than traversing a leaf reparse point.
    let handle = unsafe {
        CreateFileW(
            path.as_ptr(),
            access,
            share_mode,
            ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            ptr::null_mut(),
        )
    };
    owned_file(handle, "opening stable directory path")
}

fn open_artifact_path(
    path: &Path,
    access: u32,
    share_mode: u32,
) -> Result<Option<File>, StoreError> {
    let path = wide_path(path)?;
    // SAFETY: path is a live NUL-terminated UTF-16 buffer. OPEN_REPARSE_POINT
    // makes a leaf link itself observable and rejectable by handle metadata.
    let handle = unsafe {
        CreateFileW(
            path.as_ptr(),
            access,
            share_mode,
            ptr::null(),
            OPEN_EXISTING,
            FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT,
            ptr::null_mut(),
        )
    };
    if handle == INVALID_HANDLE_VALUE {
        // SAFETY: GetLastError has no preconditions.
        let code = unsafe { GetLastError() };
        if matches!(code, ERROR_FILE_NOT_FOUND | ERROR_PATH_NOT_FOUND) {
            return Ok(None);
        }
        return Err(win32_error("opening license artifact", code));
    }
    // SAFETY: a successful CreateFileW result is an owned file handle.
    Ok(Some(unsafe { File::from_raw_handle(handle.cast()) }))
}

fn verify_directory(file: &File, description: &str) -> Result<(), StoreError> {
    let metadata = file
        .metadata()
        .map_err(|error| io_transient("reading directory metadata", error))?;
    if !metadata.is_dir() || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err(permanent(format!(
            "{description} is not a regular non-reparse directory"
        )));
    }
    Ok(())
}

fn read_bounded_file(file: &mut File, effective_limit: usize) -> Result<Vec<u8>, StoreError> {
    let metadata = file
        .metadata()
        .map_err(|error| io_transient("reading artifact length", error))?;
    if metadata.len() > effective_limit as u64 {
        return Err(permanent(format!(
            "license artifact exceeds its {effective_limit}-byte limit"
        )));
    }
    let read_limit = effective_limit
        .checked_add(1)
        .ok_or_else(|| permanent("artifact read limit overflow"))?;
    let mut bytes = Vec::with_capacity(
        usize::try_from(metadata.len())
            .map_err(|_| permanent("artifact length does not fit memory size"))?,
    );
    file.seek(SeekFrom::Start(0))
        .map_err(|error| io_transient("seeking license artifact for read", error))?;
    file.take(read_limit as u64)
        .read_to_end(&mut bytes)
        .map_err(|error| io_transient("reading license artifact", error))?;
    if bytes.len() > effective_limit {
        return Err(permanent(format!(
            "license artifact exceeds its {effective_limit}-byte limit"
        )));
    }
    Ok(bytes)
}

fn rename_by_handle(file: &File, root: &Path, to: &str) -> Result<(), StoreError> {
    validate_artifact_name(to)?;
    let file_name: Vec<u16> = root.join(to).as_os_str().encode_wide().collect();
    let name_bytes = file_name
        .len()
        .checked_mul(size_of::<u16>())
        .ok_or_else(|| permanent("rename target length overflow"))?;
    let header_bytes = offset_of!(FILE_RENAME_INFO, FileName);
    let buffer_bytes = header_bytes
        .checked_add(name_bytes)
        .and_then(|value| value.checked_add(size_of::<u16>()))
        .ok_or_else(|| permanent("rename information buffer overflow"))?;
    let words = buffer_bytes
        .checked_add(size_of::<usize>() - 1)
        .ok_or_else(|| permanent("rename information alignment overflow"))?
        / size_of::<usize>();
    let mut storage = vec![0usize; words];
    let info = storage.as_mut_ptr().cast::<FILE_RENAME_INFO>();
    let name_length =
        u32::try_from(name_bytes).map_err(|_| permanent("rename target is too long"))?;
    let buffer_length =
        u32::try_from(buffer_bytes).map_err(|_| permanent("rename buffer is too long"))?;
    // SAFETY: storage is usize-aligned and large enough for the fixed header,
    // UTF-16 target path, and a defensive trailing NUL. RootDirectory is null
    // because the Win32 API accepts the full path; every ancestor remains held
    // without delete sharing for the store lifetime.
    let renamed = unsafe {
        (*info).Anonymous.ReplaceIfExists = true;
        (*info).RootDirectory = ptr::null_mut();
        (*info).FileNameLength = name_length;
        ptr::copy_nonoverlapping(
            file_name.as_ptr(),
            ptr::addr_of_mut!((*info).FileName).cast::<u16>(),
            file_name.len(),
        );
        SetFileInformationByHandle(
            raw_handle(file),
            FileRenameInfo,
            storage.as_ptr().cast(),
            buffer_length,
        )
    };
    if renamed == 0 {
        // SAFETY: GetLastError has no preconditions.
        return Err(win32_error(
            "atomically replacing license artifact",
            unsafe { GetLastError() },
        ));
    }
    Ok(())
}

fn delete_by_handle(file: &File) -> Result<(), StoreError> {
    let disposition = FILE_DISPOSITION_INFO { DeleteFile: true };
    let length = u32::try_from(size_of::<FILE_DISPOSITION_INFO>())
        .map_err(|_| permanent("file disposition size overflow"))?;
    // SAFETY: file is a live verified handle opened with DELETE access and
    // disposition is a correctly sized initialized input structure.
    if unsafe {
        SetFileInformationByHandle(
            raw_handle(file),
            FileDispositionInfo,
            ptr::addr_of!(disposition).cast(),
            length,
        )
    } == 0
    {
        // SAFETY: GetLastError has no preconditions.
        return Err(win32_error("removing license artifact by handle", unsafe {
            GetLastError()
        }));
    }
    Ok(())
}

fn ensure_fixed_disk(path: &Path) -> Result<(), StoreError> {
    let prefix = match path.components().next() {
        Some(Component::Prefix(prefix)) => prefix,
        _ => return Err(permanent("durable-store root has no local drive prefix")),
    };
    let drive = match prefix.kind() {
        Prefix::Disk(letter) => format!("{}:\\", char::from(letter)),
        _ => return Err(permanent("durable-store root is not a local drive path")),
    };
    let drive = wide_string(&drive)?;
    // SAFETY: drive is a live NUL-terminated root path.
    if unsafe { GetDriveTypeW(drive.as_ptr()) } != DRIVE_FIXED {
        return Err(permanent(
            "license-core artifacts require a local fixed disk",
        ));
    }
    Ok(())
}

fn validate_artifact_name(name: &str) -> Result<(), StoreError> {
    let known = matches!(
        name,
        "activation.json"
            | "activation.intent"
            | "activation.pending"
            | "activation.pending.sentinel"
            | "license.dat"
            | "license.pending"
            | "policy.bundle"
            | "policy.pending"
    );
    if known || valid_state_name(name) {
        return Ok(());
    }
    Err(permanent(
        "artifact name is outside the license-core allowlist",
    ))
}

/// Artifacts written create-new and retained until promotion or removal.
///
/// `activation.intent` belongs here even though it is never renamed: it is
/// created fresh, flushed, and later removed, so it needs the same retained
/// handle discipline as a pending record. The pending sentinel is similarly
/// create-new, flushed, and removed after the commit.
fn is_pending_artifact(name: &str) -> bool {
    matches!(
        name,
        "activation.intent"
            | "activation.pending"
            | "activation.pending.sentinel"
            | "license.pending"
            | "policy.pending"
    ) || name
        .strip_prefix("state-")
        .is_some_and(|rest| rest.ends_with(".pending"))
}

fn valid_state_name(name: &str) -> bool {
    let Some(rest) = name.strip_prefix("state-") else {
        return false;
    };
    let uuid = rest
        .strip_suffix(".dat")
        .or_else(|| rest.strip_suffix(".pending"));
    let Some(uuid) = uuid else {
        return false;
    };
    if uuid.len() != 36 {
        return false;
    }
    let bytes = uuid.as_bytes();
    bytes[14] == b'4'
        && matches!(bytes[19], b'8'..=b'b')
        && uuid.bytes().enumerate().all(|(index, byte)| {
            if matches!(index, 8 | 13 | 18 | 23) {
                byte == b'-'
            } else {
                byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)
            }
        })
}

fn maximum_artifact_bytes(name: &str) -> Result<usize, StoreError> {
    validate_artifact_name(name)?;
    Ok(match name {
        "activation.intent" => MAX_ACTIVATION_INTENT_BYTES,
        "activation.pending.sentinel" => MAX_ACTIVATION_PENDING_SENTINEL_BYTES,
        "activation.json" | "activation.pending" => MAX_ACTIVATION_RECORD_BYTES,
        "policy.bundle" | "policy.pending" => MAX_POLICY_BYTES,
        _ => MAX_LICENSE_OR_STATE_BYTES,
    })
}

fn current_user_sid() -> Result<String, StoreError> {
    let mut token = ptr::null_mut();
    // SAFETY: GetCurrentProcess returns a pseudo-handle and token points to live
    // writable storage for the returned owned token handle.
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) } == 0 {
        // SAFETY: GetLastError has no preconditions.
        return Err(win32_permanent("opening current process token", unsafe {
            GetLastError()
        }));
    }
    let token = OwnedHandle(token);
    let mut required = 0;
    // SAFETY: the null-buffer sizing call is the documented first pass.
    let _ = unsafe { GetTokenInformation(token.0, TokenUser, ptr::null_mut(), 0, &mut required) };
    // SAFETY: GetLastError has no preconditions.
    let sizing_error = unsafe { GetLastError() };
    if required == 0 || sizing_error != ERROR_INSUFFICIENT_BUFFER {
        return Err(win32_permanent("sizing current user SID", sizing_error));
    }
    let required_usize =
        usize::try_from(required).map_err(|_| permanent("current user SID length overflow"))?;
    let words = required_usize
        .checked_add(size_of::<usize>() - 1)
        .ok_or_else(|| permanent("current user SID allocation overflow"))?
        / size_of::<usize>();
    let mut buffer = vec![0_usize; words];
    let byte_capacity = buffer
        .len()
        .checked_mul(size_of::<usize>())
        .and_then(|value| u32::try_from(value).ok())
        .ok_or_else(|| permanent("current user SID buffer overflow"))?;
    // SAFETY: buffer is aligned and has byte_capacity writable bytes.
    if unsafe {
        GetTokenInformation(
            token.0,
            TokenUser,
            buffer.as_mut_ptr().cast(),
            byte_capacity,
            &mut required,
        )
    } == 0
    {
        // SAFETY: GetLastError has no preconditions.
        return Err(win32_permanent("reading current user SID", unsafe {
            GetLastError()
        }));
    }
    // SAFETY: a successful TokenUser query begins with TOKEN_USER.
    let token_user = unsafe { &*(buffer.as_ptr().cast::<TOKEN_USER>()) };
    sid_to_string(token_user.User.Sid)
}

fn owner_sid_string(file: &File) -> Result<String, StoreError> {
    let mut owner: PSID = ptr::null_mut();
    let mut descriptor: PSECURITY_DESCRIPTOR = ptr::null_mut();
    // SAFETY: the file handle is live; requested output pointers are writable.
    let status = unsafe {
        GetSecurityInfo(
            raw_handle(file),
            SE_FILE_OBJECT,
            OWNER_SECURITY_INFORMATION,
            &mut owner,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            &mut descriptor,
        )
    };
    if status != 0 || owner.is_null() || descriptor.is_null() {
        if !descriptor.is_null() {
            // SAFETY: GetSecurityInfo allocated descriptor with LocalAlloc.
            let _ = unsafe { LocalFree(descriptor.cast()) };
        }
        return Err(win32_permanent("reading license-core object owner", status));
    }
    let result = sid_to_string(owner);
    // SAFETY: GetSecurityInfo allocated descriptor with LocalAlloc.
    let _ = unsafe { LocalFree(descriptor.cast()) };
    result
}

fn sid_to_string(sid: PSID) -> Result<String, StoreError> {
    let mut encoded = ptr::null_mut();
    // SAFETY: sid is provided by a validated token/security descriptor and the
    // output pointer receives a LocalAlloc-owned NUL-terminated string.
    if unsafe { ConvertSidToStringSidW(sid, &mut encoded) } == 0 || encoded.is_null() {
        // SAFETY: GetLastError has no preconditions.
        return Err(win32_permanent(
            "encoding Windows security identifier",
            unsafe { GetLastError() },
        ));
    }
    let mut length = 0usize;
    // Windows SID strings are far below this defensive bound.
    while length < 512 {
        // SAFETY: encoded points to a NUL-terminated LocalAlloc string.
        if unsafe { *encoded.add(length) } == 0 {
            break;
        }
        length += 1;
    }
    let result = if length == 512 {
        Err(permanent("Windows security identifier string is oversized"))
    } else {
        // SAFETY: the loop established a valid initialized UTF-16 prefix.
        String::from_utf16(unsafe { std::slice::from_raw_parts(encoded, length) })
            .map_err(|_| permanent("Windows security identifier is not valid UTF-16"))
    };
    // SAFETY: ConvertSidToStringSid allocated encoded with LocalAlloc.
    let _ = unsafe { LocalFree(encoded.cast()) };
    result
}

fn raw_handle(file: &File) -> HANDLE {
    file.as_raw_handle().cast::<c_void>()
}

fn owned_file(handle: HANDLE, operation: &str) -> Result<File, StoreError> {
    if handle == INVALID_HANDLE_VALUE {
        // SAFETY: GetLastError has no preconditions.
        return Err(win32_error(operation, unsafe { GetLastError() }));
    }
    // SAFETY: a successful CreateFileW result is an owned file handle.
    Ok(unsafe { File::from_raw_handle(handle.cast()) })
}

fn wide_path(path: &Path) -> Result<Vec<u16>, StoreError> {
    let mut encoded: Vec<u16> = path.as_os_str().encode_wide().collect();
    if encoded.contains(&0) {
        return Err(permanent("Windows path contains an embedded NUL"));
    }
    encoded.push(0);
    Ok(encoded)
}

fn wide_string(value: &str) -> Result<Vec<u16>, StoreError> {
    if value.contains('\0') {
        return Err(permanent(
            "Windows security string contains an embedded NUL",
        ));
    }
    Ok(value.encode_utf16().chain(std::iter::once(0)).collect())
}

struct OwnedHandle(HANDLE);

impl Drop for OwnedHandle {
    fn drop(&mut self) {
        if !self.0.is_null() && self.0 != INVALID_HANDLE_VALUE {
            // SAFETY: self.0 is an owned Win32 handle.
            let _ = unsafe { CloseHandle(self.0) };
        }
    }
}

fn permanent(detail: impl Into<String>) -> StoreError {
    StoreError::new(StoreErrorKind::Permanent, detail)
}

fn io_transient(operation: &str, error: std::io::Error) -> StoreError {
    StoreError::new(
        StoreErrorKind::Transient,
        format!("{operation} failed: {error}"),
    )
}

fn win32_permanent(operation: &str, code: u32) -> StoreError {
    permanent(format!("{operation} failed with Windows error {code}"))
}

fn win32_error(operation: &str, code: u32) -> StoreError {
    if matches!(code, ERROR_LOCK_VIOLATION | ERROR_SHARING_VIOLATION) {
        win32_transient(operation, code)
    } else {
        win32_permanent(operation, code)
    }
}

fn win32_transient(operation: &str, code: u32) -> StoreError {
    StoreError::new(
        StoreErrorKind::Transient,
        format!("{operation} failed with Windows error {code}"),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn artifact_allowlist_is_exact() {
        assert!(validate_artifact_name("license.dat").is_ok());
        assert!(validate_artifact_name("policy.pending").is_ok());
        assert!(validate_artifact_name("state-550e8400-e29b-41d4-a716-446655440000.dat").is_ok());
        assert!(validate_artifact_name("activation.pending").is_ok());
        assert!(validate_artifact_name("activation.intent").is_ok());
        assert!(validate_artifact_name("activation.pending.sentinel").is_ok());
        assert_eq!(
            maximum_artifact_bytes("activation.pending").expect("activation limit"),
            MAX_ACTIVATION_RECORD_BYTES
        );
        assert_eq!(
            maximum_artifact_bytes("activation.intent").expect("intent limit"),
            MAX_ACTIVATION_INTENT_BYTES
        );
        // Stage one is created fresh and later removed, so it needs the same
        // retained-handle discipline as a promotable pending record.
        assert!(is_pending_artifact("activation.intent"));
        assert!(is_pending_artifact("activation.pending.sentinel"));
        assert!(validate_artifact_name("activation.intents").is_err());
        assert!(validate_artifact_name("state-550e8400-e29b-31d4-a716-446655440000.dat").is_err());
        assert!(validate_artifact_name("../license.dat").is_err());
        assert!(validate_artifact_name("state-NUL.dat").is_err());
        assert!(
            validate_artifact_name("state-550E8400-e29b-41d4-a716-446655440000.pending").is_err()
        );
    }
}
