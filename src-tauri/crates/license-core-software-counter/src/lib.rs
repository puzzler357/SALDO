#![cfg_attr(not(windows), forbid(unsafe_code))]

use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use std::sync::Arc;

use license_core_platform::{
    CapabilityProbe, CounterHandle, CounterReleaseReceipt, CounterSlot, CreatedCounter,
    IdentifiedProvider, PermanentCode, ProviderError, ProvisionOutcome,
    RollbackCapabilityObservation, RollbackCounterProvider, RollbackCounterSlotFactory,
    RollbackProtection, TransientCode,
};
use zeroize::Zeroizing;

const PROVIDER_ID: &str = "windows-dpapi-software-counter";
const RECORD_MAGIC: &[u8; 8] = b"LCSWC01\0";
const RECORD_VERSION: u16 = 1;
const MAX_RECORD_BYTES: u64 = 1024 * 1024;
const ACTIVE_FILE: &str = "counter.bin";
const LOCK_FILE: &str = "counter.lock";
const DPAPI_ENTROPY: &[u8] = b"license-core/software-counter/dpapi/v1";

#[derive(Debug, Clone)]
pub struct DpapiCounterConfig {
    pub directory: PathBuf,
    pub machine_scope: bool,
}

#[derive(Debug)]
pub struct DpapiSoftwareCounterProvider {
    config: DpapiCounterConfig,
}

impl DpapiSoftwareCounterProvider {
    pub fn new(config: DpapiCounterConfig) -> Result<Self, ProviderError> {
        if config.directory.as_os_str().is_empty() || !config.directory.is_absolute() {
            return Err(permanent(
                PermanentCode::Unsupported,
                "software-counter directory must be absolute",
            ));
        }
        if config.machine_scope {
            return Err(permanent(
                PermanentCode::Unsupported,
                "machine-scope DPAPI cannot protect a per-user rollback counter",
            ));
        }
        Ok(Self { config })
    }

    fn active_path(&self) -> PathBuf {
        self.config.directory.join(ACTIVE_FILE)
    }

    fn ensure_directory(&self) -> Result<(), ProviderError> {
        reject_reparse_ancestors(&self.config.directory)?;
        fs::create_dir_all(&self.config.directory).map_err(io_transient)?;
        reject_reparse_ancestors(&self.config.directory)
    }

    fn lock(&self) -> Result<File, ProviderError> {
        self.ensure_directory()?;
        let lock = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(self.config.directory.join(LOCK_FILE))
            .map_err(io_transient)?;
        lock.try_lock().map_err(|error| {
            ProviderError::transient(
                TransientCode::WriterBusy,
                format!("software-counter writer lock unavailable: {error}"),
            )
        })?;
        Ok(lock)
    }

    fn read_record(&self) -> Result<Record, ProviderError> {
        let path = self.active_path();
        reject_reparse_file(&path)?;
        let mut file = File::open(&path).map_err(|error| {
            if error.kind() == std::io::ErrorKind::NotFound {
                permanent(PermanentCode::CounterMissing, "software counter is missing")
            } else {
                io_transient(error)
            }
        })?;
        let metadata = file.metadata().map_err(io_transient)?;
        if !metadata.is_file() || metadata.len() > MAX_RECORD_BYTES {
            return Err(permanent(
                PermanentCode::CorruptSecureStorage,
                "software-counter record type or size is invalid",
            ));
        }
        let mut protected = Vec::with_capacity(usize::try_from(metadata.len()).map_err(|_| {
            permanent(
                PermanentCode::CorruptSecureStorage,
                "software-counter record length overflow",
            )
        })?);
        file.read_to_end(&mut protected).map_err(io_transient)?;
        let plaintext = platform::unprotect(&protected, DPAPI_ENTROPY)?;
        parse_record(&plaintext)
    }

