import React, { useMemo, useState } from 'react';
import { InventoryItem, Invoice, Bill, AuditLogEntry, Warehouse } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';
import { Button, IconButton } from '../../../components/Button';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  ReferenceLine, ComposedChart, Line 
} from 'recharts';

interface StockCardProps {
  item: InventoryItem;
  invoices: Invoice[];
  bills: Bill[];
  auditLog: AuditLogEntry[];
  warehouses: Warehouse[];
  onBack: () => void;
}

interface StockMovement {
  id: string;
  date: string;
  timestamp: number;
  type: 'IN' | 'OUT' | 'TRANSFER' | 'ADJUSTMENT';
  docNumber: string;
  description: string;
  quantity: number;
  unitPrice?: number;
  warehouseName?: string;
  runningBalance?: number;
}

export const StockCard: React.FC<StockCardProps> = ({ item, invoices, bills, auditLog, warehouses, onBack }) => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'history' | 'forecast'>('history');
  const [filterWh, setFilterWh] = useState<string>('ALL');

  // 1. Aggregate Movements
  const movements = useMemo(() => {
    const moves: StockMovement[] = [];

    // Sales (OUT)
    invoices.forEach(inv => {
      if (inv.status === 'POSTED' || inv.status === 'PAID') {
        const line = inv.items.find(i => i.inventoryItemId === item.id);
        if (line) {
          const wh = warehouses.find(w => w.id === inv.warehouseId)?.name || 'Unknown';
          moves.push({
            id: inv.id + line.id,
            date: inv.date,
            timestamp: new Date(inv.date).getTime(),
            type: 'OUT',
            docNumber: inv.number,
            description: `${t('stock.desc.sale')}: ${inv.customerName}`,
            quantity: -line.quantity,
            unitPrice: line.unitPrice,
            warehouseName: wh
          });
        }
      }
    });

    // Purchases (IN)
    bills.forEach(bill => {
      if (bill.status === 'POSTED' || bill.status === 'PAID') {
        const line = bill.items.find(i => i.inventoryItemId === item.id && i.type === 'PRODUCT');
        if (line) {
          const wh = warehouses.find(w => w.id === bill.warehouseId)?.name || 'Unknown';
          moves.push({
            id: bill.id + line.id,
            date: bill.date,
            timestamp: new Date(bill.date).getTime(),
            type: 'IN',
            docNumber: bill.number,
            description: `${t('stock.desc.purchase')}: ${bill.supplierName}`,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            warehouseName: wh
          });
        }
      }
    });

    // Audit Log (Transfers & Mfg)
    auditLog.forEach(log => {
      // Transfer
      if (log.action === 'TRANSFER_STOCK' && log.details.includes(item.name)) {
        try {
          const match = log.details.match(/Moved (\d+) of .* from (.*) to (.*)/);
          if (match) {
            const qty = Number(match[1]);
            const fromWhId = match[2];
            const toWhId = match[3];
            const fromWhName = warehouses.find(w => w.id === fromWhId)?.name || fromWhId;
            const toWhName = warehouses.find(w => w.id === toWhId)?.name || toWhId;
            const date = log.timestamp.split('T')[0];
            const ts = new Date(log.timestamp).getTime();

            moves.push({
              id: log.id + '_out', date, timestamp: ts, type: 'TRANSFER', docNumber: 'TRF',
              description: `${t('stock.desc.transfer_to')}: ${toWhName}`, quantity: -qty, warehouseName: fromWhName
            });
            moves.push({
              id: log.id + '_in', date, timestamp: ts, type: 'TRANSFER', docNumber: 'TRF',
              description: `${t('stock.desc.transfer_from')}: ${fromWhName}`, quantity: qty, warehouseName: toWhName
            });
          }
        } catch (e) {}
      }
      // Mfg
      if (log.action === 'RUN_PRODUCTION' && log.details.includes(item.name)) {
         try {
            if (log.details.includes(`Produced`) && log.details.includes(item.name)) {
               const match = log.details.match(/Produced (\d+) of/);
               if (match) {
                 moves.push({
                   id: log.id,
                   date: log.timestamp.split('T')[0],
                   timestamp: new Date(log.timestamp).getTime(),
                   type: 'IN',
                   docNumber: 'MFG',
                   description: t('stock.desc.production'),
                   quantity: Number(match[1]),
                   warehouseName: 'Main'
                 });
               }
            }
         } catch (e) {}
      }
    });

    // Sort by Date Ascending
    moves.sort((a, b) => a.timestamp - b.timestamp);

    let currentQty = item.quantity;
    // Reverse loop to fill balance
    for (let i = moves.length - 1; i >= 0; i--) {
        moves[i].runningBalance = currentQty;
        currentQty -= moves[i].quantity; // Reverse the operation
    }
    
    return moves;
  }, [invoices, bills, auditLog, item, warehouses, t]);

  const filteredMoves = useMemo(() => {
    if (filterWh === 'ALL') return movements;
    return movements.filter(m => m.warehouseName === filterWh);
  }, [movements, filterWh]);

  // 2. Predictive Analytics
  const predictionData = useMemo(() => {
    if (movements.length < 2) return null;

    const now = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(now.getDate() - 30);
    
    const relevantMoves = movements.filter(m => m.quantity < 0 && m.timestamp >= thirtyDaysAgo.getTime());
    
    const totalConsumed = relevantMoves.reduce((sum, m) => sum + Math.abs(m.quantity), 0);
    const burnRate = totalConsumed / 30; // units per day

    // Construct Chart Data
    const historyData = movements
      .filter(m => m.timestamp >= thirtyDaysAgo.getTime())
      .map(m => ({
        date: new Date(m.timestamp).toLocaleDateString(),
        timestamp: m.timestamp,
        stock: m.runningBalance,
        type: 'history'
      }));

    if (historyData.length === 0 && movements.length > 0) {
       const last = movements[movements.length - 1];
       historyData.push({
         date: new Date(last.timestamp).toLocaleDateString(),
         timestamp: last.timestamp,
         stock: last.runningBalance,
         type: 'history'
       });
    }

    const currentStock = item.quantity;
    const projectData = [];
    
    if (burnRate > 0 && currentStock > 0) {
      const daysToEmpty = Math.ceil(currentStock / burnRate);
      
      // Point 1: Now
      projectData.push({
        date: t('common.today') || 'Today',
        timestamp: now.getTime(),
        stock: currentStock,
        type: 'projected'
      });

      // Point 2: Empty
      const emptyDate = new Date();
      emptyDate.setDate(now.getDate() + daysToEmpty);
      
      projectData.push({
        date: emptyDate.toLocaleDateString(),
        timestamp: emptyDate.getTime(),
        stock: 0,
        type: 'projected'
      });
    }

    return { burnRate, historyData, projectData, daysToZero: burnRate > 0 ? currentStock / burnRate : Infinity };
  }, [movements, item.quantity, t]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col items-start justify-between gap-4 rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-6 shadow-sm md:flex-row md:items-center">
        <div className="flex items-center space-x-4">
          <IconButton onClick={onBack} icon="arrowRight" variant="ghost" className="rotate-180" />
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-2xl font-semibold text-[var(--text-1)]">{item.name}</h1>
              <span className="rounded-md border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-2 py-0.5 text-xs font-mono text-[var(--text-3)]">{item.sku}</span>
            </div>
            <div className="mt-1 text-sm text-[var(--text-2)]">
              {item.category} • {item.unit}
            </div>
          </div>
        </div>
        
        <div className="flex gap-2 mt-4 md:mt-0">
          <Button onClick={handlePrint} variant="ghost" icon="document-text">
            {t('stock.print')}
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 no-print">
        <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4 shadow-sm">
          <div className="mb-1 text-xs font-bold uppercase text-[var(--text-3)]">{t('stock.total_qty')}</div>
          <div className="text-2xl font-bold text-[var(--text-1)]">{Math.round((item.quantity || 0) * 1000) / 1000} <span className="text-sm font-normal text-[var(--text-3)]">{item.unit}</span></div>
        </div>
        <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4 shadow-sm">
          <div className="mb-1 text-xs font-bold uppercase text-[var(--text-3)]">{t('stock.avg_cost')}</div>
          <div className="text-2xl font-bold text-[var(--text-1)]">{formatCurrency(item.averageCost)}</div>
        </div>
        <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4 shadow-sm">
          <div className="mb-1 text-xs font-bold uppercase text-[var(--text-3)]">{t('stock.total_val')}</div>
          <div className="text-2xl font-bold text-[var(--iris)]">{formatCurrency(item.quantity * item.averageCost)}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="no-print flex space-x-2 border-b border-[var(--border-hair)]">
        <button
          onClick={() => setActiveTab('history')}
          className={`flex items-center rounded-t-lg border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
            activeTab === 'history' ? 'border-[var(--iris)] bg-[color:rgba(91,107,255,0.14)] text-[var(--iris)]' : 'border-transparent text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]'
          }`}
        >
          <Icon name="clipboard" className="w-4 h-4 mr-2" />
          {t('stock.history')}
        </button>
        <button
          onClick={() => setActiveTab('forecast')}
          className={`flex items-center rounded-t-lg border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
            activeTab === 'forecast' ? 'border-[var(--mint)] bg-[color:rgba(50,178,130,0.14)] text-[var(--mint)]' : 'border-transparent text-[var(--text-2)] hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]'
          }`}
        >
          <Icon name="target" className="w-4 h-4 mr-2" />
          {t('stock.forecast')}
        </button>
      </div>

      {/* --- HISTORY TAB --- */}
      {activeTab === 'history' && (
        <div className="space-y-6 animate-fade-in-up">
          {/* Warehouse Filter */}
          <div className="no-print rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-[var(--text-1)]">{t('stock.filter')}</h3>
            <div className="flex flex-wrap gap-2">
              <button 
                onClick={() => setFilterWh('ALL')}
                className={`rounded-lg border px-3 py-1.5 text-sm transition-all ${filterWh === 'ALL' ? 'border-[var(--iris)] bg-[var(--iris)] text-white' : 'border-[var(--border-hair)] bg-[var(--bg-surface)] text-[var(--text-2)] hover:bg-[var(--bg-sunken)]'}`}
              >
                {t('common.all')}
              </button>
              {warehouses.map(w => (
                <button 
                  key={w.id}
                  onClick={() => setFilterWh(w.name)}
                  className={`px-3 py-1.5 rounded-lg border text-sm transition-all ${
                    filterWh === w.name 
                      ? 'border-[var(--iris)] bg-[var(--iris)] text-white'
                      : 'border-[var(--border-hair)] bg-[var(--bg-surface)] text-[var(--text-2)] hover:bg-[var(--bg-sunken)]'
                  }`}
                >
                  {w.name} ({item.stockByLocation?.[w.id] || 0})
                </button>
              ))}
            </div>
          </div>

          {/* Table */}
          <div className="min-h-[400px] overflow-hidden rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] shadow-sm" id="stock-card-print">
            <div className="hidden print:block p-4 border-b border-[var(--border-hair)]">
              <h1 className="text-xl font-bold">{t('stock.card_title')}: {item.name}</h1>
              <p className="text-sm">SKU: {item.sku} | {t('common.unit')}: {item.unit} | {t('stock.printed')}: {new Date().toLocaleDateString()}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="border-b border-[var(--border-hair)] bg-[var(--bg-sunken)] font-medium text-[var(--text-3)]">
                  <tr>
                    <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-32">{t('stock.table.date')}</th>
                    <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-24">{t('stock.table.type')}</th>
                    <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-32">{t('stock.table.doc')}</th>
                    <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('stock.table.desc')}</th>
                    <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('stock.table.wh')}</th>
                    <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('stock.table.qty')}</th>
                    <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('stock.table.balance')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hair)]">
                  {filteredMoves.map((move, idx) => (
                    <tr key={move.id + idx} className="transition-colors hover:bg-[var(--bg-sunken)]">
                      <td className="py-2 px-4 whitespace-nowrap">{new Date(move.date).toLocaleDateString()}</td>
                      <td className="py-2 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          move.type === 'IN' ? 'bg-[color:rgba(50,178,130,0.16)] text-[var(--mint)]' : 
                          move.type === 'OUT' ? 'bg-[color:rgba(255,111,97,0.16)] text-[var(--coral)]' : 'bg-[color:rgba(91,107,255,0.16)] text-[var(--iris)]'
                        }`}>
                          {move.type}
                        </span>
                      </td>
                      <td className="py-2 px-4 font-mono text-xs text-[var(--text-3)]">{move.docNumber}</td>
                      <td className="max-w-xs truncate py-2 px-4 text-[var(--text-1)]">{move.description}</td>
                      <td className="py-2 px-4 text-xs text-[var(--text-3)]">{move.warehouseName}</td>
                      <td className={`py-2 px-4 text-right font-bold ${move.quantity > 0 ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
                        {move.quantity > 0 ? `+${Math.round(move.quantity * 1000) / 1000}` : Math.round(move.quantity * 1000) / 1000}
                      </td>
                      <td className="py-2 px-4 text-right font-mono font-bold text-[var(--text-1)]">
                        {move.runningBalance}
                      </td>
                    </tr>
                  ))}
                  {filteredMoves.length === 0 && (
                    <tr><td colSpan={7} className="py-8 text-center text-[var(--text-3)]">{t('stock.no_movements')}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* --- FORECAST TAB --- */}
      {activeTab === 'forecast' && predictionData && (
        <div className="space-y-6 animate-fade-in-up">
          {/* Prediction Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-5 shadow-sm">
              <div className="mb-1 text-xs font-bold uppercase text-[var(--text-3)]">{t('stock.burn_rate')} (30d)</div>
              <div className="text-2xl font-bold text-[var(--text-1)]">
                {predictionData.burnRate.toFixed(2)} <span className="text-sm font-normal text-[var(--text-3)]">{t('stock.per_day')}</span>
              </div>
              <div className="mt-2 text-xs text-[var(--text-3)]">{t('stock.avg_consumption')}</div>
            </div>
            
            <div className={`rounded-xl border p-5 shadow-sm ${predictionData.daysToZero < 7 ? 'border-[color:rgba(255,111,97,0.35)] bg-[color:rgba(255,111,97,0.12)] text-[var(--coral)]' : 'border-[color:rgba(50,178,130,0.35)] bg-[color:rgba(50,178,130,0.12)] text-[var(--mint)]'}`}>
              <div className="mb-1 text-xs font-bold uppercase opacity-80">{t('stock.days_to_zero')}</div>
              <div className="text-2xl font-bold">
                {isFinite(predictionData.daysToZero) ? Math.floor(predictionData.daysToZero) : '∞'} <span className="text-sm font-normal">{t('stock.days_unit')}</span>
              </div>
              <div className="text-xs mt-2 opacity-80">{t('stock.until_stockout')}</div>
            </div>

            <div className="rounded-xl border border-[color:rgba(91,107,255,0.35)] bg-[color:rgba(91,107,255,0.12)] p-5 shadow-sm text-[var(--iris)]">
              <div className="mb-1 text-xs font-bold uppercase opacity-80">{t('stock.recommend')}</div>
              <div className="text-2xl font-bold">
                {Math.ceil(predictionData.burnRate * 30)} <span className="text-sm font-normal">{item.unit}</span>
              </div>
              <div className="mt-2 text-xs opacity-80">{t('stock.cover_30_days')}</div>
            </div>
          </div>

          {/* Chart */}
          <div className="h-96 rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-6 shadow-sm">
            <h3 className="mb-6 flex items-center text-lg font-bold text-[var(--text-1)]">
              <Icon name="target" className="mr-2 h-5 w-5 text-[var(--iris)]" />
              {t('stock.depletion_forecast')}
            </h3>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart>
                <defs>
                  <linearGradient id="colorStock" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                <XAxis 
                  dataKey="date" 
                  type="category" 
                  allowDuplicatedCategory={false}
                  stroke="var(--text-[var(--mint)])" 
                  fontSize={12}
                />
                <YAxis stroke="var(--text-[var(--mint)])" fontSize={12} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--surface)', border: 'none', borderRadius: '8px', color: 'var(--text-[var(--iris)])' }}
                  labelStyle={{ color: 'var(--text-[var(--mint)])' }}
                />
                <Area 
                  data={predictionData.historyData} 
                  type="monotone" 
                  dataKey="stock" 
                  stroke="#10B981" 
                  fill="url(#colorStock)" 
                  name={t('stock.history')}
                  strokeWidth={2}
                />
                <Line 
                  data={predictionData.projectData} 
                  type="monotone" 
                  dataKey="stock" 
                  stroke="#F59E0B" 
                  strokeDasharray="5 5" 
                  name={t('stock.forecast')}
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
                <ReferenceLine y={0} stroke="red" strokeDasharray="3 3" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      
      {activeTab === 'forecast' && !predictionData && (
        <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-12 text-center text-[var(--text-3)]">
          <Icon name="clock" className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p>{t('stock.insufficient_data')}</p>
          <p className="text-sm mt-2">{t('stock.need_events')}</p>
        </div>
      )}

      {/* Hidden Print Styles */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #stock-card-print, #stock-card-print * { visibility: visible; }
          #stock-card-print {
            position: absolute;
            left: 0; top: 0; width: 100%;
            margin: 0; padding: 20px;
            background: white !important; color: black !important;
            box-shadow: none !important;
          }
          ::-webkit-scrollbar { display: none; }
        }
      `}</style>
    </div>
  );
};