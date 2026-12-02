import { generateFreshVapidKeys, getVapidConfig, verifyPushAdminAuth } from '../server/pushService.ts';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method Not Allowed' });
    return;
  }

  // Si PUSH_ADMIN_SECRET est déjà configuré sur le serveur, exiger son authentification
  const config = getVapidConfig();
  if (config.hasAdminSecret) {
    const authCheck = verifyPushAdminAuth(req.headers?.authorization, req.headers?.['x-push-secret']);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ success: false, error: authCheck.error });
      return;
    }
  }

  const generated = generateFreshVapidKeys();
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    ...generated,
  });
}
