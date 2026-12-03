// src/fiche.js
// Fiches de synthèse : contrôles sans modèle (gratuits, stables), exécutés dans le navigateur.
//
//  1. Modèle de fiche : rubriques du tableau ; en procédure accélérée-simplifiée (demande
//     mentionnée en tête de fiche), avis qui clôt l'appréciation du rapporteur ; objet
//     recopié du titre du communiqué. En procédure normale, l'appréciation ne se termine
//     pas par un avis sur la procédure : rien n'est attendu.
//  2. En-tête : numéro d'enregistrement (« 159/OCE/26 »), date d'enregistrement
//     (« 06 / août / 2026 ») et concordance avec la date de la lettre de notification.
//  3. Lignes « combinée », « cumulée » ou « total » d'un tableau : somme des lignes de même unité.
//  4. Conversions « X dollars, soit Y dirhams » : taux implicite comparé au taux indiqué
//     dans la fiche, à défaut aux autres conversions de la même devise.
//  5. Unités : « 144 708 millions de dirhams », « 35 000 000 millions » (montant ou unité à vérifier).
//  6. Pourcentages : « 100% » ramené à la forme majoritaire de la fiche, « 100 % » ; guillemets
//     sans espace intérieure (« «Senior plc» ») corrigés sur tout le passage cité (corrections).
//  7. Nombres écrits sous deux formes (points ou espaces) et police inhabituelle : avertissements.
//
// Sorties : observations (commentaires Word), corrections (suivi des modifications),
// avertissements (affichés dans la plateforme seulement).
// Les observations sont rédigées comme le commentaire d'un supérieur dans la marge :
// une phrase brève et directe, le calcul en quelques mots, une question si besoin.

