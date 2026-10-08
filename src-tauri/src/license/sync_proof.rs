//! Proof for the office sync server (LICENSING_SPEC.md 12.3): "this device
//! holds a valid licence of this company".
//!
//! The sync server sends a random challenge; SALDO answers with its licence
//! file and the challenge signed by the device key. The server checks the
//! vendor's signature on the licence, the device's signature on the
//! challenge, the dates, and that every device belongs to one customer. Only
//! then does it accept and relay operations.
//!
//! The device key never leaves Rust, so the webview asks for the proof here.

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde::Serialize;
use serde_json::Value;

use super::files::OpResult;
use super::LicenseManager;
use crate::db::guard::Mode;

/// Signed bytes are `DOMAIN + challenge`. The prefix keeps a sync proof from
/// ever meaning anything else - it can never pass for a signed request.
pub const DOMAIN: &str = "SALDO-sync-v1\n";

#[derive(Debug, Serialize)]
pub struct SyncProof {
    /// The licence envelope exactly as installed.
    pub license: Value,
    pub device_sig: String,
}

fn challenge_is_plain(challenge: &str) -> bool {
    (16..=128).contains(&challenge.len())
        && challenge
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

impl LicenseManager {
    /// Refused unless the licence currently allows work: a device that may not
    /// write has no business relaying operations to the office.
    pub fn sync_proof(&self, challenge: &str) -> OpResult<SyncProof> {
        // Only a random token is signed; nothing a caller could shape into a
        // message with another meaning.
        if !challenge_is_plain(challenge) {
            return Err("Неверный вызов сервера синхронизации".into());
        }
        let status = self.refresh();
        if status.state.mode() != Mode::Full {
            return Err("Лицензия этого компьютера не действует: синхронизация недоступна".into());
        }
        let bytes = self.store.license_bytes().ok_or("Лицензия не установлена")?;
        let license: Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
        let stored = self.store.load().ok_or("Ключ устройства недоступен")?;
        let device = stored.device.ok_or("Ключ устройства недоступен")?;
        let signature = device.sign_bytes(format!("{DOMAIN}{challenge}").as_bytes());
        Ok(SyncProof {
            license,
            device_sig: URL_SAFE_NO_PAD.encode(signature),
        })
    }
}
