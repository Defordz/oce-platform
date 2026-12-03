// api/coherence.js
// Rapports d'instruction : relecture de COHÉRENCE du document entier.
// Priorité aux contradictions majeures de faits et aux erreurs de chiffres ;
// les renvois inexacts et les omissions importantes sont relevés aussi, en
// nombre limité et en une phrase simple qui oriente le lecteur. Le modèle rend,
// pour chaque observation, l'extrait exact où l'ancrer. Les observations deviennent des
// commentaires Word ; le texte n'est jamais modifié par cette relecture.
// Fiches de synthèse : même relecture, avec ses propres points de contrôle (SYSTEM_FICHE).

import { requireAppPassword } from '../lib/auth.js';
import { callStructured } from '../lib/anthropic.js';
import { realignOriginal, NOTE_PSEUDONYMES } from './analyze.js';

export const config = { maxDuration: 300 };

const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '';
const MAX_CHARS = 400000;      // environ 100 000 mots
const MAX_OBS = 20;
const MAX_PAR_TYPE = { renvoi: 5, omission: 5 };

export const COHERENCE_TOOL = {
  name: 'rapport_coherence',
  description: "Renvoie les observations de cohérence relevées dans le rapport d'instruction.",
  input_schema: {
    type: 'object',
    properties: {
      observations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            categorie: { type: 'string', enum: ['contradiction', 'chiffres', 'renvoi', 'omission'] },
            gravite: { type: 'string', enum: ['importante', 'a_verifier'], description: "« importante » : contradiction certaine qui rend le rapport faux ; « a_verifier » : écart de faible portée, contradiction probable, renvoi ou omission." },
            extrait: { type: 'string', description: 'Passage EXACT du rapport, mot pour mot, pris dans UN SEUL paragraphe (20 à 200 caractères), sur lequel ancrer le commentaire.' },
            extrait_lie: { type: 'string', description: "Le passage avec lequel le premier est en contradiction, mot pour mot (s'il y en a un), sinon chaîne vide." },
            observation: { type: 'string', description: "Le constat, en français : une ou deux phrases pour une contradiction ou un chiffre ; UNE phrase simple pour un renvoi ou une omission. Pas de reformulation proposée." },
          },
          required: ['categorie', 'gravite', 'extrait', 'extrait_lie', 'observation'],
        },
      },
      synthese: { type: 'string', description: 'Appréciation générale de la cohérence du rapport, en 2 ou 3 phrases.' },
    },
    required: ['observations', 'synthese'],
  },
};

export const SYSTEM = `Tu relis, pour le Conseil de la concurrence du Maroc, un RAPPORT D'INSTRUCTION relatif à une opération de concentration économique. Ta tâche principale : relever les CONTRADICTIONS MAJEURES DE FAITS et les ERREURS DE CHIFFRES, c'est-à-dire ce qui, laissé en l'état, rendrait le rapport faux. Accessoirement, tu signales les RENVOIS inexacts et les OMISSIONS importantes, brièvement.

Le rapport est rédigé en français. Ses notes de bas de page figurent à la fin, numérotées « (n) » : elles font partie du rapport et entrent dans la vérification.

Relève :
1. CONTRADICTIONS DE FAITS : deux passages du rapport qui affirment des faits incompatibles. Exemples : deux personnes ou deux sociétés différentes pour le même rôle (titulaire d'une marque, acquéreur, entité qui prend le contrôle) ; une opération décrite comme contrôle exclusif puis conjoint ; un marché dit national puis analysé comme régional ; deux dates différentes pour le même acte ; une absence de chevauchement affirmée puis des chevauchements analysés.
2. CHIFFRES : un même chiffre (chiffre d'affaires, part de marché, pourcentage de capital, prix, montant, nombre d'entités) qui diffère d'un passage à l'autre ; un total qui ne correspond pas à la somme de ses éléments ; des parts d'un même marché dont la somme dépasse 100 % ; une conversion ou un calcul de seuil (article 12) faux.

3. RENVOIS (au plus ${MAX_PAR_TYPE.renvoi}) : un renvoi interne qui ne tient pas : « ci-après » ou « ci-dessus » sans le développement annoncé, un tableau, une section, une note ou une annexe cités qui ne contiennent pas ce qui est annoncé.
4. OMISSIONS (au plus ${MAX_PAR_TYPE.omission}) : seulement une information indispensable à l'instruction qui manque dans le rapport (chiffre d'affaires ou actionnariat d'une partie, droit applicable ou immatriculation d'une société, délimitation d'un marché analysé, date d'un acte de la procédure).
Pour les renvois et les omissions : gravité « a_verifier » et une seule phrase simple qui oriente le lecteur, par exemple « Le développement annoncé ci-après sur l'apport de la marque n'a pas été retrouvé. » ou « Le chiffre d'affaires de la cible au Maroc pour 2024 n'est pas indiqué. ». Pas d'explication ni de recommandation.

Ne relève PAS : les questions laissées ouvertes, les imprécisions, le sommaire (contrôlé par ailleurs), le style, la langue, l'appréciation concurrentielle elle-même. Une contradiction probable mais pas certaine (par exemple deux prénoms différents pour ce qui semble être la même personne, dans le même rôle) se relève en « a_verifier » : ne la passe pas sous silence.

Méthode :
- Lis tout le rapport avant de conclure. Ne t'appuie que sur le texte du rapport.
- Une observation par problème. Au plus ${MAX_OBS} observations : d'abord les contradictions et les chiffres, les plus graves en tête, puis les renvois et les omissions ; zéro si le rapport est cohérent.
- Pour une omission, « extrait » est le passage où l'information aurait dû figurer (recopié exactement) et « extrait_lie » une chaîne vide.
- « extrait » : recopie EXACTEMENT un passage du rapport (20 à 200 caractères, un seul paragraphe), sans corriger son orthographe ni sa ponctuation : il sert à placer le commentaire dans le fichier Word. Pour une note de bas de page, recopie son texte sans le numéro « (n) ». « extrait_lie » : le passage contradictoire, recopié de la même façon.
- « observation » : une à deux phrases, factuelles. Les montants s'écrivent en entier, sans abréviation ni arrondi.
Termine en appelant l'outil ${COHERENCE_TOOL.name}.`;

