// Surlignage de l'essentiel des fiches : marqueur jaune posé sans toucher au texte, et
// demande faite dans l'appel de cohérence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { surligner, avecSurlignage } from '../src/surlignage.js';
import { paraAccepte } from '../src/integrite.js';

process.env.APP_PASSWORD = 'essai';
const R = (t, rpr = '') => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const P = (...runs) => `<w:p><w:pPr/>${runs.join('')}</w:p>`;
const texte = xml => [...xml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map(m => paraAccepte(m[0])).join('\n');

test('passage coupé aux bornes, mise en forme gardée, texte inchangé', () => {
  const doc = `<w:body>${P(R('Acquéreur : ', '<w:b/><w:lang w:val="fr-FR"/>'), R('Alpha SA est une société anonyme de droit marocain,'), R(' filiale du groupe Beta.'))}</w:body>`;
  const r = surligner(doc, ['société anonyme de droit marocain', 'filiale du groupe Beta']);
  assert.equal(r.poses, 2);
  assert.deepEqual(r.nonTrouves, []);
  assert.equal(texte(r.xml), texte(doc));
  assert.match(r.xml, /<w:highlight w:val="yellow"\/><\/w:rPr><w:t xml:space="preserve">société anonyme de droit marocain<\/w:t>/);
  assert.match(r.xml, /<w:t xml:space="preserve">Alpha SA est une <\/w:t>/);
  assert.equal((r.xml.match(/w:highlight/g) || []).length, 2);
});

test('propriétés dans l\'ordre du schéma Word : surlignage avant la langue', () => {
  assert.equal(avecSurlignage('<w:rPr><w:b/><w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr>'), '<w:rPr><w:b/><w:sz w:val="22"/><w:highlight w:val="yellow"/><w:lang w:val="fr-FR"/></w:rPr>');
  assert.equal(avecSurlignage('<w:rPr><w:highlight w:val="green"/></w:rPr>'), '<w:rPr><w:highlight w:val="yellow"/></w:rPr>');
  assert.equal(avecSurlignage(''), '<w:rPr><w:highlight w:val="yellow"/></w:rPr>');
});

test('passage sur plusieurs séquences, espaces et apostrophes tolérées, même texte deux fois', () => {
  const doc = `<w:body>${P(R('CA Maroc'), R(' : 2 157 381 874,15'), R(' dirhams.'))}${P(R('La cible est une société anonyme de droit marocain'))}${P(R('L’acquéreur est une société anonyme de droit marocain'))}</w:body>`;
  const r = surligner(doc, ["CA Maroc : 2 157 381 874,15 dirhams", 'société anonyme de droit marocain', 'société anonyme de droit marocain', "L'acquéreur", 'absent']);
  assert.equal(r.poses, 4);
  assert.deepEqual(r.nonTrouves, ['absent']);
  assert.equal(texte(r.xml), texte(doc));
  const paras = r.xml.match(/<w:p\b[\s\S]*?<\/w:p>/g);
  assert.ok(paras.every(p => p.includes('w:highlight')));
  // Le point final, hors du passage, n'est pas surligné.
  assert.match(paras[0], /<w:r><w:t xml:space="preserve">\.<\/w:t><\/w:r>/);
});

test('séquence complexe (tabulation) : surlignée en entier ; rien demandé : document identique', () => {
  const doc = `<w:body><w:p><w:r><w:t>CA :</w:t><w:tab/><w:t>96 milliards</w:t></w:r></w:p></w:body>`;
  const r = surligner(doc, ['96 milliards']);
  assert.equal(r.poses, 1);
  assert.match(r.xml, /<w:r><w:rPr><w:highlight w:val="yellow"\/><\/w:rPr><w:t>CA :<\/w:t><w:tab\/>/);
  assert.equal(surligner(doc, []).xml, doc);
});

test('appel de cohérence : surlignage demandé, passages recalés et filtrés', async () => {
  process.env.ANTHROPIC_API_KEY = 'k';
  const texteFiche = 'Acquéreur : Alpha SA est une société anonyme de droit marocain, filiale du groupe Beta.\nCA Maroc : 2 157 381 874,15 dirhams.\nCible : Gamma SARL, éditeur de logiciels.\nLe closing interviendra à la levée des conditions suspensives.';
  let sent;
  const saved = globalThis.fetch;
  globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'rapport_coherence', input: {
    observations: [{ categorie: 'omission', gravite: 'a_verifier', extrait: 'Cible : Gamma SARL', extrait_lie: '', observation: 'Il manque le CA de la cible.' }], synthese: 's',
    surlignages: [
      { partie: 'acquereur', element: 'droit', extrait: 'société anonyme de droit marocain' },
      { partie: 'acquereur', element: 'groupe', extrait: 'filiale du groupe Beta' },
      { partie: 'acquereur', element: 'ca_maroc', extrait: 'CA Maroc : 2 157 381 874,15 dirhams' },
      { partie: 'cible', element: 'activite_maroc', extrait: 'éditeur de logiciels' },
      { partie: 'cible', element: 'ca_monde', extrait: 'texte inventé absent de la fiche' },
      { partie: 'autre', element: 'droit', extrait: 'Gamma SARL' },
      { partie: 'cible', element: 'closing', extrait: 'Le closing interviendra à la levée des conditions suspensives' },
      { partie: 'operation', element: 'procedure', extrait: 'Gamma SARL' },
    ] } }] }) }; };
  const { default: handler, SURLIGNAGE_FICHE } = await import('../api/coherence.js');
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType: 'fiche', text: texteFiche, coherence: true, surlignage: true } }, res);
  const system = Array.isArray(sent.system) ? sent.system.map(b => b.text).join('') : sent.system;
  assert.ok(system.includes(SURLIGNAGE_FICHE.trim().slice(0, 40)));
  assert.ok(sent.tools[0].input_schema.required.includes('surlignages'));
  assert.deepEqual(res.body.surlignages.map(x => x.element), ['droit', 'groupe', 'ca_maroc', 'activite_maroc', 'closing']);
  assert.equal(res.body.surlignages[4].partie, 'operation', 'le closing relève de l’opération');
  assert.ok(SURLIGNAGE_FICHE.includes('closing'));
  assert.equal(res.body.observations.length, 1);
  // Surlignage seul : aucune observation gardée ; sans surlignage, l'outil n'en parle pas.
  await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType: 'fiche', text: texteFiche, coherence: false, surlignage: true } }, res);
  assert.equal(res.body.observations.length, 0);
  assert.equal(res.body.surlignages.length, 5);
  await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType: 'fiche', text: texteFiche } }, res);
  globalThis.fetch = saved;
  assert.ok(!('surlignages' in sent.tools[0].input_schema.properties));
  assert.deepEqual(res.body.surlignages, []);
});

test('séquence précédée du repère de saut de page : coupée aux bornes, repère gardé une fois', () => {
  const doc = '<w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:lastRenderedPageBreak/><w:t>Elle est active dans la fabrication, presque exclusivement pour les véhicules.</w:t></w:r></w:p></w:body>';
  const r = surligner(doc, ['active dans la fabrication']);
  assert.equal(r.poses, 1);
  assert.equal((r.xml.match(/<w:lastRenderedPageBreak\/>/g) || []).length, 1);
  assert.ok(r.xml.indexOf('<w:lastRenderedPageBreak/>') < r.xml.indexOf('Elle est '));
  const surligne = [...r.xml.matchAll(/<w:r>(<w:rPr>[\s\S]*?<\/w:rPr>)[\s\S]*?<w:t[^>]*>([^<]*)<\/w:t><\/w:r>/g)].filter(m => /highlight/.test(m[1])).map(m => m[2]);
  assert.deepEqual(surligne, ['active dans la fabrication']);
});
