import React, { useState, useEffect, useMemo, useRef, useCallback, memo } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useAccounting } from '../../context/AccountingContext';
import { InventoryItem, InventoryOperationType } from '../../types';
import { Icon } from '../../components/Icons';
import { formatCurrency } from '../../utils/formatters';
import { Modal } from '../../components/Modal';
import { InventoryForm } from './components/InventoryForm';
import { OperationModal } from './components/OperationModal';
import { TransferModal } from './components/TransferModal';
import { AdjustmentModal } from './components/AdjustmentModal';
import { StockCard } from './components/StockCard';
import { useNotification } from '../../context/NotificationContext';
import { usePagination } from '../../hooks/usePagination';
import { Pagination } from '../../components/Pagination';
import { exportToExcel, generateTemplate, readExcelFile, importExcelWithValidation } from '../../utils/excel';
import { InventoryDB } from '../../db/helpers';
import { TableSkeleton } from '../../components/Skeletons';
import { VirtualTable, VirtualTableColumn } from '../../components/VirtualTable';
import { useDebounce } from '../../utils/performance';
import { InventoryAnalytics } from '../../components/InventoryAnalytics';
import { ExportManager } from '../../components/ExportManager';
import { ExportColumn } from '../../utils/export';

type InventoryTab = 'items' | 'analytics';

const INITIAL_INVENTORY: InventoryItem[] = [
  { id: 'i1', sku: 'LAP-001', name: 'Ноутбук Office Basic', unit: 'шт', quantity: 10, averageCost: 4500, salesPrice: 5500, category: 'Электроника' },
  { id: 'i2', sku: 'PRN-050', name: 'Лазерный принтер', unit: 'шт', quantity: 3, averageCost: 2200, salesPrice: 3000, category: 'Электроника' },
  { id: 'i3', sku: 'DESK-W', name: 'Стол деревянный', unit: 'шт', quantity: 15, averageCost: 1200, salesPrice: 2000, category: 'Мебель' },
];