const decodeXml = s => String(s).replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|lt|gt|quot|apos|amp);/g, (m, h, d) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ({ '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' })[m]));
// Même lecture que le moteur Word : texte des balises <w:t>, bout à bout.
const texteP = xml => decodeXml([...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(m => m[1]).join(''));
const ESP = '[ \\u00a0\\u202f]';
const sansAccents = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmtNombre = (v, dec = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace(/[  ]/g, ' ');

// --- Lecture du document : paragraphes et tableaux, tableaux imbriqués compris ---
function finDe(xml, i, ouvre, ferme) {
  // Position juste après la balise fermante qui correspond à l'ouvrante située en i.
  let prof = 0;
  const re = new RegExp(`${ouvre}|${ferme}`, 'g');
  re.lastIndex = i;
  let m;
  while ((m = re.exec(xml))) {
    if (m[0] === ferme.replace(/\\/g, '')) { if (--prof === 0) return m.index + m[0].length; }
    else prof++;
  }
  return xml.length;
}
function lireBloc(xml) {
  // Suite de paragraphes et de tableaux d'un conteneur (corps, cellule).
  const out = [];
  let i = 0;
  const re = /<w:p\b[^>]*?(?:\/>|>[\s\S]*?<\/w:p>)|<w:tbl>/g;
  let m;
  while ((re.lastIndex = i), (m = re.exec(xml))) {
    if (m[0] === '<w:tbl>') {
      const fin = finDe(xml, m.index, '<w:tbl>', '<\\/w:tbl>');
      out.push({ tableau: lireTableau(xml.slice(m.index, fin)) });
      i = fin;
    } else {
      out.push({ p: texteP(m[0]), xml: m[0] });
      i = m.index + m[0].length;
    }
  }
  return out;
}
function enfants(xml, ouvre, ferme) {
  // Éléments de premier niveau (lignes d'un tableau, cellules d'une ligne).
  const out = [];
  const re = new RegExp(ouvre, 'g');
  let m, i = 0;
  while ((re.lastIndex = i), (m = re.exec(xml))) {
    const fin = finDe(xml, m.index, ouvre, ferme);
    out.push(xml.slice(m.index, fin));
    i = fin;
  }
  return out;
}
function lireTableau(xml) {
  const interieur = xml.slice('<w:tbl>'.length, xml.length - '</w:tbl>'.length);
  // Les lignes du tableau imbriqué ne doivent pas être prises pour celles du tableau parent :
  // enfants() saute chaque élément en entier, tableaux internes compris.
  return enfants(interieur, '<w:tr\\b[^>]*>', '<\\/w:tr>').map(tr =>
    enfants(tr.replace(/^<w:tr\b[^>]*>/, ''), '<w:tc>', '<\\/w:tc>').map(tc => lireBloc(tc.slice(6, -7))));
}
const parasDe = bloc => bloc.flatMap(e => (e.tableau ? e.tableau.flat().flatMap(parasDe) : e.p.trim() ? [e.p] : []));
const tableauxDe = bloc => bloc.flatMap(e => (e.tableau ? [e.tableau, ...e.tableau.flat().flatMap(tableauxDe)] : []));

export function lireFiche(documentXml) {
  const corps = (/<w:body>([\s\S]*)<\/w:body>/.exec(documentXml) || [, documentXml])[1];
  const bloc = lireBloc(corps);
  const paragraphes = parasDe(bloc);
  const tableaux = tableauxDe(bloc);
  // Tableau principal : le premier tableau du corps.
  const principal = (bloc.find(e => e.tableau) || {}).tableau || [];
  const entete = [];
  for (const e of bloc) { if (e.tableau) break; if (e.p.trim()) entete.push(e.p.trim()); }
  return { bloc, paragraphes, tableaux, principal, entete };
}

// --- Nombres ---
// « 2 157 381 874,15 », « 230.300.000,00 », « 2.282,7 », « 107,7 », « 9,3472 », « 4 260 000 000 ».
const NB = `\\d{1,3}(?:${ESP}\\d{3})+(?:,\\d+)?|\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[,.]\\d+)?`;
export function lireNombre(s) {
  let t = String(s).replace(/[   ]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(?:\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return parseFloat(t);
}
const decimales = s => { const m = /[,](\d+)$/.exec(String(s).trim()); return m ? m[1].length : 0; };

// --- 1. Modèle de fiche ---
const RUBRIQUES = [
  ['objet', /^objet de l.operation/, "Objet de l'opération"],
  ['nature', /^nature de l.operation/, "Nature de l'opération"],
  ['entreprises', /entreprises concernees/, 'Les entreprises concernées'],
  ['marches', /^marche\(?s?\)? concerne/, 'Marché(s) concerné(s) définis par les parties'],
  ['parts', /^parts? de marche/, 'Part de marché des parties'],
  ['appreciation', /^appreciation preliminaire/, 'Appréciation préliminaire du Rapporteur'],
];
function controleModele({ principal, entete }) {
  const obs = [], avert = [];
  // Une cellule de libellé fusionnée sur plusieurs lignes (acquéreur, cible) est vide
  // sur les lignes suivantes : elles relèvent de la rubrique précédente.
  let courant = '';
  const lignes = principal.map(r => {
    const lu = sansAccents(parasDe(r[0] || []).join(' ').trim());
    if (lu) courant = lu;
    return { libelle: courant, cellules: r };
  });
  const manquantes = RUBRIQUES.filter(([, re]) => !lignes.some(l => re.test(l.libelle))).map(r => `« ${r[2]} »`);
  if (!principal.length) avert.push({ kind: 'fiche', message: "Le tableau de la fiche n'a pas été trouvé : les contrôles du modèle de fiche n'ont pas été faits." });
  else if (manquantes.length) avert.push({ kind: 'fiche', message: `Rubrique${manquantes.length > 1 ? 's' : ''} absente${manquantes.length > 1 ? 's' : ''} du tableau : ${manquantes.join(', ')}.` });
  const ent = lignes.filter(l => /entreprises concernees/.test(l.libelle)).map(l => sansAccents(l.cellules.slice(1).flatMap(parasDe).join(' ')));
  if (principal.length && ent.length && !ent.some(t => /acquereur/.test(t))) avert.push({ kind: 'fiche', message: "La présentation de l'acquéreur n'a pas été trouvée dans « Les entreprises concernées »." });
  if (principal.length && ent.length && !ent.some(t => /\bcible\b/.test(t))) avert.push({ kind: 'fiche', message: "La présentation de la cible n'a pas été trouvée dans « Les entreprises concernées »." });
  // Procédure accélérée-simplifiée demandée (en tête de fiche ou dans l'appréciation) :
  // l'appréciation se clôt par l'avis du rapporteur sur cette demande. Procédure normale :
  // pas d'avis attendu.
  const appr = lignes.find(l => /^appreciation preliminaire/.test(l.libelle));
  const paras = appr ? appr.cellules.slice(1).flatMap(parasDe).map(p => p.trim()).filter(Boolean) : [];
  if (appr && procedureDe(entete, paras) === 'acceleree') {
    const avis = paras.some(p => /^avis\b/i.test(p) || /\bavis (?:favorable|défavorable|réservé)/i.test(p));
    if (paras.length && !avis) obs.push({
      categorie: 'conclusion', gravite: 'a_verifier', source: 'regle', extrait: paras[paras.length - 1].slice(0, 200), extrait_lie: '',
      observation: "Il manque l'avis du rapporteur sur la procédure accélérée demandée (« Avis favorable pour la procédure accélérée »).",
    });
  }
  // Objet de l'opération recopié du titre du communiqué.
  const objet = lignes.find(l => /^objet de l.operation/.test(l.libelle));
  const texteObjet = objet ? objet.cellules.slice(1).flatMap(parasDe).map(p => p.trim()).filter(Boolean)[0] || '' : '';
  if (/^Communiqué du Conseil/i.test(texteObjet)) obs.push({
    categorie: 'contradiction', gravite: 'a_verifier', source: 'regle', extrait: texteObjet.slice(0, 120), extrait_lie: '',
    observation: "L'objet reprend le titre du communiqué. Merci de décrire l'opération elle-même (« La prise par la société … du contrôle … de la société … »).",
  });
  // Passages d'ancrage : début de l'objet, texte de la nature de l'opération.
  const nature = lignes.find(l => /^nature de l.operation/.test(l.libelle));
  const texteNature = nature ? nature.cellules.slice(1).flatMap(parasDe).map(p => p.trim()).filter(Boolean).join(' ') : '';
  return { obs, avert, ancres: { objet: texteObjet.slice(0, 120).trim(), nature: texteNature } };
}

// Procédure : accélérée-simplifiée si la demande figure en tête de fiche (« Procédure accélérée »,
// « demande de procédure accélérée-simplifiée ») ou si l'appréciation indique que la partie
// notifiante la sollicite (« sollicite l'application de la procédure simplifiée prévue à
// l'article 9 bis du Décret »). Normale sinon.
const RE_DEMANDE = /(?:sollicit|demand)[^.]{0,80}procédure (?:accélérée|simplifiée)/i;
export const procedureDe = (entete, autres = []) => (
  entete.some(p => /procédure (?:accélérée|simplifiée)/i.test(p)) || autres.some(p => RE_DEMANDE.test(p)) ? 'acceleree' : 'normale');

// Passage qui dit que la procédure accélérée-simplifiée est demandée, à surligner : en tête de
// fiche (« demande de procédure accélérée-simplifiée »), sinon dans la fiche (« sollicite
// l'application de la procédure simplifiée »). Chaîne vide en procédure normale.
const RE_PASSAGE = /(?:(?:sollicit\w*|demande)[^.]{0,80}?)?procédure (?:accélérée|simplifiée)(?:[-‑ ]simplifiée)?/i;
export function passageProcedure(entete, autres = []) {
  for (const p of entete) { const m = p.match(RE_PASSAGE); if (m) return m[0]; }
  for (const p of autres) { if (!RE_DEMANDE.test(p)) continue; const m = p.match(RE_PASSAGE); if (m) return m[0]; }
  return '';
}

// --- 2. En-tête ---
const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const MOIS_OK = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function lireDate(s) {
  const m = new RegExp(`(\\d{1,2})(?:er)?${ESP}*\\/?${ESP}*([A-Za-zÀ-ÿ]+)${ESP}*\\/?${ESP}*(\\d{4})`).exec(s);
  if (!m) return null;
  const k = MOIS.indexOf(sansAccents(m[2]));
  return k < 0 ? null : { j: +m[1], m: k, a: +m[3], texte: m[0] };
}
function controleEntete({ entete }) {
  const obs = [], corr = [];
  for (const p of entete) {
    // « Numéro d'enregistrement : .159/OCE/26 », « 165 /OCE/26 » → « 159/OCE/26 », « 165/OCE/26 ».
    const n = new RegExp(`(enregistrement${ESP}*:${ESP}*)([.,;]?${ESP}*(\\d{1,4})${ESP}*\\/${ESP}*OCE${ESP}*\\/${ESP}*(\\d{2,4}))`).exec(p);
    if (n) {
      const bon = `${n[3]}/OCE/${n[4]}`;
      if (n[2] !== bon) corr.push({ original: n[1] + n[2], suggested: n[1] + bon, reason: "Numéro d'enregistrement au format « 159/OCE/26 » : sans point ni espace parasites.", type: 'forme', code: 'FI-01' });
    }
    // Numéro en arabe (« 089/ع.ت.إ/2026 ») : l'ordre affiché dépend du sens d'écriture des
    // séquences et diffère de l'ordre enregistré ; aucune correction automatique.
    // « Date d'enregistrement : 06/ aout / 2026 » → « 06 / août / 2026 » (format des fiches, jour sur deux chiffres).
    const d = new RegExp(`(Date d.enregistrement${ESP}*:${ESP}*)(\\d{1,2}${ESP}*\\/${ESP}*[A-Za-zÀ-ÿ]+${ESP}*\\/${ESP}*\\d{4})`).exec(p);
    if (d) {
      const lu = lireDate(d[2]);
      if (lu) {
        const bon = `${String(lu.j).padStart(2, '0')} / ${MOIS_OK[lu.m]} / ${lu.a}`;
        if (d[2] !== bon) corr.push({ original: d[1] + d[2], suggested: d[1] + bon, reason: "Date d'enregistrement au format des fiches : « 06 / août / 2026 ».", type: 'forme', code: 'FI-02' });
      }
    }
  }
  // La date d'enregistrement et celle de la lettre de notification concordent normalement.
  const pDate = entete.find(p => /Date d.enregistrement/i.test(p));
  const pNotif = entete.find(p => /lettre de notification en date du/i.test(p));
  if (pDate && pNotif) {
    const a = lireDate(pDate.replace(/^[^:]*:/, '')), b = lireDate(pNotif.replace(/^.*en date du/i, ''));
    if (a && b && (a.j !== b.j || a.m !== b.m || a.a !== b.a)) obs.push({
      categorie: 'dates', gravite: 'a_verifier', source: 'regle', extrait: pDate.trim().slice(0, 200), extrait_lie: b.texte,
      observation: `Enregistrée le ${a.j} ${MOIS_OK[a.m]}, mais la lettre de notification est datée du ${b.j} ${MOIS_OK[b.m]}${a.a !== b.a ? ` ${b.a}` : ''}. Laquelle est la bonne ?`,
    });
  }
  return { obs, corr };
}

// --- 3. Lignes « combinée », « cumulée », « total » ---
const RE_CUMUL = /(?<![a-zà-ÿ])(?:combin[ée]e?s?|cumul[ée]e?s?|total|ensemble)(?![a-zà-ÿ])/i;
function controleCumuls({ tableaux, paragraphes }) {
  const obs = [];
  const texte = paragraphes.join('\n');
  for (const t of tableaux) {
    const rows = t.map(r => r.map(c => parasDe(c).join(' ').trim()));
    if (rows.length < 3) continue;
    let debut = 1;
    rows.forEach((row, ri) => {
      if (ri === 0 || !RE_CUMUL.test(row[0] || '')) return;
      const corps = rows.slice(debut, ri).filter(r => !RE_CUMUL.test(r[0] || ''));
      debut = ri + 1;
      for (let j = 1; j < row.length; j++) {
        const cible = new RegExp(`^(${NB})(${ESP}?%)?$`).exec((row[j] || '').trim());
        if (!cible) continue;
        const pct = !!cible[2];
        const termes = corps.map(r => new RegExp(`^(${NB})(${ESP}?%)?$`).exec((r[j] || '').trim())).filter(m => m && !!m[2] === pct);
        if (termes.length < 2) continue;
        const somme = termes.reduce((s, m) => s + lireNombre(m[1]), 0);
        const dec = Math.max(decimales(cible[1]), ...termes.map(m => decimales(m[1])));
        const tol = [cible, ...termes].reduce((s, m) => s + 0.5 * Math.pow(10, -decimales(m[1])), 0) + 1e-9;
        const v = lireNombre(cible[1]);
        if (Math.abs(somme - v) <= tol) continue;
        const u = pct ? ' %' : '';
        // Même chiffre cité ailleurs (l'espace avant « % » peut différer).
        const repris = (texte.match(new RegExp(`(?<![\\d,])${cible[1].replace(/[.,]/g, m => '\\' + m).replace(/[ \u00a0\u202f]/g, ESP)}${pct ? `${ESP}?%` : '(?![\\d,])'}`, 'g')) || []).length > 1;
        obs.push({
          categorie: 'chiffres', gravite: 'importante', source: 'regle', extrait: row[0].slice(0, 200), extrait_lie: '',
          observation: `${rows[0][j] ? `${rows[0][j]} : ` : ''}${termes.map(m => m[1] + u).join(' + ')} = ${fmtNombre(somme, dec)}${u}, pas ${cible[1]}${u}. ${repris ? 'À corriger ici et là où le chiffre est repris.' : 'À corriger.'}`,
        });
      }
    });
  }
  return obs;
}

// --- 4. Conversions et taux de change ---
const DEVISES = [['euro', /^(?:euros?|EUR|€)$/i], ['dollar', /^(?:dollars?|USD|\$)$/i], ['livre sterling', /^(?:livres? sterling|GBP|£)$/i], ['franc suisse', /^(?:francs? suisses?|CHF)$/i]];
const devise = s => (DEVISES.find(([, re]) => re.test(s.trim())) || [null])[0];
const MULT = { million: 1e6, millions: 1e6, milliard: 1e9, milliards: 1e9 };
const RE_MONTANT = `(environ${ESP}+)?(${NB})${ESP}+(?:(millions?|milliards?)${ESP}+(?:de${ESP}+|d['’]))?`;
const RE_CONV = new RegExp(`${RE_MONTANT}(euros?|EUR|€|dollars?|USD|livres? sterling|GBP|francs? suisses?|CHF)${ESP}*,?${ESP}*soit${ESP}+${RE_MONTANT}(dirhams?|MAD|DH)`, 'gi');
const RE_TAUX = new RegExp(`1${ESP}*(euros?|EUR|€|dollars?|USD|livres? sterling|GBP|francs? suisses?|CHF)${ESP}*=${ESP}*(${NB})${ESP}*(?:dirhams?|MAD|DH)`, 'gi');
function controleConversions({ paragraphes }) {
  const obs = [], conv = [], taux = {};
  for (const p of paragraphes) {
    for (const m of p.matchAll(RE_TAUX)) { const d = devise(m[1]); if (d && !taux[d]) taux[d] = { v: lireNombre(m[2]), texte: m[2] }; }
    for (const m of p.matchAll(RE_CONV)) {
      const d = devise(m[4]);
      if (!d) continue;
      const x = lireNombre(m[2]) * (m[3] ? MULT[m[3].toLowerCase()] : 1);
      const y = lireNombre(m[6]) * (m[7] ? MULT[m[7].toLowerCase()] : 1);
      if (!(x > 0 && y > 0)) continue;
      conv.push({ d, x, y, r: y / x, environ: !!(m[1] || m[5]), extrait: m[0].trim(), dirhams: m[6] + (m[7] ? ` ${m[7]}` : '') });
    }
  }
  const tx = r => r.toLocaleString('fr-FR', { maximumFractionDigits: 4 });
  for (const c of conv) {
    const tol = c.environ ? 0.03 : 0.005;
    const ref = taux[c.d];
    if (ref) {
      if (Math.abs(c.r / ref.v - 1) <= tol) continue;
      obs.push({
        categorie: 'chiffres', gravite: 'a_verifier', source: 'regle', extrait: c.extrait.slice(0, 200), extrait_lie: '',
        observation: `Converti à ${tx(c.r)}, alors que la fiche retient ${ref.texte} dirhams pour 1 ${c.d} (cela donnerait ${fmtNombre(Math.round(c.x * ref.v))} dirhams). Quel taux retenir ?`,
      });
    } else {
      const autre = conv.find(o => o !== c && o.d === c.d && !o.environ && !c.environ && Math.abs(o.r / c.r - 1) > 0.01);
      if (autre && conv.indexOf(autre) < conv.indexOf(c)) obs.push({
        categorie: 'chiffres', gravite: 'a_verifier', source: 'regle', extrait: c.extrait.slice(0, 200), extrait_lie: autre.extrait.slice(0, 200),
        observation: `Deux taux pour le ${c.d} : ${tx(c.r)} ici, ${tx(autre.r)} plus haut. Lequel retenir ?`,
      });
    }
  }
  return obs;
}

// --- 5. Unités ---
const RE_UNITE = new RegExp(`(?<![\\d,.])(${NB})${ESP}+(millions?|milliards?)${ESP}+(?:de${ESP}+|d['’])(\\S+)`, 'gi');
function controleUnites({ paragraphes }) {
  const obs = [];
  for (const p of paragraphes) for (const m of p.matchAll(RE_UNITE)) {
    const v = lireNombre(m[1]), u = m[2].toLowerCase();
    const trop = u.startsWith('million') ? v >= 100000 : v >= 1000;
    if (!trop) continue;
    const total = v * MULT[u];
    obs.push({
      categorie: 'chiffres', gravite: 'importante', source: 'regle', extrait: p.trim().slice(Math.max(0, p.trim().indexOf(m[0]) - 60), p.trim().indexOf(m[0]) + m[0].length).trim(), extrait_lie: '',
      observation: `${m[1]} ${m[2]}, cela fait ${fmtNombre(total)} ${m[3].replace(/[.;,]$/, '')} : l'unité paraît fausse, merci de vérifier.`,
    });
  }
  return obs;
}

// --- 6. Pourcentages : forme majoritaire de la fiche ---
function controlePourcentages({ paragraphes }) {
  const avec = [], sans = [];
  for (const p of paragraphes) {
    for (const m of p.matchAll(/\d([   ])%/g)) avec.push(m[1]);
    for (const m of p.matchAll(/\d%/g)) sans.push(m);
  }
  if (!sans.length || avec.length <= sans.length) return [];
  // Espace la plus employée dans la fiche devant « % » (insécable ou ordinaire).
  const esp = [' ', ' ', ' '].sort((a, b) => avec.filter(x => x === b).length - avec.filter(x => x === a).length)[0];
  const corr = [], vus = new Set();
  for (const p of paragraphes) {
    // Extrait avec un mot de contexte de part et d'autre, pour placer la correction au bon endroit.
    for (const m of p.matchAll(/(?:\S+[   ]+)?\S*\d%\S*(?:[   ]+\S+)?/g)) {
      const original = m[0];
      if (vus.has(original)) continue;
      vus.add(original);
      corr.push({ original, suggested: original.replace(/(\d)%/g, `$1${esp}%`), reason: "Pourcentage écrit comme dans le reste de la fiche (« 100 % »).", type: 'forme', code: 'FI-03' });
    }
  }
  return corr;
}

// Guillemets : « «Advent International, L.P.» » → « « Advent International, L.P. » », passage entier
// (plus lisible et plus sûr qu'une correction réduite à « «A »). Espace : celle que la fiche emploie
// déjà après « (insécable ou ordinaire).
function controleGuillemets({ paragraphes }) {
  const esps = paragraphes.flatMap(p => [...p.matchAll(/«([ \u00a0\u202f])/g)].map(m => m[1]));
  const esp = esps.filter(e => e === '\u00a0').length > esps.length / 2 ? '\u00a0' : ' ';
  const corr = [], vus = new Set();
  for (const p of paragraphes) for (const m of p.matchAll(/«([ \u00a0\u202f]*)([^«»\n]{1,150}?)([ \u00a0\u202f]*)»/g)) {
    if ((m[1] && m[3]) || !m[2].trim() || vus.has(m[0])) continue;
    vus.add(m[0]);
    // « paragraphe » : pour écarter cette correction si le modèle corrige le même passage (App.jsx).
    corr.push({ original: m[0], suggested: `«${m[1] || esp}${m[2].trim()}${m[3] || esp}»`, reason: "Une espace à l'intérieur des guillemets.", type: 'forme', code: 'FI-04', paragraphe: p });
  }
  return corr;
}

// --- 7. Formats de nombres et polices ---
function controleFormats({ paragraphes }) {
  const points = [], espaces = [];
  for (const p of paragraphes) {
    const q = p.replace(/\d{1,2}\s*\/\s*[a-zéû]+\s*\/\s*\d{4}/gi, '');
    for (const m of q.matchAll(/(?<![\d.,/])\d{1,3}(?:\.\d{3})+(?:,\d+)?(?![\d.])/g)) points.push(m[0]);
    for (const m of q.matchAll(/(?<![\d.,])\d{1,3}(?:[   ]\d{3})+(?:,\d+)?(?!\d)/g)) espaces.push(m[0]);
  }
  if (!points.length || !espaces.length) return [];
  return [{ kind: 'fiche', message: `Nombres écrits sous deux formes dans la fiche : avec des points (« ${points[0]} »${points.length > 1 ? ` et ${points.length - 1} autre${points.length > 2 ? 's' : ''}` : ''}) et avec des espaces (« ${espaces[0]} »${espaces.length > 1 ? ` et ${espaces.length - 1} autre${espaces.length > 2 ? 's' : ''}` : ''}).` }];
}

// Police effective d'un texte : celle de la séquence, sinon celle du style du paragraphe
// (et des styles dont il hérite), sinon celle du document, les polices du thème résolues.
function lecteurPolices(stylesXml, themeXml) {
  const theme = {};
  if (themeXml) {
    const maj = /<a:majorFont>[\s\S]*?<a:latin typeface="([^"]*)"/.exec(themeXml), min = /<a:minorFont>[\s\S]*?<a:latin typeface="([^"]*)"/.exec(themeXml);
    if (maj) theme.major = maj[1];
    if (min) theme.minor = min[1];
  }
  const police = rFonts => {
    if (!rFonts) return null;
    const a = /w:ascii="([^"]*)"/.exec(rFonts) || /w:hAnsi="([^"]*)"/.exec(rFonts);
    if (a) return a[1];
    const t = /w:(?:ascii|hAnsi)Theme="([^"]*)"/.exec(rFonts);
    return t ? (/major/i.test(t[1]) ? theme.major : theme.minor) || null : null;
  };
  const styles = {};
  let defaut = null;
  if (stylesXml) {
    const dd = /<w:docDefaults>[\s\S]*?<\/w:docDefaults>/.exec(stylesXml);
    if (dd) defaut = police((/<w:rFonts\b[^>]*\/>/.exec(dd[0]) || [])[0]);
    for (const m of stylesXml.matchAll(/<w:style\b[^>]*w:styleId="([^"]*)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
      const rpr = (/<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(m[2]) || [])[1] || '';
      styles[m[1]] = { police: police((/<w:rFonts\b[^>]*\/>/.exec(rpr) || [])[0]), base: (/<w:basedOn w:val="([^"]*)"/.exec(m[2]) || [])[1] };
      if (/w:type="paragraph"/.test(m[0]) && /w:default="1"/.test(m[0])) styles.__normal = m[1];
    }
  }
  const deStyle = id => { for (let k = 0; id && k < 10; k++) { const s = styles[id]; if (!s) break; if (s.police) return s.police; id = s.base; } return null; };
  return paraXml => {
    const pStyle = (/<w:pStyle w:val="([^"]*)"/.exec(paraXml) || [])[1] || styles.__normal;
    const parDefaut = deStyle(pStyle) || defaut || theme.minor || null;
    const out = {};
    for (const r of paraXml.matchAll(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g)) {
      const t = texteP(r[1]);
      if (!t.trim()) continue;
      const rpr = (/<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(r[1]) || [])[1] || '';
      const rStyle = (/<w:rStyle w:val="([^"]*)"/.exec(rpr) || [])[1];
      const f = police((/<w:rFonts\b[^>]*\/>/.exec(rpr) || [])[0]) || deStyle(rStyle) || parDefaut || '?';
      out[f] = (out[f] || 0) + t.length;
    }
    return out;
  };
}
function controlePolices({ bloc, stylesXml, themeXml }) {
  const lire = lecteurPolices(stylesXml, themeXml);
  const paras = [];
  const parcourir = b => b.forEach(e => (e.tableau ? e.tableau.flat().forEach(parcourir) : e.p.trim() && paras.push({ p: e.p.trim(), f: lire(e.xml) })));
  parcourir(bloc);
  const total = {};
  paras.forEach(({ f }) => Object.entries(f).forEach(([k, n]) => { total[k] = (total[k] || 0) + n; }));
  const somme = Object.values(total).reduce((a, b) => a + b, 0);
  if (!somme) return [];
  // Polices de la fiche : la principale et celles qui couvrent une part notable du texte
  // (le modèle emploie une seconde police pour les listes) ; les autres sont signalées.
  const usuelles = new Set(Object.entries(total).filter(([, n]) => n / somme >= 0.08).map(([k]) => k));
  const ecarts = paras.filter(({ f }) => Object.keys(f).some(k => !usuelles.has(k) && k !== '?'));
  if (!ecarts.length) return [];
  const polices = [...new Set(ecarts.flatMap(({ f }) => Object.keys(f).filter(k => !usuelles.has(k) && k !== '?')))];
  return [{ kind: 'fiche', message: `Police différente du reste de la fiche (${polices.join(', ')}) dans ${ecarts.length} paragraphe${ecarts.length > 1 ? 's' : ''}, dont : « ${ecarts[0].p.slice(0, 90)}${ecarts[0].p.length > 90 ? '…' : ''} ».` }];
}

