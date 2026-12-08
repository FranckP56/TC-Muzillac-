import { APPS_SCRIPT_WEB_APP_URL, invalidateAppsScriptCache } from './googleSheets';
import {
  AdherentSession,
  CreneauPrefere,
  DisponibiliteStatut,
  JoueurDisponibilite,
  JoueurIndisponibilite,
  PreferenceJeu,
} from '../types/tennis';

const ADHERENT_SESSION_STORAGE_KEY = 'tcm_adherent_session_v1';

/**
 * Calcule la fin de la saison sportive fédérale (31 août à 23h59m59s) :
 * - Du 1er septembre au 31 décembre de l'année N : expire le 31 août (N + 1)
 * - Du 1er janvier au 31 août de l'année N : expire le 31 août N
 */
export function getSeasonExpirationTimestamp(nowMs: number = Date.now()): number {
  const d = new Date(nowMs);
  const targetYear = d.getMonth() >= 8 ? d.getFullYear() + 1 : d.getFullYear();
  return new Date(targetYear, 7, 31, 23, 59, 59, 999).getTime();
}

export function getSeasonExpirationLabel(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const targetYear = d.getMonth() >= 8 ? d.getFullYear() + 1 : d.getFullYear();
  return `31 août ${targetYear}`;
}

export function saveStoredAdherentSession(session: AdherentSession): void {
  try {
    const payload = JSON.stringify(session);
    if (session.rememberDevice !== false) {
      localStorage.setItem(ADHERENT_SESSION_STORAGE_KEY, payload);
      sessionStorage.removeItem(ADHERENT_SESSION_STORAGE_KEY);
    } else {
      sessionStorage.setItem(ADHERENT_SESSION_STORAGE_KEY, payload);
      localStorage.removeItem(ADHERENT_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignorer si stockage bloqué
  }
}

export function loadStoredAdherentSession(): AdherentSession | null {
  try {
    const raw =
      localStorage.getItem(ADHERENT_SESSION_STORAGE_KEY) ||
      sessionStorage.getItem(ADHERENT_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdherentSession;
    if (!parsed || !parsed.sessionToken || !parsed.verifiedLicence) {
      clearStoredAdherentSession();
      return null;
    }
    if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
      clearStoredAdherentSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearStoredAdherentSession(): void {
  try {
    localStorage.removeItem(ADHERENT_SESSION_STORAGE_KEY);
    sessionStorage.removeItem(ADHERENT_SESSION_STORAGE_KEY);
  } catch {
    // Ignorer
  }
}

export function normalizeLicenceKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-\.]+/g, '');
}

export function extractLicenceDigits(raw: string): string {
  return normalizeLicenceKey(raw).replace(/\D/g, '').replace(/^0+/, '');
}

/**
 * Compare deux numéros de licence FFT en tolérant l'absence de la lettre finale
 * ou des zéros initiaux (ex: "1234567" correspond à "1234567A" ou "01234567A").
 */
export function licencesMatch(a?: string | null, b?: string | null): boolean {
  const normA = normalizeLicenceKey(a || '');
  const normB = normalizeLicenceKey(b || '');
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const digA = extractLicenceDigits(normA);
  const digB = extractLicenceDigits(normB);
  if (!digA || digA.length < 4 || digA !== digB) return false;

  const letterA = normA.replace(/[^A-Z]/g, '');
  const letterB = normB.replace(/[^A-Z]/g, '');
  if (letterA && letterB) {
    return letterA === letterB;
  }
  return true;
}

export function normalizeEmailKey(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

async function postAppsScriptJson(
  payload: Record<string, any>,
  appsScriptUrl: string = APPS_SCRIPT_WEB_APP_URL
): Promise<{ ok: boolean; data?: any; error?: string; scriptUpdateNeeded?: boolean }> {
  const targetUrl = appsScriptUrl || APPS_SCRIPT_WEB_APP_URL;

  try {
    const proxyUrl = `/api/gas-proxy?url=${encodeURIComponent(targetUrl)}`;
    const res = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });

    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        ok: false,
        error:
          "Réponse invalide du serveur Google Apps Script. Vérifiez que le script Code.gs est bien redéployé en Application Web.",
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        error: parsed?.error || "Erreur lors de la communication avec Google Apps Script.",
      };
    }

    if (parsed && parsed.success === false) {
      const msg = String(parsed.error || 'Opération refusée.');
      const isUnknownAction = msg.toLowerCase().includes('action inconnue');
      const isMailPermission =
        msg.includes('script.send_mail') || msg.includes('MailApp.sendEmail');
      return {
        ok: false,
        scriptUpdateNeeded: isUnknownAction,
        error: isUnknownAction
          ? "La version actuelle du script Code.gs sur Google Sheets ne contient pas encore le module Espace Adhérent. Demandez à un administrateur de mettre à jour et redéployer Code.gs."
          : isMailPermission
            ? "L'autorisation d'envoi d'e-mails n'a pas encore été validée dans Google Apps Script. L'administrateur doit exécuter une fonction dans l'éditeur Apps Script pour accepter la permission d'envoi, puis publier une nouvelle version du déploiement."
            : msg,
        data: parsed,
      };
    }

    return { ok: true, data: parsed };
  } catch (err: any) {
    return {
      ok: false,
      error: `Serveur de vérification momentanément indisponible (${err?.message || 'erreur réseau'}).`,
    };
  }
}

