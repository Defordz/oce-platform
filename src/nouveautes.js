// Fenêtre « Nouvelle version » affichée à l'ouverture de la plateforme : une fois par jour, trois
// jours au plus, ou jusqu'à « Ne plus afficher ». Suivi par navigateur (le mot de passe est commun). Pour annoncer une nouvelle version : changer « id » et les textes.
export const NOUVEAUTES = {
  id: "2026-12-corriger",
  titre: "Nouvelle version de la plateforme",
  date: "Décembre 2026",
  points: [
    { icone: "doc", titre: "Une seule page pour tout corriger", texte: "Déposez tous vos documents en une fois. La plateforme reconnaît la langue, le type et les documents d'un même dossier." },
    { icone: "telecharger", titre: "Tout télécharger en un clic", texte: "Les documents corrigés et le rapport des écarts FR / AR se téléchargent ensemble, en Word." },
    { icone: "alerte", titre: "Points à vérifier dans le Word", texte: "Ils apparaissent en commentaires dans la marge, à côté des corrections." },
    { icone: "liste", titre: "Consignes plus simples", texte: "Un seul bouton pour enregistrer, une recherche, et « Changer la consigne » à côté de chaque correction." },
  ],
};

// Rubrique mise en avant dans le menu (étoile et mention « Nouveau »), jusqu'à cette date incluse.
export const MISE_EN_AVANT = { page: "corriger", jusquau: "2027-01-31" };
export const jourLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const enAvant = (page, jour = new Date()) => page === MISE_EN_AVANT.page && jourLocal(jour) <= MISE_EN_AVANT.jusquau;

const CLE = "oce_nouveautes_vues";
const JOURS_MAX = 3;
// { id, jours: ["2026-12-22", …], fini } pour la version en cours ; repart de zéro à la suivante.
const lire = store => {
  try {
    const v = JSON.parse(store.getItem(CLE));
    if (v && v.id === NOUVEAUTES.id && Array.isArray(v.jours)) return v;
  } catch { /* stockage indisponible ou ancien format */ }
  return { id: NOUVEAUTES.id, jours: [], fini: false };
};
const stockage = () => { try { return globalThis.localStorage; } catch { return null; } };
export const nouveautesAAfficher = (jour = new Date(), store = stockage()) => {
  const v = lire(store);
  return !v.fini && v.jours.length < JOURS_MAX && !v.jours.includes(jourLocal(jour));
};
export const marquerVues = (nePlusAfficher, jour = new Date(), store = stockage()) => {
  const v = lire(store), j = jourLocal(jour);
  try { store.setItem(CLE, JSON.stringify({ ...v, jours: v.jours.includes(j) ? v.jours : [...v.jours, j], fini: v.fini || !!nePlusAfficher })); } catch { /* la fenêtre reviendra */ }
};
