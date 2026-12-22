// lib/verify.js
// Vérification EN LIGNE des dénominations officielles et des qualités des
// destinataires d'une lettre (règle LG-04), côté SERVEUR.
//
// Le modèle dispose de l'outil de recherche web de l'API Anthropic (limité à
// quelques recherches) et rend son résultat par un outil structuré. Chaque
// proposition de correction doit citer sa source ; sans source, rien n'est
// proposé. Les erreurs (recherche désactivée pour l'organisation, surcharge)
// ne bloquent jamais l'analyse principale : elles deviennent un avertissement.

import { MODEL, EFFORT } from './anthropic.js';

// Une recherche par entité environ : plafond large (demande du 14/12/2026).
const MAX_SEARCHES = 10;
const MAX_ROUNDS = 8;          // relances sur « pause_turn »
const MAX_CHARS = 12000;

export const VERIFY_TOOL = {
  name: 'rapport_denominations',
  description: 'Renvoie le résultat de la vérification des dénominations et des qualités citées dans la lettre.',
  input_schema: {
    type: 'object',
    properties: {
      verifications: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            entite: { type: 'string', description: "L'entité ou la personne vérifiée (ex. « ministère de l'Économie et des Finances »)." },
            original: { type: 'string', description: 'Extrait EXACT de la lettre, mot pour mot, sur une seule ligne.' },
            statut: { type: 'string', enum: ['confirme', 'a_corriger', 'non_verifie'] },
            nature: { type: 'string', enum: ['officielle', 'coherence'], description: "« coherence » : erreur établie par la lettre elle-même (deux formes d'une même entité, intitulé mal construit, qualité qui ne correspond pas à l'entité) ; « officielle » : forme établie par une source en ligne." },
            suggested: { type: 'string', description: "L'extrait corrigé (seulement si statut = a_corriger)." },
            explication: { type: 'string', description: 'Une phrase.' },
            source_url: { type: 'string', description: 'Adresse de la page consultée qui établit la forme officielle.' },
            source_titre: { type: 'string', description: 'Titre ou nom du site de la source.' },
          },
          required: ['entite', 'original', 'statut', 'explication'],
        },
      },
    },
    required: ['verifications'],
  },
};

function systemPrompt(lang, dateRef) {
  return `Tu vérifies, pour le Conseil de la concurrence du Maroc, les DÉNOMINATIONS OFFICIELLES et les QUALITÉS citées dans une lettre ${lang === 'ar' ? 'en arabe' : 'en français'} : intitulé exact des ministères et de leurs départements (« قطاع … », « Département de … »), des directions et directions générales (« المديرية العامة … », « مديرية … », « Direction … »), des divisions et services, des administrations, établissements publics, autorités et organismes ; titre exact du destinataire (ex. « وزير … », « المدير العام … », « Directeur général … ») ; dénomination sociale des sociétés si elle est vérifiable.

Date de référence : ${dateRef} (date d'envoi prévue de la lettre). Les gouvernements changent : vérifie le titulaire EN FONCTION à cette date, l'intitulé exact de son département et son genre (« السيد وزير » ou « السيدة وزيرة » ; « Monsieur le Ministre » ou « Madame la Ministre »).

Méthode :
- Relève TOUTES les entités nommées dans la lettre (en-tête, objet, corps, clôture) : département, direction, division, service, entité ou organisme. Chacune figure dans ton rapport, avec le statut « confirme », « a_corriger » ou « non_verifie » : aucune n'est passée sous silence.
- Vérifie aussi sans recherche la COHÉRENCE : une même entité nommée de deux façons dans la lettre (ex. « مديرية الضرائب » puis « المديرية العامة للضرائب »), un intitulé incomplet ou mal construit (article manquant : « مديرية العامة » pour « المديرية العامة »), une qualité qui ne correspond pas à l'entité (« مدير » d'une « مديرية عامة » au lieu de « المدير العام »). Dans ce cas « a_corriger » avec nature « coherence » (la source en ligne est alors facultative) ; aligne la forme fautive sur la forme correcte ou officielle.
- Vérifie EN LIGNE chaque entité citée (ministère, département, direction, division, service, organisme) et le titre du destinataire, sans en laisser de côté ; une recherche peut couvrir plusieurs entités du même ministère. Ne vérifie pas le Conseil de la concurrence lui-même.
- Tu disposes de ${MAX_SEARCHES} recherches au plus. Privilégie les sources officielles marocaines (sites .gov.ma, maroc.ma, sgg.gov.ma, cg.gov.ma, sites des établissements) ; à défaut, la presse marocaine de référence.
- Hors cohérence, « a_corriger » (nature « officielle ») seulement si une source consultée établit clairement la forme officielle ; donne alors l'extrait exact de la lettre (« original ») et sa forme corrigée (« suggested »), dans la langue de la lettre, avec l'adresse de la source.
- « confirme » si une source confirme la forme employée ; « non_verifie » si tu n'as pas trouvé de source fiable.
- N'invente jamais une dénomination ni une source.
Termine en appelant l'outil ${VERIFY_TOOL.name}.`;
}

