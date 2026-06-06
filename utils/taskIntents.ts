export type DockTaskIntent =
  | 'invoice-drafts'
  | 'unreconciled-transactions'
  | 'bills-to-pay'
  | 'po-to-convert'
  | 'all-tasks';

export const INVOICE_DRAFTS_INTENT: DockTaskIntent = 'invoice-drafts';
export const UNRECONCILED_TRANSACTIONS_INTENT: DockTaskIntent = 'unreconciled-transactions';
export const BILLS_TO_PAY_INTENT: DockTaskIntent = 'bills-to-pay';
export const PO_TO_CONVERT_INTENT: DockTaskIntent = 'po-to-convert';
export const ALL_TASKS_INTENT: DockTaskIntent = 'all-tasks';

export interface DockTaskLocationState {
  taskIntent?: DockTaskIntent;
}

const TASK_INTENT_LABEL_KEY: Record<DockTaskIntent, string> = {
  [INVOICE_DRAFTS_INTENT]: 'dock.invoice_drafts',
  [UNRECONCILED_TRANSACTIONS_INTENT]: 'dock.unreconciled',
  [BILLS_TO_PAY_INTENT]: 'dock.bills_to_pay',
  [PO_TO_CONVERT_INTENT]: 'dock.po_to_convert',
  [ALL_TASKS_INTENT]: 'dock.all_tasks_label',
};

export const getDockTaskLabelKey = (taskIntent?: DockTaskIntent): string | undefined => {
  if (!taskIntent) return undefined;
  return TASK_INTENT_LABEL_KEY[taskIntent];
};
