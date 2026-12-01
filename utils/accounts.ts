/**
 * Подбор служебных счетов для автопроводок.
 *
 * Счёт для автопроводки берётся из учётной политики. Пока он там не выбран,
 * остаётся угадывать по названию — и раньше угадывание искало только
 * английские слова: `Receivable`, `Debtor`, `Payable`, `Creditor`. План счетов
 * на русском их не содержит, поэтому срабатывал последний откат — «первый счёт
 * этого типа по возрастанию кода». Для дебиторки это обычно касса, и счета
 * покупателям списывались прямо в кассу, минуя расчёты с покупателями.
 *
 * Логика живёт здесь, а не в контексте, чтобы её можно было проверить без
 * React: `npm run check:ledger`.
 */

import { Account, AccountType } from '../types';

/** Слова в названии счёта, по которым узнаётся дебиторка. */
export const AR_NAME_HINTS = [
  'receivable', 'debtor',
  'дебитор', 'дебетор', 'покупател',
];

/** Слова в названии счёта, по которым узнаётся кредиторка. */
export const AP_NAME_HINTS = [
  'payable', 'creditor',
  'кредитор', 'поставщик',
];

/** Первый счёт нужного типа, в названии которого есть одно из слов. */
export const findByNameHint = (
  accounts: Account[],
  type: AccountType,
  hints: readonly string[]
): Account | undefined =>
  accounts.find(account => {
    if (account.type !== type) return false;
    const name = account.name.toLowerCase();
    return hints.some(hint => name.includes(hint));
  });

export interface ResolvedAccount {
  account?: Account;
  /** Чем счёт выбран: настройкой, названием или «первый такой». */
  source: 'MAPPING' | 'NAME' | 'FALLBACK' | 'NONE';
}

/**
 * Счёт из настройки, иначе по названию, иначе первый счёт нужного типа.
 *
 * `source` нужен вызывающему, чтобы предупредить о последнем варианте: он
 * почти наверняка не тот, который имел в виду пользователь.
 */
export const resolveAccount = (
  accounts: Account[],
  mappedId: string | undefined,
  type: AccountType,
  hints: readonly string[]
): ResolvedAccount => {
  const mapped = mappedId ? accounts.find(a => a.id === mappedId) : undefined;
  if (mapped) return { account: mapped, source: 'MAPPING' };

  const byName = findByNameHint(accounts, type, hints);
  if (byName) return { account: byName, source: 'NAME' };

  const fallback = accounts.find(a => a.type === type);
  return fallback ? { account: fallback, source: 'FALLBACK' } : { source: 'NONE' };
};

/**
 * Как документ делится на проводки, когда в нём есть НДС.
 *
 * Счёт покупателю раньше целиком падал на выручку: счёт НДС к уплате не
 * двигался вовсе, а оборот по выручке был завышен на сумму налога.
 */
export const splitDocumentTotal = (total: number, taxAmount: number) => {
  const tax = Math.round((taxAmount || 0) * 100) / 100;
  return { net: Math.round((total - tax) * 100) / 100, tax };
};

/**
 * Счёт основных средств для покупки и амортизации ОС.
 *
 * Раньше искался любой счёт, в названии которого есть «ОС», без проверки
 * типа. В плане «1600 Основные средства / 5200 Амортизация ОС» первым
 * подходил расходный счёт амортизации, и покупка ОС уходила в расходы.
 * Теперь — только активы; счета амортизации исключены; при отсутствии
 * подсказки в названии — код 01… или 16…; иначе ничего (без «первого актива»,
 * которым оказывалась касса).
 */
export const FIXED_ASSET_NAME_HINTS = ['основн', 'fixed asset', 'property, plant', 'оборудован'];

const isDepreciationName = (name: string) => /аморт|depreci/i.test(name);

export const findFixedAssetAccount = (accounts: Account[]): Account | undefined => {
  const candidates = accounts.filter(a => a.type === 'ASSET' && !isDepreciationName(a.name));
  return findByNameHint(candidates, 'ASSET', FIXED_ASSET_NAME_HINTS)
    ?? candidates.find(a => /^(01|16)/.test((a.code || '').trim()));
};

/** Счёт расходов на амортизацию: из учётной политики, иначе по названию. */
export const findDepreciationExpenseAccount = (accounts: Account[], mappedId?: string): Account | undefined =>
  (mappedId ? accounts.find(a => a.id === mappedId && a.type === 'EXPENSE') : undefined)
    ?? accounts.find(a => a.type === 'EXPENSE' && isDepreciationName(a.name));

/** Слова, по которым узнаются касса и банк (казначейство, оплаты). */
export const CASH_NAME_HINTS = ['касс', 'cash', 'kassa'];
export const BANK_NAME_HINTS = ['банк', 'bank', 'расчётн', 'расчетн'];

/**
 * Денежные счета для казначейства. Раньше касса искалась только по латинице
 * («kassa», «cash»), и русская «Касса» не находилась — ликвидность была 0.
 * Касса из учётной политики считается кассой всегда.
 */
export const splitCashAndBank = (accounts: Account[], defaultCashId?: string) => {
  const assets = accounts.filter(a => a.type === 'ASSET');
  const hasHint = (a: Account, hints: readonly string[]) =>
    hints.some(hint => a.name.toLowerCase().includes(hint));
  const cash = assets.filter(a => a.id === defaultCashId || hasHint(a, CASH_NAME_HINTS));
  const bank = assets.filter(a =>
    !cash.includes(a) && (hasHint(a, BANK_NAME_HINTS) || (a.code || '').trim().startsWith('102'))
  );
  return { cash, bank };
};
