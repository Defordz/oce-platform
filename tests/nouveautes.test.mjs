// Fenêtre « Nouvelle version » : trois jours au plus, sans nommer de modèle d'IA.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOUVEAUTES, nouveautesAAfficher, marquerVues, enAvant } from '../src/nouveautes.js';

test('une fois par jour, trois jours au plus, ou jusqu’à « Ne plus afficher »', () => {
  const neuf = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), cles: () => [...m.keys()] }; };
  const j = n => new Date(2026, 11, n, 9), store = neuf();
  for (const n of [22, 23, 28]) {
    assert.equal(nouveautesAAfficher(j(n), store), true, `jour ${n}`);
    marquerVues(false, j(n), store);
    assert.equal(nouveautesAAfficher(j(n), store), false);
  }
  assert.equal(nouveautesAAfficher(j(29), store), false, 'plus après trois jours');
  const s2 = neuf();
  marquerVues(true, j(22), s2);
  assert.equal(nouveautesAAfficher(j(23), s2), false, 'case cochée');
  s2.setItem(s2.cles()[0], JSON.stringify({ id: 'ancienne', jours: ['2026-12-22'], fini: true }));
  assert.equal(nouveautesAAfficher(j(23), s2), true, 'nouvelle version');
  const bloque = { getItem() { throw new Error('bloqué'); }, setItem() { throw new Error('bloqué'); } };
  assert.equal(nouveautesAAfficher(j(22), bloque), true);
  assert.doesNotThrow(() => marquerVues(true, j(22), bloque));
  assert.doesNotThrow(() => marquerVues(true, j(22), null));
});
test('aucun nom de modèle ni tiret long dans les textes', () => {
  assert.doesNotMatch(JSON.stringify(NOUVEAUTES), /claude|opus|anthropic|sonnet|haiku|—/i);
});
test('page Corriger mise en avant jusqu’au 31 janvier 2027 inclus', () => {
  assert.equal(enAvant('corriger', new Date(2026, 11, 22)), true);
  assert.equal(enAvant('corriger', new Date(2027, 0, 31, 23, 59)), true);
  assert.equal(enAvant('corriger', new Date(2027, 1, 1)), false);
  assert.equal(enAvant('consignes', new Date(2026, 11, 22)), false);
});
