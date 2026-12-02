import {
  removeSubscriptionFromSheet,
  validatePushSubscription,
} from '../server/pushService.ts';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method Not Allowed' });
    return;
  }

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
    res.status(200).json({ success: true });
  } catch (err: any) {
    res.status(502).json({
      success: false,
      error: err?.message || "Impossible de supprimer l'abonnement Push.",
    });
  }
}
