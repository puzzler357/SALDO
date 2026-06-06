import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { DockTaskIntent, DockTaskLocationState } from '../utils/taskIntents';
import {
  INVOICE_DRAFTS_INTENT,
  UNRECONCILED_TRANSACTIONS_INTENT,
  BILLS_TO_PAY_INTENT,
  PO_TO_CONVERT_INTENT,
  ALL_TASKS_INTENT,
} from '../utils/taskIntents';

export const useDockTaskIntent = (): DockTaskIntent | undefined => {
  const location = useLocation();
  const navigate = useNavigate();
  const state = (location.state ?? null) as DockTaskLocationState | Record<string, unknown> | null;
  const rawTaskIntent = (state as DockTaskLocationState | null)?.taskIntent;

  // Type guard: only allow known intents
  const validIntents: DockTaskIntent[] = [
    INVOICE_DRAFTS_INTENT,
    UNRECONCILED_TRANSACTIONS_INTENT,
    BILLS_TO_PAY_INTENT,
    PO_TO_CONVERT_INTENT,
    ALL_TASKS_INTENT,
  ];
  function isDockTaskIntent(value: unknown): value is DockTaskIntent {
    return typeof value === 'string' && validIntents.includes(value as DockTaskIntent);
  }

  const taskIntent = isDockTaskIntent(rawTaskIntent) ? rawTaskIntent : undefined;

  useEffect(() => {
    // If there was an invalid taskIntent, also strip it from state
    if (!rawTaskIntent || !state || typeof state !== 'object') return;

    const { taskIntent: _ignored, ...rest } = state as Record<string, unknown>;
    const nextState = Object.keys(rest).length > 0 ? rest : null;

    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: nextState,
    });
  }, [location.hash, location.pathname, location.search, navigate, state, taskIntent]);

  return taskIntent;
};
