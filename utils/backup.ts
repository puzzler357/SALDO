import { Account, Transaction, SystemSettings, Employee, InventoryItem, Asset, Language, ThemeMode } from '../types';

export interface BackupData {
  version: string;
  timestamp: string;
  accounts: Account[];
  transactions: Transaction[];
  settings: SystemSettings;
  employees: Employee[];
  inventory: InventoryItem[];
  assets: Asset[];
  preferences: {
    language: Language;
    theme: ThemeMode;
  };
}

export const createBackup = (): BackupData => {
  return {
    version: '1.0',
    timestamp: new Date().toISOString(),
    accounts: JSON.parse(localStorage.getItem('gas_accounts') || '[]'),
    transactions: JSON.parse(localStorage.getItem('gas_transactions') || '[]'),
    settings: JSON.parse(localStorage.getItem('gas_settings') || '{}') as SystemSettings,
    employees: JSON.parse(localStorage.getItem('gas_employees') || '[]'),
    inventory: JSON.parse(localStorage.getItem('gas_inventory') || '[]'),
    assets: JSON.parse(localStorage.getItem('gas_assets') || '[]'),
    preferences: {
      language: (localStorage.getItem('gas_language') as Language) || Language.RU,
      theme: (localStorage.getItem('app-theme') as ThemeMode) || 'auto'
    }
  };
};

export const downloadBackup = (data: BackupData) => {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gas_backup_${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const restoreBackup = async (file: File): Promise<boolean> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = e.target?.result as string;
        const data = JSON.parse(json) as BackupData;

        // Basic validation
        if (!data.accounts || !data.transactions) {
          throw new Error('Invalid backup file format');
        }

        localStorage.setItem('gas_accounts', JSON.stringify(data.accounts));
        localStorage.setItem('gas_transactions', JSON.stringify(data.transactions));
        localStorage.setItem('gas_settings', JSON.stringify(data.settings));
        localStorage.setItem('gas_employees', JSON.stringify(data.employees));
        localStorage.setItem('gas_inventory', JSON.stringify(data.inventory));
        localStorage.setItem('gas_assets', JSON.stringify(data.assets));
        localStorage.setItem('gas_language', data.preferences.language);
        localStorage.setItem('app-theme', data.preferences.theme);

        resolve(true);
      } catch (err) {
        console.error(err);
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Error reading file'));
    reader.readAsText(file);
  });
};