import { ClubEvent, CourseGroupSchedule, DatesCalendrierMap, JourSemaineCours } from '../types/tennis';
import { normalizeDateString, parseDateToJs } from './dateUtils';

export const JOURS_SEMAINE: JourSemaineCours[] = [
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
  'Dimanche',
];

const JOUR_TO_JS_DAY: Record<JourSemaineCours, number> = {
  Dimanche: 0,
  Lundi: 1,
  Mardi: 2,
  Mercredi: 3,
  Jeudi: 4,
  Vendredi: 5,
  Samedi: 6,
};

const JS_DAY_TO_JOUR: JourSemaineCours[] = [
  'Dimanche',
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
];

export function normalizeJourSemaine(raw?: string | null): JourSemaineCours {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (s.startsWith('lu')) return 'Lundi';
  if (s.startsWith('ma')) return 'Mardi';
  if (s.startsWith('me')) return 'Mercredi';
  if (s.startsWith('je')) return 'Jeudi';
  if (s.startsWith('ve')) return 'Vendredi';
  if (s.startsWith('sa')) return 'Samedi';
  if (s.startsWith('di')) return 'Dimanche';
  return 'Mercredi';
}

export function detectDayFromGroupeName(groupeName: string): JourSemaineCours | null {
  const g = String(groupeName || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (g.startsWith('lu')) return 'Lundi';
  if (g.startsWith('ma')) return 'Mardi';
  if (g.startsWith('me')) return 'Mercredi';
  if (g.startsWith('je')) return 'Jeudi';
  if (g.startsWith('ve')) return 'Vendredi';
  if (g.startsWith('sa')) return 'Samedi';
  if (g.startsWith('di')) return 'Dimanche';
  return null;
}

export function getJourFromJsDate(d: Date): JourSemaineCours {
  return JS_DAY_TO_JOUR[d.getDay()];
}

export function getJourOrder(jour: JourSemaineCours): number {
  const idx = JOURS_SEMAINE.indexOf(jour);
  return idx >= 0 ? idx : 99;
}

export function toFrDateKey(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${m}/${d.getFullYear()}`;
}

/**
 * Vacances scolaires Zone B (Académie de Rennes — Morbihan / Muzillac)
 * Utilisé en repli si un jour n'est pas listé dans l'onglet Google Sheets DatesCalendrier.
 */
const ZONE_B_HOLIDAY_RANGES: Array<{ label: string; start: string; end: string }> = [
  // 2025-2026
  { label: 'Vacances de la Toussaint', start: '2025-10-19', end: '2025-11-02' },
  { label: 'Vacances de Noël', start: '2025-12-21', end: '2026-01-04' },
  { label: "Vacances d'Hiver", start: '2026-02-15', end: '2026-03-01' },
  { label: 'Vacances de Printemps', start: '2026-04-12', end: '2026-04-26' },
  { label: "Vacances d'Été", start: '2026-07-04', end: '2026-08-31' },
  // 2026-2027
  { label: 'Vacances de la Toussaint', start: '2026-10-18', end: '2026-11-01' },
  { label: 'Vacances de Noël', start: '2026-12-20', end: '2027-01-03' },
  { label: "Vacances d'Hiver", start: '2027-02-21', end: '2027-03-07' },
  { label: 'Vacances de Printemps', start: '2027-04-18', end: '2027-05-02' },
  { label: "Vacances d'Été", start: '2027-07-03', end: '2027-08-31' },
  // 2027-2028
  { label: 'Vacances de la Toussaint', start: '2027-10-24', end: '2027-11-07' },
  { label: 'Vacances de Noël', start: '2027-12-19', end: '2028-01-02' },
  { label: "Vacances d'Été", start: '2028-07-05', end: '2028-08-31' },
];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getZoneBSchoolHolidayInfo(d: Date): { isHoliday: boolean; label?: string } {
  const iso = toIsoDate(d);
  for (const r of ZONE_B_HOLIDAY_RANGES) {
    if (iso >= r.start && iso <= r.end) {
      return { isHoliday: true, label: r.label };
    }
  }
  return { isHoliday: false };
}

/**
 * Détermine si un groupe de cours hebdomadaire a lieu à une date précise du calendrier.
 * Si l'onglet Google Sheets `DatesCalendrier` fournit les dates exactes du jour concerné
 * et que le groupe suit le calendrier scolaire (`horsVacancesScolaires !== false`),
 * seules les dates officiellement listées dans `DatesCalendrier` sont retenues.
 */
export function doesCourseOccurOnDate(
  course: CourseGroupSchedule,
  d: Date,
  datesCalendrier?: DatesCalendrierMap
): boolean {
  const targetDay = JOUR_TO_JS_DAY[course.jour];
  if (targetDay === undefined || d.getDay() !== targetDay) return false;

  const dayTime = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

  if (course.dateDebutSaison) {
    const start = parseDateToJs(course.dateDebutSaison);
    if (start && dayTime < start.getTime()) return false;
  }

  if (course.dateFinSaison) {
    const end = parseDateToJs(course.dateFinSaison);
    if (end && dayTime > end.getTime()) return false;
  }

  const sheetDates = datesCalendrier?.[course.jour];
  if (course.horsVacancesScolaires !== false && Array.isArray(sheetDates) && sheetDates.length > 0) {
    return sheetDates.includes(toFrDateKey(d));
  }

  // Fallback si l'onglet DatesCalendrier n'a pas de colonne pour ce jour ou cours toute l'année
  if (!course.dateDebutSaison && course.horsVacancesScolaires !== false && (d.getMonth() === 6 || d.getMonth() === 7)) {
    return false;
  }

  if (course.horsVacancesScolaires !== false) {
    const holiday = getZoneBSchoolHolidayInfo(d);
    if (holiday.isHoliday) return false;
  }

  return true;
}

export function doesEventOccurOnDate(ev: ClubEvent, d: Date): boolean {
  const dStart = parseDateToJs(normalizeDateString(ev.dateDebut));
  if (!dStart) return false;
  const dEnd = ev.dateFin ? parseDateToJs(normalizeDateString(ev.dateFin)) : null;
  const effectiveEnd = dEnd && dEnd.getTime() >= dStart.getTime() ? dEnd : dStart;
  const dayTime = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return dayTime >= dStart.getTime() && dayTime <= effectiveEnd.getTime();
}

export function doesEventTargetGroup(ev: ClubEvent, groupeNom: string): boolean {
  if (!ev.remplaceCours) return false;
  const concerned = (ev.groupesConcernes || []).map((g) => g.trim().toLowerCase()).filter(Boolean);
  if (concerned.length === 0) return true; // Tous les groupes de ce jour
  const target = groupeNom.trim().toLowerCase();
  return concerned.some(
    (g) => g === target || g === 'tous' || g === 'tous les groupes'
  );
}

export function findReplacingEventForCourseOnDate(
  course: CourseGroupSchedule,
  d: Date,
  events: ClubEvent[]
): ClubEvent | undefined {
  return events.find(
    (ev) =>
      ev.actif !== false &&
      Boolean(ev.remplaceCours) &&
      doesEventOccurOnDate(ev, d) &&
      doesEventTargetGroup(ev, course.groupeNom)
  );
}

export function getCourseSessionStats(
  course: CourseGroupSchedule,
  datesCalendrier?: DatesCalendrierMap,
  events: ClubEvent[] = []
): {
  totalSessions: number | null;
  nextSessionDate: string | null;
  nextReplacementEvent?: { date: string; event: ClubEvent };
} {
  const sheetDates = datesCalendrier?.[course.jour];
  if (!Array.isArray(sheetDates) || sheetDates.length === 0 || course.horsVacancesScolaires === false) {
    return { totalSessions: null, nextSessionDate: null };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayTime = today.getTime();

  const validDates = sheetDates.filter((fr) => {
    const js = parseDateToJs(fr);
    return js ? doesCourseOccurOnDate(course, js, datesCalendrier) : false;
  });

  let nextSessionDate: string | null = null;
  let nextReplacementEvent: { date: string; event: ClubEvent } | undefined;

  for (const fr of validDates) {
    const js = parseDateToJs(fr);
    if (!js || js.getTime() < todayTime) continue;
    const replacing = findReplacingEventForCourseOnDate(course, js, events);
    if (replacing) {
      if (!nextReplacementEvent) {
        nextReplacementEvent = { date: fr, event: replacing };
      }
      continue;
    }
    if (!nextSessionDate) {
      nextSessionDate = fr;
    }
    if (nextSessionDate && nextReplacementEvent) break;
  }

  return {
    totalSessions: validDates.length,
    nextSessionDate,
    nextReplacementEvent,
  };
}

export function isDualTeacherCourse(course: Pick<CourseGroupSchedule, 'enseignants'>): boolean {
  return Array.isArray(course.enseignants) && course.enseignants.filter((e) => e.trim()).length >= 2;
}

export function parseEnseignantsCell(raw: any): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || '').trim()).filter(Boolean);
  }
  const s = String(raw || '').trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x || '').trim()).filter(Boolean);
      }
    } catch {
      // Fallback string split
    }
  }
  return s
    .split(/[,;|/&+]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export const QUARTER_HOUR_SLOTS: string[] = (() => {
  const slots: string[] = [];
  for (let hour = 7; hour <= 22; hour++) {
    for (const min of [0, 15, 30, 45]) {
      slots.push(`${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
    }
  }
  slots.push('23:00');
  return slots;
})();

export function getQuarterHourOptions(currentValue?: string, minExclusive?: string): string[] {
  const base = minExclusive
    ? QUARTER_HOUR_SLOTS.filter((slot) => slot > minExclusive)
    : QUARTER_HOUR_SLOTS;
  const trimmed = (currentValue || '').trim();
  if (trimmed && !base.includes(trimmed)) {
    return [trimmed, ...base].sort();
  }
  return base;
}

export function addMinutesToTimeSlot(timeStr: string, deltaMinutes: number): string {
  const match = timeStr.match(/^(\d{2}):(\d{2})$/);
  if (!match) return timeStr;
  const total = Math.min(23 * 60, Math.max(7 * 60, parseInt(match[1], 10) * 60 + parseInt(match[2], 10) + deltaMinutes));
  const h = String(Math.floor(total / 60)).padStart(2, '0');
  const m = String(total % 60).padStart(2, '0');
  return `${h}:${m}`;
}

