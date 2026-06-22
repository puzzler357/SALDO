import React, { createContext, useContext, useState, useEffect } from 'react';
import { 
  Account, Transaction, AccountType, SystemSettings, RecurringTemplate, AuditLogEntry, AuditAction, 
  Invoice, InvoiceStatus, InventoryItem, Contact, Project, BillOfMaterials, Bill, BillStatus, 
  Warehouse, WorkOrder, WorkOrderStatus, PurchaseOrder, InventoryOperationType, InvoiceItem
} from '../types';
import {
  AccountsDB,
  TransactionsDB,
  SettingsDB,
  RecurringDB,
  AuditDB,
  InvoicesDB,
  BillsDB,
  ContactsDB,
  ProjectsDB,
  BOMsDB,
  WarehousesDB,
  WorkOrdersDB,
  PurchaseOrdersDB,
  InventoryDB,
} from '../db/helpers';

interface AccountingContextType {
  accounts: Account[];
  transactions: Transaction[];
  settings: SystemSettings;
  recurringTemplates: RecurringTemplate[];
  auditLog: AuditLogEntry[];
  invoices: Invoice[];
  bills: Bill[];
  contacts: Contact[];
  projects: Project[];
  boms: BillOfMaterials[];
  warehouses: Warehouse[];
  workOrders: WorkOrder[];
  purchaseOrders: PurchaseOrder[];
  
  addTransaction: (tx: Omit<Transaction, 'id' | 'status'>) => Transaction;
  voidTransaction: (id: string) => void;
  getAccountBalance: (accountId: string) => number;
  addAccount: (account: Omit<Account, 'id' | 'balance'>) => void;
  deleteAccount: (id: string) => boolean;
  importData: (newAccounts: Account[], newTransactions: Transaction[]) => void;
  updateSettings: (newSettings: SystemSettings) => void;
  
  addRecurringTemplate: (template: Omit<RecurringTemplate, 'id'>) => void;
  updateRecurringTemplate: (id: string, updates: Partial<RecurringTemplate>) => void;
  deleteRecurringTemplate: (id: string) => void;
  processRecurring: (template: RecurringTemplate) => void;
  
  logAction: (action: AuditAction, details: string, entityId?: string) => void;
  clearAuditLog: () => void;
  
  addInvoice: (invoice: Omit<Invoice, 'id' | 'status'>) => void;
  postInvoice: (id: string) => void;
  payInvoice: (id: string, paymentDetails: { date: string, amount: number, accountId: string }) => void;
  voidInvoice: (id: string) => void;
  deleteInvoice: (id: string) => void;
  
  addBill: (bill: Omit<Bill, 'id' | 'status'>) => void;
  postBill: (id: string) => void;
  payBill: (id: string, paymentDetails: { date: string, amount: number, accountId: string }) => void;
  deleteBill: (id: string) => void;
  
  addContact: (contact: Omit<Contact, 'id'>) => void;
  updateContact: (id: string, updates: Partial<Contact>) => void;
  deleteContact: (id: string) => void;
  
  addProject: (project: Omit<Project, 'id'>) => void;
  updateProject: (id: string, updates: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  
  addBOM: (bom: Omit<BillOfMaterials, 'id'>) => void;
  deleteBOM: (id: string) => void;
  produceItem: (bomId: string, quantity: number, srcAccountId: string, tgtAccountId: string, srcWhId: string, tgtWhId: string, workOrderId?: string) => void;
  
  addWarehouse: (warehouse: Omit<Warehouse, 'id'>) => void;
  deleteWarehouse: (id: string) => void;
  transferStock: (itemId: string, fromWhId: string, toWhId: string, qty: number) => void;
  adjustStock: (itemId: string, warehouseId: string, newQuantity: number, adjustmentAccountId: string, reason: string) => void;
  deleteInventoryItem: (id: string) => void;
  
  addWorkOrder: (wo: Omit<WorkOrder, 'id'>) => void;
  updateWorkOrder: (id: string, updates: Partial<WorkOrder>) => void;
  deleteWorkOrder: (id: string) => void;
  
  toggleReconciled: (txId: string) => void;
  
  addPurchaseOrder: (po: Omit<PurchaseOrder, 'id'>) => void;
  updatePurchaseOrder: (id: string, updates: Partial<PurchaseOrder>) => void;
  deletePurchaseOrder: (id: string) => void;
  convertPOtoBill: (id: string) => void;

  processPOSSale: (data: {
    items: InvoiceItem[];
    subtotal: number;
    taxAmount: number;
    taxRate: number;
    total: number;
    paymentMethod: 'CASH' | 'CARD';
    warehouseId: string;
    customerName: string;
  }) => Invoice;
}

const AccountingContext = createContext<AccountingContextType | undefined>(undefined);

const DEFAULT_SETTINGS: SystemSettings = {
  companyName: 'Моя Компания',
  taxId: '',
  phone: '',
  email: '',
  legalAddress: '',
  physicalAddress: '',
  bankName: '',
  bankAddress: '',
  bankCode: '',
  swift: '',
  accountNumber: '',
  currencyAccountNumber: '',
  correspondentAccount: '',
  defaultTaxRate: 0,
  accountMapping: {
    defaultCash: '',
    defaultInventory: '',
    defaultSalesRevenue: '',
    defaultCOGS: '',
    defaultPayrollExpense: '',
    defaultDepreciationExpense: '',
    defaultTaxPayable: '',
    defaultTaxReceivable: ''
  },
  exchangeRates: { 'USD': 3.5, 'EUR': 3.8 }
};

export const AccountingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // State initialization with localStorage persistence
  const [accounts, setAccounts] = useState<Account[]>(() => JSON.parse(localStorage.getItem('gas_accounts') || '[]'));
  const [transactions, setTransactions] = useState<Transaction[]>(() => JSON.parse(localStorage.getItem('gas_transactions') || '[]'));
  const [settings, setSettings] = useState<SystemSettings>(() => JSON.parse(localStorage.getItem('gas_settings') || JSON.stringify(DEFAULT_SETTINGS)));
  const [recurringTemplates, setRecurringTemplates] = useState<RecurringTemplate[]>(() => JSON.parse(localStorage.getItem('gas_recurring') || '[]'));
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>(() => JSON.parse(localStorage.getItem('gas_audit') || '[]'));
  