export const Inventory: React.FC = () => {
  const { t } = useLanguage();
  const { addTransaction, accounts, settings, warehouses, transferStock, adjustStock, invoices, bills, auditLog } = useAccounting();
  const { notify } = useNotification();
  
  const [activeTab, setActiveTab] = useState<InventoryTab>('items');
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300); // Debounced search for performance
  const [selectedCategory, setSelectedCategory] = useState<string>(t('common.all'));
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [useVirtualScrolling, setUseVirtualScrolling] = useState(false); // Toggle for large datasets
  
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [operationModal, setOperationModal] = useState<{
    isOpen: boolean;
    item?: InventoryItem;
    type?: InventoryOperationType;
  }>({ isOpen: false });
  const [transferModal, setTransferModal] = useState<{
    isOpen: boolean;
    item?: InventoryItem;
  }>({ isOpen: false });
  const [adjustmentModal, setAdjustmentModal] = useState<{
    isOpen: boolean;
    item?: InventoryItem;
  }>({ isOpen: false });

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load Inventory from Dexie
  useEffect(() => {
    const loadInventory = async () => {
      try {
        setIsLoading(true);
        const dbItems = await InventoryDB.getAll();
        
        // If empty, initialize with sample data
        if (dbItems.length === 0 && INITIAL_INVENTORY.length > 0) {
          await InventoryDB.bulkAdd(INITIAL_INVENTORY);
          setItems(INITIAL_INVENTORY);
        } else {
          setItems(dbItems);
        }
      } catch (error) {
        console.error('[Inventory] Failed to load:', error);
        notify('Ошибка загрузки инвентаря', 'error');
      } finally {
        setIsLoading(false);
      }
    };

    loadInventory();
  }, []);

  // Extract Categories
  const categories = useMemo(() => {
    const cats = new Set(items.map(i => i.category || 'Other'));
    return [t('common.all'), ...Array.from(cats)];
  }, [items, t]);

  // Auto-enable virtual scrolling for large datasets
  useEffect(() => {
    setUseVirtualScrolling(items.length > 100);
  }, [items.length]);

  // Filter Items (memoized with debounced search)
  const filteredItems = useMemo(() => {
    return items.filter(item => {
      const matchesSearch = item.name.toLowerCase().includes(debouncedSearch.toLowerCase()) || 
                            item.sku.toLowerCase().includes(debouncedSearch.toLowerCase());
      const matchesCategory = selectedCategory === t('common.all') || (item.category || 'Other') === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [items, debouncedSearch, selectedCategory, t]);

  const { currentData, currentPage, maxPage, pageSize, totalItems, startIndex, endIndex, next, prev, setPageSize } = usePagination<InventoryItem>(filteredItems, 10);

  const totalValue = items.reduce((sum, item) => sum + (item.quantity * item.averageCost), 0);

  const handleAddItem = async (data: Omit<InventoryItem, 'id'>) => {
    try {
      const newItem: InventoryItem = {
        id: `inv_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        ...data,
        stockByLocation: { [warehouses[0].id]: 0 } // Init with default warehouse
      };
      
      await InventoryDB.add(newItem);
      setItems([newItem, ...items]);
      notify(t('common.save'), 'success');
      setIsAddModalOpen(false);
    } catch (error) {
      console.error('[Inventory] Failed to add item:', error);
      notify('Ошибка добавления товара', 'error');
    }
  };

  const handleOperation = async (data: { qty: number; unitPrice: number; accountId: string }) => {
    if (!operationModal.item || !operationModal.type) return;

    const { item, type } = operationModal;
    const { qty, unitPrice, accountId } = data;
    const totalAmount = qty * unitPrice;

    // 1. Accounting Logic - Using Settings!
    let inventoryAccount = accounts.find(a => a.id === settings.accountMapping.defaultInventory);
    if (!inventoryAccount) {
       inventoryAccount = accounts.find(a => a.type === 'ASSET' && (a.code.startsWith('12') || a.name.includes('Товар') || a.name.includes('Inventory')));
    }
    
    // Revenue Account for Sales
    let revenueAccount = accounts.find(a => a.id === settings.accountMapping.defaultSalesRevenue);
    if (!revenueAccount) {
       revenueAccount = accounts.find(a => a.type === 'REVENUE');
    }
    
    // COGS Account for Sales
    let cogsAccount = accounts.find(a => a.id === settings.accountMapping.defaultCOGS);
    if (!cogsAccount) {
       cogsAccount = accounts.find(a => a.type === 'EXPENSE');
    }

    if (!inventoryAccount) {
      notify('Error: Inventory account not configured', 'error');
      return;
    }

    try {
      // Create Transaction
      if (type === 'PURCHASE') {
        // Debit Inventory, Credit Cash/Bank
        addTransaction({
          date: new Date().toISOString().split('T')[0],
          description: `${t('inventory.modal.buy')}: ${item.name} x ${qty}`,
          amount: totalAmount,
          debitAccountId: inventoryAccount.id,
          creditAccountId: accountId,
          reference: `PUR-${Date.now().toString().slice(-6)}`
        });

        // Update Item Stock & Average Cost
        const oldTotalValue = item.quantity * item.averageCost;
        const newTotalValue = oldTotalValue + totalAmount;
        const newQuantity = item.quantity + qty;
        const newAverageCost = newQuantity > 0 ? newTotalValue / newQuantity : item.averageCost;

        const defaultWh = warehouses.find(w => w.isDefault)?.id || warehouses[0].id;
        
        const updatedItem = { 
          ...item, 
          quantity: newQuantity, 
          averageCost: newAverageCost,
          stockByLocation: {
            ...item.stockByLocation,
            [defaultWh]: (item.stockByLocation?.[defaultWh] || 0) + qty
          }
        };
        
        await InventoryDB.update(item.id, { quantity: newQuantity, averageCost: newAverageCost, stockByLocation: updatedItem.stockByLocation });
        setItems(prev => prev.map(i => i.id === item.id ? updatedItem : i));
        notify(t('common.save'), 'success');

      } else if (type === 'SALE') {
        if (!revenueAccount || !cogsAccount) {
           notify('Error: Revenue or COGS account not configured', 'error');
           return;
        }

        // 1. Revenue: Debit Cash/Bank, Credit Revenue
        addTransaction({
          date: new Date().toISOString().split('T')[0],
          description: `${t('inventory.modal.sell')}: ${item.name} x ${qty}`,
          amount: totalAmount, // Sales Price
          debitAccountId: accountId,
          creditAccountId: revenueAccount.id,
          reference: `SALE-${Date.now().toString().slice(-6)}`
        });

        // 2. Cost: Debit COGS, Credit Inventory
        const costAmount = qty * item.averageCost;
        addTransaction({
          date: new Date().toISOString().split('T')[0],
          description: `COGS: ${item.name}`,
          amount: costAmount,
          debitAccountId: cogsAccount.id,
          creditAccountId: inventoryAccount.id,
          reference: `COGS-${Date.now().toString().slice(-6)}`
        });

        // Update Item Stock
        // For simplicity in this quick action, deduce from default warehouse or first available
        let remainingToDeduct = qty;
        const newStockByLoc = { ...item.stockByLocation };
        
        for (const whId of Object.keys(newStockByLoc)) {
           if (remainingToDeduct <= 0) break;
           const available = newStockByLoc[whId];
           const deduct = Math.min(available, remainingToDeduct);
           newStockByLoc[whId] -= deduct;
           remainingToDeduct -= deduct;
        }

        if (remainingToDeduct > 0) {
           // Force deduct from default if running negative (allowed in some systems)
           const defWh = warehouses[0].id;
           newStockByLoc[defWh] = (newStockByLoc[defWh] || 0) - remainingToDeduct;
        }

        const updatedItem = { ...item, quantity: item.quantity - qty, stockByLocation: newStockByLoc };
        await InventoryDB.update(item.id, { quantity: item.quantity - qty, stockByLocation: newStockByLoc });
        setItems(prev => prev.map(i => i.id === item.id ? updatedItem : i));
        notify(t('common.save'), 'success');
      }
      
      setOperationModal({ isOpen: false });
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleTransfer = async (itemId: string, fromWhId: string, toWhId: string, qty: number) => {
    try {
      await transferStock(itemId, fromWhId, toWhId, qty);
      
      // Reload items from Dexie
      const updatedItems = await InventoryDB.getAll();
      setItems(updatedItems);
      
      setTransferModal({ isOpen: false });
      notify(t('common.save'), 'success');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleAdjustment = async (itemId: string, warehouseId: string, newQty: number, accountId: string, reason: string) => {
    try {
      await adjustStock(itemId, warehouseId, newQty, accountId, reason);
      
      // Reload items from Dexie
      const updatedItems = await InventoryDB.getAll();
      setItems(updatedItems);
      
      setAdjustmentModal({ isOpen: false });
      notify(t('common.save'), 'success');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleExport = () => {
    exportToExcel(items, 'Inventory_List_' + new Date().toISOString().split('T')[0]);
  };

  const handleDownloadTemplate = () => {
    generateTemplate('inventory');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const rawData = await readExcelFile(file);
      
      const validItems: InventoryItem[] = [];
      let skipped = 0;

      for (const row of rawData as any[]) {
        if (row.sku && row.name) {
          validItems.push({
            id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
            sku: String(row.sku),
            name: String(row.name),
            unit: String(row.unit || 'шт'),
            quantity: Number(row.quantity) || 0,
            averageCost: Number(row.averageCost) || 0,
            salesPrice: Number(row.salesPrice) || 0,
            category: row.category || 'Import',
            stockByLocation: { [warehouses[0].id]: Number(row.quantity) || 0 }
          });
        } else {
          skipped++;
        }
      }

      if (validItems.length > 0) {
        if (confirm(`${t('common.import_success')} ${validItems.length} items. Skipped: ${skipped}.\nImport?`)) {
          // Add all items to Dexie
          await Promise.all(validItems.map(item => InventoryDB.add(item)));
          
          // Reload from database
          const updatedItems = await InventoryDB.getAll();
          setItems(updatedItems);
          
          notify(`${t('common.import_success')}`, 'success');
        }
      } else {
        notify('No valid items found', 'error');
      }
    } catch (error) {
      console.error(error);
      notify('Error reading file', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Export columns definitions
  const inventoryExportColumns: ExportColumn[] = useMemo(() => [
    { key: 'sku', header: t('inventory.sku'), width: 120 },
    { key: 'name', header: t('inventory.name'), width: 250 },
    { key: 'category', header: t('inventory.category'), width: 150 },
    { key: 'quantity', header: t('common.quantity'), width: 100, format: 'number' as const },
    { key: 'unit', header: t('common.unit'), width: 80 },
    { key: 'averageCost', header: t('inventory.avg_cost'), width: 120, format: 'currency' as const },
    { key: 'salesPrice', header: t('inventory.sales_price'), width: 120, format: 'currency' as const },
    { key: 'totalValue', header: t('inventory.total_value'), width: 140, format: 'currency' as const },
  ], [t]);

  const inventoryExportData = useMemo(() => {
    return filteredItems.map((item) => ({
      ...item,
      totalValue: item.quantity * item.averageCost,
    }));
  }, [filteredItems]);

  if (selectedItem) {
    return (
      <div className="p-4 md:p-6">
        <StockCard 
          item={selectedItem} 
          invoices={invoices} 
          bills={bills} 
          auditLog={auditLog}
          warehouses={warehouses}
          onBack={() => setSelectedItem(null)} 
        />
      </div>
    );
  }

  if (isLoading) {
    return (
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
  }

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('nav.inventory')}</h1>
          <p className="text-light-textSec dark:text-dark-textSec text-sm">{t('inventory.total_value')}: {formatCurrency(totalValue)}</p>
        </div>
        
        {activeTab === 'items' && (
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative">
              <input
                type="text"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg text-sm text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary w-full sm:w-64"
              />
              <div className="absolute left-3 top-2.5 text-gray-400">
                <Icon name="search" className="w-4 h-4" />
              </div>
          </div>

          <ExportManager
            data={inventoryExportData}
            module="inventory"
            defaultColumns={inventoryExportColumns}
            filename="inventory-list"
          />

          <button 
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary-500 hover:bg-primary-600 whitespace-nowrap"
          >
            <Icon name="plus" className="w-5 h-5 mr-2" />
            <span className="hidden sm:inline">{t('inventory.add')}</span>
          </button>
        </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-light-border dark:border-dark-border pb-1">
        <button
          onClick={() => setActiveTab('items')}
          className={`px-4 py-3 text-sm font-medium transition-all whitespace-nowrap rounded-t-lg ${
            activeTab === 'items'
              ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600'
              : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          {t('inventory.items')}
        </button>
        <button
          onClick={() => setActiveTab('analytics')}
          className={`px-4 py-3 text-sm font-medium transition-all whitespace-nowrap rounded-t-lg ${
            activeTab === 'analytics'
              ? 'bg-purple-100 text-purple-700 border-b-2 border-purple-600'
              : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          {t('analytics')}
        </button>
      </div>

      {/* Analytics Tab Content */}
      {activeTab === 'analytics' && (
        <InventoryAnalytics />
      )}

      {/* Items Tab Content */}
      {activeTab === 'items' && (
      <>

      {/* Category Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              selectedCategory === cat 
                ? 'bg-primary-500 text-white' 
                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Table - Virtual or Standard based on dataset size */}
      {useVirtualScrolling ? (
        <>
          {/* Performance notice */}
          <div className="flex items-center gap-2 px-4 py-2 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg text-sm text-green-700 dark:text-green-400">
            <Icon name="bolt" className="w-4 h-4" />
            <span>Virtual scrolling enabled for {filteredItems.length} items (enhanced performance)</span>
          </div>

          <VirtualTable<InventoryItem>
            data={filteredItems}
            columns={[
              {
                key: 'sku',
                header: t('inventory.table.sku'),
                width: '150px',
                render: (item) => (
                  <span className="font-mono text-sm text-light-textSec dark:text-dark-textSec">
                    {item.sku}
                  </span>
                )
              },
              {
                key: 'name',
                header: t('inventory.table.name'),
                render: (item) => (
                  <div>
                    <div className="font-medium text-light-text dark:text-dark-text">{item.name}</div>
                    <div className="text-xs text-light-textSec dark:text-dark-textSec">{item.category}</div>
                  </div>
                )
              },
              {
                key: 'quantity',
                header: t('inventory.table.quantity'),
                width: '120px',
                align: 'right',
                render: (item) => (
                  <span className={`font-bold ${item.quantity <= 5 ? 'text-red-500' : ''}`}>
                    {item.quantity} <span className="text-xs font-normal text-gray-500">{item.unit}</span>
                  </span>
                )
              },
              {
                key: 'averageCost',
                header: t('inventory.table.cost'),
                width: '120px',
                align: 'right',
                render: (item) => (
                  <span className="text-sm text-light-textSec dark:text-dark-textSec">
                    {formatCurrency(item.averageCost)}
                  </span>
                )
              },
              {
                key: 'salesPrice',
                header: t('inventory.table.price'),
                width: '120px',
                align: 'right',
                render: (item) => (
                  <span className="text-sm font-medium">
                    {formatCurrency(item.salesPrice)}
                  </span>
                )
              },
              {
                key: 'actions',
                header: t('common.actions'),
                width: '200px',
                align: 'center',
                render: (item) => (
                  <div className="flex justify-center space-x-1" onClick={(e) => e.stopPropagation()}>
                    <button 
                      onClick={() => setOperationModal({ isOpen: true, item, type: 'PURCHASE' })}
                      className="p-1.5 rounded-md text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors"
                      title={t('inventory.modal.buy')}
                    >
                      <Icon name="plus" className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setOperationModal({ isOpen: true, item, type: 'SALE' })}
                      className="p-1.5 rounded-md text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                      title={t('inventory.modal.sell')}
                    >
                      <Icon name="arrowRight" className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setTransferModal({ isOpen: true, item })}
                      className="p-1.5 rounded-md text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-900/20 transition-colors"
                      title={t('inventory.transfer')}
                    >
                      <Icon name="cube" className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setAdjustmentModal({ isOpen: true, item })}
                      className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                      title={t('inventory.adjust')}
                    >
                      <Icon name="settings" className="w-4 h-4" />
                    </button>
                  </div>
                )
              }
            ]}
            rowHeight={56}
            onRowClick={(item) => setSelectedItem(item)}
            getRowId={(item) => item.id}
            selectedId={selectedItem?.id}
            emptyMessage={t('inventory.empty')}
            className="bg-light-card dark:bg-dark-card"
          />
        </>
      ) : (
        /* Standard table for small datasets */
        /* Standard table for small datasets */
        <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-800/50 border-b border-light-border dark:border-dark-border text-light-textSec dark:text-dark-textSec text-xs uppercase">
                  <th className="py-3 px-4 font-semibold w-32">{t('inventory.table.sku')}</th>
                  <th className="py-3 px-4 font-semibold">{t('inventory.table.name')}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t('inventory.table.quantity')}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t('inventory.table.cost')}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t('inventory.table.price')}</th>
                  <th className="py-3 px-4 font-semibold text-center w-48">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-border dark:divide-dark-border">
                {currentData.map(item => (
                  <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors group cursor-pointer" onClick={() => setSelectedItem(item)}>
                    <td className="py-3 px-4 text-sm font-mono text-light-textSec dark:text-dark-textSec">
                      {item.sku}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-light-text dark:text-dark-text">{item.name}</div>
                      <div className="text-xs text-light-textSec dark:text-dark-textSec">{item.category}</div>
                    </td>
                    <td className={`py-3 px-4 text-right font-bold ${item.quantity <= 5 ? 'text-red-500' : 'text-light-text dark:text-dark-text'}`}>
                      {item.quantity} <span className="text-xs font-normal text-gray-500">{item.unit}</span>
                    </td>
                    <td className="py-3 px-4 text-right text-sm text-light-textSec dark:text-dark-textSec">
                      {formatCurrency(item.averageCost)}
                    </td>
                    <td className="py-3 px-4 text-right text-sm font-medium text-light-text dark:text-dark-text">
                      {formatCurrency(item.salesPrice)}
                    </td>
                    <td className="py-3 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-center space-x-1">
                        <button 
                          onClick={() => setOperationModal({ isOpen: true, item, type: 'PURCHASE' })}
                          className="p-1.5 rounded-md text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors"
                          title={t('inventory.modal.buy')}
                        >
                          <Icon name="plus" className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setOperationModal({ isOpen: true, item, type: 'SALE' })}
                          className="p-1.5 rounded-md text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                          title={t('inventory.modal.sell')}
                        >
                          <Icon name="arrowRight" className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setTransferModal({ isOpen: true, item })}
                          className="p-1.5 rounded-md text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-900/20 transition-colors"
                          title={t('inventory.transfer')}
                        >
                          <Icon name="cube" className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => setAdjustmentModal({ isOpen: true, item })}
                          className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                          title={t('inventory.adjust')}
                        >
                          <Icon name="settings" className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredItems.length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-gray-500">{t('inventory.empty')}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          
          <Pagination 
            currentPage={currentPage}
            maxPage={maxPage}
            pageSize={pageSize}
            totalItems={totalItems}
            startIndex={startIndex}
            endIndex={endIndex}
            onNext={next}
            onPrev={prev}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}

      {/* End of Items Tab Content */}
      </>
      )}

      {/* Modals */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={t('inventory.add')}
      >
        <InventoryForm 
          onSave={handleAddItem} 
          onCancel={() => setIsAddModalOpen(false)} 
        />
      </Modal>

      <Modal
        isOpen={operationModal.isOpen}
        onClose={() => setOperationModal({ ...operationModal, isOpen: false })}
        title={operationModal.type === 'PURCHASE' ? t('inventory.modal.buy') : t('inventory.modal.sell')}
      >
        {operationModal.item && operationModal.type && (
          <OperationModal 
            item={operationModal.item}
            operation={operationModal.type}
            accounts={accounts}
            onConfirm={handleOperation}
            onCancel={() => setOperationModal({ ...operationModal, isOpen: false })}
          />
        )}
      </Modal>

      <Modal
        isOpen={transferModal.isOpen}
        onClose={() => setTransferModal({ ...transferModal, isOpen: false })}
        title={t('inventory.transfer')}
      >
        {transferModal.item && (
          <TransferModal
            item={transferModal.item}
            warehouses={warehouses}
            onConfirm={handleTransfer}
            onCancel={() => setTransferModal({ ...transferModal, isOpen: false })}
          />
        )}
      </Modal>

      <Modal
        isOpen={adjustmentModal.isOpen}
        onClose={() => setAdjustmentModal({ ...adjustmentModal, isOpen: false })}
        title={t('inventory.adjust')}
      >
        {adjustmentModal.item && (
          <AdjustmentModal
            item={adjustmentModal.item}
            warehouses={warehouses}
            accounts={accounts}
            onConfirm={handleAdjustment}
            onCancel={() => setAdjustmentModal({ ...adjustmentModal, isOpen: false })}
          />
        )}
      </Modal>
    </div>
  );
};