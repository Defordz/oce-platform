// Communiqués : grille de relecture obligatoire, consignes de comparaison FR/AR
// écartées de l'analyse d'un document seul, modèle et température renvoyés.
import test from 'node:test';
import assert from 'node:assert/strict';
import seed from '../lib/consignesSeed.js';
import { buildPrompt } from '../api/analyze.js';
process.env.APP_PASSWORD = 'essai';

test('prompt des communiqués : grille demandée, consignes B-0x absentes', () => {
  const p = buildPrompt({ text: 'x', docType: 'cp_ar', opts: { forme: true, fond: true, terminologie: true }, consignes: seed });
  assert.ok(p.system.includes('controle_societes'));
  assert.ok(!/\[B-0\d\]/.test(p.system));
  const d = buildPrompt({ text: 'x', docType: 'decision_ar', opts: { forme: true, fond: true }, consignes: seed });
  assert.ok(!d.system.includes('controle_societes'));
});
test('schéma imposé aux communiqués et réponse enrichie', async () => {
  process.env.ANTHROPIC_API_KEY = 'k';
  let sent;
  const saved = globalThis.fetch;
  globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'rapport_corrections', input: {
    controle_societes: [{ societe: 'X SA', forme_juridique: 'manquante', droit_applicable: 'conforme', immatriculation: 'conforme', denomination_constante: true }],
    controle_sens: [{ fait: 'Y fournit Z', verdict: 'incoherent' }], corrections: [], synthese: 's', score: 7 } }] }) }; };
  const { default: handler } = await import('../api/analyze.js');
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType: 'cp_fr', opts: { forme: true, fond: true }, consignes: [], text: 'Communiqué' } }, res);
  globalThis.fetch = saved;
  assert.deepEqual(sent.tools[0].input_schema.required.slice(0, 2), ['controle_societes', 'controle_sens']);
  assert.ok(!('temperature' in sent), 'Opus 5.6 refuse la température');
  assert.deepEqual(sent.tool_choice, { type: 'auto' }, "Opus 5.6 refuse l'outil imposé");
  assert.equal(sent.output_config.effort, 'medium');
  assert.equal(res.body.grille.societes.length, 1);
  assert.equal(res.body.appel.modele, 'claude-opus-5-6');
  assert.equal(res.body.appel.temperature, null);
});

test('garde-fous : emplacements à compléter et doublons des règles écartés, signalements de la grille', async () => {
  process.env.ANTHROPIC_API_KEY = 'k';
  let sent;
  const saved = globalThis.fetch;
  globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'rapport_corrections', input: {
    controle_societes: [{ societe: 'Gotion GmbH', forme_juridique: 'manquante', droit_applicable: 'absent', immatriculation: 'absente', denomination_constante: true }],
    controle_sens: [], synthese: 's', score: 7, corrections: [
      { type: 'fond', code: 'A-07', original: 'شركة «Gotion GmbH» بشوراني', suggested: 'شركة «Gotion GmbH»، مسجلة في السجل التجاري بـ[المدينة] تحت رقم [...]، بشوراني', reason: 'x' },
      { type: 'terminologie', code: 'A-15', original: 'القطاع الاقتصادي المعني', suggested: 'القطاعات الاقتصادية المعنية', reason: 'y' },
      { type: 'forme', code: '', original: 'مجموعتي (Volkswagen) و (Gotion)يخص', suggested: 'مجموعتي (Volkswagen) و(Gotion) يخص', reason: 'z' } ] } }] }) }; };
  const { default: handler } = await import('../api/analyze.js');
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  const text = 'القطاع الاقتصادي المعني:\nبين مجموعتي (Volkswagen) و (Gotion)يخص التزود\nمن قِبل شركة «Gotion GmbH» بشوراني';
  await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType: 'cp_ar', modele: 'claude-sonnet-5-5', opts: { forme: true, fond: true, terminologie: true }, consignes: seed, text } }, res);
  globalThis.fetch = saved;
  assert.equal(sent.model, 'claude-sonnet-5-5');
  const sugg = res.body.corrections.map(c => c.suggested);
  assert.ok(!sugg.some(x => x.includes('[المدينة]')), 'emplacement à compléter écarté');
  assert.equal(res.body.corrections.filter(c => c.original.startsWith('القطاع')).length, 1, 'un seul A-15');
  assert.ok(sugg.includes('مجموعتي (Volkswagen) و(Gotion) يخص'));
  assert.ok(res.body.warnings.some(w => w.kind === 'grille' && w.message.includes('Gotion GmbH')));
});

