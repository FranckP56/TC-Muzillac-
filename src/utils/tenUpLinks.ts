import { CapitaineEntry, Rencontre } from '../types/tennis';

function normalizeText(value?: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSexeCode(value?: string): 'H' | 'F' | 'MIXTE' | '' {
  const s = normalizeText(value);
  if (!s) return '';
  if (s === 'f' || s.startsWith('f ') || s.includes('dame') || s.includes('fem') || s.includes('fille')) {
    return 'F';
  }
  if (s.includes('mix')) return 'MIXTE';
  if (s === 'h' || s.startsWith('h ') || s.includes('hom') || s.includes('mess') || s.includes('garc')) {
    return 'H';
  }
  return '';
}

function extractTeamNumber(value?: string): string {
  const digits = (value || '').replace(/\D/g, '');
  return digits ? String(parseInt(digits, 10)) : '';
}

function extractChampionshipKey(value?: string): string {
  const s = normalizeText(value);
  if (!s) return '';
  if (s.includes('baden')) return 'baden_cup';
  if (s.includes('11/12') || s.includes('11-12') || s.includes('11 12')) return '11_12';
  if (s.includes('13/14') || s.includes('13-14') || s.includes('13 14')) return '13_14';
  if (s.includes('15/16') || s.includes('15-16') || s.includes('15 16')) return '15_16';
  if (s.includes('17/18') || s.includes('17-18') || s.includes('17 18')) return '17_18';

  const ageMatch = s.match(/(?:^|\D)(35|45|55|65|75)(?:\s*ans|\D|$)/);
  if (ageMatch) return `age_${ageMatch[1]}`;

  if (s.includes('senior')) return 'senior';
  return s;
}

function extractLicenceDigits(licence?: string): string {
  if (!licence) return '';
  const firstPart = licence.trim().split(/[\s\-]+/)[0] || '';
  return firstPart.replace(/\D/g, '');
}

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

/**
 * Rapproche une rencontre du tableau correspondant dans l'onglet "Capitaines"
 * en croisant :
 * - Colonne A : sexe / championnat / numéro d'équipe
 * - Colonne B : nom/prénom du capitaine (et licence si présente)
 * Retourne le lien Ten'Up (colonne F) s'il est valide.
 */
export function findTenUpLinkForRencontre(
  rencontre: Rencontre,
  capitaines?: CapitaineEntry[]
): string | null {
  if (!rencontre || !Array.isArray(capitaines) || capitaines.length === 0) {
    return null;
  }

  const matchSexe = normalizeSexeCode(rencontre.sexeHomologation);
  const matchTeamNum = extractTeamNumber(rencontre.numeroEquipe);
  const matchChampCombined = `${rencontre.libelleHomologation || ''} ${rencontre.categorieAgeHomologation || ''}`;
  const matchChampKey = extractChampionshipKey(matchChampCombined);

  const matchLicDigits = extractLicenceDigits(rencontre.licenceCapitaine);
  const matchCapFull = normalizeText(`${rencontre.nomCapitaine || ''} ${rencontre.prenomCapitaine || ''}`);
  const matchCapTokens = matchCapFull.split(' ').filter((t) => t.length >= 2);

  let bestLink: string | null = null;
  let bestScore = 0;

  for (const cap of capitaines) {
    const link = (cap.lienChampionnat || '').trim();
    if (!isSafeHttpUrl(link)) continue;

    const capSexe = normalizeSexeCode(cap.sexe);
    const capTeamNum = extractTeamNumber(cap.numeroEquipe);
    const capChampKey = extractChampionshipKey(cap.championnat || cap.equipeRaw);

    // Le sexe et la catégorie/championnat doivent être cohérents
    if (matchSexe && capSexe && matchSexe !== capSexe) continue;
    if (matchChampKey && capChampKey && matchChampKey !== capChampKey) continue;
    if (matchTeamNum && capTeamNum && matchTeamNum !== capTeamNum) continue;

    let score = 100;

    // Bonus fort si la licence du capitaine correspond
    const capLicDigits = extractLicenceDigits(cap.licence);
    if (matchLicDigits && capLicDigits && matchLicDigits === capLicDigits) {
      score += 30;
    }

    // Bonus si le nom/prénom du capitaine correspond
    const capNameNorm = normalizeText(cap.nomPrenom);
    if (capNameNorm && matchCapTokens.length > 0) {
      const matchedTokens = matchCapTokens.filter((tok) => capNameNorm.includes(tok));
      if (matchedTokens.length === matchCapTokens.length) {
        score += 20;
      } else if (matchedTokens.length > 0) {
        score += 10;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestLink = link;
    }
  }

  return bestLink;
}