  const [invoices, setInvoices] = useState<Invoice[]>(() => JSON.parse(localStorage.getItem('gas_invoices') || '[]'));
  const [bills, setBills] = useState<Bill[]>(() => JSON.parse(localStorage.getItem('gas_bills') || '[]'));
  const [contacts, setContacts] = useState<Contact[]>(() => JSON.parse(localStorage.getItem('gas_contacts') || '[]'));
  const [projects, setProjects] = useState<Project[]>(() => JSON.parse(localStorage.getItem('gas_projects') || '[]'));
  const [boms, setBoms] = useState<BillOfMaterials[]>(() => JSON.parse(localStorage.getItem('gas_boms') || '[]'));
  const [warehouses, setWarehouses] = useState<Warehouse[]>(() => JSON.parse(localStorage.getItem('gas_warehouses') || '[]'));
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>(() => JSON.parse(localStorage.getItem('gas_workorders') || '[]'));
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(() => JSON.parse(localStorage.getItem('gas_purchaseorders') || '[]'));

  // On startup: merge InventoryDB items into localStorage, then replay any posted bills whose
  // stock updates were lost (bills posted before items existed in localStorage).
  useEffect(() => {
    InventoryDB.getAll().then(dbItems => {
      const lsItems = JSON.parse(localStorage.getItem('gas_inventory') || '[]') as InventoryItem[];
      const lsIds = new Set(lsItems.map((i: InventoryItem) => i.id));
      const missing = dbItems.filter(i => !lsIds.has(i.id));
      const merged: InventoryItem[] = [...lsItems, ...missing];

      // Replay posted/paid bills that haven't been applied to localStorage yet
      const syncedBillIds: string[] = JSON.parse(localStorage.getItem('gas_inventory_synced_bills') || '[]');
      const syncedSet = new Set(syncedBillIds);
      const billsToReplay = bills.filter(b => (b.status === 'POSTED' || b.status === 'PAID') && !syncedSet.has(b.id));

      billsToReplay.forEach(bill => {
        const whId = bill.warehouseId || warehouses[0]?.id;
        if (!whId) return;
        bill.items.forEach(line => {
          if (line.type === 'PRODUCT' && line.inventoryItemId) {
            const idx = merged.findIndex(i => i.id === line.inventoryItemId);
            if (idx > -1) {
              const item = merged[idx];
              const currentQty = item.stockByLocation?.[whId] || 0;
              const oldVal = item.quantity * (item.averageCost || 0);
              const newQty = item.quantity + line.quantity;
              const newAvg = newQty > 0 ? (oldVal + line.total) / newQty : 0;
              merged[idx] = {
                ...item,
                quantity: newQty,
                averageCost: newAvg,
                stockByLocation: { ...item.stockByLocation, [whId]: currentQty + line.quantity },
              };
            }
          }
        });
        syncedBillIds.push(bill.id);
      });

      localStorage.setItem('gas_inventory', JSON.stringify(merged));
      localStorage.setItem('gas_inventory_synced_bills', JSON.stringify(syncedBillIds));
    });
  }, [bills, warehouses]);

  // Effects to save data
  useEffect(() => localStorage.setItem('gas_accounts', JSON.stringify(accounts)), [accounts]);
  useEffect(() => localStorage.setItem('gas_transactions', JSON.stringify(transactions)), [transactions]);
  useEffect(() => localStorage.setItem('gas_settings', JSON.stringify(settings)), [settings]);
  useEffect(() => localStorage.setItem('gas_recurring', JSON.stringify(recurringTemplates)), [recurringTemplates]);
  useEffect(() => localStorage.setItem('gas_audit', JSON.stringify(auditLog)), [auditLog]);
  useEffect(() => localStorage.setItem('gas_invoices', JSON.stringify(invoices)), [invoices]);
  useEffect(() => localStorage.setItem('gas_bills', JSON.stringify(bills)), [bills]);
  useEffect(() => localStorage.setItem('gas_contacts', JSON.stringify(contacts)), [contacts]);
  useEffect(() => localStorage.setItem('gas_projects', JSON.stringify(projects)), [projects]);
  useEffect(() => localStorage.setItem('gas_boms', JSON.stringify(boms)), [boms]);
  useEffect(() => localStorage.setItem('gas_warehouses', JSON.stringify(warehouses)), [warehouses]);
  useEffect(() => localStorage.setItem('gas_workorders', JSON.stringify(workOrders)), [workOrders]);
  useEffect(() => localStorage.setItem('gas_purchaseorders', JSON.stringify(purchaseOrders)), [purchaseOrders]);

