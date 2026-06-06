import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../Icons';
import { Button } from '../primitives/Button';
import { KbdHint } from '../primitives/KbdHint';
import { NetworkStatus } from '../NetworkStatus';
import { useLanguage } from '../../context/LanguageContext';

interface HeaderRailProps {
  currentPath: string;
  onOpenNav: () => void;
  onOpenCopilot: () => void;
  isCopilotOpen: boolean;
}

function pageTitle(path: string, t: (key: string) => string) {
  const map: Record<string, string> = {
    '/': t('nav.dashboard'),
    '/invoices': t('nav.invoices'),
    '/purchases': t('nav.purchases'),
    '/contacts': t('nav.contacts'),
    '/projects': t('nav.projects'),
    '/accounting': t('nav.accounting'),
    '/reports': t('nav.reports'),
    '/payroll': t('nav.payroll'),
    '/inventory': t('nav.inventory'),
    '/manufacturing': t('nav.manufacturing'),
    '/assets': t('nav.assets'),
    '/planning': t('nav.planning'),
    '/treasury': t('nav.treasury'),
    '/compliance': t('nav.compliance'),
    '/settings': t('nav.settings'),
    '/pos': t('nav.pos'),
  };

  return map[path] || 'GAS';
}

export function HeaderRail({ currentPath, onOpenNav, onOpenCopilot, isCopilotOpen }: HeaderRailProps) {
  const navigate = useNavigate();
  const { t, locale } = useLanguage();
  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const canCreate = currentPath !== '/settings' && currentPath !== '/reports';

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const title = useMemo(() => pageTitle(currentPath, t), [currentPath, t]);
  const dateLabel = useMemo(() => new Intl.DateTimeFormat(locale).format(new Date()), [locale]);
  const shortcutModifier = useMemo(() => {
    if (typeof navigator === 'undefined') return 'Ctrl';
    return /mac/i.test(navigator.platform) ? 'Cmd' : 'Ctrl';
  }, []);
  const searchLabel = useMemo(() => t('common.search').replace(/\.\.\.$/, ''), [t]);

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-hair)] bg-[var(--bg-surface)]/95 px-4 py-3 backdrop-blur-md no-print md:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenNav}
          className="rounded-[var(--radius-md)] p-2 text-[var(--text-2)] transition-colors hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)] lg:hidden"
          aria-label={t('common.menu')}
        >
          <Icon name="menu" className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold md:text-xl">{title}</h1>
          <p className="hidden text-xs text-[var(--text-3)] sm:block">{dateLabel}</p>
        </div>

        <div className="mx-1 h-6 w-px bg-[var(--border-hair)]" />

        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('gas:open-command-palette'))}
          className="hidden items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-hair)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-2)] transition-colors hover:text-[var(--text-1)] md:inline-flex"
          aria-label={t('cmd.placeholder')}
        >
          <Icon name="search" className="h-4 w-4" />
          <span>{searchLabel}</span>
          <KbdHint keys={[shortcutModifier, 'K']} />
        </button>

        <div className="ml-auto flex items-center gap-2">
          <div
            className="inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-hair)] bg-[var(--bg-canvas)] px-2.5 py-1"
            title={isOnline ? t('status.online') : t('status.offline')}
          >
            <span
              className={isOnline ? 'h-2.5 w-2.5 rounded-full bg-[var(--mint)] animate-pulse' : 'h-2.5 w-2.5 rounded-full bg-[var(--amber)]'}
              aria-hidden="true"
            />
            <span className="hidden text-xs text-[var(--text-2)] sm:block">{isOnline ? t('status.online') : t('status.offline')}</span>
          </div>

          <div className="hidden lg:block">
            <NetworkStatus />
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenCopilot}
            aria-pressed={isCopilotOpen}
            title={isCopilotOpen ? 'Hide Co-pilot' : 'Show Co-pilot'}
          >
            <Icon name="grid" className="h-4 w-4" />
            <span className="hidden sm:inline">Co-pilot</span>
          </Button>

          {canCreate ? (
            <Button variant="primary" size="sm" onClick={() => navigate('/accounting')}>
              <Icon name="plus" className="h-4 w-4" />
              <span className="hidden sm:inline">{t('common.add')}</span>
            </Button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
