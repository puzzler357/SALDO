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
      <div className="flex flex-col md:flex-row h-screen bg-[var(--bg-sunken)] p-6 gap-6">
        <div className="flex-1">
          <div className="h-10 w-48 bg-[var(--bg-sunken)] rounded animate-pulse mb-6" />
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
    <div className="flex flex-col md:flex-row h-screen overflow-hidden bg-[var(--bg-sunken)] text-[var(--text-1)] transition-colors duration-300">
      {/* Left: Product Grid */}
      <div className="flex-1 flex flex-col min-w-0 border-r border-[var(--border-hair)]">
        {/* Top Bar */}
        <div className="p-4 border-b border-[var(--border-hair)] bg-[var(--bg-surface)] flex items-center gap-4">
          <button 
            onClick={() => navigate('/')}
            className="flex items-center justify-center px-4 py-2 bg-[var(--bg-sunken)] hover:bg-[var(--border-hair)] dark:hover:bg-dark-border text-[var(--text-1)] rounded-lg transition-colors shadow-sm"
            title={t('common.menu')}
          >
            <Icon name="grid" className="w-5 h-5 mr-2" />
            <span className="font-bold hidden sm:inline">{t('common.menu')}</span>
          </button>
          
          <div className="h-8 w-px bg-[var(--border-hair)] mx-1 shrink-0"></div>

          <div className="flex gap-2 overflow-x-auto no-scrollbar items-center">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-colors ${
                  selectedCategory === cat 
                    ? 'bg-[color:var(--iris)] dark:bg-[var(--iris)] text-white shadow-md' 
                    : 'bg-[var(--bg-surface)]  text-[var(--text-2)] hover:bg-[var(--bg-sunken)] dark:hover:bg-dark-border border border-[var(--border-hair)] dark:border-transparent'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        
        {/* Search */}
        <div className="p-4 bg-[var(--bg-sunken)]">
          <div className="relative">
            <Icon name="search" className="absolute left-3 top-3 text-[var(--text-2)] w-5 h-5" />
            <input 
              type="text" 
              placeholder={t('pos.search_placeholder')}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-xl py-3 pl-10 pr-4 text-[var(--text-1)] placeholder-light-textSec dark:placeholder-dark-textSec focus:ring-2 focus:ring-[var(--iris)] dark:focus:ring-[var(--iris)] outline-none"
            />
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-4 scrollbar-hide">
          <POSGrid items={filteredInventory} onAdd={addToCart} warehouseId={defaultWarehouseId} />
        </div>
      </div>

      {/* Right: Cart */}
      <div className="w-full md:w-[400px] bg-[var(--bg-surface)] shadow-2xl flex flex-col z-20 h-[40vh] md:h-full border-t md:border-t-0 md:border-l border-[var(--border-hair)]">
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