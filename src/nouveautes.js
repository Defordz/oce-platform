// Fenêtre « Nouvelle version » affichée à l'ouverture de la plateforme, une seule fois par
// navigateur et par version. Pour annoncer une nouvelle version : changer « id » et les textes.
export const NOUVEAUTES = {
  id: "2026-12",
  titre: "Nouvelle version de la plateforme",
  date: "Décembre 2026",
  points: [
    { icone: "liste", titre: "Envoi groupé", texte: "Communiqué FR, communiqué AR et fiche de synthèse en un seul envoi. Cochez seulement les documents prêts." },
    { icone: "telecharger", titre: "Téléchargement immédiat", texte: "Dans l'envoi groupé, les boutons sont en haut de la page et s'activent dès que chaque document est prêt." },
    { icone: "ok", titre: "Corrections plus précises", texte: "Pays des adresses, dates, virgules et numéros de loi sont mieux corrigés dans les communiqués, surtout en arabe." },
    { icone: "horloge", titre: "Analyse plus rapide", texte: "Les communiqués sont relus en moins de temps." },
  ],
};

const CLE = "oce_nouveautes_vues";
export const nouveautesVues = (store = globalThis.localStorage) => { try { return store.getItem(CLE) === NOUVEAUTES.id; } catch { return false; } };
export const marquerVues = (store = globalThis.localStorage) => { try { store.setItem(CLE, NOUVEAUTES.id); } catch { /* stockage indisponible : la fenêtre reviendra */ } };
