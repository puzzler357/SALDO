import React, { useState, useEffect, lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, useLocation, Navigate, useNavigate } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { HeaderRail } from './components/layout/HeaderRail';
import { NavRail } from './components/layout/NavRail';
import { TasksDock } from './components/layout/TasksDock';
import { SyncIndicator } from './components/SyncIndicator';
import { Sheet } from './components/Sheet';
import { TableSkeleton } from './components/Skeletons';

// Lazy load all modules for better performance
const Dashboard = lazy(() => import('./modules/dashboard/Cockpit').then(m => ({ default: m.Cockpit })));
const Accounting = lazy(() => import('./modules/accounting/Accounting').then(m => ({ default: m.Accounting })));
const Reports = lazy(() => import('./modules/reports/Reports').then(m => ({ default: m.Reports })));
const Settings = lazy(() => import('./modules/settings/Settings').then(m => ({ default: m.Settings })));
const Payroll = lazy(() => import('./modules/payroll/Payroll').then(m => ({ default: m.Payroll })));
const Inventory = lazy(() => import('./modules/inventory/Inventory').then(m => ({ default: m.Inventory })));
const Manufacturing = lazy(() => import('./modules/manufacturing/Manufacturing').then(m => ({ default: m.Manufacturing })));
const Assets = lazy(() => import('./modules/assets/Assets').then(m => ({ default: m.Assets })));
const Planning = lazy(() => import('./modules/planning/Planning').then(m => ({ default: m.Planning })));
const Invoices = lazy(() => import('./modules/invoices/Invoices').then(m => ({ default: m.Invoices })));
const Purchases = lazy(() => import('./modules/purchases/Purchases').then(m => ({ default: m.Purchases })));
const Contacts = lazy(() => import('./modules/contacts/Contacts').then(m => ({ default: m.Contacts })));
const Projects = lazy(() => import('./modules/projects/Projects').then(m => ({ default: m.Projects })));
const Treasury = lazy(() => import('./modules/treasury/Treasury').then(m => ({ default: m.Treasury })));
const Compliance = lazy(() => import('./modules/compliance/Compliance').then(m => ({ default: m.Compliance })));
const POS = lazy(() => import('./modules/pos/POS').then(m => ({ default: m.POS })));
const Login = lazy(() => import('./modules/auth/Login').then(m => ({ default: m.Login })));
const LazyAIAssistant = lazy(() => import('./components/AIAssistant').then(m => ({ default: m.AIAssistant })));
const LazyHotkeysHelp = lazy(() => import('./components/HotkeysHelp').then(m => ({ default: m.HotkeysHelp })));
const LazyCommandPalette = lazy(() => import('./components/CommandPalette').then(m => ({ default: m.CommandPalette })));
const LazyWelcomeGuide = lazy(() => import('./components/WelcomeGuide').then(m => ({ default: m.WelcomeGuide })));
const LazyUserGuide = lazy(() => import('./components/UserGuide').then(m => ({ default: m.UserGuide })));
const LazyGlobalSearch = lazy(() => import('./components/GlobalSearch').then(m => ({ default: m.GlobalSearch })));

import { useAuth } from './context/AuthContext';
import { useHotkeys } from './hooks/useHotkeys';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ScrollToTop } from './components/UIEnhancements';
import { PrefetchMetricsPanel } from './components/PrefetchMetricsPanel';
import { migrateFromLocalStorage } from './db/migration';
import { setupAutoSync } from './services/syncQueue';
import { setupGlobalErrorHandlers } from './utils/errorMonitoring';
import { getRecommendedPrefetchBudgets, recordPrefetchSkip, recordRoutePrefetch, recordRoutePrefetchHit } from './utils/performance';

// Loading fallback component
const ModuleLoader = () => (
  <div className="p-4 md:p-6 space-y-6">
    <div className="flex justify-between items-center">
      <div className="space-y-2">
        <div className="h-8 w-48 bg-light-hover dark:bg-dark-hover rounded animate-pulse" />
        <div className="h-4 w-64 bg-light-hover dark:bg-dark-hover rounded animate-pulse" />
      </div>
    </div>
    <TableSkeleton rows={10} columns={6} />
  </div>
);

const AppLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showHotkeysHelp, setShowHotkeysHelp] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [showUserGuide, setShowUserGuide] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(() => localStorage.getItem('gas.copilot.open') !== 'false');
  const location = useLocation();
  const navigate = useNavigate();
  const locationState = (location.state as { openInSheet?: boolean; backgroundPath?: string } | null) ?? null;
  const sheetBlockedPaths = new Set(['/pos', '/manufacturing', '/inventory']);
  const hasSheetIntent = Boolean(locationState?.openInSheet && locationState?.backgroundPath);
  const isSheetRoute = hasSheetIntent && !sheetBlockedPaths.has(location.pathname);
  const backgroundPath = locationState?.backgroundPath || '/';

  const appRouteElements = (
    <>
      <Route path="/" element={<Dashboard />} />
      <Route path="/invoices" element={<Invoices />} />
      <Route path="/purchases" element={<Purchases />} />
      <Route path="/contacts" element={<Contacts />} />
      <Route path="/projects" element={<Projects />} />
      <Route path="/accounting" element={<Accounting />} />
      <Route path="/reports" element={<Reports />} />
      <Route path="/payroll" element={<Payroll />} />
      <Route path="/inventory" element={<Inventory />} />
      <Route path="/manufacturing" element={<Manufacturing />} />
      <Route path="/assets" element={<Assets />} />
      <Route path="/planning" element={<Planning />} />
      <Route path="/treasury" element={<Treasury />} />
      <Route path="/compliance" element={<Compliance />} />
      <Route path="/pos" element={<POS />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </>
  );

  const sheetSizeByPath: Record<string, 'sm' | 'md' | 'lg'> = {
    '/': 'lg',
    '/accounting': 'lg',
    '/reports': 'lg',
    '/settings': 'lg',
    '/contacts': 'lg',
    '/projects': 'lg',
    '/invoices': 'md',
    '/purchases': 'md',
    '/assets': 'md',
    '/planning': 'md',
    '/payroll': 'md',
    '/treasury': 'md',
    '/compliance': 'md',
  };

  const sheetTitleByPath: Record<string, string> = {
    '/': 'Dashboard',
    '/accounting': 'Accounting',
    '/reports': 'Reports',
    '/settings': 'Settings',
    '/contacts': 'Contacts',
    '/projects': 'Projects',
    '/invoices': 'Invoices',
    '/purchases': 'Purchases',
    '/assets': 'Assets',
    '/planning': 'Planning',
    '/payroll': 'Payroll',
    '/treasury': 'Treasury',
    '/compliance': 'Compliance',
  };

  const sheetSize = sheetSizeByPath[location.pathname] || 'md';
  const sheetTitle = sheetTitleByPath[location.pathname] || 'Preview';

  useEffect(() => {
    recordRoutePrefetchHit(location.pathname);
  }, [location.pathname]);

  // POS has its own layout (no sidebar on mobile, full screen)
  const isPosMode = location.pathname === '/pos';

  // Check for first visit
  useEffect(() => {
    const hasSeenWelcome = localStorage.getItem('gas_seen_welcome');
    if (!hasSeenWelcome) {
      setTimeout(() => setShowWelcome(true), 500);
    }
  }, []);

  const handleCloseWelcome = () => {
    setShowWelcome(false);
    localStorage.setItem('gas_seen_welcome', 'true');
  };

  useEffect(() => {
    localStorage.setItem('gas.copilot.open', copilotOpen ? 'true' : 'false');
  }, [copilotOpen]);

  // Register Global Hotkeys
  useHotkeys([
    { key: '1', altKey: true, action: () => navigate('/') },
    { key: '2', altKey: true, action: () => navigate('/invoices') }, 
    { key: '3', altKey: true, action: () => navigate('/accounting') },
    { key: '4', altKey: true, action: () => navigate('/payroll') },
    { key: '5', altKey: true, action: () => navigate('/inventory') },
    { key: '6', altKey: true, action: () => navigate('/assets') },
    { key: '7', altKey: true, action: () => navigate('/reports') },
    { key: '8', altKey: true, action: () => navigate('/planning') },
    { key: '0', altKey: true, action: () => navigate('/pos') }, // Shortcut for POS
    { key: 'j', systemKey: true, action: () => setCopilotOpen(prev => !prev) },
    { key: '?', shiftKey: true, action: () => setShowHotkeysHelp(true) },
  ]);

  return (
    <AppShell
      posMode={isPosMode}
      navRail={
        !isPosMode ? (
          <NavRail
            isOpen={sidebarOpen}
            setIsOpen={setSidebarOpen}
            currentPage={location.pathname}
            onNavigate={(path) => {
              navigate(path);
            }}
            onOpenHelp={() => setShowUserGuide(true)}
          />
        ) : undefined
      }
      headerRail={
        !isPosMode ? (
          <HeaderRail
            currentPath={location.pathname}
            onOpenNav={() => setSidebarOpen(true)}
            onOpenCopilot={() => setCopilotOpen(prev => !prev)}
            isCopilotOpen={copilotOpen}
          />
        ) : undefined
      }
      tasksDock={!isPosMode ? <TasksDock /> : undefined}
    >
      <div className="relative flex min-w-0 flex-1 flex-col">
        {import.meta.env.DEV && !isPosMode && (
          <div className="hidden xl:block absolute bottom-20 right-4 z-50">
            <PrefetchMetricsPanel />
          </div>
        )}

        <Suspense fallback={<ModuleLoader />}>
          <Routes
            location={
              isSheetRoute
                ? {
                    ...location,
                    pathname: backgroundPath,
                    search: '',
                    hash: '',
                    state: null,
                  }
                : location
            }
          >
            {appRouteElements}
          </Routes>
        </Suspense>

        {isSheetRoute && (
          <Sheet
            isOpen={true}
            onClose={() => navigate(backgroundPath, { replace: true })}
            title={sheetTitle}
            size={sheetSize}
          >
            <Suspense fallback={<ModuleLoader />}>
              <Routes location={location}>{appRouteElements}</Routes>
            </Suspense>
          </Sheet>
        )}
        
        {/* Global Floating Components (Hide in POS) */}
        {!isPosMode && (
          <>
            <SyncIndicator />
            {copilotOpen ? (
              <Suspense fallback={null}>
                <LazyAIAssistant />
              </Suspense>
            ) : null}
            <ScrollToTop />
          </>
        )}
        
        {/* Overlays */}
        <Suspense fallback={null}>
          <LazyHotkeysHelp isOpen={showHotkeysHelp} onClose={() => setShowHotkeysHelp(false)} />
        </Suspense>
        <Suspense fallback={null}>
          <LazyCommandPalette onOpenHelp={() => setShowUserGuide(true)} />
        </Suspense>
        <Suspense fallback={null}>
          <LazyGlobalSearch />
        </Suspense>
        <Suspense fallback={null}>
          <LazyWelcomeGuide isOpen={showWelcome} onClose={handleCloseWelcome} />
        </Suspense>
        <Suspense fallback={null}>
          <LazyUserGuide isOpen={showUserGuide} onClose={() => setShowUserGuide(false)} />
        </Suspense>
      </div>
    </AppShell>
  );
};

