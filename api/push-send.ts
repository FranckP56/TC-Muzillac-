import {
  dispatchPersonalizedPushBatch,
  dispatchPushNotifications,
  extractProvidedPushCredential,
  fetchSubscriptionsFromSheet,
  verifySecretOrToken,
} from '../server/pushService.ts';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  const cred = extractProvidedPushCredential(
    req.headers?.authorization,
    req.headers?.['x-push-secret']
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
      res.status(200).json({
        success: true,
        tier: auth.tier,
        totalSubscribers: subs.length,
        byRole,
      });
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

    // Mode 1 : Envoi groupé personnalisé (ex: convocations individuelles par joueur)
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
      res.status(200).json(result);
      return;
    }

    // Mode 2 : Envoi classique ciblé par rôle / licences / topics
    const targetLicences = Array.isArray(body.targetLicences) ? body.targetLicences : undefined;
    const targetRole = typeof body.targetRole === 'string' ? body.targetRole.trim().toLowerCase() : 'all';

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
        res.status(403).json({
          success: false,
          error: 'Un capitaine ne peut pas cibler ce rôle.',
        });
        return;
      }
    }

    if (auth.tier === 'prof' && targetRole === 'admin') {
      res.status(403).json({
        success: false,
        error: 'Ciblage réservé à l’administrateur.',
      });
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
    res.status(200).json(result);
  } catch (err: any) {
    const msg = String(err?.message || "Erreur lors de l'envoi des notifications.");
    const status = msg.includes('obligatoires') ? 400 : 500;
    res.status(status).json({ success: false, error: msg });
  }
}
