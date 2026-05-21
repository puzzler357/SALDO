import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { InventoryItem, InvoiceItem, Invoice } from '../../types';
import { Icon } from '../../components/Icons';
import { formatCurrency } from '../../utils/formatters';
import { POSGrid } from './components/POSGrid';
import { POSCart } from './components/POSCart';
import { ReceiptModal } from './components/ReceiptModal';
import { useNotification } from '../../context/NotificationContext';
import { InventoryDB } from '../../db/helpers';
import { CardSkeleton } from '../../components/Skeletons';

export const POS: React.FC = () => {
  const { t } = useLanguage();
  const { warehouses, settings, processPOSSale } = useAccounting();
  const { notify } = useNotification();
  const navigate = useNavigate();

  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [cart, setCart] = useState<InvoiceItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState(t('common.all'));
  const [searchQuery, setSearchQuery] = useState('');
  
  const [completedInvoice, setCompletedInvoice] = useState<Invoice | null>(null);
  
  const defaultWarehouseId = useMemo(() => warehouses.find(w => w.isDefault)?.id || warehouses[0]?.id, [warehouses]);

  useEffect(() => {
    const loadInventory = async () => {
      try {
        const items = await InventoryDB.getAll();
        setInventory(items);
      } catch (error) {
        console.error('[POS] Failed to load inventory:', error);
        notify('Ошибка загрузки товаров', 'error');
      } finally {
        setIsLoading(false);
      }
    };
    loadInventory();
  }, [completedInvoice]);

  const addToCart = (item: InventoryItem) => {
    const stock = item.stockByLocation?.[defaultWarehouseId] || 0;
    const existingInCart = cart.find(i => i.inventoryItemId === item.id);
    const currentQty = existingInCart ? existingInCart.quantity : 0;

    if (currentQty + 1 > stock) {
      notify(`Not enough stock (${stock})`, 'error');
      return;
    }

    if (existingInCart) {
      setCart(cart.map(i => 
        i.inventoryItemId === item.id 
          ? { ...i, quantity: i.quantity + 1, total: (i.quantity + 1) * i.unitPrice } 
          : i
      ));
    } else {
      setCart([...cart, {
        id: Date.now().toString(),
        inventoryItemId: item.id,
        description: item.name,
        quantity: 1,
        unitPrice: item.salesPrice,
        total: item.salesPrice
      }]);
    }
  };

  const updateQuantity = (itemId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.inventoryItemId === itemId) {
        const newQty = Math.max(0, item.quantity + delta);
        return { ...item, quantity: newQty, total: newQty * item.unitPrice };
      }
      return item;
    }).filter(i => i.quantity > 0));
  };

  const clearCart = () => setCart([]);

  const handleCheckout = (amountTendered: number, paymentMethod: 'CASH' | 'CARD') => {
    const subtotal = cart.reduce((sum, i) => sum + i.total, 0);
    const taxRate = settings.defaultTaxRate || 0;
    const taxAmount = subtotal * (taxRate / 100);
    const total = subtotal + taxAmount;

    try {
      const invoice = processPOSSale({
        items: cart,
        subtotal,
        taxAmount,
        taxRate,
        total,
        paymentMethod,
        warehouseId: defaultWarehouseId,
        customerName: 'Retail Customer'
      });

      setCompletedInvoice(invoice);
      notify(t('pos.success'), 'success');
      
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleNewSale = () => {
    setCompletedInvoice(null);
    setCart([]);
  };

  const categories = useMemo(() => [t('common.all'), ...new Set(inventory.map(i => i.category || 'Other'))], [inventory, t]);

  const filteredInventory = useMemo(() => {
    return inventory.filter(i => {
      const matchesSearch = i.name.toLowerCase().includes(searchQuery.toLowerCase()) || i.sku.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = selectedCategory === t('common.all') || (i.category || 'Other') === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [inventory, searchQuery, selectedCategory, t]);

  if (isLoading) {
    return (
      <div className="flex flex-col md:flex-row h-screen bg-light-bg dark:bg-dark-bg p-6 gap-6">
        <div className="flex-1">
          <div className="h-10 w-48 bg-gray-200 dark:bg-gray-700 rounded animate-pulse mb-6" />
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {[...Array(8)].map((_, i) => (
              <CardSkeleton key={i} rows={3} />
            ))}
          </div>
        </div>
        <div className="w-full md:w-96">
          <CardSkeleton rows={8} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row h-screen overflow-hidden bg-light-bg dark:bg-dark-bg text-light-text dark:text-dark-text transition-colors duration-300">
      {/* Left: Product Grid */}
      <div className="flex-1 flex flex-col min-w-0 border-r border-light-border dark:border-dark-border">
        {/* Top Bar */}
        <div className="p-4 border-b border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card flex items-center gap-4">
          <button 
            onClick={() => navigate('/')}
            className="flex items-center justify-center px-4 py-2 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-800 dark:text-white rounded-lg transition-colors shadow-sm"
            title={t('common.menu')}
          >
            <Icon name="grid" className="w-5 h-5 mr-2" />
            <span className="font-bold hidden sm:inline">{t('common.menu')}</span>
          </button>
          
          <div className="h-8 w-px bg-light-border dark:bg-dark-border mx-1 shrink-0"></div>

          <div className="flex gap-2 overflow-x-auto no-scrollbar items-center">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-colors ${
                  selectedCategory === cat 
                    ? 'bg-blue-600 dark:bg-cyan-400 text-white dark:text-gray-900 shadow-md' 
                    : 'bg-white dark:bg-gray-700 text-gray-500 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600 border border-gray-300 dark:border-transparent'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        
        {/* Search */}
        <div className="p-4 bg-light-bg dark:bg-dark-bg">
          <div className="relative">
            <Icon name="search" className="absolute left-3 top-3 text-light-textSec dark:text-dark-textSec w-5 h-5" />
            <input 
              type="text" 
              placeholder={t('pos.search_placeholder')}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-white dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-xl py-3 pl-10 pr-4 text-light-text dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:ring-2 focus:ring-primary dark:focus:ring-neon-blue outline-none"
            />
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-4 scrollbar-hide">
          <POSGrid items={filteredInventory} onAdd={addToCart} warehouseId={defaultWarehouseId} />
        </div>
      </div>

      {/* Right: Cart */}
      <div className="w-full md:w-[400px] bg-light-card dark:bg-dark-card shadow-2xl flex flex-col z-20 h-[40vh] md:h-full border-t md:border-t-0 md:border-l border-light-border dark:border-dark-border">
        <POSCart 
          items={cart} 
          onUpdateQty={updateQuantity} 
          onClear={clearCart} 
          onCheckout={handleCheckout} 
          taxRate={settings.defaultTaxRate}
        />
      </div>

      {/* Receipt Modal */}
      {completedInvoice && (
        <ReceiptModal 
          invoice={completedInvoice} 
          settings={settings} 
          onClose={() => setCompletedInvoice(null)} 
          onNewSale={handleNewSale}
        />
      )}
    </div>
  );
};