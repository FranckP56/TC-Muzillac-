import { getVapidConfig } from '../server/pushService.ts';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ success: false, error: 'Method Not Allowed' });
    return;
  }

  const config = getVapidConfig();
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    configured: config.configured,
    hasAdminSecret: config.hasAdminSecret,
    publicKey: config.configured ? config.publicKey : null,
  });
}
