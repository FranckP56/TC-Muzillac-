import { useState, useEffect, useCallback } from 'react';
import { UserRole } from '../types/tennis';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectPlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'iOS';
  if (/android/.test(ua)) return 'Android';
  if (/macintosh|mac os/.test(ua)) return 'Mac';
  if (/windows/.test(ua)) return 'Windows';
  return 'Web';
}

async function safeParseJsonResponse(res: Response): Promise<any> {
  const text = await res.text();
  const trimmed = text.trim();
  if (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<')
  ) {
    throw new Error(
      "L'endpoint serveur /api/push-* a renvoyé une page HTML au lieu de JSON (serveur backend non actif ou déploiement incomplet sur cette URL)."
    );
  }
  try {
    return trimmed ? JSON.parse(trimmed) : {};
  } catch {
    throw new Error(`Réponse JSON invalide du serveur (HTTP ${res.status}).`);
  }
}

async function ensureServiceWorkerReady(timeoutMs = 8000): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service Worker non supporté par ce navigateur.');
  }

  let existing = await navigator.serviceWorker.getRegistration('/');
  if (!existing) {
    existing = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }

  const readyPromise = navigator.serviceWorker.ready;
  let timerId: number | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = window.setTimeout(() => {
      reject(new Error('Le Service Worker met trop de temps à démarrer. Rechargez la page puis réessayez.'));
    }, timeoutMs);
  });

  try {
    return await Promise.race([readyPromise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) window.clearTimeout(timerId);
  }
}

export interface UsePushNotificationsOptions {
  userRole: UserRole;
  licence?: string;
  nomPrenom?: string;
}

export function usePushNotifications({
  userRole,
  licence,
  nomPrenom,
}: UsePushNotificationsOptions) {
  const [isSupported, setIsSupported] = useState(false);
  const [isIOSNeedsInstall, setIsIOSNeedsInstall] = useState(false);
  const [isInsideIframe, setIsInsideIframe] = useState(false);
  const [apiReachable, setApiReachable] = useState<boolean>(true);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [serverConfigured, setServerConfigured] = useState<boolean>(false);
  const [hasAdminSecret, setHasAdminSecret] = useState<boolean>(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    if (typeof window === 'undefined') return;

    try {
      setIsInsideIframe(window.self !== window.top);
    } catch {
      setIsInsideIframe(true);
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    setIsIOSNeedsInstall(isIOS && !isStandalone);

    const hasApis =
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setIsSupported(hasApis);

    if ('Notification' in window) {
      setPermission(Notification.permission);
    }

    try {
      const cfgRes = await fetch('/api/push-config', { cache: 'no-store' });
      const cfg = await safeParseJsonResponse(cfgRes);
      if (cfgRes.ok && cfg?.success) {
        setApiReachable(true);
        setServerConfigured(Boolean(cfg.configured));
        setHasAdminSecret(Boolean(cfg.hasAdminSecret));
        setPublicKey(cfg.publicKey || null);
      } else {
        setApiReachable(false);
      }
    } catch {
      setApiReachable(false);
    }

    if (hasApis) {
      try {
        const existing = await navigator.serviceWorker.getRegistration('/');
        if (existing) {
          const reg = await ensureServiceWorkerReady(4000);
          const sub = await reg.pushManager.getSubscription();
          setIsSubscribed(Boolean(sub));
          setCurrentEndpoint(sub ? sub.endpoint : null);
        } else {
          setIsSubscribed(false);
          setCurrentEndpoint(null);
        }
      } catch {
        setIsSubscribed(false);
        setCurrentEndpoint(null);
      }
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  // Si déjà abonné et que l'adhérent se connecte à Mon Espace, resynchroniser licence/nomPrenom dans Push_Subscriptions
  useEffect(() => {
    if (!isSubscribed || !licence) return;
    let cancelled = false;
    (async () => {
      try {
        const reg = await ensureServiceWorkerReady(4000);
        const sub = await reg.pushManager.getSubscription();
        if (!sub || cancelled) return;
        await fetch('/api/push-subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: sub.toJSON(),
            licence,
            nomPrenom: nomPrenom || '',
            role: userRole,
            topics: ['tous'],
            platform: detectPlatformLabel(),
          }),
        });
      } catch {
        // Silencieux
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSubscribed, licence, nomPrenom, userRole]);

  const subscribe = useCallback(
    async (topics: string[] = ['tous']): Promise<boolean> => {
      setError(null);
      if (!isSupported) {
        setError(
          isIOSNeedsInstall
            ? "Sur iPhone/iPad, ajoutez d'abord l'application à l'écran d'accueil (Partager → Sur l'écran d'accueil) pour activer les notifications."
            : 'Votre navigateur ne supporte pas les notifications Web Push.'
        );
        return false;
      }

      if (!serverConfigured || !publicKey) {
        setError(
          'Les clés VAPID ne sont pas encore configurées sur le serveur (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).'
        );
        return false;
      }

      setIsBusy(true);
      try {
        const perm = await Notification.requestPermission();
        setPermission(perm);
        if (perm !== 'granted') {
          setError(
            isInsideIframe
              ? "Le navigateur bloque les notifications à l'intérieur de l'aperçu intégré. Ouvrez l'application dans un nouvel onglet pour activer les notifications."
              : perm === 'denied'
                ? 'Les notifications sont bloquées dans les réglages de votre navigateur.'
                : 'Autorisation de notification refusée.'
          );
          return false;
        }

        const reg = await ensureServiceWorkerReady(8000);
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          const appServerKey = urlBase64ToUint8Array(publicKey);
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey as BufferSource,
          });
        }

        const res = await fetch('/api/push-subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: sub.toJSON(),
            licence: licence || '',
            nomPrenom: nomPrenom || '',
            role: userRole,
            topics,
            platform: detectPlatformLabel(),
          }),
        });

        const data = await safeParseJsonResponse(res);
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || "Échec de l'enregistrement dans Google Sheets.");
        }

        setIsSubscribed(true);
        setCurrentEndpoint(sub.endpoint);
        return true;
      } catch (err: any) {
        setError(err?.message || "Impossible d'activer les notifications.");
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [isSupported, isIOSNeedsInstall, isInsideIframe, serverConfigured, publicKey, licence, nomPrenom, userRole]
  );

  const unsubscribe = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (!isSupported) return false;

    setIsBusy(true);
    try {
      const reg = await ensureServiceWorkerReady(6000);
      const sub = await reg.pushManager.getSubscription();
      const endpoint = sub?.endpoint || currentEndpoint;

      if (sub) {
        await sub.unsubscribe();
      }
      if (endpoint) {
        await fetch('/api/push-unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        });
      }

      setIsSubscribed(false);
      setCurrentEndpoint(null);
      return true;
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la désactivation.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [isSupported, currentEndpoint]);

  return {
    isSupported,
    isIOSNeedsInstall,
    isInsideIframe,
    apiReachable,
    permission,
    isSubscribed,
    serverConfigured,
    hasAdminSecret,
    isBusy,
    error,
    clearError: () => setError(null),
    refreshStatus,
    subscribe,
    unsubscribe,
  };
}
