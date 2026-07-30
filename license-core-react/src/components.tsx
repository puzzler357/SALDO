import React, { useId, useRef, useState } from 'react';
import { useLicenseStatus, usePublicCapabilities } from './context';
import type { PublicLicenseError } from './types';

const buttonClass =
  'inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--iris)] px-4 py-2 text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--iris)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--border-hair)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-1)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--iris)] focus-visible:ring-offset-2';

export function LicenseStatusPanel(): React.JSX.Element {
  const { state, status, error, refresh } = useLicenseStatus();
  if (state === 'loading') {
    return <section aria-busy="true" aria-label="License status">Loading license status…</section>;
  }
  if (state === 'error' || !status) {
    return (
      <section aria-label="License status">
        <LicenseErrorBanner error={error} />
        <button className={secondaryButtonClass} type="button" onClick={() => void refresh()}>
          Retry
        </button>
      </section>
    );
  }
  const blocked = !status.protected_operations_allowed;
  return (
    <section
      aria-label="License status"
      className="space-y-4 rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-[var(--text-1)]">Offline license</h2>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${
            blocked
              ? 'bg-[var(--coral-soft)] text-[var(--coral)]'
              : 'bg-[var(--mint-soft)] text-[var(--mint)]'
          }`}
        >
          {status.code}
        </span>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-[var(--text-3)]">Protected operations</dt>
          <dd className="font-medium text-[var(--text-1)]">
            {blocked ? 'Blocked' : 'Allowed by current Rust decision'}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--text-3)]">Valid until</dt>
          <dd className="font-mono text-[var(--text-1)]">{status.valid_until ?? 'Unavailable'}</dd>
        </div>
      </dl>
      <p className="text-xs text-[var(--text-2)]">{status.offline_revocation_notice}</p>
      <LicenseErrorBanner error={error} />
    </section>
  );
}

export function ActivationRequestExport(): React.JSX.Element {
  const { exportActivationRequest } = useLicenseStatus();
  const [busy, setBusy] = useState(false);
  return (
    <ActionButton
      busy={busy}
      label="Export activation request"
      onRun={async () => {
        setBusy(true);
        try {
          await exportActivationRequest();
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

export function RenewalRequestExport(): React.JSX.Element {
  const { exportRenewalRequest } = useLicenseStatus();
  const [busy, setBusy] = useState(false);
  return (
    <ActionButton
      busy={busy}
      label="Export renewal request"
      onRun={async () => {
        setBusy(true);
        try {
          await exportRenewalRequest();
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

export function LicenseImportDialog(): React.JSX.Element {
  const { importLicense } = useLicenseStatus();
  return <ImportControl label="Import license" accept=".dat,.json" onImport={importLicense} />;
}

export function PolicyImportDialog(): React.JSX.Element {
  const { importPolicy } = useLicenseStatus();
  return <ImportControl label="Import Policy Bundle" accept=".bundle,.json" onImport={importPolicy} />;
}

export function LicenseErrorBanner({
  error,
}: {
  readonly error: PublicLicenseError | null;
}): React.JSX.Element | null {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="rounded-lg border border-[var(--coral)] bg-[var(--coral-soft)] p-3 text-sm text-[var(--text-1)]"
    >
      <span className="font-bold">{error.code}: </span>
      {error.message}
    </div>
  );
}

export function PublicCapabilitiesPanel(): React.JSX.Element {
  const { state, capabilities, error } = usePublicCapabilities();
  if (state === 'loading') return <p aria-busy="true">Loading device capabilities…</p>;
  if (!capabilities) return <LicenseErrorBanner error={error} />;
  return (
    <section aria-label="Actual security capabilities" className="space-y-2">
      <h3 className="font-semibold text-[var(--text-1)]">Actual capabilities</h3>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {Object.entries(capabilities).map(([name, value]) => (
          <div key={name}>
            <dt className="text-[var(--text-3)]">{name.replaceAll('_', ' ')}</dt>
            <dd className="font-mono text-[var(--text-1)]">{value ?? 'none'}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-[var(--text-2)]">
        Hardware labels are runtime observations, not proof that a virtual machine snapshot cannot
        be rolled back.
      </p>
    </section>
  );
}

function ActionButton({
  label,
  busy,
  onRun,
}: {
  readonly label: string;
  readonly busy: boolean;
  readonly onRun: () => Promise<void>;
}): React.JSX.Element {
  return (
    <button
      className={buttonClass}
      type="button"
      disabled={busy}
      aria-busy={busy}
      onClick={() => void onRun().catch(() => undefined)}
    >
      {busy ? 'Working…' : label}
    </button>
  );
}

function ImportControl({
  label,
  accept,
  onImport,
}: {
  readonly label: string;
  readonly accept: string;
  readonly onImport: (file: File) => Promise<void>;
}): React.JSX.Element {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input
        ref={input}
        id={id}
        className="sr-only"
        type="file"
        accept={accept}
        disabled={busy}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          setBusy(true);
          void onImport(file)
            .catch(() => undefined)
            .finally(() => setBusy(false));
        }}
      />
      <button
        className={secondaryButtonClass}
        type="button"
        aria-busy={busy}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? 'Verifying in Rust…' : label}
      </button>
    </div>
  );
}
