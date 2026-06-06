import React from 'react';
import { Modal } from './Modal';
import { useLanguage } from '../context/LanguageContext';
import { KbdHint } from './KbdHint';

interface HotkeysHelpProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HotkeysHelp: React.FC<HotkeysHelpProps> = ({ isOpen, onClose }) => {
  const { t } = useLanguage();

  const shortcuts = [
    { keys: ['Alt', '1'], desc: t('nav.dashboard') },
    { keys: ['Alt', '2'], desc: t('nav.invoices') }, 
    { keys: ['Alt', '3'], desc: t('nav.accounting') },
    { keys: ['Alt', '4'], desc: t('nav.payroll') },
    { keys: ['Alt', '5'], desc: t('nav.inventory') },
    { keys: ['Alt', '6'], desc: t('nav.assets') },
    { keys: ['Alt', '7'], desc: t('nav.reports') },
    { keys: ['Alt', '8'], desc: t('nav.planning') },
    { keys: ['Alt', '0'], desc: t('nav.pos') },
    { keys: ['Shift', '?'], desc: t('hotkeys.help') },
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('hotkeys.title')}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {shortcuts.map((s, i) => (
          <div key={i} className="flex justify-between items-center p-2 bg-light-hover dark:bg-dark-hover rounded border border-light-border dark:border-dark-border">
            <span className="text-sm text-light-textSec dark:text-dark-textSec">{s.desc}</span>
            <div className="flex space-x-1">
              {s.keys.map((k, j) => (
                <KbdHint key={j} value={k} className="bg-[var(--bg-surface)] text-[11px]" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
};