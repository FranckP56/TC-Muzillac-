import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  X, 
  ShieldAlert, 
  ShieldCheck, 
  CheckCircle2, 
  AlertTriangle, 
  UserCheck, 
  Calendar, 
  Trophy, 
  Users, 
  Info, 
  Lock, 
  Copy, 
  Check, 
  FileSpreadsheet, 
  Clock, 
  MapPin, 
  Layers, 
  ArrowUpDown, 
  ChevronLeft, 
  ChevronRight,
  Search,
  Phone,
  Mail,
  MessageSquare,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  Navigation,
  Bell,
  Send,
  Loader2
} from 'lucide-react';
import { formatJourneeLabel, formatMuzillacClubName, isComiteMorbihanBye, getComiteByeScore } from './RencontresTab';
import { motion, AnimatePresence } from 'motion/react';
import { Adherent, CapitaineEntry, ClubInfo, DisponibiliteStatut, JoueurDisponibilite, JoueurIndisponibilite, Rencontre, MatchComposition, FrozenPlayerSlot, UserRole } from '../types/tennis';
import { checkFFT2027Eligibility, getRequiredSex, getYouthSurclassementLabel } from '../utils/fftEligibility';
import { getRankingMeta, getRankingWeight, getDoubleRankingWeight, cleanRanking } from '../utils/ranking';
import { checkSinglesRankingOrder, getNextFftMonthlyRankingRelease } from '../utils/fftCalendar';
import { computeMatchAvailabilityGauge, DateDisponibilitesMap, resolvePlayerAvailabilityForMatch } from '../utils/matchAvailability';
import { buildPersonalizedConvocationPayloads } from '../utils/pushTargeting';
import type { SendStaffPushPayload, SendStaffPushResult, StaffPushTier } from '../hooks/usePushNotifications';
import { 
  getCompetitionFormat, 
  getEffectiveMatchDate,
  getRuleBasedMatchDate,
  sanitizeCompositionForFormat,
  validateMatchDateAndSchedule, 
  checkRegionalDoublesWeight, 
  TCM_VENUES, 
  STANDARD_HOURS,
  CompetitionFormatInfo,
  DoublesWeightCheckResult
} from '../utils/competitionFormats';
import { 
  computeMatchRotationSchedule, 
  getAdverseClubFullAddress, 
  getEffectiveMatchVenueInfo,
  addMinutesToTime,
  MatchSchedulePlan 
} from '../utils/matchScheduling';
import { findTenUpLinkForRencontre } from '../utils/tenUpLinks';
import { ConfirmSaveCompositionModal } from './ConfirmSaveCompositionModal';
import { MatchItineraryModal } from './MatchItineraryModal';
import { saveCompositionToSheet } from '../services/googleSheets';
import { getAccessToken } from '../services/auth';
import { isLicencieMuzillac, isNonPlayingBureauMember } from '../utils/licencies';
import { isSameWeekend, isBadenCupMatch, normalizeDateString } from '../utils/dateUtils';

/**
 * Convertit JJ/MM/AAAA en AAAA-MM-JJ pour input type="date"
 */
export function toIsoDate(dStr?: string): string {
  if (!dStr) return '';
  const norm = normalizeDateString(dStr);
  const parts = norm.split('/');
  if (parts.length === 3) {
    const day = parts[0].padStart(2, '0');
    const month = parts[1].padStart(2, '0');
    const year = parts[2];
    return `${year}-${month}-${day}`;
  }
  return dStr;
}

/**
 * Convertit AAAA-MM-JJ en JJ/MM/AAAA
 */
export function fromIsoDate(isoStr?: string): string {
  if (!isoStr) return '';
  const parts = isoStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return isoStr;
}

interface CompositionModalProps {
  rencontre: Rencontre;
  rencontresList?: Rencontre[];
  onSelectRencontre?: (rencontre: Rencontre) => void;
  adherents: Adherent[];
  allRencontres?: Rencontre[];
  isOpen: boolean;
  onClose: () => void;
  onSaveComposition: (rencontreId: string, composition: MatchComposition) => void;
  selectedSpreadsheetId?: string | null;
  spreadsheetName?: string;
  onOpenGoogleSyncModal?: () => void;
  saison?: string;
  onOpenSondageModal?: (rencontre: Rencontre) => void;
  userRole?: UserRole;
  clubInfo?: ClubInfo;
  capitaines?: CapitaineEntry[];
  staffPushToken?: string | null;
  onSendPersonalizedPush?: (payload: SendStaffPushPayload) => Promise<SendStaffPushResult>;
  onAuthenticatePushSecret?: (secret: string) => Promise<{ ok: boolean; tier?: StaffPushTier; error?: string }>;
  onOpenPushModal?: () => void;
  indisponibilites?: JoueurIndisponibilite[];
  dateDisponibilites?: DateDisponibilitesMap;
  onUpdateSingleDisponibilite?: (rencontreId: string, dispo: JoueurDisponibilite) => void;
}

type SlotKey = 
  | 'simple1Id' 
  | 'simple2Id' 
  | 'simple3Id' 
  | 'simple4Id' 
  | 'simple5Id' 
  | 'double1Player1Id' 
  | 'double1Player2Id' 
  | 'double2Player1Id' 
  | 'double2Player2Id';