const ProtectedApp: React.FC = () => {
  const { isAuthenticated, user } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) return;

    const connection = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    const effectiveType = connection?.effectiveType;

    const isConstrainedNetwork =
      !navigator.onLine ||
      connection?.saveData === true ||
      effectiveType === 'slow-2g' ||
      effectiveType === '2g';

    if (isConstrainedNetwork) {
      recordPrefetchSkip('constrained-network');
      return;
    }

    const prefetchBudget = getRecommendedPrefetchBudgets(user?.role).app;

    const role = (user?.role || '').toLowerCase();
    const isAdmin = role.includes('admin');
    const isAccountant = role.includes('account');

    const moduleImporters: Record<string, () => Promise<unknown>> = {
      '/': () => import('./modules/dashboard/Cockpit'),
      '/accounting': () => import('./modules/accounting/Accounting'),
      '/invoices': () => import('./modules/invoices/Invoices'),
      '/inventory': () => import('./modules/inventory/Inventory'),
      '/reports': () => import('./modules/reports/Reports'),
      '/settings': () => import('./modules/settings/Settings'),
      '/payroll': () => import('./modules/payroll/Payroll'),
      '/assets': () => import('./modules/assets/Assets'),
      '/treasury': () => import('./modules/treasury/Treasury'),
      '/compliance': () => import('./modules/compliance/Compliance'),
    };

    const basePaths = ['/', '/accounting', '/invoices', '/inventory', '/reports'];
    const accountantPaths = ['/payroll', '/assets'];
    const adminPaths = ['/settings', '/treasury', '/compliance'];

    const pathsToPrefetch = [
      ...basePaths,
      ...(isAccountant ? accountantPaths : []),
      ...(isAdmin ? adminPaths : []),
    ].slice(0, prefetchBudget);

    const prefetch = () => {
      pathsToPrefetch.forEach((path) => {
        const importer = moduleImporters[path];
        if (importer) {
          recordRoutePrefetch(path, 'app-idle');
          void importer();
        }
      });

      // Defer global tools only when we have enough prefetch budget.
      if (prefetchBudget >= 4) {
        void import('./components/CommandPalette');
        void import('./components/GlobalSearch');
      }
    };

    let timer: number | undefined;
    let idleId: number | undefined;

    if ('requestIdleCallback' in window) {
      idleId = (window as Window & {
        requestIdleCallback: (cb: IdleRequestCallback, options?: IdleRequestOptions) => number;
      }).requestIdleCallback(
        () => prefetch(),
        { timeout: 2000 }
      );
    } else {
      timer = window.setTimeout(prefetch, 1200);
    }

    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      if (idleId !== undefined && 'cancelIdleCallback' in window) {
        (window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(idleId);
      }
    };
  }, [isAuthenticated, user?.role]);

  if (!isAuthenticated) {
    return (
      <Suspense fallback={<div className="flex items-center justify-center h-screen"><div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div></div>}>
        <Login />
      </Suspense>
    );
  }

  return <AppLayout />;
};

const App: React.FC = () => {
  // Инициализация и миграция данных при первой загрузке
  useEffect(() => {
    const initializeDatabase = async () => {
      try {
        console.log('[App] Initializing database...');
        await migrateFromLocalStorage();
        console.log('[App] Database initialized successfully');
        
        // Setup auto-sync for offline operations
        setupAutoSync();
        console.log('[App] Auto-sync initialized');
        
        // Setup global error handlers
        setupGlobalErrorHandlers();
        console.log('[App] Error monitoring initialized');
      } catch (error) {
        console.error('[App] Error initializing database:', error);
      }
    };

    initializeDatabase();
  }, []);

  return (
    <ErrorBoundary module="App">
      <HashRouter>
        <ProtectedApp />
      </HashRouter>
    </ErrorBoundary>
  );
};

export default App;
