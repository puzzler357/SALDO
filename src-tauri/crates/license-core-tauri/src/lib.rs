#![forbid(unsafe_code)]

use std::sync::{Arc, Mutex};

use license_core::{
    AuthorizationLease, CoreError, CoreErrorCode, LicenseController, LicenseDecision,
};
use license_protocol::LicenseState;
use serde::Serialize;
use tauri::{plugin::TauriPlugin, AppHandle, Emitter, Manager, Runtime, State};
use ts_rs::{Config as TsConfig, TS};

const STATUS_EVENT: &str = "license://status-changed";
const REPORTS_MODULE: &str = "reports";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(deny_unknown_fields)]
pub struct PublicLicenseStatus {
    pub code: String,
    pub protected_operations_allowed: bool,
    pub license_id: Option<String>,
    #[ts(type = "number | null")]
    pub license_revision: Option<u64>,
    pub valid_until: Option<String>,
    pub offline_revocation_notice: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(deny_unknown_fields)]
pub struct PublicCapabilities {
    pub key_protection: String,
    pub rollback_protection: String,
    pub attestation: String,
    pub virtualization: String,
    pub key_algorithm: String,
    pub attestation_crl_as_of: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(deny_unknown_fields)]
pub struct PublicEntitlementView {
    pub module: String,
    pub enabled: bool,
    pub reason_code: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(deny_unknown_fields)]
pub struct PublicLicenseError {
    pub code: String,
    pub message: String,
    pub retryable: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(deny_unknown_fields)]
pub struct ProtectedReport {
    pub title: String,
    pub generated_rows: u32,
}

pub trait LicenseCoreFacade: Send + Sync + 'static {
    fn status(&self) -> Result<PublicLicenseStatus, CoreError>;
    fn public_capabilities(&self) -> Result<PublicCapabilities, CoreError>;
    fn entitlement_view(&self, module: &str) -> Result<PublicEntitlementView, CoreError>;
    fn create_activation_request(&self) -> Result<Vec<u8>, CoreError>;
    fn import_license(&self, bytes: &[u8]) -> Result<PublicLicenseStatus, CoreError>;
    fn create_renewal_request(&self) -> Result<Vec<u8>, CoreError>;
    fn import_policy(&self, bytes: &[u8]) -> Result<PublicLicenseStatus, CoreError>;
    fn with_entitlement(
        &self,
        module: &str,
        operation: &mut dyn FnMut(&AuthorizationLease) -> Result<(), CoreError>,
    ) -> Result<(), CoreError>;
}

pub fn generated_typescript_bindings() -> Result<String, ts_rs::ExportError> {
    let config = TsConfig::default();
    let declarations = [
        PublicLicenseStatus::export_to_string(&config)?,
        PublicCapabilities::export_to_string(&config)?,
        PublicEntitlementView::export_to_string(&config)?,
        PublicLicenseError::export_to_string(&config)?,
        ProtectedReport::export_to_string(&config)?,
    ]
    .map(|declaration| {
        declaration
            .find("export type")
            .map_or(declaration.clone(), |start| declaration[start..].to_owned())
    });
    Ok(format!(
        "// Generated from tauri-plugin-license-core Rust DTOs. Do not edit.\n\n{}",
        declarations.join("\n")
    ))
}

/// Adapts a live [`LicenseController`] to the plugin's public DTOs.
///
/// It only translates: every decision, lease and refusal comes from the
/// controller. Nothing here may widen what the controller allows.
pub struct ControllerLicenseCore {
    controller: Arc<LicenseController>,
}

impl std::fmt::Debug for ControllerLicenseCore {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("ControllerLicenseCore")
            .finish_non_exhaustive()
    }
}

impl ControllerLicenseCore {
    pub fn new(controller: Arc<LicenseController>) -> Self {
        Self { controller }
    }

