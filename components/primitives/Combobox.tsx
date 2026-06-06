import { Check, ChevronsUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Command } from 'cmdk';
import { Button } from './Button';
import { Popover } from './Popover';
import { cn } from './utils';

export interface ComboboxOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface ComboboxProps {
  value?: string;
  onValueChange: (value: string) => void;
  options: ComboboxOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}

export function Combobox({
  value,
  onValueChange,
  options,
  placeholder = 'Select option',
  searchPlaceholder = 'Search...',
  emptyText = 'No results found',
  disabled = false,
  className,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const selectedOption = useMemo(() => options.find(option => option.value === value), [options, value]);

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button
          type="button"
          variant="secondary"
          role="combobox"
          aria-expanded={open}
          aria-label={placeholder}
          className={cn('w-full justify-between font-normal', className)}
          disabled={disabled}
        >
          <span className="truncate text-left">{selectedOption?.label ?? placeholder}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-[var(--text-3)]" aria-hidden="true" />
        </Button>
      }
      contentClassName="w-[var(--radix-popover-trigger-width)] p-0"
    >
      <Command className="max-h-72 overflow-hidden rounded-[var(--radius-lg)] bg-transparent" loop>
        <Command.Input
          placeholder={searchPlaceholder}
          className="h-10 w-full border-0 border-b border-[var(--border-hair)] bg-transparent px-3 text-sm text-[var(--text-1)] outline-none placeholder:text-[var(--text-3)]"
        />
        <Command.List className="max-h-60 overflow-y-auto p-1">
          <Command.Empty className="px-2 py-3 text-xs text-[var(--text-2)]">{emptyText}</Command.Empty>
          {options.map(option => (
            <Command.Item
              key={option.value}
              value={`${option.value} ${option.label}`}
              onSelect={() => {
                if (option.disabled) {
                  return;
                }

                onValueChange(option.value);
                setOpen(false);
              }}
              disabled={option.disabled}
              className={cn(
                'relative flex cursor-pointer select-none items-center rounded-md py-2 pl-8 pr-3 text-sm text-[var(--text-1)] outline-none',
                'data-[selected=true]:bg-[var(--bg-sunken)] data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-40'
              )}
            >
              <Check
                className={cn(
                  'absolute left-2 h-4 w-4 text-[var(--iris)] transition-opacity',
                  option.value === value ? 'opacity-100' : 'opacity-0'
                )}
                aria-hidden="true"
              />
              <span className="truncate">{option.label}</span>
            </Command.Item>
          ))}
        </Command.List>
      </Command>
    </Popover>
  );
}
