import { invoke } from '@tauri-apps/api/core';
import type {
  PublicCapabilities,
  PublicEntitlementView,
  PublicLicenseError,
  PublicLicenseStatus,
  ProtectedReport,
} from './types';

const COMMAND_PREFIX = 'plugin:license-core|';

export const licenseClient = {
  status: () => invoke<PublicLicenseStatus>(`${COMMAND_PREFIX}license_status`),
  capabilities: () =>
    invoke<PublicCapabilities>(`${COMMAND_PREFIX}license_public_capabilities`),
  entitlement: (module: string) =>
    invoke<PublicEntitlementView>(`${COMMAND_PREFIX}license_entitlement_view`, { module }),
  activationRequest: () =>
    invoke<number[]>(`${COMMAND_PREFIX}license_create_activation_request`),
  importLicense: (bytes: number[]) =>
    invoke<PublicLicenseStatus>(`${COMMAND_PREFIX}license_import`, { bytes }),
  renewalRequest: () =>
    invoke<number[]>(`${COMMAND_PREFIX}license_create_renewal_request`),
  importPolicy: (bytes: number[]) =>
    invoke<PublicLicenseStatus>(`${COMMAND_PREFIX}license_import_policy`, { bytes }),
  protectedReport: () =>
    invoke<ProtectedReport>(`${COMMAND_PREFIX}protected_reports_generate`),
};

export function normalizeLicenseError(error: unknown): PublicLicenseError {
  if (isPublicLicenseError(error)) {
    return error;
  }
  return {
    code: 'TEMPORARILY_UNAVAILABLE',
    message: 'License Core is unavailable.',
    retryable: true,
  };
}

function isPublicLicenseError(value: unknown): value is PublicLicenseError {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.code === 'string' &&
    typeof candidate.message === 'string' &&
    typeof candidate.retryable === 'boolean'
  );
}
