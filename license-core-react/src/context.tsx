import { listen } from '@tauri-apps/api/event';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { licenseClient, normalizeLicenseError } from './client';
import type {
  LoadingState,
  PublicCapabilities,
  PublicEntitlementView,
  PublicLicenseError,
  PublicLicenseStatus,
} from './types';

interface LicenseContextValue {
  readonly state: LoadingState;
  readonly status: PublicLicenseStatus | null;
  readonly capabilities: PublicCapabilities | null;
  readonly error: PublicLicenseError | null;
  readonly refresh: () => Promise<void>;
  readonly exportActivationRequest: () => Promise<void>;
  readonly importLicense: (file: File) => Promise<void>;
  readonly exportRenewalRequest: () => Promise<void>;
  readonly importPolicy: (file: File) => Promise<void>;
}

const LicenseContext = createContext<LicenseContextValue | null>(null);
const LICENSE_LIMIT = 1024 * 1024;
const POLICY_LIMIT = 16 * 1024 * 1024;

export function LicenseProvider({ children }: React.PropsWithChildren): React.JSX.Element {
  const [state, setState] = useState<LoadingState>('loading');
  const [status, setStatus] = useState<PublicLicenseStatus | null>(null);
  const [capabilities, setCapabilities] = useState<PublicCapabilities | null>(null);
  const [error, setError] = useState<PublicLicenseError | null>(null);

  const refresh = useCallback(async () => {
    setState('loading');
    setError(null);
    try {
      const [nextStatus, nextCapabilities] = await Promise.all([
        licenseClient.status(),
        licenseClient.capabilities(),
      ]);
      setStatus(nextStatus);
      setCapabilities(nextCapabilities);
      setState('ready');
    } catch (cause) {
      setError(normalizeLicenseError(cause));
      setState('error');
    }
  }, []);

  useEffect(() => {
    void refresh();
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen<PublicLicenseStatus>('license://status-changed', (event) => {
      if (!disposed) {
        setStatus(event.payload);
        setError(null);
        setState('ready');
      }
    }).then((unlisten) => {
      if (disposed) unlisten();
      else stop = unlisten;
    });
    return () => {
      disposed = true;
      stop?.();
    };
  }, [refresh]);

  const run = useCallback(async (operation: () => Promise<void>) => {
    setError(null);
    try {
      await operation();
    } catch (cause) {
      const normalized = normalizeLicenseError(cause);
      setError(normalized);
      throw normalized;
    }
  }, []);

  const value = useMemo<LicenseContextValue>(
    () => ({
      state,
      status,
      capabilities,
      error,
      refresh,
      exportActivationRequest: () =>
        run(async () => {
          download(await licenseClient.activationRequest(), 'activation-request.json');
        }),
      importLicense: (file) =>
        run(async () => {
          const bytes = await readBoundedFile(file, LICENSE_LIMIT);
          setStatus(await licenseClient.importLicense(bytes));
        }),
      exportRenewalRequest: () =>
        run(async () => {
          download(await licenseClient.renewalRequest(), 'renewal-request.json');
        }),
      importPolicy: (file) =>
        run(async () => {
          const bytes = await readBoundedFile(file, POLICY_LIMIT);
          setStatus(await licenseClient.importPolicy(bytes));
        }),
    }),
    [capabilities, error, refresh, run, state, status],
  );

  return <LicenseContext.Provider value={value}>{children}</LicenseContext.Provider>;
}

export function useLicenseStatus(): LicenseContextValue {
  const value = useContext(LicenseContext);
  if (!value) throw new Error('useLicenseStatus must be used within LicenseProvider');
  return value;
}

export function usePublicCapabilities(): {
  readonly state: LoadingState;
  readonly capabilities: PublicCapabilities | null;
  readonly error: PublicLicenseError | null;
} {
  const { state, capabilities, error } = useLicenseStatus();
  return { state, capabilities, error };
}

export function useEntitlementView(module: string): {
  readonly state: LoadingState;
  readonly entitlement: PublicEntitlementView | null;
  readonly error: PublicLicenseError | null;
} {
  const { status } = useLicenseStatus();
  const [state, setState] = useState<LoadingState>('loading');
  const [entitlement, setEntitlement] = useState<PublicEntitlementView | null>(null);
  const [error, setError] = useState<PublicLicenseError | null>(null);
  useEffect(() => {
    let disposed = false;
    setState('loading');
    void licenseClient
      .entitlement(module)
      .then((value) => {
        if (!disposed) {
          setEntitlement(value);
          setError(null);
          setState('ready');
        }
      })
      .catch((cause: unknown) => {
        if (!disposed) {
          setError(normalizeLicenseError(cause));
          setState('error');
        }
      });
    return () => {
      disposed = true;
    };
  }, [module, status]);
  return { state, entitlement, error };
}

async function readBoundedFile(file: File, maximum: number): Promise<number[]> {
  if (file.size > maximum) {
    throw {
      code: 'INPUT_TOO_LARGE',
      message: `File exceeds the ${maximum} byte limit.`,
      retryable: false,
    } satisfies PublicLicenseError;
  }
  return Array.from(new Uint8Array(await file.arrayBuffer()));
}

function download(bytes: number[], filename: string): void {
  const blob = new Blob([Uint8Array.from(bytes).buffer], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
