import React, { useMemo, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Icon } from '../../components/Icons';
import { formatCurrency } from '../../utils/formatters';
import { ComplianceIssue, RiskLevel } from '../../types';

export const Compliance: React.FC = () => {
  const { transactions, accounts, contacts } = useAccounting();
  const { t } = useLanguage();
  const [isScanning, setIsScanning] = useState(false);
  const [issues, setIssues] = useState<ComplianceIssue[]>([]);

  // Simulation Algorithm
  const runSimulation = () => {
    setIsScanning(true);
    setIssues([]);

    setTimeout(() => {
      const foundIssues: ComplianceIssue[] = [];
      const threshold = 10000; // Reporting threshold

      transactions.forEach(tx => {
        // Rule 1: High Cash Transactions
        const debitAcc = accounts.find(a => a.id === tx.debitAccountId);
        const creditAcc = accounts.find(a => a.id === tx.creditAccountId);
        const isCash = (debitAcc?.name.toLowerCase().includes('kassa') || creditAcc?.name.toLowerCase().includes('kassa'));
        
        if (isCash && tx.amount > threshold) {
          foundIssues.push({
            id: tx.id + '_cash',
            transactionId: tx.id,
            date: tx.date,
            amount: tx.amount,
            description: tx.description,
            riskLevel: 'HIGH',
            ruleTriggered: t('compliance.rule.cash')
          });
        }

        // Rule 2: Missing Description
        if (tx.description.length < 5) {
          foundIssues.push({
            id: tx.id + '_desc',
            transactionId: tx.id,
            date: tx.date,
            amount: tx.amount,
            description: tx.description,
            riskLevel: 'MEDIUM',
            ruleTriggered: t('compliance.rule.desc')
          });
        }
      });

      // Rule 4: Supplier missing Tax ID
      contacts.forEach(c => {
        if (c.type === 'SUPPLIER' && !c.taxId) {
           foundIssues.push({
             id: c.id + '_tax',
             date: new Date().toISOString().split('T')[0],
             description: `Supplier ${c.name} missing Tax ID`,
             amount: 0,
             riskLevel: 'MEDIUM',
             ruleTriggered: t('compliance.rule.tax')
           });
        }
      });

      setIssues(foundIssues);
      setIsScanning(false);
    }, 2000); // Simulate AI processing time
  };

  const riskScore = useMemo(() => {
    if (issues.length === 0) return 100;
    const penalty = issues.reduce((sum, i) => sum + (i.riskLevel === 'CRITICAL' ? 20 : i.riskLevel === 'HIGH' ? 10 : 5), 0);
    return Math.max(0, 100 - penalty);
  }, [issues]);

  const getRiskColor = (level: RiskLevel) => {
    switch (level) {
      case 'CRITICAL': return 'bg-red-100 text-red-700 border-red-200 dark:bg-neon-red/20 dark:text-neon-red dark:border-neon-red';
      case 'HIGH': return 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-500/20 dark:text-orange-500 dark:border-orange-500';
      case 'MEDIUM': return 'bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-500/20 dark:text-yellow-500 dark:border-yellow-500';
      default: return 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-500/20 dark:text-blue-500 dark:border-blue-500';
    }
  };

  return (
    <div className="p-6 space-y-8 min-h-screen bg-light-bg dark:bg-dark-bg text-light-text dark:text-dark-text transition-colors duration-300">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center">
        <div>
          <h1 className="text-3xl font-bold font-mono text-gray-900 dark:text-white flex items-center uppercase">
            <Icon name="shield" className="w-8 h-8 mr-3 text-purple-600 dark:text-neon-purple" />
            {t('compliance.title')}
          </h1>
          <p className="text-light-textSec dark:text-dark-textSec font-mono mt-2 text-sm tracking-wide uppercase">
            {t('compliance.subtitle')}
          </p>
        </div>
        <button
          onClick={runSimulation}
          disabled={isScanning}
          className={`
            relative overflow-hidden group px-8 py-3 bg-transparent border border-purple-600 dark:border-neon-purple text-purple-600 dark:text-neon-purple font-bold rounded-none skew-x-[-10deg] hover:bg-purple-600 hover:text-white dark:hover:bg-neon-purple dark:hover:text-white transition-all duration-300
            ${isScanning ? 'opacity-50 cursor-not-allowed' : ''}
          `}
        >
          <span className="absolute inset-0 w-full h-full bg-purple-600/10 dark:bg-neon-purple/20 -translate-x-full group-hover:translate-x-0 transition-transform duration-300 ease-out"></span>
          <span className="relative inline-block skew-x-[10deg]">
            {isScanning ? t('compliance.scanning') : t('compliance.scan')}
          </span>
        </button>
      </div>

      {/* Dashboard */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Risk Gauge */}
        <div className="md:col-span-1 bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border p-6 relative overflow-hidden group shadow-sm rounded-xl">
          <div className="absolute top-0 right-0 w-20 h-20 bg-purple-100 dark:bg-neon-blue/10 rounded-full blur-2xl"></div>
          <h3 className="text-xs font-bold text-light-textSec dark:text-dark-textSec uppercase tracking-widest mb-4">{t('compliance.score')}</h3>
          
          <div className="flex items-center justify-center relative py-8">
            {/* Animated Circles */}
            <div className="absolute inset-0 flex items-center justify-center">
               <div className={`w-32 h-32 border-2 rounded-full border-dashed ${riskScore > 80 ? 'border-green-500 dark:border-neon-green' : 'border-red-500 dark:border-neon-red'} animate-spin-slow opacity-30`}></div>
            </div>
            <div className="text-5xl font-bold font-mono text-gray-900 dark:text-white z-10">
              {riskScore}<span className="text-lg text-light-textSec dark:text-dark-textSec">/100</span>
            </div>
          </div>
          
          <div className="mt-4 text-center text-sm">
            {t('common.status')}: 
            <span className={`ml-2 font-bold ${riskScore > 80 ? 'text-green-600 dark:text-neon-green' : 'text-red-600 dark:text-neon-red'}`}>
              {riskScore > 80 ? t('compliance.status.secure') : t('compliance.status.vulnerable')}
            </span>
          </div>
        </div>

        {/* Stats */}
        <div className="md:col-span-2 grid grid-cols-2 gap-4">
          <div className="bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border p-4 rounded-xl shadow-sm">
            <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase">{t('compliance.risk.high')}</div>
            <div className="text-3xl font-mono text-red-600 dark:text-neon-red mt-2">
              {issues.filter(i => i.riskLevel === 'HIGH' || i.riskLevel === 'CRITICAL').length}
            </div>
          </div>
          <div className="bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border p-4 rounded-xl shadow-sm">
            <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase">{t('compliance.risk.medium')}</div>
            <div className="text-3xl font-mono text-yellow-600 dark:text-yellow-500 mt-2">
              {issues.filter(i => i.riskLevel === 'MEDIUM').length}
            </div>
          </div>
          <div className="bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border p-4 col-span-2 rounded-xl shadow-sm">
            <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase">{t('compliance.amount_risk')}</div>
            <div className="text-3xl font-mono text-gray-900 dark:text-white mt-2">
              {formatCurrency(issues.reduce((sum, i) => sum + i.amount, 0))}
            </div>
          </div>
        </div>
      </div>

      {/* Issues Feed */}
      <div className="bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border min-h-[400px] rounded-xl shadow-sm">
        <div className="p-4 border-b border-light-border dark:border-dark-border flex justify-between items-center">
          <h3 className="font-bold text-gray-900 dark:text-white uppercase tracking-wider text-sm flex items-center">
            <span className="w-2 h-2 bg-purple-600 dark:bg-neon-purple rounded-full mr-2 animate-pulse"></span>
            {t('compliance.issues')}
          </h3>
          <span className="text-xs font-mono text-light-textSec dark:text-dark-textSec">{issues.length} {t('common.total').toUpperCase()}</span>
        </div>
        
        <div className="divide-y divide-light-border dark:divide-dark-border">
          {issues.length === 0 && !isScanning && (
            <div className="p-12 text-center text-light-textSec dark:text-dark-textSec font-mono">
              {t('compliance.no_issues')}
            </div>
          )}
          
          {issues.map(issue => (
            <div key={issue.id} className="p-4 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors flex items-center justify-between group">
              <div className="flex items-start space-x-4">
                <div className={`mt-1 w-2 h-2 rounded-full ${issue.riskLevel === 'HIGH' ? 'bg-red-500 dark:bg-neon-red' : 'bg-yellow-500'}`} />
                <div>
                  <div className="font-mono text-sm text-blue-600 dark:text-neon-blue mb-1">{issue.ruleTriggered}</div>
                  <div className="text-gray-900 dark:text-white text-sm">{issue.description}</div>
                  <div className="text-xs text-light-textSec dark:text-dark-textSec mt-1">{new Date(issue.date).toLocaleDateString()} • ID: {issue.transactionId}</div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono font-bold text-gray-900 dark:text-white">{formatCurrency(issue.amount)}</div>
                <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border mt-1 ${getRiskColor(issue.riskLevel)}`}>
                  {issue.riskLevel}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};