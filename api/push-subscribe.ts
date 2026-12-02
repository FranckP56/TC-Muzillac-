import {
  saveSubscriptionToSheet,
  sanitizeSubscriptionMetadata,
  validatePushSubscription,
} from '../server/pushService.ts';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method Not Allowed' });
    return;
  }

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
    res.status(200).json({ success: true });
  } catch (err: any) {
    res.status(502).json({
      success: false,
      error: err?.message || "Impossible d'enregistrer l'abonnement Push dans Google Sheets.",
    });
  }
}
