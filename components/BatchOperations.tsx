import React from 'react';
import { Icon } from './Icons';

export interface BatchActionsBarProps {
  selectedCount: number;
  onDeselectAll: () => void;
  onDelete?: () => void;
  onEdit?: () => void;
  onExport?: () => void;
  selectedCountLabel?: string;
  exportLabel?: string;
  editLabel?: string;
  deleteLabel?: string;
  deselectLabel?: string;
  customActions?: Array<{
    label: string;
    icon?: string;
    action: () => void;
    variant?: 'primary' | 'secondary' | 'danger';
  }>;
  isProcessing?: boolean;
}

/**
 * Batch Actions Bar Component
 * 
 * Displays selected count and available batch actions
 */
export const BatchActionsBar: React.FC<BatchActionsBarProps> = ({
  selectedCount,
  onDeselectAll,
  onDelete,
  onEdit,
  onExport,
  selectedCountLabel = 'selected',
  exportLabel = 'Export',
  editLabel = 'Edit',
  deleteLabel = 'Delete',
  deselectLabel = 'Clear selection',
  customActions = [],
  isProcessing = false,
}) => {
  if (selectedCount === 0) return null;

  const getVariantClasses = (variant?: 'primary' | 'secondary' | 'danger') => {
    switch (variant) {
      case 'primary':
        return 'bg-primary text-white hover:bg-[color:var(--iris)]/85';
      case 'danger':
        return 'bg-[color:var(--coral)] text-white hover:bg-[color:var(--coral)]/85';
      case 'secondary':
      default:
        return 'bg-light-hover dark:bg-dark-hover text-light-textSec dark:text-dark-textSec hover:bg-light-border dark:hover:bg-dark-border';
    }
  };

  return (
    <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 z-50 animate-in slide-in-from-bottom-4">
      <div className="bg-light-card dark:bg-dark-card rounded-xl shadow-2xl border border-light-border dark:border-dark-border px-6 py-4 flex items-center gap-4">
        {/* Selected Count */}
        <div className="flex items-center gap-2 pr-4 border-r border-light-border dark:border-dark-border">
          <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center">
            <Icon name="check" className="w-4 h-4 text-primary" />
          </div>
          <span className="font-semibold text-light-text dark:text-dark-text">
            {selectedCount} {selectedCountLabel}
          </span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {/* Export */}
          {onExport && (
            <button
              onClick={onExport}
              disabled={isProcessing}
              className={`px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${getVariantClasses('secondary')} ${
                isProcessing ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              title={exportLabel}
              aria-label={exportLabel}
            >
              <Icon name="download" className="w-4 h-4" />
              <span className="hidden sm:inline">{exportLabel}</span>
            </button>
          )}

          {/* Edit */}
          {onEdit && (
            <button
              onClick={onEdit}
              disabled={isProcessing}
              className={`px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${getVariantClasses('primary')} ${
                isProcessing ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              title={editLabel}
              aria-label={editLabel}
            >
              <Icon name="edit" className="w-4 h-4" />
              <span className="hidden sm:inline">{editLabel}</span>
            </button>
          )}

          {/* Custom Actions */}
          {customActions.map((action, index) => (
            <button
              key={index}
              onClick={action.action}
              disabled={isProcessing}
              className={`px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${getVariantClasses(action.variant)} ${
                isProcessing ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              title={action.label}
              aria-label={action.label}
            >
              {action.icon && <Icon name={action.icon} className="w-4 h-4" />}
              <span className="hidden sm:inline">{action.label}</span>
            </button>
          ))}

          {/* Delete */}
          {onDelete && (
            <button
              onClick={onDelete}
              disabled={isProcessing}
              className={`px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${getVariantClasses('danger')} ${
                isProcessing ? 'opacity-50 cursor-not-allowed' : ''
              }`}
              title={deleteLabel}
              aria-label={deleteLabel}
            >
              <Icon name="trash" className="w-4 h-4" />
              <span className="hidden sm:inline">{deleteLabel}</span>
            </button>
          )}

          {/* Deselect All */}
          <button
            onClick={onDeselectAll}
            disabled={isProcessing}
            className={`px-3 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 border border-light-border dark:border-dark-border ${getVariantClasses('secondary')} ${
              isProcessing ? 'opacity-50 cursor-not-allowed' : ''
            }`}
            title={deselectLabel}
            aria-label={deselectLabel}
          >
            <Icon name="close" className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Checkbox for selecting individual items
 */
export const SelectionCheckbox: React.FC<{
  checked: boolean;
  onChange: () => void;
  label?: string;
}> = ({ checked, onChange, label }) => {
  return (
    <label className="flex items-center cursor-pointer group">
      <div className="relative">
        <input
          type="checkbox"
          checked={checked}
          onChange={onChange}
          className="sr-only"
        />
        <div
          className={`w-5 h-5 border-2 rounded transition-all ${
            checked
              ? 'bg-primary border-primary'
              : 'bg-white dark:bg-dark-card border-light-border dark:border-dark-border group-hover:border-primary'
          }`}
        >
          {checked && (
            <Icon name="check" className="w-full h-full text-white p-0.5" />
          )}
        </div>
      </div>
      {label && (
        <span className="ml-2 text-sm text-light-textSec dark:text-dark-textSec">
          {label}
        </span>
      )}
    </label>
  );
};

/**
 * Header checkbox for selecting all items
 */
export const SelectAllCheckbox: React.FC<{
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  label?: string;
}> = ({ checked, indeterminate = false, onChange, label }) => {
  return (
    <label className="flex items-center cursor-pointer group">
      <div className="relative">
        <input
          type="checkbox"
          checked={checked}
          onChange={onChange}
          className="sr-only"
        />
        <div
          className={`w-5 h-5 border-2 rounded transition-all ${
            checked || indeterminate
              ? 'bg-primary border-primary'
              : 'bg-white dark:bg-dark-card border-light-border dark:border-dark-border group-hover:border-primary'
          }`}
        >
          {indeterminate && !checked && (
            <div className="w-full h-full flex items-center justify-center">
              <div className="w-2.5 h-0.5 bg-white rounded" />
            </div>
          )}
          {checked && (
            <Icon name="check" className="w-full h-full text-white p-0.5" />
          )}
        </div>
      </div>
      {label && (
        <span className="ml-2 text-sm font-medium text-light-textSec dark:text-dark-textSec">
          {label}
        </span>
      )}
    </label>
  );
};