    fn write_record(&self, record: &Record, replace: bool) -> Result<(), ProviderError> {
        let plaintext = Zeroizing::new(encode_record(record)?);
        let protected = platform::protect(&plaintext, DPAPI_ENTROPY, self.config.machine_scope)?;
        let suffix = platform::random_16()?;
        let temporary = self
            .config
            .directory
            .join(format!("counter-{}.pending", hex(&suffix)));
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(io_transient)?;
        file.write_all(&protected).map_err(io_transient)?;
        file.sync_all().map_err(io_transient)?;
        drop(file);
        let destination = self.active_path();
        if !replace && destination.exists() {
            let _ = fs::remove_file(&temporary);
            return Err(permanent(
                PermanentCode::CounterAlreadyExists,
                "software counter already exists",
            ));
        }
        if let Err(error) = platform::atomic_replace(&temporary, &destination) {
            let _ = fs::remove_file(&temporary);
            return Err(error);
        }
        Ok(())
    }

    fn validate_handle<'a>(
        &self,
        handle: &'a CounterHandle,
    ) -> Result<(&'a str, &'a str), ProviderError> {
        if handle.provider() != PROVIDER_ID {
            return Err(permanent(
                PermanentCode::CounterMissing,
                "counter handle belongs to another provider",
            ));
        }
        let (activation_id, counter_id) = handle.opaque_id().split_once('|').ok_or_else(|| {
            permanent(
                PermanentCode::CounterMissing,
                "malformed software-counter handle",
            )
        })?;
        if activation_id.is_empty() || counter_id.is_empty() || counter_id.contains('|') {
            return Err(permanent(
                PermanentCode::CounterMissing,
                "malformed software-counter handle",
            ));
        }
        Ok((activation_id, counter_id))
    }

    fn handle(activation_id: &str, counter_id: &str) -> CounterHandle {
        CounterHandle::from_provider(PROVIDER_ID, format!("{activation_id}|{counter_id}"))
    }
}

pub struct DpapiRollbackCapabilityProbe<'a> {
    provider: &'a DpapiSoftwareCounterProvider,
    activation_id: &'a str,
    counter_id: &'a str,
    counter: &'a CounterHandle,
}

impl<'a> DpapiRollbackCapabilityProbe<'a> {
    pub fn new(
        provider: &'a DpapiSoftwareCounterProvider,
        activation_id: &'a str,
        counter_id: &'a str,
        counter: &'a CounterHandle,
    ) -> Self {
        Self {
            provider,
            activation_id,
            counter_id,
            counter,
        }
    }
}

impl CapabilityProbe<RollbackCapabilityObservation> for DpapiRollbackCapabilityProbe<'_> {
    fn probe(&self) -> Result<RollbackCapabilityObservation, ProviderError> {
        let reopened = self
            .provider
            .open_counter(self.activation_id, self.counter_id)?;
        if reopened != *self.counter {
            return Err(permanent(
                PermanentCode::CorruptSecureStorage,
                "software-counter handle does not match the recorded activation context",
            ));
        }
        let counter_id = self.provider.counter_id(self.counter)?;
        if counter_id != self.counter_id {
            return Err(permanent(
                PermanentCode::CorruptSecureStorage,
                "software-counter ID does not match the recorded activation context",
            ));
        }
        let _ = self.provider.read(self.counter)?;
        // DPAPI protects record confidentiality/integrity, but this adapter
        // cannot yet prove that its caller supplied an owner-only trusted
        // storage root. Do not overclaim protected-software rollback strength.
        Ok(
            RollbackCapabilityObservation::new(RollbackProtection::None).bind_to_counter(
                self.activation_id,
                self.counter,
                counter_id,
            ),
        )
    }
}

impl RollbackCounterProvider for DpapiSoftwareCounterProvider {
    fn create_counter(&self, activation_id: &str) -> Result<CreatedCounter, ProviderError> {
        if activation_id.is_empty() || activation_id.contains('|') {
            return Err(permanent(
                PermanentCode::Unsupported,
                "activation_id is invalid",
            ));
        }
        let _lock = self.lock()?;
        if self.active_path().exists() {
            return Err(permanent(
                PermanentCode::CounterAlreadyExists,
                "software counter already exists",
            ));
        }
        let random_id = platform::random_16()?;
        let counter_id = format!("dpapi:{}", hex(&random_id));
        self.write_record(
            &Record {
                activation_id: activation_id.to_owned(),
                counter_id: counter_id.clone(),
                value: 0,
            },
            false,
        )?;
        Ok(CreatedCounter {
            handle: Self::handle(activation_id, &counter_id),
            counter_id,
        })
    }

