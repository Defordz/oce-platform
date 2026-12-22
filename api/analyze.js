// api/analyze.js
// Analyse d'un document via Claude, cote SERVEUR.
// La cle ANTHROPIC_API_KEY ne quitte jamais le serveur ; le prompt est construit ici.
// Trois passes fusionnees : dates (deterministe), regex (deterministe), Claude (jugement).

import { requireAppPassword } from '../lib/auth.js';
import { callStructured, MODEL } from '../lib/anthropic.js';
import { runDatePass } from '../lib/dates.js';
import { runLetterChecks, letterCorrections, letterAddressee, applyLetterFormulas } from '../lib/lettres.js';
import { verifyEntities } from '../lib/verify.js';
import { runDecisionChecks } from '../lib/decisions.js';

// La vérification en ligne des lettres peut enchaîner une dizaine de recherches.
export const config = { maxDuration: 300 };

const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '';
const MAX_TOKENS = 16000;
const MAX_DOC_CHARS = 100000;

const TYPE_LABELS = {
  cp_fr: 'communiqué de presse en français',
  cp_ar: 'communiqué de presse en arabe (بلاغ)',
  decision_ar: 'décision du Conseil en arabe (قرار)',
  lettre_ar: 'lettre du Conseil en arabe (مراسلة)',
  lettre_fr: 'lettre du Conseil en français',
  bilingue: 'document bilingue',
  rapport: "extrait d'un rapport d'instruction (en français)",
  fiche: "fiche de synthèse d'une opération de concentration économique (en français)",
};
const isLetter = t => /^lettre_/.test(String(t || ''));

// Consigne applicable a un type de document. Les lettres recoivent leurs
// consignes propres (lettre_fr / lettre_ar), les regles communes ('lettres')
// et les regles generales ('tous'), jamais les correspondances bilingues des
// communiques.
function appliesTo(c, docType) {
  if (!c) return false;
  if (c.doctype === docType || c.doctype === 'tous') return true;
  if (isLetter(docType)) return c.doctype === 'lettres';
  if (docType === 'rapport' || docType === 'fiche') return false;
  return c.doctype === 'bilingue';
}
const SCOPE_LABELS = {
  titre: 'le titre', resume: 'le résumé non confidentiel', rubriques: 'les rubriques du tableau',
  tableau: 'les rubriques du tableau', formules: "les formules d'ouverture", tout: 'tout le document',
};

// Outil impose au modele : sa reponse est toujours un objet conforme a ce schema.
const ANALYZE_TOOL = {
  name: 'rapport_corrections',
  description: 'Renvoie toutes les corrections relevées dans le document, une synthèse et une note.',
  input_schema: {
    type: 'object',
    properties: {
      corrections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['forme', 'fond', 'terminologie', 'bilingue'] },
            code: { type: 'string', description: "Code exact d'une consigne listée, ou chaîne vide." },
            original: { type: 'string', description: 'Extrait EXACT du document, mot pour mot, sur une seule ligne.' },
            suggested: { type: 'string', description: 'Le même extrait, corrigé.' },
            reason: { type: 'string', description: 'Explication courte.' },
          },
          required: ['type', 'code', 'original', 'suggested', 'reason'],
        },
      },
      synthese: { type: 'string', description: "Résumé de l'analyse en 2 ou 3 phrases." },
      score: { type: 'integer', minimum: 1, maximum: 10, description: 'Qualité du document, de 1 à 10.' },
    },
    required: ['corrections', 'synthese', 'score'],
  },
};

// Communiqués : grille de relecture remplie AVANT les corrections. Elle oblige
// le modèle à passer chaque société et chaque fait du résumé en revue, au lieu
// d'en retenir une partie qui varie d'une analyse à l'autre. Un seul appel :
// quelques centaines de mots de plus en sortie, coût quasi inchangé.
const GRILLE = {
  controle_societes: {
    type: 'array',
    description: "Une ligne par société que le RÉSUMÉ NON CONFIDENTIEL DÉCRIT (siège, droit applicable ou immatriculation indiqués), à sa première mention. Une société seulement citée en passant (actionnaire, filiale sans description) n'y figure pas.",
    items: {
      type: 'object',
      properties: {
        societe: { type: 'string' },
        forme_juridique: { type: 'string', enum: ['indiquee', 'manquante', 'sans_objet'], description: "« manquante » seulement si le nom porte une forme sans ambiguïté (SA, S.A., SAS, SARL, AG, GmbH, S.p.A., S.A.U., SE) et que la description ne l'écrit pas. « Co., Ltd », « Ltd », « Inc. », « LLC » ou aucun sigle : « sans_objet »." },
        droit_applicable: { type: 'string', enum: ['conforme', 'a_corriger', 'absent', 'sans_objet'], description: "Formule consacrée : « de droit [pays] » / « خاضعة للقانون [البلد] »." },
        immatriculation: { type: 'string', enum: ['conforme', 'a_corriger', 'absente', 'sans_objet'], description: "Formule consacrée : « immatriculée au Registre du Commerce de [ville] sous le numéro … » / « مسجلة في السجل التجاري ب… تحت رقم … ». « a_corriger » seulement pour une formule fautive ; une précision supplémentaire (tribunal ou chambre de commerce tenant le registre, « Registre du commerce et des sociétés » d'un pays étranger, numéro fiscal donné comme numéro d'immatriculation) est conforme et ne se retire jamais." },
        denomination_constante: { type: 'boolean', description: 'La dénomination est écrite exactement de la même façon partout dans le document (majuscules, ponctuation, Ltd./S.A.).' },
      },
      required: ['societe', 'forme_juridique', 'droit_applicable', 'immatriculation', 'denomination_constante'],
    },
  },
  controle_sens: {
    type: 'array',
    description: "Chaque fait du communiqué, vérifié contre le titre, le tableau et les autres paragraphes : qui notifie, nature de l'opération, nombre et nom des entités, qui contrôle quoi, pourcentages, qui fournit quoi à qui, marchés concernés.",
    items: {
      type: 'object',
      properties: {
        fait: { type: 'string', description: 'Le fait vérifié, en une phrase courte.' },
        verdict: { type: 'string', enum: ['coherent', 'incoherent'] },
      },
      required: ['fait', 'verdict'],
    },
  },
};
const ANALYZE_TOOL_CP = {
  ...ANALYZE_TOOL,
  input_schema: {
    ...ANALYZE_TOOL.input_schema,
    properties: { ...GRILLE, ...ANALYZE_TOOL.input_schema.properties },
    required: ['controle_societes', 'controle_sens', ...ANALYZE_TOOL.input_schema.required],
  },
};
const isCommunique = dt => dt === 'cp_fr' || dt === 'cp_ar';

