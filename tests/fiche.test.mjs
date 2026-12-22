// Fiches de synthèse : contrôles sans modèle (src/fiche.js) et relectures du serveur (docType « fiche »).
// Les fiches de test sont fictives : elles reproduisent la forme des fiches du Conseil.
import test from 'node:test';
import assert from 'node:assert/strict';
import { controlesFiche, lireFiche, lireNombre, reancrerOmission } from '../src/fiche.js';

process.env.APP_PASSWORD = 'essai';

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const P = (t, rpr = '') => `<w:p><w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`;
const cellule = contenu => `<w:tc><w:tcPr/>${Array.isArray(contenu) ? contenu.map(c => (c.startsWith('<w:') ? c : P(c))).join('') : P(contenu)}</w:tc>`;
const ligne = cells => `<w:tr>${cells.map(cellule).join('')}</w:tr>`;
const tableau = rows => `<w:tbl><w:tblPr/>${rows.map(ligne).join('')}</w:tbl>`;
const doc = (entete, rows) => `<w:document><w:body>${entete.map(t => P(t)).join('')}${tableau(rows)}<w:sectPr/></w:body></w:document>`;

const PARTS = tableau([
  ['', '2024', 'S1 2025'],
  ['Marché de l’outsourcing (MMAD)', '26 219', '13 386'],
  ['Alpha', '0,3 %', '0,4 %'],
  ['Groupe acquéreur', '10,10 %', '8,30 %'],
  ['Part de marché combinée', '10,4 %', '8,9 %'],
]);
const ENTETE = ['Fiche de synthèse de l’opération de concentration économique', 'Rapporteur fictif', 'Numéro d’enregistrement : .159/OCE/26', 'Date d’enregistrement : 06/ aout / 2026',
  'Ce dossier a fait l’objet d’une demande de procédure accélérée-simplifiée formulée dans la lettre de notification en date du 6 août 2026'];
const LIGNES = (appreciation, extra = {}) => [
  ['Objet de l’opération', 'La prise par la société « Alpha SA » du contrôle exclusif de la société « Beta SA », à travers l’acquisition de 100% de son capital social'],
  ['Nature de l’opération', 'La prise de contrôle exclusif'],
  ['Les entreprises concernées', 'Acquéreur', ['Acquéreur : « ALPHA »', 'Alpha SA est une société anonyme au capital social de 230.300.000,00 dirhams.',
    extra.conversion || 'CA mondial : 81 810 780 457 euros, soit 879 956 754 595 dirhams ;',
    'CA Maroc : 20 242 322 euros, soit 217 726 415 dirhams (taux de change moyen 2024 retenu par la notification : 1 euro = 10,756 dirhams) ;']],
  // Cellule de libellé fusionnée : vide sur la ligne de la cible.
  ['', 'Cible', ['Cible : « BETA »', 'Beta est détenue à 99,25 % par M. X.', extra.ca || 'CA Maroc : 59 791 526,87 dirhams.']],
  ['Marché(s) concerné(s) définis par les parties', 'Marché de produits : services d’externalisation.'],
  ['Part de marché des parties', ['Les parts déclarées sont les suivantes :', PARTS, 'La part combinée reste inférieure à 25 %.']],
  ['Appréciation préliminaire du Rapporteur', appreciation],
];

test('lecture : tableaux imbriqués, cellule de libellé fusionnée, en-tête', () => {
  const f = lireFiche(doc(ENTETE, LIGNES(['Absence d’effets horizontaux.', 'Avis favorable pour la procédure accélérée.'])));
  assert.equal(f.principal.length, 7);
  assert.equal(f.tableaux.length, 2);
  assert.equal(f.entete.length, 5);
  assert.ok(f.paragraphes.includes('Part de marché combinée'));
  assert.equal(lireNombre('230.300.000,00'), 230300000);
  assert.equal(lireNombre('2.282,7'), 2282.7);
  assert.equal(lireNombre('2 157 381 874,15'), 2157381874.15);
  assert.equal(lireNombre('9,3472'), 9.3472);
});

