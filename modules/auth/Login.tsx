import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Icon } from '../../components/Icons';

export const Login: React.FC = () => {
  const { login, isDevMode } = useAuth();
  const { t } = useLanguage();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);

  const handleLogin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isDevMode && !isRecoveryMode && pin.length < 4) return;
    if (isRecoveryMode && !pin) return;

    setIsSubmitting(true);
    setError('');

    try {
      const success = await login(pin);
      if (!success) {
        setError(isRecoveryMode ? t('auth.recovery_error') : t('auth.error'));
        setPin('');
      }
    } catch (err) {
      setError('System Error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNumClick = (num: string) => {
    if (pin.length < 4) {
      setPin(prev => prev + num);
    }
  };

  const handleBackspace = () => {
    setPin(prev => prev.slice(0, -1));
  };

  const toggleRecovery = () => {
    setIsRecoveryMode(!isRecoveryMode);
    setPin('');
    setError('');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[color:var(--iris)] to-dark-bg p-4">
      <div className="bg-white dark:bg-dark-card rounded-2xl shadow-2xl overflow-hidden w-full max-w-md flex flex-col">
        
        {/* Header */}
        <div className="bg-primary p-8 text-center relative overflow-hidden">
          {isDevMode && (
            <div className="absolute top-2 right-2 bg-[color:var(--amber)] text-[color:rgba(36,28,10,0.92)] text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
              Dev Mode
            </div>
          )}
          <div className="w-16 h-16 bg-white/20 rounded-xl flex items-center justify-center mx-auto mb-4 backdrop-blur-sm relative z-10">
            <span className="text-3xl font-bold text-white">G</span>
          </div>
          <h1 className="text-2xl font-bold text-white relative z-10">Global Accounting System</h1>
          <p className="text-[color:rgba(225,230,255,0.85)] text-sm mt-1 relative z-10">{t('auth.welcome')}</p>
        </div>

        {/* Body */}
        <div className="p-8">
          <form onSubmit={handleLogin} className="space-y-6">
            
            {error && (
              <div className="text-center text-[var(--coral)] text-sm bg-[color:var(--coral)]/12 dark:bg-[color:var(--coral)]/20 py-2 rounded-lg animate-shake">
                {error}
              </div>
            )}

            {isDevMode ? (
              /* --- Dev Mode UI --- */
              <div className="space-y-4">
                <div className="bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20 p-4 rounded-xl text-center">
                  <p className="text-sm text-[var(--iris)] dark:text-[var(--iris)] font-medium mb-2">
                    {t('auth.dev_mode')}
                  </p>
                  <p className="text-xs text-[var(--iris)] dark:text-[var(--iris)]">
                    {t('auth.dev_desc')}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-4 bg-[color:var(--mint)] text-white rounded-xl font-bold text-lg hover:bg-[color:var(--mint)]/85 disabled:opacity-50 transition-colors shadow-lg shadow-[0_14px_36px_rgba(92,214,166,0.24)] flex items-center justify-center"
                >
                  <Icon name="arrowRight" className="w-5 h-5 mr-2" />
                  {t('auth.quick_login')}
                </button>
              </div>
            ) : isRecoveryMode ? (
              /* --- Recovery Mode UI --- */
              <div className="space-y-4">
                 <div>
                   <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
                     {t('auth.enter_token')}
                   </label>
                   <input
                     type="text"
                     value={pin}
                     onChange={(e) => setPin(e.target.value)}
                     className="w-full text-center text-lg py-3 rounded-xl border border-light-border dark:border-dark-border bg-light-bg dark:bg-dark-bg text-light-text dark:text-dark-text focus:ring-2 focus:ring-primary outline-none"
                     placeholder="admin-recovery"
                     autoFocus
                   />
                 </div>
                 <button
                    type="submit"
                    disabled={!pin || isSubmitting}
                    className="w-full py-4 bg-primary text-white rounded-xl font-bold text-lg hover:bg-[color:var(--iris)]/85 disabled:opacity-50 transition-colors shadow-lg shadow-[0_14px_36px_rgba(91,107,255,0.24)]"
                  >
                    {t('auth.login')}
                  </button>
                  <button
                    type="button"
                    onClick={toggleRecovery}
                    className="w-full py-2 text-sm text-light-textSec dark:text-dark-textSec hover:text-primary transition-colors"
                  >
                    {t('auth.back_to_pin')}
                  </button>
              </div>
            ) : (
              /* --- Standard PIN UI --- */
              <>
                {/* PIN Display */}
                <div className="flex justify-center space-x-4 mb-8">
                  {[0, 1, 2, 3].map((i) => (
                    <div 
                      key={i} 
                      className={`w-4 h-4 rounded-full border-2 transition-all duration-200 ${
                        pin.length > i 
                          ? 'bg-primary border-primary scale-110' 
                          : 'bg-transparent border-light-border dark:border-dark-border'
                      }`}
                    />
                  ))}
                </div>

                {/* Numpad */}
                <div className="grid grid-cols-3 gap-4 mb-4">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleNumClick(num.toString())}
                      className="h-14 rounded-xl text-xl font-bold bg-light-bg dark:bg-dark-bg text-light-text dark:text-dark-text hover:bg-light-border dark:hover:bg-dark-border active:scale-95 transition-all"
                    >
                      {num}
                    </button>
                  ))}
                  <div /> {/* Spacer */}
                  <button
                    type="button"
                    onClick={() => handleNumClick('0')}
                    className="h-14 rounded-xl text-xl font-bold bg-light-bg dark:bg-dark-bg text-light-text dark:text-dark-text hover:bg-light-border dark:hover:bg-dark-border active:scale-95 transition-all"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={handleBackspace}
                    className="h-14 rounded-xl flex items-center justify-center text-light-textSec dark:text-dark-textSec hover:text-[var(--coral)] hover:bg-[color:var(--coral)]/12 dark:hover:bg-[color:var(--coral)]/20 active:scale-95 transition-all"
                  >
                    <Icon name="arrowRight" className="w-6 h-6 transform rotate-180" />
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={pin.length !== 4 || isSubmitting}
                  className="w-full py-4 bg-primary text-white rounded-xl font-bold text-lg hover:bg-[color:var(--iris)]/85 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-lg shadow-[0_14px_36px_rgba(91,107,255,0.24)]"
                >
                  {isSubmitting ? '...' : t('auth.login')}
                </button>
                
                <div className="text-center pt-2 space-y-2">
                   <button
                    type="button"
                    onClick={toggleRecovery}
                    className="text-xs text-light-textSec dark:text-dark-textSec hover:text-primary transition-colors block w-full"
                   >
                     {t('auth.recovery')}
                   </button>
                   <p className="text-xs text-light-textSec dark:text-dark-textSec font-mono opacity-80">
                     Default PIN: 0000
                   </p>
                </div>
              </>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};