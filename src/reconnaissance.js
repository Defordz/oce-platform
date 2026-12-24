// Reconnaissance d'un document déposé : langue, type, dossier. Tout se fait dans le
// navigateur, par comptage de lettres et mots repères : aucun appel au modèle.

export const TYPES = {
  cp_fr: { label: "Communiqué FR", langue: "fr", variant: "communique" },
  cp_ar: { label: "Communiqué AR", langue: "ar", variant: "communique" },
  fiche: { label: "Fiche de synthèse", langue: "fr", variant: "fiche" },
  rapport: { label: "Rapport d'instruction", langue: "fr", variant: "rapport" },
  lettre_fr: { label: "Lettre FR", langue: "fr", variant: "lettre" },
  lettre_ar: { label: "Lettre AR", langue: "ar", variant: "lettre" },
  decision_ar: { label: "Décision AR", langue: "ar", variant: "decision" },
};
// Seuls les types de la langue du document sont proposés : un document arabe ne peut
// plus partir avec les règles du français.
export const typesPour = langue => Object.keys(TYPES).filter(t => TYPES[t].langue === langue);

const compte = (t, re) => (t.match(re) || []).length;

export function langueDuTexte(texte) {
  const t = String(texte || "").replace(/\u0640/g, "");
  return compte(t, /[\u0621-\u064A]/g) > compte(t, /[A-Za-zÀ-ÿ]/g) ? "ar" : "fr";
}

// Mots repères, du plus sûr au moins sûr, cherchés dans l'en-tête du document.
const REPERES = {
  ar: [["lettre_ar", /سلام تام|الموضوع\s*:/], ["decision_ar", /قرار\s+(?:ل?مجلس|عدد|رقم)/], ["cp_ar", /بلاغ|رهن إشارة العموم|توصل مجلس/]],
  fr: [["rapport", /rapport d.instruction/i], ["fiche", /fiche de synth/i], ["cp_fr", /communiqué|à la disposition du public/i], ["lettre_fr", /Objet\s*:|Monsieur|Madame/]],
};
// Recours : le nom du fichier.
const NOMS = {
  ar: [["cp_ar", /بلاغ|communiqu|(?:^|[^a-z])cp(?:[^a-z]|$)/i], ["decision_ar", /قرار|d[eé]cision/i], ["lettre_ar", /رسالة|مراسلة|lettre|convocation/i]],
  fr: [["fiche", /fiche/i], ["rapport", /rapport/i], ["cp_fr", /communiqu|(?:^|[^a-z])cp(?:[^a-z]|$)/i], ["lettre_fr", /lettre|courrier|convocation/i]],
};

// type : null si le document n'est pas reconnu (l'utilisateur choisit alors).
export function reconnaitre(texte, nomFichier = "") {
  const langue = langueDuTexte(texte);
  const debut = String(texte || "").replace(/\u0640/g, "").slice(0, 900);
  const nom = String(nomFichier).normalize("NFC");
  const trouve = REPERES[langue].find(([, re]) => re.test(debut)) || NOMS[langue].find(([, re]) => re.test(nom));
  return { langue, type: trouve ? trouve[0] : null };
}

// Mots latins à majuscule des premières lignes : les dénominations des parties restent en
// lettres latines dans la version arabe, ce qui permet de rapprocher les deux versions.
const COURANTS = new Set(`limited company conseil concurrence communiqué communique société sociétés societe group groupe holdco bidco holding maroc
rabat casablanca résumé projet nature secteurs secteur conformément conformement partners délai opération operation noms acquisitionco property article royaume
fiche synthèse synthese rapport instruction acquéreur acquereur cible décret decret monsieur madame objet marché marchés droit registre commerce economique économique
concentration contrôle controle entreprise entreprises parties partie publication activité activités capital prise notification chiffre affaires france international
investment investments capital management services inclus présent toute tiers observations confidentiel fourni document version
janvier février fevrier avril juillet septembre octobre novembre décembre decembre`.split(/\s+/));
export function nomsPropres(texte) {
  const vus = new Map();
  for (const m of String(texte || "").slice(0, 2500).matchAll(/(?<![A-Za-zÀ-ÿ])[A-ZÀ-Þ][A-Za-zÀ-ÿ-]{4,}/g)) {
    const cle = m[0].toLowerCase();
    if (!COURANTS.has(cle) && !vus.has(cle)) vus.set(cle, m[0]);
  }
  return vus; // clé en minuscules -> forme lue, dans l'ordre du texte
}
export function proximite(a, b) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const k of a.keys()) if (b.has(k)) n++;
  return n / Math.min(a.size, b.size);
}
export const SEUIL = 0.5;