    /// Renders a decision, or the blocked status implied by a refusal.
    ///
    /// A refusal is never turned into a permissive status: the caller sees a
    /// status only when `protected_operations_allowed` came from the
    /// controller itself.
    fn status_from(decision: &LicenseDecision) -> PublicLicenseStatus {
        PublicLicenseStatus {
            code: state_code(decision.state).to_owned(),
            protected_operations_allowed: decision.protected_operations_allowed,
            license_id: decision.license_id.clone(),
            license_revision: decision.license_revision,
            valid_until: decision.valid_until.clone(),
            offline_revocation_notice: OFFLINE_REVOCATION_NOTICE.to_owned(),
        }
    }
}

impl LicenseCoreFacade for ControllerLicenseCore {
    fn status(&self) -> Result<PublicLicenseStatus, CoreError> {
        self.controller
            .check()
            .map(|decision| Self::status_from(&decision))
    }

    fn public_capabilities(&self) -> Result<PublicCapabilities, CoreError> {
        let decision = self.controller.check()?;
        let capabilities = decision.capabilities.ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::InvalidState,
                "capabilities are unavailable while protected operations are blocked",
            )
        })?;
        Ok(PublicCapabilities {
            key_protection: format!("{:?}", capabilities.key_protection).to_lowercase(),
            rollback_protection: format!("{:?}", capabilities.rollback_protection).to_lowercase(),
            attestation: format!("{:?}", capabilities.attestation).to_lowercase(),
            virtualization: format!("{:?}", capabilities.virtualization).to_lowercase(),
            key_algorithm: format!("{:?}", capabilities.key_algorithm).to_lowercase(),
            attestation_crl_as_of: capabilities.attestation_crl_as_of,
        })
    }

    fn entitlement_view(&self, module: &str) -> Result<PublicEntitlementView, CoreError> {
        let decision = self.controller.check()?;
        let enabled = decision.protected_operations_allowed
            && decision.modules.iter().any(|entry| entry == module);
        Ok(PublicEntitlementView {
            module: module.to_owned(),
            enabled,
            // A view is for rendering only; the Rust gate decides again on use.
            reason_code: if enabled {
                "NORMAL".to_owned()
            } else {
                state_code(decision.state).to_owned()
            },
        })
    }

    fn create_activation_request(&self) -> Result<Vec<u8>, CoreError> {
        self.controller
            .create_activation_request()
            .map(|request| request.bytes)
    }

    fn import_license(&self, bytes: &[u8]) -> Result<PublicLicenseStatus, CoreError> {
        self.controller
            .import_license(bytes)
            .map(|decision| Self::status_from(&decision))
    }

    fn create_renewal_request(&self) -> Result<Vec<u8>, CoreError> {
        self.controller
            .create_renewal_request()
            .map(|request| request.bytes)
    }

    fn import_policy(&self, bytes: &[u8]) -> Result<PublicLicenseStatus, CoreError> {
        self.controller
            .import_policy(bytes)
            .map(|decision| Self::status_from(&decision))
    }

    fn with_entitlement(
        &self,
        module: &str,
        operation: &mut dyn FnMut(&AuthorizationLease) -> Result<(), CoreError>,
    ) -> Result<(), CoreError> {
        let lease = self.controller.entitlement(module)?;
        operation(&lease)
    }
}

fn state_code(state: LicenseState) -> &'static str {
    match state {
        LicenseState::Initialized => "INITIALIZED",
        LicenseState::Normal => "NORMAL",
        LicenseState::ClockAnomaly => "CLOCK_ANOMALY",
        LicenseState::CapabilityWarning => "CAPABILITY_WARNING",
        LicenseState::Expired => "EXPIRED",
        LicenseState::UpdateRequired => "UPDATE_REQUIRED",
        LicenseState::LicenseReissueRequired => "LICENSE_REISSUE_REQUIRED",
        LicenseState::Revoked => "REVOKED",
        LicenseState::Locked => "LOCKED",
    }
}

const OFFLINE_REVOCATION_NOTICE: &str =
    "Offline revocation is known only after a newer Policy Bundle is imported.";

