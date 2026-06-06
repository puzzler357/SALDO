import React, { useState } from 'react';
import { Modal } from './Modal';
import { Icon } from './Icons';
import { useLanguage } from '../context/LanguageContext';
import { Language } from '../types';

interface UserGuideProps {
  isOpen: boolean;
  onClose: () => void;
}

type GuideTopic = {
  id: string;
  titleKey: string;
  contentKey: string;
  icon: string;
};

export const UserGuide: React.FC<UserGuideProps> = ({ isOpen, onClose }) => {
  const { t } = useLanguage();
  const [activeTopicId, setActiveTopicId] = useState('intro');

  const topics: GuideTopic[] = [
    {
      id: 'intro',
      icon: 'grid',
      titleKey: 'guide.intro.title',
      contentKey: 'guide.intro.content'
    },
    {
      id: 'invoices',
      icon: 'clipboard',
      titleKey: 'guide.invoices.title',
      contentKey: 'guide.invoices.content'
    },
    {
      id: 'inventory',
      icon: 'cube',
      titleKey: 'guide.inventory.title',
      contentKey: 'guide.inventory.content'
    }
  ];

  const activeTopic = topics.find(t => t.id === activeTopicId) || topics[0];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('guide.title')} size="lg">
      <div className="flex flex-col md:flex-row h-[60vh] -mx-6 -mb-4">
        {/* Sidebar Topics */}
        <div className="w-full md:w-1/3 border-r border-light-border dark:border-dark-border bg-light-hover dark:bg-dark-hover overflow-y-auto">
          {topics.map(topic => (
            <button
              key={topic.id}
              onClick={() => setActiveTopicId(topic.id)}
              className={`w-full flex items-center px-4 py-3 text-sm font-medium transition-colors border-l-4 text-left ${
                activeTopicId === topic.id
                  ? 'bg-white dark:bg-dark-card border-primary text-primary'
                  : 'border-transparent text-light-textSec dark:text-dark-textSec hover:bg-light-hover dark:hover:bg-dark-hover'
              }`}
            >
              <div className="w-6 flex-shrink-0">
                 <Icon name={topic.icon} className="w-4 h-4" />
              </div>
              <span>{t(topic.titleKey)}</span>
            </button>
          ))}
        </div>

        {/* Content Area */}
        <div className="w-full md:w-2/3 p-6 overflow-y-auto bg-light-card dark:bg-dark-card">
          <h2 className="text-xl font-bold text-light-text dark:text-dark-text mb-4 flex items-center">
            <Icon name={activeTopic.icon} className="w-6 h-6 mr-2 text-primary" />
            {t(activeTopic.titleKey)}
          </h2>
          <div className="text-light-text dark:text-dark-text text-sm leading-relaxed">
            {t(activeTopic.contentKey)}
          </div>
        </div>
      </div>
    </Modal>
  );
};