/**
 * Документ «Ввод начальных остатков» (MIGRATION_SPEC.md 2).
 *
 * Клиент приходит с остатками из прежней программы. Форма принимает их
 * построчно и не даёт провести, пока дебет не сошёлся с кредитом: это
 * единственная проверка, которая ловит кривую выгрузку до того, как она
 * попадёт в учёт.
 */

import React, { useMemo, useRef, useState } from 'react';
import { Account } from '../../../types';
import { Icon } from '../../../components/Icons';
import { Button } from '../../../components/Button';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';
import {
  OPENING_ACCOUNT_CODE,
  openingTotals,
  validateOpeningBalances,
  type OpeningBalanceLine,
} from '../../../utils/ledger';
import { parseOpeningRows, readTableFile } from '../../../utils/importTable';
import { todayISO } from '../../../utils/dates';

interface OpeningBalancesFormProps {
  accounts: Account[];
  /** Уже проведённый документ, если он есть. */
  existing: { date: string; lines: OpeningBalanceLine[] } | null;
  onPost: (date: string, lines: OpeningBalanceLine[], replace: boolean) => void;
  currency?: string;
}

const emptyLine = (): OpeningBalanceLine => ({ accountId: '', debit: 0, credit: 0 });

const today = () => todayISO();

export const OpeningBalancesForm: React.FC<OpeningBalancesFormProps> = ({
  accounts,
  existing,
  onPost,
  currency = 'TMT',
}) => {
  const { t } = useLanguage();
  const [date, setDate] = useState(existing?.date ?? today());
  const [lines, setLines] = useState<OpeningBalanceLine[]>(
    existing && existing.lines.length > 0
      ? existing.lines
      : [emptyLine(), emptyLine(), emptyLine()]
  );
  const [showErrors, setShowErrors] = useState(false);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  /** Служебный счёт из списка убран: остатки вводятся против него, а не на него. */
  const selectable = useMemo(
    () => accounts
      .filter(account => account.code !== OPENING_ACCOUNT_CODE)
      .sort((a, b) => a.code.localeCompare(b.code)),
    [accounts]
  );

  const totals = useMemo(() => openingTotals(lines), [lines]);
  const errors = useMemo(() => validateOpeningBalances(lines, accounts), [lines, accounts]);

  const update = (index: number, patch: Partial<OpeningBalanceLine>) =>
    setLines(prev => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));

  const addLine = () => setLines(prev => [...prev, emptyLine()]);
  const removeLine = (index: number) =>
    setLines(prev => (prev.length > 1 ? prev.filter((_, i) => i !== index) : [emptyLine()]));

  /** Весь план счетов строками — чтобы не выбирать каждый счёт вручную. */
  const fillFromChart = () =>
    setLines(selectable.map(account => ({ accountId: account.id, debit: 0, credit: 0 })));

  /**
   * Остатки обычно уже лежат в выгрузке из прежней программы. Файл читается
   * тем же разбором, что и остальной импорт: счета ищутся по коду, а строки с
   * непонятным счётом показываются человеку, а не пропадают молча.
   */
  const loadFromFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    try {
      const rows = await readTableFile(file);
      const result = parseOpeningRows(rows, accounts);
      setFileErrors(
        result.errors.map(error =>
          t('opening.file_row', {
            row: error.row,
            message: error.code ? t(error.code, error.params) : error.message,
          })
        )
      );
      if (result.rows.length > 0) {
        setLines(result.rows);
        setShowErrors(false);
      }
    } catch (error: any) {
      setFileErrors([error?.message ?? t('opening.file_unreadable')]);
    }
  };

  const handlePost = () => {
    if (errors.length > 0) {
      setShowErrors(true);
      return;
    }
    onPost(date, lines.filter(line => line.accountId && (line.debit || line.credit)), Boolean(existing));
  };

  const money = (value: number) => formatCurrency(value, currency);

  const cell =
    'w-full bg-[var(--bg-canvas)] border border-[var(--border-hair)] rounded-lg px-3 py-2 ' +
    'text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)] text-sm';

  return (
    <div className="space-y-5">
      {existing && (
        <div className="flex items-start gap-3 rounded-xl border border-[color:var(--amber)]/35 bg-[color:var(--amber)]/10 p-4 text-sm text-[var(--text-1)]">
          <Icon name="clock" className="w-5 h-5 shrink-0 text-[var(--amber)]" />
          <div>
            <div className="font-semibold">
              {t('opening.existing.title', { date: existing.date })}
            </div>
            <div className="text-[var(--text-2)]">
              {t('opening.existing.desc', { count: existing.lines.length })}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
            {t('opening.date')}
          </label>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className={`${cell} w-48`}
          />
        </div>
        <Button variant="secondary" size="sm" onClick={fillFromChart}>
          {t('opening.fill_chart')}
        </Button>
        <Button variant="secondary" size="sm" icon="plus" onClick={addLine}>
          {t('opening.add_line')}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
          {t('opening.load_file')}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".xlsx, .xls, .csv"
          className="hidden"
          onChange={loadFromFile}
        />
      </div>

      {fileErrors.length > 0 && (
        <ul className="rounded-xl border border-[color:var(--amber)]/35 bg-[color:var(--amber)]/10 p-4 space-y-1 text-sm text-[var(--text-1)] max-h-48 overflow-y-auto">
          <li className="font-semibold">{t('opening.file_errors')}</li>
          {fileErrors.slice(0, 50).map((error, index) => (
            <li key={index}>• {error}</li>
          ))}
        </ul>
      )}

      <div className="overflow-x-auto rounded-xl border border-[var(--border-hair)]">
        <table className="w-full text-sm">
          <thead className="bg-[var(--bg-sunken)] text-[var(--text-2)]">
            <tr>
              <th className="text-left font-semibold px-3 py-2 w-[46%]">{t('opening.account')}</th>
              <th className="text-right font-semibold px-3 py-2">{t('accounting.debit')}</th>
              <th className="text-right font-semibold px-3 py-2">{t('accounting.credit')}</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index} className="border-t border-[var(--border-hair)]">
                <td className="px-3 py-2">
                  <select
                    value={line.accountId}
                    onChange={e => update(index, { accountId: e.target.value })}
                    className={cell}
                  >
                    <option value="">{t('opening.select_account')}</option>
                    {selectable.map(account => (
                      <option key={account.id} value={account.id}>
                        {account.code} — {account.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={line.debit || ''}
                    onChange={e => update(index, { debit: Number(e.target.value) || 0, credit: 0 })}
                    className={`${cell} text-right font-mono`}
                  />
                </td>
                <td className="px-3 py-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={line.credit || ''}
                    onChange={e => update(index, { credit: Number(e.target.value) || 0, debit: 0 })}
                    className={`${cell} text-right font-mono`}
                  />
                </td>
                <td className="px-3 py-2 text-center">
                  <button
                    type="button"
                    onClick={() => removeLine(index)}
                    aria-label={t('opening.remove_line')}
                    className="text-[var(--text-3)] hover:text-[var(--coral)] transition-colors"
                  >
                    <Icon name="close" className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-[var(--bg-sunken)]">
            <tr className="border-t-2 border-[var(--border-hair)] font-semibold">
              <td className="px-3 py-2 text-[var(--text-2)]">{t('common.total')}</td>
              <td className="px-3 py-2 text-right font-mono">{money(totals.debit)}</td>
              <td className="px-3 py-2 text-right font-mono">{money(totals.credit)}</td>
              <td />
            </tr>
            <tr>
              <td className="px-3 pb-3 text-[var(--text-2)]">{t('opening.difference')}</td>
              <td
                colSpan={2}
                className={`px-3 pb-3 text-right font-mono ${
                  totals.balanced ? 'text-[var(--mint,#2fa98c)]' : 'text-[var(--coral)]'
                }`}
              >
                {totals.balanced ? t('opening.balanced') : money(totals.difference)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {showErrors && errors.length > 0 && (
        <ul className="rounded-xl border border-[color:var(--coral)]/35 bg-[color:var(--coral)]/10 p-4 space-y-1 text-sm text-[var(--coral)]">
          {errors.map((error, index) => (
            <li key={index}>• {t(error.code, error.params)}</li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-3)] max-w-xl">
          {t('opening.hint', { code: OPENING_ACCOUNT_CODE })}
        </p>
        <Button onClick={handlePost} disabled={!totals.balanced || totals.filled === 0}>
          {existing ? t('opening.repost') : t('opening.post')}
        </Button>
      </div>
    </div>
  );
};
