// Points à vérifier (« warnings » du serveur) : placés en commentaires dans le Word, comme les
// observations des rapports, car beaucoup de rapporteurs ouvrent le Word sans relire la page.
import { normalize } from "./wordComments.js";

// Incidents de traitement (partie non relue, vérification en ligne indisponible…) : ils concernent
// l'utilisateur de la plateforme, pas le document. Les remarques de présentation des fiches
// (« fiche ») sont, elles aussi, réservées à l'écran (voir fiche.js).
const ECRAN_SEULEMENT = ["langue", "coherence", "pseudonymes", "chiffres", "verification", "fiche"];
export const ecranSeulement = w => ECRAN_SEULEMENT.includes(w.kind);

const sansIsolants = s => String(s).replace(/[\u2066-\u2069]/g, "");

// Le passage visé est cité entre guillemets dans le message : le plus long qui figure dans le
// document sert d'ancrage. Sans citation, le point vaut pour tout le document.
export function pointsEnCommentaires(points, texte) {
  const plein = normalize(texte);
  return points.map(w => {
    const message = sansIsolants(w.message);
    const cites = [...message.matchAll(/«\s*([^«»]+?)\s*»/g)].map(m => m[1]).filter(c => c.length > 2 && plein.includes(normalize(c))).sort((a, b) => b.length - a.length);
    return { texte: `[À vérifier] ${message}`, extrait: cites[0] || "", general: !cites.length };
  });
}