    fn open_counter(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterHandle, ProviderError> {
        let _lock = self.lock()?;
        let record = self.read_record()?;
        if record.activation_id != activation_id || record.counter_id != counter_id {
            return Err(permanent(
                PermanentCode::CounterReset,
                "software-counter activation or counter ID mismatch",
            ));
        }
        Ok(Self::handle(activation_id, counter_id))
    }

    fn discover_counter(&self, counter_id: &str) -> Result<Option<CounterHandle>, ProviderError> {
        let _lock = self.lock()?;
        let Some(record) = self.read_record_if_present()? else {
            return Ok(None);
        };
        if record.counter_id != counter_id {
            return Ok(None);
        }
        Ok(Some(Self::handle(
            &record.activation_id,
            &record.counter_id,
        )))
    }

    fn counter_id(&self, handle: &CounterHandle) -> Result<String, ProviderError> {
        let (activation_id, counter_id) = self.validate_handle(handle)?;
        let _lock = self.lock()?;
        let record = self.read_record()?;
        if record.activation_id != activation_id || record.counter_id != counter_id {
            return Err(permanent(
                PermanentCode::CounterReset,
                "software-counter identity changed",
            ));
        }
        Ok(record.counter_id)
    }

    fn read(&self, handle: &CounterHandle) -> Result<u64, ProviderError> {
        let (activation_id, counter_id) = self.validate_handle(handle)?;
        let _lock = self.lock()?;
        let record = self.read_record()?;
        if record.activation_id != activation_id || record.counter_id != counter_id {
            return Err(permanent(
                PermanentCode::CounterReset,
                "software-counter identity changed",
            ));
        }
        Ok(record.value)
    }

    fn increment_once(&self, handle: &CounterHandle) -> Result<(), ProviderError> {
        let (activation_id, counter_id) = self.validate_handle(handle)?;
        let _lock = self.lock()?;
        let mut record = self.read_record()?;
        if record.activation_id != activation_id || record.counter_id != counter_id {
            return Err(permanent(
                PermanentCode::CounterReset,
                "software-counter identity changed",
            ));
        }
        record.value = record.value.checked_add(1).ok_or_else(|| {
            permanent(
                PermanentCode::CounterExhausted,
                "software counter is exhausted",
            )
        })?;
        self.write_record(&record, true)
    }

    fn destroy_counter(&self, handle: &CounterHandle) -> Result<(), ProviderError> {
        let (activation_id, counter_id) = self.validate_handle(handle)?;
        let _lock = self.lock()?;
        let record = self.read_record()?;
        if record.activation_id != activation_id || record.counter_id != counter_id {
            return Err(permanent(
                PermanentCode::CounterReset,
                "software-counter identity changed",
            ));
        }
        fs::remove_file(self.active_path()).map_err(io_transient)
    }
}

impl IdentifiedProvider for DpapiSoftwareCounterProvider {
    fn provider_id(&self) -> &str {
        PROVIDER_ID
    }
}

impl DpapiSoftwareCounterProvider {
    /// Reads the record without failing when the slot is absent.
    fn read_record_if_present(&self) -> Result<Option<Record>, ProviderError> {
        match self.read_record() {
            Ok(record) => Ok(Some(record)),
            Err(ProviderError::Permanent {
                code: PermanentCode::CounterMissing,
                ..
            }) => Ok(None),
            Err(other) => Err(other),
        }
    }
}

/// Gives every activation its own DPAPI-protected counter record.
///
/// One provider instance owns a single record file, so a committed activation
/// would otherwise block staging a replacement. Slots live in per-activation
/// subdirectories of the configured root, which makes provisioning naturally
/// idempotent: the record itself names the activation it belongs to.
#[derive(Debug, Clone)]
pub struct DpapiCounterSlotFactory {
    root: PathBuf,
}

impl DpapiCounterSlotFactory {
    pub fn new(root: PathBuf) -> Result<Self, ProviderError> {
        if root.as_os_str().is_empty() || !root.is_absolute() {
            return Err(permanent(
                PermanentCode::Unsupported,
                "software-counter root must be absolute",
            ));
        }
        Ok(Self { root })
    }

