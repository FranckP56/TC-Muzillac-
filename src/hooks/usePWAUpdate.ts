import { useEffect, useState, useCallback, useRef } from 'react';
import { registerSW } from 'virtual:pwa-register';

export function usePWAUpdate() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const regRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let cleanupInterval: number | undefined;
    let cleanupVisibility: (() => void) | undefined;
    let cancelled = false;

    const attachRegistrationListeners = (registration: ServiceWorkerRegistration) => {
      regRef.current = registration;

      // Vérification périodique des mises à jour (toutes les 30 minutes)
      cleanupInterval = window.setInterval(() => {
        registration.update().catch(() => {});
      }, 30 * 60 * 1000);

      // Vérification dès que l'adhérent rouvre l'application depuis l'écran d'accueil (iOS / Android)
      const onVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      cleanupVisibility = () => document.removeEventListener('visibilitychange', onVisibilityChange);
    };

    if (import.meta.env.DEV) {
      // En mode dev, /sw.js est servi sans hook HMR par server.ts
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
          if (cancelled) return;
          attachRegistrationListeners(registration);
          if (registration.waiting) {
            setNeedRefresh(true);
          }
          registration.addEventListener('updatefound', () => {
            const installing = registration.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                setNeedRefresh(true);
              }
            });
          });
        })
        .catch(() => {
          // Ignorer silencieusement si l'iframe ou le contexte bloque le Service Worker
        });
    } else {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setNeedRefresh(true);
        },
        onRegisteredSW(_swUrl, registration) {
          if (!registration || cancelled) return;
          attachRegistrationListeners(registration);
        },
      });

      updateSwRef.current = updateSW;
    }

    // Écoute des changements de contrôleur (lorsque skipWaiting prend le relais)
    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      setNeedRefresh(false);
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    return () => {
      cancelled = true;
      if (cleanupInterval !== undefined) window.clearInterval(cleanupInterval);
      if (cleanupVisibility) cleanupVisibility();
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const checkForUpdate = useCallback(async () => {
    if (!regRef.current) return false;
    setIsChecking(true);
    try {
      await regRef.current.update();
      return Boolean(regRef.current.waiting);
    } catch {
      return false;
    } finally {
      setIsChecking(false);
    }
  }, []);

  const applyUpdate = useCallback(async () => {
    if (updateSwRef.current) {
      await updateSwRef.current(true);
    } else if (regRef.current?.waiting) {
      regRef.current.waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  }, []);

  return {
    needRefresh,
    isChecking,
    checkForUpdate,
    applyUpdate,
    dismissUpdate: () => setNeedRefresh(false),
  };
}
