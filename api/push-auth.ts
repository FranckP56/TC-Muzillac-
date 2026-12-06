import {
  extractProvidedPushCredential,
  getVapidConfig,
  issueStaffPushToken,
  resolveAdherentStaffAuthFromGas,
  verifySecretOrToken,
} from '../server/pushService.ts';
import type { StaffPushTier } from '../server/pushService.ts';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const cfg = getVapidConfig();

    // 1. Admin générant un pass délégué (scoped token) pour Bureau, Prof ou Capitaine
    if (body.action === 'issueDelegatedPass') {
      const cred = extractProvidedPushCredential(
        req.headers?.authorization,
        req.headers?.['x-push-secret']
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

      res.status(200).json({
        success: true,
        passToken: issued.token,
        tier: targetRole,
        expiresAt: issued.expiresAt,
      });
      return;
    }

    // 2. Échange automatique d'une session Adhérent vérifiée (Mon Espace) si rôle Bureau/Prof/Capitaine dans Google Sheets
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

      res.status(200).json({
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

    // 3. Échange d'un secret serveur (PUSH_ADMIN_SECRET / secret de rôle) ou d'un pass délégué contre un jeton session en mémoire
    const secretOrPass = String(body.secret || '').trim();
    if (!secretOrPass) {
      res.status(400).json({
        success: false,
        error: cfg.hasAdminSecret
          ? 'Veuillez saisir votre clé ou pass Push.'
          : 'PUSH_ADMIN_SECRET non configuré sur Vercel.',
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

    res.status(200).json({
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
}
