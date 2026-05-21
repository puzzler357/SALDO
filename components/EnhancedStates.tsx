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
        <div className="absolute inset-0 bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-800 rounded-3xl transform rotate-6 opacity-50" />
        <div className="absolute inset-0 bg-gradient-to-br from-gray-200 to-gray-300 dark:from-gray-600 dark:to-gray-700 rounded-3xl flex items-center justify-center">
          <Icon name={icon} className="w-16 h-16 text-gray-400 dark:text-gray-500" />
        </div>
      </div>
    ),
    search: (
      <div className="relative w-32 h-32 mx-auto mb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-blue-100 to-blue-200 dark:from-blue-900/30 dark:to-blue-800/30 rounded-full opacity-50 animate-pulse" />
        <div className="absolute inset-0 flex items-center justify-center">
          <Icon name="search" className="w-16 h-16 text-blue-500 dark:text-blue-400" />
        </div>
      </div>
    ),
    error: (
      <div className="relative w-32 h-32 mx-auto mb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-red-100 to-red-200 dark:from-red-900/30 dark:to-red-800/30 rounded-full" />
        <div className="absolute inset-0 flex items-center justify-center">
          <Icon name="warning" className="w-16 h-16 text-red-500 dark:text-red-400" />
        </div>
      </div>
    ),
    success: (
      <div className="relative w-32 h-32 mx-auto mb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-green-100 to-green-200 dark:from-green-900/30 dark:to-green-800/30 rounded-full" />
        <div className="absolute inset-0 flex items-center justify-center">
          <Icon name="check" className="w-16 h-16 text-green-500 dark:text-green-400" />
        </div>
      </div>
    ),
    data: (
      <div className="relative w-32 h-32 mx-auto mb-6">
        <div className="absolute inset-0 bg-gradient-to-br from-purple-100 to-purple-200 dark:from-purple-900/30 dark:to-purple-800/30 rounded-2xl transform -rotate-6" />
        <div className="absolute inset-0 bg-gradient-to-br from-purple-200 to-purple-300 dark:from-purple-800/30 dark:to-purple-700/30 rounded-2xl transform rotate-6" />
        <div className="absolute inset-0 flex items-center justify-center">
          <Icon name="chart" className="w-16 h-16 text-purple-500 dark:text-purple-400" />
        </div>
      </div>
    ),
  };

  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Illustration */}
      {illustrations[illustration]}

      {/* Title */}
      <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
        {title}
      </h3>

      {/* Description */}
      {description && (
        <p className="text-gray-600 dark:text-gray-400 max-w-md mb-8">
          {description}
        </p>
      )}

      {/* Actions */}
      {(action || secondaryAction) && (
        <div className="flex flex-col sm:flex-row gap-3">
          {action && (
            <button
              onClick={action.onClick}
              className="px-6 py-3 bg-primary text-white rounded-lg font-medium hover:bg-blue-600 transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 flex items-center gap-2 justify-center"
            >
              {action.icon && <Icon name={action.icon} className="w-5 h-5" />}
              {action.label}
            </button>
          )}

          {secondaryAction && (
            <button
              onClick={secondaryAction.onClick}
              className="px-6 py-3 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-lg font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition-all duration-200 flex items-center gap-2 justify-center"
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
      <div className={`${sizes[size]} border-4 border-gray-200 dark:border-gray-700 border-t-primary rounded-full animate-spin mb-4`} />
      <p className="text-gray-600 dark:text-gray-400">{message}</p>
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
      <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mb-6 animate-bounce">
        <Icon name="check" className="w-10 h-10 text-green-500 dark:text-green-400" />
      </div>
      
      <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
        {title}
      </h3>
      
      {description && (
        <p className="text-gray-600 dark:text-gray-400 max-w-md mb-8 text-center">
          {description}
        </p>
      )}

      {onDismiss && (
        <button
          onClick={onDismiss}
          className="px-6 py-3 bg-green-500 text-white rounded-lg font-medium hover:bg-green-600 transition-colors"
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
      <div className="w-20 h-20 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mb-6">
        <Icon name="warning" className="w-10 h-10 text-red-500 dark:text-red-400" />
      </div>
      
      <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
        {title}
      </h3>
      
      {description && (
        <p className="text-gray-600 dark:text-gray-400 max-w-md mb-8 text-center">
          {description}
        </p>
      )}

      {onRetry && (
        <button
          onClick={onRetry}
          className="px-6 py-3 bg-red-500 text-white rounded-lg font-medium hover:bg-red-600 transition-colors flex items-center gap-2"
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
    success: 'bg-green-500',
    warning: 'bg-yellow-500',
    danger: 'bg-red-500',
  };

  return (
    <div className="w-full">
      {(label || showPercentage) && (
        <div className="flex items-center justify-between mb-2">
          {label && <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>}
          {showPercentage && (
            <span className="text-sm font-medium text-gray-600 dark:text-gray-400">
              {Math.round(percentage)}%
            </span>
          )}
        </div>
      )}
      
      <div className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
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
      className={`animate-pulse bg-gray-200 dark:bg-gray-700 ${variantClasses[variant]} ${className}`}
      style={{ width, height }}
    />
  );
};