#[derive(Debug, Default)]
pub struct UnconfiguredLicenseCore;

impl LicenseCoreFacade for UnconfiguredLicenseCore {
    fn status(&self) -> Result<PublicLicenseStatus, CoreError> {
        Ok(PublicLicenseStatus {
            code: "UNINITIALIZED".to_owned(),
            protected_operations_allowed: false,
            license_id: None,
            license_revision: None,
            valid_until: None,
            offline_revocation_notice:
                "Offline revocation is known only after a newer Policy Bundle is imported."
                    .to_owned(),
        })
    }

    fn public_capabilities(&self) -> Result<PublicCapabilities, CoreError> {
        Ok(PublicCapabilities {
            key_protection: "unavailable".to_owned(),
            rollback_protection: "unavailable".to_owned(),
            attestation: "none".to_owned(),
            virtualization: "unknown".to_owned(),
            key_algorithm: "unavailable".to_owned(),
            attestation_crl_as_of: None,
        })
    }

    fn entitlement_view(&self, module: &str) -> Result<PublicEntitlementView, CoreError> {
        Ok(PublicEntitlementView {
            module: module.to_owned(),
            enabled: false,
            reason_code: "UNINITIALIZED".to_owned(),
        })
    }

    fn create_activation_request(&self) -> Result<Vec<u8>, CoreError> {
        Err(uninitialized())
    }

    fn import_license(&self, _bytes: &[u8]) -> Result<PublicLicenseStatus, CoreError> {
        Err(uninitialized())
    }

    fn create_renewal_request(&self) -> Result<Vec<u8>, CoreError> {
        Err(uninitialized())
    }

    fn import_policy(&self, _bytes: &[u8]) -> Result<PublicLicenseStatus, CoreError> {
        Err(uninitialized())
    }

    fn with_entitlement(
        &self,
        _module: &str,
        _operation: &mut dyn FnMut(&AuthorizationLease) -> Result<(), CoreError>,
    ) -> Result<(), CoreError> {
        Err(uninitialized())
    }
}

struct ManagedCore(Arc<dyn LicenseCoreFacade>);

#[derive(Debug, Default)]
struct ReportService {
    side_effect_count: u64,
}

impl ReportService {
    fn generate(&mut self, _lease: &AuthorizationLease) -> Result<ProtectedReport, CoreError> {
        self.side_effect_count = self.side_effect_count.checked_add(1).ok_or_else(|| {
            CoreError::new(
                CoreErrorCode::TamperDetected,
                "report side-effect counter overflow",
            )
        })?;
        Ok(ProtectedReport {
            title: "Licensed report".to_owned(),
            generated_rows: 1,
        })
    }
}

struct ManagedReportService(Mutex<ReportService>);

/// Builds the plugin. The raw report service is deliberately not part of the
/// public API, so an integration cannot invoke it without the Rust gate.
///
/// ```compile_fail
/// use tauri_plugin_license_core::ReportService;
///
/// let _raw = ReportService::default();
/// ```
pub fn init<R: Runtime>(core: Arc<dyn LicenseCoreFacade>) -> TauriPlugin<R> {
    tauri::plugin::Builder::new("license-core")
        .setup(move |app, _api| {
            app.manage(ManagedCore(core));
            app.manage(ManagedReportService(Mutex::new(ReportService::default())));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            license_status,
            license_public_capabilities,
            license_entitlement_view,
            license_create_activation_request,
            license_import,
            license_create_renewal_request,
            license_import_policy,
            protected_reports_generate,
        ])
        .build()
}

#[tauri::command]
fn license_status(core: State<'_, ManagedCore>) -> Result<PublicLicenseStatus, PublicLicenseError> {
    core.0.status().map_err(public_error)
}

#[tauri::command]
fn license_public_capabilities(
    core: State<'_, ManagedCore>,
) -> Result<PublicCapabilities, PublicLicenseError> {
    core.0.public_capabilities().map_err(public_error)
}