function setCors(res) {
  // CORS restreint au domaine de production (ALLOWED_ORIGIN), jamais '*'.
  if (ALLOWED_ORIGIN) res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-app-password');
}

function buildPrompt({ text, docType, opts, consignes }) {
  // Consignes applicables : actives, du bon type de document, et qui relevent
  // du JUGEMENT (mode 'claude' ou 'compare'). Les consignes 'regex' purement
  // mecaniques sont garanties par la passe deterministe, inutile de les
  // soumettre a Claude (ce qui creerait des doublons).
  const applicable = (Array.isArray(consignes) ? consignes : [])
    .filter(c => c && c.active !== false && c.mode !== 'regex' && appliesTo(c, docType));

  // Met en forme une consigne avec son contenu COMPLET (texte, perimetre, exemples).
  const fmt = c => {
    let s = `[${c.code}] ${c.label}\n${String(c.text || '').trim()}`;
    const scope = Array.isArray(c.scope) ? c.scope.filter(x => x && x !== 'tout') : [];
    if (scope.length) s += `\nPérimètre : uniquement ${scope.map(x => SCOPE_LABELS[x] || x).join(' et ')}.`;
    if (c.examples) s += `\nExemples : ${String(c.examples).trim()}`;
    return s;
  };
  // Regles automatiques actives : rappelees au modele pour qu'il ne les contredise pas.
  const rulesC = (Array.isArray(consignes) ? consignes : [])
    .filter(c => c && c.active !== false && Array.isArray(c.regex) && c.regex.length && c.mode === 'regex' && appliesTo(c, docType))
    .map(c => `- [${c.code}] ${c.label} : ${String(c.text || '').trim()}`).join('\n');
  const cat = k => String(k || '').toUpperCase();
  const formeC = applicable.filter(c => cat(c.category) === 'FORME').map(fmt).join('\n\n');
  const fondC = applicable.filter(c => cat(c.category) === 'FOND').map(fmt).join('\n\n');
  // Les consignes BILINGUE (cohérence FR/AR) relèvent du module de comparaison :
  // elles ne peuvent pas s'appliquer à un document seul.
  const termC = applicable.filter(c => cat(c.category) === 'TERMINOLOGIE').map(fmt).join('\n\n');

  const formeInstructions = opts && opts.forme ? `
CORRECTIONS DE FORME (orthographe, frappe, typographie, accords, majuscules) :
- Fautes d'orthographe, lettres manquantes ou en trop, mots parasites insérés dans un mot (ex: "dsdmet" → "met").
- Erreurs de frappe, problèmes de typographie (guillemets, espaces), majuscules manquantes ou incorrectes.
${formeC ? `\nConsignes de forme applicables :\n${formeC}\n` : ''}` : '';

  const fondInstructions = opts && opts.fond ? `
CORRECTIONS DE FOND (formulations juridiques, structure, qualification) selon la loi n°104-12 :
- Qualifications juridiques erronées, références légales incorrectes, désignation des parties, structure non conforme.
${fondC ? `\nConsignes de fond applicables :\n${fondC}\n` : ''}` : '';

  const terminologieInstructions = opts && opts.terminologie && termC ? `
TERMINOLOGIE CONSACRÉE (termes et correspondances officiels à respecter) :
${termC}
` : '';

  const structureDecision = `REPÈRES DE STRUCTURE D'UNE DÉCISION (pour le périmètre des consignes) :
- TITRE : « قرار مجلس المنافسة عدد …/ق/… », « الصادر بتاريخ … », puis l'objet « والمتعلق بـ… ».
- OUVERTURE : « إن مجلس المنافسة؛ ».
- VISAS : paragraphes « بناء على … ؛ » et « وبعد … ؛ » (textes, réunion, quorum, dossier de notification, désignation du rapporteur, notification à l'autorité gouvernementale, publication du communiqué, complétude du dossier, présentation du rapport).
- CONSIDÉRANTS : paragraphes « وحيث … ؛ » (article 13, articles 11 et 12, qualification, seuils, parties, objectifs, marchés concernés, effets horizontaux, verticaux et congloméraux, conclusion).
- DISPOSITIF : « قرر ما يلي: », « المادة الأولى », « المادة الثانية ».
- DÉLIBÉRATION : « تم التداول بشأن هذا القرار … », puis les signatures.
Une consigne qui précise un périmètre ne s'applique QUE dans ce périmètre.`;
  const structureRapport = `CE QUE TU CORRIGES : un EXTRAIT d'un rapport d'instruction rédigé en français (le rapport est découpé en parties relues séparément ; les notes de bas de page sont regroupées à la fin du rapport). Corrige UNIQUEMENT la langue :
- orthographe, lettres manquantes ou en trop, mots collés ou coupés ;
- grammaire : accords (genre, nombre, participes), conjugaison, prépositions, articles ;
- syntaxe : mot manquant ou répété, phrase incomplète ou bancale (corrige le minimum pour la rendre correcte) ;
- ponctuation et typographie (espaces, majuscules, guillemets, parenthèses).
CE QUE TU NE TOUCHES PAS :
- le raisonnement, le style et le vocabulaire technique : ne reformule jamais une phrase correcte, et ne supprime aucun mot sauf un mot répété ou parasite (« marché de produit », « marché géographique », « contrôle exclusif » sont des termes techniques) ;
- les espaces de mise en page (suite d'espaces, espaces en fin de ligne) et les références en arabe (numéros de décisions et de dossiers comme « 25/ ق /46 ») ;
- les chiffres, montants, pourcentages, dates, dénominations sociales, noms de personnes, intitulés de marchés ;
- les citations entre guillemets et les extraits de textes juridiques ;
- la structure du document : l'extrait commence ou finit parfois au milieu d'une section, ce n'est pas une erreur.
À VÉRIFIER EN PARTICULIER (erreurs fréquentes dans ces rapports) :
- virgule entre le verbe et son complément (« a notifié au Conseil de la concurrence, un projet » : la virgule se retire) ;
- accord d'un adjectif ou d'un participe avec le nom auquel il se rapporte réellement (« le montant des achats correspondant », « telles que ») ;
- mot manquant : tournure impersonnelle sans « il » (« il sera procédé »), préposition ou article oubliés (« situé chez », « affectée par le ») ;
- préposition et article (« prise de contrôle », « pour les besoins de ») ;
- majuscules accentuées (« l'Économie ») et ponctuation des incises.
Une contradiction ou une incohérence entre passages n'est pas de ton ressort ici : une autre relecture s'en charge.`;
  const structureFiche = `CE QUE TU CORRIGES : une FICHE DE SYNTHÈSE d'une opération de concentration économique, rédigée en français par le ou les rapporteurs : un en-tête (rapporteur(s), numéro et date d'enregistrement, et, en procédure accélérée-simplifiée, la mention de la demande), puis un tableau (objet et nature de l'opération, entreprises concernées : acquéreur, actionnaire ou associé historique en cas de contrôle conjoint, et cible, marchés concernés, parts de marché, appréciation préliminaire du ou des rapporteurs). Corrige UNIQUEMENT la langue :
- orthographe, lettres manquantes ou en trop, mots collés ou coupés, accents (y compris sur les majuscules : « RÉSUMÉ ») ;
- grammaire : accords (genre, nombre, participes), conjugaison, prépositions, articles ;
- syntaxe : mot manquant ou répété, phrase incomplète ou bancale (corrige le minimum pour la rendre correcte ; si le mot manquant n'est pas évident, laisse la phrase : une autre relecture la signale) ;
- ponctuation et typographie (espaces, majuscules, guillemets, parenthèses).
CE QUE TU NE TOUCHES PAS :
- le raisonnement, le style et le vocabulaire technique : ne reformule jamais une phrase correcte, et ne supprime aucun mot sauf un mot répété ou parasite (« marché de produits », « marché géographique », « contrôle exclusif », « closing », « rollover » sont des termes d'usage) ;
- les libellés de l'en-tête (« Nom (s)/Prénom(s) du (es) rapporteur (e/s) », « Numéro d'enregistrement », « Date d'enregistrement ») et les intitulés des rubriques du tableau (« Part de marché » ou « Parts de marché », « du Rapporteur » ou « des Rapporteurs ») ; le numéro et la date d'enregistrement, en chiffres ou en arabe (« 011/ع.ت.إ/2026 ») ; l'écriture des pourcentages : ils sont contrôlés automatiquement par ailleurs ;
- les chiffres, montants, pourcentages, taux de change, dates, dénominations sociales (même en majuscules), noms de personnes, intitulés de marchés ;
- les listes de filiales et de sociétés de portefeuille : seulement leur orthographe et leur ponctuation ;
- les espaces de mise en page (suite d'espaces, espaces en fin de ligne) et les références en arabe (« 089/ع.ت.إ/2026 »).
À VÉRIFIER EN PARTICULIER (erreurs fréquentes dans ces fiches) :
- « prise de contrôle » (jamais « prise du contrôle ») ;
- accord avec une personne nommée : « Madame X, associée unique », « l'associée historique » ;
- accord d'un participe ou d'un adjectif avec le nom auquel il se rapporte réellement (« une date limite fixée », « le marché, tel que documenté ») ;
- mot doublé ou parasite (« C'est est une société ») ;
- virgule entre le verbe et son complément (« solliciter, la confirmation » : la virgule se retire) ;
- préposition ou article oubliés dans une énumération (« dans le domaine du conseil … et de l'achat ») ;
- point final manquant à la fin d'un paragraphe rédigé.
Une contradiction, une erreur de calcul ou une omission n'est pas de ton ressort ici : une autre relecture s'en charge.`;
  const structure = docType === 'fiche' ? structureFiche : docType === 'rapport' ? structureRapport : docType === 'decision_ar' ? structureDecision : isLetter(docType) ? `REPÈRES DE STRUCTURE D'UNE LETTRE (pour le périmètre des consignes) :
- DESTINATAIRE : qualité, entité et ville du destinataire, en tête de lettre (« الفاضل المحترم / السيد وزير … / - الرباط - » ; « À l'attention de Maître … »).
- RUBRIQUES : « الموضوع » / « المرجع » / « المرفقات » (« Objet » / « Référence » / « P.J. »).
- OUVERTURE : « سلام تام بوجود مولانا الإمام، » puis « وبعد، » (lettre arabe) ; l'appel (« Maître, », « Madame la Ministre, ») dans une lettre française.
- CORPS : contexte, fondement juridique, demande, modalités (date, heure, lieu, délai, adresse électronique).
- CLÔTURE : la formule de politesse finale.
Une consigne qui précise un périmètre ne s'applique QUE dans ce périmètre.` : `REPÈRES DE STRUCTURE (pour le périmètre des consignes) :
- TITRE : le texte qui précède la formule d'ouverture (« Conformément à l'article 13… » ou « طبقا للمادة 13… »).
- RUBRIQUES DU TABLEAU : « Noms des entreprises et groupes concernés », « L'acquéreur », « La cible », « Nature de l'opération », « Secteurs économiques concernés », « Délai… », et leurs équivalents arabes.
- RÉSUMÉ NON CONFIDENTIEL : de « RÉSUMÉ NON CONFIDENTIEL DE L'OPÉRATION FOURNI PAR LES PARTIES » (« ملخص غير سري للعملية مسلم من قبل الأطراف ») jusqu'à « Fait à Rabat » (« حرر في الرباط »).
Une consigne qui précise un périmètre ne s'applique QUE dans ce périmètre.`;
  const datesRule = docType === 'rapport' || docType === 'fiche'
    ? `- Les dates, chiffres et montants ne se corrigent pas ici : seule leur typographie (espaces, ponctuation) peut l'être.`
    : isLetter(docType)
    ? `- Les DATES de la lettre (jour de la semaine, jours fériés, délai de convocation, délai de réponse, chronologie des courriers et décisions cités) sont contrôlées automatiquement par ailleurs : ne propose AUCUNE correction portant sur une date.
- Les dénominations officielles des entités et les qualités des destinataires sont vérifiées en ligne par ailleurs : ne corrige une dénomination que si l'erreur est manifeste dans le texte lui-même (grammaire, incohérence entre deux passages).`
    : docType === 'decision_ar'
    ? `- Sont contrôlés automatiquement par ailleurs, et ne doivent faire l'objet d'AUCUNE correction : les dates (hégire et grégorien) et leur chronologie, le numéro de la décision et celui du dossier, les numéros et dates des dahirs et des décrets, les noms des membres et des signataires.
- Ne modifie jamais une dénomination sociale, un nom propre, un chiffre ni une part de marché : signale seulement une différence entre deux passages du même document.
- Le texte de la décision appartient à ses rédacteurs : ne reformule pas l'analyse concurrentielle, ne corrige que les erreurs. Les formules de référence des consignes servent à repérer un mot manquant ou une erreur : ne remplace jamais une tournure correcte par une variante équivalente.
- Ne propose aucune correction dans les lignes de signature qui suivent le paragraphe « تم التداول » (les espaces multiples y servent à la mise en page).`
    : `- Les DATES de publication et de clôture des observations sont vérifiées et corrigées automatiquement par ailleurs : ne propose AUCUNE correction portant sur ces dates.`;

  // Partie FIXE (identique d'une analyse a l'autre pour un meme type) : mise en cache.
  const system = `Tu es un expert en correction de documents juridiques du Conseil de la concurrence du Maroc (loi n°104-12 relative à la liberté des prix et de la concurrence).
Tu analyses un document et tu relèves TOUTES les erreurs qu'il contient, en appliquant strictement les consignes ci-dessous.

Type de document : ${TYPE_LABELS[docType] || docType}

${structure}
${formeInstructions}${fondInstructions}${terminologieInstructions}
RÈGLES IMPORTANTES :
- "original" contient EXACTEMENT le texte tel qu'il apparaît dans le document, mot pour mot, sur UNE SEULE ligne (jamais à cheval sur deux lignes).
- "suggested" contient le même extrait, corrigé.
- Si un mot parasite est inséré dans un mot (ex: "dsdmet"), "original" = "dsdmet" et "suggested" = "met".
- Relève TOUTES les occurrences de chaque type d'erreur dans tout le document.
${docType === 'rapport' || docType === 'fiche' ? '- Aucune correction automatique n\'est faite sur ce document en dehors des règles listées ci-dessous : relève toi-même les espaces, guillemets et accords fautifs.' : '- Les corrections purement mécaniques (espaces de guillemets, accords simples, numéros de loi et de décret, noms de pays des adresses) sont déjà appliquées automatiquement par ailleurs : concentre-toi sur ce qui demande du jugement.'}
- Les formes fixées par les règles automatiques ci-dessous font foi, même si une autre forme te paraît plus correcte : ne propose JAMAIS de les modifier ni d'y revenir.${rulesC ? `\n${rulesC}` : ''}
${datesRule}
- "code" est EXACTEMENT l'un des codes de consignes listés plus haut (ex: F-03, D-04, T-01), ou une chaîne vide. N'invente JAMAIS un code.
- N'invente pas d'erreur : en cas de doute, ne corrige pas.
- Renseigne ton résultat avec l'outil rapport_corrections : synthèse en 2 ou 3 phrases et note de 1 à 10.${isCommunique(docType) ? `
- MÉTHODE (communiqués) : remplis d'abord la grille. « controle_societes » : une ligne pour CHAQUE société que le résumé décrit. « controle_sens » : chaque fait du communiqué, comparé au titre, au tableau et aux autres paragraphes ; lis chaque phrase pour ce qu'elle dit réellement (qui fournit quoi à qui, qui contrôle qui) et signale un contresens. Puis, dans « corrections », une correction pour CHAQUE case « manquante » ou « a_corriger », pour chaque dénomination non constante (corrige TOUTES ses occurrences) et pour chaque fait « incoherent ».
- Une information ABSENTE (droit applicable, immatriculation, numéro) ne s'invente pas : elle reste dans la grille, qui la signale au relecteur. N'insère JAMAIS d'emplacement à compléter (« [المدينة] », « [...] », « [ville] ») ni de description qu'aucune version du communiqué ne donne : le résumé est fourni par les parties.
- L'IMMATRICULATION donnée par les parties se garde : ne retire et ne remplace jamais « immatriculée » (« مسجلة »), l'organisme cité (« Chambre de commerce », « غرفة التجارة ») ni le numéro, même s'il s'agit d'un numéro fiscal. Seule leur orthographe se corrige.` : ''}`;

  const full = String(text || '');
  const doc = full.substring(0, MAX_DOC_CHARS);
  const truncated = full.length > MAX_DOC_CHARS ? '\n...[tronqué]' : '';
  const user = `DOCUMENT À CORRIGER :\n${doc}${truncated}`;

  return { system, user };
}

