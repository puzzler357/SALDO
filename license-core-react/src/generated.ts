// Generated from tauri-plugin-license-core Rust DTOs. Do not edit.

export type PublicLicenseStatus = { code: string, protected_operations_allowed: boolean, license_id: string | null, license_revision: number | null, valid_until: string | null, offline_revocation_notice: string, };

export type PublicCapabilities = { key_protection: string, rollback_protection: string, attestation: string, virtualization: string, key_algorithm: string, attestation_crl_as_of: string | null, };

export type PublicEntitlementView = { module: string, enabled: boolean, reason_code: string, };

export type PublicLicenseError = { code: string, message: string, retryable: boolean, };

export type ProtectedReport = { title: string, generated_rows: number, };
