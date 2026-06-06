import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Sparkles, Send, ChevronDown, Loader2 } from 'lucide-react';
import { Button } from '../primitives/Button';
import { Skeleton } from '../primitives/Skeleton';
import { EmptyState } from '../EmptyState';
import { cn } from '../primitives/utils';
import { askFinancialAssistant, type FinancialContext } from '../../services/ai';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { useHotkeys } from '../../hooks/useHotkeys';

interface SuggestionAction {
  label: string;
  intent: 'primary' | 'secondary' | 'dismiss';
  onSelect: () => void;
}

interface Suggestion {
  id: string;
  title: string;
  body: string;
  confidence?: number;
  severity?: 'low' | 'med' | 'high';
  evidence?: unknown;
  actions: SuggestionAction[];
}

interface CoPilotRailProps {
  onClose: () => void;
}

const SEVERITY_CHIP: Record<string, string> = {
  low: 'text-[var(--mint)] bg-[var(--mint-soft)]',
  med: 'text-[var(--amber)] bg-[var(--amber-soft)]',
  high: 'text-[var(--coral)] bg-[var(--coral-soft)]',
};

function parseSuggestions(text: string): Suggestion[] {
  if (!text) return [];

  // Try to split the response into suggestion blocks by double newlines
  const blocks = text
    .split(/\n{2,}/)
    .map(b => b.trim())
    .filter(Boolean);

  if (blocks.length === 0) return [];

  return blocks.map((block, idx) => {
    const lines = block.split('\n').filter(Boolean);
    const title = lines[0]?.replace(/^[*#-]+\s*/, '').trim() || 'Suggestion';
    const body = lines.slice(1).join(' ').trim() || block;

    return {
      id: `ai-${Date.now()}-${idx}`,
      title,
      body,
      confidence: Math.max(0.5, 1 - idx * 0.15),
      severity: 'low' as const,
      actions: [
        {
          label: 'Подробнее',
          intent: 'primary' as const,
          onSelect: () => {},
        },
        {
          label: 'Отклонить',
          intent: 'dismiss' as const,
          onSelect: () => {},
        },
      ],
    };
  });
}

export function CoPilotRail({ onClose }: CoPilotRailProps) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const { accounts, transactions } = useAccounting();
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const aiRequestIdRef = useRef(0);

  useHotkeys([
    {
      key: 'j',
      systemKey: true,
      action: onClose,
      preventDefault: true,
    },
  ]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const getContext = (): FinancialContext => {
    const totalAssets = accounts.filter(a => a.type === 'ASSET').reduce((sum, a) => sum + a.balance, 0);
    const totalLiabilities = accounts.filter(a => a.type === 'LIABILITY').reduce((sum, a) => sum + a.balance, 0);
    const totalRevenue = accounts.filter(a => a.type === 'REVENUE').reduce((sum, a) => sum + a.balance, 0);
    const totalExpenses = accounts.filter(a => a.type === 'EXPENSE').reduce((sum, a) => sum + a.balance, 0);
    const recent = [...transactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5)
      .map(tx => `${tx.date}: ${tx.description} (${tx.amount})`);
    return { totalAssets, totalLiabilities, totalRevenue, totalExpenses, recentTransactions: recent, accounts };
  };

  const handleAsk = async () => {
    const trimmed = query.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    const requestId = ++aiRequestIdRef.current;

    try {
      const response = await askFinancialAssistant(trimmed, getContext());
      if (aiRequestIdRef.current !== requestId) return;

      const text = response.text?.trim();
      if (!text) {
        setSuggestions([]);
        return;
      }

      const parsed = parseSuggestions(text);
      setSuggestions(parsed);
    } catch {
      if (aiRequestIdRef.current === requestId) {
        setSuggestions([]);
      }
    } finally {
      if (aiRequestIdRef.current === requestId) {
        setLoading(false);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAsk();
    }
  };

  const dismissSuggestion = (id: string) => {
    setSuggestions(prev => prev.filter(s => s.id !== id));
  };

  return (
    <AnimatePresence>
      <motion.aside
        initial={{ x: 24, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 24, opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
        className={cn(
          'flex h-full w-[360px] shrink-0 flex-col',
          'border-l border-[var(--border-hair)]',
          'bg-[var(--bg-surface)]'
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-hair)] px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--plum)]">
              <Sparkles className="h-3.5 w-3.5 text-white" />
            </div>
            <span className="text-sm font-semibold text-[var(--text-1)]">AI Co-pilot</span>
          </div>
          <Button variant="ghost" size="xs" icon={<X className="h-4 w-4" />} onClick={onClose} aria-label="Close Co-pilot" />
        </div>

        {/* Ask bar */}
        <div className="border-b border-[var(--border-hair)] px-3 py-2">
          <div className="flex items-center gap-2 rounded-xl bg-[var(--bg-sunken)] px-3 py-1">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Спросить о финансах…"
              className="h-9 flex-1 bg-transparent text-sm text-[var(--text-1)] outline-none placeholder:text-[var(--text-3)]"
            />
            <Button
              variant="ghost"
              size="xs"
              icon={loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              onClick={handleAsk}
              disabled={!query.trim() || loading}
              aria-label="Ask"
            />
          </div>
        </div>

        {/* Suggestions */}
        <div className="flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-28 w-full rounded-xl" />
            </div>
          ) : suggestions.length > 0 ? (
            <div className="space-y-3">
              {suggestions.map((suggestion, idx) => (
                <motion.div
                  key={suggestion.id}
                  initial={{ opacity: 0, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, filter: 'blur(0px)' }}
                  transition={{ duration: 0.32, delay: idx * 0.08, ease: [0.4, 0, 0.2, 1] }}
                  className="relative rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-3 shadow-sm"
                >
                  {/* Plum gradient accent */}
                  <div className="absolute inset-x-0 top-0 h-0.5 rounded-t-xl bg-gradient-to-r from-[var(--plum)] via-[var(--plum-soft)] to-transparent" />

                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <h4 className="text-sm font-semibold text-[var(--text-1)]">{suggestion.title}</h4>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-2)] line-clamp-3">
                        {suggestion.body}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {suggestion.confidence !== undefined ? (
                      <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold', SEVERITY_CHIP[suggestion.severity || 'low'])}>
                        {Math.round(suggestion.confidence * 100)}%
                      </span>
                    ) : null}

                    {suggestion.actions.map((action, aIdx) => (
                      <Button
                        key={aIdx}
                        variant={action.intent === 'primary' ? 'ai' : action.intent === 'secondary' ? 'secondary' : 'ghost'}
                        size="xs"
                        onClick={() => {
                          action.onSelect();
                          if (action.intent === 'dismiss') dismissSuggestion(suggestion.id);
                        }}
                      >
                        {action.label}
                      </Button>
                    ))}
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="AI Co-pilot"
              subtitle="Задайте вопрос о финансах, чтобы получить структурированные предложения и действия."
              icon={<Sparkles className="h-5 w-5" />}
              skeletonPreview={false}
              actions={[]}
              className="shadow-none border-transparent"
            />
          )}
        </div>

        {/* Footer hint */}
        <div className="border-t border-[var(--border-hair)] px-4 py-2 text-[10px] text-[var(--text-3)]">
          <kbd className="rounded bg-[var(--bg-sunken)] px-1.5 py-0.5 font-mono text-[11px]">⌘J</kbd> закрыть панель
        </div>
      </motion.aside>
    </AnimatePresence>
  );
}
