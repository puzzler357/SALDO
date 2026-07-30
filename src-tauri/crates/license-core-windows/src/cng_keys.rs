use std::ptr::{null, null_mut};

use license_core_platform::{
    AttestationLevel, DeviceKeyProvider, KeyAlgorithm, KeyHandle, KeyProtection, KeyPurpose,
    PermanentCode, ProviderError, RollbackProtection, SecurityCapabilities, StateSigner,
    TransientCode, Virtualization,
};
use license_protocol::{validate_uuid_v4, verify_p256_sha256_raw};
use p256::ecdsa::Signature as P256Signature;
use sha2::{Digest, Sha256};
use windows_sys::core::{HRESULT, PCWSTR};
#[cfg(test)]
use windows_sys::Win32::Foundation::NTE_EXISTS;
use windows_sys::Win32::Foundation::{
    CloseHandle, GetLastError, HANDLE, NTE_BAD_ALGID, NTE_BAD_FLAGS, NTE_BAD_KEYSET, NTE_BAD_TYPE,
    NTE_DEVICE_NOT_FOUND, NTE_DEVICE_NOT_READY, NTE_FAIL, NTE_INTERNAL_ERROR, NTE_NOT_FOUND,
    NTE_NOT_SUPPORTED, NTE_NO_KEY, NTE_NO_MEMORY, NTE_PASSWORD_CHANGE_REQUIRED, NTE_PERM,
    NTE_SILENT_CONTEXT, NTE_SYS_ERR, NTE_TEMPORARY_PROFILE, NTE_TOKEN_KEYSET_STORAGE_FULL,
    NTE_UI_REQUIRED, NTE_USER_CANCELLED, WAIT_ABANDONED, WAIT_FAILED, WAIT_OBJECT_0, WAIT_TIMEOUT,
};
#[cfg(test)]
use windows_sys::Win32::Security::Cryptography::MS_KEY_STORAGE_PROVIDER;
use windows_sys::Win32::Security::Cryptography::{
    NCryptCreatePersistedKey, NCryptDeleteKey, NCryptExportKey, NCryptFinalizeKey,
    NCryptFreeObject, NCryptGetProperty, NCryptIsAlgSupported, NCryptOpenKey,
    NCryptOpenStorageProvider, NCryptSetProperty, NCryptSignHash, BCRYPT_ECCPRIVATE_BLOB,
    BCRYPT_ECCPUBLIC_BLOB, BCRYPT_ECDSA_PUBLIC_P256_MAGIC, MS_PLATFORM_CRYPTO_PROVIDER,
    NCRYPT_ALGORITHM_PROPERTY, NCRYPT_ALLOW_SIGNING_FLAG, NCRYPT_ECC_CURVE_NAME_PROPERTY,
    NCRYPT_ECDSA_P256_ALGORITHM, NCRYPT_EXPORT_POLICY_PROPERTY, NCRYPT_HANDLE,
    NCRYPT_IMPL_HARDWARE_FLAG, NCRYPT_IMPL_SOFTWARE_FLAG, NCRYPT_IMPL_TYPE_PROPERTY,
    NCRYPT_KEY_HANDLE, NCRYPT_KEY_USAGE_PROPERTY, NCRYPT_LENGTH_PROPERTY, NCRYPT_NAME_PROPERTY,
    NCRYPT_PERSIST_FLAG, NCRYPT_PROV_HANDLE, NCRYPT_SILENT_FLAG,
};
use windows_sys::Win32::System::Threading::{CreateMutexW, ReleaseMutex, WaitForSingleObject};

const PLATFORM_PROVIDER_ID: &str = "windows-cng-p256-platform";
#[cfg(test)]
const SOFTWARE_TEST_PROVIDER_ID: &str = "windows-cng-p256-software-test";
const P256_TAG: u8 = 0x02;
const P256_COORDINATE_LENGTH: usize = 32;
const P256_PUBLIC_BLOB_LENGTH: usize = 8 + (2 * P256_COORDINATE_LENGTH);
const P256_SIGNATURE_LENGTH: usize = 64;
const MAX_CNG_PROPERTY_BYTES: u32 = 4096;
const ALIAS_MUTEX_WAIT_MILLIS: u32 = 30_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Backend {
    Platform,
    #[cfg(test)]
    SoftwareTest,
}

impl Backend {
    fn provider_name(self) -> PCWSTR {
        match self {
            Self::Platform => MS_PLATFORM_CRYPTO_PROVIDER,
            #[cfg(test)]
            Self::SoftwareTest => MS_KEY_STORAGE_PROVIDER,
        }
    }

    fn provider_id(self) -> &'static str {
        match self {
            Self::Platform => PLATFORM_PROVIDER_ID,
            #[cfg(test)]
            Self::SoftwareTest => SOFTWARE_TEST_PROVIDER_ID,
        }
    }

    fn validate_implementation(self, flags: u32) -> Result<(), ProviderError> {
        let valid = match self {
            Self::Platform => {
                flags & NCRYPT_IMPL_HARDWARE_FLAG != 0 && flags & NCRYPT_IMPL_SOFTWARE_FLAG == 0
            }
            #[cfg(test)]
            Self::SoftwareTest => {
                flags & NCRYPT_IMPL_SOFTWARE_FLAG != 0 && flags & NCRYPT_IMPL_HARDWARE_FLAG == 0
            }
        };
        if valid {
            Ok(())
        } else {
            Err(ProviderError::permanent(
                PermanentCode::Unsupported,
                "CNG provider implementation type does not match the required protection",
            ))
        }
    }

    fn key_protection(self) -> KeyProtection {
        match self {
            Self::Platform => KeyProtection::HardwareBacked,
            #[cfg(test)]
            Self::SoftwareTest => KeyProtection::OsProtected,
        }
    }
}

/// Persistent, hardware-backed P-256 keys stored by the Windows Platform Crypto Provider.
///
/// The public constructor never falls back to the software KSP. Native CNG handles are opened
/// only for an operation and are never exposed through the portable provider interface.
#[derive(Debug, Clone, Copy)]
pub struct WindowsCngKeyProvider {
    backend: Backend,
}

impl WindowsCngKeyProvider {
    /// Opens and probes the Microsoft Platform Crypto Provider.
    pub fn open() -> Result<Self, ProviderError> {
        let provider = Self {
            backend: Backend::Platform,
        };
        provider.open_provider()?;
        Ok(provider)
    }

    #[cfg(test)]
    fn software_for_tests() -> Result<Self, ProviderError> {
        let provider = Self {
            backend: Backend::SoftwareTest,
        };
        provider.open_provider()?;
        Ok(provider)
    }