test('chiffres : ligne combinée, conversion au mauvais taux, unité invraisemblable', () => {
  const r = controlesFiche({ documentXml: doc(ENTETE, LIGNES(['Avis favorable pour la procédure accélérée.'], {
    conversion: 'Le prix d’achat s’élève à 4 260 000 000 euros, soit 39 153 660 000 dirhams ;',
    ca: 'CA Maroc : 144 708 millions de dirhams. Le CA mondial atteint 10 209 millions d’euros.',
  })) });
  const textes = r.observations.map(o => o.observation);
  // 0,4 % + 8,30 % = 8,70 % et non 8,9 % ; la colonne 2024 est juste.
  assert.ok(textes.some(t => /^S1 2025 : 0,4 % \+ 8,30 % = 8,70 %, pas 8,9 %\. À corriger\.$/.test(t)), textes.join('\n'));
  assert.ok(!textes.some(t => /^2024 :/.test(t)));
  // 39 153 660 000 / 4 260 000 000 = 9,191, alors que la fiche retient 10,756.
  assert.ok(textes.some(t => /^Converti à 9,191, alors que la fiche retient 10,756 dirhams pour 1 euro \(cela donnerait 45 820 560 000 dirhams\)\. Quel taux retenir \?$/.test(t)), textes.join('\n'));
  assert.ok(!textes.some(t => /20 242 322/.test(t)));
  // 144 708 millions signalé, 10 209 millions non.
  assert.ok(textes.some(t => /^144 708 millions, cela fait 144 708 000 000 dirhams : l'unité paraît fausse, merci de vérifier\.$/.test(t)));
  // Ton d'un commentaire en marge : bref, sans formule administrative.
  textes.forEach(t => { assert.ok(t.split(/\s+/).length <= 30, t); assert.ok(!/Il convient|Il y a lieu|observation/i.test(t), t); });
  assert.ok(!textes.some(t => /10 209/.test(t)));
  // Chaque observation s'ancre sur un passage réel de la fiche.
  const f = lireFiche(doc(ENTETE, LIGNES([''])));
  r.observations.forEach(o => assert.ok(o.extrait && o.extrait.length <= 200));
  assert.ok(f.paragraphes.length > 10);
});

test('en-tête : numéro et date corrigés, date de notification comparée', () => {
  const r = controlesFiche({ documentXml: doc(ENTETE, LIGNES(['Avis favorable pour la procédure accélérée.'])) });
  assert.ok(r.corrections.some(c => c.original === 'enregistrement : .159/OCE/26' && c.suggested === 'enregistrement : 159/OCE/26'));
  assert.ok(r.corrections.some(c => c.original === 'Date d’enregistrement : 06/ aout / 2026' && c.suggested === 'Date d’enregistrement : 06 / août / 2026'));
  assert.ok(!r.observations.some(o => o.categorie === 'dates'));
  const autre = ENTETE.map(t => t.replace('6 août 2026', '8 août 2026'));
  const r2 = controlesFiche({ documentXml: doc(autre, LIGNES(['Avis favorable pour la procédure accélérée.'])) });
  assert.ok(r2.observations.some(o => o.categorie === 'dates' && o.observation === 'Enregistrée le 6 août, mais la lettre de notification est datée du 8 août. Laquelle est la bonne ?'));
});

test('pourcentages : forme majoritaire de la fiche ; nombres sous deux formes signalés', () => {
  const r = controlesFiche({ documentXml: doc(ENTETE, LIGNES(['Avis favorable pour la procédure accélérée.'])) });
  assert.ok(r.corrections.some(c => c.code === 'FI-03' && c.original === 'de 100% de' && c.suggested === 'de 100 % de'));
  assert.ok(r.avertissements.some(a => /deux formes.*230\.300\.000,00/.test(a.message)));
  // Si « 100% » est la forme la plus employée, rien n'est corrigé.
  const sans = LIGNES(['Avis favorable.']).map(l => l.map(c => (typeof c === 'string' ? c.replace(/(\d) %/g, '$1%') : c)));
  const r2 = controlesFiche({ documentXml: doc(ENTETE, sans).replace(/(\d) %/g, '$1%') });
  assert.ok(!r2.corrections.some(c => c.code === 'FI-03'));
});

test('modèle de fiche : avis final, rubriques, acquéreur et cible', () => {
  const sansAvis = controlesFiche({ documentXml: doc(ENTETE, LIGNES(['Absence d’effets horizontaux.', 'Le closing interviendra après l’autorisation du Conseil.'])) });
  assert.ok(sansAvis.observations.some(o => o.categorie === 'conclusion' && /^Il manque l'avis du rapporteur sur la procédure accélérée demandée/.test(o.observation) && o.extrait.startsWith('Le closing')));
  const avecAvis = controlesFiche({ documentXml: doc(ENTETE, LIGNES(['Absence d’effets horizontaux.', 'Avis favorable pour la procédure accélérée, sous réserve des vérifications ci-dessus.'])) });
  assert.ok(!avecAvis.observations.some(o => o.categorie === 'conclusion'));
  assert.ok(!avecAvis.avertissements.some(a => /cible|acquéreur|Rubrique/.test(a.message)), avecAvis.avertissements.map(a => a.message).join('\n'));
  const incomplete = LIGNES(['Avis favorable.']).filter(l => !/^Nature/.test(l[0]));
  const r = controlesFiche({ documentXml: doc(ENTETE, incomplete) });
  assert.ok(r.avertissements.some(a => /Rubrique absente du tableau : « Nature de l'opération »/.test(a.message)));
});

test('police différente du reste de la fiche signalée', () => {
  const lignes = LIGNES(['Avis favorable pour la procédure accélérée.']);
  const xml = doc(ENTETE, lignes)
    .replace(/<w:r><w:t/g, '<w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/></w:rPr><w:t')
    .replace('<w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/></w:rPr><w:t xml:space="preserve">Avis favorable', '<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr><w:t xml:space="preserve">Avis favorable');
  const r = controlesFiche({ documentXml: xml });
  assert.ok(r.avertissements.some(a => /Police différente du reste de la fiche \(Calibri\) dans 1 paragraphe, dont : « Avis favorable/.test(a.message)));
});

// --- Serveur : relecture de la langue et de la cohérence pour une fiche ---
import SEED_F from '../lib/consignesSeed.js';
import { appliesTo, buildPrompt } from '../api/analyze.js';
const REGLES_FICHE = SEED_F.filter(c => appliesTo(c, 'fiche') && c.doctype !== 'tous');
const appliquer = t => REGLES_FICHE.reduce((x, c) => c.regex.reduce((y, p) => y.replace(new RegExp(p.find, p.flags), p.replace), x), t);

test('fiches : règles fixes du serveur (prise de contrôle, août, numéros de loi), guillemets laissés au navigateur', () => {
  assert.equal(appliquer('la société « Meaban Maroc SARL» et «Beta»'), 'la société « Meaban Maroc SARL» et «Beta»');
  assert.equal(appliquer('Prise du contrôle conjoint ; la prise du contrôle exclusif'), 'Prise de contrôle conjoint ; la prise de contrôle exclusif');
  assert.equal(appliquer('le 6 aout 2026, Aout, about'), 'le 6 août 2026, Août, about');
  assert.equal(appliquer('la loi n°104-12'), 'la loi n° 104-12');
});

test('fiches : prompt de langue propre, modèle Opus 5.6, règles fixes appliquées', async () => {
  const p = buildPrompt({ text: 'x', docType: 'fiche', opts: { forme: true }, consignes: REGLES_FICHE });
  assert.ok(p.system.includes('FICHE DE SYNTHÈSE'));
  assert.ok(p.system.includes('« prise de contrôle » (jamais « prise du contrôle »)'));
  assert.ok(!p.system.includes('controle_societes'));
  process.env.ANTHROPIC_API_KEY = 'k';
  let sent;
  const saved = globalThis.fetch;
  globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'rapport_corrections', input: {
    corrections: [{ original: 'C’est est une société', suggested: 'C’est une société', reason: 'mot doublé', type: 'forme', code: '' }], synthese: 's', score: 7 } }] }) }; };
  const { default: handler } = await import('../api/analyze.js');
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType: 'fiche', opts: { forme: true }, consignes: SEED_F, text: 'C’est est une société.\nLa prise du contrôle exclusif de « Beta SA».' } }, res);
  globalThis.fetch = saved;
  assert.equal(sent.model, 'claude-opus-5-6');
  assert.ok(!('controle_societes' in sent.tools[0].input_schema.properties));
  const c = res.body.corrections.map(x => x.suggested);
  assert.ok(c.some(s => s.includes('C’est une société')));
  assert.ok(c.some(s => /prise de contrôle exclusif/.test(s)));
  assert.ok(!res.body.corrections.some(x => x.code === 'FI-04'));
});

