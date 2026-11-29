import { useEffect } from 'react';

/**
 * Interval polling that is paused while the page is hidden
 * (document.hidden) and fires immediately when it becomes visible again.
 */
export function useBoardPolling(fetch: () => Promise<void>, intervalMs: number): void {
  useEffect(() => {
    let cancelled = false;

    const tick = (): void => {
      if (document.hidden || cancelled) return;
      void fetch().catch(() => {
        // Errors are surfaced by the fetch function itself.
      });
    };

    const intervalId = window.setInterval(tick, intervalMs);
    const onVisibilityChange = (): void => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fetch, intervalMs]);
}
