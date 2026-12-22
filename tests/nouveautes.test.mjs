// Fenêtre « Nouvelle version » : une fois par version, sans nommer de modèle d'IA.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOUVEAUTES, nouveautesVues, marquerVues } from '../src/nouveautes.js';

test('affichée une fois par version, même sans stockage disponible', () => {
  const m = new Map(), store = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  assert.equal(nouveautesVues(store), false);
  marquerVues(store);
  assert.equal(nouveautesVues(store), true);
  store.setItem([...m.keys()][0], 'ancienne');
  assert.equal(nouveautesVues(store), false);
  const bloque = { getItem() { throw new Error('bloqué'); }, setItem() { throw new Error('bloqué'); } };
  assert.equal(nouveautesVues(bloque), false);
  assert.doesNotThrow(() => marquerVues(bloque));
});
test('aucun nom de modèle ni tiret long dans les textes', () => {
  assert.doesNotMatch(JSON.stringify(NOUVEAUTES), /claude|opus|anthropic|sonnet|haiku|—/i);
});
