// Comptage anonyme : rien d'identifiant, un envoi par fait, navigateurs distincts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resumer, valide } from '../lib/usageStore.js';
import { signaler } from '../src/usage.js';

const A = 'a'.repeat(16), B = 'b'.repeat(16);
test('navigateurs distincts, par jour et par fait', () => {
  const p = (j, f, i) => `usage/2026-12/${j}/${f}/${i}`;
  assert.deepEqual(resumer([p('2026-12-24', 'visite', A), p('2026-12-23', 'fenetre', A), p('2026-12-23', 'fenetre', B), p('2026-12-23', 'refus', B), p('2026-12-24', 'groupe', A), 'usage/2026-12/x']),
    { navigateurs: 2, fenetre: 2, refus: 1, groupe: 1, jours: [{ jour: '2026-12-23', n: 2 }, { jour: '2026-12-24', n: 1 }] });
});
test('entrées refusées : chemin, fait ou identifiant inattendus', () => {
  assert.ok(valide({ version: '2026-12', fait: 'groupe', id: A }));
  for (const x of [{ version: '../consignes', fait: 'visite', id: A }, { version: '2026-12', fait: 'autre', id: A }, { version: '2026-12', fait: 'visite', id: 'Simo' }, {}]) assert.equal(valide(x), false);
});
test('visite : une fois par jour ; autres faits : une seule fois ; même identifiant', async () => {
  const m = new Map(), store = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }, corps = [];
  const o = n => ({ store, jour: new Date(2026, 11, n, 9), envoyer: async (u, r) => { corps.push(JSON.parse(r.body)); return { ok: true }; } });
  await signaler('fenetre', {}, o(22)); await signaler('visite', {}, o(22)); await signaler('visite', {}, o(23));
  await signaler('groupe', {}, o(23)); await signaler('groupe', {}, o(24));
  assert.deepEqual(corps.map(c => c.fait), ['fenetre', 'visite', 'groupe']);
  assert.equal(new Set(corps.map(c => c.id)).size, 1);
  assert.deepEqual(Object.keys(corps[0]).sort(), ['fait', 'id', 'version']);
  assert.equal(await signaler('visite', {}, { ...o(25), store: { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } } }), false);
  assert.equal(corps.length, 3, 'sans stockage local, aucun envoi');
});
test('consignes : lecture directe, liste en recours seulement', async () => {
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_magasin_secret';
  const { readConsignes } = await import('../lib/consignesStore.js');
  const { MockAgent, getGlobalDispatcher, setGlobalDispatcher } = await import('undici'); // client HTTP du SDK de stockage
  const saved = getGlobalDispatcher(), agent = new MockAgent(), urls = [];
  const livrees = (await import('../lib/consignesSeed.js')).default.map(c => c.code);
  agent.disableNetConnect(); setGlobalDispatcher(agent);
  agent.get(/blob/).intercept({ path: () => true }).reply(200, ({ path }) => { urls.push(path); return path.includes('meta') ? { livrees } : [{ code: 'PERSO' }]; }).persist();
  try {
    assert.deepEqual(await readConsignes(), [{ code: 'PERSO' }]);
    assert.ok(urls.length === 2 && urls.every(u => /^\/consignes\/(current|meta)\.json/.test(u)), urls.join(' '));
  } finally { setGlobalDispatcher(saved); await agent.close(); }
});
