import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Command as CommandPrimitive } from 'cmdk';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from './Icons';
import { useTheme } from '../hooks/useTheme';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useAccounting } from '../context/AccountingContext';
import { askFinancialAssistant, type FinancialContext } from '../services/ai';
import { useHotkeys } from '../hooks/useHotkeys';
import { KbdHint } from './KbdHint';
import { Button } from './Button';

interface CommandOption {
  id: string;
  label: string;
  section: 'ai' | 'recent' | 'pages' | 'system';
  icon: string;
  keywords?: string[];
  path?: string;
  action: (mode: 'default' | 'sheet' | 'tab') => void;
}

interface CommandPaletteProps {
  onOpenHelp: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ onOpenHelp }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [aiSuggestions, setAiSuggestions] = useState<CommandOption[]>([]);
  const [aiLoading, setAiLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const { changeTheme, effectiveTheme } = useTheme();
  const { t, setLanguage, language } = useLanguage();
  const { logout } = useAuth();
  const { accounts, transactions } = useAccounting();

  const paletteRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const aiRequestIdRef = useRef(0);

  const systemKeyLabel = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';
  const supportsVoice =
    typeof window !== 'undefined' &&
    (Boolean((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition) ||
      Boolean((window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition));

  const openPath = (path: string, mode: 'default' | 'sheet' | 'tab') => {
    if (mode === 'tab') {
      window.open(path, '_blank', 'noopener,noreferrer');
      return;
    }

    if (mode === 'sheet') {
      navigate(path, { state: { openInSheet: true, backgroundPath: location.pathname } });
      return;
    }

    navigate(path);
  };

  const getFinancialContext = (): FinancialContext => {
    const totalAssets = accounts.filter(a => a.type === 'ASSET').reduce((sum, a) => sum + a.balance, 0);
    const totalLiabilities = accounts.filter(a => a.type === 'LIABILITY').reduce((sum, a) => sum + a.balance, 0);
    const totalRevenue = accounts.filter(a => a.type === 'REVENUE').reduce((sum, a) => sum + a.balance, 0);
    const totalExpenses = accounts.filter(a => a.type === 'EXPENSE').reduce((sum, a) => sum + a.balance, 0);
    const recent = [...transactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5)
      .map(tx => `${tx.date}: ${tx.description} (${tx.amount})`);

    return {
      totalAssets,
      totalLiabilities,
      totalRevenue,
      totalExpenses,
      recentTransactions: recent,
      accounts,
    };
  };

  const persistRecent = (id: string) => {
    setRecentIds(prev => {
      const next = [id, ...prev.filter(item => item !== id)].slice(0, 8);
      localStorage.setItem('saldo.command.recent', JSON.stringify(next));
      return next;
    });
  };

  useHotkeys([
    {
      key: 'k',
      systemKey: true,
      action: () => setIsOpen(prev => !prev),
      preventDefault: true,
    },
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    const handleOpenEvent = () => {
      setIsOpen(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('saldo:open-command-palette', handleOpenEvent);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('saldo:open-command-palette', handleOpenEvent);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    try {
      const raw = localStorage.getItem('saldo.command.recent');
      const parsed = raw ? (JSON.parse(raw) as string[]) : [];
      setRecentIds(Array.isArray(parsed) ? parsed : []);
    } catch {
      setRecentIds([]);
    }
  }, [isOpen]);

  const pageCommands = useMemo<CommandOption[]>(
    () => [
      { id: 'nav-dash', label: t('nav.dashboard'), section: 'pages', icon: 'grid', path: '/', action: mode => openPath('/', mode), keywords: ['dashboard', 'главная'] },
      { id: 'nav-invoices', label: t('nav.invoices'), section: 'pages', icon: 'clipboard', path: '/invoices', action: mode => openPath('/invoices', mode) },
      { id: 'nav-acc', label: t('nav.accounting'), section: 'pages', icon: 'calculator', path: '/accounting', action: mode => openPath('/accounting', mode) },
      { id: 'nav-pay', label: t('nav.payroll'), section: 'pages', icon: 'people', path: '/payroll', action: mode => openPath('/payroll', mode) },
      { id: 'nav-inv', label: t('nav.inventory'), section: 'pages', icon: 'cube', path: '/inventory', action: mode => openPath('/inventory', mode) },
      { id: 'nav-ast', label: t('nav.assets'), section: 'pages', icon: 'building', path: '/assets', action: mode => openPath('/assets', mode) },
      { id: 'nav-rep', label: t('nav.reports'), section: 'pages', icon: 'document-text', path: '/reports', action: mode => openPath('/reports', mode) },
      { id: 'nav-plan', label: t('nav.planning'), section: 'pages', icon: 'target', path: '/planning', action: mode => openPath('/planning', mode) },
      { id: 'nav-set', label: t('nav.settings'), section: 'pages', icon: 'settings', path: '/settings', action: mode => openPath('/settings', mode) },
    ],
    [t]
  );

  const systemCommands = useMemo<CommandOption[]>(
    () => [
      { id: 'act-help', label: t('cmd.act.help'), section: 'system', icon: 'grid', action: () => onOpenHelp() },
      {
        id: 'act-theme',
        label: effectiveTheme === 'dark' ? t('common.light') : t('common.dark'),
        section: 'system',
        icon: effectiveTheme === 'dark' ? 'sunny' : 'moon',
        action: () => changeTheme(effectiveTheme === 'dark' ? 'light' : 'dark'),
      },
      { id: 'act-lang-ru', label: 'Language: Русский', section: 'system', icon: language === 'ru' ? 'checkmark' : 'settings', action: () => setLanguage('ru' as never) },
      { id: 'act-lang-en', label: 'Language: English', section: 'system', icon: language === 'en' ? 'checkmark' : 'settings', action: () => setLanguage('en' as never) },
      { id: 'act-lang-tk', label: 'Language: Türkmen', section: 'system', icon: language === 'tk' ? 'checkmark' : 'settings', action: () => setLanguage('tk' as never) },
      { id: 'act-logout', label: t('auth.logout'), section: 'system', icon: 'close', action: () => logout() },
    ],
    [changeTheme, effectiveTheme, language, logout, onOpenHelp, setLanguage, t]
  );

  const allCommands = useMemo(() => [...aiSuggestions, ...pageCommands, ...systemCommands], [aiSuggestions, pageCommands, systemCommands]);

  const commandById = useMemo(() => {
    const map = new Map<string, CommandOption>();
    allCommands.forEach(cmd => map.set(cmd.id, cmd));
    return map;
  }, [allCommands]);

  const recentCommands = useMemo(
    () => recentIds.map(id => commandById.get(id)).filter((cmd): cmd is CommandOption => Boolean(cmd) && cmd.section !== 'ai'),
    [commandById, recentIds]
  );

  const executeCommand = (cmd: CommandOption, mode: 'default' | 'sheet' | 'tab' = 'default') => {
    cmd.action(mode);
    if (cmd.section !== 'ai') {
      persistRecent(cmd.id);
    }
    setIsOpen(false);
  };

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setAiSuggestions([]);
      setAiLoading(false);
      aiRequestIdRef.current += 1;
      return;
    }

    const requestId = aiRequestIdRef.current + 1;
    aiRequestIdRef.current = requestId;
    setAiLoading(true);

    const timeout = window.setTimeout(async () => {
      try {
        const response = await askFinancialAssistant(trimmed, getFinancialContext());
        if (aiRequestIdRef.current !== requestId) {
          return;
        }

        const text = response.text?.trim();
        if (!text) {
          setAiSuggestions([]);
          return;
        }

        const lines = text
          .split('\n')
          .map(line => line.replace(/^[-*\d.)\s]+/, '').trim())
          .filter(Boolean)
          .slice(0, 3);

        const next = (lines.length ? lines : [text.slice(0, 140)]).map((line, idx) => ({
          id: `ai-${requestId}-${idx}`,
          label: line,
          section: 'ai' as const,
          icon: 'sparkles',
          keywords: ['ai', 'assistant', 'gemini'],
          action: () => {
            setQuery(line);
          },
        }));

        setAiSuggestions(next);
      } catch {
        if (aiRequestIdRef.current === requestId) {
          setAiSuggestions([]);
        }
      } finally {
        if (aiRequestIdRef.current === requestId) {
          setAiLoading(false);
        }
      }
    }, 120);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [accounts, isOpen, query, transactions]);

  const handleCommandKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || (!event.shiftKey && !event.metaKey && !event.ctrlKey)) {
      return;
    }

    const selectedNode = paletteRef.current?.querySelector<HTMLElement>('[cmdk-item][data-selected="true"]');
    const selectedId = selectedNode?.dataset.commandId;

    if (!selectedId) {
      return;
    }

    const selectedCommand = commandById.get(selectedId);
    if (!selectedCommand) {
      return;
    }

    event.preventDefault();
    const mode: 'sheet' | 'tab' = event.shiftKey ? 'tab' : 'sheet';
    executeCommand(selectedCommand, mode);
  };

  const startVoiceInput = () => {
    if (!supportsVoice) {
      return;
    }

    type RecognitionCtor = new () => {
      lang: string;
      maxAlternatives: number;
      interimResults: boolean;
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      start: () => void;
    };

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: RecognitionCtor }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition;

    if (!SpeechCtor) {
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang = language === 'en' ? 'en-US' : language === 'tk' ? 'tk-TM' : 'ru-RU';
    recognition.maxAlternatives = 1;
    recognition.interimResults = false;
    recognition.onresult = event => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuery(transcript);
      }
    };
    recognition.start();
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[15vh]">
      <div className="absolute inset-0 bg-[rgba(11,11,15,0.52)] backdrop-blur-md transition-opacity" onClick={() => setIsOpen(false)} />

      <div className="relative flex max-h-[60vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[20px] border border-[var(--border-hair)] bg-[var(--bg-elev)] shadow-glass ring-1 ring-white/10 backdrop-blur-xl supports-[backdrop-filter]:bg-[var(--bg-elev)] animate-fade-in-down">
        <CommandPrimitive
          ref={paletteRef}
          value={query}
          onValueChange={setQuery}
          onKeyDown={handleCommandKeyDown}
          className="flex max-h-[60vh] w-full flex-col"
          loop
        >
          <div className="border-b border-[var(--border-hair)] px-4 py-3">
            <div className="flex items-center gap-3 rounded-xl bg-[var(--bg-surface)] px-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-sunken)] text-[var(--text-2)]">
                <Icon name="search" className="h-5 w-5" />
              </div>
              <CommandPrimitive.Input
                ref={inputRef}
                placeholder={t('cmd.placeholder')}
                className="h-11 w-full bg-transparent text-base text-[var(--text-1)] outline-none placeholder:text-[var(--text-3)]"
              />
              {supportsVoice ? (
                <Button variant="ghost" size="xs" icon="mic" aria-label="Voice input" onClick={startVoiceInput} />
              ) : null}
              <div className="hidden items-center gap-2 sm:flex">
                <KbdHint value={systemKeyLabel} className="bg-[var(--bg-sunken)]" />
                <KbdHint value="K" className="bg-[var(--bg-sunken)]" />
                <KbdHint value="Esc" className="bg-[var(--bg-sunken)]" />
              </div>
            </div>
          </div>

          <CommandPrimitive.List className="flex-1 overflow-y-auto p-2">
            <CommandPrimitive.Empty className="py-12 text-center text-sm text-[var(--text-2)]">
              {t('cmd.no_results')}
            </CommandPrimitive.Empty>

            <CommandPrimitive.Group
              heading="AI Suggestions"
              className="mb-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-[var(--plum)]"
            >
              {aiLoading ? <div className="px-3 py-2 text-xs text-[var(--text-2)]">Analyzing...</div> : null}
              {aiSuggestions.map(cmd => (
                <CommandPrimitive.Item
                  key={cmd.id}
                  value={[cmd.label, ...(cmd.keywords ?? [])].join(' ')}
                  data-command-id={cmd.id}
                  onSelect={() => executeCommand(cmd)}
                  className="group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-[var(--text-1)] outline-none data-[selected=true]:bg-[var(--plum-soft)]"
                >
                  <span className="h-2 w-2 rounded-full bg-[var(--plum)]" aria-hidden="true" />
                  <div className="flex-1 text-sm font-medium">{cmd.label}</div>
                </CommandPrimitive.Item>
              ))}
            </CommandPrimitive.Group>

            <CommandPrimitive.Group
              heading="Recent"
              className="mb-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-[var(--text-3)]"
            >
              {recentCommands.map(cmd => (
                <CommandPrimitive.Item
                  key={cmd.id}
                  value={[cmd.label, ...(cmd.keywords ?? [])].join(' ')}
                  data-command-id={cmd.id}
                  onSelect={() => executeCommand(cmd)}
                  className="group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-[var(--text-1)] outline-none data-[selected=true]:bg-[var(--iris-soft)]"
                >
                  <div className="rounded-lg bg-[var(--bg-sunken)] p-2 text-[var(--text-2)] group-data-[selected=true]:bg-[var(--iris)] group-data-[selected=true]:text-white">
                    <Icon name={cmd.icon} className="h-4 w-4" />
                  </div>
                  <div className="flex-1 text-sm font-medium">{cmd.label}</div>
                </CommandPrimitive.Item>
              ))}
            </CommandPrimitive.Group>

            <CommandPrimitive.Group
              heading="Pages"
              className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-[var(--text-3)]"
            >
              {[...pageCommands, ...systemCommands].map(cmd => (
                <CommandPrimitive.Item
                  key={cmd.id}
                  value={[cmd.label, ...(cmd.keywords ?? [])].join(' ')}
                  data-command-id={cmd.id}
                  onSelect={() => executeCommand(cmd)}
                  className="group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-[var(--text-1)] outline-none data-[selected=true]:bg-[var(--iris-soft)]"
                >
                  <div className="rounded-lg bg-[var(--bg-sunken)] p-2 text-[var(--text-2)] group-data-[selected=true]:bg-[var(--iris)] group-data-[selected=true]:text-white">
                    <Icon name={cmd.icon} className="h-4 w-4" />
                  </div>
                  <div className="flex-1 text-sm font-medium">{cmd.label}</div>
                  <Icon name="arrowRight" className="h-4 w-4 text-[var(--text-3)] opacity-0 transition-opacity group-data-[selected=true]:opacity-70" />
                </CommandPrimitive.Item>
              ))}
            </CommandPrimitive.Group>
          </CommandPrimitive.List>
        </CommandPrimitive>

        <div className="flex items-center justify-between border-t border-[var(--border-hair)] bg-[var(--bg-sunken)]/60 px-4 py-2 text-xs text-[var(--text-2)]">
          <span>
            {t('cmd.footer.nav')} <b>↑↓</b>, {t('cmd.footer.select')} <b>Enter</b>, sheet <b>{systemKeyLabel}+Enter</b>, tab <b>Shift+Enter</b>
          </span>
          <span className="font-medium text-[var(--text-1)]">SALDO v2.0</span>
        </div>
      </div>
    </div>
  );
};
