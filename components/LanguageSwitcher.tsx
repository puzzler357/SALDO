import React from 'react';
import { useLanguage } from '../context/LanguageContext';
import { Language } from '../types';
import { getLanguageName } from '../utils/i18n';
import { Icon } from './Icons';

interface LanguageSwitcherProps {
  className?: string;
  showLabel?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  className = '',
  showLabel = true,
}) => {
  const { language, setLanguage } = useLanguage();

  const languages = [
    { code: Language.RU, flag: '🇷🇺', name: getLanguageName(Language.RU) },
    { code: Language.EN, flag: '🇬🇧', name: getLanguageName(Language.EN) },
    { code: Language.TK, flag: '🇹🇲', name: getLanguageName(Language.TK) },
  ];

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {showLabel && (
        <Icon name="language" className="w-4 h-4 text-[var(--text-2)] " />
      )}
      <select
        value={language}
        onChange={(e) => setLanguage(e.target.value as Language)}
        className="bg-[var(--bg-surface)]  border border-[var(--border-hair)]  rounded-lg px-3 py-2 text-sm text-[var(--text-1)]  focus:outline-none focus:ring-2 focus:ring-[var(--iris)] cursor-pointer"
        aria-label="Select language"
      >
        {languages.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.flag} {lang.name}
          </option>
        ))}
      </select>
    </div>
  );
};

/**
 * Compact language switcher for headers/toolbars
 */
export const LanguageSwitcherCompact: React.FC = () => {
  const { language, setLanguage } = useLanguage();

  const languages = [
    { code: Language.RU, flag: '🇷🇺' },
    { code: Language.EN, flag: '🇬🇧' },
    { code: Language.TK, flag: '🇹🇲' },
  ];

  return (
    <div className="flex items-center gap-1 bg-[var(--bg-sunken)] rounded-lg p-1">
      {languages.map((lang) => (
        <button
          key={lang.code}
          onClick={() => setLanguage(lang.code)}
          className={`px-2 py-1 rounded text-xl transition-all ${
            language === lang.code
              ? 'bg-[var(--bg-surface)]  shadow-sm scale-110'
              : 'opacity-50 hover:opacity-100'
          }`}
          title={getLanguageName(lang.code)}
          aria-label={`Switch to ${getLanguageName(lang.code)}`}
        >
          {lang.flag}
        </button>
      ))}
    </div>
  );
};
