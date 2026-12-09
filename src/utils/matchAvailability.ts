import {
  Adherent,
  ClubInfo,
  CreneauPrefere,
  DisponibiliteStatut,
  JoueurDisponibilite,
  JoueurIndisponibilite,
  MatchComposition,
  PreferenceJeu,
  Rencontre,
} from '../types/tennis';
import {
  getCompetitionFormat,
  getEffectiveMatchDate,
  sanitizeCompositionForFormat,
} from './competitionFormats';
import {
  isBadenCupMatch,
  isSameWeekend,
  normalizeDateString,
  parseDateToJs,
} from './dateUtils';
import { checkFFT2027Eligibility } from './fftEligibility';
import { isLicencieMuzillac, isNonPlayingBureauMember } from './licencies';

export const DATE_DISPO_PREFIX = 'DATE:';

export type DateDisponibilitesMap = Record<string, JoueurDisponibilite[]>;

export type ResolvedAvailabilityStatut = DisponibiliteStatut | 'non_repondu';

export interface ResolvedPlayerAvailability {
  statut: ResolvedAvailabilityStatut;
  preferenceJeu: PreferenceJeu;
  creneauPrefere: CreneauPrefere;
  commentaire?: string;
  motif?: string;
  source?: 'adherent' | 'capitaine';
  updatedAt?: string;
  activePeriod?: JoueurIndisponibilite;
  overriddenPeriod?: boolean;
  rawDispo?: JoueurDisponibilite;
}

export interface EligibleDateGroup {
  dateFr: string;
  dayLabel: string;
  sortTime: number;
  matches: Rencontre[];
  assignedMatches: Rencontre[];
}

export interface MatchAvailabilityGaugeResult {
  count: number;
  requiredSingles: number;
  missing: number;
  explicitAvailableCount: number;
  doubleOnlyAvailableCount: number;
  assignedValidCount: number;
  assignedTotalCount: number;
  uncertainCount: number;
  unavailableCount: number;
  unavailableAssignedPlayers: { id: string; nomPrenom: string; motif?: string }[];
  percent: number;
  status: 'complete' | 'close' | 'short';
  label: string;
}

function normStr(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function normLic(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-\.]+/g, '');
}