function httpError(message, status) { const e = new Error(message); e.status = status; return e; }

/**
 * @returns {Promise<{verifications: object[], corrections: object[], warnings: object[]}>}
 */
export async function verifyEntities({ apiKey, text, docType, envoi, fetchImpl = fetch }) {
  const dateRef = /^\d{4}-\d{2}-\d{2}$/.test(String(envoi || '')) ? envoi : new Date().toISOString().slice(0, 10);
  const lang = docType === 'lettre_ar' ? 'ar' : 'fr';
  const doc = String(text || '').slice(0, MAX_CHARS);
  const messages = [{ role: 'user', content: `LETTRE À VÉRIFIER :\n${doc}` }];
  // Pas de « user_location » : l'API refuse le code pays MA (« Country code MA
  // is not supported »). Les sources marocaines sont demandées dans le prompt.
  const tools = [
    { type: 'web_search_20250305', name: 'web_search', max_uses: MAX_SEARCHES },
    VERIFY_TOOL,
  ];
  let result = null;
  try {
    for (let round = 0; round < MAX_ROUNDS && !result; round++) {
      const r = await fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: MODEL, max_tokens: 16000, output_config: { effort: EFFORT }, system: systemPrompt(lang, dateRef), tools, tool_choice: { type: 'auto' }, messages }),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw httpError((err.error && err.error.message) || `HTTP ${r.status}`, r.status);
      }
      const data = await r.json();
      const blocks = Array.isArray(data.content) ? data.content : [];
      const use = blocks.find(b => b.type === 'tool_use' && b.name === VERIFY_TOOL.name);
      if (use && use.input && data.stop_reason !== 'max_tokens') { result = use.input; break; }
      if (data.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: blocks }); continue; }
      // Refus ou réponse tronquée : insister ne ferait que répéter l'échec.
      if (data.stop_reason === 'refusal' || data.stop_reason === 'max_tokens') throw httpError(data.stop_reason === 'refusal' ? 'demande refusée par le modèle' : 'réponse tronquée', 502);
      // Fin sans appel d'outil : on le demande explicitement une fois.
      messages.push({ role: 'assistant', content: blocks });
      messages.push({ role: 'user', content: `Rends maintenant ton résultat en appelant l'outil ${VERIFY_TOOL.name}.` });
    }
  } catch (e) {
    const off = /web search/i.test(e.message) && /not enabled|disabled/i.test(e.message);
    return {
      verifications: [], corrections: [],
      warnings: [{ kind: 'verification', message: off
        ? "Vérification en ligne indisponible : la recherche web n'est pas activée pour l'organisation dans la console Anthropic."
        : `Vérification en ligne des dénominations non effectuée (${e.message}).` }],
    };
  }

  const list = (result && Array.isArray(result.verifications)) ? result.verifications : [];
  const full = String(text || '');
  const verifications = [], corrections = [];
  for (const v of list) {
    if (!v || !v.entite) continue;
    const url = /^https?:\/\//.test(String(v.source_url || '')) ? v.source_url : '';
    const item = { entite: v.entite, statut: v.statut, explication: v.explication || '', source_url: url, source_titre: v.source_titre || '' };
    // Une correction n'est proposée que si l'extrait existe tel quel et qu'une source est citée.
    // Incohérence interne : la lettre elle-même fait preuve, sans source en ligne.
    const coherence = v.nature === 'coherence';
    if (v.statut === 'a_corriger' && (url || coherence) && v.original && v.suggested && full.includes(v.original) && v.original !== v.suggested) {
      corrections.push({
        type: 'terminologie', code: 'LG-04', original: v.original, suggested: v.suggested,
        reason: url
          ? `${v.explication || 'Dénomination officielle'} Source : ${v.source_titre ? v.source_titre + ', ' : ''}${url}`
          : `${v.explication || 'Intitulé incohérent dans la lettre.'} (cohérence interne de la lettre)`,
      });
    } else if (v.statut === 'a_corriger') {
      item.statut = 'non_verifie';
    }
    verifications.push(item);
  }
  return { verifications, corrections, warnings: [] };
}