test('fiches : relecture de cohérence propre (consignes, outil, catégories)', async () => {
  process.env.ANTHROPIC_API_KEY = 'k';
  let sent;
  const saved = globalThis.fetch;
  const texte = 'Majorel Africa S.A, société holding pour l’Afrique, détenue à 100 %.\nAvis favorable pour la procédure accélérée.';
  globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'rapport_coherence', input: {
    observations: [{ categorie: 'contradiction', gravite: 'importante', extrait: 'Majorel Africa S.A, société holding pour l’Afrique', extrait_lie: '', observation: "L'acquéreur figure parmi ses propres filiales." }], synthese: 's' } }] }) }; };
  const { default: handler } = await import('../api/coherence.js');
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  await handler({ method: 'POST', headers: { 'x-app-password': 'essai' }, body: { docType: 'fiche', text: texte } }, res);
  globalThis.fetch = saved;
  const system = Array.isArray(sent.system) ? sent.system.map(b => b.text).join('') : sent.system;
  assert.ok(system.includes('FICHE DE SYNTHÈSE'));
  assert.ok(/FICHE DE SYNTHÈSE :/.test(sent.messages[0].content.map ? sent.messages[0].content.map(b => b.text || '').join('') : sent.messages[0].content));
  assert.deepEqual(sent.tools[0].input_schema.properties.observations.items.properties.categorie.enum, ['contradiction', 'chiffres', 'omission', 'conclusion']);
  assert.equal(res.body.observations.length, 1);
  assert.equal(res.body.observations[0].localise, true);
});

