import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  MessageSquare,
  Mail,
  Copy,
  Check,
  AlertCircle,
  Building,
  Landmark,
  FileDown,
} from 'lucide-react';
import { Adherent, ClubInfo } from '../types/tennis';
import { buildSmsHref, toSmsRecipient } from '../utils/phoneUtils';
import {
  CLUB_RIB,
  RELANCE_TEMPLATE_META,
  RIB_PDF_PATH,
  buildDepotMailboxNote,
  buildRelanceEmailBody,
  buildRelanceEmailSubject,
  buildRelanceSms,
  detectRelanceTemplateType,
  formatMontantEur,
  getClubModalitesStrict,
  getEffectiveClubIban,
} from '../utils/relanceTemplates';

interface RelanceModalProps {
  adherent: Adherent;
  clubInfo: ClubInfo;
  onClose: () => void;
}

export const RelanceModal: React.FC<RelanceModalProps> = ({
  adherent,
  clubInfo,
  onClose,
}) => {
  const templateType = useMemo(() => detectRelanceTemplateType(adherent), [adherent]);
  const [activeTab, setActiveTab] = useState<'sms' | 'email'>('sms');
  const [copied, setCopied] = useState(false);
  const [copiedIban, setCopiedIban] = useState(false);

  const montantStr = formatMontantEur(adherent.soldeDu);
  const iban = getEffectiveClubIban(clubInfo);
  const modalitesStrict = getClubModalitesStrict(clubInfo);

  const smsText = useMemo(
    () => buildRelanceSms(adherent, clubInfo, templateType),
    [adherent, clubInfo, templateType]
  );

  const mailSubject = useMemo(
    () => buildRelanceEmailSubject(templateType),
    [templateType]
  );

  const mailBody = useMemo(
    () => buildRelanceEmailBody(adherent, clubInfo, templateType),
    [adherent, clubInfo, templateType]
  );

  const currentText = activeTab === 'sms' ? smsText : mailBody;
  const smsRecipient = toSmsRecipient(adherent.telephonePortable);

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(currentText);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleCopyIban = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(iban);
    }
    setCopiedIban(true);
    setTimeout(() => setCopiedIban(false), 2200);
  };

  const modalContent = (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-xl bg-[#141820] text-zinc-100 rounded-3xl border border-[#272e3b] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-[#171c26] border-b border-[#252c3a] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center font-bold shrink-0">
              <AlertCircle className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-heading font-black text-white text-base sm:text-lg">
                  Relance de Cotisation
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-rose-500/20 text-rose-300 border border-rose-500/40 tabular-nums">
                  Dû : {montantStr} €
                </span>
              </div>
              <p className="text-xs text-zinc-400 truncate">
                {adherent.nomPrenom} • {RELANCE_TEMPLATE_META[templateType].label}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Onglets SMS / Email */}
        <div className="px-4 py-2.5 bg-[#11141c] border-b border-[#212734] flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex bg-[#191e29] p-1 rounded-xl border border-zinc-800">
            <button
              type="button"
              onClick={() => setActiveTab('sms')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'sms'
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
              <span>SMS ({adherent.telephonePortable || 'Non renseigné'})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('email')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'email'
                  ? 'bg-orange-500/25 text-orange-200 border border-orange-400/50 shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Mail className="w-3.5 h-3.5 text-orange-400" />
              <span>Email ({adherent.email || 'Non renseigné'})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-zinc-400" />
            )}
            <span>{copied ? 'Texte copié !' : 'Copier'}</span>
          </button>
        </div>

        {/* Corps scrollable */}
        <div className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-4">
          {activeTab === 'email' && (
            <div className="p-3 bg-[#10131a] border border-zinc-800 rounded-xl text-xs">
              <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px] block mb-0.5">
                Objet :
              </span>
              <span className="text-zinc-100 font-semibold">{mailSubject}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">
              {activeTab === 'sms'
                ? "Message SMS prêt à l'envoi (avec lien RIB) :"
                : 'Corps du message email (avec RIB complet) :'}
            </label>
            <div className="w-full bg-[#0d0f14] border border-zinc-800 rounded-2xl p-3.5 sm:p-4 text-xs sm:text-sm text-zinc-200 font-mono leading-relaxed whitespace-pre-wrap select-all break-words">
              {currentText}
            </div>
          </div>

          {/* RIB du club (données de virement) */}
          <div className="p-3.5 bg-[#171c26] rounded-xl border border-sky-500/25 text-xs text-zinc-300 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sky-200 font-bold">
                <Landmark className="w-4 h-4 text-sky-400 shrink-0" />
                <span>RIB du club (virement)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyIban}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  {copiedIban ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3 text-zinc-400" />
                  )}
                  <span>{copiedIban ? 'IBAN copié' : 'Copier IBAN'}</span>
                </button>
                <a
                  href={RIB_PDF_PATH}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-400/40 text-[11px] font-bold flex items-center gap-1"
                >
                  <FileDown className="w-3 h-3" />
                  <span>RIB PDF</span>
                </a>
              </div>
            </div>
            <div className="text-[11px] text-zinc-400 font-mono space-y-0.5">
              <div>Titulaire : <span className="text-zinc-200">{CLUB_RIB.titulaire}</span></div>
              <div>IBAN : <span className="text-zinc-100 select-all">{iban}</span></div>
              <div>BIC : <span className="text-zinc-200 select-all">{CLUB_RIB.bic}</span></div>
            </div>
          </div>

          {/* Modalités de règlement issues strictement d'Infos Club */}
          <div className="p-3.5 bg-[#171c26] rounded-xl border border-zinc-800/80 text-xs text-zinc-400 space-y-1.5">
            <div className="flex items-center gap-2 text-zinc-200 font-bold">
              <Building className="w-3.5 h-3.5 text-orange-400" />
              <span>Modalités de règlement :</span>
            </div>
            <p className="text-[11px] text-zinc-300 leading-relaxed whitespace-pre-wrap">
              {modalitesStrict ||
                'Aucune modalité de paiement renseignée dans Infos Club.'}
            </p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {buildDepotMailboxNote()}
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-[#171c26] border-t border-[#252c3a] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold transition cursor-pointer"
          >
            Fermer
          </button>

          <div className="flex items-center gap-2">
            {activeTab === 'sms' && smsRecipient && (
              <a
                href={buildSmsHref([smsRecipient], smsText)}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black transition flex items-center gap-1.5 shadow-md shadow-sky-950/40 cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Ouvrir appli SMS</span>
              </a>
            )}

            {activeTab === 'email' && adherent.email && (
              <a
                href={`mailto:${adherent.email}?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(mailBody)}`}
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-black transition flex items-center gap-1.5 shadow-md shadow-orange-950/40 cursor-pointer"
              >
                <Mail className="w-4 h-4" />
                <span>Ouvrir client Mail</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
