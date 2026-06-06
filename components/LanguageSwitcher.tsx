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
        <Icon name="language" className="w-4 h-4 text-light-textSec dark:text-dark-textSec" />
      )}
      <select
        value={language}
        onChange={(e) => setLanguage(e.target.value as Language)}
        className="bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-sm text-light-text dark:text-dark-text focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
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
    <div className="flex items-center gap-1 bg-light-hover dark:bg-dark-hover rounded-lg p-1">
      {languages.map((lang) => (
        <button
          key={lang.code}
          onClick={() => setLanguage(lang.code)}
          className={`px-2 py-1 rounded text-xl transition-all ${
            language === lang.code
              ? 'bg-light-card dark:bg-dark-card shadow-sm scale-110'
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
