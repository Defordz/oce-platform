// Messages d'erreur : ce qui s'est passé et quoi faire, en français simple.
export function messageErreur(erreur, statut = 0) {
  const brut = String((erreur && erreur.message) || erreur || "").trim();
  if (statut === 401) return "Le mot de passe n'est plus reconnu. Rechargez la page et saisissez-le de nouveau.";
  if (statut === 529 || statut === 429 || /overloaded|rate.?limit|too many requests/i.test(brut)) return "Le service de correction est très demandé en ce moment. Attendez une minute, puis cliquez sur « Réessayer ».";
  if (statut === 413) return "Ce document est trop long pour être envoyé en une fois. Découpez-le en deux fichiers, puis déposez-les.";
  if (statut === 504 || /timed? ?out|FUNCTION_INVOCATION_TIMEOUT/i.test(brut)) return "La correction a pris trop de temps et s'est arrêtée. Cliquez sur « Réessayer ».";
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(brut)) return "La connexion Internet a été interrompue. Vérifiez-la, puis cliquez sur « Réessayer ».";
  if (!brut || /^HTTP \d+$/.test(brut) || statut >= 500 && !/[àâçéèêîôù]/i.test(brut)) return `Le service n'a pas répondu correctement${brut ? ` (${brut})` : ""}. Cliquez sur « Réessayer » ; si cela se répète, signalez ce message.`;
  return brut;
}
export const pluriel = (n, mot, mots = mot + "s") => `${n} ${n > 1 ? mots : mot}`;
export const duree = s => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`);
