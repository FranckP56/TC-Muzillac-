import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  GraduationCap,
  Loader2,
  MapPin,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { CourseGroupSchedule, Enseignant, JourSemaineCours } from '../types/tennis';
import {
  addMinutesToTimeSlot,
  detectDayFromGroupeName,
  getQuarterHourOptions,
  JOURS_SEMAINE,
} from '../utils/courseSchedule';

interface CourseGroupFormModalProps {
  isOpen: boolean;
  initialCourse: CourseGroupSchedule | null;
  presetGroupeNom?: string;
  clubTeachers: Enseignant[];
  existingTeacherNames: string[];
  suggestedGroupNames: string[];
  onClose: () => void;
  onSave: (course: Omit<CourseGroupSchedule, 'id'> & { id?: string }) => Promise<{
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

const EXACT_LOCATION_PRESETS = [
  'Salle verte',
  'Salle orange',
  'Terrain extérieur',
  'Club house',
];

const GENERIC_DEFAULT_COURSE_LIEU = 'Courts du Clos des Moines, Muzillac';

export const CourseGroupFormModal: React.FC<CourseGroupFormModalProps> = ({
  isOpen,
  initialCourse,
  presetGroupeNom,
  clubTeachers,
  existingTeacherNames,
  suggestedGroupNames,
  onClose,
  onSave,
  onDelete,
  onOpenScriptModal,
}) => {
  const [groupeNom, setGroupeNom] = useState('');
  const [jour, setJour] = useState<JourSemaineCours>('Mercredi');
  const [heureDebut, setHeureDebut] = useState('17:30');
  const [heureFin, setHeureFin] = useState('18:30');
  const [showExactLocation, setShowExactLocation] = useState(false);
  const [lieu, setLieu] = useState('');
  const [selectedTeachers, setSelectedTeachers] = useState<string[]>([]);
  const [customTeacherInput, setCustomTeacherInput] = useState('');
  const [description, setDescription] = useState('');
  const [actif, setActif] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scriptNeeded, setScriptNeeded] = useState(false);

  const availableTeachers = useMemo(() => {
    const map = new Map<string, { name: string; diplome?: string }>();
    clubTeachers.forEach((t) => {
      const n = (t.nomPrenom || '').trim();
      if (n) map.set(n.toLowerCase(), { name: n, diplome: t.diplome });
    });
    existingTeacherNames.forEach((n) => {
      const clean = n.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), { name: clean });
      }
    });
    selectedTeachers.forEach((n) => {
      const clean = n.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), { name: clean });
      }
    });
    return Array.from(map.values());
  }, [clubTeachers, existingTeacherNames, selectedTeachers]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setScriptNeeded(false);
    setConfirmDelete(false);
    setCustomTeacherInput('');

    if (initialCourse) {
      const existingLieu = (initialCourse.lieu || '').trim();
      const hasCustomExactLieu = Boolean(existingLieu && existingLieu !== GENERIC_DEFAULT_COURSE_LIEU);
      setGroupeNom(initialCourse.groupeNom || '');
      setJour(initialCourse.jour || 'Mercredi');
      setHeureDebut(initialCourse.heureDebut || '17:30');
      setHeureFin(initialCourse.heureFin || '18:30');
      setShowExactLocation(hasCustomExactLieu);
      setLieu(hasCustomExactLieu ? existingLieu : '');
      setSelectedTeachers(initialCourse.enseignants || []);
      setDescription(initialCourse.description || '');
      setActif(initialCourse.actif !== false);
    } else {
      const initialName = presetGroupeNom || '';
      const detectedDay = initialName ? detectDayFromGroupeName(initialName) : null;
      setGroupeNom(initialName);
      setJour(detectedDay || 'Mercredi');
      setHeureDebut('17:30');
      setHeureFin('18:30');
      setShowExactLocation(false);
      setLieu('');
      setSelectedTeachers(
        clubTeachers.length === 1 && clubTeachers[0]?.nomPrenom
          ? [clubTeachers[0].nomPrenom]
          : []
      );
      setDescription('');
      setActif(true);
    }
  }, [isOpen, initialCourse, presetGroupeNom, clubTeachers]);

  const startHourOptions = useMemo(() => getQuarterHourOptions(heureDebut), [heureDebut]);
  const endHourOptions = useMemo(() => getQuarterHourOptions(heureFin, heureDebut), [heureFin, heureDebut]);

  const handleStartHourChange = (nextStart: string) => {
    setHeureDebut(nextStart);
    if (!heureFin || heureFin <= nextStart) {
      setHeureFin(addMinutesToTimeSlot(nextStart, 60));
    }
  };

  if (!isOpen) return null;

  const handleGroupeNameChange = (val: string) => {
    setGroupeNom(val);
    if (!initialCourse) {
      const detected = detectDayFromGroupeName(val);
      if (detected) setJour(detected);
    }
  };

  const toggleTeacher = (teacherName: string) => {
    setSelectedTeachers((prev) => {
      const exists = prev.some((t) => t.toLowerCase() === teacherName.toLowerCase());
      if (exists) {
        return prev.filter((t) => t.toLowerCase() !== teacherName.toLowerCase());
      }
      return [...prev, teacherName];
    });
  };

  const handleAddCustomTeacher = () => {
    const clean = customTeacherInput.trim();
    if (!clean) return;
    if (!selectedTeachers.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setSelectedTeachers((prev) => [...prev, clean]);
    }
    setCustomTeacherInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setScriptNeeded(false);

    if (!groupeNom.trim()) {
      setErrorMsg('Le nom du groupe de cours est obligatoire.');
      return;
    }
    if (!heureDebut.trim() || !heureFin.trim()) {
      setErrorMsg("Les heures de début et de fin du cours sont obligatoires.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await onSave({
        id: initialCourse?.id,
        groupeNom: groupeNom.trim(),
        jour,
        heureDebut: heureDebut.trim(),
        heureFin: heureFin.trim(),
        lieu: showExactLocation && lieu.trim() ? lieu.trim() : undefined,
        enseignants: selectedTeachers,
        horsVacancesScolaires: initialCourse ? initialCourse.horsVacancesScolaires : true,
        dateDebutSaison: initialCourse?.dateDebutSaison,
        dateFinSaison: initialCourse?.dateFinSaison,
        description: description.trim() || undefined,
        actif,
      });

      if (!res.success) {
        setErrorMsg(res.error || "Erreur lors de l'enregistrement.");
        setScriptNeeded(Boolean(res.scriptUpdateNeeded));
      } else {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialCourse?.id || !onDelete) return;
    setIsDeleting(true);
    setErrorMsg(null);
    try {
      const res = await onDelete(initialCourse.id);
      if (!res.success) {
        setErrorMsg(res.error || 'Impossible de supprimer ce créneau.');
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
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/40 text-purple-300 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-heading font-black text-white text-base sm:text-lg">
                {initialCourse ? 'Modifier le cours' : 'Nouveau groupe de cours'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le formulaire"
            className="w-10 h-10 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Formulaire */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 text-xs">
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

          {/* Nom du groupe & Suggestions issues d'Adhérents */}
          <div className="space-y-2">
            <label className="block text-[11px] font-bold text-zinc-300">
              Nom du groupe de cours *
            </label>
            <input
              type="text"
              required
              list="tcm-group-suggestions"
              value={groupeNom}
              onChange={(e) => handleGroupeNameChange(e.target.value)}
              placeholder="Ex : Me1, Lu2..."
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs focus:border-purple-500 outline-none"
            />
            <datalist id="tcm-group-suggestions">
              {suggestedGroupNames.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>

            {!initialCourse && suggestedGroupNames.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                {suggestedGroupNames.slice(0, 12).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleGroupeNameChange(g)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      groupeNom === g
                        ? 'bg-purple-600 text-white border-purple-400'
                        : 'bg-[#0b0e14] hover:bg-zinc-800 text-zinc-300 border-zinc-800'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Jour & Horaires au quart d'heure */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">Jour *</label>
              <select
                value={jour}
                onChange={(e) => setJour(e.target.value as JourSemaineCours)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs focus:border-purple-500 outline-none cursor-pointer"
              >
                {JOURS_SEMAINE.map((j) => (
                  <option key={j} value={j}>
                    {j}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                Début *
              </label>
              <select
                required
                value={heureDebut}
                onChange={(e) => handleStartHourChange(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs font-mono tabular-nums focus:border-purple-500 outline-none cursor-pointer"
              >
                {startHourOptions.map((slot) => (
                  <option key={`start-${slot}`} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                Fin *
              </label>
              <select
                required
                value={heureFin}
                onChange={(e) => setHeureFin(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs font-mono tabular-nums focus:border-purple-500 outline-none cursor-pointer"
              >
                {endHourOptions.map((slot) => (
                  <option key={`end-${slot}`} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Enseignant(s) animateur(s) */}
          <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-bold text-zinc-200 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-purple-400" />
                <span>Enseignant(s)</span>
              </span>
              {selectedTeachers.length > 0 && (
                <span className="text-[11px] text-purple-300 font-semibold tabular-nums">
                  {selectedTeachers.length} sélectionné{selectedTeachers.length > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {availableTeachers.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {availableTeachers.map((t) => {
                  const isChecked = selectedTeachers.some(
                    (s) => s.toLowerCase() === t.name.toLowerCase()
                  );
                  return (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => toggleTeacher(t.name)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                        isChecked
                          ? 'bg-purple-500/20 border-purple-400 text-white'
                          : 'bg-[#141820] border-zinc-800 hover:border-zinc-700 text-zinc-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-bold block truncate">{t.name}</span>
                        {t.diplome && (
                          <span className="text-[10px] text-zinc-400 block truncate">
                            {t.diplome}
                          </span>
                        )}
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          isChecked
                            ? 'bg-purple-500 border-purple-400 text-white'
                            : 'bg-black/40 border-zinc-600 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customTeacherInput}
                onChange={(e) => setCustomTeacherInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomTeacher();
                  }
                }}
                placeholder="Ajouter un enseignant par nom..."
                className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#141820] border border-zinc-800 text-white text-xs focus:border-purple-500 outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomTeacher}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </button>
            </div>
          </div>

          {/* Précision optionnelle */}
          <div>
            <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
              Précision <span className="text-zinc-500 font-normal">(opt.)</span>
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optionnel"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0b0e14] border border-zinc-700 text-white text-base sm:text-xs focus:border-purple-500 outline-none"
            />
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
                className="w-4 h-4 accent-purple-500 rounded cursor-pointer"
              />
              <span className="text-zinc-200 font-semibold flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-sky-400" />
                <span>Préciser l&apos;endroit exact</span>
              </span>
            </label>

            {showExactLocation && (
              <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {EXACT_LOCATION_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setLieu(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        lieu === preset
                          ? 'bg-purple-600/30 border-purple-500 text-purple-200'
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
                  placeholder="Ex : Salle verte, Salle orange, Terrain extérieur..."
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-base sm:text-xs focus:border-purple-500 outline-none"
                />
              </div>
            )}
          </div>

          {/* Visibilité */}
          <label className="min-h-[44px] flex items-center gap-3 px-3.5 py-2 rounded-2xl bg-[#0b0e14] border border-zinc-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={actif}
              onChange={(e) => setActif(e.target.checked)}
              className="w-4 h-4 accent-purple-500 rounded cursor-pointer"
            />
            <span className="text-zinc-200 font-semibold">
              Visible dans le calendrier
            </span>
          </label>

          {/* Actions */}
          <div className="pt-3 border-t border-[#252b37] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            {initialCourse && onDelete ? (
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

            <div className="flex items-center gap-2.5 justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-purple-500 hover:brightness-110 text-white font-black flex items-center justify-center gap-2 shadow-lg shadow-purple-950/50 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>{initialCourse ? 'Enregistrer' : 'Ajouter au calendrier'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