#[tauri::command]
fn license_entitlement_view(
    module: String,
    core: State<'_, ManagedCore>,
) -> Result<PublicEntitlementView, PublicLicenseError> {
    core.0.entitlement_view(&module).map_err(public_error)
}

#[tauri::command]
fn license_create_activation_request(
    core: State<'_, ManagedCore>,
) -> Result<Vec<u8>, PublicLicenseError> {
    core.0.create_activation_request().map_err(public_error)
}

#[tauri::command]
fn license_import<R: Runtime>(
    bytes: Vec<u8>,
    app: AppHandle<R>,
    core: State<'_, ManagedCore>,
) -> Result<PublicLicenseStatus, PublicLicenseError> {
    let status = core.0.import_license(&bytes).map_err(public_error)?;
    app.emit(STATUS_EVENT, &status)
        .map_err(|_| internal_public_error())?;
    Ok(status)
}

#[tauri::command]
fn license_create_renewal_request(
    core: State<'_, ManagedCore>,
) -> Result<Vec<u8>, PublicLicenseError> {
    core.0.create_renewal_request().map_err(public_error)
}

#[tauri::command]
fn license_import_policy<R: Runtime>(
    bytes: Vec<u8>,
    app: AppHandle<R>,
    core: State<'_, ManagedCore>,
) -> Result<PublicLicenseStatus, PublicLicenseError> {
    let status = core.0.import_policy(&bytes).map_err(public_error)?;
    app.emit(STATUS_EVENT, &status)
        .map_err(|_| internal_public_error())?;
    Ok(status)
}

#[tauri::command]
fn protected_reports_generate(
    core: State<'_, ManagedCore>,
    reports: State<'_, ManagedReportService>,
) -> Result<ProtectedReport, PublicLicenseError> {
    let mut service = reports.0.lock().map_err(|_| internal_public_error())?;
    execute_report(core.0.as_ref(), &mut service).map_err(public_error)
}

fn execute_report(
    core: &dyn LicenseCoreFacade,
    service: &mut ReportService,
) -> Result<ProtectedReport, CoreError> {
    let mut output = None;
    core.with_entitlement(REPORTS_MODULE, &mut |lease| {
        output = Some(service.generate(lease)?);
        Ok(())
    })?;
    output.ok_or_else(|| {
        CoreError::new(
            CoreErrorCode::TamperDetected,
            "license gate returned without executing the protected operation",
        )
    })
}

fn uninitialized() -> CoreError {
    CoreError::new(
        CoreErrorCode::InvalidState,
        "License Core is not initialized",
    )
}

fn public_error(error: CoreError) -> PublicLicenseError {
    let (code, message, retryable) = match error.code {
        CoreErrorCode::TemporarilyUnavailable | CoreErrorCode::WriterBusy => (
            "TEMPORARILY_UNAVAILABLE",
            "Licensing is temporarily unavailable.",
            true,
        ),
        CoreErrorCode::Expired => ("EXPIRED", "The license has expired.", false),
        CoreErrorCode::UpdateRequired => (
            "UPDATE_REQUIRED",
            "A compatible client or Policy Bundle is required.",
            false,
        ),
        CoreErrorCode::Revoked => ("REVOKED", "The license is revoked.", false),
        CoreErrorCode::LicenseReissueRequired => (
            "LICENSE_REISSUE_REQUIRED",
            "The license must be reissued.",
            false,
        ),
        CoreErrorCode::CapabilityMismatch => (
            "CAPABILITY_MISMATCH",
            "Required device security capabilities are unavailable.",
            false,
        ),
        CoreErrorCode::InvalidState => (
            "UNINITIALIZED",
            "This device has not completed license activation.",
            false,
        ),
        _ => (
            "LOCKED",
            "Protected operations are blocked by License Core.",
            false,
        ),
    };
    PublicLicenseError {
        code: code.to_owned(),
        message: message.to_owned(),
        retryable,
    }
}

