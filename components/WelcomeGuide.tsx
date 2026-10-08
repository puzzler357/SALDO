import React from 'react';
import { Modal } from './Modal';
import { useLanguage } from '../context/LanguageContext';
import { Icon } from './Icons';

interface WelcomeGuideProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WelcomeGuide: React.FC<WelcomeGuideProps> = ({ isOpen, onClose }) => {
  const { t } = useLanguage();

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="">
      <div className="text-center pb-6">
        <div className="w-20 h-20 bg-gradient-to-br from-primary to-secondary rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-xl transform rotate-3">
          <span className="text-4xl font-bold text-white">G</span>
        </div>
        
        <h2 className="text-2xl font-bold text-[var(--text-1)]  mb-2">
          {t('auth.welcome')} {t('welcome.to_saldo')}
        </h2>
        <p className="text-[var(--text-2)]  mb-8 max-w-sm mx-auto">
          {t('welcome.subtitle')}
        </p>

        <div className="grid grid-cols-1 gap-4 text-left mb-8">
          <div className="flex items-start p-4 bg-[var(--bg-sunken)] rounded-xl border border-[var(--border-hair)] ">
            <div className="p-2 bg-[color:var(--iris)]/15 text-[var(--iris)] rounded-lg mr-4">
              <Icon name="grid" className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-[var(--text-1)] ">Command Palette</h3>
              <p className="text-sm text-[var(--text-2)] ">
                {t('welcome.cmd_hint')}
              </p>
            </div>
          </div>

          <div className="flex items-start p-4 bg-[var(--bg-sunken)] rounded-xl border border-[var(--border-hair)] ">
            <div className="p-2 bg-[color:var(--mint)]/15 text-[var(--mint)] rounded-lg mr-4">
              <Icon name="cube" className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-[var(--text-1)] ">Offline-First</h3>
              <p className="text-sm text-[var(--text-2)] ">
                {t('welcome.offline_desc')}
              </p>
            </div>
          </div>

          <div className="flex items-start p-4 bg-[var(--bg-sunken)] rounded-xl border border-[var(--border-hair)] ">
            <div className="p-2 bg-[color:var(--iris)]/15 text-[var(--iris)] rounded-lg mr-4">
              <span className="text-xl font-bold">AI</span>
            </div>
            <div>
              <h3 className="font-bold text-[var(--text-1)] ">{t('welcome.ai_title')}</h3>
              <p className="text-sm text-[var(--text-2)] ">
                {t('welcome.ai_desc')}
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-3 bg-[var(--iris)] text-white rounded-xl font-bold text-lg hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-lg"
        >
          {t('welcome.start_btn')}
        </button>
      </div>
    </Modal>
  );
};