// ----------------------------------------------------------------------------
// PASSE REGEX (deterministe)
// Applique les consignes qui portent un tableau "regex" sur le texte extrait,
// et produit des corrections au MEME format que celles de Claude.
// ----------------------------------------------------------------------------

function catToType(cat) {
  switch (String(cat || '').toUpperCase()) {
    case 'FOND': return 'fond';
    case 'TERMINOLOGIE': return 'terminologie';
    case 'BILINGUE': return 'bilingue';
    default: return 'forme';
  }
}

// Etend la correction vers la GAUCHE juste assez pour que "original" soit UNIQUE
// dans le texte (donc unique aussi dans n'importe quel paragraphe), ce qui permet
// au moteur (qui cherche la 1re occurrence par paragraphe) de localiser CHAQUE
// occurrence. On ne traverse jamais un saut de ligne (donc jamais un paragraphe).
// Exemple : cinq "... Ltd.»" deviennent "Alpha Ltd.»", "Beta Ltd.»", etc.
function leftAnchor(text, s, matched) {
  const occ = sub => {
    let n = 0, i = 0;
    while ((i = text.indexOf(sub, i)) !== -1) { n++; i += sub.length || 1; }
    return n;
  };
  if (occ(matched) <= 1) return s;            // deja unique sans contexte
  const MAX_BACK = 60;
  let li = s;
  while (li > 0 && (s - li) < MAX_BACK) {
    const ch = text[li - 1];
    if (ch === '\n' || ch === '\r') break;    // ne pas franchir un paragraphe
    li--;
    if (occ(text.slice(li, s) + matched) <= 1) break;
  }
  return li;
}

