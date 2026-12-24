// Dossiers et documents de la session. L'état vit au niveau de l'application : changer de
// rubrique n'interrompt aucune analyse et ne perd aucun résultat.
import { useState, useRef, useEffect } from "react";
import JSZip from "jszip";
import { nextThursday, computeDeadline } from "../lib/dates.js";
import { lireWord } from "./lectureWord.js";
import { reconnaitre, regrouper, nomsPropres, proximite, SEUIL } from "./reconnaissance.js";
import { nomSur, nomUnique } from "./archive.js";
import { telechargerFichier } from "./ui.jsx";
import { pluriel } from "./messages.js";

const EN_PARALLELE = 4; // traitements envoyés en même temps ; les suivants attendent leur tour
const TITRE = document.title;
let compteur = 0;
const nouvelId = p => `${p}${++compteur}`;

export const cleCmp = d => "cmp-" + d.id;
export const docDe = (docs, dossier, type) => docs.find(x => x.dossier === dossier.id && x.type === type);
// pret, attente, cours, erreur ou fini. « suivi » : un document, ou la comparaison d'un dossier.
export function etatDe(suivi, statut = {}) {
  if (!suivi) return "pret";
  if (suivi.attente) return "attente";
  if (!suivi.runId) return "pret";
  if (statut.termine !== suivi.runId) return "cours";
  return statut.error ? "erreur" : "fini";
}