  // --- Helper to broadcast changes (simulated for now) ---
  const notifyPeers = () => {
    // In a real app, use BroadcastChannel to sync tabs
  };

  const logAction = (action: AuditAction, details: string, entityId?: string) => {
    const entry: AuditLogEntry = {
      id: Date.now().toString() + Math.random(),
      timestamp: new Date().toISOString(),
      action,
      user: 'Current User', // In real app, get from Auth
      details,
      entityId
    };
    setAuditLog(prev => [entry, ...prev]);
  };

  // --- Core Accounting Functions ---

  const addTransaction = (txData: Omit<Transaction, 'id' | 'status'>) => {
    const debitAcc = accounts.find(a => a.id === txData.debitAccountId);
    const creditAcc = accounts.find(a => a.id === txData.creditAccountId);

    if (!debitAcc || !creditAcc) throw new Error('Invalid accounts');

    const newTx: Transaction = {
      id: Date.now().toString() + Math.random().toString().slice(2),
      ...txData,
      debitAccountName: debitAcc.name,
      creditAccountName: creditAcc.name,
      status: 'POSTED'
    };

    setTransactions(prev => [...prev, newTx]);
    
    // Update Account Balances
    const amount = newTx.amount;
    const updateBalance = (acc: Account, type: 'DEBIT' | 'CREDIT') => {
      let change = 0;
      if (['ASSET', 'EXPENSE'].includes(acc.type)) {
        change = type === 'DEBIT' ? amount : -amount;
      } else {
        change = type === 'CREDIT' ? amount : -amount;
      }
      return { ...acc, balance: acc.balance + change };
    };

    setAccounts(prev => prev.map(a => {
      if (a.id === debitAcc.id) return updateBalance(a, 'DEBIT');
      if (a.id === creditAcc.id) return updateBalance(a, 'CREDIT');
      return a;
    }));

    logAction('CREATE_TRANSACTION', `Created transaction ${newTx.reference || ''}: ${newTx.description}`, newTx.id);
    return newTx;
  };

  const voidTransaction = (id: string) => {
    const tx = transactions.find(t => t.id === id);
    if (!tx || tx.status === 'VOIDED' || tx.status === 'VOID') throw new Error('Transaction invalid');

    // Create reversal transaction
    const reversalTx: Transaction = {
      id: Date.now().toString() + '_rev',
      date: new Date().toISOString().split('T')[0],
      description: `VOID: ${tx.description}`,
      amount: tx.amount, // Same amount
      debitAccountId: tx.creditAccountId, // Swap accounts
      creditAccountId: tx.debitAccountId,
      debitAccountName: tx.creditAccountName,
      creditAccountName: tx.debitAccountName,
      reference: `VOID-${tx.reference || id}`,
      status: 'VOID' // Marker for reversal
    };

    setTransactions(prev => prev.map(t => t.id === id ? { ...t, status: 'VOIDED' as const } : t).concat(reversalTx));

    // Update balances (reversal logic handled by adding swapped transaction)
    const debitAcc = accounts.find(a => a.id === reversalTx.debitAccountId);
    const creditAcc = accounts.find(a => a.id === reversalTx.creditAccountId);

    if (debitAcc && creditAcc) {
       const amount = reversalTx.amount;
       const updateBalance = (acc: Account, type: 'DEBIT' | 'CREDIT') => {
          let change = 0;
          if (['ASSET', 'EXPENSE'].includes(acc.type)) {
            change = type === 'DEBIT' ? amount : -amount;
          } else {
            change = type === 'CREDIT' ? amount : -amount;
          }
          return { ...acc, balance: acc.balance + change };
        };

        setAccounts(prev => prev.map(a => {
          if (a.id === debitAcc.id) return updateBalance(a, 'DEBIT');
          if (a.id === creditAcc.id) return updateBalance(a, 'CREDIT');
          return a;
        }));
    }

    logAction('VOID_TRANSACTION', `Voided transaction ${tx.description}`, id);
  };

  const getAccountBalance = (accountId: string) => {
    return accounts.find(a => a.id === accountId)?.balance || 0;
  };

  const addAccount = (data: Omit<Account, 'id' | 'balance'>) => {
    const newAccount: Account = {
      id: Date.now().toString(),
      ...data,
      balance: 0
    };
    setAccounts(prev => [...prev, newAccount]);
    logAction('UPDATE_SETTINGS', `Created account ${data.name}`);
  };

  const deleteAccount = (id: string) => {
    const acc = accounts.find(a => a.id === id);
    if (!acc) return false;
    if (acc.balance !== 0) return false; // Safety check
    // Also check if used in transactions
    const used = transactions.some(t => t.debitAccountId === id || t.creditAccountId === id);
    if (used) return false;

    setAccounts(prev => prev.filter(a => a.id !== id));
    return true;
  };

  const importData = (newAccounts: Account[], newTransactions: Transaction[]) => {
    setAccounts(newAccounts);
    setTransactions(newTransactions);
    logAction('IMPORT_DATA', `Imported ${newAccounts.length} accounts and ${newTransactions.length} transactions`);
  };