// Construit le remplacement a partir des groupes de la correspondance trouvee
// dans le TEXTE COMPLET (et non en reappliquant la regex sur l'extrait seul,
// ce qui perdait le contexte des lookbehind et ignorait silencieusement la regle).
function expandReplacement(repl, m) {
  return String(repl).replace(/\$(\$|&|<([^>]+)>|\d{1,2})/g, (tok, k, name) => {
    if (k === '$') return '$';
    if (k === '&') return m[0];
    if (name !== undefined) return (m.groups && m.groups[name] != null) ? m.groups[name] : '';
    const n = +k;
    if (n > 0 && n < m.length) return m[n] != null ? m[n] : '';
    if (k.length === 2) { const n1 = +k[0]; if (n1 > 0 && n1 < m.length) return (m[n1] != null ? m[n1] : '') + k[1]; }
    return tok;
  });
}

function runRegexPass({ text, docType, consignes }) {
  const list = Array.isArray(consignes) ? consignes : [];
  const full = String(text || '');
  const out = [];
  for (const c of list) {
    if (!c || c.active === false) continue;
    if (!Array.isArray(c.regex) || !c.regex.length) continue;
    if (!appliesTo(c, docType)) continue;
    const type = catToType(c.category);
    for (const p of c.regex) {
      if (!p || !p.find) continue;
      let gflags = p.flags || '';
      if (!gflags.includes('g')) gflags += 'g';
      let re;
      try { re = new RegExp(p.find, gflags); }
      catch (e) { continue; }
      const repl = p.replace != null ? p.replace : '';
      for (const m of full.matchAll(re)) {
        const matched = m[0];
        if (!matched) continue;
        const replaced = expandReplacement(repl, m);
        if (replaced === matched) continue;
        const s = m.index;
        const li = leftAnchor(full, s, matched);
        const left = full.slice(li, s);
        out.push({
          type,
          code: c.code || '',
          original: left + matched,
          suggested: left + replaced,
          reason: (p.label || 'correction déterministe') + ' [regex ' + (c.code || '') + ']',
          deterministic: true,
        });
      }
    }
  }
  return out;
}