    fn open_provider(&self) -> Result<CngProvider, ProviderError> {
        let provider = CngProvider::open(self.backend.provider_name())?;
        let status = unsafe {
            // SAFETY: provider is a live CNG provider handle and the algorithm identifier is a
            // process-lifetime Windows constant.
            NCryptIsAlgSupported(provider.raw(), NCRYPT_ECDSA_P256_ALGORITHM, 0)
        };
        ensure_success(status, ErrorContext::Provider, "probe P-256 support")?;
        let implementation = get_u32_property(
            provider.raw(),
            NCRYPT_IMPL_TYPE_PROPERTY,
            "read provider implementation type",
        )?;
        self.backend.validate_implementation(implementation)?;
        Ok(provider)
    }

    fn handle(&self, alias: String) -> KeyHandle {
        KeyHandle::from_provider(self.backend.provider_id(), alias)
    }

    fn validate_handle<'a>(
        &self,
        handle: &'a KeyHandle,
    ) -> Result<(&'a str, KeyPurpose), ProviderError> {
        if handle.provider() != self.backend.provider_id() {
            return Err(ProviderError::permanent(
                PermanentCode::KeyMissing,
                "key handle belongs to another provider",
            ));
        }
        let purpose = validate_alias(handle.opaque_id())?;
        Ok((handle.opaque_id(), purpose))
    }

    fn open_validated_key(
        &self,
        alias: &str,
    ) -> Result<(AliasMutexGuard, CngProvider, CngKey), ProviderError> {
        let alias_guard = AliasMutexGuard::acquire(alias)?;
        let provider = self.open_provider()?;
        let key = CngKey::open(&provider, alias)?;
        validate_key(&key, alias)?;
        Ok((alias_guard, provider, key))
    }

    #[cfg(test)]
    fn private_export_is_blocked(&self, handle: &KeyHandle) -> Result<bool, ProviderError> {
        let (alias, _) = self.validate_handle(handle)?;
        let (_alias_guard, _provider, key) = self.open_validated_key(alias)?;
        private_export_is_blocked(&key)
    }
}

impl DeviceKeyProvider for WindowsCngKeyProvider {
    fn probe_capabilities(&self) -> Result<SecurityCapabilities, ProviderError> {
        self.open_provider()?;
        Ok(SecurityCapabilities {
            key_protection: self.backend.key_protection(),
            rollback_protection: RollbackProtection::None,
            attestation: AttestationLevel::None,
            virtualization: Virtualization::Unknown,
            key_algorithm: KeyAlgorithm::P256,
            attestation_crl_as_of: None,
        })
    }

    fn generate_key(
        &self,
        scope_id: &str,
        purpose: KeyPurpose,
    ) -> Result<KeyHandle, ProviderError> {
        let alias = key_alias(scope_id, purpose)?;
        let _alias_guard = AliasMutexGuard::acquire(&alias)?;
        let provider = self.open_provider()?;
        let mut key = CngKey::create(&provider, &alias)?;
        let configured = (|| {
            set_u32_property(
                key.raw(),
                NCRYPT_EXPORT_POLICY_PROPERTY,
                0,
                "set non-exportable policy",
            )?;
            set_u32_property(
                key.raw(),
                NCRYPT_KEY_USAGE_PROPERTY,
                NCRYPT_ALLOW_SIGNING_FLAG,
                "set signing-only usage",
            )?;
            let status = unsafe {
                // SAFETY: key is a live, newly created CNG key handle.
                NCryptFinalizeKey(key.raw(), NCRYPT_SILENT_FLAG)
            };
            ensure_success(status, ErrorContext::KeyMutation, "finalize persisted key")?;
            validate_key(&key, &alias)
        })();
        if let Err(error) = configured {
            key.delete_best_effort();
            return Err(error);
        }
        Ok(self.handle(alias))
    }

    fn open_key(&self, scope_id: &str, purpose: KeyPurpose) -> Result<KeyHandle, ProviderError> {
        let alias = key_alias(scope_id, purpose)?;
        let (_alias_guard, _provider, _key) = self.open_validated_key(&alias)?;
        Ok(self.handle(alias))
    }

    fn public_key(&self, handle: &KeyHandle) -> Result<Vec<u8>, ProviderError> {
        let (alias, _) = self.validate_handle(handle)?;
        let (_alias_guard, _provider, key) = self.open_validated_key(alias)?;
        let compressed = export_compressed_public_key(&key)?;
        let mut tagged = Vec::with_capacity(1 + compressed.len());
        tagged.push(P256_TAG);
        tagged.extend_from_slice(&compressed);
        Ok(tagged)
    }

    fn sign(&self, handle: &KeyHandle, message: &[u8]) -> Result<Vec<u8>, ProviderError> {
        let (alias, _) = self.validate_handle(handle)?;
        let (_alias_guard, _provider, key) = self.open_validated_key(alias)?;
        let digest = Sha256::digest(message);
        let digest_length = u32::try_from(digest.len()).map_err(|_| {
            ProviderError::permanent(
                PermanentCode::Unsupported,
                "SHA-256 digest length does not fit CNG",
            )
        })?;
        let mut required = 0_u32;
        let status = unsafe {
            // SAFETY: key is live, digest points to a complete SHA-256 value, and the null output
            // buffer is the documented size-query form.
            NCryptSignHash(
                key.raw(),
                null(),
                digest.as_ptr(),
                digest_length,
                null_mut(),
                0,
                &mut required,
                NCRYPT_SILENT_FLAG,
            )
        };
        ensure_success(status, ErrorContext::KeyOperation, "query signature size")?;
        if usize::try_from(required).ok() != Some(P256_SIGNATURE_LENGTH) {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "CNG P-256 signature has an unexpected size",
            ));
        }
        let mut signature = vec![0_u8; P256_SIGNATURE_LENGTH];
        let mut written = 0_u32;
        let status = unsafe {
            // SAFETY: all pointers describe live buffers of the lengths supplied to CNG.
            NCryptSignHash(
                key.raw(),
                null(),
                digest.as_ptr(),
                digest_length,
                signature.as_mut_ptr(),
                required,
                &mut written,
                NCRYPT_SILENT_FLAG,
            )
        };
        ensure_success(status, ErrorContext::KeyOperation, "sign SHA-256 digest")?;
        if usize::try_from(written).ok() != Some(P256_SIGNATURE_LENGTH) {
            return Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "CNG P-256 signature output was truncated",
            ));
        }
        let signature = P256Signature::try_from(signature.as_slice()).map_err(|_| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                "CNG returned an invalid raw P-256 signature",
            )
        })?;
        Ok(signature.normalize_s().to_bytes().to_vec())
    }

    fn destroy_key(&self, handle: &KeyHandle) -> Result<(), ProviderError> {
        let (alias, _) = self.validate_handle(handle)?;
        let (_alias_guard, _provider, key) = self.open_validated_key(alias)?;
        key.delete()
    }
}

