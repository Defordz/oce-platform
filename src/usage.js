// Comptage anonyme : un identifiant au hasard par navigateur, sans nom ni contenu.
// Chaque fait part une seule fois (la visite : une fois par jour), pour ménager le stockage.
// Sans stockage local, rien n'est envoyé : chaque ouverture compterait comme une nouvelle personne.
import { NOUVEAUTES, jourLocal } from "./nouveautes.js";

const CLE = "oce_usage";
const hasard = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("");

export async function signaler(fait, entetes, { store, envoyer = fetch, jour = new Date() } = {}) {
  try {
    const s = store || globalThis.localStorage;
    let u = null;
    try { u = JSON.parse(s.getItem(CLE)); } catch { /* valeur illisible : on repart de zéro */ }
    if (!u || !/^[a-f0-9]{16}$/.test(u.id || "")) u = { id: hasard(), envoyes: {} };
    const visite = fait === "visite" || fait === "fenetre";
    const cle = `${NOUVEAUTES.id}/${visite ? "visite" : fait}`, valeur = visite ? jourLocal(jour) : true;
    if (u.envoyes[cle] === valeur) return false;
    s.setItem(CLE, JSON.stringify({ ...u, envoyes: { ...u.envoyes, [cle]: valeur } }));
    const r = await envoyer("/api/usage", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", ...entetes }, body: JSON.stringify({ version: NOUVEAUTES.id, fait, id: u.id }) });
    return !!r.ok;
  } catch { return false; /* le comptage ne gêne jamais l'utilisation */ }
}
