/**
 * The activation screen and the licence banners (LICENSING_SPEC.md 8.2, 9.2).
 *
 * With empty books and no working licence, the app has nothing to show, so
 * the activation screen takes the whole window. With books, the app stays
 * open for reading and a banner states the reason and the one action that
 * fixes it. Either way this is explanation, not protection: writes are
 * refused by the shell whatever this component renders.
 */

import React, { useState } from 'react';
import { useLicense, type LicenseState, type LicenseStatus } from '../context/LicenseContext';
import { useLanguage } from '../context/LanguageContext';
import { useNotification } from '../context/NotificationContext';
import { Icon } from './Icons';
import { Button } from './Button';
import { Dialog } from './primitives/Dialog';

type Action = 'activate' | 'import' | 'rebind' | 'refresh' | null;

/** The one action that gets the user out of each state, for an OFFLINE licence. */
const ACTION: Record<LicenseState, Action> = {
  UNLICENSED: 'activate',
  INVALID: 'activate',
  MACHINE_MISMATCH: 'activate',
  REBIND_REQUIRED: 'rebind',
  STATE_MISSING: 'rebind',
  VERSION_NOT_COVERED: null,
  CLOCK_ROLLBACK: 'refresh',
  REVOKED: 'import',
  EXPIRED: 'import',
  LEASE_EXPIRED: 'import',
  GRACE: 'import',
  ACTIVE: null,
  WEB: null
};

/**
 * An ONLINE licence gets out of most states through the server: paid, back
 * online, reinstated - "Проверить лицензию" fetches the new file.
 */
function actionFor(status: LicenseStatus): Action {
  const online = status.license?.activation_mode === 'ONLINE';
  // REBIND_REQUIRED included: the check rebinds the same computer itself (7.1).
  const serverFixes: LicenseState[] = ['EXPIRED', 'LEASE_EXPIRED', 'STATE_MISSING', 'CLOCK_ROLLBACK', 'REVOKED', 'GRACE', 'REBIND_REQUIRED'];
  return online && serverFixes.includes(status.state) ? 'refresh' : ACTION[status.state];
}

function useLicenseActions() {
  const { importFile, exportRequest, refresh, activateOnline } = useLicense();
  const { notify } = useNotification();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<boolean | void>, success: string) => {
    setBusy(true);
    try {
      const done = await work();
      if (done !== false) notify(t(success), 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return {
    busy,
    importFile: () => run(importFile, 'license.msg.imported'),
    activateOnline: (key: string) => run(() => activateOnline(key), 'license.msg.activated'),
    requestActivation: (key: string) => run(() => exportRequest('ACTIVATE', key), 'license.msg.request_saved'),
    requestRebind: () => run(() => exportRequest('REBIND'), 'license.msg.request_saved'),
    refresh: async () => {
      setBusy(true);
      try {
        const outcome = await refresh();
        if (outcome) notify(outcome.message, outcome.ok ? 'success' : 'warning');
        else notify(t('license.msg.checked'), 'success');
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        setBusy(false);
      }
    }
  };
}

/** Key entry, request file, licence import: the offline activation (5.1). */
export const ActivationPanel: React.FC<{ status: LicenseStatus }> = ({ status }) => {
  const { t } = useLanguage();
  const actions = useLicenseActions();
  const [licenseKey, setLicenseKey] = useState('');

  return (
    <div className="space-y-5">
      {status.state !== 'UNLICENSED' && (
        <p className="text-sm text-[var(--coral)]">{t(`license.state.${status.state}`)}</p>
      )}
      <div className="space-y-2">
        <div className="text-sm font-medium text-[var(--text-1)]">{t('license.activate.key')}</div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={licenseKey}
            onChange={e => setLicenseKey(e.target.value)}
            placeholder="SALDO-XXXXX-XXXXX-XXXXX-XXXXX"
            spellCheck={false}
            className="flex-1 px-3 py-2 rounded-lg border border-[var(--border-hair)] bg-[var(--bg-sunken)] text-[var(--text-1)] font-mono text-sm"
          />
          <Button
            variant="primary"
            disabled={actions.busy || !licenseKey.trim()}
            onClick={() => actions.activateOnline(licenseKey)}
          >
            {t('license.action.activate_online')}
          </Button>
        </div>
      </div>
      <div className="text-xs uppercase tracking-wide text-[var(--text-3)]">{t('license.activate.offline_title')}</div>
      <ol className="space-y-4 text-sm text-[var(--text-2)]">
        <li>
          <div className="font-medium text-[var(--text-1)] mb-2">{t('license.activate.step1')}</div>
          <Button
            variant="secondary"
            disabled={actions.busy || !licenseKey.trim()}
            onClick={() => actions.requestActivation(licenseKey)}
          >
            {t('license.action.create_request')}
          </Button>
        </li>
        <li>
          <div className="font-medium text-[var(--text-1)]">{t('license.activate.step2')}</div>
        </li>
        <li>
          <div className="font-medium text-[var(--text-1)] mb-2">{t('license.activate.step3')}</div>
          <Button variant="secondary" disabled={actions.busy} onClick={actions.importFile}>
            {t('license.action.import')}
          </Button>
        </li>
      </ol>
      <p className="text-xs text-[var(--text-3)]">
        {t('license.device')}: {status.device_name}
      </p>
    </div>
  );
};

const ActivationScreen: React.FC<{ status: LicenseStatus }> = ({ status }) => {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-app,var(--bg-sunken))] p-6">
      <div className="w-full max-w-lg bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-[var(--text-1)] mb-2 flex items-center">
          <Icon name="shield" className="w-6 h-6 mr-2 text-[var(--iris)]" />
          {t('license.activate.title')}
        </h1>
        <p className="text-sm text-[var(--text-2)] mb-6">{t('license.activate.subtitle')}</p>
        <ActivationPanel status={status} />
      </div>
    </div>
  );
};

