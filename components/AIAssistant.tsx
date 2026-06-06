import React, { useState, useRef, useEffect } from 'react';
import { Icon } from './Icons';
import { useAccounting } from '../context/AccountingContext';
import { askFinancialAssistant, FinancialContext } from '../services/ai';
import { useTheme } from '../hooks/useTheme';
import { useLanguage } from '../context/LanguageContext';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: Date;
  isAction?: boolean;
}

export const AIAssistant: React.FC = () => {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: t('ai.welcome'),
      timestamp: new Date()
    }
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { accounts, transactions, addTransaction } = useAccounting();
  const { isDark } = useTheme();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isOpen]);

  const getContext = (): FinancialContext => {
    const totalAssets = accounts.filter(a => a.type === 'ASSET').reduce((sum, a) => sum + a.balance, 0);
    const totalLiabilities = accounts.filter(a => a.type === 'LIABILITY').reduce((sum, a) => sum + a.balance, 0);
    const totalRevenue = accounts.filter(a => a.type === 'REVENUE').reduce((sum, a) => sum + a.balance, 0);
    const totalExpenses = accounts.filter(a => a.type === 'EXPENSE').reduce((sum, a) => sum + a.balance, 0);
    
    // Sort transactions by date descending and take top 5
    const recent = [...transactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5)
      .map(t => `${t.date}: ${t.description} (${t.amount})`);

    return { 
      totalAssets, 
      totalLiabilities, 
      totalRevenue, 
      totalExpenses, 
      recentTransactions: recent,
      accounts: accounts
    };
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      text: input,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const context = getContext();
      const response = await askFinancialAssistant(userMsg.text, context);
      
      const functionCalls = response.functionCalls;
      const textResponse = response.text;

      // 1. Handle Function Calls (Actions)
      if (functionCalls && functionCalls.length > 0) {
        let actionMessages: Message[] = [];

        for (const call of functionCalls) {
          if (call.name === 'createTransaction') {
            const args = call.args as any;
            
            // Execute Action
            addTransaction({
              date: args.date || new Date().toISOString().split('T')[0],
              description: args.description,
              amount: Number(args.amount),
              debitAccountId: args.debitAccountId,
              creditAccountId: args.creditAccountId,
              reference: 'AI-AUTO'
            });

            const drAcc = accounts.find(a => a.id === args.debitAccountId);
            const crAcc = accounts.find(a => a.id === args.creditAccountId);

            actionMessages.push({
              id: Date.now().toString() + Math.random(),
              role: 'assistant',
              text: `✅ ${t('common.save')}: ${args.description} (${args.amount} TMT)\nDr: ${drAcc?.name || args.debitAccountId} / Cr: ${crAcc?.name || args.creditAccountId}`,
              timestamp: new Date(),
              isAction: true
            });
          }
        }
        
        setMessages(prev => [...prev, ...actionMessages]);
      } 
      
      // 2. Handle Text Response
      if (textResponse) {
        const aiMsg: Message = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          text: textResponse,
          timestamp: new Date()
        };
        setMessages(prev => [...prev, aiMsg]);
      }

    } catch (error) {
      console.error(error);
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: 'assistant',
        text: 'Error processing request.',
        timestamp: new Date()
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="no-print">
      {/* Floating Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`fixed bottom-20 right-4 p-4 rounded-full shadow-lg transition-transform hover:scale-110 z-50 ${
          isOpen ? 'bg-[color:var(--coral)] rotate-45' : 'bg-gradient-to-r from-[color:var(--iris)] to-[color:var(--iris)]/80'
        } text-white`}
        title="AI Assistant"
      >
        {isOpen ? <Icon name="plus" className="w-6 h-6" /> : (
          <div className="relative">
             <Icon name="search" className="w-6 h-6" />
             <span className="absolute -top-2 -right-2 w-3 h-3 bg-[color:var(--coral)] rounded-full animate-ping"></span>
          </div>
        )}
      </button>

      {/* Chat Window */}
      {isOpen && (
        <div className="fixed bottom-36 right-4 w-full max-w-[350px] sm:w-96 h-[500px] bg-light-card dark:bg-dark-card rounded-2xl shadow-2xl border border-light-border dark:border-dark-border flex flex-col z-40 overflow-hidden animate-fade-in-up">
          {/* Header */}
          <div className="bg-gradient-to-r from-[color:var(--iris)] to-[color:var(--iris)]/80 p-4 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center">
                <Icon name="cube" className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="text-white font-bold text-sm">Gemini FinOps (AI)</h3>
                <p className="text-[color:rgba(225,230,255,0.85)] text-xs">Virtual Accountant</p>
              </div>
            </div>
            <button onClick={() => setMessages([])} className="text-white/70 hover:text-white text-xs">
              {t('common.clear')}
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-light-hover dark:bg-dark-hover">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] p-3 rounded-2xl text-sm leading-relaxed shadow-sm whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-primary text-white rounded-br-none'
                      : msg.isAction 
                        ? 'bg-[color:var(--mint)]/12 dark:bg-[color:var(--mint)]/20 text-[var(--mint)] dark:text-[var(--mint)] border border-[color:var(--mint)]/35 dark:border-[color:var(--mint)]/35 rounded-bl-none'
                        : 'bg-white dark:bg-dark-card text-light-text dark:text-dark-text border border-light-border dark:border-dark-border rounded-bl-none'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-white dark:bg-dark-card p-3 rounded-2xl rounded-bl-none border border-light-border dark:border-dark-border flex space-x-1">
                  <div className="w-2 h-2 bg-light-textSec dark:bg-dark-textSec rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <div className="w-2 h-2 bg-light-textSec dark:bg-dark-textSec rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <div className="w-2 h-2 bg-light-textSec dark:bg-dark-textSec rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <form onSubmit={handleSend} className="p-3 bg-light-card dark:bg-dark-card border-t border-light-border dark:border-dark-border">
            <div className="flex items-center bg-light-hover dark:bg-dark-hover rounded-full px-4 py-2 border border-transparent focus-within:border-primary transition-colors">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t('ai.input_placeholder')}
                className="flex-1 bg-transparent outline-none text-sm text-light-text dark:text-dark-text"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="ml-2 p-1.5 bg-primary text-white rounded-full disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[color:var(--iris)]/85 transition-colors"
              >
                <Icon name="arrowRight" className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};