import React, { useMemo, useState } from 'react';
import { InventoryItem, Invoice, Bill, AuditLogEntry, Warehouse } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';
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
      <div className="bg-white dark:bg-dark-card p-6 rounded-xl border border-light-border dark:border-dark-border shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center no-print">
        <div className="flex items-center space-x-4">
          <button onClick={onBack} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors">
            <Icon name="arrowRight" className="w-5 h-5 transform rotate-180" />
          </button>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{item.name}</h1>
              <span className="px-2 py-0.5 bg-gray-100 dark:bg-gray-800 rounded text-xs font-mono text-gray-600 dark:text-gray-400">{item.sku}</span>
            </div>
            <div className="text-sm text-light-textSec dark:text-dark-textSec mt-1">
              {item.category} • {item.unit}
            </div>
          </div>
        </div>
        
        <div className="flex gap-2 mt-4 md:mt-0">
           <button onClick={handlePrint} className="flex items-center px-4 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-sm font-medium transition-colors">
             <Icon name="document-text" className="w-4 h-4 mr-2" />
             {t('stock.print')}
           </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 no-print">
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">{t('stock.total_qty')}</div>
          <div className="text-2xl font-bold text-light-text dark:text-dark-text">{item.quantity} <span className="text-sm font-normal text-gray-500">{item.unit}</span></div>
        </div>
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">{t('stock.avg_cost')}</div>
          <div className="text-2xl font-bold text-light-text dark:text-dark-text">{formatCurrency(item.averageCost)}</div>
        </div>
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">{t('stock.total_val')}</div>
          <div className="text-2xl font-bold text-blue-600">{formatCurrency(item.quantity * item.averageCost)}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-light-border dark:border-dark-border no-print">
        <button
          onClick={() => setActiveTab('history')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors flex items-center ${
            activeTab === 'history' ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          <Icon name="clipboard" className="w-4 h-4 mr-2" />
          {t('stock.history')}
        </button>
        <button
          onClick={() => setActiveTab('forecast')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors flex items-center ${
            activeTab === 'forecast' ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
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
          <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm p-4 no-print">
            <h3 className="text-sm font-bold text-light-text dark:text-dark-text mb-3">{t('stock.filter')}</h3>
            <div className="flex flex-wrap gap-2">
              <button 
                onClick={() => setFilterWh('ALL')}
                className={`px-3 py-1.5 rounded-lg border text-sm transition-all ${filterWh === 'ALL' ? 'bg-primary-500 text-white border-primary' : 'bg-gray-100 dark:bg-gray-800 border-transparent hover:bg-gray-200'}`}
              >
                {t('common.all')}
              </button>
              {warehouses.map(w => (
                <button 
                  key={w.id}
                  onClick={() => setFilterWh(w.name)}
                  className={`px-3 py-1.5 rounded-lg border text-sm transition-all ${
                    filterWh === w.name 
                      ? 'bg-primary-500 text-white border-primary' 
                      : 'bg-gray-100 dark:bg-gray-800 border-transparent hover:bg-gray-200'
                  }`}
                >
                  {w.name} ({item.stockByLocation?.[w.id] || 0})
                </button>
              ))}
            </div>
          </div>

          {/* Table */}
          <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm min-h-[400px] overflow-hidden" id="stock-card-print">
            <div className="hidden print:block p-4 border-b border-gray-300">
              <h1 className="text-xl font-bold">{t('stock.card_title')}: {item.name}</h1>
              <p className="text-sm">SKU: {item.sku} | {t('common.unit')}: {item.unit} | {t('stock.printed')}: {new Date().toLocaleDateString()}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-gray-50 dark:bg-gray-800/50 border-b border-light-border dark:border-dark-border text-light-textSec dark:text-dark-textSec font-medium">
                  <tr>
                    <th className="py-3 px-4 w-32">{t('stock.table.date')}</th>
                    <th className="py-3 px-4 w-24">{t('stock.table.type')}</th>
                    <th className="py-3 px-4 w-32">{t('stock.table.doc')}</th>
                    <th className="py-3 px-4">{t('stock.table.desc')}</th>
                    <th className="py-3 px-4">{t('stock.table.wh')}</th>
                    <th className="py-3 px-4 text-right">{t('stock.table.qty')}</th>
                    <th className="py-3 px-4 text-right font-bold">{t('stock.table.balance')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-border dark:divide-dark-border">
                  {filteredMoves.map((move, idx) => (
                    <tr key={move.id + idx} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                      <td className="py-2 px-4 whitespace-nowrap">{new Date(move.date).toLocaleDateString()}</td>
                      <td className="py-2 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          move.type === 'IN' ? 'bg-green-100 text-green-700' : 
                          move.type === 'OUT' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                        }`}>
                          {move.type}
                        </span>
                      </td>
                      <td className="py-2 px-4 font-mono text-xs text-light-textSec dark:text-dark-textSec">{move.docNumber}</td>
                      <td className="py-2 px-4 max-w-xs truncate text-light-text dark:text-dark-text">{move.description}</td>
                      <td className="py-2 px-4 text-xs text-gray-500">{move.warehouseName}</td>
                      <td className={`py-2 px-4 text-right font-bold ${move.quantity > 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {move.quantity > 0 ? `+${move.quantity}` : move.quantity}
                      </td>
                      <td className="py-2 px-4 text-right font-mono font-bold text-light-text dark:text-dark-text">
                        {move.runningBalance}
                      </td>
                    </tr>
                  ))}
                  {filteredMoves.length === 0 && (
                    <tr><td colSpan={7} className="py-8 text-center text-gray-500">{t('stock.no_movements')}</td></tr>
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
            <div className="bg-light-card dark:bg-dark-card p-5 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
              <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">{t('stock.burn_rate')} (30d)</div>
              <div className="text-2xl font-bold text-light-text dark:text-dark-text">
                {predictionData.burnRate.toFixed(2)} <span className="text-sm font-normal text-gray-500">/ day</span>
              </div>
              <div className="text-xs text-gray-500 mt-2">Avg. Consumption</div>
            </div>
            
            <div className={`p-5 rounded-xl border shadow-sm ${predictionData.daysToZero < 7 ? 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800' : 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800'}`}>
              <div className="text-xs uppercase font-bold mb-1 opacity-70">{t('stock.days_to_zero')}</div>
              <div className="text-2xl font-bold">
                {isFinite(predictionData.daysToZero) ? Math.floor(predictionData.daysToZero) : '∞'} <span className="text-sm font-normal">days</span>
              </div>
              <div className="text-xs mt-2 opacity-80">Until stockout</div>
            </div>

            <div className="bg-blue-50 dark:bg-blue-900/10 p-5 rounded-xl border border-blue-200 dark:border-blue-800 shadow-sm">
              <div className="text-xs uppercase font-bold mb-1 opacity-70 text-blue-800 dark:text-blue-300">{t('stock.recommend')}</div>
              <div className="text-2xl font-bold text-blue-800 dark:text-blue-300">
                {Math.ceil(predictionData.burnRate * 30)} <span className="text-sm font-normal">{item.unit}</span>
              </div>
              <div className="text-xs mt-2 opacity-80 text-blue-700 dark:text-blue-400">To cover 30 days</div>
            </div>
          </div>

          {/* Chart */}
          <div className="bg-light-card dark:bg-dark-card p-6 rounded-xl border border-light-border dark:border-dark-border shadow-sm h-96">
            <h3 className="font-bold text-lg mb-6 text-light-text dark:text-dark-text flex items-center">
              <Icon name="target" className="w-5 h-5 mr-2 text-primary" />
              Inventory Depletion Forecast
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
                  stroke="#888" 
                  fontSize={12}
                />
                <YAxis stroke="#888" fontSize={12} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#1E1E1E', border: 'none', borderRadius: '8px', color: '#fff' }}
                  labelStyle={{ color: '#aaa' }}
                />
                <Area 
                  data={predictionData.historyData} 
                  type="monotone" 
                  dataKey="stock" 
                  stroke="#10B981" 
                  fill="url(#colorStock)" 
                  name="History"
                  strokeWidth={2}
                />
                <Line 
                  data={predictionData.projectData} 
                  type="monotone" 
                  dataKey="stock" 
                  stroke="#F59E0B" 
                  strokeDasharray="5 5" 
                  name="Forecast"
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
        <div className="p-12 text-center text-gray-500 bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border">
          <Icon name="clock" className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p>{t('stock.insufficient_data')}</p>
          <p className="text-sm mt-2">Need at least 2 consumption events (Sales/Production) in the last 30 days.</p>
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