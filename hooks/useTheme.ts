import { useState, useEffect } from 'react';
import { ThemeMode } from '../types';

export const useTheme = () => {
  const [theme, setTheme] = useState<ThemeMode>('auto');
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const savedTheme = localStorage.getItem('app-theme') as ThemeMode || 'auto';
    setTheme(savedTheme);
    applyTheme(savedTheme);
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    
    const handleChange = (e: MediaQueryListEvent) => {
      if (theme === 'auto') {
        const newTheme = e.matches ? 'dark' : 'light';
        updateDom(newTheme);
        setEffectiveTheme(newTheme);
      }
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [theme]);

  const updateDom = (themeToApply: 'light' | 'dark') => {
    const html = document.documentElement;
    const body = document.body;
    
    // Tailwind uses 'dark' class on parent (usually html or body)
    if (themeToApply === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  };

  const applyTheme = (newTheme: ThemeMode) => {
    let themeToApply: 'light' | 'dark';

    if (newTheme === 'auto') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      themeToApply = prefersDark ? 'dark' : 'light';
    } else {
      themeToApply = newTheme;
    }

    updateDom(themeToApply);
    setEffectiveTheme(themeToApply);
  };

  const changeTheme = (newTheme: ThemeMode) => {
    setTheme(newTheme);
    localStorage.setItem('app-theme', newTheme);
    applyTheme(newTheme);
  };

  return {
    theme,
    effectiveTheme,
    changeTheme,
    isDark: effectiveTheme === 'dark'
  };
};