function licencesMatchLocal(a?: string | null, b?: string | null): boolean {
  const na = normLic(a);
  const nb = normLic(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const da = na.replace(/\D/g, '').replace(/^0+/, '');
  const db = nb.replace(/\D/g, '').replace(/^0+/, '');
  if (!da || da.length < 4 || da !== db) return false;
  const la = na.replace(/[^A-Z]/g, '');
  const lb = nb.replace(/[^A-Z]/g, '');
  if (la && lb) return la === lb;
  return true;
}

function parseTimestampMs(raw?: string | null): number {
  if (!raw) return 0;
  const s = String(raw).trim();
  if (!s) return 0;
  const direct = Date.parse(s);
  if (!Number.isNaN(direct)) return direct;
  const fr = parseDateToJs(normalizeDateString(s));
  return fr ? fr.getTime() : 0;
}

export function makeDateDispoKey(dateFr: string): string {
  const norm = normalizeDateString(dateFr);
  return norm ? `${DATE_DISPO_PREFIX}${norm}` : '';
}

export function extractDateFromDispoKey(rencontreId?: string | null): string | null {
  const raw = String(rencontreId || '').trim();
  if (!raw.toUpperCase().startsWith(DATE_DISPO_PREFIX)) return null;
  const datePart = normalizeDateString(raw.slice(DATE_DISPO_PREFIX.length));
  return datePart || null;
}

export function getDateDisponibilitesForDate(
  dateDisponibilites: DateDisponibilitesMap | undefined,
  dateFr: string
): JoueurDisponibilite[] {
  if (!dateDisponibilites || !dateFr) return [];
  const norm = normalizeDateString(dateFr);
  if (!norm) return [];
  return (
    dateDisponibilites[norm] ||
    dateDisponibilites[makeDateDispoKey(norm)] ||
    []
  );
}

export function isByeOrExemptMatch(
  r: Pick<Rencontre, 'clubAccueilNom' | 'clubVisiteurNom'>
): boolean {
  const a = normStr(r.clubAccueilNom);
  const v = normStr(r.clubVisiteurNom);
  return (
    /\bcomite\b/.test(a) ||
    /\bexempt\b/.test(a) ||
    /\bcomite\b/.test(v) ||
    /\bexempt\b/.test(v)
  );
}

export function isUpcomingMatch(
  r: Rencontre,
  referenceDate: Date = new Date()
): boolean {
  if (r.score && /\d+\s*[\/\-]\s*\d+/.test(r.score)) return false;
  if (r.vainqueur && r.vainqueur.trim() !== '') return false;
  const s = (r.score || '').toLowerCase();
  if (
    s.includes('termin') ||
    s.includes('joué') ||
    s.includes('fini') ||
    s.includes('victoire') ||
    s.includes('défaite')
  ) {
    return false;
  }

  const effDateStr = normalizeDateString(getEffectiveMatchDate(r) || r.dateRencontre);
  const matchDate = parseDateToJs(effDateStr);
  if (!matchDate) return true;

  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  return matchDate.getTime() >= today.getTime();
}

export function matchesAdherentRecord(
  adherent: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'>,
  target: { adherentId?: string; licence?: string; nomPrenom?: string }
): boolean {
  if (target.adherentId && adherent.id && target.adherentId === adherent.id) {
    return true;
  }
  if (target.licence && adherent.licence && licencesMatchLocal(target.licence, adherent.licence)) {
    return true;
  }
  if (target.nomPrenom && adherent.nomPrenom) {
    return normStr(target.nomPrenom) === normStr(adherent.nomPrenom);
  }
  return false;
}

export function findDisponibiliteForAdherentInList(
  list: JoueurDisponibilite[] | undefined,
  adherent: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'>
): JoueurDisponibilite | undefined {
  if (!list || list.length === 0) return undefined;
  const matches = list.filter((d) => matchesAdherentRecord(adherent, d));
  if (matches.length === 0) return undefined;
  if (matches.length === 1) return matches[0];
  return [...matches].sort(
    (a, b) =>
      parseTimestampMs(b.updatedAt || b.dateReponse) -
      parseTimestampMs(a.updatedAt || a.dateReponse)
  )[0];
}

export function findDisponibiliteForAdherent(
  rencontre: Rencontre,
  adherent: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'>
): JoueurDisponibilite | undefined {
  return findDisponibiliteForAdherentInList(rencontre.disponibilites, adherent);
}

export function isDateWithinPeriod(
  matchDateFr: string,
  dateDebutFr: string,
  dateFinFr: string
): boolean {
  const target = parseDateToJs(normalizeDateString(matchDateFr));
  const start = parseDateToJs(normalizeDateString(dateDebutFr));
  const end = parseDateToJs(normalizeDateString(dateFinFr));
  if (!target || !start || !end) return false;
  const tMs = target.getTime();
  return tMs >= start.getTime() && tMs <= end.getTime();
}

export function findActiveIndisponibilitePeriod(
  adherent: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'>,
  matchDateFr: string,
  indisponibilites: JoueurIndisponibilite[] = []
): JoueurIndisponibilite | undefined {
  if (!indisponibilites || indisponibilites.length === 0 || !matchDateFr) return undefined;

  const matches = indisponibilites.filter(
    (p) =>
      matchesAdherentRecord(adherent, p) &&
      isDateWithinPeriod(matchDateFr, p.dateDebut, p.dateFin)
  );
  if (matches.length === 0) return undefined;
  if (matches.length === 1) return matches[0];

  return [...matches].sort((a, b) => {
    const tDiff = parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt);
    if (tDiff !== 0) return tDiff;
    const endA = parseDateToJs(normalizeDateString(a.dateFin))?.getTime() || 0;
    const endB = parseDateToJs(normalizeDateString(b.dateFin))?.getTime() || 0;
    return endB - endA;
  })[0];
}