function bannerText(status: LicenseStatus, t: (key: string, params?: Record<string, unknown>) => string) {
  if (status.state === 'GRACE') {
    return t('license.banner.grace', { past: status.days_past_paid ?? 0, left: status.grace_days_left ?? 0 });
  }
  if (status.mode === 'READ_ONLY') {
    return `${t(`license.state.${status.state}`)} ${t('license.banner.read_only')}`;
  }
  if (status.lease_warning_days !== null) return t('license.banner.lease_soon', { days: status.lease_warning_days });
  if (status.paid_warning_days !== null) return t('license.banner.paid_soon', { days: status.paid_warning_days });
  return null;
}

const Banner: React.FC<{ status: LicenseStatus }> = ({ status }) => {
  const { t } = useLanguage();
  const actions = useLicenseActions();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);

  const text = bannerText(status, t);
  const blocking = status.mode === 'READ_ONLY';
  // A warning can be put away; a read-only notice cannot.
  if (!text || (!blocking && dismissed === text)) return null;

  const action = blocking || status.state === 'GRACE'
    ? actionFor(status)
    : status.license?.activation_mode === 'ONLINE' ? 'refresh' : 'import';
  const button = {
    activate: { label: 'license.action.activate', onClick: () => setActivating(true) },
    import: { label: 'license.action.import', onClick: actions.importFile },
    rebind: { label: 'license.action.create_request', onClick: actions.requestRebind },
    refresh: { label: 'license.action.check', onClick: actions.refresh }
  }[action ?? 'refresh'];

  return (
    <>
      <div
        role={blocking ? 'alert' : 'status'}
        className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] w-[40rem] flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm ${
          blocking
            ? 'bg-[var(--bg-surface)] border-[color:var(--coral)]/50 text-[var(--text-1)]'
            : 'bg-[var(--bg-surface)] border-[color:var(--amber)]/50 text-[var(--text-1)]'
        }`}
      >
        <Icon name={blocking ? 'shield' : 'clock'} className={`w-5 h-5 shrink-0 ${blocking ? 'text-[var(--coral)]' : 'text-[var(--amber)]'}`} />
        <span className="flex-1">{text}</span>
        {action && (
          <Button size="sm" variant={blocking ? 'primary' : 'secondary'} disabled={actions.busy} onClick={button.onClick}>
            {t(button.label)}
          </Button>
        )}
        {status.state === 'CLOCK_ROLLBACK' && (
          <Button size="sm" variant="ghost" disabled={actions.busy} onClick={actions.importFile}>
            {t('license.action.import')}
          </Button>
        )}
        {!blocking && (
          <button
            aria-label={t('common.close')}
            onClick={() => setDismissed(text)}
            className="text-[var(--text-3)] hover:text-[var(--text-1)]"
          >
            <Icon name="close" className="w-4 h-4" />
          </button>
        )}
      </div>
      <Dialog
        open={activating}
        onOpenChange={setActivating}
        title={t('license.activate.title')}
        description={t('license.activate.subtitle')}
      >
        <ActivationPanel status={status} />
      </Dialog>
    </>
  );
};

export const LicenseGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { status } = useLicense();

  // Until the shell answers, and in the browser build, nothing to add.
  if (!status || status.state === 'WEB') return <>{children}</>;

  if (status.mode === 'READ_ONLY' && status.database_empty) {
    return <ActivationScreen status={status} />;
  }

  return (
    <>
      {children}
      <Banner status={status} />
    </>
  );
};