// --- Fiches de synthèse ---
const MAX_OBS_FICHE = 15;
export const COHERENCE_TOOL_FICHE = {
  ...COHERENCE_TOOL,
  description: "Renvoie les observations de cohérence relevées dans la fiche de synthèse.",
  input_schema: {
    ...COHERENCE_TOOL.input_schema,
    properties: {
      ...COHERENCE_TOOL.input_schema.properties,
      observations: {
        type: 'array',
        items: {
          ...COHERENCE_TOOL.input_schema.properties.observations.items,
          properties: {
            ...COHERENCE_TOOL.input_schema.properties.observations.items.properties,
            categorie: { type: 'string', enum: ['contradiction', 'chiffres', 'omission', 'conclusion'] },
            extrait: { type: 'string', description: 'Passage EXACT de la fiche, mot pour mot, pris dans UN SEUL paragraphe (20 à 200 caractères), sur lequel ancrer le commentaire.' },
          },
        },
      },
      synthese: { type: 'string', description: 'Appréciation générale de la cohérence de la fiche, en 2 ou 3 phrases.' },
    },
  },
};

// Surlignage de l'essentiel (fiches) : passages à marquer en jaune dans le fichier Word,
// pour l'acquéreur et pour la cible. Demandé dans le même appel que la cohérence.
export const ELEMENTS_SURLIGNAGE = ['identite', 'droit', 'groupe', 'activite_monde', 'activite_maroc', 'filiales', 'ca_monde', 'ca_maroc', 'closing'];
// La procédure accélérée est surlignée par la plateforme elle-même (src/fiche.js), pas par le modèle.
const MAX_SURLIGNAGES = 60;
// Propriété ajoutée à l'outil seulement quand le surlignage est demandé.
export const PROP_SURLIGNAGES = {
  type: 'array',
  description: "Passages essentiels à surligner en jaune : pour l'acquéreur, pour la cible, et le closing de l'opération.",
  items: {
    type: 'object',
    properties: {
      partie: { type: 'string', enum: ['acquereur', 'cible', 'operation'] },
      element: { type: 'string', enum: ELEMENTS_SURLIGNAGE },
      extrait: { type: 'string', description: 'Passage EXACT de la fiche, mot pour mot, dans UN SEUL paragraphe, le plus court qui porte l\'information (3 à 25 mots).' },
    },
    required: ['partie', 'element', 'extrait'],
  },
};
export const SURLIGNAGE_FICHE = `

SURLIGNAGE (aide à la lecture rapide) : la fiche sera remise au lecteur avec l'essentiel surligné en jaune. Dans « surlignages », relève, pour l'ACQUÉREUR (acquéreur direct et indirect, et, en cas de contrôle conjoint, l'actionnaire ou l'associé historique) et pour la CIBLE, les passages qui disent :
- identite : qui est la société (sa dénomination et sa forme : « société anonyme », « société holding », « fonds d'investissement ») ;
- droit : le droit applicable ou le pays d'immatriculation (« de droit néerlandais », « immatriculée au registre du commerce de Casablanca ») ;
- groupe : le groupe auquel elle appartient ou qui la contrôle (« filiale du groupe Teleperformance », « détenue à 100 % par … ») ;
- activite_monde : son activité dans le monde ;
- activite_maroc : son activité au Maroc ;
- filiales : ses filiales et participations, au Maroc en particulier (un passage par filiale : son nom, et son activité si elle tient en quelques mots) ;
- ca_monde : son chiffre d'affaires dans le monde (montant et, s'il figure, l'exercice) ;
- ca_maroc : son chiffre d'affaires au Maroc.
Pour l'OPÉRATION (partie « operation ») :
- closing : la date de réalisation prévue de l'opération, ou ce qui la fixe (« fixe la date de réalisation au 14 octobre 2026 », « le closing interviendra à la levée des conditions suspensives »).
La demande de procédure accélérée est surlignée automatiquement : ne la relève pas.
Règles : recopie EXACTEMENT le texte de la fiche, dans un seul paragraphe ; prends le passage le plus court qui porte l'information (3 à 25 mots), pas la phrase entière quand une partie suffit (« société anonyme de droit marocain », « CA Maroc : 2 157 381 874,15 dirhams ») ; deux passages ne se chevauchent pas ; n'invente rien : si une information manque, ne renvoie rien pour elle (les omissions se signalent dans les observations). Au plus ${MAX_SURLIGNAGES} passages.`;

