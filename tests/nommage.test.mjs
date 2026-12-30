// Nom des fichiers tiré du document (src/nommage.js), sans appel au modèle. Sociétés fictives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { typeDuDocument, operationDe, nomCourt, nomUsuel, partiesDe, groupesDe, operationDesParties, nomDocument, nomSur, nomUnique } from '../src/nommage.js';

const FR = `Communiqué du Conseil de la concurrence relatif au projet de concentration économique concernant la prise, par la société « Alphatex UK Limited », du contrôle exclusif de la société « Betacorp, Inc. »
Noms des entreprises et groupes concernés :
L’acquéreur : la société « Alphatex UK Limited » (groupe « Omega ») ;
La cible : la société « Betacorp, Inc. » (Sigma).
Nature de l'opération :
Prise de contrôle exclusif.`;
const AR = `بلاغ لمجلس المنافسة متعلـق بتبليغ مشروع عملية تركيز اقتصادي
أسماء المقاولات والمجموعات التي تنتمي إليها:
الجهة المقتنية: شركة "Alphatex UK Limited" ("Omega")؛
الشركة المستهدفة: شركة "Betacorp, Inc." (مجموعة "Sigma").
طبيعة العملية:
تولي المراقبة الحصرية`;
const nom = t => { const type = typeDuDocument(t); return nomDocument(type, operationDe(t, type), '2026-12-30'); };

test('communiqués FR et AR : format de Simo, groupe entre parenthèses de préférence', () => {
  assert.equal(nom(FR), 'CPresse_POCé Omega & Sigma FR 30-12-2026');
  assert.equal(nom(AR), 'CPresse_POCé Omega & Sigma AR 30-12-2026');
  assert.equal(nomDocument('cp_fr', 'Brookfield & PGP Glass'), 'CPresse_POCé Brookfield & PGP Glass FR');
});
test('parenthèse qui n’est pas un groupe ; groupe repris pour la fiche du même dossier', () => {
  const t = p => `Communiqué\nNoms des entreprises et groupes concernés :\nL’acquéreur : la société « Alphatex Bidco Limited » (${p}) ;\nLa cible : « Beta SA ».\nNature de l’opération`;
  for (const p of ['l’« Acquéreur »', '60 %', 'SARL', 'société de droit anglais']) assert.equal(operationDe(t(p), 'cp_fr'), 'Alphatex & Beta', p);
  const cp = partiesDe(t('Cinq'), 'cp_fr'), fiche = partiesDe('Fiche de synthèse\nObjet de l’opération\nLa prise par la société « Alphatex Bidco Limited » du contrôle de la société « Beta SA »\nNature de l’opération', 'fiche');
  assert.equal(operationDesParties(fiche), 'Alphatex & Beta');
  assert.equal(operationDesParties(fiche, groupesDe([fiche, cp])), 'Cinq & Beta');
});
test('nom d’usage : mots de structure retirés, jamais un nom vide', () => {
  for (const [a, b] of [['Audax Management Company, LLC', 'Audax'], ['PGP Glass Private Limited', 'PGP Glass'], ['SISU AcquisitionCo., Inc.', 'SISU'], ['Groupe Atlas SA', 'Atlas'], ['Holding', 'Holding'], ['Brookfield Corporation', 'Brookfield']]) assert.equal(nomUsuel(a), b);
});
test('plusieurs acquéreurs et cibles, un par ligne ; liste trop longue abrégée', () => {
  const t = (a, b) => `Communiqué\nNoms des entreprises et groupes concernées :\nLes acquéreurs : - la société « ${a} » ;\n- la société « Gamma LP ».\nLes cibles          : - « ${b} » ;\n- « Delta SARL »\nNature de l'opération`;
  assert.equal(operationDe(t('Alpha LLC', 'Beta SA'), 'cp_fr'), 'Alpha, Gamma & Beta, Delta');
  assert.equal(operationDe(t('A'.repeat(50), 'B'.repeat(40)), 'cp_fr'), `${'A'.repeat(50)} et autres & ${'B'.repeat(40)} et autres`);
});
test('titre seul : « par A du contrôle de B » et « contrôle de B par A »', () => {
  for (const t of ['la prise, par la société « A1 », du contrôle exclusif de la société « B1 »', 'la prise de contrôle conjoint des sociétés « B1 » par la société « A1 »', 'la prise de contrôle exclusif par la société « A1 » de l’activité de la société « B1 »'])
    assert.equal(operationDe('Communiqué relatif au projet de concentration concernant ' + t, 'cp_fr'), 'A1 & B1', t);
  for (const t of ['تولي شركة «A1» المراقبة الحصرية لشركة «B1»', 'تولي المراقبة المشتركة لشركة «B1» من طرف شركة «A1»'])
    assert.equal(operationDe('مشروع عملية تركيز اقتصادي يخص ' + t, 'cp_ar'), 'A1 & B1', t);
});
test('fiche : objet de l’opération, à défaut présentation des parties', () => {
  const objet = 'Fiche de synthèse de l’opération\nObjet de l’opération\nLa prise par la société « Alpha SA » du contrôle exclusif de la société « Beta SA », à travers l’acquisition de 100% du capital de « Holding X »\nNature de l’opération\nContrôle exclusif';
  assert.equal(nom(objet), 'Fiche de synthèse_POCé Alpha & Beta 30-12-2026');
  assert.equal(nom('Fiche de synthèse\nObjet de l’opération\nPrise de contrôle\nNature de l’opération\nAcquéreur : « ALPHA »\nCible : « BETA »'), 'Fiche de synthèse_POCé ALPHA & BETA 30-12-2026');
});
test('nom écrit sans guillemets', () => {
  assert.equal(operationDe('Communiqué\nNoms des entreprises et groupes concernés :\nL’acquéreur : la société Alpha SA ;\nLa cible : la société Beta SARL.\nNature de l’opération', 'cp_fr'), 'Alpha & Beta');
});
test('rien d’inventé : document non reconnu ou sans parties', () => {
  assert.equal(typeDuDocument('Rapport d’instruction\nFiche de synthèse'), null);
  assert.equal(typeDuDocument('الموضوع : طلب معلومات\nسلام تام'), null);
  assert.equal(nom('Communiqué\nTexte sans société.'), '');
});
test('formes juridiques retirées seulement en fin de nom', () => {
  for (const [a, b] of [['SISU AcquisitionCo., Inc.', 'SISU AcquisitionCo'], ['Grupo Garcia, S.L.', 'Grupo Garcia'], ['A-Ware Food Group B.V', 'A-Ware Food Group'], ['SA Atlas', 'SA Atlas'], ['Visa', 'Visa'], ['Capital Partners LP.', 'Capital Partners']]) assert.equal(nomCourt(a), b);
});
test('caractères interdits sous Windows et doublons', () => {
  assert.equal(nomSur('CP FR - A/S: "X"? '), 'CP FR - A S X');
  const pris = new Set();
  assert.deepEqual(['CP FR - A', 'cp fr - a', 'CP FR - A'].map(n => nomUnique(n, pris)), ['CP FR - A', 'cp fr - a (2)', 'CP FR - A (3)']);
});
