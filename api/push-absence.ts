import {
  dispatchCourseAbsenceAlert,
  dispatchMatchUnavailabilityAlert,
} from '../server/pushService.ts';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method Not Allowed' });
    return;
  }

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
      res.status(200).json(result);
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
    res.status(200).json(result);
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
}
