/**
 * Проверка книг: ссылки проводок на счета, суммы и сальдо.
 *
 * Сам пересчёт сальдо живёт в `utils/ledger.ts` и используется приложением на
 * каждом рендере, поэтому здесь он не дублируется — иначе две реализации
 * однажды разошлись бы, а это ровно та ошибка, которую проверка ищет.
 */

import { Account, Transaction } from "../types";
import { computeBalances, round2 } from "./ledger";

export interface IntegrityReport {
  isValid: boolean;
  errors: string[];
  recalculatedAccounts: Account[];
}

export const checkAndFixIntegrity = (
  accounts: Account[],
  transactions: Transaction[]
): IntegrityReport => {
  const errors: string[] = [];
  const known = new Set(accounts.map(a => a.id));

  // 1. Суммы и ссылки.
  transactions.forEach(tx => {
    if (isNaN(tx.amount) || tx.amount < 0) {
      errors.push(`Проводка ${tx.id}: недопустимая сумма ${tx.amount}`);
    }
    if (!tx.debitAccountId || !tx.creditAccountId) {
      errors.push(`Проводка ${tx.id}: не указаны счета`);
    }
    // Обе половины сторно уже не влияют на сальдо, поэтому ссылки на удалённые
    // счета в них ошибкой не считаются — иначе проверка целостности жаловалась
    // бы на записи, которые ничего не двигают.
    if (tx.status === 'VOIDED' || tx.status === 'VOID') return;
    if (tx.debitAccountId && !known.has(tx.debitAccountId)) {
      errors.push(`Проводка ${tx.id}: дебетовый счёт ${tx.debitAccountId} не найден`);
    }
    if (tx.creditAccountId && !known.has(tx.creditAccountId)) {
      errors.push(`Проводка ${tx.id}: кредитовый счёт ${tx.creditAccountId} не найден`);
    }
  });

  // 2. Сальдо заново по журналу.
  const balances = computeBalances(accounts, transactions);
  const recalculatedAccounts = accounts.map(account => ({
    ...account,
    balance: balances.get(account.id) ?? 0,
  }));

  // 3. Расхождение с тем, что лежало в справочнике.
  const drifted = recalculatedAccounts.filter(
    (account, index) => Math.abs(account.balance - round2(accounts[index].balance)) > 0.001
  );
  if (drifted.length > 0) {
    errors.push(
      `Сальдо ${drifted.length} счетов расходилось с журналом и пересчитано: ` +
        drifted.map(a => a.code).join(', ')
    );
  }

  return {
    isValid: errors.length === 0,
    errors,
    recalculatedAccounts,
  };
};
