import { Chip } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { TaskState } from '../api/types';

const DAY_MS = 86_400_000;

/** Whole days until the due date; negative/zero means today or past. */
export function daysUntil(iso: string | null): number | null {
  if (iso === null) return null;
  const diff = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diff)) return null;
  return Math.ceil(diff / DAY_MS);
}

export default function StatusChip({ task }: { task: TaskState }) {
  const { t } = useTranslation();

  if (!task.active) {
    return <Chip size="small" variant="outlined" label={t('board.paused')} />;
  }
  if (task.status === 'due') {
    if (task.days_overdue > 0) {
      return <Chip size="small" color="error" label={t('board.daysOverdue', { count: task.days_overdue })} />;
    }
    return <Chip size="small" color="warning" label={t('board.dueToday')} />;
  }
  const left = daysUntil(task.due_at);
  if (left === null || left <= 0) {
    return <Chip size="small" color="warning" label={t('board.dueToday')} />;
  }
  return <Chip size="small" color="success" label={t('board.daysLeft', { count: left })} />;
}
