// lib/consignesControle.js
// Contrôle des doublons et des contradictions entre consignes, sans appel au modèle.
import { applyRules } from '../api/analyze.js';

const COMMUNS = { lettres: ['lettre_ar', 'lettre_fr'], bilingue: ['cp_fr', 'cp_ar'], rapports_fiches: ['rapport', 'fiche'], tous: ['cp_fr', 'cp_ar', 'decision_ar', 'lettre_ar', 'lettre_fr', 'rapport', 'fiche'] };
const types = c => COMMUNS[c.doctype] || [c.doctype];
const norm = s => String(s || '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const regles = c => (Array.isArray(c.regex) ? c.regex : []).filter(r => r && r.find);
// Formes données comme correctes dans les exemples : « ✗ fautif → ✓ corrigé ».
const correctes = c => String(c.examples || '').split('\n').flatMap(l => { const i = l.lastIndexOf('✓'); return i < 0 ? [] : [norm(l.slice(i + 1))]; }).filter(Boolean);

function paire(a, b) {
  const commun = types(a).find(t => types(b).includes(t));
  if (!commun) return null;
  if (norm(a.text) && norm(a.text) === norm(b.text)) return { genre: 'doublon', message: `${a.code} et ${b.code} disent exactement la même chose.` };
  for (const x of regles(a)) for (const y of regles(b)) {
    if (x.find !== y.find) continue;
    if ((x.replace || '') === (y.replace || '')) return { genre: 'doublon', message: `${a.code} et ${b.code} font la même correction.` };
    return { genre: 'contradiction', message: `${a.code} et ${b.code} corrigent la même faute de deux façons différentes.` };
  }
  for (const [p, q] of [[a, b], [b, a]]) {
    if (!regles(q).length) continue;
    for (const ok of correctes(p)) {
      const r = applyRules(ok, commun, [q]);
      if (norm(r) !== ok) return { genre: 'contradiction', message: `${p.code} donne « ${ok} » comme correct, mais ${q.code} le change en « ${norm(r)} ».` };
    }
  }
  return null;
}

// Sans « nouvelle » : toute la liste. Avec : seulement cette consigne contre les autres.
export function controler(consignes, nouvelle = null) {
  const actives = (Array.isArray(consignes) ? consignes : []).filter(c => c && c.code && c.active !== false);
  const out = [];
  const noter = (a, b) => { const r = paire(a, b); if (r) out.push({ codes: [a.code, b.code], ...r }); };
  if (nouvelle) { for (const c of actives) if (c.code !== nouvelle.code) noter(nouvelle, c); return out; }
  actives.forEach((a, i) => actives.slice(i + 1).forEach(b => {
    if (a.code === b.code) out.push({ codes: [a.code], genre: 'doublon', message: `Le code ${a.code} est porté par deux consignes.` });
    else noter(a, b);
  }));
  return out;
}
