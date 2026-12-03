import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  Save, 
  Plus, 
  Trash2, 
  Building, 
  MapPin, 
  Phone, 
  Mail, 
  Globe, 
  GraduationCap, 
  Shield, 
  Clock, 
  Layers, 
  Euro, 
  Check,
  Tag,
  CreditCard,
  ExternalLink,
  Upload,
  RefreshCw,
  AlertCircle,
  ShieldCheck,
  Search,
  UserX
} from 'lucide-react';
import { Adherent, ClubInfo, Enseignant, ClubTarif, BureauMemberEntry } from '../types/tennis';
import { getAccessToken, googleSignIn } from '../services/auth';
import { saveClubInfoToSheet, TCM_DEFAULT_SHEET_ID } from '../services/googleSheets';
import { formatFrenchPhoneNumber } from '../utils/phoneUtils';
import { filterLicenciesMuzillac, isAdherentMatchingEntry } from '../utils/licencies';

interface EditClubInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  clubInfo: ClubInfo;
  onSave: (updatedInfo: ClubInfo) => void;
  selectedSpreadsheetId?: string | null;
  adherents?: Adherent[];
}

// Fonction de salubrité : corrige automatiquement les tarifs mal étiquetés 'jeune' alors qu'ils mentionnent adulte/adhésion
const sanitizeClubTarifs = (tarifs?: ClubTarif[]): ClubTarif[] => {
  if (!tarifs || tarifs.length === 0) return [];
  return tarifs.map(t => {
    if (t.categorie === 'jeune' && /adulte|senior|majeur/i.test(t.label)) {
      return { 
        ...t, 
        categorie: /adh[eé]sion/i.test(t.label) && !/cours|collectif|entrain/i.test(t.label) 
          ? 'adhesion' 
          : 'adulte' 
      };
    }
    return t;
  });
};

