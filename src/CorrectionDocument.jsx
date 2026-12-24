// Correction d'un document : réglages, appel au serveur, résultats et Word en suivi des modifications.
// Le fichier, son type, ses dates et le lancement viennent de la page « Corriger ».
// Chaque document garde ses propres appels au serveur : aucun n'est fusionné ni réduit.
import { useState, useEffect, useMemo } from "react";
import JSZip from "jszip";
import { toISO, addDays, weekday, formatLongFR } from "../lib/dates.js";
import { holidayOn } from "../lib/feries.js";
import { DELAI_AUDITION_LEGAL, DELAI_REPONSE_MIN } from "../lib/lettres.js";
import { addComments, footnoteTexts, normalize as normTexte } from "./wordComments.js";
import { controlesChiffres, controleMemeFait, controleNoms } from "./chiffres.js";
import { controlesFiche, reancrerOmission } from "./fiche.js";
import { surligner } from "./surlignage.js";
import { detecterNoms, construireTable, pseudonymiser, restaurer, restaurerCorrection, restaurerObservation } from "./pseudonyme.js";
import { verifierFichierFinal } from "./integrite.js";
import { controleRenvois } from "./renvois.js";
import { decodeXml } from "./lectureWord.js";
import { pointsEnCommentaires, ecranSeulement } from "./pointsAVerifier.js";
import { C, H2, Badge, Icon, Card, Option, btnChoix, btnIcone, btnSecondaire, appelServeur } from "./ui.jsx";

// Prochain jour ouvré (aujourd'hui compris) : ni samedi, ni dimanche, ni jour férié.
const nextWorkingDay = () => {
  const t = new Date();
  let d = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()));
  for (let i = 0; i < 15; i++) { const iso = toISO(d); if (![0, 6].includes(weekday(iso)) && !holidayOn(iso)) return iso; d = addDays(d, 1); }
  return toISO(d);
};

// Fiches : éléments surlignés pour l'acquéreur et la cible, dans l'ordre de lecture.
const ELEMENTS_OPERATION = [["procedure","Procédure accélérée"],["closing","Closing"]];
const ELEMENTS_FICHE = [["identite","Identité"],["droit","Droit applicable"],["groupe","Groupe"],["activite_monde","Activité dans le monde"],["activite_maroc","Activité au Maroc"],["filiales","Filiales et participations"],["ca_monde","CA dans le monde"],["ca_maroc","CA au Maroc"]];

// Recherche tolerante aux espaces : on normalise les blancs (espaces, tabs,
// espaces insecables) tout en gardant le mapping vers le texte brut, pour
// localiser une correction meme si l'espacement differe legerement.
function buildNormMap(s) {
  const isWs = ch => ch === " " || ch === "\t" || ch === "\u00a0" || ch === "\u202f" || ch === "\u2009" || ch === "\f" || ch === "\u000b";
  const isApos = ch => ch === "\u0027" || ch === "\u2019" || ch === "\u02bc" || ch === "\uff07" || ch === "\u2018";
  let norm = "", map = [], i = 0;
  while (i < s.length) {
    if (isWs(s[i])) { norm += " "; map.push(i); i++; while (i < s.length && isWs(s[i])) i++; }
    else if (isApos(s[i])) { norm += "'"; map.push(i); i++; }
    else { norm += s[i]; map.push(i); i++; }
  }
  map.push(s.length);
  return { norm, map };
}
function normSpaces(s) { return s.replace(/[ \t\u00a0\u202f\u2009\f\u000b]+/g, " ").replace(/[\u0027\u2019\u02bc\uff07\u2018]/g, "'"); }

