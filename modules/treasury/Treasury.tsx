import React, { useMemo, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Icon } from '../../components/Icons';
import { formatCurrency } from '../../utils/formatters';
import { TreasurySuggestion } from '../../types';
import { BankReconciliation } from './components/BankReconciliation';

export const Treasury: React.FC = () => {
  const { accounts, bills } = useAccounting();
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'liquidity' | 'reconcile'>('liquidity');
  const [suggestions, setSuggestions] = useState<TreasurySuggestion[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  const cashAccounts = accounts.filter(a => a.type === 'ASSET' && (a.name.toLowerCase().includes('kassa') || a.name.toLowerCase().includes('cash')));
  const bankAccounts = accounts.filter(a => a.type === 'ASSET' && (a.name.toLowerCase().includes('bank') || a.code.startsWith('102')));

  const totalCash = cashAccounts.reduce((sum, a) => sum + a.balance, 0);
  const totalBank = bankAccounts.reduce((sum, a) => sum + a.balance, 0);
  const totalLiquidity = totalCash + totalBank;

  const upcomingPayables = useMemo(() => {
    const today = new Date();
    const next30Days = new Date();
    next30Days.setDate(today.getDate() + 30);

    return bills
      .filter(b => b.status === 'POSTED' && new Date(b.dueDate) <= next30Days)
      .reduce((sum, b) => sum + b.total, 0);
  }, [bills]);

  const runQuantumOrchestrator = () => {
    setIsProcessing(true);
    setSuggestions([]);

    setTimeout(() => {
      const newSuggestions: TreasurySuggestion[] = [];
      
      // Scenario 1: Low Cash
      if (totalCash < 5000 && totalBank > 10000) {
        newSuggestions.push({
          id: '1',
          type: 'TRANSFER',
          description: 'Replenish Cash for Ops',
          amount: 5000,
          fromAccount: bankAccounts[0]?.name,
          toAccount: cashAccounts[0]?.name,
          priority: 'HIGH'
        });
      }

      // Scenario 2: High Cash Risk
      if (totalCash > 50000) {
        newSuggestions.push({
          id: '2',
          type: 'TRANSFER',
          description: 'Deposit excess cash to Bank',
          amount: totalCash - 20000,
          fromAccount: cashAccounts[0]?.name,
          toAccount: bankAccounts[0]?.name,
          priority: 'MEDIUM'
        });
      }

      // Scenario 3: Cash Gap
      if (upcomingPayables > totalLiquidity) {
        newSuggestions.push({
          id: '3',
          type: 'HOLD',
          description: 'CRITICAL: Cash Gap Predicted. Hold payments.',
          amount: upcomingPayables - totalLiquidity,
          priority: 'HIGH'
        });
      }

      if (newSuggestions.length === 0) {
        newSuggestions.push({
          id: 'ok',
          type: 'HOLD',
          description: 'Liquidity distribution optimal.',
          amount: 0,
          priority: 'LOW'
        });
      }

      setSuggestions(newSuggestions);
      setIsProcessing(false);
    }, 2500); // Cinematic delay
  };

  return (
    <div className="p-6 min-h-screen bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 relative overflow-hidden transition-colors duration-300">
      {/* Background Decor */}
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-blue-600/5 dark:bg-cyan-400/5 rounded-full blur-3xl pointer-events-none"></div>

      {/* Header */}
      <div className="flex justify-between items-end mb-8 relative z-10">
        <div>
          <h1 className="text-3xl font-bold font-mono text-light-text dark:text-white flex items-center gap-2">
            <Icon name="wallet" className="w-8 h-8 text-blue-600 dark:text-cyan-400" />
            {t('treasury.title')}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">{t('treasury.subtitle').toUpperCase()}</p>
        </div>
        
        {activeTab === 'liquidity' && (
          <button
            onClick={runQuantumOrchestrator}
            disabled={isProcessing}
            className="group relative px-6 py-3 bg-white dark:bg-gray-800 border border-blue-600 dark:border-cyan-400 text-blue-600 dark:text-cyan-400 font-bold font-mono uppercase tracking-wider overflow-hidden hover:text-white dark:hover:text-black transition-colors rounded-lg shadow-sm"
          >
            <span className="absolute inset-0 w-full h-full bg-blue-600 dark:bg-cyan-400 translate-y-full group-hover:translate-y-0 transition-transform duration-300"></span>
            <span className="relative flex items-center">
              <Icon name="target" className={`w-5 h-5 mr-2 ${isProcessing ? 'animate-spin' : ''}`} />
              {isProcessing ? t('compliance.scanning') : t('treasury.analysis')}
            </span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-gray-300 dark:border-gray-600 mb-6 relative z-10">
        <button
          onClick={() => setActiveTab('liquidity')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'liquidity' ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600 dark:border-cyan-400 dark:text-cyan-400' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          {t('treasury.tab.liquidity')}
        </button>
        <button
          onClick={() => setActiveTab('reconcile')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'reconcile' ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600 dark:border-neon-purple dark:text-neon-purple' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          {t('treasury.tab.reconcile')}
        </button>
      </div>

      {/* Content */}
      {activeTab === 'liquidity' && (
        <>
          {/* Liquidity Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8 relative z-10">
            <div className="bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 p-6 rounded-lg relative overflow-hidden shadow-sm">
              <div className="absolute right-0 top-0 p-4 opacity-10">
                <Icon name="wallet" className="w-24 h-24 text-blue-600 dark:text-neon-green" />
              </div>
              <h3 className="text-gray-500 dark:text-gray-400 font-mono text-xs uppercase mb-2">{t('treasury.liquidity_total')}</h3>
              <div className="text-4xl font-bold text-light-text dark:text-white font-mono tracking-tight">{formatCurrency(totalLiquidity)}</div>
              <div className="mt-4 flex gap-2">
                <div className="bg-gray-100 dark:bg-dark-surface px-3 py-1 rounded text-xs text-green-600 dark:text-neon-green border border-green-200 dark:border-neon-green/30 font-medium">
                  {t('pos.total')}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 p-6 rounded-lg shadow-sm">
              <h3 className="text-gray-500 dark:text-gray-400 font-mono text-xs uppercase mb-2">{t('treasury.structure')}</h3>
              <div className="space-y-3 mt-4">
                <div>
                  <div className="flex justify-between text-xs mb-1 font-medium text-gray-900 dark:text-gray-100">
                    <span>{t('treasury.bank')}</span>
                    <span className="text-blue-600 dark:text-cyan-400">{formatCurrency(totalBank)}</span>
                  </div>
                  <div className="w-full bg-gray-200 dark:bg-dark-surface h-1.5 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-600 dark:bg-cyan-400" style={{ width: `${(totalBank / totalLiquidity) * 100}%` }}></div>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1 font-medium text-gray-900 dark:text-gray-100">
                    <span>{t('treasury.cash')}</span>
                    <span className="text-purple-600 dark:text-neon-purple">{formatCurrency(totalCash)}</span>
                  </div>
                  <div className="w-full bg-gray-200 dark:bg-dark-surface h-1.5 rounded-full overflow-hidden">
                    <div className="h-full bg-purple-600 dark:bg-neon-purple" style={{ width: `${(totalCash / totalLiquidity) * 100}%` }}></div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 p-6 rounded-lg shadow-sm">
              <h3 className="text-gray-500 dark:text-gray-400 font-mono text-xs uppercase mb-2">{t('treasury.payables_cover')}</h3>
              <div className="text-2xl font-bold text-light-text dark:text-white font-mono mb-2">{formatCurrency(upcomingPayables)}</div>
              <div className="text-xs text-gray-500 dark:text-gray-400">{t('treasury.forecast')}</div>
              <div className="mt-4 pt-4 border-t border-gray-300 dark:border-gray-600">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-xs uppercase text-gray-500 dark:text-gray-400">{t('treasury.margin')}</span>
                  <span className={`font-mono font-bold ${totalLiquidity > upcomingPayables ? 'text-green-600 dark:text-neon-green' : 'text-red-600 dark:text-neon-red'}`}>
                    {upcomingPayables > 0 ? (totalLiquidity / upcomingPayables).toFixed(1) : '∞'}x
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Orchestrator Output */}
          {suggestions.length > 0 && (
            <div className="animate-fade-in-up">
              <div className="flex items-center space-x-2 mb-4">
                <div className="h-px bg-blue-600 dark:bg-cyan-400 flex-1 opacity-30 dark:opacity-50"></div>
                <span className="text-blue-600 dark:text-cyan-400 font-mono text-xs font-bold bg-white dark:bg-gray-800 border border-blue-600 dark:border-cyan-400 px-3 py-1 rounded">
                  {t('treasury.plan_generated')}
                </span>
                <div className="h-px bg-blue-600 dark:bg-cyan-400 flex-1 opacity-30 dark:opacity-50"></div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {suggestions.map((sug) => (
                  <div key={sug.id} className="bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 p-5 rounded-lg group hover:border-blue-600 dark:hover:border-neon-blue transition-colors relative overflow-hidden shadow-sm">
                    <div className={`absolute top-0 left-0 w-1 h-full ${sug.priority === 'HIGH' ? 'bg-red-500 dark:bg-neon-red' : 'bg-blue-600 dark:bg-cyan-400'}`}></div>
                    <div className="flex justify-between items-start mb-2 pl-3">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${sug.type === 'TRANSFER' ? 'bg-blue-100 text-blue-700 dark:bg-cyan-400/20 dark:text-cyan-400' : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-500/20 dark:text-yellow-500'}`}>
                        {t(`treasury.suggestion.${sug.type.toLowerCase()}`)}
                      </span>
                      <span className="text-xs font-mono text-gray-500 dark:text-gray-400">{sug.priority}</span>
                    </div>
                    <div className="pl-3">
                      <p className="text-light-text dark:text-white font-medium mb-2">{sug.description}</p>
                      {sug.amount > 0 && (
                        <div className="text-2xl font-bold font-mono text-light-text dark:text-white mb-2">
                          {formatCurrency(sug.amount)}
                        </div>
                      )}
                      {sug.fromAccount && (
                        <div className="text-xs text-gray-500 dark:text-gray-400 font-mono mt-2">
                          {sug.fromAccount} <span className="text-blue-600 dark:text-cyan-400">→</span> {sug.toAccount}
                        </div>
                      )}
                    </div>
                    {sug.type === 'TRANSFER' && (
                      <button className="mt-4 w-full py-2 bg-gray-100 dark:bg-dark-surface hover:bg-blue-600 hover:text-white dark:hover:bg-neon-blue dark:hover:text-black text-blue-600 dark:text-cyan-400 font-bold text-xs uppercase tracking-wider transition-colors border border-blue-600/20 dark:border-cyan-400/30 rounded-md">
                        {t('common.confirm')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {activeTab === 'reconcile' && (
        <BankReconciliation />
      )}
    </div>
  );
};
