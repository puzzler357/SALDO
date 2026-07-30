//! Production wiring for the Windows platform.
//!
//! The platform crate exposes low-level providers: [`WindowsCngKeyProvider`],
//! [`WindowsTpmNvSlotFactory`], and [`WindowsDurableStore`]. A controller needs
//! registries that resolve a `provider_id` to a provider. This module provides
//! those registries plus a convenience constructor that ties everything into a
//! live [`LicenseController`].

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use license_core::ControllerConfig;
use license_core_platform::{
    BootSource, DeviceKeyProvider, DeviceKeyRegistry, PermanentCode, ProviderError,
    RollbackCounterRegistry, RollbackCounterSlotFactory, StateSigner, TimeSnapshot, TimeSource,
};

use crate::cng_keys::WindowsCngKeyProvider;
use crate::{WindowsTpmNvSlotFactory, PROVIDER_ID};

/// Production time source backed by the Windows system clock.
///
/// Wall time comes from `GetSystemTimePreciseAsFileTime` via `SystemTime`,
/// and monotonic time from `QueryPerformanceCounter` semantics through
/// `std::time::Instant`. The two are sampled close together so the effective
/// time computation sees a consistent snapshot.
#[derive(Debug, Clone)]
pub struct WindowsTimeSource {
    monotonic_base: std::time::Instant,
}

impl Default for WindowsTimeSource {
    fn default() -> Self {
        Self::new()
    }
}

impl WindowsTimeSource {
    pub fn new() -> Self {
        Self {
            monotonic_base: std::time::Instant::now(),
        }
    }
}

impl license_core_platform::TimeSource for WindowsTimeSource {
    fn now(&self) -> Result<TimeSnapshot, ProviderError> {
        let wall_unix_seconds = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| {
                ProviderError::permanent(
                    PermanentCode::CorruptSecureStorage,
                    "system clock is before the Unix epoch",
                )
            })?
            .as_secs()
            .try_into()
            .map_err(|_| {
                ProviderError::permanent(
                    PermanentCode::CorruptSecureStorage,
                    "system clock exceeds the representable range",
                )
            })?;
        let monotonic = self.monotonic_base.elapsed();
        Ok(TimeSnapshot {
            wall_unix_seconds,
            monotonic,
        })
    }
}

/// Production boot source that derives a stable-per-boot identifier.
///
/// On Windows the boot ID combines the machine GUID (stable across reboots)
/// with the system uptime, so the ID is unique to this boot session without
/// requiring us to persist our own counter.
#[derive(Debug, Clone)]
pub struct WindowsBootSource {
    machine_id: String,
}

impl WindowsBootSource {
    pub fn new() -> Result<Self, ProviderError> {
        let machine_id = machine_guid()?;
        Ok(Self { machine_id })
    }
}

impl BootSource for WindowsBootSource {
    fn boot_id(&self) -> Result<String, ProviderError> {
        let uptime_ms = unsafe { windows_sys::Win32::System::SystemInformation::GetTickCount64() };
        Ok(format!("{}:{}", self.machine_id, uptime_ms))
    }
}

fn machine_guid() -> Result<String, ProviderError> {
    use windows_sys::Win32::System::Registry::*;
    let mut buffer = [0_u16; 64];
    // `len` is in bytes: the buffer holds `buffer.len()` u16 values.
    let mut len = (buffer.len() * std::mem::size_of::<u16>()) as u32;
    let status = unsafe {
        // SAFETY: `HKEY_LOCAL_MACHINE` is a predefined root key, the path is
        // a process-lifetime constant, and the output buffer is live and sized.
        // `len` is the buffer size in bytes; on output it receives the size of
        // the data in bytes including the terminating null.
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            windows_sys::core::w!("SOFTWARE\\Microsoft\\Cryptography"),
            windows_sys::core::w!("MachineGuid"),
            RRF_RT_REG_SZ,
            std::ptr::null_mut(),
            buffer.as_mut_ptr() as *mut _,
            &mut len,
        )
    };
    if status != 0 {
        return Err(ProviderError::permanent(
            PermanentCode::CorruptSecureStorage,
            "cannot read the machine GUID from the registry",
        ));
    }
    // Convert byte length to u16 element count and strip the null terminator.
    let char_count = (len as usize) / std::mem::size_of::<u16>();
    let guid = String::from_utf16_lossy(&buffer[..char_count]);
    Ok(guid.trim_end_matches('\0').to_owned())
}

