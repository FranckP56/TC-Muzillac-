import { Adherent, ClubInfo } from '../types/tennis';

export type RelanceTemplateType = 'adhesion_simple' | 'adhesion_cours' | 'parent_eleve';

export const CLUB_DEFAULT_PHONE = '02 97 41 58 90';
export const CLUB_DEFAULT_EMAIL = 'tennisclubmuzillac@gmail.com';
export const CLUB_DEFAULT_ADDRESS = 'Complexe du Clos des Moines';
export const CLUB_DEFAULT_CP = '56190';
export const CLUB_DEFAULT_CITY = 'Muzillac';
export const CLUB_SEASON_LABEL = '2026/2027';

export const RIB_PDF_PATH = '/assets/aistudio/RIB_TCM_e876fa54.pdf';

export const CLUB_RIB = {
  banqueNom: 'Crédit Mutuel de Bretagne',
  domiciliation: 'CCM MUZILLAC',
  titulaire: 'TENNIS CLUB MUZILLACAIS',
  adresseTitulaire: '6B YOFF, 56190 AMBON',
  codeBanque: '15589',
  codeGuichet: '56920',
  numeroCompte: '00966015044',
  cleRib: '67',
  devise: 'EUR',
  iban: 'FR76 1558 9569 2000 9660 1504 467',
  bic: 'CMBRFR2BXXX',
} as const;

export const RELANCE_TEMPLATE_META: Record<
  RelanceTemplateType,
  { id: RelanceTemplateType; shortLabel: string; label: string }
> = {
  adhesion_simple: {
    id: 'adhesion_simple',
    shortLabel: 'Adhésion simple',
    label: 'Adhésion simple (pratique libre)',
  },
  adhesion_cours: {
    id: 'adhesion_cours',
    shortLabel: 'Avec cours',
    label: 'Adhésion avec cours collectifs',
  },
  parent_eleve: {
    id: 'parent_eleve',
    shortLabel: "Parent d'élève",
    label: "Adhésion parent d'élève",
  },
};

export function getRibPdfUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${RIB_PDF_PATH}`;
  }
  return RIB_PDF_PATH;
}

export function formatMontantEur(value: number | undefined): string {
  const abs = Math.abs(value || 0);
  return Number.isInteger(abs) ? String(abs) : abs.toFixed(2).replace('.', ',');
}

export function getEffectiveClubPhone(clubInfo: ClubInfo): string {
  const raw = (clubInfo.telephone || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!raw || digits === '0297416780') {
    return CLUB_DEFAULT_PHONE;
  }
  return raw;
}

export function getEffectiveClubIban(clubInfo: ClubInfo): string {
  const custom = (clubInfo.ribIban || '').trim();
  return custom || CLUB_RIB.iban;
}

export function getClubModalitesStrict(clubInfo: ClubInfo): string {
  return (clubInfo.modalitesPaiement || '').trim();
}

/**
 * Détecte automatiquement le modèle de relance adapté au profil de l'adhérent
 * (aligné sur la logique de attestationUtils.ts).
 */
export function detectRelanceTemplateType(adherent: Adherent): RelanceTemplateType {
  const groupe = (adherent.groupeEnseignement || '').toLowerCase();
  const formule = (adherent.formuleCours || '').toLowerCase();
  const typeLicence = (adherent.typeLicence || '').toLowerCase();

  const isParentOnly =
    groupe.includes('parent') ||
    formule.includes('parent') ||
    typeLicence.includes('parent');

  if (isParentOnly) {
    return 'parent_eleve';
  }

  const isCours =
    Boolean(adherent.inscritEnCours) ||
    (groupe !== '' &&
      !groupe.includes('libre') &&
      !groupe.includes('sans cours'));

  return isCours ? 'adhesion_cours' : 'adhesion_simple';
}

export function buildRibTextBlock(clubInfo: ClubInfo): string {
  const iban = getEffectiveClubIban(clubInfo);
  const ribUrl = getRibPdfUrl();
  const isOfficialIban =
    iban.replace(/\s+/g, '').toUpperCase() === CLUB_RIB.iban.replace(/\s+/g, '').toUpperCase();

  const lines = [
    'RIB du club (virement bancaire) :',
    `- Titulaire : ${CLUB_RIB.titulaire}`,
    `- IBAN : ${iban}`,
    ...(isOfficialIban ? [`- BIC : ${CLUB_RIB.bic}`] : []),
    `- RIB (PDF) : ${ribUrl}`,
  ];

  return lines.join('\n');
}

export function buildDepotMailboxNote(): string {
  return "Vous pouvez déposer votre règlement dans la boîte aux lettres du club située à l'intérieur de la salle pendant les heures de cours.";
}

function buildPaymentSection(clubInfo: ClubInfo): string {
  const modalites = getClubModalitesStrict(clubInfo);
  const lines: string[] = [];

  if (modalites) {
    lines.push(`Modalités de règlement :\n${modalites}`);
  } else {
    lines.push(
      "Modalités de règlement :\nMerci de vous référer aux informations de règlement du club ou de nous contacter."
    );
  }

  lines.push('');
  lines.push(buildDepotMailboxNote());
  lines.push('');
  lines.push(buildRibTextBlock(clubInfo));

  return lines.join('\n');
}

function buildClubSignature(clubInfo: ClubInfo): string {
  const clubNom = clubInfo.nom || 'Tennis Club de Muzillac';
  const phone = getEffectiveClubPhone(clubInfo);
  const email = (clubInfo.email || CLUB_DEFAULT_EMAIL).trim();
  const adresse = (clubInfo.adresse || CLUB_DEFAULT_ADDRESS).trim();
  const cp = (clubInfo.codePostal || CLUB_DEFAULT_CP).trim();
  const ville = (clubInfo.ville || CLUB_DEFAULT_CITY).trim();

  return [
    `Le Bureau du ${clubNom} (TCM)`,
    `${phone} • ${email}`,
    `${adresse}, ${cp} ${ville}`,
  ].join('\n');
}

export function buildRelanceEmailSubject(
  templateType: RelanceTemplateType = 'adhesion_simple'
): string {
  switch (templateType) {
    case 'adhesion_cours':
      return `Tennis Club de Muzillac (TCM) - Régularisation de votre adhésion avec cours ${CLUB_SEASON_LABEL}`;
    case 'parent_eleve':
      return `Tennis Club de Muzillac (TCM) - Régularisation de votre adhésion parent d'élève ${CLUB_SEASON_LABEL}`;
    case 'adhesion_simple':
    default:
      return `Tennis Club de Muzillac (TCM) - Régularisation de votre adhésion ${CLUB_SEASON_LABEL}`;
  }
}

