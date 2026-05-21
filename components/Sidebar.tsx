import React from 'react';
import { MENU_ITEMS } from '../constants';
import { Icon } from './Icons';
import { useTheme } from '../hooks/useTheme';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { SentinelStatus } from './SentinelStatus';
import { useNavigate } from 'react-router-dom';

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  currentPage: string;
  onNavigate: (path: string) => void;
  onOpenHelp: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, setIsOpen, currentPage, onNavigate, onOpenHelp }) => {
  const { changeTheme, effectiveTheme } = useTheme();
  const { t } = useLanguage();
  const { logout, user } = useAuth();
  const navigate = useNavigate();

  // Extended menu items
  const extendedMenu = [
    ...MENU_ITEMS,
    { id: 'treasury', label: '', path: '/treasury', icon: 'wallet' },
    { id: 'compliance', label: '', path: '/compliance', icon: 'shield' }
  ];

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-40 lg:hidden no-print"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Sidebar Container */}
      <aside className={`
        fixed lg:static inset-y-0 left-0 z-50 no-print
        w-72 bg-light-card dark:bg-dark-bg border-r border-light-border dark:border-dark-border
        transform transition-transform duration-300 ease-in-out flex flex-col
        ${isOpen ? 'translate-x-0 shadow-2xl shadow-neon-blue/20' : '-translate-x-full lg:translate-x-0'}
      `}>
        
        {/* Logo Area - Cyberpunk Style */}
        <div className="h-20 flex items-center px-6 border-b border-light-border dark:border-dark-border bg-gradient-to-r from-transparent via-primary/5 to-transparent relative overflow-hidden">
          <div className="absolute inset-0 bg-grid-pattern opacity-10 pointer-events-none"></div>
          <div className="flex items-center space-x-3 z-10">
            <div className="w-10 h-10 bg-primary/10 dark:bg-neon-blue/10 border border-primary dark:border-neon-blue rounded-lg flex items-center justify-center relative group overflow-hidden">
              <div className="absolute inset-0 bg-neon-blue/20 blur-md group-hover:bg-neon-blue/40 transition-all duration-500"></div>
              <span className="text-xl font-bold text-primary dark:text-neon-blue relative z-10 font-mono">G</span>
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-light-text dark:text-dark-text block">GAS</span>
              <span className="text-[10px] text-light-textSec dark:text-neon-blue uppercase tracking-widest font-mono">Enterprise</span>
            </div>
          </div>
        </div>

        {/* User Profile Summary */}
        {user && (
          <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-500">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary to-secondary p-[1px]">
                <div className="w-full h-full rounded-full bg-white dark:bg-gray-900 flex items-center justify-center text-xs font-bold text-gray-800 dark:text-white">
                  {user.name.charAt(0)}
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-gray-900 dark:text-white truncate">{user.name}</p>
                <div className="flex items-center text-xs text-gray-500 dark:text-gray-300">
                  <span className="w-2 h-2 rounded-full bg-green-500 mr-1.5 animate-pulse"></span>
                  {user.role}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1 custom-scrollbar">
          {extendedMenu.map((item) => {
            const isActive = currentPage === item.path;
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.path === '/treasury' || item.path === '/compliance') {
                    navigate(item.path);
                  } else {
                    onNavigate(item.path);
                  }
                  if (window.innerWidth < 1024) setIsOpen(false);
                }}
                className={`
                  w-full flex items-center px-3 py-3 rounded-lg transition-all duration-300 group relative overflow-hidden
                  ${isActive 
                    ? 'bg-blue-200 dark:bg-neon-blue/10 text-blue-700 dark:text-neon-blue border-l-4 border-blue-600 dark:border-neon-blue' 
                    : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-white'}
                `}
              >
                <Icon name={item.icon} className={`w-5 h-5 mr-3 transition-colors ${isActive ? 'text-blue-700 dark:text-cyan-400' : 'group-hover:text-blue-600 dark:group-hover:text-cyan-400'}`} />
                {/* Use t() for label */}
                <span className="font-medium text-sm relative z-10">{t(`nav.${item.id}`)}</span>
                
                {/* Tech decoration on hover */}
                <div className="absolute right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <div className="w-1 h-1 bg-blue-600 dark:bg-cyan-400 rounded-full shadow-[0_0_5px_currentColor]"></div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Sentinel Mode Widget */}
        <SentinelStatus />

        {/* Settings / Theme Toggle Area */}
        <div className="p-4 border-t border-light-border dark:border-dark-border space-y-3 bg-light-card dark:bg-dark-bg">
          <div className="flex items-center justify-between gap-2">
             <div className="flex-1 flex items-center justify-between px-3 py-2 bg-light-bg dark:bg-dark-surface rounded-lg border border-transparent dark:border-dark-border">
                <button
                  onClick={() => changeTheme(effectiveTheme === 'dark' ? 'light' : 'dark')}
                  className="p-1.5 rounded-md hover:bg-gray-200 dark:hover:bg-white/10 transition-colors text-gray-500 dark:text-gray-400"
                  title="Toggle Theme"
                >
                  <Icon name={effectiveTheme === 'dark' ? 'sunny' : 'moon'} className="w-4 h-4" />
                </button>
                <div className="w-px h-4 bg-gray-300 dark:bg-dark-border mx-1"></div>
                <button 
                  onClick={onOpenHelp}
                  className="text-xs font-mono font-medium text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-cyan-400 transition-colors flex items-center"
                >
                  SYS.HELP
                </button>
             </div>
          </div>
          
          <button
            onClick={logout}
            className="w-full flex items-center justify-center px-3 py-2 text-red-600 dark:text-neon-red hover:bg-red-50 dark:hover:bg-red-900/10 rounded-lg transition-colors text-sm font-medium border border-transparent dark:hover:border-red-900/50"
          >
            <Icon name="close" className="w-4 h-4 mr-2" />
            {t('auth.logout')}
          </button>

          <div className="text-[10px] text-center text-light-textSec dark:text-dark-textSec/50 font-mono tracking-widest">
            GAS v2.0 // SENTINEL
          </div>
        </div>
      </aside>
    </>
  );
};