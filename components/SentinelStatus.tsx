import React, { useEffect, useState } from 'react';
import { useAccounting } from '../context/AccountingContext';
import { checkAndFixIntegrity } from '../utils/integrity';
import { Icon } from './Icons';
import { useLanguage } from '../context/LanguageContext';

export const SentinelStatus: React.FC = () => {
  const { accounts, transactions } = useAccounting();
  const [status, setStatus] = useState<'SECURE' | 'DRIFT' | 'SCANNING'>('SCANNING');
  const [integrityScore, setIntegrityScore] = useState(100);
  const { t } = useLanguage();

  useEffect(() => {
    const interval = setInterval(() => {
      setStatus('SCANNING');
      setTimeout(() => {
        const report = checkAndFixIntegrity(accounts, transactions);
        if (report.isValid && report.errors.length === 0) {
          setStatus('SECURE');
          setIntegrityScore(100);
        } else {
          setStatus('DRIFT');
          // Simple heuristic for score degradation
          setIntegrityScore(Math.max(0, 100 - (report.errors.length * 10)));
        }
      }, 800);
    }, 30000); // Check every 30s

    // Initial check
    const report = checkAndFixIntegrity(accounts, transactions);
    if (report.isValid && report.errors.length === 0) {
      setStatus('SECURE');
    } else {
      setStatus('DRIFT');
      setIntegrityScore(Math.max(0, 100 - (report.errors.length * 10)));
    }

    return () => clearInterval(interval);
  }, [accounts, transactions]);

  return (
    <div className="px-4 py-3 bg-dark-surface/50 border-t border-dark-border mt-auto">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] uppercase tracking-widest text-dark-textSec font-mono">{t('sentinel.title')}</span>
        <span className={`text-[10px] font-bold font-mono ${status === 'DRIFT' ? 'text-neon-red' : 'text-neon-green'}`}>
          {integrityScore}%
        </span>
      </div>
      
      <div className="flex items-center space-x-2">
        <div className={`w-2 h-2 rounded-full ${status === 'SCANNING' ? 'animate-ping bg-neon-blue' : status === 'SECURE' ? 'bg-neon-green' : 'bg-neon-red'}`} />
        <span className={`text-xs font-bold font-mono ${
          status === 'SECURE' ? 'text-neon-green' : 
          status === 'DRIFT' ? 'text-neon-red' : 'text-neon-blue'
        }`}>
          {status === 'SCANNING' ? t('sentinel.scanning') : status === 'SECURE' ? t('sentinel.ok') : t('sentinel.drift')}
        </span>
      </div>
      
      {/* Decorative lines */}
      <div className="flex space-x-1 mt-2">
        <div className={`h-0.5 w-1/3 rounded-full ${status === 'SECURE' ? 'bg-neon-green/50' : 'bg-dark-border'}`}></div>
        <div className={`h-0.5 w-1/3 rounded-full ${status === 'SECURE' ? 'bg-neon-green/30' : 'bg-dark-border'}`}></div>
        <div className={`h-0.5 w-1/3 rounded-full ${status === 'SECURE' ? 'bg-neon-green/10' : 'bg-dark-border'}`}></div>
      </div>
    </div>
  );
};