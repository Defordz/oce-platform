// Noms des fichiers dans l'archive ZIP : sans caractère interdit sous Windows, sans doublon.
export const nomSur = s => String(s).replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 120) || "document";
export function nomUnique(chemin, pris) {
  const m = /^(.*?)(\.[a-z]+)?$/i.exec(chemin);
  let nom = chemin, k = 2;
  while (pris.has(nom.toLowerCase())) nom = `${m[1]} (${k++})${m[2] || ""}`;
  pris.add(nom.toLowerCase());
  return nom;
}
