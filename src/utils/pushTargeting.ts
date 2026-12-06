import {
  Adherent,
  ClubEvent,
  CourseGroupSchedule,
  DatesCalendrierMap,
  MatchComposition,
  Rencontre,
} from '../types/tennis';
import { normalizeDateString, parseDateToJs } from './dateUtils';
import {
  doesCourseOccurOnDate,
  findReplacingEventForCourseOnDate,
  getJourOrder,
  toFrDateKey,
} from './courseSchedule';

export interface PushTopicOption {
  id: string;
  label: string;
  description: string;
}

export const PUSH_TOPIC_OPTIONS: PushTopicOption[] = [
  {
    id: 'convocations',
    label: 'Convocations & Équipes',
    description: 'Compositions validées, horaires et rappels de rencontres',
  },
  {
    id: 'cours',
    label: 'Cours & Enseignement',
    description: 'Annulations, reports, absences et consignes de groupes',
  },
  {
    id: 'animations',
    label: 'Animations & Tournois',
    description: 'Tournois internes, soirées club, stages et AG',
  },
  {
    id: 'proshop',
    label: 'ProShop & Troc',
    description: 'Nouvelles offres partenaires et bons plans matériel',
  },
];

export interface PersonalizedPushMessageItem {
  title: string;
  body: string;
  url: string;
  tag: string;
  targetLicences: string[];
  bypassTopicFilter?: boolean;
  playerName?: string;
}

