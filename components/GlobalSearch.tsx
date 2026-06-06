import React, { useState, useEffect, useRef } from 'react';
import { Icon } from './Icons';
import { globalSearch, SearchResult, SearchResultType, getSearchHistory, saveSearchHistory, clearSearchHistory } from '../utils/search';
import { useAccounting } from '../context/AccountingContext';
import { useHotkeys } from '../hooks/useHotkeys';
import { useNavigate } from 'react-router-dom';
import { KbdHint } from './KbdHint';
import { Input } from './Input';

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
      systemKey: true,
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
      className="fixed inset-0 z-[100] flex items-start justify-center bg-[rgba(11,11,15,0.52)] p-4 pt-20 backdrop-blur-md"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="flex max-h-[70vh] w-full max-w-3xl flex-col overflow-hidden rounded-[20px] border border-[var(--border-hair)] bg-[var(--bg-elev)] shadow-glass ring-1 ring-white/10 backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="border-b border-[var(--border-hair)] p-4">
          <Input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search accounts, transactions, inventory, contacts..."
            variant="toolbar"
            leadingIcon="search"
            trailingContent={<KbdHint value="Esc" className="hidden sm:inline-flex bg-[var(--bg-surface)]" />}
            inputClassName="text-lg"
          />

          {/* Type Filters */}
          <div className="flex flex-wrap gap-2 mt-3">
            {(['account', 'transaction', 'inventory', 'contact'] as SearchResultType[]).map((type) => (
              <button
                key={type}
                onClick={() => toggleType(type)}
                className={`rounded-pill px-3 py-1 text-xs font-medium transition-colors ${
                  selectedTypes.includes(type)
                    ? 'bg-[var(--iris)] text-white'
                    : 'bg-[var(--bg-sunken)] text-[var(--text-2)] hover:bg-[var(--iris-soft)] hover:text-[var(--text-1)]'
                }`}
              >
                {getTypeLabel(type)}
              </button>
            ))}
            {selectedTypes.length > 0 && (
              <button
                onClick={() => setSelectedTypes([])}
                className="px-3 py-1 text-xs font-medium text-[var(--coral)] hover:underline"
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
                <h3 className="text-sm font-semibold text-[var(--text-1)]">
                  Recent Searches
                </h3>
                <button
                  onClick={() => clearSearchHistory()}
                  className="text-xs text-[var(--text-2)] hover:text-[var(--coral)]"
                >
                  Clear
                </button>
              </div>
              <div className="space-y-1">
                {history.slice(0, 5).map((item, index) => (
                  <button
                    key={index}
                    onClick={() => setQuery(item.query)}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-[var(--text-1)] transition-colors hover:bg-[var(--bg-sunken)]"
                  >
                    <Icon name="clock" className="w-4 h-4 text-[var(--text-3)]" />
                    <span className="flex-1">{item.query}</span>
                    {item.type && (
                      <span className="text-xs text-[var(--text-3)]">{getTypeLabel(item.type)}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!showHistory && results.length === 0 && query.trim().length > 0 && (
            <div className="p-12 text-center">
              <Icon name="search" className="mx-auto mb-4 h-12 w-12 text-[var(--text-3)]" />
              <p className="text-[var(--text-2)]">No results found</p>
              <p className="mt-1 text-sm text-[var(--text-3)]">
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
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                    index === selectedIndex ? 'bg-[var(--iris-soft)]' : 'hover:bg-[var(--bg-sunken)]'
                  }`}
                >
                  <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg ${index === selectedIndex ? 'bg-[var(--iris)] text-white shadow-sm' : 'bg-[var(--bg-sunken)] text-[var(--iris)]'}`}>
                    <Icon name={getTypeIcon(result.type)} className="w-5 h-5" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="truncate font-medium text-[var(--text-1)]">
                        {result.title}
                      </h4>
                      <span className="flex-shrink-0 rounded-pill bg-[var(--bg-sunken)] px-2 py-0.5 text-xs font-medium text-[var(--text-2)]">
                        {getTypeLabel(result.type)}
                      </span>
                    </div>

                    {result.subtitle && (
                      <p className="truncate text-sm text-[var(--text-2)]">
                        {result.subtitle}
                      </p>
                    )}

                    {result.description && (
                      <p className="mt-1 truncate text-xs text-[var(--text-3)]">
                        {result.description}
                      </p>
                    )}
                  </div>

                  <Icon name="chevronRight" className={`w-5 h-5 flex-shrink-0 ${index === selectedIndex ? 'text-[var(--iris)] opacity-70' : 'text-[var(--text-3)] opacity-0'}`} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[var(--border-hair)] bg-[var(--bg-sunken)]/60 p-3">
          <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1">
                <KbdHint value="↑↓" className="bg-[var(--bg-surface)]" />
                <span>Navigate</span>
              </div>
              <div className="flex items-center gap-1">
                <KbdHint value="↵" className="bg-[var(--bg-surface)]" />
                <span>Select</span>
              </div>
            </div>
            <div className="text-[var(--text-1)]">
              {results.length} result{results.length !== 1 ? 's' : ''}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