export interface RequestOtpResult {
  success: boolean;
  maskedEmail?: string;
  expiresInSeconds?: number;
  error?: string;
  scriptUpdateNeeded?: boolean;
}

/**
 * Demande l'envoi d'un code à usage unique à l'adresse e-mail enregistrée pour ce numéro de licence.
 * La génération, le stockage temporaire et l'envoi s'effectuent exclusivement côté Google Apps Script.
 */
export async function requestAdherentOtp(
  licence: string,
  appsScriptUrl: string = APPS_SCRIPT_WEB_APP_URL
): Promise<RequestOtpResult> {
  const cleanLic = normalizeLicenceKey(licence);
  if (!cleanLic || cleanLic.length < 4) {
    return {
      success: false,
      error: 'Veuillez saisir un numéro de licence FFT valide.',
    };
  }

  const res = await postAppsScriptJson(
    {
      action: 'requestAdherentOtp',
      licence: cleanLic,
    },
    appsScriptUrl
  );

  if (!res.ok || !res.data) {
    return {
      success: false,
      error: res.error || "Impossible d'envoyer le code de vérification.",
      scriptUpdateNeeded: res.scriptUpdateNeeded,
    };
  }

  return {
    success: true,
    maskedEmail: String(res.data.maskedEmail || ''),
    expiresInSeconds: Number(res.data.expiresInSeconds) || 600,
  };
}

export interface VerifyOtpResult {
  success: boolean;
  session?: AdherentSession;
  attemptsRemaining?: number;
  error?: string;
  scriptUpdateNeeded?: boolean;
}

/**
 * Vérifie le code à 6 chiffres auprès de Google Apps Script et ouvre une session temporaire en mémoire.
 */
