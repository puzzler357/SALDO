// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod db;

use std::sync::Arc;

use tauri::Manager;

use db::commands::DbState;

#[tauri::command]
fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// Opens gas.db where tauri-plugin-sql kept it.
///
/// The plugin resolved `sqlite:gas.db` against app_config_dir(). On Windows
/// that is the same %APPDATA%\com.gas.accounting as app_data_dir(), but not on
/// every platform, and app_local_data_dir() is %LOCALAPPDATA% even on Windows.
/// Any other directory would start every existing installation on an empty
/// database without a word.
fn open_database(app: &tauri::App) -> Result<Arc<db::Database>, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    db::Database::open(&dir.join(db::DATABASE_FILE))
        .map(Arc::new)
        .map_err(|e| e.to_string())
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
            db::commands::db_serialize
        ])
        .setup(|app| {
            // Before the window's scripts can ask for anything: the schema is
            // applied here, ahead of any licence mode.
            let database = open_database(app);
            if let Err(reason) = &database {
                eprintln!("[SQLite] Could not open the database: {reason}");
            }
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
