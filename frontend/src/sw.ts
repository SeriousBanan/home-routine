/**
 * Custom service worker: precache the app shell (manifest injected by
 * vite-plugin-pwa in injectManifest mode) + Web Push event handlers.
 * The default generateSW output has no push handler, so without this file
 * notifications are delivered to the browser but never displayed.
 */

// The app tsconfig uses DOM lib, so service-worker globals are declared by hand.
interface ExtendableLike {
  waitUntil(promise: Promise<unknown>): void;
}

interface PushEvent extends ExtendableLike {
  data: { json(): unknown } | null;
}

interface NotificationClickEvent extends ExtendableLike {
  notification: { close(): void };
}

interface WindowClientLike {
  focus(): Promise<unknown>;
}

interface ClientsLike {
  matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<WindowClientLike[]>;
  openWindow(url: string): Promise<WindowClientLike | null>;
  claim(): Promise<unknown>;
}

declare const self: {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  clients: ClientsLike;
  skipWaiting(): Promise<unknown>;
  addEventListener(type: 'push', listener: (event: PushEvent) => void): void;
  addEventListener(type: 'notificationclick', listener: (event: NotificationClickEvent) => void): void;
};

import { createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

// Take over from any previously installed SW version immediately, so users
// stuck on a pre-push-handler worker get the fix on the next open.
void self.skipWaiting();
void self.clients.claim();

precacheAndRoute(self.__WB_MANIFEST);

// SPA fallback: navigations serve the precached shell; API is never cached.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }),
);

interface PushPayload {
  type?: unknown;
  count?: unknown;
  tasks?: unknown;
  household_name?: unknown;
  task_name?: unknown;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

self.addEventListener('push', (event: PushEvent): void => {
  let payload: PushPayload = {};
  try {
    const data = event.data?.json();
    if (typeof data === 'object' && data !== null) payload = data as PushPayload;
  } catch {
    payload = {};
  }

  const household = asString(payload.household_name) ?? 'Home Routine';
  let body: string;
  if (payload.type === 'assigned') {
    body = asString(payload.task_name) ?? '';
  } else {
    const tasks = asStrings(payload.tasks);
    const count = typeof payload.count === 'number' ? payload.count : tasks.length;
    body = tasks.join(', ');
    if (count > tasks.length) body += ` (+${count - tasks.length})`;
  }
  if (body.length === 0) return;

  event.waitUntil(
    Promise.resolve().then(() => {
      // Minimal Notification API usage; typed via the DOM lib in tsconfig.
      const sw = self as unknown as {
        registration: { showNotification(title: string, options: { body: string; tag?: string }): void };
      };
      sw.registration.showNotification(household, {
        body,
        tag: payload.type === 'assigned' ? 'assigned' : 'daily',
      });
    }),
  );
});

self.addEventListener('notificationclick', (event: NotificationClickEvent): void => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList: WindowClientLike[]) => {
        for (const client of clientList) return client.focus();
        return self.clients.openWindow('/');
      }),
  );
});