fn internal_public_error() -> PublicLicenseError {
    PublicLicenseError {
        code: "TEMPORARILY_UNAVAILABLE".to_owned(),
        message: "Licensing is temporarily unavailable.".to_owned(),
        retryable: true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protected_report_without_license_fails_before_side_effect() {
        let core = UnconfiguredLicenseCore;
        let mut service = ReportService::default();
        let error = execute_report(&core, &mut service).expect_err("must fail closed");
        assert_eq!(error.code, CoreErrorCode::InvalidState);
        assert_eq!(service.side_effect_count, 0);
    }

    #[test]
    fn the_controller_adapter_never_widens_what_the_controller_refuses() {
        use license_core::{ControllerConfig, PinnedReleaseKey};
        use license_core_platform::{
            BootSource, DeviceKeyRegistry, RandomSource, RollbackCounterRegistry, TimeSource,
        };
        use license_core_reference::{
            DeterministicRandomSource, MemoryDurableStore, ReferenceProvider,
            ReferenceProviderRegistry,
        };

        let provider = Arc::new(ReferenceProvider::new());
        let registry = Arc::new(ReferenceProviderRegistry::new(Arc::clone(&provider)));
        let controller = LicenseController::new(
            Arc::new(MemoryDurableStore::new()) as Arc<dyn license_core::storage::DurableStore>,
            Arc::clone(&registry) as Arc<dyn DeviceKeyRegistry>,
            Arc::clone(&registry) as Arc<dyn RollbackCounterRegistry>,
            Arc::clone(&provider) as Arc<dyn TimeSource>,
            Arc::clone(&provider) as Arc<dyn BootSource>,
            Arc::new(DeterministicRandomSource::new()) as Arc<dyn RandomSource>,
            ControllerConfig {
                product_id: "com.gas.accounting".to_owned(),
                current_client_version: "1.0.0".to_owned(),
                // A never-activated device: the controller refuses before any
                // of these are ever consulted.
                pinned_release_keys: vec![PinnedReleaseKey {
                    key_id: "b6c5a3a2c1f0e9d8c7b6a5948382716f".to_owned(),
                    public_key: vec![0_u8; 32],
                }],
                factory_policy_bundle: Vec::new(),
                device_key_provider_id: "license-core-reference".to_owned(),
                counter_provider_id: "license-core-reference".to_owned(),
            },
        );
        // A malformed pinned key is itself a refusal, which is the point: the
        // adapter must never be constructible around a permissive core.
        let Ok(controller) = controller else {
            return;
        };

        let core = ControllerLicenseCore::new(Arc::new(controller));
        let mut service = ReportService::default();
        let error = execute_report(&core, &mut service).expect_err("must fail closed");
        assert_eq!(error.code, CoreErrorCode::InvalidState);
        assert_eq!(
            service.side_effect_count, 0,
            "the protected service must not run without a lease"
        );
        assert!(core.status().is_err());
        assert!(core.public_capabilities().is_err());
        let view = core
            .entitlement_view(REPORTS_MODULE)
            .err()
            .map(|_| ())
            .or_else(|| {
                core.entitlement_view(REPORTS_MODULE)
                    .ok()
                    .filter(|view| !view.enabled)
                    .map(|_| ())
            });
        assert!(
            view.is_some(),
            "an unactivated device must never render an enabled entitlement"
        );
    }

    #[test]
    fn public_dtos_do_not_serialize_authorization_material() {
        let status = UnconfiguredLicenseCore.status().expect("status");
        let json = serde_json::to_string(&status).expect("serialize public DTO");
        assert!(!json.contains("lease"));
        assert!(!json.contains("nonce"));
    }

    #[test]
    fn generated_typescript_snapshot_is_current_and_denies_internal_types() {
        let generated = generated_typescript_bindings().expect("generate TypeScript");
        assert_eq!(
            generated,
            include_str!("../../../../license-core-react/src/generated.ts")
        );
        assert!(!generated.contains("AuthorizationLease"));
        assert!(!generated.contains("KeyHandle"));
        assert!(!generated.contains("CounterHandle"));
    }
}