test('doublon d’une règle de pays proposé sans la virgule (Sonnet) : écarté', async () => {
  process.env.ANTHROPIC_API_KEY = 'k';
  const saved = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'rapport_corrections', input: {
    controle_societes: [], controle_sens: [], synthese: 's', score: 7, corrections: [
      { type: 'forme', code: 'A-14', original: 'République populaire de Chine', suggested: 'جمهورية الصين الشعبية', reason: 'x' },
      { type: 'forme', code: 'A-14', original: 'Allemagne .', suggested: 'ألمانيا.', reason: 'y' },
      { type: 'forme', code: '', original: 'بـجمهورية', suggested: 'بجمهورية', reason: 'z' } ] } }] }) });
  const { default: handler } = await import('../api/analyze.js');
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  const text = 'يقع مقرها بـجمهورية الصين الشعبية بـ Hefei, province d’Anhui, République populaire de Chine.\nBerliner Ring 2, 38440 Wolfsburg, Allemagne .';
  await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType: 'cp_ar', opts: { forme: true }, consignes: seed, text } }, res);
  globalThis.fetch = saved;
  const o = res.body.corrections.map(c => c.original);
  assert.equal(o.filter(x => x.includes('Chine')).length, 1);
  assert.equal(o.filter(x => x.includes('Allemagne')).length, 1);
  assert.ok(o.includes('بـجمهورية'));
});

test('coût d’un appel d’après les jetons (tarifs du 13/11/2026)', async () => {
  const { coutAppel } = await import('../lib/anthropic.js');
  assert.equal(coutAppel('claude-opus-5-5', { input_tokens: 1e6, output_tokens: 1e6 }), 24);
  assert.equal(coutAppel('claude-opus-5-6', { input_tokens: 1e6, output_tokens: 1e6 }), 24);
  assert.equal(coutAppel('claude-haiku-5-5', { input_tokens: 50000, output_tokens: 2000 }), (50000 * 0.1 + 2000 * 0.5) / 1e6);
  assert.equal(coutAppel('claude-haiku-5-5', { input_tokens: 120000, output_tokens: 0 }), 120000 * 0.5 / 1e6, 'tarif long au-delà de 100 000 jetons');
  assert.equal(coutAppel('inconnu', {}), null);
});
test('rapports : langue sur Opus 5.6 par défaut, coût calculé au tarif du modèle', async () => {
  process.env.ANTHROPIC_API_KEY = 'k';
  let sent;
  const saved = globalThis.fetch;
  globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ stop_reason: 'tool_use', usage: { input_tokens: 4000, output_tokens: 300 }, content: [{ type: 'tool_use', id: 't', name: 'rapport_corrections', input: { corrections: [], synthese: 's', score: 9 } }] }) }; };
  const { default: handler } = await import('../api/analyze.js');
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType: 'rapport', opts: { forme: true }, consignes: [], text: 'Le rapport.' } }, res);
  globalThis.fetch = saved;
  assert.equal(sent.model, 'claude-opus-5-6');
  assert.equal(res.body.appel.cout, (4000 * 4 + 300 * 20) / 1e6);
});

