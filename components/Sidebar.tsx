import React from 'react';
import { MENU_ITEMS } from '../constants';
import { Icon } from './Icons';
import { useTheme } from '../hooks/useTheme';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { SentinelStatus } from './SentinelStatus';
import { useNavigate } from 'react-router-dom';
import { getRecommendedPrefetchBudgets, hasRouteBeenPrefetched, recordPrefetchSkip, recordRoutePrefetch } from '../utils/performance';

const routePrefetchers: Record<string, () => Promise<unknown>> = {
  '/': () => import('../modules/dashboard/Cockpit'),
  '/invoices': () => import('../modules/invoices/Invoices'),
  '/purchases': () => import('../modules/purchases/Purchases'),
  '/contacts': () => import('../modules/contacts/Contacts'),
  '/projects': () => import('../modules/projects/Projects'),
  '/accounting': () => import('../modules/accounting/Accounting'),
  '/reports': () => import('../modules/reports/Reports'),
  '/payroll': () => import('../modules/payroll/Payroll'),
  '/inventory': () => import('../modules/inventory/Inventory'),
  '/manufacturing': () => import('../modules/manufacturing/Manufacturing'),
  '/assets': () => import('../modules/assets/Assets'),
  '/planning': () => import('../modules/planning/Planning'),
  '/treasury': () => import('../modules/treasury/Treasury'),
  '/compliance': () => import('../modules/compliance/Compliance'),
  '/pos': () => import('../modules/pos/POS'),
  '/settings': () => import('../modules/settings/Settings'),
};

const prefetchedRoutes = new Set<string>();
let lastSidebarPrefetchAt = 0;

