import React, { useState } from 'react';
import { Employee } from '../../../types';

interface PieceRateModalProps {
  employees: Employee[];
  onConfirm: (units: Record<string, number>) => void;
  onCancel: () => void;
}

export const PieceRateModal: React.FC<PieceRateModalProps> = ({ employees, onConfirm, onCancel }) => {
  const [units, setUnits] = useState<Record<string, string>>(
    Object.fromEntries(employees.map(e => [e.id, '']))
  );

  const handleConfirm = () => {
    const parsed: Record<string, number> = {};
    for (const emp of employees) {
      const val = Number(units[emp.id]);
      if (isNaN(val) || val < 0) return;
      parsed[emp.id] = val;
    }
    onConfirm(parsed);
  };

  const allFilled = employees.every(e => units[e.id] !== '' && !isNaN(Number(units[e.id])) && Number(units[e.id]) >= 0);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-[var(--bg-surface)] rounded-xl shadow-xl w-full max-w-lg">
        <div className="p-6 border-b border-[var(--border-hair)]">
          <h2 className="text-xl font-bold text-[var(--text-1)]">
            Сдельные сотрудники — введите выработку
          </h2>
          <p className="text-sm text-[var(--text-2)] mt-1">
            Укажите количество единиц, выполненных каждым сотрудником за период
          </p>
        </div>

        <div className="p-6 space-y-4 max-h-96 overflow-y-auto">
          {employees.map(emp => {
            const qty = Number(units[emp.id]) || 0;
            const rate = emp.pieceRate ?? 0;
            const amount = qty * rate;
            return (
              <div key={emp.id} className="flex items-center gap-4 p-3 bg-[var(--bg-sunken)] rounded-lg">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-[var(--text-1)] truncate">
                    {emp.firstName} {emp.lastName}
                  </p>
                  <p className="text-xs text-[var(--text-2)]">
                    {emp.position} • {rate.toLocaleString('ru-RU', { minimumFractionDigits: 2 })} ТМТ/ед
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={units[emp.id]}
                    onChange={e => setUnits(prev => ({ ...prev, [emp.id]: e.target.value }))}
                    placeholder="0"
                    className="w-24 bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg px-3 py-1.5 text-right font-mono text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
                  />
                  <span className="text-xs text-[var(--text-2)] w-6">ед</span>
                </div>
                {qty > 0 && (
                  <div className="text-right w-28">
                    <p className="text-sm font-semibold text-[var(--mint)] font-mono">
                      = {amount.toLocaleString('ru-RU', { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-xs text-[var(--text-2)]">ТМТ</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="p-6 border-t border-[var(--border-hair)]">
          <div className="flex justify-between items-center mb-4">
            <span className="text-sm text-[var(--text-2)]">Итого к выплате (сдельные):</span>
            <span className="text-lg font-bold text-[var(--text-1)] font-mono">
              {employees.reduce((sum, emp) => {
                const qty = Number(units[emp.id]) || 0;
                return sum + qty * (emp.pieceRate ?? 0);
              }, 0).toLocaleString('ru-RU', { minimumFractionDigits: 2 })} ТМТ
            </span>
          </div>
          <div className="flex gap-3 justify-end">
            <button
              onClick={onCancel}
              className="px-4 py-2 rounded-lg border border-[var(--border-hair)] text-[var(--text-1)] hover:bg-[var(--bg-sunken)] transition-colors"
            >
              Отмена
            </button>
            <button
              onClick={handleConfirm}
              disabled={!allFilled}
              className="px-4 py-2 rounded-lg bg-[var(--iris)] hover:bg-[var(--iris-hover,#4a5ae8)] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium transition-colors"
            >
              Начислить зарплату
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
