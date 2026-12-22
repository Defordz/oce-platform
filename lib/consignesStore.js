// lib/consignesStore.js
// Source unique des consignes : un seul document JSON dans Vercel Blob (acces prive).
// Lu par le moteur de correction et par l'API ; ecrit uniquement par l'endpoint authentifie.

import { put, list, get } from '@vercel/blob';
import seed from './consignesSeed.js';
import EMPREINTES from './consignesEmpreintes.js';
import { empreinte } from './consignesHash.js';

const PATHNAME = 'consignes/current.json';

function token() {
  const t = process.env.BLOB_READ_WRITE_TOKEN;
  if (!t) throw new Error('BLOB_READ_WRITE_TOKEN manquant (creer un store Blob sur Vercel).');
  return t;
}

const META = 'consignes/meta.json';

async function readBlob(pathname, t) {
  // Lecture directe : « list » est une opération facturée au tarif fort (2 000 par mois sur
  // l'offre gratuite, stockage coupé 30 jours au-delà). La liste ne sert plus que de recours,
  // et pour confirmer qu'un fichier est vraiment absent avant de le recréer.
  try {
    const r = await get(pathname, { access: 'private', useCache: false, token: t });
    if (r && r.statusCode === 200) return await new Response(r.stream).json();
  } catch { /* recours ci-dessous */ }
  const { blobs } = await list({ prefix: pathname, token: t });
  const b = blobs.find(x => x.pathname === pathname);
  if (!b) return null;
  const res = await fetch(b.url, { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store' });
  if (!res.ok) throw new Error(`Lecture du blob echouee : ${res.status}`);
  return await res.json();
}
const putJson = (pathname, data, t) => put(pathname, JSON.stringify(data, null, 2), { access: 'private', contentType: 'application/json', allowOverwrite: true, addRandomSuffix: false, token: t });

// Aligne le store sur le référentiel, en comparant le CONTENU (les dates de révision
// laissaient passer deux révisions faites le même jour) :
//  - une consigne jamais retouchée par l'utilisateur suit le référentiel (son état
//    actif/inactif est conservé) ;
//  - une consigne retouchée ou créée par l'utilisateur ne bouge pas ;
//  - une nouvelle consigne est ajoutée une fois : si l'utilisateur la supprime ensuite
//    (« livrees » garde les codes déjà livrés), elle ne revient pas.
export function mergeSeed(stored, seedList, livrees = [], empreintes = EMPREINTES) {
  const out = stored.slice(), changed = [];
  for (const c of seedList) {
    const i = out.findIndex(x => x && x.code === c.code);
    if (i < 0) { if (!livrees.includes(c.code)) { out.push(c); changed.push(c.code); } continue; }
    const h = empreinte(out[i]);
    if (h === empreinte(c) || !(empreintes[c.code] || []).includes(h)) continue;
    out[i] = { ...c, active: out[i].active !== false && c.active !== false ? true : out[i].active }; changed.push(c.code);
  }
  return { list: out, changed };
}

// Consignes propres à l'utilisateur : « ajoutee » (code hors référentiel) ou « modifiee ».
export function origines(liste) {
  const o = {};
  for (const c of liste) {
    if (!EMPREINTES[c.code]) o[c.code] = 'ajoutee';
    else if (!EMPREINTES[c.code].includes(empreinte(c))) o[c.code] = 'modifiee';
  }
  return o;
}

// Lit la liste des consignes. Au tout premier appel, le store est vide : on y
// verse le referentiel. Ensuite, les revisions du referentiel sont appliquees
// automatiquement (plus d'import manuel apres une mise a jour de la plateforme).
export async function readConsignes() {
  const t = token();
  const codes = seed.map(c => c.code);
  const stored = await readBlob(PATHNAME, t);
  if (!stored) {
    await writeConsignes(seed);
    await putJson(META, { livrees: codes }, t);
    return seed;
  }
  const meta = (await readBlob(META, t).catch(() => null)) || {};
  const livrees = Array.isArray(meta.livrees) ? meta.livrees : [];
  const { list: merged, changed } = mergeSeed(stored, seed, livrees);
  // Seule la production inscrit la synchronisation dans le store : une version
  // de test applique les revisions a la lecture, sans rien ecrire, pour ne pas
  // modifier les consignes de la production avant validation.
  if (process.env.VERCEL_ENV === 'production' && (changed.length || codes.some(c => !livrees.includes(c)))) {
    // La liste d'avant est d'abord sauvegardée. Si une écriture échoue, le store reste
    // tel quel : la liste à jour sert quand même, et on réessaie à la lecture suivante.
    try {
      if (changed.length) await writeConsignes(merged, { sauvegardeObligatoire: true });
      await putJson(META, { livrees: [...new Set([...livrees, ...codes])], derniereSynchro: new Date().toISOString(), codes: changed }, t);
    } catch (e) { console.error('Synchronisation des consignes reportée :', e.message); }
  }
  return merged;
}

// Ecrit (remplace) la liste complete des consignes. La version precedente est
// conservee dans consignes/historique/ (une copie par enregistrement).
export async function writeConsignes(consignes, { sauvegardeObligatoire = false } = {}) {
  if (!Array.isArray(consignes)) throw new Error('Le format attendu est un tableau de consignes.');
  const t = token();
  try {
    const previous = await readBlob(PATHNAME, t);
    if (previous) await putJson(`consignes/historique/${new Date().toISOString().replace(/[:.]/g, '-')}.json`, previous, t);
  } catch (e) { if (sauvegardeObligatoire) throw e; }
  await putJson(PATHNAME, consignes, t);
  return consignes.length;
}