// Applique les regles automatiques (consignes regex actives) a un texte libre.
function applyRules(str, docType, consignes) {
  let out = String(str || '');
  for (const c of (Array.isArray(consignes) ? consignes : [])) {
    if (!c || c.active === false || !Array.isArray(c.regex) || !c.regex.length) continue;
    if (!appliesTo(c, docType)) continue;
    for (const p of c.regex) {
      if (!p || !p.find) continue;
      let flags = p.flags || ''; if (!flags.includes('g')) flags += 'g';
      let re; try { re = new RegExp(p.find, flags); } catch (e) { continue; }
      const repl = p.replace != null ? p.replace : '';
      out = out.replace(re, (...a) => {
        const named = typeof a[a.length - 1] === 'object' && a[a.length - 1] !== null ? a[a.length - 1] : undefined;
        const m = a.slice(0, a.length - (named ? 3 : 2)); m.groups = named;
        return expandReplacement(repl, m);
      });
    }
  }
  return out;
}

// Les suggestions du modele ne peuvent jamais contredire une regle automatique :
// chaque suggestion est harmonisee avec ces regles (ex. « ذات مسؤولية محدودة »
// ramene a « ذات المسؤولية المحدودة », « prise du contrôle » a « prise de
// contrôle ») ; celle qui ne change plus rien est ecartee.
function harmonizeWithRules(claudeCorr, docType, consignes) {
  const norm = s => String(s || '').replace(/[\u00a0\s]+/g, ' ').trim();
  const out = [];
  for (const c of (Array.isArray(claudeCorr) ? claudeCorr : [])) {
    if (!c || !c.original) continue;
    const suggested = applyRules(c.suggested, docType, consignes);
    if (norm(suggested) === norm(c.original)) continue;
    out.push(suggested === c.suggested ? c : { ...c, suggested });
  }
  return out;
}