export const CompositionModal: React.FC<CompositionModalProps> = ({
  rencontre,
  rencontresList,
  onSelectRencontre,
  adherents,
  allRencontres,
  isOpen,
  onClose,
  onSaveComposition,
  selectedSpreadsheetId,
  spreadsheetName = 'Données_appli',
  onOpenGoogleSyncModal,
  saison = '2027',
  userRole = 'adherent',
  clubInfo,
  capitaines,
  staffPushToken,
  onSendPersonalizedPush,
  onAuthenticatePushSecret,
  onOpenPushModal,
  indisponibilites = [],
  dateDisponibilites = {},
  onUpdateSingleDisponibilite,
}) => {
  // Navigation / Slider entre rencontres selon les critères actifs
  const [direction, setDirection] = useState<number>(1);
  const currentIndex = rencontresList && rencontre
    ? rencontresList.findIndex(r => r.id === rencontre.id)
    : -1;
  const totalInList = rencontresList ? rencontresList.length : 0;
  const hasMultiple = totalInList > 1 && currentIndex !== -1;

  const handlePrev = useCallback(() => {
    if (!hasMultiple || !rencontresList || !onSelectRencontre) return;
    setDirection(-1);
    const prevIdx = (currentIndex - 1 + totalInList) % totalInList;
    onSelectRencontre(rencontresList[prevIdx]);
  }, [hasMultiple, rencontresList, currentIndex, totalInList, onSelectRencontre]);

  const handleNext = useCallback(() => {
    if (!hasMultiple || !rencontresList || !onSelectRencontre) return;
    setDirection(1);
    const nextIdx = (currentIndex + 1) % totalInList;
    onSelectRencontre(rencontresList[nextIdx]);
  }, [hasMultiple, rencontresList, currentIndex, totalInList, onSelectRencontre]);

  // Support tactile Swipe robuste
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;

    // Seuil de 60px avec confirmation de glissement principalement horizontal (2x le mouvement vertical)
    if (Math.abs(deltaX) > 60 && Math.abs(deltaX) > Math.abs(deltaY) * 2.0) {
      if (deltaX < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
    touchStartX.current = null;
    touchStartY.current = null;
  };

  const [isItineraryModalOpen, setIsItineraryModalOpen] = useState(false);

  // Raccourcis clavier (Flèches et Echap)
  useEffect(() => {
    if (!rencontre || !isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        handlePrev();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'Escape') {
        if (isItineraryModalOpen) {
          setIsItineraryModalOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlePrev, handleNext, onClose, rencontre, isOpen, isItineraryModalOpen]);

  // État local de la composition (assaini selon le format de la rencontre)
  const [composition, setComposition] = useState<MatchComposition>(() => {
    if (rencontre?.composition) {
      const fmt = getCompetitionFormat(rencontre, { formatReduit: !!rencontre.composition.formatReduit });
      return sanitizeCompositionForFormat(rencontre.composition, fmt);
    }
    return {
      simple1Id: undefined,
      simple2Id: undefined,
      simple3Id: undefined,
      simple4Id: undefined,
      simple5Id: undefined,
      double1Player1Id: undefined,
      double1Player2Id: undefined,
      double2Player1Id: undefined,
      double2Player2Id: undefined,
      valideParCapitaine: false,
    };
  });

  const isHome = (rencontre?.clubAccueilNom || '').toLowerCase().includes('muzillac');
  const isComiteBye = rencontre ? isComiteMorbihanBye(rencontre) : false;
  const comiteByeScore = isComiteBye && rencontre ? getComiteByeScore(rencontre) : null;
  const adverseAddressInfo = useMemo(() => rencontre ? getAdverseClubFullAddress(rencontre) : { hasAdverseAddress: false, venueLabel: '' }, [rencontre]);

  // Logistique TCM (Validation Date, Heure, Courts, Lieu)
  const [matchDateInput, setMatchDateInput] = useState<string>(() => {
    return (rencontre ? getEffectiveMatchDate(rencontre) : composition.dateRencontreValidee) || '15/03/2026';
  });
  const [matchHourInput, setMatchHourInput] = useState<string>(() => {
    return composition.heureDebut || '14:00';
  });
  const [isCustomHourMode, setIsCustomHourMode] = useState<boolean>(() => {
    const h = composition.heureDebut || '14:00';
    return h !== '09:00' && h !== '14:00';
  });
  const [matchCourtsInput, setMatchCourtsInput] = useState<number>(() => {
    return composition.nombreCourts || 2;
  });
  const [matchVenueInput, setMatchVenueInput] = useState<string>(() => {
    if (composition.lieuRencontre) return composition.lieuRencontre;
    if (!isHome && adverseAddressInfo.hasAdverseAddress) {
      return adverseAddressInfo.venueLabel;
    }
    if (!isHome && rencontre) {
      return `${rencontre.clubAccueilNom} (Installations adverses)`;
    }
    return 'Clos des Moines - 2 courts couverts résine (TCM)';
  });
  const [customVenueInput, setCustomVenueInput] = useState('');
  const [formatReduit, setFormatReduit] = useState<boolean>(() => {
    return !!composition.formatReduit;
  });

  // Réinitialisation de l'état local quand on change de rencontre (slide)
  useEffect(() => {
    if (!rencontre) return;
    if (rencontre.composition) {
      const fmt = getCompetitionFormat(rencontre, { formatReduit: !!rencontre.composition.formatReduit });
      setComposition(sanitizeCompositionForFormat(rencontre.composition, fmt));
    } else {
      setComposition({
        simple1Id: undefined,
        simple2Id: undefined,
        simple3Id: undefined,
        simple4Id: undefined,
        simple5Id: undefined,
        double1Player1Id: undefined,
        double1Player2Id: undefined,
        double2Player1Id: undefined,
        double2Player2Id: undefined,
        valideParCapitaine: false,
      });
    }
    setMatchDateInput(getEffectiveMatchDate(rencontre) || '15/03/2026');
    const nextHour = rencontre.composition?.heureDebut || '14:00';
    setMatchHourInput(nextHour);
    setIsCustomHourMode(nextHour !== '09:00' && nextHour !== '14:00');
    setMatchCourtsInput(rencontre.composition?.nombreCourts || 2);
    
    const isH = (rencontre.clubAccueilNom || '').toLowerCase().includes('muzillac');
    const adv = getAdverseClubFullAddress(rencontre);
    if (rencontre.composition?.lieuRencontre) {
      setMatchVenueInput(rencontre.composition.lieuRencontre);
    } else if (!isH && adv.hasAdverseAddress) {
      setMatchVenueInput(adv.venueLabel);
    } else if (!isH) {
      setMatchVenueInput(`${rencontre.clubAccueilNom} (Installations adverses)`);
    } else {
      setMatchVenueInput('Clos des Moines - 2 courts couverts résine (TCM)');
    }
    setFormatReduit(!!rencontre.composition?.formatReduit);
    setActiveSlot(null);
    setIsPlayerSearchFocused(false);
    setBlockedAlertMessage(null);
    setValidationSuccess(null);
    setIsItineraryModalOpen(false);
    setPushStatusMsg(null);
    setShowInlinePushSecret(false);
    setInlinePushSecretInput('');
  }, [rencontre?.id]);

  // Slot en cours de sélection
  const [activeSlot, setActiveSlot] = useState<{
    key: SlotKey;
    label: string;
  } | null>(null);

  const [playerSearchQuery, setPlayerSearchQuery] = useState('');
  const [isPlayerSearchFocused, setIsPlayerSearchFocused] = useState(false);
  const activeSlotRef = useRef<HTMLDivElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);

  // Défilement automatique fluide vers le tiroir de sélection de joueur lorsqu'un slot est cliqué
  useEffect(() => {
    if (activeSlot) {
      setPlayerSearchQuery('');
      setTimeout(() => {
        activeSlotRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 100);
    } else {
      setIsPlayerSearchFocused(false);
    }
  }, [activeSlot]);

  const [copiedPlayersSms, setCopiedPlayersSms] = useState(false);
  const [copiedOpponentSms, setCopiedOpponentSms] = useState(false);
  const [blockedAlertMessage, setBlockedAlertMessage] = useState<string | null>(null);
  const [validationSuccess, setValidationSuccess] = useState<string | null>(null);

  // État notification Push directe des joueurs convoqués
  const [isSendingPush, setIsSendingPush] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showInlinePushSecret, setShowInlinePushSecret] = useState(false);
  const [inlinePushSecretInput, setInlinePushSecretInput] = useState('');

  // État Google Sheets & Gel des classements
  const [isConfirmGsheetOpen, setIsConfirmGsheetOpen] = useState(false);
  const [isSavingToSheet, setIsSavingToSheet] = useState(false);
  const [sheetSaveSuccess, setSheetSaveSuccess] = useState<string | null>(null);

  const reqSex = getRequiredSex(rencontre);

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

    // Ingestion des joueurs gelés dans la composition de cette rencontre
    if (rencontre.composition?.frozenPlayers) {
      rencontre.composition.frozenPlayers.forEach(fp => {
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

    return map;
  }, [adherents, rencontre]);

  // Rôle et permissions : admin, capitaines et membres du bureau peuvent modifier la feuille
  const canEdit = userRole === 'admin' || userRole === 'capitaine' || userRole === 'bureau';
  const isAdherentView = userRole === 'adherent';

  // Analyse du format de championnat officiel (Jeunes, Seniors+, Régional, Départemental)
  const compFormat: CompetitionFormatInfo = useMemo(() => {
    return getCompetitionFormat(rencontre, { formatReduit });
  }, [rencontre, formatReduit]);

  // Ordre numérique par défaut tant que le capitaine n'a pas validé d'ordre : S1, S2, ..., Sn, D1, ...
  const defaultMatchOrder = useMemo(() => {
    const tokens: string[] = [];
    for (let i = 1; i <= compFormat.numSingles; i++) tokens.push(`S${i}`);
    for (let d = 1; d <= compFormat.numDoubles; d++) tokens.push(`D${d}`);
    return tokens;
  }, [compFormat.numSingles, compFormat.numDoubles]);

  const normalizeMatchOrder = useCallback((saved?: string[]): string[] => {
    if (!saved || saved.length === 0) return defaultMatchOrder;
    const validSet = new Set(defaultMatchOrder);
    const cleaned: string[] = [];
    saved.forEach(tok => {
      if (validSet.has(tok) && !cleaned.includes(tok)) {
        cleaned.push(tok);
      }
    });
    defaultMatchOrder.forEach(tok => {
      if (!cleaned.includes(tok)) cleaned.push(tok);
    });
    return cleaned;
  }, [defaultMatchOrder]);

  const computeRotationHours = useCallback((order: string[], startHour: string, courtsCount: number): Record<string, string> => {
    const courts = Math.max(1, courtsCount || 1);
    const map: Record<string, string> = {};
    order.forEach((tok, idx) => {
      const rotIdx = Math.floor(idx / courts);
      map[tok] = addMinutesToTime(startHour || '14:00', rotIdx * 90);
    });
    return map;
  }, []);

  const normalizeRotationHours = useCallback((
    saved: Record<string, string> | undefined,
    order: string[],
    startHour: string,
    courtsCount: number
  ): Record<string, string> => {
    const defaults = computeRotationHours(order, startHour, courtsCount);
    if (!saved) return defaults;
    const merged: Record<string, string> = { ...defaults };
    order.forEach(tok => {
      if (saved[tok] && /^\d{1,2}:\d{2}$/.test(saved[tok].trim())) {
        merged[tok] = saved[tok].trim();
      }
    });
    return merged;
  }, [computeRotationHours]);

  const [matchOrder, setMatchOrder] = useState<string[]>(() =>
    normalizeMatchOrder(rencontre?.composition?.ordreMatchs)
  );

  const [rotationHours, setRotationHours] = useState<Record<string, string>>(() =>
    normalizeRotationHours(
      rencontre?.composition?.heuresRotations,
      normalizeMatchOrder(rencontre?.composition?.ordreMatchs),
      rencontre?.composition?.heureDebut || '14:00',
      rencontre?.composition?.nombreCourts || 2
    )
  );

  useEffect(() => {
    const nextOrder = normalizeMatchOrder(rencontre?.composition?.ordreMatchs);
    const nextHour = rencontre?.composition?.heureDebut || '14:00';
    const nextCourts = rencontre?.composition?.nombreCourts || 2;
    setMatchOrder(nextOrder);
    setRotationHours(
      normalizeRotationHours(rencontre?.composition?.heuresRotations, nextOrder, nextHour, nextCourts)
    );
  }, [normalizeMatchOrder, normalizeRotationHours, rencontre?.id]);

  // États des 3 validations indépendantes : Logistique (Date/Heure/Lieu/Courts), Ordre des matchs, Composition joueurs
  const hasAnyAssignedPlayer = Boolean(
    composition.simple1Id ||
    composition.simple2Id ||
    composition.simple3Id ||
    composition.simple4Id ||
    composition.simple5Id ||
    composition.double1Player1Id ||
    composition.double1Player2Id ||
    composition.double2Player1Id ||
    composition.double2Player2Id
  );
  const step1Done = Boolean(composition.logistiqueValidee);
  const step2Done = Boolean(composition.ordreValide);
  const step3Done = Boolean(
    typeof composition.joueursValides === 'boolean'
      ? composition.joueursValides
      : composition.valideParCapitaine && hasAnyAssignedPlayer
  );

  const moveMatchOrder = (indexA: number, indexB: number) => {
    if (
      indexA < 0 ||
      indexA >= matchOrder.length ||
      indexB < 0 ||
      indexB >= matchOrder.length
    ) return;
    const updated = [...matchOrder];
    const temp = updated[indexA];
    updated[indexA] = updated[indexB];
    updated[indexB] = temp;
    const updatedRotations = computeRotationHours(updated, matchHourInput, matchCourtsInput);
    setMatchOrder(updated);
    setRotationHours(updatedRotations);
    setComposition(prev => ({
      ...prev,
      ordreMatchs: updated,
      heuresRotations: updatedRotations,
      logistiqueValidee: step1Done,
      joueursValides: step3Done,
      ordreValide: false,
      valideParCapitaine: step3Done,
    }));
  };

  const swapSingleTokenInOrder = (currentIndex: number, targetSingleNum: number) => {
    const targetToken = `S${targetSingleNum}`;
    const otherIndex = matchOrder.indexOf(targetToken);
    if (otherIndex !== -1 && otherIndex !== currentIndex) {
      moveMatchOrder(currentIndex, otherIndex);
    }
  };

  const getMatchTimeSlot = (index: number, token?: string) => {
    if (token && rotationHours[token]) {
      return rotationHours[token];
    }
    const courts = Math.max(1, matchCourtsInput);
    const rotationIndex = Math.floor(index / courts);
    return addMinutesToTime(matchHourInput || '14:00', rotationIndex * 90);
  };

  const handleUpdateMatchRotationTime = (token: string, newTime: string) => {
    if (!newTime) return;
    const nextRot = { ...rotationHours, [token]: newTime };
    setRotationHours(nextRot);
    setComposition(prev => ({
      ...prev,
      heuresRotations: nextRot,
      logistiqueValidee: step1Done,
      joueursValides: step3Done,
      ordreValide: false,
      valideParCapitaine: step3Done,
    }));
  };

  // Calcul du planning des créneaux et des rotations par court
  const schedulePlan: MatchSchedulePlan = useMemo(() => {
    return computeMatchRotationSchedule(
      matchHourInput,
      matchCourtsInput,
      compFormat,
      composition,
      adherentsById
    );
  }, [matchHourInput, matchCourtsInput, compFormat, composition, adherentsById]);

  // Contrôle du jour de la semaine et de l'alternance (Dimanche Seniors vs Samedi Jeunes)
  const scheduleCheck = useMemo(() => {
    return validateMatchDateAndSchedule(matchDateInput, compFormat, rencontre.sexeHomologation);
  }, [matchDateInput, compFormat, rencontre.sexeHomologation]);

  // Calcul systématique des poids de double FFT (échelle inversée : plus petit = meilleur)
  // Contrôle strict dès qu'il y a 2 doubles (Poids D1 <= Poids D2)
  const doublesWeightCheck: DoublesWeightCheckResult = useMemo(() => {
    const rawCheck = checkRegionalDoublesWeight(composition, adherentsById);
    const enforceStrict = compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict;
    if (!enforceStrict) {
      return {
        ...rawCheck,
        isValid: true,
        errorMessage: undefined,
      };
    }
    return rawCheck;
  }, [compFormat, composition, adherentsById]);

  // Inverser les paires Double 1 et Double 2 en 1 clic
  const handleSwapDoubles = () => {
    setComposition(prev => ({
      ...prev,
      double1Player1Id: prev.double2Player1Id,
      double1Player2Id: prev.double2Player2Id,
      double2Player1Id: prev.double1Player1Id,
      double2Player2Id: prev.double1Player2Id,
      logistiqueValidee: step1Done,
      ordreValide: step2Done,
      joueursValides: false,
      valideParCapitaine: false,
    }));
  };

  // Candidats éligibles pour CETTE rencontre :
  // RÈGLE ABSOLUE FFT : On ne propose JAMAIS d'hommes pour une épreuve Dames, ni de femmes pour une épreuve Messieurs
  // RÈGLE TCM : La liste ne doit comporter UNIQUEMENT que des joueurs éligibles avec une licence de l'année en cours au Tennis Club de Muzillac
  const playersWithEligibility = useMemo(() => {
    return adherents
      .filter(adh => {
        // 1. Sexe compatible avec l'épreuve
        const playerSex = (adh.civilite === 'Madame' ? 'F' : 'H');
        if (reqSex !== 'Mixte' && playerSex !== reqSex) return false;

        // 2. EXCLUSION STRICTE : Licence de l'année en cours au Tennis Club de Muzillac (exclut Vannes et autres clubs)
        if (!isLicencieMuzillac(adh, saison)) return false;

        // 2b. EXCLUSION STRICTE : Membres du bureau licenciés obligatoires mais non-joueurs
        if (isNonPlayingBureauMember(adh, clubInfo)) return false;

        // 3. EXCLUSION STRICTE : Éligibilité FFT (catégorie d'âge, licence C/W valide, classement non ND)
        const eligibility = checkFFT2027Eligibility(adh, rencontre, saison);
        if (!eligibility.isEligible) return false;

        return true;
      })
      .map(adh => {
        const eligibility = checkFFT2027Eligibility(adh, rencontre, saison);
        const resolvedDispo = resolvePlayerAvailabilityForMatch(
          adh,
          rencontre,
          indisponibilites,
          dateDisponibilites
        );
        return {
          adherent: adh,
          eligibility,
          meta: getRankingMeta(adh.dernierClassTennis),
          weight: getRankingWeight(adh.dernierClassTennis),
          dispo: resolvedDispo.rawDispo,
          resolvedDispo,
        };
      })
      .sort((a, b) => {
        // 1. Statut disponibilité résolu (Dispo > Incertain > Non répondu > Indispo/Blessé)
        const getScore = (statut: string) => {
          if (statut === 'disponible') return 2;
          if (statut === 'incertain') return 1;
          if (statut === 'indisponible') return -2;
          return 0;
        };
        const scoreA = getScore(a.resolvedDispo.statut);
        const scoreB = getScore(b.resolvedDispo.statut);
        if (scoreA !== scoreB) return scoreB - scoreA;

        // 2. Classement FFT décroissant
        return b.weight - a.weight;
      });
  }, [adherents, clubInfo, dateDisponibilites, indisponibilites, rencontre, reqSex, saison]);

  const liveAvailabilityGauge = useMemo(() => {
    return computeMatchAvailabilityGauge(
      rencontre,
      adherents,
      indisponibilites,
      composition,
      dateDisponibilites,
      allRencontres || rencontresList || [],
      saison
    );
  }, [rencontre, adherents, indisponibilites, composition, dateDisponibilites, allRencontres, rencontresList, saison]);

  const handleCaptainToggleDisponibilite = useCallback(
    (adherent: Adherent, statut: DisponibiliteStatut) => {
      if (!onUpdateSingleDisponibilite) return;
      const resolved = resolvePlayerAvailabilityForMatch(
        adherent,
        rencontre,
        indisponibilites,
        dateDisponibilites
      );
      const nextDispo: JoueurDisponibilite = {
        adherentId: adherent.id,
        licence: adherent.licence || '',
        nomPrenom: adherent.nomPrenom,
        classement: adherent.dernierClassTennis || 'NC',
        statut,
        preferenceJeu: resolved.rawDispo?.preferenceJeu || resolved.preferenceJeu || 'simple_et_double',
        creneauPrefere: resolved.rawDispo?.creneauPrefere || resolved.creneauPrefere || 'journee',
        motif: statut === 'indisponible' ? resolved.rawDispo?.motif || resolved.motif || 'Indisponible (capitaine)' : undefined,
        commentaire: resolved.rawDispo?.commentaire,
        dateReponse: new Date().toLocaleDateString('fr-FR'),
        source: 'capitaine',
        updatedAt: new Date().toISOString(),
      };
      onUpdateSingleDisponibilite(rencontre.id, nextDispo);
    },
    [dateDisponibilites, indisponibilites, onUpdateSingleDisponibilite, rencontre]
  );

  // Vérifier les joueurs sélectionnés dans le format actif
  const selectedPlayerIds = useMemo(() => {
    const ids: string[] = [];
    if (composition.simple1Id) ids.push(composition.simple1Id);
    if (composition.simple2Id) ids.push(composition.simple2Id);
    if (composition.simple3Id && compFormat.numSingles >= 3) ids.push(composition.simple3Id);
    if (composition.simple4Id && compFormat.numSingles >= 4) ids.push(composition.simple4Id);
    if (composition.simple5Id && compFormat.numSingles >= 5) ids.push(composition.simple5Id);
    if (composition.double1Player1Id) ids.push(composition.double1Player1Id);
    if (composition.double1Player2Id) ids.push(composition.double1Player2Id);
    if (composition.double2Player1Id && compFormat.numDoubles >= 2) ids.push(composition.double2Player1Id);
    if (composition.double2Player2Id && compFormat.numDoubles >= 2) ids.push(composition.double2Player2Id);
    return ids;
  }, [composition, compFormat]);

  const uniqueSelectedPlayerCount = useMemo(() => new Set(selectedPlayerIds).size, [selectedPlayerIds]);

  // Validation globale de la composition
  const currentCompositionIssues = useMemo(() => {
    const issues: { player: Adherent; errors: string[] }[] = [];
    selectedPlayerIds.forEach(id => {
      const p = adherentsById.get(id);
      if (p) {
        const check = checkFFT2027Eligibility(p, rencontre, saison);
        if (!check.isEligible) {
          issues.push({ player: p, errors: check.errors });
        }
      }
    });
    return issues;
  }, [selectedPlayerIds, adherentsById, rencontre]);

  const hasIneligiblePlayer = currentCompositionIssues.length > 0;

  // Contrôle de l'ordre officiel FFT des classements en simple
  const rankingOrderCheck = useMemo(() => {
    return checkSinglesRankingOrder(composition, adherentsById);
  }, [composition, adherentsById]);

  // Calcul du poids de l'équipe (classements cumulés)
  const teamStrength = useMemo(() => {
    let count = 0;
    const ranks: string[] = [];
    const activeSingleIds = [
      composition.simple1Id,
      composition.simple2Id,
      compFormat.numSingles >= 3 ? composition.simple3Id : undefined,
      compFormat.numSingles >= 4 ? composition.simple4Id : undefined,
      compFormat.numSingles >= 5 ? composition.simple5Id : undefined,
    ].filter(Boolean);

    activeSingleIds.forEach(id => {
      if (id) {
        const p = adherentsById.get(id);
        if (p) {
          count++;
          ranks.push(p.dernierClassTennis);
        }
      }
    });
    return { count, ranks };
  }, [composition, compFormat, adherentsById]);

  // Contrôle d'affectation : détecte si un joueur est déjà affecté dans cette équipe ou dans une autre équipe
  const getPlayerAssignment = useCallback((adherent: Adherent, slotKey: SlotKey | null) => {
    if (!slotKey) return null;

    // 1. Déjà assigné sur CE poste exact
    if (composition[slotKey] === adherent.id || (adherent.licence && composition[slotKey] === adherent.licence)) {
      return {
        isDisabled: false,
        isCurrentSlot: true,
        badge: 'Poste actuel',
        teamName: rencontre.numeroEquipe,
        details: 'Déjà assigné à ce poste',
      };
    }

    // 2. Déjà assigné sur un autre simple dans la même rencontre (borné au format actif)
    if (slotKey.startsWith('simple')) {
      const singleSlots: { key: SlotKey; label: string }[] = [];
      for (let i = 1; i <= compFormat.numSingles; i++) {
        singleSlots.push({ key: `simple${i}Id` as SlotKey, label: `Simple ${i}` });
      }
      for (const s of singleSlots) {
        if (s.key !== slotKey && (composition[s.key] === adherent.id || (adherent.licence && composition[s.key] === adherent.licence))) {
          return {
            isDisabled: true,
            isCurrentSlot: false,
            badge: `Affecté : ${s.label} (${rencontre.numeroEquipe})`,
            teamName: rencontre.numeroEquipe,
            details: `Déjà positionné en ${s.label} pour cette rencontre`,
          };
        }
      }
    }

    // 3. Déjà assigné sur un double dans la même rencontre (borné au format actif)
    if (slotKey.startsWith('double')) {
      const doubleSlots: { key: SlotKey; label: string }[] = [];
      if (compFormat.numDoubles >= 1) {
        doubleSlots.push({ key: 'double1Player1Id', label: 'Double 1 (J1)' });
        doubleSlots.push({ key: 'double1Player2Id', label: 'Double 1 (J2)' });
      }
      if (compFormat.numDoubles >= 2) {
        doubleSlots.push({ key: 'double2Player1Id', label: 'Double 2 (J1)' });
        doubleSlots.push({ key: 'double2Player2Id', label: 'Double 2 (J2)' });
      }
      for (const d of doubleSlots) {
        if (d.key !== slotKey && (composition[d.key] === adherent.id || (adherent.licence && composition[d.key] === adherent.licence))) {
          return {
            isDisabled: true,
            isCurrentSlot: false,
            badge: `Affecté : ${d.label} (${rencontre.numeroEquipe})`,
            teamName: rencontre.numeroEquipe,
            details: `Déjà positionné en ${d.label} pour cette rencontre`,
          };
        }
      }
    }

    // 4. Déjà assigné dans UNE AUTRE ÉQUIPE du club le MÊME WEEK-END
    // RÈGLE FFT / TCM : Un joueur ne peut pas jouer dans 2 équipes différentes le même week-end (samedi/dimanche).
    // PRÉCISION BADEN CUP : L'équipe Baden Cup (+65 ans) se joue en semaine et n'affecte pas les championnats
    // du week-end (un joueur peut donc jouer en Baden Cup en semaine et en championnat le week-end sans aucun conflit).
    const isCurrentBaden = isBadenCupMatch(rencontre);
    const allMatches = allRencontres || rencontresList || [];
    const currentDateStr = matchDateInput || getEffectiveMatchDate(rencontre) || '';

    for (const otherR of allMatches) {
      if (otherR.id === rencontre.id) continue;
      if (!otherR.composition) continue;

      // Si l'une des deux rencontres est la Baden Cup, PAS de conflit avec les championnats du week-end !
      const isOtherBaden = isBadenCupMatch(otherR);
      if (isCurrentBaden || isOtherBaden) {
        // La Baden Cup ne bloque pas et n'est pas bloquée par les championnats
        // Sauf si les deux sont la Baden Cup elle-même sur la même date
        if (!(isCurrentBaden && isOtherBaden)) {
          continue;
        }
      }

      const otherFormat = getCompetitionFormat(otherR, { formatReduit: otherR.composition.formatReduit });
      const otherComp = sanitizeCompositionForFormat(otherR.composition, otherFormat);
      const matchSlots: string[] = [];
      for (let i = 1; i <= otherFormat.numSingles; i++) {
        const val = otherComp[`simple${i}Id` as keyof MatchComposition] as string | undefined;
        if (val) matchSlots.push(val);
      }
      if (otherFormat.numDoubles >= 1) {
        if (otherComp.double1Player1Id) matchSlots.push(otherComp.double1Player1Id);
        if (otherComp.double1Player2Id) matchSlots.push(otherComp.double1Player2Id);
      }
      if (otherFormat.numDoubles >= 2) {
        if (otherComp.double2Player1Id) matchSlots.push(otherComp.double2Player1Id);
        if (otherComp.double2Player2Id) matchSlots.push(otherComp.double2Player2Id);
      }

      const isAssignedInOther = matchSlots.some(id => 
        id === adherent.id || 
        (adherent.licence && id === adherent.licence) ||
        (adherent.nomPrenom && id?.toLowerCase().trim() === adherent.nomPrenom.toLowerCase().trim())
      );

      if (isAssignedInOther) {
        const otherDateStr = getEffectiveMatchDate(otherR) || '';
        const sameWeekend = isSameWeekend(currentDateStr, otherDateStr);

        // Blocage UNIQUEMENT si les deux rencontres ont lieu le même week-end
        if (sameWeekend) {
          const teamLabel = otherR.numeroEquipe || 'Autre équipe';
          const journeeLabel = otherR.journee ? ` (J${otherR.journee})` : '';
          const dateLabel = otherDateStr ? ` le ${otherDateStr}` : '';

          return {
            isDisabled: true,
            isCurrentSlot: false,
            badge: `Affecté : ${teamLabel}${journeeLabel}`,
            teamName: teamLabel,
            details: `Déjà affecté à ${teamLabel} pour ce même week-end (${otherR.categorieAgeHomologation || otherR.libelleHomologation || 'Championnat'}${dateLabel})`,
          };
        }
      }
    }

    return null;
  }, [composition, compFormat, matchDateInput, rencontre, allRencontres, rencontresList]);

  // Assigner un joueur à un poste
  const handleAssignPlayer = (adherent: Adherent, slotKey: SlotKey) => {
    const eligibility = checkFFT2027Eligibility(adherent, rencontre, saison);

    if (!eligibility.isEligible) {
      setBlockedAlertMessage(
        `Validation impossible pour ${adherent.nomPrenom} :\n• ` + eligibility.errors.join('\n• ')
      );
      return;
    }

    const assignment = getPlayerAssignment(adherent, slotKey);
    if (assignment?.isDisabled) {
      setBlockedAlertMessage(
        `Impossible d'affecter ${adherent.nomPrenom} : ${assignment.details}`
      );
      return;
    }

    setComposition(prev => ({
      ...prev,
      [slotKey]: adherent.id,
      logistiqueValidee: step1Done,
      ordreValide: step2Done,
      joueursValides: false,
      valideParCapitaine: false,
    }));
    setActiveSlot(null);
    setBlockedAlertMessage(null);
  };

  const handleClearSlot = (slotKey: SlotKey) => {
    setComposition(prev => ({
      ...prev,
      [slotKey]: undefined,
      logistiqueValidee: step1Done,
      ordreValide: step2Done,
      joueursValides: false,
      valideParCapitaine: false,
    }));
  };

  // Réordonner automatiquement les joueurs de simple par classement FFT décroissant (1er mardi du mois)
  const handleAutoReorderSingles = () => {
    const players: Adherent[] = [];
    for (let i = 1; i <= compFormat.numSingles; i++) {
      const key = `simple${i}Id` as SlotKey;
      const pId = composition[key];
      if (pId) {
        const p = adherentsById.get(pId);
        if (p) players.push(p);
      }
    }

    // Tri par poids de classement décroissant (meilleur classement en premier)
    players.sort((a, b) => getRankingWeight(b.dernierClassTennis) - getRankingWeight(a.dernierClassTennis));

    setComposition(prev => {
      const updated = { ...prev };
      for (let i = 1; i <= compFormat.numSingles; i++) {
        const key = `simple${i}Id` as SlotKey;
        if (i - 1 < players.length) {
          updated[key] = players[i - 1].id;
        } else {
          updated[key] = undefined;
        }
      }
      updated.logistiqueValidee = step1Done;
      updated.ordreValide = step2Done;
      updated.joueursValides = false;
      updated.valideParCapitaine = false;
      return updated;
    });
    setBlockedAlertMessage(null);
  };

  // VALIDATION INDÉPENDANTE 1 (RÉVERSIBLE) : Date, Heure, Courts et Lieu
  const handleValidateStep1Logistics = () => {
    const nextVal = !step1Done;
    const effectiveVenue = matchVenueInput === 'autre' ? (customVenueInput.trim() || 'Lieu personnalisé') : matchVenueInput;
    const normalizedValidatedDate = normalizeDateString(matchDateInput) || matchDateInput;
    const nextValidatedDate = nextVal ? normalizedValidatedDate : undefined;
    if (!nextVal) {
      setMatchDateInput(getRuleBasedMatchDate(rencontre) || rencontre.dateRencontre || '15/03/2026');
    }
    const updated: MatchComposition = sanitizeCompositionForFormat({
      ...composition,
      dateRencontreValidee: nextValidatedDate,
      heureDebut: matchHourInput,
      lieuRencontre: effectiveVenue,
      nombreCourts: matchCourtsInput,
      formatReduit,
      ordreMatchs: matchOrder,
      heuresRotations: rotationHours,
      logistiqueValidee: nextVal,
      ordreValide: step2Done,
      joueursValides: step3Done,
      valideParCapitaine: step3Done,
    }, compFormat);
    setComposition(updated);
    onSaveComposition(rencontre.id, updated);
    setBlockedAlertMessage(null);
    setValidationSuccess(
      nextVal
        ? `Date (${normalizedValidatedDate}), heure, terrains et lieu validés — planning mis à jour.`
        : 'Validation date & heure annulée (retour à la date règlementaire).'
    );
    setTimeout(() => setValidationSuccess(null), 3500);
  };

  // VALIDATION INDÉPENDANTE 2 (RÉVERSIBLE) : Ordre des rencontres et heures de rotations
  const handleValidateStep2Order = () => {
    const nextVal = !step2Done;
    const effectiveVenue = matchVenueInput === 'autre' ? (customVenueInput.trim() || 'Lieu personnalisé') : matchVenueInput;
    const updated: MatchComposition = sanitizeCompositionForFormat({
      ...composition,
      dateRencontreValidee: matchDateInput,
      heureDebut: matchHourInput,
      lieuRencontre: effectiveVenue,
      nombreCourts: matchCourtsInput,
      formatReduit,
      ordreMatchs: matchOrder,
      heuresRotations: rotationHours,
      logistiqueValidee: step1Done,
      ordreValide: nextVal,
      joueursValides: step3Done,
      valideParCapitaine: step3Done,
    }, compFormat);
    setComposition(updated);
    onSaveComposition(rencontre.id, updated);
    setBlockedAlertMessage(null);
    setValidationSuccess(
      nextVal
        ? 'Ordre et créneaux des matchs validés.'
        : "Validation de l'ordre des matchs annulée."
    );
    setTimeout(() => setValidationSuccess(null), 3000);
  };

  // VALIDATION INDÉPENDANTE 3 (RÉVERSIBLE) : Composition des joueurs (sans dépendre ni de l'heure ni de l'ordre)
  const handleValidateStep3Players = () => {
    const effectiveVenue = matchVenueInput === 'autre' ? (customVenueInput.trim() || 'Lieu personnalisé') : matchVenueInput;

    if (step3Done) {
      const updated: MatchComposition = sanitizeCompositionForFormat({
        ...composition,
        dateRencontreValidee: matchDateInput,
        heureDebut: matchHourInput,
        lieuRencontre: effectiveVenue,
        nombreCourts: matchCourtsInput,
        formatReduit,
        ordreMatchs: matchOrder,
        heuresRotations: rotationHours,
        logistiqueValidee: step1Done,
        ordreValide: step2Done,
        joueursValides: false,
        valideParCapitaine: false,
      }, compFormat);
      setComposition(updated);
      onSaveComposition(rencontre.id, updated);
      setBlockedAlertMessage(null);
      setValidationSuccess('Validation de la composition annulée.');
      setTimeout(() => setValidationSuccess(null), 3000);
      return;
    }

    if (hasIneligiblePlayer) {
      setBlockedAlertMessage(
        "Blocage FFT 2027 : La feuille de match contient un ou plusieurs joueurs non éligibles. Retirez-les avant de valider."
      );
      modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if ((compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict) && doublesWeightCheck.errorMessage) {
      setBlockedAlertMessage(
        `Blocage Règle FFT (Poids des Doubles) :\n${doublesWeightCheck.errorMessage}`
      );
      modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const updated: MatchComposition = sanitizeCompositionForFormat({
      ...composition,
      dateRencontreValidee: matchDateInput,
      heureDebut: matchHourInput,
      lieuRencontre: effectiveVenue,
      nombreCourts: matchCourtsInput,
      formatReduit,
      ordreMatchs: matchOrder,
      heuresRotations: rotationHours,
      logistiqueValidee: step1Done,
      ordreValide: step2Done,
      joueursValides: true,
      valideParCapitaine: true,
      dateValidation: new Date().toLocaleDateString('fr-FR'),
      poidsDouble1: doublesWeightCheck.weightDouble1,
      poidsDouble2: doublesWeightCheck.weightDouble2,
      poidsDoublesValide: doublesWeightCheck.isValid,
    }, compFormat);
    setComposition(updated);
    onSaveComposition(rencontre.id, updated);
    setActiveSlot(null);
    setIsPlayerSearchFocused(false);
    setBlockedAlertMessage(null);
    setValidationSuccess("Composition de l'équipe validée !");
    setTimeout(() => setValidationSuccess(null), 3500);
  };

  // Enregistrement global de la feuille de match (préserve l'indépendance de chaque validation)
  const handleValidateMatchSheet = () => {
    if (hasIneligiblePlayer) {
      setBlockedAlertMessage(
        "Blocage FFT 2027 : La feuille de match contient un ou plusieurs joueurs non éligibles. Retirez-les avant d'enregistrer."
      );
      modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if ((compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict) && doublesWeightCheck.errorMessage) {
      setBlockedAlertMessage(
        `Blocage Règle FFT (Poids des Doubles) :\n${doublesWeightCheck.errorMessage}`
      );
      modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const effectiveVenue = matchVenueInput === 'autre' ? (customVenueInput.trim() || 'Lieu personnalisé') : matchVenueInput;

    const updated: MatchComposition = sanitizeCompositionForFormat({
      ...composition,
      logistiqueValidee: step1Done,
      ordreValide: step2Done,
      joueursValides: step3Done,
      valideParCapitaine: Boolean(step3Done),
      ordreMatchs: matchOrder,
      heuresRotations: rotationHours,
      dateValidation: new Date().toLocaleDateString('fr-FR'),
      dateRencontreValidee: matchDateInput,
      heureDebut: matchHourInput,
      lieuRencontre: effectiveVenue,
      nombreCourts: matchCourtsInput,
      formatReduit,
      poidsDouble1: doublesWeightCheck.weightDouble1,
      poidsDouble2: doublesWeightCheck.weightDouble2,
      poidsDoublesValide: doublesWeightCheck.isValid,
    }, compFormat);

    setBlockedAlertMessage(null);
    setComposition(updated);
    setIsConfirmGsheetOpen(true);
  };

  // Exécution de l'enregistrement après confirmation explicite
  const handleConfirmSaveToGsheet = async () => {
    if (!rencontre) return;
    setIsSavingToSheet(true);
    try {
      const effectiveVenue = matchVenueInput === 'autre' ? (customVenueInput.trim() || 'Lieu personnalisé') : matchVenueInput;

      const updated: MatchComposition = sanitizeCompositionForFormat({
        ...composition,
        logistiqueValidee: step1Done,
        ordreValide: step2Done,
        joueursValides: step3Done,
        valideParCapitaine: Boolean(step3Done),
        ordreMatchs: matchOrder,
        heuresRotations: rotationHours,
        dateValidation: new Date().toLocaleDateString('fr-FR'),
        dateRencontreValidee: matchDateInput,
        heureDebut: matchHourInput,
        lieuRencontre: effectiveVenue,
        nombreCourts: matchCourtsInput,
        formatReduit,
        poidsDouble1: doublesWeightCheck.weightDouble1,
        poidsDouble2: doublesWeightCheck.weightDouble2,
        poidsDoublesValide: doublesWeightCheck.isValid,
      }, compFormat);

      if (selectedSpreadsheetId) {
        let token: string | null = null;
        try {
          token = await getAccessToken();
        } catch {
          token = null;
        }
        const result = await saveCompositionToSheet(
          selectedSpreadsheetId,
          rencontre,
          updated,
          adherentsById,
          token
        );
        setSheetSaveSuccess(`Feuille de match enregistrée (${result.rowsSaved} poste(s) enregistré(s)) !`);
      } else {
        setSheetSaveSuccess('Feuille de match enregistrée avec succès !');
      }

      setComposition(updated);
      onSaveComposition(rencontre.id, updated);
      setIsConfirmGsheetOpen(false);
      modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => setSheetSaveSuccess(null), 4500);
    } catch (err: any) {
      console.warn('Erreur enregistrement feuille de match:', err);
      setBlockedAlertMessage(`Erreur d'enregistrement : ${err.message || 'accès réseau indisponible'}`);
      setIsConfirmGsheetOpen(false);
      modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSavingToSheet(false);
    }
  };

  // Regroupement des matchs selon les rotations enregistrées et l'ordre défini
  const getRotationsFromMatchOrder = () => {
    const groupsMap = new Map<string, string[]>();
    matchOrder.forEach((token, idx) => {
      const time = getMatchTimeSlot(idx, token);
      if (!groupsMap.has(time)) {
        groupsMap.set(time, []);
      }
      groupsMap.get(time)!.push(token);
    });
    return Array.from(groupsMap.entries()).map(([time, items]) => ({ time, items }));
  };

  // Génération du texte SMS pour les joueurs de l'équipe (trame officielle sans icône, avec COMPOSITION & ORDRE)
  const buildPlayersSmsText = () => {
    const teamNum = (rencontre.numeroEquipe || '').replace(/^(?:équipe\s*|tcm\s*)/i, '').trim() || rencontre.numeroEquipe || '';
    const headerNum = teamNum ? ` - ${teamNum}` : '';
    const effectiveVenue = matchVenueInput === 'autre' ? (customVenueInput || 'Lieu personnalisé') : matchVenueInput;
    const capName = rencontre.prenomCapitaine
      ? `${rencontre.prenomCapitaine} ${rencontre.nomCapitaine}`.trim()
      : (rencontre.nomCapitaine || 'Non désigné');

    const lines: string[] = [
      `FEUILLE DE MATCH TCM${headerNum}`,
      `${rencontre.libelleHomologation || compFormat.categoryLabel}`,
      `Date : ${scheduleCheck.dayName} ${matchDateInput} à ${matchHourInput}`,
      `Lieu : ${effectiveVenue} (${matchCourtsInput} court(s))`,
      `Rencontre : ${formatMuzillacClubName(rencontre.clubAccueilNom, rencontre.numeroEquipe)} vs ${formatMuzillacClubName(rencontre.clubVisiteurNom, rencontre.numeroEquipe)}`,
      `Capitaine : ${capName}`,
      '',
      'COMPOSITION & ORDRE',
    ];

    const rotations = getRotationsFromMatchOrder();
    rotations.forEach(({ time, items }) => {
      lines.push(time);
      items.forEach((token) => {
        if (token.startsWith('S')) {
          const num = parseInt(token.slice(1), 10);
          const pId = (composition as any)[`simple${num}Id`] as string | undefined;
          const p = pId ? adherentsById.get(pId) : undefined;
          if (p) {
            const rank = cleanRanking(p.dernierClassTennis) || 'NC';
            const lic = (p.licence || '').trim();
            lines.push(`N°${num} ${rank} ${p.nomPrenom}${lic ? ` ${lic}` : ''}`);
          } else {
            lines.push(`N°${num} À désigner`);
          }
        } else if (token.startsWith('D')) {
          const dNum = parseInt(token.slice(1), 10);
          const p1Id = dNum === 1 ? composition.double1Player1Id : composition.double2Player1Id;
          const p2Id = dNum === 1 ? composition.double1Player2Id : composition.double2Player2Id;
          const p1 = p1Id ? adherentsById.get(p1Id) : undefined;
          const p2 = p2Id ? adherentsById.get(p2Id) : undefined;
          const w1 = p1 ? getDoubleRankingWeight(p1.dernierClassTennis) : null;
          const w2 = p2 ? getDoubleRankingWeight(p2.dernierClassTennis) : null;
          const totalW = w1 !== null && w2 !== null ? w1 + w2 : null;
          const doubleTitle = compFormat.numDoubles >= 2 ? `Double ${dNum}` : 'Double';
          lines.push(totalW !== null ? `${doubleTitle} (${totalW})` : doubleTitle);

          if (p1) {
            const lic1 = (p1.licence || '').trim();
            lines.push(`${w1} ${p1.nomPrenom}${lic1 ? ` ${lic1}` : ''}`);
          } else {
            lines.push('À désigner');
          }
          if (p2) {
            const lic2 = (p2.licence || '').trim();
            lines.push(`${w2} ${p2.nomPrenom}${lic2 ? ` ${lic2}` : ''}`);
          } else {
            lines.push('À désigner');
          }
        }
      });
    });

    return lines.join('\n');
  };

  // Génération du texte SMS pour l'équipe adversaire (uniquement les heures et les numéros des joueurs)
  const buildOpponentSmsText = () => {
    const teamNum = (rencontre.numeroEquipe || '').replace(/^(?:équipe\s*|tcm\s*)/i, '').trim() || rencontre.numeroEquipe || '';
    const headerNum = teamNum ? ` - ${teamNum}` : '';
    const effectiveVenue = matchVenueInput === 'autre' ? (customVenueInput || 'Lieu personnalisé') : matchVenueInput;

    const lines: string[] = [
      `ORDRE DES MATCHS TCM${headerNum}`,
      `${rencontre.libelleHomologation || compFormat.categoryLabel}`,
      `Date : ${scheduleCheck.dayName} ${matchDateInput} à ${matchHourInput}`,
      `Lieu : ${effectiveVenue} (${matchCourtsInput} court(s))`,
      `Rencontre : ${formatMuzillacClubName(rencontre.clubAccueilNom, rencontre.numeroEquipe)} vs ${formatMuzillacClubName(rencontre.clubVisiteurNom, rencontre.numeroEquipe)}`,
      '',
      'ORDRE DES RENCONTRES',
    ];

    const rotations = getRotationsFromMatchOrder();
    rotations.forEach(({ time, items }) => {
      lines.push(time);
      items.forEach((token) => {
        if (token.startsWith('S')) {
          const num = parseInt(token.slice(1), 10);
          lines.push(`N°${num}`);
        } else if (token.startsWith('D')) {
          const dNum = parseInt(token.slice(1), 10);
          lines.push(compFormat.numDoubles >= 2 ? `Double ${dNum}` : 'Double');
        }
      });
    });

    return lines.join('\n');
  };

  const playersSmsText = buildPlayersSmsText();
  const opponentSmsText = buildOpponentSmsText();
  const opponentSmsPhone = (rencontre.portableCapitaineAdverse || rencontre.portableCorrespondantAdverse || '').replace(/\s+/g, '');
  const playersSmsHref = `sms:?body=${encodeURIComponent(playersSmsText)}`;
  const opponentSmsHref = `sms:${opponentSmsPhone}?body=${encodeURIComponent(opponentSmsText)}`;

  const tenUpChampionnatLink = useMemo(
    () => findTenUpLinkForRencontre(rencontre, capitaines),
    [rencontre, capitaines]
  );

  const effectiveVenueLabel =
    matchVenueInput === 'autre'
      ? customVenueInput.trim() || 'Autre lieu personnalisé'
      : matchVenueInput;

  const effectiveRencontreForVenue: Rencontre = useMemo(
    () => ({
      ...rencontre,
      composition: {
        ...composition,
        heureDebut: matchHourInput,
        nombreCourts: matchCourtsInput,
        lieuRencontre: effectiveVenueLabel,
        logistiqueValidee: step1Done,
      },
    }),
    [rencontre, composition, matchHourInput, matchCourtsInput, effectiveVenueLabel, step1Done]
  );

  const effectiveVenueInfo = useMemo(
    () => getEffectiveMatchVenueInfo(effectiveRencontreForVenue),
    [effectiveRencontreForVenue]
  );

  const convocationPushPayloads = useMemo(() => {
    if (!rencontre) return [];
    const mergedAdherents = Array.from(new Set([...adherents, ...Array.from(adherentsById.values())]));
    const liveSnapshot: MatchComposition = {
      ...composition,
      dateRencontreValidee: matchDateInput,
      heureDebut: matchHourInput,
      lieuRencontre: effectiveVenueLabel,
      heuresRotations: rotationHours,
      frozenPlayers: hasAnyAssignedPlayer ? undefined : composition.frozenPlayers,
    };
    return buildPersonalizedConvocationPayloads(rencontre, liveSnapshot, mergedAdherents);
  }, [
    rencontre,
    adherents,
    adherentsById,
    composition,
    matchDateInput,
    matchHourInput,
    effectiveVenueLabel,
    rotationHours,
    hasAnyAssignedPlayer,
  ]);

  const handleNotifyPlayersPush = async (overrideCredential?: string) => {
    if (!onSendPersonalizedPush) return;
    if (convocationPushPayloads.length === 0) {
      setPushStatusMsg({
        type: 'err',
        text: 'Aucun joueur avec numéro de licence dans la composition.',
      });
      return;
    }

    const cred = (overrideCredential || '').trim();
    if (!staffPushToken && !cred) {
      setShowInlinePushSecret(true);
      setPushStatusMsg(null);
      return;
    }

    setIsSendingPush(true);
    setPushStatusMsg(null);
    try {
      if (!staffPushToken && cred && onAuthenticatePushSecret) {
        const authRes = await onAuthenticatePushSecret(cred);
        if (!authRes.ok) {
          setPushStatusMsg({
            type: 'err',
            text: authRes.error || 'Pass Push ou clé refusé.',
          });
          setIsSendingPush(false);
          return;
        }
      }

      const res = await onSendPersonalizedPush({
        messages: convocationPushPayloads.map(({ playerName: _ignored, ...item }) => item),
        overrideCredential: cred || undefined,
      });

      if (!res.success) {
        setPushStatusMsg({
          type: 'err',
          text: res.error || "Échec de l'envoi des notifications Push.",
        });
        return;
      }

      setShowInlinePushSecret(false);
      setInlinePushSecretInput('');
      const totalPlayers = convocationPushPayloads.length;
      const sent = res.sent ?? 0;
      const subs = res.totalSubscribers ?? 0;
      setPushStatusMsg({
        type: 'ok',
        text:
          subs === 0
            ? `Aucun des ${totalPlayers} joueur(s) convoqué(s) n'a encore activé les notifications Push sur son téléphone.`
            : `Convocation Push envoyée : ${sent} appareil(s) notifié(s) pour ${totalPlayers} joueur(s).`,
      });
    } finally {
      setIsSendingPush(false);
    }
  };

  if (!isOpen || !rencontre) return null;

  const s = (rencontre.sexeHomologation || '').toUpperCase();
  const isFemme = s.includes('F') || s.includes('DAME');
  const isMixte = s.includes('MIX');

  // Thème contrasté selon le sexe pour ressortir nettement sur fond noir (identique aux fiches licenciés)
  const theme = isFemme ? {
    containerBorder: 'border-[#752a6a]',
    containerBg: 'bg-[#190d1a]',
    headerBg: 'bg-gradient-to-b from-[#2d122f] via-[#200c22] to-[#170818]',
    headerBorder: 'border-[#752a6a]',
    glowBg: 'bg-pink-500/25',
    closeBtn: 'bg-[#3b153d] hover:bg-[#521c55] text-pink-200 hover:text-white border border-[#752a6a]',
    nameText: 'text-pink-50',
    badgeBg: 'bg-pink-500/20 text-pink-300 border-pink-500/40',
  } : isMixte ? {
    containerBorder: 'border-[#62287a]',
    containerBg: 'bg-[#160c21]',
    headerBg: 'bg-gradient-to-b from-[#29103b] via-[#1c0a2a] to-[#13071c]',
    headerBorder: 'border-[#62287a]',
    glowBg: 'bg-purple-500/25',
    closeBtn: 'bg-[#35164d] hover:bg-[#4b1d6e] text-purple-200 hover:text-white border border-[#62287a]',
    nameText: 'text-purple-50',
    badgeBg: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  } : {
    containerBorder: 'border-[#2d5284]',
    containerBg: 'bg-[#0c1421]',
    headerBg: 'bg-gradient-to-b from-[#142642] via-[#0f1c30] to-[#0a121e]',
    headerBorder: 'border-[#2d5284]',
    glowBg: 'bg-blue-500/25',
    closeBtn: 'bg-[#1b3152] hover:bg-[#25436f] text-blue-200 hover:text-white border border-[#2d5284]',
    nameText: 'text-blue-50',
    badgeBg: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  };

  // Variantes d'animation : Slide horizontal directionnel pur sans déformation ni écrasement
  const slideVariants = {
    enter: (dir: number) => ({
      x: dir > 0 ? 110 : -110,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: number) => ({
      x: dir > 0 ? -110 : 110,
      opacity: 0,
    }),
  };

  const firstMatchTimeSummary = matchOrder.length > 0 ? getMatchTimeSlot(0, matchOrder[0]) : (matchHourInput || '14:00');
  const lastMatchTimeSummary = matchOrder.length > 0 ? getMatchTimeSlot(matchOrder.length - 1, matchOrder[matchOrder.length - 1]) : firstMatchTimeSummary;

  const modalContent = (
    <div 
      className="fixed inset-0 z-[99999] bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-1.5 sm:p-4 overflow-hidden"
      onClick={onClose}
    >
      {/* Bulle principale animée */}
      <div 
        className="w-full max-w-4xl flex-1 flex flex-col min-h-0 my-auto h-[calc(100dvh-12px)] sm:h-[90vh] max-h-[calc(100dvh-12px)] sm:max-h-[90vh] overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div 
            key={rencontre.id}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{
              x: { type: 'spring', stiffness: 320, damping: 32, mass: 0.7 },
              opacity: { duration: 0.16 },
            }}
            className={`relative w-full h-full flex-1 flex flex-col min-h-0 ${theme.containerBg} border-2 ${theme.containerBorder} rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl`}
            onClick={(e) => e.stopPropagation()}
          >
            
            {/* ==================== EN-TÊTE MODALE COMPACT ==================== */}
            <div className={`shrink-0 px-3 py-2.5 sm:px-5 sm:py-4 border-b ${theme.headerBorder} ${theme.headerBg} relative`}>
              <div className={`absolute top-0 right-0 w-36 h-36 ${theme.glowBg} rounded-full blur-2xl pointer-events-none`} />

              <div className="relative z-10 space-y-1">
                {/* Ligne 1 : Pagination + (métadonnées desktop) + Itinéraire + Fermer */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {hasMultiple && (
                      <div className="inline-flex items-center rounded-lg bg-black/45 border border-white/15 shrink-0">
                        <button
                          type="button"
                          onClick={handlePrev}
                          aria-label="Rencontre précédente"
                          title="Précédent (Flèche gauche ou glissement)"
                          className="w-8 h-8 flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 rounded-l-lg transition cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="text-[11px] font-mono font-black text-zinc-200 px-1.5 select-none tabular-nums whitespace-nowrap">
                          {currentIndex + 1}/{totalInList}
                        </span>
                        <button
                          type="button"
                          onClick={handleNext}
                          aria-label="Rencontre suivante"
                          title="Suivant (Flèche droite ou glissement)"
                          className="w-8 h-8 flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 rounded-r-lg transition cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <div className="hidden sm:block text-xs text-zinc-300 truncate min-w-0 font-medium">
                      {rencontre.journee && (
                        <>
                          <span className="font-bold text-amber-300">{formatJourneeLabel(rencontre.journee)}</span>
                          <span aria-hidden="true" className="mx-1.5 text-zinc-500">·</span>
                        </>
                      )}
                      <span className="font-bold text-white">
                        {rencontre.categorieAgeHomologation}{isMixte ? ' Mixte' : ''}
                      </span>
                      {rencontre.division && (
                        <>
                          <span aria-hidden="true" className="mx-1.5 text-zinc-500">·</span>
                          <span>{rencontre.division}</span>
                        </>
                      )}
                      {rencontre.poule && (
                        <>
                          <span aria-hidden="true" className="mx-1.5 text-zinc-500">·</span>
                          <span className="text-orange-300">Poule {rencontre.poule.replace(/poule/i, '').trim()}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isComiteBye && (
                      <button
                        type="button"
                        onClick={() => setIsItineraryModalOpen(true)}
                        className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                        title={`Itinéraire GPS (${effectiveVenueInfo.title} · ${effectiveVenueInfo.address})`}
                      >
                        <Navigation className="w-3.5 h-3.5 shrink-0" />
                        <span>Itinéraire</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Fermer la fiche"
                      className={`w-9 h-9 rounded-full ${theme.closeBtn} flex items-center justify-center transition cursor-pointer shrink-0`}
                    >
                      <X className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>
                </div>

                {/* Métadonnées complètes lisibles sur mobile */}
                <div className="sm:hidden text-[11px] text-zinc-300 font-medium truncate">
                  {rencontre.journee && (
                    <>
                      <span className="font-bold text-amber-300">{formatJourneeLabel(rencontre.journee)}</span>
                      <span aria-hidden="true" className="mx-1.5 text-zinc-500">·</span>
                    </>
                  )}
                  <span className="font-bold text-white">
                    {rencontre.categorieAgeHomologation}{isMixte ? ' Mixte' : ''}
                  </span>
                  {rencontre.division && (
                    <>
                      <span aria-hidden="true" className="mx-1.5 text-zinc-500">·</span>
                      <span>{rencontre.division}</span>
                    </>
                  )}
                  {rencontre.poule && (
                    <>
                      <span aria-hidden="true" className="mx-1.5 text-zinc-500">·</span>
                      <span className="text-orange-300">Poule {rencontre.poule.replace(/poule/i, '').trim()}</span>
                    </>
                  )}
                </div>

                {/* Ligne 2 : Affiche + Date/Heure synthétique */}
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-3">
                  <h2 className={`text-base sm:text-xl font-heading font-black ${theme.nameText} leading-snug text-balance`}>
                    {formatMuzillacClubName(rencontre.clubAccueilNom, rencontre.numeroEquipe)}{' '}
                    <span className="text-orange-400 font-normal">vs</span>{' '}
                    {formatMuzillacClubName(rencontre.clubVisiteurNom, rencontre.numeroEquipe)}
                  </h2>

                  <div className="flex items-center gap-2 text-[11px] sm:text-xs font-bold text-orange-300 shrink-0 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 shrink-0 text-orange-400" />
                      <span>
                        {scheduleCheck.dayName} {matchDateInput}
                        {!isComiteBye && step1Done ? ` · ${matchHourInput || '14:00'}` : ''}
                      </span>
                    </span>
                    {isComiteBye && comiteByeScore && (
                      <span className="text-emerald-300 font-black">
                        · Victoire Muzillac {comiteByeScore}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* ==================== CORPS MODALE AVEC DÉFILEMENT VERTICAL STRICT ==================== */}
            <div ref={modalBodyRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-5 space-y-3 sm:space-y-5 touch-pan-y">

              {/* ==================== BULLE DE RAPPEL DU RÈGLEMENT FFT ==================== */}
              {!isAdherentView && (() => {
                const hasStrictOrPlayerIssue =
                  hasIneligiblePlayer ||
                  !rankingOrderCheck.isValid ||
                  ((compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict) && !!doublesWeightCheck.errorMessage);
                if (!hasStrictOrPlayerIssue && !scheduleCheck.warning) return null;

                return (
                <div
                  className={`p-3.5 sm:p-4 rounded-2xl border-2 shadow-xl space-y-3 ${
                    hasStrictOrPlayerIssue
                      ? 'bg-gradient-to-r from-[#290d14] via-[#1f0b14] to-[#170a14] border-rose-500/70 shadow-rose-950/50'
                      : 'bg-gradient-to-r from-[#241a0b] via-[#1b140a] to-[#14110b] border-amber-500/60 shadow-amber-950/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center space-x-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${hasStrictOrPlayerIssue ? 'bg-rose-500 animate-pulse' : 'bg-amber-400'}`} />
                      <h4 className={`font-heading font-black text-xs sm:text-sm tracking-wide flex items-center gap-1.5 ${hasStrictOrPlayerIssue ? 'text-rose-100' : 'text-amber-100'}`}>
                        <ShieldAlert className={`w-4 h-4 shrink-0 ${hasStrictOrPlayerIssue ? 'text-rose-400' : 'text-amber-400'}`} />
                        <span>
                          {hasStrictOrPlayerIssue
                            ? 'Bulle de rappel : Règlement FFT non respecté'
                            : 'Date atypique par rapport au calendrier type (autorisée)'}
                        </span>
                      </h4>
                    </div>
                    <span
                      className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                        hasStrictOrPlayerIssue
                          ? 'bg-rose-500/25 text-rose-300 border-rose-500/40'
                          : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {hasStrictOrPlayerIssue ? 'Règles officielles 2027' : 'Dérogation autorisée'}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    {/* 1. Alerte Inéligibilité */}
                    {hasIneligiblePlayer && (
                      <div className="p-2.5 rounded-xl bg-black/40 border border-rose-500/40 text-rose-200 space-y-1">
                        <p className="font-black text-rose-300 text-[11px] flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <span>Joueur non qualifié ou non éligible :</span>
                        </p>
                        <ul className="space-y-0.5 list-disc list-inside text-[11px] text-zinc-300 pl-1">
                          {currentCompositionIssues.map((issue, idx) => (
                            <li key={idx}>
                              <strong className="text-white">{issue.player.nomPrenom}</strong> : {issue.errors.join(' | ')}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* 2. Alerte Ordre des Simples (Non bloquante, recalculs mensuels FFT le 1er mardi du mois) */}
                    {!rankingOrderCheck.isValid && (
                      <div className="p-3 rounded-xl bg-black/40 border border-amber-500/50 text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="space-y-1">
                          <p className="font-black text-amber-300 text-[11px] sm:text-xs flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Alerte hiérarchie des classements (1er mardi du mois) :</span>
                          </p>
                          <p className="text-[11px] text-zinc-300 pl-1 leading-relaxed">
                            {rankingOrderCheck.error}. Les classements ayant pu évoluer après saisie, l'enregistrement reste autorisé ou cliquez ci-contre pour corriger l'ordre :
                          </p>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={handleAutoReorderSingles}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 active:scale-95 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer self-start sm:self-center shrink-0 shadow"
                            title="Trier automatiquement les simples par classement FFT décroissant"
                          >
                            <ArrowUpDown className="w-3.5 h-3.5" />
                            <span>Réordonner les simples</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* 3. Alerte Poids des Doubles */}
                    {(compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict) && doublesWeightCheck.errorMessage && (
                      <div className="p-2.5 rounded-xl bg-black/40 border border-purple-500/40 text-purple-200 flex items-start justify-between gap-2 flex-wrap">
                        <div className="space-y-1">
                          <p className="font-black text-purple-300 text-[11px] flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                            <span>Règle FFT du Poids des doubles (Poids D1 ≤ Poids D2) :</span>
                          </p>
                          <p className="text-[11px] text-zinc-300 pl-1">
                            {doublesWeightCheck.errorMessage}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleSwapDoubles}
                          className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] flex items-center gap-1 transition cursor-pointer self-center"
                        >
                          <ArrowUpDown className="w-3 h-3" />
                          <span>Inverser D1 et D2</span>
                        </button>
                      </div>
                    )}

                    {/* 4. Alerte Jour de programmation (informative, non bloquante) */}
                    {scheduleCheck.warning && (
                      <div className="p-2.5 rounded-xl bg-black/40 border border-amber-500/30 text-zinc-300 text-[11px]">
                        <strong className="text-amber-300 font-bold">{scheduleCheck.warning} · </strong>
                        <span>{scheduleCheck.alternationMessage}</span>
                      </div>
                    )}
                  </div>

                  <p className="text-[10px] text-zinc-400 italic pt-0.5">
                    💡 Consultez l'onglet <strong className="text-orange-400 not-italic">« Règlements »</strong> pour consulter le texte officiel intégral de chaque directive.
                  </p>
                </div>
                );
              })()}

              {/* Messages toast succès */}
              {sheetSaveSuccess && (
                <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/50 text-emerald-200 text-xs flex items-center space-x-2 shadow-lg">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-bold">{sheetSaveSuccess}</span>
                </div>
              )}

              {validationSuccess && !sheetSaveSuccess && (
                <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/50 text-emerald-200 text-xs flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{validationSuccess}</span>
                </div>
              )}

              {/* Message d'alerte spécifique popup / toast */}
              {blockedAlertMessage && (
                <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/50 text-amber-200 text-xs flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="whitespace-pre-line leading-relaxed">{blockedAlertMessage}</div>
                  </div>
                  <button onClick={() => setBlockedAlertMessage(null)} className="text-amber-400 hover:text-white font-bold px-1">✕</button>
                </div>
              )}

          {/* Bandeau spécifique : Journée Off (COMITÉ MORBIHAN TENNIS / Exempt) */}
          {isComiteBye && (
            <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-950/40 border-2 border-emerald-500/50 text-emerald-100 flex items-start justify-between gap-3 shadow-lg flex-wrap">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <h4 className="font-heading font-black text-white text-xs sm:text-sm">
                    Journée « off » (Exempt) — Pas de rencontre à disputer
                  </h4>
                  <p className="text-[11px] text-emerald-200/90 leading-relaxed">
                    Face à <strong>{isHome ? rencontre.clubVisiteurNom : rencontre.clubAccueilNom}</strong> (poule avec un nombre impair de clubs), il n'y a pas de match à jouer : la rencontre est gagnée <strong>{comiteByeScore} pour Muzillac</strong> ({compFormat.numSingles} simple{compFormat.numSingles > 1 ? 's' : ''} + {compFormat.numDoubles} double{compFormat.numDoubles > 1 ? 's' : ''}).
                  </p>
                </div>
              </div>
              {comiteByeScore && (
                <span className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-heading font-black text-sm shrink-0">
                  {comiteByeScore}
                </span>
              )}
            </div>
          )}

          {/* Lien direct vers le championnat correspondant sur Ten'Up (onglet Capitaines) */}
          {tenUpChampionnatLink && (
            <div className="p-3 sm:p-3.5 rounded-2xl bg-[#0e1420] border border-sky-500/35 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-500/35 flex items-center justify-center shrink-0">
                  <Trophy className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black text-white truncate">
                    Championnat sur Ten&apos;Up
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {rencontre.division ? `${rencontre.division}` : rencontre.categorieAgeHomologation}
                    {rencontre.poule ? ` · Poule ${rencontre.poule.replace(/poule/i, '').trim()}` : ''}
                    {' · '}Classement, poule et résultats officiels
                  </p>
                </div>
              </div>

              <a
                href={tenUpChampionnatLink}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black inline-flex items-center gap-1.5 transition shrink-0 shadow-md shadow-sky-950/50"
              >
                <span>Ouvrir sur Ten&apos;Up</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
          )}

          {/* ==================== BLOC 1 (INDÉPENDANT) : DATE, HEURE, TERRAINS & LIEU ==================== */}
          {!isAdherentView && !isComiteBye && step1Done && canEdit ? (
            <button
              type="button"
              onClick={handleValidateStep1Logistics}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30"
              title="Cliquer pour annuler et modifier date, heure, terrains ou lieu"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Date &amp; heure validées · Annuler</span>
            </button>
          ) : !isAdherentView && !isComiteBye && (canEdit || step1Done) ? (
          <div className={`p-3.5 sm:p-4 rounded-2xl bg-[#090b0e] border ${step1Done ? 'border-emerald-500/35' : 'border-[#232934]'} space-y-3`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Calendar className={`w-3.5 h-3.5 shrink-0 ${step1Done ? 'text-emerald-400' : 'text-orange-400'}`} />
                  <span>Date, heure, terrains &amp; lieu</span>
                </h3>
                {step1Done && (
                  <p className="text-xs font-medium text-zinc-200 truncate mt-1 tabular-nums">
                    {scheduleCheck.dayName} {matchDateInput} à {matchHourInput || '14:00'} · {matchCourtsInput} court{matchCourtsInput > 1 ? 's' : ''} · {effectiveVenueLabel}
                  </p>
                )}
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleValidateStep1Logistics}
                  className="w-full sm:w-auto min-h-[40px] px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 bg-gradient-to-r from-[#BF360C] to-[#E65100] text-white shadow-md hover:brightness-110"
                  title="Valider date, heure, terrains et lieu"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Valider date &amp; heure</span>
                </button>
              )}
            </div>

            {!step1Done && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              
              {/* 1. Date avec mini calendrier */}
              <div className="p-2.5 rounded-xl bg-[#141820] border border-[#232934] space-y-1">
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">
                  Date réelle / validée
                </label>
                {canEdit ? (
                  <div className="flex items-center space-x-1.5 bg-black/40 border border-[#2a323f] rounded-lg px-2 py-1 focus-within:border-orange-500">
                    <Calendar className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                    <input
                      type="date"
                      value={toIsoDate(matchDateInput)}
                      onChange={(e) => {
                        if (e.target.value) {
                          setMatchDateInput(fromIsoDate(e.target.value));
                          setComposition(prev => ({
                            ...prev,
                            logistiqueValidee: false,
                            ordreValide: step2Done,
                            joueursValides: step3Done,
                            valideParCapitaine: step3Done,
                          }));
                        }
                      }}
                      className="w-full bg-transparent text-xs text-white font-mono focus:outline-none cursor-pointer [color-scheme:dark]"
                      title="Cliquez pour ouvrir le mini calendrier"
                    />
                  </div>
                ) : (
                  <div className="flex items-center space-x-1.5 bg-black/40 border border-[#2a323f] rounded-lg px-2 py-1">
                    <Calendar className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                    <span className="text-xs text-white font-mono font-bold">{matchDateInput || getEffectiveMatchDate(rencontre)}</span>
                  </div>
                )}
                {normalizeDateString(rencontre.dateRencontre) &&
                  normalizeDateString(matchDateInput) !== normalizeDateString(rencontre.dateRencontre) && (
                    <span className="text-[10px] text-zinc-500 block tabular-nums">
                      Date FFT initiale : {normalizeDateString(rencontre.dateRencontre)}
                    </span>
                  )}
              </div>

              {/* 2. Horaire : Liste 9h, 14h (normaux) et heure paramétrable */}
              <div className="p-2.5 rounded-xl bg-[#141820] border border-[#232934] space-y-1">
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">
                  Horaire
                </label>
                {canEdit ? (
                  <div className="space-y-1">
                    <select
                      value={
                        isCustomHourMode || (matchHourInput !== '09:00' && matchHourInput !== '14:00')
                          ? 'autre'
                          : matchHourInput
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'autre') {
                          setIsCustomHourMode(true);
                          return;
                        }
                        setIsCustomHourMode(false);
                        const nextRot = computeRotationHours(matchOrder, val, matchCourtsInput);
                        setMatchHourInput(val);
                        setRotationHours(nextRot);
                        setComposition(prev => ({
                          ...prev,
                          heureDebut: val,
                          heuresRotations: nextRot,
                          logistiqueValidee: false,
                          ordreValide: step2Done,
                          joueursValides: step3Done,
                          valideParCapitaine: step3Done,
                        }));
                      }}
                      className="w-full bg-black/50 border border-[#2a323f] rounded-lg px-2 py-1 text-xs text-white font-bold focus:outline-none focus:border-orange-500 cursor-pointer"
                    >
                      <option value="09:00">09:00 (Matin standard)</option>
                      <option value="14:00">14:00 (Après-midi standard)</option>
                      <option value="autre">⚙️ Autre heure paramétrable...</option>
                    </select>

                    {(isCustomHourMode || (matchHourInput !== '09:00' && matchHourInput !== '14:00')) && (
                      <div className="flex items-center space-x-1.5 bg-black/50 border border-orange-500/50 rounded-lg px-2 py-1">
                        <Clock className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                        <input
                          type="time"
                          value={matchHourInput}
                          onChange={(e) => {
                            const newHour = e.target.value;
                            setMatchHourInput(newHour);
                            if (newHour && /^\d{1,2}:\d{2}$/.test(newHour)) {
                              const nextRot = computeRotationHours(matchOrder, newHour, matchCourtsInput);
                              setRotationHours(nextRot);
                              setComposition(prev => ({
                                ...prev,
                                heureDebut: newHour,
                                heuresRotations: nextRot,
                                logistiqueValidee: false,
                                ordreValide: step2Done,
                                joueursValides: step3Done,
                                valideParCapitaine: step3Done,
                              }));
                            }
                          }}
                          className="w-full bg-transparent text-xs text-orange-300 font-mono font-bold focus:outline-none [color-scheme:dark] cursor-pointer"
                          title="Saisir une heure personnalisée"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center space-x-1.5 bg-black/40 border border-[#2a323f] rounded-lg px-2 py-1">
                    <Clock className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                    <span className="text-xs text-orange-300 font-mono font-bold">{matchHourInput || '09:00'}</span>
                  </div>
                )}
              </div>

              {/* 3. Courts disponibles */}
              <div className="p-2.5 rounded-xl bg-[#141820] border border-[#232934] space-y-1">
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">
                  Courts alloués
                </label>
                {canEdit ? (
                  <div className="flex items-center space-x-1">
                    {[1, 2, 3].map(cnt => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => {
                          const nextRot = computeRotationHours(matchOrder, matchHourInput, cnt);
                          setMatchCourtsInput(cnt);
                          setRotationHours(nextRot);
                          setComposition(prev => ({
                            ...prev,
                            nombreCourts: cnt,
                            heuresRotations: nextRot,
                            logistiqueValidee: false,
                            ordreValide: step2Done,
                            joueursValides: step3Done,
                            valideParCapitaine: step3Done,
                          }));
                        }}
                        className={`flex-1 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          matchCourtsInput === cnt
                            ? 'bg-sky-600 text-white shadow'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                        }`}
                      >
                        {cnt} {cnt > 1 ? 'courts' : 'court'}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="bg-black/40 border border-[#2a323f] rounded-lg px-2 py-1 text-xs text-sky-300 font-bold">
                    {matchCourtsInput} court{matchCourtsInput > 1 ? 's' : ''}
                  </div>
                )}
              </div>

              {/* 4. Lieu du match */}
              <div className="p-2.5 rounded-xl bg-[#141820] border border-[#232934] space-y-1">
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">
                  Lieu du match
                </label>
                {canEdit ? (
                  <div className="space-y-1">
                    <select
                      value={matchVenueInput}
                      onChange={(e) => {
                        setMatchVenueInput(e.target.value);
                        setComposition(prev => ({
                          ...prev,
                          logistiqueValidee: false,
                          ordreValide: step2Done,
                          joueursValides: step3Done,
                          valideParCapitaine: step3Done,
                        }));
                      }}
                      className="w-full bg-black/50 border border-[#2a323f] rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-orange-500 truncate"
                    >
                      {!isHome && adverseAddressInfo.hasAdverseAddress && (
                        <option value={adverseAddressInfo.venueLabel}>
                          🚗 {adverseAddressInfo.venueLabel}
                        </option>
                      )}
                      <option value="Clos des Moines - 2 courts couverts résine (TCM)">
                        Clos des Moines (Résine TCM)
                      </option>
                      <option value="Salle du TC Nivillac (Emprunt TCM 3 équipes)">
                        Salle TC Nivillac (Emprunt 3 équipes)
                      </option>
                      <option value="Clos des Moines - 2 courts extérieurs (Béton poreux)">
                        Clos des Moines (Extérieurs TCM)
                      </option>
                      {!isHome && (
                        <option value={`${rencontre.clubAccueilNom} (Installations adverses)`}>
                          {rencontre.clubAccueilNom} (Déplacement)
                        </option>
                      )}
                      <option value="Salle omnisports municipale (Repli)">
                        Salle omnisports municipale (Repli)
                      </option>
                      <option value="autre">Autre lieu personnalisé...</option>
                    </select>
                    {matchVenueInput === 'autre' && (
                      <input
                        type="text"
                        value={customVenueInput}
                        onChange={(e) => {
                          setCustomVenueInput(e.target.value);
                          setComposition(prev => ({
                            ...prev,
                            logistiqueValidee: false,
                            ordreValide: step2Done,
                            joueursValides: step3Done,
                            valideParCapitaine: step3Done,
                          }));
                        }}
                        placeholder="Saisir le lieu..."
                        className="w-full bg-black/50 border border-orange-500/50 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                      />
                    )}
                  </div>
                ) : (
                  <div className="bg-black/40 border border-[#2a323f] rounded-lg px-2 py-1 text-xs text-zinc-200 truncate" title={matchVenueInput}>
                    {matchVenueInput}
                  </div>
                )}
                <span className="text-[10px] text-zinc-500 truncate block" title={effectiveVenueInfo.address}>
                  {effectiveVenueInfo.address}
                </span>
              </div>

            </div>
            )}
          </div>
          ) : !isAdherentView && !isComiteBye ? (
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[#090b0e] border border-[#232934] text-xs">
              <div className="flex items-center gap-2.5 text-zinc-400">
                <Clock className="w-4 h-4 text-zinc-500 shrink-0" />
                <span>Les horaires et le lieu de la rencontre seront affichés dès qu&apos;ils seront validés par le capitaine.</span>
              </div>
            </div>
          ) : null}

          {/* ==================== CONTACTS DES CAPITAINES ==================== */}
          {!isAdherentView && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-[#0d1016] border border-[#232934] space-y-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              
              {/* Capitaine TCM */}
              <div className="p-3 rounded-xl bg-[#141822] border border-[#232936] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-orange-400 text-[10px] font-black uppercase tracking-wider">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Capitaine Muzillac TC</span>
                  </div>
                  <p className="font-heading font-black text-white text-sm truncate mt-0.5">
                    {rencontre.prenomCapitaine ? `${rencontre.prenomCapitaine} ${rencontre.nomCapitaine}` : (rencontre.nomCapitaine || 'Non désigné')}
                  </p>
                  {rencontre.portableCapitaine && (
                    <p className="text-[11px] text-zinc-400 font-mono mt-0.5 whitespace-nowrap tabular-nums">
                      {rencontre.portableCapitaine}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {rencontre.portableCapitaine && (
                    <>
                      <a
                        href={`tel:${rencontre.portableCapitaine}`}
                        className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition flex items-center gap-1 text-[11px] font-bold"
                        title="Appeler le capitaine TCM"
                      >
                        <Phone className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="hidden sm:inline">Appel</span>
                      </a>
                      <a
                        href={`sms:${rencontre.portableCapitaine}`}
                        className="p-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 transition flex items-center gap-1 text-[11px] font-bold"
                        title="SMS au capitaine TCM"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                        <span className="hidden sm:inline">SMS</span>
                      </a>
                    </>
                  )}
                  {rencontre.mailCapitaine && (
                    <a
                      href={`mailto:${rencontre.mailCapitaine}`}
                      className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 transition flex items-center gap-1 text-[11px] font-bold"
                      title="Email au capitaine TCM"
                    >
                      <Mail className="w-3.5 h-3.5 text-amber-400" />
                      <span className="hidden sm:inline">Mail</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Capitaine Adverse */}
              {(() => {
                const advNom = rencontre.nomCapitaineAdverse || rencontre.nomCorrespondantAdverse;
                const advPrenom = rencontre.prenomCapitaineAdverse || rencontre.prenomCorrespondantAdverse || '';
                const advTel = rencontre.portableCapitaineAdverse || rencontre.portableCorrespondantAdverse;
                const advMail = rencontre.mailCapitaineAdverse || rencontre.mailCorrespondantAdverse;
                const advFullName = advNom ? `${advPrenom} ${advNom}`.trim() : null;

                return (
                  <div className="p-3 rounded-xl bg-[#141822] border border-[#232936] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sky-400 text-[10px] font-black uppercase tracking-wider">
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Capitaine Adverse ({!isHome ? rencontre.clubAccueilNom : rencontre.clubVisiteurNom})</span>
                      </div>
                      <p className="font-heading font-black text-sky-100 text-sm truncate mt-0.5">
                        {advFullName || 'Non communiqué'}
                      </p>
                      {advTel && (
                        <p className="text-[11px] text-zinc-400 font-mono mt-0.5 whitespace-nowrap tabular-nums">
                          {advTel}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {advTel && (
                        <>
                          <a
                            href={`tel:${advTel}`}
                            className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition flex items-center gap-1 text-[11px] font-bold"
                            title="Appeler le capitaine adverse"
                          >
                            <Phone className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="hidden sm:inline">Appel</span>
                          </a>
                          <a
                            href={`sms:${advTel}`}
                            className="p-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 transition flex items-center gap-1 text-[11px] font-bold"
                            title="SMS au capitaine adverse"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                            <span className="hidden sm:inline">SMS</span>
                          </a>
                        </>
                      )}
                      {advMail && (
                        <a
                          href={`mailto:${advMail}`}
                          className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 transition flex items-center gap-1 text-[11px] font-bold"
                          title="Email au capitaine adverse"
                        >
                          <Mail className="w-3.5 h-3.5 text-amber-400" />
                          <span className="hidden sm:inline">Mail</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })()}

            </div>
          </div>
          )}

          {/* ==================== FORMAT SIMPLIFIÉ TYPE « ENREGISTRER » (COMPOSITION & ORDRE INDÉPENDANTS) ==================== */}
          {!isComiteBye && (
            <>
              {/* BLOC 2 (INDÉPENDANT) : COMPOSITION DE L'ÉQUIPE (FORMAT LISTE CLAIRE « ENREGISTRER ») */}
              {!isAdherentView && (
              <div className={step3Done ? 'p-3.5 sm:p-4 rounded-2xl bg-[#090b0e] border border-emerald-500/35 space-y-2' : 'space-y-2.5'}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                      <UserCheck className={`w-3.5 h-3.5 shrink-0 ${step3Done ? 'text-emerald-400' : 'text-orange-400'}`} />
                      <span>
                        {step3Done
                          ? "Composition de l'équipe"
                          : `Composition de l'équipe (${uniqueSelectedPlayerCount} joueur${uniqueSelectedPlayerCount > 1 ? 's' : ''} · ${selectedPlayerIds.length} poste${selectedPlayerIds.length > 1 ? 's' : ''})`}
                      </span>
                    </h4>
                    {step3Done && (
                      <p className="text-xs font-medium text-zinc-200 truncate mt-1 tabular-nums">
                        {teamStrength.count}/{compFormat.numSingles} simples · {uniqueSelectedPlayerCount} joueur{uniqueSelectedPlayerCount > 1 ? 's' : ''}
                        {compFormat.numDoubles > 0 ? ` · ${compFormat.numDoubles} double${compFormat.numDoubles > 1 ? 's' : ''}` : ''}
                        {teamStrength.ranks.length > 0 ? ` (${teamStrength.ranks.join(' · ')})` : ''}
                      </p>
                    )}
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto shrink-0">
                      {!step3Done && compFormat.numDoubles >= 2 && (
                        <button
                          type="button"
                          onClick={handleSwapDoubles}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-orange-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                          title="Intervertir la paire D1 et la paire D2"
                        >
                          <ArrowUpDown className="w-3.5 h-3.5" />
                          <span>Inverser D1 et D2</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleValidateStep3Players}
                        disabled={!step3Done && (hasIneligiblePlayer || ((compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict) && !doublesWeightCheck.isValid))}
                        className={`min-h-[40px] flex-1 sm:flex-none px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                          !step3Done && (hasIneligiblePlayer || ((compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict) && !doublesWeightCheck.isValid))
                            ? 'bg-zinc-800/80 text-zinc-500 border border-zinc-800 cursor-not-allowed'
                            : step3Done
                              ? 'w-full sm:w-auto bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 cursor-pointer'
                              : 'bg-sky-600 hover:bg-sky-500 text-white shadow cursor-pointer'
                        }`}
                        title={step3Done ? 'Cliquer pour annuler et modifier la composition' : 'Valider la composition de l’équipe'}
                      >
                        <UserCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>{step3Done ? 'Composition validée · Annuler' : 'Valider la composition'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {step3Done && liveAvailabilityGauge.unavailableAssignedPlayers.length > 0 && (
                  <p className="text-[11px] font-bold text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>
                      Attention : {liveAvailabilityGauge.unavailableAssignedPlayers.map((p) => `${p.nomPrenom}${p.motif ? ` (${p.motif})` : ''}`).join(', ')} est marqué indisponible pour cette date.
                    </span>
                  </p>
                )}

                {!step3Done && (
                <>
                {/* Mini-jauge simplifiée des effectifs disponibles + placés (simples uniquement) */}
                <div className="p-2.5 sm:px-3.5 rounded-2xl bg-[#0b0e14] border border-[#232934] space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                    <div className="flex items-center gap-2 flex-wrap tabular-nums">
                      <Users className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span className="text-zinc-300 font-bold">Effectif disponibilité :</span>
                      <span
                        className={`font-black ${
                          liveAvailabilityGauge.status === 'complete'
                            ? 'text-emerald-300'
                            : liveAvailabilityGauge.status === 'close'
                              ? 'text-amber-300'
                              : 'text-rose-300'
                        }`}
                      >
                        {liveAvailabilityGauge.count}/{liveAvailabilityGauge.requiredSingles} simples min
                      </span>
                      <span className="text-zinc-400">
                        ({liveAvailabilityGauge.explicitAvailableCount} dispo déclaré{liveAvailabilityGauge.explicitAvailableCount > 1 ? 's' : ''} · {liveAvailabilityGauge.assignedValidCount} placé{liveAvailabilityGauge.assignedValidCount > 1 ? 's' : ''} en simple
                        {liveAvailabilityGauge.doubleOnlyAvailableCount > 0 ? ` · ${liveAvailabilityGauge.doubleOnlyAvailableCount} double seul` : ''}
                        {liveAvailabilityGauge.uncertainCount > 0 ? ` · ${liveAvailabilityGauge.uncertainCount} incertain${liveAvailabilityGauge.uncertainCount > 1 ? 's' : ''}` : ''}
                        {liveAvailabilityGauge.unavailableCount > 0 ? ` · ${liveAvailabilityGauge.unavailableCount} indispo${liveAvailabilityGauge.unavailableCount > 1 ? 's' : ''}` : ''})
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black border tabular-nums ${
                        liveAvailabilityGauge.status === 'complete'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : liveAvailabilityGauge.status === 'close'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                      }`}
                    >
                      {liveAvailabilityGauge.label}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        liveAvailabilityGauge.status === 'complete'
                          ? 'bg-emerald-500'
                          : liveAvailabilityGauge.status === 'close'
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                      }`}
                      style={{ width: `${liveAvailabilityGauge.percent}%` }}
                    />
                  </div>
                  {liveAvailabilityGauge.unavailableAssignedPlayers.length > 0 && (
                    <p className="text-[11px] font-bold text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span>
                        Attention : {liveAvailabilityGauge.unavailableAssignedPlayers.map((p) => `${p.nomPrenom}${p.motif ? ` (${p.motif})` : ''}`).join(', ')} est marqué indisponible pour cette date.
                      </span>
                    </p>
                  )}
                </div>

                {(() => {
                  const playerSlots: {
                    key: SlotKey;
                    label: string;
                    badge: string;
                    isDouble: boolean;
                    doublePairNum?: number;
                  }[] = [];

                  for (let i = 1; i <= compFormat.numSingles; i++) {
                    playerSlots.push({
                      key: `simple${i}Id` as SlotKey,
                      label: `N°${i}`,
                      badge: `N°${i}`,
                      isDouble: false,
                    });
                  }

                  for (let d = 1; d <= compFormat.numDoubles; d++) {
                    const pairLabel = compFormat.numDoubles >= 2 ? `Double ${d}` : 'Double';
                    playerSlots.push({
                      key: (d === 1 ? 'double1Player1Id' : 'double2Player1Id') as SlotKey,
                      label: `${pairLabel} (Joueur 1)`,
                      badge: `D${d}`,
                      isDouble: true,
                      doublePairNum: d,
                    });
                    playerSlots.push({
                      key: (d === 1 ? 'double1Player2Id' : 'double2Player2Id') as SlotKey,
                      label: `${pairLabel} (Joueur 2)`,
                      badge: `D${d}`,
                      isDouble: true,
                      doublePairNum: d,
                    });
                  }

                  return (
                    <div className="rounded-2xl border border-[#232934] bg-[#090b0e] overflow-hidden divide-y divide-[#1e2430]">
                      {playerSlots.map((slot) => {
                        const playerId = composition[slot.key];
                        const player = playerId ? adherentsById.get(playerId) : null;
                        const eligibility = player ? checkFFT2027Eligibility(player, rencontre, saison) : null;
                        const isSlotIneligible = eligibility && !eligibility.isEligible;
                        const slotResolvedAvail = player ? resolvePlayerAvailabilityForMatch(player, rencontre, indisponibilites, dateDisponibilites) : null;
                        const isSlotUnavailable = slotResolvedAvail?.statut === 'indisponible';
                        const surclassementNote = player ? getYouthSurclassementLabel(player, rencontre, saison) : null;
                        const isPickerOpen = canEdit && activeSlot?.key === slot.key;

                        return (
                          <div
                            key={slot.key}
                            ref={isPickerOpen ? activeSlotRef : undefined}
                            className={`p-3 sm:px-4 flex flex-col gap-2 text-xs transition scroll-mt-4 ${
                              isSlotIneligible || isSlotUnavailable
                                ? 'bg-rose-950/25'
                                : isPickerOpen
                                  ? 'bg-[#10141c] ring-1 ring-inset ring-[#E65100]/50'
                                  : ''
                            }`}
                          >
                            <div className={`flex ${player ? 'flex-col sm:flex-row sm:items-center' : 'flex-row items-center'} justify-between gap-2 sm:gap-3`}>
                              <div className="flex items-center space-x-3 min-w-0 flex-1">
                                <span
                                  className={`min-w-[38px] h-7 px-1.5 rounded-lg border font-extrabold flex items-center justify-center text-[11px] shrink-0 ${
                                    slot.isDouble
                                      ? 'bg-purple-500/15 border-purple-500/30 text-purple-300'
                                      : 'bg-orange-500/10 border-orange-500/20 text-orange-400'
                                  }`}
                                >
                                  {slot.badge}
                                </span>

                                <div className="min-w-0 flex-1">
                                  {(slot.isDouble || surclassementNote) && (
                                    <div className="flex items-center gap-2 flex-wrap">
                                      {slot.isDouble && (
                                        <span className="text-[10px] font-bold text-zinc-400 uppercase">
                                          {slot.label}
                                        </span>
                                      )}
                                      {surclassementNote && (
                                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[9px] font-bold">
                                          {surclassementNote}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {player ? (
                                    <>
                                      <p className="font-heading font-black text-white text-sm truncate">
                                        {player.nomPrenom}
                                      </p>
                                      <p className="text-[11px] text-zinc-400 truncate">
                                        Licence : <span className="font-mono text-zinc-300">{player.licence || 'N/A'}</span> •{' '}
                                        {slot.isDouble
                                          ? `Poids double : ${getDoubleRankingWeight(player.dernierClassTennis)}`
                                          : `Catégorie : ${player.ageSportif ? `${player.ageSportif} ans` : 'Senior'}`}
                                      </p>
                                    </>
                                  ) : (
                                    <p className="text-xs text-zinc-500 italic">Poste non assigné</p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
                                {player ? (
                                  <>
                                    <div className="px-2.5 py-1 rounded-xl bg-orange-500/15 border border-orange-500/30 text-orange-300 font-black text-xs flex items-center gap-1.5">
                                      <CheckCircle2 className="w-3 h-3 text-[#FF6D00] shrink-0" />
                                      <span>Classement : {player.dernierClassTennis}</span>
                                    </div>
                                    {canEdit && (
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setActiveSlot(isPickerOpen ? null : { key: slot.key, label: slot.label })}
                                          className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                                            isPickerOpen
                                              ? 'bg-[#E65100] border-[#FF6D00] text-white'
                                              : 'bg-zinc-800/80 hover:bg-orange-500/20 border-zinc-700 hover:border-orange-500/40 text-zinc-200 hover:text-orange-300'
                                          }`}
                                          title="Changer ce joueur"
                                        >
                                          {isPickerOpen ? 'Fermer' : 'Changer'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleClearSlot(slot.key)}
                                          className="min-h-[34px] px-2.5 py-1 rounded-xl bg-zinc-800/80 hover:bg-rose-950/50 border border-zinc-700 hover:border-rose-500/40 text-zinc-300 hover:text-rose-300 text-[11px] font-bold transition cursor-pointer"
                                          title="Retirer ce joueur"
                                        >
                                          Retirer
                                        </button>
                                      </div>
                                    )}
                                  </>
                                ) : canEdit ? (
                                  <button
                                    type="button"
                                    onClick={() => setActiveSlot(isPickerOpen ? null : { key: slot.key, label: slot.label })}
                                    className={`min-h-[36px] px-3 py-1.5 rounded-xl border font-black text-xs flex items-center gap-1.5 transition cursor-pointer ml-auto ${
                                      isPickerOpen
                                        ? 'bg-zinc-800 border-zinc-600 text-zinc-200 hover:text-white'
                                        : 'bg-orange-500/15 hover:bg-orange-500/25 border-orange-500/35 text-[#FF6D00]'
                                    }`}
                                  >
                                    {isPickerOpen ? <X className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                                    <span>{isPickerOpen ? 'Fermer' : 'Assigner'}</span>
                                  </button>
                                ) : null}
                              </div>
                            </div>

                            {isSlotUnavailable && slotResolvedAvail && (
                              <div className="ml-10 p-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-[10px] text-rose-200 space-y-0.5">
                                <p className="font-black flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                                  <span>
                                    JOUEUR INDISPONIBLE : {slotResolvedAvail.motif || 'Absence signalée'}
                                    {slotResolvedAvail.activePeriod
                                      ? ` (jusqu'au ${slotResolvedAvail.activePeriod.dateFin})`
                                      : ''}
                                  </span>
                                </p>
                                {slotResolvedAvail.commentaire && (
                                  <p className="text-rose-200/90">• {slotResolvedAvail.commentaire}</p>
                                )}
                              </div>
                            )}

                            {isSlotIneligible && eligibility && (
                              <div className="ml-10 p-2 rounded-lg bg-rose-500/20 border border-rose-500/40 text-[10px] text-rose-200 space-y-0.5">
                                <p className="font-black flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                                  <span>JOUEUR INÉLIGIBLE :</span>
                                </p>
                                {eligibility.errors.map((err, i) => (
                                  <p key={i}>• {err}</p>
                                ))}
                              </div>
                            )}

                            {/* Sélecteur de joueur intégré directement dans la ligne du poste */}
                            {isPickerOpen && (
                              <div className="mt-1 pt-3 border-t border-[#E65100]/30 space-y-2.5">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="relative flex-1 min-w-[200px]">
                                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                      type="text"
                                      value={playerSearchQuery}
                                      onChange={(e) => setPlayerSearchQuery(e.target.value)}
                                      onFocus={() => setIsPlayerSearchFocused(true)}
                                      onBlur={() => setTimeout(() => setIsPlayerSearchFocused(false), 160)}
                                      placeholder={`Rechercher un joueur pour ${slot.label} (nom, classement)...`}
                                      autoFocus
                                      className="w-full bg-[#0b0e14] border border-zinc-700 focus:border-orange-500 rounded-xl pl-8 pr-7 py-2 text-xs text-white placeholder-zinc-500 outline-none"
                                    />
                                    {playerSearchQuery && (
                                      <button
                                        type="button"
                                        onClick={() => setPlayerSearchQuery('')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>

                                  <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950/40 border border-emerald-500/30 px-2.5 py-1 rounded-full flex items-center gap-1 shrink-0">
                                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                    <span>{playersWithEligibility.length} éligible{playersWithEligibility.length > 1 ? 's' : ''}</span>
                                  </span>
                                </div>

                                <div className="max-h-72 sm:max-h-64 overflow-y-auto space-y-1.5 pr-1 touch-pan-y">
                                  {playersWithEligibility
                                    .filter(item => {
                                      if (!playerSearchQuery.trim()) return true;
                                      const q = playerSearchQuery.toLowerCase().trim();
                                      const name = (item.adherent.nomPrenom || '').toLowerCase();
                                      const rank = (item.adherent.dernierClassTennis || '').toLowerCase();
                                      const lic = (item.adherent.licence || '').toLowerCase();
                                      return name.includes(q) || rank.includes(q) || lic.includes(q);
                                    })
                                    .map(({ adherent, resolvedDispo }) => {
                                      const assignment = getPlayerAssignment(adherent, slot.key);
                                      const isDisabled = !!assignment?.isDisabled;
                                      const isCurrentSlot = !!assignment?.isCurrentSlot;
                                      const itemSurclassement = getYouthSurclassementLabel(adherent, rencontre, saison);
                                      const availStatut = resolvedDispo.statut;
                                      const periodDetail = resolvedDispo.activePeriod
                                        ? `${resolvedDispo.activePeriod.motif} jusqu'au ${resolvedDispo.activePeriod.dateFin}`
                                        : resolvedDispo.motif;

                                      return (
                                        <div
                                          key={adherent.id}
                                          onClick={() => {
                                            if (isDisabled) return;
                                            handleAssignPlayer(adherent, slot.key);
                                          }}
                                          className={`p-2.5 rounded-xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                                            isDisabled
                                              ? 'bg-[#0b0e14] border-zinc-800/70 opacity-50 cursor-not-allowed select-none'
                                              : isCurrentSlot
                                                ? 'bg-emerald-950/30 border-emerald-500/45 text-white cursor-default'
                                                : availStatut === 'indisponible'
                                                  ? 'bg-[#141018] border-rose-500/25 opacity-75 hover:opacity-100 hover:border-rose-500/50 cursor-pointer group'
                                                  : 'bg-[#161b26] border-[#293142] hover:border-orange-500/60 hover:bg-[#1c2332] cursor-pointer group'
                                          }`}
                                          title={isDisabled ? assignment.details : `Assigner ${adherent.nomPrenom} à ${slot.label}`}
                                        >
                                          {/* Ligne 1 : Nom & Prénom + Classement + État dispo */}
                                          <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                                <span className={`font-heading font-black text-xs sm:text-sm truncate ${isDisabled ? 'text-zinc-400' : 'text-white'}`}>
                                                  {adherent.nomPrenom}
                                                </span>
                                                {itemSurclassement && (
                                                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[9px] font-bold shrink-0 whitespace-nowrap">
                                                    {itemSurclassement}
                                                  </span>
                                                )}
                                              </div>

                                              <div className="flex items-center gap-1.5 shrink-0">
                                                <span className="px-2 py-0.5 rounded-md bg-zinc-800/90 border border-zinc-700/80 text-zinc-100 text-[11px] font-mono font-black tabular-nums whitespace-nowrap">
                                                  {adherent.dernierClassTennis}
                                                </span>
                                                {availStatut !== 'non_repondu' ? (
                                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap ${
                                                    availStatut === 'disponible'
                                                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                                      : availStatut === 'incertain'
                                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                                        : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                                  }`}>
                                                    {availStatut === 'disponible'
                                                      ? `Dispo (${resolvedDispo.preferenceJeu === 'simple_et_double' ? 'S+D' : resolvedDispo.preferenceJeu === 'simple_seul' ? 'S' : 'D'})`
                                                      : availStatut === 'incertain'
                                                        ? 'Incertain'
                                                        : 'Indispo'}
                                                    {resolvedDispo.source === 'capitaine' ? ' · Cap.' : ''}
                                                  </span>
                                                ) : (
                                                  <span className="text-[10px] font-medium text-zinc-400 whitespace-nowrap">
                                                    Sans réponse
                                                  </span>
                                                )}
                                              </div>
                                            </div>

                                            {(isDisabled || (availStatut === 'indisponible' && periodDetail) || resolvedDispo.commentaire) && (
                                              <p className={`text-[10px] truncate ${
                                                isDisabled
                                                  ? 'text-amber-400 font-medium'
                                                  : availStatut === 'indisponible'
                                                    ? 'text-rose-300'
                                                    : 'text-zinc-300'
                                              }`}>
                                                {isDisabled
                                                  ? assignment.details
                                                  : availStatut === 'indisponible' && periodDetail
                                                    ? periodDetail
                                                    : resolvedDispo.commentaire}
                                              </p>
                                            )}
                                          </div>

                                          {/* Ligne 2 (mobile) / Droite (desktop) : Contrôles Dispo + Assigner */}
                                          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                            {canEdit && onUpdateSingleDisponibilite && (
                                              <div
                                                className="inline-flex items-center rounded-lg bg-[#0b0e14] border border-zinc-700/80 p-0.5 gap-0.5"
                                                onClick={(e) => e.stopPropagation()}
                                                title="Déclarer ou modifier la disponibilité de ce joueur (message / appel reçu)"
                                              >
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleCaptainToggleDisponibilite(adherent, 'disponible');
                                                  }}
                                                  className={`px-2 py-1 rounded text-[10px] font-bold transition cursor-pointer whitespace-nowrap ${
                                                    availStatut === 'disponible'
                                                      ? 'bg-emerald-600 text-white'
                                                      : 'text-zinc-400 hover:text-emerald-300 hover:bg-emerald-500/15'
                                                  }`}
                                                  title="Marquer Disponible"
                                                >
                                                  Dispo
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleCaptainToggleDisponibilite(adherent, 'incertain');
                                                  }}
                                                  className={`px-2 py-1 rounded text-[10px] font-bold transition cursor-pointer whitespace-nowrap ${
                                                    availStatut === 'incertain'
                                                      ? 'bg-amber-600 text-white'
                                                      : 'text-zinc-400 hover:text-amber-300 hover:bg-amber-500/15'
                                                  }`}
                                                  title="Marquer Incertain"
                                                >
                                                  ?
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleCaptainToggleDisponibilite(adherent, 'indisponible');
                                                  }}
                                                  className={`px-2 py-1 rounded text-[10px] font-bold transition cursor-pointer whitespace-nowrap ${
                                                    availStatut === 'indisponible'
                                                      ? 'bg-rose-600 text-white'
                                                      : 'text-zinc-400 hover:text-rose-300 hover:bg-rose-500/15'
                                                  }`}
                                                  title="Marquer Indisponible"
                                                >
                                                  Indispo
                                                </button>
                                              </div>
                                            )}

                                            {isDisabled ? (
                                              <span className="px-2 py-1 rounded-lg text-[10px] font-black bg-amber-500/15 text-amber-300 border border-amber-500/35 whitespace-nowrap">
                                                {assignment.badge}
                                              </span>
                                            ) : isCurrentSlot ? (
                                              <span className="px-2.5 py-1 rounded-lg text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 whitespace-nowrap">
                                                Assigné
                                              </span>
                                            ) : (
                                              <span className="px-3 py-1 rounded-lg text-[11px] font-black bg-orange-500/20 text-orange-300 border border-orange-500/40 group-hover:bg-orange-500 group-hover:text-white transition whitespace-nowrap">
                                                Assigner
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {compFormat.numDoubles >= 2 && doublesWeightCheck.isComplete && (
                        <div className="px-4 py-2.5 bg-black/30 flex items-center justify-between gap-2 flex-wrap text-[11px] text-zinc-400">
                          <span>
                            Poids Double 1 : <strong className="text-white font-mono">{doublesWeightCheck.weightDouble1}</strong>
                            {' · '}
                            Poids Double 2 : <strong className="text-white font-mono">{doublesWeightCheck.weightDouble2}</strong>
                          </span>
                          <span className={doublesWeightCheck.isValid ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                            {doublesWeightCheck.isValid ? '✓ Règle Poids D1 ≤ D2 respectée' : '⚠ Poids D1 doit être ≤ D2'}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}
                </>
                )}
              </div>
              )}

              {/* BLOC 3 (INDÉPENDANT) : CRÉNEAUX & ORDRE DES MATCHS (TABLEAU UNIQUE AVEC NOM & CLASSEMENT) */}
              <div className={`p-3.5 sm:p-4 rounded-2xl bg-[#090b0e] border ${canEdit && step2Done ? 'border-emerald-500/35' : 'border-[#232934]'} space-y-3`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Clock className={`w-3.5 h-3.5 shrink-0 ${step2Done ? 'text-emerald-400' : 'text-orange-400'}`} />
                        <span>Créneaux &amp; Ordre des matchs ({compFormat.numSingles}S + {compFormat.numDoubles}D)</span>
                      </h4>
                      {!step2Done && (
                        <span className="text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-md">
                          Provisoire (non validé)
                        </span>
                      )}
                    </div>
                    {canEdit && step2Done && (
                      <p className="text-xs font-medium text-zinc-200 truncate mt-1 tabular-nums">
                        {matchOrder.length} matchs · {firstMatchTimeSummary}
                        {lastMatchTimeSummary !== firstMatchTimeSummary ? ` → ${lastMatchTimeSummary}` : ''}
                        {' · '}
                        {matchOrder.join(' · ')}
                      </p>
                    )}
                  </div>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={handleValidateStep2Order}
                      className={`w-full sm:w-auto min-h-[40px] px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                        step2Done
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                          : 'bg-gradient-to-r from-[#BF360C] to-[#E65100] text-white shadow hover:brightness-110'
                      }`}
                      title={step2Done ? "Cliquer pour annuler la validation et modifier l'ordre" : "Valider l'ordre et les créneaux"}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{step2Done ? 'Ordre validé · Annuler' : "Valider l'ordre"}</span>
                    </button>
                  )}
                </div>

                {!(canEdit && step2Done) && (
                <>
                {/* Rappel 1 ligne du format officiel */}
                <p className="text-[11px] text-zinc-400 flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-zinc-300">{compFormat.divisionLabel} :</strong> {compFormat.orderOfPlay}
                    {compFormat.doubleWeightStrict ? ' · Poids Double 1 ≤ Poids Double 2.' : ''}
                  </span>
                </p>

                {/* Tableau unique des matchs (heure à gauche, N°x / Double, joueur, licence alignée & classement/poids) */}
                {matchOrder.length > 0 && (
                  <div className="pt-2 border-t border-[#1e2430] space-y-1.5">
                    {matchOrder.map((token, matchIndex) => {
                      const timeSlot = getMatchTimeSlot(matchIndex, token);
                      const isSingle = token.startsWith('S');
                      const playerNum = isSingle ? parseInt(token.slice(1), 10) : 0;
                      const dNum = !isSingle ? parseInt(token.slice(1), 10) : 0;

                      const singlePlayerId = isSingle ? (composition[`simple${playerNum}Id` as SlotKey] as string | undefined) : undefined;
                      const singlePlayer = singlePlayerId ? adherentsById.get(singlePlayerId) : null;

                      const dP1Id = !isSingle ? (dNum === 1 ? composition.double1Player1Id : composition.double2Player1Id) : undefined;
                      const dP2Id = !isSingle ? (dNum === 1 ? composition.double1Player2Id : composition.double2Player2Id) : undefined;
                      const dPlayer1 = dP1Id ? adherentsById.get(dP1Id) : null;
                      const dPlayer2 = dP2Id ? adherentsById.get(dP2Id) : null;
                      const doubleWeightTotal = (dPlayer1 && dPlayer2)
                        ? getDoubleRankingWeight(dPlayer1.dernierClassTennis) + getDoubleRankingWeight(dPlayer2.dernierClassTennis)
                        : null;

                      const reorderButtons = canEdit ? (
                        <div className="flex items-center space-x-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveMatchOrder(matchIndex, matchIndex - 1)}
                            disabled={matchIndex === 0}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center border transition ${
                              matchIndex === 0
                                ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-not-allowed'
                                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-300 hover:text-white cursor-pointer'
                            }`}
                            title="Monter ce match dans l'ordre"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveMatchOrder(matchIndex, matchIndex + 1)}
                            disabled={matchIndex === matchOrder.length - 1}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center border transition ${
                              matchIndex === matchOrder.length - 1
                                ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-not-allowed'
                                : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-300 hover:text-white cursor-pointer'
                            }`}
                            title="Descendre ce match dans l'ordre"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : null;

                      return (
                        <div
                          key={`order-${token}`}
                          className="px-3 py-2.5 rounded-xl bg-[#12161f] border border-[#232936] flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3"
                        >
                          {/* Heure à gauche + N°x / Double (+ flèches d'ordre en mode mobile) */}
                          <div className="flex items-center justify-between gap-2 shrink-0 sm:w-[196px]">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-mono text-xs font-bold shrink-0 ${
                                isSingle
                                  ? 'bg-orange-500/15 border-orange-500/30 text-orange-300'
                                  : 'bg-purple-500/15 border-purple-500/30 text-purple-300'
                              }`}>
                                <Clock className="w-3 h-3 shrink-0" />
                                {canEdit ? (
                                  <input
                                    type="time"
                                    value={timeSlot}
                                    onChange={(e) => handleUpdateMatchRotationTime(token, e.target.value)}
                                    className="bg-transparent font-mono text-xs font-bold focus:outline-none [color-scheme:dark] cursor-pointer"
                                    title="Heure de rotation de ce match"
                                  />
                                ) : (
                                  <span>{timeSlot.replace(':', 'h')}</span>
                                )}
                              </span>

                              {isSingle ? (
                                canEdit ? (
                                  <select
                                    value={playerNum}
                                    onChange={(e) => {
                                      const targetNum = parseInt(e.target.value, 10);
                                      swapSingleTokenInOrder(matchIndex, targetNum);
                                    }}
                                    className="bg-black/60 border border-orange-500/40 text-orange-300 font-bold text-xs rounded-lg px-2 py-1 focus:outline-none focus:border-orange-500 cursor-pointer shrink-0 w-[84px]"
                                    title="Choisir quel joueur dispute ce créneau"
                                  >
                                    {Array.from({ length: compFormat.numSingles }, (_, i) => i + 1).map((num) => (
                                      <option key={num} value={num}>
                                        N°{num}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-lg bg-black/60 border border-orange-500/40 text-orange-300 font-bold text-xs shrink-0 w-[84px] text-center">
                                    N°{playerNum}
                                  </span>
                                )
                              ) : (
                                <span className="px-2 py-1 rounded-lg bg-purple-500/15 border border-purple-500/30 font-heading font-black text-purple-200 text-xs shrink-0 w-[84px] text-center">
                                  {compFormat.numDoubles >= 2 ? `Double ${dNum}` : 'Double'}
                                </span>
                              )}
                            </div>

                            <div className="sm:hidden">{reorderButtons}</div>
                          </div>

                          {/* Nom, prénom, numéro de licence aligné et classement / poids total double aligné */}
                          <div className="min-w-0 flex-1">
                            {isSingle ? (
                              singlePlayer ? (
                                <div className="flex items-center flex-wrap sm:flex-nowrap gap-x-2.5 gap-y-1 sm:gap-3 min-w-0">
                                  <span className="min-w-[120px] flex-1 text-xs font-bold text-white truncate">
                                    {singlePlayer.nomPrenom}
                                  </span>
                                  <span className="sm:w-[88px] shrink-0 text-xs font-normal font-mono text-zinc-300 tabular-nums text-left">
                                    {singlePlayer.licence || '—'}
                                  </span>
                                  <span className="w-[68px] text-center px-1.5 py-0.5 rounded-md bg-orange-500/15 border border-orange-500/30 text-orange-300 font-mono font-black text-[11px] shrink-0 tabular-nums">
                                    {singlePlayer.dernierClassTennis}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex items-center flex-wrap sm:flex-nowrap gap-x-2.5 gap-y-1 sm:gap-3 min-w-0">
                                  <span className="min-w-[120px] flex-1 text-xs text-zinc-500 italic">À désigner</span>
                                  <span className="sm:w-[88px] shrink-0 text-xs font-normal font-mono text-zinc-600 text-left">
                                    —
                                  </span>
                                  <span className="w-[68px] text-center px-1.5 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-600 font-mono text-[10px] shrink-0">
                                    —
                                  </span>
                                </div>
                              )
                            ) : (
                              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                                <div className="flex-1 min-w-0 space-y-1">
                                  {[dPlayer1, dPlayer2].map((dp, idx) =>
                                    dp ? (
                                      <div key={`${dp.id}-${idx}`} className="flex items-center flex-wrap sm:flex-nowrap gap-x-2.5 gap-y-0.5 sm:gap-3 min-w-0">
                                        <span className="min-w-[110px] flex-1 text-xs font-bold text-white truncate">
                                          {dp.nomPrenom}
                                        </span>
                                        <span className="sm:w-[88px] shrink-0 text-xs font-normal font-mono text-zinc-300 tabular-nums text-left">
                                          {dp.licence || '—'}
                                        </span>
                                      </div>
                                    ) : (
                                      <div key={`empty-d-${idx}`} className="flex items-center flex-wrap sm:flex-nowrap gap-x-2.5 gap-y-0.5 sm:gap-3 min-w-0">
                                        <span className="min-w-[110px] flex-1 text-xs text-zinc-500 italic">
                                          Joueur {idx + 1} à désigner
                                        </span>
                                        <span className="sm:w-[88px] shrink-0 text-xs font-normal font-mono text-zinc-600 text-left">
                                          —
                                        </span>
                                      </div>
                                    )
                                  )}
                                </div>

                                {doubleWeightTotal !== null ? (
                                  <span
                                    className="w-[68px] text-center px-1.5 py-0.5 rounded-md bg-purple-500/15 border border-purple-500/30 text-purple-300 font-mono font-black text-[11px] shrink-0 tabular-nums"
                                    title="Poids total de la paire de double"
                                  >
                                    Poids {doubleWeightTotal}
                                  </span>
                                ) : (
                                  <span className="w-[68px] text-center px-1.5 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-600 font-mono text-[10px] shrink-0">
                                    —
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="hidden sm:flex shrink-0">{reorderButtons}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
                </>
                )}
              </div>
            </>
          )}

          {/* ==================== NOTIFICATIONS & SMS EN FIN DE CARTOUCHE ==================== */}
          {!isAdherentView && (
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[#090b0e] border border-[#232934] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Notifications Push &amp; SMS</span>
                </h4>
              </div>

              {(showInlinePushSecret || pushStatusMsg) && (
                <div className="space-y-2">
                  {pushStatusMsg && (
                    <div
                      className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                        pushStatusMsg.type === 'ok'
                          ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                          : 'bg-red-500/10 border-red-500/35 text-red-200'
                      }`}
                    >
                      <span>{pushStatusMsg.text}</span>
                      <button
                        type="button"
                        onClick={() => setPushStatusMsg(null)}
                        className="text-zinc-400 hover:text-white cursor-pointer shrink-0"
                        aria-label="Fermer le message Push"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {showInlinePushSecret && !staffPushToken && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-[#141923] border border-amber-500/30 rounded-xl p-2.5">
                      <div className="text-[11px] text-amber-200 flex-1 min-w-0">
                        <span className="font-bold">Pass Push ou clé requis :</span>{' '}
                        <span className="text-zinc-400">
                          connectez-vous via Mon Espace Adhérent ou saisissez votre Pass Push.
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <input
                          type="password"
                          value={inlinePushSecretInput}
                          onChange={(e) => setInlinePushSecretInput(e.target.value)}
                          placeholder="Pass Push / clé…"
                          className="w-40 sm:w-44 px-2.5 py-1.5 rounded-lg bg-[#0b0e14] border border-zinc-700 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          disabled={isSendingPush || !inlinePushSecretInput.trim()}
                          onClick={() => void handleNotifyPlayersPush(inlinePushSecretInput)}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {isSendingPush ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                          <span>Valider &amp; envoyer</span>
                        </button>
                        {onOpenPushModal && (
                          <button
                            type="button"
                            onClick={onOpenPushModal}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-semibold cursor-pointer shrink-0"
                          >
                            Aide
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowInlinePushSecret(false)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                          aria-label="Annuler"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {canEdit && onSendPersonalizedPush && !isComiteBye && (
                  <button
                    type="button"
                    disabled={isSendingPush || convocationPushPayloads.length === 0}
                    onClick={() => void handleNotifyPlayersPush()}
                    className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-45 border border-amber-500/40 text-amber-200 hover:text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    title={
                      convocationPushPayloads.length > 0
                        ? `Envoyer une convocation Push personnalisée (poste & horaire) à ${convocationPushPayloads.length} joueur(s)`
                        : 'Sélectionnez au moins un joueur licencié pour envoyer la convocation Push'
                    }
                  >
                    {isSendingPush ? (
                      <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                    ) : (
                      <Bell className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <span>Notifier convoqués ({convocationPushPayloads.length})</span>
                  </button>
                )}

                <a
                  href={playersSmsHref}
                  onClick={() => {
                    navigator.clipboard?.writeText(playersSmsText).catch(() => {});
                    setCopiedPlayersSms(true);
                    setTimeout(() => setCopiedPlayersSms(false), 2000);
                  }}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#141822] hover:bg-[#1e2432] border border-[#2c3444] text-zinc-200 hover:text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  title="Ouvrir l'application SMS avec la feuille de match complète pour les joueurs"
                >
                  {copiedPlayersSms ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <MessageSquare className="w-4 h-4 text-orange-400 shrink-0" />}
                  <span>{copiedPlayersSms ? 'SMS ouvert !' : 'SMS pour les joueurs'}</span>
                </a>

                <a
                  href={opponentSmsHref}
                  onClick={() => {
                    navigator.clipboard?.writeText(opponentSmsText).catch(() => {});
                    setCopiedOpponentSms(true);
                    setTimeout(() => setCopiedOpponentSms(false), 2000);
                  }}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#141822] hover:bg-[#1e2432] border border-[#2c3444] text-zinc-200 hover:text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  title="Ouvrir l'application SMS avec l'ordre et les horaires pour l'équipe adversaire"
                >
                  {copiedOpponentSms ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <MessageSquare className="w-4 h-4 text-sky-400 shrink-0" />}
                  <span>{copiedOpponentSms ? 'SMS ouvert !' : "SMS équipe adversaire"}</span>
                </a>
              </div>
            </div>
          )}

        </div>

        {/* ==================== PIED DE PAGE ALLÉGÉ (MASQUÉ SUR MOBILE LORS DE LA RECHERCHE CLAVIER) ==================== */}
        <div
          className={`shrink-0 px-3 py-2.5 sm:px-5 sm:py-3.5 border-t border-[#252b37] bg-[#11141a] ${
            isPlayerSearchFocused ? 'hidden sm:flex' : 'flex'
          } items-center gap-2 sm:gap-3 justify-end`}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold transition cursor-pointer whitespace-nowrap"
          >
            Fermer
          </button>

          {!canEdit ? (
            <div className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs font-bold shadow-sm whitespace-nowrap">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Mode consultation adhérent</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-1 sm:flex-none justify-end">
              {!selectedSpreadsheetId && onOpenGoogleSyncModal && (
                <button
                  type="button"
                  onClick={onOpenGoogleSyncModal}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-500/40 text-emerald-300 hover:text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  title="Connecter Google Sheets pour sauvegarder la feuille de match"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="hidden sm:inline">Lier Google Sheets</span>
                  <span className="sm:hidden">Sheets</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleValidateMatchSheet}
                disabled={hasIneligiblePlayer || ((compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict) && !doublesWeightCheck.isValid)}
                className={`min-h-[42px] flex-1 sm:flex-none px-5 py-2 rounded-xl font-heading font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg whitespace-nowrap ${
                  hasIneligiblePlayer || ((compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict) && !doublesWeightCheck.isValid)
                    ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed border border-zinc-700'
                    : 'bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:brightness-110 active:scale-95 text-white shadow-emerald-950/60'
                }`}
              >
                {hasIneligiblePlayer ? (
                  <>
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Validation bloquée (FFT)</span>
                  </>
                ) : (compFormat.numDoubles >= 2 || compFormat.doubleWeightStrict) && !doublesWeightCheck.isValid ? (
                  <>
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Inverser les doubles (FFT)</span>
                  </>
                ) : (
                  <>
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>Enregistrer</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

      </motion.div>
    </AnimatePresence>
  </div>

      {/* Modale de Confirmation Explicite pour l'Enregistrement */}
      <ConfirmSaveCompositionModal
        isOpen={isConfirmGsheetOpen}
        onClose={() => setIsConfirmGsheetOpen(false)}
        onConfirm={handleConfirmSaveToGsheet}
        rencontre={rencontre}
        composition={composition}
        adherentsById={adherentsById}
        spreadsheetName={spreadsheetName}
        isSaving={isSavingToSheet}
      />

      {/* Modale Itinéraire & Localisation de la rencontre */}
      <MatchItineraryModal
        isOpen={isItineraryModalOpen}
        onClose={() => setIsItineraryModalOpen(false)}
        rencontre={effectiveRencontreForVenue}
      />
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
