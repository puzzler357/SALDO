import React from 'react';
import { KPIMetric } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';

interface StatCardProps {
  metric: KPIMetric;
}

export const StatCard: React.FC<StatCardProps> = ({ metric }) => {
  const { t } = useLanguage();
  const isPositive = metric.trendDirection === 'up';
  
  return (
    <div className="bg-light-card dark:bg-dark-card p-6 rounded-xl shadow-sm border border-light-border dark:border-dark-border transition-all duration-200 hover:shadow-md flex flex-col justify-between h-full min-w-0">
      <div>
        <div className="text-light-textSec dark:text-dark-textSec text-sm font-medium uppercase tracking-wider mb-2 truncate" title={metric.label}>
          {metric.label}
        </div>
        <div className="text-2xl lg:text-3xl font-bold text-light-text dark:text-dark-text mb-4 truncate" title={`${metric.value.toLocaleString()} ${metric.currency}`}>
          {metric.value.toLocaleString()} <span className="text-xl">{metric.currency}</span>
        </div>
      </div>
      <div className={`flex items-center text-sm font-semibold ${isPositive ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
        <span className="mr-1 whitespace-nowrap">
          {isPositive ? '↑' : '↓'} {Math.abs(metric.trend)}%
        </span>
        <span className="text-light-textSec dark:text-dark-textSec font-normal truncate ml-1">
           {t('dashboard.vs_prev')}
        </span>
      </div>
    </div>
  );
};