import crypto from 'crypto';
import * as webPush from 'web-push';

const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbx5gTcxhLQ1i2ZksvPGzzmJC4YXVvZp5-Rm7C74WZserM5mooPsMB450m128QdHMAV_TQ/exec';

const ALLOWED_APPS_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

const ALLOWED_ROLES = new Set(['adherent', 'capitaine', 'prof', 'bureau', 'admin']);
export type StaffPushTier = 'admin' | 'bureau' | 'prof' | 'capitaine';

const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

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
  createdAt?: string;
  updatedAt?: string;
  statut?: string;
}

export interface SendPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  targetRole?: string;
  targetLicences?: string[];
  targetTopics?: string[];
  bypassTopicFilter?: boolean;
}

export interface PersonalizedPushItem {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  targetLicences: string[];
  bypassTopicFilter?: boolean;
}

export interface VerifiedStaffAuth {
  ok: boolean;
  status: number;
  error?: string;
  tier?: StaffPushTier;
  licence?: string;
  nomPrenom?: string;
  captainTeams?: string[];
}

export function getVapidConfig() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:tennisclubmuzillac@gmail.com').trim();
  const adminSecret = (process.env.PUSH_ADMIN_SECRET || '').trim();
  const bureauSecret = (process.env.PUSH_BUREAU_SECRET || '').trim();
  const profSecret = (process.env.PUSH_PROF_SECRET || '').trim();
  const capitaineSecret = (process.env.PUSH_CAPITAINE_SECRET || '').trim();

  return {
    configured: Boolean(publicKey && privateKey),
    hasAdminSecret: Boolean(adminSecret),
    publicKey,
    privateKey,
    subject,
    adminSecret,
    bureauSecret,
    profSecret,
    capitaineSecret,
  };
}

function getTokenSigningSecret(): string {
  const cfg = getVapidConfig();
  return (
    (process.env.PUSH_SESSION_SECRET || '').trim() ||
    cfg.adminSecret ||
    cfg.privateKey ||
    EPHEMERAL_SIGNING_SECRET
  );
}

function timingSafeEquals(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function issueStaffPushToken(params: {
  tier: StaffPushTier;
  licence?: string;
  nomPrenom?: string;
  captainTeams?: string[];
  ttlMs?: number;
}): { token: string; expiresAt: number } {
  const ttl = Math.max(60_000, Math.min(params.ttlMs || 12 * 3600_000, 365 * 24 * 3600_000));
  const expiresAt = Date.now() + ttl;
  const payloadObj = {
    tier: params.tier,
    exp: expiresAt,
    lic: (params.licence || '').trim().slice(0, 32) || undefined,
    nom: (params.nomPrenom || '').trim().slice(0, 100) || undefined,
    teams: Array.isArray(params.captainTeams)
      ? params.captainTeams.map((t) => String(t).trim().slice(0, 60)).filter(Boolean).slice(0, 20)
      : undefined,
  };
  const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getTokenSigningSecret())
    .update(`v1.${encoded}`)
    .digest('base64url');
  return {
    token: `v1.${encoded}.${sig}`,
    expiresAt,
  };
}

export function verifyStaffPushToken(token: string): VerifiedStaffAuth {
  const clean = String(token || '').trim();
  const parts = clean.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) {
    return { ok: false, status: 403, error: 'Jeton Push invalide.' };
  }
  const expectedSig = crypto
    .createHmac('sha256', getTokenSigningSecret())
    .update(`v1.${parts[1]}`)
    .digest('base64url');
  if (!timingSafeEquals(parts[2], expectedSig)) {
    return { ok: false, status: 403, error: 'Signature du jeton Push invalide ou expirée.' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const tier = parsed?.tier as StaffPushTier;
    if (!['admin', 'bureau', 'prof', 'capitaine'].includes(tier)) {
      return { ok: false, status: 403, error: 'Rôle du jeton Push invalide.' };
    }
    const exp = Number(parsed?.exp || 0);
    if (!exp || Date.now() > exp) {
      return { ok: false, status: 401, error: 'Session Push expirée. Veuillez vous réauthentifier.' };
    }
    return {
      ok: true,
      status: 200,
      tier,
      licence: typeof parsed.lic === 'string' ? parsed.lic : undefined,
      nomPrenom: typeof parsed.nom === 'string' ? parsed.nom : undefined,
      captainTeams: Array.isArray(parsed.teams) ? parsed.teams : undefined,
    };
  } catch {
    return { ok: false, status: 403, error: 'Jeton Push illisible.' };
  }
}