// Diff caractere par caractere (LCS) entre le texte original et la correction.
// Renvoie des "ilots" minimaux : seules les parties reellement modifiees, pour
// que la revision ne barre pas la phrase entiere mais juste le mot touche.
function diffIslands(a, b) {
  // Ajout pur en tete ou en fin d'extrait (ex. une ligne « الفاضل المحترم » inseree
  // avant la qualite d'un ministre) : une seule insertion, sans partager un
  // prefixe commun qui couperait la marque de revision au milieu d'un mot.
  if (a && b.length > a.length && b.endsWith(a) && /\n\s*$|\s$/.test(b.slice(0, b.length - a.length))) return [{ start: 0, del: "", ins: b.slice(0, b.length - a.length) }];
  if (a && b.length > a.length && b.startsWith(a) && /^\s/.test(b.slice(a.length))) return [{ start: a.length, del: "", ins: b.slice(a.length) }];
  // Ligne ajoutee en tete (« الفاضل المحترم⏎ » + qualite corrigee) : la ligne
  // entiere est une insertion, puis la qualite est comparee a l'original. Evite
  // une marque qui partage « ال » avec « السيدة » et coupe la ligne au milieu.
  if (a && !a.includes("\n") && b.includes("\n")) {
    const k = b.lastIndexOf("\n");
    const head = b.slice(0, k + 1), rest = diffIslands(a, b.slice(k + 1));
    if (rest.length && rest[0].start === 0) { rest[0].ins = head + rest[0].ins; return rest; }
    return [{ start: 0, del: "", ins: head }, ...rest];
  }
  const isApos = c => c === "\u0027" || c === "\u2019" || c === "\u02bc" || c === "\uff07" || c === "\u2018";
  // Espace insécable du document face à une espace ordinaire de la suggestion (le texte
  // relu a ses espaces normalisées) : identiques, pour ne jamais retirer une insécable.
  const isInsec = c => c === "\u00a0" || c === "\u202f" || c === "\u2009";
  const eq = (x, y) => x === y || (isApos(x) && isApos(y)) || (isInsec(x) && y === " ");
  const n = a.length, m = b.length;
  const dp = [];
  for (let i = 0; i <= n; i++) dp.push(new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  let i = 0, j = 0; const ops = [];
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { ops.push([0, a[i]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push([1, a[i]]); i++; }
    else { ops.push([2, b[j]]); j++; }
  }
  while (i < n) { ops.push([1, a[i]]); i++; }
  while (j < m) { ops.push([2, b[j]]); j++; }
  const islands = []; let cur = null, ai = 0;
  for (const [t, ch] of ops) {
    if (t === 0) { if (cur) { islands.push(cur); cur = null; } ai++; }
    else if (t === 1) { if (!cur) cur = { start: ai, del: "", ins: "" }; cur.del += ch; ai++; }
    else { if (!cur) cur = { start: ai, del: "", ins: "" }; cur.ins += ch; }
  }
  if (cur) islands.push(cur);

  // Coalescer les ilots separes par un court texte identique (evite les marques
  // en miettes du type "soci" + "ete"). Le texte identique du trou est repris des
  // deux cotes (suppression + insertion), ce qui ne change pas le resultat final.
  const GAP = 6;
  const merged = [];
  for (const isl of islands) {
    const last = merged[merged.length - 1];
    if (last) {
      const gapStart = last.start + last.del.length;
      const gap = isl.start - gapStart;
      if (gap >= 0 && gap <= GAP) {
        const gapText = a.slice(gapStart, isl.start);
        last.del += gapText + isl.del;
        last.ins += gapText + isl.ins;
        continue;
      }
    }
    merged.push({ start: isl.start, del: isl.del, ins: isl.ins });
  }
  // Numéro à points ou à tirets (loi 104.12, décret 2.14.652) : il est barré et réécrit en
  // entier. Marqué par morceaux (« 1 », « 2.104 » barré, « 04.12 » ajouté), il restait
  // illisible dans un paragraphe arabe et semblait toujours à l'envers.
  for (const m of a.matchAll(/\d+(?:[.\-]\d+)+/g)) {
    const d = m.index, f = d + m[0].length;
    const dedans = merged.filter(x => x.start < f && x.start + x.del.length > d || (!x.del && x.start > d && x.start < f));
    if (dedans.length !== 1) continue;
    const x = dedans[0], fin = x.start + x.del.length;
    const g = a.slice(Math.min(d, x.start), x.start), dr = a.slice(fin, Math.max(f, fin));
    x.start -= g.length; x.del = g + x.del + dr; x.ins = g + x.ins + dr;
  }
  // Si la phrase est trop remaniee (diff tres fragmente), revenir a un simple
  // remplacement global : une seule marque "ancien -> nouveau", lisible.
  if (merged.length > 8) return [{ start: 0, del: a, ins: b }];
  return merged;
}

// Ce qui change selon le type : lettres (dates, vérification en ligne), rapports et fiches (relectures).
const VARIANTES = {
  communique: {},
  decision: {},
  lettre: { letters: true },
  rapport: { rapport: true },
  fiche: { fiche: true },
};

// Rapports : découpage en parties de taille raisonnable, aux limites de paragraphes.
const RAPPORT_PARTIE = 8000; // parties plus courtes : relecture plus attentive (consignes mises en cache)
const RAPPORT_PARALLELE = 3;
function decouper(text, max = RAPPORT_PARTIE) {
  const parts = []; let cur = "";
  for (const para of String(text || "").split("\n")) {
    if (cur && cur.length + para.length + 1 > max) { parts.push(cur); cur = ""; }
    if (para.length > max) { for (let i = 0; i < para.length; i += max) parts.push(para.slice(i, i + max)); continue; }
    cur = cur ? cur + "\n" + para : para;
  }
  if (cur) parts.push(cur);
  return parts;
}
const CAT_OBS = {contradiction:"Contradiction",chiffres:"Chiffres",renvoi:"Renvoi",omission:"Omission",dates:"Dates",denominations:"Dénominations",qualification:"Qualification",conclusion:"Conclusion",renvois:"Renvois",autre:"Observation"};

/**
 * @param {object} p.doc        { id, nom, type, lecture: { octets, docXml, texte, zip } }
 * @param {number} p.runId      augmente à chaque lancement demandé
 * @param {object|null} p.dates dates du communiqué, ou null
 * @param {boolean} p.modifiable réglages affichés (document pas encore envoyé)
 * @param {boolean} p.ouvert    résultats affichés
 * @param {function} p.onStatut état renvoyé à la page (progression, nombre de corrections, erreur…)
 * @param {object} p.commande   ref : commande.current = fonction qui prépare le Word { blob, nom }
 */
export default function CorrectionDocument({ consignes, doc, variant, runId, dates, ouvert, onStatut, commande, onChangerConsigne, modifiable, reglagesDossier }) {
  const cfg = VARIANTES[variant];
  const docType = doc.type, fileName = doc.nom, fileContent = doc.lecture.texte, fileBytes = doc.lecture.octets;
  // Rapports et fiches de synthèse : relecture de la langue (suivi des modifications)
  // et de la cohérence (commentaires Word). Seuls les rapports sont pseudonymisés.
  const relu = !!(cfg.rapport || cfg.fiche);
  const [opts, setOpts] = useState({forme:true, fond:true, terminologie:true, bilingue:false});
  const [phase, setPhase] = useState("idle");
  const [corrections, setCorrections] = useState([]);
  const [synthese, setSynthese] = useState("");
  const [grille, setGrille] = useState(null);
  const [score, setScore] = useState(null);
  const [statuses, setStatuses] = useState({});
  const [error, setError] = useState("");
  const [notApplied, setNotApplied] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [warnStatus, setWarnStatus] = useState({});
  // Lettres : date d'envoi prevue (base des delais) et verification en ligne des denominations.
  const [envoi, setEnvoi] = useState(() => nextWorkingDay());
  const [verifierEnLigne, setVerifierEnLigne] = useState(true);
  const modele = "claude-opus-5-6";
  const [verifications, setVerifications] = useState([]);
  const [destinataire, setDestinataire] = useState("auto");
  const [categorie, setCategorie] = useState(null);
  // Rapports : deux relectures indépendantes, progression, observations de cohérence.
  const [optsR, setOptsR] = useState({ langue: true, coherence: true, surlignage: true });
  // Fiches : passages essentiels (acquéreur, cible) à surligner en jaune dans le fichier relu.
  const [surlignages, setSurlignages] = useState([]);
  // Rapports et fiches : la relecture de la langue a-t-elle été demandée ? Sinon (cohérence ou
  // surlignage seuls), le fichier relu ne porte aucune modification du texte, pas même la
  // réduction des doubles espaces.
  const [langueRelue, setLangueRelue] = useState(true);
  const [progress, setProgress] = useState(null);
  const [observations, setObservations] = useState([]);
  const [obsStatus, setObsStatus] = useState({});
  const [notes, setNotes] = useState([]); // notes de bas de page du rapport
  const [notesLues, setNotesLues] = useState(!relu);
  const [docXmlRapport, setDocXmlRapport] = useState(null); // document.xml et styles.xml du rapport (tableaux, capitales)
  // Modèle fixé, sans choix pour l'utilisateur : Opus, retenu après les essais du
  // 13/11 (Haiku : une faute sur six sur Kenta ; Sonnet : moins de fautes relevées et
  // des corrections fautives sur CVC/IFF). La cohérence passe aussi par Opus.
  const modeleLangue = "claude-opus-5-6";
  // Rapports : noms des sociétés et des personnes remplacés par des codes avant l'envoi.
  const [pseudoOn, setPseudoOn] = useState(true);
  const [noms, setNoms] = useState([]);
  const [ajoutsNoms, setAjoutsNoms] = useState("");
  const [apercu, setApercu] = useState(false);
  const [tableAnalyse, setTableAnalyse] = useState(null); // codes utilisés lors de la dernière analyse
  const [controleFinal, setControleFinal] = useState(null); // contrôle du fichier Word relu
  const texteRapport = cfg.rapport && fileContent ? (notes.length ? fileContent + "\n" + notes.flatMap(n => n.paras).join("\n") : fileContent) : "";
  useEffect(() => { setNoms(texteRapport ? detecterNoms(texteRapport, docXmlRapport || {}).entites : []); setAjoutsNoms(""); setApercu(false); }, [texteRapport, docXmlRapport]);
  const tablePseudo = useMemo(() => (pseudoOn && texteRapport ? construireTable(texteRapport, noms, ajoutsNoms.split("\n").map(x => x.trim()).filter(Boolean)) : null), [pseudoOn, texteRapport, noms, ajoutsNoms]);
  // Rapports : rien ne part avant que la liste des noms remplacés ait été vérifiée.
  const [nomsVerifies, setNomsVerifies] = useState(false);

  // Rapports et fiches : les notes de bas de page sont relues aussi (langue et cohérence).
  useEffect(() => {
    if (!relu) return;
    let garde = true;
    (async () => {
      const { zip, docXml } = doc.lecture, fn = zip.file("word/footnotes.xml"), st = zip.file("word/styles.xml");
      const lues = fn ? footnoteTexts(await fn.async("string"), docXml) : [];
      const stylesXml = cfg.rapport && st ? await st.async("string") : null;
      if (!garde) return;
      setNotes(lues);
      if (cfg.rapport) setDocXmlRapport({ documentXml: docXml, stylesXml });
      setNotesLues(true);
    })().catch(() => garde && setError("Les notes de bas de page n'ont pas pu être lues. Ouvrez le fichier dans Word, enregistrez-le de nouveau, puis redéposez-le."));
    return () => { garde = false; };
  }, []);

  // Rapport d'instruction : la langue est relue partie par partie (3 à la fois),
  // la cohérence sur le document entier, les deux en parallèle.
  const analyzeRapport = async text => {
    if (!optsR.langue && !optsR.coherence && !(cfg.fiche && optsR.surlignage)) { setError("Choisissez au moins une relecture."); return; }
    setSurlignages([]);
    setLangueRelue(!!optsR.langue);
    // Fiches de synthèse : pas de remplacement des noms (document de synthèse, comme un communiqué).
    const table = cfg.rapport && pseudoOn ? tablePseudo : null;
    if (table && table.collision) { setError("Le rapport contient déjà des crochets du type [SOC_1] : la pseudonymisation ne peut pas être appliquée sans risque. Décochez-la ou retirez ces crochets."); return; }
    // Seul le texte codé quitte le navigateur ; les noms sont remis au retour.
    const coder = s => (table ? pseudonymiser(s, table) : s);
    setTableAnalyse(table); setControleFinal(null);
    setPhase("loading"); setError(""); setNotApplied([]); setWarnings([]); setStatuses({}); setObsStatus({}); setObservations([]); setGrille(null); setWarnStatus({});
    // Langue : corps puis notes de bas de page (texte brut, pour que les extraits se retrouvent).
    const texteLangue = notes.length ? text + "\n" + notes.flatMap(n => n.paras).join("\n") : text;
    // Cohérence : notes numérotées comme dans le document.
    const texteCoherence = notes.length ? text + "\n\nNOTES DE BAS DE PAGE :\n" + notes.map(n => `(${n.num || "?"}) ${n.text}`).join("\n") : text;
    const parts = optsR.langue ? decouper(coder(texteLangue)) : [];
    let faits = 0;
    setProgress({ total: parts.length, faits: 0, coherence: optsR.coherence ? "en cours" : null });
    const avert = [];
    const langue = (async () => {
      if (!parts.length) return [];
      const res = new Array(parts.length);
      let next = 0;
      const worker = async () => {
        while (next < parts.length) {
          const k = next++;
          let essai = 0;
          while (true) {
            try { const d = await appelServeur("/api/analyze", { text: parts[k], docType: docType, opts: { forme: true }, consignes, modele: modeleLangue, pseudonyme: !!table }); res[k] = d.corrections || []; break; }
            catch (e) { if (++essai >= 2) { res[k] = []; avert.push({ kind: "langue", message: `Partie ${k + 1} sur ${parts.length} non relue (${e.message}). Relancez l'analyse pour la reprendre.` }); break; } }
          }
          faits++; setProgress(p => ({ ...p, faits }));
        }
      };
      await Promise.all(Array.from({ length: Math.min(RAPPORT_PARALLELE, parts.length) }, worker));
      // Fusion sans doublons (une même faute relevée deux fois à la jonction de deux parties).
      const vu = new Set(), out = [];
      res.flat().forEach(c => { const key = c.original + "\u0000" + c.suggested; if (!vu.has(key)) { vu.add(key); out.push(c); } });
      return out;
    })();
    // Fiches : la cohérence et le surlignage de l'essentiel se demandent dans le même appel.
    const surlignage = !!(cfg.fiche && optsR.surlignage);
    const coherence = optsR.coherence || surlignage ? appelServeur("/api/coherence", { text: coder(texteCoherence), docType: docType, pseudonyme: !!table, coherence: optsR.coherence, surlignage })
      .then(d => { setProgress(p => ({ ...p, coherence: "terminée" })); return d; })
      .catch(e => { avert.push({ kind: "coherence", message: "Relecture de cohérence non effectuée : " + e.message }); setProgress(p => ({ ...p, coherence: "échec" })); return null; })
      : Promise.resolve(null);
    let [corr, coh] = await Promise.all([langue, coherence]);
    if (table) {
      // Retour aux vrais noms. Une correction qui touche à un nom codé (article ou
      // élision devant le nom, code modifié) est écartée : elle serait fausse en clair.
      const n0 = corr.length;
      corr = corr.map(c => restaurerCorrection(c, table)).filter(Boolean);
      if (corr.length < n0) avert.push({ kind: "pseudonymes", message: `${n0 - corr.length} correction(s) de langue écartée(s) : elles portaient sur un nom remplacé par un code (article ou élision devant le nom).` });
      if (coh) coh = { ...coh, observations: (coh.observations || []).map(o => restaurerObservation(o, table)), synthese: restaurer(coh.synthese || "", table).texte };
    }
    if (coh && coh.avertissement) avert.push({ kind: "coherence", message: coh.avertissement });
    // Contrôles chiffrés sans modèle (totaux des tableaux, même fait cité avec deux chiffres) :
    // ils priment sur une observation du modèle qui porte sur le même passage.
    let regles = [], correctionsFiche = [], procedureFiche = null, ancresFiche = null;
    if ((optsR.coherence || cfg.fiche) && fileBytes) {
      try {
        const z = await JSZip.loadAsync(fileBytes);
        const lireXml = async n => (z.file(n) ? await z.file(n).async("string") : null);
        const documentXml = await lireXml("word/document.xml");
        const stylesXml = await lireXml("word/styles.xml");
        if (cfg.fiche) {
          // Fiches : modèle de fiche, en-tête, lignes combinées, conversions, unités, pourcentages,
          // formats et polices ; puis même fait cité avec deux chiffres, même personne nommée deux fois.
          const f = controlesFiche({ documentXml, stylesXml, themeXml: await lireXml("word/theme/theme1.xml") });
          if (optsR.coherence) regles = f.observations.concat(controleMemeFait(texteLangue), controleNoms(texteLangue));
          if (optsR.langue) correctionsFiche = f.corrections;
          procedureFiche = f.procedure;
          ancresFiche = f.ancres;
          avert.push(...f.avertissements);
        } else {
          // Contrôles sans modèle : chiffres (totaux, même fait, noms) et renvois (sommaire, numérotation des tableaux).
          regles = controlesChiffres({ documentXml, text: texteLangue }).concat(controleRenvois({ text: texteLangue, documentXml, stylesXml }));
        }
      } catch (e) { avert.push({ kind: "chiffres", message: "Contrôles automatiques (chiffres, " + (cfg.fiche ? "modèle de fiche" : "renvois") + ") non effectués : " + e.message }); }
    }
    // Corrections fixes des fiches d'abord ; une correction du modèle sur le même extrait est écartée.
    // Guillemets : si le modèle corrige déjà le passage (par exemple « indirect: «X» : est »), sa
    // correction, plus complète, l'emporte ; deux corrections superposées doubleraient l'espace.
    if (correctionsFiche.length) {
      const couvert = c => c.code === "FI-04" && c.paragraphe && corr.some(m => {
        if (!m.original || m.original === c.original) return false;
        const n = t => t.replace(/[\u00a0\u202f]/g, " "), par = n(c.paragraphe), i = par.indexOf(n(c.original)), j = par.indexOf(n(m.original));
        return i >= 0 && j >= 0 && i < j + m.original.length && j < i + c.original.length; // espaces insécables comprises
      });
      const fixes = correctionsFiche.filter(c => !couvert(c));
      const memes = new Set(fixes.map(c => c.original));
      corr = fixes.concat(corr.filter(c => !memes.has(c.original)));
    }
    const grandsNombres = t => new Set((String(t).replace(/(\d)[ \u00a0\u202f](?=\d{3})/g, "$1").match(/\d{5,}/g) || []));
    const recoupe = o => regles.some(r => {
      if ([r.extrait, r.extrait_lie].filter(Boolean).some(x => { const a = normTexte(x), b = normTexte(o.extrait); return a && b && (a.includes(b) || b.includes(a)); })) return true;
      const nr = grandsNombres(r.observation), no = grandsNombres(o.observation + " " + o.extrait);
      return [...nr].some(x => no.has(x));
    });
    const obs = regles.map(r => ({ ...r, localise: true })).concat((coh ? coh.observations || [] : []).filter(o => !recoupe(o)).map(o => (cfg.fiche ? reancrerOmission(o, ancresFiche) : o)));
    setCorrections(corr);
    setObservations(obs);
    if (cfg.fiche) {
      // La demande de procédure accélérée est surlignée par la plateforme (passage repéré dans la fiche).
      const proc = optsR.surlignage && procedureFiche === "acceleree" && ancresFiche && ancresFiche.procedure
        ? [{ partie: "operation", element: "procedure", extrait: ancresFiche.procedure }] : [];
      setSurlignages(proc.concat(coh && Array.isArray(coh.surlignages) ? coh.surlignages : []));
    }
    setWarnings(avert);
    setScore(null);
    setSynthese([procedureFiche ? (procedureFiche === "acceleree" ? "Fiche en procédure accélérée-simplifiée (demande mentionnée dans la fiche)." : "Fiche en procédure normale : aucun avis sur la procédure n'est attendu.") : "", optsR.langue ? (cfg.fiche ? `${corr.length} correction(s) de langue et de forme.` : `${corr.length} correction(s) de langue sur ${parts.length} partie(s) relue(s).`) : "", coh ? coh.synthese : ""].filter(Boolean).join(" "));
    setProgress(null);
    setPhase("results");
  };

  const analyze = async () => {
    const text = fileContent;
    if (relu) return analyzeRapport(text);
    setPhase("loading"); setStatuses({}); setError(""); setNotApplied([]); setWarnings([]); setWarnStatus({}); setVerifications([]); setCategorie(null);

    try {
      // La cle Anthropic reste cote serveur : on passe par /api/analyze.
      const parsed = await appelServeur("/api/analyze", { text, docType, opts, consignes, modele, dates,
        ...(cfg.letters ? { envoi, verifierEnLigne, destinataire } : {}) });

      setCorrections(parsed.corrections || []);
      setSynthese(parsed.synthese || "");
      setGrille(parsed.grille || null);
      setWarnings(parsed.warnings || []);
      setVerifications(parsed.verifications || []);
      setCategorie(parsed.categorie || null);
      setScore(parsed.score);
    } catch (err) {
      setError(err.message);
      setPhase("idle");
      return;
    }
    setPhase("results");
  };

  // Lancement demandé par la page ; « termine » indique le dernier lancement achevé.
  const [termine, setTermine] = useState(0);
  useEffect(() => {
    if (!runId) return;
    analyze().catch(e => { setError(e.message); setProgress(null); setPhase("idle"); }).finally(() => setTermine(runId));
  }, [runId]);
  const aVerifier = warnings.filter((w, i) => !ecranSeulement(w) && warnStatus[i] !== "rejected").length;
  useEffect(() => {
    onStatut({
      pret: notesLues, nomsAVerifier: !!cfg.rapport && !nomsVerifies, phase, termine, error, progress, corrections, score,
      rejetees: corrections.filter((_, i) => statuses[i] === "rejected").length,
      observations: observations.length, aVerifier, technique: warnings.filter(ecranSeulement).length,
      manques: notApplied.length, fichierARevoir: !!controleFinal && !controleFinal.ok,
    });
  }, [notesLues, nomsVerifies, phase, termine, error, progress, corrections, score, statuses, observations, aVerifier, warnings, notApplied, controleFinal]);

  const setStatus = (i, s) => setStatuses(p => ({...p, [i]: s}));
  const acceptAll = () => { const m = {}; corrections.forEach((_, i) => m[i] = "accepted"); setStatuses(m); };
  const rejectAll = () => { const m = {}; corrections.forEach((_, i) => m[i] = "rejected"); setStatuses(m); };

  const escXml = s => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");

  const RUN_RE_SRC = "(<w:r[ >](?:(?!<w:r[ >])[\\s\\S])*?<\\/w:r>)";

  // Splice cible : remplace la plage brute [start,end) du paragraphe par une
  // suppression (texte supprime) et/ou une insertion, en preservant la mise en
  // forme et les runs voisins. end==start => insertion pure ; ins vide => suppression pure.
  // Orientation du texte dans les documents arabes : chaque run porte ou non la
  // marque de droite a gauche <w:rtl/>. Un texte insere ou supprime recoit
  // l'orientation de son CONTENU (arabe : droite a gauche ; latin : gauche a
  // droite ; chiffres ou ponctuation seuls : celle du run d'origine), au lieu
  // d'heriter aveuglement de celle du run voisin. Sans cela, une date arabe
  // inseree pres de pointilles s'affichait a l'envers (annee en tete) et un
  // « SARLAU » insere pres d'un guillemet passait devant le nom de la societe.
  const AR_CHARS = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LATIN_CHARS = /[A-Za-z\u00C0-\u024F]/;
  const RTL_TAG_SRC = "<w:rtl(?:\\s+w:val=\"[^\"]*\")?\\s*\\/>";
  const textDir = t => AR_CHARS.test(t) ? "rtl" : LATIN_CHARS.test(t) ? "ltr" : null;
  const isRtlRpr = rpr => { const m = rpr.match(new RegExp(RTL_TAG_SRC)); return !!m && !/w:val="(?:0|false|off)"/.test(m[0]); };
  const rprWithDir = (rpr, text) => {
    const dir = textDir(text);
    if (!dir || isRtlRpr(rpr) === (dir === "rtl")) return rpr;
    let r = rpr.replace(new RegExp(RTL_TAG_SRC, "g"), "");
    if (dir === "rtl") {
      if (!r) return "<w:rPr><w:rtl/></w:rPr>";
      // Ordre impose par le schema Word : <w:rtl/> precede <w:cs/>, <w:em>, <w:lang>...
      const m = r.match(/<w:(?:cs|em|lang|eastAsianLayout|specVanish|oMath)\b/);
      r = m ? r.slice(0, m.index) + "<w:rtl/>" + r.slice(m.index) : r.replace("</w:rPr>", "<w:rtl/></w:rPr>");
    }
    return r === "<w:rPr></w:rPr>" ? "" : r;
  };

  const spliceRange = (paraXml, combined, start, end, ins, changeId, date) => {
    const RUN_RE = new RegExp(RUN_RE_SRC, "g");
    const runs = [...paraXml.matchAll(RUN_RE)];
    if (!runs.length) return paraXml;
    const texts = runs.map(m => {
      const t = m[0].match(/<w:t[^>]*>([^<]*)<\/w:t>/);
      return t ? decodeXml(t[1]) : "";
    });
    let cum = 0, sR = null, eR = null;
    for (let i = 0; i < texts.length; i++) {
      const runEnd = cum + texts[i].length;
      if (sR === null && runEnd > start) sR = i;
      if (sR !== null && runEnd >= end) { eR = i; break; }
      cum += texts[i].length;
    }
    if (sR === null) sR = texts.length - 1;
    if (eR === null) eR = sR;
    if (eR < sR) eR = sR;

    const rprOf = run => { const m = run[0].match(/<w:rPr>[\s\S]*?<\/w:rPr>/); return m ? m[0] : ""; };
    const rpr = rprOf(runs[sR]);          // mise en forme du debut de la plage
    const rprEnd = rprOf(runs[eR]);       // mise en forme de la fin (texte conserve apres)
    const spanStart = texts.slice(0, sR).join("").length;
    const spanEnd = texts.slice(0, eR + 1).join("").length;
    const rawDel = combined.slice(start, end);
    const pre = combined.slice(spanStart, start);
    const post = combined.slice(end, spanEnd);

    let out = "";
    if (pre) out += `<w:r>${rpr}<w:t xml:space="preserve">${escXml(pre)}</w:t></w:r>`;
    if (rawDel) out += `<w:del w:id="${changeId[0]++}" w:author="OCE Correction" w:date="${date}"><w:r>${rprWithDir(rpr, rawDel)}<w:delText xml:space="preserve">${escXml(rawDel)}</w:delText></w:r></w:del>`;
    // Un retour a la ligne dans le texte insere devient un saut de ligne Word (<w:br/>).
    if (ins) out += `<w:ins w:id="${changeId[0]++}" w:author="OCE Correction" w:date="${date}"><w:r>${rprWithDir(rpr, ins)}<w:t xml:space="preserve">${escXml(ins).split("\n").join('</w:t><w:br/><w:t xml:space="preserve">')}</w:t></w:r></w:ins>`;
    if (post) out += `<w:r>${rprEnd}<w:t xml:space="preserve">${escXml(post)}</w:t></w:r>`;

    const firstStart = runs[sR].index;
    const lastEnd = runs[eR].index + runs[eR][0].length;
    return paraXml.slice(0, firstStart) + out + paraXml.slice(lastEnd);
  };

  // Applique les corrections a un paragraphe :
  //  1. localise chaque correction (recherche tolerante aux espaces) contre le
  //     texte ORIGINAL du paragraphe et calcule ses marques minimales ;
  //  2. resout les chevauchements au niveau des PLAGES de correction : si deux
  //     corrections visent une zone qui se recoupe, on garde la plus large (pour
  //     eviter d'appliquer deux corrections contradictoires et de dupliquer le
  //     texte). Une correction ecartee mais redondante (ses marques sont deja
  //     couvertes par la correction gardee) est comptee comme appliquee ;
  //  3. applique les marques retenues de la fin vers le debut.
  const applyTrackChangesToPara = (paraXml, corrections, appliedFlags, changeId, date) => {
    const RUN_RE = new RegExp(RUN_RE_SRC, "g");
    const runs0 = [...paraXml.matchAll(RUN_RE)];
    if (!runs0.length) return paraXml;
    const texts0 = runs0.map(m => {
      const t = m[0].match(/<w:t[^>]*>([^<]*)<\/w:t>/);
      return t ? decodeXml(t[1]) : "";
    });
    const combined = texts0.join("");
    const { norm, map } = buildNormMap(combined);

    // 1. localiser chaque correction + calculer ses ilots (positions absolues)
    const located = [];
    for (let ci = 0; ci < corrections.length; ci++) {
      const { original, suggested } = corrections[ci];
      if (!original) continue;
      const no = normSpaces(original);
      if (!no.trim()) continue;
      const k = norm.indexOf(no);
      if (k === -1) continue;
      const ps = map[k], pe = map[k + no.length];
      if (ps == null || pe == null) continue;
      const rawO = combined.slice(ps, pe);
      // Garde : une correction qui, à cet endroit, créerait un mot répété (« il il sera
      // procédé », « de de ») n'est pas posée ici (l'extrait se retrouve ailleurs).
      const fen = (t, a, b) => t.slice(Math.max(0, a - 25), b + 25);
      const doublon = t => { const r = /(?:^|[^\p{L}])(\p{L}+)[\s\u00a0]+\1(?![\p{L}])/giu; const out = new Set(); let x; while ((x = r.exec(t))) out.add(x[1].toLowerCase()); return out; };
      const apresTxt = combined.slice(0, ps) + suggested + combined.slice(pe);
      const avantD = doublon(fen(combined, ps, pe)), apresD = doublon(fen(apresTxt, ps, ps + suggested.length));
      if ([...apresD].some(w => !avantD.has(w))) continue;
      // De même pour une double espace que la correction créerait (espace déjà présente après l'extrait).
      if (/[ \u00a0]{2}/.test(fen(apresTxt, ps, ps + suggested.length)) && !/[ \u00a0]{2}/.test(fen(combined, ps, pe))) continue;
      const isls = diffIslands(rawO, suggested).map(isl => {
        const a = ps + isl.start;
        return { a, b: a + isl.del.length, ins: isl.ins };
      });
      located.push({ ci, ps, pe, isls });
    }
    // Espaces multiples : suites de 2+ espaces ASCII a reduire a une seule.
    // Invisibles a l'analyse (le texte est normalise avant l'envoi au serveur),
    // on les traite donc ici, directement sur le document brut. On ne touche pas
    // aux espaces insecables (\u00a0), typographiquement corrects en francais.
    const wsRuns = [];
    { const wre = relu ? /[ \u00a0]{2,}/g : / {2,}/g; let wm; while ((wm = wre.exec(combined)) !== null) wsRuns.push({ a: wm.index + 1, b: wm.index + wm[0].length, ins: "", n: wm[0].length, debut: wm.index }); }
    // Rapports : les suites d'espaces de mise en page (en bord de paragraphe, ou de trois
    // espaces et plus) ne sont pas des fautes ; seule une double espace entre deux mots l'est.
    // Rapports et fiches : les suites d'espaces de mise en page (en début ou en fin de ligne,
    // ou de trois espaces et plus, par exemple pour pousser « Rapporteur : » à droite) restent.
    // Une espace suivie d'une espace insécable (« : \u00a00,9 ») se voit aussi comme une double espace.
    if (relu && !langueRelue) wsRuns.length = 0;
    if (relu) {
      const t0 = combined.search(/\S/), t1 = combined.length - (combined.match(/\s*$/) || [""])[0].length;
      for (let k = wsRuns.length - 1; k >= 0; k--) { const w = wsRuns[k]; if (w.n !== 2 || t0 < 0 || w.debut < t0 || w.debut + w.n > t1) wsRuns.splice(k, 1); }
    }
    if (!located.length && !wsRuns.length) return paraXml;

    // 2. resoudre les chevauchements de plages : par debut croissant, puis plage
    //    la plus large d'abord ; on garde les plages disjointes.
    located.sort((x, y) => (x.ps - y.ps) || ((y.pe - y.ps) - (x.pe - x.ps)));
    const kept = [];
    // Deux corrections dont les extraits se chevauchent mais dont les changements ne se
    // touchent pas (« le seuil réglementaire de lien fixé » / « fixé à 400 millions de
    // dirhams). ») sont posées toutes les deux ; sinon la plus large l'emporte.
    const memeIlot = (x, y) => x.a === y.a && x.b === y.b && x.ins === y.ins;
    const conflit = (x, y) => !memeIlot(x, y) && (x.a < y.b && y.a < x.b || x.a === y.a || (x.a === x.b && x.a > y.a && x.a < y.b) || (y.a === y.b && y.a > x.a && y.a < x.b));
    for (const c of located) {
      const overlaps = kept.some(k => c.ps < k.pe && c.pe > k.ps);
      const compatible = overlaps && c.isls.length && c.isls.some(it => !kept.some(k => k.isls.some(ki => memeIlot(it, ki)))) && !c.isls.some(it => kept.some(k => k.isls.some(ki => conflit(it, ki))));
      if (!overlaps || compatible) { kept.push(c); if (appliedFlags) appliedFlags[c.ci] = true; }
      else c.overlapped = true;
    }

    // 3. liste des ilots a appliquer (corrections gardees), dedupliques
    const applyIslands = []; const seen = new Set();
    for (const c of kept) {
      for (const it of c.isls) {
        const key = it.a + "|" + it.b + "|" + it.ins;
        if (seen.has(key)) continue;
        seen.add(key); applyIslands.push(it);
      }
    }
    // corrections ecartees mais COUVERTES -> comptees appliquees ; sinon orange.
    // "couverte" = soit ses marques sont deja posees a l'identique (redondance
    // d'ilots), soit sa zone est entierement incluse dans celle d'une correction
    // gardee : cette derniere reecrit toute la zone, donc appliquer la petite
    // serait redondant ou en conflit. On evite ainsi une fausse alerte orange
    // (ex: petit correctif de guillemet avale par une reecriture de phrase).
    for (const c of located) {
      if (!c.overlapped) continue;
      const islandRedundant = c.isls.length > 0 && c.isls.every(it => seen.has(it.a + "|" + it.b + "|" + it.ins));
      const spanCovered = kept.some(k => k.ps <= c.ps && k.pe >= c.pe);
      if ((islandRedundant || spanCovered) && appliedFlags) appliedFlags[c.ci] = true;
    }

    // 3b. espaces multiples : on ajoute les reductions qui ne chevauchent pas
    //     une correction deja retenue (celle-ci reecrit deja sa zone).
    for (const w of wsRuns) {
      if (kept.some(k => w.a < k.pe && w.b > k.ps)) continue;
      const key = w.a + "|" + w.b + "|" + w.ins;
      if (seen.has(key)) continue;
      seen.add(key); applyIslands.push(w);
    }

    // 4. appliquer de la fin vers le debut pour garder les positions valides
    let result = paraXml;
    applyIslands.sort((x, y) => y.a - x.a);
    for (const it of applyIslands) {
      result = spliceRange(result, combined, it.a, it.b, it.ins, changeId, date);
    }
    return result;
  };

  // Prépare le Word : corrections retenues en suivi des modifications, observations et points
  // à vérifier en commentaires. Renvoie { blob, nom }.
  const preparerWord = async () => {
    const accepted = corrections.filter((_, i) => statuses[i] !== "rejected");
    const obsGardees = observations.filter((_, i) => obsStatus[i] !== "rejected");
    const pointsGardes = warnings.filter((w, i) => !ecranSeulement(w) && warnStatus[i] !== "rejected");

    try {
      setNotApplied([]); setControleFinal(null);
      const zip = await JSZip.loadAsync(fileBytes);
      const docOrigine = await zip.file("word/document.xml").async("string");
      // Fiches : l'essentiel est surligné en jaune sur le document d'origine, avant les corrections
      // suivies (le moteur garde la mise en forme). Le texte n'est pas modifié.
      const marquage = cfg.fiche && surlignages.length ? surligner(docOrigine, surlignages.map(x => x.extrait)) : null;
      const docXml = marquage ? marquage.xml : docOrigine;
      const date = new Date().toISOString().split(".")[0] + "Z";
      const changeId = [100];

      // Process paragraph by paragraph
      const correctionsList = accepted.map(c => ({ original: c.original, suggested: c.suggested }));
      const appliedFlags = new Array(correctionsList.length).fill(false);
      // Rapports : les lignes du sommaire (styles « TM n » / « TOC n ») ne sont pas retouchées :
      // le sommaire se régénère depuis les titres corrigés.
      const ligneSommaire = para => cfg.rapport && /<w:pStyle w:val="(?:TM|TOC|toc) ?\d"/.test(para);
      const result = docXml.replace(/(<w:p\b[\s\S]*?<\/w:p>)/g, (para) =>
        ligneSommaire(para) ? para : applyTrackChangesToPara(para, correctionsList, appliedFlags, changeId, date)
      );

      zip.file("word/document.xml", result);

      // Rapports : les corrections de langue s'appliquent aussi aux notes de bas de page.
      let notesXml = zip.file("word/footnotes.xml") ? await zip.file("word/footnotes.xml").async("string") : null;
      const notesAvant = notesXml;
      if (relu && notesXml) {
        notesXml = notesXml.replace(/(<w:p\b[\s\S]*?<\/w:p>)/g, para => applyTrackChangesToPara(para, correctionsList, appliedFlags, changeId, date));
        zip.file("word/footnotes.xml", notesXml);
      }

      // Observations de cohérence : commentaires Word ancrés sur le paragraphe cité.
      let docFinal = result, commentsFinal = null, nonLocalises = 0;
      if (obsGardees.length || pointsGardes.length) {
        const lire = async n => (zip.file(n) ? await zip.file(n).async("string") : null);
        const out = addComments({
          documentXml: result,
          commentsXml: await lire("word/comments.xml"),
          relsXml: await lire("word/_rels/document.xml.rels"),
          contentTypesXml: await lire("[Content_Types].xml"),
          footnotesXml: notesXml,
          date,
          comments: obsGardees.map(o => ({
            extrait: o.extrait,
            // Fiches : le commentaire se lit comme une remarque manuscrite, sans étiquette de relecture.
            texte: cfg.fiche ? o.observation
              : `[${o.gravite === "importante" ? "Important" : "À vérifier"} · ${CAT_OBS[o.categorie] || "Observation"}] ${o.observation}` + (o.extrait_lie ? `\nPassage lié : « ${o.extrait_lie} »` : ""),
          })).concat(pointsEnCommentaires(pointsGardes, fileContent)),
        });
        zip.file("word/document.xml", out.documentXml);
        zip.file("word/comments.xml", out.commentsXml);
        docFinal = out.documentXml; commentsFinal = out.commentsXml; nonLocalises = out.nonLocalises;
        zip.file("word/_rels/document.xml.rels", out.relsXml);
        zip.file("[Content_Types].xml", out.contentTypesXml);
      }
      // Rapports : contrôle du fichier relu contre l'original (texte intact, noms remis, aucun code restant).
      if (relu) setControleFinal((v => (marquage ? { ...v, controles: v.controles.concat([{ ok: !marquage.nonTrouves.length,
        libelle: `${marquage.poses} passage${marquage.poses > 1 ? "s" : ""} surligné${marquage.poses > 1 ? "s" : ""} en jaune sur ${surlignages.length}`,
        detail: marquage.nonTrouves.length ? `Non retrouvé${marquage.nonTrouves.length > 1 ? "s" : ""} : « ${marquage.nonTrouves.slice(0, 3).join(" », « ")} »` : "" }]) } : v))(verifierFichierFinal({
        docAvant: docOrigine, docApres: docFinal, notesAvant, notesApres: notesXml, commentsApres: commentsFinal, table: tableAnalyse,
        corrections: { retenues: accepted.length, appliquees: appliedFlags.filter(Boolean).length },
        commentaires: obsGardees.length + pointsGardes.length ? { total: obsGardees.length + pointsGardes.length, nonLocalises } : null, fiche: !!cfg.fiche,
      })));
      const blob = await zip.generateAsync({
        type: "blob",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      });
      // Filet de securite : signaler les corrections qui n'ont pas pu etre placees
      const manques = accepted.filter((_, i) => !appliedFlags[i]);
      setNotApplied(manques);
      return { blob, nom: fileName.replace(/\.docx$/i, "") + (relu ? "_relu.docx" : "_corrections.docx") };
    } catch(e) {
      throw new Error(`Le Word de « ${fileName} » n'a pas pu être préparé (${e.message}). Ouvrez le fichier d'origine dans Word, enregistrez-le de nouveau, puis redéposez-le.`);
    }
  };
  useEffect(() => { commande.current = preparerWord; });

  const reglages = (
    <div className="reglages">
      {!relu && <>
        <Option on={opts.forme} onChange={v => setOpts(o => ({...o, forme: v}))} titre="Corrections de forme" aide="Orthographe, syntaxe, typographie"/>
        <Option on={opts.fond} onChange={v => setOpts(o => ({...o, fond: v}))} titre="Corrections de fond" aide="Qualification juridique, structure"/>
        <Option on={opts.terminologie} onChange={v => setOpts(o => ({...o, terminologie: v}))} titre="Terminologie consacrée" aide="Termes de la loi n° 104-12"/>
      </>}
      {relu && <>
        <Option on={optsR.langue} onChange={v => setOptsR(o => ({...o, langue: v}))} titre="Langue" aide="Orthographe, grammaire, syntaxe, ponctuation, en suivi des modifications"/>
        <Option on={optsR.coherence} onChange={v => setOptsR(o => ({...o, coherence: v}))} titre="Cohérence" aide={cfg.fiche ? "Chiffres et calculs, contradictions, omissions, modèle de fiche, en commentaires Word" : "Contradictions de faits, erreurs de chiffres, renvois, omissions importantes, en commentaires Word"}/>
        {cfg.fiche && <Option on={optsR.surlignage} onChange={v => setOptsR(o => ({...o, surlignage: v}))} titre="Surlignage de l'essentiel" aide="Procédure accélérée, closing ; acquéreur et cible : identité, droit applicable, groupe, activités, filiales, chiffres d'affaires"/>}
      </>}
      {cfg.letters && <>
        <Option on={verifierEnLigne} onChange={setVerifierEnLigne} titre="Vérifier en ligne les dénominations" aide="Ministères, directions et organismes, qualité des destinataires : 10 recherches au plus, sources citées"/>
        <div className="champ">
          <label htmlFor={`envoi-${doc.id}`}>Date d'envoi prévue</label>
          <input id={`envoi-${doc.id}`} type="date" value={envoi} onChange={e => setEnvoi(e.target.value)}/>
          <small style={envoi && ([0,6].includes(weekday(envoi)) || holidayOn(envoi)) ? {color:C.amber} : undefined}>
            {formatLongFR(envoi)}{envoi && [0,6].includes(weekday(envoi)) ? " · week-end" : ""}{envoi && holidayOn(envoi) ? ` · jour férié (${holidayOn(envoi).nom})` : ""}
          </small>
          <small>Contrôlés à partir de cette date : convocation au moins {DELAI_AUDITION_LEGAL} jours avant l'audition (décret n° 2.14.652, art. 18), réponse au moins {DELAI_REPONSE_MIN} jours après l'envoi, jamais un week-end ni un jour férié, références antérieures à l'envoi.</small>
        </div>
        {docType === "lettre_ar" && (
          <div className="champ">
            <label htmlFor={`dest-${doc.id}`}>Destinataire (formules de politesse)</label>
            <select id={`dest-${doc.id}`} value={destinataire} onChange={e => setDestinataire(e.target.value)}>
              <option value="auto">Détection automatique</option>
              <option value="public">Ministre ou dirigeant d'établissement public</option>
              <option value="autre">Autre (société, association, avocat…)</option>
            </select>
            <small>Public : « الفاضل المحترم », « أحيط سيادتكم علما », « أطلب منكم التفضل مشكورين ». Autre : « أحيطكم علما », « أطلب من سيادتكم ».</small>
          </div>
        )}
      </>}
      {reglagesDossier}
    </div>
  );

  // Rapport confidentiel : la liste des noms remplacés se vérifie avant tout envoi.
  const verificationNoms = cfg.rapport && (
    <section className="noms" aria-label="Noms remplacés avant l'envoi">
      <h3><Icon n="cadenas" size={17}/> Vérifiez les noms remplacés avant l'envoi</h3>
      <p>Les noms des sociétés et des personnes, les adresses et les numéros d'immatriculation sont remplacés par des codes dans votre navigateur, puis remis en clair dans le résultat : le modèle ne reçoit jamais le rapport réel. Les chiffres, les dates et les marques non cochées restent lisibles.</p>
      <Option on={pseudoOn} onChange={v => { setPseudoOn(v); setNomsVerifies(false); }} titre="Remplacer les noms des sociétés et des personnes" aide="Le modèle ne voit que des codes : [SOC_1], [PERS_2], [ADR_3]…"/>
        {pseudoOn && (<>
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:6,marginBottom:12}}>
            {[["SOC","sociétés"],["PERS","personnes"],["ADR","adresses"],["ID","numéros"]].map(([t,l]) => (
              <div key={t} style={{background:C.cream,borderRadius:6,padding:"8px 10px"}}>
                <div style={{fontSize: 20,fontWeight:600,color:C.navy,lineHeight:1.2}}>{noms.filter(e => e.type === t && e.coche).length}</div>
                <div style={{fontSize:12.5,color:C.text2}}>{l}</div>
              </div>
            ))}
          </div>
          {[["SOC","Sociétés et groupes","Le nom distinctif est remplacé ; « SA », « Groupe », « Maroc »… restent lisibles."],["PERS","Personnes","Prénoms et noms."],["ADR","Adresses","Numéro, voie, code postal, quartier et ville."],["ID","Numéros d'immatriculation","Registre du commerce, ICE, identifiant fiscal…"],["NOM","Autres noms propres repérés","Marques, lieux, concurrents cités dans les tableaux… Cochez ceux qui sont des sociétés ou des personnes."]].map(([type,titre,aide]) => {
            const liste = noms.filter(e => e.type === type);
            if (!liste.length) return null;
            const coches = liste.filter(e => e.coche).length;
            return (
              <div key={type} style={{marginBottom:8}}>
                <div style={{display:"flex",alignItems:"baseline",gap:8,marginBottom:3}}>
                  <span style={{fontSize:12.5,fontWeight:500,color:C.text2}}>{titre} · {coches} sur {liste.length}</span>
                  <button type="button" className="lien" onClick={() => setNoms(ns => ns.map(e => e.type === type ? { ...e, coche: coches < liste.length } : e))}>{coches < liste.length ? "tout cocher" : "tout décocher"}</button>
                </div>
                <div style={{fontSize:12.5,color:C.text3,marginBottom:4}}>{aide}</div>
                <div style={{display:"flex",flexWrap:"wrap",gap:4,maxHeight:type === "NOM" ? 120 : 160,overflowY:"auto"}}>
                  {liste.map(e => (
                    <span key={e.cle} role="checkbox" aria-checked={e.coche} tabIndex={0} title={e.formes.map(f => `${f.forme} (${f.n})`).join(" · ")} onClick={() => setNoms(ns => ns.map(x => x.cle === e.cle ? { ...x, coche: !x.coche } : x))}
                      onKeyDown={ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setNoms(ns => ns.map(x => x.cle === e.cle ? { ...x, coche: !x.coche } : x)); } }}
                      style={{fontSize: 12.5,padding:"3px 10px",borderRadius:999,cursor:"pointer",border:`1px solid ${e.coche?"transparent":C.border}`,background:e.coche?C.blueLight:"#fff",color:e.coche?C.navy:C.text3,textDecoration:e.coche?"none":"line-through"}}>
                      {e.libelle} <span style={{opacity:.6}}>{e.n}</span>
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
          <label htmlFor={`ajouts-${doc.id}`} style={{display:"block",fontSize:13,fontWeight:500,color:C.text2,margin:"6px 0 3px"}}>Ajouter un nom oublié (un par ligne)</label>
          <textarea id={`ajouts-${doc.id}`} value={ajoutsNoms} onChange={e => setAjoutsNoms(e.target.value)} rows={2} placeholder={"Ex. : Sothema\nnuméro de registre du commerce"} style={{width:"100%",padding:"6px 8px",border:`1px solid ${C.border2}`,borderRadius:6,fontFamily:"inherit",fontSize:12.5,color:C.text,boxSizing:"border-box",resize:"vertical"}}/>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:4}}>
            <span style={{fontSize:12.5,color:tablePseudo && tablePseudo.collision ? C.red : C.text3}}>{tablePseudo ? (tablePseudo.collision ? "Le rapport contient déjà des codes entre crochets : remplacement impossible." : `${tablePseudo.nombre} élément(s) remplacé(s)`) : ""}</span>
            <button type="button" className="lien" onClick={() => setApercu(v => !v)}>{apercu ? "Masquer le texte envoyé" : "Voir le texte envoyé"}</button>
          </div>
          {apercu && tablePseudo && (
            <pre style={{marginTop:6,maxHeight:220,overflowY:"auto",whiteSpace:"pre-wrap",fontFamily:"inherit",fontSize:12.5,lineHeight:1.5,color:C.text2,background:C.cream2,border:`1px solid ${C.border}`,borderRadius:6,padding:"8px 10px"}}>{pseudonymiser(texteRapport.slice(0, 6000), tablePseudo)}{texteRapport.length > 6000 ? "\n…" : ""}</pre>
          )}
        </>)}
      <Option on={nomsVerifies} onChange={setNomsVerifies} titre={pseudoOn ? "J'ai vérifié la liste, ce rapport peut être envoyé" : "Envoyer ce rapport avec les vrais noms"} aide="Le rapport n'est pas envoyé tant que cette case n'est pas cochée."/>
    </section>
  );

  return (
    <div>
      {phase === "idle" && modifiable && <>
        {verificationNoms}
        <details className="plus"><summary>Réglages de ce document</summary>{reglages}</details>
      </>}
      <div hidden={!ouvert} className="resultats">
          {phase==="results" && (
            <div style={{display:"flex",flexDirection:"column",gap:16}}>
              <Card>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:14}}>
                  <h2 style={H2}>Résumé de l'analyse</h2>
                </div>
                <div style={{display:"grid",gridTemplateColumns:`repeat(auto-fit,minmax(130px,1fr))`,gap:12,marginBottom:14}}>
                  {(relu
                    ? [[cfg.fiche ? "corrections de langue et de forme" : "corrections de langue",corrections.length,C.navy],["observations importantes",observations.filter(o=>o.gravite==="importante").length,C.red],["points à vérifier",observations.filter(o=>o.gravite!=="importante").length,C.amber]]
                    : [["forme",corrections.filter(c=>c.type==="forme").length,C.navy],["fond",corrections.filter(c=>c.type==="fond").length,C.amber],["terminologie",corrections.filter(c=>c.type==="terminologie"||c.type==="bilingue").length,C.green]].concat(score != null ? [["note du document",score+"/10",C.navy]] : [])).map(([label,val,color]) => (
                    <div key={label}>
                      <div style={{fontSize: 28,fontWeight:600,color,lineHeight:1.15}}>{val}</div>
                      <div style={{fontSize: 13,color:C.text2,marginTop:2}}>{label}</div>
                    </div>
                  ))}
                </div>
                <div style={{fontSize: 13.5,color:C.text2,lineHeight:1.6,padding:"10px 12px",background:C.cream,borderRadius:6}}>{synthese}</div>
                {grille && (grille.societes.length > 0 || grille.sens.length > 0) && (
                  <details style={{marginTop:8,fontSize:12.5,color:C.text2}}>
                    <summary style={{cursor:"pointer",color:C.navy2,fontWeight:500}}>Grille de relecture ({grille.societes.length} société(s), {grille.sens.length} fait(s) vérifié(s))</summary>
                    <div style={{marginTop:6,lineHeight:1.6}}>
                      {grille.societes.map((g, i) => {
                        const pb = [g.forme_juridique === "manquante" && "forme juridique", ["a_corriger","absent"].includes(g.droit_applicable) && "droit applicable", ["a_corriger","absente"].includes(g.immatriculation) && "immatriculation", g.denomination_constante === false && "dénomination variable"].filter(Boolean);
                        return <div key={"s"+i} dir="auto">{pb.length ? "⚠" : "✓"} {g.societe}{pb.length ? " : " + pb.join(", ") : ""}</div>;
                      })}
                      {grille.sens.filter(f => f.verdict === "incoherent").map((f, i) => <div key={"f"+i} dir="auto" style={{color:C.amber}}>⚠ {f.fait}</div>)}
                      {grille.sens.length > 0 && !grille.sens.some(f => f.verdict === "incoherent") && <div>✓ Aucun contresens relevé dans les faits du communiqué.</div>}
                    </div>
                  </details>
                )}
              </Card>

              {docType === "lettre_ar" && destinataire === "auto" && <p style={{margin:0,fontSize:14,color:C.text2}}>{categorie ? `Destinataire reconnu : ${categorie === "public" ? "ministre ou dirigeant d'établissement public" : "autre destinataire"}.` : "Destinataire non reconnu : corrigez de nouveau en le choisissant dans les réglages pour appliquer les formules de politesse."}</p>}

              {verifications.length > 0 && (
              <Card>
                <h2 style={{...H2,marginBottom:10}}>Dénominations vérifiées en ligne ({verifications.length})</h2>
                {verifications.map((v,i) => (
                  <div key={i} style={{fontSize:12.5,color:C.text,lineHeight:1.5,padding:"7px 10px",border:`1px solid ${C.border}`,borderRadius:6,marginBottom:5,unicodeBidi:"plaintext"}}>
                    <span style={{fontWeight:600,color:v.statut==="confirme"?C.green:v.statut==="a_corriger"?C.amber:C.text3}}>{v.statut==="confirme"?"Confirmé":v.statut==="a_corriger"?"À corriger":"Non vérifié"}</span>
                    {" · "}{v.entite}{v.explication ? ` : ${v.explication}` : ""}
                    {v.source_url && <> · <a href={v.source_url} target="_blank" rel="noopener noreferrer" style={{color:C.navy2}}>{v.source_titre || "source"}</a></>}
                  </div>
                ))}
              </Card>
              )}

              {warnings.length > 0 && (
              <Card>
                <h2 style={{...H2,marginBottom:4,display:"flex",alignItems:"center",gap:8}}><Icon n="alerte" size={18} style={{color:C.amber}}/>Points à vérifier ({warnings.length})</h2>
                {warnings.some(w => !ecranSeulement(w)) && <p style={{fontSize:13,color:C.text2,margin:"0 0 12px"}}>Chaque point gardé devient un commentaire dans la marge du Word. Le texte n'est pas modifié.</p>}
                {warnings.map((w,i) => {
                  const ecarte = warnStatus[i] === "rejected";
                  return (
                    <div key={i} className="point" style={{opacity:ecarte ? .55 : 1}}>
                      <div dir="auto" style={{flex:"1 1 260px"}}>{w.message}</div>
                      {ecranSeulement(w) ? <small>Affiché ici seulement</small>
                        : <button type="button" className="lien" aria-pressed={ecarte} onClick={() => setWarnStatus(p => ({...p,[i]:ecarte ? "accepted" : "rejected"}))}>{ecarte ? "Remettre dans le Word" : "Écarter"}</button>}
                    </div>
                  );
                })}
              </Card>
              )}

              {cfg.fiche && surlignages.length > 0 && (
                <Card>
                  <h2 style={{...H2,marginBottom:4}}>Essentiel surligné ({surlignages.length})</h2>
                  <p style={{fontSize: 13,color:C.text3,margin:"0 0 12px"}}>Ces passages sont surlignés en jaune dans la fiche relue, pour aller à l'essentiel.</p>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:16}}>
                    {[["operation","Opération",ELEMENTS_OPERATION],["acquereur","Acquéreur",ELEMENTS_FICHE],["cible","Cible",ELEMENTS_FICHE]].map(([partie, titre, liste]) => {
                      const elements = liste.filter(([e]) => surlignages.some(x => x.partie === partie && x.element === e));
                      // Procédure normale : pas de demande à surligner, ce n'est pas un manque.
                      const absents = liste.filter(([e]) => e !== "procedure" && !surlignages.some(x => x.partie === partie && x.element === e));
                      return (
                        <div key={partie}>
                          <div style={{fontSize: 13,fontWeight:600,color:C.navy,marginBottom:6}}>{titre}</div>
                          {elements.map(([e, libelle]) => (
                            <div key={e} style={{marginBottom:7}}>
                              <div style={{fontSize:12.5,fontWeight:600,letterSpacing:".04em",textTransform:"uppercase",color:C.text3}}>{libelle}</div>
                              {surlignages.filter(x => x.partie === partie && x.element === e).map((x, i) => (
                                <div key={i} style={{fontSize: 13.5,color:C.text,lineHeight:1.5,marginTop:2}}><mark style={{background:"#FFF176",color:"inherit",padding:"0 2px",borderRadius:2}}>{x.extrait}</mark></div>
                              ))}
                            </div>
                          ))}
                          {absents.length > 0 && <div style={{fontSize: 12.5,color:C.text3,marginTop:6}}>Non repéré dans la fiche : {absents.map(([, l]) => (l.startsWith("CA") ? l : l.charAt(0).toLowerCase() + l.slice(1))).join(", ")}.</div>}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              {relu && observations.length > 0 && (
              <Card>
                <h2 style={{...H2,marginBottom:4}}>Observations de cohérence ({observations.length})</h2>
                <p style={{fontSize: 13,color:C.text3,margin:"0 0 12px"}}>Chaque observation gardée devient un commentaire dans la marge du fichier Word, sur le paragraphe cité. Le texte n'est pas modifié.</p>
                {observations.map((o,i) => {
                  const ecartee = obsStatus[i] === "rejected";
                  const imp = o.gravite === "importante";
                  return (
                    <article key={i} style={{padding:"12px 14px",border:`1px solid ${imp?C.redLine:C.amberLine}`,borderRadius:6,marginBottom:10,background:imp?C.redLight:C.amberLight,opacity:ecartee?.45:1,transition:"opacity .2s"}}>
                      <div style={{fontSize:12.5,fontWeight:600,letterSpacing:".04em",textTransform:"uppercase",color:imp?C.red:C.amber}}>
                        {imp?"Important":"À vérifier"} · {CAT_OBS[o.categorie] || "Observation"}{o.source === "regle" ? " · contrôle automatique" : ""}{!o.localise ? " · passage non localisé" : ""}
                      </div>
                      <p style={{fontSize: 14,color:C.text,lineHeight:1.55,margin:"5px 0 6px"}}>{o.observation}</p>
                      <div dir="auto" style={{fontSize: 13,color:C.text2,fontStyle:"italic",unicodeBidi:"plaintext"}}>« {o.extrait} »</div>
                      {o.extrait_lie && <div dir="auto" style={{fontSize: 13,color:C.text2,marginTop:3,fontStyle:"italic",unicodeBidi:"plaintext"}}>Passage lié : « {o.extrait_lie} »</div>}
                      <div style={{display:"flex",gap:8,marginTop:10}}>
                        <button type="button" aria-pressed={!ecartee} onClick={() => setObsStatus(p => ({...p,[i]:"accepted"}))} style={btnChoix(!ecartee)}>Garder</button>
                        <button type="button" aria-pressed={ecartee} onClick={() => setObsStatus(p => ({...p,[i]:"rejected"}))} style={btnChoix(ecartee)}>Écarter</button>
                      </div>
                    </article>
                  );
                })}
              </Card>
              )}

              {(!relu || corrections.length > 0) && (
              <Card>
                <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:10}}>
                  <h2 style={H2}>{cfg.fiche ? "Corrections de langue et de forme" : relu ? "Corrections de langue" : "Corrections proposées"} ({corrections.length})</h2>
                  <div style={{display:"flex",gap:8}}>
                    <button type="button" onClick={acceptAll} style={btnSecondaire}>Tout accepter</button>
                    <button type="button" onClick={rejectAll} style={btnSecondaire}>Tout rejeter</button>
                  </div>
                </div>
                {corrections.map((c,i) => {
                  const rejetee = statuses[i] === "rejected";
                  return (
                    <div key={i} style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:"8px 16px",padding:"11px 0",borderTop:`1px solid ${C.line}`,opacity:rejetee?.45:1,transition:"opacity .2s"}}>
                      <div style={{minWidth:0,flex:"1 1 320px"}}>
                        <div style={{display:"flex",flexWrap:"wrap",alignItems:"baseline",gap:"2px 7px"}}>
                          <span style={{fontSize: 14,color:C.red,textDecoration:"line-through",wordBreak:"break-word"}}>{c.original}</span>
                          <span aria-hidden="true" style={{color:C.text3}}>→</span>
                          <span style={{fontSize: 14,color:C.green,fontWeight:500,whiteSpace:"pre-line",wordBreak:"break-word"}}>{c.suggested}</span>
                        </div>
                        <div style={{fontSize: 12.5,color:C.text2,marginTop:3,lineHeight:1.5,display:"flex",flexWrap:"wrap",alignItems:"center",gap:6}}>
                          {!relu && c.type && <Badge t={c.type.toUpperCase()} small/>}
                          {c.code && <span style={{color:C.text3,fontFamily:"monospace"}}>{c.code}</span>}
                          <span>{c.reason}</span>
                        </div>
                      </div>
                      <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
                        <button type="button" className="lien" style={{marginRight:6}} onClick={() => onChangerConsigne(c, docType)}>{consignes.some(x => x.code === c.code) ? "Changer la consigne" : "Créer une consigne"}</button>
                        <button type="button" aria-label="Accepter" title="Accepter" aria-pressed={!rejetee} onClick={() => setStatus(i,"accepted")} style={btnIcone(!rejetee,"ok")}><Icon n="ok"/></button>
                        <button type="button" aria-label="Rejeter" title="Rejeter" aria-pressed={rejetee} onClick={() => setStatus(i,"rejected")} style={btnIcone(rejetee,"non")}><Icon n="non"/></button>
                      </div>
                    </div>
                  );
                })}
              </Card>
              )}

              {relu && controleFinal && (
                <Card style={{border:`1px solid ${controleFinal.ok ? C.greenLine : C.redLine}`}}>
                  <div style={{fontSize: 15,fontWeight:600,color:controleFinal.ok ? C.green : C.red,marginBottom:8,display:"flex",alignItems:"center",gap:8}}><Icon n={controleFinal.ok ? "ok" : "alerte"} size={18}/>{controleFinal.ok ? "Fichier relu vérifié" : "Fichier relu : points à vérifier"}</div>
                  {controleFinal.controles.map((c, i) => (
                    <div key={i} style={{fontSize: 13.5,color:"#2E3646",lineHeight:1.5,marginBottom:4,display:"flex",gap:8}}>
                      <Icon n={c.ok ? "ok" : "non"} size={15} style={{color:c.ok ? C.green : C.red,marginTop:3}}/>
                      <div>{c.libelle}{c.detail && <div style={{fontSize: 12.5,color:C.text3,marginTop:2}}>{c.detail}</div>}</div>
                    </div>
                  ))}
                </Card>
              )}

              {notApplied.length > 0 && (
                <Card style={{border:`1px solid ${C.amberLine}`,background:C.amberLight}}>
                  <div style={{fontSize: 15,fontWeight:600,color:C.amber,marginBottom:6,display:"flex",alignItems:"center",gap:8}}><Icon n="alerte" size={18}/>{notApplied.length} correction(s) non appliquée(s) au fichier Word</div>
                  <div style={{fontSize:12.5,color:C.text2,marginBottom:8,lineHeight:1.5}}>Ces corrections n'ont pas pu être localisées exactement dans le document et doivent être faites à la main. Toutes les autres ont bien été appliquées dans le fichier téléchargé.</div>
                  {notApplied.map((c,i) => (
                    <div key={i} style={{fontSize:12.5,padding:"6px 9px",background:"#fff",border:`1px solid ${C.border}`,borderRadius:6,marginBottom:5}}>
                      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:3}}>
                        {c.code && <span style={{fontFamily:"monospace",color:C.text3,fontSize:12.5}}>{c.code}</span>}
                        {c.reason && <span style={{color:C.text3,fontSize:12.5}}>{c.reason}</span>}
                      </div>
                      <span style={{color:C.red,textDecoration:"line-through"}}>{c.original}</span>
                      <span style={{color:C.text3,margin:"0 5px"}}>→</span>
                      <span style={{color:C.green,fontWeight:500,whiteSpace:"pre-line"}}>{c.suggested}</span>
                    </div>
                  ))}
                </Card>
              )}
            </div>
          )}
      </div>
    </div>
  );
}