    fn provider_for(
        &self,
        activation_id: &str,
    ) -> Result<Arc<DpapiSoftwareCounterProvider>, ProviderError> {
        validate_activation_segment(activation_id)?;
        DpapiSoftwareCounterProvider::new(DpapiCounterConfig {
            directory: self.root.join(activation_id),
            machine_scope: false,
        })
        .map(Arc::new)
    }
}

impl IdentifiedProvider for DpapiCounterSlotFactory {
    fn provider_id(&self) -> &str {
        PROVIDER_ID
    }
}

impl RollbackCounterSlotFactory for DpapiCounterSlotFactory {
    /// Deliberately `none`: DPAPI protects the record's confidentiality and
    /// integrity, but this adapter cannot yet prove its caller supplied an
    /// owner-only trusted storage root, so it must not claim protected-software
    /// rollback strength.
    fn rollback_protection(&self) -> RollbackProtection {
        RollbackProtection::None
    }

    fn provision_slot(&self, activation_id: &str) -> Result<CounterSlot, ProviderError> {
        let provider = self.provider_for(activation_id)?;
        if let Some(record) = provider.read_record_if_present()? {
            if record.activation_id != activation_id {
                return Err(permanent(
                    PermanentCode::CounterAlreadyExists,
                    "software-counter slot belongs to another activation",
                ));
            }
            // Rediscovery after an interrupted attempt keeps the exact
            // provider-generated identity and never resets the value.
            return Ok(CounterSlot::new(
                PROVIDER_ID,
                Arc::clone(&provider) as Arc<dyn RollbackCounterProvider>,
                DpapiSoftwareCounterProvider::handle(activation_id, &record.counter_id),
                record.counter_id,
                ProvisionOutcome::Discovered,
            ));
        }
        let created = provider.create_counter(activation_id)?;
        Ok(CounterSlot::new(
            PROVIDER_ID,
            Arc::clone(&provider) as Arc<dyn RollbackCounterProvider>,
            created.handle,
            created.counter_id,
            ProvisionOutcome::Created,
        ))
    }

    fn discover_slot(&self, activation_id: &str) -> Result<Option<CounterSlot>, ProviderError> {
        let provider = self.provider_for(activation_id)?;
        let Some(record) = provider.read_record_if_present()? else {
            return Ok(None);
        };
        if record.activation_id != activation_id {
            return Ok(None);
        }
        Ok(Some(CounterSlot::new(
            PROVIDER_ID,
            Arc::clone(&provider) as Arc<dyn RollbackCounterProvider>,
            DpapiSoftwareCounterProvider::handle(activation_id, &record.counter_id),
            record.counter_id,
            ProvisionOutcome::Discovered,
        )))
    }

