// Nom de fichier d'un communiqué ou d'une fiche, tiré du document lui-même :
//   « CPresse_POCé Brookfield & PGP Glass FR 30-12-2026.docx » (format fixé par Simo le 30/12/2026),
//   « Fiche de synthèse_POCé Brookfield & PGP Glass 30-12-2026.docx ».
// Tout se fait dans le navigateur : aucun appel au modèle, aucun envoi.

export const TYPES_NOM = { cp_fr: "Communiqué FR", cp_ar: "Communiqué AR", fiche: "Fiche de synthèse" };
const MODELES = { cp_fr: ["CPresse_POCé", "FR"], cp_ar: ["CPresse_POCé", "AR"], fiche: ["Fiche de synthèse_POCé", ""] };

// --- Type du document ---
const compte = (t, re) => (t.match(re) || []).length;
const sansKashida = s => String(s || "").replace(/\u0640/g, "");
export function typeDuDocument(texte) {
  const t = sansKashida(texte), debut = t.slice(0, 900);
  if (compte(t, /[\u0621-\u064A]/g) > compte(t, /[A-Za-zÀ-ÿ]/g)) {
    if (/سلام تام|الموضوع\s*:|قرار\s+(?:ل?مجلس|عدد|رقم)/.test(debut)) return null;
    return /بلاغ|رهن إشارة العموم|توصل مجلس/.test(debut) ? "cp_ar" : null;
  }
  if (/rapport d.instruction/i.test(debut)) return null;
  if (/fiche de synth/i.test(debut)) return "fiche";
  return /communiqué|à la disposition du public/i.test(debut) ? "cp_fr" : null;
}

// --- Noms des parties ---
const FORMES = ["private limited company", "limited", "ltd", "llc", "l\\.l\\.c", "llp", "lp", "l\\.p", "inc", "incorporated", "corp", "corporation", "plc", "gmbh", "ag", "se", "ab", "oy", "nv", "n\\.v", "bv", "b\\.v", "sa", "s\\.a", "sas", "s\\.a\\.s", "sasu", "sarl", "s\\.a\\.r\\.l", "s\\.à\\.?\\s?r\\.l", "sàrl", "sarlau", "sarl au", "spa", "s\\.p\\.a", "srl", "s\\.r\\.l", "sl", "s\\.l", "s\\.l\\.u", "ش\\.م", "ش\\.ذ\\.م\\.م", "ش\\.م\\.م"];
const RE_FORME = new RegExp(`[\\s,]+(?:${FORMES.join("|")})\\.?$`, "i");
export function nomCourt(brut) {
  let s = sansKashida(brut).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
  for (let avant = ""; avant !== s;) { avant = s; s = s.replace(/[\s.,;:؛،]+$/, "").replace(RE_FORME, ""); }
  return s;
}