impl StateSigner for WindowsCngKeyProvider {
    fn sign_state(
        &self,
        handle: &KeyHandle,
        canonical_bytes: &[u8],
    ) -> Result<Vec<u8>, ProviderError> {
        let (_, purpose) = self.validate_handle(handle)?;
        if purpose != KeyPurpose::StateSigning {
            return Err(ProviderError::permanent(
                PermanentCode::KeyMissing,
                "state signing requires a state-signing key handle",
            ));
        }
        self.sign(handle, canonical_bytes)
    }

    fn verify_state(
        &self,
        public_key: &[u8],
        canonical_bytes: &[u8],
        signature: &[u8],
    ) -> Result<(), ProviderError> {
        let compressed = public_key.strip_prefix(&[P256_TAG]).ok_or_else(|| {
            ProviderError::permanent(
                PermanentCode::Unsupported,
                "Windows CNG signer only supports tagged P-256 keys",
            )
        })?;
        verify_p256_sha256_raw(compressed, canonical_bytes, signature).map_err(|error| {
            ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                format!("state signature validation failed: {:?}", error.code),
            )
        })
    }
}

fn key_alias(scope_id: &str, purpose: KeyPurpose) -> Result<String, ProviderError> {
    validate_scope_id(scope_id)?;
    Ok(format!("license-core/{scope_id}/{}", purpose_name(purpose)))
}

fn validate_alias(alias: &str) -> Result<KeyPurpose, ProviderError> {
    let mut parts = alias.split('/');
    let namespace = parts.next();
    let scope_id = parts.next();
    let purpose = parts.next();
    if namespace != Some("license-core")
        || scope_id.is_none()
        || purpose.is_none()
        || parts.next().is_some()
    {
        return Err(ProviderError::permanent(
            PermanentCode::KeyMissing,
            "malformed CNG key handle",
        ));
    }
    validate_scope_id(scope_id.unwrap_or_default()).map_err(|_| {
        ProviderError::permanent(PermanentCode::KeyMissing, "malformed CNG key handle")
    })?;
    match purpose {
        Some("identity") => Ok(KeyPurpose::Identity),
        Some("license-binding") => Ok(KeyPurpose::LicenseBinding),
        Some("state-signing") => Ok(KeyPurpose::StateSigning),
        _ => Err(ProviderError::permanent(
            PermanentCode::KeyMissing,
            "malformed CNG key handle",
        )),
    }
}

fn validate_scope_id(scope_id: &str) -> Result<(), ProviderError> {
    validate_uuid_v4(scope_id).map_err(|_| {
        ProviderError::permanent(
            PermanentCode::Unsupported,
            "key scope must be a lowercase canonical UUID v4",
        )
    })
}

fn purpose_name(purpose: KeyPurpose) -> &'static str {
    match purpose {
        KeyPurpose::Identity => "identity",
        KeyPurpose::LicenseBinding => "license-binding",
        KeyPurpose::StateSigning => "state-signing",
    }
}

struct AliasMutexGuard {
    handle: HANDLE,
}

impl AliasMutexGuard {
    fn acquire(alias: &str) -> Result<Self, ProviderError> {
        let name = alias_mutex_name(alias);
        let wide_name = wide_string(&name);
        let handle = unsafe {
            // SAFETY: the optional security descriptor is null and wide_name is NUL-terminated
            // and remains live for the duration of the call.
            CreateMutexW(null(), 0, wide_name.as_ptr())
        };
        if handle.is_null() {
            return Err(last_win32_error("create CNG alias mutex"));
        }
        let wait = unsafe {
            // SAFETY: handle is a live mutex handle returned by CreateMutexW.
            WaitForSingleObject(handle, ALIAS_MUTEX_WAIT_MILLIS)
        };
        if matches!(wait, WAIT_OBJECT_0 | WAIT_ABANDONED) {
            Ok(Self { handle })
        } else {
            let error = if wait == WAIT_TIMEOUT {
                ProviderError::transient(
                    TransientCode::WriterBusy,
                    "timed out waiting for the CNG alias mutex",
                )
            } else if wait == WAIT_FAILED {
                last_win32_error("wait for CNG alias mutex")
            } else {
                ProviderError::permanent(
                    PermanentCode::CorruptSecureStorage,
                    format!("CNG alias mutex returned unexpected wait result 0x{wait:08x}"),
                )
            };
            let _ = unsafe {
                // SAFETY: handle is live and uniquely owned by this function.
                CloseHandle(handle)
            };
            Err(error)
        }
    }
}

impl Drop for AliasMutexGuard {
    fn drop(&mut self) {
        let _ = unsafe {
            // SAFETY: this guard owns one acquisition of the mutex.
            ReleaseMutex(self.handle)
        };
        let _ = unsafe {
            // SAFETY: this guard uniquely owns the live kernel handle and closes it once.
            CloseHandle(self.handle)
        };
    }
}

struct CngProvider(CngObject);

impl CngProvider {
    fn open(name: PCWSTR) -> Result<Self, ProviderError> {
        let mut raw = 0;
        let status = unsafe {
            // SAFETY: output points to initialized storage and name is a process-lifetime,
            // NUL-terminated Windows provider-name constant.
            NCryptOpenStorageProvider(&mut raw, name, 0)
        };
        ensure_success(status, ErrorContext::Provider, "open CNG storage provider")?;
        CngObject::new(raw, "CNG returned an invalid provider handle").map(Self)
    }

    fn raw(&self) -> NCRYPT_PROV_HANDLE {
        self.0.raw()
    }
}

struct CngKey(CngObject);

impl CngKey {
    fn create(provider: &CngProvider, alias: &str) -> Result<Self, ProviderError> {
        let wide_alias = wide_string(alias);
        let mut raw = 0;
        let status = unsafe {
            // SAFETY: provider is live, output points to initialized storage, and wide_alias is
            // NUL-terminated and remains live for the duration of the call.
            NCryptCreatePersistedKey(
                provider.raw(),
                &mut raw,
                NCRYPT_ECDSA_P256_ALGORITHM,
                wide_alias.as_ptr(),
                0,
                0,
            )
        };
        ensure_success(status, ErrorContext::Create, "create persisted P-256 key")?;
        CngObject::new(raw, "CNG returned an invalid key handle").map(Self)
    }

    fn open(provider: &CngProvider, alias: &str) -> Result<Self, ProviderError> {
        let wide_alias = wide_string(alias);
        let mut raw = 0;
        let status = unsafe {
            // SAFETY: provider is live, output points to initialized storage, and wide_alias is
            // NUL-terminated and remains live for the duration of the call.
            NCryptOpenKey(
                provider.raw(),
                &mut raw,
                wide_alias.as_ptr(),
                0,
                NCRYPT_SILENT_FLAG,
            )
        };
        ensure_success(status, ErrorContext::KeyLookup, "open persisted key")?;
        CngObject::new(raw, "CNG returned an invalid key handle").map(Self)
    }

