import { Account, Transaction } from "../types";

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
  
  // 1. Verify Double Entry for all transactions (Debit == Credit is implicit in our model, 
  // but we can check if amounts are valid numbers)
  transactions.forEach(tx => {
    if (isNaN(tx.amount) || tx.amount < 0) {
      errors.push(`Transaction ${tx.id} has invalid amount: ${tx.amount}`);
    }
    if (!tx.debitAccountId || !tx.creditAccountId) {
      errors.push(`Transaction ${tx.id} is missing account IDs`);
    }
  });

  // 2. Re-calculate Account Balances from Scratch (Ledger Replay)
  // Clone accounts to avoid mutation during calculation
  const newAccounts = accounts.map(a => ({ ...a, balance: 0 }));
  const accountMap = new Map<string, Account>();
  newAccounts.forEach(a => accountMap.set(a.id, a));

  transactions.forEach(tx => {
    if (tx.status === 'VOIDED') return; // Skip voided transactions

    const debitAcc = accountMap.get(tx.debitAccountId);
    const creditAcc = accountMap.get(tx.creditAccountId);

    if (!debitAcc) {
      errors.push(`Transaction ${tx.id} references missing Debit Account ${tx.debitAccountId}`);
    } else {
      // Natural Debit Accounts (Asset, Expense): Increase on Debit
      if (['ASSET', 'EXPENSE'].includes(debitAcc.type)) {
        debitAcc.balance += tx.amount;
      } else {
        debitAcc.balance -= tx.amount;
      }
    }

    if (!creditAcc) {
      errors.push(`Transaction ${tx.id} references missing Credit Account ${tx.creditAccountId}`);
    } else {
      // Natural Credit Accounts (Liability, Equity, Revenue): Increase on Credit
      // Wait, let's stick to one consistent logic.
      // Debit increases Assets/Expenses. Credit decreases them.
      // Credit increases Liab/Equity/Revenue. Debit decreases them.
      
      // If Credit Acc is Natural Debit (e.g. Asset) -> Credit means decrease
      if (['ASSET', 'EXPENSE'].includes(creditAcc.type)) {
        creditAcc.balance -= tx.amount;
      } else {
        creditAcc.balance += tx.amount;
      }
    }
  });

  // 3. Compare with existing balances
  let driftCount = 0;
  newAccounts.forEach(newAcc => {
    const oldAcc = accounts.find(a => a.id === newAcc.id);
    if (oldAcc) {
      // Floating point comparison with epsilon
      if (Math.abs(newAcc.balance - oldAcc.balance) > 0.001) {
        driftCount++;
        // We silently fix it in the returned array, but maybe log it?
        // errors.push(`Account ${newAcc.code} drifted. Old: ${oldAcc.balance}, New: ${newAcc.balance}`);
      }
    }
  });

  if (driftCount > 0) {
    errors.push(`Found ${driftCount} accounts with balance drift. Recalculated successfully.`);
  }

  // Round all balances to 2 decimals to avoid floating point weirdness
  newAccounts.forEach(a => {
    a.balance = Math.round(a.balance * 100) / 100;
  });

  return {
    isValid: errors.length === 0, // Valid if no structural errors. Drift is "fixable"
    errors,
    recalculatedAccounts: newAccounts
  };
};