// Nom d'usage : sans les mots de structure (« Audax Management Company » : « Audax »).
const RE_FIN = /[\s,]+(?:private|management|compan(?:y|ies)|co|partners|group|groupe|holdings?|holdco|bidco|midco|topco|equityco|acquisition(?:co)?|international|investments?|القابضة)$/i;
const RE_DEBUT = /^(?:koninklijke|grupo|groupe|group|soci[ée]t[ée]|compagnie|مجموعة|شركة)\s+(?=\S)/i;
export function nomUsuel(nom) {
  let s = nomCourt(nom).replace(RE_DEBUT, "");
  for (let avant = ""; avant !== s;) { avant = s; s = nomCourt(s.replace(RE_FIN, "")); }
  return s;
}
// « (Cinven) », « (groupe "Theramex") » juste après un nom : le groupe, plus parlant que le véhicule
// d'acquisition. Les précisions (« l'Acquéreur », « 60 % », « SARL ») sont écartées.
function groupeDe(entre) {
  const s = nomCourt(entre.replace(/[«»"“”]/g, " ").replace(/^\s*(?:ci-après(?: dénommée?)?|(?:du |le )?groupe|group|مجموعة)\s*/i, "").replace(/^[\s,:]+/, ""));
  if (s.length < 2 || s.length > 40 || !/^[A-ZÀ-Þ\u0621-\u064A0-9]/.test(s) || /%|:|acqu[ée]reur|cible|soci[ée]t[ée]|partie|filiale|anciennement|المقتني|المستهدف|الشركة|سابقا/i.test(s) || RE_FORME.test(" " + s)) return "";
  return s;
}

const CITE = "«([^«»\\n]{2,120})»|“([^“”\\n]{2,120})”|\"([^\"\\n]{2,120})\"";
// Lit les noms entre guillemets dans l'ordre ; un repère change le côté (acquéreur ou cible).
function lireCotes(texte, reAcq, reCible, depart) {
  const re = new RegExp(`\\(([^()\\n]*)\\)|${CITE}|(${reAcq})|(${reCible})`, "gi");
  const cotes = { acq: [], cible: [], autre: [] }, vus = new Map();
  let cote = depart, dernier = null, fin = -1;
  for (const m of texte.matchAll(re)) {
    if (m[1] !== undefined) {
      if (dernier && !dernier.groupe && !texte.slice(fin, m.index).trim()) dernier.groupe = groupeDe(m[1]);
      continue;
    }
    if (m[5]) { cote = "acq"; continue; }
    if (m[6]) { cote = "cible"; continue; }
    const nom = nomCourt(m[2] || m[3] || m[4]);
    if (!nom) continue;
    const cle = nom.toLowerCase();
    if (!vus.has(cle)) { vus.set(cle, { nom, groupe: "" }); cotes[cote].push(vus.get(cle)); }
    dernier = vus.get(cle); fin = m.index + m[0].length;
  }
  return cotes;
}
const complet = c => c.acq.length > 0 && c.cible.length > 0;

// Lignes comprises entre un intitulé et le suivant.
function rubrique(lignes, debut, fin) {
  const i = lignes.findIndex(l => debut.test(l));
  if (i < 0) return "";
  const j = lignes.findIndex((l, k) => k > i && fin.test(l));
  return lignes.slice(i, j < 0 ? i + 12 : j).join("\n");
}

// Nom écrit sans guillemets (« L'acquéreur : la société X SA ; ») : mis entre guillemets pour la lecture.
const sansGuillemets = bloc => bloc.split("\n").map(l => (/[«"“]/.test(l) ? l
  : l.replace(/^([^:]{2,40}:)\s*(?:-\s*)?(?:(?:la |les )?sociétés?\s+|شركة\s+)?([^:()]{2,80}?)\s*(\([^()]*\))?[\s;؛.]*$/i, (_, a, n, g) => `${a} «${n}» ${g || ""}`))).join("\n");

const PARTIES = { acq: "acqu[ée]reurs?|acqu[ée]rantes?|الجهات? المقتنية|المقتني[ةن]?", cible: "cibles?|المستهدفة|المستهدفتان|المستهدفات" };
// Titre : « la prise, par « A », du contrôle de « B » » ou « la prise de contrôle de « B » par « A » ».
const PHRASE_FR = { acq: "\\bpar\\b", cible: "contrôle|capital|actifs|activités?|fusion|(?:de la|des) sociétés?|\\bde(?=\\s*[«“\"])" };
const PHRASE_AR = { acq: "من طرف|من قبل|من لدن", cible: "المراقبة|مراقبة|رأس\\s?المال|رأسمال|أصول|النشاط" };

/** Parties de l'opération : { acq, cible, autre }, listes de { nom, groupe }, ou null si aucun nom n'est trouvé. */
export function partiesDe(texte, type) {
  const lignes = sansKashida(texte).split("\n").map(l => l.trim()).filter(Boolean);
  const essais = [];
  if (type === "cp_ar") {
    essais.push(() => lireCotes(sansGuillemets(rubrique(lignes, /^أسماء المقاولات/, /^طبيعة العملية/)), PARTIES.acq, PARTIES.cible, "autre"));
    essais.push(() => lireCotes(lignes.find(l => /تولي|اقتناء|استحواذ/.test(l) && /[«"“]/.test(l)) || "", PHRASE_AR.acq, PHRASE_AR.cible, "acq"));
  } else if (type === "cp_fr") {
    essais.push(() => lireCotes(sansGuillemets(rubrique(lignes, /^noms? des entreprises/i, /^nature de l.op/i)), PARTIES.acq, PARTIES.cible, "autre"));
    essais.push(() => lireCotes(lignes.find(l => /contrôle|acquisition|fusion/i.test(l) && /[«"“]/.test(l)) || "", PHRASE_FR.acq, PHRASE_FR.cible, "cible"));
  } else if (type === "fiche") {
    essais.push(() => lireCotes(rubrique(lignes, /^objet de l.op/i, /^nature de l.op/i).split(/à travers|par le biais|au moyen/i)[0], PHRASE_FR.acq, PHRASE_FR.cible, "cible"));
    // À défaut, les présentations des parties : « Acquéreur : « ALPHA » », « Cible : « BETA » ».
    essais.push(() => lireCotes(lignes.filter(l => /^(?:l.|la |les )?(?:acqu[ée]reurs?|(?:société )?cibles?)\s*:/i.test(l)).join("\n"), PARTIES.acq, PARTIES.cible, "autre"));
  }
  const lus = essais.map(f => f());
  // Les deux côtés connus d'abord ; sinon la première lecture qui a trouvé au moins un nom.
  return lus.find(complet) || lus.find(c => c.acq.length + c.cible.length + c.autre.length) || null;
}

const MAX_OPERATION = 90;
/** Groupes connus d'un ensemble de documents : le communiqué donne souvent un groupe que la fiche ne donne pas. */
export function groupesDe(listeParties) {
  const g = new Map();
  for (const p of listeParties) if (p) for (const x of [...p.acq, ...p.cible, ...p.autre]) if (x.groupe && !g.has(x.nom.toLowerCase())) g.set(x.nom.toLowerCase(), x.groupe);
  return g;
}
/** « Acquéreur & Cible » en noms d'usage, ou chaîne vide si le document ne donne pas les noms. */
export function operationDesParties(p, groupes = new Map()) {
  if (!p) return "";
  const vus = new Set();
  const cotes = [p.acq, p.cible, p.autre].map(l => l.map(x => x.groupe || groupes.get(x.nom.toLowerCase()) || nomUsuel(x.nom))
    .filter(n => !vus.has(n.toLowerCase()) && vus.add(n.toLowerCase()))).filter(l => l.length);
  const entier = cotes.map(l => l.join(", ")).join(" & ");
  return entier.length <= MAX_OPERATION ? entier : cotes.map(l => l[0] + (l.length > 1 ? " et autres" : "")).join(" & ");
}
export const operationDe = (texte, type) => operationDesParties(partiesDe(texte, type));

// --- Nom de fichier : sans caractère interdit sous Windows, sans doublon ---
export const nomSur = s => String(s).replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140).replace(/[. ]+$/, "");
// date : « 2026-12-30 », écrite « 30-12-2026 » (les barres obliques sont interdites dans un nom de fichier).
export function nomDocument(type, operation, date = "") {
  if (!MODELES[type] || !nomSur(operation)) return "";
  const [prefixe, langue] = MODELES[type], jour = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split("-").reverse().join("-") : "";
  return nomSur([prefixe, operation, langue, jour].filter(Boolean).join(" "));
}
export function nomUnique(nom, pris) {
  let n = nom, k = 2;
  while (pris.has(n.toLowerCase())) n = `${nom} (${k++})`;
  pris.add(n.toLowerCase());
  return n;
}