    fn raw(&self) -> NCRYPT_KEY_HANDLE {
        self.0.raw()
    }

    fn delete(mut self) -> Result<(), ProviderError> {
        let status = self.delete_status();
        ensure_success(status, ErrorContext::Delete, "delete persisted key")?;
        self.0.disarm();
        Ok(())
    }

    fn delete_best_effort(&mut self) {
        if self.raw() == 0 {
            return;
        }
        if succeeded(self.delete_status()) {
            self.0.disarm();
        }
    }

    // The Platform KSP rejects NCRYPT_SILENT_FLAG on NCryptDeleteKey with NTE_BAD_FLAGS even
    // though it honours the flag on every other operation, so a silent delete is attempted first
    // and retried unsilenced only for that specific rejection. Deleting a key never needs UI, and
    // without the retry every cleanup path fails against real hardware and leaks TPM key slots.
    fn delete_status(&self) -> HRESULT {
        let status = unsafe {
            // SAFETY: key is a live CNG key handle owned by this wrapper.
            NCryptDeleteKey(self.raw(), NCRYPT_SILENT_FLAG)
        };
        if status != NTE_BAD_FLAGS {
            return status;
        }
        unsafe {
            // SAFETY: the failed silent delete left the handle live and owned by this wrapper.
            NCryptDeleteKey(self.raw(), 0)
        }
    }
}

struct CngObject(NCRYPT_HANDLE);

impl CngObject {
    fn new(raw: NCRYPT_HANDLE, detail: &'static str) -> Result<Self, ProviderError> {
        if raw == 0 {
            Err(ProviderError::permanent(
                PermanentCode::CorruptSecureStorage,
                detail,
            ))
        } else {
            Ok(Self(raw))
        }
    }

    fn raw(&self) -> NCRYPT_HANDLE {
        self.0
    }

    fn disarm(&mut self) {
        self.0 = 0;
    }
}

impl Drop for CngObject {
    fn drop(&mut self) {
        if self.0 != 0 {
            let _ = unsafe {
                // SAFETY: this wrapper uniquely owns the live CNG object handle and frees it once.
                NCryptFreeObject(self.0)
            };
        }
    }
}

fn validate_key(key: &CngKey, expected_alias: &str) -> Result<(), ProviderError> {
    validate_p256_algorithm(key)?;
    if get_utf16_property(key.raw(), NCRYPT_NAME_PROPERTY, "read key name")? != expected_alias {
        return Err(corrupt_key("persisted key name does not match its alias"));
    }
    if get_u32_property(
        key.raw(),
        NCRYPT_EXPORT_POLICY_PROPERTY,
        "read key export policy",
    )? != 0
    {
        return Err(corrupt_key("persisted key permits private-key export"));
    }
    if get_u32_property(
        key.raw(),
        NCRYPT_KEY_USAGE_PROPERTY,
        "read key usage policy",
    )? != NCRYPT_ALLOW_SIGNING_FLAG
    {
        return Err(corrupt_key("persisted key is not signing-only"));
    }
    if !private_export_is_blocked(key)? {
        return Err(corrupt_key("persisted private key is exportable"));
    }
    let _ = export_compressed_public_key(key)?;
    Ok(())
}

// The two KSPs describe the same P-256 key differently, so neither spelling alone is conclusive.
// The software KSP reports the qualified algorithm "ECDSA_P256" and a 256-bit length but has no
// curve-name property; a real Platform KSP (TPM) reports the generic algorithm "ECDSA", carries
// the curve in NCRYPT_ECC_CURVE_NAME_PROPERTY, and reports a length of 0. Either shape is accepted
// only once the curve is pinned to P-256; the exported public blob checked by
// export_compressed_public_key remains the authoritative curve and coordinate-size test.
fn validate_p256_algorithm(key: &CngKey) -> Result<(), ProviderError> {
    let algorithm = get_utf16_property(key.raw(), NCRYPT_ALGORITHM_PROPERTY, "read key algorithm")?;
    match algorithm.as_str() {
        "ECDSA_P256" => {}
        "ECDSA" => {
            let curve = get_utf16_property(
                key.raw(),
                NCRYPT_ECC_CURVE_NAME_PROPERTY,
                "read key curve name",
            )?;
            if curve != "nistP256" {
                return Err(corrupt_key(format!(
                    "persisted key curve is {curve:?}, expected \"nistP256\""
                )));
            }
        }
        _ => {
            return Err(corrupt_key(format!(
                "persisted key algorithm is {algorithm:?}, expected \"ECDSA_P256\" or \"ECDSA\" \
                 over \"nistP256\"; the KSP does not support ECDSA P-256 or was replaced by \
                 another provider"
            )));
        }
    }
    // Only the software KSP reports a meaningful key length; the Platform KSP reports 0.
    let length = get_u32_property(key.raw(), NCRYPT_LENGTH_PROPERTY, "read key length")?;
    if length != 0 && length != 256 {
        return Err(corrupt_key(format!(
            "persisted key length is {length} bits, expected 256"
        )));
    }
    Ok(())
}

fn corrupt_key(detail: impl Into<String>) -> ProviderError {
    ProviderError::permanent(PermanentCode::CorruptSecureStorage, detail.into())
}

fn get_property(
    object: NCRYPT_HANDLE,
    property: PCWSTR,
    operation: &'static str,
) -> Result<Vec<u8>, ProviderError> {
    let mut required = 0_u32;
    let status = unsafe {
        // SAFETY: object is live, property is a NUL-terminated Windows constant, and the null
        // output buffer is the documented size-query form.
        NCryptGetProperty(
            object,
            property,
            null_mut(),
            0,
            &mut required,
            NCRYPT_SILENT_FLAG,
        )
    };
    ensure_success(status, ErrorContext::Property, operation)?;
    if required == 0 || required > MAX_CNG_PROPERTY_BYTES {
        return Err(corrupt_key("CNG property has an invalid size"));
    }
    let capacity =
        usize::try_from(required).map_err(|_| corrupt_key("CNG property size overflow"))?;
    let mut bytes = vec![0_u8; capacity];
    let mut written = 0_u32;
    let status = unsafe {
        // SAFETY: bytes is a live output buffer with exactly the length supplied to CNG.
        NCryptGetProperty(
            object,
            property,
            bytes.as_mut_ptr(),
            required,
            &mut written,
            NCRYPT_SILENT_FLAG,
        )
    };
    ensure_success(status, ErrorContext::Property, operation)?;
    if written != required {
        return Err(corrupt_key("CNG property size changed while reading"));
    }
    Ok(bytes)
}

