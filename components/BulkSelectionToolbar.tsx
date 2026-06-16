import React from 'react';
import { Input } from './Input';
import { Button } from './Button';

interface BulkSelectionToolbarProps {
  selectedCount: number;
  inputValue?: string;
  onInputChange?: (value: string) => void;
  inputPlaceholder?: string;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  tertiaryActionLabel?: string;
  onTertiaryAction?: () => void;
  selectedLabel?: string;
  showInput?: boolean;
}

export const BulkSelectionToolbar: React.FC<BulkSelectionToolbarProps> = ({
  selectedCount,
  inputValue,
  onInputChange,
  inputPlaceholder,
  primaryActionLabel,
  onPrimaryAction,
  secondaryActionLabel,
  onSecondaryAction,
  tertiaryActionLabel,
  onTertiaryAction,
  selectedLabel = 'Selected',
  showInput = true,
}) => {
  if (selectedCount <= 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[color:var(--iris)]/25 bg-[color:var(--iris-soft)] px-4 py-3 md:flex-row md:items-center md:justify-between">
      <div className="text-sm text-[var(--text-1)]">
        {selectedLabel}: <span className="font-semibold">{selectedCount}</span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {showInput && inputValue !== undefined && onInputChange && inputPlaceholder && (
          <Input
            variant="toolbar"
            value={inputValue}
            onChange={(event) => onInputChange(event.target.value)}
            placeholder={inputPlaceholder}
            containerClassName="sm:w-56"
          />
        )}

        <Button size="sm" onClick={onPrimaryAction}>
          {primaryActionLabel}
        </Button>

        {secondaryActionLabel && onSecondaryAction && (
          <Button size="sm" variant="ghost" onClick={onSecondaryAction}>
            {secondaryActionLabel}
          </Button>
        )}

        {tertiaryActionLabel && onTertiaryAction && (
          <Button size="sm" variant="ghost" onClick={onTertiaryAction}>
            {tertiaryActionLabel}
          </Button>
        )}
      </div>
    </div>
  );
};
