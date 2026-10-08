/**
 * Global Search Utilities
 * 
 * Provides unified search functionality across all data types in the application.
 */

import {
  Account,
  Transaction,
  Employee,
  InventoryItem,
  Asset,
  Invoice,
  Contact,
  Project,
} from '../types';

export type SearchableEntity =
  | Account
  | Transaction
  | Employee
  | InventoryItem
  | Asset
  | Invoice
  | Contact
  | Project;

export interface SearchResult {
  id: string;
  type: SearchResultType;
  title: string;
  subtitle?: string;
  description?: string;
  metadata?: Record<string, any>;
  matchedFields: string[];
  relevanceScore: number;
}

export type SearchResultType =
  | 'account'
  | 'transaction'
  | 'employee'
  | 'inventory'
  | 'asset'
  | 'invoice'
  | 'contact'
  | 'project';

export interface SearchOptions {
  query: string;
  types?: SearchResultType[];
  limit?: number;
  fuzzy?: boolean;
  caseSensitive?: boolean;
}

export interface SearchFilter {
  field: string;
  operator: 'equals' | 'contains' | 'startsWith' | 'endsWith' | 'gt' | 'lt' | 'gte' | 'lte' | 'between' | 'in';
  value: any;
  logic?: 'AND' | 'OR';
}

/**
 * Normalize string for searching
 */
function normalizeString(str: string, caseSensitive: boolean = false): string {
  const normalized = String(str);
  return caseSensitive ? normalized : normalized.toLowerCase();
}

/**
 * Calculate Levenshtein distance for fuzzy matching
 */
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1, // insertion
          matrix[i - 1][j] + 1 // deletion
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Check if query matches text with fuzzy matching
 */
function fuzzyMatch(query: string, text: string, threshold: number = 2): boolean {
  const distance = levenshteinDistance(query, text);
  return distance <= threshold;
}

/**
 * Calculate relevance score based on match quality
 */
function calculateRelevance(query: string, text: string, fieldWeight: number = 1): number {
  const normalizedQuery = query.toLowerCase();
  const normalizedText = text.toLowerCase();

  // Exact match
  if (normalizedText === normalizedQuery) return 100 * fieldWeight;

  // Starts with query
  if (normalizedText.startsWith(normalizedQuery)) return 80 * fieldWeight;

  // Contains query
  if (normalizedText.includes(normalizedQuery)) return 60 * fieldWeight;

  // Word boundary match
  const words = normalizedText.split(/\s+/);
  for (const word of words) {
    if (word === normalizedQuery) return 70 * fieldWeight;
    if (word.startsWith(normalizedQuery)) return 50 * fieldWeight;
  }

  // Fuzzy match
  if (fuzzyMatch(normalizedQuery, normalizedText)) return 30 * fieldWeight;

  return 0;
}

/**
 * Search accounts
 */
function searchAccounts(accounts: Account[], query: string, options: SearchOptions): SearchResult[] {
  const results: SearchResult[] = [];

  accounts.forEach((account) => {
    const matchedFields: string[] = [];
    let relevanceScore = 0;

    // Search in code
    const codeScore = calculateRelevance(query, account.code, 2);
    if (codeScore > 0) {
      matchedFields.push('code');
      relevanceScore += codeScore;
    }

    // Search in name
    const nameScore = calculateRelevance(query, account.name, 1.5);
    if (nameScore > 0) {
      matchedFields.push('name');
      relevanceScore += nameScore;
    }

    // Search in description
    if (account.description) {
      const descScore = calculateRelevance(query, account.description, 0.8);
      if (descScore > 0) {
        matchedFields.push('description');
        relevanceScore += descScore;
      }
    }

    // Search in type
    const typeScore = calculateRelevance(query, account.type, 1);
    if (typeScore > 0) {
      matchedFields.push('type');
      relevanceScore += typeScore;
    }

    if (matchedFields.length > 0) {
      results.push({
        id: account.id,
        type: 'account',
        title: `${account.code} - ${account.name}`,
        subtitle: account.type,
        description: account.description,
        metadata: { balance: account.balance },
        matchedFields,
        relevanceScore,
      });
    }
  });

  return results;
}

/**
 * Search transactions
 */