fn get_u32_property(
    object: NCRYPT_HANDLE,
    property: PCWSTR,
    operation: &'static str,
) -> Result<u32, ProviderError> {
    let bytes = get_property(object, property, operation)?;
    let bytes: [u8; 4] = bytes
        .as_slice()
        .try_into()
        .map_err(|_| corrupt_key("CNG DWORD property has an invalid size"))?;
    Ok(u32::from_ne_bytes(bytes))
}

fn get_utf16_property(
    object: NCRYPT_HANDLE,
    property: PCWSTR,
    operation: &'static str,
) -> Result<String, ProviderError> {
    let bytes = get_property(object, property, operation)?;
    if bytes.len() % 2 != 0 {
        return Err(corrupt_key("CNG string property has an invalid size"));
    }
    let mut words = Vec::with_capacity(bytes.len() / 2);
    for pair in bytes.chunks_exact(2) {
        words.push(u16::from_ne_bytes([pair[0], pair[1]]));
    }
    if words.pop() != Some(0) || words.contains(&0) {
        return Err(corrupt_key("CNG string property is not canonical UTF-16"));
    }
    String::from_utf16(&words).map_err(|_| corrupt_key("CNG string property is invalid UTF-16"))
}

fn set_u32_property(
    object: NCRYPT_HANDLE,
    property: PCWSTR,
    value: u32,
    operation: &'static str,
) -> Result<(), ProviderError> {
    let bytes = value.to_ne_bytes();
    let status = unsafe {
        // SAFETY: object is live and bytes points to a complete native-endian DWORD.
        NCryptSetProperty(
            object,
            property,
            bytes.as_ptr(),
            4,
            NCRYPT_PERSIST_FLAG | NCRYPT_SILENT_FLAG,
        )
    };
    ensure_success(status, ErrorContext::KeyMutation, operation)
}

fn export_key(key: &CngKey, blob_type: PCWSTR) -> Result<Vec<u8>, ProviderError> {
    let mut required = 0_u32;
    let status = unsafe {
        // SAFETY: key is live and the null output buffer is the documented size-query form.
        NCryptExportKey(
            key.raw(),
            0,
            blob_type,
            null(),
            null_mut(),
            0,
            &mut required,
            NCRYPT_SILENT_FLAG,
        )
    };
    ensure_success(
        status,
        ErrorContext::KeyOperation,
        "query public-key blob size",
    )?;
    if required == 0 || required > MAX_CNG_PROPERTY_BYTES {
        return Err(corrupt_key("CNG key blob has an invalid size"));
    }
    let capacity =
        usize::try_from(required).map_err(|_| corrupt_key("CNG key blob size overflow"))?;
    let mut output = vec![0_u8; capacity];
    let mut written = 0_u32;
    let status = unsafe {
        // SAFETY: output is a live buffer with exactly the size supplied to CNG.
        NCryptExportKey(
            key.raw(),
            0,
            blob_type,
            null(),
            output.as_mut_ptr(),
            required,
            &mut written,
            NCRYPT_SILENT_FLAG,
        )
    };
    ensure_success(status, ErrorContext::KeyOperation, "export public-key blob")?;
    if written != required {
        return Err(corrupt_key("CNG key blob size changed while exporting"));
    }
    Ok(output)
}

fn export_compressed_public_key(key: &CngKey) -> Result<[u8; 33], ProviderError> {
    parse_ecc_public_blob(&export_key(key, BCRYPT_ECCPUBLIC_BLOB)?)
}

fn parse_ecc_public_blob(blob: &[u8]) -> Result<[u8; 33], ProviderError> {
    if blob.len() != P256_PUBLIC_BLOB_LENGTH {
        return Err(corrupt_key("CNG P-256 public blob has an invalid length"));
    }
    let magic = u32::from_ne_bytes(
        blob[0..4]
            .try_into()
            .map_err(|_| corrupt_key("CNG public blob header is truncated"))?,
    );
    let coordinate_length = u32::from_ne_bytes(
        blob[4..8]
            .try_into()
            .map_err(|_| corrupt_key("CNG public blob header is truncated"))?,
    );
    if magic != BCRYPT_ECDSA_PUBLIC_P256_MAGIC
        || usize::try_from(coordinate_length).ok() != Some(P256_COORDINATE_LENGTH)
    {
        return Err(corrupt_key("CNG public blob is not ECDSA P-256"));
    }
    let x = &blob[8..8 + P256_COORDINATE_LENGTH];
    let y = &blob[8 + P256_COORDINATE_LENGTH..];
    let mut uncompressed = [0_u8; 65];
    uncompressed[0] = 0x04;
    uncompressed[1..33].copy_from_slice(x);
    uncompressed[33..].copy_from_slice(y);
    p256::PublicKey::from_sec1_bytes(&uncompressed)
        .map_err(|_| corrupt_key("CNG public blob contains an invalid P-256 point"))?;
    let mut compressed = [0_u8; 33];
    compressed[0] = 0x02 | (y[P256_COORDINATE_LENGTH - 1] & 1);
    compressed[1..].copy_from_slice(x);
    Ok(compressed)
}

fn private_export_is_blocked(key: &CngKey) -> Result<bool, ProviderError> {
    let mut required = 0_u32;
    let status = unsafe {
        // SAFETY: key is live and the null output buffer is the documented size-query form.
        NCryptExportKey(
            key.raw(),
            0,
            BCRYPT_ECCPRIVATE_BLOB,
            null(),
            null_mut(),
            0,
            &mut required,
            NCRYPT_SILENT_FLAG,
        )
    };
    if succeeded(status) {
        Ok(false)
    } else if matches!(status, NTE_PERM | NTE_NOT_SUPPORTED | NTE_BAD_TYPE) {
        // KSPs refuse a private-blob export differently: the software KSP answers
        // NTE_NOT_SUPPORTED or NTE_PERM, while the Platform KSP rejects the blob type outright
        // with NTE_BAD_TYPE because TPM-resident private keys have no exportable representation.
        // Only a *successful* size query proves the private key is reachable, so treating any of
        // these refusals as "blocked" cannot mask an exportable key.
        Ok(true)
    } else {
        Err(map_status(
            status,
            ErrorContext::KeyOperation,
            "probe private-key export policy",
        ))
    }
}

fn wide_string(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

fn alias_mutex_name(alias: &str) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let digest = Sha256::new()
        .chain_update(b"license-core/cng-alias-mutex/v1")
        .chain_update(alias.as_bytes())
        .finalize();
    let mut name = String::from("Local\\LicenseCore.CngAlias.");
    for byte in digest {
        name.push(char::from(HEX[usize::from(byte >> 4)]));
        name.push(char::from(HEX[usize::from(byte & 0x0f)]));
    }
    name
}

