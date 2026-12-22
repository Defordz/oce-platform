// Synchronisation en production : liste d'avant sauvegardée, rien d'écrit si la sauvegarde échoue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MockAgent, setGlobalDispatcher, getGlobalDispatcher } from 'undici';
import seed from '../lib/consignesSeed.js';

async function avecStore(contenu, { refuser = () => false } = {}, faire) {
  const store = new Map(Object.entries(contenu)), avant = getGlobalDispatcher(), agent = new MockAgent();
  agent.disableNetConnect(); setGlobalDispatcher(agent);
  const pool = agent.get(/vercel/);
  pool.intercept({ path: p => p.startsWith('/api/blob'), method: 'GET' }).reply(200, { blobs: [], hasMore: false }).persist();
  pool.intercept({ path: () => true, method: 'GET' }).reply(r => { const v = store.get(new URL(r.path, 'http://x').pathname.slice(1)); return v ? { statusCode: 200, data: v } : { statusCode: 404, data: '' }; }).persist();
  pool.intercept({ path: () => true, method: 'PUT' }).reply(r => {
    const n = new URL(r.path, 'http://x').searchParams.get('pathname');
    if (refuser(n)) return { statusCode: 400, data: { error: { code: 'bad_request', message: 'refus' } } };
    store.set(n, r.body); return { statusCode: 200, data: { url: 'https://x.blob/' + n, downloadUrl: 'https://x.blob/' + n, pathname: n, contentType: 'application/json', contentDisposition: '', etag: 'e' } };
  }).persist();
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_magasin_secret';
  const env = process.env.VERCEL_ENV; process.env.VERCEL_ENV = 'production';
  try { await faire(store); } finally { process.env.VERCEL_ENV = env ?? ''; setGlobalDispatcher(avant); await agent.close(); }
}
const PERSO = { code: 'F-90', doctype: 'cp_fr', category: 'FORME', mode: 'claude', label: 'perso', text: 'à garder' };
const ancienne = JSON.stringify([...seed.filter(c => c.code !== 'F-20'), PERSO]);
const { readConsignes } = await import('../lib/consignesStore.js');

test('la liste d\'avant est sauvegardée à l\'identique, la consigne personnelle reste', async () => {
  await avecStore({ 'consignes/current.json': ancienne, 'consignes/meta.json': '{"seedMaj":"2026-12-16"}' }, {}, async store => {
    const l = await readConsignes();
    assert.ok(l.some(c => c.code === 'F-20') && l.some(c => c.code === 'F-90'));
    const copies = [...store.keys()].filter(k => k.startsWith('consignes/historique/'));
    assert.equal(copies.length, 1);
    assert.deepEqual(JSON.parse(store.get(copies[0])), JSON.parse(ancienne));
    assert.deepEqual(JSON.parse(store.get('consignes/current.json')), l);
    await readConsignes();
    assert.equal([...store.keys()].filter(k => k.startsWith('consignes/historique/')).length, 1, 'une seule synchronisation');
  });
});
test('sauvegarde impossible : la liste enregistrée ne bouge pas, la correction continue', async () => {
  await avecStore({ 'consignes/current.json': ancienne, 'consignes/meta.json': '{}' }, { refuser: n => n.includes('historique') }, async store => {
    assert.ok((await readConsignes()).some(c => c.code === 'F-20'));
    assert.equal(store.get('consignes/current.json'), ancienne);
  });
});