    fn open_slot(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterSlot, ProviderError> {
        let provider = self.provider_for(activation_id)?;
        let handle = provider.open_counter(activation_id, counter_id)?;
        Ok(CounterSlot::new(
            PROVIDER_ID,
            Arc::clone(&provider) as Arc<dyn RollbackCounterProvider>,
            handle,
            counter_id,
            ProvisionOutcome::Discovered,
        ))
    }

    fn release_slot(
        &self,
        activation_id: &str,
        counter_id: &str,
    ) -> Result<CounterReleaseReceipt, ProviderError> {
        let provider = self.provider_for(activation_id)?;
        match provider.open_counter(activation_id, counter_id) {
            Ok(handle) => provider.destroy_counter(&handle)?,
            Err(ProviderError::Permanent {
                code: PermanentCode::CounterMissing,
                ..
            }) => {}
            Err(other) => return Err(other),
        }
        CounterReleaseReceipt::from_absence_probe(
            PROVIDER_ID,
            activation_id,
            counter_id,
            provider.open_counter(activation_id, counter_id),
        )
    }
}

/// Activation IDs become one path segment, so nothing outside the lowercase
/// canonical UUID alphabet is accepted.
fn validate_activation_segment(activation_id: &str) -> Result<(), ProviderError> {
    let valid = activation_id.len() == 36
        && activation_id
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte) || byte == b'-');
    if valid {
        Ok(())
    } else {
        Err(permanent(
            PermanentCode::Unsupported,
            "activation_id is not a lowercase canonical UUID",
        ))
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Record {
    activation_id: String,
    counter_id: String,
    value: u64,
}

fn encode_record(record: &Record) -> Result<Vec<u8>, ProviderError> {
    let activation = record.activation_id.as_bytes();
    let counter_id = record.counter_id.as_bytes();
    let activation_length = u16::try_from(activation.len())
        .map_err(|_| permanent(PermanentCode::Unsupported, "activation_id is too long"))?;
    let counter_length = u16::try_from(counter_id.len())
        .map_err(|_| permanent(PermanentCode::Unsupported, "counter_id is too long"))?;
    let mut bytes = Vec::with_capacity(22 + activation.len() + counter_id.len());
    bytes.extend_from_slice(RECORD_MAGIC);
    bytes.extend_from_slice(&RECORD_VERSION.to_be_bytes());
    bytes.extend_from_slice(&activation_length.to_be_bytes());
    bytes.extend_from_slice(activation);
    bytes.extend_from_slice(&counter_length.to_be_bytes());
    bytes.extend_from_slice(counter_id);
    bytes.extend_from_slice(&record.value.to_be_bytes());
    Ok(bytes)
}

fn parse_record(bytes: &[u8]) -> Result<Record, ProviderError> {
    let mut cursor = Cursor::new(bytes);
    if cursor.take(8)? != RECORD_MAGIC {
        return Err(corrupt("software-counter record magic mismatch"));
    }
    if cursor.u16()? != RECORD_VERSION {
        return Err(corrupt("unsupported software-counter record version"));
    }
    let activation_length = usize::from(cursor.u16()?);
    let activation_id = parse_text(cursor.take(activation_length)?, "activation_id")?;
    let counter_length = usize::from(cursor.u16()?);
    let counter_id = parse_text(cursor.take(counter_length)?, "counter_id")?;
    let value = cursor.u64()?;
    if cursor.remaining() != 0
        || activation_id.is_empty()
        || activation_id.contains('|')
        || !counter_id.starts_with("dpapi:")
        || counter_id.len() != 38
    {
        return Err(corrupt("software-counter record schema mismatch"));
    }
    Ok(Record {
        activation_id,
        counter_id,
        value,
    })
}

fn parse_text(bytes: &[u8], field: &str) -> Result<String, ProviderError> {
    let value =
        std::str::from_utf8(bytes).map_err(|_| corrupt(&format!("{field} is not UTF-8")))?;
    if !value.is_ascii() {
        return Err(corrupt(&format!("{field} is not ASCII")));
    }
    Ok(value.to_owned())
}

struct Cursor<'a> {
    bytes: &'a [u8],
    position: usize,
}

impl<'a> Cursor<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, position: 0 }
    }

    fn take(&mut self, length: usize) -> Result<&'a [u8], ProviderError> {
        let end = self
            .position
            .checked_add(length)
            .ok_or_else(|| corrupt("software-counter record offset overflow"))?;
        let value = self
            .bytes
            .get(self.position..end)
            .ok_or_else(|| corrupt("software-counter record is truncated"))?;
        self.position = end;
        Ok(value)
    }

    fn u16(&mut self) -> Result<u16, ProviderError> {
        let bytes: [u8; 2] = self
            .take(2)?
            .try_into()
            .map_err(|_| corrupt("truncated u16"))?;
        Ok(u16::from_be_bytes(bytes))
    }

    fn u64(&mut self) -> Result<u64, ProviderError> {
        let bytes: [u8; 8] = self
            .take(8)?
            .try_into()
            .map_err(|_| corrupt("truncated u64"))?;
        Ok(u64::from_be_bytes(bytes))
    }

    fn remaining(&self) -> usize {
        self.bytes.len().saturating_sub(self.position)
    }
}

fn reject_reparse_ancestors(path: &Path) -> Result<(), ProviderError> {
    for ancestor in path.ancestors() {
        if ancestor.exists() {
            reject_reparse_file(ancestor)?;
        }
    }
    Ok(())
}

