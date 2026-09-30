/**
 * Settings → Licence (LICENSING_SPEC.md 9.2): what the licence says, what
 * state it is in, and the four actions - check, import, request, deactivate.
 */

import React, { useState } from 'react';
import { useLicense } from '../../../context/LicenseContext';
import { useLanguage } from '../../../context/LanguageContext';
import { useNotification } from '../../../context/NotificationContext';
import { Icon } from '../../../components/Icons';
import { Button } from '../../../components/Button';
import { Dialog } from '../../../components/primitives/Dialog';
import { ActivationPanel } from '../../../components/LicenseGate';

/** Stored in UTC, shown in local time (3.2). */
const formatDate = (value: string | null | undefined, never: string) =>
  value ? new Date(value).toLocaleDateString() : never;

const formatDateTime = (value: string | null | undefined, never: string) =>
  value ? new Date(value).toLocaleString() : never;

export const LicenseSettings: React.FC = () => {
  const { status, refresh, importFile, exportRequest, deactivate } = useLicense();
  const { t } = useLanguage();
  const { notify } = useNotification();
  const [busy, setBusy] = useState(false);
  const [activating, setActivating] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  if (!status) return null;

  if (status.state === 'WEB') {
    return (
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-2 flex items-center">
          <Icon name="shield" className="w-5 h-5 mr-2 text-[var(--iris)]" />
          {t('license.title')}
        </h2>
        <p className="text-sm text-[var(--text-2)]">{t('license.web_only')}</p>
      </section>
    );
  }

  const run = async (work: () => Promise<boolean | void>, success: string) => {
    setBusy(true);
    try {
      if ((await work()) !== false) notify(t(success), 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const license = status.license;
  const online = license?.activation_mode === 'ONLINE';
  const never = t('license.never');
  const healthy = status.mode === 'FULL';
  const rows: [string, string][] = license
    ? [
        [t('license.field.customer'), license.customer_name],
        [t('license.field.number'), license.license_id],
        [t('license.field.plan'), `${t(`license.plan.${license.plan}`)} · ${t(`license.mode.${license.activation_mode}`)}`],
        [t('license.field.computer'), `${license.device_name} (${license.activation_id})`],
        [t('license.field.paid_until'), formatDate(license.paid_until, t('license.perpetual'))],
        [t('license.field.lease_until'), formatDate(license.lease_until, never)],
        [t('license.field.max_version'), license.max_version ?? t('license.any_version')],
        [t('license.field.last_check'), formatDateTime(status.last_check, never)]
      ]
    : [[t('license.field.computer'), status.device_name]];

  return (
    <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-[var(--text-1)] mb-4 flex items-center">
        <Icon name="shield" className="w-5 h-5 mr-2 text-[var(--iris)]" />
        {t('license.title')}
      </h2>

      <div
        className={`mb-4 px-3 py-2 rounded-lg text-sm border ${
          healthy
            ? 'border-[color:var(--iris)]/30 bg-[color:var(--iris)]/8 text-[var(--text-1)]'
            : 'border-[color:var(--coral)]/35 bg-[color:var(--coral)]/10 text-[var(--coral)]'
        }`}
      >
        <span className="font-medium">{t(`license.state.${status.state}`)}</span>
        {!healthy && <span> {t('license.banner.read_only')}</span>}
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm mb-5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between sm:block gap-4">
            <dt className="text-[var(--text-3)]">{label}</dt>
            <dd className="text-[var(--text-1)] font-medium break-all">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const outcome = await refresh();
              notify(outcome?.message ?? t('license.msg.checked'), outcome && !outcome.ok ? 'warning' : 'success');
            } catch (error) {
              notify(error instanceof Error ? error.message : String(error), 'error');
            } finally {
              setBusy(false);
            }
          }}
        >
          <Icon name="sync" className="w-4 h-4 mr-2" />
          {t('license.action.check')}
        </Button>
        <Button variant="primary" disabled={busy} onClick={() => run(importFile, 'license.msg.imported')}>
          <Icon name="document-text" className="w-4 h-4 mr-2" />
          {t('license.action.import')}
        </Button>
        {license ? (
          <Button variant="secondary" disabled={busy} onClick={() => run(() => exportRequest('REBIND'), 'license.msg.request_saved')}>
            {t('license.action.create_request')}
          </Button>
        ) : (
          <Button variant="secondary" disabled={busy} onClick={() => setActivating(true)}>
            {t('license.action.activate')}
          </Button>
        )}
        {license && status.has_device_key && (
          <Button variant="destructive" disabled={busy} onClick={() => setConfirmDeactivate(true)}>
            {t('license.action.deactivate')}
          </Button>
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

      <Dialog
        open={confirmDeactivate}
        onOpenChange={setConfirmDeactivate}
        title={t('license.deactivate.title')}
        description={t(online ? 'license.deactivate.desc_online' : 'license.deactivate.desc')}
      >
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirmDeactivate(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={online ? 'secondary' : 'destructive'}
            disabled={busy}
            onClick={() => {
              setConfirmDeactivate(false);
              run(() => deactivate('file'), 'license.msg.deactivated');
            }}
          >
            {t('license.action.deactivate_file')}
          </Button>
          {online && (
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                setConfirmDeactivate(false);
                run(() => deactivate('online'), 'license.msg.deactivated_online');
              }}
            >
              {t('license.action.deactivate_online')}
            </Button>
          )}
        </div>
      </Dialog>
    </section>
  );
};
