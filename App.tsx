import React, { useState, useEffect, lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, useLocation, Navigate, useNavigate } from 'react-router-dom';
import { Sidebar } from './components/Sidebar';
import { Icon } from './components/Icons';
import { SyncIndicator } from './components/SyncIndicator';
import { AIAssistant } from './components/AIAssistant';
import { NetworkStatus } from './components/NetworkStatus';
import { TableSkeleton } from './components/Skeletons';

// Lazy load all modules for better performance
const Dashboard = lazy(() => import('./modules/dashboard/Dashboard').then(m => ({ default: m.Dashboard })));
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

import { useAuth } from './context/AuthContext';
import { useHotkeys } from './hooks/useHotkeys';
import { HotkeysHelp } from './components/HotkeysHelp';
import { CommandPalette } from './components/CommandPalette';
import { WelcomeGuide } from './components/WelcomeGuide';
import { UserGuide } from './components/UserGuide';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSearch } from './components/GlobalSearch';
import { ScrollToTop } from './components/UIEnhancements';
import { migrateFromLocalStorage } from './db/migration';
import { setupAutoSync } from './services/syncQueue';
import { setupGlobalErrorHandlers } from './utils/errorMonitoring';

// Loading fallback component
const ModuleLoader = () => (
  <div className="p-4 md:p-6 space-y-6">
    <div className="flex justify-between items-center">
      <div className="space-y-2">
        <div className="h-8 w-48 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
        <div className="h-4 w-64 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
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
  const location = useLocation();
  const navigate = useNavigate();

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
    { key: '?', shiftKey: true, action: () => setShowHotkeysHelp(true) },
  ]);

  return (
    <div className="flex h-screen bg-light-bg dark:bg-dark-bg transition-colors duration-300 overflow-hidden">
      {/* Sidebar - Hidden in POS mode to maximize screen real estate, or keep it collapsible */}
      {!isPosMode && (
        <Sidebar 
          isOpen={sidebarOpen} 
          setIsOpen={setSidebarOpen} 
          currentPage={location.pathname}
          onNavigate={(path) => {
            navigate(path);
          }}
          onOpenHelp={() => setShowUserGuide(true)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        {/* Mobile Header (Hidden in POS mode to avoid clutter) */}
        {!isPosMode && (
          <header className="lg:hidden h-16 bg-light-card dark:bg-dark-card border-b border-light-border dark:border-dark-border flex items-center px-4 justify-between z-10 no-print">
            <button 
              onClick={() => setSidebarOpen(true)}
              className="p-2 -ml-2 text-light-text dark:text-dark-text"
            >
              <Icon name="menu" className="w-6 h-6" />
            </button>
            <span className="font-bold text-lg text-light-text dark:text-dark-text">GAS</span>
            <NetworkStatus />
          </header>
        )}

        {/* Desktop Header with Network Status */}
        {!isPosMode && (
          <div className="hidden lg:flex absolute top-4 right-4 z-50 items-center gap-3 no-print">
            <NetworkStatus />
          </div>
        )}

        {/* POS Header (Back button) */}
        {isPosMode && (
          <div className="absolute top-4 left-4 z-50 lg:hidden">
             <button onClick={() => navigate('/')} className="bg-dark-card p-2 rounded-full border border-dark-border text-white shadow-lg">
               <Icon name="grid" className="w-5 h-5" />
             </button>
          </div>
        )}

        {/* Scrollable Page Content */}
        <main className={`flex-1 overflow-auto bg-light-bg dark:bg-dark-bg ${isPosMode ? 'p-0' : ''}`}>
          <Suspense fallback={<ModuleLoader />}>
            <Routes>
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
              <Route path="/pos" element={<POS />} /> {/* NEW */}
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
        
        {/* Global Floating Components (Hide in POS) */}
        {!isPosMode && (
          <>
            <SyncIndicator />
            <AIAssistant />
            <ScrollToTop />
          </>
        )}
        
        {/* Overlays */}
        <HotkeysHelp isOpen={showHotkeysHelp} onClose={() => setShowHotkeysHelp(false)} />
        <CommandPalette onOpenHelp={() => setShowUserGuide(true)} />
        <GlobalSearch />
        <WelcomeGuide isOpen={showWelcome} onClose={handleCloseWelcome} />
        <UserGuide isOpen={showUserGuide} onClose={() => setShowUserGuide(false)} />
      </div>
    </div>
  );
};

const ProtectedApp: React.FC = () => {
  const { isAuthenticated } = useAuth();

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