test('refus du modèle : message clair, sans relance ; réponse tronquée : relance avec une limite doublée', async () => {
  const { callStructured } = await import('../lib/anthropic.js');
  const saved = globalThis.fetch;
  const tool = { name: 'o', description: 'd', input_schema: { type: 'object' } };
  let envois = [];
  const repond = (...reponses) => { envois = []; globalThis.fetch = async (u, o) => { envois.push(JSON.parse(o.body)); return { ok: true, json: async () => reponses[envois.length - 1] }; }; };
  try {
    repond({ stop_reason: 'refusal', content: [] });
    await assert.rejects(callStructured({ apiKey: 'k', system: 's', user: 'u', tool }), /refusé/);
    assert.equal(envois.length, 1);
    const bloc = { type: 'tool_use', name: 'o', input: { a: 1 } };
    repond({ stop_reason: 'max_tokens', content: [bloc] }, { stop_reason: 'tool_use', content: [bloc] });
    const out = await callStructured({ apiKey: 'k', system: 's', user: 'u', tool, maxTokens: 24000, effort: 'high' });
    assert.equal(out.a, 1);
    assert.deepEqual(envois.map(e => e.max_tokens), [24000, 48000]);
    assert.equal(envois[0].output_config.effort, 'high');
  } finally { globalThis.fetch = saved; }
});

test('guillemets arabes laissés à l’auteur, immatriculation jamais retirée (essais Opus 5.6 du 22/12/2026)', async () => {
  process.env.ANTHROPIC_API_KEY = 'k';
  const { default: handler, garderGuillemets } = await import('../api/analyze.js');
  const saved = globalThis.fetch;
  const lance = async (docType, text, corrections) => {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'rapport_corrections', input: { controle_societes: [], controle_sens: [], synthese: 's', score: 7, corrections: corrections.map(c => ({ type: 'forme', code: '', reason: 'x', ...c })) } }] }) });
    const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
    await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType, opts: { forme: true }, consignes: [], text } }, res);
    return res.body.corrections.map(c => c.suggested);
  };
  try {
    assert.deepEqual(await lance('cp_ar', 'رهن إشارة العموم "ملخص العملية" أدناه، ومسجلة لدى غرفة التجارة تحت رقم 12، خاضعة للقانون الاسباني.', [
      { original: '"ملخص العملية"', suggested: '«ملخص العملية»' },
      { original: 'ومسجلة لدى غرفة التجارة تحت رقم 12', suggested: 'ومسجلة تحت رقم 12' },
      { original: 'الاسباني', suggested: 'الإسباني' }]), ['الإسباني']);
    assert.deepEqual(await lance('cp_fr', 'La société est immatriculée auprès de la Chambre de commerce sous le numéro NL8.', [
      { original: 'immatriculée auprès de la Chambre de commerce sous le numéro NL8', suggested: 'dont le numéro est NL8' }]), []);
  } finally { globalThis.fetch = saved; }
  // Paire dépareillée : la correction est conservée ; en français, rien ne change.
  const mixte = { original: '«Cinven"', suggested: '«Cinven»' };
  assert.equal(garderGuillemets(mixte, 'cp_ar'), mixte);
  const fr = { original: '"Cinven"', suggested: '« Cinven »' };
  assert.equal(garderGuillemets(fr, 'cp_fr'), fr);
});

test('« sis » n’est jamais remplacé par « situé à » (essais Opus 5.6 du 22/12/2026)', async () => {
  const { garderSis, harmonizeWithRules } = await import('../api/analyze.js');
  const g = (original, suggested) => garderSis({ original, suggested }, 'cp_fr').suggested;
  assert.equal(g('est sis Rembrandtsplein 1', 'est situé à Rembrandtsplein 1'), 'est sis Rembrandtsplein 1');
  assert.equal(g('est sis au 12 rue X , Paris', 'est situé au 12 rue X, Paris'), 'est sis au 12 rue X, Paris');
  assert.equal(g('le siege est sis à Madrid', 'le siège est situé à Madrid'), 'le siège est sis à Madrid');
  assert.equal(g('le siège est à Casablanca', 'le siège est situé à Casablanca'), 'le siège est situé à Casablanca');
  assert.deepEqual(harmonizeWithRules([garderSis({ original: 'est sis Rembrandtsplein', suggested: 'est situé à Rembrandtsplein' }, 'cp_fr')], 'cp_fr', seed), []);
});