function searchTransactions(transactions: Transaction[], query: string, options: SearchOptions): SearchResult[] {
  const results: SearchResult[] = [];

  transactions.forEach((transaction) => {
    const matchedFields: string[] = [];
    let relevanceScore = 0;

    // Search in description
    const descScore = calculateRelevance(query, transaction.description, 1.5);
    if (descScore > 0) {
      matchedFields.push('description');
      relevanceScore += descScore;
    }

    // Search in reference
    if (transaction.reference) {
      const refScore = calculateRelevance(query, transaction.reference, 2);
      if (refScore > 0) {
        matchedFields.push('reference');
        relevanceScore += refScore;
      }
    }

    // Search in account names
    if (transaction.debitAccountName) {
      const debitScore = calculateRelevance(query, transaction.debitAccountName, 1);
      if (debitScore > 0) {
        matchedFields.push('debitAccount');
        relevanceScore += debitScore;
      }
    }

    if (transaction.creditAccountName) {
      const creditScore = calculateRelevance(query, transaction.creditAccountName, 1);
      if (creditScore > 0) {
        matchedFields.push('creditAccount');
        relevanceScore += creditScore;
      }
    }

    // Search in amount (exact match)
    const amountStr = transaction.amount.toString();
    if (amountStr.includes(query)) {
      matchedFields.push('amount');
      relevanceScore += 50;
    }

    if (matchedFields.length > 0) {
      results.push({
        id: transaction.id,
        type: 'transaction',
        title: transaction.description,
        subtitle: `${transaction.date} • ${transaction.amount} TMT`,
        description: `${transaction.debitAccountName} → ${transaction.creditAccountName}`,
        metadata: { amount: transaction.amount, date: transaction.date },
        matchedFields,
        relevanceScore,
      });
    }
  });

  return results;
}

/**
 * Search inventory items
 */
function searchInventory(items: InventoryItem[], query: string, options: SearchOptions): SearchResult[] {
  const results: SearchResult[] = [];

  items.forEach((item) => {
    const matchedFields: string[] = [];
    let relevanceScore = 0;

    // Search in name
    const nameScore = calculateRelevance(query, item.name, 2);
    if (nameScore > 0) {
      matchedFields.push('name');
      relevanceScore += nameScore;
    }

    // Search in SKU
    if (item.sku) {
      const skuScore = calculateRelevance(query, item.sku, 2.5);
      if (skuScore > 0) {
        matchedFields.push('sku');
        relevanceScore += skuScore;
      }
    }

    // Search in category
    if (item.category) {
      const catScore = calculateRelevance(query, item.category, 1);
      if (catScore > 0) {
        matchedFields.push('category');
        relevanceScore += catScore;
      }
    }

    if (matchedFields.length > 0) {
      results.push({
        id: item.id,
        type: 'inventory',
        title: item.name,
        subtitle: item.sku ? `SKU: ${item.sku}` : undefined,
        description: item.category,
        metadata: { quantity: item.quantity, unit: item.unit },
        matchedFields,
        relevanceScore,
      });
    }
  });

  return results;
}

/**
 * Search contacts
 */
function searchContacts(contacts: Contact[], query: string, options: SearchOptions): SearchResult[] {
  const results: SearchResult[] = [];

  contacts.forEach((contact) => {
    const matchedFields: string[] = [];
    let relevanceScore = 0;

    // Search in name
    const nameScore = calculateRelevance(query, contact.name, 2);
    if (nameScore > 0) {
      matchedFields.push('name');
      relevanceScore += nameScore;
    }

    // Search in email
    if (contact.email) {
      const emailScore = calculateRelevance(query, contact.email, 1.5);
      if (emailScore > 0) {
        matchedFields.push('email');
        relevanceScore += emailScore;
      }
    }

    // Search in phone
    if (contact.phone) {
      const phoneScore = calculateRelevance(query, contact.phone, 1.5);
      if (phoneScore > 0) {
        matchedFields.push('phone');
        relevanceScore += phoneScore;
      }
    }

    if (matchedFields.length > 0) {
      results.push({
        id: contact.id,
        type: 'contact',
        title: contact.name,
        subtitle: contact.type,
        description: contact.email || contact.phone,
        metadata: { type: contact.type },
        matchedFields,
        relevanceScore,
      });
    }
  });

  return results;
}