export async function verifyAdherentOtp(
  licence: string,
  code: string,
  appsScriptUrl: string = APPS_SCRIPT_WEB_APP_URL
): Promise<VerifyOtpResult> {
  const cleanLic = normalizeLicenceKey(licence);
  const cleanCode = String(code || '').replace(/\D/g, '').trim();

  if (!cleanLic) {
    return { success: false, error: 'Numéro de licence manquant.' };
  }
  if (!/^\d{6}$/.test(cleanCode)) {
    return { success: false, error: 'Le code de vérification doit contenir exactement 6 chiffres.' };
  }

  const res = await postAppsScriptJson(
    {
      action: 'verifyAdherentOtp',
      licence: cleanLic,
      code: cleanCode,
    },
    appsScriptUrl
  );

  if (!res.ok || !res.data) {
    return {
      success: false,
      error: res.error || 'Code de vérification incorrect ou expiré.',
      attemptsRemaining:
        typeof res.data?.attemptsRemaining === 'number' ? res.data.attemptsRemaining : undefined,
      scriptUpdateNeeded: res.scriptUpdateNeeded,
    };
  }

  const sessionToken = String(res.data.sessionToken || '').trim();
  const verifiedEmail = normalizeEmailKey(res.data.verifiedEmail || '');
  const familyLicences = Array.isArray(res.data.familyLicences)
    ? res.data.familyLicences.map((l: any) => normalizeLicenceKey(String(l)))
    : [cleanLic];

  if (!sessionToken) {
    return {
      success: false,
      error: 'Jeton de session non reçu depuis Apps Script.',
    };
  }

  const verifiedAt = Date.now();
  const seasonEnd = getSeasonExpirationTimestamp(verifiedAt);
  const expiresAt =
    typeof res.data.expiresAt === 'number' && res.data.expiresAt >= seasonEnd - 86400000
      ? res.data.expiresAt
      : seasonEnd;

  return {
    success: true,
    session: {
      sessionToken,
      verifiedLicence: normalizeLicenceKey(res.data.verifiedLicence || cleanLic),
      verifiedEmail,
      maskedEmail: String(res.data.maskedEmail || verifiedEmail),
      familyLicences,
      verifiedAt,
      expiresAt,
      rememberDevice: true,
    },
  };
}

/**
 * Révoque le jeton de session côté Google Apps Script lors de la déconnexion manuelle.
 */
export async function logoutAdherentSessionRemote(
  sessionToken: string,
  appsScriptUrl: string = APPS_SCRIPT_WEB_APP_URL
): Promise<void> {
  if (!sessionToken) return;
  try {
    await postAppsScriptJson(
      {
        action: 'logoutAdherentSession',
        sessionToken,
      },
      appsScriptUrl
    );
  } catch {
    // Déconnexion locale déjà garantie
  }
}

export interface UpdateMinorParentResult {
  success: boolean;
  representantLegal?: string;
  error?: string;
}

/**
 * Met à jour uniquement le nom du représentant légal (parent) pour un adhérent mineur authentifié.
 */
export async function updateMinorParentRemote(
  licence: string,
  sessionToken: string,
  representantLegal: string,
  appsScriptUrl: string = APPS_SCRIPT_WEB_APP_URL
): Promise<UpdateMinorParentResult> {
  const cleanLic = normalizeLicenceKey(licence);
  const cleanParent = String(representantLegal || '')
    .trim()
    .replace(/^[=+\-@]+/, '')
    .slice(0, 120);

  if (!cleanParent) {
    return {
      success: false,
      error: 'Veuillez saisir le nom et le prénom du parent ou représentant légal.',
    };
  }

  if (!sessionToken) {
    return {
      success: false,
      error: 'Session expirée. Veuillez vous reconnecter.',
    };
  }

  const res = await postAppsScriptJson(
    {
      action: 'updateMinorParent',
      licence: cleanLic,
      sessionToken,
      representantLegal: cleanParent,
    },
    appsScriptUrl
  );

  if (!res.ok) {
    return {
      success: false,
      error: res.error || "Impossible d'enregistrer le représentant légal.",
    };
  }

  return {
    success: true,
    representantLegal: cleanParent,
  };
}

export interface SaveAdherentDispoResult {
  success: boolean;
  disponibilite?: JoueurDisponibilite;
  error?: string;
  scriptUpdateNeeded?: boolean;
}