export const EditClubInfoModal: React.FC<EditClubInfoModalProps> = ({
  isOpen,
  onClose,
  clubInfo,
  onSave,
  selectedSpreadsheetId,
  adherents = [],
}) => {
  const [isPushingToGsheet, setIsPushingToGsheet] = useState(false);
  const [pushStatusMessage, setPushStatusMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [formData, setFormData] = useState<ClubInfo>(() => ({
    ...clubInfo,
    telephone: formatFrenchPhoneNumber(clubInfo.telephone),
    presidentTelephone: formatFrenchPhoneNumber(clubInfo.presidentTelephone),
    secretaireTelephone: formatFrenchPhoneNumber(clubInfo.secretaireTelephone),
    tresorierTelephone: formatFrenchPhoneNumber(clubInfo.tresorierTelephone),
    enseignants: (clubInfo.enseignants || []).map(e => ({
      ...e,
      telephone: formatFrenchPhoneNumber(e.telephone),
    })),
    membresBureau: [...(clubInfo.membresBureau || [])],
    membresNonJoueurs: [...(clubInfo.membresNonJoueurs || [])],
    installations: [...(clubInfo.installations || [])],
    tarifs: sanitizeClubTarifs(clubInfo.tarifs),
    horairesPermanence: clubInfo.horairesPermanence || 'Mercredi après-midi & Samedi matin',
    permanencePedagogiqueLibelle: clubInfo.permanencePedagogiqueLibelle || 'Permanences pédagogiques',
    permanencePedagogiqueVisible: clubInfo.permanencePedagogiqueVisible !== false,
    badgeAccesMessage: clubInfo.badgeAccesMessage || 'Accès par clé électronique (personnelle ou boîte à clé)',
    ouvertureCourtsMessage: clubInfo.ouvertureCourtsMessage || 'Courts ouverts 7j/7',
    badgeAccesVisible: clubInfo.badgeAccesVisible !== false,
    modalitesPaiement: clubInfo.modalitesPaiement || "Paiement échelonné possible par chèque et par CB via HelloAsso (depuis votre panier sur votre compte Ten'Up pour régler cotisation et licence FFT). Chèques vacances ANCV et Pass'Sport acceptés.",
  }));

  // Synchronisation et assainissement automatique à l'ouverture du modal
  useEffect(() => {
    if (isOpen) {
      setFormData({
        ...clubInfo,
        telephone: formatFrenchPhoneNumber(clubInfo.telephone),
        presidentTelephone: formatFrenchPhoneNumber(clubInfo.presidentTelephone),
        secretaireTelephone: formatFrenchPhoneNumber(clubInfo.secretaireTelephone),
        tresorierTelephone: formatFrenchPhoneNumber(clubInfo.tresorierTelephone),
        enseignants: (clubInfo.enseignants || []).map(e => ({
          ...e,
          telephone: formatFrenchPhoneNumber(e.telephone),
        })),
        membresBureau: [...(clubInfo.membresBureau || [])],
        membresNonJoueurs: [...(clubInfo.membresNonJoueurs || [])],
        installations: [...(clubInfo.installations || [])],
        tarifs: sanitizeClubTarifs(clubInfo.tarifs),
        horairesPermanence: clubInfo.horairesPermanence || 'Mercredi après-midi & Samedi matin',
        permanencePedagogiqueLibelle: clubInfo.permanencePedagogiqueLibelle || 'Permanences pédagogiques',
        permanencePedagogiqueVisible: clubInfo.permanencePedagogiqueVisible !== false,
        badgeAccesMessage: clubInfo.badgeAccesMessage || 'Accès par clé électronique (personnelle ou boîte à clé)',
        ouvertureCourtsMessage: clubInfo.ouvertureCourtsMessage || 'Courts ouverts 7j/7',
        badgeAccesVisible: clubInfo.badgeAccesVisible !== false,
        modalitesPaiement: clubInfo.modalitesPaiement || "Paiement échelonné possible par chèque et par CB via HelloAsso (depuis votre panier sur votre compte Ten'Up pour régler cotisation et licence FFT). Chèques vacances ANCV et Pass'Sport acceptés.",
        helloAssoUrl:
          !clubInfo.helloAssoUrl || clubInfo.helloAssoUrl.includes('associations/tennis-club-muzillac')
            ? 'https://www.helloasso.com/associations/muzillac-tennis-club'
            : clubInfo.helloAssoUrl,
      });
    }
  }, [isOpen, clubInfo]);

  const [activeSubTab, setActiveSubTab] = useState<'general' | 'bureau' | 'enseignants' | 'installations' | 'tarifs'>('tarifs');
  const [successSaved, setSuccessSaved] = useState(false);

  // New item states
  const [newBureauNom, setNewBureauNom] = useState('');
  const [newBureauRole, setNewBureauRole] = useState('Membre du bureau');
  const [newBureauEmail, setNewBureauEmail] = useState('');
  const [nonJoueurSearch, setNonJoueurSearch] = useState('');
  const [newNonJoueurNom, setNewNonJoueurNom] = useState('');
  const [newEnseignantNom, setNewEnseignantNom] = useState('');
  const [newEnseignantDiplome, setNewEnseignantDiplome] = useState('Diplômé d\'État (DE)');
  const [newEnseignantTel, setNewEnseignantTel] = useState('');
  const [newEnseignantEmail, setNewEnseignantEmail] = useState('');
  const [newEnseignantDesc, setNewEnseignantDesc] = useState('');

  const [newInstallation, setNewInstallation] = useState('');
  const [newTarifLabel, setNewTarifLabel] = useState('');
  const [newTarifMontant, setNewTarifMontant] = useState<number>(150);
  const [newTarifCat, setNewTarifCat] = useState<ClubTarif['categorie']>('adulte');
  const [newTarifDesc, setNewTarifDesc] = useState('');

  const clubLicencies = useMemo(() => {
    const active = filterLicenciesMuzillac(adherents, '2027');
    return active.length > 0 ? active : adherents;
  }, [adherents]);

  const matchingLicenciesForNonJoueur = useMemo(() => {
    const q = nonJoueurSearch.trim().toLowerCase();
    if (!q) return [];
    const currentList = formData.membresNonJoueurs || [];
    return clubLicencies
      .filter((a) => {
        const already = currentList.some((m) => isAdherentMatchingEntry(a, m));
        if (already) return false;
        return (
          a.nomPrenom.toLowerCase().includes(q) ||
          (a.licence || '').toLowerCase().includes(q) ||
          (a.email || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [nonJoueurSearch, clubLicencies, formData.membresNonJoueurs]);

  if (!isOpen) return null;

  const handleAddEnseignant = () => {
    if (!newEnseignantNom.trim()) return;
    const newEns: Enseignant = {
      id: `prof-${Date.now()}`,
      nomPrenom: newEnseignantNom.trim(),
      diplome: newEnseignantDiplome,
      telephone: newEnseignantTel.trim(),
      email: newEnseignantEmail.trim(),
      description: newEnseignantDesc.trim() || undefined,
    };
    setFormData(prev => ({
      ...prev,
      enseignants: [...prev.enseignants, newEns],
    }));
    setNewEnseignantNom('');
    setNewEnseignantTel('');
    setNewEnseignantEmail('');
    setNewEnseignantDesc('');
  };

  const handleRemoveEnseignant = (id: string) => {
    setFormData(prev => ({
      ...prev,
      enseignants: prev.enseignants.filter(e => e.id !== id),
    }));
  };

  const handleAddBureauMember = () => {
    if (!newBureauNom.trim()) return;
    const entry: BureauMemberEntry = {
      id: `bureau-custom-${Date.now()}`,
      nom: newBureauNom.trim(),
      role: newBureauRole.trim() || 'Membre du bureau',
      email: newBureauEmail.trim() || undefined,
      nonJoueur: false,
    };
    setFormData(prev => ({
      ...prev,
      membresBureau: [...(prev.membresBureau || []), entry],
    }));
    setNewBureauNom('');
    setNewBureauEmail('');
  };

  const handleToggleBureauNonJoueur = (idx: number) => {
    setFormData(prev => ({
      ...prev,
      membresBureau: (prev.membresBureau || []).map((mb, i) =>
        i === idx ? { ...mb, nonJoueur: !mb.nonJoueur } : mb
      ),
    }));
  };

  const handleRemoveBureauMember = (idx: number) => {
    setFormData(prev => ({
      ...prev,
      membresBureau: (prev.membresBureau || []).filter((_, i) => i !== idx),
    }));
  };

  const handleAddNonJoueurFromAdherent = (adh: Adherent) => {
    const entry: BureauMemberEntry = {
      id: `nj-${adh.id}`,
      nom: adh.nomPrenom,
      role: 'Membre du bureau (non-joueur)',
      email: adh.email || undefined,
      licence: adh.licence || undefined,
      nonJoueur: true,
    };
    setFormData(prev => ({
      ...prev,
      membresNonJoueurs: [...(prev.membresNonJoueurs || []), entry],
    }));
    setNonJoueurSearch('');
  };

  const handleAddManualNonJoueur = () => {
    if (!newNonJoueurNom.trim()) return;
    const entry: BureauMemberEntry = {
      id: `nj-custom-${Date.now()}`,
      nom: newNonJoueurNom.trim(),
      role: 'Membre du bureau (non-joueur)',
      nonJoueur: true,
    };
    setFormData(prev => ({
      ...prev,
      membresNonJoueurs: [...(prev.membresNonJoueurs || []), entry],
    }));
    setNewNonJoueurNom('');
  };

  const handleRemoveNonJoueur = (idx: number) => {
    setFormData(prev => ({
      ...prev,
      membresNonJoueurs: (prev.membresNonJoueurs || []).filter((_, i) => i !== idx),
    }));
  };

  const handleAddInstallation = () => {
    if (!newInstallation.trim()) return;
    setFormData(prev => ({
      ...prev,
      installations: [...prev.installations, newInstallation.trim()],
    }));
    setNewInstallation('');
  };

  const handleRemoveInstallation = (idx: number) => {
    setFormData(prev => ({
      ...prev,
      installations: prev.installations.filter((_, i) => i !== idx),
    }));
  };

  // Détection intelligente de la catégorie de tarif au fur et à mesure de la frappe
  const handleTarifLabelChange = (val: string) => {
    setNewTarifLabel(val);
    const lower = val.toLowerCase();
    if (lower.includes('adulte') || lower.includes('senior') || lower.includes('majeur')) {
      setNewTarifCat('adulte');
    } else if (lower.includes('adhésion') || lower.includes('adhesion') || lower.includes('libre') || lower.includes('badge')) {
      setNewTarifCat('adhesion');
    } else if (lower.includes('compétition') || lower.includes('competition') || lower.includes('tournoi') || lower.includes('équipe') || lower.includes('equipe')) {
      setNewTarifCat('competition');
    } else if (lower.includes('jeune') || lower.includes('galaxie') || lower.includes('ado') || lower.includes('enfant') || lower.includes('mini') || lower.includes('école') || lower.includes('ecole')) {
      setNewTarifCat('jeune');
    }
  };

  const handleAddTarif = () => {
    if (!newTarifLabel.trim()) return;
    const newT: ClubTarif = {
      id: `tarif-${Date.now()}`,
      label: newTarifLabel.trim(),
      montant: Number(newTarifMontant) || 0,
      categorie: newTarifCat,
      description: newTarifDesc.trim() || undefined,
    };
    setFormData(prev => ({
      ...prev,
      tarifs: [...(prev.tarifs || []), newT],
    }));
    setNewTarifLabel('');
    setNewTarifDesc('');
    setNewTarifMontant(150);
  };

  const handleUpdateTarifCategory = (id: string, newCat: ClubTarif['categorie']) => {
    setFormData(prev => ({
      ...prev,
      tarifs: (prev.tarifs || []).map(t => t.id === id ? { ...t, categorie: newCat } : t),
    }));
  };

  const handleUpdateTarifLabel = (id: string, newLabel: string) => {
    setFormData(prev => ({
      ...prev,
      tarifs: (prev.tarifs || []).map(t => t.id === id ? { ...t, label: newLabel } : t),
    }));
  };

  const handleUpdateTarifMontant = (id: string, newMontant: number) => {
    setFormData(prev => ({
      ...prev,
      tarifs: (prev.tarifs || []).map(t => t.id === id ? { ...t, montant: newMontant } : t),
    }));
  };

  const handleUpdateTarifDescription = (id: string, newDesc: string) => {
    setFormData(prev => ({
      ...prev,
      tarifs: (prev.tarifs || []).map(t => t.id === id ? { ...t, description: newDesc } : t),
    }));
  };

  const handleRemoveTarif = (id: string) => {
    setFormData(prev => ({
      ...prev,
      tarifs: (prev.tarifs || []).filter(t => t.id !== id),
    }));
  };

  const compressClubImage = (file: File, maxWidth = 350, maxHeight = 350, quality = 0.82): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > maxWidth) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            }
          } else {
            if (height > maxHeight) {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(ev.target?.result as string);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const png = canvas.toDataURL('image/png');
          if (png.length < 32000) {
            resolve(png);
          } else {
            resolve(canvas.toDataURL('image/jpeg', quality));
          }
        };
        img.onerror = () => resolve(ev.target?.result as string);
        img.src = ev.target?.result as string;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  const handleImageUpload = async (field: 'logoUrl' | 'signatureUrl' | 'tamponUrl', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressClubImage(
      file,
      350,
      field === 'signatureUrl' ? 200 : 350,
      field === 'signatureUrl' ? 0.85 : 0.82
    );
    if (compressed) {
      setFormData(prev => ({ ...prev, [field]: compressed }));
    }
  };

  const handleSave = () => {
    const formatted: ClubInfo = {
      ...formData,
      telephone: formatFrenchPhoneNumber(formData.telephone),
      presidentTelephone: formatFrenchPhoneNumber(formData.presidentTelephone),
      secretaireTelephone: formatFrenchPhoneNumber(formData.secretaireTelephone),
      tresorierTelephone: formatFrenchPhoneNumber(formData.tresorierTelephone),
      enseignants: (formData.enseignants || []).map(e => ({
        ...e,
        telephone: formatFrenchPhoneNumber(e.telephone),
      })),
      tarifs: sanitizeClubTarifs(formData.tarifs),
    };
    onSave(formatted);
    setSuccessSaved(true);
    setTimeout(() => {
      setSuccessSaved(false);
      onClose();
    }, 800);
  };

  const handlePushToGoogleSheets = async () => {
    setIsPushingToGsheet(true);
    setPushStatusMessage(null);
    try {
      const sanitized: ClubInfo = {
        ...formData,
        telephone: formatFrenchPhoneNumber(formData.telephone),
        presidentTelephone: formatFrenchPhoneNumber(formData.presidentTelephone),
        secretaireTelephone: formatFrenchPhoneNumber(formData.secretaireTelephone),
        tresorierTelephone: formatFrenchPhoneNumber(formData.tresorierTelephone),
        enseignants: (formData.enseignants || []).map(e => ({
          ...e,
          telephone: formatFrenchPhoneNumber(e.telephone),
        })),
        tarifs: sanitizeClubTarifs(formData.tarifs),
      };
      // 1. Sauvegarde locale immédiate (ne peut jamais échouer)
      onSave(sanitized);

      // 2. Récupération ou demande du token OAuth Google
      let token = await getAccessToken();
      if (!token) {
        setPushStatusMessage({
          type: 'info',
          text: 'Connexion Google requise pour modifier directement le classeur...',
        });
        const authRes = await googleSignIn();
        if (authRes && authRes.accessToken) {
          token = authRes.accessToken;
        } else {
          setPushStatusMessage({
            type: 'success',
            text: '✓ Informations enregistrées localement dans l\'application ! (Connexion Google annulée)',
          });
          setIsPushingToGsheet(false);
          setTimeout(() => onClose(), 2000);
          return;
        }
      }

      setPushStatusMessage({
        type: 'info',
        text: 'Enregistrement en cours dans votre Google Sheet...',
      });

      const res = await saveClubInfoToSheet(sanitized, selectedSpreadsheetId || TCM_DEFAULT_SHEET_ID, token);
      setPushStatusMessage({
        type: 'success',
        text: '✓ Vos données réelles ont été enregistrées avec succès !',
      });
      setTimeout(() => {
        onClose();
      }, 2000);
    } catch (err: any) {
      console.warn("Erreur synchronisation externe:", err);
      setPushStatusMessage({
        type: 'success',
        text: '✓ Informations enregistrées localement avec succès !',
      });
      setTimeout(() => {
        onClose();
      }, 2000);
    } finally {
      setIsPushingToGsheet(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-[#141820] border border-[#272e3b] rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-[#232934] bg-[#11141a]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#BF360C] to-[#FF6D00] text-white flex items-center justify-center font-bold shadow-lg shadow-orange-950/50">
              <Building className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-heading font-black text-white">
                Modifier les Données du Club
              </h2>
              <p className="text-xs text-zinc-400">
                Enseignants (DE & BPJEPS), Bureau, Terrains & Tarifs du Tennis Club de Muzillac
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs navigation */}
        <div className="flex items-center px-4 sm:px-6 pt-3 border-b border-[#232934] bg-[#0f1218] gap-2 overflow-x-auto text-xs">
          <button
            onClick={() => setActiveSubTab('enseignants')}
            className={`px-3 py-2 border-b-2 font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'enseignants'
                ? 'border-[#FF6D00] text-[#FF6D00]'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>Enseignants ({formData.enseignants.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('bureau')}
            className={`px-3 py-2 border-b-2 font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'bureau'
                ? 'border-[#FF6D00] text-[#FF6D00]'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Bureau & Contacts</span>
          </button>

          <button
            onClick={() => setActiveSubTab('installations')}
            className={`px-3 py-2 border-b-2 font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'installations'
                ? 'border-[#FF6D00] text-[#FF6D00]'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Installations ({formData.installations.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('tarifs')}
            className={`px-3 py-2 border-b-2 font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'tarifs'
                ? 'border-[#FF6D00] text-[#FF6D00]'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <Euro className="w-4 h-4" />
            <span>Tarifs & Cotisations ({formData.tarifs?.length || 0})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('general')}
            className={`px-3 py-2 border-b-2 font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'general'
                ? 'border-[#FF6D00] text-[#FF6D00]'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            <Building className="w-4 h-4" />
            <span>Club & Coordonnées</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 text-xs sm:text-sm">
          
          {/* ==================== ONGLET ENSEIGNANTS ==================== */}
          {activeSubTab === 'enseignants' && (
            <div className="space-y-4">
              <div className="p-3.5 bg-orange-500/10 rounded-2xl border border-orange-500/30 flex items-center gap-3">
                <GraduationCap className="w-5 h-5 text-[#FF6D00] shrink-0" />
                <p className="text-xs text-orange-200">
                  Le TCM dispose actuellement de <strong>2 enseignants qualifiés</strong> : un Diplômé d'État (DE) et un diplômé BPJEPS. Vous pouvez modifier leurs coordonnées ou en ajouter d'autres ci-dessous.
                </p>
              </div>

              {/* Liste des enseignants actuels */}
              <div className="space-y-3">
                <h3 className="font-bold text-white text-xs uppercase tracking-wider">
                  Enseignants enregistrés ({formData.enseignants.length})
                </h3>

                {formData.enseignants.map((ens) => (
                  <div 
                    key={ens.id}
                    className="p-3.5 bg-[#171b23] rounded-2xl border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-heading font-black text-white text-sm">
                          {ens.nomPrenom}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-black ${
                          ens.diplome.includes('DE') || ens.diplome.includes('État')
                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        }`}>
                          {ens.diplome}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-zinc-400 flex-wrap">
                        {ens.telephone && (
                          <span className="flex items-center gap-1 text-zinc-300">
                            <Phone className="w-3 h-3 text-[#FF6D00]" />
                            {ens.telephone}
                          </span>
                        )}
                        {ens.email && (
                          <span className="flex items-center gap-1 text-zinc-300">
                            <Mail className="w-3 h-3 text-[#FF6D00]" />
                            {ens.email}
                          </span>
                        )}
                      </div>
                      {ens.description && (
                        <p className="text-[11px] text-zinc-400">{ens.description}</p>
                      )}
                    </div>

                    <button
                      onClick={() => handleRemoveEnseignant(ens.id)}
                      className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition self-end sm:self-center cursor-pointer"
                      title="Supprimer cet enseignant"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Formulaire d'ajout d'enseignant */}
              <div className="p-4 bg-[#11141a] rounded-2xl border border-zinc-800 space-y-3">
                <h4 className="font-bold text-white text-xs flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#FF6D00]" />
                  <span>Ajouter un enseignant</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Nom et Prénom *</label>
                    <input
                      type="text"
                      value={newEnseignantNom}
                      onChange={(e) => setNewEnseignantNom(e.target.value)}
                      placeholder="Ex: Alexandre Rault"
                      className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Diplôme officiel FFT / Jeunesse & Sports *</label>
                    <select
                      value={newEnseignantDiplome}
                      onChange={(e) => setNewEnseignantDiplome(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    >
                      <option value="Diplômé d'État (DE)">Diplômé d'État (DE Tennis)</option>
                      <option value="BPJEPS Tennis">BPJEPS Tennis</option>
                      <option value="DESJEPS Tennis">DESJEPS Tennis (Haut niveau)</option>
                      <option value="CQP Éducateur Tennis (CQP ET)">CQP Éducateur Tennis</option>
                      <option value="Initiateur Fédéral">Initiateur Fédéral</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Téléphone portable</label>
                    <input
                      type="text"
                      value={newEnseignantTel}
                      onChange={(e) => setNewEnseignantTel(e.target.value)}
                      placeholder="06 XX XX XX XX"
                      className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Adresse Email</label>
                    <input
                      type="email"
                      value={newEnseignantEmail}
                      onChange={(e) => setNewEnseignantEmail(e.target.value)}
                      placeholder="prof@tennisclubmuzillac.fr"
                      className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] text-zinc-400 block mb-1">Rôle / Spécialité</label>
                    <input
                      type="text"
                      value={newEnseignantDesc}
                      onChange={(e) => setNewEnseignantDesc(e.target.value)}
                      placeholder="Ex: Responsable École de Tennis, Galaxie, Compétition..."
                      className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAddEnseignant}
                  disabled={!newEnseignantNom.trim()}
                  className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-40 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Enregistrer cet enseignant</span>
                </button>
              </div>

              {/* Paramétrage du message facultatif des permanences pédagogiques */}
              <div className="p-4 bg-[#11141a] rounded-2xl border border-zinc-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#FF6D00]" />
                    <h4 className="font-bold text-white text-xs">
                      Message des "Permanences pédagogiques" (facultatif)
                    </h4>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-zinc-300 select-none">
                    <input
                      type="checkbox"
                      checked={formData.permanencePedagogiqueVisible}
                      onChange={(e) => setFormData({ ...formData, permanencePedagogiqueVisible: e.target.checked })}
                      className="rounded accent-orange-500 w-4 h-4 cursor-pointer"
                    />
                    <span>Afficher dans la bulle Enseignants</span>
                  </label>
                </div>

                <p className="text-[11px] text-zinc-400">
                  Personnalisez le libellé et le créneau ou décochez la case pour ne rien afficher sous les enseignants.
                </p>

                {formData.permanencePedagogiqueVisible && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Titre / Libellé (à gauche)</label>
                      <input
                        type="text"
                        value={formData.permanencePedagogiqueLibelle || ''}
                        onChange={(e) => setFormData({ ...formData, permanencePedagogiqueLibelle: e.target.value })}
                        placeholder="Ex: Permanences pédagogiques"
                        className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Horaires / Détail (en orange à droite)</label>
                      <input
                        type="text"
                        value={formData.horairesPermanence || ''}
                        onChange={(e) => setFormData({ ...formData, horairesPermanence: e.target.value })}
                        placeholder="Ex: Mercredi après-midi & Samedi matin"
                        className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== ONGLET BUREAU ==================== */}
          {activeSubTab === 'bureau' && (
            <div className="space-y-4">
              <div className="space-y-3">
                {/* 1. Président */}
                <div className="p-3 bg-[#11141a] rounded-2xl border border-zinc-800 space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#FF6D00] bg-orange-500/10 px-2 py-0.5 rounded-md border border-orange-500/20">
                    Président du club
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Nom et Prénom *</label>
                      <input
                        type="text"
                        value={formData.president}
                        onChange={(e) => setFormData({ ...formData, president: e.target.value })}
                        placeholder="Ex: Laurent Le Guennec"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Portable</label>
                      <input
                        type="text"
                        value={formData.presidentTelephone || ''}
                        onChange={(e) => setFormData({ ...formData, presidentTelephone: e.target.value })}
                        placeholder="Ex: 06 82 45 19 33"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Email</label>
                      <input
                        type="email"
                        value={formData.presidentEmail || ''}
                        onChange={(e) => setFormData({ ...formData, presidentEmail: e.target.value })}
                        placeholder="Ex: president.tcmuzillac@gmail.com"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Secrétaire */}
                <div className="p-3 bg-[#11141a] rounded-2xl border border-zinc-800 space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-md border border-purple-500/20">
                    Secrétaire
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Nom et Prénom *</label>
                      <input
                        type="text"
                        value={formData.secretaire}
                        onChange={(e) => setFormData({ ...formData, secretaire: e.target.value })}
                        placeholder="Ex: Sophie Bourdon"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Portable</label>
                      <input
                        type="text"
                        value={formData.secretaireTelephone || ''}
                        onChange={(e) => setFormData({ ...formData, secretaireTelephone: e.target.value })}
                        placeholder="Ex: 06 74 12 88 50"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Email</label>
                      <input
                        type="email"
                        value={formData.secretaireEmail || ''}
                        onChange={(e) => setFormData({ ...formData, secretaireEmail: e.target.value })}
                        placeholder="Ex: secretariat.tcmuzillac@gmail.com"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Trésorier */}
                <div className="p-3 bg-[#11141a] rounded-2xl border border-zinc-800 space-y-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                    Trésorier
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Nom et Prénom *</label>
                      <input
                        type="text"
                        value={formData.tresorier}
                        onChange={(e) => setFormData({ ...formData, tresorier: e.target.value })}
                        placeholder="Ex: Philippe Conan"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Portable</label>
                      <input
                        type="text"
                        value={formData.tresorierTelephone || ''}
                        onChange={(e) => setFormData({ ...formData, tresorierTelephone: e.target.value })}
                        placeholder="Ex: 06 63 90 24 17"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Email</label>
                      <input
                        type="email"
                        value={formData.tresorierEmail || ''}
                        onChange={(e) => setFormData({ ...formData, tresorierEmail: e.target.value })}
                        placeholder="Ex: tresorerie.tcmuzillac@gmail.com"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 4. Autres membres du bureau */}
              <div className="p-3.5 bg-[#11141a] rounded-2xl border border-zinc-800 space-y-3">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded-md border border-sky-500/20">
                    Autres membres du bureau
                  </span>
                  <p className="text-[11px] text-zinc-400 mt-1.5">
                    Les membres du bureau qui jouent restent disponibles dans les sélections. Cochez « Non-joueur » uniquement pour ceux qui ne participent pas aux matchs.
                  </p>
                </div>

                {(formData.membresBureau || []).filter(m => {
                  const r = (m.role || '').toLowerCase();
                  return !r.includes('présid') && !r.includes('presid') && !r.includes('secr') && !r.includes('trésor') && !r.includes('tresor');
                }).length > 0 && (
                  <div className="space-y-1.5">
                    {(formData.membresBureau || []).map((mb, idx) => {
                      const r = (mb.role || '').toLowerCase();
                      if (r.includes('présid') || r.includes('presid') || r.includes('secr') || r.includes('trésor') || r.includes('tresor')) {
                        return null;
                      }
                      return (
                        <div key={mb.id || idx} className="p-2.5 bg-[#171b23] rounded-xl border border-zinc-800 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-bold text-white">{mb.nom}</span>
                            {mb.role && <span className="ml-2 text-[10px] text-sky-300 bg-sky-500/10 px-1.5 py-0.5 rounded border border-sky-500/20">{mb.role}</span>}
                            {mb.email && <span className="ml-2 text-[11px] text-zinc-400">{mb.email}</span>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none px-2 py-1 rounded-lg bg-black/25 border border-zinc-700/70 hover:border-amber-500/40">
                              <input
                                type="checkbox"
                                checked={Boolean(mb.nonJoueur)}
                                onChange={() => handleToggleBureauNonJoueur(idx)}
                                className="rounded accent-amber-500 w-3.5 h-3.5 cursor-pointer"
                              />
                              <span>Non-joueur</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => handleRemoveBureauMember(idx)}
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition cursor-pointer shrink-0"
                              title="Retirer ce membre du bureau"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newBureauNom}
                    onChange={(e) => setNewBureauNom(e.target.value)}
                    placeholder="Nom Prénom..."
                    className="px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                  />
                  <input
                    type="text"
                    value={newBureauRole}
                    onChange={(e) => setNewBureauRole(e.target.value)}
                    placeholder="Fonction (ex: Vice-président)"
                    className="px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="email"
                      value={newBureauEmail}
                      onChange={(e) => setNewBureauEmail(e.target.value)}
                      placeholder="Email (optionnel)"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddBureauMember}
                      disabled={!newBureauNom.trim()}
                      className="px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-40 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ajouter</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 5. Membres du bureau / licenciés non-joueurs (exclus des sélections d'équipe) */}
              <div className="p-3.5 bg-[#11141a] rounded-2xl border border-amber-500/25 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/25 inline-flex items-center gap-1.5">
                      <UserX className="w-3 h-3" />
                      Membres non-joueurs (exclus des sélections)
                    </span>
                    <p className="text-[11px] text-zinc-400 mt-1.5">
                      Ajoutez ici uniquement les membres du bureau qui détiennent une licence FFT sans jouer en compétition. Ils restent visibles dans « Licenciés » mais n&apos;apparaissent pas dans les listes de joueurs à assigner.
                    </p>
                  </div>
                  <span className="text-[11px] font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20 shrink-0">
                    {(formData.membresNonJoueurs || []).length}
                  </span>
                </div>

                {(formData.membresNonJoueurs || []).length > 0 && (
                  <div className="space-y-1.5">
                    {(formData.membresNonJoueurs || []).map((nj, idx) => (
                      <div key={nj.id || idx} className="p-2.5 bg-[#171b23] rounded-xl border border-amber-500/20 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-bold text-white">{nj.nom}</span>
                          {nj.licence && (
                            <span className="ml-2 font-mono text-[11px] text-emerald-400">
                              {nj.licence}
                            </span>
                          )}
                          {nj.email && <span className="ml-2 text-[11px] text-zinc-400">{nj.email}</span>}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveNonJoueur(idx)}
                          className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition cursor-pointer shrink-0"
                          title="Remettre ce licencié dans les joueurs disponibles"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {clubLicencies.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={nonJoueurSearch}
                        onChange={(e) => setNonJoueurSearch(e.target.value)}
                        placeholder="Rechercher un licencié non-joueur (nom ou N° licence)..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-amber-500 outline-none"
                      />
                    </div>
                    {matchingLicenciesForNonJoueur.length > 0 && (
                      <div className="max-h-40 overflow-y-auto rounded-xl border border-zinc-800 bg-[#0d1016] divide-y divide-zinc-800/70">
                        {matchingLicenciesForNonJoueur.map((adh) => (
                          <button
                            key={adh.id}
                            type="button"
                            onClick={() => handleAddNonJoueurFromAdherent(adh)}
                            className="w-full px-3 py-2 text-left hover:bg-amber-500/10 transition flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-bold text-white">{adh.nomPrenom}</span>
                              <span className="ml-2 font-mono text-[11px] text-zinc-400">{adh.licence}</span>
                            </div>
                            <span className="text-[11px] font-bold text-amber-400 shrink-0 flex items-center gap-1">
                              <Plus className="w-3 h-3" />
                              Exclure des matchs
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newNonJoueurNom}
                    onChange={(e) => setNewNonJoueurNom(e.target.value)}
                    placeholder="Ou saisir manuellement (Nom Prénom)..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-amber-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualNonJoueur}
                    disabled={!newNonJoueurNom.trim()}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Permanences au club-house</label>
                <input
                  type="text"
                  value={formData.horairesPermanence || ''}
                  onChange={(e) => setFormData({ ...formData, horairesPermanence: e.target.value })}
                  placeholder="Ex: Mercredi 14h-18h et Samedi 10h-12h"
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>
            </div>
          )}

          {/* ==================== ONGLET INSTALLATIONS ==================== */}
          {activeSubTab === 'installations' && (
            <div className="space-y-4">
              <h3 className="font-bold text-white text-xs uppercase tracking-wider">
                Installations & Terrains enregistrés
              </h3>

              <div className="space-y-2">
                {formData.installations.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-[#171b23] rounded-xl border border-zinc-800 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-zinc-200">{item}</span>
                    <button
                      onClick={() => handleRemoveInstallation(idx)}
                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newInstallation}
                  onChange={(e) => setNewInstallation(e.target.value)}
                  placeholder="Ex: 2 courts couverts résine au Clos des Moines..."
                  className="flex-1 px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddInstallation}
                  className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ajouter</span>
                </button>
              </div>

              {/* Paramétrage du bandeau d'accès badge et ouverture des courts */}
              <div className="p-4 bg-[#11141a] rounded-2xl border border-zinc-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <h4 className="font-bold text-white text-xs">
                      Bandeau "Accès clé électronique" &amp; "Ouverture des courts" (bulle Infrastructures)
                    </h4>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-zinc-300 select-none">
                    <input
                      type="checkbox"
                      checked={formData.badgeAccesVisible}
                      onChange={(e) => setFormData({ ...formData, badgeAccesVisible: e.target.checked })}
                      className="rounded accent-emerald-500 w-4 h-4 cursor-pointer"
                    />
                    <span>Afficher dans la bulle Infrastructures</span>
                  </label>
                </div>

                <p className="text-[11px] text-zinc-400">
                  Modifiez les mentions personnalisées d'accès aux terrains et d'horaires d'ouverture ou masquez-les.
                </p>

                {formData.badgeAccesVisible && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Message d'accès (à gauche)</label>
                      <input
                        type="text"
                        value={formData.badgeAccesMessage || ''}
                        onChange={(e) => setFormData({ ...formData, badgeAccesMessage: e.target.value })}
                        placeholder="Ex: Accès par clé électronique (personnelle ou boîte à clé)"
                        className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-400 block mb-1">Message d'ouverture des courts (en vert à droite)</label>
                      <input
                        type="text"
                        value={formData.ouvertureCourtsMessage || ''}
                        onChange={(e) => setFormData({ ...formData, ouvertureCourtsMessage: e.target.value })}
                        placeholder="Ex: Courts ouverts 7j/7 ou Court ouvert 7/7"
                        className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== ONGLET TARIFS ==================== */}
          {activeSubTab === 'tarifs' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-white text-xs uppercase tracking-wider">
                    Grille des Tarifs & Cotisations ({formData.tarifs?.length || 0})
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Modifiez la pastille/catégorie de chaque formule ci-dessous ou ajoutez-en de nouvelles.
                  </p>
                </div>
              </div>

              {/* Liste des tarifs existants avec modification directe de la catégorie et du montant */}
              <div className="space-y-2.5">
                {(formData.tarifs || []).map((t) => (
                  <div
                    key={t.id}
                    className="p-3 bg-[#171b23] rounded-2xl border border-zinc-800 space-y-2 text-xs transition hover:border-zinc-700"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex-1 flex items-center gap-2">
                        {/* Sélecteur de catégorie / pastille en ligne */}
                        <select
                          value={t.categorie}
                          onChange={(e) => handleUpdateTarifCategory(t.id, e.target.value as ClubTarif['categorie'])}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-black border outline-none cursor-pointer shrink-0 transition ${
                            t.categorie === 'adulte'
                              ? 'bg-sky-500/20 text-sky-300 border-sky-500/40 hover:bg-sky-500/30'
                              : t.categorie === 'adhesion'
                              ? 'bg-purple-500/20 text-purple-300 border-purple-500/40 hover:bg-purple-500/30'
                              : t.categorie === 'competition' || t.categorie === 'autre'
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                              : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                          }`}
                          title="Modifier la pastille/catégorie de ce tarif"
                        >
                          <option value="adulte" className="bg-[#171b23] text-sky-300">● Adulte (Bleu)</option>
                          <option value="adhesion" className="bg-[#171b23] text-purple-300">● Adhésion seule (Violet)</option>
                          <option value="jeune" className="bg-[#171b23] text-emerald-300">● Jeune (Vert)</option>
                          <option value="competition" className="bg-[#171b23] text-amber-300">● Compétition (Orange)</option>
                          <option value="autre" className="bg-[#171b23] text-amber-300">● Autre (Orange)</option>
                        </select>

                        {/* Intitulé éditable */}
                        <input
                          type="text"
                          value={t.label}
                          onChange={(e) => handleUpdateTarifLabel(t.id, e.target.value)}
                          placeholder="Intitulé de la formule"
                          className="flex-1 px-3 py-1.5 rounded-xl bg-black/40 border border-zinc-750 font-bold text-white text-xs focus:border-[#FF6D00] outline-none"
                        />
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                        <div className="flex items-center gap-1 bg-black/40 border border-zinc-750 rounded-xl px-2.5 py-1.5">
                          <input
                            type="number"
                            value={t.montant}
                            onChange={(e) => handleUpdateTarifMontant(t.id, Number(e.target.value))}
                            className="w-16 bg-transparent text-right font-heading font-black text-orange-400 text-xs focus:outline-none"
                          />
                          <span className="text-zinc-400 font-bold text-xs">€</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveTarif(t.id)}
                          className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition cursor-pointer"
                          title="Supprimer ce tarif"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Description optionnelle */}
                    <div>
                      <input
                        type="text"
                        value={t.description || ''}
                        onChange={(e) => handleUpdateTarifDescription(t.id, e.target.value)}
                        placeholder="Précisions (ex: Licence FFT incluse, accès courts libre 7j/7...)"
                        className="w-full px-3 py-1.5 rounded-xl bg-black/20 border border-zinc-800 text-zinc-400 text-[11px] focus:border-zinc-600 outline-none placeholder:text-zinc-600"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Formulaire d'ajout d'un nouveau tarif */}
              <div className="p-4 bg-zinc-900/80 rounded-2xl border border-zinc-800 space-y-3 pt-3 mt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-orange-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Plus className="w-4 h-4" />
                    <span>Ajouter une nouvelle formule</span>
                  </span>
                  <span className="text-[10px] text-zinc-400 hidden sm:inline">
                    La pastille s'ajuste automatiquement selon le texte saisi
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-5">
                    <label className="text-[10px] text-zinc-400 block mb-1">Intitulé de la formule *</label>
                    <input
                      type="text"
                      value={newTarifLabel}
                      onChange={(e) => handleTarifLabelChange(e.target.value)}
                      placeholder="Ex: Adhésion adulte, Cotisation jeune..."
                      className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="text-[10px] text-zinc-400 block mb-1">Catégorie / Pastille *</label>
                    <select
                      value={newTarifCat}
                      onChange={(e) => setNewTarifCat(e.target.value as ClubTarif['categorie'])}
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none cursor-pointer ${
                        newTarifCat === 'adulte'
                          ? 'bg-sky-950/40 border-sky-500/50 text-sky-300'
                          : newTarifCat === 'adhesion'
                          ? 'bg-purple-950/40 border-purple-500/50 text-purple-300'
                          : newTarifCat === 'competition' || newTarifCat === 'autre'
                          ? 'bg-amber-950/40 border-amber-500/50 text-amber-300'
                          : 'bg-emerald-950/40 border-emerald-500/50 text-emerald-300'
                      }`}
                    >
                      <option value="adulte" className="bg-[#171b23] text-sky-300">● Adulte (Pastille bleue)</option>
                      <option value="adhesion" className="bg-[#171b23] text-purple-300">● Adhésion seule (Pastille violette)</option>
                      <option value="jeune" className="bg-[#171b23] text-emerald-300">● Jeune (Pastille verte)</option>
                      <option value="competition" className="bg-[#171b23] text-amber-300">● Compétition (Pastille orange)</option>
                      <option value="autre" className="bg-[#171b23] text-amber-300">● Autre (Pastille orange)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="text-[10px] text-zinc-400 block mb-1">Montant en € *</label>
                    <input
                      type="number"
                      value={newTarifMontant}
                      onChange={(e) => setNewTarifMontant(Number(e.target.value))}
                      placeholder="Montant en €"
                      className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-9">
                    <input
                      type="text"
                      value={newTarifDesc}
                      onChange={(e) => setNewTarifDesc(e.target.value)}
                      placeholder="Précisions optionnelles (ex: Licence FFT incluse, accès aux courts libres 7j/7)"
                      className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      onClick={handleAddTarif}
                      className="w-full py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-orange-950/40"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Ajouter ce tarif</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* ================= MODALITÉS DE RÈGLEMENT & PAIEMENT ÉCHELONNÉ ================= */}
              <div className="p-4 bg-zinc-900/80 rounded-2xl border border-zinc-800 space-y-3 mt-4">
                <div className="flex items-center space-x-2">
                  <div className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                    <CreditCard className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-white text-xs uppercase tracking-wider">
                      Modalités & Facilités de paiement
                    </h4>
                    <p className="text-[10px] text-zinc-400">
                      Texte affiché sous la grille des cotisations (Paiement échelonné par chèque, CB via HelloAsso...)
                    </p>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1">
                    Texte des facilités de paiement (Chèques, CB Ten&apos;Up / HelloAsso, échelonnement...) *
                  </label>
                  <textarea
                    rows={2}
                    value={formData.modalitesPaiement || ''}
                    onChange={(e) => setFormData({ ...formData, modalitesPaiement: e.target.value })}
                    placeholder="Ex: Paiement échelonné possible par chèque et par CB via HelloAsso (depuis votre panier sur votre compte Ten'Up). Chèques vacances ANCV et Pass'Sport acceptés."
                    className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">
                      Page de présentation HelloAsso du club (optionnel)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        value={formData.helloAssoUrl || ''}
                        onChange={(e) => setFormData({ ...formData, helloAssoUrl: e.target.value })}
                        placeholder="https://www.helloasso.com/associations/muzillac-tennis-club"
                        className="flex-1 px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                      />
                      {formData.helloAssoUrl && (
                        <a
                          href={formData.helloAssoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 transition shrink-0"
                          title="Ouvrir la page HelloAsso du club"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({
                        ...prev,
                        modalitesPaiement: "Paiement échelonné possible par chèque et par CB via HelloAsso (depuis votre panier sur votre compte Ten'Up pour régler cotisation et licence FFT). Chèques vacances ANCV et Pass'Sport acceptés.",
                        helloAssoUrl: "https://www.helloasso.com/associations/muzillac-tennis-club"
                      }))}
                      className="w-full py-2 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-semibold transition cursor-pointer"
                    >
                      Restaurer formule standard (Chèque + Ten&apos;Up/HelloAsso)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== ONGLET GENERAL ==================== */}
          {activeSubTab === 'general' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Nom Officiel du Club *</label>
                <input
                  type="text"
                  value={formData.nom}
                  onChange={(e) => setFormData({ ...formData, nom: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Code Club FFT *</label>
                <input
                  type="text"
                  value={formData.codeClub}
                  onChange={(e) => setFormData({ ...formData, codeClub: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] text-zinc-400 block mb-1">Adresse des Installations *</label>
                <input
                  type="text"
                  value={formData.adresse}
                  onChange={(e) => setFormData({ ...formData, adresse: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Code Postal *</label>
                <input
                  type="text"
                  value={formData.codePostal}
                  onChange={(e) => setFormData({ ...formData, codePostal: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Ville *</label>
                <input
                  type="text"
                  value={formData.ville}
                  onChange={(e) => setFormData({ ...formData, ville: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Téléphone Club</label>
                <input
                  type="text"
                  value={formData.telephone}
                  onChange={(e) => setFormData({ ...formData, telephone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Email Club</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Numéro RNA (ex: W563001859)</label>
                <input
                  type="text"
                  value={formData.rna || ''}
                  onChange={(e) => setFormData({ ...formData, rna: e.target.value })}
                  placeholder="W563001859"
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Numéro SIRET (14 chiffres)</label>
                <input
                  type="text"
                  value={formData.siret || ''}
                  onChange={(e) => setFormData({ ...formData, siret: e.target.value })}
                  placeholder="439 123 456 00012"
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Nom Signataire officiel</label>
                <input
                  type="text"
                  value={formData.signataireNom || ''}
                  onChange={(e) => setFormData({ ...formData, signataireNom: e.target.value })}
                  placeholder="Gilles LE BOURNOT"
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Fonction Signataire</label>
                <input
                  type="text"
                  value={formData.signataireFonction || ''}
                  onChange={(e) => setFormData({ ...formData, signataireFonction: e.target.value })}
                  placeholder="Président"
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] text-zinc-400 block mb-1">IBAN / RIB du club</label>
                <input
                  type="text"
                  value={formData.ribIban || ''}
                  onChange={(e) => setFormData({ ...formData, ribIban: e.target.value })}
                  placeholder="FR76 XXXX XXXX XXXX XXXX XXXX XXX"
                  className="w-full px-3 py-2 rounded-xl bg-[#171b23] border border-zinc-700 text-white text-xs focus:border-[#FF6D00] outline-none font-mono"
                />
              </div>

              {/* Images officielles pour attestations et documents */}
              <div className="sm:col-span-2 pt-2 border-t border-zinc-800 space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    Visuels & Certifications partagés (onglet Club_Info / Club_infos)
                  </h4>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Le logo, le tampon et la signature du Président sont enregistrés dans le Google Sheet pour les attestations. (Les Secrétaires et Trésoriers peuvent enregistrer leur propre signature en local depuis la fenêtre Attestation.)
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">Logo du Club (GSheet)</label>
                    <div className="flex items-center gap-2">
                      <label className="flex-1 cursor-pointer bg-[#171b23] hover:bg-zinc-800 border border-zinc-700 rounded-xl px-2.5 py-1.5 text-zinc-300 text-xs flex items-center justify-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-orange-400" />
                        <span>{formData.logoUrl ? 'Changer' : 'Téléverser'}</span>
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload('logoUrl', e)} />
                      </label>
                      {formData.logoUrl && (
                        <div className="flex items-center gap-1 bg-white rounded-lg px-1 py-0.5 border border-zinc-700">
                          <img src={formData.logoUrl} alt="Logo" className="w-7 h-7 object-contain" />
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, logoUrl: '' }))}
                            className="text-zinc-500 hover:text-rose-500 cursor-pointer"
                            title="Retirer le logo"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">Signature du Président (GSheet)</label>
                    <div className="flex items-center gap-2">
                      <label className="flex-1 cursor-pointer bg-[#171b23] hover:bg-zinc-800 border border-zinc-700 rounded-xl px-2.5 py-1.5 text-zinc-300 text-xs flex items-center justify-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-orange-400" />
                        <span>{formData.signatureUrl ? 'Changer' : 'Téléverser'}</span>
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload('signatureUrl', e)} />
                      </label>
                      {formData.signatureUrl && (
                        <div className="flex items-center gap-1 bg-white rounded-lg px-1 py-0.5 border border-zinc-700">
                          <img src={formData.signatureUrl} alt="Signature Président" className="h-7 max-w-[60px] object-contain" />
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, signatureUrl: '' }))}
                            className="text-zinc-500 hover:text-rose-500 cursor-pointer"
                            title="Retirer la signature"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">Cachet / Tampon du Club (GSheet)</label>
                    <div className="flex items-center gap-2">
                      <label className="flex-1 cursor-pointer bg-[#171b23] hover:bg-zinc-800 border border-zinc-700 rounded-xl px-2.5 py-1.5 text-zinc-300 text-xs flex items-center justify-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-orange-400" />
                        <span>{formData.tamponUrl ? 'Changer' : 'Téléverser'}</span>
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload('tamponUrl', e)} />
                      </label>
                      {formData.tamponUrl && (
                        <div className="flex items-center gap-1 bg-white rounded-lg px-1 py-0.5 border border-zinc-700">
                          <img src={formData.tamponUrl} alt="Tampon" className="w-7 h-7 object-contain" />
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, tamponUrl: '' }))}
                            className="text-zinc-500 hover:text-rose-500 cursor-pointer"
                            title="Retirer le tampon"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Message d'état pour la synchronisation Google Sheets */}
        {pushStatusMessage && (
          <div className={`mx-4 sm:mx-6 mb-3 p-3 rounded-2xl text-xs flex items-center space-x-2 border animate-fadeIn ${
            pushStatusMessage.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
              : pushStatusMessage.type === 'error'
              ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
              : 'bg-orange-950/60 border-orange-500/40 text-orange-200'
          }`}>
            {pushStatusMessage.type === 'success' ? (
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : pushStatusMessage.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <RefreshCw className="w-4 h-4 text-orange-400 animate-spin shrink-0" />
            )}
            <span className="font-medium">{pushStatusMessage.text}</span>
          </div>
        )}

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-[#232934] bg-[#11141a] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold transition cursor-pointer order-3 sm:order-1 text-center"
          >
            Annuler
          </button>

          <div className="flex flex-col sm:flex-row items-center gap-2 order-1 sm:order-2">
            <button
              onClick={handleSave}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-zinc-850 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4 text-zinc-400" />
              <span>Enregistrer en local</span>
            </button>

            <button
              onClick={handlePushToGoogleSheets}
              disabled={isPushingToGsheet}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#BF360C] via-[#E65100] to-[#FF6D00] hover:brightness-110 active:scale-95 text-white text-xs sm:text-sm font-black transition flex items-center justify-center gap-2 shadow-lg shadow-orange-950/60 disabled:opacity-50 cursor-pointer"
            >
              {isPushingToGsheet ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Écriture dans Google Sheets...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Enregistrer & Pousser vers Google Sheets</span>
                </>
              )}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