function reconcileDispoWithPeriod(
  rawDispo: JoueurDisponibilite | undefined,
  activePeriod: JoueurIndisponibilite | undefined
): ResolvedPlayerAvailability {
  const defaultPref: PreferenceJeu = rawDispo?.preferenceJeu || 'simple_et_double';
  const defaultCreneau: CreneauPrefere = rawDispo?.creneauPrefere || 'journee';

  if (rawDispo && activePeriod) {
    const dispoTime = parseTimestampMs(rawDispo.updatedAt || rawDispo.dateReponse);
    const periodTime = parseTimestampMs(activePeriod.updatedAt);

    // Si une réponse explicite (ex: retour anticipé de blessure ou bascule capitaine) est plus récente que la période
    if (dispoTime > periodTime && periodTime > 0) {
      return {
        statut: rawDispo.statut,
        preferenceJeu: defaultPref,
        creneauPrefere: defaultCreneau,
        commentaire: rawDispo.commentaire,
        motif:
          rawDispo.motif ||
          (rawDispo.statut === 'indisponible' ? activePeriod.motif : undefined),
        source: rawDispo.source,
        updatedAt: rawDispo.updatedAt || rawDispo.dateReponse,
        activePeriod,
        overriddenPeriod: rawDispo.statut !== 'indisponible',
        rawDispo,
      };
    }

    // Sinon la période d'indisponibilité prime (blessure / absence couvrant la date)
    return {
      statut: 'indisponible',
      preferenceJeu: defaultPref,
      creneauPrefere: defaultCreneau,
      commentaire: activePeriod.commentaire || rawDispo.commentaire,
      motif: activePeriod.motif,
      source: 'adherent',
      updatedAt: activePeriod.updatedAt || rawDispo.updatedAt,
      activePeriod,
      rawDispo,
    };
  }

  if (activePeriod) {
    return {
      statut: 'indisponible',
      preferenceJeu: 'simple_et_double',
      creneauPrefere: 'journee',
      commentaire: activePeriod.commentaire,
      motif: activePeriod.motif,
      source: 'adherent',
      updatedAt: activePeriod.updatedAt,
      activePeriod,
    };
  }

  if (rawDispo) {
    return {
      statut: rawDispo.statut,
      preferenceJeu: defaultPref,
      creneauPrefere: defaultCreneau,
      commentaire: rawDispo.commentaire,
      motif: rawDispo.motif,
      source: rawDispo.source,
      updatedAt: rawDispo.updatedAt || rawDispo.dateReponse,
      rawDispo,
    };
  }

  return {
    statut: 'non_repondu',
    preferenceJeu: 'simple_et_double',
    creneauPrefere: 'journee',
  };
}

export function resolvePlayerAvailabilityForMatch(
  adherent: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'>,
  rencontre: Rencontre,
  indisponibilites: JoueurIndisponibilite[] = [],
  dateDisponibilites: DateDisponibilitesMap = {}
): ResolvedPlayerAvailability {
  const matchDateFr = normalizeDateString(
    getEffectiveMatchDate(rencontre) || rencontre.dateRencontre
  );
  const rawMatchDispo = findDisponibiliteForAdherent(rencontre, adherent);
  const rawDateDispo = findDisponibiliteForAdherentInList(
    getDateDisponibilitesForDate(dateDisponibilites, matchDateFr),
    adherent
  );

  let rawDispo: JoueurDisponibilite | undefined;
  if (rawMatchDispo && rawDateDispo) {
    const matchTime = parseTimestampMs(rawMatchDispo.updatedAt || rawMatchDispo.dateReponse);
    const dateTime = parseTimestampMs(rawDateDispo.updatedAt || rawDateDispo.dateReponse);
    // À timestamp égal, la saisie spécifique rencontre (ex: capitaine) reste prioritaire
    rawDispo = dateTime > matchTime ? rawDateDispo : rawMatchDispo;
  } else {
    rawDispo = rawMatchDispo || rawDateDispo;
  }

  const activePeriod = findActiveIndisponibilitePeriod(adherent, matchDateFr, indisponibilites);
  return reconcileDispoWithPeriod(rawDispo, activePeriod);
}

