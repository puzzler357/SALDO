import React, { useState, useMemo } from 'react';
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
  category: 'basics' | 'modules' | 'advanced';
};

export const UserGuide: React.FC<UserGuideProps> = ({ isOpen, onClose }) => {
  const { t } = useLanguage();
  const [activeTopicId, setActiveTopicId] = useState('quickstart');
  const [searchQuery, setSearchQuery] = useState('');

  const topics: GuideTopic[] = [
    // Basics
    { id: 'quickstart', icon: 'grid', titleKey: 'guide.quickstart.title', contentKey: 'guide.quickstart.content', category: 'basics' },
    { id: 'intro', icon: 'document-text', titleKey: 'guide.intro.title', contentKey: 'guide.intro.content', category: 'basics' },
    { id: 'hotkeys', icon: 'keyboard', titleKey: 'guide.hotkeys.title', contentKey: 'guide.hotkeys.content', category: 'basics' },
    
    // Modules
    { id: 'dashboard', icon: 'grid', titleKey: 'guide.dashboard.title', contentKey: 'guide.dashboard.content', category: 'modules' },
    { id: 'pos', icon: 'scan', titleKey: 'guide.pos.title', contentKey: 'guide.pos.content', category: 'modules' },
    { id: 'invoices', icon: 'clipboard', titleKey: 'guide.invoices.title', contentKey: 'guide.invoices.content', category: 'modules' },
    { id: 'purchases', icon: 'bag', titleKey: 'guide.purchases.title', contentKey: 'guide.purchases.content', category: 'modules' },
    { id: 'manufacturing', icon: 'hammer', titleKey: 'guide.manufacturing.title', contentKey: 'guide.manufacturing.content', category: 'modules' },
    { id: 'inventory', icon: 'cube', titleKey: 'guide.inventory.title', contentKey: 'guide.inventory.content', category: 'modules' },
    { id: 'contacts', icon: 'users', titleKey: 'guide.contacts.title', contentKey: 'guide.contacts.content', category: 'modules' },
    { id: 'projects', icon: 'briefcase', titleKey: 'guide.projects.title', contentKey: 'guide.projects.content', category: 'modules' },
    { id: 'accounting', icon: 'calculator', titleKey: 'guide.accounting.title', contentKey: 'guide.accounting.content', category: 'modules' },
    { id: 'planning', icon: 'target', titleKey: 'guide.planning.title', contentKey: 'guide.planning.content', category: 'modules' },
    { id: 'payroll', icon: 'people', titleKey: 'guide.payroll.title', contentKey: 'guide.payroll.content', category: 'modules' },
    { id: 'assets', icon: 'building', titleKey: 'guide.assets.title', contentKey: 'guide.assets.content', category: 'modules' },
    { id: 'treasury', icon: 'cash', titleKey: 'guide.treasury.title', contentKey: 'guide.treasury.content', category: 'modules' },
    { id: 'compliance', icon: 'shield', titleKey: 'guide.compliance.title', contentKey: 'guide.compliance.content', category: 'modules' },
    { id: 'reports', icon: 'document-text', titleKey: 'guide.reports.title', contentKey: 'guide.reports.content', category: 'modules' },
    
    // Advanced
    { id: 'offline', icon: 'cloud-offline', titleKey: 'guide.offline.title', contentKey: 'guide.offline.content', category: 'advanced' },
    { id: 'sync', icon: 'sync', titleKey: 'guide.sync.title', contentKey: 'guide.sync.content', category: 'advanced' },
    { id: 'performance', icon: 'flash', titleKey: 'guide.performance.title', contentKey: 'guide.performance.content', category: 'advanced' },
  ];

  const filteredTopics = useMemo(() => {
    if (!searchQuery.trim()) return topics;
    const query = searchQuery.toLowerCase();
    return topics.filter(topic => 
      t(topic.titleKey).toLowerCase().includes(query) ||
      t(topic.contentKey).toLowerCase().includes(query)
    );
  }, [searchQuery, topics, t]);

  const activeTopic = filteredTopics.find(t => t.id === activeTopicId) || filteredTopics[0];

  const groupedTopics = useMemo(() => {
    const groups: Record<string, GuideTopic[]> = {
      basics: [],
      modules: [],
      advanced: []
    };
    filteredTopics.forEach(topic => {
      groups[topic.category].push(topic);
    });
    return groups;
  }, [filteredTopics]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('guide.title')} size="lg">
      <div className="flex flex-col h-[70vh] -mx-6 -mb-4">
        {/* Search Bar */}
        <div className="px-6 py-3 border-b border-[var(--border-hair)] bg-[var(--bg-surface)]">
          <div className="relative">
            <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-3)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('guide.search_placeholder')}
              className="w-full pl-10 pr-4 py-2 text-sm bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus:ring-2 focus:ring-[var(--iris)] focus:border-transparent"
            />
          </div>
        </div>

        <div className="flex flex-1 min-h-0">
          {/* Sidebar Topics */}
          <div className="w-1/3 border-r border-[var(--border-hair)] bg-[var(--bg-sunken)] overflow-y-auto">
            {Object.entries(groupedTopics).map(([category, categoryTopics]) => (
              categoryTopics.length > 0 && (
                <div key={category}>
                  <div className="px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-3)]">
                    {t(`guide.category.${category}`)}
                  </div>
                  {categoryTopics.map(topic => (
                    <button
                      key={topic.id}
                      onClick={() => setActiveTopicId(topic.id)}
                      className={`w-full flex items-center px-4 py-2.5 text-sm font-medium transition-colors border-l-4 text-left ${
                        activeTopicId === topic.id
                          ? 'bg-[var(--bg-surface)] border-[var(--iris)] text-[var(--iris)]'
                          : 'border-transparent text-[var(--text-2)] hover:bg-[var(--bg-surface)]'
                      }`}
                    >
                      <div className="w-6 flex-shrink-0">
                        <Icon name={topic.icon} className="w-4 h-4" />
                      </div>
                      <span className="truncate">{t(topic.titleKey)}</span>
                    </button>
                  ))}
                </div>
              )
            ))}
            {filteredTopics.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-[var(--text-3)]">
                {t('guide.no_results')}
              </div>
            )}
          </div>

          {/* Content Area */}
          <div className="flex-1 p-6 overflow-y-auto bg-[var(--bg-surface)]">
            {activeTopic ? (
              <>
                <h2 className="text-xl font-bold text-[var(--text-1)] mb-4 flex items-center">
                  <Icon name={activeTopic.icon} className="w-6 h-6 mr-2 text-[var(--iris)]" />
                  {t(activeTopic.titleKey)}
                </h2>
                <div className="text-[var(--text-1)] text-sm leading-relaxed whitespace-pre-line">
                  {t(activeTopic.contentKey)}
                </div>
              </>
            ) : (
              <div className="text-center text-[var(--text-3)] py-8">
                {t('guide.select_topic')}
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};