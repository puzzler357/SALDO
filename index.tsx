import React from 'react';
import ReactDOM from 'react-dom/client';
import './theme/fonts.css';
import './index.css';
import App from './App';
import { AccountingProvider } from './context/AccountingContext';
import { LanguageProvider } from './context/LanguageContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { LicenseProvider } from './context/LicenseContext';
import { LicenseGate } from './components/LicenseGate';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <NotificationProvider>
          <AuthProvider>
            <LicenseProvider>
              <AccountingProvider>
                <LicenseGate>
                  <App />
                </LicenseGate>
              </AccountingProvider>
            </LicenseProvider>
          </AuthProvider>
        </NotificationProvider>
      </LanguageProvider>
    </ErrorBoundary>
  </React.StrictMode>
);