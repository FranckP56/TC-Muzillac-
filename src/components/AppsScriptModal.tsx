import React, { useState } from 'react';
import { 
  X, 
  Copy, 
  Check, 
  FileCode2, 
  FileText, 
  ExternalLink, 
  HelpCircle,
  Shield,
  Download
} from 'lucide-react';

interface AppsScriptModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AppsScriptModal: React.FC<AppsScriptModalProps> = ({ isOpen, onClose }) => {
  const [activeFile, setActiveFile] = useState<'codegs' | 'guide' | 'bareme'>('codegs');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const CODE_GS_CONTENT = `/**
 * =========================================================================
 * MUZILLAC TENNIS CLUB (TCM) - GOOGLE APPS SCRIPT BACKEND
 * Fichier : Code.gs (Millésime FFT 2027)
 * =========================================================================
 */

const SHEET_ADHERENTS = 'Adhérents';
const SHEET_RENCONTRES = 'Rencontres';

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'getAll';
  var result = {};

  try {
    if (action === 'getAll' || action === 'all') {
      result = {
        success: true,
        adherents: getSheetRawValues('Adhérents'),
        rencontres: getSheetRawValues('Rencontres'),
        compositions: getSheetRawValues('Compositions_Equipes'),
        bureau: getSheetRawValues('Bureau_Profs'),
        installations: getSheetRawValues('Installations'),
        tarifs: getSheetRawValues('Cotisations_Tarifs'),
        troc: getSheetRawValues('Troc_Annonces'),
        gosport: getSheetRawValues('Partenaire_GOSport'),
        partenaires: getSheetRawValues('Partenaires'),
        evenements: getSheetRawValues('Evenements_Club'),
        coursGroupes: getSheetRawValues('Cours_Groupes'),
        datesCalendrier: getSheetRawValues('DatesCalendrier'),
        disponibilites: getSheetRawValues('Disponibilites_Rencontres'),
        indisponibilitesJoueurs: getSheetRawValues('Indisponibilites_Joueurs'),
        clubInfo: getClubInfoSheetValues()
      };
    } else if (action === 'getAdherents' || action === 'adherents') {
      result = { success: true, data: getSheetRawValues('Adhérents') };
    } else if (action === 'getRencontres' || action === 'rencontres') {
      result = { success: true, data: getSheetRawValues('Rencontres') };
    } else if (action === 'getTroc' || action === 'troc') {
      result = { success: true, data: getSheetRawValues('Troc_Annonces') };
    } else if (action === 'getGoSport' || action === 'gosport') {
      result = { success: true, data: getSheetRawValues('Partenaire_GOSport') };
    } else if (action === 'getPartenaires' || action === 'partenaires') {
      result = { success: true, data: getSheetRawValues('Partenaires') };
    } else if (action === 'getEvenements' || action === 'evenements') {
      result = { success: true, data: getSheetRawValues('Evenements_Club') };
    } else if (action === 'getCoursGroupes' || action === 'coursGroupes') {
      result = { success: true, data: getSheetRawValues('Cours_Groupes') };
    } else if (action === 'getDatesCalendrier' || action === 'datesCalendrier') {
      result = { success: true, data: getSheetRawValues('DatesCalendrier') };
    } else if (action === 'getDisponibilites' || action === 'disponibilites') {
      result = { success: true, data: getSheetRawValues('Disponibilites_Rencontres') };
    } else if (action === 'getIndisponibilites' || action === 'indisponibilitesJoueurs') {
      result = { success: true, data: getSheetRawValues('Indisponibilites_Joueurs') };
    } else if (action === 'getClubInfo' || action === 'clubinfo') {
      result = { success: true, data: getClubInfoSheetValues() };
    } else {
      result = { success: false, error: "Action inconnue : " + action };
    }
  } catch (err) {
    result = { success: false, error: err.toString() };
  }

  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var raw = e && e.postData ? e.postData.contents : '';
    var json = raw ? JSON.parse(raw) : {};
    var action = json.action || (e && e.parameter ? e.parameter.action : '');

    if (action === 'saveComposition') {
      return handleSaveComposition(json);
    } else if (action === 'saveClubInfo') {
      return handleSaveClubInfo(json);
    } else if (action === 'saveTrocAnnonce') {
      return handleSaveTrocAnnonce(json);
    } else if (action === 'updateTrocStatut' || action === 'deleteTrocAnnonce') {
      return handleUpdateTrocStatut(json);
    } else if (action === 'saveGoSportOffre') {
      return handleSaveGoSportOffre(json);
    } else if (action === 'deleteGoSportOffre') {
      return handleDeleteGoSportOffre(json);
    } else if (action === 'savePartenaire') {
      return handleSavePartenaire(json);
    } else if (action === 'deletePartenaire') {
      return handleDeletePartenaire(json);
    } else if (action === 'saveEvenement') {
      return handleSaveEvenement(json);
    } else if (action === 'deleteEvenement') {
      return handleDeleteEvenement(json);
    } else if (action === 'saveCoursGroupe') {
      return handleSaveCoursGroupe(json);
    } else if (action === 'deleteCoursGroupe') {
      return handleDeleteCoursGroupe(json);
    } else if (action === 'requestAdherentOtp') {
      return handleRequestAdherentOtp(json);
    } else if (action === 'verifyAdherentOtp') {
      return handleVerifyAdherentOtp(json);
    } else if (action === 'updateMinorParent') {
      return handleUpdateMinorParent(json);
    } else if (action === 'logoutAdherentSession') {
      return handleLogoutAdherentSession(json);
    } else if (action === 'savePushSubscription') {
      return createJsonResponse(handleSavePushSubscription(json));
    } else if (action === 'deletePushSubscription') {
      return createJsonResponse(handleDeletePushSubscription(json));
    } else if (action === 'deletePushSubscriptions') {
      return createJsonResponse(handleDeletePushSubscriptions(json));
    } else if (action === 'getPushSubscriptions') {
      return createJsonResponse(handleGetPushSubscriptions(json));
    } else if (action === 'verifyAdherentPushContext') {
      return createJsonResponse(handleVerifyAdherentPushContext(json));
    } else if (action === 'verifyAdherentAbsenceContext') {
      return createJsonResponse(handleVerifyAdherentAbsenceContext(json));
    } else if (action === 'verifyAdherentMatchContext') {
      return createJsonResponse(handleVerifyAdherentMatchContext(json));
    } else if (action === 'saveAdherentDisponibilite') {
      return createJsonResponse(handleSaveAdherentDisponibilite(json));
    } else if (action === 'saveCaptainDisponibilite') {
      return createJsonResponse(handleSaveCaptainDisponibilite(json));
    } else if (action === 'saveAdherentIndisponibilite') {
      return createJsonResponse(handleSaveAdherentIndisponibilite(json));
    } else if (action === 'deleteAdherentIndisponibilite') {
      return createJsonResponse(handleDeleteAdherentIndisponibilite(json));
    } else {
      return createJsonResponse({ success: false, error: 'Action inconnue : ' + action });
    }
  } catch (err) {
    return createJsonResponse({ success: false, error: err.toString() });
  }
}

function createJsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSheetRawValues(sheetName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  return sheet.getDataRange().getValues();
}

function getClubInfoSheet(ss) {
  var names = ['Club_Info', 'Club_infos', 'Club_Infos'];
  for (var i = 0; i < names.length; i++) {
    var s = ss.getSheetByName(names[i]);
    if (s) return s;
  }
  return null;
}

function getClubInfoSheetValues() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getClubInfoSheet(ss);
  if (!sheet) return [];
  return sheet.getDataRange().getValues();
}

function handleSaveComposition(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Compositions_Equipes');
  var expectedHeaders = [
    "ID Rencontre", "Date Rencontre", "Numéro Équipe", "Homologation", "Catégorie", "Sexe",
    "Club Accueil", "Club Visiteur", "Poste", "Nom Prénom Joueur", "N° Licence", "Classement Gelé au Match",
    "Date Naissance", "Âge Sportif", "Type Licence", "Heure Début", "Lieu Rencontre", "Nombre Courts",
    "Date Enregistrement", "Validé par Capitaine", "Ordre des Matchs", "Heures Rotations"
  ];
  if (!sheet) {
    sheet = ss.insertSheet('Compositions_Equipes');
    sheet.appendRow(expectedHeaders);
  }

  var matchId = payload.rencontreId;
  var rows = sheet.getDataRange().getValues();
  var keepRows = [];
  var headerRow = [];
  if (rows.length > 0) {
    headerRow = rows[0].slice();
    while (headerRow.length > 0 && String(headerRow[headerRow.length - 1] || '').trim() === '') {
      headerRow.pop();
    }
    while (headerRow.length < expectedHeaders.length) {
      headerRow.push(expectedHeaders[headerRow.length]);
    }
    headerRow[20] = expectedHeaders[20];
    headerRow[21] = expectedHeaders[21];
    keepRows.push(headerRow);
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() !== String(matchId || '').trim()) {
        var r = rows[i].slice(0, headerRow.length);
        while (r.length < headerRow.length) r.push('');
        keepRows.push(r);
      }
    }
  } else {
    headerRow = expectedHeaders.slice();
    keepRows.push(headerRow);
  }

  var slots = payload.slots || [];
  var nowStr = payload.dateValidation || new Date().toISOString();
  var ordreJson = JSON.stringify(payload.ordreMatchs || (payload.composition && payload.composition.ordreMatchs) || []);
  var rotationsJson = JSON.stringify(payload.heuresRotations || (payload.composition && payload.composition.heuresRotations) || {});

  function padRow(rowArr) {
    while (rowArr.length < headerRow.length) rowArr.push('');
    return rowArr.slice(0, headerRow.length);
  }

  if (slots.length === 0) {
    keepRows.push(padRow([
      matchId,
      payload.dateRencontre || '',
      payload.numeroEquipe || '',
      payload.libelleHomologation || '',
      payload.categorieAgeHomologation || '',
      payload.sexeHomologation || '',
      payload.clubAccueilNom || '',
      payload.clubVisiteurNom || '',
      'Logistique & Ordre',
      '',
      '',
      '',
      '',
      '',
      '',
      payload.heureDebut || '09:00',
      payload.lieuRencontre || 'Clos des Moines (Muzillac)',
      payload.nombreCourts || 2,
      nowStr,
      payload.valideParCapitaine ? 'OUI' : 'NON',
      ordreJson,
      rotationsJson
    ]));
  } else {
    for (var j = 0; j < slots.length; j++) {
      var s = slots[j];
      keepRows.push(padRow([
        matchId,
        payload.dateRencontre || '',
        payload.numeroEquipe || '',
        payload.libelleHomologation || '',
        payload.categorieAgeHomologation || '',
        payload.sexeHomologation || '',
        payload.clubAccueilNom || '',
        payload.clubVisiteurNom || '',
        s.poste || '',
        s.nomPrenom || '',
        s.licence || '',
        s.classementGele || 'NC',
        s.dateNaissance || '',
        s.ageSportif || '',
        s.typeLicence || '',
        payload.heureDebut || '09:00',
        payload.lieuRencontre || 'Clos des Moines (Muzillac)',
        payload.nombreCourts || 2,
        nowStr,
        payload.valideParCapitaine ? 'OUI' : 'NON',
        ordreJson,
        rotationsJson
      ]));
    }
  }

  sheet.clearContents();
  sheet.getRange(1, 1, keepRows.length, headerRow.length).setValues(keepRows);
  return createJsonResponse({ success: true, rowsSaved: slots.length || 1 });
}

function safeCellValue(val) {
  if (val === null || val === undefined) return '';
  var s = String(val);
  return s.length > 48000 ? s.substring(0, 48000) : s;
}

function handleSaveClubInfo(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var info = payload.clubInfo || payload || {};

  // 1. Mise à jour ou création de l'onglet Club_Info / Club_infos
  var cSheet = getClubInfoSheet(ss);
  if (!cSheet) {
    cSheet = ss.insertSheet('Club_Info');
    cSheet.setTabColor('#0284C7');
  }
  var cRows = [
    ["Paramètre", "Valeur"],
    ["Nom du Club", info.nom || "Muzillac Tennis Club"],
    ["Sigle", info.sigle || "TCM"],
    ["Ligue", info.ligue || "Ligue de Bretagne de Tennis"],
    ["Comité", info.comite || "Comité Départemental du Morbihan (56)"],
    ["Code Club", info.codeClub || "52 56 0212"],
    ["Adresse", info.adresse || "Complexe du Clos des Moines, 56190 Muzillac"],
    ["Code Postal", info.codePostal || "56190"],
    ["Ville", info.ville || "Muzillac"],
    ["Téléphone", info.telephone || ""],
    ["Email", info.email || "tennisclubmuzillac@gmail.com"],
    ["Site Web", info.siteWeb || "https://www.tennisclubmuzillac.fr"],
    ["Horaires Permanence", info.horairesPermanence || ""],
    ["Libellé Permanences Pédagogiques", info.permanencePedagogiqueLibelle || "Permanences pédagogiques"],
    ["Afficher Permanences Pédagogiques", info.permanencePedagogiqueVisible !== false ? "OUI" : "NON"],
    ["Message Accès Badge", info.badgeAccesMessage || "Accès par clé électronique (personnelle ou boîte à clé)"],
    ["Message Ouverture Courts", info.ouvertureCourtsMessage || "Courts ouverts 7j/7"],
    ["Afficher Accès Badge", info.badgeAccesVisible !== false ? "OUI" : "NON"],
    ["Modalités Paiement", info.modalitesPaiement || ""],
    ["Président", info.president || ""],
    ["Téléphone Président", info.presidentTelephone || ""],
    ["Email Président", info.presidentEmail || ""],
    ["Secrétaire", info.secretaire || ""],
    ["Téléphone Secrétaire", info.secretaireTelephone || ""],
    ["Email Secrétaire", info.secretaireEmail || ""],
    ["Trésorier", info.tresorier || ""],
    ["Téléphone Trésorier", info.tresorierTelephone || ""],
    ["Email Trésorier", info.tresorierEmail || ""],
    ["Logo URL", info.logoUrl || ""],
    ["Signature URL", info.signatureUrl || ""],
    ["Tampon Cachet URL", info.tamponUrl || ""],
    ["SIRET", info.siret || ""],
    ["Numéro RNA", info.rna || ""],
    ["Nom Signataire", info.signataireNom || info.president || ""],
    ["Fonction Signataire", info.signataireFonction || "Président"],
    ["IBAN / RIB", info.ribIban || ""]
  ];
  var sanitizedCRows = cRows.map(function(r) {
    return [r[0], safeCellValue(r[1])];
  });
  cSheet.clearContents();
  cSheet.getRange(1, 1, sanitizedCRows.length, 2).setValues(sanitizedCRows);

  // 2. Mise à jour de Bureau_Profs si l'onglet existe
  var bSheet = ss.getSheetByName('Bureau_Profs');
  if (bSheet && (info.president || info.secretaire || info.tresorier)) {
    var bRows = [
      ["Rôle / Fonction", "Nom Prénom", "Diplôme / Titre", "Téléphone", "Email", "Description / Missions"],
      ["Président", info.president || "", "Dirigeant", info.presidentTelephone || "", info.presidentEmail || "", "Direction du club"],
      ["Secrétaire", info.secretaire || "", "Dirigeante", info.secretaireTelephone || "", info.secretaireEmail || "", "Secrétariat et licences"],
      ["Trésorier", info.tresorier || "", "Dirigeant", info.tresorierTelephone || "", info.tresorierEmail || "", "Comptabilité et finances"]
    ];
    var profs = info.enseignants || [];
    for (var p = 0; p < profs.length; p++) {
      bRows.push(["Enseignant", profs[p].nomPrenom, profs[p].diplome, profs[p].telephone || "", profs[p].email || "", profs[p].description || ""]);
    }
    bSheet.clearContents();
    bSheet.getRange(1, 1, bRows.length, bRows[0].length).setValues(bRows);
  }

  return createJsonResponse({ success: true, rowsSaved: cRows.length });
}

function handleSaveTrocAnnonce(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Troc_Annonces');
  if (!sheet) {
    sheet = ss.insertSheet('Troc_Annonces');
    sheet.setTabColor('#E65100');
    sheet.appendRow([
      "ID", "Date Publication", "Titre", "Catégorie", "Taille / Pointure",
      "État", "Photo", "Prix (€)", "Contact Nom", "Téléphone", "Email", "Statut",
      "Photo 2", "Photo 3"
    ]);
    sheet.setFrozenRows(1);
  }
  var a = payload.annonce || payload || {};
  var hasExtraPhotos = Boolean((a.photoUrl2 && String(a.photoUrl2).trim()) || (a.photoUrl3 && String(a.photoUrl3).trim()));
  if (hasExtraPhotos) {
    var lastCol = sheet.getLastColumn();
    if (lastCol < 13) sheet.getRange(1, 13).setValue('Photo 2');
    if (lastCol < 14) sheet.getRange(1, 14).setValue('Photo 3');
  }
  var id = a.id || ('troc-' + new Date().getTime());
  var nowDate = Utilities.formatDate(new Date(), "GMT+1", "dd/MM/yyyy");
  sheet.appendRow([
    safeCellValue(id),
    safeCellValue(a.datePublication || nowDate),
    safeCellValue(a.titre || ''),
    safeCellValue(a.categorie || 'Raquettes'),
    safeCellValue(a.taillePointure || ''),
    safeCellValue(a.etat || 'Bon état'),
    safeCellValue(a.photoUrl || ''),
    Number(a.prix) || 0,
    safeCellValue(a.contactNom || ''),
    safeCellValue(a.contactTel || ''),
    safeCellValue(a.contactEmail || ''),
    safeCellValue(a.statut || 'Disponible'),
    safeCellValue(a.photoUrl2 || ''),
    safeCellValue(a.photoUrl3 || '')
  ]);
  return createJsonResponse({ success: true, id: id });
}

function handleUpdateTrocStatut(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Troc_Annonces');
  if (!sheet) return createJsonResponse({ success: false, error: 'Onglet Troc_Annonces introuvable.' });
  var id = String(payload.id || '').trim();
  var statut = String(payload.statut || 'Vendu').trim();
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      if (statut.toLowerCase() === 'supprimé' || statut.toLowerCase() === 'supprime') {
        sheet.deleteRow(i + 1);
      } else {
        sheet.getRange(i + 1, 12).setValue(statut);
      }
      return createJsonResponse({ success: true, id: id, statut: statut });
    }
  }
  return createJsonResponse({ success: false, error: 'Annonce introuvable.' });
}

function getGoSportColMap(headersRow) {
  var norm = headersRow.map(function(h) {
    return String(h || '').trim().toLowerCase();
  });
  function findCol(candidates, fallbackIdx) {
    for (var i = 0; i < norm.length; i++) {
      var h = norm[i];
      var compact = h.replace(/[\s_-]+/g, '');
      for (var c = 0; c < candidates.length; c++) {
        if (h === candidates[c] || compact === candidates[c].replace(/[\s_-]+/g, '')) {
          return i;
        }
      }
    }
    return fallbackIdx;
  }
  return {
    id: findCol(['id'], 0),
    reference: findCol(['référence', 'reference', 'ref', 'ref_magasin'], -1),
    referenceClean: findCol(['reference_fabricant_clean', 'référence_fabricant_clean', 'reference fabricant clean', 'reference_clean', 'ref_clean'], -1),
    nomProduit: findCol(['nom_produit', 'nom produit', 'nom'], 1),
    categorie: findCol(['categorie', 'catégorie'], 2),
    photoUrl: findCol(['photo_url', 'photo url', 'photo'], 3),
    photoUrl2: findCol(['photo_url_2', 'photo_url2', 'photo url 2', 'photo_2', 'photo 2'], -1),
    tarifMagasin: findCol(['tarif_magasin', 'tarif magasin'], 4),
    prixPromo: findCol(['prix_promo', 'prix promo'], 5),
    tarifAdherent: findCol(['tarif_adherent', 'tarif adhérent', 'tarif adherent'], 6),
    excluClub: findCol(['exclu_club', 'exclu club'], 7),
    taillesDispo: findCol(['tailles_dispo', 'tailles dispo', 'tailles'], 8),
    description: findCol(['description'], 9)
  };
}

function handleSaveGoSportOffre(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Partenaire_GOSport');
  if (!sheet) {
    sheet = ss.insertSheet('Partenaire_GOSport');
    sheet.setTabColor('#0284C7');
    sheet.appendRow([
      "ID", "Référence", "Reference_Fabricant_Clean", "Nom_Produit", "Categorie", "Photo_URL", "Photo_URL_2",
      "Tarif_Magasin", "Prix_Promo", "Tarif_Adherent", "Exclu_Club", "Tailles_Dispo", "Description"
    ]);
    sheet.setFrozenRows(1);
  }
  var o = payload.offre || payload || {};
  if (!o.nomProduit || !String(o.nomProduit).trim()) {
    return createJsonResponse({ success: false, error: 'Le nom du produit est obligatoire.' });
  }
  var id = String(o.id || ('gosport-' + new Date().getTime())).trim();
  var refMag = String(o.reference || '').trim();
  var refClean = String(o.referenceFabricantClean || '').trim();
  var nomTrim = String(o.nomProduit).trim();
  var excluFlag = (o.excluClub === true || String(o.excluClub || '').toUpperCase() === 'OUI') ? 'OUI' : 'NON';

  var rows = sheet.getDataRange().getValues();
  var headerRow = (rows[0] || []).slice();
  var cols = getGoSportColMap(headerRow);
  if (cols.photoUrl2 < 0 && o.photoUrl2 !== undefined && String(o.photoUrl2).trim() !== '') {
    var newColIdx = headerRow.length;
    headerRow.push('Photo_URL_2');
    sheet.getRange(1, newColIdx + 1).setValue('Photo_URL_2');
    cols.photoUrl2 = newColIdx;
  }
  var colCount = Math.max(headerRow.length, 10);

  var matchRowIdx = -1;
  for (var i = 1; i < rows.length; i++) {
    var rId = cols.id >= 0 ? String(rows[i][cols.id] || '').trim() : '';
    var rRef = cols.reference >= 0 ? String(rows[i][cols.reference] || '').trim() : '';
    var rNom = cols.nomProduit >= 0 ? String(rows[i][cols.nomProduit] || '').trim() : '';
    if ((rId && rId === id) || (refMag && rRef && rRef === refMag && rNom === nomTrim) || (!rId && rNom === nomTrim && (!refMag || rRef === refMag))) {
      matchRowIdx = i;
      break;
    }
  }

  var rowArr = matchRowIdx >= 1 ? rows[matchRowIdx].slice() : new Array(colCount).fill('');
  while (rowArr.length < colCount) rowArr.push('');

  if (cols.id >= 0) rowArr[cols.id] = safeCellValue(id);
  if (cols.reference >= 0 && (refMag || matchRowIdx === -1)) rowArr[cols.reference] = safeCellValue(refMag);
  if (cols.referenceClean >= 0 && (refClean || matchRowIdx === -1)) rowArr[cols.referenceClean] = safeCellValue(refClean);
  if (cols.nomProduit >= 0) rowArr[cols.nomProduit] = safeCellValue(nomTrim);
  if (cols.categorie >= 0) rowArr[cols.categorie] = safeCellValue(String(o.categorie || 'Équipement').trim());
  if (cols.photoUrl >= 0) rowArr[cols.photoUrl] = safeCellValue(String(o.photoUrl || '').trim());
  if (cols.photoUrl2 >= 0 && o.photoUrl2 !== undefined) rowArr[cols.photoUrl2] = safeCellValue(String(o.photoUrl2 || '').trim());
  if (cols.tarifMagasin >= 0) rowArr[cols.tarifMagasin] = o.tarifMagasin !== '' && o.tarifMagasin !== null && o.tarifMagasin !== undefined ? Number(o.tarifMagasin) : 0;
  if (cols.prixPromo >= 0) rowArr[cols.prixPromo] = o.prixPromo !== '' && o.prixPromo !== null && o.prixPromo !== undefined ? Number(o.prixPromo) : '';
  if (cols.tarifAdherent >= 0) rowArr[cols.tarifAdherent] = o.tarifAdherent !== '' && o.tarifAdherent !== null && o.tarifAdherent !== undefined ? Number(o.tarifAdherent) : '';
  if (cols.excluClub >= 0) rowArr[cols.excluClub] = excluFlag;
  if (cols.taillesDispo >= 0) rowArr[cols.taillesDispo] = safeCellValue(String(o.taillesDispo || '').trim());
  if (cols.description >= 0) rowArr[cols.description] = safeCellValue(String(o.description || '').trim());

  if (matchRowIdx >= 1) {
    sheet.getRange(matchRowIdx + 1, 1, 1, rowArr.length).setValues([rowArr]);
    return createJsonResponse({ success: true, id: id, updated: true });
  }
  sheet.appendRow(rowArr);
  return createJsonResponse({ success: true, id: id, created: true });
}

function handleDeleteGoSportOffre(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Partenaire_GOSport');
  if (!sheet) return createJsonResponse({ success: false, error: 'Onglet Partenaire_GOSport introuvable.' });
  var id = String(payload.id || '').trim();
  var ref = String(payload.reference || '').trim();
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return createJsonResponse({ success: false, error: 'Produit GO Sport introuvable.' });
  var cols = getGoSportColMap(rows[0]);
  for (var i = 1; i < rows.length; i++) {
    var rId = cols.id >= 0 ? String(rows[i][cols.id] || '').trim() : '';
    var rRef = cols.reference >= 0 ? String(rows[i][cols.reference] || '').trim() : '';
    if ((id && rId && rId === id) || (ref && rRef && rRef === ref)) {
      sheet.deleteRow(i + 1);
      return createJsonResponse({ success: true, id: id || ref });
    }
  }
  return createJsonResponse({ success: false, error: 'Produit GO Sport introuvable.' });
}

function handleSavePartenaire(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Partenaires');
  if (!sheet) {
    sheet = ss.insertSheet('Partenaires');
    sheet.setTabColor('#FF6D00');
    sheet.appendRow(["ID", "Nom", "Rôle", "Logo_URL", "Site_URL", "Ordre", "Actif"]);
    sheet.setFrozenRows(1);
  }
  var p = payload.partenaire || payload || {};
  if (!p.nom || !String(p.nom).trim()) {
    return createJsonResponse({ success: false, error: 'Le nom du partenaire est obligatoire.' });
  }
  var id = String(p.id || ('part-' + new Date().getTime())).trim();
  var nomTrim = String(p.nom).trim();
  var rows = sheet.getDataRange().getValues();
  var matchRowIdx = -1;
  for (var i = 1; i < rows.length; i++) {
    var rId = String(rows[i][0] || '').trim();
    var rNom = String(rows[i][1] || '').trim().toLowerCase();
    if ((rId && rId === id) || (rNom && rNom === nomTrim.toLowerCase())) {
      matchRowIdx = i;
      break;
    }
  }
  var rowArr = [
    safeCellValue(id),
    safeCellValue(nomTrim),
    safeCellValue(String(p.role || 'club').trim()),
    safeCellValue(String(p.logoUrl || '').trim()),
    safeCellValue(String(p.siteUrl || '').trim()),
    Number(p.ordre) || (matchRowIdx >= 1 ? matchRowIdx : rows.length),
    (p.actif === false || String(p.actif || '').toUpperCase() === 'NON') ? 'NON' : 'OUI'
  ];
  if (matchRowIdx >= 1) {
    sheet.getRange(matchRowIdx + 1, 1, 1, rowArr.length).setValues([rowArr]);
    return createJsonResponse({ success: true, id: id, updated: true });
  }
  sheet.appendRow(rowArr);
  return createJsonResponse({ success: true, id: id, created: true });
}

function handleDeletePartenaire(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Partenaires');
  if (!sheet) return createJsonResponse({ success: false, error: 'Onglet Partenaires introuvable.' });
  var id = String(payload.id || '').trim();
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      sheet.deleteRow(i + 1);
      return createJsonResponse({ success: true, id: id });
    }
  }
  return createJsonResponse({ success: false, error: 'Partenaire introuvable.' });
}

function ensureEvenementsSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Evenements_Club');
  var fullHeaders = [
    'ID', 'Titre', 'Type', 'Date_Debut', 'Date_Fin',
    'Heure_Debut', 'Heure_Fin', 'Lieu', 'Description',
    'Photo_URL', 'Affiche_URL', 'Lien_Inscription', 'Tarif_Info', 'Actif',
    'Remplace_Cours', 'Groupes_Concernes', 'Activite_Speciale'
  ];
  if (!sheet) {
    sheet = ss.insertSheet('Evenements_Club');
    sheet.setTabColor('#10B981');
    sheet.appendRow(fullHeaders);
    sheet.setFrozenRows(1);
  } else if (sheet.getLastColumn() < fullHeaders.length) {
    var curCols = Math.max(1, sheet.getLastColumn());
    var headerRow = sheet.getRange(1, 1, 1, curCols).getValues()[0];
    for (var c = headerRow.length; c < fullHeaders.length; c++) {
      sheet.getRange(1, c + 1).setValue(fullHeaders[c]);
    }
  }
  return sheet;
}

function handleSaveEvenement(payload) {
  var sheet = ensureEvenementsSheet();
  var ev = payload.evenement || payload || {};
  var titreTrim = String(ev.titre || '').trim();
  if (!titreTrim) return createJsonResponse({ success: false, error: "Le titre de l'évènement est obligatoire." });
  var id = String(ev.id || ('evt-' + Date.now())).trim();
  var rows = sheet.getDataRange().getValues();
  var matchRowIdx = -1;
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      matchRowIdx = i;
      break;
    }
  }
  var groupesStr = Array.isArray(ev.groupesConcernes)
    ? ev.groupesConcernes.join(', ')
    : String(ev.groupesConcernes || '').trim();
  var rowArr = [
    safeCellValue(id),
    safeCellValue(titreTrim),
    safeCellValue(String(ev.type || 'Animation').trim()),
    safeCellValue(String(ev.dateDebut || '').trim()),
    safeCellValue(String(ev.dateFin || '').trim()),
    safeCellValue(String(ev.heureDebut || '').trim()),
    safeCellValue(String(ev.heureFin || '').trim()),
    safeCellValue(String(ev.lieu || '').trim()),
    safeCellValue(String(ev.description || '').trim()),
    safeCellValue(String(ev.photoUrl || '').trim()),
    safeCellValue(String(ev.afficheUrl || '').trim()),
    safeCellValue(String(ev.lienInscription || '').trim()),
    safeCellValue(String(ev.tarifInfo || '').trim()),
    (ev.actif === false || String(ev.actif || '').toUpperCase() === 'NON') ? 'NON' : 'OUI',
    (ev.remplaceCours === true || String(ev.remplaceCours || '').toUpperCase() === 'OUI') ? 'OUI' : 'NON',
    safeCellValue(groupesStr),
    safeCellValue(String(ev.activiteSpeciale || '').trim())
  ];
  if (matchRowIdx >= 1) {
    sheet.getRange(matchRowIdx + 1, 1, 1, rowArr.length).setValues([rowArr]);
    return createJsonResponse({ success: true, id: id, updated: true });
  }
  sheet.appendRow(rowArr);
  return createJsonResponse({ success: true, id: id, created: true });
}

function handleDeleteEvenement(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Evenements_Club');
  if (!sheet) return createJsonResponse({ success: false, error: 'Onglet Evenements_Club introuvable.' });
  var id = String(payload.id || '').trim();
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      sheet.deleteRow(i + 1);
      return createJsonResponse({ success: true, id: id });
    }
  }
  return createJsonResponse({ success: false, error: 'Évènement introuvable.' });
}

function ensureCoursGroupesSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Cours_Groupes');
  if (!sheet) {
    sheet = ss.insertSheet('Cours_Groupes');
    sheet.setTabColor('#8B5CF6');
    sheet.appendRow([
      'ID', 'Groupe', 'Jour', 'Heure_Debut', 'Heure_Fin', 'Lieu',
      'Enseignants', 'Hors_Vacances', 'Date_Debut_Saison', 'Date_Fin_Saison', 'Description', 'Actif'
    ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function handleSaveCoursGroupe(payload) {
  var sheet = ensureCoursGroupesSheet();
  var cg = payload.coursGroupe || payload || {};
  var groupeTrim = String(cg.groupeNom || cg.groupe || '').trim();
  if (!groupeTrim) return createJsonResponse({ success: false, error: "Le nom du groupe est obligatoire." });
  var id = String(cg.id || ('cours-' + Date.now())).trim();
  var rows = sheet.getDataRange().getValues();
  var matchRowIdx = -1;
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      matchRowIdx = i;
      break;
    }
  }
  var enseignantsStr = Array.isArray(cg.enseignants) ? cg.enseignants.join(', ') : String(cg.enseignants || '').trim();
  var rowArr = [
    safeCellValue(id),
    safeCellValue(groupeTrim),
    safeCellValue(String(cg.jour || 'Mercredi').trim()),
    safeCellValue(String(cg.heureDebut || '').trim()),
    safeCellValue(String(cg.heureFin || '').trim()),
    safeCellValue(String(cg.lieu || '').trim()),
    safeCellValue(enseignantsStr),
    (cg.horsVacancesScolaires === false || String(cg.horsVacancesScolaires || '').toUpperCase() === 'NON') ? 'NON' : 'OUI',
    safeCellValue(String(cg.dateDebutSaison || '').trim()),
    safeCellValue(String(cg.dateFinSaison || '').trim()),
    safeCellValue(String(cg.description || '').trim()),
    (cg.actif === false || String(cg.actif || '').toUpperCase() === 'NON') ? 'NON' : 'OUI'
  ];
  if (matchRowIdx >= 1) {
    sheet.getRange(matchRowIdx + 1, 1, 1, rowArr.length).setValues([rowArr]);
    return createJsonResponse({ success: true, id: id, updated: true });
  }
  sheet.appendRow(rowArr);
  return createJsonResponse({ success: true, id: id, created: true });
}

function handleDeleteCoursGroupe(payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Cours_Groupes');
  if (!sheet) return createJsonResponse({ success: false, error: 'Onglet Cours_Groupes introuvable.' });
  var id = String(payload.id || '').trim();
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      sheet.deleteRow(i + 1);
      return createJsonResponse({ success: true, id: id });
    }
  }
  return createJsonResponse({ success: false, error: 'Groupe de cours introuvable.' });
}

function autoriserEnvoiEmails() {
  Logger.log("Quota e-mail restant aujourd'hui : " + MailApp.getRemainingDailyQuota());
}

function normalizePortalLicence(val) {
  return String(val || '').trim().toUpperCase().replace(/[\\s\\-\\.]+/g, '');
}

function extractPortalLicenceDigits(val) {
  return normalizePortalLicence(val).replace(/\\D/g, '').replace(/^0+/, '');
}

function licencesMatchPortal(a, b) {
  var normA = normalizePortalLicence(a);
  var normB = normalizePortalLicence(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  var digA = extractPortalLicenceDigits(normA);
  var digB = extractPortalLicenceDigits(normB);
  if (!digA || digA.length < 4 || digA !== digB) return false;
  var letterA = normA.replace(/[^A-Z]/g, '');
  var letterB = normB.replace(/[^A-Z]/g, '');
  if (letterA && letterB) return letterA === letterB;
  return true;
}

function getPortalOtpCacheKey(normLic) {
  var digits = extractPortalLicenceDigits(normLic);
  return digits.length >= 4 ? digits : normalizePortalLicence(normLic);
}

function normalizePortalEmail(val) {
  return String(val || '').trim().toLowerCase();
}

function maskPortalEmail(email) {
  var parts = normalizePortalEmail(email).split('@');
  if (parts.length !== 2) return '***';
  var local = parts[0];
  var domain = parts[1];
  var visible = local.length <= 2 ? local.charAt(0) : local.slice(0, 2);
  return visible + '***@' + domain;
}

function findAdherentsPortalCols(headersRow) {
  var norm = headersRow.map(function(h) {
    return String(h || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\\u0300-\\u036f]/g, '')
      .trim();
  });
  function findIdx(candidates, fallbackIdx) {
    for (var c = 0; c < candidates.length; c++) {
      for (var i = 0; i < norm.length; i++) {
        if (norm[i] === candidates[c]) return i;
      }
    }
    for (var c2 = 0; c2 < candidates.length; c2++) {
      for (var j = 0; j < norm.length; j++) {
        if (norm[j].indexOf(candidates[c2]) !== -1) return j;
      }
    }
    return fallbackIdx;
  }
  return {
    nomPrenom: findIdx(['nom prenom', 'nom et prenom', 'adherent'], 0),
    dateNaiss: findIdx(['date naiss.', 'date naissance', 'naissance'], 6),
    representantLegal: findIdx(['statut representant legal', 'representant legal'], 8),
    email: findIdx(['email', 'mail'], 20),
    email2: findIdx(['2eme email', 'email 2'], -1),
    licence: findIdx(['licence', 'n° licence', 'n° de licence', 'numero licence', 'numero de licence', 'licence fft'], 22),
    formuleCours: findIdx(['formule cours', 'inscrit cours', 'cours collectif', 'formule', 'statut cours', 'inscription cours'], 52),
    groupeEnseignement: findIdx(['groupe enseignement', 'groupe de cours', 'groupe', 'creneau'], 54)
  };
}

function extractBirthYearForPortal(rawDate) {
  if (!rawDate) return null;
  if (Object.prototype.toString.call(rawDate) === '[object Date]' && !isNaN(rawDate.getTime())) {
    return rawDate.getFullYear();
  }
  var s = String(rawDate).trim();
  if (/^\\d{4}$/.test(s)) return parseInt(s, 10);
  var frMatch = s.match(/\\b\\d{1,2}[\\/\\-\\.]\\d{1,2}[\\/\\-\\.](\\d{4})\\b/);
  if (frMatch && frMatch[1]) return parseInt(frMatch[1], 10);
  var isoMatch = s.match(/\\b(\\d{4})[\\/\\-\\.]\\d{1,2}[\\/\\-\\.]\\d{1,2}\\b/);
  if (isoMatch && isoMatch[1]) return parseInt(isoMatch[1], 10);
  return null;
}

function findMatchingRowByLicencePortal(rows, cols, inputLic) {
  var normInput = normalizePortalLicence(inputLic);
  for (var i = 1; i < rows.length; i++) {
    var rowLic = normalizePortalLicence(rows[i][cols.licence]);
    if (rowLic && rowLic === normInput) {
      return { rowIndex: i, rowLic: rowLic, row: rows[i] };
    }
  }
  for (var j = 1; j < rows.length; j++) {
    var rowLic2 = normalizePortalLicence(rows[j][cols.licence]);
    if (rowLic2 && licencesMatchPortal(rowLic2, normInput)) {
      return { rowIndex: j, rowLic: rowLic2, row: rows[j] };
    }
  }
  return null;
}

function handleRequestAdherentOtp(payload) {
  var normInputLic = normalizePortalLicence(payload && payload.licence);
  if (!normInputLic || normInputLic.length < 4) {
    return createJsonResponse({ success: false, error: 'Veuillez saisir un numéro de licence valide.' });
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Adhérents');
  if (!sheet) {
    return createJsonResponse({ success: false, error: 'Onglet Adhérents introuvable.' });
  }

  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) {
    return createJsonResponse({ success: false, error: 'Aucun adhérent enregistré.' });
  }

  var cols = findAdherentsPortalCols(rows[0]);
  var match = findMatchingRowByLicencePortal(rows, cols, normInputLic);
  if (!match) {
    return createJsonResponse({ success: false, error: 'Numéro de licence introuvable dans la base du club.' });
  }

  var foundLic = match.rowLic;
  var foundName = String(match.row[cols.nomPrenom] || '').trim();
  var mainEmail = normalizePortalEmail(match.row[cols.email]);
  var altEmail = cols.email2 >= 0 ? normalizePortalEmail(match.row[cols.email2]) : '';
  var foundEmail = mainEmail || altEmail;

  if (!foundEmail || foundEmail.indexOf('@') === -1) {
    return createJsonResponse({
      success: false,
      error: "Aucune adresse e-mail valide n'est associée à cette licence. Contactez le bureau du club."
    });
  }

  var cache = CacheService.getScriptCache();
  var cacheStem = getPortalOtpCacheKey(foundLic);
  var cooldownKey = 'tcm_otp_cd_' + cacheStem;
  if (cache.get(cooldownKey)) {
    return createJsonResponse({
      success: false,
      error: "Un code vient déjà d'être envoyé. Veuillez patienter 60 secondes avant de réessayer."
    });
  }

  var code = String(Math.floor(100000 + Math.random() * 900000));
  var record = {
    code: code,
    licence: foundLic,
    email: foundEmail,
    attempts: 0,
    expiresAt: Date.now() + 600000
  };

  cache.put('tcm_otp_' + cacheStem, JSON.stringify(record), 600);
  cache.put(cooldownKey, '1', 60);

  var clubName = 'Muzillac Tennis Club';
  var cRows = getClubInfoSheetValues();
  for (var k = 1; k < cRows.length; k++) {
    var kStr = String(cRows[k][0] || '').toLowerCase();
    if (kStr === 'nom du club' || kStr === 'nom') {
      if (String(cRows[k][1] || '').trim()) clubName = String(cRows[k][1]).trim();
      break;
    }
  }

  MailApp.sendEmail({
    to: foundEmail,
    subject: '[' + clubName + '] Votre code de connexion Espace Adhérent',
    body:
      'Bonjour' + (foundName ? ' ' + foundName : '') + ',\\n\\n' +
      'Voici votre code unique pour accéder à votre Espace Adhérent (' + clubName + ') :\\n\\n' +
      '    CODE : ' + code + '\\n\\n' +
      'Ce code est valable pendant 10 minutes pour la licence n° ' + foundLic + '.\\n' +
      'Si vous n\\'êtes pas à l\\'origine de cette demande, ignorez ce message.\\n\\n' +
      'Bien sportivement,\\n' +
      clubName
  });

  return createJsonResponse({
    success: true,
    maskedEmail: maskPortalEmail(foundEmail),
    expiresInSeconds: 600
  });
}

function handleVerifyAdherentOtp(payload) {
  var normInputLic = normalizePortalLicence(payload && payload.licence);
  var cleanCode = String((payload && payload.code) || '').replace(/\\D/g, '').trim();

  if (!normInputLic || !/^\\d{6}$/.test(cleanCode)) {
    return createJsonResponse({ success: false, error: 'Numéro de licence ou code à 6 chiffres invalide.' });
  }

  var cache = CacheService.getScriptCache();
  var cacheStem = getPortalOtpCacheKey(normInputLic);
  var otpKey = 'tcm_otp_' + cacheStem;
  var rawRecord = cache.get(otpKey);
  if (!rawRecord) {
    return createJsonResponse({ success: false, error: 'Code expiré ou introuvable. Veuillez demander un nouveau code.' });
  }

  var record = null;
  try {
    record = JSON.parse(rawRecord);
  } catch (e) {
    cache.remove(otpKey);
    return createJsonResponse({ success: false, error: 'Session OTP invalide. Demandez un nouveau code.' });
  }

  if (!record || Date.now() > Number(record.expiresAt || 0)) {
    cache.remove(otpKey);
    return createJsonResponse({ success: false, error: 'Ce code a expiré. Veuillez en demander un nouveau.' });
  }

  if (!licencesMatchPortal(record.licence, normInputLic)) {
    return createJsonResponse({ success: false, error: 'Ce code ne correspond pas au numéro de licence saisi.' });
  }

  var attempts = Number(record.attempts || 0);
  if (attempts >= 5) {
    cache.remove(otpKey);
    return createJsonResponse({ success: false, error: 'Trop de tentatives erronées. Veuillez demander un nouveau code.' });
  }

  if (String(record.code) !== cleanCode) {
    record.attempts = attempts + 1;
    var remainingSec = Math.max(30, Math.floor((Number(record.expiresAt) - Date.now()) / 1000));
    if (record.attempts >= 5) {
      cache.remove(otpKey);
      return createJsonResponse({
        success: false,
        attemptsRemaining: 0,
        error: "Code incorrect. Nombre maximal d'essais atteint, veuillez demander un nouveau code."
      });
    }
    cache.put(otpKey, JSON.stringify(record), remainingSec);
    return createJsonResponse({
      success: false,
      attemptsRemaining: 5 - record.attempts,
      error: 'Code incorrect. Il vous reste ' + (5 - record.attempts) + ' essai(s).'
    });
  }

  cache.remove(otpKey);
  cache.remove('tcm_otp_cd_' + cacheStem);

  var canonicalLic = record.licence || normInputLic;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Adhérents');
  var familyLicences = [];

  if (sheet) {
    var rows = sheet.getDataRange().getValues();
    if (rows.length > 1) {
      var cols = findAdherentsPortalCols(rows[0]);
      for (var i = 1; i < rows.length; i++) {
        var rowLic = normalizePortalLicence(rows[i][cols.licence]);
        var rowEmail = normalizePortalEmail(rows[i][cols.email]);
        var rowEmail2 = cols.email2 >= 0 ? normalizePortalEmail(rows[i][cols.email2]) : '';
        if (rowLic && (rowEmail === record.email || (rowEmail2 && rowEmail2 === record.email))) {
          if (familyLicences.indexOf(rowLic) === -1) {
            familyLicences.push(rowLic);
          }
        }
      }
    }
  }

  if (familyLicences.indexOf(canonicalLic) === -1) {
    familyLicences.unshift(canonicalLic);
  }

  var now = Date.now();
  var dNow = new Date(now);
  var seasonEndYear = dNow.getMonth() >= 8 ? dNow.getFullYear() + 1 : dNow.getFullYear();
  var expiresAt = new Date(seasonEndYear, 7, 31, 23, 59, 59, 999).getTime();
  var sessionToken = Utilities.getUuid() + '-' + Utilities.getUuid().slice(0, 8);
  var sessionData = {
    verifiedLicence: canonicalLic,
    verifiedEmail: record.email,
    familyLicences: familyLicences,
    createdAt: now,
    expiresAt: expiresAt
  };
  var sessionJson = JSON.stringify(sessionData);

  try {
    var props = PropertiesService.getScriptProperties();
    pruneExpiredPortalSessions(props);
    props.setProperty('tcm_sess_' + sessionToken, sessionJson);
  } catch (e) {}

  cache.put('tcm_adh_sess_' + sessionToken, sessionJson, 21600);

  return createJsonResponse({
    success: true,
    sessionToken: sessionToken,
    verifiedLicence: canonicalLic,
    verifiedEmail: record.email,
    maskedEmail: maskPortalEmail(record.email),
    familyLicences: familyLicences,
    expiresAt: expiresAt
  });
}

function pruneExpiredPortalSessions(props) {
  try {
    var keys = props.getKeys();
    var now = Date.now();
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.indexOf('tcm_sess_') !== 0) continue;
      var raw = props.getProperty(k);
      if (!raw) {
        props.deleteProperty(k);
        continue;
      }
      try {
        var parsed = JSON.parse(raw);
        if (!parsed || (parsed.expiresAt && now > Number(parsed.expiresAt))) {
          props.deleteProperty(k);
        }
      } catch (err) {
        props.deleteProperty(k);
      }
    }
  } catch (e) {}
}

function handleLogoutAdherentSession(payload) {
  var sessionToken = String((payload && payload.sessionToken) || '').trim();
  if (!sessionToken) {
    return createJsonResponse({ success: true });
  }
  try {
    PropertiesService.getScriptProperties().deleteProperty('tcm_sess_' + sessionToken);
  } catch (e) {}
  try {
    CacheService.getScriptCache().remove('tcm_adh_sess_' + sessionToken);
  } catch (e) {}
  return createJsonResponse({ success: true });
}

function handleUpdateMinorParent(payload) {
  var sessionToken = String((payload && payload.sessionToken) || '').trim();
  var normInputLic = normalizePortalLicence(payload && payload.licence);
  var rawParent = String((payload && payload.representantLegal) || '')
    .trim()
    .replace(/^[=+\\-@]+/, '')
    .slice(0, 120);

  if (!sessionToken) {
    return createJsonResponse({ success: false, error: 'Session expirée ou non authentifiée.' });
  }
  if (!normInputLic || !rawParent) {
    return createJsonResponse({ success: false, error: 'Numéro de licence ou nom du parent manquant.' });
  }

  var rawSession = null;
  var props = null;
  try {
    props = PropertiesService.getScriptProperties();
    rawSession = props.getProperty('tcm_sess_' + sessionToken);
  } catch (e) {}

  var cache = CacheService.getScriptCache();
  if (!rawSession) {
    rawSession = cache.get('tcm_adh_sess_' + sessionToken);
  }
  if (!rawSession) {
    return createJsonResponse({ success: false, error: 'Votre session a expiré. Veuillez vous reconnecter.' });
  }

  var session = null;
  try {
    session = JSON.parse(rawSession);
  } catch (e) {
    return createJsonResponse({ success: false, error: 'Session invalide.' });
  }

  if (session && session.expiresAt && Date.now() > Number(session.expiresAt)) {
    try { if (props) props.deleteProperty('tcm_sess_' + sessionToken); } catch (e) {}
    try { cache.remove('tcm_adh_sess_' + sessionToken); } catch (e) {}
    return createJsonResponse({ success: false, error: 'Votre session a expiré. Veuillez vous reconnecter.' });
  }

  var allowed = Array.isArray(session.familyLicences) ? session.familyLicences : [];
  var isAllowed = allowed.some(function(aLic) {
    return licencesMatchPortal(aLic, normInputLic);
  });
  if (!isAllowed) {
    return createJsonResponse({ success: false, error: 'Accès non autorisé pour ce numéro de licence.' });
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Adhérents');
  if (!sheet) {
    return createJsonResponse({ success: false, error: 'Onglet Adhérents introuvable.' });
  }

  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) {
    return createJsonResponse({ success: false, error: 'Base adhérents vide.' });
  }

  var cols = findAdherentsPortalCols(rows[0]);
  if (cols.representantLegal < 0) {
    return createJsonResponse({ success: false, error: 'Colonne Représentant légal introuvable.' });
  }

  var match = findMatchingRowByLicencePortal(rows, cols, normInputLic);
  if (match) {
    var birthYear = extractBirthYearForPortal(match.row[cols.dateNaiss]);
    var currentSeasonYear = Math.max(2027, new Date().getFullYear());
    if (birthYear && (currentSeasonYear - birthYear) >= 18) {
      return createJsonResponse({
        success: false,
        error: 'La modification du représentant légal est réservée aux adhérents mineurs.'
      });
    }
    sheet.getRange(match.rowIndex + 1, cols.representantLegal + 1).setValue(rawParent);
    return createJsonResponse({
      success: true,
      licence: match.rowLic,
      representantLegal: rawParent
    });
  }

  return createJsonResponse({ success: false, error: 'Adhérent introuvable.' });
}

function ensurePushSubscriptionsSheetPortal() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Push_Subscriptions');
  if (!sheet) {
    sheet = ss.insertSheet('Push_Subscriptions');
    sheet.appendRow([
      'Endpoint', 'P256dh', 'Auth', 'Licence', 'Nom_Prenom',
      'Role', 'Topics', 'Plateforme', 'Date_Creation', 'Derniere_Activite', 'Statut'
    ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function handleSavePushSubscription(payload) {
  var endpoint = String(payload.endpoint || '').trim();
  var p256dh = String(payload.p256dh || '').trim();
  var auth = String(payload.auth || '').trim();
  if (!endpoint || endpoint.indexOf('https://') !== 0 || !p256dh || !auth) {
    return { success: false, error: 'Subscription Push invalide.' };
  }
  var sheet = ensurePushSubscriptionsSheetPortal();
  var rows = sheet.getDataRange().getValues();
  var nowStr = String(payload.updatedAt || new Date().toISOString());
  var matchRowIdx = -1;
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === endpoint) {
      matchRowIdx = i;
      break;
    }
  }
  var createdAt = (matchRowIdx >= 1 && rows[matchRowIdx][8]) ? String(rows[matchRowIdx][8]) : nowStr;
  var licenceVal = String(payload.licence || (matchRowIdx >= 1 ? rows[matchRowIdx][3] : '') || '').trim();
  var nomVal = String(payload.nomPrenom || (matchRowIdx >= 1 ? rows[matchRowIdx][4] : '') || '').trim();
  var rowArr = [
    endpoint,
    p256dh,
    auth,
    licenceVal,
    nomVal,
    String(payload.role || 'adherent').trim().toLowerCase(),
    String(payload.topics || 'tous').trim().toLowerCase(),
    String(payload.platform || '').trim(),
    createdAt,
    nowStr,
    'ACTIF'
  ];
  if (matchRowIdx >= 1) {
    sheet.getRange(matchRowIdx + 1, 1, 1, rowArr.length).setValues([rowArr]);
    return { success: true, updated: true };
  }
  sheet.appendRow(rowArr);
  return { success: true, created: true };
}

function handleDeletePushSubscription(payload) {
  var endpoint = String(payload.endpoint || '').trim();
  if (!endpoint) return { success: false, error: 'Endpoint manquant.' };
  return handleDeletePushSubscriptions({ endpoints: [endpoint] });
}

function handleDeletePushSubscriptions(payload) {
  var endpoints = Array.isArray(payload.endpoints) ? payload.endpoints : [];
  if (endpoints.length === 0) return { success: true, deleted: 0 };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Push_Subscriptions');
  if (!sheet) return { success: true, deleted: 0 };
  var targetMap = {};
  for (var i = 0; i < endpoints.length; i++) {
    var ep = String(endpoints[i] || '').trim();
    if (ep) targetMap[ep] = true;
  }
  var rows = sheet.getDataRange().getValues();
  var deleted = 0;
  for (var r = rows.length - 1; r >= 1; r--) {
    var rowEp = String(rows[r][0] || '').trim();
    if (rowEp && targetMap[rowEp]) {
      sheet.deleteRow(r + 1);
      deleted++;
    }
  }
  return { success: true, deleted: deleted };
}

function handleGetPushSubscriptions(payload) {
  try {
    var props = PropertiesService.getScriptProperties();
    var expectedSecret = props.getProperty('PUSH_API_SECRET');
    if (expectedSecret && String(payload.secret || '').trim() !== String(expectedSecret).trim()) {
      return { success: false, error: 'Non autorisé dans Google Apps Script (PUSH_API_SECRET ne correspond pas à PUSH_ADMIN_SECRET).' };
    }
  } catch (e) {}
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Push_Subscriptions');
  if (!sheet) return { success: true, subscriptions: [] };
  var rows = sheet.getDataRange().getValues();
  var subscriptions = [];
  for (var i = 1; i < rows.length; i++) {
    var row = rows[i];
    var endpoint = String(row[0] || '').trim();
    var p256dh = String(row[1] || '').trim();
    var auth = String(row[2] || '').trim();
    var statut = String(row[10] || 'ACTIF').trim().toUpperCase();
    if (!endpoint || !p256dh || !auth || statut === 'INACTIF') continue;
    subscriptions.push({
      endpoint: endpoint,
      p256dh: p256dh,
      auth: auth,
      licence: String(row[3] || '').trim(),
      nomPrenom: String(row[4] || '').trim(),
      role: String(row[5] || 'adherent').trim().toLowerCase(),
      topics: String(row[6] || 'tous').trim().toLowerCase(),
      platform: String(row[7] || '').trim(),
      createdAt: String(row[8] || '').trim(),
      updatedAt: String(row[9] || '').trim(),
      statut: statut
    });
  }
  return { success: true, subscriptions: subscriptions };
}

function getColIndexPortal(headers, matchKeywords, defaultIndex) {
  for (var i = 0; i < headers.length; i++) {
    var h = headers[i];
    for (var k = 0; k < matchKeywords.length; k++) {
      if (h.indexOf(matchKeywords[k]) !== -1) return i;
    }
  }
  return defaultIndex;
}

function getClubBureauContactsFromSheetPortal() {
  var rows = getClubInfoSheetValues();
  var out = {
    president: '', presidentEmail: '',
    secretaire: '', secretaireEmail: '',
    tresorier: '', tresorierEmail: ''
  };
  for (var i = 1; i < rows.length; i++) {
    var key = String(rows[i][0] || '').trim().toLowerCase();
    var val = String(rows[i][1] || '').trim();
    if (!key) continue;
    if ((key.indexOf('president') !== -1 || key.indexOf('président') !== -1) && key.indexOf('mail') !== -1) out.presidentEmail = val;
    else if ((key.indexOf('president') !== -1 || key.indexOf('président') !== -1) && key.indexOf('tel') === -1 && key.indexOf('portable') === -1) out.president = val;
    else if ((key.indexOf('secretaire') !== -1 || key.indexOf('secrétaire') !== -1) && key.indexOf('mail') !== -1) out.secretaireEmail = val;
    else if ((key.indexOf('secretaire') !== -1 || key.indexOf('secrétaire') !== -1) && key.indexOf('tel') === -1 && key.indexOf('portable') === -1) out.secretaire = val;
    else if ((key.indexOf('tresorier') !== -1 || key.indexOf('trésorier') !== -1) && key.indexOf('mail') !== -1) out.tresorierEmail = val;
    else if ((key.indexOf('tresorier') !== -1 || key.indexOf('trésorier') !== -1) && key.indexOf('tel') === -1 && key.indexOf('portable') === -1) out.tresorier = val;
  }
  return out;
}

function normalizeTextForPushGas(val) {
  return String(val || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function namesLikelyMatchGas(a, b) {
  var na = normalizeTextForPushGas(a);
  var nb = normalizeTextForPushGas(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  var ta = na.split(' ').filter(function(t) { return t.length >= 2; });
  var tb = nb.split(' ').filter(function(t) { return t.length >= 2; });
  if (ta.length >= 2 && tb.length >= 2) {
    return ta.every(function(t) { return tb.indexOf(t) !== -1; }) ||
      tb.every(function(t) { return ta.indexOf(t) !== -1; });
  }
  return false;
}

function verifyPortalSessionForPushGas(sessionToken, inputLicence) {
  var token = String(sessionToken || '').trim();
  var normInputLic = normalizePortalLicence(inputLicence);
  if (!token || !normInputLic) {
    return { ok: false, error: 'Session adhérent manquante ou expirée.' };
  }

  var rawSession = null;
  var props = null;
  try {
    props = PropertiesService.getScriptProperties();
    rawSession = props.getProperty('tcm_sess_' + token);
  } catch (e) {}

  var cache = CacheService.getScriptCache();
  if (!rawSession) {
    rawSession = cache.get('tcm_adh_sess_' + token);
  }
  if (!rawSession) {
    return { ok: false, error: 'Votre session Mon Espace a expiré. Veuillez vous reconnecter.' };
  }

  var session = null;
  try {
    session = JSON.parse(rawSession);
  } catch (e) {
    return { ok: false, error: 'Session adhérent invalide.' };
  }

  if (session && session.expiresAt && Date.now() > Number(session.expiresAt)) {
    try { if (props) props.deleteProperty('tcm_sess_' + token); } catch (e) {}
    try { cache.remove('tcm_adh_sess_' + token); } catch (e) {}
    return { ok: false, error: 'Votre session Mon Espace a expiré. Veuillez vous reconnecter.' };
  }

  var allowed = Array.isArray(session && session.familyLicences) ? session.familyLicences : [];
  var isAllowed = allowed.some(function(aLic) {
    return licencesMatchPortal(aLic, normInputLic);
  });
  if (!isAllowed) {
    return { ok: false, error: 'Accès non autorisé pour ce numéro de licence.' };
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Adhérents');
  if (!sheet) {
    return { ok: false, error: 'Onglet Adhérents introuvable.' };
  }
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) {
    return { ok: false, error: 'Base adhérents vide.' };
  }
  var cols = findAdherentsPortalCols(rows[0]);
  var match = findMatchingRowByLicencePortal(rows, cols, normInputLic);
  if (!match) {
    return { ok: false, error: 'Adhérent introuvable dans le fichier club.' };
  }

  return {
    ok: true,
    ss: ss,
    session: session,
    rows: rows,
    cols: cols,
    match: match
  };
}

function isCourseAssignedForAbsenceGas(rawGroupe) {
  var g = String(rawGroupe || '').trim();
  if (!g) return false;
  var clean = g.split('(')[0].trim();
  var norm = normalizeTextForPushGas(clean);
  if (!norm) return false;
  var excluded = [
    'pratique libre',
    'non affecte',
    'a affecter',
    'aucun',
    'sans groupe',
    'sans cours',
    'cotisation seule',
    'adhesion',
    'parent',
    'non joueur',
    'loisir seul'
  ];
  for (var i = 0; i < excluded.length; i++) {
    if (norm === excluded[i] || norm.indexOf(excluded[i]) !== -1) {
      return false;
    }
  }
  return true;
}

function collectAdherentLicencesByNamesOrEmailsGas(rows, cols, names, emails) {
  var foundLicences = [];
  for (var i = 1; i < rows.length; i++) {
    var rowLic = normalizePortalLicence(rows[i][cols.licence]);
    if (!rowLic) continue;
    var rowName = String(rows[i][cols.nomPrenom] || '').trim();
    var rowEmail = normalizePortalEmail(rows[i][cols.email]);
    var rowEmail2 = cols.email2 >= 0 ? normalizePortalEmail(rows[i][cols.email2]) : '';

    var matched = false;
    for (var e = 0; e < emails.length; e++) {
      var targetEmail = normalizePortalEmail(emails[e]);
      if (targetEmail && (rowEmail === targetEmail || (rowEmail2 && rowEmail2 === targetEmail))) {
        matched = true;
        break;
      }
    }
    if (!matched) {
      for (var n = 0; n < names.length; n++) {
        if (namesLikelyMatchGas(rowName, names[n])) {
          matched = true;
          break;
        }
      }
    }
    if (matched && foundLicences.indexOf(rowLic) === -1) {
      foundLicences.push(rowLic);
    }
  }
  return foundLicences;
}

function classifyBureauRowRoleGas(rawRole, diplome) {
  var combined = normalizeTextForPushGas((rawRole || '') + ' ' + (diplome || ''));
  if (!combined) return 'bureau';
  if (
    combined.indexOf('prof') !== -1 ||
    combined.indexOf('enseign') !== -1 ||
    combined.indexOf('coach') !== -1 ||
    combined.indexOf('moniteur') !== -1 ||
    combined.indexOf('initiateur') !== -1 ||
    combined.indexOf('bpjeps') !== -1 ||
    combined.indexOf('desjeps') !== -1 ||
    combined.indexOf('dejeps') !== -1 ||
    combined.indexOf('cqp') !== -1 ||
    /\\bde\\b/.test(combined)
  ) {
    return 'prof';
  }
  return 'bureau';
}

function handleVerifyAdherentPushContext(payload) {
  var ctx = verifyPortalSessionForPushGas(payload && payload.sessionToken, payload && payload.licence);
  if (!ctx.ok) return { success: false, error: ctx.error };

  var row = ctx.match.row;
  var cols = ctx.cols;
  var foundLic = ctx.match.rowLic;
  var foundName = String(row[cols.nomPrenom] || '').trim();
  var foundEmail = normalizePortalEmail(row[cols.email]);
  var foundEmail2 = cols.email2 >= 0 ? normalizePortalEmail(row[cols.email2]) : '';

  var derivedRoles = [];
  function addRole(r) {
    if (derivedRoles.indexOf(r) === -1) derivedRoles.push(r);
  }

  var bSheet = ctx.ss.getSheetByName('Bureau_Profs');
  if (bSheet) {
    var bRows = bSheet.getDataRange().getValues();
    for (var i = 1; i < bRows.length; i++) {
      var bRole = String(bRows[i][0] || '').trim();
      var bNom = String(bRows[i][1] || '').trim();
      var bDip = String(bRows[i][2] || '').trim();
      var bEmail = normalizePortalEmail(bRows[i][4]);
      if (!bNom && !bEmail) continue;
      var isMatch =
        (bEmail && (bEmail === foundEmail || (foundEmail2 && bEmail === foundEmail2))) ||
        (bNom && namesLikelyMatchGas(bNom, foundName));
      if (isMatch) {
        addRole(classifyBureauRowRoleGas(bRole, bDip));
      }
    }
  }

  var clubInfo = getClubBureauContactsFromSheetPortal();
  var ciCandidates = [
    { nom: clubInfo.president, email: clubInfo.presidentEmail },
    { nom: clubInfo.secretaire, email: clubInfo.secretaireEmail },
    { nom: clubInfo.tresorier, email: clubInfo.tresorierEmail }
  ];
  for (var c = 0; c < ciCandidates.length; c++) {
    var ciNom = String(ciCandidates[c].nom || '').trim();
    var ciEmail = normalizePortalEmail(ciCandidates[c].email);
    if (
      (ciEmail && (ciEmail === foundEmail || (foundEmail2 && ciEmail === foundEmail2))) ||
      (ciNom && namesLikelyMatchGas(ciNom, foundName))
    ) {
      addRole('bureau');
    }
  }

  var captainTeams = [];
  var rSheet = ctx.ss.getSheetByName('Rencontres');
  if (rSheet) {
    var rRows = rSheet.getDataRange().getValues();
    if (rRows.length > 1) {
      var rHeaders = rRows[0].map(function(h) { return String(h || '').trim().toLowerCase(); });
      var idxEq = getColIndexPortal(rHeaders, ["numéro de l'équipe", 'équipe', 'numero equipe'], 6);
      var idxCapNom = getColIndexPortal(rHeaders, ['nom capitaine', 'capitaine'], 17);
      var idxCapPrenom = getColIndexPortal(rHeaders, ['prénom capitaine', 'prenom capitaine'], 18);
      var idxCapLic = getColIndexPortal(rHeaders, ['licence capitaine'], 19);
      var idxCapMail = getColIndexPortal(rHeaders, ['mail capitaine', 'email capitaine'], 21);

      for (var r = 1; r < rRows.length; r++) {
        var rRow = rRows[r];
        var capLic = idxCapLic >= 0 ? normalizePortalLicence(rRow[idxCapLic]) : '';
        var capMail = idxCapMail >= 0 ? normalizePortalEmail(rRow[idxCapMail]) : '';
        var capFull = ((idxCapPrenom >= 0 ? String(rRow[idxCapPrenom] || '').trim() : '') + ' ' + (idxCapNom >= 0 ? String(rRow[idxCapNom] || '').trim() : '')).trim();
        var isCap =
          (capLic && licencesMatchPortal(capLic, foundLic)) ||
          (capMail && (capMail === foundEmail || (foundEmail2 && capMail === foundEmail2))) ||
          (capFull && namesLikelyMatchGas(capFull, foundName));
        if (isCap) {
          addRole('capitaine');
          var eqLabel = idxEq >= 0 ? String(rRow[idxEq] || '').trim() : '';
          if (eqLabel && captainTeams.indexOf(eqLabel) === -1) {
            captainTeams.push(eqLabel);
          }
        }
      }
    }
  }

  return {
    success: true,
    licence: foundLic,
    nomPrenom: foundName,
    derivedRoles: derivedRoles,
    captainTeams: captainTeams
  };
}

function handleVerifyAdherentAbsenceContext(payload) {
  var ctx = verifyPortalSessionForPushGas(payload && payload.sessionToken, payload && payload.licence);
  if (!ctx.ok) return { success: false, error: ctx.error };

  var row = ctx.match.row;
  var cols = ctx.cols;
  var foundLic = ctx.match.rowLic;
  var foundName = String(row[cols.nomPrenom] || '').trim();
  var rawGroupe = cols.groupeEnseignement >= 0 ? String(row[cols.groupeEnseignement] || '').trim() : '';

  if (!isCourseAssignedForAbsenceGas(rawGroupe)) {
    return {
      success: false,
      error: "Seuls les adhérents affectés à un groupe de cours peuvent envoyer un signalement d'absence."
    };
  }

  var dateCours = String((payload && payload.dateCours) || '').trim().slice(0, 32);
  if (!dateCours) {
    return { success: false, error: 'Date du cours manquante.' };
  }

  var cache = CacheService.getScriptCache();
  var cdKey = 'tcm_abs_cd_' + getPortalOtpCacheKey(foundLic) + '_' + dateCours.replace(/[^a-zA-Z0-9]/g, '');
  if (cache.get(cdKey)) {
    return {
      success: false,
      error: 'Une absence a déjà été signalée pour cette date il y a moins de 60 secondes.'
    };
  }
  cache.put(cdKey, '1', 60);

  var cleanGroupe = rawGroupe.split('(')[0].trim() || rawGroupe;
  var normAdhGroupe = normalizeTextForPushGas(cleanGroupe);
  var reqGroupe = String((payload && payload.groupeNom) || '').trim();
  var normReqGroupe = normalizeTextForPushGas(reqGroupe.split('(')[0].trim());

  var effectiveGroupeNom = cleanGroupe;
  var heureDebut = '';
  var teacherNames = [];
  var teacherEmails = [];

  var cgSheet = ctx.ss.getSheetByName('Cours_Groupes');
  if (cgSheet) {
    var cgRows = cgSheet.getDataRange().getValues();
    for (var i = 1; i < cgRows.length; i++) {
      var cgName = String(cgRows[i][1] || '').trim();
      var actif = String(cgRows[i][11] || 'OUI').trim().toUpperCase();
      if (!cgName || actif === 'NON') continue;
      var normCg = normalizeTextForPushGas(cgName);
      var matchesAdh = normCg === normAdhGroupe || normCg.indexOf(normAdhGroupe) !== -1 || normAdhGroupe.indexOf(normCg) !== -1;
      var matchesReq = normReqGroupe && (normCg === normReqGroupe || normCg.indexOf(normReqGroupe) !== -1 || normReqGroupe.indexOf(normCg) !== -1);
      if (matchesAdh || (matchesReq && normAdhGroupe)) {
        effectiveGroupeNom = cgName;
        if (!heureDebut) heureDebut = String(cgRows[i][3] || '').trim();
        var ensStr = String(cgRows[i][6] || '').trim();
        if (ensStr) {
          ensStr.split(/[,;\\/]+/).forEach(function(part) {
            var p = part.trim();
            if (p && teacherNames.indexOf(p) === -1) teacherNames.push(p);
          });
        }
        break;
      }
    }
  }

  var allProfNames = [];
  var bureauNames = [];
  var bureauEmails = [];

  var bSheet = ctx.ss.getSheetByName('Bureau_Profs');
  if (bSheet) {
    var bRows = bSheet.getDataRange().getValues();
    for (var b = 1; b < bRows.length; b++) {
      var bRole = String(bRows[b][0] || '').trim();
      var bNom = String(bRows[b][1] || '').trim();
      var bDip = String(bRows[b][2] || '').trim();
      var bEmail = normalizePortalEmail(bRows[b][4]);
      if (!bNom) continue;
      if (classifyBureauRowRoleGas(bRole, bDip) === 'prof') {
        if (allProfNames.indexOf(bNom) === -1) allProfNames.push(bNom);
        var isAssignedProf = teacherNames.some(function(tn) { return namesLikelyMatchGas(bNom, tn); });
        if (isAssignedProf && bEmail && teacherEmails.indexOf(bEmail) === -1) {
          teacherEmails.push(bEmail);
        }
      } else {
        if (bureauNames.indexOf(bNom) === -1) bureauNames.push(bNom);
        if (bEmail && bureauEmails.indexOf(bEmail) === -1) bureauEmails.push(bEmail);
      }
    }
  }

  if (teacherNames.length === 0 && allProfNames.length > 0) {
    teacherNames = allProfNames;
  }

  var clubInfo = getClubBureauContactsFromSheetPortal();
  if (clubInfo.president && bureauNames.indexOf(clubInfo.president) === -1) bureauNames.push(clubInfo.president);
  if (clubInfo.presidentEmail && bureauEmails.indexOf(clubInfo.presidentEmail) === -1) bureauEmails.push(clubInfo.presidentEmail);
  if (clubInfo.secretaire && bureauNames.indexOf(clubInfo.secretaire) === -1) bureauNames.push(clubInfo.secretaire);
  if (clubInfo.secretaireEmail && bureauEmails.indexOf(clubInfo.secretaireEmail) === -1) bureauEmails.push(clubInfo.secretaireEmail);
  if (clubInfo.tresorier && bureauNames.indexOf(clubInfo.tresorier) === -1) bureauNames.push(clubInfo.tresorier);
  if (clubInfo.tresorierEmail && bureauEmails.indexOf(clubInfo.tresorierEmail) === -1) bureauEmails.push(clubInfo.tresorierEmail);

  var teacherLicences = collectAdherentLicencesByNamesOrEmailsGas(ctx.rows, cols, teacherNames, teacherEmails);
  var bureauLicences = collectAdherentLicencesByNamesOrEmailsGas(ctx.rows, cols, bureauNames, bureauEmails);

  return {
    success: true,
    adherentNomPrenom: foundName,
    groupeNom: effectiveGroupeNom,
    heureDebut: heureDebut,
    teacherNames: teacherNames,
    teacherLicences: teacherLicences,
    bureauNames: bureauNames,
    bureauLicences: bureauLicences
  };
}

function resolveMatchCaptainFromSheetGas(rRows, rCols, adherentRows, adherentCols, rencontreId, dateRencontre, equipeLabel) {
  var captainNom = '';
  var captainEmails = [];
  var captainLicences = [];
  var effectiveEquipe = equipeLabel;

  if (rRows && rRows.length > 1) {
    var normReqEq = normalizeTextForPushGas(equipeLabel);
    var reqDateDigits = String(dateRencontre || '').replace(/\\D/g, '');
    var matchIdIdx = -1;
    var idParts = String(rencontreId || '').match(/(?:match|rencontre)-(\\d+)/);
    if (idParts && idParts[1]) {
      matchIdIdx = parseInt(idParts[1], 10);
    }

    var targetRow = null;
    if (matchIdIdx >= 1 && matchIdIdx < rRows.length) {
      targetRow = rRows[matchIdIdx];
    } else {
      for (var i = 1; i < rRows.length; i++) {
        var rowDate = rRows[i][rCols.idxDate];
        var rowDateStr = '';
        if (Object.prototype.toString.call(rowDate) === '[object Date]') {
          rowDateStr = ('0' + rowDate.getDate()).slice(-2) + '/' + ('0' + (rowDate.getMonth() + 1)).slice(-2) + '/' + rowDate.getFullYear();
        } else {
          rowDateStr = String(rowDate || '').trim();
        }
        var rowDateDigits = rowDateStr.replace(/\\D/g, '');
        var rowEq = rCols.idxEq >= 0 ? String(rRows[i][rCols.idxEq] || '').trim() : '';
        var normRowEq = normalizeTextForPushGas(rowEq);
        if (rowDateDigits === reqDateDigits && (!normReqEq || normRowEq === normReqEq || normReqEq.indexOf(normRowEq) !== -1)) {
          targetRow = rRows[i];
          break;
        }
      }
    }

    if (targetRow) {
      var rEq = rCols.idxEq >= 0 ? String(targetRow[rCols.idxEq] || '').trim() : '';
      if (rEq) effectiveEquipe = rEq;
      var cNom = rCols.idxCapNom >= 0 ? String(targetRow[rCols.idxCapNom] || '').trim() : '';
      var cPrenom = rCols.idxCapPrenom >= 0 ? String(targetRow[rCols.idxCapPrenom] || '').trim() : '';
      captainNom = (cPrenom ? cPrenom + ' ' + cNom : cNom).trim();
      var cLic = rCols.idxCapLic >= 0 ? normalizePortalLicence(targetRow[rCols.idxCapLic]) : '';
      var cMail = rCols.idxCapMail >= 0 ? normalizePortalEmail(targetRow[rCols.idxCapMail]) : '';
      if (cLic) captainLicences.push(cLic);
      if (cMail) captainEmails.push(cMail);
    }
  }

  if (captainNom || captainEmails.length > 0) {
    var resolvedLics = collectAdherentLicencesByNamesOrEmailsGas(
      adherentRows,
      adherentCols,
      captainNom ? [captainNom] : [],
      captainEmails
    );
    resolvedLics.forEach(function(lic) {
      if (captainLicences.indexOf(lic) === -1) captainLicences.push(lic);
    });
  }

  return {
    captainNom: captainNom,
    captainLicences: captainLicences,
    equipeLabel: effectiveEquipe
  };
}

function handleVerifyAdherentMatchContext(payload) {
  var ctx = verifyPortalSessionForPushGas(payload && payload.sessionToken, payload && payload.licence);
  if (!ctx.ok) return { success: false, error: ctx.error };

  var foundLic = ctx.match.rowLic;
  var foundName = String(ctx.match.row[ctx.cols.nomPrenom] || '').trim();
  var mode = String((payload && payload.mode) || 'single').trim();

  var rSheet = ctx.ss.getSheetByName('Rencontres');
  var rRows = rSheet ? rSheet.getDataRange().getValues() : [];
  var rCols = { idxDate: 7, idxEq: 6, idxCapNom: 17, idxCapPrenom: 18, idxCapLic: 19, idxCapMail: 21 };
  if (rRows.length > 1) {
    var rHeaders = rRows[0].map(function(h) { return String(h || '').trim().toLowerCase(); });
    rCols = {
      idxDate: getColIndexPortal(rHeaders, ['date de la rencontre', 'date'], 7),
      idxEq: getColIndexPortal(rHeaders, ["numéro de l'équipe", 'équipe', 'numero equipe'], 6),
      idxCapNom: getColIndexPortal(rHeaders, ['nom capitaine', 'capitaine'], 17),
      idxCapPrenom: getColIndexPortal(rHeaders, ['prénom capitaine', 'prenom capitaine'], 18),
      idxCapLic: getColIndexPortal(rHeaders, ['licence capitaine'], 19),
      idxCapMail: getColIndexPortal(rHeaders, ['mail capitaine', 'email capitaine'], 21)
    };
  }

  var cache = CacheService.getScriptCache();

  if (mode === 'match_period_unavailable') {
    var impactedMatches = Array.isArray(payload && payload.impactedMatches) ? payload.impactedMatches : [];
    if (impactedMatches.length === 0) {
      return { success: false, error: 'Aucune rencontre impactée fournie.' };
    }
    var reqDateDebut = String((payload && payload.dateDebut) || '').replace(/[^a-zA-Z0-9]/g, '');
    var reqDateFin = String((payload && payload.dateFin) || '').replace(/[^a-zA-Z0-9]/g, '');
    var periodCdKey =
      'tcm_mpabs_cd_' +
      getPortalOtpCacheKey(foundLic) +
      (reqDateDebut || reqDateFin ? '_' + reqDateDebut + '_' + reqDateFin : '');
    if (cache.get(periodCdKey)) {
      return {
        success: false,
        error: "Une alerte de période d'indisponibilité vient déjà d'être envoyée il y a moins de 60 secondes."
      };
    }
    cache.put(periodCdKey, '1', 60);

    var allCaptainLicences = [];
    var allCaptainNames = [];
    var teamLabels = [];
    for (var m = 0; m < impactedMatches.length && m < 25; m++) {
      var item = impactedMatches[m] || {};
      var resCap = resolveMatchCaptainFromSheetGas(
        rRows,
        rCols,
        ctx.rows,
        ctx.cols,
        String(item.rencontreId || ''),
        String(item.dateRencontre || ''),
        String(item.equipeLabel || '')
      );
      if (resCap.captainNom && allCaptainNames.indexOf(resCap.captainNom) === -1) {
        allCaptainNames.push(resCap.captainNom);
      }
      if (resCap.equipeLabel && teamLabels.indexOf(resCap.equipeLabel) === -1) {
        teamLabels.push(resCap.equipeLabel);
      }
      resCap.captainLicences.forEach(function(lic) {
        if (allCaptainLicences.indexOf(lic) === -1) allCaptainLicences.push(lic);
      });
    }

    return {
      success: true,
      adherentNomPrenom: foundName,
      captainLicences: allCaptainLicences,
      captainNames: allCaptainNames,
      teamLabels: teamLabels,
      impactedCount: impactedMatches.length
    };
  }

  var dateRencontre = String((payload && payload.dateRencontre) || '').trim().slice(0, 32);
  var equipeLabel = String((payload && payload.equipeLabel) || '').trim().slice(0, 80);
  var rencontreId = String((payload && payload.rencontreId) || '').trim();

  if (!dateRencontre) {
    return { success: false, error: 'Date de rencontre manquante.' };
  }

  var cdKey = 'tcm_mabs_cd_' + getPortalOtpCacheKey(foundLic) + '_' + dateRencontre.replace(/[^a-zA-Z0-9]/g, '');
  if (cache.get(cdKey)) {
    return {
      success: false,
      error: 'Un empêchement a déjà été envoyé pour cette rencontre il y a moins de 60 secondes.'
    };
  }
  cache.put(cdKey, '1', 60);

  var resolved = resolveMatchCaptainFromSheetGas(
    rRows,
    rCols,
    ctx.rows,
    ctx.cols,
    rencontreId,
    dateRencontre,
    equipeLabel
  );

  return {
    success: true,
    adherentNomPrenom: foundName,
    captainNom: resolved.captainNom,
    captainLicences: resolved.captainLicences,
    equipeLabel: resolved.equipeLabel
  };
}

function sanitizeAvailabilityTextGas(val, maxLen) {
  var cleaned = String(val || '')
    .replace(/[\\r\\n\\t]+/g, ' ')
    .trim()
    .replace(/^[=+\\-@]+/, '')
    .slice(0, maxLen || 160);
  return safeCellValue(cleaned);
}

function ensureDisponibilitesRencontresSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Disponibilites_Rencontres');
  if (!sheet) {
    sheet = ss.insertSheet('Disponibilites_Rencontres');
    sheet.appendRow([
      'Cle',
      'ID Rencontre',
      'Date Rencontre',
      'AdherentId',
      'Licence',
      'Nom Prenom',
      'Classement',
      'Statut',
      'Preference Jeu',
      'Creneau',
      'Motif',
      'Commentaire',
      'Source',
      'Date Reponse',
      'UpdatedAt'
    ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureIndisponibilitesJoueursSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Indisponibilites_Joueurs');
  if (!sheet) {
    sheet = ss.insertSheet('Indisponibilites_Joueurs');
    sheet.appendRow([
      'ID',
      'AdherentId',
      'Licence',
      'Nom Prenom',
      'Date Debut',
      'Date Fin',
      'Motif',
      'Commentaire',
      'UpdatedAt'
    ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function upsertDisponibiliteRowGas(params) {
  var rencontreId = String(params.rencontreId || '').trim().slice(0, 80);
  var dateRencontre = String(params.dateRencontre || '').trim().slice(0, 32);
  var adherentId = String(params.adherentId || '').trim().slice(0, 80);
  var licence = normalizePortalLicence(params.licence || '');
  var nomPrenom = String(params.nomPrenom || '').trim().slice(0, 120);
  var classement = String(params.classement || '').trim().slice(0, 20);
  var statut = String(params.statut || '').trim().toLowerCase();
  var preferenceJeu = String(params.preferenceJeu || 'simple_et_double').trim();
  var creneauPrefere = String(params.creneauPrefere || 'journee').trim();
  var source = String(params.source || 'adherent').trim().toLowerCase() === 'capitaine' ? 'capitaine' : 'adherent';

  if (!rencontreId) return { success: false, error: 'Identifiant de rencontre manquant.' };
  if (['disponible', 'incertain', 'indisponible'].indexOf(statut) === -1) {
    return { success: false, error: 'Statut de disponibilité invalide.' };
  }
  if (!adherentId && !licence && !nomPrenom) {
    return { success: false, error: 'Joueur manquant.' };
  }

  var validPrefs = ['simple_et_double', 'simple_seul', 'double_seul'];
  if (validPrefs.indexOf(preferenceJeu) === -1) preferenceJeu = 'simple_et_double';
  var validCreneaux = ['journee', 'matin_9h', 'apres_midi_14h'];
  if (validCreneaux.indexOf(creneauPrefere) === -1) creneauPrefere = 'journee';

  var sheet = ensureDisponibilitesRencontresSheet();
  var rows = sheet.getDataRange().getValues();
  var normKey = rencontreId + '::' + (licence || adherentId || normalizeTextForPushGas(nomPrenom));
  var nowIso = new Date().toISOString();
  var dateReponse = Utilities.formatDate(new Date(), 'Europe/Paris', 'dd/MM/yyyy HH:mm');

  var matchRowIdx = -1;
  for (var i = 1; i < rows.length; i++) {
    var rowKey = String(rows[i][0] || '').trim();
    var rowMatchId = String(rows[i][1] || '').trim();
    var rowAdhId = String(rows[i][3] || '').trim();
    var rowLic = normalizePortalLicence(rows[i][4] || '');
    var sameMatch = rowMatchId === rencontreId;
    var samePlayer =
      (licence && rowLic && licencesMatchPortal(licence, rowLic)) ||
      (adherentId && rowAdhId && adherentId === rowAdhId);
    if (rowKey === normKey || (sameMatch && samePlayer)) {
      matchRowIdx = i;
      break;
    }
  }

  var rowArr = [
    safeCellValue(normKey),
    safeCellValue(rencontreId),
    safeCellValue(dateRencontre),
    safeCellValue(adherentId),
    safeCellValue(licence),
    sanitizeAvailabilityTextGas(nomPrenom, 120),
    safeCellValue(classement),
    safeCellValue(statut),
    safeCellValue(preferenceJeu),
    safeCellValue(creneauPrefere),
    sanitizeAvailabilityTextGas(params.motif || '', 80),
    sanitizeAvailabilityTextGas(params.commentaire || '', 220),
    safeCellValue(source),
    safeCellValue(dateReponse),
    safeCellValue(nowIso)
  ];

  if (matchRowIdx >= 1) {
    sheet.getRange(matchRowIdx + 1, 1, 1, rowArr.length).setValues([rowArr]);
  } else {
    sheet.appendRow(rowArr);
  }

  return {
    success: true,
    disponibilite: {
      rencontreId: rencontreId,
      adherentId: adherentId,
      licence: licence,
      nomPrenom: nomPrenom,
      classement: classement,
      statut: statut,
      preferenceJeu: preferenceJeu,
      creneauPrefere: creneauPrefere,
      motif: String(params.motif || '').trim().replace(/^[=+\\-@]+/, '').slice(0, 80) || undefined,
      commentaire: String(params.commentaire || '').trim().replace(/^[=+\\-@]+/, '').slice(0, 220) || undefined,
      source: source,
      dateReponse: dateReponse,
      updatedAt: nowIso
    }
  };
}

function handleSaveAdherentDisponibilite(payload) {
  var ctx = verifyPortalSessionForPushGas(payload && payload.sessionToken, payload && payload.licence);
  if (!ctx.ok) return { success: false, error: ctx.error };

  var foundLic = ctx.match.rowLic;
  var foundName = String(ctx.match.row[ctx.cols.nomPrenom] || '').trim();
  var foundClassement = ctx.cols.classement >= 0 ? String(ctx.match.row[ctx.cols.classement] || '').trim() : '';

  return upsertDisponibiliteRowGas({
    rencontreId: payload && payload.rencontreId,
    dateRencontre: payload && payload.dateRencontre,
    adherentId: (payload && payload.adherentId) || ('adh-' + ctx.match.rowIdx),
    licence: foundLic,
    nomPrenom: foundName,
    classement: foundClassement,
    statut: payload && payload.statut,
    preferenceJeu: payload && payload.preferenceJeu,
    creneauPrefere: payload && payload.creneauPrefere,
    motif: payload && payload.motif,
    commentaire: payload && payload.commentaire,
    source: 'adherent'
  });
}

function handleSaveCaptainDisponibilite(payload) {
  return upsertDisponibiliteRowGas({
    rencontreId: payload && payload.rencontreId,
    dateRencontre: payload && payload.dateRencontre,
    adherentId: payload && payload.adherentId,
    licence: payload && payload.licence,
    nomPrenom: payload && payload.nomPrenom,
    classement: payload && payload.classement,
    statut: payload && payload.statut,
    preferenceJeu: payload && payload.preferenceJeu,
    creneauPrefere: payload && payload.creneauPrefere,
    motif: payload && payload.motif,
    commentaire: payload && payload.commentaire,
    source: 'capitaine'
  });
}

function handleSaveAdherentIndisponibilite(payload) {
  var ctx = verifyPortalSessionForPushGas(payload && payload.sessionToken, payload && payload.licence);
  if (!ctx.ok) return { success: false, error: ctx.error };

  var dateDebut = String((payload && payload.dateDebut) || '').trim().slice(0, 20);
  var dateFin = String((payload && payload.dateFin) || '').trim().slice(0, 20);
  var motifRaw = String((payload && payload.motif) || 'Blessure').trim().replace(/^[=+\\-@]+/, '').slice(0, 60);
  var commentaireRaw = String((payload && payload.commentaire) || '').trim().replace(/[\\r\\n\\t]+/g, ' ').replace(/^[=+\\-@]+/, '').slice(0, 200);

  if (!/^\\d{2}\\/\\d{2}\\/\\d{4}$/.test(dateDebut) || !/^\\d{2}\\/\\d{2}\\/\\d{4}$/.test(dateFin)) {
    return { success: false, error: 'Les dates de début et de fin doivent être au format JJ/MM/AAAA.' };
  }

  var foundLic = ctx.match.rowLic;
  var foundName = String(ctx.match.row[ctx.cols.nomPrenom] || '').trim();
  var adherentId = String((payload && payload.adherentId) || ('adh-' + ctx.match.rowIdx)).trim();
  var id = String((payload && payload.id) || ('indispo-' + Date.now() + '-' + Math.floor(Math.random() * 1000))).trim();
  var nowIso = new Date().toISOString();

  var sheet = ensureIndisponibilitesJoueursSheet();
  var rows = sheet.getDataRange().getValues();
  var matchRowIdx = -1;
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      var rowLic = normalizePortalLicence(rows[i][2] || '');
      if (rowLic && !licencesMatchPortal(rowLic, foundLic)) {
        return { success: false, error: 'Modification non autorisée pour cette licence.' };
      }
      matchRowIdx = i;
      break;
    }
  }

  var rowArr = [
    safeCellValue(id),
    safeCellValue(adherentId),
    safeCellValue(foundLic),
    sanitizeAvailabilityTextGas(foundName, 120),
    safeCellValue(dateDebut),
    safeCellValue(dateFin),
    safeCellValue(motifRaw || 'Blessure'),
    safeCellValue(commentaireRaw),
    safeCellValue(nowIso)
  ];

  if (matchRowIdx >= 1) {
    sheet.getRange(matchRowIdx + 1, 1, 1, rowArr.length).setValues([rowArr]);
  } else {
    sheet.appendRow(rowArr);
  }

  return {
    success: true,
    indisponibilite: {
      id: id,
      adherentId: adherentId,
      licence: foundLic,
      nomPrenom: foundName,
      dateDebut: dateDebut,
      dateFin: dateFin,
      motif: motifRaw || 'Blessure',
      commentaire: commentaireRaw || undefined,
      updatedAt: nowIso
    }
  };
}

function handleDeleteAdherentIndisponibilite(payload) {
  var ctx = verifyPortalSessionForPushGas(payload && payload.sessionToken, payload && payload.licence);
  if (!ctx.ok) return { success: false, error: ctx.error };

  var id = String((payload && payload.id) || '').trim();
  if (!id) return { success: false, error: 'Identifiant manquant.' };

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Indisponibilites_Joueurs');
  if (!sheet) return { success: true, id: id };

  var foundLic = ctx.match.rowLic;
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === id) {
      var rowLic = normalizePortalLicence(rows[i][2] || '');
      if (rowLic && !licencesMatchPortal(rowLic, foundLic)) {
        return { success: false, error: 'Suppression non autorisée pour cette licence.' };
      }
      sheet.deleteRow(i + 1);
      return { success: true, id: id };
    }
  }
  return { success: true, id: id };
}`;

