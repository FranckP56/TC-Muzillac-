import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellOff,
  X,
  Send,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Smartphone,
  Users,
  Sparkles,
  Lock,
  Unlock,
  Filter,
  UserCheck,
} from 'lucide-react';
import {
  Adherent,
  AdherentSession,
  CourseGroupSchedule,
  Rencontre,
  UserRole,
} from '../types/tennis';
import { StaffPushTier, SendStaffPushPayload, SendStaffPushResult, safeParsePushJsonResponse } from '../hooks/usePushNotifications';
import {
  PUSH_TOPIC_OPTIONS,
  getUniqueTeamsFromRencontres,
  resolveLicencesForCourseGroup,
  resolveLicencesForMatch,
  resolveLicencesForTeam,
} from '../utils/pushTargeting';

export interface PushInitialPresetTarget {
  openTab?: 'appareil' | 'envoyer' | 'vapid';
  targetMode?: 'role' | 'team' | 'course' | 'match' | 'licences';
  targetKey?: string;
  title?: string;
  body?: string;
  url?: string;
  targetTopic?: string;
  targetLicences?: string[];
  targetLabel?: string;
}

interface PushNotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: UserRole;
  licence?: string;
  nomPrenom?: string;
  adherentSession?: AdherentSession | null;
  adherents?: Adherent[];
  rencontres?: Rencontre[];
  courseGroups?: CourseGroupSchedule[];
  initialPreset?: PushInitialPresetTarget | null;
  // État hook push
  isSupported: boolean;
  isIOSNeedsInstall: boolean;
  isInsideIframe?: boolean;
  apiReachable?: boolean;
  permission: NotificationPermission;
  isSubscribed: boolean;
  serverConfigured: boolean;
  hasAdminSecret: boolean;
  topics: string[];
  isBusy: boolean;
  error: string | null;
  onClearError: () => void;
  onSubscribe: (topics?: string[]) => Promise<boolean>;
  onUnsubscribe: () => Promise<boolean>;
  onUpdateTopics: (topics: string[]) => Promise<boolean>;
  onRefreshStatus: () => Promise<void>;
  // Auth & envoi staff (en mémoire React uniquement)
  staffPushToken: string | null;
  staffPushTier: StaffPushTier | null;
  staffCaptainTeams?: string[];
  staffAuthNom?: string | null;
  staffPushError: string | null;
  isAuthenticatingStaff: boolean;
  onAuthenticateWithSecret: (secret: string) => Promise<{ ok: boolean; tier?: StaffPushTier; error?: string }>;
  onAuthenticateFromSession: (
    session: AdherentSession,
    requestedRole?: UserRole
  ) => Promise<{ ok: boolean; tier?: StaffPushTier; error?: string; scriptUpdateNeeded?: boolean }>;
  onClearStaffAuth: () => void;
  onSendStaffPush: (payload: SendStaffPushPayload) => Promise<SendStaffPushResult>;
  onIssueDelegatedPass: (
    targetRole: 'bureau' | 'prof' | 'capitaine',
    label?: string,
    expiresInDays?: number,
    overrideAdminSecret?: string
  ) => Promise<{
    success: boolean;
    passToken?: string;
    tier?: StaffPushTier;
    expiresAt?: number;
    error?: string;
  }>;
  // Service Worker / Mises à jour
  needRefresh: boolean;
  isCheckingUpdate: boolean;
  onCheckUpdate: () => Promise<boolean>;
  onApplyUpdate: () => Promise<void>;
  onOpenScriptModal?: () => void;
}

const TIER_LABELS: Record<StaffPushTier, string> = {
  admin: 'Administrateur',
  bureau: 'Membre du Bureau',
  prof: 'Enseignant / Prof',
  capitaine: 'Capitaine',
};

function getSeasonEndInfo(now: Date = new Date()): { date: Date; label: string; days: number } {
  const endYear = now.getMonth() >= 8 ? now.getFullYear() + 1 : now.getFullYear();
  const endDate = new Date(endYear, 7, 31, 23, 59, 59, 999);
  const diffDays = Math.max(1, Math.min(365, Math.ceil((endDate.getTime() - now.getTime()) / 86400_000)));
  return {
    date: endDate,
    label: `Fin de saison (31 août ${endYear})`,
    days: diffDays,
  };
}

