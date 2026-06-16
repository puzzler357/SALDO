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
import { Dialog } from '../../components/primitives/Dialog';

type StatusFilter = 'ALL' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';

export const Projects: React.FC = () => {
  const { projects, addProject, updateProject, deleteProject, transactions, accounts } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; action: (() => void) | null }>({ open: false, action: null });
  const openConfirm = (action: () => void) => setConfirmDialog({ open: true, action });
  const handleConfirm = () => { confirmDialog.action?.(); setConfirmDialog({ open: false, action: null }); };
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [selectedProject, setSelectedProject] = useState<(Project & {
    revenue: number; expense: number; profit: number; percentBudget: number;
  }) | null>(null);

  const {
    selectedIds: selectedProjectIds,
    selectedCount,
    clearSelection,
    toggleSelection,
    removeSelection,
    isSelected,
    areAllSelected,
    selectAll,
  } = useSelectableIds();

  const projectStats = useMemo(() => {
    return projects.map(project => {
      const projectTx = transactions.filter(tx => tx.projectId === project.id && tx.status === 'POSTED');
      let revenue = 0;
      let expense = 0;
      projectTx.forEach(tx => {
        const creditAcc = accounts.find(a => a.id === tx.creditAccountId);
        const debitAcc  = accounts.find(a => a.id === tx.debitAccountId);
        if (creditAcc?.type === 'REVENUE') revenue += tx.amount;
        if (debitAcc?.type  === 'EXPENSE') expense += tx.amount;
      });
      return {
        ...project,
        revenue,
        expense,
        profit: revenue - expense,
        percentBudget: project.budget ? (expense / project.budget) * 100 : 0,
      };
    });
  }, [projects, transactions, accounts]);

  const filtered = useMemo(() => {
    return projectStats.filter(p => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'ALL' || p.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [projectStats, searchQuery, statusFilter]);

  const handleSave = (data: Omit<Project, 'id'>) => {
    if (editingProject) {
      updateProject(editingProject.id, data);
      notify('Project updated', 'success');
      if (selectedProject?.id === editingProject.id) {
        setSelectedProject({ ...editingProject, ...data, revenue: selectedProject.revenue, expense: selectedProject.expense, profit: selectedProject.profit, percentBudget: selectedProject.percentBudget });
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
    openConfirm(() => {
      deleteProject(id);
      if (selectedProject?.id === id) setSelectedProject(null);
      removeSelection(id);
      notify('Проект удалён', 'success');
    });
  };

  const handleBulkDelete = () => {
    if (selectedProjectIds.length === 0) return;
    openConfirm(() => {
      selectedProjectIds.forEach((id) => deleteProject(id));
      if (selectedProject && selectedProjectIds.includes(selectedProject.id)) setSelectedProject(null);
      clearSelection();
      notify('Проекты удалены', 'success');
    });
  };

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'ACTIVE':    return 'bg-[color:rgba(50,178,130,0.14)] text-[var(--mint)]';
      case 'COMPLETED': return 'bg-[color:rgba(91,107,255,0.14)] text-[var(--iris)]';
      case 'ARCHIVED': return 'bg-[color:rgba(119,128,160,0.14)] text-[var(--text-2)]';
      default:          return 'bg-[color:rgba(119,128,160,0.14)] text-[var(--text-2)]';
    }
  };

  const statusTabs: { key: StatusFilter; label: string }[] = [
    { key: 'ALL',       label: t('common.all') },
    { key: 'ACTIVE',    label: t('projects.status.active') },
    { key: 'COMPLETED', label: t('projects.status.completed') },
    { key: 'ARCHIVED',   label: t('projects.status.archived') || 'Архив' },
  ];

  const statusCounts: Record<StatusFilter, number> = {
    ALL:       projects.length,
    ACTIVE:    projects.filter(p => p.status === 'ACTIVE').length,
    COMPLETED: projects.filter(p => p.status === 'COMPLETED').length,
    ARCHIVED:  projects.filter(p => p.status === 'ARCHIVED').length,
  };

  return (
    <>
      <div className="p-4 md:p-6 space-y-6">
        {/* Заголовок */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-1)]">{t('projects.title')}</h1>
            <p className="mt-1 text-sm text-[var(--text-2)]">{t('projects.subtitle')}</p>
          </div>
          <button
            onClick={() => { setEditingProject(null); setIsModalOpen(true); }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[var(--iris)] hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm shrink-0"
          >
            <Icon name="plus" className="w-4 h-4" />
            <span className="hidden sm:inline">{t('projects.add')}</span>
          </button>
        </div>

        {/* Фильтры + поиск */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex border-b border-[var(--border-hair)]">
            {statusTabs.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                  statusFilter === key
                    ? 'border-[var(--iris)] text-[var(--iris)]'
                    : 'border-transparent text-[var(--text-2)] hover:text-[var(--text-1)]'
                }`}
              >
                {label}
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  statusFilter === key ? 'bg-[var(--iris)] text-white' : 'bg-[var(--bg-sunken)] text-[var(--text-3)]'
                }`}>{statusCounts[key]}</span>
              </button>
            ))}
          </div>
          <div className="relative sm:ml-auto">
            <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-3)]" />
            <input
              type="text"
              placeholder={t('common.search')}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9 pr-3 py-2 rounded-lg border border-[var(--border-hair)] bg-[var(--bg-canvas)] text-sm text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--iris)] transition-colors w-full sm:w-60"
            />
          </div>
        </div>

        {/* BulkSelectionToolbar */}
        <BulkSelectionToolbar
          selectedCount={selectedCount}
          primaryActionLabel={t('common.delete_selected')}
          onPrimaryAction={handleBulkDelete}
          secondaryActionLabel={t('common.clear')}
          onSecondaryAction={clearSelection}
          selectedLabel={t('common.selected')}
          showInput={false}
        />

        {/* Карточки проектов */}
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-[var(--text-3)]">{t('projects.empty') || 'Проектов не найдено'}</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filtered.map(project => (
              <div
                key={project.id}
                onClick={() => setSelectedProject(project)}
                className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm p-5 flex flex-col cursor-pointer hover:shadow-md transition-shadow group"
              >
                {/* Верхний ряд: чекбокс + статус */}
                <div className="flex items-start justify-between mb-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer" onClick={e => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected(project.id)}
                      onChange={e => toggleSelection(project.id, e.target.checked)}
                      className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                    />
                  </label>
                  <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(project.status)}`}>
                    {t(`projects.status.${project.status.toLowerCase()}` as any)}
                  </span>
                </div>

                {/* Код + название */}
                <div className="mb-4">
                  <div className="text-xs font-mono text-[var(--text-3)] mb-0.5">{project.code}</div>
                  <h3 className="text-base font-bold text-[var(--text-1)] group-hover:text-[var(--iris)] transition-colors leading-snug">
                    {project.name}
                  </h3>
                </div>

                {/* Финансы */}
                <div className="space-y-2 flex-1">
                  <div className="flex justify-between text-sm">
                    <span className="text-[var(--text-2)]">{t('projects.kpi.revenue')}</span>
                    <span className="font-mono font-bold text-[var(--mint)]">{formatCurrency(project.revenue)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-[var(--text-2)]">{t('projects.kpi.expenses')}</span>
                    <span className="font-mono font-bold text-[var(--coral)]">{formatCurrency(project.expense)}</span>
                  </div>
                  <div className="flex justify-between text-sm pt-2 border-t border-dashed border-[var(--border-hair)]">
                    <span className="font-semibold text-[var(--text-1)]">{t('projects.kpi.profit')}</span>
                    <span className={`font-mono font-bold ${project.profit >= 0 ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
                      {formatCurrency(project.profit)}
                    </span>
                  </div>

                  {/* Бюджет */}
                  {project.budget && project.budget > 0 && (
                    <div className="pt-2">
                      <div className="flex justify-between text-xs text-[var(--text-3)] mb-1">
                        <span>{t('projects.budget')}: {formatCurrency(project.budget)}</span>
                        <span>{project.percentBudget.toFixed(0)}%</span>
                      </div>
                      <div className="w-full bg-[var(--bg-sunken)] rounded-full h-1.5">
                        <div
                          className={`h-1.5 rounded-full transition-all ${project.percentBudget > 100 ? 'bg-[var(--coral)]' : 'bg-[var(--iris)]'}`}
                          style={{ width: `${Math.min(project.percentBudget, 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Действия (при наведении) */}
                <div className="flex justify-end gap-1 mt-4 pt-3 border-t border-[var(--border-hair)] opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                  <button
                    onClick={() => handleEdit(project)}
                    className="p-2 text-[var(--text-2)] hover:text-[var(--iris)] hover:bg-[var(--bg-sunken)] rounded-lg transition-colors"
                    title={t('projects.edit')}
                  >
                    <Icon name="document-text" className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(project.id)}
                    className="p-2 text-[var(--text-2)] hover:text-[var(--coral)] hover:bg-[color:rgba(255,75,75,0.08)] rounded-lg transition-colors"
                    title={t('common.delete')}
                  >
                    <Icon name="trash" className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sheet: детали проекта */}
      <Sheet
        open={!!selectedProject}
        onOpenChange={(open) => { if (!open) setSelectedProject(null); }}
        title={selectedProject?.name || ''}
        size="lg"
      >
        {selectedProject && (
          <ProjectDetail
            project={selectedProject}
            transactions={transactions}
            accounts={accounts}
            onBack={() => setSelectedProject(null)}
            onEdit={handleEdit}
          />
        )}
      </Sheet>

      {/* Sheet: форма проекта */}
      <Sheet
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        title={editingProject ? t('projects.edit') : t('projects.add')}
        size="md"
      >
        <ProjectForm
          onSave={handleSave}
          onCancel={() => setIsModalOpen(false)}
          initialData={editingProject || undefined}
        />
      </Sheet>

      <Dialog
        open={confirmDialog.open}
        onOpenChange={(open) => !open && setConfirmDialog({ open: false, action: null })}
        title={t('common.delete')}
        description={t('common.delete_confirm')}
      >
        <div className="flex justify-end gap-3 mt-2">
          <button
            onClick={() => setConfirmDialog({ open: false, action: null })}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-sunken)] transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleConfirm}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--coral,#e53935)] text-white hover:opacity-90 transition-opacity"
          >
            {t('common.delete')}
          </button>
        </div>
      </Dialog>
    </>
  );
};
