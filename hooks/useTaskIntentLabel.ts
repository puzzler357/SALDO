import { useMemo } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { getDockTaskLabelKey } from '../utils/taskIntents';
import type { DockTaskIntent } from '../utils/taskIntents';

export const useTaskIntentLabel = (taskIntent?: DockTaskIntent): string => {
  const { t } = useLanguage();

  return useMemo(() => {
    const labelKey = getDockTaskLabelKey(taskIntent);
    return labelKey ? t(labelKey) : '';
  }, [taskIntent, t]);
};