  const updateSettings = (newSettings: SystemSettings) => {
    setSettings(newSettings);
    logAction('UPDATE_SETTINGS', 'Updated system settings');
  };

  // --- Recurring ---
  const addRecurringTemplate = (tpl: Omit<RecurringTemplate, 'id'>) => {
    setRecurringTemplates(prev => [...prev, { ...tpl, id: Date.now().toString() }]);
  };

  const updateRecurringTemplate = (id: string, updates: Partial<RecurringTemplate>) => {
    setRecurringTemplates(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
  };

  const deleteRecurringTemplate = (id: string) => {
    setRecurringTemplates(prev => prev.filter(t => t.id !== id));
  };

  const processRecurring = (template: RecurringTemplate) => {
    addTransaction({
      date: new Date().toISOString().split('T')[0],
      description: template.description,
      amount: template.amount,
      debitAccountId: template.debitAccountId,
      creditAccountId: template.creditAccountId,
      reference: 'REC-' + Date.now().toString().slice(-4)
    });

    // Update next run date
    const nextDate = new Date(template.nextRunDate);
    if (template.frequency === 'MONTHLY') nextDate.setMonth(nextDate.getMonth() + 1);
    else if (template.frequency === 'WEEKLY') nextDate.setDate(nextDate.getDate() + 7);
    else if (template.frequency === 'DAILY') nextDate.setDate(nextDate.getDate() + 1);
    else if (template.frequency === 'YEARLY') nextDate.setFullYear(nextDate.getFullYear() + 1);

    updateRecurringTemplate(template.id, { nextRunDate: nextDate.toISOString().split('T')[0] });
  };

  const clearAuditLog = () => setAuditLog([]);

  // --- Invoicing ---
  const addInvoice = (data: Omit<Invoice, 'id' | 'status'>) => {
    const newInvoice: Invoice = {
      id: Date.now().toString(),
      ...data,
      status: 'DRAFT'
    };
    setInvoices(prev => [...prev, newInvoice]);
    logAction('CREATE_INVOICE', `Created invoice ${data.number}`, newInvoice.id);
  };

  const postInvoice = (id: string) => {
    const inv = invoices.find(i => i.id === id);
    if (!inv || inv.status !== 'DRAFT') throw new Error('Invalid invoice');

    // 1. Revenue Transaction: Dr AR (Asset), Cr Revenue
    let arAccount = accounts.find(a => a.type === 'ASSET' && (a.name.includes('Receivable') || a.name.includes('Debtor')));
    if (!arAccount) arAccount = accounts.find(a => a.type === 'ASSET'); // Fallback
    
    let revAccount = accounts.find(a => a.id === settings.accountMapping.defaultSalesRevenue);
    if (!revAccount) revAccount = accounts.find(a => a.type === 'REVENUE');

    if (!arAccount || !revAccount) throw new Error('Missing AR or Revenue accounts configuration');

    addTransaction({
      date: inv.date,
      description: `Invoice #${inv.number} - ${inv.customerName}`,
      amount: inv.total,
      debitAccountId: arAccount.id,
      creditAccountId: revAccount.id,
      reference: `INV-${inv.number}`,
      contactId: inv.contactId,
      projectId: inv.projectId
    });

    // 2. COGS & Inventory Deduction
    const inventoryItems = JSON.parse(localStorage.getItem('gas_inventory') || '[]') as InventoryItem[];
    let inventoryUpdated = false;

    let cogsAccount = accounts.find(a => a.id === settings.accountMapping.defaultCOGS) || accounts.find(a => a.type === 'EXPENSE');
    let inventoryAssetAccount = accounts.find(a => a.id === settings.accountMapping.defaultInventory) || accounts.find(a => a.type === 'ASSET');

    inv.items.forEach(line => {
      const itemIndex = inventoryItems.findIndex(i => i.id === line.inventoryItemId);
      if (itemIndex > -1) {
        const item = inventoryItems[itemIndex];
        
        // Cost Transaction
        if (cogsAccount && inventoryAssetAccount) {
           addTransaction({
             date: inv.date,
             description: `COGS for Invoice #${inv.number} (${item.name})`,
             amount: item.averageCost * line.quantity,
             debitAccountId: cogsAccount.id,
             creditAccountId: inventoryAssetAccount.id,
             reference: `COGS-${inv.number}`
           });
        }

        // Deduct Stock
        const currentQty = item.stockByLocation?.[inv.warehouseId] || 0;
        const newItem = {
          ...item,
          quantity: item.quantity - line.quantity,
          stockByLocation: {
            ...item.stockByLocation,
            [inv.warehouseId]: currentQty - line.quantity
          }
        };
        inventoryItems[itemIndex] = newItem;
        inventoryUpdated = true;
      }
    });

    if (inventoryUpdated) {
      localStorage.setItem('gas_inventory', JSON.stringify(inventoryItems));
    }

    setInvoices(prev => prev.map(i => i.id === id ? { ...i, status: 'POSTED' } : i));
    logAction('POST_INVOICE', `Posted invoice ${inv.number}`, id);
  };

  const payInvoice = (id: string, paymentDetails: { date: string, amount: number, accountId: string }) => {
    const inv = invoices.find(i => i.id === id);
    if (!inv) throw new Error('Invoice not found');

    let arAccount = accounts.find(a => a.type === 'ASSET' && (a.name.includes('Receivable') || a.name.includes('Debtor'))) || accounts.find(a => a.type === 'ASSET');
    
    if (!arAccount) throw new Error('AR Account not found');

    addTransaction({
      date: paymentDetails.date,
      description: `Оплата по счёту #${inv.number}`,
      amount: paymentDetails.amount,
      debitAccountId: paymentDetails.accountId, // Cash
      creditAccountId: arAccount.id, // AR
      reference: `PMT-${inv.number}`,
      contactId: inv.contactId,
      projectId: inv.projectId
    });

    if (Math.abs(paymentDetails.amount - inv.total) < 0.01) {
      setInvoices(prev => prev.map(i => i.id === id ? { ...i, status: 'PAID' } : i));
    }
    
    logAction('CREATE_TRANSACTION', `Payment recorded for ${inv.number}`, id);
  };

  const voidInvoice = (id: string) => {
    setInvoices(prev => prev.map(i => i.id === id ? { ...i, status: 'VOID' } : i));
    logAction('VOID_TRANSACTION', 'Voided invoice', id);
  };

  const deleteInvoice = (id: string) => {
    setInvoices(prev => prev.filter(i => i.id !== id));
    InvoicesDB.delete(id).catch(console.error);
    logAction('DELETE', 'Deleted invoice', id);
  };

  // --- POS Atomic Transaction ---
  const processPOSSale = (data: {
    items: InvoiceItem[];
    subtotal: number;
    taxAmount: number;
    taxRate: number;
    total: number;
    paymentMethod: 'CASH' | 'CARD';
    warehouseId: string;
    customerName: string;
  }): Invoice => {
    const { items, subtotal, taxAmount, taxRate, total, paymentMethod, warehouseId, customerName } = data;
    const date = new Date().toISOString().split('T')[0];
    const invoiceNumber = `POS-${Date.now().toString().slice(-6)}`;

    // 1. Identify Accounts
    const cashAccount = accounts.find(a => a.id === settings.accountMapping.defaultCash) || accounts.find(a => a.type === 'ASSET');
    const revenueAccount = accounts.find(a => a.id === settings.accountMapping.defaultSalesRevenue) || accounts.find(a => a.type === 'REVENUE');
    const taxAccount = accounts.find(a => a.id === settings.accountMapping.defaultTaxPayable) || accounts.find(a => a.type === 'LIABILITY');
    const cogsAccount = accounts.find(a => a.id === settings.accountMapping.defaultCOGS) || accounts.find(a => a.type === 'EXPENSE');
    const inventoryAssetAccount = accounts.find(a => a.id === settings.accountMapping.defaultInventory) || accounts.find(a => a.type === 'ASSET');

    if (!cashAccount || !revenueAccount) throw new Error('Missing Cash or Revenue accounts');

    // 2. Create Invoice Object
    const newInvoice: Invoice = {
      id: Date.now().toString(),
      number: invoiceNumber,
      date,
      dueDate: date,
      customerName,
      warehouseId,
      items,
      subtotal,
      taxAmount,
      taxRate,
      total,
      status: 'PAID', // Instant Payment
      notes: `POS Sale via ${paymentMethod}`
    };

    // 3. Transactions & Inventory Update
    const inventoryItems = JSON.parse(localStorage.getItem('gas_inventory') || '[]') as InventoryItem[];
    let totalCOGS = 0;

    // Inventory Deductions & COGS Calc
    items.forEach(line => {
      const idx = inventoryItems.findIndex(i => i.id === line.inventoryItemId);
      if (idx > -1) {
        const item = inventoryItems[idx];
        const currentQty = item.stockByLocation?.[warehouseId] || 0;
        
        // Update Inventory Object (In Memory)
        inventoryItems[idx] = {
          ...item,
          stockByLocation: {
            ...item.stockByLocation,
            [warehouseId]: currentQty - line.quantity
          }
        };
        
        totalCOGS += item.averageCost * line.quantity;
      }
    });

    // Save Inventory State
    localStorage.setItem('gas_inventory', JSON.stringify(inventoryItems));

    // Create Transactions
    
    // A. Revenue (Cash Recieved)
    addTransaction({
      date,
      description: `POS Sale #${invoiceNumber}`,
      amount: subtotal,
      debitAccountId: cashAccount.id,
      creditAccountId: revenueAccount.id,
      reference: invoiceNumber,
      currency: 'TMT'
    });

    // B. Tax (If Applicable)
    if (taxAmount > 0 && taxAccount) {
      addTransaction({
        date,
        description: `POS Tax #${invoiceNumber}`,
        amount: taxAmount,
        debitAccountId: cashAccount.id,
        creditAccountId: taxAccount.id,
        reference: invoiceNumber,
        currency: 'TMT'
      });
    } else if (taxAmount > 0) {
      // Fallback if tax account missing: just add to revenue logic or log error
      console.warn("Tax collected but Tax Payable account missing. Revenue might be understated.");
    }

    // C. COGS (Inventory Relief)
    if (totalCOGS > 0 && cogsAccount && inventoryAssetAccount) {
      addTransaction({
        date,
        description: `POS COGS #${invoiceNumber}`,
        amount: totalCOGS,
        debitAccountId: cogsAccount.id,
        creditAccountId: inventoryAssetAccount.id,
        reference: invoiceNumber,
        currency: 'TMT'
      });
    }

    // 4. Update Invoices State
    setInvoices(prev => [...prev, newInvoice]);
    logAction('CREATE_INVOICE', `POS Sale ${invoiceNumber} completed`, newInvoice.id);

    return newInvoice;
  };

  // --- Bills (Purchases) ---
  const addBill = (data: Omit<Bill, 'id' | 'status'>) => {
    setBills(prev => [...prev, { ...data, id: Date.now().toString(), status: 'DRAFT' }]);
  };

  const postBill = (id: string) => {
    const bill = bills.find(b => b.id === id);
    if (!bill || bill.status !== 'DRAFT') throw new Error('Invalid bill');

    // Dr Inventory/Expense, Cr AP
    let apAccount = accounts.find(a => a.type === 'LIABILITY' && (a.name.includes('Payable') || a.name.includes('Creditor'))) || accounts.find(a => a.type === 'LIABILITY');
    let inventoryAccount = accounts.find(a => a.id === settings.accountMapping.defaultInventory) || accounts.find(a => a.type === 'ASSET'); // Fallback

    if (!apAccount) throw new Error('AP Account missing');

    // Update Inventory
    const inventoryItems = JSON.parse(localStorage.getItem('gas_inventory') || '[]') as InventoryItem[];
    let inventoryUpdated = false;

    bill.items.forEach(line => {
      let debitAccId = '';
      
      if (line.type === 'PRODUCT' && line.inventoryItemId) {
        // Dr Inventory
        if (inventoryAccount) debitAccId = inventoryAccount.id;
        
        // Update Stock
        const itemIndex = inventoryItems.findIndex(i => i.id === line.inventoryItemId);
        if (itemIndex > -1) {
          const item = inventoryItems[itemIndex];
          const whId = bill.warehouseId || warehouses[0]?.id;
          const currentQty = item.stockByLocation?.[whId] || 0;
          
          // Weighted Average Cost Update
          const oldVal = item.quantity * item.averageCost;
          const newVal = oldVal + line.total;
          const newQty = item.quantity + line.quantity;
          const newAvg = newVal / newQty;

          const newItem = {
            ...item,
            quantity: newQty,
            averageCost: newAvg,
            stockByLocation: {
              ...item.stockByLocation,
              [whId]: currentQty + line.quantity
            }
          };
          inventoryItems[itemIndex] = newItem;
          inventoryUpdated = true;
        }
      } else {
        // Dr Expense
        debitAccId = line.expenseAccountId || accounts.find(a => a.type === 'EXPENSE')?.id || '';
      }

      if (debitAccId) {
        addTransaction({
          date: bill.date,
          description: `Bill #${bill.number}: ${line.description}`,
          amount: line.total,
          debitAccountId: debitAccId,
          creditAccountId: apAccount!.id,
          reference: `BILL-${bill.number}`,
          contactId: bill.contactId
        });
      }
    });

    if (inventoryUpdated) {
      localStorage.setItem('gas_inventory', JSON.stringify(inventoryItems));
      // Sync to InventoryDB (Dexie) so Manufacturing module sees updated stock/cost
      inventoryItems.forEach(item => {
        InventoryDB.update(item.id, {
          quantity: item.quantity,
          averageCost: item.averageCost,
          stockByLocation: item.stockByLocation,
        }).catch(console.error);
      });
    }

    setBills(prev => prev.map(b => b.id === id ? { ...b, status: 'POSTED' } : b));
    logAction('POST_BILL', `Posted bill ${bill.number}`, id);
  };

  const payBill = (id: string, paymentDetails: { date: string, amount: number, accountId: string }) => {
    const bill = bills.find(b => b.id === id);
    if (!bill) return;

    // Dr AP, Cr Cash
    let apAccount = accounts.find(a => a.type === 'LIABILITY' && (a.name.includes('Payable') || a.name.includes('Creditor'))) || accounts.find(a => a.type === 'LIABILITY');
    if (!apAccount) return;

    addTransaction({
      date: paymentDetails.date,
      description: `Оплата по счёту-фактуре #${bill.number}`,
      amount: paymentDetails.amount,
      debitAccountId: apAccount.id,
      creditAccountId: paymentDetails.accountId,
      reference: `PMT-${bill.number}`,
      contactId: bill.contactId
    });

    if (Math.abs(paymentDetails.amount - bill.total) < 0.01) {
      setBills(prev => prev.map(b => b.id === id ? { ...b, status: 'PAID' } : b));
    }
    
    logAction('PAY_BILL', `Paid bill ${bill.number}`, id);
  };

  const deleteBill = (id: string) => {
    setBills(prev => prev.filter(b => b.id !== id));
    BillsDB.delete(id).catch(console.error);
    logAction('DELETE', 'Deleted bill', id);
  };

  const deleteInventoryItem = (id: string) => {
    InventoryDB.delete(id).catch(console.error);
    logAction('DELETE', 'Deleted inventory item', id);
  };

  // --- Contacts ---
  const addContact = (data: Omit<Contact, 'id'>) => setContacts(prev => [...prev, { ...data, id: Date.now().toString() }]);
  const updateContact = (id: string, updates: Partial<Contact>) => setContacts(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
  const deleteContact = (id: string) => setContacts(prev => prev.filter(c => c.id !== id));

  // --- Projects ---
  const addProject = (data: Omit<Project, 'id'>) => setProjects(prev => [...prev, { ...data, id: Date.now().toString() }]);
  const updateProject = (id: string, updates: Partial<Project>) => setProjects(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
  const deleteProject = (id: string) => setProjects(prev => prev.filter(p => p.id !== id));

  // --- BOM & Manufacturing ---
  const addBOM = (data: Omit<BillOfMaterials, 'id'>) => setBoms(prev => [...prev, { ...data, id: Date.now().toString() }]);
  const deleteBOM = (id: string) => setBoms(prev => prev.filter(b => b.id !== id));
  
  const produceItem = (bomId: string, quantity: number, srcAccountId: string, tgtAccountId: string, srcWhId: string, tgtWhId: string, workOrderId?: string) => {
    const bom = boms.find(b => b.id === bomId);
    if (!bom) throw new Error('BOM not found');

    const inventoryItems = JSON.parse(localStorage.getItem('gas_inventory') || '[]') as InventoryItem[];
    let totalCost = 0;

    // 1. Consume Ingredients
    bom.components.forEach(comp => {
      const itemIndex = inventoryItems.findIndex(i => i.id === comp.inventoryItemId);
      if (itemIndex > -1) {
        const item = inventoryItems[itemIndex];
        const consumeQty = comp.quantity * quantity;
        
        // Deduct Stock
        const currentQty = item.stockByLocation?.[srcWhId] || 0;
        
        const cost = item.averageCost * consumeQty;
        totalCost += cost;

        inventoryItems[itemIndex] = {
          ...item,
          quantity: item.quantity - consumeQty,
          stockByLocation: { ...item.stockByLocation, [srcWhId]: currentQty - consumeQty }
        };
      }
    });

    // 2. Add Finished Good
    const finishedIndex = inventoryItems.findIndex(i => i.id === bom.finishedGoodId);
    if (finishedIndex > -1) {
      const item = inventoryItems[finishedIndex];
      const oldVal = item.quantity * item.averageCost;
      const newVal = oldVal + totalCost;
      const newQty = item.quantity + quantity;
      const newAvg = newVal / newQty;

      inventoryItems[finishedIndex] = {
        ...item,
        quantity: newQty,
        averageCost: newAvg,
        stockByLocation: { ...item.stockByLocation, [tgtWhId]: (item.stockByLocation?.[tgtWhId] || 0) + quantity }
      };
    }

    // 3. Transactions
    // Credit Raw Materials, Debit WIP/Finished Goods
    // We do one generic transaction for simplicity: Dr Finished Goods, Cr Raw Materials
    addTransaction({
      date: new Date().toISOString().split('T')[0],
      description: `Production Run: ${bom.name} x ${quantity}`,
      amount: totalCost,
      debitAccountId: tgtAccountId,
      creditAccountId: srcAccountId,
      reference: `MFG-${Date.now().toString().slice(-6)}`
    });

    // Save Inventory
    localStorage.setItem('gas_inventory', JSON.stringify(inventoryItems));
    
    // Update WO if exists
    if (workOrderId) {
      setWorkOrders(prev => prev.map(wo => wo.id === workOrderId ? { ...wo, status: 'COMPLETED', producedDate: new Date().toISOString().split('T')[0] } : wo));
    }

    logAction('RUN_PRODUCTION', `Produced ${quantity} of ${bom.name}`, bomId);
  };

  // --- Warehousing ---
  const addWarehouse = (data: Omit<Warehouse, 'id'>) => setWarehouses(prev => [...prev, { ...data, id: Date.now().toString() }]);
  const deleteWarehouse = (id: string) => setWarehouses(prev => prev.filter(w => w.id !== id));
  
  const transferStock = (itemId: string, fromWhId: string, toWhId: string, qty: number) => {
    const inventoryItems = JSON.parse(localStorage.getItem('gas_inventory') || '[]') as InventoryItem[];
    const index = inventoryItems.findIndex(i => i.id === itemId);
    if (index === -1) throw new Error('Item not found');
    
    const item = inventoryItems[index];
    const sourceQty = item.stockByLocation?.[fromWhId] || 0;
    
    if (sourceQty < qty) throw new Error('Insufficient stock in source warehouse');

    const newItem = {
      ...item,
      stockByLocation: {
        ...item.stockByLocation,
        [fromWhId]: sourceQty - qty,
        [toWhId]: (item.stockByLocation?.[toWhId] || 0) + qty
      }
    };
    
    inventoryItems[index] = newItem;
    localStorage.setItem('gas_inventory', JSON.stringify(inventoryItems));
    logAction('TRANSFER_STOCK', `Moved ${qty} of ${item.name} from ${fromWhId} to ${toWhId}`, itemId);
  };

  const adjustStock = (itemId: string, warehouseId: string, newQuantity: number, adjustmentAccountId: string, reason: string) => {
    const inventoryItems = JSON.parse(localStorage.getItem('gas_inventory') || '[]') as InventoryItem[];
    const itemIndex = inventoryItems.findIndex(i => i.id === itemId);
    
    if (itemIndex === -1) throw new Error('Item not found');
    
    const item = inventoryItems[itemIndex];
    const currentQty = item.stockByLocation?.[warehouseId] || 0;
    const diff = newQuantity - currentQty;

    if (diff === 0) return;

    // Financial Impact
    const valueChange = Math.abs(diff) * item.averageCost;
    const inventoryAssetAccount = accounts.find(a => a.id === settings.accountMapping.defaultInventory) || accounts.find(a => a.type === 'ASSET');
    
    if (!inventoryAssetAccount) throw new Error('Inventory Asset account not configured in Settings.');

    let debitAccId = '';
    let creditAccId = '';
    let description = '';

    if (diff < 0) {
      // Loss (Shrinkage): Debit Expense, Credit Asset
      debitAccId = adjustmentAccountId;
      creditAccId = inventoryAssetAccount.id;
      description = `Inventory Shrinkage: ${item.name} (${diff}). Reason: ${reason}`;
    } else {
      // Gain (Found): Debit Asset, Credit Income/Expense(Contra)
      debitAccId = inventoryAssetAccount.id;
      creditAccId = adjustmentAccountId;
      description = `Inventory Gain: ${item.name} (+${diff}). Reason: ${reason}`;
    }

    addTransaction({
      date: new Date().toISOString().split('T')[0],
      description: description,
      amount: valueChange,
      debitAccountId: debitAccId,
      creditAccountId: creditAccId,
      reference: `ADJ-${Date.now().toString().slice(-6)}`
    });

    const updatedItem = {
      ...item,
      quantity: item.quantity + diff,
      stockByLocation: {
        ...item.stockByLocation,
        [warehouseId]: newQuantity
      }
    };

    inventoryItems[itemIndex] = updatedItem;
    localStorage.setItem('gas_inventory', JSON.stringify(inventoryItems));
    logAction('ADJUST_INVENTORY', `Adjusted ${item.sku} in ${warehouseId} by ${diff}. Reason: ${reason}`, itemId);
  };

  // --- Work Orders ---
  const addWorkOrder = (data: Omit<WorkOrder, 'id'>) => setWorkOrders(prev => [...prev, { ...data, id: Date.now().toString() }]);
  const updateWorkOrder = (id: string, updates: Partial<WorkOrder>) => setWorkOrders(prev => prev.map(w => w.id === id ? { ...w, ...updates } : w));
  const deleteWorkOrder = (id: string) => setWorkOrders(prev => prev.filter(w => w.id !== id));

  // --- Purchase Orders ---
  const addPurchaseOrder = (data: Omit<PurchaseOrder, 'id'>) => setPurchaseOrders(prev => [...prev, { ...data, id: Date.now().toString() }]);
  const updatePurchaseOrder = (id: string, updates: Partial<PurchaseOrder>) => setPurchaseOrders(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
  const deletePurchaseOrder = (id: string) => setPurchaseOrders(prev => prev.filter(p => p.id !== id));
  
  const convertPOtoBill = (id: string) => {
    const po = purchaseOrders.find(p => p.id === id);
    if (!po) throw new Error('PO not found');
    
    // Create Bill
    const billNumber = po.number
      .replace(/^ЗП-/, 'СП-')
      .replace(/^PO-/, 'BILL-')
      .replace('PO', 'BILL');
    addBill({
      number: billNumber,
      date: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      supplierName: po.supplierName,
      contactId: po.contactId,
      warehouseId: po.warehouseId,
      items: po.items,
      subtotal: po.subtotal,
      taxAmount: po.taxAmount,
      taxRate: po.taxRate,
      total: po.total,
      notes: `Converted from PO ${po.number}`
    });

    // Close PO
    updatePurchaseOrder(id, { status: 'CLOSED' });
    logAction('CONVERT_PO', `Converted PO ${po.number} to Bill`, id);
  };

  const toggleReconciled = (txId: string) => {
    setTransactions(prev => prev.map(t => t.id === txId ? { ...t, isReconciled: !t.isReconciled } : t));
  };

  return (
    <AccountingContext.Provider value={{ 
      accounts, transactions, settings, recurringTemplates, auditLog, invoices, bills, contacts, projects, boms, warehouses, workOrders, purchaseOrders,
      addTransaction, voidTransaction, getAccountBalance, addAccount, deleteAccount, importData, updateSettings,
      addRecurringTemplate, updateRecurringTemplate, deleteRecurringTemplate, processRecurring, logAction, clearAuditLog,
      addInvoice, postInvoice, payInvoice, voidInvoice, deleteInvoice, addBill, postBill, payBill, deleteBill, addContact, updateContact, deleteContact, addProject, updateProject, deleteProject,
      addBOM, deleteBOM, produceItem, addWarehouse, deleteWarehouse, transferStock, adjustStock, deleteInventoryItem,
      addWorkOrder, updateWorkOrder, deleteWorkOrder, toggleReconciled,
      addPurchaseOrder, updatePurchaseOrder, deletePurchaseOrder, convertPOtoBill,
      processPOSSale
    }}>
      {children}
    </AccountingContext.Provider>
  );
};

export const useAccounting = () => {
  const context = useContext(AccountingContext);
  if (context === undefined) {
    throw new Error('useAccounting must be used within an AccountingProvider');
  }
  return context;
};