export const PushNotificationsModal: React.FC<PushNotificationsModalProps> = ({
  isOpen,
  onClose,
  userRole,
  licence,
  nomPrenom,
  adherentSession,
  adherents = [],
  rencontres = [],
  courseGroups = [],
  initialPreset,
  isSupported,
  isIOSNeedsInstall,
  isInsideIframe = false,
  apiReachable = true,
  permission,
  isSubscribed,
  serverConfigured,
  hasAdminSecret,
  topics,
  isBusy,
  error,
  onClearError,
  onSubscribe,
  onUnsubscribe,
  onUpdateTopics,
  onRefreshStatus,
  staffPushToken,
  staffPushTier,
  staffCaptainTeams = [],
  staffAuthNom,
  staffPushError,
  isAuthenticatingStaff,
  onAuthenticateWithSecret,
  onAuthenticateFromSession,
  onClearStaffAuth,
  onSendStaffPush,
  onIssueDelegatedPass,
  needRefresh,
  isCheckingUpdate,
  onCheckUpdate,
  onApplyUpdate,
  onOpenScriptModal,
}) => {
  const canSend =
    userRole === 'admin' ||
    userRole === 'bureau' ||
    userRole === 'prof' ||
    userRole === 'capitaine';
  const isAdmin = userRole === 'admin';
  const effectiveTier: StaffPushTier | null =
    staffPushTier || (userRole !== 'adherent' ? (userRole as StaffPushTier) : null);
  const isCaptainRestricted = effectiveTier === 'capitaine';

  const [activeSubTab, setActiveSubTab] = useState<'appareil' | 'envoyer' | 'vapid'>('appareil');

  // Préférences de l'appareil
  const [topicSavedNotice, setTopicSavedNotice] = useState(false);

  // Saisie temporaire du secret/pass (vidée dès validation, jamais persistée)
  const [secretInput, setSecretInput] = useState<string>('');
  const [subscriberStats, setSubscriberStats] = useState<{
    totalSubscribers: number;
    byRole: Record<string, number>;
  } | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // Ciblage & formulaire d'envoi Push
  const [targetMode, setTargetMode] = useState<'role' | 'team' | 'course' | 'match' | 'licences'>(
    isCaptainRestricted ? 'team' : 'role'
  );
  const [selectedTeam, setSelectedTeam] = useState<string>('');
  const [selectedCourseGroup, setSelectedCourseGroup] = useState<string>('');
  const [selectedMatchId, setSelectedMatchId] = useState<string>('');
  const [targetTopic, setTargetTopic] = useState<string>('tous');
  const [title, setTitle] = useState('TCM 2027 · Info Club');
  const [body, setBody] = useState('');
  const [targetUrl, setTargetUrl] = useState('/?tab=rencontres');
  const [targetRole, setTargetRole] = useState('all');
  const [targetLicencesText, setTargetLicencesText] = useState('');
  const [presetCustomLabel, setPresetCustomLabel] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Génération VAPID & Pass délégués
  const [generatedKeys, setGeneratedKeys] = useState<{
    publicKey: string;
    privateKey: string;
    suggestedAdminSecret: string;
    subject: string;
  } | null>(null);
  const [isGeneratingKeys, setIsGeneratingKeys] = useState(false);
  const seasonEndInfo = useMemo(() => getSeasonEndInfo(), []);
  const [passTargetRole, setPassTargetRole] = useState<'bureau' | 'prof' | 'capitaine'>('prof');
  const [passLabel, setPassLabel] = useState('');
  const [passDays, setPassDays] = useState<number>(() => getSeasonEndInfo().days);
  const [passAdminSecretFallback, setPassAdminSecretFallback] = useState('');
  const [issuedPass, setIssuedPass] = useState<{
    passToken: string;
    tier: StaffPushTier;
    expiresAt: number;
  } | null>(null);
  const [isIssuingPass, setIsIssuingPass] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [updateCheckMsg, setUpdateCheckMsg] = useState<string | null>(null);

  const teamOptions = useMemo(() => getUniqueTeamsFromRencontres(rencontres), [rencontres]);
  const courseOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of courseGroups) {
      if (c.actif === false) continue;
      const g = c.groupeNom.trim();
      if (g && !seen.has(g)) {
        seen.add(g);
        list.push(g);
      }
    }
    return list.sort((a, b) => a.localeCompare(b, 'fr'));
  }, [courseGroups]);

  const matchOptions = useMemo(() => {
    return rencontres.slice(0, 60);
  }, [rencontres]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (activeSubTab === 'envoyer' && !canSend) setActiveSubTab('appareil');
    if (activeSubTab === 'vapid' && !isAdmin) setActiveSubTab('appareil');
  }, [activeSubTab, canSend, isAdmin]);

  // Appliquer un éventuel pré-remplissage (ex: bouton "Notifier" depuis un cours ou évènement)
  useEffect(() => {
    if (!isOpen || !initialPreset) return;
    if (initialPreset.openTab) {
      if (initialPreset.openTab === 'envoyer' && canSend) {
        setActiveSubTab('envoyer');
      } else if (initialPreset.openTab === 'vapid' && isAdmin) {
        setActiveSubTab('vapid');
      } else if (initialPreset.openTab === 'appareil') {
        setActiveSubTab('appareil');
      }
    }
    if (initialPreset.targetMode) {
      setTargetMode(
        isCaptainRestricted && (initialPreset.targetMode === 'role' || initialPreset.targetMode === 'course')
          ? 'team'
          : initialPreset.targetMode
      );
    }
    if (initialPreset.targetMode === 'course' && initialPreset.targetKey) {
      setSelectedCourseGroup(initialPreset.targetKey);
    }
    if (initialPreset.targetMode === 'team' && initialPreset.targetKey) {
      setSelectedTeam(initialPreset.targetKey);
    }
    if (initialPreset.targetMode === 'match' && initialPreset.targetKey) {
      setSelectedMatchId(initialPreset.targetKey);
    }
    if (initialPreset.targetLicences && initialPreset.targetLicences.length > 0) {
      setTargetLicencesText(initialPreset.targetLicences.join(', '));
    }
    if (initialPreset.title !== undefined) setTitle(initialPreset.title);
    if (initialPreset.body !== undefined) setBody(initialPreset.body);
    if (initialPreset.url !== undefined) setTargetUrl(initialPreset.url);
    if (initialPreset.targetTopic !== undefined) setTargetTopic(initialPreset.targetTopic);
    setPresetCustomLabel(initialPreset.targetLabel || null);
    setSendFeedback(null);
  }, [isOpen, initialPreset, canSend, isAdmin, isCaptainRestricted]);

  // Garantir un mode autorisé pour le capitaine
  useEffect(() => {
    if (isCaptainRestricted && (targetMode === 'role' || targetMode === 'course')) {
      setTargetMode('team');
    }
  }, [isCaptainRestricted, targetMode]);

  // Initialiser les sélections par défaut quand les listes chargent
  useEffect(() => {
    if (!selectedTeam && teamOptions.length > 0) {
      setSelectedTeam(teamOptions[0]);
    }
  }, [selectedTeam, teamOptions]);

  useEffect(() => {
    if (!selectedCourseGroup && courseOptions.length > 0) {
      setSelectedCourseGroup(courseOptions[0]);
    }
  }, [selectedCourseGroup, courseOptions]);

  useEffect(() => {
    if (!selectedMatchId && matchOptions.length > 0) {
      setSelectedMatchId(matchOptions[0].id);
    }
  }, [selectedMatchId, matchOptions]);

  // Calcul des licences ciblées selon le mode sélectionné
  const resolvedTargetLicences = useMemo(() => {
    if (targetMode === 'team') {
      return selectedTeam ? resolveLicencesForTeam(selectedTeam, rencontres, adherents) : [];
    }
    if (targetMode === 'course') {
      return selectedCourseGroup
        ? resolveLicencesForCourseGroup(selectedCourseGroup, adherents)
        : [];
    }
    if (targetMode === 'match') {
      const m = rencontres.find((r) => r.id === selectedMatchId);
      return m ? resolveLicencesForMatch(m, adherents) : [];
    }
    if (targetMode === 'licences') {
      return targetLicencesText
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return [];
  }, [
    targetMode,
    selectedTeam,
    selectedCourseGroup,
    selectedMatchId,
    targetLicencesText,
    rencontres,
    adherents,
  ]);

  if (!isOpen) return null;

  const isAllTopicsSelected = topics.includes('tous') || topics.length === 0;

  const handleToggleAllTopics = async () => {
    const ok = await onUpdateTopics(['tous']);
    if (ok && isSubscribed) {
      setTopicSavedNotice(true);
      setTimeout(() => setTopicSavedNotice(false), 2000);
    }
  };

  const handleToggleSingleTopic = async (topicId: string) => {
    const base = isAllTopicsSelected
      ? PUSH_TOPIC_OPTIONS.map((o) => o.id)
      : [...topics];
    const exists = base.includes(topicId);
    const next = exists ? base.filter((t) => t !== topicId) : [...base, topicId];
    const finalTopics =
      next.length === 0 || next.length === PUSH_TOPIC_OPTIONS.length ? ['tous'] : next;
    const ok = await onUpdateTopics(finalTopics);
    if (ok && isSubscribed) {
      setTopicSavedNotice(true);
      setTimeout(() => setTopicSavedNotice(false), 2000);
    }
  };

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleUnlockWithSecret = async () => {
    setSendFeedback(null);
    const res = await onAuthenticateWithSecret(secretInput);
    if (res.ok) {
      setSecretInput('');
      setSendFeedback({
        type: 'success',
        message: `Authentifié en tant que ${TIER_LABELS[res.tier || 'bureau']}. Vous pouvez maintenant envoyer vos notifications sans ressaisir la clé.`,
      });
    } else if (res.error) {
      setSendFeedback({ type: 'error', message: res.error });
    }
  };

  const handleUnlockWithMonEspace = async () => {
    if (!adherentSession) return;
    setSendFeedback(null);
    const res = await onAuthenticateFromSession(adherentSession, userRole);
    if (res.ok) {
      setSendFeedback({
        type: 'success',
        message: `Accès débloqué via Mon Espace (${TIER_LABELS[res.tier || 'bureau']}).`,
      });
    } else if (res.error) {
      setSendFeedback({ type: 'error', message: res.error });
    }
  };

  const handleLoadStats = async () => {
    const cred = (staffPushToken || secretInput || '').trim();
    if (!cred) {
      setSendFeedback({
        type: 'error',
        message: 'Débloquez d’abord l’envoi (via Mon Espace ou clé/pass Push) pour consulter les abonnés.',
      });
      return;
    }
    setStatsLoading(true);
    setSendFeedback(null);
    try {
      const headers: Record<string, string> = {};
      if (cred.startsWith('v1.')) {
        headers.Authorization = `Bearer ${cred}`;
      } else {
        headers['X-Push-Secret'] = cred;
      }
      const res = await fetch('/api/push-send', {
        method: 'GET',
        headers,
        cache: 'no-store',
      });
      const data = await safeParsePushJsonResponse(res);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Impossible de lire les abonnés.');
      }
      setSubscriberStats({
        totalSubscribers: Number(data.totalSubscribers) || 0,
        byRole: data.byRole || {},
      });
    } catch (err: any) {
      setSendFeedback({
        type: 'error',
        message: err?.message || 'Erreur lors de la lecture des abonnés.',
      });
    } finally {
      setStatsLoading(false);
    }
  };

  const handleSendPush = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendFeedback(null);

    const cred = (staffPushToken || secretInput || '').trim();
    if (!cred) {
      setSendFeedback({
        type: 'error',
        message:
          'Débloquez d’abord l’envoi (via Mon Espace Adhérent ou votre clé / Pass Push).',
      });
      return;
    }
    if (!title.trim() || !body.trim()) {
      setSendFeedback({
        type: 'error',
        message: 'Titre et message sont obligatoires.',
      });
      return;
    }

    if (targetMode !== 'role' && resolvedTargetLicences.length === 0) {
      setSendFeedback({
        type: 'error',
        message:
          targetMode === 'match'
            ? "Aucun joueur avec licence n'est encore enregistré sur cette rencontre."
            : 'Aucun licencié trouvé pour cette sélection.',
      });
      return;
    }

    setIsSending(true);
    try {
      const res = await onSendStaffPush({
        title: title.trim(),
        body: body.trim(),
        url: targetUrl,
        targetRole: targetMode === 'role' ? targetRole : 'all',
        targetLicences:
          targetMode !== 'role' && resolvedTargetLicences.length > 0
            ? resolvedTargetLicences
            : undefined,
        targetTopics:
          targetTopic && targetTopic !== 'tous' ? [targetTopic] : undefined,
        bypassTopicFilter: targetTopic === 'tous',
        overrideCredential: !staffPushToken && secretInput.trim() ? secretInput.trim() : undefined,
      });

      if (!res.success) {
        throw new Error(res.error || "Échec de l'envoi.");
      }

      if (!staffPushToken && secretInput.trim()) {
        // Échanger automatiquement pour passer en jeton Bearer en mémoire
        await onAuthenticateWithSecret(secretInput.trim());
        setSecretInput('');
      }

      setSendFeedback({
        type: 'success',
        message: `Envoyé à ${res.sent ?? 0}/${res.targeted ?? 0} appareil(s) (${
          res.totalSubscribers ?? 0
        } actif(s) dans Google Sheet${
          (res.expiredCleaned ?? 0) > 0
            ? `, ${res.expiredCleaned} expiré(s) nettoyé(s)`
            : ''
        }).`,
      });
      setBody('');
    } catch (err: any) {
      setSendFeedback({
        type: 'error',
        message: err?.message || "Erreur lors de l'envoi.",
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleGenerateVapid = async () => {
    setIsGeneratingKeys(true);
    setSendFeedback(null);
    try {
      const headers: Record<string, string> = {};
      const cred = (staffPushToken || passAdminSecretFallback || secretInput || '').trim();
      if (cred) {
        if (cred.startsWith('v1.')) headers.Authorization = `Bearer ${cred}`;
        else headers['X-Push-Secret'] = cred;
      }
      const res = await fetch('/api/push-vapid-generate', {
        method: 'POST',
        headers,
      });
      const data = await safeParsePushJsonResponse(res);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Impossible de générer les clés VAPID.');
      }
      setGeneratedKeys({
        publicKey: data.publicKey,
        privateKey: data.privateKey,
        suggestedAdminSecret: data.suggestedAdminSecret,
        subject: data.subject || 'mailto:tennisclubmuzillac@gmail.com',
      });
    } catch (err: any) {
      setPassError(err?.message || 'Erreur de génération VAPID.');
    } finally {
      setIsGeneratingKeys(false);
    }
  };

  const handleGenerateDelegatedPass = async () => {
    setPassError(null);
    setIssuedPass(null);
    setIsIssuingPass(true);
    try {
      const override =
        staffPushTier === 'admin' && staffPushToken
          ? undefined
          : passAdminSecretFallback.trim() || undefined;
      const res = await onIssueDelegatedPass(passTargetRole, passLabel.trim() || undefined, passDays, override);
      if (!res.success || !res.passToken || !res.tier || !res.expiresAt) {
        throw new Error(res.error || 'Impossible de générer le Pass Push.');
      }
      setIssuedPass({
        passToken: res.passToken,
        tier: res.tier,
        expiresAt: res.expiresAt,
      });
      if (passAdminSecretFallback.trim() && !staffPushToken) {
        await onAuthenticateWithSecret(passAdminSecretFallback.trim());
        setPassAdminSecretFallback('');
      }
    } catch (err: any) {
      setPassError(err?.message || 'Erreur lors de la création du Pass Push.');
    } finally {
      setIsIssuingPass(false);
    }
  };

  const handleManualUpdateCheck = async () => {
    setUpdateCheckMsg(null);
    const hasWaiting = await onCheckUpdate();
    if (!hasWaiting && !needRefresh) {
      setUpdateCheckMsg("L'application est déjà à jour.");
    }
  };

  const content = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notifications et mises à jour TCM"
      onClick={onClose}
      className="fixed inset-0 z-[99995] bg-black/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4 overflow-hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#141820] border border-[#2b3342] rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90dvh]"
      >
        {/* Header */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-[#252b37] bg-[#191e28] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#BF360C] to-[#E65100] text-white flex items-center justify-center shadow-lg shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-heading font-black text-white text-base sm:text-lg truncate">
                Notifications &amp; Mises à jour
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Alertes Web Push personnalisées par profil, thème &amp; groupe
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-9 h-9 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sous-onglets */}
        <div className="shrink-0 px-4 pt-3 pb-2 border-b border-[#252b37] bg-[#11141a] flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveSubTab('appareil')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
              activeSubTab === 'appareil'
                ? 'bg-[#E65100] text-white'
                : 'bg-[#191e28] text-zinc-400 hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Cet appareil</span>
          </button>

          {canSend && (
            <button
              type="button"
              onClick={() => setActiveSubTab('envoyer')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                activeSubTab === 'envoyer'
                  ? 'bg-[#E65100] text-white'
                  : 'bg-[#191e28] text-zinc-400 hover:text-white'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Envoyer un push</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveSubTab('vapid')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                activeSubTab === 'vapid'
                  ? 'bg-[#E65100] text-white'
                  : 'bg-[#191e28] text-zinc-400 hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Clés VAPID &amp; Pass</span>
            </button>
          )}
        </div>

        {/* Corps scrollable */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-2xl bg-rose-950/40 border border-rose-500/50 text-rose-200 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={onClearError}
                className="text-rose-300 hover:text-white font-bold px-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {activeSubTab === 'appareil' && (
            <div className="space-y-4">
              {/* Carte état abonnement Push */}
              <div className="p-4 rounded-2xl bg-[#0e1219] border border-[#252b37] space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-heading font-black text-white text-sm">
                        Notifications sur cet appareil
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                          isSubscribed
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : permission === 'denied'
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                        }`}
                      >
                        {isSubscribed
                          ? 'Activées'
                          : permission === 'denied'
                            ? 'Bloquées'
                            : 'Désactivées'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Recevez les alertes du club (convocations personnalisées, changements de cours, animations).
                      {licence ? (
                        <>
                          {' '}
                          Appareil lié à la licence <strong className="text-orange-300">{licence}</strong>
                          {nomPrenom ? ` (${nomPrenom})` : ''}.
                        </>
                      ) : (
                        " Connectez-vous dans « Mon Espace Adhérent » pour lier cet appareil à votre fiche et recevoir vos notifications ciblées."
                      )}
                    </p>
                  </div>
                </div>

                {userRole !== 'adherent' && !licence && (
                  <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/35 text-amber-200 text-[11px] leading-relaxed">
                    <strong>Conseil ({userRole}) :</strong> connectez-vous une fois dans{' '}
                    <strong>Mon Espace Adhérent</strong> pour associer votre licence à cet appareil et recevoir directement les absences élèves / empêchements joueurs ainsi que débloquer l&apos;envoi Push automatiquement.
                  </div>
                )}

                {isInsideIframe && (
                  <div className="p-3 rounded-xl bg-sky-950/35 border border-sky-500/40 text-sky-200 text-[11px] leading-relaxed flex items-center justify-between gap-2 flex-wrap">
                    <span>
                      <strong>Aperçu intégré détecté :</strong> les navigateurs bloquent l&apos;autorisation de notification dans un cadre intégré. Ouvrez l&apos;app dans un nouvel onglet pour tester l&apos;abonnement.
                    </span>
                    {typeof window !== 'undefined' && (
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold shrink-0"
                      >
                        Ouvrir dans un onglet
                      </a>
                    )}
                  </div>
                )}

                {isIOSNeedsInstall && (
                  <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 text-amber-200 text-[11px] leading-relaxed">
                    <strong>iPhone / iPad :</strong> Apple exige d&apos;abord d&apos;ajouter l&apos;application sur l&apos;écran d&apos;accueil (Safari → Partager → Sur l&apos;écran d&apos;accueil), puis d&apos;ouvrir l&apos;icône TCM 2027 pour activer les notifications.
                  </div>
                )}

                {!apiReachable ? (
                  <div className="p-3 rounded-xl bg-rose-950/35 border border-rose-500/40 text-rose-200 text-[11px] flex items-center justify-between gap-2">
                    <span>
                      Routes serveur <code>/api/push-*</code> indisponibles sur cette URL (actualisez la page ou vérifiez votre déploiement Vercel).
                    </span>
                    <button
                      type="button"
                      onClick={onRefreshStatus}
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-bold shrink-0 cursor-pointer"
                    >
                      Revérifier
                    </button>
                  </div>
                ) : !serverConfigured ? (
                  <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] flex items-center justify-between gap-2">
                    <span>
                      Serveur Push en attente de configuration VAPID (<code>VAPID_PUBLIC_KEY</code>, <code>VAPID_PRIVATE_KEY</code> sur Vercel ou dans les Secrets de l&apos;environnement).
                    </span>
                    <button
                      type="button"
                      onClick={onRefreshStatus}
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-bold shrink-0 cursor-pointer"
                    >
                      Vérifier
                    </button>
                  </div>
                ) : null}

                {/* Préférences par thème */}
                <div className="pt-2 border-t border-[#1e2430] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-zinc-300 flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5 text-orange-400" />
                      <span>Mes préférences d&apos;alertes</span>
                    </span>
                    {topicSavedNotice && (
                      <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Synchronisé
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleToggleAllTopics}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer sm:col-span-2 ${
                        isAllTopicsSelected
                          ? 'bg-[#E65100]/15 border-[#E65100]/60 text-white'
                          : 'bg-[#141820] border-[#252b37] text-zinc-400 hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs">Tout recevoir (recommandé)</span>
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                            isAllTopicsSelected
                              ? 'bg-[#E65100] text-white'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {isAllTopicsSelected ? 'Actif' : 'Personnalisé'}
                        </span>
                      </div>
                    </button>

                    {PUSH_TOPIC_OPTIONS.map((opt) => {
                      const active = isAllTopicsSelected || topics.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleSingleTopic(opt.id)}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'bg-emerald-500/10 border-emerald-500/40 text-zinc-100'
                              : 'bg-[#141820] border-[#252b37] text-zinc-500 hover:border-zinc-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[11px]">{opt.label}</span>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-black ${
                                active
                                  ? 'bg-emerald-500 text-zinc-950'
                                  : 'bg-zinc-800 text-zinc-600'
                              }`}
                            >
                              {active ? '✓' : ''}
                            </span>
                          </div>
                          <p className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                            {opt.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap pt-1">
                  {isSubscribed ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onUnsubscribe()}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 font-bold text-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                    >
                      <BellOff className="w-4 h-4" />
                      <span>{isBusy ? 'Traitement...' : 'Désactiver sur cet appareil'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy || !isSupported || !serverConfigured}
                      onClick={() => onSubscribe(topics)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#BF360C] to-[#E65100] hover:brightness-110 text-white font-black text-xs flex items-center gap-2 transition shadow cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Bell className="w-4 h-4" />
                      <span>{isBusy ? 'Activation...' : 'Activer les notifications'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Carte mises à jour Service Worker */}
              <div className="p-4 rounded-2xl bg-[#0e1219] border border-[#252b37] space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="font-heading font-black text-white text-sm flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-orange-400" />
                      <span>Mise à jour de l&apos;application (PWA)</span>
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      L&apos;application vérifie automatiquement les nouvelles versions à chaque ouverture.
                    </p>
                  </div>

                  {needRefresh ? (
                    <button
                      type="button"
                      onClick={() => onApplyUpdate()}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Installer la mise à jour</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isCheckingUpdate}
                      onClick={handleManualUpdateCheck}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                      <span>{isCheckingUpdate ? 'Vérification...' : 'Vérifier les mises à jour'}</span>
                    </button>
                  )}
                </div>

                {updateCheckMsg && (
                  <p className="text-[11px] text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{updateCheckMsg}</span>
                  </p>
                )}
              </div>
            </div>
          )}

          {activeSubTab === 'envoyer' && canSend && (
            <form onSubmit={handleSendPush} className="space-y-3.5">
              {(!apiReachable || !serverConfigured) && (
                <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 text-amber-200 text-[11px] leading-relaxed space-y-1">
                  <p className="font-bold">
                    {!apiReachable
                      ? 'API Push non joignable sur cette URL :'
                      : 'Envoi désactivé tant que les clés VAPID ne sont pas configurées :'}
                  </p>
                  <p>
                    Configurez <code>VAPID_PUBLIC_KEY</code>, <code>VAPID_PRIVATE_KEY</code>,{' '}
                    <code>VAPID_SUBJECT</code> et <code>PUSH_ADMIN_SECRET</code> sur Vercel puis rechargez.
                  </p>
                </div>
              )}

              {(sendFeedback || staffPushError) && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    sendFeedback?.type === 'success'
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  }`}
                >
                  {sendFeedback?.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <span>{sendFeedback?.message || staffPushError}</span>
                </div>
              )}

              {/* Bloc Authentification Push sans partage de PUSH_ADMIN_SECRET */}
              <div className="p-3.5 rounded-2xl bg-[#0e1219] border border-[#252b37] space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    {staffPushToken ? (
                      <Unlock className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Lock className="w-4 h-4 text-amber-400" />
                    )}
                    <span className="text-[11px] font-bold text-zinc-200">
                      {staffPushToken && staffPushTier
                        ? `Session Push active · ${TIER_LABELS[staffPushTier]}${
                            staffAuthNom ? ` (${staffAuthNom})` : ''
                          }`
                        : isAdmin
                          ? 'Débloquer avec la clé Administrateur (PUSH_ADMIN_SECRET)'
                          : 'Débloquer votre droit d’envoi (sans clé admin)'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {staffPushToken && (
                      <button
                        type="button"
                        onClick={handleLoadStats}
                        disabled={statsLoading}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Users className="w-3 h-3" />
                        <span>{statsLoading ? '...' : 'Abonnés'}</span>
                      </button>
                    )}
                    {staffPushToken && (
                      <button
                        type="button"
                        onClick={onClearStaffAuth}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-rose-900/40 text-zinc-300 hover:text-rose-200 text-[11px] font-bold cursor-pointer"
                      >
                        Verrouiller
                      </button>
                    )}
                  </div>
                </div>

                {!staffPushToken && (
                  <div className="space-y-2">
                    {adherentSession && !isAdmin && (
                      <button
                        type="button"
                        disabled={isAuthenticatingStaff}
                        onClick={handleUnlockWithMonEspace}
                        className="w-full py-2 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>
                          {isAuthenticatingStaff
                            ? 'Vérification Google Sheets...'
                            : `Débloquer automatiquement avec ma fiche Mon Espace (${adherentSession.verifiedLicence})`}
                        </span>
                      </button>
                    )}

                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={secretInput}
                        onChange={(e) => setSecretInput(e.target.value)}
                        placeholder={
                          isAdmin
                            ? 'Saisissez PUSH_ADMIN_SECRET (session en mémoire)'
                            : 'Collez un Pass Push délégué (fourni par l’Admin) ou clé de rôle'
                        }
                        className="flex-1 px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                      <button
                        type="button"
                        disabled={isAuthenticatingStaff || !secretInput.trim()}
                        onClick={handleUnlockWithSecret}
                        className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {isAuthenticatingStaff ? '...' : 'Débloquer'}
                      </button>
                    </div>

                    {!adherentSession && !isAdmin && (
                      <p className="text-[10px] text-zinc-400">
                        Astuce : connectez-vous dans <strong>Mon Espace Adhérent</strong> (si vous figurez dans Bureau/Profs ou comme Capitaine) pour débloquer l&apos;envoi sans aucun mot de passe supplémentaire.
                      </p>
                    )}
                  </div>
                )}

                {staffPushToken && staffCaptainTeams.length > 0 && isCaptainRestricted && (
                  <p className="text-[10px] text-sky-300">
                    Équipes capitaine détectées : {staffCaptainTeams.join(', ')}
                  </p>
                )}

                {subscriberStats && (
                  <p className="text-[11px] text-emerald-300">
                    <strong>{subscriberStats.totalSubscribers}</strong> appareil(s) actif(s) dans{' '}
                    <code>Push_Subscriptions</code>
                    {Object.keys(subscriberStats.byRole).length > 0 &&
                      ` (${Object.entries(subscriberStats.byRole)
                        .map(([r, n]) => `${r}: ${n}`)
                        .join(', ')})`}
                  </p>
                )}
              </div>

              {/* Sélecteur rapide de destinataires */}
              <div className="p-3.5 rounded-2xl bg-[#0e1219] border border-[#252b37] space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-zinc-300">
                    Qui notifier ?
                  </span>
                  {isCaptainRestricted && (
                    <span className="text-[10px] text-amber-300">
                      Profil Capitaine : ciblage joueurs d&apos;équipe / rencontre
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {!isCaptainRestricted && (
                    <button
                      type="button"
                      onClick={() => {
                        setTargetMode('role');
                        setPresetCustomLabel(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                        targetMode === 'role'
                          ? 'bg-[#E65100] text-white'
                          : 'bg-[#141820] border border-zinc-700 text-zinc-300 hover:text-white'
                      }`}
                    >
                      Club / Par rôle
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setTargetMode('team');
                      setPresetCustomLabel(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                      targetMode === 'team'
                        ? 'bg-[#E65100] text-white'
                        : 'bg-[#141820] border border-zinc-700 text-zinc-300 hover:text-white'
                    }`}
                  >
                    Par Équipe
                  </button>
                  {!isCaptainRestricted && (
                    <button
                      type="button"
                      onClick={() => {
                        setTargetMode('course');
                        setPresetCustomLabel(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                        targetMode === 'course'
                          ? 'bg-[#E65100] text-white'
                          : 'bg-[#141820] border border-zinc-700 text-zinc-300 hover:text-white'
                      }`}
                    >
                      Par Groupe de cours
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setTargetMode('match');
                      setPresetCustomLabel(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                      targetMode === 'match'
                        ? 'bg-[#E65100] text-white'
                        : 'bg-[#141820] border border-zinc-700 text-zinc-300 hover:text-white'
                    }`}
                  >
                    Par Rencontre
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetMode('licences');
                      setPresetCustomLabel(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                      targetMode === 'licences'
                        ? 'bg-[#E65100] text-white'
                        : 'bg-[#141820] border border-zinc-700 text-zinc-300 hover:text-white'
                    }`}
                  >
                    Licences précises
                  </button>
                </div>

                {targetMode === 'role' && !isCaptainRestricted && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-zinc-400 block mb-1">
                        Rôle ciblé
                      </label>
                      <select
                        value={targetRole}
                        onChange={(e) => setTargetRole(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
                      >
                        <option value="all">Tous les appareils abonnés</option>
                        <option value="adherent">Adhérents uniquement</option>
                        <option value="capitaine">Capitaines uniquement</option>
                        <option value="prof">Enseignants uniquement</option>
                        <option value="bureau">Bureau uniquement</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-zinc-400 block mb-1">
                        Catégorie d&apos;alerte (respecte les choix membres)
                      </label>
                      <select
                        value={targetTopic}
                        onChange={(e) => setTargetTopic(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
                      >
                        <option value="tous">Prioritaire (tous les abonnés ciblés)</option>
                        {PUSH_TOPIC_OPTIONS.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {targetMode === 'team' && (
                  <div className="space-y-1.5">
                    <select
                      value={selectedTeam}
                      onChange={(e) => setSelectedTeam(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
                    >
                      {teamOptions.length === 0 && <option value="">Aucune équipe chargée</option>}
                      {teamOptions.map((eq) => (
                        <option key={eq} value={eq}>
                          {eq}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-zinc-400">
                      Joueurs identifiés (compositions / dispos / capitaine) :{' '}
                      <strong className="text-emerald-300">{resolvedTargetLicences.length}</strong> licence(s)
                    </p>
                  </div>
                )}

                {targetMode === 'course' && !isCaptainRestricted && (
                  <div className="space-y-1.5">
                    <select
                      value={selectedCourseGroup}
                      onChange={(e) => setSelectedCourseGroup(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
                    >
                      {courseOptions.length === 0 && (
                        <option value="">Aucun groupe de cours trouvé</option>
                      )}
                      {courseOptions.map((cg) => (
                        <option key={cg} value={cg}>
                          {cg}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-zinc-400">
                      Élèves du groupe avec licence :{' '}
                      <strong className="text-emerald-300">{resolvedTargetLicences.length}</strong> licence(s)
                    </p>
                  </div>
                )}

                {targetMode === 'match' && (
                  <div className="space-y-1.5">
                    <select
                      value={selectedMatchId}
                      onChange={(e) => setSelectedMatchId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
                    >
                      {matchOptions.length === 0 && <option value="">Aucune rencontre</option>}
                      {matchOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.dateRencontre} · {m.numeroEquipe} vs{' '}
                          {m.clubAccueilNom.toLowerCase().includes('muzillac')
                            ? m.clubVisiteurNom
                            : m.clubAccueilNom}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-zinc-400">
                      Joueurs saisis/convoqués sur cette fiche :{' '}
                      <strong className="text-emerald-300">{resolvedTargetLicences.length}</strong> licence(s)
                    </p>
                  </div>
                )}

                {targetMode === 'licences' && (
                  <div className="space-y-1.5">
                    {presetCustomLabel && (
                      <p className="text-[10px] text-orange-300 font-bold">
                        Ciblage automatique : {presetCustomLabel} ({resolvedTargetLicences.length} licence(s))
                      </p>
                    )}
                    <input
                      type="text"
                      value={targetLicencesText}
                      onChange={(e) => setTargetLicencesText(e.target.value)}
                      placeholder="Ex: 1234567A, 7654321B"
                      className="w-full px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Titre de la notification *
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={120}
                    placeholder="Ex: Convocation Équipe 1 validée"
                    className="w-full px-3 py-2 rounded-xl bg-[#0e1219] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Page ouverte au clic
                  </label>
                  <select
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0e1219] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
                  >
                    <option value="/?tab=rencontres">Calendrier &amp; Rencontres</option>
                    <option value="/?tab=mon_espace">Mon Espace Adhérent</option>
                    <option value="/?tab=infos">Infos Club</option>
                    <option value="/?tab=troc">ProShop</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                  Message *
                </label>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={3}
                  maxLength={500}
                  placeholder="Ex: Rencontre dimanche à 14h00 au Clos des Moines. La composition est en ligne !"
                  className="w-full px-3 py-2 rounded-xl bg-[#0e1219] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSending || !serverConfigured}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#BF360C] to-[#E65100] hover:brightness-110 text-white font-black text-xs flex items-center justify-center gap-2 transition shadow cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{isSending ? 'Envoi via Vercel...' : 'Déclencher l’envoi Push'}</span>
              </button>
            </form>
          )}

          {activeSubTab === 'vapid' && isAdmin && (
            <div className="space-y-4">
              {/* Pass Push délégués */}
              <div className="p-4 rounded-2xl bg-[#0e1219] border border-[#252b37] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-orange-400" />
                    <span className="font-heading font-black text-white text-sm">
                      Générer un Pass Push délégué (Bureau / Prof / Capitaine)
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Créez un Pass signé limité à un rôle sans jamais partager votre clé{' '}
                  <code>PUSH_ADMIN_SECRET</code>. Note : les membres connectés à{' '}
                  <strong>Mon Espace</strong> reconnus dans <code>Bureau_Profs</code> ou{' '}
                  <code>Rencontres</code> débloquent l&apos;envoi automatiquement sans Pass.
                </p>

                {passError && (
                  <p className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-[11px]">
                    {passError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 block mb-1">
                      Rôle autorisé
                    </label>
                    <select
                      value={passTargetRole}
                      onChange={(e) => setPassTargetRole(e.target.value as 'bureau' | 'prof' | 'capitaine')}
                      className="w-full px-2.5 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs cursor-pointer"
                    >
                      <option value="prof">Enseignant / Prof</option>
                      <option value="bureau">Membre du Bureau</option>
                      <option value="capitaine">Capitaine</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 block mb-1">
                      Libellé (optionnel)
                    </label>
                    <input
                      type="text"
                      value={passLabel}
                      onChange={(e) => setPassLabel(e.target.value)}
                      placeholder="Ex: Équipe Profs"
                      className="w-full px-2.5 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 block mb-1">
                      Validité
                    </label>
                    <select
                      value={passDays}
                      onChange={(e) => setPassDays(Number(e.target.value))}
                      className="w-full px-2.5 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs cursor-pointer"
                    >
                      <option value={seasonEndInfo.days}>
                        {seasonEndInfo.label} ({seasonEndInfo.days} j)
                      </option>
                      <option value={30}>30 jours</option>
                      <option value={180}>6 mois (180 j)</option>
                      <option value={365}>1 an (365 j)</option>
                    </select>
                  </div>
                </div>

                {!(staffPushToken && staffPushTier === 'admin') && (
                  <input
                    type="password"
                    value={passAdminSecretFallback}
                    onChange={(e) => setPassAdminSecretFallback(e.target.value)}
                    placeholder="Saisissez PUSH_ADMIN_SECRET pour signer le Pass"
                    className="w-full px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                  />
                )}

                <button
                  type="button"
                  disabled={isIssuingPass}
                  onClick={handleGenerateDelegatedPass}
                  className="min-h-[38px] px-4 py-2 rounded-xl bg-[#E65100] hover:brightness-110 text-white font-black text-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{isIssuingPass ? 'Signature...' : 'Générer un Pass Push signé'}</span>
                </button>

                {issuedPass && (
                  <div className="p-3 rounded-xl bg-[#141820] border border-emerald-500/40 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-300">
                        Pass {TIER_LABELS[issuedPass.tier]} prêt (valable jusqu&apos;au{' '}
                        {new Date(issuedPass.expiresAt).toLocaleDateString('fr-FR')})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('delegatedPass', issuedPass.passToken)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        {copiedField === 'delegatedPass' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedField === 'delegatedPass' ? 'Copié' : 'Copier le Pass'}</span>
                      </button>
                    </div>
                    <code className="block text-[10px] text-zinc-300 font-mono break-all select-all">
                      {issuedPass.passToken}
                    </code>
                  </div>
                )}
              </div>

              {/* État VAPID & générateur */}
              <div className="p-4 rounded-2xl bg-[#0e1219] border border-[#252b37] space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span className="font-heading font-black text-white text-sm">
                      État serveur Vercel
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                        serverConfigured
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {serverConfigured ? 'VAPID configuré' : 'VAPID manquant'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                        hasAdminSecret
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {hasAdminSecret ? 'Secret configuré' : 'Secret manquant'}
                    </span>
                  </div>
                </div>

                <ol className="space-y-1.5 text-[11px] text-zinc-300 list-decimal list-inside leading-relaxed">
                  <li>
                    Générez ci-dessous votre paire de clés <strong>VAPID</strong> et votre{' '}
                    <code>PUSH_ADMIN_SECRET</code>.
                  </li>
                  <li>
                    Dans <strong>Vercel → Project Settings → Environment Variables</strong>, ajoutez{' '}
                    <code>VAPID_PUBLIC_KEY</code>, <code>VAPID_PRIVATE_KEY</code>,{' '}
                    <code>VAPID_SUBJECT</code> et <code>PUSH_ADMIN_SECRET</code>, puis redéployez.
                  </li>
                  <li>
                    Mettez à jour <code>Code.gs</code> dans Google Sheets (modules{' '}
                    <code>Push_Subscriptions</code> + vérification absence / profils).
                    {onOpenScriptModal && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenScriptModal();
                        }}
                        className="ml-1.5 text-orange-400 hover:text-orange-300 underline font-bold cursor-pointer"
                      >
                        Ouvrir Code.gs
                      </button>
                    )}
                  </li>
                </ol>

                <button
                  type="button"
                  disabled={isGeneratingKeys}
                  onClick={handleGenerateVapid}
                  className="min-h-[38px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>
                    {isGeneratingKeys
                      ? 'Génération...'
                      : 'Générer une paire de clés VAPID + Secret'}
                  </span>
                </button>
              </div>

              {generatedKeys && (
                <div className="p-4 rounded-2xl bg-[#0b0e14] border border-sky-500/40 space-y-2.5">
                  <p className="text-[11px] text-sky-300 font-bold">
                    Copiez ces variables dans Vercel (la clé privée n&apos;est jamais enregistrée dans le code) :
                  </p>

                  {[
                    { key: 'VAPID_PUBLIC_KEY', val: generatedKeys.publicKey },
                    { key: 'VAPID_PRIVATE_KEY', val: generatedKeys.privateKey },
                    { key: 'VAPID_SUBJECT', val: generatedKeys.subject },
                    { key: 'PUSH_ADMIN_SECRET', val: generatedKeys.suggestedAdminSecret },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="p-2.5 rounded-xl bg-[#141820] border border-zinc-800 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] font-black text-orange-400 block">
                          {item.key}
                        </span>
                        <code className="text-[11px] text-zinc-200 font-mono break-all">
                          {item.val}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(item.key, item.val)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedField === item.key ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedField === item.key ? 'Copié' : 'Copier'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
