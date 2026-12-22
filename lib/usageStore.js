// lib/usageStore.js
// Comptage anonyme de l'utilisation. Chaque fait est un petit fichier dont le NOM dit tout :
//   usage/<version>/<jour>/<fait>/<navigateur>
// « navigateur » est un identifiant tiré au hasard dans le navigateur : ni nom, ni adresse IP,
// ni document. Deux écritures simultanées ne peuvent pas s'écraser, et une seule liste suffit
// pour tout lire (les opérations du stockage gratuit sont comptées : 2 000 par mois).

import { put, list } from '@vercel/blob';

export const FAITS = ['visite', 'fenetre', 'refus', 'groupe']; // « fenetre » : visite où la fenêtre s'est affichée
// Les versions de test comptent à part, pour ne pas fausser les chiffres de la production.
const racine = version => `${process.env.VERCEL_ENV === 'production' ? 'usage' : 'usage-test'}/${version}/`;
const jourMaroc = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const valide = ({ version, fait, id }) => /^\d{4}-\d{2}[a-z0-9-]{0,10}$/.test(version || '') && FAITS.includes(fait) && /^[a-f0-9]{16}$/.test(id || '');

export async function noter({ version, fait, id }, jour = new Date()) {
  await put(`${racine(version)}${jourMaroc(jour)}/${fait}/${id}`, '1', { access: 'private', contentType: 'text/plain', addRandomSuffix: false, allowOverwrite: true, token: process.env.BLOB_READ_WRITE_TOKEN });
}

// Chaque nombre compte des navigateurs distincts.
export function resumer(chemins) {
  const vus = { visite: new Set(), fenetre: new Set(), refus: new Set(), groupe: new Set() }, parJour = new Map();
  for (const c of chemins) {
    const [, , jour, fait, id] = String(c).split('/');
    if (!vus[fait] || !id) continue;
    vus[fait].add(id);
    if (fait === 'visite' || fait === 'fenetre') {
      vus.visite.add(id);
      if (!parJour.has(jour)) parJour.set(jour, new Set());
      parJour.get(jour).add(id);
    }
  }
  return {
    navigateurs: vus.visite.size, fenetre: vus.fenetre.size, refus: vus.refus.size, groupe: vus.groupe.size,
    jours: [...parJour].sort(([a], [b]) => (a < b ? -1 : 1)).map(([jour, s]) => ({ jour, n: s.size })),
  };
}

export async function lireUsage(version) {
  const chemins = [];
  let cursor;
  do {
    const r = await list({ prefix: racine(version), cursor, limit: 1000, token: process.env.BLOB_READ_WRITE_TOKEN });
    chemins.push(...r.blobs.map(b => b.pathname));
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return resumer(chemins);
}
