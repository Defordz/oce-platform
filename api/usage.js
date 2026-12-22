// api/usage.js
// Comptage anonyme (lib/usageStore.js). POST : note un fait. GET : chiffres du Tableau de bord.
import { requireAppPassword } from '../lib/auth.js';
import { noter, lireUsage, valide } from '../lib/usageStore.js';

const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '';

export default async function handler(req, res) {
  if (ALLOWED_ORIGIN) res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-app-password');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (!requireAppPassword(req, res)) return;
  try {
    if (req.method === 'POST') {
      const { version, fait, id } = req.body || {};
      if (!valide({ version, fait, id })) return res.status(400).json({ error: 'Fait non reconnu' });
      await noter({ version, fait, id });
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'GET') {
      const version = String((req.query || {}).version || '');
      if (!valide({ version, fait: 'visite', id: '0'.repeat(16) })) return res.status(400).json({ error: 'Version non reconnue' });
      return res.status(200).json(await lireUsage(version));
    }
  } catch (e) {
    return res.status(500).json({ error: 'Comptage indisponible', detail: e.message });
  }
  return res.status(405).json({ error: 'Méthode non autorisée' });
}
