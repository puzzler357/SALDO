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
    <div className="mt-auto border-t border-[var(--border-hair)] bg-[var(--bg-surface)] px-4 py-3">
      <div className="flex items-center justify-between mb-1">
        <span className="font-mono text-[10px] uppercase tracking-widest text-[var(--text-3)]">{t('sentinel.title')}</span>
        <span className={`font-mono text-[10px] font-bold ${status === 'DRIFT' ? 'text-[var(--coral)]' : 'text-[var(--mint)]'}`}>
          {integrityScore}%
        </span>
      </div>
      
      <div className="flex items-center space-x-2">
        <div className={`h-2 w-2 rounded-full ${status === 'SCANNING' ? 'animate-ping bg-[var(--iris)]' : status === 'SECURE' ? 'bg-[var(--mint)]' : 'bg-[var(--coral)]'}`} />
        <span className={`text-xs font-bold font-mono ${
          status === 'SECURE' ? 'text-[var(--mint)]' : 
          status === 'DRIFT' ? 'text-[var(--coral)]' : 'text-[var(--iris)]'
        }`}>
          {status === 'SCANNING' ? t('sentinel.scanning') : status === 'SECURE' ? t('sentinel.ok') : t('sentinel.drift')}
        </span>
      </div>
      
      {/* Decorative lines */}
      <div className="flex space-x-1 mt-2">
        <div className={`h-0.5 w-1/3 rounded-full ${status === 'SECURE' ? 'bg-[var(--mint-soft)]' : 'bg-[var(--border-hair)]'}`}></div>
        <div className={`h-0.5 w-1/3 rounded-full ${status === 'SECURE' ? 'bg-[color:rgba(31,181,138,0.3)]' : 'bg-[var(--border-hair)]'}`}></div>
        <div className={`h-0.5 w-1/3 rounded-full ${status === 'SECURE' ? 'bg-[color:rgba(31,181,138,0.14)]' : 'bg-[var(--border-hair)]'}`}></div>
      </div>
    </div>
  );
};