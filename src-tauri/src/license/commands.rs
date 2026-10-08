//! Tauri commands for the licence screen (9.1).
//!
//! None takes a state or a mode: the webview can ask for things to be done
//! (import this file, write a request there) and read the result, never tell
//! Rust what the result is.

use std::path::PathBuf;
use std::sync::Arc;

use serde::Serialize;
use tauri::State;

use super::client;
use super::files::OpResult;
use super::model::{ActivationMode, RequestType};
use super::{LicenseManager, StatusView};
use crate::db::commands::DbState;

/// The status plus whether the books are empty, which decides between the
/// activation screen and read-only browsing (8.2).
#[derive(Serialize)]
pub struct StatusResponse {
    #[serde(flatten)]
    pub view: StatusView,
    pub database_empty: bool,
    /// What an online check came to, for a notification; absent otherwise.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub outcome: Option<Outcome>,
}

#[derive(Serialize)]
pub struct Outcome {
    pub ok: bool,
    pub message: String,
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
    StatusResponse { view, database_empty, outcome: None }
}

#[tauri::command]
pub async fn license_status(
    manager: State<'_, Arc<LicenseManager>>,
    db: State<'_, DbState>,
) -> OpResult<StatusResponse> {
    let view = blocking(&manager, |m| Ok(m.status())).await?;
    Ok(with_database(view, &db))
}

/// "Проверить лицензию": asks the server for an ONLINE licence (5.2),
/// re-reads the files and the clock for any other. User-initiated, so it does
/// not wait for refresh_after.
#[tauri::command]
pub async fn license_refresh(
    manager: State<'_, Arc<LicenseManager>>,
    db: State<'_, DbState>,
) -> OpResult<StatusResponse> {
    let (view, outcome) = blocking(&manager, |m| {
        let online = m
            .installed_license()
            .is_some_and(|l| l.activation_mode == ActivationMode::Online);
        Ok(if online {
            let (view, outcome) = m.refresh_online();
            let ok = matches!(outcome, client::Outcome::Updated);
            (view, Some(Outcome { ok, message: outcome.message() }))
        } else {
            (m.refresh(), None)
        })
    })
    .await?;
    let mut response = with_database(view, &db);
    response.outcome = outcome;
    Ok(response)
}

/// 5.2 `/v1/activate`: activation by key over the network.
#[tauri::command]
pub async fn license_activate_online(
    manager: State<'_, Arc<LicenseManager>>,
    license_key: String,
) -> OpResult<StatusView> {
    blocking(&manager, move |m| m.activate_online(&license_key)).await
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

/// 7.2. With `path`: offline, the `.saldodeact` proof is written there for the
/// seller. Without: online, the server frees the seat itself.
#[tauri::command]
pub async fn license_deactivate(
    manager: State<'_, Arc<LicenseManager>>,
    path: Option<String>,
) -> OpResult<StatusView> {
    blocking(&manager, move |m| match path {
        Some(path) => m.deactivate(&PathBuf::from(path)),
        None => m.deactivate_online(),
    })
    .await
}

/// 12.3: the proof the office sync server asks for before it relays anything.
#[tauri::command]
pub async fn license_sync_proof(
    manager: State<'_, Arc<LicenseManager>>,
    challenge: String,
) -> OpResult<super::sync_proof::SyncProof> {
    blocking(&manager, move |m| m.sync_proof(&challenge)).await
}

#[tauri::command]
pub async fn license_report_time_anchor(
    manager: State<'_, Arc<LicenseManager>>,
    iso: String,
) -> OpResult<StatusView> {
    blocking(&manager, move |m| m.report_time_anchor(&iso)).await
}
