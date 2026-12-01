import React, { useState, useEffect, useMemo, useRef, useCallback, memo } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useAccounting, type StockReceipt } from '../../context/AccountingContext';
import { InventoryItem, InventoryOperationType } from '../../types';
import { Icon } from '../../components/Icons';
import { formatCurrency } from '../../utils/formatters';
import { Sheet } from '../../components/Sheet';
import { InventoryForm } from './components/InventoryForm';
import { OperationModal } from './components/OperationModal';
import { TransferModal } from './components/TransferModal';
import { AdjustmentModal } from './components/AdjustmentModal';
import { StockCard } from './components/StockCard';
import { useNotification } from '../../context/NotificationContext';
import { usePagination } from '../../hooks/usePagination';
import { Pagination } from '../../components/Pagination';
import { exportToExcel, generateTemplate, importExcelWithValidation } from '../../utils/excel';
import { parseInventory, readTableFile } from '../../utils/importTable';
import { TableSkeleton } from '../../components/Skeletons';
import { DataTable, VirtualTableColumn } from '../../components/VirtualTable';
import { useDebounce } from '../../utils/performance';
import { InventoryAnalytics } from '../../components/InventoryAnalytics';
import { ExportManager } from '../../components/ExportManager';
import { ExportColumn } from '../../utils/export';
import { Input } from '../../components/Input';
import { Button, IconButton } from '../../components/Button';
import { BulkSelectionToolbar } from '../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../hooks/useSelectableIds';
import { Dialog } from '../../components/primitives/Dialog';
import { newId } from '../../utils/id';
import { todayISO } from '../../utils/dates';

type InventoryTab = 'items' | 'analytics';


