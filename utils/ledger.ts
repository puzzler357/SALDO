/**
 * Сальдо счетов считается из проводок, а не хранится отдельным числом.
 *
 * Раньше `Account.balance` жил сам по себе: его двигали на каждой операции, а
 * импорт мог записать туда что угодно. Любое расхождение между этим числом и
 * журналом оставалось незамеченным. Теперь единственный источник правды —
 * журнал проводок, а поле `balance` стало кэшем, который пересчитывается здесь
 * и сохраняется уже готовым (чтобы выгрузки и резервные копии остались
 * осмысленными).
 *
 * Начальные остатки — это тоже обычные проводки, против технического счёта
 * `000`. Поэтому пересчёт их не теряет.
 */

import { Account, AccountType, Transaction } from '../types';

/** Технический счёт, против которого вводятся начальные остатки. */
export const OPENING_ACCOUNT_CODE = '000';
export const OPENING_ACCOUNT_NAME = 'Ввод начальных остатков';
export const OPENING_ACCOUNT_TYPE: AccountType = 'EQUITY';

/** Префикс в поле «Документ» у проводок начальных остатков. */
export const OPENING_REFERENCE_PREFIX = 'ОСТ-';

/** Счета, которые растут по дебету. Остальные растут по кредиту. */
export const isDebitNatured = (type: AccountType): boolean =>
  type === 'ASSET' || type === 'EXPENSE';

export const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Насколько одна сторона проводки двигает сальдо счёта. */
export const postingEffect = (
  type: AccountType,
  side: 'DEBIT' | 'CREDIT',
  amount: number
): number => {
  const increases = isDebitNatured(type) ? 'DEBIT' : 'CREDIT';
  return side === increases ? amount : -amount;
};

/**
 * Проводка, сторнированная пользователем, в сальдо не участвует.
 *
 * Исключаются обе половины сторно: и помеченный `VOIDED` оригинал, и сама
 * обратная запись со статусом `VOID`. Пока исключался только оригинал,
 * сальдо двигалось на минус исходной суммы вместо нуля: оригинал выпадал из
 * расчёта, а обратная запись в него входила. Остальная программа — отчёты,
 * журнал, аналитика проектов — отбрасывает оба статуса, так что теперь
 * сальдо и отчёты сходятся.
 */
const counts = (tx: Transaction): boolean => tx.status !== 'VOIDED' && tx.status !== 'VOID';

export const isOpeningEntry = (tx: Transaction): boolean =>
  Boolean(tx.reference?.startsWith(OPENING_REFERENCE_PREFIX));

/**
 * Проигрывает журнал и возвращает сальдо по каждому счёту.
 * Проводки на несуществующие счета просто пропускаются — их ловит
 * `checkAndFixIntegrity`, который сообщает о них человеку.
 */
export function computeBalances(
  accounts: Account[],
  transactions: Transaction[]
): Map<string, number> {
  const types = new Map<string, AccountType>();
  const balances = new Map<string, number>();
  accounts.forEach(account => {
    types.set(account.id, account.type);
    balances.set(account.id, 0);
  });

  transactions.forEach(tx => {
    if (!counts(tx)) return;
    const amount = Number(tx.amount);
    if (!Number.isFinite(amount)) return;

    const apply = (accountId: string, side: 'DEBIT' | 'CREDIT') => {
      const type = types.get(accountId);
      if (!type) return;
      balances.set(accountId, (balances.get(accountId) ?? 0) + postingEffect(type, side, amount));
    };

    apply(tx.debitAccountId, 'DEBIT');
    apply(tx.creditAccountId, 'CREDIT');
  });

  balances.forEach((value, id) => balances.set(id, round2(value)));
  return balances;
}

/** Те же счета, но с сальдо, посчитанным по журналу. */
export function withLedgerBalances(
  accounts: Account[],
  transactions: Transaction[]
): Account[] {
  const balances = computeBalances(accounts, transactions);
  return accounts.map(account => {
    const balance = balances.get(account.id) ?? 0;
    return account.balance === balance ? account : { ...account, balance };
  });
}

/** Находит технический счёт начальных остатков, если он уже заведён. */
export const findOpeningAccount = (accounts: Account[]): Account | undefined =>
  accounts.find(account => account.code === OPENING_ACCOUNT_CODE);

/**
 * Разворачивает проведённые начальные остатки обратно в строки документа,
 * чтобы форму можно было открыть и поправить.
 */