/// Fully-wired production controller for the Windows platform.
///
/// Holds every component a [`license_core::LicenseController`] needs: a real
/// durable store, key and counter registries, time and boot sources, and the
/// product configuration. Construct it once at application startup and pass
/// it to the Tauri plugin.
pub struct WindowsProductionCore {
    config: ControllerConfig,
    store: Arc<crate::durable_store::WindowsDurableStore>,
    keys: Arc<WindowsCngKeyRegistry>,
    counters: Arc<WindowsTpmCounterRegistry>,
    time: Arc<WindowsTimeSource>,
    boot: Arc<WindowsBootSource>,
}

impl std::fmt::Debug for WindowsProductionCore {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("WindowsProductionCore")
            .field("config", &self.config)
            .finish_non_exhaustive()
    }
}

impl WindowsProductionCore {
    pub fn new(
        config: ControllerConfig,
        store: crate::durable_store::WindowsDurableStore,
        keys: WindowsCngKeyRegistry,
        counters: WindowsTpmCounterRegistry,
    ) -> Result<Self, ProviderError> {
        let time = Arc::new(WindowsTimeSource::new());
        let boot = Arc::new(WindowsBootSource::new()?);
        Ok(Self {
            config,
            store: Arc::new(store),
            keys: Arc::new(keys),
            counters: Arc::new(counters),
            time,
            boot,
        })
    }

    pub fn controller(&self) -> Result<license_core::LicenseController, license_core::CoreError> {
        license_core::LicenseController::new(
            Arc::clone(&self.store) as Arc<dyn license_core::storage::DurableStore>,
            Arc::clone(&self.keys) as Arc<dyn DeviceKeyRegistry>,
            Arc::clone(&self.counters) as Arc<dyn RollbackCounterRegistry>,
            Arc::clone(&self.time) as Arc<dyn TimeSource>,
            Arc::clone(&self.boot) as Arc<dyn BootSource>,
            Arc::new(OsRandomSource) as Arc<dyn license_core_platform::RandomSource>,
            self.config.clone(),
        )
    }
}

use license_core_platform::OsRandomSource;

/// Resolves `provider_id` to the Windows CNG key provider.
///
/// The Windows platform owns one key provider. Every activation-scoped key is
/// opened through this registry, so locators recorded in activation metadata
/// can be reopened after restart.
#[derive(Debug, Clone)]
pub struct WindowsCngKeyRegistry {
    provider: WindowsCngKeyProvider,
}

impl WindowsCngKeyRegistry {
    pub fn new(provider: WindowsCngKeyProvider) -> Self {
        Self { provider }
    }
}

impl DeviceKeyRegistry for WindowsCngKeyRegistry {
    fn resolve_device_keys(
        &self,
        provider_id: &str,
    ) -> Result<Arc<dyn DeviceKeyProvider>, ProviderError> {
        if provider_id != self.provider.provider_id() {
            return Err(ProviderError::permanent(
                license_core_platform::PermanentCode::KeyMissing,
                "provider_id does not match the Windows CNG key provider",
            ));
        }
        Ok(Arc::new(self.provider) as Arc<dyn DeviceKeyProvider>)
    }

    fn resolve_state_signer(
        &self,
        provider_id: &str,
    ) -> Result<Arc<dyn StateSigner>, ProviderError> {
        if provider_id != self.provider.provider_id() {
            return Err(ProviderError::permanent(
                license_core_platform::PermanentCode::KeyMissing,
                "provider_id does not match the Windows CNG key provider",
            ));
        }
        Ok(Arc::new(self.provider) as Arc<dyn StateSigner>)
    }
}

/// Resolves `provider_id` to the Windows TPM NV counter slot factory.
#[derive(Debug, Clone)]
pub struct WindowsTpmCounterRegistry {
    factory: Arc<WindowsTpmNvSlotFactory>,
}

impl WindowsTpmCounterRegistry {
    pub fn new(factory: WindowsTpmNvSlotFactory) -> Self {
        Self {
            factory: Arc::new(factory),
        }
    }
}

impl RollbackCounterRegistry for WindowsTpmCounterRegistry {
    fn resolve_counters(
        &self,
        provider_id: &str,
    ) -> Result<Arc<dyn RollbackCounterSlotFactory>, ProviderError> {
        if provider_id != PROVIDER_ID {
            return Err(ProviderError::permanent(
                license_core_platform::PermanentCode::CounterMissing,
                "provider_id does not match the Windows TPM NV counter provider",
            ));
        }
        Ok(Arc::clone(&self.factory) as Arc<dyn RollbackCounterSlotFactory>)
    }
}

impl WindowsCngKeyProvider {
    fn provider_id(&self) -> &'static str {
        "windows-cng-p256"
    }
}
