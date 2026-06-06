import { Icon } from '../Icons';

interface TaskCueChipProps {
  label: string;
  isExiting?: boolean;
}

export function TaskCueChip({ label, isExiting = false }: TaskCueChipProps) {
  return (
    <div
      className={`task-cue mt-2 inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-hair)] bg-[color:rgba(91,107,255,0.1)] px-3 py-1 text-xs text-[var(--iris)] ${
        isExiting ? 'task-cue-exit' : 'task-cue-enter'
      }`}
    >
      <Icon name="clock" className="h-3.5 w-3.5" />
      <span>{label}</span>
    </div>
  );
}