export function useDossiers({ consignesPretes, onEnvoi }) {
  const [dossiers, setDossiers] = useState([]); // { id, titre, dateOn, pubDate, deadline, manuel, comparer, cmp: {runId, attente, debut} | null }
  const [docs, setDocs] = useState([]);         // { id, serie, dossier, nom, type, langue, lecture, runId, attente, debut, telecharge }
  const [statuts, setStatuts] = useState({});
  const [refus, setRefus] = useState([]);
  const [lecture, setLecture] = useState(0);
  const [preparation, setPreparation] = useState(false);
  const [erreur, setErreur] = useState("");
  const commandes = useRef({});
  const commande = cle => (commandes.current[cle] = commandes.current[cle] || { current: null });
  const courant = useRef({}); courant.current = { dossiers, docs };

  const majDoc = (id, x) => setDocs(p => p.map(d => (d.id === id ? { ...d, ...x } : d)));
  const majDossier = (id, x) => setDossiers(p => p.map(d => (d.id === id ? { ...d, ...x } : d)));
  const majStatut = (cle, s) => setStatuts(p => ({ ...p, [cle]: s }));
  const etatDoc = d => etatDe(d, statuts[d.id]);
  const etatCmp = d => (d.cmp ? etatDe(d.cmp, statuts[cleCmp(d)]) : "pret");
  const vider = (liste, ds) => ds.filter(d => liste.some(x => x.dossier === d.id));

  const titreLibre = (titre, existants) => nomUnique(titre, new Set(existants.map(d => d.titre.toLowerCase())));
  const nouveauDossier = (titre, existants) => ({ id: nouvelId("g"), titre: titreLibre(titre, existants), dateOn: true, pubDate: nextThursday(), deadline: computeDeadline(nextThursday()), manuel: false, comparer: true, cmp: null });

  const deposer = async fichiers => {
    const liste = [...(fichiers || [])];
    if (!liste.length) return;
    setErreur(""); setLecture(n => n + liste.length);
    const lus = [], refuses = [];
    for (const f of liste) {
      try {
        const l = await lireWord(f);
        lus.push({ id: nouvelId("d"), nom: f.name, texte: l.texte, lecture: l, ...reconnaitre(l.texte, f.name) });
      } catch (e) { refuses.push({ nom: f.name, message: e.message }); }
    }
    setLecture(n => n - liste.length);
    setRefus(refuses);
    if (!lus.length) return;
    // Un document déposé plus tard rejoint le dossier déjà ouvert auquel il correspond.
    const { dossiers: dsAvant, docs: docsAvant } = courant.current;
    const ds = dsAvant.slice(), ajoutes = [];
    for (const g of regrouper(lus)) {
      const noms = g.docs.map(d => nomsPropres(d.texte));
      const dedans = d => docsAvant.concat(ajoutes).filter(x => x.dossier === d.id);
      const connu = dsAvant.find(d => dedans(d).length && !dedans(d).some(x => !x.type || g.docs.some(y => !y.type || y.type === x.type)) && dedans(d).some(x => noms.some(n => proximite(n, nomsPropres(x.lecture.texte)) >= SEUIL)));
      const cible = connu || nouveauDossier(g.titre, ds);
      if (!connu) ds.push(cible);
      g.docs.forEach(({ texte, ...d }) => ajoutes.push({ ...d, serie: 0, dossier: cible.id, runId: 0, attente: false, debut: 0, telecharge: false }));
    }
    courant.current = { dossiers: ds, docs: docsAvant.concat(ajoutes) };
    setDossiers(ds); setDocs(courant.current.docs);
  };

  // Documents prêts à partir : type choisi, notes lues et, pour un rapport, noms vérifiés.
  const envoyable = d => etatDoc(d) === "pret" && !!d.type && !!(statuts[d.id] || {}).pret && !statuts[d.id].nomsAVerifier;
  const paireDe = g => { const fr = docDe(docs, g, "cp_fr"), ar = docDe(docs, g, "cp_ar"); return fr && ar ? { fr, ar } : null; };

  const lancer = () => {
    const partants = docs.filter(envoyable);
    if (!partants.length || !consignesPretes) return;
    const ids = new Set(partants.map(d => d.id));
    setErreur("");
    setDocs(p => p.map(d => (ids.has(d.id) ? { ...d, attente: true } : d)));
    setDossiers(p => p.map(g => {
      const paire = paireDe(g);
      return g.comparer && paire && !g.cmp && (ids.has(paire.fr.id) || ids.has(paire.ar.id)) ? { ...g, cmp: { runId: 0, attente: true } } : g;
    }));
    onEnvoi(partants.length);
  };
  const comparer = id => { if (consignesPretes) setDossiers(p => p.map(g => (g.id === id ? { ...g, cmp: { ...(g.cmp || { runId: 0 }), attente: true } } : g))); };
  const reessayer = id => consignesPretes && majDoc(id, { attente: true });

  // File d'attente : quelques traitements à la fois, dans l'ordre du dépôt.
  const suivis = docs.map(d => ({ genre: "doc", id: d.id, etat: etatDoc(d) })).concat(dossiers.filter(d => d.cmp).map(d => ({ genre: "cmp", id: d.id, etat: etatCmp(d) })));
  const enCours = suivis.filter(s => s.etat === "cours").length, enAttente = suivis.filter(s => s.etat === "attente").length;
  useEffect(() => {
    const libres = EN_PARALLELE - enCours;
    if (libres <= 0 || !enAttente) return;
    const partants = suivis.filter(s => s.etat === "attente").slice(0, libres), debut = Date.now();
    const est = (genre, id) => partants.some(p => p.genre === genre && p.id === id);
    const demarrer = s => ({ ...s, attente: false, runId: s.runId + 1, debut });
    setDocs(p => p.map(d => (est("doc", d.id) ? { ...demarrer(d), telecharge: false } : d)));
    setDossiers(p => p.map(d => (est("cmp", d.id) ? { ...d, cmp: demarrer(d.cmp) } : d)));
  }, [enCours, enAttente]);

  // Un document corrigé peut repartir de zéro (type ou réglages à changer).
  const recommencer = id => {
    setDocs(p => p.map(d => (d.id === id ? { ...d, serie: d.serie + 1, runId: 0, attente: false, telecharge: false } : d)));
    setStatuts(p => { const { [id]: _, ...reste } = p; return reste; });
    const d = docs.find(x => x.id === id);
    if (d && (d.type === "cp_fr" || d.type === "cp_ar")) majDossier(d.dossier, { cmp: null });
  };
  // Déplacer un document : vers un dossier existant, ou vers un nouveau (cible null).
  const deplacer = (id, cible, type) => {
    const doc = docs.find(d => d.id === id);
    let ds = dossiers, versId = cible;
    if (!cible) { const g = nouveauDossier(doc.nom.replace(/\.docx$/i, ""), dossiers); ds = [...dossiers, g]; versId = g.id; }
    const suite = docs.map(d => (d.id === id ? { ...d, dossier: versId, ...(type ? { type, serie: d.serie + 1 } : {}) } : d));
    setDocs(suite);
    setDossiers(vider(suite, ds).map(g => (g.id === doc.dossier || g.id === versId ? { ...g, cmp: null } : g)));
  };
  const changerType = (id, type) => {
    const doc = docs.find(d => d.id === id);
    // Un seul document de chaque type par dossier : sinon, il ouvre le sien.
    if (docs.some(d => d.id !== id && d.dossier === doc.dossier && d.type === type)) return deplacer(id, null, type);
    majDoc(id, { type, serie: doc.serie + 1 });
    majDossier(doc.dossier, { cmp: null });
    setStatuts(p => { const { [id]: _, ...reste } = p; return reste; });
  };
  const retirer = ids => {
    const suite = docs.filter(d => !ids.includes(d.id)), partis = docs.filter(d => ids.includes(d.id));
    setDocs(suite);
    setDossiers(p => vider(suite, p).map(g => (partis.some(d => d.dossier === g.id && (d.type === "cp_fr" || d.type === "cp_ar")) ? { ...g, cmp: null } : g)));
  };

  // Téléchargement : un seul fichier tel quel, plusieurs en ZIP (un sous-dossier par dossier).
  const aTelecharger = ds => ds.map(g => ({
    g, cles: docs.filter(d => d.dossier === g.id && etatDoc(d) === "fini").map(d => d.id).concat(g.cmp && etatCmp(g) === "fini" ? [cleCmp(g)] : []),
  })).filter(x => x.cles.length);
  const telecharger = async (cles) => {
    setErreur("");
    try {
      const lots = Array.isArray(cles) ? aTelecharger(dossiers.filter(g => cles.includes(g.id))) : null;
      if (!lots) { const f = await commande(cles).current(); telechargerFichier(f.blob, f.nom); majDoc(cles, { telecharge: true }); return; }
      setPreparation(true);
      const zip = new JSZip(), dossiersPris = new Set(), faits = [];
      for (const { g, cles: contenu } of lots) {
        const prefixe = lots.length > 1 ? nomUnique(nomSur(g.titre), dossiersPris) + "/" : "", pris = new Set();
        for (const cle of contenu) {
          const f = await commande(cle).current();
          zip.file(prefixe + nomUnique(nomSur(f.nom), pris), f.blob);
          faits.push(cle);
        }
      }
      const jour = new Date().toLocaleDateString("fr-CA");
      telechargerFichier(await zip.generateAsync({ type: "blob" }), lots.length > 1 ? `Dossiers corriges ${jour}.zip` : `${nomSur(lots[0].g.titre)}.zip`);
      setDocs(p => p.map(d => (faits.includes(d.id) ? { ...d, telecharge: true } : d)));
    } catch (e) { setErreur(e.message); }
    finally { setPreparation(false); }
  };

  // Titre de l'onglet et notification : on peut travailler ailleurs pendant l'analyse.
  const actifs = enCours + enAttente, avant = useRef(0);
  useEffect(() => {
    if (actifs) document.title = `(${actifs}) En cours · ${TITRE}`;
    else if (avant.current) {
      const rates = suivis.filter(s => s.etat === "erreur").length;
      if (document.hidden) {
        document.title = `${rates ? "À reprendre" : "Prêt"} · ${TITRE}`;
        try { if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(rates ? "Correction terminée, avec un document à reprendre" : "Vos documents sont prêts", { body: rates ? `${pluriel(rates, "traitement")} à relancer.` : "Vous pouvez les télécharger." }); } catch { /* notification indisponible */ }
      } else document.title = TITRE;
    }
    avant.current = actifs;
  }, [actifs]);
  useEffect(() => {
    const revenir = () => { if (!document.hidden && !avant.current) document.title = TITRE; };
    document.addEventListener("visibilitychange", revenir);
    return () => document.removeEventListener("visibilitychange", revenir);
  }, []);
  // Fermer l'onglet perdrait une analyse en cours ou un résultat jamais téléchargé.
  const aPerdre = actifs > 0 || docs.some(d => etatDoc(d) === "fini" && !d.telecharge);
  useEffect(() => {
    if (!aPerdre) return;
    const garde = e => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", garde);
    return () => window.removeEventListener("beforeunload", garde);
  }, [aPerdre]);

  return { dossiers, docs, statuts, refus, lecture, preparation, erreur, actifs, commande, etatDoc, etatCmp, envoyable, paireDe, aTelecharger,
    deposer, lancer, comparer, reessayer, recommencer, deplacer, changerType, retirer, telecharger, majDossier, majStatut, fermerRefus: () => setRefus([]), fermerErreur: () => setErreur("") };
}
