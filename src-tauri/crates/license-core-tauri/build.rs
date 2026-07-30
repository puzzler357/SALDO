const COMMANDS: &[&str] = &[
    "license_status",
    "license_public_capabilities",
    "license_entitlement_view",
    "license_create_activation_request",
    "license_import",
    "license_create_renewal_request",
    "license_import_policy",
    "protected_reports_generate",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).build();
}
