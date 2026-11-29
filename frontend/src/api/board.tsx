import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSnackbar } from '../components/Snackbar';
import { errMessage } from '../utils/format';
import { useAuth } from './auth';
import { ApiError, apiFetch, apiRequest, extractDetail } from './client';
import { dequeueCompletion, enqueueCompletion, flushQueue } from './offlineQueue';
import { applyTaskToBoard, optimisticComplete } from './taskUtils';
import { useBoardPolling } from './useBoardPolling';
import type { BoardResponse, Id, Room, TaskState } from './types';

export interface TaskMutationData {
  name: string;
  period_days: number;
  assigned_to: Id | null;
  active: boolean;
}

interface BoardContextValue {
  board: BoardResponse | null;
  loading: boolean;
  error: string | null;
  online: boolean;
  reload: () => Promise<void>;
  completeTask: (taskId: Id) => Promise<TaskState | null>;
  createRoom: (name: string) => Promise<void>;
  updateRoom: (roomId: Id, patch: { name?: string; sort_order?: number }) => Promise<void>;
  deleteRoom: (roomId: Id) => Promise<void>;
  createTask: (roomId: Id, data: TaskMutationData) => Promise<void>;
  updateTask: (taskId: Id, data: TaskMutationData) => Promise<void>;
  deleteTask: (taskId: Id) => Promise<void>;
}

const BoardContext = createContext<BoardContextValue | null>(null);

export function useBoard(): BoardContextValue {
  const ctx = useContext(BoardContext);
  if (ctx === null) throw new Error('useBoard must be used within BoardProvider');
  return ctx;
}

