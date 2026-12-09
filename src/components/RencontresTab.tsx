import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { 
  Trophy, 
  Calendar, 
  MapPin, 
  Phone, 
  MessageSquare, 
  Mail, 
  Clock, 
  CheckCircle2, 
  Shield, 
  UserCheck, 
  ClipboardList, 
  ShieldAlert, 
  Check, 
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  RefreshCw,
  Lock,
  Info,
  Scale,
  Users,
  Award,
  Search,
  Filter,
  X,
  Plus,
  LayoutGrid,
  List,
  Sparkles,
  ExternalLink,
  Tag,
  Pencil,
  Copy,
  GraduationCap,
  Bell
} from 'lucide-react';
import {
  Rencontre,
  Adherent,
  UserRole,
  ClubEvent,
  CourseGroupSchedule,
  DatesCalendrierMap,
  Enseignant,
  JourSemaineCours,
  JoueurIndisponibilite,
} from '../types/tennis';
import { checkFFT2027Eligibility } from '../utils/fftEligibility';
import { getNextFftMonthlyRankingRelease, getWeeklyScheduleInfo } from '../utils/fftCalendar';
import { getCompetitionFormat, getEffectiveMatchDate, validateMatchDateAndSchedule } from '../utils/competitionFormats';
import { getEffectiveMatchVenueInfo, computeMatchRotationSchedule } from '../utils/matchScheduling';
import { computeMatchAvailabilityGauge, DateDisponibilitesMap } from '../utils/matchAvailability';
import { normalizeDateString, parseDateToJs, isBadenCupMatch } from '../utils/dateUtils';
import {
  JOURS_SEMAINE,
  doesCourseOccurOnDate,
  findReplacingEventForCourseOnDate,
  getCourseSessionStats,
  getJourFromJsDate,
  getJourOrder,
  getZoneBSchoolHolidayInfo,
  isDualTeacherCourse,
} from '../utils/courseSchedule';
import { resolveLicencesForEvent } from '../utils/pushTargeting';
import type { PushInitialPresetTarget } from './PushNotificationsModal';
import { PlanningCalendarGrid } from './PlanningCalendarGrid';
import { ClubEventDetailModal, ClubEventFormModal } from './ClubEventModals';
import { CourseGroupFormModal } from './CourseGroupModals';

interface RencontresTabProps {
  rencontres: Rencontre[];
  adherents: Adherent[];
  indisponibilites?: JoueurIndisponibilite[];
  dateDisponibilites?: DateDisponibilitesMap;
  events?: ClubEvent[];
  courses?: CourseGroupSchedule[];
  datesCalendrier?: DatesCalendrierMap;
  enseignants?: Enseignant[];
  onSaveEvent?: (event: Omit<ClubEvent, 'id'> & { id?: string }) => Promise<{
    success: boolean;
    id?: string;
    error?: string;
    scriptUpdateNeeded?: boolean;
  }>;
  onDeleteEvent?: (id: string) => Promise<{
    success: boolean;
    error?: string;
    scriptUpdateNeeded?: boolean;
  }>;
  onSaveCourseGroup?: (course: Omit<CourseGroupSchedule, 'id'> & { id?: string }) => Promise<{
    success: boolean;
    id?: string;
    error?: string;
    scriptUpdateNeeded?: boolean;
  }>;
  onDeleteCourseGroup?: (id: string) => Promise<{
    success: boolean;
    error?: string;
    scriptUpdateNeeded?: boolean;
  }>;
  onOpenScriptModal?: () => void;
  onOpenCompositionModal: (rencontre: Rencontre, filteredList?: Rencontre[]) => void;
  onOpenSondageModal?: (rencontre: Rencontre) => void;
  onOpenPushModal?: (preset: PushInitialPresetTarget) => void;
  onUpdateMatchHour?: (rencontreId: string, hour: string) => void;
  userRole?: UserRole;
  onRefreshData?: () => void;
  isAutoSyncing?: boolean;
  saison?: string;
}

