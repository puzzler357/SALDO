import React from 'react';
import { Icon } from './Icons';

export interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
    icon?: string;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
    icon?: string;
  };
  illustration?: 'inbox' | 'search' | 'error' | 'success' | 'data';
}

/**
 * Enhanced Empty State Component
 * 
 * Provides beautiful, informative empty states with optional actions
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = 'inbox',
  title,
  description,
  action,
  secondaryAction,
  illustration = 'inbox',
}) => {
  const illustrations = {
    inbox: (
      <div className="relative w-32 h-32 mx-auto mb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-light-hover to-light-border dark:from-dark-border dark:to-dark-surface rounded-3xl transform rotate-6 opacity-50" />
        <div className="absolute inset-0 bg-gradient-to-br from-light-border to-light-textSec/20 dark:from-dark-surface dark:to-dark-border rounded-3xl flex items-center justify-center">
          <Icon name={icon} className="w-16 h-16 text-light-textSec dark:text-dark-textSec" />
        </div>
      </div>
    ),
    search: (
      <div className="relative w-32 h-32 mx-auto mb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-[color:var(--iris)]/15 to-[color:var(--iris)]/25 dark:from-[color:var(--iris)]/30 dark:to-[color:var(--iris)]/20 rounded-full opacity-50 animate-pulse" />
        <div className="absolute inset-0 flex items-center justify-center">
          <Icon name="search" className="w-16 h-16 text-[var(--iris)] dark:text-[var(--iris)]" />
        </div>
      </div>
    ),
    error: (
      <div className="relative w-32 h-32 mx-auto mb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-[color:var(--coral)]/15 to-[color:var(--coral)]/25 dark:from-[color:var(--coral)]/30 dark:to-[color:var(--coral)]/20 rounded-full" />
        <div className="absolute inset-0 flex items-center justify-center">
          <Icon name="warning" className="w-16 h-16 text-[var(--coral)] dark:text-[var(--coral)]" />
        </div>
      </div>
    ),
    success: (
      <div className="relative w-32 h-32 mx-auto mb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-[color:var(--mint)]/15 to-[color:var(--mint)]/25 dark:from-[color:var(--mint)]/30 dark:to-[color:var(--mint)]/20 rounded-full" />
        <div className="absolute inset-0 flex items-center justify-center">
          <Icon name="check" className="w-16 h-16 text-[var(--mint)] dark:text-[var(--mint)]" />
        </div>
      </div>
    ),
    data: (
      <div className="relative w-32 h-32 mx-auto mb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-[color:var(--iris)]/15 to-[color:var(--iris)]/25 dark:from-[color:var(--iris)]/30 dark:to-[color:var(--iris)]/20 rounded-2xl transform -rotate-6" />
        <div className="absolute inset-0 bg-gradient-to-br from-[color:var(--iris)]/25 to-[color:var(--iris)]/35 dark:from-[color:var(--iris)]/25 dark:to-[color:var(--iris)]/15 rounded-2xl transform rotate-6" />
        <div className="absolute inset-0 flex items-center justify-center">
          <Icon name="chart" className="w-16 h-16 text-[var(--iris)] dark:text-[var(--iris)]" />
        </div>
      </div>
    ),
  };

  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Illustration */}
      {illustrations[illustration]}

      {/* Title */}
      <h3 className="text-2xl font-bold text-light-text dark:text-dark-text mb-2">
        {title}
      </h3>

      {/* Description */}
      {description && (
        <p className="text-light-textSec dark:text-dark-textSec max-w-md mb-8">
          {description}
        </p>
      )}

      {/* Actions */}
      {(action || secondaryAction) && (
        <div className="flex flex-col sm:flex-row gap-3">
          {action && (
            <button
              onClick={action.onClick}
              className="px-6 py-3 bg-primary text-white rounded-lg font-medium hover:bg-[color:var(--iris)]/85 transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 flex items-center gap-2 justify-center"
            >
              {action.icon && <Icon name={action.icon} className="w-5 h-5" />}
              {action.label}
            </button>
          )}

          {secondaryAction && (
            <button
              onClick={secondaryAction.onClick}
              className="px-6 py-3 bg-light-hover dark:bg-dark-surface text-light-textSec dark:text-dark-textSec rounded-lg font-medium hover:bg-light-border dark:hover:bg-dark-hover transition-all duration-200 flex items-center gap-2 justify-center"
            >
              {secondaryAction.icon && <Icon name={secondaryAction.icon} className="w-5 h-5" />}
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Loading State Component
 */
export const LoadingState: React.FC<{
  message?: string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ message = 'Loading...', size = 'md' }) => {
  const sizes = {
    sm: 'w-6 h-6',
    md: 'w-12 h-12',
    lg: 'w-16 h-16',
  };

  return (
    <div className="flex flex-col items-center justify-center py-16 animate-in fade-in duration-300">
      <div className={`${sizes[size]} border-4 border-light-border dark:border-dark-border border-t-primary rounded-full animate-spin mb-4`} />
      <p className="text-light-textSec dark:text-dark-textSec">{message}</p>
    </div>
  );
};

/**
 * Success State Component
 */
export const SuccessState: React.FC<{
  title: string;
  description?: string;
  onDismiss?: () => void;
}> = ({ title, description, onDismiss }) => {
  return (
    <div className="flex flex-col items-center justify-center py-16 animate-in zoom-in-50 duration-500">
      <div className="w-20 h-20 bg-[color:var(--mint)]/15 dark:bg-[color:var(--mint)]/30 rounded-full flex items-center justify-center mb-6 animate-bounce">
        <Icon name="check" className="w-10 h-10 text-[var(--mint)] dark:text-[var(--mint)]" />
      </div>
      
      <h3 className="text-2xl font-bold text-light-text dark:text-dark-text mb-2">
        {title}
      </h3>
      
      {description && (
        <p className="text-light-textSec dark:text-dark-textSec max-w-md mb-8 text-center">
          {description}
        </p>
      )}

      {onDismiss && (
        <button
          onClick={onDismiss}
          className="px-6 py-3 bg-[color:var(--mint)] text-white rounded-lg font-medium hover:bg-[color:var(--mint)]/85 transition-colors"
        >
          Continue
        </button>
      )}
    </div>
  );
};

/**
 * Error State Component
 */
export const ErrorState: React.FC<{
  title: string;
  description?: string;
  onRetry?: () => void;
}> = ({ title, description, onRetry }) => {
  return (
    <div className="flex flex-col items-center justify-center py-16 animate-in fade-in duration-300">
      <div className="w-20 h-20 bg-[color:var(--coral)]/15 dark:bg-[color:var(--coral)]/30 rounded-full flex items-center justify-center mb-6">
        <Icon name="warning" className="w-10 h-10 text-[var(--coral)] dark:text-[var(--coral)]" />
      </div>
      
      <h3 className="text-2xl font-bold text-light-text dark:text-dark-text mb-2">
        {title}
      </h3>
      
      {description && (
        <p className="text-light-textSec dark:text-dark-textSec max-w-md mb-8 text-center">
          {description}
        </p>
      )}

      {onRetry && (
        <button
          onClick={onRetry}
          className="px-6 py-3 bg-[color:var(--coral)] text-white rounded-lg font-medium hover:bg-[color:var(--coral)]/85 transition-colors flex items-center gap-2"
        >
          <Icon name="refresh" className="w-5 h-5" />
          Try Again
        </button>
      )}
    </div>
  );
};

/**
 * Progress Bar Component
 */
export const ProgressBar: React.FC<{
  value: number;
  max?: number;
  label?: string;
  showPercentage?: boolean;
  variant?: 'primary' | 'success' | 'warning' | 'danger';
}> = ({ value, max = 100, label, showPercentage = true, variant = 'primary' }) => {
  const percentage = Math.min((value / max) * 100, 100);

  const variantClasses = {
    primary: 'bg-primary',
    success: 'bg-[color:var(--mint)]',
    warning: 'bg-[color:var(--amber)]',
    danger: 'bg-[color:var(--coral)]',
  };

  return (
    <div className="w-full">
      {(label || showPercentage) && (
        <div className="flex items-center justify-between mb-2">
          {label && <span className="text-sm font-medium text-light-textSec dark:text-dark-textSec">{label}</span>}
          {showPercentage && (
            <span className="text-sm font-medium text-light-textSec dark:text-dark-textSec">
              {Math.round(percentage)}%
            </span>
          )}
        </div>
      )}
      
      <div className="w-full h-2 bg-light-border dark:bg-dark-border rounded-full overflow-hidden">
        <div
          className={`h-full ${variantClasses[variant]} rounded-full transition-all duration-500 ease-out`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};

/**
 * Skeleton Loader Component
 */
export const Skeleton: React.FC<{
  width?: string;
  height?: string;
  className?: string;
  variant?: 'text' | 'circular' | 'rectangular';
}> = ({ width, height, className = '', variant = 'rectangular' }) => {
  const variantClasses = {
    text: 'rounded',
    circular: 'rounded-full',
    rectangular: 'rounded-lg',
  };

  return (
    <div
      className={`animate-pulse bg-light-border dark:bg-dark-border ${variantClasses[variant]} ${className}`}
      style={{ width, height }}
    />
  );
};