fn reject_reparse_file(path: &Path) -> Result<(), ProviderError> {
    let metadata = match fs::symlink_metadata(path) {
        Ok(value) => value,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(io_transient(error)),
    };
    if metadata.file_type().is_symlink() || platform::is_reparse_point(&metadata) {
        return Err(permanent(
            PermanentCode::CorruptSecureStorage,
            "reparse/symlink traversal is forbidden",
        ));
    }
    Ok(())
}

fn hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        output.push(char::from(HEX[usize::from(byte >> 4)]));
        output.push(char::from(HEX[usize::from(byte & 0x0f)]));
    }
    output
}

fn io_transient(error: std::io::Error) -> ProviderError {
    ProviderError::transient(
        TransientCode::TemporaryIo,
        format!("counter I/O failed: {error}"),
    )
}

fn permanent(code: PermanentCode, detail: impl Into<String>) -> ProviderError {
    ProviderError::permanent(code, detail)
}

fn corrupt(detail: &str) -> ProviderError {
    permanent(PermanentCode::CorruptSecureStorage, detail)
}

#[cfg(windows)]
mod platform {
    use std::ffi::{c_void, OsStr};
    use std::fs::Metadata;
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::fs::MetadataExt;
    use std::path::Path;
    use std::ptr;
    use std::slice;

    use license_core_platform::{PermanentCode, ProviderError, TransientCode};
    use zeroize::Zeroizing;

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;
    const CRYPTPROTECT_LOCAL_MACHINE: u32 = 0x4;
    const BCRYPT_USE_SYSTEM_PREFERRED_RNG: u32 = 0x2;
    const MOVEFILE_REPLACE_EXISTING: u32 = 0x1;
    const MOVEFILE_WRITE_THROUGH: u32 = 0x8;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

