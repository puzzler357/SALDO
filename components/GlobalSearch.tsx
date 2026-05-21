import React, { useState, useEffect, useRef } from 'react';
import { Icon } from './Icons';
import { globalSearch, SearchResult, SearchResultType, getSearchHistory, saveSearchHistory, clearSearchHistory } from '../utils/search';
import { useAccounting } from '../context/AccountingContext';
import { useHotkeys } from '../hooks/useHotkeys';
import { useNavigate } from 'react-router-dom';

export const GlobalSearch: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedTypes, setSelectedTypes] = useState<SearchResultType[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  
  const inputRef = useRef<HTMLInputElement>(null);
  const { accounts, transactions, contacts } = useAccounting();
  const navigate = useNavigate();

  // Hotkey to open search (Ctrl+K or Cmd+K)
  useHotkeys([
    {
      key: 'k',
      ctrlKey: true,
      action: () => {
        setIsOpen(true);
        setShowHistory(true);
      },
    },
  ]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Reset state when closed
  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setResults([]);
      setSelectedIndex(0);
      setShowHistory(false);
    }
  }, [isOpen]);

  // Perform search
  useEffect(() => {
    if (query.trim().length === 0) {
      setResults([]);
      setShowHistory(true);
      return;
    }

    setShowHistory(false);

    const searchResults = globalSearch(
      {
        accounts,
        transactions,
        contacts,
      },
      {
        query,
        types: selectedTypes.length > 0 ? selectedTypes : undefined,
        limit: 20,
        fuzzy: true,
        caseSensitive: false,
      }
    );

    setResults(searchResults);
    setSelectedIndex(0);
  }, [query, selectedTypes, accounts, transactions, contacts]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selectedIndex]) {
        handleSelectResult(results[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  // Handle result selection
  const handleSelectResult = (result: SearchResult) => {
    saveSearchHistory(query, result.type);

    // Navigate based on type
    switch (result.type) {
      case 'account':
        navigate('/accounting');
        break;
      case 'transaction':
        navigate('/accounting');
        break;
      case 'inventory':
        navigate('/inventory');
        break;
      case 'contact':
        navigate('/contacts');
        break;
      case 'invoice':
        navigate('/invoices');
        break;
      case 'employee':
        navigate('/payroll');
        break;
      case 'asset':
        navigate('/assets');
        break;
      case 'project':
        navigate('/projects');
        break;
    }

    setIsOpen(false);
  };

  // Toggle type filter
  const toggleType = (type: SearchResultType) => {
    setSelectedTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  // Get icon for result type
  const getTypeIcon = (type: SearchResultType): string => {
    const icons: Record<SearchResultType, string> = {
      account: 'wallet',
      transaction: 'document-text',
      inventory: 'cube',
      contact: 'users',
      invoice: 'document',
      employee: 'user',
      asset: 'home',
      project: 'briefcase',
    };
    return icons[type] || 'search';
  };

  // Get type label
  const getTypeLabel = (type: SearchResultType): string => {
    const labels: Record<SearchResultType, string> = {
      account: 'Account',
      transaction: 'Transaction',
      inventory: 'Inventory',
      contact: 'Contact',
      invoice: 'Invoice',
      employee: 'Employee',
      asset: 'Asset',
      project: 'Project',
    };
    return labels[type] || type;
  };

  // Get search history
  const history = getSearchHistory();

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[100] flex items-start justify-center p-4 pt-20"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-3xl w-full max-h-[70vh] flex flex-col border border-gray-200 dark:border-gray-700"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-3">
            <Icon name="search" className="w-5 h-5 text-gray-400" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search accounts, transactions, inventory, contacts..."
              className="flex-1 bg-transparent border-none outline-none text-lg text-gray-900 dark:text-white placeholder-gray-400"
            />
            <kbd className="hidden sm:block px-2 py-1 text-xs font-mono bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 rounded">
              ESC
            </kbd>
          </div>

          {/* Type Filters */}
          <div className="flex flex-wrap gap-2 mt-3">
            {(['account', 'transaction', 'inventory', 'contact'] as SearchResultType[]).map((type) => (
              <button
                key={type}
                onClick={() => toggleType(type)}
                className={`px-3 py-1 text-xs font-medium rounded-full transition-colors ${
                  selectedTypes.includes(type)
                    ? 'bg-primary text-white'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600'
                }`}
              >
                {getTypeLabel(type)}
              </button>
            ))}
            {selectedTypes.length > 0 && (
              <button
                onClick={() => setSelectedTypes([])}
                className="px-3 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {/* Results or History */}
        <div className="flex-1 overflow-auto">
          {showHistory && history.length > 0 && (
            <div className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                  Recent Searches
                </h3>
                <button
                  onClick={() => clearSearchHistory()}
                  className="text-xs text-gray-500 hover:text-red-600 dark:hover:text-red-400"
                >
                  Clear
                </button>
              </div>
              <div className="space-y-1">
                {history.slice(0, 5).map((item, index) => (
                  <button
                    key={index}
                    onClick={() => setQuery(item.query)}
                    className="w-full px-3 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors flex items-center gap-2"
                  >
                    <Icon name="clock" className="w-4 h-4 text-gray-400" />
                    <span className="flex-1">{item.query}</span>
                    {item.type && (
                      <span className="text-xs text-gray-500">{getTypeLabel(item.type)}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!showHistory && results.length === 0 && query.trim().length > 0 && (
            <div className="p-12 text-center">
              <Icon name="search" className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
              <p className="text-gray-500 dark:text-gray-400">No results found</p>
              <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">
                Try different keywords or remove filters
              </p>
            </div>
          )}

          {!showHistory && results.length > 0 && (
            <div className="py-2">
              {results.map((result, index) => (
                <button
                  key={result.id}
                  onClick={() => handleSelectResult(result)}
                  className={`w-full px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors flex items-start gap-3 ${
                    index === selectedIndex ? 'bg-gray-50 dark:bg-gray-700/50' : ''
                  }`}
                >
                  <div className="flex-shrink-0 w-10 h-10 bg-gray-100 dark:bg-gray-700 rounded-lg flex items-center justify-center">
                    <Icon name={getTypeIcon(result.type)} className="w-5 h-5 text-primary" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="font-medium text-gray-900 dark:text-white truncate">
                        {result.title}
                      </h4>
                      <span className="flex-shrink-0 px-2 py-0.5 text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 rounded">
                        {getTypeLabel(result.type)}
                      </span>
                    </div>

                    {result.subtitle && (
                      <p className="text-sm text-gray-600 dark:text-gray-400 truncate">
                        {result.subtitle}
                      </p>
                    )}

                    {result.description && (
                      <p className="text-xs text-gray-500 dark:text-gray-500 mt-1 truncate">
                        {result.description}
                      </p>
                    )}
                  </div>

                  {index === selectedIndex && (
                    <Icon name="chevronRight" className="w-5 h-5 text-gray-400 flex-shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded">
                  ↑↓
                </kbd>
                <span>Navigate</span>
              </div>
              <div className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded">
                  ↵
                </kbd>
                <span>Select</span>
              </div>
            </div>
            <div>
              {results.length} result{results.length !== 1 ? 's' : ''}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