export interface OpeningBalanceLine {
  accountId: string;
  debit: number;
  credit: number;
}

export function readOpeningBalances(
  accounts: Account[],
  transactions: Transaction[]
): { date: string; lines: OpeningBalanceLine[] } | null {
  const opening = findOpeningAccount(accounts);
  if (!opening) return null;

  const entries = transactions.filter(tx => isOpeningEntry(tx) && tx.status !== 'VOIDED');
  if (entries.length === 0) return null;

  const lines = new Map<string, OpeningBalanceLine>();
  const line = (accountId: string) => {
    const existing = lines.get(accountId);
    if (existing) return existing;
    const created = { accountId, debit: 0, credit: 0 };
    lines.set(accountId, created);
    return created;
  };

  entries.forEach(tx => {
    const amount = Number(tx.amount) || 0;
    if (tx.creditAccountId === opening.id) line(tx.debitAccountId).debit += amount;
    else if (tx.debitAccountId === opening.id) line(tx.creditAccountId).credit += amount;
  });

  return {
    date: entries.map(tx => tx.date).sort()[0],
    lines: [...lines.values()].map(item => ({
      accountId: item.accountId,
      debit: round2(item.debit),
      credit: round2(item.credit),
    })),
  };
}

export interface OpeningBalanceTotals {
  debit: number;
  credit: number;
  difference: number;
  balanced: boolean;
  filled: number;
}

/** Итоги документа. Пока дебет не сошёлся с кредитом, проводить нельзя. */
export function openingTotals(lines: OpeningBalanceLine[]): OpeningBalanceTotals {
  let debit = 0;
  let credit = 0;
  let filled = 0;

  lines.forEach(line => {
    const d = Number(line.debit) || 0;
    const c = Number(line.credit) || 0;
    debit += d;
    credit += c;
    if (line.accountId && (d !== 0 || c !== 0)) filled += 1;
  });

  debit = round2(debit);
  credit = round2(credit);
  const difference = round2(debit - credit);

  return { debit, credit, difference, balanced: Math.abs(difference) < 0.005, filled };
}

/**
 * Найденная проблема документа. Текста здесь нет: учёт не знает, на каком
 * языке сидит пользователь, поэтому отдаёт ключ словаря и подстановки, а
 * формулировку подбирает интерфейс.
 */
export interface OpeningIssue {
  code: string;
  params?: Record<string, string | number>;
}

/**
 * Проверяет документ целиком. Форма показывает находки списком, а контекст
 * отказывается проводить, пока они есть.
 */
export function validateOpeningBalances(
  lines: OpeningBalanceLine[],
  accounts: Account[]
): OpeningIssue[] {
  const errors: OpeningIssue[] = [];
  const known = new Map(accounts.map(account => [account.id, account]));
  const seen = new Set<string>();
  const opening = findOpeningAccount(accounts);

  lines.forEach((line, index) => {
    const row = index + 1;
    const debit = Number(line.debit) || 0;
    const credit = Number(line.credit) || 0;
    if (!line.accountId) {
      if (debit !== 0 || credit !== 0) {
        errors.push({ code: 'opening.issue.no_account', params: { row } });
      }
      return;
    }
    const account = known.get(line.accountId);
    if (!account) {
      errors.push({ code: 'opening.issue.unknown_account', params: { row } });
      return;
    }
    if (opening && line.accountId === opening.id) {
      errors.push({
        code: 'opening.issue.service_account',
        params: { row, code: OPENING_ACCOUNT_CODE },
      });
      return;
    }
    if (debit < 0 || credit < 0) {
      errors.push({ code: 'opening.issue.negative', params: { row } });
    }
    if (debit !== 0 && credit !== 0) {
      errors.push({ code: 'opening.issue.both_sides', params: { row, code: account.code } });
    }
    if (seen.has(line.accountId)) {
      errors.push({ code: 'opening.issue.duplicate', params: { code: account.code } });
    }
    seen.add(line.accountId);
  });

  const totals = openingTotals(lines);
  if (totals.filled === 0) {
    errors.push({ code: 'opening.issue.empty' });
  } else if (!totals.balanced) {
    errors.push({
      code: 'opening.issue.unbalanced',
      params: {
        debit: totals.debit.toFixed(2),
        credit: totals.credit.toFixed(2),
        difference: totals.difference.toFixed(2),
      },
    });
  }

  return errors;
}