test('procédure normale : pas d\'avis attendu ; objet recopié du titre du communiqué signalé', () => {
  // En-tête d'une fiche en procédure normale : deux rapporteurs, numéro en arabe, pas de demande.
  const entete = ['Fiche de synthèse de l’opération de concentration économique', 'Nom (s)/Prénom(s) du (es) rapporteur (e/s) : Monsieur A et Monsieur B',
    'Numéro d’enregistrement : 011/ع.ت.إ/2026', 'Date d’enregistrement : 28 janvier 2026'];
  const lignes = LIGNES(['D’après les éléments communiqués, l’opération ne devrait pas présenter d’enjeux concurrentiels.', 'Le closing est prévu après l’autorisation du Conseil.'])
    .map(l => (/^Objet/.test(l[0]) ? [l[0], 'Communiqué du Conseil de la Concurrence relatif au projet de concentration économique concernant la prise de contrôle conjoint de la société « Beta SA »'] : l));
  const r = controlesFiche({ documentXml: doc(entete, lignes) });
  assert.equal(r.procedure, 'normale');
  assert.ok(!r.observations.some(o => o.categorie === 'conclusion'));
  assert.ok(r.observations.some(o => /^L'objet reprend le titre du communiqué\. Merci de décrire l'opération elle-même/.test(o.observation) && o.extrait.startsWith('Communiqué du Conseil')));
  assert.ok(!r.corrections.some(c => /FI-0[12]/.test(c.code)));
  assert.equal(controlesFiche({ documentXml: doc(ENTETE, LIGNES(['Avis favorable.'])) }).procedure, 'acceleree');
});

test('guillemets corrigés sur tout le passage ; numéro en arabe laissé tel quel (ordre d’affichage)', () => {
  const entete = ['Fiche de synthèse de l’opération de concentration économique',
    'Enregistrement au Secrétariat Général du Conseil de la concurrence : n°/ع.ت.إ/2026  218 du 17 novembre 2026', 'Procédure accélérée'];
  const lignes = LIGNES(['Avis favorable.']).map(l => (/^Objet/.test(l[0]) ? [l[0], 'Prise de contrôle de la société «Senior plc» par « Advent International, L.P.» et « Beta »'] : l));
  const r = controlesFiche({ documentXml: doc(entete, lignes) });
  const g = r.corrections.filter(c => c.code === 'FI-04');
  assert.deepEqual(g.map(c => [c.original, c.suggested]), [['«Senior plc»', '« Senior plc »'], ['« Advent International, L.P.»', '« Advent International, L.P. »']]);
  assert.ok(!r.corrections.some(c => c.code === 'FI-01'));
  assert.equal(r.procedure, 'acceleree');
});