export const SYSTEM_FICHE = `Tu relis, pour le Conseil de la concurrence du Maroc, une FICHE DE SYNTHÈSE d'une opération de concentration économique, établie par le ou les rapporteurs à partir du dossier de notification. Elle comprend un en-tête (rapporteur(s), numéro et date d'enregistrement) puis un tableau : objet de l'opération ; nature de l'opération ; entreprises concernées (acquéreur, et actionnaire ou associé historique en cas de contrôle conjoint : présentation, actionnariat, filiales au Maroc, chiffre d'affaires monde et Maroc ; cible : présentation, actionnariat, chiffre d'affaires) ; marchés concernés définis par les parties ; parts de marché des parties ; appréciation préliminaire du ou des rapporteurs.
Deux procédures :
- procédure ACCÉLÉRÉE-SIMPLIFIÉE : l'en-tête mentionne la demande formulée dans la lettre de notification, et l'appréciation se termine par l'avis du rapporteur sur cette demande (« Avis favorable pour la procédure accélérée ») ;
- procédure NORMALE : aucune demande en en-tête, et l'appréciation ne se termine pas par un avis sur la procédure. Ce n'est pas une omission.

Ta tâche : relever ce qui, laissé en l'état, rend la fiche fausse ou incohérente.

Relève :
1. CONTRADICTIONS : l'objet, la nature et l'appréciation qui ne décrivent pas la même opération (contrôle exclusif ou conjoint, pourcentage acquis, acquéreur, cible) ; une société présentée à la fois comme l'acquéreur et comme l'une de ses filiales ; un même actionnaire ou un même nom écrit de deux façons pour deux rôles différents ; un marché analysé dans l'appréciation qui n'est pas celui défini plus haut ; une conclusion qui ne découle pas des parts de marché indiquées ; une date de réalisation antérieure à la date d'enregistrement.
2. CHIFFRES : des participations au capital d'une même société dont la somme n'atteint pas ou dépasse 100 % ; un chiffre cité deux fois avec deux valeurs (part de marché, chiffre d'affaires, prix, pourcentage acquis) ; une part de marché incompatible avec le chiffre d'affaires et la taille du marché indiqués (chiffre d'affaires divisé par la taille du marché) ; un chiffre d'affaires ou un prix invraisemblable au regard du reste de la fiche (unité probablement fausse) ; un capital social incompatible avec le nombre de parts ou d'actions indiqué.
Les lignes « combinée » ou « total » des tableaux, les conversions au taux de change indiqué dans la fiche et les unités manifestement fausses (« 35 000 000 millions ») sont déjà contrôlées automatiquement : ne les relève pas une seconde fois, sauf pour une incohérence avec un autre passage.
3. OMISSIONS (au plus ${MAX_PAR_TYPE.omission}) : une information attendue dans une fiche qui manque : chiffre d'affaires mondial ou au Maroc d'une partie, ou l'exercice auquel il se rapporte ; actionnariat de la cible ; forme juridique, droit applicable ou immatriculation d'une partie ; marché géographique ; part de marché d'une partie sur le marché concerné ; date de réalisation prévue.
4. CONCLUSION : une phrase de l'appréciation inachevée ou sans verbe, dont on ne comprend pas la conclusion ; en procédure accélérée-simplifiée, un avis qui ne répond pas à la demande formulée en tête de fiche. L'absence d'avis final et un objet de l'opération recopié du titre du communiqué sont déjà contrôlés automatiquement.
Pour les omissions et la conclusion : gravité « a_verifier », une phrase courte.
HIÉRARCHIE : être bref ne veut pas dire atténuer. Dis d'abord le plus grave, sans adoucir.
- Si une partie entière manque ou est vide (la présentation de la cible, celle de l'acquéreur), dis-le d'emblée (« La cible n'est pas présentée : ni activité, ni forme juridique, ni immatriculation, ni actionnariat. ») ; ne la présente pas comme quelques éléments manquants.
- Regroupe en un seul commentaire tout ce qui manque dans une même partie, au lieu d'un commentaire par élément.
- Si une partie présente une autre société que celle de l'objet (mauvaise cible, mauvais acquéreur), c'est le problème principal de cette partie : dis-le en premier, dans le même commentaire (« Cette partie présente Senior plc, alors que l'opération porte sur Vermeg Group B.V. ; la cible n'y est d'ailleurs pas présentée. »), et ne détaille pas ce qui y manque comme si c'était la bonne société.

Ne relève PAS : la langue, le style, la mise en forme, l'écriture des nombres ; les points que le rapporteur laisse ouverts ou signale lui-même comme à vérifier ; l'appréciation concurrentielle elle-même.

Méthode :
- Lis toute la fiche avant de conclure. Ne t'appuie que sur son texte ; refais les calculs toi-même.
- Une observation par problème. Au plus ${MAX_OBS_FICHE} observations : d'abord les contradictions et les chiffres, les plus graves en tête ; zéro si la fiche est cohérente.
- « extrait » : recopie EXACTEMENT un passage de la fiche (20 à 200 caractères, un seul paragraphe), sans corriger son orthographe ni sa ponctuation : il sert à placer le commentaire dans le fichier Word. Pour une omission, c'est le passage où l'information aurait dû figurer, dans la rubrique qui la porte d'ordinaire : la date de réalisation prévue, sur l'objet de l'opération (« La prise par … ») ; un chiffre d'affaires ou son exercice, sur les chiffres d'affaires de la partie concernée ; la forme juridique, le droit applicable, l'immatriculation ou l'actionnariat, sur le début de la présentation de cette partie ; le marché géographique ou une part de marché, sur sa rubrique. Jamais sur la nature de l'opération (une ligne de quelques mots), sauf si le problème porte sur le type de contrôle. « extrait_lie » : le passage en contradiction avec le premier, recopié de même, sinon une chaîne vide.
- « observation » : c'est le commentaire qu'un supérieur bienveillant écrit dans la marge de la fiche d'un collègue. Bref : une phrase, deux au plus, 30 mots au maximum. Direct et poli, vouvoiement s'il s'adresse au rapporteur, sans formule administrative (« Il convient de », « Il y a lieu de », « Il est relevé que ») ni vocabulaire de relecture (« observation », « incohérence constatée »). Il dit ce qui ne va pas et, si c'est utile, ce qu'il faut faire, ou pose la question (« Lequel est le bon ? »). Le calcul tient en quelques mots. Si le problème oppose deux passages, dis-le simplement (« plus haut, 12 % »). Les montants s'écrivent en entier, sans abréviation ni arrondi.
  Exemples du ton attendu :
  « 50,997 + 48,998 + 0,001 = 99,996 %, pas 100 %. Il manque une participation ? »
  « Majorel Africa SA est l'acquéreur : pourquoi la citer parmi ses filiales ? »
  « Il manque le chiffre d'affaires de la cible au Maroc. »
  « La cible n'est pas présentée : ni activité, ni forme juridique, ni actionnariat. »
  « La phrase s'arrête sans verbe : que vouliez-vous conclure ? »
Termine en appelant l'outil ${COHERENCE_TOOL_FICHE.name}.`;