function buildRelanceIntro(
  adherent: Adherent,
  clubInfo: ClubInfo,
  type: RelanceTemplateType
): string {
  const montant = formatMontantEur(adherent.soldeDu);
  const groupe = (adherent.groupeEnseignement || adherent.formuleCours || '').trim();
  const clubNom = clubInfo.nom || 'Tennis Club de Muzillac';

  if (type === 'adhesion_cours') {
    const groupeSuffix = groupe ? ` (groupe : ${groupe})` : '';
    return `Sauf erreur de notre part, votre compte adhérent au ${clubNom} présente un solde restant dû de ${montant} € pour votre adhésion avec cours collectifs de la saison sportive ${CLUB_SEASON_LABEL}${groupeSuffix}.`;
  }
  if (type === 'parent_eleve') {
    return `Sauf erreur de notre part, votre compte au ${clubNom} présente un solde restant dû de ${montant} € pour votre adhésion parent d'élève de la saison sportive ${CLUB_SEASON_LABEL}.`;
  }
  return `Sauf erreur de notre part, votre compte adhérent au ${clubNom} présente un solde restant dû de ${montant} € pour votre adhésion simple (pratique libre / accès aux courts) de la saison sportive ${CLUB_SEASON_LABEL}.`;
}

export function buildRelanceSms(
  adherent: Adherent,
  clubInfo: ClubInfo,
  templateType?: RelanceTemplateType
): string {
  const type = templateType ?? detectRelanceTemplateType(adherent);
  const phone = getEffectiveClubPhone(clubInfo);
  const intro = buildRelanceIntro(adherent, clubInfo, type);

  return [
    `Bonjour ${adherent.nomPrenom},`,
    intro,
    '',
    buildPaymentSection(clubInfo),
    '',
    'Si vous avez déjà effectué votre règlement récemment, merci de ne pas tenir compte de ce message.',
    `Contact club : ${phone}. Sportivement, le TCM.`,
  ].join('\n');
}

export function buildRelanceEmailBody(
  adherent: Adherent,
  clubInfo: ClubInfo,
  templateType?: RelanceTemplateType
): string {
  const type = templateType ?? detectRelanceTemplateType(adherent);
  const intro = buildRelanceIntro(adherent, clubInfo, type);

  return [
    `Bonjour ${adherent.nomPrenom},`,
    '',
    intro,
    '',
    buildPaymentSection(clubInfo),
    '',
    'Si vous avez déjà effectué votre règlement récemment, merci de ne pas tenir compte de ce message.',
    '',
    'Restant à votre disposition pour toute question,',
    'Bien sportivement,',
    '',
    buildClubSignature(clubInfo),
  ].join('\n');
}
