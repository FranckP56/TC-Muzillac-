import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Pencil,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
  AlertTriangle,
  FileText,
  ZoomIn,
  Copy,
  Bell,
} from 'lucide-react';
import { ClubEvent } from '../types/tennis';
import { normalizeDateString, parseDateToJs } from '../utils/dateUtils';
import {
  addMinutesToTimeSlot,
  detectDayFromGroupeName,
  getJourFromJsDate,
  getQuarterHourOptions,
} from '../utils/courseSchedule';

export const CLUB_EVENT_TYPES: string[] = [
  'Animation',
  'Tournoi',
  'Pickleball',
  'Stage',
  'Soirée / Convivialité',
  'Réunion / AG',
  'Autre',
];

const SPECIAL_ACTIVITY_PRESETS = [
  'Tournoi interne',
  'Pickleball',
  'Regroupement multi-groupes',
  'Matchs libres / Jeux',
  'Plateau Galaxie',
];

/**
 * Compression côté client en JPEG <= ~42 Ko pour respecter la limite de cellule Google Sheets
 */
export async function compressEventImageToBase64(file: Blob, maxSide = 680): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width > height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error("Impossible d'initialiser le traitement d'image."));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.78;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 42000 && quality > 0.25) {
          quality -= 0.08;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        // Si une très grande affiche dépasse encore, on réduit légèrement ses dimensions
        if (dataUrl.length > 44000) {
          const scale = 0.75;
          canvas.width = Math.max(240, Math.round(width * scale));
          canvas.height = Math.max(240, Math.round(height * scale));
          const ctx2 = canvas.getContext('2d');
          if (ctx2) {
            ctx2.fillStyle = '#ffffff';
            ctx2.fillRect(0, 0, canvas.width, canvas.height);
            ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
            dataUrl = canvas.toDataURL('image/jpeg', 0.6);
          }
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error("Impossible de lire ce fichier image."));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error("Erreur lors de la lecture du fichier."));
    reader.readAsDataURL(file);
  });
}

