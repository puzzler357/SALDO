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
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-900 to-slate-900 p-4">
      <div className="bg-white dark:bg-[#1E1E1E] rounded-2xl shadow-2xl overflow-hidden w-full max-w-md flex flex-col">
        
        {/* Header */}
        <div className="bg-primary-500 p-8 text-center relative overflow-hidden">
          {isDevMode && (
            <div className="absolute top-2 right-2 bg-yellow-400 text-yellow-900 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
              Dev Mode
            </div>
          )}
          <div className="w-16 h-16 bg-white/20 rounded-xl flex items-center justify-center mx-auto mb-4 backdrop-blur-sm relative z-10">
            <span className="text-3xl font-bold text-white">G</span>
          </div>
          <h1 className="text-2xl font-bold text-white relative z-10">Global Accounting System</h1>
          <p className="text-blue-100 text-sm mt-1 relative z-10">{t('auth.welcome')}</p>
        </div>

        {/* Body */}
        <div className="p-8">
          <form onSubmit={handleLogin} className="space-y-6">
            
            {error && (
              <div className="text-center text-red-500 text-sm bg-red-50 dark:bg-red-900/20 py-2 rounded-lg animate-shake">
                {error}
              </div>
            )}

            {isDevMode ? (
              /* --- Dev Mode UI --- */
              <div className="space-y-4">
                <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-xl text-center">
                  <p className="text-sm text-blue-800 dark:text-blue-300 font-medium mb-2">
                    {t('auth.dev_mode')}
                  </p>
                  <p className="text-xs text-blue-600 dark:text-blue-400">
                    {t('auth.dev_desc')}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-4 bg-green-600 text-white rounded-xl font-bold text-lg hover:bg-green-700 disabled:opacity-50 transition-colors shadow-lg shadow-green-500/30 flex items-center justify-center"
                >
                  <Icon name="arrowRight" className="w-5 h-5 mr-2" />
                  {t('auth.quick_login')}
                </button>
              </div>
            ) : isRecoveryMode ? (
              /* --- Recovery Mode UI --- */
              <div className="space-y-4">
                 <div>
                   <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                     {t('auth.enter_token')}
                   </label>
                   <input
                     type="text"
                     value={pin}
                     onChange={(e) => setPin(e.target.value)}
                     className="w-full text-center text-lg py-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-primary outline-none"
                     placeholder="admin-recovery"
                     autoFocus
                   />
                 </div>
                 <button
                    type="submit"
                    disabled={!pin || isSubmitting}
                    className="w-full py-4 bg-primary-500 text-white rounded-xl font-bold text-lg hover:bg-primary-600 disabled:opacity-50 transition-colors shadow-lg shadow-blue-500/30"
                  >
                    {t('auth.login')}
                  </button>
                  <button
                    type="button"
                    onClick={toggleRecovery}
                    className="w-full py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-primary transition-colors"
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
                          ? 'bg-primary-500 border-primary scale-110' 
                          : 'bg-transparent border-gray-300 dark:border-gray-600'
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
                      className="h-14 rounded-xl text-xl font-bold bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 active:scale-95 transition-all"
                    >
                      {num}
                    </button>
                  ))}
                  <div /> {/* Spacer */}
                  <button
                    type="button"
                    onClick={() => handleNumClick('0')}
                    className="h-14 rounded-xl text-xl font-bold bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 active:scale-95 transition-all"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={handleBackspace}
                    className="h-14 rounded-xl flex items-center justify-center text-gray-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 active:scale-95 transition-all"
                  >
                    <Icon name="arrowRight" className="w-6 h-6 transform rotate-180" />
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={pin.length !== 4 || isSubmitting}
                  className="w-full py-4 bg-primary-500 text-white rounded-xl font-bold text-lg hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-lg shadow-blue-500/30"
                >
                  {isSubmitting ? '...' : t('auth.login')}
                </button>
                
                <div className="text-center pt-2 space-y-2">
                   <button
                    type="button"
                    onClick={toggleRecovery}
                    className="text-xs text-gray-400 hover:text-primary transition-colors block w-full"
                   >
                     {t('auth.recovery')}
                   </button>
                   <p className="text-xs text-gray-300 dark:text-gray-600 font-mono">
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