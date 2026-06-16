import React, { useState, useMemo } from 'react';
import { Project, Transaction, Account } from '../../../types';
import { Icon } from '../../../components/Icons';
import { JournalTable } from '../../accounting/components/JournalTable';
import { useLanguage } from '../../../context/LanguageContext';
import { ProjectAnalytics } from './ProjectAnalytics';

interface ProjectDetailProps {
  project: Project;
  transactions: Transaction[];
  accounts: Account[];
  onBack: () => void;
  onEdit: (project: Project) => void;
}

export const ProjectDetail: React.FC<ProjectDetailProps> = ({ project, transactions, accounts, onBack, onEdit }) => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'journal' | 'analysis'>('analysis');

  // Фильтруем транзакции только для этого проекта
  const projectTx = useMemo(() => {
    return transactions
      .filter(t => t.projectId === project.id && t.status !== 'VOID' && t.status !== 'VOIDED')
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [transactions, project.id]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-[var(--bg-surface)] p-6 rounded-xl border border-[var(--border-hair)] shadow-sm">
        <div className="flex items-center gap-4">
          <button 
            onClick={onBack}
            className="p-2 hover:bg-[var(--bg-sunken)] rounded-lg transition-colors"
          >
            <Icon name="arrowRight" className="w-5 h-5 transform rotate-180 text-[var(--text-2)]" />
          </button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-[var(--text-1)]">{project.name}</h1>
              <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                project.status === 'ACTIVE' ? 'bg-[color:var(--mint)]/15 text-[var(--mint)]' : 'bg-[var(--bg-sunken)] text-[var(--text-2)]'
              }`}>
                {t(`projects.status.${project.status.toLowerCase()}` as any)}
              </span>
            </div>
            <div className="text-sm text-[var(--text-2)] mt-1 font-mono">
              {project.code}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={() => onEdit(project)}
            className="px-4 py-2 text-sm font-medium text-[var(--text-1)] bg-[var(--bg-sunken)] hover:bg-[var(--border-hair)] dark:hover:bg-dark-border rounded-lg transition-colors"
          >
            {t('projects.edit')}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-[var(--border-hair)]">
        <button
          onClick={() => setActiveTab('analysis')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'analysis' ? 'bg-[color:var(--iris)]/15 text-[var(--iris)] border-b-2 border-[color:var(--iris)]' : 'text-[var(--text-2)] hover:text-[var(--text-1)] hover:bg-[var(--bg-sunken)]'
          }`}
        >
          {t('projects.tab.analytics')}
        </button>
        <button
          onClick={() => setActiveTab('journal')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'journal' ? 'bg-[color:var(--iris)]/15 text-[var(--iris)] border-b-2 border-[color:var(--iris)]' : 'text-[var(--text-2)] hover:text-[var(--text-1)] hover:bg-[var(--bg-sunken)]'
          }`}
        >
          {t('projects.tab.journal')} ({projectTx.length})
        </button>
      </div>

      {/* Content */}
      <div className="min-h-[400px]">
        {activeTab === 'analysis' && (
          <ProjectAnalytics 
            project={project} 
            transactions={projectTx} 
            accounts={accounts} 
          />
        )}

        {activeTab === 'journal' && (
          <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
             <JournalTable transactions={projectTx} onVoid={() => {}} />
          </div>
        )}
      </div>
    </div>
  );
};