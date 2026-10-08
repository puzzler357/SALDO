import React, { createContext, useContext, useState, useEffect } from 'react';
import { Language } from '../types';
import { translations } from '../translations/dictionaries';
import {
  detectBrowserLanguage,
  updateDocumentAttributes,
  getLocale,
  getDirection,
  isRTL,
} from '../utils/i18n';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string, params?: Record<string, any>) => string;
  locale: string;
  direction: 'ltr' | 'rtl';
  isRTL: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Initialize with browser language detection
  const [language, setLanguageState] = useState<Language>(() => {
    const savedLang = localStorage.getItem('saldo_language') as Language;
    if (savedLang && Object.values(Language).includes(savedLang)) {
      return savedLang;
    }
    // Auto-detect browser language
    return detectBrowserLanguage();
  });

  useEffect(() => {
    // Update document attributes on language change
    updateDocumentAttributes(language);
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('saldo_language', lang);
    updateDocumentAttributes(lang);
  };

  const t = (key: string, params?: Record<string, any>): string => {
    const dict = translations[language];
    let text = dict[key] || key;

    // Replace parameters in translation (e.g., {count}, {name})
    if (params) {
      Object.keys(params).forEach((param) => {
        text = text.replace(new RegExp(`\\{${param}\\}`, 'g'), String(params[param]));
      });
    }

    return text;
  };

  const contextValue: LanguageContextType = {
    language,
    setLanguage,
    t,
    locale: getLocale(language),
    direction: getDirection(language),
    isRTL: isRTL(language),
  };

  return (
    <LanguageContext.Provider value={contextValue}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};