// Fusionne regex (en premier, car garanties) puis Claude, en retirant les
// doublons exacts. Les chevauchements de plage sont geres en aval par le moteur.
// Le modèle recopie parfois un extrait avec les signes diacritiques arabes dans
// un autre ordre que le document (kasra puis shadda au lieu de shadda puis
// kasra) ou avec des espaces différentes : l'extrait est alors introuvable dans
// le fichier Word et la correction ne s'applique pas. On le réaligne sur le
// passage exact du document.
const MARK = /[ً-ٰٟ]/;
const WS = /[ \t   ]/;
function canon(str) {
  let norm = '', map = [], run = [];
  const flush = () => { run.sort((x, y) => (x.ch < y.ch ? -1 : x.ch > y.ch ? 1 : 0)).forEach(r => { norm += r.ch; map.push(r.i); }); run = []; };
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (MARK.test(ch)) { run.push({ ch, i }); continue; }
    flush();
    if (WS.test(ch)) { if (norm.endsWith(' ') && map.length && WS.test(str[map[map.length - 1]] || '')) continue; norm += ' '; map.push(i); }
    else { norm += ch; map.push(i); }
  }
  flush();
  return { norm, map };
}
// Rapports pseudonymisés dans le navigateur : les noms arrivent sous forme de codes.
export const NOTE_PSEUDONYMES = `NOMS CODÉS : pour la confidentialité, les noms de sociétés et de personnes ont été remplacés, avant l'envoi, par des codes entre crochets : [SOC_1] (société ou groupe), [PERS_2] (prénom ou nom d'une personne), [ADR_3] (adresse complète), [ID_4] (numéro d'immatriculation : registre du commerce, ICE…), [NOM_5] (autre nom). Un même code désigne toujours le même nom, la même adresse ou le même numéro ; un code à double numéro ([SOC_1_2]) est une autre graphie du même nom (en majuscules, par exemple). Les mots génériques (SA, Groupe, Holding, Maroc…) sont restés en clair : « [SOC_1] SA » et « le groupe [SOC_1] » désignent la même société.
Traite chaque code comme un nom propre que tu ne lis pas : recopie-le exactement, crochets compris, dans tes extraits ; ne corrige jamais l'élision ou l'article devant un code (« de [SOC_1] » reste tel quel) ; n'en déduis ni genre ni nombre ; ne propose aucune correction qui ajoute, retire ou modifie un code.`;

// Rapports : ni les espaces de mise en page (suite d'espaces, espaces en bord de
// ligne ou d'extrait), ni les passages en arabe (numéros de décisions et de dossiers,
// dont l'affichage dépend des espaces autour des lettres arabes).
export function horsRapport(c, text, docType) {
  if ((docType !== 'rapport' && docType !== 'fiche') || !c) return false;
  if (/[\u0600-\u06FF]/.test(c.original || '')) return true;
  const sansEsp = x => String(x || '').replace(/[\s\u00a0\u202f\u2009]+/g, '');
  if (sansEsp(c.original) !== sansEsp(c.suggested)) return false;
  // Espaces seuls, en bord d'extrait : le texte relu a ses espaces réduits, une telle
  // correction tomberait sur une suite d'espaces de mise en page du fichier Word.
  if (String(c.original).trim() === String(c.suggested).trim()) return true;
  const i = text.indexOf(c.original);
  const bordLigne = i >= 0 && ((/^[ \t\u00a0]/.test(c.original) && (i === 0 || text[i - 1] === '\n')) || (/[ \t\u00a0]$/.test(c.original) && (i + c.original.length === text.length || text[i + c.original.length] === '\n')));
  return /[ \t\u00a0]{3,}/.test(c.original) || bordLigne;
}

export function realignOriginal(text, original) {
  if (!original || text.includes(original)) return original;
  const T = canon(text), O = canon(original).norm.trim();
  const k = O ? T.norm.indexOf(O) : -1;
  if (k < 0) return original;
  const start = T.map[k], last = T.map[k + O.length - 1];
  let end = last + 1;
  while (end < text.length && MARK.test(text[end])) end++;
  return text.slice(start, end);
}

