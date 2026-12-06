import { useState, useEffect, useCallback, useRef } from 'react';
import { AdherentSession, UserRole } from '../types/tennis';
import { PersonalizedPushMessageItem } from '../utils/pushTargeting';

export type StaffPushTier = 'admin' | 'bureau' | 'prof' | 'capitaine';

const PUSH_TOPICS_STORAGE_KEY = 'tcm_push_topics_v1';

function normalizeTopicsList(raw?: string[]): string[] {
  if (!Array.isArray(raw) || raw.length === 0) return ['tous'];
  const cleaned = Array.from(
    new Set(raw.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean))
  );
  if (cleaned.length === 0 || cleaned.includes('tous')) return ['tous'];
  return cleaned;
}

function loadStoredTopics(): string[] {
  if (typeof window === 'undefined') return ['tous'];
  try {
    const raw = window.localStorage.getItem(PUSH_TOPICS_STORAGE_KEY);
    if (!raw) return ['tous'];
    const parsed = JSON.parse(raw);
    return normalizeTopicsList(Array.isArray(parsed) ? parsed : ['tous']);
  } catch {
    return ['tous'];
  }
}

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

export async function safeParsePushJsonResponse(res: Response): Promise<any> {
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
      reject(
        new Error(
          'Le Service Worker met trop de temps à démarrer. Rechargez la page puis réessayez.'
        )
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([readyPromise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) window.clearTimeout(timerId);
  }
}

export interface SendStaffPushPayload {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  targetRole?: string;
  targetLicences?: string[];
  targetTopics?: string[];
  bypassTopicFilter?: boolean;
  messages?: PersonalizedPushMessageItem[];
  overrideCredential?: string;
}

export interface SendStaffPushResult {
  success: boolean;
  totalSubscribers?: number;
  targeted?: number;
  sent?: number;
  failed?: number;
  expiredCleaned?: number;
  error?: string;
}

export interface UsePushNotificationsOptions {
  userRole: UserRole;
  licence?: string;
  nomPrenom?: string;
  adherentSession?: AdherentSession | null;
}

export function usePushNotifications({
  userRole,
  licence,
  nomPrenom,
  adherentSession,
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
  const [topics, setTopics] = useState<string[]>(loadStoredTopics);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Jeton session Push en mémoire React uniquement (jamais persisté en localStorage/sessionStorage)
  const [staffPushToken, setStaffPushToken] = useState<string | null>(null);
  const [staffPushTier, setStaffPushTier] = useState<StaffPushTier | null>(null);
  const [staffCaptainTeams, setStaffCaptainTeams] = useState<string[]>([]);
  const [staffAuthNom, setStaffAuthNom] = useState<string | null>(null);
  const [staffPushError, setStaffPushError] = useState<string | null>(null);
  const [isAuthenticatingStaff, setIsAuthenticatingStaff] = useState(false);

  const autoAuthAttemptRef = useRef<string>('');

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
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setIsSupported(hasApis);

    if ('Notification' in window) {
      setPermission(Notification.permission);
    }

    try {
      const cfgRes = await fetch('/api/push-config', { cache: 'no-store' });
      const cfg = await safeParsePushJsonResponse(cfgRes);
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

  const topicsKey = topics.join(',');

  // Resynchroniser les métadonnées (licence, nom, rôle, préférences de thèmes) dans Push_Subscriptions
  useEffect(() => {
    if (!isSubscribed) return;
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
            licence: licence || '',
            nomPrenom: nomPrenom || '',
            role: userRole,
            topics,
            platform: detectPlatformLabel(),
          }),
        });
      } catch {
        // Silencieux lors de la resynchro de fond
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSubscribed, licence, nomPrenom, userRole, topicsKey]);

  const updateTopics = useCallback(
    async (nextTopics: string[]): Promise<boolean> => {
      const normalized = normalizeTopicsList(nextTopics);
      setTopics(normalized);
      try {
        window.localStorage.setItem(PUSH_TOPICS_STORAGE_KEY, JSON.stringify(normalized));
      } catch {
        // Ignorer
      }
      if (!isSubscribed) return true;

      setIsBusy(true);
      setError(null);
      try {
        const reg = await ensureServiceWorkerReady(4000);
        const sub = await reg.pushManager.getSubscription();
        if (!sub) return false;
        const res = await fetch('/api/push-subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: sub.toJSON(),
            licence: licence || '',
            nomPrenom: nomPrenom || '',
            role: userRole,
            topics: normalized,
            platform: detectPlatformLabel(),
          }),
        });
        const data = await safeParsePushJsonResponse(res);
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || 'Impossible de mettre à jour vos préférences.');
        }
        return true;
      } catch (err: any) {
        setError(err?.message || 'Erreur lors de la mise à jour des thèmes.');
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [isSubscribed, licence, nomPrenom, userRole]
  );

  const subscribe = useCallback(
    async (overrideTopics?: string[]): Promise<boolean> => {
      setError(null);
      const effectiveTopics = normalizeTopicsList(overrideTopics || topics);
      if (overrideTopics) {
        setTopics(effectiveTopics);
        try {
          window.localStorage.setItem(PUSH_TOPICS_STORAGE_KEY, JSON.stringify(effectiveTopics));
        } catch {
          // Ignorer
        }
      }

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
            topics: effectiveTopics,
            platform: detectPlatformLabel(),
          }),
        });

        const data = await safeParsePushJsonResponse(res);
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
    [
      topics,
      isSupported,
      isIOSNeedsInstall,
      isInsideIframe,
      serverConfigured,
      publicKey,
      licence,
      nomPrenom,
      userRole,
    ]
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

  const clearStaffAuth = useCallback(() => {
    setStaffPushToken(null);
    setStaffPushTier(null);
    setStaffCaptainTeams([]);
    setStaffAuthNom(null);
    setStaffPushError(null);
  }, []);

  const authenticateStaffWithSecret = useCallback(
    async (
      secretOrPass: string
    ): Promise<{ ok: boolean; tier?: StaffPushTier; error?: string }> => {
      const trimmed = secretOrPass.trim();
      if (!trimmed) {
        const msg = 'Veuillez saisir une clé serveur ou un Pass Push délégué.';
        setStaffPushError(msg);
        return { ok: false, error: msg };
      }

      setIsAuthenticatingStaff(true);
      setStaffPushError(null);
      try {
        const res = await fetch('/api/push-auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret: trimmed }),
        });
        const data = await safeParsePushJsonResponse(res);
        if (!res.ok || !data?.success || !data?.token) {
          throw new Error(data?.error || 'Clé ou Pass Push refusé.');
        }

        const tier = data.tier as StaffPushTier;
        setStaffPushToken(String(data.token));
        setStaffPushTier(tier);
        setStaffCaptainTeams(Array.isArray(data.captainTeams) ? data.captainTeams : []);
        setStaffAuthNom(data.nomPrenom ? String(data.nomPrenom) : null);
        return { ok: true, tier };
      } catch (err: any) {
        const msg = err?.message || 'Erreur de validation Push.';
        setStaffPushError(msg);
        return { ok: false, error: msg };
      } finally {
        setIsAuthenticatingStaff(false);
      }
    },
    []
  );

  const authenticateStaffFromAdherentSession = useCallback(
    async (
      session: AdherentSession,
      requestedRole?: UserRole
    ): Promise<{
      ok: boolean;
      tier?: StaffPushTier;
      error?: string;
      scriptUpdateNeeded?: boolean;
    }> => {
      if (!session?.sessionToken || !session?.verifiedLicence) {
        return { ok: false, error: 'Session Mon Espace requise.' };
      }
      setIsAuthenticatingStaff(true);
      setStaffPushError(null);
      try {
        const res = await fetch('/api/push-auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            adherentSessionToken: session.sessionToken,
            adherentLicence: session.verifiedLicence,
            requestedRole: requestedRole && requestedRole !== 'adherent' ? requestedRole : undefined,
          }),
        });
        const data = await safeParsePushJsonResponse(res);
        if (!res.ok || !data?.success || !data?.token) {
          throw new Error(data?.error || 'Rôle staff non vérifié dans Google Sheets.');
        }
        const tier = data.tier as StaffPushTier;
        setStaffPushToken(String(data.token));
        setStaffPushTier(tier);
        setStaffCaptainTeams(Array.isArray(data.captainTeams) ? data.captainTeams : []);
        setStaffAuthNom(data.nomPrenom ? String(data.nomPrenom) : null);
        return { ok: true, tier };
      } catch (err: any) {
        const msg = err?.message || 'Impossible de débloquer via Mon Espace.';
        setStaffPushError(msg);
        return { ok: false, error: msg };
      } finally {
        setIsAuthenticatingStaff(false);
      }
    },
    []
  );

  // Déconnexion si retour en mode adhérent
  useEffect(() => {
    if (userRole === 'adherent') {
      autoAuthAttemptRef.current = '';
      clearStaffAuth();
    }
  }, [userRole, clearStaffAuth]);

  // Déblocage automatique pour Bureau / Prof / Capitaine si déjà connecté dans Mon Espace
  useEffect(() => {
    if (!apiReachable || userRole === 'adherent' || userRole === 'admin') return;
    if (!adherentSession?.sessionToken || !adherentSession?.verifiedLicence) return;
    if (staffPushToken) return;

    const attemptKey = `${adherentSession.sessionToken}:${userRole}`;
    if (autoAuthAttemptRef.current === attemptKey) return;
    autoAuthAttemptRef.current = attemptKey;

    authenticateStaffFromAdherentSession(adherentSession, userRole);
  }, [
    apiReachable,
    userRole,
    adherentSession,
    staffPushToken,
    authenticateStaffFromAdherentSession,
  ]);

  const sendStaffPush = useCallback(
    async (payload: SendStaffPushPayload): Promise<SendStaffPushResult> => {
      const cred = (payload.overrideCredential || staffPushToken || '').trim();
      if (!cred) {
        return {
          success: false,
          error:
            'Authentification Push requise (connectez-vous dans Mon Espace ou saisissez votre Pass / clé Push).',
        };
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (cred.startsWith('v1.')) {
        headers.Authorization = `Bearer ${cred}`;
      } else {
        headers['X-Push-Secret'] = cred;
      }

      const { overrideCredential: _ignored, ...requestBody } = payload;
      const res = await fetch('/api/push-send', {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
      });
      const data = await safeParsePushJsonResponse(res);
      if (res.status === 401 && !payload.overrideCredential) {
        clearStaffAuth();
      }
      if (!res.ok || !data?.success) {
        return {
          success: false,
          error: data?.error || "Échec de l'envoi des notifications.",
        };
      }
      return data as SendStaffPushResult;
    },
    [staffPushToken, clearStaffAuth]
  );

  const issueDelegatedPass = useCallback(
    async (
      targetRole: 'bureau' | 'prof' | 'capitaine',
      label?: string,
      expiresInDays: number = 180,
      overrideAdminSecret?: string
    ): Promise<{
      success: boolean;
      passToken?: string;
      tier?: StaffPushTier;
      expiresAt?: number;
      error?: string;
    }> => {
      const cred = (overrideAdminSecret || staffPushToken || '').trim();
      if (!cred) {
        return {
          success: false,
          error: 'Saisissez la clé PUSH_ADMIN_SECRET pour générer un pass délégué.',
        };
      }
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (cred.startsWith('v1.')) {
        headers.Authorization = `Bearer ${cred}`;
      } else {
        headers['X-Push-Secret'] = cred;
      }

      const res = await fetch('/api/push-auth', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'issueDelegatedPass',
          targetRole,
          label,
          expiresInDays,
        }),
      });
      const data = await safeParsePushJsonResponse(res);
      if (!res.ok || !data?.success) {
        return {
          success: false,
          error: data?.error || 'Impossible de générer le pass Push délégué.',
        };
      }
      return data;
    },
    [staffPushToken]
  );

  return {
    isSupported,
    isIOSNeedsInstall,
    isInsideIframe,
    apiReachable,
    permission,
    isSubscribed,
    serverConfigured,
    hasAdminSecret,
    topics,
    isBusy,
    error,
    clearError: () => setError(null),
    refreshStatus,
    subscribe,
    unsubscribe,
    updateTopics,
    // Staff auth & dispatch (strictement en mémoire React)
    staffPushToken,
    staffPushTier,
    staffCaptainTeams,
    staffAuthNom,
    staffPushError,
    isAuthenticatingStaff,
    authenticateStaffWithSecret,
    authenticateStaffFromAdherentSession,
    clearStaffAuth,
    sendStaffPush,
    issueDelegatedPass,
  };
}
