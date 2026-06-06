import React, { useState, useMemo } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { Icon } from './Icons';
import { Modal } from './Modal';
import {
  ExportTemplate,
  ExportColumn,
  TemplateManager,
  exportToExcelWithTemplate,
  exportToCSV,
  exportToJSON,
} from '../utils/export';

interface ExportManagerProps {
  data: any[];
  module: 'accounting' | 'inventory' | 'invoices' | 'reports';
  defaultColumns: ExportColumn[];
  filename?: string;
}

export const ExportManager: React.FC<ExportManagerProps> = ({
  data,
  module,
  defaultColumns,
  filename,
}) => {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<ExportTemplate | null>(null);
  const [customColumns, setCustomColumns] = useState<ExportColumn[]>(defaultColumns);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');

  const templates = useMemo(() => {
    return TemplateManager.getTemplates().filter((t) => t.module === module);
  }, [module]);

  const handleExport = (type: 'excel' | 'csv' | 'json') => {
    const fname = filename || `export_${Date.now()}`;

    if (type === 'excel') {
      const template: ExportTemplate = selectedTemplate || {
        id: 'custom',
        name: 'Custom Export',
        type: 'excel',
        module,
        columns: customColumns,
      };
      exportToExcelWithTemplate(template, data, `${fname}.xlsx`);
    } else if (type === 'csv') {
      exportToCSV(data, customColumns, `${fname}.csv`);
    } else if (type === 'json') {
      exportToJSON(data, `${fname}.json`);
    }

    setIsOpen(false);
  };

  const handleSaveTemplate = () => {
    if (!templateName.trim()) {
      alert('Please enter a template name');
      return;
    }

    const template: ExportTemplate = {
      id: `${module}_${Date.now()}`,
      name: templateName,
      type: 'excel',
      module,
      columns: customColumns,
    };

    TemplateManager.saveTemplate(template);
    setSaveAsTemplate(false);
    setTemplateName('');
    alert('Template saved successfully!');
  };

  const handleDeleteTemplate = (id: string) => {
    if (confirm('Delete this template?')) {
      TemplateManager.deleteTemplate(id);
      if (selectedTemplate?.id === id) {
        setSelectedTemplate(null);
      }
    }
  };

  const handleLoadTemplate = (template: ExportTemplate) => {
    setSelectedTemplate(template);
    setCustomColumns(template.columns);
  };

  const toggleColumn = (key: string) => {
    setCustomColumns((prev) => {
      const exists = prev.find((col) => col.key === key);
      if (exists) {
        return prev.filter((col) => col.key !== key);
      } else {
        const defaultCol = defaultColumns.find((col) => col.key === key);
        return defaultCol ? [...prev, defaultCol] : prev;
      }
    });
  };

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-[color:var(--iris)]/85 text-white rounded-lg transition-colors"
        title={t('export')}
      >
        <Icon name="download" className="w-4 h-4" />
        <span>{t('export')}</span>
      </button>

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={t('exportData')}
      >
        <div className="space-y-6">
          {/* Templates Section */}
          <div>
            <h3 className="text-sm font-semibold mb-3">{t('exportTemplates')}</h3>
            <div className="space-y-2">
              {templates.length > 0 ? (
                templates.map((template) => (
                  <div
                    key={template.id}
                    className={`flex items-center justify-between p-3 rounded-lg border-2 cursor-pointer transition-all ${
                      selectedTemplate?.id === template.id
                        ? 'border-[color:var(--iris)] bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20'
                        : 'border-light-border dark:border-dark-border hover:border-light-textSec dark:hover:border-dark-textSec'
                    }`}
                    onClick={() => handleLoadTemplate(template)}
                  >
                    <div>
                      <div className="font-medium">{template.name}</div>
                      <div className="text-xs text-light-textSec dark:text-dark-textSec">
                        {template.columns.length} columns
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteTemplate(template.id);
                      }}
                      className="p-2 text-[var(--coral)] hover:bg-[color:var(--coral)]/12 dark:hover:bg-[color:var(--coral)]/20 rounded"
                    >
                      <Icon name="trash" className="w-4 h-4" />
                    </button>
                  </div>
                ))
              ) : (
                <p className="text-sm text-light-textSec dark:text-dark-textSec italic">{t('noTemplates')}</p>
              )}
            </div>
          </div>

          {/* Column Selection */}
          <div>
            <h3 className="text-sm font-semibold mb-3">{t('selectColumns')}</h3>
            <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto p-2 border border-light-border dark:border-dark-border rounded-lg">
              {defaultColumns.map((col) => {
                const isSelected = customColumns.some((c) => c.key === col.key);
                return (
                  <label
                    key={col.key}
                    className="flex items-center gap-2 p-2 hover:bg-light-hover dark:hover:bg-dark-hover rounded cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleColumn(col.key)}
                      className="rounded"
                    />
                    <span className="text-sm">{col.header}</span>
                  </label>
                );
              })}
            </div>
            <p className="text-xs text-light-textSec dark:text-dark-textSec mt-2">
              {customColumns.length} {t('columnsSelected')}
            </p>
          </div>

          {/* Save as Template */}
          {!saveAsTemplate && (
            <button
              onClick={() => setSaveAsTemplate(true)}
              className="text-sm text-[var(--iris)] hover:underline flex items-center gap-1"
            >
              <Icon name="save" className="w-4 h-4" />
              {t('saveAsTemplate')}
            </button>
          )}

          {saveAsTemplate && (
            <div className="space-y-2 p-3 bg-light-hover dark:bg-dark-hover rounded-lg">
              <label className="block text-sm font-medium">{t('templateName')}</label>
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder={t('enterTemplateName')}
                className="w-full px-3 py-2 border rounded-lg"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleSaveTemplate}
                  className="px-4 py-2 bg-[color:var(--mint)] text-white rounded-lg hover:bg-[color:var(--mint)]/85"
                >
                  {t('save')}
                </button>
                <button
                  onClick={() => setSaveAsTemplate(false)}
                  className="px-4 py-2 bg-light-border dark:bg-dark-border rounded-lg hover:bg-light-textSec/20 dark:hover:bg-dark-textSec/20"
                >
                  {t('cancel')}
                </button>
              </div>
            </div>
          )}

          {/* Export Buttons */}
          <div className="flex flex-col gap-2 pt-4 border-t border-light-border dark:border-dark-border">
            <h3 className="text-sm font-semibold mb-2">{t('exportAs')}</h3>
            
            <button
              onClick={() => handleExport('excel')}
              disabled={customColumns.length === 0}
              className="flex items-center justify-between p-3 border-2 border-[color:var(--mint)] bg-[color:var(--mint)]/12 dark:bg-[color:var(--mint)]/20 rounded-lg hover:bg-[color:var(--mint)]/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="flex items-center gap-3">
                <Icon name="document-text" className="w-5 h-5 text-[var(--mint)]" />
                <div className="text-left">
                  <div className="font-medium text-[var(--mint)] dark:text-[var(--mint)]">
                    Excel (.xlsx)
                  </div>
                  <div className="text-xs text-light-textSec dark:text-dark-textSec">
                    {t('excelDescription')}
                  </div>
                </div>
              </div>
              <Icon name="download" className="w-5 h-5 text-[var(--mint)]" />
            </button>

            <button
              onClick={() => handleExport('csv')}
              disabled={customColumns.length === 0}
              className="flex items-center justify-between p-3 border-2 border-[color:var(--iris)] bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20 rounded-lg hover:bg-[color:var(--iris)]/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="flex items-center gap-3">
                <Icon name="document-text" className="w-5 h-5 text-[var(--iris)]" />
                <div className="text-left">
                  <div className="font-medium text-[var(--iris)] dark:text-[var(--iris)]">
                    CSV (.csv)
                  </div>
                  <div className="text-xs text-light-textSec dark:text-dark-textSec">
                    {t('csvDescription')}
                  </div>
                </div>
              </div>
              <Icon name="download" className="w-5 h-5 text-[var(--iris)]" />
            </button>

            <button
              onClick={() => handleExport('json')}
              className="flex items-center justify-between p-3 border-2 border-[color:var(--iris)] bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20 rounded-lg hover:bg-[color:var(--iris)]/20"
            >
              <div className="flex items-center gap-3">
                <Icon name="code" className="w-5 h-5 text-[var(--iris)]" />
                <div className="text-left">
                  <div className="font-medium text-[var(--iris)] dark:text-[var(--iris)]">
                    JSON (.json)
                  </div>
                  <div className="text-xs text-light-textSec dark:text-dark-textSec">
                    {t('jsonDescription')}
                  </div>
                </div>
              </div>
              <Icon name="download" className="w-5 h-5 text-[var(--iris)]" />
            </button>
          </div>

          {/* Info */}
          <div className="flex items-start gap-2 p-3 bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20 rounded-lg">
            <Icon name="info" className="w-5 h-5 text-[var(--iris)] flex-shrink-0 mt-0.5" />
            <div className="text-sm text-[var(--iris)] dark:text-[var(--iris)]">
              {t('exportInfo', { count: data.length })}
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
};
