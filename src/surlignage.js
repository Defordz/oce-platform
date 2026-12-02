// src/surlignage.js
// Surlignage (marqueur jaune) de passages d'un document Word, sans toucher au texte.
// Les séquences de texte (<w:r>) qui couvrent un passage sont coupées à ses bornes et
// reçoivent <w:highlight w:val="yellow"/>. Recherche tolérante aux espaces, apostrophes
// et guillemets, comme l'ancrage des commentaires. À appliquer sur le document d'origine,
// avant les corrections suivies : le moteur de corrections garde la mise en forme.

const decodeXml = s => String(s).replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|lt|gt|quot|apos|amp);/g, (m, h, d) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ({ '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' })[m]));
const escXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Forme de comparaison et, pour chaque caractère de cette forme, sa position dans le texte d'origine.
function normaliser(s) {
  const t = [], carte = [];
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (/[ً-ٰـ]/.test(c)) continue;          // diacritiques arabes, tatweel
    if (/[’ʼ‘`]/.test(c)) c = "'";
    else if (/[«»“”"]/.test(c)) c = '"';
    if (/[\s   ]/.test(c)) {
      if (!t.length || t[t.length - 1] === ' ') continue;   // espaces réduites, aucune en tête
      c = ' ';
    }
    t.push(c); carte.push(i);
  }
  while (t.length && t[t.length - 1] === ' ') { t.pop(); carte.pop(); }
  return { t: t.join(''), carte };
}

// Ordre des propriétés d'une séquence (schéma Word) : <w:highlight> se place avant celles-ci.
const APRES_HIGHLIGHT = /<w:(?:u|effect|bdr|shd|fitText|vertAlign|rtl|cs|em|lang|eastAsianLayout|specVanish|oMath|rPrChange)\b/;
export function avecSurlignage(rPr, couleur = 'yellow') {
  const h = `<w:highlight w:val="${couleur}"/>`;
  if (!rPr) return `<w:rPr>${h}</w:rPr>`;
  if (/<w:highlight\b[^>]*\/>/.test(rPr)) return rPr.replace(/<w:highlight\b[^>]*\/>/, h);
  const m = rPr.match(APRES_HIGHLIGHT);
  return m ? rPr.slice(0, m.index) + h + rPr.slice(m.index) : rPr.replace('</w:rPr>', `${h}</w:rPr>`);
}

const RE_PARA = /<w:p\b[^>]*?(?:\/>|>[\s\S]*?<\/w:p>)/g;
const RE_RUN = /<w:r\b([^>]*)>([\s\S]*?)<\/w:r>/g;
const texteRun = inner => decodeXml([...inner.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(m => m[1]).join(''));

// Surligne, dans le paragraphe, les caractères marqués (tableau de booléens sur son texte).
function surlignerParagraphe(p, marques, couleur) {
  let pos = 0;
  return p.replace(RE_RUN, (run, attrs, inner) => {
    const texte = texteRun(inner);
    const debut = pos;
    pos += texte.length;
    if (!texte || !marques.slice(debut, pos).some(Boolean)) return run;
    const rPr = (inner.match(/^\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/) || [])[1] || '';
    const reste = inner.slice(inner.indexOf(rPr) + rPr.length);
    // Séquence simple (un seul <w:t>, éventuellement précédé du repère de saut de page laissé
    // par Word, <w:lastRenderedPageBreak/>) : coupée aux bornes du passage, le repère restant
    // dans le premier morceau. Sinon (tabulation, saut, plusieurs textes) : surlignée en entier.
    const simple = reste.match(/^\s*((?:<w:lastRenderedPageBreak\/>\s*)*)<w:t(?:\s[^>]*)?>[^<]*<\/w:t>\s*$/);
    if (!simple) return `<w:r${attrs}>${avecSurlignage(rPr, couleur)}${reste}</w:r>`;
    let out = '', i = 0;
    while (i < texte.length) {
      const on = !!marques[debut + i];
      let j = i;
      while (j < texte.length && !!marques[debut + j] === on) j++;
      out += `<w:r${attrs}>${on ? avecSurlignage(rPr, couleur) : rPr}${i === 0 ? simple[1].trim() : ''}<w:t xml:space="preserve">${escXml(texte.slice(i, j))}</w:t></w:r>`;
      i = j;
    }
    return out;
  });
}

// extraits : textes exacts à surligner. Un même texte donné deux fois surligne ses deux
// premières occurrences (par exemple « société anonyme de droit marocain » pour l'acquéreur
// puis pour la cible).
export function surligner(documentXml, extraits, couleur = 'yellow') {
  const paras = [...documentXml.matchAll(RE_PARA)].map(m => ({ xml: m[0], index: m.index, texte: texteRun(m[0]) }));
  paras.forEach(p => { p.norm = normaliser(p.texte); p.marques = new Array(p.texte.length).fill(false); p.touche = false; });
  const deja = {}, nonTrouves = [];
  let poses = 0;
  for (const brut of extraits) {
    const cible = normaliser(String(brut || '')).t;
    if (cible.length < 2) continue;
    const rang = deja[cible] = (deja[cible] || 0) + 1;
    let vu = 0, place = false;
    for (const p of paras) {
      let k = -1;
      while ((k = p.norm.t.indexOf(cible, k + 1)) >= 0) {
        if (++vu < rang) continue;
        const a = p.norm.carte[k], b = p.norm.carte[k + cible.length - 1] + 1;
        for (let x = a; x < b; x++) p.marques[x] = true;
        p.touche = place = true;
        break;
      }
      if (place) break;
    }
    if (place) poses++; else nonTrouves.push(brut);
  }
  let out = '', curseur = 0;
  for (const p of paras) {
    if (!p.touche) continue;
    out += documentXml.slice(curseur, p.index) + surlignerParagraphe(p.xml, p.marques, couleur);
    curseur = p.index + p.xml.length;
  }
  out += documentXml.slice(curseur);
  return { xml: out, poses, nonTrouves };
}
