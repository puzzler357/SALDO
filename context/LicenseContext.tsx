/**
 * The licence as the webview sees it: a read-out of what Rust computed.
 *
 * Nothing here decides anything. The mode that matters is enforced by the
 * shell's database guard (src-tauri/src/db/guard.rs); this context exists so
 * the UI can explain it and offer the right next step. A modified bundle that
 * claims FULL here still has every write refused.
 *
 * Sits between AuthProvider and AccountingProvider (LICENSING_SPEC.md 9.2),
 * so the mode is known before the books are loaded.
 */

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getDb, isTauriRuntime } from '../db/sql/connection';
import { readOwnTimeAnchor } from '../db/sql/timeAnchor';
import { getDeviceId } from '../utils/device';

export type LicenseState =
  | 'UNLICENSED' | 'INVALID' | 'MACHINE_MISMATCH' | 'REBIND_REQUIRED' | 'STATE_MISSING'
  | 'VERSION_NOT_COVERED' | 'CLOCK_ROLLBACK' | 'REVOKED' | 'EXPIRED' | 'LEASE_EXPIRED'
  | 'GRACE' | 'ACTIVE'
  /** The browser build: licensing does not apply there (12.1). */
  | 'WEB';

export interface LicenseSummary {
  license_id: string;
  customer_name: string;
  edition: string;
  features: string[];
  plan: 'PERPETUAL' | 'ANNUAL' | 'QUARTERLY' | 'MONTHLY';
  activation_mode: 'ONLINE' | 'OFFLINE';
  seats: number;
  activation_id: string;
  device_name: string;
  revision: number;
  issued_at: string;
  paid_until: string | null;
  grace_days: number;
  lease_until: string | null;
  max_version: string | null;
}

export interface LicenseStatus {
  state: LicenseState;
  mode: 'FULL' | 'READ_ONLY';
  reason: string | null;
  license: LicenseSummary | null;
  device_name: string;
  has_device_key: boolean;
  last_check: string | null;
  days_past_paid: number | null;
  grace_days_left: number | null;
  paid_warning_days: number | null;
  lease_warning_days: number | null;
  anomalies: number;
  database_empty: boolean;
  /** Present after an online check: what it came to. */
  outcome?: { ok: boolean; message: string };
}

interface LicenseContextValue {
  /** null until the first answer from the shell. */
  status: LicenseStatus | null;
  isReadOnly: boolean;
  /**
   * "Проверить лицензию": asks the server for an ONLINE licence. Resolves
   * with the server's verdict, if there was an exchange.
   */
  refresh: () => Promise<{ ok: boolean; message: string } | undefined>;
  /** Activation by key over the network (5.2). */
  activateOnline: (licenseKey: string) => Promise<void>;
  /** Asks for a file and imports it; resolves false if the dialog was cancelled. */
  importFile: () => Promise<boolean>;
  exportRequest: (kind: 'ACTIVATE' | 'REBIND', licenseKey?: string) => Promise<boolean>;
  /**
   * 7.2. 'online': the server frees the seat. 'file': a confirmation file
   * for the seller; resolves false if the save dialog was cancelled.
   */
  deactivate: (how: 'online' | 'file') => Promise<boolean>;
}

const WEB_STATUS: LicenseStatus = {
  state: 'WEB',
  mode: 'FULL',
  reason: null,
  license: null,
  device_name: '',
  has_device_key: false,
  last_check: null,
  days_past_paid: null,
  grace_days_left: null,
  paid_warning_days: null,
  lease_warning_days: null,
  anomalies: 0,
  database_empty: false
};

const LicenseContext = createContext<LicenseContextValue | undefined>(undefined);

async function invokeShell<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}

/** Commands reject with a sentence meant for the user. */
function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

export const LicenseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const desktop = isTauriRuntime();
  const [status, setStatus] = useState<LicenseStatus | null>(desktop ? null : WEB_STATUS);

  const load = useCallback(async (command: 'license_status' | 'license_refresh') => {
    setStatus(await invokeShell<LicenseStatus>(command));
  }, []);

  useEffect(() => {
    if (!desktop) return;
    let unlisten: (() => void) | undefined;
    let disposed = false;

    load('license_status').catch(error => console.error('[License] status', error));

    // Rust announces every change: an expiry noticed by the 30-minute check,
    // an import, a revocation. The event carries no database_empty, so the
    // full status is re-read.
    import('@tauri-apps/api/event').then(({ listen }) =>
      listen('license://changed', () => {
        load('license_status').catch(error => console.error('[License] status', error));
      })
    ).then(stop => {
      if (disposed) stop();
      else unlisten = stop;
    });

    // 6.1: once the books are open, report the newest audit row this device
    // wrote. It can only raise Rust's high-water mark, never lower it.
    getDb()
      .then(db => readOwnTimeAnchor(db, getDeviceId()))
      .then(iso => iso ? invokeShell('license_report_time_anchor', { iso }) : undefined)
      .catch(error => console.warn('[License] time anchor not reported', error));

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [desktop, load]);

  const refresh = useCallback(async () => {
    if (!desktop) return undefined;
    const next = await invokeShell<LicenseStatus>('license_refresh');
    setStatus(next);
    return next.outcome;
  }, [desktop]);

  const activateOnline = useCallback(async (licenseKey: string) => {
    try {
      await invokeShell('license_activate_online', { licenseKey });
    } catch (error) {
      throw toError(error);
    }
    await load('license_status');
  }, [load]);

  const importFile = useCallback(async () => {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const path = await open({
      multiple: false,
      directory: false,
      filters: [{ name: 'SALDO', extensions: ['saldolic', 'saldoclock'] }]
    });
    if (typeof path !== 'string') return false;
    try {
      await invokeShell('license_import', { path });
    } catch (error) {
      throw toError(error);
    }
    await load('license_status');
    return true;
  }, [load]);

  const exportRequest = useCallback(async (kind: 'ACTIVATE' | 'REBIND', licenseKey?: string) => {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({
      defaultPath: kind === 'ACTIVATE' ? 'activation_request.saldoreq' : 'rebind_request.saldoreq',
      filters: [{ name: 'SALDO', extensions: ['saldoreq'] }]
    });
    if (!path) return false;
    try {
      await invokeShell('license_export_request', { kind, path, licenseKey: licenseKey ?? null });
    } catch (error) {
      throw toError(error);
    }
    await load('license_status');
    return true;
  }, [load]);

  const deactivate = useCallback(async (how: 'online' | 'file') => {
    let path: string | null = null;
    if (how === 'file') {
      const { save } = await import('@tauri-apps/plugin-dialog');
      path = await save({
        defaultPath: 'deactivation_proof.saldodeact',
        filters: [{ name: 'SALDO', extensions: ['saldodeact'] }]
      });
      if (!path) return false;
    }
    try {
      await invokeShell('license_deactivate', { path });
    } catch (error) {
      throw toError(error);
    }
    await load('license_status');
    return true;
  }, [load]);

  return (
    <LicenseContext.Provider
      value={{
        status,
        isReadOnly: status?.mode === 'READ_ONLY',
        refresh,
        activateOnline,
        importFile,
        exportRequest,
        deactivate
      }}
    >
      {children}
    </LicenseContext.Provider>
  );
};

export function useLicense(): LicenseContextValue {
  const value = useContext(LicenseContext);
  if (!value) throw new Error('useLicense must be used inside LicenseProvider');
  return value;
}