fn last_win32_error(operation: &'static str) -> ProviderError {
    let code = unsafe {
        // SAFETY: GetLastError has no preconditions and is called immediately after a failing
        // Win32 operation on the same thread.
        GetLastError()
    };
    ProviderError::transient(
        TransientCode::TemporaryIo,
        format!("{operation} failed with Win32 error 0x{code:08x}"),
    )
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ErrorContext {
    Provider,
    Create,
    KeyLookup,
    KeyMutation,
    KeyOperation,
    Property,
    Delete,
}

fn succeeded(status: HRESULT) -> bool {
    status >= 0
}

fn ensure_success(
    status: HRESULT,
    context: ErrorContext,
    operation: &'static str,
) -> Result<(), ProviderError> {
    if succeeded(status) {
        Ok(())
    } else {
        Err(map_status(status, context, operation))
    }
}

fn map_status(status: HRESULT, context: ErrorContext, operation: &'static str) -> ProviderError {
    let detail = format!("{operation} failed with status 0x{:08x}", status as u32);
    if matches!(context, ErrorContext::KeyLookup | ErrorContext::Delete)
        && matches!(status, NTE_BAD_KEYSET | NTE_NOT_FOUND | NTE_NO_KEY)
    {
        ProviderError::permanent(PermanentCode::KeyMissing, detail)
    } else if matches!(
        status,
        NTE_DEVICE_NOT_READY
            | NTE_SILENT_CONTEXT
            | NTE_UI_REQUIRED
            | NTE_USER_CANCELLED
            | NTE_PASSWORD_CHANGE_REQUIRED
    ) {
        ProviderError::transient(TransientCode::DeviceLocked, detail)
    } else if matches!(
        status,
        NTE_NO_MEMORY | NTE_TEMPORARY_PROFILE | NTE_SYS_ERR | NTE_INTERNAL_ERROR | NTE_FAIL
    ) {
        ProviderError::transient(TransientCode::TemporaryIo, detail)
    } else if matches!(
        status,
        NTE_NOT_SUPPORTED | NTE_BAD_ALGID | NTE_DEVICE_NOT_FOUND | NTE_TOKEN_KEYSET_STORAGE_FULL
    ) {
        ProviderError::permanent(PermanentCode::Unsupported, detail)
    } else {
        ProviderError::permanent(PermanentCode::CorruptSecureStorage, detail)
    }
}

#[cfg(test)]
mod tests {
    use std::process::Command;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::{Arc, Barrier};
    use std::time::{SystemTime, UNIX_EPOCH};

    use base64::prelude::{Engine as _, BASE64_STANDARD};
    use license_core_platform::{DeviceKeyProvider as _, ProviderError, StateSigner as _};
    use p256::elliptic_curve::sec1::ToSec1Point;

    use super::*;

    static UNIQUE_ID: AtomicU64 = AtomicU64::new(0);

    #[test]
    fn aliases_are_exact_and_strict() {
        const ID: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
        assert_eq!(
            key_alias(ID, KeyPurpose::Identity).expect("identity alias"),
            "license-core/7c9e6679-7425-40de-944b-e07fc1f90ae7/identity"
        );
        assert_eq!(
            key_alias(ID, KeyPurpose::LicenseBinding).expect("binding alias"),
            "license-core/7c9e6679-7425-40de-944b-e07fc1f90ae7/license-binding"
        );
        assert_eq!(
            key_alias(ID, KeyPurpose::StateSigning).expect("state alias"),
            "license-core/7c9e6679-7425-40de-944b-e07fc1f90ae7/state-signing"
        );
        for invalid in ["7C9E6679-7425-40DE-944B-E07FC1F90AE7", "installation-a", ""] {
            assert!(key_alias(invalid, KeyPurpose::Identity).is_err());
        }
        assert!(validate_alias(
            "license-core/7c9e6679-7425-40de-944b-e07fc1f90ae7/state-signing/extra"
        )
        .is_err());
        for invalid in [
            "other/7c9e6679-7425-40de-944b-e07fc1f90ae7/identity",
            "license-core/7c9e6679-7425-40de-944b-e07fc1f90ae7",
            "license-core/7c9e6679-7425-40de-944b-e07fc1f90ae7/unknown",
        ] {
            assert!(validate_alias(invalid).is_err());
        }
    }

    #[test]
    fn ecc_blob_parser_requires_exact_valid_p256_blob() {
        let secret = p256::SecretKey::from_slice(&[9_u8; 32]).expect("valid scalar");
        let point = secret.public_key().to_sec1_point(false);
        let mut blob = Vec::with_capacity(P256_PUBLIC_BLOB_LENGTH);
        blob.extend_from_slice(&BCRYPT_ECDSA_PUBLIC_P256_MAGIC.to_ne_bytes());
        blob.extend_from_slice(&(P256_COORDINATE_LENGTH as u32).to_ne_bytes());
        blob.extend_from_slice(point.x().expect("x coordinate"));
        blob.extend_from_slice(point.y().expect("y coordinate"));
        let compressed = parse_ecc_public_blob(&blob).expect("valid public blob");
        assert_eq!(
            compressed.as_slice(),
            secret.public_key().to_sec1_point(true).as_bytes()
        );

        let mut wrong_magic = blob.clone();
        wrong_magic[0] ^= 1;
        assert!(parse_ecc_public_blob(&wrong_magic).is_err());
        let mut wrong_y = blob.clone();
        wrong_y[8 + P256_COORDINATE_LENGTH..].fill(0);
        assert!(parse_ecc_public_blob(&wrong_y).is_err());
        assert!(parse_ecc_public_blob(&blob[..blob.len() - 1]).is_err());
        let mut trailing = blob;
        trailing.push(0);
        assert!(parse_ecc_public_blob(&trailing).is_err());
    }

    #[test]
    fn status_mapping_is_typed_and_contextual() {
        assert!(matches!(
            map_status(NTE_NOT_FOUND, ErrorContext::KeyLookup, "open"),
            ProviderError::Permanent {
                code: PermanentCode::KeyMissing,
                ..
            }
        ));
        assert!(matches!(
            map_status(NTE_NOT_SUPPORTED, ErrorContext::Provider, "probe"),
            ProviderError::Permanent {
                code: PermanentCode::Unsupported,
                ..
            }
        ));
        assert!(matches!(
            map_status(NTE_DEVICE_NOT_READY, ErrorContext::KeyOperation, "sign"),
            ProviderError::Transient {
                code: TransientCode::DeviceLocked,
                ..
            }
        ));
        assert!(matches!(
            map_status(NTE_EXISTS, ErrorContext::Create, "generate"),
            ProviderError::Permanent {
                code: PermanentCode::CorruptSecureStorage,
                ..
            }
        ));
    }

    #[test]
    fn software_ksp_exercises_persistent_lifecycle_without_becoming_public_fallback() {
        let provider = WindowsCngKeyProvider::software_for_tests().expect("software test KSP");
        let mut cleanup = KeyCleanup::new(provider);
        let installation_id = unique_uuid();
        let activation_id = unique_uuid();
        let identity = cleanup.generate(&installation_id, KeyPurpose::Identity);
        let binding = cleanup.generate(&activation_id, KeyPurpose::LicenseBinding);
        let state = cleanup.generate(&activation_id, KeyPurpose::StateSigning);

        let capabilities = provider
            .probe_capabilities()
            .expect("software capabilities");
        assert_eq!(capabilities.key_protection, KeyProtection::OsProtected);
        assert_eq!(capabilities.key_algorithm, KeyAlgorithm::P256);
        assert_eq!(capabilities.rollback_protection, RollbackProtection::None);
        assert_eq!(capabilities.attestation, AttestationLevel::None);
        assert_eq!(capabilities.virtualization, Virtualization::Unknown);

        let identity_public = provider.public_key(&identity).expect("identity public key");
        let binding_public = provider.public_key(&binding).expect("binding public key");
        let state_public = provider.public_key(&state).expect("state public key");
        for public_key in [&identity_public, &binding_public, &state_public] {
            assert_eq!(public_key.len(), 34);
            assert_eq!(public_key[0], P256_TAG);
            p256::PublicKey::from_sec1_bytes(&public_key[1..]).expect("compressed P-256 key");
        }
        assert_ne!(identity_public, binding_public);
        assert_ne!(binding_public, state_public);
        for handle in [&identity, &binding, &state] {
            assert!(provider
                .private_export_is_blocked(handle)
                .expect("private export probe"));
        }
        for (handle, public_key, message) in [
            (&identity, &identity_public, b"identity request".as_slice()),
            (&binding, &binding_public, b"activation request".as_slice()),
            (&state, &state_public, b"state checkpoint".as_slice()),
        ] {
            let signature = provider.sign(handle, message).expect("purpose signature");
            assert_eq!(signature.len(), P256_SIGNATURE_LENGTH);
            let parsed = P256Signature::try_from(signature.as_slice()).expect("raw signature");
            assert_eq!(parsed, parsed.normalize_s());
            verify_p256_sha256_raw(&public_key[1..], message, &signature)
                .expect("purpose signature verifies");
        }

        let message = b"canonical state bytes";
        let signature = provider
            .sign_state(&state, message)
            .expect("state signature");
        assert_eq!(signature.len(), P256_SIGNATURE_LENGTH);
        let parsed = P256Signature::try_from(signature.as_slice()).expect("raw signature");
        assert_eq!(parsed, parsed.normalize_s());
        provider
            .verify_state(&state_public, message, &signature)
            .expect("state signature verifies");
        assert!(provider
            .verify_state(&state_public, b"tampered", &signature)
            .is_err());
        assert!(provider
            .verify_state(&state_public, message, &reflect_signature_s(&signature))
            .is_err());
        assert!(provider.sign_state(&binding, message).is_err());

        let duplicate = provider
            .generate_key(&activation_id, KeyPurpose::StateSigning)
            .expect_err("duplicate generation must not overwrite");
        assert!(matches!(
            duplicate,
            ProviderError::Permanent {
                code: PermanentCode::CorruptSecureStorage,
                ..
            }
        ));
        assert_eq!(
            provider.public_key(&state).expect("key survived duplicate"),
            state_public
        );

        let reopened_provider =
            WindowsCngKeyProvider::software_for_tests().expect("reopen software KSP");
        for (scope_id, purpose, expected_public) in [
            (
                installation_id.as_str(),
                KeyPurpose::Identity,
                &identity_public,
            ),
            (
                activation_id.as_str(),
                KeyPurpose::LicenseBinding,
                &binding_public,
            ),
            (
                activation_id.as_str(),
                KeyPurpose::StateSigning,
                &state_public,
            ),
        ] {
            let reopened = reopened_provider
                .open_key(scope_id, purpose)
                .expect("open by stable alias");
            assert_eq!(
                reopened_provider
                    .public_key(&reopened)
                    .expect("reopened public key"),
                *expected_public
            );
            let reopened_signature = reopened_provider
                .sign(&reopened, b"after provider-handle reopen")
                .expect("sign after reopen");
            verify_p256_sha256_raw(
                &expected_public[1..],
                b"after provider-handle reopen",
                &reopened_signature,
            )
            .expect("reopened signature verifies");
        }

        provider.destroy_key(&state).expect("destroy state key");
        cleanup.forget(&state);
        assert!(matches!(
            provider.open_key(&activation_id, KeyPurpose::StateSigning),
            Err(ProviderError::Permanent {
                code: PermanentCode::KeyMissing,
                ..
            })
        ));
        assert!(matches!(
            provider.destroy_key(&state),
            Err(ProviderError::Permanent {
                code: PermanentCode::KeyMissing,
                ..
            })
        ));
    }

    #[test]
    fn concurrent_generation_never_overwrites_an_alias() {
        let provider = WindowsCngKeyProvider::software_for_tests().expect("software test KSP");
        let activation_id = unique_uuid();
        let barrier = Arc::new(Barrier::new(2));
        let mut workers = Vec::new();
        for _ in 0..2 {
            let barrier = Arc::clone(&barrier);
            let activation_id = activation_id.clone();
            workers.push(std::thread::spawn(move || {
                barrier.wait();
                provider.generate_key(&activation_id, KeyPurpose::StateSigning)
            }));
        }
        let results: Vec<_> = workers
            .into_iter()
            .map(|worker| worker.join().expect("generation worker"))
            .collect();
        let mut cleanup = KeyCleanup::new(provider);
        for handle in results.iter().filter_map(|result| result.as_ref().ok()) {
            cleanup.handles.push(handle.clone());
        }
        assert_eq!(cleanup.handles.len(), 1);
        assert_eq!(results.iter().filter(|result| result.is_err()).count(), 1);
        assert!(results
            .iter()
            .filter_map(|result| result.as_ref().err())
            .all(|error| matches!(
                error,
                ProviderError::Permanent {
                    code: PermanentCode::CorruptSecureStorage,
                    ..
                }
            )));
        let winner = cleanup.handles.first().expect("single winning key");
        let public_key = provider.public_key(winner).expect("winning public key");
        let signature = provider
            .sign(winner, b"concurrent-create winner")
            .expect("winning key remains signable");
        verify_p256_sha256_raw(&public_key[1..], b"concurrent-create winner", &signature)
            .expect("winning key signature verifies");
    }

    #[test]
    fn software_ksp_reopens_all_keys_in_a_fresh_process() {
        const CHILD_MODE: &str = "LICENSE_CORE_CNG_CHILD_REOPEN";
        const INSTALLATION_ID: &str = "LICENSE_CORE_CNG_INSTALLATION_ID";
        const ACTIVATION_ID: &str = "LICENSE_CORE_CNG_ACTIVATION_ID";
        const IDENTITY_PUBLIC: &str = "LICENSE_CORE_CNG_IDENTITY_PUBLIC";
        const BINDING_PUBLIC: &str = "LICENSE_CORE_CNG_BINDING_PUBLIC";
        const STATE_PUBLIC: &str = "LICENSE_CORE_CNG_STATE_PUBLIC";

        if std::env::var_os(CHILD_MODE).is_some() {
            let provider =
                WindowsCngKeyProvider::software_for_tests().expect("child software test KSP");
            let installation_id = std::env::var(INSTALLATION_ID).expect("child installation ID");
            let activation_id = std::env::var(ACTIVATION_ID).expect("child activation ID");
            for (scope_id, purpose, public_variable) in [
                (
                    installation_id.as_str(),
                    KeyPurpose::Identity,
                    IDENTITY_PUBLIC,
                ),
                (
                    activation_id.as_str(),
                    KeyPurpose::LicenseBinding,
                    BINDING_PUBLIC,
                ),
                (
                    activation_id.as_str(),
                    KeyPurpose::StateSigning,
                    STATE_PUBLIC,
                ),
            ] {
                let expected_public = BASE64_STANDARD
                    .decode(std::env::var(public_variable).expect("child expected public key"))
                    .expect("child public-key Base64");
                let handle = provider
                    .open_key(scope_id, purpose)
                    .expect("child reopen by alias");
                assert_eq!(
                    provider.public_key(&handle).expect("child public key"),
                    expected_public
                );
                let signature = provider
                    .sign(&handle, b"fresh process reopen")
                    .expect("child sign");
                verify_p256_sha256_raw(&expected_public[1..], b"fresh process reopen", &signature)
                    .expect("child signature verifies");
            }
            return;
        }

        let provider = WindowsCngKeyProvider::software_for_tests().expect("software test KSP");
        let mut cleanup = KeyCleanup::new(provider);
        let installation_id = unique_uuid();
        let activation_id = unique_uuid();
        let identity = cleanup.generate(&installation_id, KeyPurpose::Identity);
        let binding = cleanup.generate(&activation_id, KeyPurpose::LicenseBinding);
        let state = cleanup.generate(&activation_id, KeyPurpose::StateSigning);
        let identity_public = provider.public_key(&identity).expect("identity public key");
        let binding_public = provider.public_key(&binding).expect("binding public key");
        let state_public = provider.public_key(&state).expect("state public key");

        let output = Command::new(std::env::current_exe().expect("current test executable"))
            .args([
                "--exact",
                "cng_keys::tests::software_ksp_reopens_all_keys_in_a_fresh_process",
                "--nocapture",
            ])
            .env(CHILD_MODE, "1")
            .env(INSTALLATION_ID, &installation_id)
            .env(ACTIVATION_ID, &activation_id)
            .env(IDENTITY_PUBLIC, BASE64_STANDARD.encode(identity_public))
            .env(BINDING_PUBLIC, BASE64_STANDARD.encode(binding_public))
            .env(STATE_PUBLIC, BASE64_STANDARD.encode(state_public))
            .output()
            .expect("run child test process");
        assert!(
            output.status.success(),
            "child reopen failed\nstdout:\n{}\nstderr:\n{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }

    #[test]
    fn forged_handles_fail_before_native_key_access() {
        let provider = WindowsCngKeyProvider {
            backend: Backend::SoftwareTest,
        };
        let foreign = KeyHandle::from_provider(
            PLATFORM_PROVIDER_ID,
            "license-core/7c9e6679-7425-40de-944b-e07fc1f90ae7/state-signing",
        );
        assert!(matches!(
            provider.public_key(&foreign),
            Err(ProviderError::Permanent {
                code: PermanentCode::KeyMissing,
                ..
            })
        ));
        let malformed = KeyHandle::from_provider(
            SOFTWARE_TEST_PROVIDER_ID,
            "license-core/not-a-uuid/identity",
        );
        assert!(matches!(
            provider.sign(&malformed, b"message"),
            Err(ProviderError::Permanent {
                code: PermanentCode::KeyMissing,
                ..
            })
        ));
    }

    struct KeyCleanup {
        provider: WindowsCngKeyProvider,
        handles: Vec<KeyHandle>,
    }

    impl KeyCleanup {
        fn new(provider: WindowsCngKeyProvider) -> Self {
            Self {
                provider,
                handles: Vec::new(),
            }
        }

        fn generate(&mut self, scope_id: &str, purpose: KeyPurpose) -> KeyHandle {
            let handle = self
                .provider
                .generate_key(scope_id, purpose)
                .expect("generate cleanup-tracked key");
            self.handles.push(handle.clone());
            handle
        }

        fn forget(&mut self, handle: &KeyHandle) {
            self.handles.retain(|candidate| candidate != handle);
        }
    }

    impl Drop for KeyCleanup {
        fn drop(&mut self) {
            for handle in self.handles.drain(..) {
                let _ = self.provider.destroy_key(&handle);
            }
        }
    }

    fn unique_uuid() -> String {
        let time = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock after epoch")
            .as_nanos() as u64;
        let sequence = UNIQUE_ID.fetch_add(1, Ordering::Relaxed);
        let suffix = (time ^ sequence ^ u64::from(std::process::id())) & 0x0000_ffff_ffff_ffff;
        format!("7c9e6679-7425-40de-944b-{suffix:012x}")
    }

    fn reflect_signature_s(signature: &[u8]) -> Vec<u8> {
        const P256_ORDER: [u8; 32] = [
            0xff, 0xff, 0xff, 0xff, 0x00, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
            0xff, 0xff, 0xbc, 0xe6, 0xfa, 0xad, 0xa7, 0x17, 0x9e, 0x84, 0xf3, 0xb9, 0xca, 0xc2,
            0xfc, 0x63, 0x25, 0x51,
        ];
        let signature: &[u8; 64] = signature.try_into().expect("raw P-256 signature");
        let mut reflected = *signature;
        let mut borrow = 0_i16;
        for index in (0..32).rev() {
            let difference =
                i16::from(P256_ORDER[index]) - i16::from(signature[32 + index]) - borrow;
            if difference < 0 {
                reflected[32 + index] = u8::try_from(difference + 256).expect("byte");
                borrow = 1;
            } else {
                reflected[32 + index] = u8::try_from(difference).expect("byte");
                borrow = 0;
            }
        }
        assert_eq!(borrow, 0);
        reflected.to_vec()
    }
}
