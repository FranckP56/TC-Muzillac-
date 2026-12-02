import crypto from 'crypto';
import * as webPush from 'web-push';

const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbx5gTcxhLQ1i2ZksvPGzzmJC4YXVvZp5-Rm7C74WZserM5mooPsMB450m128QdHMAV_TQ/exec';

const ALLOWED_APPS_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

const ALLOWED_ROLES = new Set(['adherent', 'capitaine', 'prof', 'bureau', 'admin']);

export interface PushSubscriptionInput {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  licence?: string;
  nomPrenom?: string;
  role?: string;
  topics?: string;
  platform?: string;
  statut?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SendPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  targetRole?: string;
  targetLicences?: string[];
  targetTopics?: string[];
}

export function getVapidConfig() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:tennisclubmuzillac@gmail.com').trim();
  const adminSecret = (process.env.PUSH_ADMIN_SECRET || '').trim();

  return {
    configured: Boolean(publicKey && privateKey),
    hasAdminSecret: Boolean(adminSecret),
    publicKey,
    privateKey,
    subject,
    adminSecret,
  };
}

export function generateFreshVapidKeys() {
  const keys = webPush.generateVAPIDKeys();
  const suggestedAdminSecret = crypto.randomBytes(24).toString('hex');
  return {
    publicKey: keys.publicKey,
    privateKey: keys.privateKey,
    suggestedAdminSecret,
    subject: 'mailto:tennisclubmuzillac@gmail.com',
  };
}

export function verifyPushAdminAuth(authHeader?: string | string[], headerSecret?: string | string[]): {
  ok: boolean;
  status: number;
  error?: string;
} {
  const { adminSecret } = getVapidConfig();
  if (!adminSecret) {
    return {
      ok: false,
      status: 503,
      error:
        'PUSH_ADMIN_SECRET non configuré côté serveur (Vercel > Environment Variables). Configurez VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY et PUSH_ADMIN_SECRET.',
    };
  }

  let provided = '';
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    provided = authHeader.slice(7).trim();
  } else if (typeof headerSecret === 'string') {
    provided = headerSecret.trim();
  }

  if (!provided) {
    return {
      ok: false,
      status: 401,
      error: 'Clé administrateur Push manquante.',
    };
  }

  const expectedBuf = Buffer.from(adminSecret, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return {
      ok: false,
      status: 403,
      error: 'Clé administrateur Push invalide.',
    };
  }

  return { ok: true, status: 200 };
}

function getSafeAppsScriptUrl(): string {
  const raw = (process.env.APPS_SCRIPT_URL || DEFAULT_APPS_SCRIPT_URL).trim();
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('APPS_SCRIPT_URL invalide.');
  }
  if (parsed.protocol !== 'https:' || !ALLOWED_APPS_SCRIPT_HOSTS.has(parsed.hostname)) {
    throw new Error('APPS_SCRIPT_URL doit pointer vers script.google.com en HTTPS.');
  }
  return parsed.toString();
}

export function validatePushSubscription(input: any): {
  valid: boolean;
  subscription?: PushSubscriptionInput;
  error?: string;
} {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'Objet subscription manquant.' };
  }

  const endpointRaw = typeof input.endpoint === 'string' ? input.endpoint.trim() : '';
  if (!endpointRaw || endpointRaw.length > 2048) {
    return { valid: false, error: 'Endpoint Push invalide.' };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(endpointRaw);
  } catch {
    return { valid: false, error: 'URL endpoint invalide.' };
  }

  if (parsedUrl.protocol !== 'https:') {
    return { valid: false, error: 'Endpoint Push doit utiliser HTTPS.' };
  }

  const host = parsedUrl.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return { valid: false, error: 'Hôte endpoint non autorisé.' };
  }

  const p256dh = typeof input.keys?.p256dh === 'string' ? input.keys.p256dh.trim() : '';
  const auth = typeof input.keys?.auth === 'string' ? input.keys.auth.trim() : '';

  if (!p256dh || !auth || p256dh.length > 512 || auth.length > 512) {
    return { valid: false, error: 'Clés cryptographiques Push (p256dh / auth) invalides.' };
  }

  return {
    valid: true,
    subscription: {
      endpoint: parsedUrl.toString(),
      expirationTime: typeof input.expirationTime === 'number' ? input.expirationTime : null,
      keys: { p256dh, auth },
    },
  };
}