export const Inventory: React.FC = () => {
  const { t } = useLanguage();
  const { addTransaction, accounts, settings, warehouses, transferStock, adjustStock, invoices, bills, auditLog, deleteInventoryItem, inventory: stock, addInventoryItem, recordStockOperation, updateInventoryItem } = useAccounting();
  const { notify } = useNotification();
  
  const [activeTab, setActiveTab] = useState<InventoryTab>('items');
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300); // Debounced search for performance
  const [selectedCategory, setSelectedCategory] = useState<string>(t('common.all'));
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('all');
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const {
    selectedIds: selectedRowIds,
    selectedCount,
    clearSelection,
    setSelectedIds: setSelectedRowIds,
  } = useSelectableIds();
  const [selectionMode, setSelectionMode] = useState<'single' | 'multi'>('single');
  const [bulkCategory, setBulkCategory] = useState('');
  const [useVirtualScrolling, setUseVirtualScrolling] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; id: string | null; isBulk: boolean }>({
    open: false, id: null, isBulk: false,
  });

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
    defaultWarehouseId?: string;
  }>({ isOpen: false });
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const roundQty = (arr: InventoryItem[]) =>
      arr.map(i => ({ ...i, quantity: Math.round((isNaN(i.quantity) ? 0 : i.quantity) * 1000) / 1000 }));

    // One source now. The old two-step - localStorage first, Dexie as a fallback -
    // existed only because the two stores could disagree.
    setItems(roundQty(stock));
    setIsLoading(false);
  }, [stock]);

  const categories = useMemo(() => {
    const cats = [...new Set(items.map(i => i.category))].filter((c): c is string => Boolean(c));
    return [t('common.all'), ...cats];
  }, [items, t]);

  const filteredItems = useMemo(() => {
    return items
      .filter(item => {
        const matchSearch =
          item.name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
          item.sku.toLowerCase().includes(debouncedSearch.toLowerCase());
        const matchCategory =
          selectedCategory === t('common.all') || item.category === selectedCategory;
        const matchWarehouse =
          selectedWarehouseId === 'all' || (item.stockByLocation?.[selectedWarehouseId] ?? 0) > 0;
        return matchSearch && matchCategory && matchWarehouse;
      })
      .map(item => ({
        ...item,
        quantity: selectedWarehouseId === 'all'
          ? (isNaN(item.quantity) ? 0 : item.quantity)
          : Math.round((item.stockByLocation?.[selectedWarehouseId] ?? 0) * 1000) / 1000,
      }));
  }, [items, debouncedSearch, selectedCategory, selectedWarehouseId, t]);

  /**
   * Счета, которыми оплачивается приход: касса, банк, расчёты, ввод остатков.
   * Счёт запасов исключён — проводка Дт и Кт одного счёта ничего бы не дала.
   */
  const stockSourceAccounts = useMemo(
    () => accounts.filter(a =>
      a.id !== settings.accountMapping.defaultInventory &&
      (a.type === 'ASSET' || a.type === 'LIABILITY' || a.type === 'EQUITY')
    ),
    [accounts, settings.accountMapping.defaultInventory]
  );

  const handleAddItem = async (data: Omit<InventoryItem, 'id'>, receipt?: StockReceipt) => {
    try {
      const newItem: InventoryItem = {
        ...data,
        id: newId('inv'),
      };
      addInventoryItem(newItem, receipt);
      setIsAddModalOpen(false);
      notify(t('common.save'), 'success');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleOperation = async (data: { qty: number; unitPrice: number; accountId: string; warehouseId: string }) => {
    if (!operationModal.item || !operationModal.type) return;
    try {
      recordStockOperation(
        operationModal.item.id,
        operationModal.type === 'PURCHASE' ? 'PURCHASE' : 'SALE',
        data
      );
      setOperationModal({ isOpen: false });
      notify(t('common.save'), 'success');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleTransfer = async (itemId: string, fromWhId: string, toWhId: string, qty: number) => {
    if (!transferModal.item) return;
    try {
      // transferStock updates the context, which feeds the effect above.
      await transferStock(itemId, fromWhId, toWhId, qty);
      setTransferModal({ isOpen: false });
      notify(t('common.save'), 'success');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleAdjustment = async (_itemId: string, warehouseId: string, newQuantity: number, accountId: string, reason: string) => {
    if (!adjustmentModal.item) return;
    try {
      await adjustStock(adjustmentModal.item.id, warehouseId, newQuantity, accountId, reason);
      setAdjustmentModal({ isOpen: false });
      notify(t('common.save'), 'success');
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleExport = () => {
    exportToExcel(items, 'Inventory_List_' + todayISO());
  };

  const handleDownloadTemplate = () => {
    generateTemplate('inventory');
  };

  const handleInlineEdit = useCallback(async (rowId: string, columnId: string, value: unknown) => {
    try {
      if (columnId === 'salesPrice') {
        const parsed = Number(value);
        if (!Number.isFinite(parsed) || parsed < 0) {
          notify('Некорректная цена', 'error');
          return;
        }

        updateInventoryItem(rowId, { salesPrice: parsed });
        notify(t('common.save'), 'success');
        return;
      }

      if (columnId === 'name') {
        const nextName = String(value || '').trim();
        if (!nextName) {
          notify('Некорректное название', 'error');
          return;
        }

        updateInventoryItem(rowId, { name: nextName });
        notify(t('common.save'), 'success');
      }
    } catch (error: any) {
      notify(error?.message || 'Ошибка обновления цены', 'error');
    }
  }, [notify, t]);

  const handleBulkCategoryUpdate = useCallback(async () => {
    const nextCategory = bulkCategory.trim();
    if (!nextCategory) {
      notify('Укажите категорию', 'error');
      return;
    }

    if (selectedRowIds.length === 0) {
      notify('Выберите строки', 'error');
      return;
    }

    try {
      selectedRowIds.forEach((id) => updateInventoryItem(id, { category: nextCategory }));

      clearSelection();
      setBulkCategory('');
      notify(t('common.save'), 'success');
    } catch (error: any) {
      notify(error?.message || 'Ошибка массового обновления', 'error');
    }
  }, [bulkCategory, clearSelection, notify, selectedRowIds, t]);

  const toggleSelectionMode = useCallback(() => {
    setSelectionMode((prev) => (prev === 'single' ? 'multi' : 'single'));
    clearSelection();
    setBulkCategory('');
  }, [clearSelection]);

  const handleDelete = useCallback((id: string) => {
    if (isDeleting) return;
    setDeleteConfirm({ open: true, id, isBulk: false });
  }, [isDeleting]);

  const handleBulkDelete = useCallback(() => {
    if (isDeleting) return;
    if (selectedRowIds.length === 0) {
      notify(t('common.no_items_selected'), 'error');
      return;
    }
    setDeleteConfirm({ open: true, id: null, isBulk: true });
  }, [isDeleting, selectedRowIds.length, notify, t]);

  const handleConfirmDelete = useCallback(async () => {
    setDeleteConfirm(prev => ({ ...prev, open: false }));
    setIsDeleting(true);
    try {
      if (deleteConfirm.isBulk) {
        await Promise.all(selectedRowIds.map(id => deleteInventoryItem(id)));
        setItems(prev => prev.filter(item => !selectedRowIds.includes(item.id)));
        clearSelection();
      } else if (deleteConfirm.id) {
        await deleteInventoryItem(deleteConfirm.id);
        setItems(prev => prev.filter(item => item.id !== deleteConfirm.id));
      }
      notify(t('inventory.deleted'), 'success');
    } catch (error: any) {
      notify(error?.message || 'Ошибка удаления', 'error');
    } finally {
      setIsDeleting(false);
    }
  }, [deleteConfirm, selectedRowIds, deleteInventoryItem, clearSelection, notify, t]);

  /**
   * Загрузка остатков склада из файла (MIGRATION_SPEC.md 4).
   *
   * Товар ищется по артикулу: если такой уже есть, строка обновляет его, а не
   * создаёт второй такой же. Количество кладётся на выбранный склад, а не на
   * первый попавшийся.
   */
  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const rows = await readTableFile(file);
      const result = parseInventory(rows);

      if (result.rows.length === 0) {
        notify(
          result.errors.length > 0
            ? `Строка ${result.errors[0].row}: ${result.errors[0].message}`
            : 'Подходящих строк не найдено. Нужны колонки «Артикул» и «Название»',
          'error'
        );
        return;
      }

      const targetWarehouse =
        selectedWarehouseId !== 'all' ? selectedWarehouseId : warehouses[0]?.id;
      if (!targetWarehouse) {
        notify('Сначала создайте склад', 'error');
        return;
      }

      const bySku = new Map(stock.map(item => [item.sku.trim().toUpperCase(), item]));
      let added = 0;
      let updated = 0;

      result.rows.forEach(row => {
        const existing = bySku.get(row.sku.toUpperCase());
        if (existing) {
          updateInventoryItem(existing.id, {
            name: row.name,
            unit: row.unit,
            averageCost: row.averageCost,
            salesPrice: row.salesPrice,
            category: row.category ?? existing.category,
            quantity: row.quantity,
            stockByLocation: { ...existing.stockByLocation, [targetWarehouse]: row.quantity },
          });
          updated += 1;
        } else {
          addInventoryItem({
            id: newId('inv'),
            sku: row.sku,
            name: row.name,
            unit: row.unit,
            quantity: row.quantity,
            averageCost: row.averageCost,
            salesPrice: row.salesPrice,
            category: row.category ?? 'Без категории',
            stockByLocation: { [targetWarehouse]: row.quantity },
          });
          added += 1;
        }
      });

      const skipped = result.errors.length;
      notify(
        `Загружено: новых ${added}, обновлено ${updated}` +
          (skipped > 0 ? `, пропущено строк ${skipped}` : ''),
        skipped > 0 ? 'warning' : 'success'
      );
      if (skipped > 0) {
        console.warn('[Inventory] строки с ошибками', result.errors);
      }
    } catch (error) {
      console.error(error);
      notify('Не удалось прочитать файл', 'error');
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

  const tableTotalsRow = useMemo<Record<string, unknown>>(() => {
    const totalQty = filteredItems.reduce((sum, item) => sum + item.quantity, 0);
    const totalCost = filteredItems.reduce((sum, item) => sum + (item.quantity * item.averageCost), 0);
    const avgSalesPrice = filteredItems.length > 0
      ? filteredItems.reduce((sum, item) => sum + item.salesPrice, 0) / filteredItems.length
      : 0;

    return {
      sku: '',
      name: t('inventory.total_value'),
      quantity: Math.round(totalQty * 1000) / 1000,
      averageCost: formatCurrency(totalCost),
      salesPrice: formatCurrency(avgSalesPrice),
    };
  }, [filteredItems, t]);

  const totalValue = useMemo(() =>
    items.reduce((sum, item) => sum + item.quantity * item.averageCost, 0),
    [items]
  );

  const { currentData, currentPage, maxPage, pageSize, totalItems, startIndex, endIndex, next, prev, setPageSize } =
    usePagination(filteredItems, 25);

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
            <div className="h-8 w-48 bg-[var(--bg-sunken)] rounded animate-pulse" />
            <div className="h-4 w-64 bg-[var(--bg-sunken)] rounded animate-pulse" />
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
          <h1 className="text-2xl font-semibold text-[var(--text-1)]">{t('nav.inventory')}</h1>
          <p className="text-sm text-[var(--text-2)]">{t('inventory.total_value')}: {formatCurrency(totalValue)}</p>
        </div>
        
        {activeTab === 'items' && (
        <div className="flex flex-wrap gap-2 items-center">
          <Input
            variant="toolbar"
            type="text"
            placeholder={t('common.search')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leadingIcon="search"
            containerClassName="w-full sm:w-64"
          />

          <ExportManager
            data={inventoryExportData}
            module="inventory"
            defaultColumns={inventoryExportColumns}
            filename="inventory-list"
          />

          {/* Перенос остатков из прежней программы: шаблон и загрузка файла */}
          <Button
            variant="secondary"
            onClick={handleDownloadTemplate}
            className="whitespace-nowrap"
          >
            Шаблон
          </Button>

          <Button
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            className="whitespace-nowrap"
          >
            Загрузить
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx, .xls, .csv"
            className="hidden"
            onChange={handleImport}
          />

          <Button
            onClick={() => setIsAddModalOpen(true)}
            icon="plus"
            className="whitespace-nowrap"
          >
            <span className="hidden sm:inline">{t('inventory.add')}</span>
          </Button>

          <Button
            variant="secondary"
            onClick={toggleSelectionMode}
            className="whitespace-nowrap"
          >
            {selectionMode === 'single' ? t('inventory.multi_select') : t('inventory.single_select')}
          </Button>
        </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-[var(--border-hair)] pb-1">
        <button
          onClick={() => setActiveTab('items')}
          className={`rounded-t-lg px-4 py-3 text-sm font-medium transition-all whitespace-nowrap ${
            activeTab === 'items'
              ? 'border-b-2 border-[var(--iris)] bg-[color:rgba(91,107,255,0.14)] text-[var(--iris)]'
              : 'text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]'
          }`}
        >
          {t('inventory.items')}
        </button>
        <button
          onClick={() => setActiveTab('analytics')}
          className={`rounded-t-lg px-4 py-3 text-sm font-medium transition-all whitespace-nowrap ${
            activeTab === 'analytics'
              ? 'border-b-2 border-[var(--mint)] bg-[color:rgba(50,178,130,0.14)] text-[var(--mint)]'
              : 'text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]'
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
            className={`rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
              selectedCategory === cat 
                ? 'bg-[var(--iris)] text-white'
                : 'border border-[var(--border-hair)] bg-[var(--bg-surface)] text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Warehouse filter */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          onClick={() => setSelectedWarehouseId('all')}
          className={`rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
            selectedWarehouseId === 'all'
              ? 'bg-[var(--amber)] text-white'
              : 'border border-[var(--border-hair)] bg-[var(--bg-surface)] text-[var(--text-2)] hover:bg-[var(--bg-sunken)]'
          }`}
        >
          Все склады
        </button>
        {warehouses.map(w => (
          <button
            key={w.id}
            onClick={() => setSelectedWarehouseId(w.id)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
              selectedWarehouseId === w.id
                ? 'bg-[var(--amber)] text-white'
                : 'border border-[var(--border-hair)] bg-[var(--bg-surface)] text-[var(--text-2)] hover:bg-[var(--bg-sunken)]'
            }`}
          >
            {w.name}
          </button>
        ))}
      </div>

      {selectionMode === 'multi' && (
        <BulkSelectionToolbar
          selectedCount={selectedCount}
          inputValue={bulkCategory}
          onInputChange={setBulkCategory}
          inputPlaceholder={t('inventory.category')}
          primaryActionLabel={t('common.apply_category')}
          onPrimaryAction={handleBulkCategoryUpdate}
          secondaryActionLabel={t('common.clear')}
          onSecondaryAction={clearSelection}
          tertiaryActionLabel={t('inventory.bulk_delete')}
          onTertiaryAction={handleBulkDelete}
          selectedLabel={t('common.selected')}
        />
      )}

      {/* Table - Virtual or Standard based on dataset size */}
      {useVirtualScrolling ? (
        <>
          {/* Performance notice */}
          <div className="flex items-center gap-2 rounded-lg border border-[color:rgba(50,178,130,0.35)] bg-[color:rgba(50,178,130,0.12)] px-4 py-2 text-sm text-[var(--mint)]">
            <Icon name="bolt" className="w-4 h-4" />
            <span>{t('inventory.virtual_scrolling_notice', { count: filteredItems.length })}</span>
          </div>

          <DataTable<InventoryItem>
            data={filteredItems}
            frozenCols={1}
            onEdit={handleInlineEdit}
            totalsRow={tableTotalsRow}
            selection={selectionMode}
            selectedIds={selectedRowIds}
            onSelectionChange={setSelectedRowIds}
            onRowExpand={selectionMode === 'single' ? ((row) => (
              <div className="grid gap-2 text-sm text-[var(--text-2)] md:grid-cols-5">
                <div>
                  <div className="text-xs uppercase tracking-wide text-[var(--text-3)]">SKU</div>
                  <div className="font-mono text-[var(--text-1)]">{row.sku}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-[var(--text-3)]">Category</div>
                  <div className="text-[var(--text-1)]">{row.category || '-'}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-[var(--text-3)]">Qty</div>
                  <div className="font-semibold text-[var(--text-1)]">{isNaN(row.quantity) ? 0 : Math.round(row.quantity * 1000) / 1000} {row.unit}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-[var(--text-3)]">Avg Cost</div>
                  <div className="font-mono text-[var(--text-1)]">{formatCurrency(row.averageCost)}</div>
                </div>
                <div className="flex items-end justify-start md:justify-end">
                  <Button size="sm" variant="secondary" onClick={() => setSelectedItem(row)}>
                    {t('inventory.open_card')}
                  </Button>
                </div>
              </div>
            )) : undefined}
            columns={[
              {
                key: 'sku',
                header: t('inventory.table.sku'),
                width: '150px',
                render: (item) => (
                  <span className="font-mono text-sm text-[var(--text-2)]">
                    {item.sku}
                  </span>
                )
              },
              {
                key: 'name',
                header: t('inventory.table.name'),
                editable: true,
                editor: 'text',
                parseValue: (raw) => raw.trim(),
                render: (item) => (
                  <div>
                    <div className="font-medium text-[var(--text-1)]">{item.name}</div>
                    <div className="text-xs text-[var(--text-2)]">{item.category}</div>
                  </div>
                )
              },
              {
                key: 'quantity',
                header: selectedWarehouseId === 'all'
                  ? t('inventory.table.quantity')
                  : `${t('inventory.table.quantity')} (${warehouses.find(w => w.id === selectedWarehouseId)?.name ?? ''})`,
                width: '140px',
                align: 'right',
                render: (item) => (
                  <span className={`font-bold ${item.quantity <= 5 ? 'text-[var(--coral)]' : ''}`}>
                    {Math.round(item.quantity * 1000) / 1000} <span className="text-xs font-normal text-[var(--text-2)]">{item.unit}</span>
                  </span>
                )
              },
              {
                key: 'averageCost',
                header: t('inventory.table.cost'),
                width: '120px',
                align: 'right',
                render: (item) => (
                  <span className="text-sm text-[var(--text-2)]">
                    {formatCurrency(item.averageCost)}
                  </span>
                )
              },
              {
                key: 'salesPrice',
                header: t('inventory.table.price'),
                width: '120px',
                align: 'right',
                editable: true,
                editor: 'number',
                parseValue: (raw) => Number(raw),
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
                includeInTotals: false,
                render: (item) => (
                  <div className="flex justify-center space-x-1" onClick={(e) => e.stopPropagation()}>
                    <button 
                      onClick={() => setOperationModal({ isOpen: true, item, type: 'PURCHASE' })}
                      className="p-1.5 rounded-md text-[var(--mint)] hover:bg-[color:var(--mint)]/12 dark:hover:bg-[color:var(--mint)]/20 transition-colors"
                      title={t('inventory.modal.buy')}
                    >
                      <Icon name="plus" className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setOperationModal({ isOpen: true, item, type: 'SALE' })}
                      className="p-1.5 rounded-md text-[var(--iris)] hover:bg-[color:var(--iris)]/12 dark:hover:bg-[color:var(--iris)]/20 transition-colors"
                      title={t('inventory.modal.sell')}
                    >
                      <Icon name="arrowRight" className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setTransferModal({ isOpen: true, item })}
                      className="p-1.5 rounded-md text-[var(--amber)] hover:bg-[color:var(--amber)]/12 dark:hover:bg-[color:var(--amber)]/20 transition-colors"
                      title={t('inventory.transfer')}
                    >
                      <Icon name="cube" className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setAdjustmentModal({ isOpen: true, item, defaultWarehouseId: selectedWarehouseId !== 'all' ? selectedWarehouseId : undefined })}
                      className="p-1.5 rounded-md text-[var(--text-2)] hover:bg-[var(--bg-sunken)] transition-colors"
                      title={t('inventory.adjust')}
                    >
                      <Icon name="settings" className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => handleDelete(item.id)}
                      disabled={isDeleting}
                      className="p-1.5 rounded-md text-[var(--coral)] hover:bg-[color:rgba(255,99,71,0.14)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      title={t('inventory.delete')}
                    >
                      <Icon name="trash" className="w-4 h-4" />
                    </button>
                  </div>
                )
              }
            ]}
            rowHeight={56}
            getRowId={(item) => item.id}
            selectedId={selectionMode === 'single' ? selectedRowIds[0] : undefined}
            emptyMessage={t('inventory.empty')}
            className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)]"
          />
        </>
      ) : (
        /* Standard table for small datasets */
        /* Standard table for small datasets */
        <div className="overflow-hidden rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hair)] bg-[var(--bg-sunken)] text-xs uppercase text-[var(--text-3)]">
                  <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-32">{t('inventory.table.sku')}</th>
                  <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('inventory.table.name')}</th>
                  <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('inventory.table.quantity')}</th>
                  <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('inventory.table.cost')}</th>
                  <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('inventory.table.price')}</th>
                  <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center w-48">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hair)]">
                {currentData.map(item => (
                  <tr key={item.id} className="group cursor-pointer transition-colors hover:bg-[var(--bg-sunken)]" onClick={() => setSelectedItem(item)}>
                    <td className="py-3 px-4 text-sm font-mono text-[var(--text-2)]">
                      {item.sku}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--text-1)]">{item.name}</div>
                      <div className="text-xs text-[var(--text-3)]">{item.category}</div>
                    </td>
                    <td className={`py-3 px-4 text-right font-bold ${item.quantity <= 5 ? 'text-[var(--coral)]' : 'text-[var(--text-1)]'}`}>
                      {item.quantity} <span className="text-xs font-normal text-[var(--text-3)]">{item.unit}</span>
                    </td>
                    <td className="py-3 px-4 text-right text-sm text-[var(--text-2)]">
                      {formatCurrency(item.averageCost)}
                    </td>
                    <td className="py-3 px-4 text-right text-sm font-medium text-[var(--text-1)]">
                      {formatCurrency(item.salesPrice)}
                    </td>
                    <td className="py-3 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-center gap-1">
                        <IconButton
                          onClick={() => setOperationModal({ isOpen: true, item, type: 'PURCHASE' })}
                          size="xs"
                          variant="ghost"
                          className="text-[var(--mint)] hover:bg-[color:rgba(50,178,130,0.14)]"
                          title={t('inventory.modal.buy')}
                          icon="plus"
                        />
                        <IconButton
                          onClick={() => setOperationModal({ isOpen: true, item, type: 'SALE' })}
                          size="xs"
                          variant="ghost"
                          className="text-[var(--iris)] hover:bg-[color:rgba(91,107,255,0.14)]"
                          title={t('inventory.modal.sell')}
                          icon="arrowRight"
                        />
                        <IconButton
                          onClick={() => setTransferModal({ isOpen: true, item })}
                          size="xs"
                          variant="ghost"
                          className="text-[var(--amber)] hover:bg-[color:var(--amber)]/14 dark:hover:bg-[color:var(--amber)]/20"
                          title={t('inventory.transfer')}
                          icon="cube"
                        />
                        <IconButton
                          onClick={() => setAdjustmentModal({ isOpen: true, item, defaultWarehouseId: selectedWarehouseId !== 'all' ? selectedWarehouseId : undefined })}
                          size="xs"
                          variant="ghost"
                          className="text-[var(--text-2)]"
                          title={t('inventory.adjust')}
                          icon="settings"
                        />
                        <IconButton
                          onClick={() => handleDelete(item.id)}
                          disabled={isDeleting}
                          size="xs"
                          variant="ghost"
                          className="text-[var(--coral)] hover:bg-[color:rgba(255,99,71,0.14)]"
                          title={t('inventory.delete')}
                          icon="trash"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredItems.length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-[var(--text-3)]">{t('inventory.empty')}</td></tr>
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
      <Sheet
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={t('inventory.add')}
      >
        <InventoryForm 
          onSave={handleAddItem} 
          onCancel={() => setIsAddModalOpen(false)} 
          warehouses={warehouses}
          sourceAccounts={stockSourceAccounts}
        />
      </Sheet>

      <Sheet
        isOpen={operationModal.isOpen}
        onClose={() => setOperationModal({ ...operationModal, isOpen: false })}
        title={operationModal.type === 'PURCHASE' ? t('inventory.modal.buy') : t('inventory.modal.sell')}
      >
        {operationModal.item && operationModal.type && (
          <OperationModal
            item={operationModal.item}
            operation={operationModal.type}
            accounts={operationModal.type === 'PURCHASE'
              ? stockSourceAccounts
              : stockSourceAccounts.filter(a => a.type === 'ASSET')}
            warehouses={warehouses}
            onConfirm={handleOperation}
            onCancel={() => setOperationModal({ ...operationModal, isOpen: false })}
          />
        )}
      </Sheet>

      <Sheet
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
      </Sheet>

      <Sheet
        isOpen={adjustmentModal.isOpen}
        onClose={() => setAdjustmentModal({ ...adjustmentModal, isOpen: false })}
        title={t('inventory.adjust')}
      >
        {adjustmentModal.item && (
          <AdjustmentModal
            item={adjustmentModal.item}
            warehouses={warehouses}
            accounts={accounts}
            defaultWarehouseId={adjustmentModal.defaultWarehouseId}
            onConfirm={handleAdjustment}
            onCancel={() => setAdjustmentModal({ ...adjustmentModal, isOpen: false })}
          />
        )}
      </Sheet>

      <Dialog
        open={deleteConfirm.open}
        onOpenChange={(open) => setDeleteConfirm(prev => ({ ...prev, open }))}
        title={t('inventory.delete')}
        description={
          deleteConfirm.isBulk
            ? `${t('inventory.bulk_delete')} (${selectedRowIds.length})?`
            : t('inventory.delete_confirm')
        }
      >
        <div className="flex justify-end gap-3">
          <Button
            variant="ghost"
            onClick={() => setDeleteConfirm(prev => ({ ...prev, open: false }))}
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirmDelete}
            disabled={isDeleting}
          >
            {t('common.delete')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
};