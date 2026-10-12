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