export function sanitizeSubscriptionMetadata(meta: any) {
  const rawRole = typeof meta?.role === 'string' ? meta.role.trim().toLowerCase() : 'adherent';
  const role = ALLOWED_ROLES.has(rawRole) ? rawRole : 'adherent';
  const licence = typeof meta?.licence === 'string' ? meta.licence.trim().slice(0, 32) : '';
  const nomPrenom = typeof meta?.nomPrenom === 'string' ? meta.nomPrenom.trim().slice(0, 120) : '';
  const platform = typeof meta?.platform === 'string' ? meta.platform.trim().slice(0, 48) : '';
  const topics = Array.isArray(meta?.topics)
    ? meta.topics
        .map((t: any) => String(t || '').trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 10)
        .join(',')
    : typeof meta?.topics === 'string'
      ? meta.topics.trim().slice(0, 200)
      : 'tous';

  return { licence, nomPrenom, role, platform, topics: topics || 'tous' };
}

async function callAppsScriptPost(payload: Record<string, any>) {
  const targetUrl = getSafeAppsScriptUrl();
  const res = await fetch(targetUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      "Réponse invalide de Google Apps Script. Vérifiez que Code.gs est mis à jour et redéployé avec le module Push_Subscriptions."
    );
  }

  if (!res.ok || parsed?.success === false) {
    throw new Error(parsed?.error || `Erreur Apps Script (${res.status}).`);
  }

  return parsed;
}

export async function saveSubscriptionToSheet(
  subscription: PushSubscriptionInput,
  metadata: ReturnType<typeof sanitizeSubscriptionMetadata>
) {
  return callAppsScriptPost({
    action: 'savePushSubscription',
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
    licence: metadata.licence,
    nomPrenom: metadata.nomPrenom,
    role: metadata.role,
    topics: metadata.topics,
    platform: metadata.platform,
    updatedAt: new Date().toISOString(),
  });
}

export async function removeSubscriptionFromSheet(endpoint: string) {
  return callAppsScriptPost({
    action: 'deletePushSubscription',
    endpoint,
  });
}

export async function fetchSubscriptionsFromSheet(): Promise<StoredPushSubscription[]> {
  const { adminSecret } = getVapidConfig();
  const res = await callAppsScriptPost({
    action: 'getPushSubscriptions',
    secret: adminSecret,
  });

  const list = Array.isArray(res?.subscriptions)
    ? res.subscriptions
    : Array.isArray(res?.data)
      ? res.data
      : [];

  return list
    .map((item: any): StoredPushSubscription | null => {
      if (Array.isArray(item)) {
        // Fallback format tableau brut [Endpoint, P256dh, Auth, Licence, NomPrenom, Role, Topics, Platform, CreatedAt, UpdatedAt, Statut]
        const endpoint = String(item[0] || '').trim();
        const p256dh = String(item[1] || '').trim();
        const auth = String(item[2] || '').trim();
        if (!endpoint.startsWith('https://') || !p256dh || !auth) return null;
        return {
          endpoint,
          p256dh,
          auth,
          licence: String(item[3] || '').trim(),
          nomPrenom: String(item[4] || '').trim(),
          role: String(item[5] || 'adherent').trim().toLowerCase(),
          topics: String(item[6] || 'tous').trim().toLowerCase(),
          platform: String(item[7] || '').trim(),
          createdAt: String(item[8] || '').trim(),
          updatedAt: String(item[9] || '').trim(),
          statut: String(item[10] || 'ACTIF').trim().toUpperCase(),
        };
      }

      if (item && typeof item === 'object') {
        const endpoint = String(item.endpoint || '').trim();
        const p256dh = String(item.p256dh || '').trim();
        const auth = String(item.auth || '').trim();
        if (!endpoint.startsWith('https://') || !p256dh || !auth) return null;
        return {
          endpoint,
          p256dh,
          auth,
          licence: String(item.licence || '').trim(),
          nomPrenom: String(item.nomPrenom || '').trim(),
          role: String(item.role || 'adherent').trim().toLowerCase(),
          topics: String(item.topics || 'tous').trim().toLowerCase(),
          platform: String(item.platform || '').trim(),
          createdAt: String(item.createdAt || '').trim(),
          updatedAt: String(item.updatedAt || '').trim(),
          statut: String(item.statut || 'ACTIF').trim().toUpperCase(),
        };
      }

      return null;
    })
    .filter((sub: StoredPushSubscription | null): sub is StoredPushSubscription => {
      return Boolean(sub && sub.statut !== 'INACTIF');
    });
}

