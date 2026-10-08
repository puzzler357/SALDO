// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod db;
mod license;

use std::sync::Arc;

use tauri::{Emitter, Manager};

use db::commands::DbState;
use license::client::{HttpTransport, Offline, Transport};
use license::keys::KeyRing;
use license::platform::SystemPlatform;
use license::LicenseManager;

#[tauri::command]
fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// Opens saldo.db where tauri-plugin-sql kept it.
///
/// The plugin resolved `sqlite:saldo.db` against app_config_dir(). On Windows
/// that is the same %APPDATA%\com.saldo.accounting as app_data_dir(), but not on
/// every platform, and app_local_data_dir() is %LOCALAPPDATA% even on Windows.
/// Any other directory would start every existing installation on an empty
/// database without a word.
fn open_database(app: &tauri::App) -> Result<Arc<db::Database>, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    db::Database::open(&dir.join(db::DATABASE_FILE))
        .map(Arc::new)
        .map_err(|e| e.to_string())
}

/// The licence manager, wired to the database guard and to the webview.
///
/// Every status it computes sets the guard's mode, so a licence that lapses
/// or is revoked mid-session stops writes at once, not at the next start.
fn start_licensing(
    app: &tauri::App,
    database: Option<Arc<db::Database>>,
) -> Result<Arc<LicenseManager>, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?.join("license");
    let version = env!("CARGO_PKG_VERSION");
    let transport: Arc<dyn Transport> = match HttpTransport::new(version) {
        Ok(http) => Arc::new(http),
        Err(error) => {
            // Without HTTPS the app still works: offline files, and whatever
            // lease the licence already carries.
            eprintln!("[License] no network client: {error}");
            Arc::new(Offline)
        }
    };
    let manager = Arc::new(LicenseManager::new(
        dir,
        Arc::new(SystemPlatform::default()),
        KeyRing::embedded(),
        version,
        transport,
    ));

    let handle = app.handle().clone();
    manager.on_change(move |view| {
        if let Some(database) = &database {
            database.guard().set_mode(view.state.mode());
        }
        let _ = handle.emit("license://changed", view);
    });

    // Before the window's scripts run: the first status sets the guard.
    manager.refresh();

    // 6: the high-water mark grows while the app runs, and a licence that
    // expires during the session is noticed within the interval.
    let ticking = Arc::clone(&manager);
    std::thread::spawn(move || loop {
        std::thread::sleep(license::clock::tick_interval());
        ticking.refresh();
    });

    // 5.2: at start-up if refresh_after has passed, then every 12 hours of
    // work - never more often. A failed attempt changes nothing and simply
    // waits for the next round.
    let refreshing = Arc::clone(&manager);
    std::thread::spawn(move || loop {
        if refreshing.refresh_due() {
            let (_, outcome) = refreshing.refresh_online();
            eprintln!("[License] background refresh: {}", outcome.message());
        }
        std::thread::sleep(license::client::REFRESH_INTERVAL);
    });

    Ok(manager)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            get_app_version,
            db::commands::db_select,
            db::commands::db_execute,
            db::commands::db_transaction,
            db::commands::db_serialize,
            license::commands::license_status,
            license::commands::license_refresh,
            license::commands::license_activate_online,
            license::commands::license_export_request,
            license::commands::license_import,
            license::commands::license_deactivate,
            license::commands::license_report_time_anchor,
            license::commands::license_sync_proof
        ])
        .setup(|app| {
            // Order matters (9.3): the schema is applied as the database
            // opens, before any licence mode exists; then the mode is computed
            // and set on the guard; only then can the window ask for anything.
            let database = open_database(app);
            if let Err(reason) = &database {
                eprintln!("[SQLite] Could not open the database: {reason}");
            }
            if let Ok(database) = &database {
                // Fail closed until the licence says otherwise.
                database.guard().set_mode(db::guard::Mode::ReadOnly);
            }

            let manager = start_licensing(app, database.as_ref().ok().cloned())?;
            app.manage(manager);
            app.manage(DbState(database));

            #[cfg(debug_assertions)]
            {
                let window = app.get_webview_window("main").unwrap();
                window.open_devtools();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