export function resolvePlayerAvailabilityForDate(
  adherent: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'>,
  dateFr: string,
  matchesOnDate: Rencontre[] = [],
  indisponibilites: JoueurIndisponibilite[] = [],
  dateDisponibilites: DateDisponibilitesMap = {}
): ResolvedPlayerAvailability {
  const normDate = normalizeDateString(dateFr);
  const rawDateDispo = findDisponibiliteForAdherentInList(
    getDateDisponibilitesForDate(dateDisponibilites, normDate),
    adherent
  );

  let freshestDispo: JoueurDisponibilite | undefined = rawDateDispo;
  let freshestTime = rawDateDispo
    ? parseTimestampMs(rawDateDispo.updatedAt || rawDateDispo.dateReponse)
    : -1;

  for (const m of matchesOnDate) {
    const md = findDisponibiliteForAdherent(m, adherent);
    if (!md) continue;
    const t = parseTimestampMs(md.updatedAt || md.dateReponse);
    if (!freshestDispo || t > freshestTime) {
      freshestDispo = md;
      freshestTime = t;
    }
  }

  const activePeriod = findActiveIndisponibilitePeriod(adherent, normDate, indisponibilites);
  return reconcileDispoWithPeriod(freshestDispo, activePeriod);
}

function getAssignedSingleSlotIds(
  comp: MatchComposition | undefined,
  numSingles: number
): string[] {
  if (!comp) return [];
  const raw = [
    comp.simple1Id,
    comp.simple2Id,
    numSingles >= 3 ? comp.simple3Id : undefined,
    numSingles >= 4 ? comp.simple4Id : undefined,
    numSingles >= 5 ? comp.simple5Id : undefined,
  ].filter((id): id is string => Boolean(id && String(id).trim()));

  return Array.from(new Set(raw));
}

function getAssignedActiveSlotIds(
  comp: MatchComposition | undefined,
  numSingles: number,
  numDoubles: number
): string[] {
  if (!comp) return [];
  const raw = [
    ...getAssignedSingleSlotIds(comp, numSingles),
    comp.double1Player1Id,
    comp.double1Player2Id,
    numDoubles >= 2 ? comp.double2Player1Id : undefined,
    numDoubles >= 2 ? comp.double2Player2Id : undefined,
  ].filter((id): id is string => Boolean(id && String(id).trim()));

  return Array.from(new Set(raw));
}

export function isAdherentAssignedInMatch(
  adherent: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'>,
  rencontre: Rencontre
): boolean {
  const comp = rencontre.composition;
  if (!comp) return false;
  const fmt = getCompetitionFormat(rencontre, { formatReduit: comp.formatReduit });
  const sanitized = sanitizeCompositionForFormat(comp, fmt);
  const slotIds = getAssignedActiveSlotIds(sanitized, fmt.numSingles, fmt.numDoubles);
  return slotIds.some(
    (id) =>
      id === adherent.id ||
      (adherent.licence && licencesMatchLocal(id, adherent.licence)) ||
      (adherent.nomPrenom && normStr(id) === normStr(adherent.nomPrenom))
  );
}

