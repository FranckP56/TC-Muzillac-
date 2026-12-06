import { Rencontre, Adherent, MatchComposition } from '../types/tennis';
import { getDoubleRankingWeight } from './ranking';
import { getRequiredSex } from './fftEligibility';
import { normalizeDateString, parseDateToJs, isBadenCupMatch } from './dateUtils';
import { findRuleForRencontre } from './rulesManager';

export type CompetitionCategoryType = 
  | 'seniors_regional'
  | 'seniors_dept_hommes'
  | 'seniors_dept_dames'
  | 'seniors_plus'
  | 'jeunes';

export interface CompetitionFormatInfo {
  type: CompetitionCategoryType;
  categoryLabel: string;
  divisionLabel: string;
  isRegional: boolean;
  isJeunes: boolean;
  isUnder10: boolean;
  isSeniorsPlus: boolean;
  isBadenCup?: boolean;
  numSingles: number;
  numDoubles: number;
  minPlayers: number;
  maxPlayers: number;
  pointsSystem: string;
  matchRules: string;
  doubleRules: string;
  expectedDay: 'Samedi' | 'Dimanche' | 'Semaine';
  orderOfPlay: string;
  doubleWeightStrict: boolean;
}

export const TCM_VENUES = [
  {
    id: 'clos_des_moines_resine',
    name: 'Clos des Moines - 2 courts couverts résine (TCM)',
    courtsCount: 2,
    type: 'home',
    description: 'Complexe du Clos des Moines, Rue du Stade, 56190 Muzillac'
  },
  {
    id: 'clos_des_moines_exterieur',
    name: 'Clos des Moines - 2 courts extérieurs béton poreux (TCM)',
    courtsCount: 2,
    type: 'home',
    description: 'Complexe du Clos des Moines, courts extérieurs'
  },
  {
    id: 'tc_nivillac',
    name: 'Salle du TC Nivillac (Emprunt TCM 3 équipes)',
    courtsCount: 2,
    type: 'emprunt',
    description: 'Salle omnisports / tennis de Nivillac - Empruntée lorsque 3 équipes reçoivent en même temps'
  },
  {
    id: 'salle_municipale',
    name: 'Salle omnisports municipale de repli',
    courtsCount: 1,
    type: 'repli',
    description: 'Complexe sportif de Muzillac (repli intempéries)'
  },
  {
    id: 'deplacement',
    name: 'Déplacement / Installations du club adverse',
    courtsCount: 2,
    type: 'away',
    description: 'Club visiteur en championnat'
  }
];

export const STANDARD_HOURS = ['09:00', '14:00'];

/**
 * Analyse une rencontre et détermine le format réglementaire officiel FFT & Ligue de Bretagne
 */