function normalizeLicForFilter(lic?: string): string {
  return String(lic || '').trim().toUpperCase().replace(/[\s\-\.]+/g, '');
}

export async function dispatchPushNotifications(payload: SendPushPayload) {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    throw new Error(
      'Clés VAPID manquantes côté serveur (VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY).'
    );
  }

  const title = String(payload.title || '').trim().slice(0, 120);
  const body = String(payload.body || '').trim().slice(0, 500);
  if (!title || !body) {
    throw new Error('Titre et message obligatoires.');
  }

  const rawUrl = typeof payload.url === 'string' ? payload.url.trim() : '/';
  const safeUrl = rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '/';
  const safeTag = typeof payload.tag === 'string' && payload.tag.trim()
    ? payload.tag.trim().slice(0, 64)
    : `tcm-${Date.now()}`;

  webPush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const allSubs = await fetchSubscriptionsFromSheet();

  // Filtrage cible + dédoublonnage par endpoint
  const targetRole = payload.targetRole && payload.targetRole !== 'all'
    ? payload.targetRole.trim().toLowerCase()
    : null;
  const targetLicSet = new Set(
    (payload.targetLicences || []).map(normalizeLicForFilter).filter(Boolean)
  );
  const targetTopics = (payload.targetTopics || [])
    .map((t) => String(t || '').trim().toLowerCase())
    .filter(Boolean);

  const uniqueByEndpoint = new Map<string, StoredPushSubscription>();
  for (const sub of allSubs) {
    if (targetRole && (sub.role || 'adherent') !== targetRole) continue;
    if (targetLicSet.size > 0) {
      const subLic = normalizeLicForFilter(sub.licence);
      if (!subLic || !targetLicSet.has(subLic)) continue;
    }
    if (targetTopics.length > 0) {
      const subTopics = (sub.topics || 'tous').split(',').map((s) => s.trim().toLowerCase());
      const matchesTopic = subTopics.includes('tous') || targetTopics.some((t) => subTopics.includes(t));
      if (!matchesTopic) continue;
    }
    uniqueByEndpoint.set(sub.endpoint, sub);
  }

  const recipients = Array.from(uniqueByEndpoint.values());
  if (recipients.length === 0) {
    return {
      success: true,
      totalSubscribers: allSubs.length,
      targeted: 0,
      sent: 0,
      failed: 0,
      expiredCleaned: 0,
    };
  }

  const notificationData = JSON.stringify({
    title,
    body,
    url: safeUrl,
    tag: safeTag,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    timestamp: Date.now(),
  });

  const expiredEndpoints: string[] = [];
  let sent = 0;
  let failed = 0;

  const BATCH_SIZE = 20;
  for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
    const batch = recipients.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((sub) =>
        webPush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          notificationData,
          { TTL: 86400 }
        )
      )
    );

    results.forEach((r, idx) => {
      if (r.status === 'fulfilled') {
        sent++;
      } else {
        failed++;
        const statusCode = Number((r.reason as any)?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.push(batch[idx].endpoint);
        }
      }
    });
  }

  // Nettoyage automatique des jetons expirés dans Google Sheet
  let expiredCleaned = 0;
  if (expiredEndpoints.length > 0) {
    try {
      await callAppsScriptPost({
        action: 'deletePushSubscriptions',
        endpoints: expiredEndpoints,
        secret: vapid.adminSecret,
      });
      expiredCleaned = expiredEndpoints.length;
    } catch {
      // Non bloquant si le nettoyage échoue
    }
  }

  return {
    success: true,
    totalSubscribers: allSubs.length,
    targeted: recipients.length,
    sent,
    failed,
    expiredCleaned,
  };
}