// Ce qui reste du nom de fichier une fois retirés le type, la langue et la version.
const motsDuNom = nom => String(nom).normalize("NFC").replace(/\.[a-z]+$/i, "").split(/[\s_().,+-]+/)
  .filter(m => m && !/^(?:communiqu[ée]s?|cp|fiches?|synth[èe]se|de|du|des|la|le|et|rapport|d.instruction|instruction|lettre|d[ée]cision|projet|presse|vf|va|fr|ar|v?\d+|corrig[ée]e?|corrections|relu|final[e]?|version|copie|بلاغ|قرار|رسالة|عربية)$/i.test(m));
const titreDuNom = nom => motsDuNom(nom).join(" ") || String(nom).replace(/\.[a-z]+$/i, "");

const COMMUNIQUES = ["cp_fr", "cp_ar"];
// Une seule place par type dans un dossier : deux communiqués français sont deux dossiers.
const accepte = (dossier, doc) => !dossier.docs.some(d => d.type === doc.type);

/**
 * Répartit les documents d'un même dépôt en dossiers.
 * @param {{id:string, nom:string, texte:string, type:string|null}[]} docs
 * @returns {{titre:string, docs:object[]}[]}
 */
export function regrouper(docs) {
  const lus = docs.map(d => ({ ...d, noms: nomsPropres(d.texte), mots: new Map(motsDuNom(d.nom).filter(m => m.length > 2).map(m => [m.toLowerCase(), m])) }));
  // Le communiqué français ouvre le dossier ; viennent ensuite la version arabe, la fiche, le reste.
  const rang = d => { const i = ["cp_fr", "cp_ar", "fiche", "rapport", "decision_ar", "lettre_fr", "lettre_ar"].indexOf(d.type); return i < 0 ? 9 : i; };
  const dossiers = [];
  // Rapprochements du plus sûr au moins sûr, tous documents confondus.
  const ordre = lus.slice().sort((a, b) => rang(a) - rang(b));
  const score = (d, e) => Math.max(proximite(d.noms, e.noms), proximite(d.mots, e.mots) > SEUIL ? SEUIL : 0);
  const paires = [];
  ordre.forEach((a, i) => ordre.slice(i + 1).forEach(b => { const s = a.type && b.type ? score(a, b) : 0; if (s >= SEUIL) paires.push([s, a, b]); }));
  paires.sort((x, y) => y[0] - x[0]);
  const de = new Map();
  const ouvrir = d => { const n = { docs: [d], communs: [] }; dossiers.push(n); de.set(d.id, n); return n; };
  for (const [, a, b] of paires) {
    const da = de.get(a.id), db = de.get(b.id);
    if (da && db) continue;
    if (da || db) { const n = da || db, d = da ? b : a; if (accepte(n, d)) { n.docs.push(d); de.set(d.id, n); } continue; }
    if (a.type === b.type) continue;
    const n = ouvrir(a); n.docs.push(b); de.set(b.id, n);
  }
  ordre.forEach(d => { if (!de.has(d.id)) ouvrir(d); });
  // Un seul communiqué français et un seul arabe encore séparés dans ce dépôt : même dossier,
  // sauf si leurs noms de sociétés les distinguent (parties marocaines : aucun nom latin en arabe).
  const seul = (t, autre) => dossiers.filter(n => n.docs.some(d => d.type === t) && !n.docs.some(d => d.type === autre));
  const fr = seul("cp_fr", "cp_ar"), ar = seul("cp_ar", "cp_fr");
  if (fr.length === 1 && ar.length === 1 && ar[0].docs.length === 1) {
    const a = fr[0].docs.find(d => d.type === "cp_fr"), b = ar[0].docs[0];
    if (!b.noms.size || proximite(a.noms, b.noms) > 0) { fr[0].docs.push(b); dossiers.splice(dossiers.indexOf(ar[0]), 1); }
  }
  return dossiers.map(n => {
    const tri = n.docs.slice().sort((a, b) => rang(a) - rang(b));
    // Titre : les noms communs aux documents, sinon le nom du fichier.
    const communs = tri.length > 1 ? [...tri[0].noms].filter(([k]) => tri.slice(1).every(d => d.noms.has(k))).slice(0, 2).map(([, v]) => v) : [];
    return { titre: communs.length ? communs.join(" / ") : titreDuNom(tri[0].nom), docs: tri.map(({ noms, mots, ...d }) => d) };
  });
}
export const estCommunique = type => COMMUNIQUES.includes(type);
