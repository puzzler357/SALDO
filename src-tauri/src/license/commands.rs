//! Tauri commands for the licence screen (9.1).
//!
//! None takes a state or a mode: the webview can ask for things to be done
//! (import this file, write a request there) and read the result, never tell
//! Rust what the result is.

use std::path::PathBuf;
use std::sync::Arc;

use serde::Serialize;
use tauri::State;

use super::files::OpResult;
use super::model::RequestType;
use super::{LicenseManager, StatusView};
use crate::db::commands::DbState;

/// The status plus whether the books are empty, which decides between the
/// activation screen and read-only browsing (8.2).
#[derive(Serialize)]
pub struct StatusResponse {
    #[serde(flatten)]
    pub view: StatusView,
    pub database_empty: bool,
}

async fn blocking<T, F>(manager: &State<'_, Arc<LicenseManager>>, work: F) -> OpResult<T>
where
    T: Send + 'static,
    F: FnOnce(&LicenseManager) -> OpResult<T> + Send + 'static,
{
    let manager = Arc::clone(manager.inner());
    tauri::async_runtime::spawn_blocking(move || work(&manager))
        .await
        .map_err(|e| e.to_string())?
}

fn with_database(view: StatusView, db: &DbState) -> StatusResponse {
    let database_empty = db.0.as_ref().map(|db| db.is_empty()).unwrap_or(true);
    StatusResponse { view, database_empty }
}

#[tauri::command]
pub async fn license_status(
    manager: State<'_, Arc<LicenseManager>>,
    db: State<'_, DbState>,
) -> OpResult<StatusResponse> {
    let view = blocking(&manager, |m| Ok(m.status())).await?;
    Ok(with_database(view, &db))
}

/// "Проверить лицензию". Until the network client (stage 4) this re-reads the
/// files and the clock.
#[tauri::command]
pub async fn license_refresh(
    manager: State<'_, Arc<LicenseManager>>,
    db: State<'_, DbState>,
) -> OpResult<StatusResponse> {
    let view = blocking(&manager, |m| Ok(m.refresh())).await?;
    Ok(with_database(view, &db))
}

#[tauri::command]
pub async fn license_export_request(
    manager: State<'_, Arc<LicenseManager>>,
    kind: String,
    path: String,
    license_key: Option<String>,
) -> OpResult<StatusView> {
    let kind = match kind.as_str() {
        "ACTIVATE" => RequestType::Activate,
        "REBIND" => RequestType::Rebind,
        other => return Err(format!("Неизвестный тип запроса {other}")),
    };
    blocking(&manager, move |m| m.export_request(kind, license_key, &PathBuf::from(path))).await
}

#[tauri::command]
pub async fn license_import(manager: State<'_, Arc<LicenseManager>>, path: String) -> OpResult<StatusView> {
    blocking(&manager, move |m| m.import(&PathBuf::from(path))).await
}

/// Offline deactivation: writes the `.gasdeact` proof to `path`. The online
/// path (stage 5) will not need one.
#[tauri::command]
pub async fn license_deactivate(manager: State<'_, Arc<LicenseManager>>, path: String) -> OpResult<StatusView> {
    blocking(&manager, move |m| m.deactivate(&PathBuf::from(path))).await
}

#[tauri::command]
pub async fn license_report_time_anchor(
    manager: State<'_, Arc<LicenseManager>>,
    iso: String,
) -> OpResult<StatusView> {
    blocking(&manager, move |m| m.report_time_anchor(&iso)).await
}
