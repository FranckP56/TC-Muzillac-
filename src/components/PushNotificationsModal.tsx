import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { UserRole } from '../types/tennis';

async function safeParseJsonResponse(res: Response): Promise<any> {
  const text = await res.text();
  const trimmed = text.trim();
  if (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<')
  ) {
    throw new Error(
      "Le serveur /api/push-* a renvoyé une page HTML au lieu de JSON (actualisez l'aperçu ou vérifiez le déploiement Vercel)."
    );
  }
  try {
    return trimmed ? JSON.parse(trimmed) : {};
  } catch {
    throw new Error(`Réponse serveur invalide (HTTP ${res.status}).`);
  }
}

interface PushNotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  userRole: UserRole;
  licence?: string;
  nomPrenom?: string;
  // État hook push
  isSupported: boolean;
  isIOSNeedsInstall: boolean;
  isInsideIframe?: boolean;
  apiReachable?: boolean;
  permission: NotificationPermission;
  isSubscribed: boolean;
  serverConfigured: boolean;
  hasAdminSecret: boolean;
  isBusy: boolean;
  error: string | null;
  onClearError: () => void;
  onSubscribe: (topics?: string[]) => Promise<boolean>;
  onUnsubscribe: () => Promise<boolean>;
  onRefreshStatus: () => Promise<void>;
  // Service Worker / Mises à jour
  needRefresh: boolean;
  isCheckingUpdate: boolean;
  onCheckUpdate: () => Promise<boolean>;
  onApplyUpdate: () => Promise<void>;
  onOpenScriptModal?: () => void;
}

