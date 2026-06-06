import React, { useState, useMemo } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Project } from '../../types';
import { Icon } from '../../components/Icons';
import { Sheet } from '../../components/primitives/Sheet';
import { ProjectForm } from './components/ProjectForm';
import { ProjectDetail } from './components/ProjectDetail';
import { formatCurrency } from '../../utils/formatters';
import { useNotification } from '../../context/NotificationContext';
import { BulkSelectionToolbar } from '../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../hooks/useSelectableIds';
import { AppShell } from '../../components/layout/AppShell';
import { EntityList } from '../../components/layout/EntityList';
import { DetailCanvas } from '../../components/layout/DetailCanvas';
import { InspectorPanel } from '../../components/layout/InspectorPanel';
import { NavRail } from '../../components/layout/NavRail';
import { HeaderRail } from '../../components/layout/HeaderRail';
import { TasksDock } from '../../components/layout/TasksDock';

export const Projects: React.FC = () => {
  const { projects, addProject, updateProject, deleteProject, transactions, accounts } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const {
    selectedIds: selectedProjectIds,
    selectedCount,
    clearSelection,
    toggleSelection,
    removeSelection,
    isSelected,
  } = useSelectableIds();

  // Calculate Financials per Project (Summary View)
  const projectStats = useMemo(() => {
    return projects.map(project => {
      // Filter transactions for this project
      const projectTx = transactions.filter(tx => tx.projectId === project.id && tx.status === 'POSTED');
      
      let revenue = 0;
      let expense = 0;

      projectTx.forEach(tx => {
        const creditAcc = accounts.find(a => a.id === tx.creditAccountId);
        const debitAcc = accounts.find(a => a.id === tx.debitAccountId);

        // Revenue: Credit to Revenue Account
        if (creditAcc?.type === 'REVENUE') {
          revenue += tx.amount;
        }
        
        // Expense: Debit to Expense Account
        if (debitAcc?.type === 'EXPENSE') {
          expense += tx.amount;
        }
      });

      return {
        ...project,
        revenue,
        expense,
        profit: revenue - expense,
        percentBudget: project.budget ? (expense / project.budget) * 100 : 0
      };
    });
  }, [projects, transactions, accounts]);

  const handleSave = (data: Omit<Project, 'id'>) => {
    if (editingProject) {
      updateProject(editingProject.id, data);
      notify('Project updated', 'success');
      // Update selected project if we are editing it
      if (selectedProject?.id === editingProject.id) {
        setSelectedProject({ ...editingProject, ...data });
      }
    } else {
      addProject(data);
      notify('Project created', 'success');
    }
    setIsModalOpen(false);
    setEditingProject(null);
  };

  const handleEdit = (project: Project) => {
    setEditingProject(project);
    setIsModalOpen(true);
  };

  const handleDelete = (id: string) => {
    if (confirm(t('common.delete_confirm'))) {
      deleteProject(id);
      if (selectedProject?.id === id) setSelectedProject(null);
      removeSelection(id);
      notify('Project deleted', 'success');
    }
  };

  const handleBulkDeleteProjects = () => {
    if (selectedProjectIds.length === 0) return;
    if (!confirm(t('common.delete_confirm'))) return;

    selectedProjectIds.forEach((id) => deleteProject(id));
    if (selectedProject && selectedProjectIds.includes(selectedProject.id)) {
      setSelectedProject(null);
    }
    clearSelection();
    notify('Projects deleted', 'success');
  };

  return (
    <AppShell
      navRail={<NavRail isOpen={true} setIsOpen={() => {}} currentPage="projects" onNavigate={() => {}} onOpenHelp={() => {}} />}
      headerRail={<HeaderRail currentPath="/projects" onOpenNav={() => {}} onOpenCopilot={() => {}} isCopilotOpen={false} />}
      tasksDock={<TasksDock />}
    >
      <div className="flex flex-1 min-h-0">
        <EntityList
          title={t('projects.title')}
          count={projectStats.length}
          onCreate={() => { setEditingProject(null); setIsModalOpen(true); }}
          searchQuery={''}
          onSearch={() => {}}
          filters={null}
        >
          {/* Можно добавить фильтры или быстрые действия */}
        </EntityList>
        <DetailCanvas>
          {selectedProject ? (
            <ProjectDetail
              project={selectedProject}
              transactions={transactions}
              accounts={accounts}
              onBack={() => setSelectedProject(null)}
              onEdit={handleEdit}
            />
          ) : (
            <>
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                <div>
                  <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('projects.title')}</h1>
                  <p className="text-light-textSec dark:text-dark-textSec text-sm">{t('projects.subtitle')}</p>
                </div>
                <button
                  onClick={() => { setEditingProject(null); setIsModalOpen(true); }}
                  className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary hover:bg-[color:var(--iris)]/85"
                >
                  <Icon name="plus" className="w-5 h-5 mr-2" />
                  <span className="hidden sm:inline">{t('projects.add')}</span>
                </button>
              </div>
              <BulkSelectionToolbar
                selectedCount={selectedCount}
                primaryActionLabel={t('common.delete_selected')}
                onPrimaryAction={handleBulkDeleteProjects}
                secondaryActionLabel={t('common.clear')}
                onSecondaryAction={clearSelection}
                selectedLabel={t('common.selected')}
                showInput={false}
              />
              <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                {projectStats.map(project => (
                  <div
                    key={project.id}
                    onClick={() => setSelectedProject(project)}
                    className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm p-6 flex flex-col cursor-pointer hover:shadow-md transition-shadow group"
                  >
                    <label
                      className="mb-3 inline-flex items-center gap-2 text-xs font-medium text-light-textSec dark:text-dark-textSec"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected(project.id)}
                        onChange={(event) => toggleSelection(project.id, event.target.checked)}
                        className="h-4 w-4 rounded border-light-border text-[var(--iris)] focus:ring-[var(--iris)]"
                      />
                      <span>{t('common.select')}</span>
                    </label>
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <div className="text-xs font-mono text-light-textSec dark:text-dark-textSec mb-1">{project.code}</div>
                        <h3 className="text-lg font-bold text-light-text dark:text-dark-text group-hover:text-primary transition-colors">{project.name}</h3>
                      </div>
                      <span className={`px-2 py-1 rounded text-xs font-bold ${
                        project.status === 'ACTIVE' ? 'bg-[color:var(--mint)]/15 text-[var(--mint)]' :
                        project.status === 'COMPLETED' ? 'bg-[color:var(--iris)]/15 text-[var(--iris)]' : 'bg-light-hover dark:bg-dark-hover text-light-textSec dark:text-dark-textSec'
                      }`}>
                        {t(`projects.status.${project.status.toLowerCase()}` as any)}
                      </span>
                    </div>
                    <div className="space-y-3 flex-1">
                      <div className="flex justify-between text-sm">
                        <span className="text-light-textSec dark:text-dark-textSec">{t('projects.kpi.revenue')}:</span>
                        <span className="font-mono font-bold text-[var(--mint)]">{formatCurrency(project.revenue)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-light-textSec dark:text-dark-textSec">{t('projects.kpi.expenses')}:</span>
                        <span className="font-mono font-bold text-[var(--coral)]">{formatCurrency(project.expense)}</span>
                      </div>
                      <div className="flex justify-between text-sm pt-2 border-t border-dashed border-light-border dark:border-dark-border">
                        <span className="font-bold text-light-text dark:text-dark-text">{t('projects.kpi.profit')}:</span>
                        <span className={`font-mono font-bold ${project.profit >= 0 ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
                          {formatCurrency(project.profit)}
                        </span>
                      </div>
                      {project.budget && project.budget > 0 && (
                        <div className="mt-4 pt-2">
                          <div className="flex justify-between text-xs mb-1">
                            <span>{t('projects.budget')}: {formatCurrency(project.budget)}</span>
                            <span>{project.percentBudget.toFixed(1)}%</span>
                          </div>
                          <div className="w-full bg-light-hover dark:bg-dark-hover rounded-full h-2">
                            <div
                              className={`h-2 rounded-full ${project.percentBudget > 100 ? 'bg-[color:var(--coral)]' : 'bg-[color:var(--iris)]'}`}
                              style={{ width: `${Math.min(project.percentBudget, 100)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex justify-end space-x-2 mt-6 pt-4 border-t border-light-border dark:border-dark-border opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={(e) => { e.stopPropagation(); handleEdit(project); }}
                        className="p-2 text-light-textSec dark:text-dark-textSec hover:text-primary hover:bg-light-hover dark:hover:bg-dark-hover rounded-lg transition-colors"
                        title={t('projects.edit')}
                      >
                        <Icon name="document-text" className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDelete(project.id); }}
                        className="p-2 text-light-textSec dark:text-dark-textSec hover:text-[var(--coral)] hover:bg-light-hover dark:hover:bg-dark-hover rounded-lg transition-colors"
                        title={t('common.delete')}
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </DetailCanvas>
        <InspectorPanel>
          {/* Метаданные, вложения, история изменений, CoPilotCard — TODO */}
        </InspectorPanel>
        <Sheet open={isModalOpen} onOpenChange={setIsModalOpen} title={editingProject ? t('projects.edit') : t('projects.add')} size="md">
          <ProjectForm
            onSave={handleSave}
            onCancel={() => setIsModalOpen(false)}
            initialData={editingProject || undefined}
          />
        </Sheet>
      </div>
    </AppShell>
  );
};