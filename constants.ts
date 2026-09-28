import { NavItem } from './types';

export const APP_NAME = "Global Accounting System";
/**
 * One source of truth for the version. vite injects it from package.json,
 * and the build refuses to run unless Cargo.toml and tauri.conf.json agree:
 * the licence checks the running version, so three numbers out of step make
 * a build unverifiable.
 */
export const APP_VERSION = __APP_VERSION__;

export const COLORS = {
  primary: '#1E88E5',
  secondary: '#43A047',
  accent: '#FB8C00',
  charts: {
    cash: '#1E88E5',
    receivables: '#43A047',
    inventory: '#FB8C00',
    fixedAssets: '#8E24AA'
  }
};

export const MENU_ITEMS: NavItem[] = [
  { id: 'dashboard', label: '', path: '/', icon: 'grid' },
  { id: 'pos', label: '', path: '/pos', icon: 'scan' },
  { id: 'invoices', label: '', path: '/invoices', icon: 'clipboard' },
  { id: 'purchases', label: '', path: '/purchases', icon: 'bag' },
  { id: 'manufacturing', label: '', path: '/manufacturing', icon: 'hammer' },
  { id: 'inventory', label: '', path: '/inventory', icon: 'cube' },
  { id: 'contacts', label: '', path: '/contacts', icon: 'users' },
  { id: 'projects', label: '', path: '/projects', icon: 'briefcase' },
  { id: 'accounting', label: '', path: '/accounting', icon: 'calculator' },
  { id: 'planning', label: '', path: '/planning', icon: 'target' },
  { id: 'payroll', label: '', path: '/payroll', icon: 'people' },
  { id: 'assets', label: '', path: '/assets', icon: 'building' },
  { id: 'reports', label: '', path: '/reports', icon: 'document-text' },
  { id: 'settings', label: '', path: '/settings', icon: 'settings' },
];