function setCors(res) {
  if (ALLOWED_ORIGIN) res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-app-password');
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' });
  if (!requireAppPassword(req, res)) return;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'Configuration serveur incomplète : ANTHROPIC_API_KEY manquante côté Vercel.' });

  const full = String((req.body || {}).text || '');
  const pseudonyme = !!(req.body || {}).pseudonyme;
  const fiche = (req.body || {}).docType === 'fiche';
  // Fiches : cohérence et/ou surlignage de l'essentiel, dans un seul appel.
  const avecCoherence = !fiche || (req.body || {}).coherence !== false;
  const avecSurlignage = fiche && !!(req.body || {}).surlignage;
  if (!full.trim()) return res.status(400).json({ error: 'Texte manquant.' });
  const text = full.slice(0, MAX_CHARS);
  const tronque = full.length > MAX_CHARS;

  try {
    const systemFiche = SYSTEM_FICHE + (avecSurlignage ? SURLIGNAGE_FICHE : '') + (avecCoherence ? '' : "\n\nCette fois, ne relève AUCUNE observation (liste vide) : fais seulement le surlignage.");
    const toolFiche = !avecSurlignage ? COHERENCE_TOOL_FICHE : { ...COHERENCE_TOOL_FICHE, input_schema: { ...COHERENCE_TOOL_FICHE.input_schema,
      properties: { ...COHERENCE_TOOL_FICHE.input_schema.properties, surlignages: PROP_SURLIGNAGES },
      required: [...COHERENCE_TOOL_FICHE.input_schema.required, 'surlignages'] } };
    const out = await callStructured({ apiKey, system: fiche ? systemFiche : SYSTEM, user: `${pseudonyme ? NOTE_PSEUDONYMES + "\nDans « observation », désigne les sociétés et les personnes par leurs codes, crochets compris. Deux codes différents désignent deux noms différents : c'est ainsi que tu repères deux prénoms différents pour une même personne.\n\n" : ''}${fiche ? 'FICHE DE SYNTHÈSE' : "RAPPORT D'INSTRUCTION"} :\n${text}${tronque ? '\n...[fin tronquée]' : ''}`, tool: fiche ? toolFiche : COHERENCE_TOOL, maxTokens: 12000, model: 'claude-opus-5-5' });
    const parType = {};
    const observations = (avecCoherence && Array.isArray(out.observations) ? out.observations : [])
      .filter(o => o && o.observation && o.extrait)
      .filter(o => { const max = MAX_PAR_TYPE[o.categorie]; parType[o.categorie] = (parType[o.categorie] || 0) + 1; return !max || parType[o.categorie] <= max; })
      .slice(0, fiche ? MAX_OBS_FICHE : MAX_OBS)
      .map(o => {
        const extrait = realignOriginal(text, String(o.extrait).trim());
        const lie = o.extrait_lie ? realignOriginal(text, String(o.extrait_lie).trim()) : '';
        return { categorie: o.categorie || 'autre', gravite: o.gravite === 'importante' ? 'importante' : 'a_verifier', extrait, extrait_lie: lie, observation: String(o.observation).trim(), localise: text.includes(extrait) };
      });
    // Contradictions et chiffres d'abord (les plus graves en tête), puis renvois et omissions.
    const ordre = { importante: 0, a_verifier: 1 }, rang = { contradiction: 0, chiffres: 0, renvoi: 1, conclusion: 1, omission: 2 };
    observations.sort((a, b) => (rang[a.categorie] ?? 0) - (rang[b.categorie] ?? 0) || ordre[a.gravite] - ordre[b.gravite]);
    // Surlignage : passages recalés sur le texte de la fiche ; ceux qui n'y figurent pas sont écartés.
    const vus = new Set();
    const surlignages = !avecSurlignage ? [] : (Array.isArray(out.surlignages) ? out.surlignages : [])
      .filter(x => x && x.extrait && ['acquereur', 'cible', 'operation'].includes(x.partie) && ELEMENTS_SURLIGNAGE.includes(x.element))
      .map(x => ({ partie: x.element === 'closing' ? 'operation' : x.partie, element: x.element, extrait: realignOriginal(text, String(x.extrait).trim()) }))
      .filter(x => x.extrait.length >= 2 && x.extrait.length <= 400 && text.includes(x.extrait))
      .filter(x => { const k = `${x.partie}|${x.element}|${x.extrait}`; if (vus.has(k)) return false; vus.add(k); return true; })
      .slice(0, MAX_SURLIGNAGES);
    return res.status(200).json({
      observations,
      surlignages,
      synthese: out.synthese || '',
      appel: out._meta || null,
      cout: out._meta ? out._meta.cout : null,
      avertissement: tronque ? `${fiche ? 'Fiche très longue' : 'Rapport très long'} : seuls les ${MAX_CHARS.toLocaleString('fr-FR')} premiers caractères ont été relus pour la cohérence.` : '',
    });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message });
  }
}