const prefetchRoute = (path: string, source: 'sidebar-hover' | 'sidebar-focus') => {
  if (prefetchedRoutes.has(path) || hasRouteBeenPrefetched(path)) return;

  const loader = routePrefetchers[path];
  if (!loader) return;

  prefetchedRoutes.add(path);
  lastSidebarPrefetchAt = Date.now();
  recordRoutePrefetch(path, source);
  void loader();
};

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  currentPage: string;
  onNavigate: (path: string) => void;
  onOpenHelp: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, setIsOpen, currentPage, onNavigate, onOpenHelp }) => {
  const { changeTheme, effectiveTheme } = useTheme();
  const { t } = useLanguage();
  const { logout, user } = useAuth();
  const navigate = useNavigate();

  const canPrefetch = (() => {
    const connection = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;

    return (
      navigator.onLine &&
      connection?.saveData !== true &&
      connection?.effectiveType !== 'slow-2g' &&
      connection?.effectiveType !== '2g'
    );
  })();

  const userRole = (user?.role || '').toLowerCase();
  const isAdmin = userRole.includes('admin');
  const connection = (navigator as Navigator & {
    connection?: { effectiveType?: string };
  }).connection;
  const effectiveType = connection?.effectiveType;

  const hoverPrefetchBudget = getRecommendedPrefetchBudgets(user?.role).sidebar;

  let prefetchCooldownMs = 350;
  if (effectiveType === '3g') prefetchCooldownMs = 600;
  if (!effectiveType) prefetchCooldownMs = 500;

  const isRouteRelevantForRole = (path: string) => {
    if (isAdmin) return true;
    // Non-admin users don't need aggressive prefetch for admin-heavy sections.
    return path !== '/settings' && path !== '/compliance';
  };

  const shouldPrefetchRoute = (path: string) => {
    if (!canPrefetch) {
      recordPrefetchSkip('constrained-network');
      return false;
    }

    if (!isRouteRelevantForRole(path)) {
      recordPrefetchSkip('role-filtered');
      return false;
    }

    if (prefetchedRoutes.has(path) || hasRouteBeenPrefetched(path)) return false;

    if (Date.now() - lastSidebarPrefetchAt < prefetchCooldownMs) {
      recordPrefetchSkip('cooldown-active');
      return false;
    }

    if (prefetchedRoutes.size >= hoverPrefetchBudget) {
      recordPrefetchSkip('budget-exceeded');
      return false;
    }

    return true;
  };

  // Extended menu items
  const extendedMenu = [
    ...MENU_ITEMS,
    { id: 'treasury', label: '', path: '/treasury', icon: 'wallet' },
    { id: 'compliance', label: '', path: '/compliance', icon: 'shield' }
  ];

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-40 lg:hidden no-print"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Sidebar Container */}
      <aside className={`
        fixed lg:static inset-y-0 left-0 z-50 no-print
        w-72 bg-[var(--bg-surface)] border-r border-[var(--border-hair)]
        transform transition-transform duration-300 ease-in-out flex flex-col
        ${isOpen ? 'translate-x-0 shadow-[0_24px_64px_rgba(91,107,255,0.14)]' : '-translate-x-full lg:translate-x-0'}
      `}>
        
        {/* Logo Area */}
        <div className="relative flex h-20 items-center overflow-hidden border-b border-[var(--border-hair)] bg-gradient-to-r from-transparent via-[color:rgba(91,107,255,0.05)] to-transparent px-6">
          <div className="absolute inset-0 bg-grid-pattern opacity-10 pointer-events-none"></div>
          <div className="flex items-center space-x-3 z-10">
            <div className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg border border-[var(--border-hair)] bg-[color:rgba(91,107,255,0.1)] group">
              <div className="absolute inset-0 bg-[color:rgba(91,107,255,0.18)] blur-md transition-all duration-500 group-hover:bg-[color:rgba(91,107,255,0.28)]"></div>
              <span className="relative z-10 font-mono text-xl font-bold text-[var(--iris)]">G</span>
            </div>
            <div>
              <span className="block text-lg font-bold tracking-tight text-[var(--text-1)]">GAS</span>
              <span className="font-mono text-[10px] uppercase tracking-widest text-[var(--text-3)]">Enterprise</span>
            </div>
          </div>
        </div>

        {/* User Profile Summary */}
        {user && (
          <div className="border-b border-[var(--border-hair)] bg-[var(--bg-sunken)] px-6 py-4">
            <div className="flex items-center space-x-3">
              <div className="rounded-full bg-gradient-to-br from-[var(--iris)] to-[var(--mint)] p-[1px] h-9 w-9">
                <div className="flex h-full w-full items-center justify-center rounded-full bg-[var(--bg-surface)] text-xs font-bold text-[var(--text-1)]">
                  {user.name.charAt(0)}
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-bold text-[var(--text-1)]">{user.name}</p>
                <div className="flex items-center text-xs text-[var(--text-2)]">
                  <span className="mr-1.5 h-2 w-2 animate-pulse rounded-full bg-[var(--mint)]"></span>
                  {user.role}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1 custom-scrollbar">
          {extendedMenu.map((item) => {
            const isActive = currentPage === item.path;
            return (
              <button
                key={item.id}
                onMouseEnter={() => {
                  if (shouldPrefetchRoute(item.path)) {
                    prefetchRoute(item.path, 'sidebar-hover');
                  }
                }}
                onFocus={() => {
                  if (shouldPrefetchRoute(item.path)) {
                    prefetchRoute(item.path, 'sidebar-focus');
                  }
                }}
                onClick={() => {
                  if (item.path === '/treasury' || item.path === '/compliance') {
                    navigate(item.path);
                  } else {
                    onNavigate(item.path);
                  }
                  if (window.innerWidth < 1024) setIsOpen(false);
                }}
                className={`
                  w-full flex items-center px-3 py-3 rounded-lg transition-all duration-300 group relative overflow-hidden
                  ${isActive 
                    ? 'border-l-4 border-[var(--iris)] bg-[color:rgba(91,107,255,0.12)] text-[var(--iris)]' 
                    : 'text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]'}
                `}
              >
                <Icon name={item.icon} className={`mr-3 h-5 w-5 transition-colors ${isActive ? 'text-[var(--iris)]' : 'group-hover:text-[var(--iris)]'}`} />
                {/* Use t() for label */}
                <span className="font-medium text-sm relative z-10">{t(`nav.${item.id}`)}</span>
                
                {/* Tech decoration on hover */}
                <div className="absolute right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <div className="h-1 w-1 rounded-full bg-[var(--iris)] shadow-[0_0_5px_currentColor]"></div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Sentinel Mode Widget */}
        <SentinelStatus />

        {/* Settings / Theme Toggle Area */}
        <div className="space-y-3 border-t border-[var(--border-hair)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
             <div className="flex flex-1 items-center justify-between rounded-lg border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-3 py-2">
                <button
                  onClick={() => changeTheme(effectiveTheme === 'dark' ? 'light' : 'dark')}
                  className="rounded-md p-1.5 text-[var(--text-2)] transition-colors hover:bg-[var(--bg-elev)] hover:text-[var(--text-1)]"
                  title="Toggle Theme"
                >
                  <Icon name={effectiveTheme === 'dark' ? 'sunny' : 'moon'} className="w-4 h-4" />
                </button>
                <div className="mx-1 h-4 w-px bg-[var(--border-hair)]"></div>
                <button 
                  onClick={onOpenHelp}
                  className="flex items-center text-xs font-mono font-medium text-[var(--text-2)] transition-colors hover:text-[var(--iris)]"
                >
                  SYS.HELP
                </button>
             </div>
          </div>
          
          <button
            onClick={logout}
            className="flex w-full items-center justify-center rounded-lg border border-transparent px-3 py-2 text-sm font-medium text-[var(--coral)] transition-colors hover:bg-[var(--coral-soft)] hover:border-[color:rgba(229,86,75,0.2)]"
          >
            <Icon name="close" className="w-4 h-4 mr-2" />
            {t('auth.logout')}
          </button>

          <div className="text-center font-mono text-[10px] tracking-widest text-[var(--text-3)]/80">
            GAS v2.0 // SENTINEL
          </div>
        </div>
      </aside>
    </>
  );
};