    #[repr(C)]
    struct DataBlob {
        size: u32,
        data: *mut u8,
    }

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            input: *const DataBlob,
            description: *const u16,
            entropy: *const DataBlob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            output: *mut DataBlob,
        ) -> i32;
        fn CryptUnprotectData(
            input: *const DataBlob,
            description: *mut *mut u16,
            entropy: *const DataBlob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            output: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(memory: *mut c_void) -> *mut c_void;
        fn MoveFileExW(existing: *const u16, replacement: *const u16, flags: u32) -> i32;
        fn GetLastError() -> u32;
    }

    #[link(name = "bcrypt")]
    extern "system" {
        fn BCryptGenRandom(algorithm: usize, buffer: *mut u8, length: u32, flags: u32) -> i32;
    }

    pub(super) fn protect(
        plaintext: &[u8],
        entropy: &[u8],
        machine_scope: bool,
    ) -> Result<Vec<u8>, ProviderError> {
        crypt(plaintext, entropy, machine_scope, true).map(|value| value.to_vec())
    }

    pub(super) fn unprotect(
        protected: &[u8],
        entropy: &[u8],
    ) -> Result<Zeroizing<Vec<u8>>, ProviderError> {
        crypt(protected, entropy, false, false)
    }

    fn crypt(
        input: &[u8],
        entropy: &[u8],
        machine_scope: bool,
        protect: bool,
    ) -> Result<Zeroizing<Vec<u8>>, ProviderError> {
        let input_size = u32::try_from(input.len()).map_err(|_| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "DPAPI input is too large",
            )
        })?;
        let entropy_size = u32::try_from(entropy.len()).map_err(|_| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "DPAPI entropy is too large",
            )
        })?;
        let input_blob = DataBlob {
            size: input_size,
            data: input.as_ptr().cast_mut(),
        };
        let entropy_blob = DataBlob {
            size: entropy_size,
            data: entropy.as_ptr().cast_mut(),
        };
        let mut output = DataBlob {
            size: 0,
            data: ptr::null_mut(),
        };
        let flags = CRYPTPROTECT_UI_FORBIDDEN
            | if machine_scope {
                CRYPTPROTECT_LOCAL_MACHINE
            } else {
                0
            };
        // SAFETY: all DATA_BLOB pointers describe live slices and output is initialized by DPAPI.
        let success = unsafe {
            if protect {
                CryptProtectData(
                    &input_blob,
                    ptr::null(),
                    &entropy_blob,
                    ptr::null_mut(),
                    ptr::null_mut(),
                    flags,
                    &mut output,
                )
            } else {
                CryptUnprotectData(
                    &input_blob,
                    ptr::null_mut(),
                    &entropy_blob,
                    ptr::null_mut(),
                    ptr::null_mut(),
                    flags,
                    &mut output,
                )
            }
        };
        if success == 0 || output.data.is_null() {
            // SAFETY: GetLastError has no preconditions.
            let code = unsafe { GetLastError() };
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                format!("DPAPI operation failed with Windows error {code}"),
            ));
        }
        let output_length = match usize::try_from(output.size) {
            Ok(value) => value,
            Err(_) => {
                // SAFETY: DPAPI allocated output.data and it must be released on this error path.
                let _ = unsafe { LocalFree(output.data.cast()) };
                return Err(ProviderError::permanent(
                    PermanentCode::CorruptSecureStorage,
                    "DPAPI output length overflow",
                ));
            }
        };
        // SAFETY: DPAPI returned output.data/output.size and owns it until LocalFree.
        let bytes = unsafe {
            let copy = slice::from_raw_parts(output.data, output_length).to_vec();
            let _ = LocalFree(output.data.cast());
            copy
        };
        Ok(Zeroizing::new(bytes))
    }

    pub(super) fn random_16() -> Result<[u8; 16], ProviderError> {
        let mut bytes = [0_u8; 16];
        // SAFETY: buffer points to a live 16-byte array and system-preferred RNG needs no handle.
        let status =
            unsafe { BCryptGenRandom(0, bytes.as_mut_ptr(), 16, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
        if status < 0 {
            return Err(ProviderError::transient(
                TransientCode::TemporaryIo,
                format!("BCryptGenRandom failed with NTSTATUS 0x{status:08x}"),
            ));
        }
        Ok(bytes)
    }

    pub(super) fn atomic_replace(source: &Path, destination: &Path) -> Result<(), ProviderError> {
        let source = wide(source.as_os_str());
        let destination = wide(destination.as_os_str());
        // SAFETY: both pointers are NUL-terminated UTF-16 strings valid for this call.
        if unsafe {
            MoveFileExW(
                source.as_ptr(),
                destination.as_ptr(),
                MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
            )
        } == 0
        {
            // SAFETY: GetLastError has no preconditions.
            let code = unsafe { GetLastError() };
            return Err(ProviderError::transient(
                TransientCode::TemporaryIo,
                format!("atomic counter replace failed with Windows error {code}"),
            ));
        }
        Ok(())
    }

    pub(super) fn is_reparse_point(metadata: &Metadata) -> bool {
        metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
    }

    fn wide(value: &OsStr) -> Vec<u16> {
        value.encode_wide().chain(Some(0)).collect()
    }
}

#[cfg(not(windows))]
mod platform {
    use std::fs::Metadata;
    use std::path::Path;

    use license_core_platform::{PermanentCode, ProviderError};
    use zeroize::Zeroizing;

    fn unsupported() -> ProviderError {
        ProviderError::permanent(
            PermanentCode::Unsupported,
            "DPAPI software counter is only available on Windows",
        )
    }

    pub(super) fn protect(
        _plaintext: &[u8],
        _entropy: &[u8],
        _machine_scope: bool,
    ) -> Result<Vec<u8>, ProviderError> {
        Err(unsupported())
    }

    pub(super) fn unprotect(
        _protected: &[u8],
        _entropy: &[u8],
    ) -> Result<Zeroizing<Vec<u8>>, ProviderError> {
        Err(unsupported())
    }

    pub(super) fn random_16() -> Result<[u8; 16], ProviderError> {
        Err(unsupported())
    }

    pub(super) fn atomic_replace(_source: &Path, _destination: &Path) -> Result<(), ProviderError> {
        Err(unsupported())
    }

    pub(super) fn is_reparse_point(_metadata: &Metadata) -> bool {
        false
    }
}
