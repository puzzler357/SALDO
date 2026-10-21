import { AccountType, Language } from "../types";
import { getLocale, getDefaultCurrency } from './i18n';
import { parseISODate } from './dates';

/**
 * Format currency with locale support
 * @deprecated Use formatCurrency from i18n.ts instead for better locale support
 */
export const formatCurrency = (amount: number, currency: string = 'TMT'): string => {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2
  }).format(amount);
};

/**
 * Format currency with language/locale awareness
 */
export const formatCurrencyLocale = (
  amount: number,
  language: Language,
  currency?: string
): string => {
  const locale = getLocale(language);
  const currencyCode = currency || getDefaultCurrency(language);

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
};

/**
 * Format date with locale support
 */
export const formatDate = (date: Date | string, language?: Language): string => {
  const locale = language ? getLocale(language) : 'ru-RU';
  // `YYYY-MM-DD` — календарный день, а не полночь по Гринвичу.
  const dateObj = typeof date === 'string' ? parseISODate(date) : date;

  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dateObj);
};

/**
 * Format datetime with locale support
 */
export const formatDateTime = (date: Date | string, language?: Language): string => {
  const locale = language ? getLocale(language) : 'ru-RU';
  const dateObj = typeof date === 'string' ? new Date(date) : date;

  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dateObj);
};

/**
 * Format number with locale support
 */
export const formatNumber = (value: number, language?: Language, decimals: number = 2): string => {
  const locale = language ? getLocale(language) : 'ru-RU';

  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
};

export const getAccountTypeKey = (type: AccountType): string => {
  // Returns translation key suffix, e.g., 'asset'
  return `account.type.${type.toLowerCase()}`;
};

// Deprecated: Kept for temporary compat but returns English default.
// Use t(getAccountTypeKey(type)) in components instead.
export const getAccountTypeLabel = (type: AccountType): string => {
  const map: Record<AccountType, string> = {
    'ASSET': 'account.type.asset',
    'LIABILITY': 'account.type.liability',
    'EQUITY': 'account.type.equity',
    'REVENUE': 'account.type.revenue',
    'EXPENSE': 'account.type.expense'
  };
  return map[type] || type;
};

export const getAccountTypeColor = (type: AccountType): string => {
  const map: Record<AccountType, string> = {
    'ASSET': 'bg-[color:var(--iris)]/15 text-[var(--iris)]',
    'LIABILITY': 'bg-[color:var(--coral)]/15 text-[var(--coral)]',
    'EQUITY': 'bg-[color:var(--iris)]/15 text-[var(--iris)]',
    'REVENUE': 'bg-[color:var(--mint)]/15 text-[var(--mint)]',
    'EXPENSE': 'bg-[color:var(--amber)]/15 text-[var(--amber)]',
  };
  return map[type] || 'bg-[var(--bg-sunken)] text-[var(--text-2)]';
};