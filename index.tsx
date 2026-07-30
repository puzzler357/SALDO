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
import { LicenseProvider } from './license-core-react/src';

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
          <LicenseProvider>
            <AuthProvider>
              <AccountingProvider>
                <App />
              </AccountingProvider>
            </AuthProvider>
          </LicenseProvider>
        </NotificationProvider>
      </LanguageProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