export function getCompetitionFormat(
  rencontre: Rencontre,
  options?: { formatReduit?: boolean }
): CompetitionFormatInfo {
  // Surcharge prioritaire si une règle personnalisée a été enregistrée par l'administrateur
  const customRule = findRuleForRencontre(rencontre);
  if (customRule && customRule.isCustomized) {
    const isRegional = customRule.level === 'Régional';
    const isJeunes = customRule.categoryAge.toLowerCase().includes('jeune') || customRule.categoryAge.toLowerCase().includes('10');
    const isUnder10 = customRule.id === 'jeunes_galaxie';
    const isBaden = customRule.id === 'baden_cup_65' || isBadenCupMatch(rencontre);
    const isSeniorsPlus = isBaden || customRule.categoryAge.toLowerCase().includes('+');
    const type: CompetitionCategoryType = isJeunes 
      ? 'jeunes' 
      : isSeniorsPlus 
        ? 'seniors_plus' 
        : isRegional 
          ? 'seniors_regional' 
          : (rencontre.sexeHomologation === 'Dames' ? 'seniors_dept_dames' : 'seniors_dept_hommes');

    return {
      type,
      categoryLabel: customRule.title,
      divisionLabel: customRule.division,
      isRegional,
      isJeunes,
      isUnder10,
      isSeniorsPlus,
      isBadenCup: isBaden,
      numSingles: options?.formatReduit ? Math.min(3, customRule.numSingles) : customRule.numSingles,
      numDoubles: customRule.numDoubles,
      minPlayers: customRule.minPlayers,
      maxPlayers: customRule.maxPlayers,
      pointsSystem: customRule.pointsSystem,
      matchRules: customRule.singlesGameFormat,
      doubleRules: customRule.doublesGameFormat,
      expectedDay: customRule.expectedDay,
      orderOfPlay: customRule.orderOfPlay,
      doubleWeightStrict: customRule.doubleWeightStrict,
    };
  }

  const cat = (rencontre.categorieAgeHomologation || '').toLowerCase();
  const lib = (rencontre.libelleHomologation || '').toLowerCase();
  const niv = (rencontre.niveauHomologation || '').toLowerCase();
  const div = (rencontre.division || '').toLowerCase();
  const sexe = rencontre.sexeHomologation;

  const youthSearch = `${cat} ${lib} ${div} ${rencontre.numeroEquipe || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const normCat = cat.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 1. Détection Jeunes (ordre strict : 13-18 ans AVANT 11/12 et <10 ans)
  const is13To18 =
    /(?:^|[^\d])1[3-8]\s*[\/\-]\s*1[4-8](?:[^\d]|$)/.test(youthSearch) ||
    /(?:^|[^\d])(13|14|15|16|17|18)\s*ans(?:[^\d]|$)/.test(youthSearch) ||
    /(?:^|[^\d])u1[4-8](?:[^\d]|$)/.test(youthSearch) ||
    /(?:^|[^\d])(13|14|15|16|17|18)(?:[^\d]|$)/.test(normCat);

  const is11To12 =
    !is13To18 && (
      /(?:^|[^\d])11\s*[\/\-]\s*12(?:[^\d]|$)/.test(youthSearch) ||
      /(?:^|[^\d])(11|12)\s*ans(?:[^\d]|$)/.test(youthSearch) ||
      /(?:^|[^\d])u1[12](?:[^\d]|$)/.test(youthSearch) ||
      /(?:^|[^\d])(11|12)(?:[^\d]|$)/.test(normCat)
    );

  const isUnder10 =
    !is13To18 &&
    !is11To12 && (
      youthSearch.includes('galaxie') ||
      normCat.includes('rouge') || normCat.includes('orange') ||
      normCat.includes('vert') || normCat.includes('violet') ||
      /(?:^|[^\d])(7|8|9|10)\s*ans(?:[^\d]|$)/.test(youthSearch) ||
      /(?:^|[^\d])[789]\s*[\/\-]\s*10(?:[^\d]|$)/.test(youthSearch) ||
      /(?:^|[^\d])u(8|9|10)(?:[^\d]|$)/.test(youthSearch) ||
      /(?:^|[^\d])(7|8|9|10)(?:[^\d]|$)/.test(normCat)
    );

  const isJeunes =
    is13To18 ||
    is11To12 ||
    isUnder10 ||
    youthSearch.includes('jeune');

  if (isJeunes) {
    // RÈGLE COMITÉ DU MORBIHAN (56) :
    // - Les rencontres 11/12 ans et Galaxie se disputent en 2 simples et 1 double (2S + 1D = 3 matchs).
    // - Les rencontres 13/14 ans, 15/16 ans et 17/18 ans se disputent en 3 simples et 1 double (3S + 1D = 4 matchs).
    if (is13To18) {
      return {
        type: 'jeunes',
        categoryLabel: 'Championnat Jeunes 13/14 & 17/18 ans (3S + 1D)',
        divisionLabel: 'Comité du Morbihan (Départemental)',
        isRegional: false,
        isJeunes: true,
        isUnder10: false,
        isSeniorsPlus: false,
        numSingles: options?.formatReduit ? 2 : 3,
        numDoubles: 1,
        minPlayers: 3,
        maxPlayers: 5,
        pointsSystem: '3 simples (1 pt chacun) + 1 double (1 pt) = 4 points en jeu',
        matchRules: '13/14 & 17/18 ans : Format 2 (2 sets à 6 jeux, 3e set Super Tie-Break 10 points). Balles dures sur terrain classique.',
        doubleRules: 'Double systématiquement en formule simplifiée (point décisif No-Ad et Super Tie-Break 10 points au 3e set). Les joueurs de simple peuvent faire le double.',
        expectedDay: 'Samedi',
        orderOfPlay: 'Simples 1, 2, 3 puis le Double (sur 2 courts : S1 & S2 lancés, puis S3 & Double).',
        doubleWeightStrict: false,
      };
    }

    return {
      type: 'jeunes',
      categoryLabel: isUnder10
        ? 'Galaxie Tennis (< 10 ans : 2S + 1D)'
        : 'Championnat Jeunes 11/12 ans (2S + 1D)',
      divisionLabel: 'Comité du Morbihan / Ligue de Bretagne',
      isRegional: false,
      isJeunes: true,
      isUnder10,
      isSeniorsPlus: false,
      numSingles: 2,
      numDoubles: 1,
      minPlayers: 2,
      maxPlayers: 3,
      pointsSystem: '2 simples (1 pt chacun) + 1 double (1 pt) = 3 points en jeu',
      matchRules: isUnder10
        ? 'Moins de 10 ans (Galaxie Tennis) : Terrains réduits & balles souples/intermédiaires. Formats très courts (sets de 3 ou 4 jeux, point décisif No-Ad, super tie-break).'
        : '11/12 ans : Terrain classique & balles dures. Simples au meilleur des 3 sets (3e set Super Tie-Break 10 points en départemental).',
      doubleRules: 'Double en formule simplifiée (point décisif No-Ad et Super Tie-Break 10 points au 3e set). Les 2 joueurs de simple peuvent faire le double ensemble.',
      expectedDay: 'Samedi',
      orderOfPlay: 'Simple 1, Simple 2, puis le Double',
      doubleWeightStrict: false,
    };
  }

  // 2. Détection Baden Cup (+65 ans en semaine) & Seniors+ (Vétérans : +35, +45, +55, +65...)
  const isBadenCup = isBadenCupMatch(rencontre) || lib.includes('baden') || cat.includes('65') || div.includes('baden');
  const isSeniorsPlus = 
    isBadenCup ||
    normCat.includes('+') ||
    youthSearch.includes('veteran') ||
    youthSearch.includes('senior+') ||
    /(?:^|[^\d])\+?(35|45|55|65|70|75)(?:[^\d]|$)/.test(youthSearch);

  if (isBadenCup) {
    return {
      type: 'seniors_plus',
      categoryLabel: 'Coupe Baden Cup +65 (En semaine)',
      divisionLabel: div.toUpperCase() || 'Baden Cup +65',
      isRegional: false,
      isJeunes: false,
      isUnder10: false,
      isSeniorsPlus: true,
      isBadenCup: true,
      numSingles: 3,
      numDoubles: 1,
      minPlayers: 3,
      maxPlayers: 5,
      pointsSystem: '3 simples + 1 double',
      matchRules: 'Rencontres de Baden Cup disputées en semaine. 3 simples + 1 double.',
      doubleRules: 'Double avec point décisif No-Ad et Super Tie-Break 10 points au 3e set.',
      expectedDay: 'Semaine',
      orderOfPlay: 'Simples à suivre puis le Double (ou proposition du capitaine visiteur avant jeudi 20h)',
      doubleWeightStrict: false,
    };
  }

  if (isSeniorsPlus) {
    return {
      type: 'seniors_plus',
      categoryLabel: 'Championnat Seniors+ (Vétérans Harmonisé Bretagne)',
      divisionLabel: 'Toutes divisions (Régional & Départemental)',
      isRegional: niv.includes('région') || lib.includes('région'),
      isJeunes: false,
      isUnder10: false,
      isSeniorsPlus: true,
      numSingles: 3,
      numDoubles: 1,
      minPlayers: 3,
      maxPlayers: 5,
      pointsSystem: '3 simples (1 pt chacun) + 1 double (1 ou 2 pts selon division)',
      matchRules: 'Simples : Format classique (2 sets à 6 jeux, 3e set traditionnel ou super tie-break selon les divisions).',
      doubleRules: 'Double : Format raccourci avec point décisif (No-Ad à 40A) et Super Tie-Break en 10 points en guise de 3e set (protection physique des joueurs).',
      expectedDay: 'Dimanche',
      orderOfPlay: 'Simple 1, Simple 2, Simple 3, puis le Double',
      doubleWeightStrict: false,
    };
  }

  // 3. Seniors Régional, Pré-Régionale et Départemental (D1, D2, D3)
  const reqSex = getRequiredSex(rencontre);
  const isFemme = reqSex === 'F';
  const combined = `${div} ${lib} ${niv}`.toLowerCase();

  // Détection Pré-Régionale (division qualificative Pré-Régionale)
  const isPreRegionale = 
    combined.includes('pré-rég') || 
    combined.includes('pre-reg') || 
    combined.includes('prérég') || 
    combined.includes('prereg') || 
    combined.includes('pré région') || 
    combined.includes('pre region') || 
    div === 'pr' || 
    div.startsWith('pr ') || 
    div.endsWith(' pr') ||
    combined.includes('qualificative pré-régionale') ||
    combined.includes('qualificative pre-regionale');

  // Détection Championnat Régional pur (Pré-Nationale, R1, R2, R3)
  const isPureRegional = 
    !isPreRegionale && (
      combined.includes('pré-nat') || 
      combined.includes('prenat') || 
      div.includes('r1') || 
      div.includes('r2') || 
      div.includes('r3') || 
      div.includes('pn') ||
      (niv.includes('région') && !isPreRegionale)
    );

  // Détection Division D1
  const isD1 = 
    !isPreRegionale && !isPureRegional && (
      div.includes('d1') || 
      div.includes('division 1') || 
      div.includes('1ère division') || 
      div.includes('1ere division') || 
      div === '1' ||
      lib.includes('division 1') ||
      lib.includes(' d1')
    );

  // Détection Division D2
  const isD2 = 
    !isPreRegionale && !isPureRegional && !isD1 && (
      div.includes('d2') || 
      div.includes('division 2') || 
      div.includes('2ème division') || 
      div.includes('2eme division') || 
      div === '2' ||
      lib.includes('division 2') ||
      lib.includes(' d2')
    );

  // Détection Division D3 (ou inférieure)
  const isD3 = 
    !isPreRegionale && !isPureRegional && !isD1 && !isD2 && (
      div.includes('d3') || 
      div.includes('division 3') || 
      div.includes('3ème division') || 
      div.includes('3eme division') || 
      div === '3' ||
      lib.includes('division 3') ||
      lib.includes(' d3')
    );

  // CAS A : Régional pur (Pré-Nationale, R1, R2, R3) — 4 simples + 2 doubles
  if (isPureRegional) {
    return {
      type: 'seniors_regional',
      categoryLabel: 'Championnat Régional Seniors (Ligue de Bretagne)',
      divisionLabel: div.toUpperCase() || 'Régionale',
      isRegional: true,
      isJeunes: false,
      isUnder10: false,
      isSeniorsPlus: false,
      numSingles: 4,
      numDoubles: 2,
      minPlayers: 4,
      maxPlayers: 6,
      pointsSystem: '4 simples (1 pt chacun) + 2 doubles (1 pt chacun) = 6 points en jeu',
      matchRules: 'Simples : 2 sets à 6 jeux avec avantage, 3e set classique.',
      doubleRules: 'RÈGLE DES DOUBLES FFT : 2 doubles disputés. Le poids du Double 1 (somme des poids de double des 2 joueurs) doit être inférieur ou égal au Double 2 (Poids D1 ≤ Poids D2).',
      expectedDay: 'Dimanche',
      orderOfPlay: 'Simples 4 et 2 en simultané, puis Simples 3 et 1, puis Doubles 1 et 2',
      doubleWeightStrict: true,
    };
  }

  // CAS B : Division qualificative Pré-Régionale (Féminin & Masculin) — 4 simples + 2 doubles
  if (isPreRegionale) {
    return {
      type: 'seniors_regional',
      categoryLabel: isFemme ? 'Division qualificative Pré-Régionale Féminine' : 'Division qualificative Pré-Régionale Masculine',
      divisionLabel: 'Pré-Régionale',
      isRegional: true,
      isJeunes: false,
      isUnder10: false,
      isSeniorsPlus: false,
      numSingles: 4,
      numDoubles: 2,
      minPlayers: 4,
      maxPlayers: 6,
      pointsSystem: '4 simples (1 pt chacun) + 2 doubles (1 pt chacun) = 6 points en jeu',
      matchRules: 'Simples : 2 sets à 6 jeux avec avantage, 3e set classique.',
      doubleRules: 'RÈGLE DES DOUBLES FFT : 2 doubles disputés en Pré-Régionale. Le poids du Double 1 doit être inférieur ou égal au Double 2 (Poids D1 ≤ Poids D2).',
      expectedDay: 'Dimanche',
      orderOfPlay: 'Désaccord capitaines : 4-2, 3-1, doubles sur 2 courts OU 4-2, Double 2, 3-1, Double 1 sur 1 court',
      doubleWeightStrict: true,
    };
  }

  // CAS C : Division D1
  if (isD1) {
    if (isFemme) {
      // D1 Féminine : 4 simples + 1 double
      return {
        type: 'seniors_dept_dames',
        categoryLabel: 'Championnat Départemental Seniors Dames — Division 1 (D1)',
        divisionLabel: 'Division 1 (D1)',
        isRegional: false,
        isJeunes: false,
        isUnder10: false,
        isSeniorsPlus: false,
        numSingles: 4,
        numDoubles: 1,
        minPlayers: 4,
        maxPlayers: 5,
        pointsSystem: '4 simples (1 pt chacun) + 1 double (2 pts / point décisif) = 6 points',
        matchRules: 'Simples : Format officiel départemental au meilleur des 3 sets.',
        doubleRules: '1 double disputé (compte double ou point décisif en cas d\'égalité).',
        expectedDay: 'Dimanche',
        orderOfPlay: 'Simples 4 à 1 dans l\'ordre décroissant des classements, suivis du double',
        doubleWeightStrict: false,
      };
    } else {
      // D1 Masculine (Nouveauté 2027) : 4 simples + 2 doubles
      return {
        type: 'seniors_dept_hommes',
        categoryLabel: 'Championnat Départemental Seniors Messieurs — Division 1 (D1 - Nouveauté 2027)',
        divisionLabel: 'Division 1 (D1 - Nouveauté 2027)',
        isRegional: false,
        isJeunes: false,
        isUnder10: false,
        isSeniorsPlus: false,
        numSingles: 4,
        numDoubles: 2,
        minPlayers: 4,
        maxPlayers: 6,
        pointsSystem: '4 simples (1 pt chacun) + 2 doubles (1 pt chacun) = 6 points en jeu',
        matchRules: 'Simples : Format officiel départemental au meilleur des 3 sets.',
        doubleRules: 'NOUVEAUTÉ 2027 : 2 doubles disputés en D1 Messieurs ! Le poids du Double 1 doit être inférieur ou égal au Double 2 (Poids D1 ≤ Poids D2).',
        expectedDay: 'Dimanche',
        orderOfPlay: 'Ordre 4-3-2-1 puis doubles (ou 4-3, 2-1 sur 2 courts)',
        doubleWeightStrict: true,
      };
    }
  }

  // CAS D : Division D2
  if (isD2) {
    if (isFemme) {
      // D2 Féminine : 3 simples + 1 double
      return {
        type: 'seniors_dept_dames',
        categoryLabel: 'Championnat Départemental Seniors Dames — Division 2 (D2)',
        divisionLabel: 'Division 2 (D2)',
        isRegional: false,
        isJeunes: false,
        isUnder10: false,
        isSeniorsPlus: false,
        numSingles: 3,
        numDoubles: 1,
        minPlayers: 3,
        maxPlayers: 5,
        pointsSystem: '3 simples (1 pt chacun) + 1 double (2 pts / point décisif) = 5 points',
        matchRules: 'Simples : Format officiel départemental au meilleur des 3 sets.',
        doubleRules: '1 double disputé (compte double ou sert de point décisif).',
        expectedDay: 'Dimanche',
        orderOfPlay: 'Ordre officiel 1-2-3 - double (sur 2 courts : Simple 3 et Double en même temps)',
        doubleWeightStrict: false,
      };
    } else {
      // D2 Masculine : 5 simples + 1 double
      const numSingles = options?.formatReduit ? 3 : 5;
      return {
        type: 'seniors_dept_hommes',
        categoryLabel: 'Championnat Départemental Seniors Messieurs — Division 2 (D2)',
        divisionLabel: 'Division 2 (D2)',
        isRegional: false,
        isJeunes: false,
        isUnder10: false,
        isSeniorsPlus: false,
        numSingles,
        numDoubles: 1,
        minPlayers: numSingles >= 5 ? 4 : 3,
        maxPlayers: 6,
        pointsSystem: numSingles >= 5 
          ? '5 simples (1 pt chacun) + 1 double (2 pts / point décisif) = 7 points'
          : `${numSingles} simples (1 pt chacun) + 1 double (2 pts) = format réduit`,
        matchRules: 'Simples : Format officiel départemental au meilleur des 3 sets.',
        doubleRules: '1 double disputé (le double compte double ou sert de point décisif en cas d\'égalité).',
        expectedDay: 'Dimanche',
        orderOfPlay: 'Ordre officiel 4-3-2-1-5 - double (sur 2 courts : Simple 5 et Double en même temps)',
        doubleWeightStrict: false,
      };
    }
  }

  // CAS E : Division D3 (ou inférieure / par défaut départemental)
  if (isFemme) {
    // D3 Féminine : 3 simples + 1 double
    return {
      type: 'seniors_dept_dames',
      categoryLabel: `Championnat Départemental Seniors Dames — ${div ? div.toUpperCase() : 'Division 3 (D3)'}`,
      divisionLabel: div ? div.toUpperCase() : 'Division 3 (D3)',
      isRegional: false,
      isJeunes: false,
      isUnder10: false,
      isSeniorsPlus: false,
      numSingles: 3,
      numDoubles: 1,
      minPlayers: 3,
      maxPlayers: 5,
      pointsSystem: '3 simples (1 pt chacun) + 1 double (2 pts / point décisif) = 5 points',
      matchRules: 'Simples : Format officiel départemental au meilleur des 3 sets.',
      doubleRules: '1 double disputé (compte double ou sert de point décisif).',
      expectedDay: 'Dimanche',
      orderOfPlay: 'Ordre officiel 1-2-3 - double (sur 2 courts : Simple 3 et Double en même temps)',
      doubleWeightStrict: false,
    };
  } else {
    // D3 Masculine : 5 simples + 1 double
    const numSingles = options?.formatReduit ? 3 : 5;
    return {
      type: 'seniors_dept_hommes',
      categoryLabel: `Championnat Départemental Seniors Messieurs — ${div ? div.toUpperCase() : 'Division 3 (D3)'}`,
      divisionLabel: div ? div.toUpperCase() : 'Division 3 (D3)',
      isRegional: false,
      isJeunes: false,
      isUnder10: false,
      isSeniorsPlus: false,
      numSingles,
      numDoubles: 1,
      minPlayers: numSingles >= 5 ? 4 : 3,
      maxPlayers: 6,
      pointsSystem: numSingles >= 5 
        ? '5 simples (1 pt chacun) + 1 double (2 pts / point décisif) = 7 points'
        : `${numSingles} simples (1 pt chacun) + 1 double (2 pts) = format réduit`,
      matchRules: 'Simples : Format officiel départemental au meilleur des 3 sets.',
      doubleRules: '1 double disputé (le double compte double ou sert de point décisif en cas d\'égalité).',
      expectedDay: 'Dimanche',
      orderOfPlay: 'Ordre officiel 4-3-2-1-5 - double (sur 2 courts : Simple 5 et Double en même temps)',
      doubleWeightStrict: false,
    };
  }
}

/**
 * Valide la conformité du jour de la semaine et l'alternance d'une date de rencontre
 */
export function validateMatchDateAndSchedule(
  dateStr: string,
  format: CompetitionFormatInfo,
  sexe: 'Messieurs' | 'Dames' | 'Mixte'
): {
  isValidDay: boolean;
  dayName: string;
  isSaturday: boolean;
  isSunday: boolean;
  alternationMessage: string;
  warning?: string;
} {
  const normalizedDate = normalizeDateString(dateStr);
  if (!normalizedDate || !normalizedDate.includes('/')) {
    return {
      isValidDay: true,
      dayName: 'Date non renseignée',
      isSaturday: false,
      isSunday: false,
      alternationMessage: 'Date à définir',
    };
  }

  const parts = normalizedDate.split('/');
  if (parts.length < 3) {
    return {
      isValidDay: true,
      dayName: 'Format date',
      isSaturday: false,
      isSunday: false,
      alternationMessage: '',
    };
  }

  const d = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const y = parseInt(parts[2], 10);
  const dateObj = new Date(y, m, d);

  const dayOfWeek = dateObj.getDay(); // 0 = Dimanche, 6 = Samedi
  const days = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const dayName = days[dayOfWeek];

  const isSaturday = dayOfWeek === 6;
  const isSunday = dayOfWeek === 0;
  const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;

  // Règle 0 : BADEN CUP (+65 ans) ou épreuve configurée en semaine
  if (format.isBadenCup || format.expectedDay === 'Semaine') {
    const alternationMessage =
      'Coupe Baden Cup (+65 ans) : rencontres disputées habituellement en semaine (Lundi à Vendredi, sans conflit week-end).';
    if (!isWeekday) {
      return {
        isValidDay: true,
        dayName,
        isSaturday,
        isSunday,
        alternationMessage,
        warning: `Date atypique : La Baden Cup (+65 ans) se joue généralement en semaine. La date indiquée est un ${dayName} (autorisée si validée).`,
      };
    }
    return {
      isValidDay: true,
      dayName,
      isSaturday,
      isSunday,
      alternationMessage,
    };
  }

  // Règle 1 : CHAMPIONNATS SENIORS+ (Vétérans +35, +45, +55...)
  // Hommes et Femmes jouent le MÊME week-end (le dimanche), et il n'y a PAS de compétition jeunes.
  if (format.isSeniorsPlus) {
    const expected = format.expectedDay;
    const alternationMessage =
      expected === 'Samedi'
        ? 'Seniors+ : règle configurée sur le Samedi.'
        : 'Week-end Seniors+ (+35, +45, +55...) : Hommes et Femmes jouent le même week-end (dimanche).';

    const matchesExpected = expected === 'Samedi' ? isSaturday : isSunday;
    if (!matchesExpected) {
      return {
        isValidDay: false,
        dayName,
        isSaturday,
        isSunday,
        alternationMessage,
        warning: `Date atypique : Les championnats Seniors+ se jouent habituellement le ${expected.toUpperCase()}. La date indiquée est un ${dayName} (autorisée si validée).`,
      };
    }

    return {
      isValidDay: true,
      dayName,
      isSaturday,
      isSunday,
      alternationMessage,
    };
  }

  // Règle 2 : À PARTIR DU CHAMPIONNAT SENIOR & JEUNES
  // Alternance stricte en Bretagne (hors vacances scolaires) :
  // - 1 week-end Femme le dimanche & Garçons le samedi d'avant
  // - 1 week-end Homme le dimanche & Filles le samedi d'avant
  // Calcul de la semaine ISO de référence
  const target = new Date(dateObj.valueOf());
  const dayNr = (dateObj.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  target.setMonth(0, 1);
  if (target.getDay() !== 4) {
    target.setMonth(0, 1 + ((4 - target.getDay()) + 7) % 7);
  }
  const weekNumber = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
  
  // Parité : Semaine paire = Week-end Hommes (Dimanche) & Filles (Samedi)
  // Semaine impaire = Week-end Femmes (Dimanche) & Garçons (Samedi)
  const isWeekendHommesFilles = weekNumber % 2 === 0;
  
  let alternationMessage = '';
  if (isWeekendHommesFilles) {
    alternationMessage = 'Alternance FFT : Week-end Hommes (Dimanche) & Jeunes Filles (Samedi)';
  } else {
    alternationMessage = 'Alternance FFT : Week-end Femmes (Dimanche) & Jeunes Garçons (Samedi)';
  }

  // Contrôle jour attendu Jeunes
  if (format.isJeunes) {
    const expected = format.expectedDay;
    const matchesExpected = expected === 'Dimanche' ? isSunday : isSaturday;
    if (!matchesExpected) {
      return {
        isValidDay: false,
        dayName,
        isSaturday,
        isSunday,
        alternationMessage,
        warning: `Date atypique : Les championnats Jeunes se disputent habituellement le ${expected.toUpperCase()}. La date indiquée est un ${dayName} (autorisée si validée).`,
      };
    }

    // Cohérence Filles vs Garçons
    if (sexe === 'Dames' && !isWeekendHommesFilles) {
      return {
        isValidDay: true,
        dayName,
        isSaturday,
        isSunday,
        alternationMessage,
        warning: `Note calendrier FFT Bretagne : Ce samedi correspond normalement au tour des Garçons (le dimanche qui suit est le week-end des Seniors Femmes). Les Filles jouent normalement le week-end des Hommes.`,
      };
    }

    if (sexe === 'Messieurs' && isWeekendHommesFilles) {
      return {
        isValidDay: true,
        dayName,
        isSaturday,
        isSunday,
        alternationMessage,
        warning: `Note calendrier FFT Bretagne : Ce samedi correspond normalement au tour des Filles (le dimanche qui suit est le week-end des Seniors Hommes). Les Garçons jouent normalement le week-end des Femmes.`,
      };
    }

    return {
      isValidDay: true,
      dayName,
      isSaturday,
      isSunday,
      alternationMessage,
    };
  }

  // Contrôle jour attendu Seniors (Dimanche par défaut, ou Samedi si règle personnalisée)
  const expectedSeniorDay = format.expectedDay;
  const matchesSeniorExpected = expectedSeniorDay === 'Samedi' ? isSaturday : isSunday;
  if (!matchesSeniorExpected) {
    return {
      isValidDay: false,
      dayName,
      isSaturday,
      isSunday,
      alternationMessage,
      warning: `Date atypique : Les championnats Seniors se jouent habituellement le ${expectedSeniorDay.toUpperCase()}. La date indiquée est un ${dayName} (autorisée si validée).`,
    };
  }

  // Cohérence alternance Seniors Hommes vs Seniors Femmes
  if (sexe === 'Dames' && isWeekendHommesFilles) {
    return {
      isValidDay: true,
      dayName,
      isSaturday,
      isSunday,
      alternationMessage,
      warning: `Attention au calendrier FFT Bretagne : Ce dimanche correspond au week-end des HOMMES. Le championnat Seniors Dames se joue le dimanche alterné (1 week-end sur 2, hors vacances).`,
    };
  }

  if (sexe === 'Messieurs' && !isWeekendHommesFilles) {
    return {
      isValidDay: true,
      dayName,
      isSaturday,
      isSunday,
      alternationMessage,
      warning: `Attention au calendrier FFT Bretagne : Ce dimanche correspond au week-end des FEMMES. Le championnat Seniors Hommes se joue le dimanche alterné (1 week-end sur 2, hors vacances).`,
    };
  }

  return {
    isValidDay: true,
    dayName,
    isSaturday,
    isSunday,
    alternationMessage,
  };
}

export interface DoublesWeightCheckResult {
  isValid: boolean;
  weightDouble1: number;
  weightDouble2: number;
  p1Rank: string;
  p2Rank: string;
  p3Rank: string;
  p4Rank: string;
  errorMessage?: string;
  isComplete: boolean;
}

/**
 * Vérifie la règle obligatoire FFT du poids des doubles (échelle inversée : plus petit poids = meilleur classement).
 * Le cumul des poids de double de la paire Double 1 doit être inférieur (ou égal avec meilleur joueur en D1) au Double 2.
 */
export function checkRegionalDoublesWeight(
  composition: MatchComposition,
  adherentsById: Map<string, Adherent>
): DoublesWeightCheckResult {
  const d1p1 = composition.double1Player1Id ? adherentsById.get(composition.double1Player1Id) : null;
  const d1p2 = composition.double1Player2Id ? adherentsById.get(composition.double1Player2Id) : null;
  const d2p1 = composition.double2Player1Id ? adherentsById.get(composition.double2Player1Id) : null;
  const d2p2 = composition.double2Player2Id ? adherentsById.get(composition.double2Player2Id) : null;

  const d1w1 = d1p1 ? getDoubleRankingWeight(d1p1.dernierClassTennis) : 0;
  const d1w2 = d1p2 ? getDoubleRankingWeight(d1p2.dernierClassTennis) : 0;
  const d2w1 = d2p1 ? getDoubleRankingWeight(d2p1.dernierClassTennis) : 0;
  const d2w2 = d2p2 ? getDoubleRankingWeight(d2p2.dernierClassTennis) : 0;

  const w1 = d1w1 + d1w2;
  const w2 = d2w1 + d2w2;

  const isComplete = !!(d1p1 && d1p2 && d2p1 && d2p2);

  if (!isComplete) {
    return {
      isValid: true, // Non bloqué tant que les 4 joueurs de double ne sont pas encore tous saisis
      weightDouble1: w1,
      weightDouble2: w2,
      p1Rank: d1p1?.dernierClassTennis || '-',
      p2Rank: d1p2?.dernierClassTennis || '-',
      p3Rank: d2p1?.dernierClassTennis || '-',
      p4Rank: d2p2?.dernierClassTennis || '-',
      errorMessage: undefined,
      isComplete: false,
    };
  }

  // Règle FFT stricte (poids de double inversé) :
  // Plus le poids est petit, plus l'équipe est forte : Poids D1 <= Poids D2
  // En cas d'égalité de poids, le joueur le mieux classé (plus petit poids individuel) doit être en D1.
  const minD1 = Math.min(d1w1, d1w2);
  const minD2 = Math.min(d2w1, d2w2);
  const isValid = w1 < w2 || (w1 === w2 && minD1 <= minD2);

  let errorMessage: string | undefined;
  if (w1 > w2) {
    errorMessage = `Infraction Règle des Doubles FFT : Le poids du Double 1 (${d1p1?.nomPrenom} [${d1p1?.dernierClassTennis} = ${d1w1}] + ${d1p2?.nomPrenom} [${d1p2?.dernierClassTennis} = ${d1w2}] = ${w1}) doit être inférieur au poids du Double 2 (${d2p1?.nomPrenom} [${d2p1?.dernierClassTennis} = ${d2w1}] + ${d2p2?.nomPrenom} [${d2p2?.dernierClassTennis} = ${d2w2}] = ${w2}). Plus le poids de double est petit, plus la paire est forte.`;
  } else if (w1 === w2 && minD1 > minD2) {
    errorMessage = `Infraction Règle des Doubles FFT (égalité ${w1} = ${w2}) : Le joueur ayant le meilleur classement individuel (poids ${minD2}) doit impérativement être aligné en Double 1.`;
  }

  return {
    isValid,
    weightDouble1: w1,
    weightDouble2: w2,
    p1Rank: d1p1?.dernierClassTennis || '-',
    p2Rank: d1p2?.dernierClassTennis || '-',
    p3Rank: d2p1?.dernierClassTennis || '-',
    p4Rank: d2p2?.dernierClassTennis || '-',
    errorMessage,
    isComplete: true,
  };
}

function isPosteWithinFormat(poste: string | undefined, format: CompetitionFormatInfo): boolean {
  const clean = (poste || '').toLowerCase().trim();
  if (!clean) return false;
  if (clean.includes('simple 4') || clean === 's4') return format.numSingles >= 4;
  if (clean.includes('simple 5') || clean === 's5') return format.numSingles >= 5;
  if (clean.includes('simple 3') || clean === 's3') return format.numSingles >= 3;
  if (clean.includes('simple 2') || clean === 's2') return format.numSingles >= 2;
  if (clean.includes('simple 1') || clean === 's1') return format.numSingles >= 1;
  if (clean.includes('double 2') || clean.startsWith('d2')) return format.numDoubles >= 2;
  if (clean.includes('double 1') || clean.includes('double') || clean.startsWith('d1')) return format.numDoubles >= 1;
  return true;
}

/**
 * Nettoie une composition pour qu'elle ne contienne aucun poste hors format
 * (ex: Simple 4 résiduel sur une rencontre Baden Cup limitée à 3 simples + 1 double).
 */
export function sanitizeCompositionForFormat(
  comp: MatchComposition,
  format: CompetitionFormatInfo
): MatchComposition {
  const validTokens = new Set<string>();
  for (let i = 1; i <= format.numSingles; i++) validTokens.add(`S${i}`);
  for (let d = 1; d <= format.numDoubles; d++) validTokens.add(`D${d}`);

  const sanitized: MatchComposition = {
    ...comp,
    simple1Id: format.numSingles >= 1 ? comp.simple1Id : undefined,
    simple2Id: format.numSingles >= 2 ? comp.simple2Id : undefined,
    simple3Id: format.numSingles >= 3 ? comp.simple3Id : undefined,
    simple4Id: format.numSingles >= 4 ? comp.simple4Id : undefined,
    simple5Id: format.numSingles >= 5 ? comp.simple5Id : undefined,
    double1Player1Id: format.numDoubles >= 1 ? comp.double1Player1Id : undefined,
    double1Player2Id: format.numDoubles >= 1 ? comp.double1Player2Id : undefined,
    double2Player1Id: format.numDoubles >= 2 ? comp.double2Player1Id : undefined,
    double2Player2Id: format.numDoubles >= 2 ? comp.double2Player2Id : undefined,
  };

  if (Array.isArray(comp.frozenPlayers)) {
    sanitized.frozenPlayers = comp.frozenPlayers.filter((fp) =>
      isPosteWithinFormat(fp.poste, format)
    );
  }

  if (Array.isArray(comp.ordreMatchs)) {
    const filteredOrder = comp.ordreMatchs.filter((tok) => validTokens.has(tok));
    sanitized.ordreMatchs = filteredOrder.length > 0 ? filteredOrder : undefined;
  }

  if (comp.heuresRotations && typeof comp.heuresRotations === 'object') {
    const nextRot: Record<string, string> = {};
    Object.entries(comp.heuresRotations).forEach(([k, v]) => {
      if (validTokens.has(k) && v) nextRot[k] = v;
    });
    sanitized.heuresRotations = Object.keys(nextRot).length > 0 ? nextRot : undefined;
  }

  const hasValidSlot = Boolean(
    sanitized.simple1Id ||
    sanitized.simple2Id ||
    sanitized.simple3Id ||
    sanitized.simple4Id ||
    sanitized.simple5Id ||
    sanitized.double1Player1Id ||
    sanitized.double1Player2Id ||
    sanitized.double2Player1Id ||
    sanitized.double2Player2Id
  );

  if (!hasValidSlot) {
    sanitized.joueursValides = false;
    sanitized.valideParCapitaine = false;
  }

  return sanitized;
}

function formatDateObjFr(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Calcule la date par défaut d'une rencontre selon les règles du championnat
 * lorsqu'aucune date réelle n'a encore été validée :
 * - Jeunes (règle Samedi) : si la date brute FFT indique le Dimanche du week-end, replace sur le Samedi.
 * - Seniors / Seniors+ hors Baden Cup (règle Dimanche) : si la date brute FFT indique le Samedi du week-end, replace sur le Dimanche.
 * - Baden Cup / Semaine : conserve le jour de semaine tel quel (pas de bascule forcée sur Samedi/Dimanche).
 */
export function getRuleBasedMatchDate(rencontre: Rencontre): string {
  const normRaw = normalizeDateString(rencontre.dateRencontre);
  const dateObj = parseDateToJs(normRaw);
  if (!dateObj) return rencontre.dateRencontre || '';

  const format = getCompetitionFormat(rencontre, { formatReduit: rencontre.composition?.formatReduit });
  const dayOfWeek = dateObj.getDay(); // 0 = Dimanche, 6 = Samedi

  if (format.expectedDay === 'Samedi' && dayOfWeek === 0) {
    const sat = new Date(dateObj);
    sat.setDate(sat.getDate() - 1);
    return formatDateObjFr(sat);
  }

  if (format.expectedDay === 'Dimanche' && dayOfWeek === 6) {
    const sun = new Date(dateObj);
    sun.setDate(sun.getDate() + 1);
    return formatDateObjFr(sun);
  }

  return normRaw;
}

/**
 * Indique si une rencontre possède une date réelle validée ou explicitement modifiée
 * par le capitaine/admin (prioritaire sur la règle par défaut).
 */
export function isMatchDateValidatedOverride(rencontre: Rencontre): boolean {
  const comp = rencontre.composition;
  if (!comp?.dateRencontreValidee) return false;

  const normValidated = normalizeDateString(comp.dateRencontreValidee);
  if (!normValidated || !parseDateToJs(normValidated)) return false;

  const logisticsValidated = Boolean(
    comp.logistiqueValidee ||
      (typeof comp.logistiqueValidee !== 'boolean' && comp.valideParCapitaine)
  );
  if (logisticsValidated) return true;

  const normRaw = normalizeDateString(rencontre.dateRencontre);
  return Boolean(normRaw && normValidated !== normRaw);
}

/**
 * Retourne la date effective à utiliser pour le planning, le calendrier, le tri et les conflits :
 * 1. Date réelle validée/modifiée (`composition.dateRencontreValidee`) si présente et active
 * 2. Sinon, date placée selon la règle du championnat (`getRuleBasedMatchDate`)
 */
export function getEffectiveMatchDate(rencontre: Rencontre): string {
  if (isMatchDateValidatedOverride(rencontre)) {
    return normalizeDateString(rencontre.composition!.dateRencontreValidee!);
  }
  return getRuleBasedMatchDate(rencontre);
}

