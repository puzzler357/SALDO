// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Arc;

#[cfg(debug_assertions)]
use tauri::Manager;

#[tauri::command]
fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// Builds the production License Core facade.
///
/// On Windows this wires the real CNG key provider, TPM NV counter factory,
/// and per-user durable store into a [`license_core::LicenseController`]. If
/// any platform component is unavailable, the plugin falls back to the
/// unconfigured facade so the application still starts.
fn build_license_core() -> Arc<dyn license_core_tauri::LicenseCoreFacade> {
    #[cfg(windows)]
    {
        if let Ok(facade) = build_windows_production() {
            return facade;
        }
    }
    Arc::new(license_core_tauri::UnconfiguredLicenseCore)
}

#[cfg(windows)]
fn build_windows_production(
) -> Result<Arc<dyn license_core_tauri::LicenseCoreFacade>, Box<dyn std::error::Error>> {
    use license_core::{ControllerConfig, PinnedReleaseKey};
    use license_core_tauri::ControllerLicenseCore;
    use license_core_windows::{
        WindowsCngKeyProvider, WindowsCngKeyRegistry, WindowsProductionCore,
        WindowsTpmCounterRegistry, WindowsTpmNvConfig, WindowsTpmNvSlotFactory,
    };

    let store = license_core_windows::WindowsDurableStore::open(default_store_root())?;

    let key_provider = WindowsCngKeyProvider::open()?;
    let keys = WindowsCngKeyRegistry::new(key_provider);

    // TPM NV indices for the counter pool. At least two are required so a
    // staged activation can be provisioned while the committed activation
    // still owns its counter.
    let tpm_configs = [
        WindowsTpmNvConfig {
            nv_index: 0x0100_0010,
            owner_authorization: zeroize::Zeroizing::new(Vec::new()),
            index_authorization: zeroize::Zeroizing::new(Vec::new()),
        },
        WindowsTpmNvConfig {
            nv_index: 0x0100_0011,
            owner_authorization: zeroize::Zeroizing::new(Vec::new()),
            index_authorization: zeroize::Zeroizing::new(Vec::new()),
        },
    ];
    let factory = WindowsTpmNvSlotFactory::new(tpm_configs.to_vec())?;
    let counters = WindowsTpmCounterRegistry::new(factory);

    let config = ControllerConfig {
        product_id: "com.gas.accounting".to_owned(),
        current_client_version: env!("CARGO_PKG_VERSION").to_owned(),
        pinned_release_keys: vec![PinnedReleaseKey {
            key_id: "b6c5a3a2c1f0e9d8c7b6a5948382716f".to_owned(),
            public_key: vec![0_u8; 32],
        }],
        factory_policy_bundle: Vec::new(),
        device_key_provider_id: "windows-cng-p256".to_owned(),
        counter_provider_id: "windows-tpm2-nv".to_owned(),
    };

    let production = WindowsProductionCore::new(config, store, keys, counters)?;
    let controller = production
        .controller()
        .map_err(|e| Box::new(e) as Box<dyn std::error::Error>)?;
    Ok(Arc::new(ControllerLicenseCore::new(Arc::new(controller))))
}

#[cfg(windows)]
fn default_store_root() -> std::path::PathBuf {
    let mut root = std::env::var("LOCALAPPDATA")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|_| std::path::PathBuf::from("."));
    root.push("GAS");
    root.push("license-core");
    root
}

#[cfg(not(windows))]
fn default_store_root() -> std::path::PathBuf {
    std::path::PathBuf::from(".")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(license_core_tauri::init(build_license_core()))
        .invoke_handler(tauri::generate_handler![get_app_version])
        .setup(|_app| {
            #[cfg(debug_assertions)]
            {
                let window = _app.get_webview_window("main").unwrap();
                window.open_devtools();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
