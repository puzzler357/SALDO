import React, { useState, useEffect } from 'react';
import { Icon } from './Icons';
import { smoothScrollToTop } from '../utils/animations';

/**
 * Scroll to Top Button
 * 
 * Appears when user scrolls down and smoothly scrolls back to top when clicked
 */
export const ScrollToTop: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const toggleVisibility = () => {
      // Show button after scrolling down 300px
      if (window.pageYOffset > 300) {
        setIsVisible(true);
      } else {
        setIsVisible(false);
      }
    };

    window.addEventListener('scroll', toggleVisibility);

    return () => {
      window.removeEventListener('scroll', toggleVisibility);
    };
  }, []);

  if (!isVisible) return null;

  return (
    <button
      onClick={smoothScrollToTop}
      className="fixed bottom-6 right-6 z-50 w-12 h-12 bg-primary text-white rounded-full shadow-lg hover:bg-[color:var(--iris)]/85 hover:shadow-xl transition-all duration-200 hover:scale-110 flex items-center justify-center group animate-in slide-in-from-bottom-4 fade-in no-print"
      aria-label="Scroll to top"
    >
      <Icon name="chevronUp" className="w-6 h-6 group-hover:-translate-y-0.5 transition-transform" />
    </button>
  );
};

/**
 * Page Progress Bar
 * 
 * Shows reading progress at the top of the page
 */
export const PageProgressBar: React.FC = () => {
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    const updateProgress = () => {
      const scrollTop = window.pageYOffset;
      const docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      const progress = (scrollTop / docHeight) * 100;
      setScrollProgress(progress);
    };

    window.addEventListener('scroll', updateProgress);
    updateProgress(); // Initial calculation

    return () => {
      window.removeEventListener('scroll', updateProgress);
    };
  }, []);

  return (
    <div className="fixed top-0 left-0 right-0 h-1 bg-light-border dark:bg-dark-border z-50 no-print">
      <div
        className="h-full bg-gradient-to-r from-primary to-[color:var(--iris)] transition-all duration-150 ease-out"
        style={{ width: `${scrollProgress}%` }}
      />
    </div>
  );
};

/**
 * Floating Action Button
 */
export const FloatingActionButton: React.FC<{
  onClick: () => void;
  icon?: string;
  label?: string;
  position?: 'bottom-right' | 'bottom-left';
}> = ({ onClick, icon = 'plus', label, position = 'bottom-right' }) => {
  const positionClasses = {
    'bottom-right': 'bottom-6 right-6',
    'bottom-left': 'bottom-6 left-6',
  };

  return (
    <button
      onClick={onClick}
      className={`fixed ${positionClasses[position]} z-40 group no-print`}
      aria-label={label || 'Action'}
    >
      <div className="relative">
        {/* Label tooltip */}
        {label && (
          <div className="absolute bottom-full mb-2 right-0 px-3 py-2 bg-dark-card dark:bg-dark-hover text-white text-sm rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
            {label}
            <div className="absolute top-full right-4 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-dark-card dark:border-t-dark-hover" />
          </div>
        )}

        {/* Button */}
        <div className="w-14 h-14 bg-primary text-white rounded-full shadow-lg hover:shadow-xl hover:scale-110 active:scale-95 transition-all duration-200 flex items-center justify-center">
          <Icon name={icon} className="w-6 h-6" />
        </div>

        {/* Ripple effect */}
        <div className="absolute inset-0 rounded-full bg-primary opacity-30 animate-ping" />
      </div>
    </button>
  );
};

/**
 * Breadcrumbs Component
 */
