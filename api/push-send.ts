import {
  dispatchPushNotifications,
  fetchSubscriptionsFromSheet,
  verifyPushAdminAuth,
} from '../server/pushService.ts';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  const authCheck = verifyPushAdminAuth(req.headers?.authorization, req.headers?.['x-push-secret']);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ success: false, error: authCheck.error });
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
    const result = await dispatchPushNotifications({
      title: body.title,
      body: body.body,
      url: body.url,
      tag: body.tag,
      targetRole: body.targetRole,
      targetLicences: Array.isArray(body.targetLicences) ? body.targetLicences : undefined,
      targetTopics: Array.isArray(body.targetTopics) ? body.targetTopics : undefined,
    });
    res.status(200).json(result);
  } catch (err: any) {
    const msg = String(err?.message || "Erreur lors de l'envoi des notifications.");
    const status = msg.includes('obligatoires') ? 400 : 500;
    res.status(status).json({ success: false, error: msg });
  }
}