export function computeMatchAvailabilityGauge(
  rencontre: Rencontre,
  adherents: Adherent[] = [],
  indisponibilites: JoueurIndisponibilite[] = [],
  overrideComposition?: MatchComposition,
  dateDisponibilites: DateDisponibilitesMap = {},
  allRencontres: Rencontre[] = [],
  saison: string = '2027'
): MatchAvailabilityGaugeResult {
  const comp = overrideComposition || rencontre.composition;
  const format = getCompetitionFormat(rencontre, { formatReduit: comp?.formatReduit });
  const requiredSingles = Math.max(1, format.numSingles || 4);

  const byId = new Map<string, Adherent>();
  const byLic = new Map<string, Adherent>();
  const byName = new Map<string, Adherent>();
  adherents.forEach((a) => {
    if (a.id) byId.set(a.id, a);
    if (a.licence) byLic.set(normLic(a.licence), a);
    if (a.nomPrenom) byName.set(normStr(a.nomPrenom), a);
  });

  const findAdherent = (
    idOrKey?: string,
    licence?: string,
    nomPrenom?: string
  ): Adherent | undefined => {
    if (idOrKey && byId.has(idOrKey)) return byId.get(idOrKey);
    if (licence) {
      const m = byLic.get(normLic(licence));
      if (m) return m;
    }
    if (idOrKey) {
      const mLic = byLic.get(normLic(idOrKey));
      if (mLic) return mLic;
      const mName = byName.get(normStr(idOrKey));
      if (mName) return mName;
    }
    if (nomPrenom) {
      const mName = byName.get(normStr(nomPrenom));
      if (mName) return mName;
    }
    return undefined;
  };

  const canonicalKey = (
    adh: Adherent | undefined,
    fallbackId?: string,
    fallbackLic?: string,
    fallbackName?: string
  ): string => {
    if (adh?.id) return adh.id;
    if (fallbackId) return fallbackId;
    if (fallbackLic) return `lic:${normLic(fallbackLic)}`;
    return `name:${normStr(fallbackName)}`;
  };

  const matchDateFr = normalizeDateString(
    getEffectiveMatchDate(rencontre) || rencontre.dateRencontre
  );

  // Joueurs déjà placés sur une autre feuille de rencontre le même week-end
  // (en conservant l'exemption Baden Cup en semaine, comme CompositionModal)
  const occupiedElsewhereKeys = new Set<string>();
  const isCurrentBaden = isBadenCupMatch(rencontre);

  for (const otherR of allRencontres) {
    if (!otherR || otherR.id === rencontre.id || !otherR.composition) continue;
    const isOtherBaden = isBadenCupMatch(otherR);
    if ((isCurrentBaden || isOtherBaden) && !(isCurrentBaden && isOtherBaden)) {
      continue;
    }
    const otherDateFr = normalizeDateString(
      getEffectiveMatchDate(otherR) || otherR.dateRencontre
    );
    if (!isSameWeekend(matchDateFr, otherDateFr)) continue;

    const otherFmt = getCompetitionFormat(otherR, {
      formatReduit: otherR.composition.formatReduit,
    });
    const otherComp = sanitizeCompositionForFormat(otherR.composition, otherFmt);
    const otherSlotIds = getAssignedActiveSlotIds(
      otherComp,
      otherFmt.numSingles,
      otherFmt.numDoubles
    );
    for (const slotId of otherSlotIds) {
      const frozen = (otherComp.frozenPlayers || []).find(
        (fp) => fp.adherentId === slotId
      );
      const adh = findAdherent(slotId, frozen?.licence, frozen?.nomPrenom);
      occupiedElsewhereKeys.add(
        canonicalKey(adh, slotId, frozen?.licence, frozen?.nomPrenom)
      );
    }
  }

  // Seuls les postes de simples comptent pour le minimum de simples requis de la jauge
  const assignedSingleSlotIds = getAssignedSingleSlotIds(comp, format.numSingles);
  const assignedAllSlotIds = getAssignedActiveSlotIds(comp, format.numSingles, format.numDoubles);
  const effectiveKeys = new Set<string>();
  const assignedValidKeys = new Set<string>();
  const explicitAvailableKeys = new Set<string>();
  const doubleOnlyAvailableKeys = new Set<string>();
  const uncertainKeys = new Set<string>();
  const unavailableKeys = new Set<string>();
  const unavailableAssignedKeys = new Set<string>();
  const unavailableAssignedPlayers: { id: string; nomPrenom: string; motif?: string }[] = [];

  for (const slotId of assignedSingleSlotIds) {
    const frozen = (comp?.frozenPlayers || []).find((fp) => fp.adherentId === slotId);
    const adh = findAdherent(slotId, frozen?.licence, frozen?.nomPrenom);
    const resolvedTarget: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'> = adh || {
      id: slotId,
      licence: frozen?.licence || '',
      nomPrenom: frozen?.nomPrenom || slotId,
    };
    const resolved = resolvePlayerAvailabilityForMatch(
      resolvedTarget,
      rencontre,
      indisponibilites,
      dateDisponibilites
    );
    const key = canonicalKey(adh, slotId, frozen?.licence, frozen?.nomPrenom);

    if (resolved.statut === 'indisponible') {
      unavailableKeys.add(key);
      if (!unavailableAssignedKeys.has(key)) {
        unavailableAssignedKeys.add(key);
        unavailableAssignedPlayers.push({
          id: resolvedTarget.id,
          nomPrenom: resolvedTarget.nomPrenom,
          motif: resolved.motif || resolved.activePeriod?.motif,
        });
      }
    } else {
      effectiveKeys.add(key);
      assignedValidKeys.add(key);
    }
  }

  // Conserver l'alerte d'indisponibilité si un joueur placé uniquement en double est blessé/absent,
  // sans jamais le compter dans le minimum de simples requis.
  const assignedSingleSet = new Set(assignedSingleSlotIds);
  for (const slotId of assignedAllSlotIds) {
    if (assignedSingleSet.has(slotId)) continue;
    const frozen = (comp?.frozenPlayers || []).find((fp) => fp.adherentId === slotId);
    const adh = findAdherent(slotId, frozen?.licence, frozen?.nomPrenom);
    const resolvedTarget: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'> = adh || {
      id: slotId,
      licence: frozen?.licence || '',
      nomPrenom: frozen?.nomPrenom || slotId,
    };
    const resolved = resolvePlayerAvailabilityForMatch(
      resolvedTarget,
      rencontre,
      indisponibilites,
      dateDisponibilites
    );
    const key = canonicalKey(adh, slotId, frozen?.licence, frozen?.nomPrenom);
    if (resolved.statut === 'indisponible') {
      unavailableKeys.add(key);
      if (!unavailableAssignedKeys.has(key)) {
        unavailableAssignedKeys.add(key);
        unavailableAssignedPlayers.push({
          id: resolvedTarget.id,
          nomPrenom: resolvedTarget.nomPrenom,
          motif: resolved.motif || resolved.activePeriod?.motif,
        });
      }
    }
  }

  // Fusionner les réponses spécifiques à la rencontre + les réponses de la date
  // (en vérifiant l'éligibilité du joueur pour les réponses de date et en évitant le double comptage inter-équipes)
  const seenCandidateKeys = new Set<string>();
  const candidateEntries: Array<{
    dispo: JoueurDisponibilite;
    isFromDatePool: boolean;
  }> = [
    ...(rencontre.disponibilites || []).map((dispo) => ({
      dispo,
      isFromDatePool: false,
    })),
    ...getDateDisponibilitesForDate(dateDisponibilites, matchDateFr).map((dispo) => ({
      dispo,
      isFromDatePool: true,
    })),
  ];

  for (const { dispo: d, isFromDatePool } of candidateEntries) {
    const adh = findAdherent(d.adherentId, d.licence, d.nomPrenom);
    const key = canonicalKey(adh, d.adherentId, d.licence, d.nomPrenom);
    if (seenCandidateKeys.has(key)) continue;
    seenCandidateKeys.add(key);

    if (assignedValidKeys.has(key) || unavailableKeys.has(key)) continue;
    if (occupiedElsewhereKeys.has(key)) continue;

    if (isFromDatePool && adh) {
      if (!checkFFT2027Eligibility(adh, rencontre, saison).isEligible) {
        continue;
      }
    }

    const target: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'> = adh || {
      id: d.adherentId,
      licence: d.licence || '',
      nomPrenom: d.nomPrenom,
    };
    const resolved = resolvePlayerAvailabilityForMatch(
      target,
      rencontre,
      indisponibilites,
      dateDisponibilites
    );

    if (resolved.statut === 'disponible') {
      if (resolved.preferenceJeu === 'double_seul') {
        doubleOnlyAvailableKeys.add(key);
      } else {
        effectiveKeys.add(key);
        explicitAvailableKeys.add(key);
      }
    } else if (resolved.statut === 'incertain') {
      uncertainKeys.add(key);
    } else if (resolved.statut === 'indisponible') {
      unavailableKeys.add(key);
    }
  }

  // Inclure également les joueurs en période d'indisponibilité qui n'auraient pas encore de ligne
  for (const p of indisponibilites) {
    if (!isDateWithinPeriod(matchDateFr, p.dateDebut, p.dateFin)) continue;
    const adh = findAdherent(p.adherentId, p.licence, p.nomPrenom);
    if (adh && !checkFFT2027Eligibility(adh, rencontre, saison).isEligible) continue;
    const key = canonicalKey(adh, p.adherentId, p.licence, p.nomPrenom);
    if (!effectiveKeys.has(key) && !uncertainKeys.has(key) && !occupiedElsewhereKeys.has(key)) {
      const target: Pick<Adherent, 'id' | 'licence' | 'nomPrenom'> = adh || {
        id: p.adherentId,
        licence: p.licence,
        nomPrenom: p.nomPrenom,
      };
      const resolved = resolvePlayerAvailabilityForMatch(
        target,
        rencontre,
        indisponibilites,
        dateDisponibilites
      );
      if (resolved.statut === 'indisponible') {
        unavailableKeys.add(key);
      }
    }
  }

  const count = effectiveKeys.size;
  const missing = Math.max(0, requiredSingles - count);
  const status: 'complete' | 'close' | 'short' =
    count >= requiredSingles ? 'complete' : missing === 1 ? 'close' : 'short';
  const percent = Math.min(100, Math.round((count / requiredSingles) * 100));

  const label =
    status === 'complete'
      ? 'Complet'
      : missing === 1
        ? 'Manque 1'
        : `Manque ${missing}`;

  return {
    count,
    requiredSingles,
    missing,
    explicitAvailableCount: explicitAvailableKeys.size,
    doubleOnlyAvailableCount: doubleOnlyAvailableKeys.size,
    assignedValidCount: assignedValidKeys.size,
    assignedTotalCount: assignedSingleSlotIds.length,
    uncertainCount: uncertainKeys.size,
    unavailableCount: unavailableKeys.size,
    unavailableAssignedPlayers,
    percent,
    status,
    label,
  };
}