export const PushNotificationsModal: React.FC<PushNotificationsModalProps> = ({
  isOpen,
  onClose,
  userRole,
  licence,
  nomPrenom,
  isSupported,
  isIOSNeedsInstall,
  isInsideIframe = false,
  apiReachable = true,
  permission,
  isSubscribed,
  serverConfigured,
  hasAdminSecret,
  isBusy,
  error,
  onClearError,
  onSubscribe,
  onUnsubscribe,
  onRefreshStatus,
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

  const [activeSubTab, setActiveSubTab] = useState<'appareil' | 'envoyer' | 'vapid'>('appareil');

  // Clé secrète en mémoire React uniquement (jamais stockée dans localStorage/sessionStorage)
  const [adminSecret, setAdminSecret] = useState<string>('');
  const [subscriberStats, setSubscriberStats] = useState<{
    totalSubscribers: number;
    byRole: Record<string, number>;
  } | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // Formulaire d'envoi Push
  const [title, setTitle] = useState('TCM 2027 · Info Club');
  const [body, setBody] = useState('');
  const [targetUrl, setTargetUrl] = useState('/?tab=rencontres');
  const [targetRole, setTargetRole] = useState('all');
  const [targetLicencesText, setTargetLicencesText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Génération VAPID
  const [generatedKeys, setGeneratedKeys] = useState<{
    publicKey: string;
    privateKey: string;
    suggestedAdminSecret: string;
    subject: string;
  } | null>(null);
  const [isGeneratingKeys, setIsGeneratingKeys] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [updateCheckMsg, setUpdateCheckMsg] = useState<string | null>(null);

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

  if (!isOpen) return null;

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleLoadStats = async () => {
    if (!adminSecret.trim()) {
      setSendFeedback({
        type: 'error',
        message: 'Saisissez la clé PUSH_ADMIN_SECRET pour consulter les abonnés.',
      });
      return;
    }
    setStatsLoading(true);
    setSendFeedback(null);
    try {
      const res = await fetch('/api/push-send', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${adminSecret.trim()}`,
        },
        cache: 'no-store',
      });
      const data = await safeParseJsonResponse(res);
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

    if (!adminSecret.trim()) {
      setSendFeedback({
        type: 'error',
        message: 'Saisissez la clé PUSH_ADMIN_SECRET configurée sur Vercel.',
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

    setIsSending(true);
    try {
      const targetLicences = targetLicencesText
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch('/api/push-send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminSecret.trim()}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          url: targetUrl,
          targetRole,
          targetLicences: targetLicences.length > 0 ? targetLicences : undefined,
        }),
      });
      const data = await safeParseJsonResponse(res);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Échec de l'envoi.");
      }

      setSendFeedback({
        type: 'success',
        message: `Envoyé à ${data.sent}/${data.targeted} appareil(s) (${data.totalSubscribers} actif(s) dans Google Sheet${
          data.expiredCleaned > 0 ? `, ${data.expiredCleaned} expiré(s) nettoyé(s)` : ''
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
      if (adminSecret.trim()) {
        headers.Authorization = `Bearer ${adminSecret.trim()}`;
      }
      const res = await fetch('/api/push-vapid-generate', {
        method: 'POST',
        headers,
      });
      const data = await safeParseJsonResponse(res);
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
      setSendFeedback({
        type: 'error',
        message: err?.message || 'Erreur de génération VAPID.',
      });
    } finally {
      setIsGeneratingKeys(false);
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
                Alertes Web Push (Vercel + VAPID + onglet Push_Subscriptions)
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
              <span>Clés VAPID &amp; Vercel</span>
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
                      Recevez les alertes du club (convocations validées, changements d&apos;horaire, animations).
                      {licence ? (
                        <>
                          {' '}
                          Lié à votre licence <strong className="text-orange-300">{licence}</strong>
                          {nomPrenom ? ` (${nomPrenom})` : ''}.
                        </>
                      ) : (
                        " Connectez-vous dans « Mon Espace Adhérent » pour recevoir aussi vos notifications personnalisées par numéro de licence."
                      )}
                    </p>
                  </div>
                </div>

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
                      onClick={() => onSubscribe(['tous'])}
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
              {(!apiReachable || !serverConfigured || !hasAdminSecret) && (
                <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 text-amber-200 text-[11px] leading-relaxed space-y-1">
                  <p className="font-bold">
                    {!apiReachable
                      ? 'API Push non joignable sur cette URL :'
                      : 'Envoi désactivé tant que les clés serveur ne sont pas configurées :'}
                  </p>
                  <p>
                    Pour tester l&apos;envoi réel, configurez <code>VAPID_PUBLIC_KEY</code>,{' '}
                    <code>VAPID_PRIVATE_KEY</code>, <code>VAPID_SUBJECT</code> et{' '}
                    <code>PUSH_ADMIN_SECRET</code> dans{' '}
                    <strong>Vercel → Settings → Environment Variables</strong> (ou dans{' '}
                    <strong>Settings → Secrets</strong> pour l&apos;aperçu), puis rechargez.
                    {!isAdmin &&
                      ' Connectez-vous en mode Admin pour accéder au générateur de clés VAPID.'}
                  </p>
                </div>
              )}

              {sendFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    sendFeedback.type === 'success'
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  }`}
                >
                  {sendFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <span>{sendFeedback.message}</span>
                </div>
              )}

              <div className="p-3.5 rounded-2xl bg-[#0e1219] border border-[#252b37] space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-[11px] font-bold text-zinc-300">
                    Clé d&apos;envoi serveur (PUSH_ADMIN_SECRET) *
                  </label>
                  <button
                    type="button"
                    disabled={statsLoading}
                    onClick={handleLoadStats}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Users className="w-3 h-3" />
                    <span>{statsLoading ? 'Chargement...' : 'Voir abonnés GSheet'}</span>
                  </button>
                </div>
                <input
                  type="password"
                  value={adminSecret}
                  onChange={(e) => setAdminSecret(e.target.value)}
                  placeholder="Saisissez PUSH_ADMIN_SECRET (non conservé sur l'appareil)"
                  className="w-full px-3 py-2 rounded-xl bg-[#141820] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Public ciblé
                  </label>
                  <select
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0e1219] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none cursor-pointer"
                  >
                    <option value="all">Tous les appareils abonnés</option>
                    <option value="adherent">Adhérents uniquement</option>
                    <option value="capitaine">Capitaines uniquement</option>
                    <option value="prof">Enseignants uniquement</option>
                    <option value="bureau">Bureau uniquement</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Filtrer par licences (optionnel)
                  </label>
                  <input
                    type="text"
                    value={targetLicencesText}
                    onChange={(e) => setTargetLicencesText(e.target.value)}
                    placeholder="Ex: 1234567A, 7654321B"
                    className="w-full px-3 py-2 rounded-xl bg-[#0e1219] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                  />
                </div>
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
                    Mettez à jour <code>Code.gs</code> dans Google Sheets (l&apos;onglet{' '}
                    <code>Push_Subscriptions</code> sera créé automatiquement au 1er abonné).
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
