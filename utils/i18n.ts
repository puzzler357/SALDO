import { Language } from '../types';

/**
 * RTL (Right-to-Left) Support Utilities
 * Provides helpers for internationalization including RTL language detection and locale configuration
 */

// Languages that use RTL (Right-to-Left) layout
const RTL_LANGUAGES = ['ar', 'he', 'fa', 'ur'];

/**
 * Check if a language uses RTL layout
 */
export function isRTL(language: Language): boolean {
  return RTL_LANGUAGES.includes(language);
}

/**
 * Get text direction for a language
 */
export function getDirection(language: Language): 'ltr' | 'rtl' {
  return isRTL(language) ? 'rtl' : 'ltr';
}

/**
 * Get locale string for Intl APIs
 */
export function getLocale(language: Language): string {
  const localeMap: Record<Language, string> = {
    [Language.RU]: 'ru-RU',
    [Language.EN]: 'en-US',
    [Language.TK]: 'tk-TM', // Turkmen (Turkmenistan)
  };
  return localeMap[language] || 'en-US';
}

/**
 * Get currency code for a language/region
 */
export function getDefaultCurrency(language: Language): string {
  const currencyMap: Record<Language, string> = {
    [Language.RU]: 'RUB',
    [Language.EN]: 'USD',
    [Language.TK]: 'TMT', // Turkmen Manat
  };
  return currencyMap[language] || 'USD';
}

/**
 * Detect browser language with fallback
 */
export function detectBrowserLanguage(): Language {
  const browserLang = navigator.language || navigator.languages?.[0] || 'ru';
  const langCode = browserLang.split('-')[0].toLowerCase();

  // Map browser language codes to app languages
  if (langCode === 'ru') return Language.RU;
  if (langCode === 'tk') return Language.TK;
  if (langCode === 'en') return Language.EN;

  // Default fallback to Russian
  return Language.RU;
}

/**
 * Get language display name in native language
 */
export function getLanguageName(language: Language): string {
  const nameMap: Record<Language, string> = {
    [Language.RU]: 'Русский',
    [Language.EN]: 'English',
    [Language.TK]: 'Türkmençe',
  };
  return nameMap[language] || language;
}

/**
 * Format number according to locale
 */
export function formatNumber(value: number, language: Language, options?: Intl.NumberFormatOptions): string {
  const locale = getLocale(language);
  return new Intl.NumberFormat(locale, options).format(value);
}

/**
 * Format date according to locale
 */
export function formatDate(date: Date | string, language: Language, options?: Intl.DateTimeFormatOptions): string {
  const locale = getLocale(language);
  const dateObj = typeof date === 'string' ? new Date(date) : date;
  
  const defaultOptions: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...options,
  };
  
  return new Intl.DateTimeFormat(locale, defaultOptions).format(dateObj);
}

/**
 * Format currency according to locale
 */
export function formatCurrency(
  amount: number,
  language: Language,
  currency?: string,
  options?: Intl.NumberFormatOptions
): string {
  const locale = getLocale(language);
  const currencyCode = currency || getDefaultCurrency(language);
  
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...options,
  }).format(amount);
}

/**
 * Format percentage according to locale
 */
export function formatPercentage(value: number, language: Language, decimals: number = 1): string {
  const locale = getLocale(language);
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value / 100);
}

/**
 * Get relative time string (e.g., "2 hours ago")
 */
export function getRelativeTime(date: Date | string, language: Language): string {
  const locale = getLocale(language);
  const dateObj = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const diffMs = now.getTime() - dateObj.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

  if (diffDay > 0) return rtf.format(-diffDay, 'day');
  if (diffHour > 0) return rtf.format(-diffHour, 'hour');
  if (diffMin > 0) return rtf.format(-diffMin, 'minute');
  return rtf.format(-diffSec, 'second');
}

/**
 * Sort strings according to locale collation rules
 */
export function compareStrings(a: string, b: string, language: Language): number {
  const locale = getLocale(language);
  return a.localeCompare(b, locale);
}

/**
 * Get list separator for locale (comma in EN, semicolon in some locales)
 */
export function getListSeparator(language: Language): string {
  // Most locales use comma, some use semicolon
  const locale = getLocale(language);
  if (locale.startsWith('ru')) return '; ';
  return ', ';
}

/**
 * Get decimal separator for locale
 */
export function getDecimalSeparator(language: Language): string {
  const locale = getLocale(language);
  const formatted = (1.1).toLocaleString(locale);
  return formatted.charAt(1); // Returns '.' or ','
}

/**
 * Get thousand separator for locale
 */
export function getThousandSeparator(language: Language): string {
  const locale = getLocale(language);
  const formatted = (1000).toLocaleString(locale);
  return formatted.charAt(1); // Returns ',' or ' ' or '.'
}

/**
 * Apply RTL styles to CSS class string
 */
export function rtlClass(baseClass: string, language: Language): string {
  if (!isRTL(language)) return baseClass;
  
  // Add RTL variants (requires Tailwind JIT mode)
  return baseClass
    .replace(/text-left/g, 'text-right')
    .replace(/text-right/g, 'text-left')
    .replace(/ml-/g, 'mr-')
    .replace(/mr-/g, 'ml-')
    .replace(/pl-/g, 'pr-')
    .replace(/pr-/g, 'pl-')
    .replace(/rounded-l-/g, 'rounded-r-')
    .replace(/rounded-r-/g, 'rounded-l-');
}

/**
 * Update document attributes for language/direction
 */
export function updateDocumentAttributes(language: Language): void {
  const html = document.documentElement;
  const direction = getDirection(language);
  const locale = getLocale(language);
  
  html.setAttribute('lang', language);
  html.setAttribute('dir', direction);
  html.setAttribute('data-locale', locale);
  
  // Update meta tags
  const langMeta = document.querySelector('meta[http-equiv="Content-Language"]');
  if (langMeta) {
    langMeta.setAttribute('content', language);
  } else {
    const meta = document.createElement('meta');
    meta.setAttribute('http-equiv', 'Content-Language');
    meta.setAttribute('content', language);
    document.head.appendChild(meta);
  }
}
