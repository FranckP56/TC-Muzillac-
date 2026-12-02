import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

interface SwManifestEntry {
  url: string;
  revision: string | null;
}

interface SwWindowClient {
  url: string;
  focused?: boolean;
  focus: () => Promise<SwWindowClient>;
  navigate?: (url: string) => Promise<SwWindowClient | null>;
  postMessage: (message: unknown) => void;
}

interface SwGlobalScope {
  __WB_MANIFEST?: Array<SwManifestEntry | string>;
  location: Location;
  skipWaiting: () => Promise<void>;
  clients: {
    matchAll: (options?: { type?: string; includeUncontrolled?: boolean }) => Promise<SwWindowClient[]>;
    openWindow: (url: string) => Promise<SwWindowClient | null>;
  };
  registration: {
    showNotification: (title: string, options?: NotificationOptions & { vibrate?: number[] }) => Promise<void>;
  };
  addEventListener: (type: string, listener: (event: any) => void) => void;
}

declare const self: SwGlobalScope;

// Activation immédiate des mises à jour du Service Worker
self.skipWaiting();
clientsClaim();

// Précaching Workbox injecté au build
const manifestEntries = self.__WB_MANIFEST || [];
precacheAndRoute(manifestEntries);
cleanupOutdatedCaches();

if (manifestEntries.length > 0) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL('/index.html'), {
      denylist: [/^\/api\//],
    })
  );
}

// Cache Google Fonts
registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

// Message depuis l'app React (ex: forcer l'application immédiate d'une mise à jour)
self.addEventListener('message', (event: any) => {
  if (event?.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Réception d'une notification Web Push (VAPID)
self.addEventListener('push', (event: any) => {
  let payload: {
    title?: string;
    body?: string;
    url?: string;
    tag?: string;
    icon?: string;
    badge?: string;
  } = {};

  if (event?.data) {
    try {
      payload = event.data.json();
    } catch {
      try {
        payload = { body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  const title = payload.title || 'Muzillac Tennis Club (TCM)';
  const body = payload.body || 'Nouvelle information disponible dans votre application TCM.';
  const rawUrl = typeof payload.url === 'string' && payload.url.startsWith('/') ? payload.url : '/';

  const options: NotificationOptions & { vibrate?: number[] } = {
    body,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || 'tcm-club-notification',
    vibrate: [150, 50, 150],
    data: { url: rawUrl },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Clic sur la notification : focus de l'app ou ouverture de l'onglet ciblé
self.addEventListener('notificationclick', (event: any) => {
  event.notification?.close();
  const targetUrl: string =
    event.notification?.data?.url && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/';

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const resolvedUrl = new URL(targetUrl, self.location.origin).toString();
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin)) {
          await client.focus();
          client.postMessage({ type: 'PUSH_NOTIFICATION_CLICK', url: targetUrl });
          if (client.navigate) {
            try {
              await client.navigate(resolvedUrl);
            } catch {
              // Le postMessage gère la navigation SPA si navigate() échoue
            }
          }
          return;
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(resolvedUrl);
      }
    })()
  );
});