function toHtmlDateInput(frDate?: string): string {
  if (!frDate) return '';
  const js = parseDateToJs(frDate);
  if (!js) return '';
  const y = js.getFullYear();
  const m = String(js.getMonth() + 1).padStart(2, '0');
  const d = String(js.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function fromHtmlDateInput(isoDate: string): string {
  if (!isoDate) return '';
  return normalizeDateString(isoDate);
}

export function formatEventDateRange(event: ClubEvent): string {
  const d1 = parseDateToJs(event.dateDebut);
  const d2 = event.dateFin ? parseDateToJs(event.dateFin) : null;
  if (!d1) return event.dateDebut;

  const opts: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  };
  const str1 = d1.toLocaleDateString('fr-FR', opts);
  if (d2 && d2.getTime() > d1.getTime()) {
    const str2 = d2.toLocaleDateString('fr-FR', opts);
    return `Du ${str1} au ${str2}`;
  }
  return str1.charAt(0).toUpperCase() + str1.slice(1);
}

interface ClubEventDetailModalProps {
  event: ClubEvent | null;
  onClose: () => void;
  canManage: boolean;
  onEdit: (event: ClubEvent) => void;
  onDuplicate?: (event: ClubEvent) => void;
  onNotify?: (event: ClubEvent) => void;
}

export const ClubEventDetailModal: React.FC<ClubEventDetailModalProps> = ({
  event,
  onClose,
  canManage,
  onEdit,
  onDuplicate,
  onNotify,
}) => {
  const [activeMedia, setActiveMedia] = useState<'affiche' | 'photo'>('affiche');
  const [brokenMedia, setBrokenMedia] = useState<Record<string, boolean>>({});
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (event) {
      setActiveMedia(event.afficheUrl ? 'affiche' : 'photo');
      setBrokenMedia({});
      setZoomed(false);
    }
  }, [event]);

  if (!event) return null;

  const hasAffiche = Boolean(event.afficheUrl && !brokenMedia.affiche);
  const hasPhoto = Boolean(event.photoUrl && !brokenMedia.photo);
  const displayedImage =
    activeMedia === 'affiche'
      ? hasAffiche
        ? event.afficheUrl
        : hasPhoto
          ? event.photoUrl
          : undefined
      : hasPhoto
        ? event.photoUrl
        : hasAffiche
          ? event.afficheUrl
          : undefined;

  const safeHref =
    event.lienInscription && /^https?:\/\//i.test(event.lienInscription.trim())
      ? event.lienInscription.trim()
      : event.lienInscription
        ? `https://${event.lienInscription.trim()}`
        : undefined;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[99970] bg-black/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 overflow-hidden"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl bg-[#141820] border border-[#252b37] rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[88dvh] sm:max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-[#252b37] bg-[#181d26] flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{event.type || 'Animation'}</span>
              </span>
              {event.actif === false && (
                <span className="text-[10px] font-bold text-amber-300">· Masqué aux adhérents</span>
              )}
            </div>
            <h2 className="font-heading font-black text-white text-lg sm:text-xl leading-snug">
              {event.titre}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {canManage && onNotify && (
              <button
                type="button"
                onClick={() => onNotify(event)}
                title="Envoyer une notification Push pour cet évènement"
                className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <Bell className="w-3.5 h-3.5 text-amber-400" />
                <span>Notifier</span>
              </button>
            )}
            {canManage && onDuplicate && (
              <button
                type="button"
                onClick={() => onDuplicate(event)}
                title="Copier cet évènement pour en créer un nouveau"
                className="min-h-[40px] px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copier</span>
              </button>
            )}
            {canManage && (
              <button
                type="button"
                onClick={() => onEdit(event)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5 text-orange-400" />
                <span>Modifier</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la fiche"
              className="w-10 h-10 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
          {/* Visuel Affiche / Photo */}
          {(hasAffiche || hasPhoto) && (
            <div className="space-y-2.5">
              {hasAffiche && hasPhoto && (
                <div className="inline-flex p-1 bg-[#0b0e14] border border-zinc-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setActiveMedia('affiche')}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                      activeMedia === 'affiche'
                        ? 'bg-emerald-600 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Affiche officielle
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMedia('photo')}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                      activeMedia === 'photo'
                        ? 'bg-emerald-600 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Photo
                  </button>
                </div>
              )}

              {displayedImage && (
                <div
                  className={`relative rounded-2xl overflow-hidden bg-[#0b0e14] border border-[#252b37] group ${
                    zoomed ? 'max-h-none' : 'max-h-[420px]'
                  }`}
                >
                  <img
                    src={displayedImage}
                    alt={event.titre}
                    onError={() =>
                      setBrokenMedia((prev) => ({
                        ...prev,
                        [activeMedia === 'affiche' && hasAffiche ? 'affiche' : 'photo']: true,
                      }))
                    }
                    onClick={() => setZoomed((z) => !z)}
                    className={`w-full object-contain mx-auto cursor-zoom-in transition ${
                      zoomed ? 'max-h-[75vh]' : 'max-h-[400px]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setZoomed((z) => !z)}
                    className="absolute bottom-3 right-3 px-2.5 py-1.5 rounded-xl bg-black/75 border border-zinc-700 text-zinc-200 text-[11px] font-semibold flex items-center gap-1.5 backdrop-blur-sm cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>{zoomed ? 'Réduire' : 'Agrandir'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Métadonnées clés */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-zinc-800 flex items-start gap-2.5">
              <Calendar className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold block">
                  Date
                </span>
                <span className="text-zinc-100 font-semibold tabular-nums">
                  {formatEventDateRange(event)}
                </span>
              </div>
            </div>

            {(event.heureDebut || event.heureFin) && (
              <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-zinc-800 flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold block">
                    Horaires
                  </span>
                  <span className="text-zinc-100 font-semibold tabular-nums">
                    {event.heureDebut || '—'}
                    {event.heureFin ? ` → ${event.heureFin}` : ''}
                  </span>
                </div>
              </div>
            )}

            {event.lieu && event.lieu.trim() !== GENERIC_DEFAULT_EVENT_LIEU && (
              <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-zinc-800 flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold block">
                    Endroit exact
                  </span>
                  <span className="text-zinc-100 font-semibold">{event.lieu}</span>
                </div>
              </div>
            )}

            {event.tarifInfo && (
              <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-zinc-800 flex items-start gap-2.5">
                <Tag className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold block">
                    Tarif / Accès
                  </span>
                  <span className="text-zinc-100 font-semibold">{event.tarifInfo}</span>
                </div>
              </div>
            )}
          </div>

          {event.remplaceCours && (
            <div className="p-4 rounded-2xl bg-[#0b0e14] border border-emerald-500/35 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-300 font-bold">
                <Users className="w-4 h-4 shrink-0" />
                <span>Organisée en lieu et place des cours habituels</span>
              </div>
              {event.activiteSpeciale && (
                <p className="text-zinc-200">
                  <span className="text-zinc-400">Activité proposée : </span>
                  <span className="font-semibold text-white">{event.activiteSpeciale}</span>
                </p>
              )}
              <p className="text-zinc-300">
                <span className="text-zinc-400">Groupes concernés : </span>
                <span className="font-semibold text-white">
                  {event.groupesConcernes && event.groupesConcernes.length > 0
                    ? event.groupesConcernes.join(' · ')
                    : 'Tous les groupes du jour'}
                </span>
              </p>
            </div>
          )}

          {/* Description */}
          {event.description && (
            <div className="p-4 rounded-2xl bg-[#0b0e14] border border-zinc-800 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-bold text-zinc-400">
                <FileText className="w-3.5 h-3.5 text-emerald-400" />
                <span>Présentation</span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed whitespace-pre-line">
                {event.description}
              </p>
            </div>
          )}
        </div>

        {/* Footer CTA Inscription */}
        <div className="shrink-0 p-4 sm:p-5 border-t border-[#252b37] bg-[#181d26] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {safeHref ? (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[46px] flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:brightness-110 text-white font-black text-sm shadow-lg shadow-emerald-950/50 transition whitespace-nowrap"
            >
              <span>S&apos;inscrire en ligne</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition cursor-pointer whitespace-nowrap"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface ClubEventFormModalProps {
  isOpen: boolean;
  initialEvent: ClubEvent | null; // null = création
  isDuplicate?: boolean;
  availableCourseGroups?: string[];
  onClose: () => void;
  onSave: (event: Omit<ClubEvent, 'id'> & { id?: string }) => Promise<{
    success: boolean;
    id?: string;
    error?: string;
    scriptUpdateNeeded?: boolean;
  }>;
  onDelete?: (id: string) => Promise<{
    success: boolean;
    error?: string;
    scriptUpdateNeeded?: boolean;
  }>;
  onOpenScriptModal?: () => void;
}

const EXACT_EVENT_LOCATION_PRESETS = [
  'Salle verte',
  'Salle orange',
  'Terrain extérieur',
  'Club house',
];

const GENERIC_DEFAULT_EVENT_LIEU = 'Complexe du Clos des Moines, Muzillac';

export const ClubEventFormModal: React.FC<ClubEventFormModalProps> = ({
  isOpen,
  initialEvent,
  isDuplicate = false,
  availableCourseGroups = [],
  onClose,
  onSave,
  onDelete,
  onOpenScriptModal,
}) => {
  const [titre, setTitre] = useState('');
  const [type, setType] = useState<string>('Animation');
  const [dateDebutIso, setDateDebutIso] = useState('');
  const [dateFinIso, setDateFinIso] = useState('');
  const [heureDebut, setHeureDebut] = useState('');
  const [heureFin, setHeureFin] = useState('');
  const [showExactLocation, setShowExactLocation] = useState(false);
  const [lieu, setLieu] = useState('');
  const [tarifInfo, setTarifInfo] = useState('');
  const [lienInscription, setLienInscription] = useState('');
  const [description, setDescription] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [afficheUrl, setAfficheUrl] = useState('');
  const [remplaceCours, setRemplaceCours] = useState(false);
  const [activiteSpeciale, setActiviteSpeciale] = useState('');
  const [groupesConcernes, setGroupesConcernes] = useState<string[]>([]);
  const [actif, setActif] = useState(true);

  const formRef = React.useRef<HTMLFormElement | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | undefined>(undefined);
  const [isCopyDraft, setIsCopyDraft] = useState(false);
  const [copyBannerMessage, setCopyBannerMessage] = useState<string | null>(null);
  const [compressingSlot, setCompressingSlot] = useState<'photo' | 'affiche' | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savingMode, setSavingMode] = useState<'save' | 'saveAndCopy' | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scriptNeeded, setScriptNeeded] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setScriptNeeded(false);
    setConfirmDelete(false);
    setSavingMode(null);

    if (initialEvent) {
      const existingLieu = (initialEvent.lieu || '').trim();
      const hasCustomExactLieu = Boolean(existingLieu && existingLieu !== GENERIC_DEFAULT_EVENT_LIEU);
      setTitre(initialEvent.titre || '');
      setType(initialEvent.type || 'Animation');
      setDateDebutIso(toHtmlDateInput(initialEvent.dateDebut));
      setDateFinIso(toHtmlDateInput(initialEvent.dateFin));
      setHeureDebut(initialEvent.heureDebut || '');
      setHeureFin(initialEvent.heureFin || '');
      setShowExactLocation(hasCustomExactLieu);
      setLieu(hasCustomExactLieu ? existingLieu : '');
      setTarifInfo(initialEvent.tarifInfo || '');
      setLienInscription(initialEvent.lienInscription || '');
      setDescription(initialEvent.description || '');
      setPhotoUrl(initialEvent.photoUrl || '');
      setAfficheUrl(initialEvent.afficheUrl || '');
      setRemplaceCours(Boolean(initialEvent.remplaceCours));
      setActiviteSpeciale(initialEvent.activiteSpeciale || '');
      setGroupesConcernes(initialEvent.groupesConcernes || []);
      setActif(initialEvent.actif !== false);

      if (isDuplicate) {
        setEditingEventId(undefined);
        setIsCopyDraft(true);
        setCopyBannerMessage(
          `Copie de « ${initialEvent.titre || 'évènement'} » — modifiez les éléments nécessaires puis publiez.`
        );
      } else {
        setEditingEventId(initialEvent.id);
        setIsCopyDraft(false);
        setCopyBannerMessage(null);
      }
    } else {
      const todayIso = new Date().toISOString().slice(0, 10);
      setTitre('');
      setType('Animation');
      setDateDebutIso(todayIso);
      setDateFinIso('');
      setHeureDebut('14:00');
      setHeureFin('');
      setShowExactLocation(false);
      setLieu('');
      setTarifInfo('');
      setLienInscription('');
      setDescription('');
      setPhotoUrl('');
      setAfficheUrl('');
      setRemplaceCours(false);
      setActiviteSpeciale('');
      setGroupesConcernes([]);
      setActif(true);
      setEditingEventId(undefined);
      setIsCopyDraft(false);
      setCopyBannerMessage(null);
    }
  }, [isOpen, initialEvent, isDuplicate]);

  const targetWeekdayLabel = React.useMemo(() => {
    if (!dateDebutIso) return null;
    const js = parseDateToJs(fromHtmlDateInput(dateDebutIso));
    return js ? getJourFromJsDate(js) : null;
  }, [dateDebutIso]);

  const sortedAvailableGroups = React.useMemo(() => {
    const merged = Array.from(new Set([...availableCourseGroups, ...groupesConcernes])).filter(Boolean);
    return merged.sort((a, b) => {
      const aMatch = targetWeekdayLabel && detectDayFromGroupeName(a) === targetWeekdayLabel ? 0 : 1;
      const bMatch = targetWeekdayLabel && detectDayFromGroupeName(b) === targetWeekdayLabel ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.localeCompare(b, 'fr', { numeric: true });
    });
  }, [availableCourseGroups, groupesConcernes, targetWeekdayLabel]);

  const toggleGroupSelection = (groupName: string) => {
    setGroupesConcernes((prev) =>
      prev.includes(groupName) ? prev.filter((g) => g !== groupName) : [...prev, groupName]
    );
  };

  if (!isOpen) return null;

  const handleImageUpload = async (
    slot: 'photo' | 'affiche',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressingSlot(slot);
    setErrorMsg(null);
    try {
      const compressed = await compressEventImageToBase64(file, slot === 'affiche' ? 720 : 540);
      if (slot === 'affiche') setAfficheUrl(compressed);
      else setPhotoUrl(compressed);
    } catch (err: any) {
      setErrorMsg(err?.message || "Impossible de traiter l'image sélectionnée.");
    } finally {
      setCompressingSlot(null);
    }
  };

  const handleSwitchToCopy = () => {
    const sourceLabel = titre.trim() || initialEvent?.titre || 'évènement';
    setEditingEventId(undefined);
    setIsCopyDraft(true);
    setConfirmDelete(false);
    setErrorMsg(null);
    setScriptNeeded(false);
    setCopyBannerMessage(
      `Copie de « ${sourceLabel} » — vous êtes sur la copie, modifiez les éléments nécessaires puis publiez.`
    );
    formRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submitEvent = async (stayOnCopy: boolean) => {
    setErrorMsg(null);
    setScriptNeeded(false);

    if (!titre.trim()) {
      setErrorMsg("Le titre de l'évènement est obligatoire.");
      return;
    }
    if (!dateDebutIso) {
      setErrorMsg("La date de début est obligatoire.");
      return;
    }

    setIsSaving(true);
    setSavingMode(stayOnCopy ? 'saveAndCopy' : 'save');
    try {
      const res = await onSave({
        id: editingEventId,
        titre: titre.trim(),
        type: type || 'Animation',
        dateDebut: fromHtmlDateInput(dateDebutIso),
        dateFin: dateFinIso ? fromHtmlDateInput(dateFinIso) : undefined,
        heureDebut: heureDebut.trim() || undefined,
        heureFin: heureFin.trim() || undefined,
        lieu: showExactLocation && lieu.trim() ? lieu.trim() : undefined,
        tarifInfo: tarifInfo.trim() || undefined,
        lienInscription: lienInscription.trim() || undefined,
        description: description.trim(),
        photoUrl: photoUrl.trim() || undefined,
        afficheUrl: afficheUrl.trim() || undefined,
        remplaceCours,
        activiteSpeciale: remplaceCours && activiteSpeciale.trim() ? activiteSpeciale.trim() : undefined,
        groupesConcernes: remplaceCours && groupesConcernes.length > 0 ? groupesConcernes : undefined,
        actif,
      });

      if (!res.success) {
        setErrorMsg(res.error || "Erreur lors de l'enregistrement.");
        setScriptNeeded(Boolean(res.scriptUpdateNeeded));
      } else if (stayOnCopy) {
        setEditingEventId(undefined);
        setIsCopyDraft(true);
        setConfirmDelete(false);
        setCopyBannerMessage(
          `Évènement « ${titre.trim()} » enregistré ! Vous êtes maintenant sur sa copie : modifiez les éléments nécessaires puis publiez.`
        );
        formRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        onClose();
      }
    } finally {
      setIsSaving(false);
      setSavingMode(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitEvent(false);
  };

  const handleDelete = async () => {
    if (!editingEventId || !onDelete) return;
    setIsDeleting(true);
    setErrorMsg(null);
    try {
      const res = await onDelete(editingEventId);
      if (!res.success) {
        setErrorMsg(res.error || "Impossible de supprimer cet évènement.");
        setScriptNeeded(Boolean(res.scriptUpdateNeeded));
      } else {
        onClose();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[99970] bg-black/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 overflow-hidden"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl bg-[#141820] border border-[#252b37] rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[88dvh] sm:max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-[#252b37] bg-[#181d26] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
              {isCopyDraft ? <Copy className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="font-heading font-black text-white text-base sm:text-lg truncate">
                {editingEventId
                  ? "Modifier l'évènement"
                  : isCopyDraft
                    ? 'Nouvel évènement (copie)'
                    : 'Nouvelle animation / évènement'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {editingEventId && (
              <button
                type="button"
                onClick={handleSwitchToCopy}
                disabled={isSaving || isDeleting}
                title="Copier cet évènement et rester sur la copie"
                className="min-h-[40px] px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Copy className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copier</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le formulaire"
              className="w-10 h-10 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Formulaire */}
        <form ref={formRef} onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 text-xs">
          {copyBannerMessage && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 flex items-start gap-2">
              <Copy className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{copyBannerMessage}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-rose-200 flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {scriptNeeded && onOpenScriptModal && (
                <button
                  type="button"
                  onClick={onOpenScriptModal}
                  className="self-start px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-white font-bold text-xs cursor-pointer"
                >
                  Ouvrir le code Google Apps Script à mettre à jour
                </button>
              )}
            </div>
          )}

          {/* Titre & Type */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                Titre de l&apos;animation / évènement *
              </label>
              <input
                type="text"
                required
                value={titre}
                onChange={(e) => setTitre(e.target.value)}
                placeholder="Ex : Tournoi de Doubles Fluo / Stage Toussaint..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs focus:border-emerald-500 outline-none cursor-pointer"
              >
                {CLUB_EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dates & Horaires */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">Date début *</label>
              <input
                type="date"
                required
                value={dateDebutIso}
                onChange={(e) => setDateDebutIso(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs [color-scheme:dark] focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                Date fin <span className="text-zinc-500 font-normal">(opt.)</span>
              </label>
              <input
                type="date"
                value={dateFinIso}
                min={dateDebutIso || undefined}
                onChange={(e) => setDateFinIso(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs [color-scheme:dark] focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">Heure début</label>
              <select
                value={heureDebut}
                onChange={(e) => {
                  const next = e.target.value;
                  setHeureDebut(next);
                  if (next && heureFin && heureFin <= next) {
                    setHeureFin(addMinutesToTimeSlot(next, 60));
                  }
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs font-mono tabular-nums focus:border-emerald-500 outline-none cursor-pointer"
              >
                <option value="">—</option>
                {getQuarterHourOptions(heureDebut).map((slot) => (
                  <option key={`ev-start-${slot}`} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">Heure fin</label>
              <select
                value={heureFin}
                onChange={(e) => setHeureFin(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs font-mono tabular-nums focus:border-emerald-500 outline-none cursor-pointer"
              >
                <option value="">—</option>
                {getQuarterHourOptions(heureFin, heureDebut || undefined).map((slot) => (
                  <option key={`ev-end-${slot}`} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Tarif & Lien d'inscription */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                Tarif / Public <span className="text-zinc-500 font-normal">(opt.)</span>
              </label>
              <input
                type="text"
                value={tarifInfo}
                onChange={(e) => setTarifInfo(e.target.value)}
                placeholder="Ex : Gratuit adhérents · 10 € / joueur"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                Lien d&apos;inscription <span className="text-zinc-500 font-normal">(opt.)</span>
              </label>
              <input
                type="url"
                value={lienInscription}
                onChange={(e) => setLienInscription(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs focus:border-emerald-500 outline-none"
              />
            </div>
          </div>

          {/* Endroit exact (optionnel, masqué si non activé) */}
          <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-zinc-800 space-y-3">
            <label className="min-h-[32px] flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showExactLocation}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setShowExactLocation(checked);
                  if (!checked) setLieu('');
                }}
                className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
              />
              <span className="text-zinc-200 font-semibold flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-sky-400" />
                <span>Préciser l&apos;endroit exact</span>
              </span>
            </label>

            {showExactLocation && (
              <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {EXACT_EVENT_LOCATION_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setLieu(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        lieu === preset
                          ? 'bg-emerald-600/30 border-emerald-500 text-emerald-200'
                          : 'bg-[#141820] border-zinc-700 text-zinc-300 hover:border-zinc-500'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={lieu}
                  onChange={(e) => setLieu(e.target.value)}
                  placeholder="Ex : Club house, Salle verte, Salle orange, Terrain extérieur..."
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-base sm:text-xs focus:border-emerald-500 outline-none"
                />
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Détails de l'animation, programme, modalités d'inscription, restauration..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs focus:border-emerald-500 outline-none resize-y"
            />
          </div>

          {/* Photo & Affiche */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Photo */}
            <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-zinc-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-200 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
                  <span>Photo d&apos;illustration</span>
                </span>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                  >
                    Retirer
                  </button>
                )}
              </div>

              <label className="min-h-[44px] w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#141820] hover:bg-zinc-800 border border-dashed border-zinc-700 text-zinc-300 font-semibold cursor-pointer transition">
                {compressingSlot === 'photo' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                ) : (
                  <Upload className="w-4 h-4 text-sky-400" />
                )}
                <span>{compressingSlot === 'photo' ? 'Compression...' : 'Importer une photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('photo', e)}
                  className="hidden"
                />
              </label>

              <input
                type="text"
                value={photoUrl.startsWith('data:') ? '' : photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder={photoUrl.startsWith('data:') ? 'Image importée et compressée ✓' : 'Ou coller une URL https://...'}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#141820] border border-zinc-800 text-white text-[11px] focus:border-sky-500 outline-none"
              />

              {photoUrl && (
                <img
                  src={photoUrl}
                  alt="Aperçu photo"
                  className="w-full h-24 object-cover rounded-xl border border-zinc-800"
                />
              )}
            </div>

            {/* Affiche */}
            <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-zinc-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Affiche de l&apos;évènement</span>
                </span>
                {afficheUrl && (
                  <button
                    type="button"
                    onClick={() => setAfficheUrl('')}
                    className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                  >
                    Retirer
                  </button>
                )}
              </div>

              <label className="min-h-[44px] w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#141820] hover:bg-zinc-800 border border-dashed border-zinc-700 text-zinc-300 font-semibold cursor-pointer transition">
                {compressingSlot === 'affiche' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                ) : (
                  <Upload className="w-4 h-4 text-emerald-400" />
                )}
                <span>{compressingSlot === 'affiche' ? 'Compression...' : 'Importer une affiche'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('affiche', e)}
                  className="hidden"
                />
              </label>

              <input
                type="text"
                value={afficheUrl.startsWith('data:') ? '' : afficheUrl}
                onChange={(e) => setAfficheUrl(e.target.value)}
                placeholder={afficheUrl.startsWith('data:') ? 'Affiche importée et compressée ✓' : 'Ou coller une URL https://...'}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#141820] border border-zinc-800 text-white text-[11px] focus:border-emerald-500 outline-none"
              />

              {afficheUrl && (
                <img
                  src={afficheUrl}
                  alt="Aperçu affiche"
                  className="w-full h-24 object-contain bg-black/30 rounded-xl border border-zinc-800"
                />
              )}
            </div>
          </div>

          {/* Organisation en lieu et place des cours */}
          <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-zinc-800 space-y-3">
            <label className="min-h-[36px] flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={remplaceCours}
                onChange={(e) => setRemplaceCours(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
              />
              <span className="text-zinc-100 font-bold">
                En lieu et place des cours
              </span>
            </label>

            {remplaceCours && (
              <div className="pt-2 border-t border-zinc-800/80 space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                    Activité spéciale proposée
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap mb-2">
                    {SPECIAL_ACTIVITY_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setActiviteSpeciale(preset);
                          if (!titre.trim()) setTitre(preset);
                          if (preset.toLowerCase().includes('pickleball')) setType('Pickleball');
                          else if (preset.toLowerCase().includes('tournoi')) setType('Tournoi');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                          activiteSpeciale === preset
                            ? 'bg-emerald-600/30 border-emerald-500 text-emerald-200'
                            : 'bg-[#141820] border-zinc-700 text-zinc-300 hover:border-zinc-500'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={activiteSpeciale}
                    onChange={(e) => setActiviteSpeciale(e.target.value)}
                    placeholder="Ex : Tournoi de doubles, initiation Pickleball, regroupement..."
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-base sm:text-xs focus:border-emerald-500 outline-none"
                  />
                </div>

                {sortedAvailableGroups.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label className="text-[11px] font-bold text-zinc-300">
                        Groupes concernés / regroupés ({groupesConcernes.length === 0 ? 'Tous les groupes du jour' : `${groupesConcernes.length} sélectionné${groupesConcernes.length > 1 ? 's' : ''}`})
                      </label>
                      {groupesConcernes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setGroupesConcernes([])}
                          className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                        >
                          Tous les groupes du jour
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {sortedAvailableGroups.map((gName) => {
                        const selected = groupesConcernes.includes(gName);
                        const matchesDay = Boolean(targetWeekdayLabel && detectDayFromGroupeName(gName) === targetWeekdayLabel);
                        return (
                          <button
                            key={gName}
                            type="button"
                            onClick={() => toggleGroupSelection(gName)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                              selected
                                ? 'bg-emerald-600 border-emerald-400 text-white'
                                : matchesDay
                                  ? 'bg-[#141820] border-emerald-500/40 text-emerald-200 hover:border-emerald-400'
                                  : 'bg-[#141820] border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
                            }`}
                          >
                            {gName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Visibilité */}
          <label className="min-h-[44px] flex items-center gap-3 px-3.5 py-2 rounded-2xl bg-[#0b0e14] border border-zinc-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={actif}
              onChange={(e) => setActif(e.target.checked)}
              className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
            />
            <span className="text-zinc-200 font-semibold">
              Visible dans le calendrier
            </span>
          </label>

          {/* Actions bas de modale */}
          <div className="pt-3 border-t border-[#252b37] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            {editingEventId && onDelete ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isDeleting}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    <span>Confirmer la suppression</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-zinc-800 text-zinc-300 font-semibold cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Supprimer</span>
                </button>
              )
            ) : (
              <div />
            )}

            <div className="flex flex-wrap items-center gap-2 justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={() => void submitEvent(true)}
                disabled={isSaving || compressingSlot !== null}
                title="Enregistrer cet évènement et rester sur une nouvelle copie pour en créer un autre"
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {savingMode === 'saveAndCopy' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{editingEventId ? 'Enregistrer & copier' : 'Publier & copier'}</span>
              </button>
              <button
                type="submit"
                disabled={isSaving || compressingSlot !== null}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:brightness-110 text-white font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {savingMode === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>
                  {editingEventId
                    ? 'Enregistrer'
                    : isCopyDraft
                      ? 'Publier la copie'
                      : "Publier l'évènement"}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
