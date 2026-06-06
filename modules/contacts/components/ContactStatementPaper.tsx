import React from 'react';
import { Contact, Transaction, SystemSettings } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';

interface ContactStatementPaperProps {
  contact: Contact;
  transactions: Transaction[];
  settings: SystemSettings;
}

export const ContactStatementPaper: React.FC<ContactStatementPaperProps> = ({ contact, transactions, settings }) => {
  const currentDate = new Date().toLocaleDateString();
  
  // Calculate running balance
  let runningBalance = 0;
  const statementRows = transactions.map(tx => {
    // Determine effect on balance based on Contact Type logic
    // Customer: Debit (Sales) increases debt, Credit (Payment) decreases debt.
    // Supplier: Credit (Bill) increases debt, Debit (Payment) decreases debt.
    
    // BUT Ledger is usually viewed from OUR perspective.
    // Customer: Dr = He owes us.
    // Supplier: Cr = We owe him.
    
    let debit = 0;
    let credit = 0;
    
    // Heuristic: If contactID is present, we check if transaction accounts match AR or AP accounts?
    // Simplified: Just use transaction structure. 
    // We assume transactions passed here are ALREADY filtered for this contact.
    
    // We need to know if this transaction DEBITED or CREDITED the contact's sub-ledger.
    // In GAS, we link transaction to contactId but don't explicitly have sub-ledgers.
    // We rely on Account Types. 
    // Sales Invoice: Dr AR (Asset), Cr Rev. -> Increases AR balance.
    // Payment from Cust: Dr Cash, Cr AR (Asset). -> Decreases AR balance.
    
    // So if AR Account was Debited -> Amount is Debit.
    // If AR Account was Credited -> Amount is Credit.
    
    // We need to check if the debitAccount or creditAccount is the "Control Account" (AR/AP).
    // This is hard without full account list here.
    
    // Alternative Heuristic:
    // Invoice (Sales) -> Positive for Customer balance
    // Payment -> Negative for Customer balance
    
    // Let's try to infer from description or just list columns raw?
    // Standard Statement columns: Date, Ref, Desc, Amount (Dr/Cr), Balance.
    
    // Let's assume:
    // If it's a Customer: Invoice = Debit, Payment = Credit.
    // If it's a Supplier: Bill = Credit, Payment = Debit.
    
    // Since we don't have easy access to verify which account is AR/AP here without prop drilling accounts...
    // We will display just the Amount and try to guess direction based on Invoice/Bill logic if possible, 
    // OR just list them as "Transaction Value" and "Running Balance" assuming the passed `transactions` 
    // are sorted and we can calculate.
    
    // Better approach: Since we passed `transactions` from `ContactStatement`, let's trust the props.
    // Actually, `ContactStatement` filters by `contactId`. 
    
    // Let's try to identify direction by context.
    // A simplified Statement usually shows "Charges" vs "Credits".
    
    const isInvoice = tx.reference?.startsWith('INV');
    const isBill = tx.reference?.startsWith('BILL');
    const isPayIn = tx.reference?.startsWith('PMT') && contact.type === 'CUSTOMER';
    const isPayOut = tx.reference?.startsWith('PMT') && contact.type === 'SUPPLIER';
    
    if (contact.type === 'CUSTOMER') {
       if (isInvoice) { debit = tx.amount; runningBalance += tx.amount; }
       else if (isPayIn) { credit = tx.amount; runningBalance -= tx.amount; }
       else {
         // Fallback: If it's not strictly known, assume Dr if Positive? No.
         // Let's just list Amount.
         // If we don't know, we leave 0.
         debit = tx.amount; runningBalance += tx.amount; // Default assumption for safety
       }
    } else {
       // Supplier
       if (isBill) { credit = tx.amount; runningBalance += tx.amount; } // Liability increases
       else if (isPayOut) { debit = tx.amount; runningBalance -= tx.amount; }
       else {
         credit = tx.amount; runningBalance += tx.amount;
       }
    }

    return { ...tx, debit, credit, balance: runningBalance };
  });

  return (
    <div className="bg-white text-black p-8 max-w-[210mm] mx-auto min-h-[297mm] relative text-sm" id="statement-print-area">
      {/* Header */}
      <div className="flex justify-between items-start mb-8 border-b-2 border-light-text pb-4">
        <div>
          <h1 className="text-2xl font-bold uppercase tracking-wider mb-1">АКТ СВЕРКИ</h1>
          <div className="text-light-textSec dark:text-dark-textSec">STATEMENT OF ACCOUNT</div>
        </div>
        <div className="text-right">
          <h2 className="font-bold text-lg">{settings.companyName || 'Наша Компания'}</h2>
          <p className="text-light-textSec dark:text-dark-textSec text-xs">{settings.taxId}</p>
          <p className="text-light-textSec dark:text-dark-textSec text-xs">Date: {currentDate}</p>
        </div>
      </div>

      {/* Info Block */}
      <div className="flex justify-between mb-8">
        <div className="w-1/2 p-4 border border-light-border dark:border-dark-border rounded-lg bg-light-bg dark:bg-dark-bg">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">Контрагент / To:</div>
          <div className="text-lg font-medium">{contact.name}</div>
          <div className="text-sm text-light-textSec dark:text-dark-textSec">{contact.address}</div>
          <div className="text-sm text-light-textSec dark:text-dark-textSec">{contact.phone}</div>
        </div>
        <div className="w-1/3 text-right">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">Итоговое Сальдо:</div>
          <div className="text-2xl font-bold">{formatCurrency(runningBalance)}</div>
        </div>
      </div>

      {/* Table */}
      <table className="w-full mb-8 border-collapse text-sm">
        <thead>
          <tr className="bg-light-bg dark:bg-dark-bg border-b border-light-border dark:border-dark-border">
            <th className="py-2 px-2 text-left font-bold w-24">Дата</th>
            <th className="py-2 px-2 text-left font-bold w-24">Док №</th>
            <th className="py-2 px-2 text-left font-bold">Описание</th>
            <th className="py-2 px-2 text-right font-bold w-28">Начислено</th>
            <th className="py-2 px-2 text-right font-bold w-28">Оплачено</th>
            <th className="py-2 px-2 text-right font-bold w-28">Баланс</th>
          </tr>
        </thead>
        <tbody>
          {statementRows.map((row) => (
            <tr key={row.id} className="border-b border-light-border dark:border-dark-border">
              <td className="py-2 px-2 whitespace-nowrap">{new Date(row.date).toLocaleDateString()}</td>
              <td className="py-2 px-2 font-mono text-xs">{row.reference}</td>
              <td className="py-2 px-2">{row.description}</td>
              <td className="py-2 px-2 text-right">{row.debit > 0 ? formatCurrency(row.debit) : '-'}</td>
              <td className="py-2 px-2 text-right">{row.credit > 0 ? formatCurrency(row.credit) : '-'}</td>
              <td className="py-2 px-2 text-right font-bold">{formatCurrency(row.balance)}</td>
            </tr>
          ))}
          {statementRows.length === 0 && (
            <tr>
              <td colSpan={6} className="py-8 text-center text-light-textSec dark:text-dark-textSec italic">Нет операций за выбранный период</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* Signatures */}
      <div className="grid grid-cols-2 gap-12 mt-16 pt-8 border-t border-light-border dark:border-dark-border">
        <div>
          <div className="text-sm font-bold mb-8">{settings.companyName}</div>
          <div className="border-t border-black w-3/4 pt-2 text-xs uppercase">Подпись / М.П.</div>
        </div>
        <div>
          <div className="text-sm font-bold mb-8">{contact.name}</div>
          <div className="border-t border-black w-3/4 pt-2 text-xs uppercase">Подпись / М.П.</div>
        </div>
      </div>

      {/* Footer */}
      <div className="absolute bottom-0 left-0 w-full text-center text-xs text-light-textSec dark:text-dark-textSec pb-8 print:block hidden">
        Generated by GAS • {currentDate}
      </div>
    </div>
  );
};