// Documents arabes : le style des guillemets (« » ou "") est laissé à l'auteur. Le modèle
// les convertit malgré la consigne : on rend à la suggestion les guillemets de l'original,
// sauf si celui-ci mélange les deux styles (paire dépareillée, donc vraie faute).
const GUILLEMETS = /[«»"“”]/g;
export function garderGuillemets(c, docType) {
  if (!/_ar$/.test(String(docType || ''))) return c;
  const avant = String(c.original || '').match(GUILLEMETS) || [], apres = String(c.suggested || '').match(GUILLEMETS) || [];
  if (!avant.length || avant.length !== apres.length) return c;
  if (new Set(avant.map(g => (g === '«' || g === '»' ? 'fr' : g === '"' ? 'droit' : 'courbe'))).size > 1) return c;
  let k = 0;
  const suggested = c.suggested.replace(GUILLEMETS, () => avant[k++]);
  return suggested === c.suggested ? c : { ...c, suggested };
}

// Communiqués : une correction ne fait jamais disparaître l'immatriculation donnée par les parties.
const IMMATRICULATION = [/immatricul/i, /chambre d[eu] commerce/i, /مسجل/, /غرفة التجارة/];
export const perdImmatriculation = c => IMMATRICULATION.some(re => re.test(c.original || '') && !re.test(c.suggested || ''));

// « dont le siège social est sis … » est correct (F-20) : le modèle, qui suit la formule de
// D-04, le remplace par « situé à … ». On rétablit « sis » ; le reste de la correction est gardé.
export function garderSis(c, docType) {
  if (docType !== 'cp_fr' || !/\bsis\b/.test(c.original || '') || /\bsis\b/.test(c.suggested || '')) return c;
  const re = /\bsis à /.test(c.original) ? /\bsitué(?= )/g : /\bsitué(?: à)?(?= )/g;
  return { ...c, suggested: String(c.suggested || '').replace(re, 'sis') };
}

function mergeDedup(regexCorr, claudeCorr) {
  const norm = s => String(s || '')
    .replace(/[\u00a0\s]+/g, ' ')
    .replace(/[\u2019\u02bc\uff07\u2018]/g, "'")
    .trim();
  const seen = new Set();
  const out = [];
  const all = regexCorr.concat(Array.isArray(claudeCorr) ? claudeCorr : []);
  for (const c of all) {
    if (!c || !c.original) continue;
    const key = norm(c.original) + '=>' + norm(c.suggested);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

// Rapports d'instruction : règles fixes, appliquées sans modèle (et rappelées au modèle).
export const REGLES_RAPPORT = [
  { code: 'R-01', doctype: 'rapport', category: 'FORME', mode: 'regex', active: true, label: 'Numéro de loi ou de décret', text: "Numéros de lois et de décrets avec des tirets : « loi n° 104-12 », « décret n° 2-14-652 ».",
    regex: [
      { find: '\\b(loi n°) ?(\\d{1,3})\\.(\\d{2})\\b(?!\\.\\d)', replace: '$1 $2-$3', flags: 'g', label: 'loi n° 104.12 -> 104-12' },
      { find: '\\b(décret n°) ?(\\d)\\.(\\d{2})\\.(\\d{2,3})\\b', replace: '$1 $2-$3-$4', flags: 'g', label: 'décret n° 2.14.652 -> 2-14-652' },
      // Le chiffre qui suit fait partie de l'extrait (sinon la correction se poserait aussi là
      // où l'espace existe déjà) ; les numéros à points sont traités par les deux règles ci-dessus.
      { find: '\\b(loi|décret) n°(?!\\d{1,3}\\.\\d{2}(?!\\d)|\\d\\.\\d{2}\\.\\d)(\\d)', replace: '$1 n° $2', flags: 'g', label: 'espace après n°' },
    ] },
  { code: 'R-02', doctype: 'rapport', category: 'FORME', mode: 'regex', active: true, label: 'Tournure impersonnelle', text: "« il sera procédé » et non « sera procédé ».",
    regex: [{ find: '(?<![Ii]l )\\bsera procédé(?![a-zà-ÿ])', replace: 'il sera procédé', flags: 'g', label: 'sera procédé -> il sera procédé' }] },
];

// Fiches de synthèse : règles des rapports, plus « prise de contrôle » et « août ». Les espaces des
// guillemets sont corrigées dans le navigateur, sur tout le passage cité (src/fiche.js, FI-04).
export const REGLES_FICHE = REGLES_RAPPORT.map(r => ({ ...r, doctype: 'fiche' })).concat([
  { code: 'FI-05', doctype: 'fiche', category: 'FORME', mode: 'regex', active: true, label: 'Prise de contrôle', text: "« prise de contrôle exclusif / conjoint », jamais « prise du contrôle ».",
    regex: [{ find: '([Pp])rise du (contrôle (?:exclusif|conjoint))', replace: '$1rise de $2', flags: 'g', label: 'prise du contrôle -> prise de contrôle' }] },
  { code: 'FI-06', doctype: 'fiche', category: 'FORME', mode: 'regex', active: true, label: 'Mois d\'août', text: "« août » avec son accent.",
    regex: [{ find: '(?<![A-Za-zÀ-ÿ])([Aa])out(?![A-Za-zÀ-ÿ])', replace: '$1oût', flags: 'g', label: 'aout -> août' }] },
]);

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' });
  if (!requireAppPassword(req, res)) return;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Configuration serveur incomplète : ANTHROPIC_API_KEY manquante côté Vercel." });
  }

  const body = req.body || {};
  const { text, opts, dates, envoi } = body;
  const verifierEnLigne = isLetter(body.docType) && body.verifierEnLigne !== false;
  const docType = body.docType || 'cp_fr';
  const consignes = docType === 'rapport' ? (Array.isArray(body.consignes) ? body.consignes : []).concat(REGLES_RAPPORT)
    : docType === 'fiche' ? (Array.isArray(body.consignes) ? body.consignes : []).concat(REGLES_FICHE) : body.consignes;
  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: "Champ 'text' manquant ou invalide." });
  }

  const built = buildPrompt({ text, docType, opts: opts || {}, consignes });
  const system = built.system;
  let user = built.user;
  if (docType === 'rapport' && body.pseudonyme) user = `${NOTE_PSEUDONYMES}\n\n${user}`;
  const destinataire = ['public', 'autre'].includes(body.destinataire) ? body.destinataire : undefined;
  if (docType === 'lettre_ar') {
    const cat = letterAddressee(text, destinataire).cat;
    if (cat) user = `CATÉGORIE DU DESTINATAIRE (déterminée par ailleurs) : ${cat === 'public' ? "ministre ou dirigeant d'une administration ou d'un établissement public" : 'autre destinataire (société, association, avocat, personne physique)'}. Les formules d'en-tête, d'information et de demande propres à cette catégorie sont corrigées automatiquement : n'y touche pas.\n\n${user}`;
  }

  try {
    // Analyse principale et, pour les lettres, vérification en ligne des
    // dénominations, menées en parallèle.
    const [parsed, verif] = await Promise.all([
      // Rapports et fiches : toujours le modèle de la plateforme (essais du 13/11 : Opus
      // relève plus de fautes que Sonnet, sans correction fautive ; Haiku une sur six).
      callStructured({ apiKey, system, user, tool: isCommunique(docType) ? ANALYZE_TOOL_CP : ANALYZE_TOOL, maxTokens: MAX_TOKENS, model: docType === 'rapport' || docType === 'fiche' ? MODEL : body.modele, effort: body.effort }),
      verifierEnLigne ? verifyEntities({ apiKey, text, docType, envoi }) : Promise.resolve(null),
    ]);

    // Passes deterministes (dates puis regex), prioritaires sur Claude, puis fusion.
    const datePass = runDatePass({ text, docType, dates });
    const regexCorr = runRegexPass({ text, docType, consignes });
    // Protocole des lettres (en-tête et clôture d'un ministre) ; une correction
    // sourcée de la vérification en ligne portant sur l'en-tête y est fusionnée.
    const verifCorr = verif ? verif.corrections : [];
    const proto = isLetter(docType) ? letterCorrections({ text, docType, verifCorrections: verifCorr, destinataire }) : { corrections: [], merged: new Set(), warnings: [] };
    const deterministic = proto.corrections.concat(datePass.corrections, regexCorr);
    // Corrections faisant foi : protocole des lettres et dates saisies. Toute
    // suggestion du modèle qui chevauche l'un de ces passages est écartée.
    const exclusive = proto.corrections.filter(c => c.exclusive).concat(datePass.corrections);
    const aligne = c => { const sug = applyLetterFormulas(c.suggested, proto.categorie); return sug === c.suggested ? c : { ...c, suggested: sug }; };
    const span = s => { const i = text.indexOf(s); return i < 0 ? null : [i, i + s.length]; };
    const touchesExclusive = c => exclusive.some(d => {
      if (d.original.includes(c.original) || c.original.includes(d.original)) return true;
      const a = span(c.original), b = span(d.original);
      return !!(a && b && a[0] < b[1] && b[0] < a[1]);
    });
    const realigned = (parsed.corrections || []).concat(verifCorr.filter((_, k) => !proto.merged.has(k)))
      .map(c => { const o = c && realignOriginal(text, c.original); return o && o !== c.original ? { ...c, original: o } : c; });
    // Garde-fous : jamais d'emplacement à compléter inséré par le modèle ; jamais
    // une correction que les règles automatiques font déjà (doublon).
    const PLACEHOLDER = /\[[^\]]{0,20}\]|\[\.\.\.\]|…\]/;
    // Doublon d'une règle : l'extrait est relu avec quelques caractères de contexte
    // (une règle de pays exige la virgule qui précède) ; si les règles seules
    // donnent le même résultat que la suggestion du modèle, celle-ci est écartée.
    const n = s => String(s || '').replace(/\s+/g, ' ').trim();
    const regleSeule = c => {
      const i = text.indexOf(c.original);
      if (i < 0) { const r = applyRules(c.original, docType, consignes); return r !== c.original && n(r) === n(c.suggested); }
      const a = Math.max(0, i - 6), b = Math.min(text.length, i + c.original.length + 6);
      const ctx = text.slice(a, b);
      const parRegles = applyRules(ctx, docType, consignes);
      const parModele = applyRules(ctx.slice(0, i - a) + c.suggested + ctx.slice(i - a + c.original.length), docType, consignes);
      return parRegles !== ctx && n(parRegles) === n(parModele);
    };
    const filtered = realigned.filter(c => c && !(PLACEHOLDER.test(c.suggested || '') && !PLACEHOLDER.test(c.original || '')) && !regleSeule(c) && !horsRapport(c, text, docType) && !(isCommunique(docType) && perdImmatriculation(c)))
      .map(c => garderSis(garderGuillemets(c, docType), docType));
    const claudeCorr = harmonizeWithRules(filtered, docType, consignes)
      .filter(c => !touchesExclusive(c)).map(aligne).filter(c => c.suggested.replace(/\s+/g, ' ').trim() !== c.original.replace(/\s+/g, ' ').trim());
    // Décisions : le bloc des signatures (après « تم التداول ») n'est jamais retouché.
    let kept = claudeCorr;
    if (docType === 'decision_ar') {
      const iD = text.lastIndexOf('تم التداول');
      const fin = iD >= 0 ? text.indexOf('\n', iD) : -1;
      if (fin >= 0) kept = claudeCorr.filter(c => { const i = text.indexOf(c.original); return i < 0 || i < fin; });
    }
    const corrections = mergeDedup(deterministic, kept);

    // Verifications structurelles : decisions, lettres, et coherence des dates des communiques.
    const warnings = ((docType === 'decision_ar') ? runDecisionChecks(text) : [])
      .concat(isLetter(docType) ? runLetterChecks({ text, docType, envoi }).warnings : [])
      .concat(proto.warnings || [])
      .concat(datePass.warnings)
      .concat(isCommunique(docType) ? (parsed.controle_societes || []).flatMap(g => {
        const manque = [g.droit_applicable === 'absent' && 'droit applicable', g.immatriculation === 'absente' && 'immatriculation'].filter(Boolean);
        return manque.length && g.societe ? [{ kind: 'grille', message: `« ${g.societe} » : ${manque.join(' et ')} non indiqué${manque.length > 1 ? 's' : (manque[0] === 'immatriculation' ? 'e' : '')} dans le résumé (à vérifier auprès des parties).` }] : [];
      }) : [])
      .concat(verif ? verif.warnings : []);

    return res.status(200).json({
      corrections,
      synthese: parsed.synthese || '',
      score: parsed.score,
      deterministic: deterministic.length,
      warnings,
      verifications: verif ? verif.verifications : [],
      categorie: proto.categorie || null,
      grille: isCommunique(docType) ? { societes: parsed.controle_societes || [], sens: parsed.controle_sens || [] } : null,
      appel: parsed._meta || null,
    });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message });
  }
}

export { runDecisionChecks };
export { runRegexPass, leftAnchor, mergeDedup, catToType, buildPrompt, expandReplacement, applyRules, harmonizeWithRules, appliesTo };
