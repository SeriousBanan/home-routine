import { apiRequest } from './client';
import type { Id } from './types';

// Completions made while offline are persisted here and replayed later.
const STORAGE_KEY = 'completion_queue';

export interface QueueItem {
  taskId: string;
  completedAt: string;
}

function readQueue(): QueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const items: QueueItem[] = [];
    for (const entry of parsed) {
      if (typeof entry === 'object' && entry !== null && 'taskId' in entry && 'completedAt' in entry) {
        const candidate = entry as { taskId: unknown; completedAt: unknown };
        if (typeof candidate.taskId === 'string' && typeof candidate.completedAt === 'string') {
          items.push({ taskId: candidate.taskId, completedAt: candidate.completedAt });
        }
      }
    }
    return items;
  } catch {
    return [];
  }
}

function writeQueue(items: QueueItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage unavailable — the completion simply won't survive a crash.
  }
}

export function enqueueCompletion(taskId: Id, completedAt?: string): void {
  const item: QueueItem = {
    taskId: String(taskId),
    completedAt: completedAt ?? new Date().toISOString(),
  };
  writeQueue([...readQueue(), item]);
}

export function dequeueCompletion(taskId: string, completedAt?: string): void {
  writeQueue(readQueue().filter(item =>
    !(item.taskId === taskId && (completedAt === undefined || item.completedAt === completedAt)),
  ));
}

export function clearQueue(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // nothing to clear
  }
}

/**
 * Replays queued completions: POST /api/tasks/{id}/complete {completed_at}.
 * Returns how many items were removed from the queue. Stops on 401 (session
 * gone — retried after the next sign-in) and on network/server errors so the
 * remaining items retry on the next tick. 404/409 (and other unrecoverable
 * 4xx) drop the item silently — the task no longer accepts completions.
 */
export async function flushQueue(): Promise<number> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  const items = readQueue();
  if (items.length === 0) return 0;

  let removed = 0;
  for (const item of items) {
    try {
      const res = await apiRequest(`/tasks/${item.taskId}/complete`, {
        method: 'POST',
        body: { completed_at: item.completedAt },
      });
      if (res.ok) {
        dequeueCompletion(item.taskId, item.completedAt);
        removed++;
        continue;
      }
      if (res.status === 404 || res.status === 409) {
        // Task deleted server-side — drop silently.
        dequeueCompletion(item.taskId, item.completedAt);
        removed++;
        continue;
      }
      if (res.status === 401) break;
      if (res.status >= 400 && res.status < 500) {
        // Permanent client error (poison item) — drop it.
        dequeueCompletion(item.taskId, item.completedAt);
        removed++;
        continue;
      }
      break; // 5xx — retry on the next tick
    } catch {
      // Network failure or expired session — retry on the next tick.
      break;
    }
  }
  return removed;
}