export function getEligibleUpcomingMatchesForAdherent(
  adherent: Adherent,
  rencontres: Rencontre[],
  clubInfo?: ClubInfo | null,
  saison: string = '2027',
  referenceDate: Date = new Date()
): Rencontre[] {
  if (!isLicencieMuzillac(adherent, saison)) return [];
  if (isNonPlayingBureauMember(adherent, clubInfo)) return [];

  return rencontres
    .filter((r) => {
      if (isByeOrExemptMatch(r)) return false;
      if (!isUpcomingMatch(r, referenceDate)) return false;
      return checkFFT2027Eligibility(adherent, r, saison).isEligible;
    })
    .sort((a, b) => {
      const da =
        parseDateToJs(normalizeDateString(getEffectiveMatchDate(a) || a.dateRencontre))?.getTime() ||
        0;
      const db =
        parseDateToJs(normalizeDateString(getEffectiveMatchDate(b) || b.dateRencontre))?.getTime() ||
        0;
      return da - db;
    });
}

function formatFrenchWeekday(dateFr: string): string {
  const d = parseDateToJs(dateFr);
  if (!d) return '';
  const raw = d.toLocaleDateString('fr-FR', { weekday: 'long' });
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
}

export function groupEligibleMatchesByDate(
  adherent: Adherent,
  rencontres: Rencontre[],
  clubInfo?: ClubInfo | null,
  saison: string = '2027',
  referenceDate: Date = new Date()
): EligibleDateGroup[] {
  const eligible = getEligibleUpcomingMatchesForAdherent(
    adherent,
    rencontres,
    clubInfo,
    saison,
    referenceDate
  );
  const byDate = new Map<string, Rencontre[]>();

  for (const r of eligible) {
    const dateFr = normalizeDateString(getEffectiveMatchDate(r) || r.dateRencontre);
    if (!dateFr) continue;
    const bucket = byDate.get(dateFr) || [];
    bucket.push(r);
    byDate.set(dateFr, bucket);
  }

  const groups: EligibleDateGroup[] = [];
  for (const [dateFr, matches] of byDate.entries()) {
    const sortTime = parseDateToJs(dateFr)?.getTime() || 0;
    const assignedMatches = matches.filter((m) => isAdherentAssignedInMatch(adherent, m));
    groups.push({
      dateFr,
      dayLabel: formatFrenchWeekday(dateFr),
      sortTime,
      matches,
      assignedMatches,
    });
  }

  return groups.sort((a, b) => a.sortTime - b.sortTime);
}

