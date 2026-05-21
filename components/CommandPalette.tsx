import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from './Icons';
import { useTheme } from '../hooks/useTheme';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useHotkeys } from '../hooks/useHotkeys';

interface CommandOption {
  id: string;
  label: string;
  category: string;
  icon: string;
  action: () => void;
}

interface CommandPaletteProps {
  onOpenHelp: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ onOpenHelp }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  
  const navigate = useNavigate();
  const { changeTheme, effectiveTheme } = useTheme();
  const { t, setLanguage, language } = useLanguage();
  const { logout } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Toggle open/close
  useHotkeys([
    { 
      key: 'k', 
      ctrlKey: true, 
      metaKey: true, // Cmd+K on Mac 
      action: () => setIsOpen(prev => !prev),
      preventDefault: true 
    }
  ]);

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Focus input on open
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Define Commands
  const commands: CommandOption[] = [
    // Navigation
    { id: 'nav-dash', label: t('nav.dashboard'), category: t('cmd.cat.nav'), icon: 'grid', action: () => navigate('/') },
    { id: 'nav-invoices', label: t('nav.invoices'), category: t('cmd.cat.nav'), icon: 'clipboard', action: () => navigate('/invoices') },
    { id: 'nav-acc', label: t('nav.accounting'), category: t('cmd.cat.nav'), icon: 'calculator', action: () => navigate('/accounting') },
    { id: 'nav-pay', label: t('nav.payroll'), category: t('cmd.cat.nav'), icon: 'people', action: () => navigate('/payroll') },
    { id: 'nav-inv', label: t('nav.inventory'), category: t('cmd.cat.nav'), icon: 'cube', action: () => navigate('/inventory') },
    { id: 'nav-ast', label: t('nav.assets'), category: t('cmd.cat.nav'), icon: 'building', action: () => navigate('/assets') },
    { id: 'nav-rep', label: t('nav.reports'), category: t('cmd.cat.nav'), icon: 'document-text', action: () => navigate('/reports') },
    { id: 'nav-plan', label: t('nav.planning'), category: t('cmd.cat.nav'), icon: 'target', action: () => navigate('/planning') },
    { id: 'nav-set', label: t('nav.settings'), category: t('cmd.cat.nav'), icon: 'settings', action: () => navigate('/settings') },
    
    // Actions
    { id: 'act-help', label: t('cmd.act.help'), category: t('cmd.cat.system'), icon: 'grid', action: () => onOpenHelp() },
    { 
      id: 'act-theme', 
      label: effectiveTheme === 'dark' ? t('common.light') : t('common.dark'), 
      category: t('cmd.cat.system'), 
      icon: effectiveTheme === 'dark' ? 'sunny' : 'moon', 
      action: () => changeTheme(effectiveTheme === 'dark' ? 'light' : 'dark') 
    },
    { id: 'act-lang-ru', label: 'Language: Русский', category: t('cmd.cat.system'), icon: 'settings', action: () => setLanguage('ru' as any) },
    { id: 'act-lang-en', label: 'Language: English', category: t('cmd.cat.system'), icon: 'settings', action: () => setLanguage('en' as any) },
    { id: 'act-lang-tk', label: 'Language: Türkmen', category: t('cmd.cat.system'), icon: 'settings', action: () => setLanguage('tk' as any) },
    { id: 'act-logout', label: t('auth.logout'), category: t('cmd.cat.system'), icon: 'close', action: () => logout() },
  ];

  // Filter commands
  const filteredCommands = commands.filter(cmd => 
    cmd.label.toLowerCase().includes(query.toLowerCase()) || 
    cmd.category.toLowerCase().includes(query.toLowerCase())
  );

  // Handle list navigation
  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % filteredCommands.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + filteredCommands.length) % filteredCommands.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredCommands[selectedIndex]) {
        executeCommand(filteredCommands[selectedIndex]);
      }
    }
  };

  const executeCommand = (cmd: CommandOption) => {
    cmd.action();
    setIsOpen(false);
  };

  // Scroll active item into view
  useEffect(() => {
    if (listRef.current) {
      const activeItem = listRef.current.children[selectedIndex] as HTMLElement;
      if (activeItem) {
        activeItem.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh] px-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
        onClick={() => setIsOpen(false)}
      />

      {/* Palette */}
      <div className="relative w-full max-w-xl bg-white dark:bg-[#1E1E1E] rounded-xl shadow-2xl overflow-hidden ring-1 ring-gray-900/5 dark:ring-white/10 flex flex-col max-h-[60vh] animate-fade-in-down">
        
        {/* Input */}
        <div className="flex items-center px-4 border-b border-gray-200 dark:border-gray-700">
          <Icon name="search" className="w-5 h-5 text-gray-400" />
          <input
            ref={inputRef}
            type="text"
            className="w-full bg-transparent border-0 px-4 py-4 text-gray-900 dark:text-gray-100 placeholder-gray-500 focus:ring-0 text-lg outline-none"
            placeholder={t('cmd.placeholder')}
            value={query}
            onChange={e => { setQuery(e.target.value); setSelectedIndex(0); }}
            onKeyDown={handleListKeyDown}
          />
          <div className="hidden sm:flex items-center gap-1 text-xs text-gray-400">
            <span className="px-1.5 py-0.5 rounded border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">ESC</span>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-2">
          {filteredCommands.length === 0 ? (
            <div className="py-12 text-center text-sm text-gray-500">
              {t('cmd.no_results')}
            </div>
          ) : (
            <ul ref={listRef}>
              {filteredCommands.map((cmd, index) => (
                <li
                  key={cmd.id}
                  onClick={() => executeCommand(cmd)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`
                    flex items-center gap-3 px-3 py-3 rounded-lg cursor-pointer transition-colors group
                    ${index === selectedIndex ? 'bg-primary text-white' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'}
                  `}
                >
                  <div className={`p-1.5 rounded-md ${index === selectedIndex ? 'text-white' : 'text-gray-400 group-hover:text-gray-500 dark:text-gray-500'}`}>
                    <Icon name={cmd.icon} className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <div className="font-medium text-sm">{cmd.label}</div>
                    <div className={`text-xs ${index === selectedIndex ? 'text-blue-100' : 'text-gray-400'}`}>
                      {cmd.category}
                    </div>
                  </div>
                  {index === selectedIndex && (
                    <Icon name="arrowRight" className="w-4 h-4 text-white opacity-50" />
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-500 flex justify-between">
          <span>{t('cmd.footer.nav')} <b>↑↓</b>, {t('cmd.footer.select')} <b>Enter</b></span>
          <span><b>GAS v2.0</b></span>
        </div>
      </div>
    </div>
  );
};