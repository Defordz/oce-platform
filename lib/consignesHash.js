// lib/consignesHash.js
// Empreinte du CONTENU d'une consigne (ni l'état actif, ni la version, ni les notes).
import { createHash } from 'node:crypto';

export function empreinte(c) {
  const regex = (Array.isArray(c.regex) ? c.regex : []).map(r => [r.find, r.replace ?? '', r.flags || 'g', r.label || '']);
  const scope = Array.isArray(c.scope) ? c.scope : [];
  return createHash('sha256').update(JSON.stringify([c.doctype, c.category, c.mode, c.label, c.text, c.examples || '', scope, regex])).digest('hex').slice(0, 12);
}