/**
 * Global search across all data types
 */
export function globalSearch(
  data: {
    accounts?: Account[];
    transactions?: Transaction[];
    employees?: Employee[];
    inventory?: InventoryItem[];
    assets?: Asset[];
    invoices?: Invoice[];
    contacts?: Contact[];
    projects?: Project[];
  },
  options: SearchOptions
): SearchResult[] {
  const { query, types, limit = 50, fuzzy = true, caseSensitive = false } = options;

  if (!query || query.trim().length === 0) {
    return [];
  }

  const normalizedQuery = normalizeString(query, caseSensitive);
  const results: SearchResult[] = [];

  // Search in enabled types
  const searchTypes = types || ['account', 'transaction', 'inventory', 'contact'];

  if (searchTypes.includes('account') && data.accounts) {
    results.push(...searchAccounts(data.accounts, normalizedQuery, options));
  }

  if (searchTypes.includes('transaction') && data.transactions) {
    results.push(...searchTransactions(data.transactions, normalizedQuery, options));
  }

  if (searchTypes.includes('inventory') && data.inventory) {
    results.push(...searchInventory(data.inventory, normalizedQuery, options));
  }

  if (searchTypes.includes('contact') && data.contacts) {
    results.push(...searchContacts(data.contacts, normalizedQuery, options));
  }

  // Sort by relevance score (descending)
  results.sort((a, b) => b.relevanceScore - a.relevanceScore);

  // Apply limit
  return results.slice(0, limit);
}

/**
 * Apply filters to search results
 */
export function applyFilters<T>(items: T[], filters: SearchFilter[]): T[] {
  if (filters.length === 0) return items;

  return items.filter((item) => {
    let matches = true;

    for (const filter of filters) {
      const value = (item as any)[filter.field];
      let fieldMatches = false;

      switch (filter.operator) {
        case 'equals':
          fieldMatches = value === filter.value;
          break;
        case 'contains':
          fieldMatches = String(value).toLowerCase().includes(String(filter.value).toLowerCase());
          break;
        case 'startsWith':
          fieldMatches = String(value).toLowerCase().startsWith(String(filter.value).toLowerCase());
          break;
        case 'endsWith':
          fieldMatches = String(value).toLowerCase().endsWith(String(filter.value).toLowerCase());
          break;
        case 'gt':
          fieldMatches = Number(value) > Number(filter.value);
          break;
        case 'lt':
          fieldMatches = Number(value) < Number(filter.value);
          break;
        case 'gte':
          fieldMatches = Number(value) >= Number(filter.value);
          break;
        case 'lte':
          fieldMatches = Number(value) <= Number(filter.value);
          break;
        case 'between':
          fieldMatches =
            Number(value) >= Number(filter.value[0]) && Number(value) <= Number(filter.value[1]);
          break;
        case 'in':
          fieldMatches = Array.isArray(filter.value) && filter.value.includes(value);
          break;
      }

      // Apply logic operator
      if (filter.logic === 'OR') {
        matches = matches || fieldMatches;
      } else {
        // Default to AND
        matches = matches && fieldMatches;
      }
    }

    return matches;
  });
}

/**
 * Save search to history
 */
export function saveSearchHistory(query: string, type?: SearchResultType): void {
  const history = getSearchHistory();
  
  const entry = {
    query,
    type,
    timestamp: new Date().toISOString(),
  };

  // Add to beginning, remove duplicates
  const filtered = history.filter((h) => h.query !== query || h.type !== type);
  filtered.unshift(entry);

  // Keep only last 20
  const updated = filtered.slice(0, 20);

  localStorage.setItem('saldo_search_history', JSON.stringify(updated));
}

/**
 * Get search history
 */
export function getSearchHistory(): Array<{ query: string; type?: SearchResultType; timestamp: string }> {
  try {
    const stored = localStorage.getItem('saldo_search_history');
    return stored ? JSON.parse(stored) : [];
  } catch (e) {
    return [];
  }
}

/**
 * Clear search history
 */
export function clearSearchHistory(): void {
  localStorage.removeItem('saldo_search_history');
}