  const handleCopy = (content: string) => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div 
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div 
        className="relative w-full max-w-3xl bg-[#141820] border border-[#2b3342] rounded-3xl overflow-hidden shadow-2xl my-6 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="p-5 border-b border-[#252b37] flex items-center justify-between bg-[#191e28]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#E65100] text-white flex items-center justify-center shadow-lg shadow-orange-950/60 font-black">
              <FileCode2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-heading font-black text-white text-base sm:text-lg">
                Fichiers Google Apps Script & Règles FFT 2027
              </h2>
              <p className="text-xs text-zinc-400">
                Code backend Google Sheets avec module d'éligibilité pour les capitaines
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Onglets de sélection */}
        <div className="px-5 pt-3 pb-2 border-b border-[#252b37] flex items-center justify-between bg-[#11141a]">
          <div className="flex space-x-2">
            <button
              onClick={() => setActiveFile('codegs')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                activeFile === 'codegs'
                  ? 'bg-[#E65100] text-white'
                  : 'text-zinc-400 hover:text-white bg-[#191e28]'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Code.gs</span>
            </button>

            <button
              onClick={() => setActiveFile('bareme')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                activeFile === 'bareme'
                  ? 'bg-[#E65100] text-white'
                  : 'text-zinc-400 hover:text-white bg-[#191e28]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Barème FFT 2027</span>
            </button>

            <button
              onClick={() => setActiveFile('guide')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                activeFile === 'guide'
                  ? 'bg-[#E65100] text-white'
                  : 'text-zinc-400 hover:text-white bg-[#191e28]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Guide Déploiement</span>
            </button>
          </div>

          {activeFile === 'codegs' && (
            <button
              onClick={() => handleCopy(CODE_GS_CONTENT)}
              className="flex items-center space-x-1.5 px-3 py-1 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 text-[#FF6D00] border border-orange-500/40 text-xs font-bold transition cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copié !' : 'Copier le code'}</span>
            </button>
          )}
        </div>

        {/* Contenu */}
        <div className="flex-1 overflow-y-auto p-5 text-xs">
          {activeFile === 'codegs' && (
            <pre className="font-mono text-[11px] text-zinc-300 bg-[#0c0e12] p-4 rounded-2xl border border-zinc-800/80 overflow-x-auto leading-relaxed">
              <code>{CODE_GS_CONTENT}</code>
            </pre>
          )}

          {activeFile === 'bareme' && (
            <div className="space-y-4 text-zinc-300">
              <div className="p-4 rounded-2xl bg-[#1a1f29] border border-[#2b3342] space-y-2">
                <h3 className="font-bold text-white text-sm">1. Règle Licence Officielle FFT</h3>
                <p className="text-xs text-zinc-400">
                  Seuls les statuts de licence <strong>C</strong> (Club / Compétition) et <strong>W</strong> (Web Compétition multi-raquettes) permettent d'aligner un joueur en rencontre officielle interclubs. Les licences D (Découverte), S (Scolaire) ou non renouvelées bloquent la sélection.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#1a1f29] border border-[#2b3342] space-y-2">
                <h3 className="font-bold text-white text-sm">2. Règle Sexe / Civilité</h3>
                <p className="text-xs text-zinc-400">
                  Correspondance stricte entre 'Civilité' (Monsieur = H, Madame = F) et 'Sexe de l'homologation' de la rencontre. Une joueuse Madame ne peut être alignée sur une feuille de match Messieurs et inversement (sauf épreuve Mixte).
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#1a1f29] border border-[#2b3342] space-y-2">
                <h3 className="font-bold text-white text-sm">3. Barème des Âges - Millésime FFT 2027</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-black/30 border border-zinc-800">
                    <strong className="text-white">11/12 ans :</strong> nés en 2015 et 2016
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-zinc-800">
                    <strong className="text-white">13/14 ans :</strong> nés en 2013 et 2014
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-zinc-800">
                    <strong className="text-white">15/16 ans :</strong> nés en 2011 et 2012
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-zinc-800">
                    <strong className="text-white">17/18 ans :</strong> nés en 2009 et 2010
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-zinc-800">
                    <strong className="text-white">Seniors :</strong> nés en 2008 et avant
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-zinc-800">
                    <strong className="text-white">Seniors +35 :</strong> nés entre 1988 et 1992 (et avant)
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-zinc-800">
                    <strong className="text-white">Seniors +45 :</strong> nés entre 1978 et 1982 (et avant)
                  </div>
                  <div className="p-2.5 rounded-xl bg-black/30 border border-zinc-800">
                    <strong className="text-white">Seniors +55 :</strong> nés en 1972 et avant
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeFile === 'guide' && (
            <div className="space-y-4 text-zinc-300">
              <div className="p-4 rounded-2xl bg-[#1a1f29] border border-[#2b3342] space-y-2">
                <h3 className="font-bold text-white text-sm">Étape 1 : Préparer le Google Sheets</h3>
                <p className="text-xs text-zinc-400">
                  Dans votre classeur, assurez-vous d'avoir les 2 onglets :
                </p>
                <ul className="list-disc list-inside space-y-1 text-xs">
                  <li><strong className="text-white">Adhérents</strong> : avec colonnes <code>NOM Prénom, Civilité, Date Naiss., Type Licence, Solde dû, Téléphone Portable, Email, Dernier class. tennis, Licence, Age sportif, Groupe enseignement, Compte Ten'UP</code></li>
                  <li><strong className="text-white">Rencontres</strong> : avec colonnes <code>Date de la rencontre, Libellé de l'homologation, Catégorie d'âge de l'homologation, Sexe de l'homologation, Numéro de l'équipe, Club d'accueil nom, Club visiteur nom, Score, Nom capitaine, Portable capitaine, Mail capitaine</code></li>
                </ul>
              </div>

              <div className="p-4 rounded-2xl bg-[#1a1f29] border border-[#2b3342] space-y-2">
                <h3 className="font-bold text-white text-sm">Étape 2 : Coller le code</h3>
                <p className="text-xs text-zinc-400">
                  1. Cliquez sur <strong className="text-white">Extensions &gt; Apps Script</strong>.<br/>
                  2. Remplacez le contenu de <code>Code.gs</code> par le code ci-dessus.<br/>
                  3. Cliquez sur Enregistrer (icône disquette).
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#1a1f29] border border-[#2b3342] space-y-2">
                <h3 className="font-bold text-white text-sm">Étape 3 : Déployer la Web App</h3>
                <p className="text-xs text-zinc-400">
                  1. Cliquez sur <strong className="text-white">Déployer &gt; Nouveau déploiement &gt; Application Web</strong>.<br/>
                  2. Exécuter en tant que : <strong>Moi</strong>.<br/>
                  3. Qui a accès : <strong>Tout le monde</strong>.<br/>
                  4. Collez l'URL obtenue dans l'onglet <em>Infos Club</em> de l'application !
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#252b37] bg-[#11141a] flex items-center justify-between">
          <span className="text-[11px] text-zinc-500">
            Fichier physique sauvegardé sous <code>/Code.gs</code>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold transition cursor-pointer"
          >
            Fermer
          </button>
        </div>

      </div>
    </div>
  );
};