export async function saveAdherentDisponibiliteRemote(
  params: {
    sessionToken: string;
    licence: string;
    adherentId: string;
    rencontreId: string;
    dateRencontre: string;
    statut: DisponibiliteStatut;
    preferenceJeu?: PreferenceJeu;
    creneauPrefere?: CreneauPrefere;
    motif?: string;
    commentaire?: string;
  },
  appsScriptUrl: string = APPS_SCRIPT_WEB_APP_URL
): Promise<SaveAdherentDispoResult> {
  if (!params.sessionToken) {
    return { success: false, error: 'Session expirée. Veuillez vous reconnecter.' };
  }
  const cleanLic = normalizeLicenceKey(params.licence);
  const cleanComment = String(params.commentaire || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .replace(/^[=+\-@]+/, '')
    .slice(0, 220);
  const cleanMotif = String(params.motif || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .replace(/^[=+\-@]+/, '')
    .slice(0, 80);

  const res = await postAppsScriptJson(
    {
      action: 'saveAdherentDisponibilite',
      sessionToken: params.sessionToken,
      licence: cleanLic,
      adherentId: params.adherentId,
      rencontreId: params.rencontreId,
      dateRencontre: params.dateRencontre,
      statut: params.statut,
      preferenceJeu: params.preferenceJeu || 'simple_et_double',
      creneauPrefere: params.creneauPrefere || 'journee',
      motif: cleanMotif,
      commentaire: cleanComment,
    },
    appsScriptUrl
  );

  if (!res.ok) {
    return {
      success: false,
      error: res.error || "Impossible d'enregistrer votre disponibilité.",
      scriptUpdateNeeded: res.scriptUpdateNeeded,
    };
  }

  invalidateAppsScriptCache();
  return {
    success: true,
    disponibilite: res.data?.disponibilite,
  };
}

export interface SaveAdherentIndispoResult {
  success: boolean;
  indisponibilite?: JoueurIndisponibilite;
  error?: string;
  scriptUpdateNeeded?: boolean;
}

export async function saveAdherentIndisponibiliteRemote(
  params: {
    sessionToken: string;
    licence: string;
    adherentId: string;
    id?: string;
    dateDebut: string;
    dateFin: string;
    motif: string;
    commentaire?: string;
  },
  appsScriptUrl: string = APPS_SCRIPT_WEB_APP_URL
): Promise<SaveAdherentIndispoResult> {
  if (!params.sessionToken) {
    return { success: false, error: 'Session expirée. Veuillez vous reconnecter.' };
  }
  const cleanLic = normalizeLicenceKey(params.licence);
  const cleanMotif = String(params.motif || 'Blessure')
    .trim()
    .replace(/^[=+\-@]+/, '')
    .slice(0, 60);
  const cleanComment = String(params.commentaire || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .replace(/^[=+\-@]+/, '')
    .slice(0, 200);

  const res = await postAppsScriptJson(
    {
      action: 'saveAdherentIndisponibilite',
      sessionToken: params.sessionToken,
      licence: cleanLic,
      adherentId: params.adherentId,
      id: params.id,
      dateDebut: params.dateDebut,
      dateFin: params.dateFin,
      motif: cleanMotif,
      commentaire: cleanComment,
    },
    appsScriptUrl
  );

  if (!res.ok) {
    return {
      success: false,
      error: res.error || "Impossible d'enregistrer cette période d'indisponibilité.",
      scriptUpdateNeeded: res.scriptUpdateNeeded,
    };
  }

  invalidateAppsScriptCache();
  return {
    success: true,
    indisponibilite: res.data?.indisponibilite,
  };
}

export async function deleteAdherentIndisponibiliteRemote(
  params: {
    sessionToken: string;
    licence: string;
    id: string;
  },
  appsScriptUrl: string = APPS_SCRIPT_WEB_APP_URL
): Promise<{ success: boolean; error?: string; scriptUpdateNeeded?: boolean }> {
  if (!params.sessionToken) {
    return { success: false, error: 'Session expirée. Veuillez vous reconnecter.' };
  }
  const res = await postAppsScriptJson(
    {
      action: 'deleteAdherentIndisponibilite',
      sessionToken: params.sessionToken,
      licence: normalizeLicenceKey(params.licence),
      id: params.id,
    },
    appsScriptUrl
  );

  if (!res.ok) {
    return {
      success: false,
      error: res.error || "Impossible de supprimer cette période d'indisponibilité.",
      scriptUpdateNeeded: res.scriptUpdateNeeded,
    };
  }

  invalidateAppsScriptCache();
  return { success: true };
}