function normText(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function cleanCourseGroupName(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.split('(')[0].trim() || s;
}

const NON_COURSE_GROUPS = [
  'pratique libre',
  'non affecte',
  'a affecter',
  'aucun',
  'sans groupe',
  'sans cours',
  'cotisation seule',
  'adhesion',
  'parent',
  'non joueur',
  'loisir seul',
];

/**
 * Vérifie strictement si un adhérent est affecté à un vrai groupe d'enseignement
 * (et non en pratique libre / sans groupe / parent non-joueur).
 */
export function hasAssignedCourseGroup(adherent?: Partial<Adherent> | null): boolean {
  if (!adherent) return false;
  const clean = cleanCourseGroupName(adherent.groupeEnseignement);
  const norm = normText(clean);
  if (!norm) return false;
  return !NON_COURSE_GROUPS.some((excl) => norm === excl || norm.includes(excl));
}

export function findMatchingCourseGroupsForAdherent(
  adherent: Adherent | null | undefined,
  courses: CourseGroupSchedule[]
): CourseGroupSchedule[] {
  if (!adherent || !hasAssignedCourseGroup(adherent)) return [];
  const cleanAdhGroup = cleanCourseGroupName(adherent.groupeEnseignement);
  const normAdh = normText(cleanAdhGroup);
  if (!normAdh) return [];

  return courses
    .filter((cg) => cg.actif !== false)
    .filter((cg) => {
      const normCg = normText(cg.groupeNom);
      return (
        normCg === normAdh ||
        normCg.includes(normAdh) ||
        normAdh.includes(normCg)
      );
    })
    .sort((a, b) => {
      const dayDiff = getJourOrder(a.jour) - getJourOrder(b.jour);
      if (dayDiff !== 0) return dayDiff;
      return (a.heureDebut || '').localeCompare(b.heureDebut || '');
    });
}

export interface UpcomingCourseSessionOption {
  dateFr: string;
  label: string;
  heureDebut: string;
  heureFin: string;
  groupeNom: string;
  enseignants: string[];
  replacedByEventTitle?: string;
}

/**
 * Retourne les prochaines séances planifiées pour le groupe de l'adhérent
 * (en tenant compte de DatesCalendrier / vacances Zone B / évènements de remplacement).
 */
export function getUpcomingCourseSessionsForAdherent(
  adherent: Adherent | null | undefined,
  courses: CourseGroupSchedule[],
  datesCalendrier?: DatesCalendrierMap,
  events: ClubEvent[] = [],
  limit: number = 8
): UpcomingCourseSessionOption[] {
  if (!adherent || !hasAssignedCourseGroup(adherent)) return [];
  const matchedCourses = findMatchingCourseGroupsForAdherent(adherent, courses);
  if (matchedCourses.length === 0) return [];

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const results: UpcomingCourseSessionOption[] = [];
  const seenKeys = new Set<string>();

  for (let offset = 0; offset <= 75 && results.length < limit; offset++) {
    const d = new Date(today);
    d.setDate(today.getDate() + offset);
    const fr = toFrDateKey(d);

    for (const cg of matchedCourses) {
      if (!doesCourseOccurOnDate(cg, d, datesCalendrier)) continue;
      const key = `${fr}-${cg.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const replacing = findReplacingEventForCourseOnDate(cg, d, events);
      const dayLabel = d.toLocaleDateString('fr-FR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
      });

      results.push({
        dateFr: fr,
        label: `${dayLabel}${cg.heureDebut ? ` · ${cg.heureDebut}` : ''}`,
        heureDebut: cg.heureDebut || '',
        heureFin: cg.heureFin || '',
        groupeNom: cg.groupeNom,
        enseignants: cg.enseignants || [],
        replacedByEventTitle: replacing?.titre,
      });
    }
  }

  return results;
}

export function resolveLicencesForCourseGroup(
  groupeNom: string,
  adherents: Adherent[]
): string[] {
  const normTarget = normText(cleanCourseGroupName(groupeNom));
  if (!normTarget) return [];
  const seen = new Set<string>();
  const licences: string[] = [];

  for (const adh of adherents) {
    if (!adh.licence || !hasAssignedCourseGroup(adh)) continue;
    const normAdh = normText(cleanCourseGroupName(adh.groupeEnseignement));
    if (
      normAdh === normTarget ||
      normAdh.includes(normTarget) ||
      normTarget.includes(normAdh)
    ) {
      const lic = adh.licence.trim();
      if (!seen.has(lic)) {
        seen.add(lic);
        licences.push(lic);
      }
    }
  }
  return licences;
}

export function resolveLicencesForEvent(
  ev: ClubEvent,
  adherents: Adherent[]
): string[] {
  if (!ev.remplaceCours) return [];
  const groups = (ev.groupesConcernes || []).map((g) => g.trim()).filter(Boolean);

  if (groups.length === 0) {
    // Tous les élèves inscrits en cours sont concernés si aucun sous-groupe précisé
    const seen = new Set<string>();
    const out: string[] = [];
    for (const adh of adherents) {
      if (adh.licence && hasAssignedCourseGroup(adh)) {
        const lic = adh.licence.trim();
        if (!seen.has(lic)) {
          seen.add(lic);
          out.push(lic);
        }
      }
    }
    return out;
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const grp of groups) {
    for (const lic of resolveLicencesForCourseGroup(grp, adherents)) {
      if (!seen.has(lic)) {
        seen.add(lic);
        out.push(lic);
      }
    }
  }
  return out;
}

export function resolveLicencesForMatch(
  rencontre: Rencontre,
  adherents: Adherent[],
  overrideComposition?: MatchComposition
): string[] {
  const comp = overrideComposition || rencontre.composition;
  if (!comp) return [];

  const seen = new Set<string>();
  const licences: string[] = [];
  const addLic = (lic?: string) => {
    const clean = String(lic || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      licences.push(clean);
    }
  };

  if (Array.isArray(comp.frozenPlayers)) {
    for (const fp of comp.frozenPlayers) {
      addLic(fp.licence);
    }
  }

  const ids = [
    comp.simple1Id,
    comp.simple2Id,
    comp.simple3Id,
    comp.simple4Id,
    comp.simple5Id,
    comp.double1Player1Id,
    comp.double1Player2Id,
    comp.double2Player1Id,
    comp.double2Player2Id,
    ...(comp.remplacantIds || []),
  ].filter(Boolean) as string[];

  for (const id of ids) {
    const found = adherents.find((a) => a.id === id);
    if (found?.licence) addLic(found.licence);
  }

  return licences;
}

export function getUniqueTeamsFromRencontres(rencontres: Rencontre[]): string[] {
  const seen = new Set<string>();
  for (const r of rencontres) {
    const eq = String(r.numeroEquipe || '').trim();
    if (eq) seen.add(eq);
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b, 'fr'));
}

export function resolveLicencesForTeam(
  teamName: string,
  rencontres: Rencontre[],
  adherents: Adherent[]
): string[] {
  const normTeam = normText(teamName);
  if (!normTeam) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  const addLic = (lic?: string) => {
    const clean = String(lic || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  };

  for (const r of rencontres) {
    if (normText(r.numeroEquipe) !== normTeam) continue;
    if (r.licenceCapitaine) addLic(r.licenceCapitaine);
    for (const lic of resolveLicencesForMatch(r, adherents)) {
      addLic(lic);
    }
    if (Array.isArray(r.disponibilites)) {
      for (const d of r.disponibilites) {
        if (d.statut !== 'indisponible') {
          const found = adherents.find((a) => a.id === d.adherentId);
          if (found?.licence) addLic(found.licence);
        }
      }
    }
  }
  return out;
}

function getSlotRotationHour(comp: MatchComposition, posteLabel: string): string {
  const lower = posteLabel.toLowerCase();
  const hrs = comp.heuresRotations || {};
  if (lower.includes('simple 1') && hrs.S1) return hrs.S1;
  if (lower.includes('simple 2') && hrs.S2) return hrs.S2;
  if (lower.includes('simple 3') && hrs.S3) return hrs.S3;
  if (lower.includes('simple 4') && hrs.S4) return hrs.S4;
  if (lower.includes('simple 5') && hrs.S5) return hrs.S5;
  if (lower.includes('double 1') && hrs.D1) return hrs.D1;
  if (lower.includes('double 2') && hrs.D2) return hrs.D2;
  return comp.heureDebut || '';
}

/**
 * Construit un message Push personnalisé par joueur convoqué (poste exact,
 * heure de passage/rotation, lieu, date effective et adversaire).
 */
export function buildPersonalizedConvocationPayloads(
  rencontre: Rencontre,
  comp: MatchComposition,
  adherents: Adherent[]
): PersonalizedPushMessageItem[] {
  const byLicence = new Map<
    string,
    {
      licence: string;
      name: string;
      postes: string[];
      earliestHour: string;
    }
  >();

  const registerPlayer = (
    adherentIdOrSlotName: { id?: string; licence?: string; name?: string },
    poste: string,
    hour?: string
  ) => {
    const matchedAdh = adherentIdOrSlotName.id
      ? adherents.find((a) => a.id === adherentIdOrSlotName.id)
      : undefined;
    const lic = String(adherentIdOrSlotName.licence || matchedAdh?.licence || '').trim();
    const name = String(adherentIdOrSlotName.name || matchedAdh?.nomPrenom || '').trim();
    if (!lic) return;

    const existing = byLicence.get(lic) || {
      licence: lic,
      name,
      postes: [],
      earliestHour: hour || '',
    };
    const posteDisplay = hour ? `${poste} (${hour})` : poste;
    if (!existing.postes.includes(posteDisplay)) {
      existing.postes.push(posteDisplay);
    }
    if (hour && (!existing.earliestHour || hour < existing.earliestHour)) {
      existing.earliestHour = hour;
    }
    byLicence.set(lic, existing);
  };

  if (Array.isArray(comp.frozenPlayers) && comp.frozenPlayers.length > 0) {
    for (const fp of comp.frozenPlayers) {
      const hour = getSlotRotationHour(comp, fp.poste);
      registerPlayer(
        { id: fp.adherentId, licence: fp.licence, name: fp.nomPrenom },
        fp.poste,
        hour
      );
    }
  } else {
    const slotPairs: Array<[string | undefined, string, string]> = [
      [comp.simple1Id, 'Simple 1', 'S1'],
      [comp.simple2Id, 'Simple 2', 'S2'],
      [comp.simple3Id, 'Simple 3', 'S3'],
      [comp.simple4Id, 'Simple 4', 'S4'],
      [comp.simple5Id, 'Simple 5', 'S5'],
      [comp.double1Player1Id, 'Double 1', 'D1'],
      [comp.double1Player2Id, 'Double 1', 'D1'],
      [comp.double2Player1Id, 'Double 2', 'D2'],
      [comp.double2Player2Id, 'Double 2', 'D2'],
    ];
    for (const [id, label, code] of slotPairs) {
      if (!id) continue;
      const hour = comp.heuresRotations?.[code] || comp.heureDebut || '';
      registerPlayer({ id }, label, hour);
    }
    for (const remId of comp.remplacantIds || []) {
      registerPlayer({ id: remId }, 'Remplaçant', comp.heureDebut || '');
    }
  }

  const effectiveDate = normalizeDateString(
    comp.dateRencontreValidee || rencontre.dateRencontre || ''
  );
  const parsedDate = parseDateToJs(effectiveDate);
  const dateDisplay = parsedDate
    ? parsedDate.toLocaleDateString('fr-FR', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
      })
    : effectiveDate;

  const clubAccueil = rencontre.clubAccueilNom || 'TC Muzillac';
  const clubVisiteur = rencontre.clubVisiteurNom || 'Adversaire';
  const isHome = clubAccueil.toLowerCase().includes('muzillac');
  const adversaire = isHome ? clubVisiteur : clubAccueil;
  const lieu =
    comp.lieuRencontre ||
    (isHome ? 'Clos des Moines (Muzillac)' : rencontre.villeInstallation || clubAccueil);

  const items: PersonalizedPushMessageItem[] = [];
  byLicence.forEach((entry) => {
    const firstName = entry.name ? entry.name.split(/\s+/)[0] : '';
    const title = `Convocation ${rencontre.numeroEquipe} · ${dateDisplay}`.slice(0, 120);
    const postesStr = entry.postes.join(' + ');
    const rdvHour = entry.earliestHour || comp.heureDebut || '';
    const body = `${
      firstName ? `${firstName}, v` : 'V'
    }ous êtes convoqué(e) vs ${adversaire} : ${postesStr}${
      rdvHour ? ` · RDV ${rdvHour}` : ''
    } · ${lieu}.`.slice(0, 500);

    items.push({
      title,
      body,
      url: '/?tab=mon_espace',
      tag: `tcm-convoc-${rencontre.id}-${entry.licence}`,
      targetLicences: [entry.licence],
      bypassTopicFilter: false,
      playerName: entry.name,
    });
  });

  return items;
}
