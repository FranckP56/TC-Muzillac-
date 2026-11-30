import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ShoppingBag,
  Users,
  Info,
  ShieldCheck,
  GraduationCap,
  Scale,
  X,
  RefreshCw,
  UserCheck,
  Handshake,
  Calendar,
} from 'lucide-react';
import { ActiveTab, UserRole } from '../types/tennis';

interface MobileBottomNavProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  userRole: UserRole;
  totalAdherents: number;
  totalLicencies: number;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  isOpen,
  onClose,
  activeTab,
  setActiveTab,
  userRole,
  totalAdherents,
  totalLicencies,
  onRefresh,
  isRefreshing = false,
}) => {
  const canSeeAdherents = userRole === 'admin' || userRole === 'bureau';
  const canSeeEnseignants = userRole === 'admin' || userRole === 'bureau' || userRole === 'prof';
  const canSeeLicencies = userRole !== 'adherent';

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const allTabs: {
    id: ActiveTab;
    label: string;
    subtitle: string;
    visible: boolean;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: 'mon_espace',
      label: 'Mon Espace Adhérent',
      subtitle: 'Fiche perso, attestation PDF & convocations',
      visible: true,
      icon: <UserCheck className="w-5 h-5 text-orange-400" />,
    },
    {
      id: 'infos',
      label: 'Infos Club',
      subtitle: 'Bureau, terrains, tarifs & contacts',
      visible: true,
      icon: <Info className="w-5 h-5 text-zinc-300" />,
    },
    {
      id: 'rencontres',
      label: 'Calendrier',
      subtitle: 'Rencontres, animations, évènements & cours',
      visible: true,
      icon: <Calendar className="w-5 h-5 text-orange-400" />,
    },
    {
      id: 'licencies',
      label: 'Licenciés FFT',
      subtitle: 'Effectif compétition & attestations',
      visible: canSeeLicencies,
      icon: <ShieldCheck className="w-5 h-5 text-emerald-400" />,
      badge: totalLicencies,
    },
    {
      id: 'enseignants',
      label: 'Enseignants',
      subtitle: 'Groupes par jour & élèves',
      visible: canSeeEnseignants,
      icon: <GraduationCap className="w-5 h-5 text-purple-400" />,
    },
    {
      id: 'adherents',
      label: 'Adhérents',
      subtitle: 'Annuaire complet, soldes & relances',
      visible: canSeeAdherents,
      icon: <Users className="w-5 h-5 text-orange-300" />,
      badge: totalAdherents,
    },
    {
      id: 'reglements',
      label: 'Règlements',
      subtitle: 'Formats championnats & ordre matchs',
      visible: true,
      icon: <Scale className="w-5 h-5 text-amber-400" />,
    },
    {
      id: 'tutos',
      label: 'Tutos & Infos',
      subtitle: "Ten'Up, réservation, paiements, équipes",
      visible: true,
      icon: <BookOpen className="w-5 h-5 text-emerald-400" />,
    },
    {
      id: 'troc',
      label: 'ProShop',
      subtitle: 'Boutique club, offres GO Sport & annonces',
      visible: true,
      icon: <ShoppingBag className="w-5 h-5 text-sky-400" />,
    },
    {
      id: 'partenaires',
      label: 'Partenaires',
      subtitle: 'Sponsors, enseignes & liens partenaires',
      visible: true,
      icon: <Handshake className="w-5 h-5 text-amber-400" />,
    },
  ];

  const handleNavigate = (tab: ActiveTab) => {
    setActiveTab(tab);
    onClose();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!isOpen) return null;

  const visibleTabs = allTabs.filter((t) => t.visible);

  const overlay = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Navigation TCM"
      onClick={onClose}
      className="fixed inset-0 z-[99990] h-[100dvh] bg-[#0b0e14]/95 backdrop-blur-md flex justify-center pt-safe pb-safe animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-full flex flex-col p-3 sm:p-4 gap-2"
      >
        <div className="shrink-0 flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/90">
          <h2 className="font-heading font-black text-white text-base sm:text-lg tracking-tight">
            Navigation TCM
          </h2>

          <div className="flex items-center gap-2">
            {onRefresh && (
              <button
                type="button"
                disabled={isRefreshing}
                onClick={() => {
                  onRefresh();
                  onClose();
                }}
                aria-label="Synchroniser avec Google Sheets"
                title="Synchroniser avec Google Sheets"
                className="min-h-[40px] px-3 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-orange-400' : 'text-zinc-300'}`} />
                <span>Actualiser</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le menu"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <nav
          aria-label="Onglets de l'application"
          className="flex-1 min-h-0 flex flex-col gap-1.5 sm:gap-2 overflow-y-auto no-scrollbar"
        >
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleNavigate(t.id)}
              className={`flex-1 min-h-[44px] w-full px-3 py-1.5 rounded-2xl flex items-center justify-between gap-2.5 transition cursor-pointer text-left ${
                activeTab === t.id
                  ? 'bg-orange-500/20 border border-orange-500/50 text-white shadow-md shadow-orange-950/30'
                  : 'bg-[#141820] border border-[#252b37] hover:border-zinc-600 text-zinc-300 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0b0e14] border border-zinc-800 flex items-center justify-center shrink-0">
                  {t.icon}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm text-white leading-tight truncate">{t.label}</p>
                  <p className="text-[11px] text-zinc-400 truncate leading-tight mt-0.5">{t.subtitle}</p>
                </div>
              </div>
              {typeof t.badge === 'number' && (
                <span className="text-xs font-mono font-bold text-zinc-300 tabular-nums shrink-0">
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay;
};