export function extractProvidedPushCredential(
  authHeader?: string | string[],
  headerSecret?: string | string[]
): string {
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof headerSecret === 'string') {
    return headerSecret.trim();
  }
  return '';
}

export function verifySecretOrToken(provided: string): VerifiedStaffAuth {
  const clean = String(provided || '').trim();
  const cfg = getVapidConfig();

  if (!clean) {
    return {
      ok: false,
      status: 401,
      error: 'Authentification Push requise (connectez-vous dans Mon Espace ou saisissez votre code/pass Push).',
    };
  }

  if (clean.startsWith('v1.')) {
    return verifyStaffPushToken(clean);
  }

  if (cfg.adminSecret && timingSafeEquals(clean, cfg.adminSecret)) {
    return { ok: true, status: 200, tier: 'admin' };
  }
  if (cfg.bureauSecret && timingSafeEquals(clean, cfg.bureauSecret)) {
    return { ok: true, status: 200, tier: 'bureau' };
  }
  if (cfg.profSecret && timingSafeEquals(clean, cfg.profSecret)) {
    return { ok: true, status: 200, tier: 'prof' };
  }
  if (cfg.capitaineSecret && timingSafeEquals(clean, cfg.capitaineSecret)) {
    return { ok: true, status: 200, tier: 'capitaine' };
  }

  if (!cfg.adminSecret && !cfg.bureauSecret && !cfg.profSecret && !cfg.capitaineSecret) {
    return {
      ok: false,
      status: 503,
      error:
        'PUSH_ADMIN_SECRET non configuré côté serveur (Vercel > Environment Variables).',
    };
  }

  return {
    ok: false,
    status: 403,
    error: 'Clé ou pass Push invalide.',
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
  const provided = extractProvidedPushCredential(authHeader, headerSecret);
  const resolved = verifySecretOrToken(provided);
  if (!resolved.ok) {
    return { ok: false, status: resolved.status, error: resolved.error };
  }
  if (resolved.tier !== 'admin') {
    return {
      ok: false,
      status: 403,
      error: 'Action réservée au profil Administrateur.',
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
        .map((t: any) => String(t || '').trim().toLowerCase().slice(0, 40))
        .filter(Boolean)
        .slice(0, 10)
        .join(',')
    : typeof meta?.topics === 'string'
      ? meta.topics.trim().toLowerCase().slice(0, 200)
      : 'tous';

  return { licence, nomPrenom, role, platform, topics: topics || 'tous' };
}

export async function callAppsScriptPost(payload: Record<string, any>) {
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
    const errMsg = String(parsed?.error || `Erreur Apps Script (${res.status}).`);
    const err = new Error(errMsg) as Error & { scriptUpdateNeeded?: boolean };
    if (errMsg.toLowerCase().includes('action inconnue')) {
      err.scriptUpdateNeeded = true;
    }
    throw err;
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

function normalizeNameForFilter(name?: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function licencesMatchServer(a?: string, b?: string): boolean {
  const na = normalizeLicForFilter(a);
  const nb = normalizeLicForFilter(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const da = na.replace(/\D/g, '').replace(/^0+/, '');
  const db = nb.replace(/\D/g, '').replace(/^0+/, '');
  if (!da || da.length < 4 || da !== db) return false;
  const la = na.replace(/[^A-Z]/g, '');
  const lb = nb.replace(/[^A-Z]/g, '');
  if (la && lb) return la === lb;
  return true;
}

function namesLikelyMatch(a?: string, b?: string): boolean {
  const na = normalizeNameForFilter(a);
  const nb = normalizeNameForFilter(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const tokensA = na.split(' ').filter((t) => t.length >= 2);
  const tokensB = nb.split(' ').filter((t) => t.length >= 2);
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    return tokensA.every((t) => tokensB.includes(t)) || tokensB.every((t) => tokensA.includes(t));
  }
  return false;
}

async function cleanupExpiredEndpoints(endpoints: string[]): Promise<number> {
  if (endpoints.length === 0) return 0;
  const { adminSecret } = getVapidConfig();
  try {
    await callAppsScriptPost({
      action: 'deletePushSubscriptions',
      endpoints,
      secret: adminSecret,
    });
    return endpoints.length;
  } catch {
    return 0;
  }
}

async function sendToSubscriptions(
  recipients: StoredPushSubscription[],
  payload: { title: string; body: string; url: string; tag: string }
): Promise<{ sent: number; failed: number; expiredEndpoints: string[] }> {
  const notificationData = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag,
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

  return { sent, failed, expiredEndpoints };
}

function sanitizeSafeAppUrl(rawUrl?: string): string {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '/';
  return trimmed.startsWith('/') && !trimmed.startsWith('//') ? trimmed : '/';
}

function filterSubscribersForPayload(
  allSubs: StoredPushSubscription[],
  payload: Pick<SendPushPayload, 'targetRole' | 'targetLicences' | 'targetTopics' | 'bypassTopicFilter'>
): StoredPushSubscription[] {
  const targetRole =
    payload.targetRole && payload.targetRole !== 'all'
      ? payload.targetRole.trim().toLowerCase()
      : null;
  const targetLicList = (payload.targetLicences || []).map(normalizeLicForFilter).filter(Boolean);
  const targetTopics = (payload.targetTopics || [])
    .map((t) => String(t || '').trim().toLowerCase())
    .filter(Boolean);

  const uniqueByEndpoint = new Map<string, StoredPushSubscription>();
  for (const sub of allSubs) {
    if (targetRole && (sub.role || 'adherent') !== targetRole) continue;
    if (targetLicList.length > 0) {
      if (!sub.licence || !targetLicList.some((lic) => licencesMatchServer(sub.licence, lic))) {
        continue;
      }
    }
    if (!payload.bypassTopicFilter && targetTopics.length > 0) {
      const subTopics = (sub.topics || 'tous').split(',').map((s) => s.trim().toLowerCase());
      const matchesTopic = subTopics.includes('tous') || targetTopics.some((t) => subTopics.includes(t));
      if (!matchesTopic) continue;
    }
    uniqueByEndpoint.set(sub.endpoint, sub);
  }
  return Array.from(uniqueByEndpoint.values());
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

  const safeUrl = sanitizeSafeAppUrl(payload.url);
  const safeTag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim().slice(0, 64)
      : `tcm-${Date.now()}`;

  webPush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const allSubs = await fetchSubscriptionsFromSheet();
  const recipients = filterSubscribersForPayload(allSubs, payload);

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

  const { sent, failed, expiredEndpoints } = await sendToSubscriptions(recipients, {
    title,
    body,
    url: safeUrl,
    tag: safeTag,
  });
  const expiredCleaned = await cleanupExpiredEndpoints(expiredEndpoints);

  return {
    success: true,
    totalSubscribers: allSubs.length,
    targeted: recipients.length,
    sent,
    failed,
    expiredCleaned,
  };
}

export async function dispatchPersonalizedPushBatch(messages: PersonalizedPushItem[]) {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    throw new Error(
      'Clés VAPID manquantes côté serveur (VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY).'
    );
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('Aucun destinataire sélectionné.');
  }
  const capped = messages.slice(0, 30);

  webPush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const allSubs = await fetchSubscriptionsFromSheet();

  let totalTargeted = 0;
  let totalSent = 0;
  let totalFailed = 0;
  const expiredSet = new Set<string>();

  for (const item of capped) {
    const title = String(item.title || '').trim().slice(0, 120);
    const body = String(item.body || '').trim().slice(0, 500);
    if (!title || !body || !Array.isArray(item.targetLicences) || item.targetLicences.length === 0) {
      continue;
    }
    const recipients = filterSubscribersForPayload(allSubs, {
      targetLicences: item.targetLicences,
      bypassTopicFilter: item.bypassTopicFilter !== false,
    });
    if (recipients.length === 0) continue;

    totalTargeted += recipients.length;
    const res = await sendToSubscriptions(recipients, {
      title,
      body,
      url: sanitizeSafeAppUrl(item.url),
      tag: item.tag ? String(item.tag).trim().slice(0, 64) : `tcm-pers-${Date.now()}`,
    });
    totalSent += res.sent;
    totalFailed += res.failed;
    res.expiredEndpoints.forEach((ep) => expiredSet.add(ep));
  }

  const expiredCleaned = await cleanupExpiredEndpoints(Array.from(expiredSet));

  return {
    success: true,
    totalSubscribers: allSubs.length,
    targeted: totalTargeted,
    sent: totalSent,
    failed: totalFailed,
    expiredCleaned,
  };
}

export async function resolveAdherentStaffAuthFromGas(params: {
  adherentSessionToken: string;
  adherentLicence: string;
  requestedRole?: string;
}): Promise<VerifiedStaffAuth> {
  const token = String(params.adherentSessionToken || '').trim();
  const licence = String(params.adherentLicence || '').trim();
  if (!token || !licence) {
    return { ok: false, status: 401, error: 'Session adhérent manquante.' };
  }

  const gasRes = await callAppsScriptPost({
    action: 'verifyAdherentPushContext',
    sessionToken: token,
    licence,
  });

  const derivedRoles: string[] = Array.isArray(gasRes?.derivedRoles)
    ? gasRes.derivedRoles.map((r: any) => String(r || '').toLowerCase())
    : [];

  const priorityOrder: StaffPushTier[] = ['bureau', 'prof', 'capitaine'];
  const requested = String(params.requestedRole || '').trim().toLowerCase() as StaffPushTier;

  let chosenTier: StaffPushTier | undefined;
  if (requested && ['bureau', 'prof', 'capitaine'].includes(requested) && derivedRoles.includes(requested)) {
    chosenTier = requested;
  } else {
    chosenTier = priorityOrder.find((r) => derivedRoles.includes(r));
  }

  if (!chosenTier) {
    return {
      ok: false,
      status: 403,
      error:
        "Votre fiche connectée ne correspond pas à un profil Bureau, Enseignant ou Capitaine dans Google Sheets. Utilisez le Pass Push ou la clé administrateur.",
    };
  }

  return {
    ok: true,
    status: 200,
    tier: chosenTier,
    licence: String(gasRes?.licence || licence),
    nomPrenom: String(gasRes?.nomPrenom || ''),
    captainTeams: Array.isArray(gasRes?.captainTeams) ? gasRes.captainTeams : [],
  };
}

export async function dispatchCourseAbsenceAlert(params: {
  adherentSessionToken: string;
  adherentLicence: string;
  dateCours: string;
  heureDebut?: string;
  motif?: string;
  groupeNom?: string;
}) {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    throw new Error('Service notifications non configuré (clés VAPID absentes).');
  }

  const sessionToken = String(params.adherentSessionToken || '').trim();
  const licence = String(params.adherentLicence || '').trim();
  const dateCours = String(params.dateCours || '').trim().slice(0, 32);
  const heureDebut = String(params.heureDebut || '').trim().slice(0, 16);
  const cleanMotif = String(params.motif || '')
    .trim()
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 120);

  if (!sessionToken || !licence || !dateCours) {
    throw new Error('Paramètres manquants pour signaler une absence.');
  }

  // 1. Vérification autoritaire côté Google Apps Script (session OTP + affectation cours + profs + bureau)
  const ctx = await callAppsScriptPost({
    action: 'verifyAdherentAbsenceContext',
    sessionToken,
    licence,
    dateCours,
    groupeNom: String(params.groupeNom || '').trim().slice(0, 100),
  });

  const adherentNom = String(ctx?.adherentNomPrenom || 'Adhérent').trim();
  const groupeNom = String(ctx?.groupeNom || params.groupeNom || 'Cours').trim();
  const courseHour = heureDebut || String(ctx?.heureDebut || '').trim();
  const teacherNames: string[] = Array.isArray(ctx?.teacherNames) ? ctx.teacherNames : [];
  const teacherLicences: string[] = Array.isArray(ctx?.teacherLicences) ? ctx.teacherLicences : [];
  const bureauNames: string[] = Array.isArray(ctx?.bureauNames) ? ctx.bureauNames : [];
  const bureauLicences: string[] = Array.isArray(ctx?.bureauLicences) ? ctx.bureauLicences : [];

  webPush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const allSubs = await fetchSubscriptionsFromSheet();

  // 2. Ciblage strict : Enseignant(s) du cours + Membres du Bureau / Admin
  const recipientMap = new Map<string, StoredPushSubscription>();
  let matchedTeachersCount = 0;
  let matchedBureauCount = 0;

  for (const sub of allSubs) {
    const subRole = (sub.role || 'adherent').toLowerCase();

    const isBureauDevice =
      subRole === 'bureau' ||
      subRole === 'admin' ||
      (sub.licence && bureauLicences.some((lic) => licencesMatchServer(sub.licence, lic))) ||
      (sub.nomPrenom && bureauNames.some((bn) => namesLikelyMatch(sub.nomPrenom, bn)));

    const isNamedTeacherDevice =
      (sub.licence && teacherLicences.some((lic) => licencesMatchServer(sub.licence, lic))) ||
      (sub.nomPrenom && teacherNames.some((tn) => namesLikelyMatch(sub.nomPrenom, tn)));

    // Si le prof a activé les notifications en mode Prof sans nomPrenom/licence relié,
    // on l'inclut uniquement s'il n'a pas un nom d'un autre enseignant explicite.
    const isUnnamedProfFallback =
      subRole === 'prof' &&
      !sub.nomPrenom &&
      !sub.licence;

    if (isBureauDevice) {
      matchedBureauCount++;
      recipientMap.set(sub.endpoint, sub);
    }
    if (isNamedTeacherDevice || isUnnamedProfFallback) {
      matchedTeachersCount++;
      recipientMap.set(sub.endpoint, sub);
    }
  }

  const recipients = Array.from(recipientMap.values());
  if (recipients.length === 0) {
    return {
      success: true,
      totalSubscribers: allSubs.length,
      targeted: 0,
      sent: 0,
      failed: 0,
      expiredCleaned: 0,
      groupeNom,
      teacherNames,
      matchedTeachersCount: 0,
      matchedBureauCount: 0,
    };
  }

  const title = `Absence cours · ${groupeNom}`.slice(0, 120);
  const body = `${adherentNom} sera absent(e) le ${dateCours}${
    courseHour ? ` (${courseHour})` : ''
  }${cleanMotif ? ` · Motif : ${cleanMotif}` : ''}.`.slice(0, 500);

  const res = await sendToSubscriptions(recipients, {
    title,
    body,
    url: '/?tab=rencontres',
    tag: `tcm-absence-${normalizeLicForFilter(licence)}-${dateCours}`,
  });
  const expiredCleaned = await cleanupExpiredEndpoints(res.expiredEndpoints);

  return {
    success: true,
    totalSubscribers: allSubs.length,
    targeted: recipients.length,
    sent: res.sent,
    failed: res.failed,
    expiredCleaned,
    groupeNom,
    teacherNames,
    matchedTeachersCount,
    matchedBureauCount,
  };
}

export async function dispatchMatchUnavailabilityAlert(params: {
  adherentSessionToken: string;
  adherentLicence: string;
  mode?: 'match_unavailable' | 'match_period_unavailable';
  rencontreId?: string;
  equipeLabel?: string;
  dateRencontre?: string;
  dateDebut?: string;
  dateFin?: string;
  impactedMatches?: Array<{ rencontreId: string; equipeLabel: string; dateRencontre: string }>;
  motif?: string;
}) {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    throw new Error('Service notifications non configuré (clés VAPID absentes).');
  }

  const sessionToken = String(params.adherentSessionToken || '').trim();
  const licence = String(params.adherentLicence || '').trim();
  const mode = params.mode === 'match_period_unavailable' ? 'match_period_unavailable' : 'match_unavailable';
  const cleanMotif = String(params.motif || '')
    .trim()
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 120);

  if (!sessionToken || !licence) {
    throw new Error('Paramètres manquants pour prévenir le capitaine.');
  }

  webPush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  if (mode === 'match_period_unavailable') {
    const dateDebut = String(params.dateDebut || '').trim().slice(0, 20);
    const dateFin = String(params.dateFin || '').trim().slice(0, 20);
    const impactedMatches = Array.isArray(params.impactedMatches)
      ? params.impactedMatches.slice(0, 25).map((m) => ({
          rencontreId: String(m?.rencontreId || '').trim().slice(0, 60),
          equipeLabel: String(m?.equipeLabel || '').trim().slice(0, 80),
          dateRencontre: String(m?.dateRencontre || '').trim().slice(0, 32),
        }))
      : [];

    if (!dateDebut || !dateFin || impactedMatches.length === 0) {
      throw new Error('Période ou rencontres impactées manquantes pour prévenir le capitaine.');
    }

    const ctx = await callAppsScriptPost({
      action: 'verifyAdherentMatchContext',
      mode: 'match_period_unavailable',
      sessionToken,
      licence,
      dateDebut,
      dateFin,
      impactedMatches,
    });

    const adherentNom = String(ctx?.adherentNomPrenom || 'Joueur').trim();
    const captainLicences: string[] = Array.isArray(ctx?.captainLicences) ? ctx.captainLicences : [];
    const captainNames: string[] = Array.isArray(ctx?.captainNames) ? ctx.captainNames : [];
    const teamLabels: string[] = Array.isArray(ctx?.teamLabels) ? ctx.teamLabels : [];
    const impactedCount = Number(ctx?.impactedCount) || impactedMatches.length;

    const allSubs = await fetchSubscriptionsFromSheet();
    const recipientMap = new Map<string, StoredPushSubscription>();
    for (const sub of allSubs) {
      const matchesCaptainLic =
        sub.licence && captainLicences.some((lic) => licencesMatchServer(sub.licence, lic));
      const matchesCaptainName =
        sub.nomPrenom && captainNames.some((capNom) => namesLikelyMatch(sub.nomPrenom, capNom));
      if (matchesCaptainLic || matchesCaptainName) {
        recipientMap.set(sub.endpoint, sub);
      }
    }

    const recipients = Array.from(recipientMap.values());
    if (recipients.length === 0) {
      return {
        success: true,
        targeted: 0,
        sent: 0,
        failed: 0,
        expiredCleaned: 0,
        captainNames,
        teamLabels,
      };
    }

    const isSingleDay = dateDebut === dateFin;
    const title = isSingleDay
      ? `Indisponibilité · ${adherentNom}`.slice(0, 120)
      : `Indisponibilité matchs · ${adherentNom}`.slice(0, 120);
    const body = (
      isSingleDay
        ? `${adherentNom} signale une indisponibilité pour le ${dateDebut}${
            cleanMotif ? ` · Motif : ${cleanMotif}` : ''
          }.`
        : `${adherentNom} signale une indisponibilité du ${dateDebut} au ${dateFin} (${impactedCount} rencontre${
            impactedCount > 1 ? 's' : ''
          } concernée${impactedCount > 1 ? 's' : ''})${cleanMotif ? ` · Motif : ${cleanMotif}` : ''}.`
    ).slice(0, 500);

    const res = await sendToSubscriptions(recipients, {
      title,
      body,
      url: '/?tab=rencontres',
      tag: `tcm-match-period-${normalizeLicForFilter(licence)}-${dateFin.replace(/\D/g, '')}`,
    });
    const expiredCleaned = await cleanupExpiredEndpoints(res.expiredEndpoints);

    return {
      success: true,
      targeted: recipients.length,
      sent: res.sent,
      failed: res.failed,
      expiredCleaned,
      captainNames,
      teamLabels,
    };
  }

  const dateRencontre = String(params.dateRencontre || '').trim().slice(0, 32);
  const equipeLabel = String(params.equipeLabel || '').trim().slice(0, 80);

  if (!dateRencontre) {
    throw new Error('Paramètres manquants pour prévenir le capitaine.');
  }

  const ctx = await callAppsScriptPost({
    action: 'verifyAdherentMatchContext',
    mode: 'single',
    sessionToken,
    licence,
    rencontreId: String(params.rencontreId || '').trim().slice(0, 60),
    equipeLabel,
    dateRencontre,
  });

  const adherentNom = String(ctx?.adherentNomPrenom || 'Joueur').trim();
  const captainNom = String(ctx?.captainNom || '').trim();
  const captainLicences: string[] = Array.isArray(ctx?.captainLicences) ? ctx.captainLicences : [];
  const effectiveEquipe = String(ctx?.equipeLabel || equipeLabel || 'Équipe').trim();

  const allSubs = await fetchSubscriptionsFromSheet();

  const recipientMap = new Map<string, StoredPushSubscription>();
  for (const sub of allSubs) {
    const matchesCaptainLic =
      sub.licence && captainLicences.some((lic) => licencesMatchServer(sub.licence, lic));
    const matchesCaptainName =
      captainNom && sub.nomPrenom && namesLikelyMatch(sub.nomPrenom, captainNom);
    if (matchesCaptainLic || matchesCaptainName) {
      recipientMap.set(sub.endpoint, sub);
    }
  }

  const recipients = Array.from(recipientMap.values());
  if (recipients.length === 0) {
    return {
      success: true,
      targeted: 0,
      sent: 0,
      failed: 0,
      expiredCleaned: 0,
      captainNom,
    };
  }

  const title = `Empêchement match · ${effectiveEquipe}`.slice(0, 120);
  const body = `${adherentNom} signale un empêchement pour la rencontre du ${dateRencontre}${
    cleanMotif ? ` · Motif : ${cleanMotif}` : ''
  }.`.slice(0, 500);

  const res = await sendToSubscriptions(recipients, {
    title,
    body,
    url: '/?tab=rencontres',
    tag: `tcm-match-abs-${normalizeLicForFilter(licence)}-${dateRencontre}`,
  });
  const expiredCleaned = await cleanupExpiredEndpoints(res.expiredEndpoints);

  return {
    success: true,
    targeted: recipients.length,
    sent: res.sent,
    failed: res.failed,
    expiredCleaned,
    captainNom,
  };
}
