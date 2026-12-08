import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { lookupGoSportProductByReference } from './server/gosportLookup.ts';
import {
  dispatchCourseAbsenceAlert,
  dispatchMatchUnavailabilityAlert,
  dispatchPersonalizedPushBatch,
  dispatchPushNotifications,
  extractProvidedPushCredential,
  fetchSubscriptionsFromSheet,
  generateFreshVapidKeys,
  getVapidConfig,
  issueStaffPushToken,
  removeSubscriptionFromSheet,
  resolveAdherentStaffAuthFromGas,
  sanitizeSubscriptionMetadata,
  saveSubscriptionToSheet,
  validatePushSubscription,
  verifyPushAdminAuth,
  verifySecretOrToken,
} from './server/pushService.ts';
import type { StaffPushTier } from './server/pushService.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isDev = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';

const DEFAULT_GAS_GET_ALL_URL =
  'https://script.google.com/macros/s/AKfycbx5gTcxhLQ1i2ZksvPGzzmJC4YXVvZp5-Rm7C74WZserM5mooPsMB450m128QdHMAV_TQ/exec?action=getAll';

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  let cachedGasGetAll: string | null = null;
  let gasCacheTime = 0;

  // 1. Proxy Google Apps Script (GET / POST / OPTIONS)
  app.all('/api/gas-proxy', async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Accept, Cache-Control, Pragma, X-Requested-With'
    );

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    try {
      const targetUrl =
        typeof req.query.url === 'string' && req.query.url.trim()
          ? req.query.url
          : DEFAULT_GAS_GET_ALL_URL;

      const isGetAll = req.method === 'GET' && targetUrl.includes('action=getAll');
      const now = Date.now();

      if (isGetAll && cachedGasGetAll && now - gasCacheTime < 30000) {
        res.setHeader('Content-Type', 'application/json');
        res.send(cachedGasGetAll);
        return;
      }

      let bodyStr: string | undefined;
      if (req.method === 'POST') {
        if (typeof req.body === 'string') {
          bodyStr = req.body;
        } else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
          bodyStr = JSON.stringify(req.body);
        } else {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          bodyStr = Buffer.concat(chunks).toString('utf-8');
        }
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);

      const gasRes = await fetch(targetUrl, {
        method: req.method || 'GET',
        headers:
          req.method === 'POST' ? { 'Content-Type': 'text/plain;charset=utf-8' } : undefined,
        body: req.method === 'POST' ? bodyStr : undefined,
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const data = await gasRes.text();
      if (isGetAll && gasRes.ok && data.startsWith('{')) {
        cachedGasGetAll = data;
        gasCacheTime = Date.now();
      }

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Content-Type', 'application/json');
      res.send(data);
    } catch (err: any) {
      if (cachedGasGetAll) {
        res.setHeader('Content-Type', 'application/json');
        res.send(cachedGasGetAll);
        return;
      }
      res.status(502).json({ error: err?.message || 'Apps Script proxy error' });
    }
  });

  // 2. Recherche produit GO Sport par référence (Gemini Search Grounding + >= 3 photos vérifiées + description sommaire)
  app.post('/api/gosport-lookup', async (req: Request, res: Response) => {
    try {
      const { reference, referenceMagasin, referenceClean, nomProduit, categorie } = req.body || {};
      if (!String(reference || referenceClean || referenceMagasin || '').trim() && !String(nomProduit || '').trim()) {
        res.status(400).json({
          success: false,
          error: 'Veuillez saisir une référence produit ou un nom de modèle.',
        });
        return;
      }

      const result = await lookupGoSportProductByReference({
        reference: String(reference || referenceClean || referenceMagasin || ''),
        referenceMagasin: referenceMagasin ? String(referenceMagasin) : undefined,
        referenceClean: referenceClean ? String(referenceClean) : undefined,
        nomProduit: nomProduit ? String(nomProduit) : undefined,
        categorie: categorie ? String(categorie) : undefined,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err: any) {
      const rawMsg = String(err?.message || 'Erreur lors de la recherche produit.');
      const status =
        typeof err?.status === 'number' && err.status >= 400 && err.status < 600
          ? err.status
          : 500;

      let userMessage = rawMsg;
      if (
        rawMsg.includes('GEMINI_API_KEY') ||
        rawMsg.includes('API_KEY_INVALID') ||
        rawMsg.includes('PERMISSION_DENIED') ||
        status === 403 ||
        status === 401
      ) {
        userMessage =
          'Clé API Gemini absente ou invalide. Vérifiez votre clé dans Settings > Secrets (GEMINI_API_KEY).';
      } else if (rawMsg.includes('RESOURCE_EXHAUSTED') || status === 429) {
        userMessage =
          'Quota Gemini temporairement atteint (429). Configurez SERPER_API_KEY (serper.dev) ou une clé Gemini facturée dans Settings > Secrets / Vercel pour rechercher les photos catalogue.';
      }

      res.status(status).json({
        success: false,
        error: userMessage,
      });
    }
  });

  // 3. Relais image léger pour l'aperçu et la validation de photos protégées contre le hotlinking
  app.get('/api/image-proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || (!rawUrl.startsWith('https://') && !rawUrl.startsWith('http://'))) {
      res.status(400).send('Invalid image URL');
      return;
    }

    try {
      const imgRes = await fetch(rawUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!imgRes.ok) {
        res.status(imgRes.status).send('Image fetch failed');
        return;
      }

      const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
      if (!ct.startsWith('image/')) {
        res.status(415).send('Not an image');
        return;
      }

      const buf = Buffer.from(await imgRes.arrayBuffer());
      if (buf.byteLength > 5 * 1024 * 1024) {
        res.status(413).send('Image too large');
        return;
      }

      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    } catch {
      res.status(502).send('Image proxy error');
    }
  });

  // 4. Web Push (VAPID) + Google Sheets Push_Subscriptions
  app.get('/api/push-config', (_req: Request, res: Response) => {
    const config = getVapidConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      configured: config.configured,
      hasAdminSecret: config.hasAdminSecret,
      publicKey: config.configured ? config.publicKey : null,
    });
  });

  app.post('/api/push-subscribe', async (req: Request, res: Response) => {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const validation = validatePushSubscription(body.subscription);
      if (!validation.valid || !validation.subscription) {
        res.status(400).json({ success: false, error: validation.error || 'Subscription invalide.' });
        return;
      }

      const metadata = sanitizeSubscriptionMetadata(body);
      await saveSubscriptionToSheet(validation.subscription, metadata);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true });
    } catch (err: any) {
      res.status(502).json({
        success: false,
        error: err?.message || "Impossible d'enregistrer l'abonnement Push.",
      });
    }
  });

  app.post('/api/push-unsubscribe', async (req: Request, res: Response) => {
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
      const check = validatePushSubscription({
        endpoint,
        keys: { p256dh: 'placeholder', auth: 'placeholder' },
      });
      if (!check.valid || !check.subscription) {
        res.status(400).json({ success: false, error: check.error || 'Endpoint invalide.' });
        return;
      }

      await removeSubscriptionFromSheet(check.subscription.endpoint);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true });
    } catch (err: any) {
      res.status(502).json({
        success: false,
        error: err?.message || "Impossible de supprimer l'abonnement Push.",
      });
    }
  });

  app.post('/api/push-auth', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const cfg = getVapidConfig();

      if (body.action === 'issueDelegatedPass') {
        const cred = extractProvidedPushCredential(
          req.headers.authorization,
          req.headers['x-push-secret']
        );
        const auth = verifySecretOrToken(cred || String(body.adminSecret || ''));
        if (!auth.ok || auth.tier !== 'admin') {
          res.status(auth.ok ? 403 : auth.status).json({
            success: false,
            error: auth.ok ? 'Réservé au profil Administrateur.' : auth.error,
          });
          return;
        }
        const targetRole = String(body.targetRole || '').trim().toLowerCase() as StaffPushTier;
        if (!['bureau', 'prof', 'capitaine'].includes(targetRole)) {
          res.status(400).json({
            success: false,
            error: 'Rôle délégué invalide (bureau, prof ou capitaine).',
          });
          return;
        }
        const days = Math.max(1, Math.min(Number(body.expiresInDays) || 180, 365));
        const issued = issueStaffPushToken({
          tier: targetRole,
          nomPrenom: typeof body.label === 'string' ? body.label : undefined,
          ttlMs: days * 24 * 3600_000,
        });
        res.json({
          success: true,
          passToken: issued.token,
          tier: targetRole,
          expiresAt: issued.expiresAt,
        });
        return;
      }

      if (body.adherentSessionToken && body.adherentLicence) {
        const resolved = await resolveAdherentStaffAuthFromGas({
          adherentSessionToken: String(body.adherentSessionToken),
          adherentLicence: String(body.adherentLicence),
          requestedRole: typeof body.requestedRole === 'string' ? body.requestedRole : undefined,
        });
        if (!resolved.ok || !resolved.tier) {
          res.status(resolved.status).json({ success: false, error: resolved.error });
          return;
        }
        const issued = issueStaffPushToken({
          tier: resolved.tier,
          licence: resolved.licence,
          nomPrenom: resolved.nomPrenom,
          captainTeams: resolved.captainTeams,
          ttlMs: 12 * 3600_000,
        });
        res.json({
          success: true,
          token: issued.token,
          tier: resolved.tier,
          licence: resolved.licence,
          nomPrenom: resolved.nomPrenom,
          captainTeams: resolved.captainTeams || [],
          expiresAt: issued.expiresAt,
        });
        return;
      }

      const secretOrPass = String(body.secret || '').trim();
      if (!secretOrPass) {
        res.status(400).json({
          success: false,
          error: cfg.hasAdminSecret
            ? 'Veuillez saisir votre clé ou pass Push.'
            : 'PUSH_ADMIN_SECRET non configuré côté serveur.',
        });
        return;
      }

      const verified = verifySecretOrToken(secretOrPass);
      if (!verified.ok || !verified.tier) {
        res.status(verified.status).json({ success: false, error: verified.error });
        return;
      }
      const issued = issueStaffPushToken({
        tier: verified.tier,
        licence: verified.licence,
        nomPrenom: verified.nomPrenom,
        captainTeams: verified.captainTeams,
        ttlMs: 12 * 3600_000,
      });
      res.json({
        success: true,
        token: issued.token,
        tier: verified.tier,
        licence: verified.licence,
        nomPrenom: verified.nomPrenom,
        captainTeams: verified.captainTeams || [],
        expiresAt: issued.expiresAt,
      });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        error: err?.message || "Erreur lors de l'authentification Push.",
        scriptUpdateNeeded: Boolean(err?.scriptUpdateNeeded),
      });
    }
  });

  app.post('/api/push-absence', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      if (body.mode === 'match_unavailable' || body.mode === 'match_period_unavailable') {
        const result = await dispatchMatchUnavailabilityAlert({
          adherentSessionToken: body.adherentSessionToken,
          adherentLicence: body.adherentLicence,
          mode: body.mode,
          rencontreId: body.rencontreId,
          equipeLabel: body.equipeLabel,
          dateRencontre: body.dateRencontre,
          dateDebut: body.dateDebut,
          dateFin: body.dateFin,
          impactedMatches: body.impactedMatches,
          motif: body.motif,
        });
        res.json(result);
        return;
      }
      const result = await dispatchCourseAbsenceAlert({
        adherentSessionToken: body.adherentSessionToken,
        adherentLicence: body.adherentLicence,
        dateCours: body.dateCours,
        heureDebut: body.heureDebut,
        motif: body.motif,
        groupeNom: body.groupeNom,
      });
      res.json(result);
    } catch (err: any) {
      const msg = String(err?.message || "Impossible d'envoyer le signalement.");
      const status = msg.toLowerCase().includes('expiré') || msg.toLowerCase().includes('session')
        ? 401
        : msg.toLowerCase().includes('réservé') || msg.toLowerCase().includes('non autoris')
          ? 403
          : msg.toLowerCase().includes('manquant')
            ? 400
            : 500;
      res.status(status).json({
        success: false,
        error: msg,
        scriptUpdateNeeded: Boolean(err?.scriptUpdateNeeded),
      });
    }
  });

  app.all('/api/push-send', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cred = extractProvidedPushCredential(
      req.headers.authorization,
      req.headers['x-push-secret']
    );
    const auth = verifySecretOrToken(cred);
    if (!auth.ok || !auth.tier) {
      res.status(auth.status).json({ success: false, error: auth.error });
      return;
    }

    if (req.method === 'GET') {
      try {
        const subs = await fetchSubscriptionsFromSheet();
        const byRole: Record<string, number> = {};
        subs.forEach((s) => {
          const r = s.role || 'adherent';
          byRole[r] = (byRole[r] || 0) + 1;
        });
        res.json({ success: true, tier: auth.tier, totalSubscribers: subs.length, byRole });
      } catch (err: any) {
        res.status(502).json({
          success: false,
          error: err?.message || 'Erreur lors de la lecture des abonnés Push.',
        });
      }
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ success: false, error: 'Method Not Allowed' });
      return;
    }

    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};

      if (Array.isArray(body.messages) && body.messages.length > 0) {
        if (auth.tier === 'capitaine') {
          const hasInvalid = body.messages.some(
            (m: any) => !Array.isArray(m?.targetLicences) || m.targetLicences.length === 0
          );
          if (hasInvalid) {
            res.status(403).json({
              success: false,
              error: 'Un capitaine ne peut notifier que des joueurs ciblés par licence.',
            });
            return;
          }
        }
        const result = await dispatchPersonalizedPushBatch(body.messages);
        res.json(result);
        return;
      }

      const targetLicences = Array.isArray(body.targetLicences) ? body.targetLicences : undefined;
      const targetRole =
        typeof body.targetRole === 'string' ? body.targetRole.trim().toLowerCase() : 'all';

      if (auth.tier === 'capitaine') {
        if (!targetLicences || targetLicences.length === 0) {
          res.status(403).json({
            success: false,
            error:
              'En mode Capitaine, sélectionnez une rencontre ou une équipe (licences ciblées obligatoires).',
          });
          return;
        }
        if (['admin', 'bureau', 'prof'].includes(targetRole)) {
          res.status(403).json({ success: false, error: 'Un capitaine ne peut pas cibler ce rôle.' });
          return;
        }
      }

      if (auth.tier === 'prof' && targetRole === 'admin') {
        res.status(403).json({ success: false, error: 'Ciblage réservé à l’administrateur.' });
        return;
      }

      const result = await dispatchPushNotifications({
        title: body.title,
        body: body.body,
        url: body.url,
        tag: body.tag,
        targetRole: auth.tier === 'capitaine' ? 'all' : targetRole,
        targetLicences,
        targetTopics: Array.isArray(body.targetTopics) ? body.targetTopics : undefined,
        bypassTopicFilter: Boolean(body.bypassTopicFilter),
      });
      res.json(result);
    } catch (err: any) {
      const msg = String(err?.message || "Erreur lors de l'envoi des notifications.");
      const status = msg.includes('obligatoires') ? 400 : 500;
      res.status(status).json({ success: false, error: msg });
    }
  });

  app.post('/api/push-vapid-generate', (req: Request, res: Response) => {
    const config = getVapidConfig();
    if (config.hasAdminSecret) {
      const authCheck = verifyPushAdminAuth(req.headers.authorization, req.headers['x-push-secret']);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({ success: false, error: authCheck.error });
        return;
      }
    }
    const generated = generateFreshVapidKeys();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, ...generated });
  });

  const httpServer = http.createServer(app);

  if (isDev) {
    // En mode dev, servir /sw.js et /manifest.webmanifest sans passer par les hooks HMR de vite-plugin-pwa
    // (évite SendBeforeConnectError lorsque DISABLE_HMR=true ou avant connexion WebSocket).
    app.get('/sw.js', async (_req: Request, res: Response) => {
      try {
        const esbuild = await import('esbuild');
        const result = await esbuild.build({
          entryPoints: [path.resolve(__dirname, 'src/sw.ts')],
          bundle: true,
          write: false,
          format: 'iife',
          platform: 'browser',
          target: 'es2020',
          define: {
            'process.env.NODE_ENV': '"development"',
          },
        });
        const code = result.outputFiles?.[0]?.text || '';
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Service-Worker-Allowed', '/');
        res.send(code);
      } catch (err: any) {
        res.status(500).type('text/plain').send(err?.message || 'SW dev build error');
      }
    });

    app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        id: '/',
        name: 'Muzillac Tennis Club (TCM)',
        short_name: 'TCM 2027',
        description:
          'Application du Tennis Club de Muzillac : calendrier, mon espace adhérent, rencontres et informations du club.',
        theme_color: '#12151b',
        background_color: '#0d0f12',
        display: 'standalone',
        orientation: 'portrait-primary',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      });
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT} (mode=${isDev ? 'dev' : 'prod'})`);
  });
}

createApp();
