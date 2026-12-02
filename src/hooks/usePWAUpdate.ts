import { useEffect, useState, useCallback, useRef } from 'react';
import { registerSW } from 'virtual:pwa-register';

export function usePWAUpdate() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const regRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        regRef.current = registration;

        // Vérification périodique des mises à jour (toutes les 30 minutes)
        const intervalId = window.setInterval(() => {
          registration.update().catch(() => {});
        }, 30 * 60 * 1000);

        // Vérification dès que l'adhérent rouvre l'application depuis l'écran d'accueil (iOS / Android)
        const onVisibilityChange = () => {
          if (document.visibilityState === 'visible') {
            registration.update().catch(() => {});
          }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);

        return () => {
          window.clearInterval(intervalId);
          document.removeEventListener('visibilitychange', onVisibilityChange);
        };
      },
    });

    updateSwRef.current = updateSW;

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