test('procédure simplifiée sollicitée dans l’appréciation : avis du rapporteur attendu', () => {
  const entete = ['Fiche de synthèse de l’opération de concentration économique', 'Rapporteur fictif',
    'Numéro d’enregistrement : 2026/ع.ت.إ/221', 'Date d’enregistrement : 17 novembre 2026'];
  const demande = 'La partie notifiante sollicite l\'application de la procédure simplifiée prévue à l\'article 9 bis du Décret pour le traitement de ce dossier de notification.';
  const r = controlesFiche({ documentXml: doc(entete, LIGNES(['L’opération ne soulève pas de préoccupation.', demande])) });
  assert.equal(r.procedure, 'acceleree');
  assert.ok(r.observations.some(o => o.categorie === 'conclusion' && /^Il manque l'avis du rapporteur/.test(o.observation)));
  assert.ok(!r.corrections.some(c => c.code === 'FI-01'));
  const avecAvis = controlesFiche({ documentXml: doc(entete, LIGNES([demande, 'Avis favorable pour la procédure accélérée.'])) });
  assert.ok(!avecAvis.observations.some(o => o.categorie === 'conclusion'));
  // Une simple mention, sans demande, ne change pas la procédure.
  const mention = controlesFiche({ documentXml: doc(entete, LIGNES(['L’opération ne relève pas de la procédure simplifiée.'])) });
  assert.equal(mention.procedure, 'normale');
});

test('cohérence des fiches : le plus grave d\'abord, partie absente dite sans atténuation, manques regroupés', async () => {
  const { SYSTEM_FICHE } = await import('../api/coherence.js');
  assert.ok(SYSTEM_FICHE.includes("être bref ne veut pas dire atténuer"));
  assert.ok(SYSTEM_FICHE.includes("La cible n'est pas présentée"));
  assert.ok(SYSTEM_FICHE.includes('Regroupe en un seul commentaire tout ce qui manque dans une même partie'));
  assert.ok(/autre société que celle de l'objet.*dis-le en premier/s.test(SYSTEM_FICHE));
});

test('omission placée sur la nature de l’opération : déplacée sur l’objet', () => {
  const r = controlesFiche({ documentXml: doc(ENTETE, LIGNES(['Avis favorable pour la procédure accélérée.'])) });
  assert.equal(r.ancres.nature, 'La prise de contrôle exclusif');
  assert.ok(r.ancres.objet.startsWith('La prise par la société « Alpha SA »'));
  const date = { categorie: 'omission', gravite: 'a_verifier', extrait: 'La prise de contrôle exclusif', extrait_lie: '', observation: "La date de réalisation prévue de l'opération n'est pas indiquée.", localise: true };
  assert.equal(reancrerOmission(date, r.ancres).extrait, r.ancres.objet);
  // Une contradiction sur le type de contrôle reste sur la nature ; une omission ailleurs ne bouge pas.
  assert.equal(reancrerOmission({ ...date, categorie: 'contradiction' }, r.ancres).extrait, 'La prise de contrôle exclusif');
  assert.equal(reancrerOmission({ ...date, extrait: 'CA Maroc : 59 791 526,87 dirhams.' }, r.ancres).extrait, 'CA Maroc : 59 791 526,87 dirhams.');
});

test('passage de la procédure accélérée à surligner', async () => {
  const { passageProcedure } = await import('../src/fiche.js');
  assert.equal(passageProcedure(['Ce dossier a fait l’objet d’une demande de procédure accélérée-simplifiée formulée dans la lettre de notification en date du 5 août 2026']), 'demande de procédure accélérée-simplifiée');
  assert.equal(passageProcedure(['Rapporteur fictif'], ['La partie notifiante sollicite l\'application de la procédure simplifiée prévue à l\'article 9 bis du Décret.']), 'sollicite l\'application de la procédure simplifiée');
  assert.equal(passageProcedure(['Procédure accélérée']), 'Procédure accélérée');
  assert.equal(passageProcedure(['Rapporteur fictif'], ['L’opération ne relève pas de la procédure simplifiée.', 'Avis favorable pour la procédure accélérée.']), '');
  const r = controlesFiche({ documentXml: doc(ENTETE, LIGNES(['Avis favorable pour la procédure accélérée.'])) });
  assert.equal(r.procedure, 'acceleree');
  assert.ok(r.ancres.procedure && /procédure accélérée/i.test(r.ancres.procedure));
});
