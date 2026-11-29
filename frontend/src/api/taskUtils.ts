import type { BoardResponse, TaskState } from './types';

const DAY_MS = 86_400_000;

/** Local optimistic state right after tapping "complete". */
export function optimisticComplete(task: TaskState, completedAt: Date): TaskState {
  return {
    ...task,
    status: 'ok',
    days_overdue: 0,
    last_completed_at: completedAt.toISOString(),
    due_at: new Date(completedAt.getTime() + task.period_days * DAY_MS).toISOString(),
  };
}

/** Immutably replaces one task inside a board snapshot. */
export function applyTaskToBoard(
  board: BoardResponse,
  taskId: string,
  updater: (task: TaskState) => TaskState,
): BoardResponse {
  return {
    ...board,
    rooms: board.rooms.map(room => ({
      ...room,
      tasks: room.tasks.map(task => (String(task.id) === taskId ? updater(task) : task)),
    })),
  };
}
