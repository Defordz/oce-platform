// Fichiers acceptés, points à vérifier en commentaires, rapport des écarts en Word, archive, messages.
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { lireWord } from '../src/lectureWord.js';
import { pointsEnCommentaires, ecranSeulement } from '../src/pointsAVerifier.js';
import { addComments } from '../src/wordComments.js';
import { documentEcarts, wordEcarts } from '../src/rapportEcarts.js';
import { nomSur, nomUnique } from '../src/archive.js';
import { messageErreur, duree } from '../src/messages.js';
import { demandeDeRevision } from '../api/assistant-consigne.js';
import { controler } from '../lib/consignesControle.js';

const fichier = octets => ({ arrayBuffer: async () => Uint8Array.from(octets).buffer });
const p = t => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;

test('seul un Word lisible est accepté, avec un message qui dit quoi faire', async () => {
  await assert.rejects(lireWord(fichier([0x25, 0x50, 0x44, 0x46])), /\.docx/);
  await assert.rejects(lireWord(fichier([0xd0, 0xcf, 0x11, 0xe0])), /Enregistrer sous/);
  const zip = new JSZip(); zip.file('word/document.xml', `<w:document><w:body>${p('Un &amp;  deux')}${p('')}${p('trois')}</w:body></w:document>`);
  const octets = await zip.generateAsync({ type: 'uint8array' });
  assert.equal((await lireWord(fichier(octets))).texte, 'Un & deux\ntrois');
  const vide = new JSZip(); vide.file('word/document.xml', '<w:document><w:body/></w:document>');
  await assert.rejects(lireWord(fichier(await vide.generateAsync({ type: 'uint8array' }))), /aucun texte/);
});
test('points à vérifier : ancrés sur le passage cité, ou au début sans mention', () => {
  const points = [{ message: '« Société Cèdre » : immatriculation non indiquée.' }, { kind: 'date', message: "Mention de la date introuvable : \u206817 دجنبر\u2069." }];
  const c = pointsEnCommentaires(points, 'Titre\nLa Société Cèdre est active.');
  assert.deepEqual(c.map(x => [x.extrait, x.general]), [['Société Cèdre', false], ['', true]]);
  assert.doesNotMatch(c[1].texte, /[\u2066-\u2069]/);
  const documentXml = `<w:body>${p('Titre')}${p('La Société Cèdre est active.')}</w:body>`;
  const r = addComments({ documentXml, commentsXml: null, relsXml: '<Relationships></Relationships>', contentTypesXml: '<Types></Types>', comments: c });
  assert.equal(r.nonLocalises, 0);
  assert.doesNotMatch(r.commentsXml, /non localisé/);
  assert.match(r.documentXml.split('</w:p>')[1], /commentReference/);
});
test('les incidents de traitement et les remarques de fiche restent à l’écran', () => {
  for (const kind of ['langue', 'verification', 'fiche']) assert.ok(ecranSeulement({ kind }));
  for (const kind of ['date', 'grille', 'formule', undefined]) assert.ok(!ecranSeulement({ kind }));
});
test('rapport des écarts : Word valide, arabe de droite à gauche, caractères protégés', async () => {
  const r = { nomFr: 'a.docx', nomAr: 'b.docx', ecarts: [{ category: 'date', fr: '27 avril & 2026', ar: 'شركة Alphatex يوم 26 أبريل', note: 'Dates <différentes>' }], resume: '' };
  const xml = documentEcarts(r);
  assert.match(xml, /27 avril &amp; 2026/); assert.match(xml, /Dates &lt;différentes&gt;/); assert.match(xml, /<w:bidi\/>/);
  assert.match(xml, /<w:szCs w:val="21"\/><\/w:rPr><w:t xml:space="preserve">Alphatex</, 'nom latin hors orientation arabe');
  assert.match(documentEcarts({ ...r, ecarts: [] }), /Aucun écart relevé/);
  const zip = await JSZip.loadAsync(await wordEcarts(r, 'uint8array'));
  for (const f of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels']) assert.ok(zip.file(f), f);
});
test('archive : noms sûrs et sans doublon', () => {
  assert.equal(nomSur('A / B : "C"?.'), 'A B C');
  const pris = new Set();
  assert.deepEqual(['a.docx', 'A.docx', 'a.docx'].map(n => nomUnique(n, pris)), ['a.docx', 'A (2).docx', 'a (3).docx']);
});
test('messages d’erreur en français, avec la marche à suivre', () => {
  for (const [e, s] of [['Overloaded', 529], ['Failed to fetch', 0], ['HTTP 500', 500], ['', 504]]) assert.match(messageErreur(e, s), /Réessayer/);
  assert.match(messageErreur('x', 401), /mot de passe/);
  assert.equal(duree(75), '1 min 15 s');
});
test('réviser une consigne : la fiche complète est transmise et ne se heurte pas à elle-même', () => {
  const c = { code: 'F-90', doctype: 'cp_fr', category: 'FORME', mode: 'regex', label: 'x', text: 'Règle', examples: '✗ aa → ✓ bb', regex: [{ find: 'aa', replace: 'bb', flags: 'g' }] };
  const t = demandeDeRevision(c);
  assert.match(t, /F-90/); assert.match(t, /"find":"aa"/);
  assert.deepEqual(controler([c], { ...c, regex: [{ find: 'aa', replace: 'cc', flags: 'g' }] }), []);
});