// --- Ensemble des contrôles ---
export function controlesFiche({ documentXml, stylesXml = null, themeXml = null }) {
  const f = lireFiche(documentXml);
  const modele = controleModele(f);
  const entete = controleEntete(f);
  const observations = [
    ...controleCumuls(f),
    ...controleUnites(f),
    ...controleConversions(f),
    ...entete.obs,
    ...modele.obs,
  ];
  const corrections = [...entete.corr, ...controlePourcentages(f), ...controleGuillemets(f)];
  const avertissements = [...modele.avert, ...controleFormats(f), ...controlePolices({ ...f, stylesXml, themeXml })];
  return { observations, corrections, avertissements, procedure: procedureDe(f.entete, f.paragraphes), texte: f.paragraphes.join('\n'), ancres: { ...modele.ancres, procedure: passageProcedure(f.entete, f.paragraphes) } };
}

// Une omission relevée par le modèle et placée sur la nature de l'opération (une ligne de
// quelques mots : « La prise de contrôle exclusif indirect ») est déplacée sur le début de
// l'objet de l'opération, où le lecteur l'attend.
const plat = t => sansAccents(String(t || '')).replace(/[\s\u00a0\u202f]+/g, ' ').trim();
export function reancrerOmission(o, ancres) {
  if (!o || o.categorie !== 'omission' || !ancres || !ancres.nature || !ancres.objet) return o;
  const e = plat(o.extrait), n = plat(ancres.nature);
  return e && n.includes(e) ? { ...o, extrait: ancres.objet, localise: true } : o;
}