export default function BoardProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const auth = useAuth();
  const householdId = auth.currentHousehold?.id ?? null;

  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState<boolean>(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const etagRef = useRef<string | null>(null);
  // Latest household id — guards against a stale in-flight response landing
  // after the user has already switched households.
  const householdIdRef = useRef<Id | null>(householdId);
  householdIdRef.current = householdId;

  // Conditional GET with If-None-Match: a 304 leaves the state untouched.
  const fetchBoard = useCallback(async (force: boolean): Promise<boolean> => {
    if (householdId === null) return false;
    if (force) etagRef.current = null;
    const res = await apiRequest(`/households/${householdId}/board`, {
      headers: etagRef.current !== null ? { 'If-None-Match': etagRef.current } : undefined,
    });
    if (res.status === 304) return false;
    if (!res.ok) throw new ApiError(res.status, await extractDetail(res));
    const data = (await res.json()) as BoardResponse;
    if (householdIdRef.current === null || String(householdIdRef.current) !== String(householdId)) {
      // A different household (or none) is active now — discard this stale snapshot.
      return false;
    }
    const etag = res.headers.get('ETag');
    if (etag !== null) etagRef.current = etag;
    setBoard(data);
    return true;
  }, [householdId]);

  // Load the board whenever the active household changes.
  useEffect(() => {
    if (householdId === null) {
      setBoard(null);
      setError(null);
      etagRef.current = null;
      setLoading(false);
      return;
    }
    let cancelled = false;
    setBoard(null);
    setError(null);
    etagRef.current = null;
    setLoading(true);
    fetchBoard(true)
      .catch((err: unknown) => {
        if (!cancelled) setError(errMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [householdId, fetchBoard]);

  const reload = useCallback(async (): Promise<void> => {
    if (householdId === null) return;
    try {
      await fetchBoard(true);
      setError(null);
    } catch (err) {
      setError(errMessage(err));
    }
  }, [householdId, fetchBoard]);

  const poll = useCallback(async (): Promise<void> => {
    if (householdId === null || document.hidden) return;
    try {
      await fetchBoard(false);
      setError(null);
    } catch (err) {
      setError(errMessage(err));
    }
  }, [householdId, fetchBoard]);

  useBoardPolling(poll, 45_000);

  // Track connectivity; going online also kicks the offline queue flusher.
  useEffect(() => {
    const handleOnline = (): void => {
      setOnline(true);
      if (auth.status !== 'authed') return;
      void (async () => {
        const synced = await flushQueue();
        if (synced > 0) {
          try {
            await fetchBoard(true);
          } catch {
            // The next poll will catch up.
          }
        }
      })();
    };
    const handleOffline = (): void => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [auth.status, fetchBoard]);

  // Replay queued completions on start and every 30 seconds.
  useEffect(() => {
    if (auth.status !== 'authed') return;
    const runFlush = (): void => {
      void (async () => {
        const synced = await flushQueue();
        if (synced > 0) {
          try {
            await fetchBoard(true);
          } catch {
            // The next poll will catch up.
          }
        }
      })();
    };
    runFlush();
    const intervalId = window.setInterval(runFlush, 30_000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [auth.status, fetchBoard]);

  const completeTask = useCallback(async (taskId: Id): Promise<TaskState | null> => {
    const taskIdStr = String(taskId);
    const completedAt = new Date();
    const completedAtIso = completedAt.toISOString();
    // 1. Optimistic local update: mark done and push the due date one period out.
    setBoard(prev =>
      prev === null ? prev : applyTaskToBoard(prev, taskIdStr, task => optimisticComplete(task, completedAt)),
    );
    // 2. Persist immediately so the completion survives a crash while offline.
    enqueueCompletion(taskIdStr, completedAtIso);
    // 3. Try to sync right away and reconcile with the server response.
    try {
      const updated = await apiFetch<TaskState>(`/tasks/${taskIdStr}/complete`, { method: 'POST', body: {} });
      dequeueCompletion(taskIdStr, completedAtIso);
      setBoard(prev => (prev === null ? prev : applyTaskToBoard(prev, taskIdStr, () => updated)));
      return updated;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404 || err.status === 409) {
          // Task deleted server-side — drop the queued completion silently.
          dequeueCompletion(taskIdStr, completedAtIso);
          return null;
        }
        if (err.status === 401) {
          // The client already attempted a refresh; stays queued for the flusher.
          return null;
        }
        snackbar.showMessage(err.detail, 'error');
        return null;
      }
      // Network failure — the queue will sync it later.
      snackbar.showMessage(t('board.savedOffline'), 'info');
      return null;
    }
  }, [snackbar, t]);

  const createRoom = useCallback(async (name: string): Promise<void> => {
    if (householdId === null) return;
    await apiFetch<Room>(`/households/${householdId}/rooms`, { method: 'POST', body: { name } });
    await reload();
  }, [householdId, reload]);

  const updateRoom = useCallback(async (roomId: Id, patch: { name?: string; sort_order?: number }): Promise<void> => {
    await apiFetch<Room>(`/rooms/${roomId}`, { method: 'PATCH', body: patch });
    await reload();
  }, [reload]);

  const deleteRoom = useCallback(async (roomId: Id): Promise<void> => {
    await apiFetch<void>(`/rooms/${roomId}`, { method: 'DELETE' });
    await reload();
  }, [reload]);

  const createTask = useCallback(async (roomId: Id, data: TaskMutationData): Promise<void> => {
    // assigned_to is optional on create; omit it when clearing the assignee.
    const body: Record<string, unknown> = { name: data.name, period_days: data.period_days };
    if (data.assigned_to !== null) body.assigned_to = data.assigned_to;
    await apiFetch<TaskState>(`/rooms/${roomId}/tasks`, { method: 'POST', body });
    await reload();
  }, [reload]);

  const updateTask = useCallback(async (taskId: Id, data: TaskMutationData): Promise<void> => {
    await apiFetch<TaskState>(`/tasks/${taskId}`, {
      method: 'PATCH',
      body: {
        name: data.name,
        period_days: data.period_days,
        assigned_to: data.assigned_to,
        active: data.active,
      },
    });
    await reload();
  }, [reload]);

  const deleteTask = useCallback(async (taskId: Id): Promise<void> => {
    await apiFetch<void>(`/tasks/${taskId}`, { method: 'DELETE' });
    await reload();
  }, [reload]);

  const value = useMemo<BoardContextValue>(() => ({
    board,
    loading,
    error,
    online,
    reload,
    completeTask,
    createRoom,
    updateRoom,
    deleteRoom,
    createTask,
    updateTask,
    deleteTask,
  }), [board, loading, error, online, reload, completeTask,
    createRoom, updateRoom, deleteRoom, createTask, updateTask, deleteTask]);

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}
