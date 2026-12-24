// Reconnaissance des documents déposés (langue, type, dossier), sans appel au modèle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reconnaitre, regrouper, typesPour, TYPES } from '../src/reconnaissance.js';

const FR = (a, b) => `Communiqué\nLe Conseil de la concurrence met à la disposition du public un résumé du projet de concentration entre ${a} et ${b}.`;
const AR = (a, b) => `بلاغ لمجلس المنافسة\nتوصل مجلس المنافسة بتبليغ مشروع عملية تركيز اقتصادي بين شركة ${a} وشركة ${b}`;
const doc = (nom, texte) => ({ id: nom, nom, texte, ...reconnaitre(texte, nom) });
const plan = docs => regrouper(docs).map(g => g.docs.map(d => d.nom).sort()).sort((a, b) => (a[0] < b[0] ? -1 : 1));

test('langue et type d’après l’en-tête', () => {
  const cas = [
    ['cp_fr', FR('Alphatex', 'Betacorp')], ['cp_ar', AR('Alphatex', 'Betacorp')],
    ['cp_ar', 'بـــلاغ\nيضع المجلس رهن إشارة العموم ملخصا'], ['decision_ar', 'قرار لمجلس المنافسة عدد 12/ق/2026'],
    ['lettre_ar', 'إلى السيد المدير العام\nالموضوع: طلب معلومات\nسلام تام بوجود مولانا الإمام'],
    ['lettre_fr', 'Objet : demande de renseignements\nMonsieur le Directeur général,'],
    ['fiche', 'Fiche de synthèse\nOpération de concentration'], ['rapport', "Rapport d’instruction\nProjet de prise de contrôle"],
  ];
  for (const [type, texte] of cas) assert.equal(reconnaitre(texte).type, type, texte.slice(0, 30));
});
test('nom du fichier en recours, sinon type à choisir', () => {
  assert.equal(reconnaitre('Texte sans repère', 'Fiche_Atlas.docx').type, 'fiche');
  assert.deepEqual(reconnaitre('Texte sans repère', 'divers.docx'), { langue: 'fr', type: null });
});
test('un document arabe ne peut pas recevoir un type français', () => {
  assert.ok(typesPour('ar').every(t => TYPES[t].langue === 'ar') && !typesPour('ar').includes('cp_fr'));
});
test('dossiers : versions rapprochées par les noms des sociétés, quel que soit l’ordre', () => {
  const docs = [doc('b_ar.docx', AR('Gammalog', 'Deltafin')), doc('a_fr.docx', FR('Alphatex', 'Betacorp')), doc('b_fr.docx', FR('Gammalog', 'Deltafin')), doc('a_ar.docx', AR('Alphatex', 'Betacorp')),
    doc('fiche_a.docx', 'Fiche de synthèse\nAlphatex acquiert Betacorp')];
  const attendu = [['a_ar.docx', 'a_fr.docx', 'fiche_a.docx'], ['b_ar.docx', 'b_fr.docx']];
  assert.deepEqual(plan(docs), attendu);
  assert.deepEqual(plan(docs.slice().reverse()), attendu);
  assert.equal(regrouper(docs)[0].titre, 'Alphatex / Betacorp');
});
test('dossiers : communiqués sans nom latin en arabe, réunis seulement s’ils sont seuls', () => {
  const sans = 'بلاغ لمجلس المنافسة\nشركة أطلس وشركة الأرز';
  assert.equal(plan([doc('x.docx', FR('Atlasbois', 'Cedria')), doc('y.docx', sans)]).length, 1);
  assert.equal(plan([doc('x.docx', FR('Atlasbois', 'Cedria')), doc('z.docx', FR('Rifmetal', 'Ouedia')), doc('y.docx', sans)]).length, 3);
  assert.equal(plan([doc('x.docx', FR('Atlasbois', 'Cedria')), doc('y.docx', AR('Rifmetal', 'Ouedia'))]).length, 2, 'noms différents');
});
test('dossiers : jamais deux communiqués français ensemble', () => {
  assert.equal(plan([doc('v1.docx', FR('Alphatex', 'Betacorp')), doc('v2.docx', FR('Alphatex', 'Betacorp'))]).length, 2);
});