export const Breadcrumbs: React.FC<{
  items: Array<{ label: string; href?: string; onClick?: () => void }>;
}> = ({ items }) => {
  return (
    <nav className="flex items-center space-x-2 text-sm text-light-textSec dark:text-dark-textSec mb-4">
      {items.map((item, index) => (
        <React.Fragment key={index}>
          {index > 0 && (
            <Icon name="chevronRight" className="w-4 h-4 text-light-textSec dark:text-dark-textSec" />
          )}
          
          {index === items.length - 1 ? (
            <span className="font-medium text-light-text dark:text-dark-text">
              {item.label}
            </span>
          ) : (
            <button
              onClick={item.onClick}
              className="hover:text-primary transition-colors"
            >
              {item.label}
            </button>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
};

/**
 * Tooltip Component
 */
export const Tooltip: React.FC<{
  content: string;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
}> = ({ content, children, position = 'top' }) => {
  const positionClasses = {
    top: 'bottom-full mb-2 left-1/2 -translate-x-1/2',
    bottom: 'top-full mt-2 left-1/2 -translate-x-1/2',
    left: 'right-full mr-2 top-1/2 -translate-y-1/2',
    right: 'left-full ml-2 top-1/2 -translate-y-1/2',
  };

  const arrowClasses = {
    top: 'top-full left-1/2 -translate-x-1/2 border-l-4 border-r-4 border-t-4 border-transparent border-t-dark-card dark:border-t-dark-hover',
    bottom: 'bottom-full left-1/2 -translate-x-1/2 border-l-4 border-r-4 border-b-4 border-transparent border-b-dark-card dark:border-b-dark-hover',
    left: 'left-full top-1/2 -translate-y-1/2 border-t-4 border-b-4 border-l-4 border-transparent border-l-dark-card dark:border-l-dark-hover',
    right: 'right-full top-1/2 -translate-y-1/2 border-t-4 border-b-4 border-r-4 border-transparent border-r-dark-card dark:border-r-dark-hover',
  };

  return (
    <div className="relative group inline-block">
      {children}
      <div className={`absolute ${positionClasses[position]} px-3 py-2 bg-dark-card dark:bg-dark-hover text-white text-xs rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50`}>
        {content}
        <div className={`absolute ${arrowClasses[position]} w-0 h-0`} />
      </div>
    </div>
  );
};

/**
 * Badge Component
 */
export const Badge: React.FC<{
  children: React.ReactNode;
  variant?: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'gray';
  size?: 'sm' | 'md' | 'lg';
  dot?: boolean;
}> = ({ children, variant = 'primary', size = 'md', dot = false }) => {
  const variantClasses = {
    primary: 'bg-[color:var(--iris)]/15 text-[var(--iris)] dark:bg-[color:var(--iris)]/30 dark:text-[var(--iris)]',
    success: 'bg-[color:var(--mint)]/15 text-[var(--mint)] dark:bg-[color:var(--mint)]/30 dark:text-[var(--mint)]',
    warning: 'bg-[color:var(--amber)]/15 text-[var(--amber)] dark:bg-[color:var(--amber)]/30 dark:text-[var(--amber)]',
    danger: 'bg-[color:var(--coral)]/15 text-[var(--coral)] dark:bg-[color:var(--coral)]/30 dark:text-[var(--coral)]',
    info: 'bg-[color:var(--iris)]/15 text-[var(--iris)] dark:bg-[color:var(--iris)]/30 dark:text-[var(--iris)]',
    gray: 'bg-light-hover text-light-text dark:bg-dark-hover dark:text-dark-textSec',
  };

  const sizeClasses = {
    sm: 'px-2 py-0.5 text-xs',
    md: 'px-2.5 py-0.5 text-sm',
    lg: 'px-3 py-1 text-base',
  };

  const dotColors = {
    primary: 'bg-[color:var(--iris)]',
    success: 'bg-[color:var(--mint)]',
    warning: 'bg-[color:var(--amber)]',
    danger: 'bg-[color:var(--coral)]',
    info: 'bg-[color:var(--iris)]',
    gray: 'bg-light-textSec dark:bg-dark-textSec',
  };

  return (
    <span className={`inline-flex items-center gap-1.5 font-medium rounded-full ${variantClasses[variant]} ${sizeClasses[size]}`}>
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${dotColors[variant]}`} />}
      {children}
    </span>
  );
};

/**
 * Divider Component
 */
export const Divider: React.FC<{
  text?: string;
  className?: string;
}> = ({ text, className = '' }) => {
  if (text) {
    return (
      <div className={`relative flex items-center ${className}`}>
        <div className="flex-grow border-t border-light-border dark:border-dark-border" />
        <span className="flex-shrink mx-4 text-sm text-light-textSec dark:text-dark-textSec">
          {text}
        </span>
        <div className="flex-grow border-t border-light-border dark:border-dark-border" />
      </div>
    );
  }

  return <div className={`border-t border-light-border dark:border-dark-border ${className}`} />;
};