export const isComiteMorbihanBye = (
  r: Pick<Rencontre, 'clubAccueilNom' | 'clubVisiteurNom'>
): boolean => {
  const normalizeStr = (s: string) =>
    (s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  const a = normalizeStr(r.clubAccueilNom || '');
  const v = normalizeStr(r.clubVisiteurNom || '');
  const matchesComite = (s: string) =>
    /\bcomite\b/.test(s) || /\bexempt\b/.test(s);
  return matchesComite(a) || matchesComite(v);
};

export const getComiteByeScore = (r: Rencontre): string => {
  const format = getCompetitionFormat(r);
  const totalMatches = format.numSingles + format.numDoubles;
  return `${totalMatches}/0`;
};

export const isMatchLogisticsValidated = (r: Rencontre): boolean =>
  Boolean(
    r.composition?.logistiqueValidee ||
      (typeof r.composition?.logistiqueValidee !== 'boolean' && r.composition?.valideParCapitaine)
  );

export const isMatchFinished = (r: Rencontre): boolean => {
  // 1. Un score officiel chiffré (ex: 4/1, 3/2, 2-3...)
  if (r.score && /\d+\s*[\/\-]\s*\d+/.test(r.score)) {
    return true;
  }
  // 2. Un vainqueur explicitement mentionné
  if (r.vainqueur && r.vainqueur.trim() !== '') {
    return true;
  }
  // 3. Texte explicite de résultat
  const s = (r.score || '').toLowerCase();
  if (s.includes('termin') || s.includes('joué') || s.includes('fini') || s.includes('victoire') || s.includes('défaite')) {
    return true;
  }
  // 4. Date dépassée (la date effective de la rencontre est strictement antérieure à aujourd'hui)
  const normDate = normalizeDateString(getEffectiveMatchDate(r));
  const matchDate = parseDateToJs(normDate);
  if (matchDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (matchDate.getTime() < today.getTime()) {
      return true;
    }
  }
  return false;
};

export const isMatchUpcoming = (r: Rencontre): boolean => !isMatchFinished(r);

export const formatJourneeLabel = (j?: string): string => {
  if (!j) return '';
  const clean = j.trim();
  if (clean.toLowerCase().startsWith('journée') || clean.toLowerCase().startsWith('journee')) {
    return clean;
  }
  const num = clean.replace(/\D/g, '');
  if (num) return `Journée ${num}`;
  return `Journée ${clean}`;
};

const parseJourneeNum = (j?: string): number => {
  if (!j) return 999;
  const m = j.match(/\d+/);
  return m ? parseInt(m[0], 10) : 999;
};

const parseEquipeNum = (e?: string): number => {
  if (!e) return 999;
  const m = e.match(/\d+/);
  return m ? parseInt(m[0], 10) : 999;
};

export const formatMuzillacClubName = (clubName: string, numeroEquipe?: string): string => {
  const isMuzillac = (clubName || '').toLowerCase().includes('muzillac');
  if (!isMuzillac) return clubName;
  const clean = clubName.replace(/\s+\d+$/, '').trim();
  const numOnly = numeroEquipe ? numeroEquipe.replace(/\D/g, '') : '';
  return numOnly ? `${clean} ${numOnly}` : clubName;
};

export const RencontresTab: React.FC<RencontresTabProps> = ({
  rencontres,
  adherents,
  indisponibilites = [],
  dateDisponibilites = {},
  events = [],
  courses = [],
  datesCalendrier,
  enseignants = [],
  onSaveEvent,
  onDeleteEvent,
  onSaveCourseGroup,
  onDeleteCourseGroup,
  onOpenScriptModal,
  onOpenCompositionModal,
  onOpenPushModal,
  userRole = 'bureau',
  onRefreshData,
  isAutoSyncing = false,
  saison = '2027',
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [brokenEventImages, setBrokenEventImages] = useState<Record<string, boolean>>({});

  const canManageEvents = userRole === 'admin' || userRole === 'bureau' || userRole === 'prof';

  const handleNotifyCourse = useCallback(
    (course: CourseGroupSchedule) => {
      if (!onOpenPushModal) return;
      onOpenPushModal({
        openTab: 'envoyer',
        targetMode: 'course',
        targetKey: course.groupeNom,
        targetTopic: 'cours',
        title: `Cours ${course.groupeNom}`,
        body: `Info pour le groupe ${course.groupeNom} (${course.jour} ${course.heureDebut}–${course.heureFin}) : `,
        url: '/?tab=rencontres',
        targetLabel: course.groupeNom,
      });
    },
    [onOpenPushModal]
  );

  const handleNotifyEvent = useCallback(
    (ev: ClubEvent) => {
      if (!onOpenPushModal) return;
      const dateStr =
        ev.dateFin && ev.dateFin !== ev.dateDebut
          ? `du ${ev.dateDebut} au ${ev.dateFin}`
          : `le ${ev.dateDebut}`;
      const timeStr = ev.heureDebut
        ? ` (${ev.heureDebut}${ev.heureFin ? `–${ev.heureFin}` : ''})`
        : '';
      const placeStr = ev.lieu ? ` · ${ev.lieu}` : '';

      if (ev.remplaceCours) {
        const groups = (ev.groupesConcernes || []).map((g) => g.trim()).filter(Boolean);
        if (groups.length === 1) {
          onOpenPushModal({
            openTab: 'envoyer',
            targetMode: 'course',
            targetKey: groups[0],
            targetTopic: 'cours',
            title: ev.titre,
            body: `${ev.activiteSpeciale ? `${ev.activiteSpeciale} — ` : ''}Animation ${dateStr}${timeStr}${placeStr} (à la place du cours habituel).`,
            url: '/?tab=rencontres',
            targetLabel: groups[0],
          });
          return;
        }
        const resolved = resolveLicencesForEvent(ev, adherents);
        onOpenPushModal({
          openTab: 'envoyer',
          targetMode: 'licences',
          targetLicences: resolved,
          targetTopic: 'cours',
          title: ev.titre,
          body: `${ev.activiteSpeciale ? `${ev.activiteSpeciale} — ` : ''}Animation ${dateStr}${timeStr}${placeStr} (remplace les cours habituels).`,
          url: '/?tab=rencontres',
          targetLabel:
            groups.length > 0 ? groups.join(', ') : 'Élèves des groupes de cours',
        });
        return;
      }

      onOpenPushModal({
        openTab: 'envoyer',
        targetMode: 'role',
        targetKey: 'all',
        targetTopic: 'animations',
        title: ev.titre,
        body: `${ev.type ? `${ev.type} ` : ''}${dateStr}${timeStr}${placeStr}${ev.description ? ` — ${ev.description}` : ''}`,
        url: '/?tab=rencontres',
      });
    },
    [onOpenPushModal, adherents]
  );

  // Vue Calendrier / Liste / Cours (Année)
  const [viewMode, setViewMode] = useState<'calendrier' | 'liste' | 'cours'>(() => {
    try {
      const saved = localStorage.getItem('tcm_planning_view_mode');
      return saved === 'liste' || saved === 'calendrier' || saved === 'cours' ? saved : 'calendrier';
    } catch {
      return 'calendrier';
    }
  });

  const handleSetViewMode = (mode: 'calendrier' | 'liste' | 'cours') => {
    setViewMode(mode);
    try { localStorage.setItem('tcm_planning_view_mode', mode); } catch {}
  };

  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);

  useEffect(() => {
    if (viewMode !== 'calendrier' || !selectedCalendarDate) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedCalendarDate(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [viewMode, selectedCalendarDate]);

  // Filtres et modale des groupes de cours annuels
  const [courseFilterJour, setCourseFilterJour] = useState<'all' | JourSemaineCours>('all');
  const [courseFilterTeacher, setCourseFilterTeacher] = useState<string>('all');
  const [globalHorsVacances, setGlobalHorsVacances] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('tcm_cours_hors_vacances');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [showAnnualDates, setShowAnnualDates] = useState<boolean>(false);
  const [editingCourse, setEditingCourse] = useState<CourseGroupSchedule | null>(null);
  const [presetCourseGroupName, setPresetCourseGroupName] = useState<string | undefined>(undefined);
  const [isCourseFormOpen, setIsCourseFormOpen] = useState<boolean>(false);

  // Modales évènements / animations
  const [selectedEventDetail, setSelectedEventDetail] = useState<ClubEvent | null>(null);
  const [editingEvent, setEditingEvent] = useState<ClubEvent | null>(null);
  const [isDuplicatingEvent, setIsDuplicatingEvent] = useState<boolean>(false);
  const [isEventFormOpen, setIsEventFormOpen] = useState<boolean>(false);

  // Compteurs dynamiques des statuts
  const upcomingCount = useMemo(() => rencontres.filter(r => isMatchUpcoming(r)).length, [rencontres]);
  const finishedCount = useMemo(() => rencontres.filter(r => isMatchFinished(r)).length, [rencontres]);

  // Persistance des critères de filtre en local (localStorage)
  const [filterTeam, setFilterTeam] = useState<string>(() => {
    try {
      return localStorage.getItem('tcm_rencontres_pref_team') || 'all';
    } catch {
      return 'all';
    }
  });

  const [filterStatus, setFilterStatus] = useState<'all' | 'upcoming' | 'finished'>(() => {
    try {
      const s = localStorage.getItem('tcm_rencontres_pref_status');
      return (s === 'all' || s === 'upcoming' || s === 'finished') ? s : 'all';
    } catch {
      return 'all';
    }
  });

  const [filterSexe, setFilterSexe] = useState<'all' | 'H' | 'F'>(() => {
    try {
      const s = localStorage.getItem('tcm_rencontres_pref_sexe');
      return (s === 'all' || s === 'H' || s === 'F') ? s : 'all';
    } catch {
      return 'all';
    }
  });

  const [filterChampionnat, setFilterChampionnat] = useState<string>(() => {
    try {
      return localStorage.getItem('tcm_rencontres_pref_champ') || 'all';
    } catch {
      return 'all';
    }
  });

  const [filterCategorieAge, setFilterCategorieAge] = useState<string>(() => {
    try {
      return localStorage.getItem('tcm_rencontres_pref_cat') || 'all';
    } catch {
      return 'all';
    }
  });

  const handleSetFilterTeam = (val: string) => {
    setFilterTeam(val);
    try { localStorage.setItem('tcm_rencontres_pref_team', val); } catch (e) { console.warn(e); }
  };

  const handleSetFilterStatus = (val: 'all' | 'upcoming' | 'finished') => {
    setFilterStatus(val);
    try { localStorage.setItem('tcm_rencontres_pref_status', val); } catch (e) { console.warn(e); }
  };

  const handleSetFilterSexe = (val: 'all' | 'H' | 'F') => {
    setFilterSexe(val);
    try { localStorage.setItem('tcm_rencontres_pref_sexe', val); } catch (e) { console.warn(e); }
  };

  const handleSetFilterChampionnat = (val: string) => {
    setFilterChampionnat(val);
    try { localStorage.setItem('tcm_rencontres_pref_champ', val); } catch (e) { console.warn(e); }
  };

  const handleSetFilterCategorieAge = (val: string) => {
    setFilterCategorieAge(val);
    try { localStorage.setItem('tcm_rencontres_pref_cat', val); } catch (e) { console.warn(e); }
  };

  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);

  const activeFiltersCount = useMemo(() => {
    let count = searchQuery.trim() ? 1 : 0;
    if (viewMode === 'cours') {
      count += 1;
      if (courseFilterJour !== 'all') count++;
      if (courseFilterTeacher !== 'all') count++;
    } else {
      if (filterStatus !== 'all') count++;
      if (filterChampionnat !== 'all') count++;
      if (filterSexe !== 'all') count++;
      if (filterCategorieAge !== 'all') count++;
      if (filterTeam !== 'all') count++;
    }
    return count;
  }, [
    searchQuery,
    viewMode,
    courseFilterJour,
    courseFilterTeacher,
    filterStatus,
    filterChampionnat,
    filterSexe,
    filterCategorieAge,
    filterTeam,
  ]);

  const hasActiveFilters = activeFiltersCount > 0;

  const handleResetAllFilters = () => {
    setSearchQuery('');
    if (viewMode === 'cours') {
      setCourseFilterJour('all');
      setCourseFilterTeacher('all');
      handleSetViewMode('calendrier');
    } else {
      handleSetFilterChampionnat('all');
      handleSetFilterSexe('all');
      handleSetFilterCategorieAge('all');
      handleSetFilterTeam('all');
      handleSetFilterStatus('all');
    }
  };

  const [showRulesGuide, setShowRulesGuide] = useState<boolean>(false);
  const [expandedTeamDetails, setExpandedTeamDetails] = useState<Record<string, boolean>>({});

  // Dictionnaire des adhérents pour lookup rapide (par ID, licence, nom et joueurs gelés)
  const adherentsById = useMemo(() => {
    const map = new Map<string, Adherent>();
    
    adherents.forEach(a => {
      map.set(a.id, a);
      if (a.licence) {
        map.set(a.licence.trim(), a);
        map.set(a.licence.replace(/\s+/g, ''), a);
      }
      if (a.nomPrenom) {
        map.set(a.nomPrenom.trim(), a);
        map.set(a.nomPrenom.toLowerCase().trim(), a);
      }
    });

    // Ingestion des joueurs gelés enregistrés dans les compositions pour qu'ils s'affichent toujours
    rencontres.forEach(r => {
      if (r.composition?.frozenPlayers) {
        r.composition.frozenPlayers.forEach(fp => {
          if (!map.has(fp.adherentId) && !map.has(fp.licence || '') && !map.has(fp.nomPrenom)) {
            const synth: Adherent = {
              id: fp.adherentId || fp.licence || fp.nomPrenom,
              nomPrenom: fp.nomPrenom,
              civilite: 'Monsieur',
              dateNaissance: fp.dateNaissance || '',
              typeLicence: fp.typeLicence || 'Licence C',
              millesimeLicence: '2027',
              soldeDu: 0,
              telephonePortable: '',
              email: '',
              dernierClassTennis: fp.classementGele || 'NC',
              meilleurClassTennis: fp.classementGele || 'NC',
              licence: fp.licence || '',
              ageSportif: fp.ageSportif || '',
              groupeEnseignement: 'Compétition',
              compteTenUp: 'Actif',
              ville: 'Muzillac',
              clubRattachement: 'MUZILLAC TENNIS CLUB',
            };
            map.set(synth.id, synth);
            if (synth.licence) {
              map.set(synth.licence.trim(), synth);
              map.set(synth.licence.replace(/\s+/g, ''), synth);
            }
            map.set(synth.nomPrenom.trim(), synth);
          }
        });
      }
    });

    return map;
  }, [adherents, rencontres]);

  // Équipes distinctes
  const uniqueTeams = useMemo(() => {
    const set = new Set<string>();
    rencontres.forEach(r => {
      if (r.numeroEquipe) set.add(r.numeroEquipe);
    });
    return Array.from(set).sort();
  }, [rencontres]);

  // Championnats distincts
  const uniqueChampionnats = useMemo(() => {
    const set = new Set<string>();
    let hasBaden = false;
    rencontres.forEach(r => {
      if (isBadenCupMatch(r)) hasBaden = true;
      const champ = r.libelleHomologation || r.division;
      if (champ && champ.trim()) set.add(champ.trim());
    });
    if (hasBaden || rencontres.some(r => (r.categorieAgeHomologation || '').includes('65'))) {
      set.add('Baden Cup (+65 ans)');
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [rencontres]);

  // Catégories d'âge distinctes
  const uniqueCategoriesAge = useMemo(() => {
    const set = new Set<string>();
    rencontres.forEach(r => {
      if (r.categorieAgeHomologation && r.categorieAgeHomologation.trim()) {
        set.add(r.categorieAgeHomologation.trim());
      }
    });
    return Array.from(set).sort();
  }, [rencontres]);

  const filteredRencontres = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return rencontres.filter(r => {
      // 1. Recherche texte (adversaire, ville, capitaine, date...)
      if (q) {
        const adverse = (r.clubVisiteurNom || '').toLowerCase();
        const accueil = (r.clubAccueilNom || '').toLowerCase();
        const capitaine = `${r.prenomCapitaine || ''} ${r.nomCapitaine || ''}`.toLowerCase();
        const equipe = (r.numeroEquipe || '').toLowerCase();
        const division = (r.division || '').toLowerCase();
        const libelle = (r.libelleHomologation || '').toLowerCase();
        const dateStr = (getEffectiveMatchDate(r) || r.dateRencontre || '').toLowerCase();
        const rawDateStr = (r.dateRencontre || '').toLowerCase();
        if (!adverse.includes(q) && !accueil.includes(q) && !capitaine.includes(q) && !equipe.includes(q) && !division.includes(q) && !libelle.includes(q) && !dateStr.includes(q) && !rawDateStr.includes(q)) {
          return false;
        }
      }

      // 2. Filtre statut
      const isUpcoming = isMatchUpcoming(r);
      if (filterStatus === 'upcoming' && !isUpcoming) return false;
      if (filterStatus === 'finished' && isUpcoming) return false;

      // 3. Filtre Sexe
      if (filterSexe !== 'all') {
        const s = (r.sexeHomologation || '').toUpperCase();
        const isFemme = s.includes('F') || s.includes('DAME');
        if (filterSexe === 'F' && !isFemme) return false;
        if (filterSexe === 'H' && isFemme) return false;
      }

      // 4. Filtre Championnat
      if (filterChampionnat !== 'all') {
        const champ = (r.libelleHomologation || r.division || '').trim();
        const isBadenFilter = filterChampionnat.toLowerCase().includes('baden');
        if (isBadenFilter) {
          if (!isBadenCupMatch(r) && !champ.toLowerCase().includes('baden')) return false;
        } else if (champ !== filterChampionnat) {
          return false;
        }
      }

      // 5. Filtre Catégorie d'âge
      if (filterCategorieAge !== 'all') {
        if ((r.categorieAgeHomologation || '').trim() !== filterCategorieAge) return false;
      }

      // 6. Filtre Équipe
      if (filterTeam !== 'all' && r.numeroEquipe !== filterTeam) {
        return false;
      }

      return true;
    }).sort((a, b) => {
      const normA = normalizeDateString(getEffectiveMatchDate(a));
      const normB = normalizeDateString(getEffectiveMatchDate(b));
      const dateA = parseDateToJs(normA)?.getTime() || 0;
      const dateB = parseDateToJs(normB)?.getTime() || 0;
      if (dateA !== dateB) return dateA - dateB;

      const jA = parseJourneeNum(a.journee);
      const jB = parseJourneeNum(b.journee);
      if (jA !== jB) return jA - jB;

      const eqA = parseEquipeNum(a.numeroEquipe);
      const eqB = parseEquipeNum(b.numeroEquipe);
      return eqA - eqB;
    });
  }, [rencontres, searchQuery, filterStatus, filterSexe, filterChampionnat, filterCategorieAge, filterTeam]);

  // Filtrage des animations / évènements du club
  const filteredEvents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return events
      .filter((ev) => {
        if (!canManageEvents && ev.actif === false) return false;
        if (q) {
          const hay = [
            ev.titre,
            ev.type,
            ev.lieu || '',
            ev.description || '',
            ev.tarifInfo || '',
            ev.dateDebut,
            ev.dateFin || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        const dStart = parseDateToJs(ev.dateDebut);
        const dEnd = ev.dateFin ? parseDateToJs(ev.dateFin) : null;
        const effectiveEnd = dEnd && dStart && dEnd.getTime() >= dStart.getTime() ? dEnd : dStart;
        const isPast = effectiveEnd ? effectiveEnd.getTime() < today.getTime() : false;
        if (filterStatus === 'upcoming' && isPast) return false;
        if (filterStatus === 'finished' && !isPast) return false;
        return true;
      })
      .sort((a, b) => {
        const tA = parseDateToJs(a.dateDebut)?.getTime() || 0;
        const tB = parseDateToJs(b.dateDebut)?.getTime() || 0;
        if (tA !== tB) return tA - tB;
        return (a.heureDebut || '').localeCompare(b.heureDebut || '');
      });
  }, [events, canManageEvents, searchQuery, filterStatus]);

  // Regroupement unifié (rencontres + animations) par date
  const planningGroupsByDate = useMemo(() => {
    const groupsMap = new Map<
      string,
      {
        dateKey: string;
        formattedDate: string;
        timestamp: number;
        matches: Rencontre[];
        events: ClubEvent[];
      }
    >();

    const ensureGroup = (dateKey: string, refDate: Date | null) => {
      if (!groupsMap.has(dateKey)) {
        const formatted = refDate
          ? refDate.toLocaleDateString('fr-FR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
          : dateKey;
        groupsMap.set(dateKey, {
          dateKey,
          formattedDate: formatted,
          timestamp: refDate ? refDate.getTime() : Number.MAX_SAFE_INTEGER,
          matches: [],
          events: [],
        });
      }
      return groupsMap.get(dateKey)!;
    };

    const monthStart = new Date(calendarMonth.year, calendarMonth.month, 1);
    const monthEnd = new Date(calendarMonth.year, calendarMonth.month + 1, 0, 23, 59, 59, 999);

    filteredRencontres.forEach((r) => {
      const normDate = normalizeDateString(getEffectiveMatchDate(r)) || 'Date inconnue';
      const jsDate = parseDateToJs(normDate);
      if (viewMode === 'calendrier') {
        if (
          !jsDate ||
          jsDate.getFullYear() !== calendarMonth.year ||
          jsDate.getMonth() !== calendarMonth.month
        ) {
          return;
        }
      }
      ensureGroup(normDate, jsDate).matches.push(r);
    });

    filteredEvents.forEach((ev) => {
      const normStart = normalizeDateString(ev.dateDebut) || 'Date inconnue';
      const dStart = parseDateToJs(normStart);
      const dEnd = ev.dateFin ? parseDateToJs(ev.dateFin) : null;
      const effectiveEnd = dEnd && dStart && dEnd.getTime() >= dStart.getTime() ? dEnd : dStart;

      if (viewMode === 'calendrier') {
        if (!dStart || !effectiveEnd) return;
        if (effectiveEnd.getTime() < monthStart.getTime() || dStart.getTime() > monthEnd.getTime()) {
          return;
        }
      }
      ensureGroup(normStart, dStart).events.push(ev);
    });

    const groups = Array.from(groupsMap.values()).sort((a, b) => a.timestamp - b.timestamp);
    groups.forEach((g) => {
      g.matches.sort((a, b) => {
        const jA = parseJourneeNum(a.journee);
        const jB = parseJourneeNum(b.journee);
        if (jA !== jB) return jA - jB;

        const eqA = parseEquipeNum(a.numeroEquipe);
        const eqB = parseEquipeNum(b.numeroEquipe);
        return eqA - eqB;
      });
      g.events.sort((a, b) => (a.heureDebut || '').localeCompare(b.heureDebut || ''));
    });

    return groups;
  }, [
    filteredRencontres,
    filteredEvents,
    viewMode,
    calendarMonth.year,
    calendarMonth.month,
  ]);

  // ==================== DONNÉES & FILTRAGE DES COURS ANNUELS ====================
  const visibleCourses = useMemo(
    () =>
      courses
        .filter((c) => canManageEvents || c.actif !== false)
        .map((c) => ({ ...c, horsVacancesScolaires: globalHorsVacances })),
    [courses, canManageEvents, globalHorsVacances]
  );

  const handleToggleGlobalHorsVacances = (checked: boolean) => {
    setGlobalHorsVacances(checked);
    try {
      localStorage.setItem('tcm_cours_hors_vacances', String(checked));
    } catch {}
  };

  const { studentCountByGroup, adherentGroupNames } = useMemo(() => {
    const countMap = new Map<string, number>();
    const labelsMap = new Map<string, string>();
    const ignored = new Set(['', '-', 'aucun', 'pratique libre', 'non affecte', 'non affecté', 'sans groupe']);

    adherents.forEach((a) => {
      const raw = (a.groupeEnseignement || '').trim();
      const norm = raw.toLowerCase();
      if (!raw || ignored.has(norm)) return;
      countMap.set(norm, (countMap.get(norm) || 0) + 1);
      if (!labelsMap.has(norm)) labelsMap.set(norm, raw);
    });

    const sortedNames = Array.from(labelsMap.values()).sort((a, b) =>
      a.localeCompare(b, 'fr', { numeric: true })
    );
    return { studentCountByGroup: countMap, adherentGroupNames: sortedNames };
  }, [adherents]);

  const unscheduledAdherentGroups = useMemo(() => {
    const scheduledSet = new Set(
      courses.map((c) => c.groupeNom.trim().toLowerCase()).filter(Boolean)
    );
    return adherentGroupNames.filter((name) => !scheduledSet.has(name.trim().toLowerCase()));
  }, [adherentGroupNames, courses]);

  const availableCourseGroupsForEvents = useMemo(() => {
    const map = new Map<string, string>();
    [...adherentGroupNames, ...courses.map((c) => c.groupeNom)].forEach((name) => {
      const clean = (name || '').trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, 'fr', { numeric: true })
    );
  }, [adherentGroupNames, courses]);

  const hasSheetDatesCalendrier = useMemo(
    () =>
      Boolean(
        datesCalendrier &&
          Object.values(datesCalendrier).some((arr) => Array.isArray(arr) && arr.length > 0)
      ),
    [datesCalendrier]
  );

  const allCourseTeacherNames = useMemo(() => {
    const map = new Map<string, string>();
    enseignants.forEach((e) => {
      const n = (e.nomPrenom || '').trim();
      if (n) map.set(n.toLowerCase(), n);
    });
    courses.forEach((c) => {
      (c.enseignants || []).forEach((t) => {
        const n = t.trim();
        if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
      });
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [enseignants, courses]);

  const findTeacherInfo = useCallback(
    (teacherName: string): Enseignant | undefined => {
      const normalize = (val: string) =>
        val
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toLowerCase();
      const target = normalize(teacherName);
      if (!target) return undefined;

      const exact = enseignants.find((e) => normalize(e.nomPrenom || '') === target);
      if (exact) return exact;

      const targetTokens = target.split(/\s+/).filter(Boolean);
      if (targetTokens.length > 0) {
        const tokenMatches = enseignants.filter((e) => {
          const hay = normalize(e.nomPrenom || '');
          return targetTokens.every((tk) => hay.includes(tk));
        });
        if (tokenMatches.length === 1) return tokenMatches[0];
      }

      const partialMatches = enseignants.filter((e) => {
        const hay = normalize(e.nomPrenom || '');
        return Boolean(hay) && (hay.includes(target) || target.includes(hay));
      });
      return partialMatches.length === 1 ? partialMatches[0] : undefined;
    },
    [enseignants]
  );

  const renderCourseTeacherContacts = (course: CourseGroupSchedule, isDual: boolean) => {
    if (!course.enseignants || course.enseignants.length === 0) {
      return (
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <Users className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
          <span className="font-semibold text-white">Enseignant à préciser</span>
        </div>
      );
    }

    return (
      <div className="space-y-2">
        {course.enseignants.map((ensName) => {
          const teacher = findTeacherInfo(ensName);
          const cleanTel = teacher?.telephone ? teacher.telephone.replace(/\s+/g, '') : '';
          const cleanMail = teacher?.email ? teacher.email.trim() : '';

          return (
            <div key={`${course.id}-${ensName}`} className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs">
                <Users
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isDual ? 'text-purple-400' : 'text-zinc-400'
                  }`}
                />
                <span className="font-semibold text-white truncate">{ensName}</span>
              </div>

              {(cleanTel || cleanMail) && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="grid grid-cols-3 gap-1.5"
                >
                  {cleanTel ? (
                    <a
                      href={`tel:${cleanTel}`}
                      className="min-h-[32px] flex items-center justify-center gap-1 py-1 px-2 rounded-xl bg-[#0d1016] hover:bg-emerald-500/20 text-zinc-300 hover:text-emerald-400 border border-[#262c38] hover:border-emerald-500/40 text-[11px] font-bold transition-all whitespace-nowrap"
                      title={`Appeler ${ensName} (${teacher?.telephone})`}
                    >
                      <Phone className="w-3 h-3 shrink-0" />
                      <span>Appel</span>
                    </a>
                  ) : (
                    <span className="min-h-[32px] flex items-center justify-center gap-1 py-1 px-2 rounded-xl bg-[#0d1016]/40 text-zinc-600 border border-zinc-800/50 text-[11px] font-bold whitespace-nowrap cursor-not-allowed">
                      <Phone className="w-3 h-3 shrink-0" />
                      <span>Appel</span>
                    </span>
                  )}

                  {cleanTel ? (
                    <a
                      href={`sms:${cleanTel}`}
                      className="min-h-[32px] flex items-center justify-center gap-1 py-1 px-2 rounded-xl bg-[#0d1016] hover:bg-sky-500/20 text-zinc-300 hover:text-sky-400 border border-[#262c38] hover:border-sky-500/40 text-[11px] font-bold transition-all whitespace-nowrap"
                      title={`Envoyer un SMS à ${ensName} (${teacher?.telephone})`}
                    >
                      <MessageSquare className="w-3 h-3 shrink-0" />
                      <span>SMS</span>
                    </a>
                  ) : (
                    <span className="min-h-[32px] flex items-center justify-center gap-1 py-1 px-2 rounded-xl bg-[#0d1016]/40 text-zinc-600 border border-zinc-800/50 text-[11px] font-bold whitespace-nowrap cursor-not-allowed">
                      <MessageSquare className="w-3 h-3 shrink-0" />
                      <span>SMS</span>
                    </span>
                  )}

                  {cleanMail ? (
                    <a
                      href={`mailto:${cleanMail}?subject=${encodeURIComponent(`Cours ${course.groupeNom} - TCM`)}`}
                      className="min-h-[32px] flex items-center justify-center gap-1 py-1 px-2 rounded-xl bg-[#0d1016] hover:bg-orange-500/20 text-zinc-300 hover:text-orange-400 border border-[#262c38] hover:border-orange-500/40 text-[11px] font-bold transition-all whitespace-nowrap"
                      title={`Envoyer un mail à ${ensName} (${cleanMail})`}
                    >
                      <Mail className="w-3 h-3 shrink-0" />
                      <span>Mail</span>
                    </a>
                  ) : (
                    <span className="min-h-[32px] flex items-center justify-center gap-1 py-1 px-2 rounded-xl bg-[#0d1016]/40 text-zinc-600 border border-zinc-800/50 text-[11px] font-bold whitespace-nowrap cursor-not-allowed">
                      <Mail className="w-3 h-3 shrink-0" />
                      <span>Mail</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const filteredCourses = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return visibleCourses
      .filter((c) => {
        if (courseFilterJour !== 'all' && c.jour !== courseFilterJour) return false;
        if (courseFilterTeacher === '__dual__') {
          if (!isDualTeacherCourse(c)) return false;
        } else if (courseFilterTeacher !== 'all') {
          const target = courseFilterTeacher.toLowerCase();
          if (!(c.enseignants || []).some((t) => t.toLowerCase() === target)) return false;
        }
        if (q) {
          const hay = [
            c.groupeNom,
            c.jour,
            c.heureDebut,
            c.heureFin,
            c.lieu || '',
            c.description || '',
            ...(c.enseignants || []),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dayDiff = getJourOrder(a.jour) - getJourOrder(b.jour);
        if (dayDiff !== 0) return dayDiff;
        const timeDiff = (a.heureDebut || '').localeCompare(b.heureDebut || '');
        if (timeDiff !== 0) return timeDiff;
        return a.groupeNom.localeCompare(b.groupeNom, 'fr', { numeric: true });
      });
  }, [visibleCourses, searchQuery, courseFilterJour, courseFilterTeacher]);

  const coursesByDay = useMemo(() => {
    return JOURS_SEMAINE.map((jour) => ({
      jour,
      courses: filteredCourses.filter((c) => c.jour === jour),
    })).filter((g) => g.courses.length > 0);
  }, [filteredCourses]);

  const dualTeacherCoursesCount = useMemo(
    () => filteredCourses.filter((c) => isDualTeacherCourse(c)).length,
    [filteredCourses]
  );

  const selectedDayDateObj = useMemo(
    () => (selectedCalendarDate ? parseDateToJs(selectedCalendarDate) : null),
    [selectedCalendarDate]
  );

  const selectedDayHolidayInfo = useMemo(
    () => (selectedDayDateObj ? getZoneBSchoolHolidayInfo(selectedDayDateObj) : { isHoliday: false }),
    [selectedDayDateObj]
  );

  const selectedDayCourses = useMemo(() => {
    if (viewMode !== 'calendrier' || !selectedDayDateObj) return [];
    return filteredCourses
      .filter((c) => doesCourseOccurOnDate(c, selectedDayDateObj, datesCalendrier))
      .sort((a, b) => (a.heureDebut || '').localeCompare(b.heureDebut || ''));
  }, [viewMode, selectedDayDateObj, filteredCourses, datesCalendrier]);

  const selectedDayFormattedTitle = useMemo(() => {
    if (!selectedDayDateObj) return selectedCalendarDate || '';
    const raw = selectedDayDateObj.toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [selectedDayDateObj, selectedCalendarDate]);

  const selectedDayMatches = useMemo(() => {
    if (viewMode !== 'calendrier' || !selectedCalendarDate) return [];
    return filteredRencontres
      .filter((r) => normalizeDateString(getEffectiveMatchDate(r)) === selectedCalendarDate)
      .sort((a, b) => {
        const jA = parseJourneeNum(a.journee);
        const jB = parseJourneeNum(b.journee);
        if (jA !== jB) return jA - jB;
        return parseEquipeNum(a.numeroEquipe) - parseEquipeNum(b.numeroEquipe);
      });
  }, [viewMode, selectedCalendarDate, filteredRencontres]);

  const selectedDayEvents = useMemo(() => {
    if (viewMode !== 'calendrier' || !selectedDayDateObj) return [];
    return filteredEvents
      .filter((ev) => {
        const dStart = parseDateToJs(normalizeDateString(ev.dateDebut));
        const dEnd = ev.dateFin ? parseDateToJs(normalizeDateString(ev.dateFin)) : null;
        const effectiveEnd = dEnd && dStart && dEnd.getTime() >= dStart.getTime() ? dEnd : dStart;
        return Boolean(
          dStart &&
            effectiveEnd &&
            selectedDayDateObj.getTime() >= dStart.getTime() &&
            selectedDayDateObj.getTime() <= effectiveEnd.getTime()
        );
      })
      .sort((a, b) => (a.heureDebut || '').localeCompare(b.heureDebut || ''));
  }, [viewMode, selectedDayDateObj, filteredEvents]);

  // Vérifie si une rencontre a une composition complète ou des problèmes
  const getCompositionStatus = (r: Rencontre) => {
    const formatInfo = getCompetitionFormat(r, { formatReduit: r.composition?.formatReduit });
    if (!r.composition) return { count: 0, required: formatInfo.numSingles, isValidated: false, hasIssue: false, doubleWeightIssue: false };

    const c = r.composition;
    const playerIds = [c.simple1Id, c.simple2Id, c.simple3Id, c.simple4Id, c.simple5Id].filter(Boolean) as string[];
    
    let hasIssue = false;
    playerIds.forEach(id => {
      const p = adherentsById.get(id);
      if (p) {
        const check = checkFFT2027Eligibility(p, r, saison);
        if (!check.isEligible) hasIssue = true;
      }
    });

    const doubleWeightIssue = c.poidsDoublesValide === false;
    if (doubleWeightIssue) hasIssue = true;

    return {
      count: playerIds.length,
      required: formatInfo.numSingles,
      isValidated: Boolean((c.joueursValides || (typeof c.joueursValides !== 'boolean' && c.valideParCapitaine && playerIds.length > 0)) && !hasIssue),
      hasIssue,
      doubleWeightIssue,
    };
  };

  const toggleTeamDetails = (matchId: string) => {
    setExpandedTeamDetails(prev => ({
      ...prev,
      [matchId]: !prev[matchId]
    }));
  };

  return (
    <div className="space-y-5">
      
      {/* En-tête unifié Calendrier */}
      <div className="space-y-2.5">
        {/* Switcher Vue Calendrier / Liste pleine largeur */}
        <div className="w-full grid grid-cols-2 p-1 bg-[#141820] border border-[#252b37] rounded-xl gap-1">
          <button
            type="button"
            onClick={() => handleSetViewMode('calendrier')}
            className={`w-full min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
              viewMode === 'calendrier'
                ? 'bg-[#E65100] text-white shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Calendrier</span>
          </button>
          <button
            type="button"
            onClick={() => handleSetViewMode('liste')}
            className={`w-full min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
              viewMode === 'liste'
                ? 'bg-[#E65100] text-white shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <List className="w-4 h-4" />
            <span>Liste</span>
          </button>
        </div>

        {/* Barre d'actions : Tri / Filtres élargi + création + rafraîchissement */}
        <div className="w-full flex flex-wrap sm:flex-nowrap items-center gap-2">
          <div className="flex-1 min-w-[200px] inline-flex items-stretch">
            <button
              type="button"
              onClick={() => setIsFilterPanelOpen((prev) => !prev)}
              aria-expanded={isFilterPanelOpen}
              className={`flex-1 min-h-[42px] px-5 py-2 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap tabular-nums border ${
                hasActiveFilters
                  ? `${
                      viewMode === 'cours'
                        ? 'bg-purple-600 hover:bg-purple-500 border-purple-400/70'
                        : 'bg-[#E65100] hover:brightness-110 border-orange-400/70'
                    } text-white rounded-l-xl shadow-md`
                  : `${
                      isFilterPanelOpen
                        ? 'bg-[#1d232f] text-white border-zinc-600'
                        : 'bg-[#141820] hover:bg-[#1d232f] text-zinc-300 hover:text-white border-[#252b37]'
                    } rounded-xl`
              }`}
              title={isFilterPanelOpen ? 'Masquer les filtres' : 'Afficher les filtres et le tri'}
            >
              <Filter className="w-4 h-4" />
              <span>Tri / Filtres{hasActiveFilters ? ` (${activeFiltersCount})` : ''}</span>
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetAllFilters}
                title="Supprimer tous les filtres"
                aria-label="Supprimer tous les filtres"
                className={`min-h-[42px] px-3 py-2 rounded-r-xl border border-l-0 text-white transition cursor-pointer flex items-center justify-center shrink-0 ${
                  viewMode === 'cours'
                    ? 'bg-purple-700 hover:bg-purple-800 border-purple-400/70'
                    : 'bg-[#c44500] hover:bg-[#a83b00] border-orange-400/70'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {canManageEvents && onSaveCourseGroup && (
            <button
              type="button"
              onClick={() => {
                setEditingCourse(null);
                setPresetCourseGroupName(undefined);
                setIsCourseFormOpen(true);
              }}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/50 text-purple-100 text-xs font-black flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Cours</span>
            </button>
          )}

          {canManageEvents && onSaveEvent && (
            <button
              type="button"
              onClick={() => {
                setEditingEvent(null);
                setIsDuplicatingEvent(false);
                setIsEventFormOpen(true);
              }}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:brightness-110 text-white text-xs font-black flex items-center gap-1.5 shadow-lg shadow-emerald-950/40 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Évènement</span>
            </button>
          )}

          {onRefreshData && (
            <button
              type="button"
              onClick={onRefreshData}
              disabled={isAutoSyncing}
              className="min-h-[42px] min-w-[42px] p-2 rounded-xl bg-[#141820] hover:bg-[#1d232f] text-zinc-300 hover:text-white border border-[#252b37] transition cursor-pointer flex items-center justify-center disabled:opacity-50 shrink-0"
              title="Rafraîchir le calendrier"
            >
              <RefreshCw className={`w-4 h-4 ${isAutoSyncing ? 'animate-spin text-orange-400' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {/* ==================== BARRE DE RECHERCHE & FILTRES MULTI-CRITÈRES (DÉPLIABLE) ==================== */}
      {isFilterPanelOpen && (
      <div className="bg-[#141820] p-4 rounded-2xl border border-[#252b37] space-y-3 text-xs">
        {/* Ligne 1 : Recherche texte (gauche), bouton Cours (Année) & Filtre statut ou enseignant (droite) */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                viewMode === 'cours'
                  ? 'Rechercher un groupe, un jour, un horaire, un enseignant...'
                  : 'Rechercher une rencontre, une animation, un cours, un lieu...'
              }
              className="w-full min-h-[44px] bg-[#0d1016] border border-zinc-800 rounded-xl pl-10 pr-10 py-2.5 text-base sm:text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-orange-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSetViewMode(viewMode === 'cours' ? 'calendrier' : 'cours')}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl font-bold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap border ${
                viewMode === 'cours'
                  ? 'bg-purple-600 hover:bg-purple-500 border-purple-400/70 text-white shadow-sm'
                  : 'bg-[#0d1016] hover:bg-[#1a1f2b] border-zinc-800 text-zinc-200 hover:text-white'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              <span>Cours (Année)</span>
            </button>

            {viewMode === 'cours' ? (
              <div className="w-full sm:w-64">
                <select
                  aria-label="Filtrer par enseignant"
                  value={courseFilterTeacher}
                  onChange={(e) => setCourseFilterTeacher(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0d1016] border border-zinc-800 text-white text-base sm:text-xs focus:border-purple-500 outline-none cursor-pointer"
                >
                  <option value="all">Tous les enseignants</option>
                  <option value="__dual__">Groupes avec 2 enseignants (co-animation)</option>
                  {allCourseTeacherNames.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center p-1 bg-[#0d1016] rounded-xl border border-zinc-800 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSetFilterStatus('all')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap ${
                    filterStatus === 'all'
                      ? 'bg-[#E65100] text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Tous
                </button>
                <button
                  type="button"
                  onClick={() => handleSetFilterStatus('upcoming')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                    filterStatus === 'upcoming'
                      ? 'bg-[#E65100] text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  À venir ({upcomingCount})
                </button>
                <button
                  type="button"
                  onClick={() => handleSetFilterStatus('finished')}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                    filterStatus === 'finished'
                      ? 'bg-[#E65100] text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Passés ({finishedCount})
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Ligne 2 : Jours de la semaine (Vue Cours) OU Filtres FFT (Calendrier / Liste) */}
        {viewMode === 'cours' ? (
          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-zinc-800/80">
            <button
              type="button"
              onClick={() => setCourseFilterJour('all')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                courseFilterJour === 'all'
                  ? 'bg-purple-600 text-white'
                  : 'bg-[#0d1016] border border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              Tous les jours ({visibleCourses.length})
            </button>
            {JOURS_SEMAINE.map((j) => {
              const count = visibleCourses.filter((c) => c.jour === j).length;
              return (
                <button
                  key={j}
                  type="button"
                  onClick={() => setCourseFilterJour(j)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                    courseFilterJour === j
                      ? 'bg-purple-600 text-white'
                      : count > 0
                        ? 'bg-[#0d1016] border border-zinc-800 text-zinc-300 hover:text-white'
                        : 'bg-[#0d1016]/50 border border-zinc-800/50 text-zinc-600 hover:text-zinc-400'
                  }`}
                >
                  {j} {count > 0 ? `(${count})` : ''}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-zinc-800/80">
            <div>
              <label className="text-[10px] text-zinc-400 block mb-1 font-semibold">Championnat</label>
              <select
                value={filterChampionnat}
                onChange={(e) => handleSetFilterChampionnat(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0d1016] border border-zinc-800 text-white text-base sm:text-xs focus:border-[#FF6D00] outline-none cursor-pointer truncate"
              >
                <option value="all">Tous championnats</option>
                {uniqueChampionnats.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] text-zinc-400 block mb-1 font-semibold">Sexe / Épreuve</label>
              <select
                value={filterSexe}
                onChange={(e) => handleSetFilterSexe(e.target.value as any)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0d1016] border border-zinc-800 text-white text-base sm:text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
              >
                <option value="all">Tous (Hommes &amp; Femmes)</option>
                <option value="H">Hommes (Messieurs)</option>
                <option value="F">Femmes (Dames)</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] text-zinc-400 block mb-1 font-semibold">Catégorie d&apos;âge</label>
              <select
                value={filterCategorieAge}
                onChange={(e) => handleSetFilterCategorieAge(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0d1016] border border-zinc-800 text-white text-base sm:text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
              >
                <option value="all">Toutes catégories</option>
                {uniqueCategoriesAge.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] text-zinc-400 block mb-1 font-semibold">Équipe Club</label>
              <select
                value={filterTeam}
                onChange={(e) => handleSetFilterTeam(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0d1016] border border-zinc-800 text-white text-base sm:text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
              >
                <option value="all">Toutes les équipes</option>
                {uniqueTeams.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Ligne 3 : Réinitialisation des filtres */}
        {hasActiveFilters && (
          <div className="flex items-center justify-end pt-1 text-[11px]">
            <button
              type="button"
              onClick={handleResetAllFilters}
              className="text-zinc-400 hover:text-white underline cursor-pointer"
            >
              Réinitialiser tous les filtres
            </button>
          </div>
        )}
      </div>
      )}

      {/* ==================== VUE COURS HEBDOMADAIRES (ANNÉE) ==================== */}
      {viewMode === 'cours' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-zinc-400 px-1 tabular-nums">
            <p className="font-semibold text-zinc-300">
              {filteredCourses.length} groupe{filteredCourses.length > 1 ? 's' : ''}
            </p>

            <div className="flex items-center gap-2 flex-wrap">
              <label className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#141820] border border-[#252b37] text-zinc-200 font-semibold flex items-center gap-2 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={globalHorsVacances}
                  onChange={(e) => handleToggleGlobalHorsVacances(e.target.checked)}
                  className="w-3.5 h-3.5 accent-purple-500 rounded cursor-pointer"
                />
                <span>Hors vacances scolaires</span>
              </label>

              {hasSheetDatesCalendrier && (
                <button
                  type="button"
                  onClick={() => setShowAnnualDates((v) => !v)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#141820] hover:bg-zinc-800 border border-[#252b37] text-zinc-200 font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <Calendar className="w-3.5 h-3.5 text-purple-400" />
                  <span>{showAnnualDates ? 'Masquer DatesCalendrier' : 'DatesCalendrier'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${showAnnualDates ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
            </div>
          </div>

          {hasSheetDatesCalendrier && showAnnualDates && datesCalendrier && (
            <div className="bg-[#141820] border border-[#252b37] rounded-2xl p-4 space-y-3">
              <h2 className="text-xs sm:text-sm font-heading font-black text-white">
                DatesCalendrier
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {JOURS_SEMAINE.filter((j) => (datesCalendrier[j] || []).length > 0).map((jour) => {
                  const dateList = datesCalendrier[jour] || [];
                  return (
                    <div
                      key={`dc-${jour}`}
                      className="bg-[#0b0e14] border border-zinc-800 rounded-xl p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-white border-b border-zinc-800 pb-1.5 tabular-nums">
                        <span>{jour}</span>
                        <span className="text-purple-300">{dateList.length} séances</span>
                      </div>
                      <div className="max-h-52 overflow-y-auto space-y-1 pr-1 text-[11px] tabular-nums">
                        {dateList.map((frDate) => {
                          const js = parseDateToJs(frDate);
                          const replacingEv = js
                            ? filteredEvents.find(
                                (ev) =>
                                  ev.actif !== false &&
                                  ev.remplaceCours &&
                                  getJourFromJsDate(js) === jour &&
                                  (() => {
                                    const s = parseDateToJs(normalizeDateString(ev.dateDebut));
                                    const e = ev.dateFin ? parseDateToJs(normalizeDateString(ev.dateFin)) : s;
                                    return Boolean(s && e && js.getTime() >= s.getTime() && js.getTime() <= e.getTime());
                                  })()
                              )
                            : undefined;
                          return (
                            <div
                              key={`${jour}-${frDate}`}
                              className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded ${
                                replacingEv
                                  ? 'bg-emerald-500/15 text-emerald-200 cursor-pointer hover:bg-emerald-500/25'
                                  : 'text-zinc-300'
                              }`}
                              onClick={() => replacingEv && setSelectedEventDetail(replacingEv)}
                              title={replacingEv ? `${replacingEv.titre}${replacingEv.activiteSpeciale ? ` (${replacingEv.activiteSpeciale})` : ''}` : undefined}
                            >
                              <span className="font-mono">{frDate}</span>
                              {replacingEv && (
                                <span className="truncate text-[10px] font-semibold text-emerald-300">
                                  {replacingEv.activiteSpeciale || replacingEv.titre}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Groupes issus de l'onglet Adhérents pas encore planifiés */}
          {canManageEvents && onSaveCourseGroup && unscheduledAdherentGroups.length > 0 && (
            <div className="bg-[#141820] border border-[#252b37] rounded-2xl p-4 space-y-2.5">
              <p className="text-xs font-bold text-zinc-200">
                Groupes sans créneau ({unscheduledAdherentGroups.length})
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                {unscheduledAdherentGroups.map((gName) => {
                  const count = studentCountByGroup.get(gName.toLowerCase()) || 0;
                  return (
                    <button
                      key={gName}
                      type="button"
                      onClick={() => {
                        setEditingCourse(null);
                        setPresetCourseGroupName(gName);
                        setIsCourseFormOpen(true);
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0d1016] hover:bg-purple-500/15 border border-zinc-800 hover:border-purple-400/50 text-xs font-semibold text-zinc-200 transition flex items-center gap-1.5 cursor-pointer tabular-nums"
                    >
                      <Plus className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span>{gName}</span>
                      {count > 0 && <span className="text-zinc-500">· {count}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {coursesByDay.length > 0 ? (
            <div className="space-y-7">
              {coursesByDay.map((dayGroup) => (
                <section key={dayGroup.jour} className="space-y-3">
                  <div className="flex items-baseline justify-between border-b border-[#252b37] pb-2">
                    <h2 className="text-base sm:text-lg font-heading font-black text-white uppercase tracking-tight">
                      {dayGroup.jour}
                    </h2>
                    <span className="text-xs text-zinc-400 tabular-nums">
                      {dayGroup.courses.length} créneau{dayGroup.courses.length > 1 ? 'x' : ''}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {dayGroup.courses.map((course) => {
                      const isDual = isDualTeacherCourse(course);
                      const studentCount =
                        studentCountByGroup.get(course.groupeNom.trim().toLowerCase()) || 0;
                      const sessionStats = getCourseSessionStats(course, datesCalendrier, filteredEvents);

                      return (
                        <article
                          key={course.id}
                          className={`bg-[#141820] border rounded-2xl p-4 flex flex-col justify-between gap-3 transition ${
                            isDual
                              ? 'border-purple-500/55 hover:border-purple-400'
                              : 'border-[#252b37] hover:border-zinc-600'
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 text-xs font-mono font-bold text-purple-300 tabular-nums">
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {course.heureDebut} – {course.heureFin}
                                  </span>
                                  {course.actif === false && (
                                    <span className="font-sans font-semibold text-amber-300">
                                      · Masqué
                                    </span>
                                  )}
                                </div>
                                <h3 className="font-heading font-black text-white text-base leading-snug mt-1">
                                  {course.groupeNom}
                                </h3>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {canManageEvents && onOpenPushModal && (
                                  <button
                                    type="button"
                                    onClick={() => handleNotifyCourse(course)}
                                    title={`Notifier les élèves du cours ${course.groupeNom}`}
                                    aria-label={`Notifier les élèves du cours ${course.groupeNom}`}
                                    className="w-8 h-8 rounded-lg bg-amber-500/10 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                                  >
                                    <Bell className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canManageEvents && onSaveCourseGroup && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPresetCourseGroupName(undefined);
                                      setEditingCourse(course);
                                      setIsCourseFormOpen(true);
                                    }}
                                    aria-label={`Modifier le cours ${course.groupeNom}`}
                                    className="w-8 h-8 rounded-lg bg-[#0d1016] hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="space-y-2 text-xs text-zinc-300">
                              {renderCourseTeacherContacts(course, isDual)}

                              {(() => {
                                const exactLieu =
                                  course.lieu &&
                                  course.lieu.trim() !== 'Courts du Clos des Moines, Muzillac'
                                    ? course.lieu.trim()
                                    : '';
                                return exactLieu ? (
                                  <div className="flex items-center gap-2 text-zinc-400">
                                    <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                    <span className="truncate">{exactLieu}</span>
                                  </div>
                                ) : null;
                              })()}

                              {course.description && (
                                <p className="text-zinc-400 leading-relaxed">{course.description}</p>
                              )}

                              {sessionStats.nextReplacementEvent && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedEventDetail(sessionStats.nextReplacementEvent!.event)}
                                  className="w-full text-left px-2.5 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-200 transition cursor-pointer"
                                >
                                  <span className="font-bold text-emerald-300 block tabular-nums">
                                    Animation le {sessionStats.nextReplacementEvent.date}
                                  </span>
                                  <span className="line-clamp-1">
                                    {sessionStats.nextReplacementEvent.event.activiteSpeciale ||
                                      sessionStats.nextReplacementEvent.event.titre}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="pt-2.5 border-t border-zinc-800/80 flex items-center justify-between gap-2 text-[11px] text-zinc-400 tabular-nums">
                            <span>
                              {sessionStats.totalSessions !== null
                                ? `${sessionStats.totalSessions} séances${
                                    sessionStats.nextSessionDate
                                      ? ` · Prochain : ${sessionStats.nextSessionDate}`
                                      : ''
                                  }`
                                : course.horsVacancesScolaires !== false
                                  ? 'Hors vacances'
                                  : "Toute l'année"}
                            </span>
                            {studentCount > 0 && (
                              <span className="text-zinc-300 font-semibold whitespace-nowrap">
                                {studentCount} élève{studentCount > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="p-8 sm:p-12 text-center bg-[#141820] rounded-3xl border border-[#252b37] max-w-md mx-auto space-y-3">
              <GraduationCap className="w-10 h-10 text-purple-400/70 mx-auto" />
              <h3 className="font-heading font-black text-white text-base">
                {courses.length === 0
                  ? 'Aucun groupe de cours configuré'
                  : 'Aucun groupe trouvé'}
              </h3>
              {canManageEvents && onSaveCourseGroup && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCourse(null);
                    setPresetCourseGroupName(undefined);
                    setIsCourseFormOpen(true);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ajouter un groupe de cours</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== VUE CALENDRIER MENSUEL ==================== */}
      {viewMode === 'calendrier' && (
        <PlanningCalendarGrid
          year={calendarMonth.year}
          month={calendarMonth.month}
          onChangeMonth={(y, m) => setCalendarMonth({ year: y, month: m })}
          selectedDateKey={selectedCalendarDate}
          onSelectDateKey={setSelectedCalendarDate}
          rencontres={filteredRencontres}
          events={filteredEvents}
          courses={visibleCourses}
          datesCalendrier={datesCalendrier}
        />
      )}

      {/* ==================== PLANNING UNIFIÉ GROUPÉ PAR DATE ==================== */}
      {viewMode !== 'cours' && (planningGroupsByDate.length > 0 ? (
        <div className="space-y-8">
          {planningGroupsByDate.map((dateGroup) => (
            <div key={dateGroup.dateKey} className="space-y-3.5">
              
              {/* En-tête de date */}
              <div className="flex items-center justify-between border-b border-[#252b37] pb-2.5 pt-1">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-2xl bg-orange-500/15 border border-orange-500/30 text-[#FF6D00] flex items-center justify-center font-black shadow-md shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-xl font-heading font-black text-white uppercase tracking-tight">
                      {dateGroup.formattedDate}
                    </h2>
                    <p className="text-[11px] text-zinc-400 tabular-nums">
                      {[
                        dateGroup.matches.length > 0
                          ? `${dateGroup.matches.length} rencontre${dateGroup.matches.length > 1 ? 's' : ''}`
                          : '',
                        dateGroup.events.length > 0
                          ? `${dateGroup.events.length} animation${dateGroup.events.length > 1 ? 's' : ''}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Cartes Animations / Évènements du Club de cette date */}
              {dateGroup.events.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {dateGroup.events.map((ev) => {
                    const thumb = ev.afficheUrl || ev.photoUrl;
                    const showThumb = Boolean(thumb && !brokenEventImages[ev.id]);
                    const safeHref =
                      ev.lienInscription && /^https?:\/\//i.test(ev.lienInscription.trim())
                        ? ev.lienInscription.trim()
                        : ev.lienInscription
                          ? `https://${ev.lienInscription.trim()}`
                          : undefined;

                    return (
                      <article
                        key={ev.id}
                        onClick={() => setSelectedEventDetail(ev)}
                        className="bg-[#111920] hover:bg-[#152029] border border-emerald-500/35 hover:border-emerald-400/70 rounded-3xl p-4 transition-all flex flex-col justify-between gap-3 group cursor-pointer shadow-md"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              <span>{ev.type || 'Animation'}</span>
                              {ev.actif === false && (
                                <span className="text-[10px] text-amber-300 normal-case">· Masqué</span>
                              )}
                            </div>

                            {canManageEvents && (onSaveEvent || onOpenPushModal) && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                {onOpenPushModal && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleNotifyEvent(ev);
                                    }}
                                    title="Notifier par Push"
                                    aria-label={`Notifier par Push pour ${ev.titre}`}
                                    className="w-8 h-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/35 text-amber-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                                  >
                                    <Bell className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {onSaveEvent && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingEvent(ev);
                                        setIsDuplicatingEvent(true);
                                        setIsEventFormOpen(true);
                                      }}
                                      title="Copier l'évènement"
                                      aria-label={`Copier l'évènement ${ev.titre}`}
                                      className="w-8 h-8 rounded-lg bg-zinc-800/90 hover:bg-emerald-600/30 border border-transparent hover:border-emerald-500/40 text-zinc-300 hover:text-emerald-300 flex items-center justify-center transition cursor-pointer shrink-0"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingEvent(ev);
                                        setIsDuplicatingEvent(false);
                                        setIsEventFormOpen(true);
                                      }}
                                      title="Modifier l'évènement"
                                      aria-label={`Modifier l'évènement ${ev.titre}`}
                                      className="w-8 h-8 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex gap-3">
                            {showThumb ? (
                              <div className="w-20 h-24 rounded-2xl overflow-hidden bg-[#0b0e14] border border-zinc-800 shrink-0">
                                <img
                                  src={thumb}
                                  alt={ev.titre}
                                  onError={() =>
                                    setBrokenEventImages((prev) => ({ ...prev, [ev.id]: true }))
                                  }
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            ) : (
                              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                                <Calendar className="w-6 h-6" />
                              </div>
                            )}

                            <div className="min-w-0 flex-1 space-y-1.5">
                              <h3 className="font-heading font-black text-white text-sm sm:text-base leading-snug group-hover:text-emerald-300 transition line-clamp-2">
                                {ev.titre}
                              </h3>
                              <div className="text-[11px] text-zinc-400 space-y-0.5 tabular-nums">
                                <div className="flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  <span>
                                    {ev.dateFin && ev.dateFin !== ev.dateDebut
                                      ? `${ev.dateDebut} → ${ev.dateFin}`
                                      : ev.dateDebut}
                                    {ev.heureDebut
                                      ? ` · ${ev.heureDebut}${ev.heureFin ? `-${ev.heureFin}` : ''}`
                                      : ''}
                                  </span>
                                </div>
                                {ev.lieu && ev.lieu.trim() !== 'Complexe du Clos des Moines, Muzillac' && (
                                  <div className="flex items-center gap-1.5 truncate">
                                    <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                    <span className="truncate">{ev.lieu}</span>
                                  </div>
                                )}
                                {ev.tarifInfo && (
                                  <div className="flex items-center gap-1.5 truncate text-amber-300">
                                    <Tag className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">{ev.tarifInfo}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {ev.remplaceCours && (
                            <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200 space-y-0.5">
                              <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  En lieu et place des cours
                                  {ev.activiteSpeciale ? ` · ${ev.activiteSpeciale}` : ''}
                                </span>
                              </div>
                              <div className="text-zinc-300 truncate">
                                Groupes :{' '}
                                {ev.groupesConcernes && ev.groupesConcernes.length > 0
                                  ? ev.groupesConcernes.join(' · ')
                                  : 'Tous les groupes du jour'}
                              </div>
                            </div>
                          )}

                          {ev.description && (
                            <p className="text-xs text-zinc-300 line-clamp-2 leading-relaxed">
                              {ev.description}
                            </p>
                          )}
                        </div>

                        <div className="pt-2 border-t border-zinc-800/70 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-emerald-300 group-hover:text-emerald-200 flex items-center gap-1">
                            <span>Voir détails / affiche</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </span>

                          {safeHref && (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black inline-flex items-center gap-1.5 transition whitespace-nowrap"
                            >
                              <span>S&apos;inscrire</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {/* Cartes Rencontres par équipes de cette date */}
              {dateGroup.matches.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {dateGroup.matches.map((r) => {
            const isUpcoming = isMatchUpcoming(r);
            const isComiteBye = isComiteMorbihanBye(r);
            const comiteByeScore = isComiteBye ? getComiteByeScore(r) : '';
            const isLogisticsValidated = isMatchLogisticsValidated(r);
            const isOrdreValidated = Boolean(r.composition?.ordreValide);
            const isHome = r.clubAccueilNom.toLowerCase().includes('muzillac');
            const compStatus = getCompositionStatus(r);
            const matchHour = r.composition?.heureDebut || '14:00';
            
            // Calcul indicatif du score (victoire automatique 3/0, 4/0, 5/0 ou 6/0 contre COMITE MORBIHAN TENNIS / Exempt)
            let isWin = isComiteBye;
            let isLoss = false;
            if (!isComiteBye && !isUpcoming && r.score && r.score.includes('/')) {
              const parts = r.score.split('/');
              const s1 = parseInt(parts[0], 10);
              const s2 = parseInt(parts[1], 10);
              if (!isNaN(s1) && !isNaN(s2)) {
                if (isHome) {
                  isWin = s1 > s2;
                  isLoss = s1 < s2;
                } else {
                  isWin = s2 > s1;
                  isLoss = s2 < s1;
                }
              }
            }

            const s = (r.sexeHomologation || '').toUpperCase();
            const isFemme = s.includes('F') || s.includes('DAME');
            const isMixte = s.includes('MIX');
            const cardGenderStyle = isFemme
              ? 'bg-[#251328] hover:bg-[#341838] border-2 border-[#63275b] hover:border-pink-400/90 shadow-md shadow-pink-950/30'
              : isMixte
                ? 'bg-[#1e1329] hover:bg-[#281938] border-2 border-[#522b7a] hover:border-purple-400/90 shadow-md shadow-purple-950/30'
                : 'bg-[#0e1c30] hover:bg-[#152844] border-2 border-[#244b7a] hover:border-blue-400/90 shadow-md shadow-blue-950/30';

            return (
              <div 
                key={r.id}
                onClick={() => onOpenCompositionModal(r, filteredRencontres)}
                className={`${cardGenderStyle} rounded-3xl p-4 transition-all flex flex-col justify-between space-y-3 group cursor-pointer hover:border-orange-500/80 hover:scale-[1.01] hover:shadow-xl`}
                title={isComiteBye ? "Journée off (Exempt) — Pas de match, victoire attribuée au TCM" : "Cliquez pour afficher la fiche détaillée de la rencontre et composer l'équipe"}
              >
                <div className="space-y-3">
                  {/* Ligne 1 : Journée, Catégorie d'âge, Division & Bulle Domicile / Extérieur / Exempt */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {r.journee && (
                        <span className="px-2 py-0.5 rounded-lg text-xs font-black bg-zinc-800 text-amber-300 border border-zinc-700">
                          {formatJourneeLabel(r.journee)}
                        </span>
                      )}
                      <span className="font-bold text-white px-2 py-0.5 rounded bg-zinc-800/80 border border-zinc-700 text-[10px]">
                        {r.categorieAgeHomologation}
                      </span>
                      {r.division && (
                        <span className="font-semibold text-zinc-300 px-2 py-0.5 rounded bg-zinc-800/50 border border-zinc-700/60 text-[10px]">
                          {r.division}
                        </span>
                      )}
                      {isMixte && (
                        <span className="font-black text-[10px] px-2 py-0.5 rounded border bg-purple-500/20 text-purple-300 border-purple-500/40">
                          Mixte
                        </span>
                      )}

                      {isComiteBye && (
                        <span className="text-[9px] px-2 py-0.5 rounded font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 shadow-sm">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Journée off
                        </span>
                      )}
                    </div>

                    {/* Bulle Domicile / Extérieur / Exempt */}
                    {isComiteBye ? (
                      <span className="px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider shrink-0 shadow-md border-2 bg-emerald-500/20 text-emerald-300 border-emerald-500/50">
                        Exempt
                      </span>
                    ) : (
                      <span className={`px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider shrink-0 shadow-md border-2 ${
                        isHome 
                          ? 'bg-amber-500/25 text-amber-300 border-amber-500/60 shadow-amber-950/40' 
                          : 'bg-sky-500/25 text-sky-200 border-sky-400/60 shadow-sky-950/40'
                      }`}>
                        {isHome ? '🏠 Domicile' : '🚗 Extérieur'}
                      </span>
                    )}
                  </div>

                  {/* Ligne 2 : Confrontation & Score */}
                  <div className="bg-[#11141a] p-3 rounded-2xl border border-[#232934] flex items-center justify-between gap-3 group-hover:border-zinc-700 transition">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div>
                        <span className={`text-xs font-black truncate block ${
                          r.clubAccueilNom.toLowerCase().includes('muzillac')
                            ? 'text-[#FF6D00]'
                            : 'text-zinc-200'
                        }`}>
                          {formatMuzillacClubName(r.clubAccueilNom, r.numeroEquipe)}
                        </span>
                      </div>

                      <div className="pt-1 border-t border-zinc-800/60">
                        <span className={`text-xs font-black truncate block ${
                          r.clubVisiteurNom.toLowerCase().includes('muzillac')
                            ? 'text-[#FF6D00]'
                            : 'text-zinc-200'
                        }`}>
                          {formatMuzillacClubName(r.clubVisiteurNom, r.numeroEquipe)}
                        </span>
                      </div>
                    </div>

                    {/* Badge Score & indicateur d'ouverture */}
                    <div className="shrink-0 flex items-center gap-1.5">
                      <div className="text-center">
                        <div className={`px-2.5 py-1 rounded-xl text-xs font-heading font-black border ${
                          isComiteBye || isWin
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-emerald-950/40'
                            : isUpcoming
                              ? 'bg-[#1b2029] text-zinc-400 border-zinc-700'
                              : isLoss
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        }`}>
                          {isComiteBye ? comiteByeScore : (r.score || 'À venir')}
                        </div>
                        {(isComiteBye || !isUpcoming) && (
                          <span className={`text-[9px] font-bold uppercase tracking-wider block mt-0.5 ${isComiteBye ? 'text-emerald-300' : 'text-zinc-400'}`}>
                            {isComiteBye
                              ? 'Victoire Muzillac'
                              : r.vainqueur
                                ? r.vainqueur
                                : isWin
                                  ? 'Victoire TCM'
                                  : isLoss
                                    ? 'Défaite'
                                    : 'Score'}
                          </span>
                        )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-orange-400 transition shrink-0 ml-0.5" />
                    </div>
                  </div>

                  {/* Ligne 3 : 3 bulles d'état (Date & heure, Composition, Ordre) grisées -> vertes une fois validées */}
                  {isComiteBye ? (
                    <div className="flex items-center gap-2 text-[11px] text-emerald-300/95 bg-emerald-950/35 px-3 py-2 rounded-2xl border border-emerald-500/30">
                      <Trophy className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Journée off (poule impaire) — Victoire {comiteByeScore} pour Muzillac (aucun match)</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* 1. Date et heure */}
                      <span
                        className={`text-[10px] px-2.5 py-0.5 rounded-lg inline-flex items-center gap-1 border tabular-nums ${
                          isLogisticsValidated
                            ? 'font-black font-mono bg-emerald-500/20 text-emerald-400 border-emerald-500/30 shadow-sm'
                            : 'font-semibold bg-zinc-800/50 text-zinc-500 border-zinc-700/50'
                        }`}
                      >
                        <Clock className={`w-3 h-3 shrink-0 ${isLogisticsValidated ? 'text-emerald-400' : 'text-zinc-500'}`} />
                        <span>{isLogisticsValidated ? matchHour : 'Date & heure'}</span>
                      </span>
                      {(() => {
                        const rawNorm = normalizeDateString(r.dateRencontre);
                        const effNorm = normalizeDateString(getEffectiveMatchDate(r));
                        if (!rawNorm || !effNorm || rawNorm === effNorm) return null;
                        return (
                          <span
                            className="text-[10px] px-2 py-0.5 rounded-lg bg-zinc-800/60 text-zinc-400 border border-zinc-700/50 tabular-nums"
                            title={`Date initiale du calendrier FFT : ${rawNorm}`}
                          >
                            Prévue {rawNorm.slice(0, 5)}
                          </span>
                        );
                      })()}

                      {/* 2. Composition */}
                      {compStatus.isValidated ? (
                        <span className="text-[10px] px-2.5 py-0.5 rounded-lg font-black bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 inline-flex items-center gap-1 shadow-sm">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span>Composition</span>
                        </span>
                      ) : compStatus.doubleWeightIssue ? (
                        <span className="text-[10px] px-2.5 py-0.5 rounded-lg font-black bg-rose-500/20 text-rose-400 border border-rose-500/30">
                          Poids D1 &lt; D2
                        </span>
                      ) : compStatus.hasIssue ? (
                        <span className="text-[10px] px-2.5 py-0.5 rounded-lg font-black bg-rose-500/20 text-rose-400 border border-rose-500/30">
                          Inéligible
                        </span>
                      ) : (
                        <span
                          className={`text-[10px] px-2.5 py-0.5 rounded-lg font-semibold border inline-flex items-center gap-1 ${
                            compStatus.count > 0
                              ? 'bg-zinc-800/60 text-zinc-400 border-zinc-700/60'
                              : 'bg-zinc-800/50 text-zinc-500 border-zinc-700/50'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3 text-zinc-600 shrink-0" />
                          <span>
                            {compStatus.count > 0
                              ? `Composition (${compStatus.count}/${compStatus.required})`
                              : 'Composition'}
                          </span>
                        </span>
                      )}

                      {/* 3. Ordre */}
                      <span
                        className={`text-[10px] px-2.5 py-0.5 rounded-lg inline-flex items-center gap-1 border ${
                          isOrdreValidated
                            ? 'font-black bg-emerald-500/20 text-emerald-400 border-emerald-500/30 shadow-sm'
                            : 'font-semibold bg-zinc-800/50 text-zinc-500 border-zinc-700/50'
                        }`}
                      >
                        <CheckCircle2 className={`w-3 h-3 shrink-0 ${isOrdreValidated ? 'text-emerald-400' : 'text-zinc-600'}`} />
                        <span>Ordre</span>
                      </span>
                    </div>
                  )}

                  {/* Mini-jauge simplifiée de disponibilité joueurs (rencontres à venir hors Exempt) */}
                  {!isComiteBye && isUpcoming && (() => {
                    const gauge = computeMatchAvailabilityGauge(
                      r,
                      adherents,
                      indisponibilites,
                      undefined,
                      dateDisponibilites,
                      rencontres,
                      saison
                    );
                    const barColor =
                      gauge.status === 'complete'
                        ? 'bg-emerald-500'
                        : gauge.status === 'close'
                          ? 'bg-amber-500'
                          : 'bg-rose-500';
                    const textColor =
                      gauge.status === 'complete'
                        ? 'text-emerald-300'
                        : gauge.status === 'close'
                          ? 'text-amber-300'
                          : 'text-rose-300';
                    const badgeStyle =
                      gauge.status === 'complete'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        : gauge.status === 'close'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          : 'bg-rose-500/15 text-rose-300 border-rose-500/35';

                    return (
                      <div
                        className="pt-2 border-t border-white/10 space-y-1.5"
                        title={`Effectif simples : ${gauge.count} sur ${gauge.requiredSingles} simples min (${gauge.explicitAvailableCount} dispo déclaré(s), ${gauge.assignedValidCount} placé(s) en simple${gauge.doubleOnlyAvailableCount > 0 ? `, ${gauge.doubleOnlyAvailableCount} double seul excl.` : ''}, ${gauge.uncertainCount} incertain(s), ${gauge.unavailableCount} indispo(s))`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="text-zinc-300 font-bold inline-flex items-center gap-1.5 tabular-nums">
                            <Users className="w-3 h-3 text-zinc-400 shrink-0" />
                            <span>Effectif :</span>
                            <span className={`font-black ${textColor}`}>
                              {gauge.count}/{gauge.requiredSingles}
                            </span>
                            <span className="text-zinc-400 font-medium">min simples</span>
                          </span>
                          <span className={`px-2 py-0.5 rounded-md font-black border tabular-nums ${badgeStyle}`}>
                            {gauge.label}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-black/45 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                            style={{ width: `${gauge.percent}%` }}
                          />
                        </div>
                        {gauge.unavailableAssignedPlayers.length > 0 && (
                          <p className="text-[10px] font-bold text-rose-300 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                            <span className="truncate">
                              {gauge.unavailableAssignedPlayers.length} joueur{gauge.unavailableAssignedPlayers.length > 1 ? 's' : ''} placé{gauge.unavailableAssignedPlayers.length > 1 ? 's' : ''} indisponible{gauge.unavailableAssignedPlayers.length > 1 ? 's' : ''}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>

              </div>
            );
          })}
        </div>
              )}
      </div>
    ))}
  </div>
) : (
  <div className="p-8 sm:p-12 text-center bg-[#141820] rounded-3xl border border-[#252b37] max-w-md mx-auto space-y-3">
    <Calendar className="w-10 h-10 text-zinc-600 mx-auto" />
    <h3 className="font-heading font-black text-white text-base">
      {viewMode === 'calendrier' ? 'Aucun évènement sur ce mois' : 'Aucun élément trouvé'}
    </h3>
    <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
      {viewMode === 'calendrier' && (
        <button
          type="button"
          onClick={() => {
            setSelectedCalendarDate(null);
            handleSetViewMode('liste');
          }}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold cursor-pointer"
        >
          Voir toute la saison en liste
        </button>
      )}
      {canManageEvents && onSaveEvent && (
        <button
          type="button"
          onClick={() => {
            setEditingEvent(null);
            setIsDuplicatingEvent(false);
            setIsEventFormOpen(true);
          }}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
        >
          + Ajouter une animation
        </button>
      )}
    </div>
  </div>
))}

      {/* Popup détail d'une journée (Vue Calendrier) */}
      {viewMode === 'calendrier' && selectedCalendarDate && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[99950] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-hidden"
          onClick={() => setSelectedCalendarDate(null)}
        >
          <div
            className="w-full max-w-2xl bg-[#141820] border border-[#252b37] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] sm:max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* En-tête du popup journée */}
            <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 bg-[#0b0e14] border-b border-[#252b37] flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#FF6D00] shrink-0" />
                  <h2 className="font-heading font-black text-white text-base sm:text-lg truncate">
                    {selectedDayFormattedTitle}
                  </h2>
                </div>
                <p className="text-xs text-zinc-400 tabular-nums">
                  {[
                    selectedDayMatches.length > 0
                      ? `${selectedDayMatches.length} rencontre${selectedDayMatches.length > 1 ? 's' : ''}`
                      : '',
                    selectedDayEvents.length > 0
                      ? `${selectedDayEvents.length} animation${selectedDayEvents.length > 1 ? 's' : ''}`
                      : '',
                    selectedDayCourses.length > 0
                      ? `${selectedDayCourses.length} cours`
                      : '',
                    selectedDayHolidayInfo.isHoliday
                      ? `${selectedDayHolidayInfo.label || 'Vacances scolaires'} (Zone B)`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Aucun évènement prévu'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCalendarDate(null)}
                aria-label="Fermer le détail du jour"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#141820] hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Contenu scrollable du popup journée */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
              {selectedDayEvents.length === 0 &&
              selectedDayMatches.length === 0 &&
              selectedDayCourses.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-sm text-zinc-400">
                    {selectedDayHolidayInfo.isHoliday
                      ? `${selectedDayHolidayInfo.label || 'Vacances scolaires'} — aucune rencontre ni animation prévue.`
                      : 'Aucune rencontre, animation ou séance prévue ce jour.'}
                  </p>
                  {canManageEvents && onSaveEvent && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEvent(null);
                        setIsDuplicatingEvent(false);
                        setIsEventFormOpen(true);
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Ajouter un évènement</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Animations / Évènements du jour */}
                  {selectedDayEvents.length > 0 && (
                    <section className="space-y-2.5">
                      <h3 className="text-xs font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1.5 tabular-nums">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        <span>Animations &amp; évènements ({selectedDayEvents.length})</span>
                      </h3>
                      <div className="space-y-2.5">
                        {selectedDayEvents.map((ev) => {
                          const exactLieu =
                            ev.lieu && ev.lieu.trim() !== 'Complexe du Clos des Moines, Muzillac'
                              ? ev.lieu.trim()
                              : '';
                          return (
                            <div
                              key={`popup-ev-${ev.id}`}
                              onClick={() => setSelectedEventDetail(ev)}
                              className="bg-[#0b0e14] hover:bg-[#111920] border border-emerald-500/35 hover:border-emerald-400/70 rounded-2xl p-3.5 transition cursor-pointer flex items-start justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-400">
                                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                  <span>{ev.type || 'Animation'}</span>
                                  {ev.heureDebut && (
                                    <span className="font-mono text-zinc-300 tabular-nums">
                                      · {ev.heureDebut}
                                      {ev.heureFin ? `–${ev.heureFin}` : ''}
                                    </span>
                                  )}
                                </div>
                                <p className="font-heading font-black text-white text-sm">
                                  {ev.titre}
                                </p>
                                {exactLieu && (
                                  <p className="text-xs text-zinc-400 flex items-center gap-1.5">
                                    <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                    <span className="truncate">{exactLieu}</span>
                                  </p>
                                )}
                                {ev.remplaceCours && (
                                  <p className="text-[11px] text-emerald-300">
                                    En lieu et place des cours
                                    {ev.activiteSpeciale ? ` · ${ev.activiteSpeciale}` : ''}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {canManageEvents && onOpenPushModal && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleNotifyEvent(ev);
                                    }}
                                    title={`Notifier par Push pour ${ev.titre}`}
                                    aria-label={`Notifier par Push pour ${ev.titre}`}
                                    className="w-8 h-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/35 text-amber-300 hover:text-white flex items-center justify-center transition cursor-pointer"
                                  >
                                    <Bell className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canManageEvents && onSaveEvent && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingEvent(ev);
                                        setIsDuplicatingEvent(true);
                                        setIsEventFormOpen(true);
                                      }}
                                      title={`Copier ${ev.titre}`}
                                      aria-label={`Copier ${ev.titre}`}
                                      className="w-8 h-8 rounded-lg bg-[#141820] hover:bg-emerald-600/30 border border-zinc-800 hover:border-emerald-500/40 text-zinc-300 hover:text-emerald-300 flex items-center justify-center transition cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingEvent(ev);
                                        setIsDuplicatingEvent(false);
                                        setIsEventFormOpen(true);
                                      }}
                                      title={`Modifier ${ev.titre}`}
                                      aria-label={`Modifier ${ev.titre}`}
                                      className="w-8 h-8 rounded-lg bg-[#141820] hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                <ChevronRight className="w-4 h-4 text-zinc-500" />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Rencontres par équipes du jour */}
                  {selectedDayMatches.length > 0 && (
                    <section className="space-y-2.5">
                      <h3 className="text-xs font-black uppercase tracking-wider text-[#FF6D00] flex items-center gap-1.5 tabular-nums">
                        <span className="w-2 h-2 rounded-full bg-[#FF6D00]" />
                        <span>Rencontres ({selectedDayMatches.length})</span>
                      </h3>
                      <div className="space-y-2.5">
                        {selectedDayMatches.map((r) => {
                          const isComiteBye = isComiteMorbihanBye(r);
                          const isHome = r.clubAccueilNom.toLowerCase().includes('muzillac');
                          const isLogisticsValidated = isMatchLogisticsValidated(r);
                          const venueInfo = getEffectiveMatchVenueInfo(r);
                          const matchHour = r.composition?.heureDebut || '14:00';

                          return (
                            <div
                              key={`popup-match-${r.id}`}
                              onClick={() => onOpenCompositionModal(r, filteredRencontres)}
                              className="bg-[#0b0e14] hover:bg-[#131823] border border-[#252b37] hover:border-orange-500/60 rounded-2xl p-3.5 transition cursor-pointer space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                                  {r.journee && (
                                    <span className="px-2 py-0.5 rounded-lg font-black bg-zinc-800 text-amber-300 border border-zinc-700">
                                      {formatJourneeLabel(r.journee)}
                                    </span>
                                  )}
                                  <span className="font-bold text-zinc-200">
                                    {r.categorieAgeHomologation}
                                    {r.division ? ` · ${r.division}` : ''}
                                  </span>
                                </div>
                                <span
                                  className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase border ${
                                    isComiteBye
                                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                      : isHome
                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                        : 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                                  }`}
                                >
                                  {isComiteBye ? 'Exempt' : isHome ? 'Domicile' : 'Extérieur'}
                                </span>
                              </div>

                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0 text-xs font-bold space-y-0.5">
                                  <p
                                    className={`truncate ${
                                      r.clubAccueilNom.toLowerCase().includes('muzillac')
                                        ? 'text-[#FF6D00]'
                                        : 'text-zinc-200'
                                    }`}
                                  >
                                    {formatMuzillacClubName(r.clubAccueilNom, r.numeroEquipe)}
                                  </p>
                                  <p
                                    className={`truncate ${
                                      r.clubVisiteurNom.toLowerCase().includes('muzillac')
                                        ? 'text-[#FF6D00]'
                                        : 'text-zinc-300'
                                    }`}
                                  >
                                    {formatMuzillacClubName(r.clubVisiteurNom, r.numeroEquipe)}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="px-2.5 py-1 rounded-xl bg-[#141820] border border-zinc-700 text-xs font-black text-white tabular-nums">
                                    {isComiteBye ? getComiteByeScore(r) : r.score || 'À venir'}
                                  </span>
                                  <ChevronRight className="w-4 h-4 text-zinc-500" />
                                </div>
                              </div>

                              {!isComiteBye && isLogisticsValidated && (
                                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 pt-1.5 border-t border-zinc-800/80 tabular-nums">
                                  <span className="flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                    <span className="font-mono text-zinc-200 font-bold">{matchHour}</span>
                                    <span>· {r.composition?.nombreCourts || 2} courts</span>
                                  </span>
                                  <span className="truncate text-zinc-300">{venueInfo.title}</span>
                                </div>
                              )}

                              {!isComiteBye && isMatchUpcoming(r) && (() => {
                                const gauge = computeMatchAvailabilityGauge(
                                  r,
                                  adherents,
                                  indisponibilites,
                                  undefined,
                                  dateDisponibilites,
                                  rencontres,
                                  saison
                                );
                                const barColor =
                                  gauge.status === 'complete'
                                    ? 'bg-emerald-500'
                                    : gauge.status === 'close'
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500';
                                const textColor =
                                  gauge.status === 'complete'
                                    ? 'text-emerald-300'
                                    : gauge.status === 'close'
                                      ? 'text-amber-300'
                                      : 'text-rose-300';
                                return (
                                  <div className="pt-1.5 border-t border-zinc-800/80 space-y-1">
                                    <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
                                      <span className="text-zinc-400 font-bold flex items-center gap-1">
                                        <Users className="w-3 h-3 text-zinc-500 shrink-0" />
                                        <span>Effectif :</span>
                                        <span className={`font-black ${textColor}`}>
                                          {gauge.count}/{gauge.requiredSingles}
                                        </span>
                                      </span>
                                      <span className={`font-black ${textColor}`}>
                                        {gauge.label}
                                      </span>
                                    </div>
                                    <div className="h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
                                      <div
                                        className={`h-full rounded-full ${barColor}`}
                                        style={{ width: `${gauge.percent}%` }}
                                      />
                                    </div>
                                    {gauge.unavailableAssignedPlayers.length > 0 && (
                                      <p className="text-[10px] font-bold text-rose-300 flex items-center gap-1">
                                        <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                                        <span>
                                          {gauge.unavailableAssignedPlayers.length} placé{gauge.unavailableAssignedPlayers.length > 1 ? 's' : ''} indispo
                                        </span>
                                      </p>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Cours du jour */}
                  {selectedDayCourses.length > 0 && (
                    <section className="space-y-2.5">
                      <h3 className="text-xs font-black uppercase tracking-wider text-purple-400 flex items-center gap-1.5 tabular-nums">
                        <span className="w-2 h-2 rounded-full bg-purple-400" />
                        <span>Cours ({selectedDayCourses.length})</span>
                      </h3>
                      <div className="space-y-2.5">
                        {selectedDayCourses.map((course) => {
                          const isDual = isDualTeacherCourse(course);
                          const studentCount =
                            studentCountByGroup.get(course.groupeNom.trim().toLowerCase()) || 0;
                          const replacingEvent = selectedDayDateObj
                            ? findReplacingEventForCourseOnDate(
                                course,
                                selectedDayDateObj,
                                filteredEvents
                              )
                            : undefined;
                          const exactLieu =
                            course.lieu &&
                            course.lieu.trim() !== 'Courts du Clos des Moines, Muzillac'
                              ? course.lieu.trim()
                              : '';

                          return (
                            <div
                              key={`popup-course-${course.id}`}
                              className={`bg-[#0b0e14] border rounded-2xl p-3.5 space-y-2 ${
                                replacingEvent
                                  ? 'border-emerald-500/45'
                                  : isDual
                                    ? 'border-purple-500/50'
                                    : 'border-[#252b37]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-purple-300 tabular-nums">
                                    <Clock className="w-3.5 h-3.5 shrink-0" />
                                    <span className={replacingEvent ? 'line-through text-zinc-500' : ''}>
                                      {course.heureDebut} – {course.heureFin}
                                    </span>
                                  </div>
                                  <p className="font-heading font-black text-white text-sm mt-0.5">
                                    {course.groupeNom}
                                  </p>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {canManageEvents && onOpenPushModal && (
                                    <button
                                      type="button"
                                      onClick={() => handleNotifyCourse(course)}
                                      title={`Notifier les élèves du cours ${course.groupeNom}`}
                                      aria-label={`Notifier les élèves du cours ${course.groupeNom}`}
                                      className="w-8 h-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/35 text-amber-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                                    >
                                      <Bell className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canManageEvents && onSaveCourseGroup && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPresetCourseGroupName(undefined);
                                        setEditingCourse(course);
                                        setIsCourseFormOpen(true);
                                      }}
                                      aria-label={`Modifier le cours ${course.groupeNom}`}
                                      className="w-8 h-8 rounded-lg bg-[#141820] hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {replacingEvent && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedEventDetail(replacingEvent)}
                                  className="w-full text-left px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/20 border border-emerald-500/35 text-[11px] text-emerald-200 transition cursor-pointer"
                                >
                                  <span className="font-bold text-emerald-300 block">
                                    Remplacé ce jour par : {replacingEvent.titre}
                                  </span>
                                  {replacingEvent.activiteSpeciale && (
                                    <span className="text-zinc-200 block">
                                      Activité : {replacingEvent.activiteSpeciale}
                                    </span>
                                  )}
                                </button>
                              )}

                              <div className="space-y-2 text-xs text-zinc-300">
                                {renderCourseTeacherContacts(course, isDual)}

                                {(exactLieu || studentCount > 0) && (
                                  <div className="text-[11px] text-zinc-400 tabular-nums">
                                    {[
                                      exactLieu,
                                      studentCount > 0
                                        ? `${studentCount} élève${studentCount > 1 ? 's' : ''}`
                                        : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modale Fiche Détaillée / Affiche d'une animation club */}
      <ClubEventDetailModal
        event={selectedEventDetail}
        onClose={() => setSelectedEventDetail(null)}
        canManage={canManageEvents}
        onEdit={(ev) => {
          setSelectedEventDetail(null);
          setEditingEvent(ev);
          setIsDuplicatingEvent(false);
          setIsEventFormOpen(true);
        }}
        onDuplicate={(ev) => {
          setSelectedEventDetail(null);
          setEditingEvent(ev);
          setIsDuplicatingEvent(true);
          setIsEventFormOpen(true);
        }}
        onNotify={
          onOpenPushModal
            ? (ev) => {
                setSelectedEventDetail(null);
                handleNotifyEvent(ev);
              }
            : undefined
        }
      />

      {/* Modale Création / Modification d'évènement (Admin, Bureau, Enseignant) */}
      {onSaveEvent && (
        <ClubEventFormModal
          isOpen={isEventFormOpen}
          initialEvent={editingEvent}
          isDuplicate={isDuplicatingEvent}
          availableCourseGroups={availableCourseGroupsForEvents}
          onClose={() => {
            setIsEventFormOpen(false);
            setEditingEvent(null);
            setIsDuplicatingEvent(false);
          }}
          onSave={onSaveEvent}
          onDelete={onDeleteEvent}
          onOpenScriptModal={onOpenScriptModal}
        />
      )}

      {/* Modale Création / Modification d'un groupe de cours annuel (Admin, Bureau, Enseignant) */}
      {onSaveCourseGroup && (
        <CourseGroupFormModal
          isOpen={isCourseFormOpen}
          initialCourse={editingCourse}
          presetGroupeNom={presetCourseGroupName}
          clubTeachers={enseignants}
          existingTeacherNames={allCourseTeacherNames}
          suggestedGroupNames={adherentGroupNames}
          onClose={() => {
            setIsCourseFormOpen(false);
            setEditingCourse(null);
            setPresetCourseGroupName(undefined);
          }}
          onSave={onSaveCourseGroup}
          onDelete={onDeleteCourseGroup}
          onOpenScriptModal={onOpenScriptModal}
        />
      )}
    </div>
  );
};
