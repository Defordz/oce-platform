// Référentiel des consignes : expressions régulières valides, codes uniques,
// et fusion automatique des révisions dans le store.
import test from 'node:test';
import assert from 'node:assert/strict';
import seed from '../lib/consignesSeed.js';

test('codes uniques', () => { const codes = seed.map(c => c.code); assert.equal(new Set(codes).size, codes.length); });
test('expressions régulières compilables', () => {
  for (const c of seed) for (const r of (c.regex || [])) assert.doesNotThrow(() => new RegExp(r.find, r.flags || 'g'), `${c.code} : ${r.find}`);
});
test('champs obligatoires', () => { for (const c of seed) assert.ok(c.code && c.label && c.text && c.doctype && c.category && c.mode, c.code); });
test('fusion du référentiel : par contenu, sans toucher aux consignes de l\'utilisateur', async () => {
  const { mergeSeed } = await import('../lib/consignesStore.js');
  const { empreinte } = await import('../lib/consignesHash.js');
  const v1 = { code: 'A', text: 'ancien' }, v2 = { code: 'A', text: 'révisé' };
  const stored = [{ ...v1, active: false }, { code: 'PERSO', text: 'utilisateur' }, { code: 'C', text: 'retouché par l\'utilisateur' }];
  const ref = [v2, { code: 'B', text: 'nouveau' }, { code: 'C', text: 'référentiel' }, { code: 'D', text: 'supprimée par l\'utilisateur' }];
  const emp = { A: [empreinte(v1), empreinte(v2)], C: [empreinte(ref[2])] };
  const { list, changed } = mergeSeed(stored, ref, ['A', 'C', 'D'], emp);
  assert.deepEqual(changed, ['A', 'B']);
  assert.equal(list.find(c => c.code === 'A').text, 'révisé');
  assert.equal(list.find(c => c.code === 'A').active, false, "l'état inactif choisi par l'utilisateur est conservé");
  assert.equal(list.find(c => c.code === 'C').text, "retouché par l'utilisateur");
  assert.ok(list.find(c => c.code === 'PERSO'));
  assert.ok(!list.some(c => c.code === 'D'), 'une consigne supprimée ne revient pas');
  assert.deepEqual(mergeSeed(list, ref, ['A', 'B', 'C', 'D'], emp).changed, []);
});
test('empreintes à jour (sinon : node scripts/empreintes.mjs)', async () => {
  const { empreinte } = await import('../lib/consignesHash.js');
  const { default: connues } = await import('../lib/consignesEmpreintes.js');
  assert.deepEqual(seed.filter(c => !(connues[c.code] || []).includes(empreinte(c))).map(c => c.code), []);
});
test('contrôle : ni doublon ni contradiction dans le référentiel, et les deux sont détectés', async () => {
  const { controler } = await import('../lib/consignesControle.js');
  assert.deepEqual(controler(seed), []);
  const base = { doctype: 'cp_ar', category: 'FORME', mode: 'regex', label: 'x' };
  const sarl = seed.find(c => c.code === 'A-12');
  assert.equal(controler(seed, { ...sarl, code: 'A-99' })[0].genre, 'doublon');
  const inverse = { ...base, code: 'A-98', text: 'sans article', examples: '', regex: [{ find: 'ذات المسؤولية المحدودة', replace: 'ذات مسؤولية محدودة', flags: 'g' }] };
  assert.ok(controler(seed, inverse).some(a => a.genre === 'contradiction' && a.codes.includes('A-12')));
  assert.deepEqual(controler(seed, { ...inverse, doctype: 'cp_fr' }), [], 'autre type de document');
});

test('F-19 et A-15 (essai VW / Gotion)', async () => {
  const { applyRules } = await import('../api/analyze.js');
  const f = t => applyRules(t, 'cp_fr', seed.filter(c => c.code === 'F-19'));
  assert.equal(f('société de droit marocain inscrite au registre du commerce de Rabat'), 'société de droit marocain immatriculée au Registre du Commerce de Rabat');
  assert.equal(f('immatriculée au registre du commerce du tribunal'), 'immatriculée au Registre du Commerce du tribunal');
  assert.equal(f('immatriculée au Registre du commerce et des sociétés du Luxembourg'), 'immatriculée au Registre du commerce et des sociétés du Luxembourg');
  const a = t => applyRules(t, 'cp_ar', seed.filter(c => c.code === 'A-15'));
  assert.equal(a('القطاع الاقتصادي المعني:\nقطاع صناعة السيارات.'), 'القطاعات الاقتصادية المعنية:\nقطاع صناعة السيارات.');
  assert.equal(a('يهم القطاع الاقتصادي المعني بالعملية'), 'يهم القطاع الاقتصادي المعني بالعملية');
});

test('A-16 : SAS = « شركة أسهم مبسطة »', async () => {
  const { applyRules } = await import('../api/analyze.js');
  const a = t => applyRules(t, 'cp_ar', seed.filter(c => c.code === 'A-16'));
  assert.equal(a('وهي شركة مساهمة مبسطة خاضعة للقانون المغربي'), 'وهي شركة أسهم مبسطة خاضعة للقانون المغربي');
  assert.equal(a('بشركة المساهمة المبسطة'), 'بشركة أسهم مبسطة');
  assert.equal(a('شركات المساهمة المبسطة'), 'شركات أسهم مبسطة');
  assert.equal(a('وهي شركة مساهمة خاضعة للقانون الألماني'), 'وهي شركة مساهمة خاضعة للقانون الألماني');
});

test('DEC-F-09 : SAS = « شركة أسهم مبسطة » dans les décisions', async () => {
  const { applyRules } = await import('../api/analyze.js');
  const d = t => applyRules(t, 'decision_ar', seed.filter(c => c.code === 'DEC-F-09'));
  assert.equal(d('وهي شركة مساهمة مبسطة خاضعة للقانون الفرنسي'), 'وهي شركة أسهم مبسطة خاضعة للقانون الفرنسي');
  assert.equal(d('شركة المساهمة المبسطة'), 'شركة أسهم مبسطة');
  assert.equal(d('وهي شركة مساهمة خاضعة للقانون المغربي'), 'وهي شركة مساهمة خاضعة للقانون المغربي');
});

test('A-12, DEC-F-03 et LA-SARL : SARL = « شركة ذات المسؤولية المحدودة », avec article', async () => {
  const { applyRules, runRegexPass, harmonizeWithRules } = await import('../api/analyze.js');
  for (const [code, docType] of [['A-12', 'cp_ar'], ['DEC-F-03', 'decision_ar'], ['LA-SARL', 'lettre_ar']]) {
    const regles = seed.filter(c => c.code === code);
    assert.equal(regles.length, 1, code);
    const a = t => applyRules(t, docType, regles);
    assert.equal(a('وهي شركة ذات مسؤولية محدودة خاضعة للقانون المغربي'), 'وهي شركة ذات المسؤولية المحدودة خاضعة للقانون المغربي');
    assert.equal(a('بشركة ذات  مسؤولية محدودة ذات شريك وحيد'), 'بشركة ذات المسؤولية المحدودة ذات الشريك الوحيد');
    assert.equal(a('شركة ذات المسؤولية محدودة'), 'شركة ذات المسؤولية المحدودة');
    assert.equal(a('وهي شركة محدودة المسؤولية خاضعة للقانون المغربي'), 'وهي شركة ذات المسؤولية المحدودة خاضعة للقانون المغربي');
    assert.equal(a('لشركة محدودة المسؤولية'), 'لشركة ذات المسؤولية المحدودة');
    // Forme correcte, nom défini, pluriel et « بشريك وحيد » : inchangés.
    for (const t of ['وهي شركة ذات المسؤولية المحدودة ذات الشريك الوحيد', 'للشركة ذات المسؤولية المحدودة', 'الشركات ذات المسؤولية المحدودة', 'شركة ذات المسؤولية المحدودة بشريك وحيد']) assert.equal(a(t), t);
    assert.equal(runRegexPass({ text: 'شركة "Beta"، شركة ذات المسؤولية المحدودة.', docType, consignes: regles }).length, 0);
    const corr = runRegexPass({ text: 'شركة "Alpha Maroc"، شركة ذات مسؤولية محدودة خاضعة للقانون المغربي.', docType, consignes: regles });
    assert.equal(corr.length, 1);
    assert.match(corr[0].suggested, /ذات المسؤولية المحدودة$/);
    // Une suggestion du modèle qui retirerait l'article est ramenée à la règle.
    const h = harmonizeWithRules([{ original: 'شركة ذات المسؤوليه المحدودة', suggested: 'شركة ذات مسؤولية محدودة' }], docType, regles);
    assert.equal(h[0].suggested, 'شركة ذات المسؤولية المحدودة');
  }
  // Garde-fou : aucune consigne arabe ne doit plus retirer l'article (inversion du 03/12/2026).
  for (const c of seed) for (const r of (c.regex || [])) assert.ok(!/ذات مسؤولية محدودة/.test(r.replace || ''), `${c.code} retire l'article de la SARL`);
  assert.match(seed.find(c => c.code === 'T-02').text, /شركة ذات المسؤولية المحدودة/);
  // Toutes les consignes actives réunies, par type de document arabe : la forme correcte reste intacte.
  for (const dt of ['cp_ar', 'decision_ar', 'lettre_ar']) {
    const toutes = seed.filter(c => c.active !== false);
    for (const t of ['وهي شركة ذات المسؤولية المحدودة خاضعة للقانون المغربي، يقع مقرها الاجتماعي بالدار البيضاء.', 'المراقبة الحصرية للشركة ذات المسؤولية المحدودة "Beta".', 'وهي شركة ذات المسؤولية المحدودة ذات الشريك الوحيد.'])
      assert.ok(applyRules(t, dt, toutes).includes('ذات المسؤولية المحدودة'), `${dt} : ${t}`);
  }
});

test('A-14 et DEC-F-05 : pays déjà nommé avant « بـ » retiré de la fin de l’adresse', async () => {
  const { applyRules, runRegexPass } = await import('../api/analyze.js');
  for (const code of ['A-14', 'DEC-F-05']) {
    const regles = seed.filter(c => c.code === code), docType = regles[0].doctype;
    const a = t => applyRules(t, docType, regles);
    assert.equal(a('مقرها الرئيسي بالولايات المتحدة الأمريكية بـ Prudential Tower, 800 Boylston Street, Suite 330, Boston, Massachusetts 02199, États-Unis. وهي متخصصة'),
      'مقرها الرئيسي بالولايات المتحدة الأمريكية بـ Prudential Tower, 800 Boylston Street, Suite 330, Boston, Massachusetts 02199. وهي متخصصة');
    assert.equal(a('مقرها الاجتماعي بهولاندا بـ Strawinskylaan 1641, Tower Seven, 1077 XX Amsterdam, Pays-Bas. وهي شركة'),
      'مقرها الاجتماعي بهولاندا بـ Strawinskylaan 1641, Tower Seven, 1077 XX Amsterdam. وهي شركة');
    assert.equal(a('مقرها الاجتماعي في هولندا بـ Herengracht 450, 1017 CA Amsterdam, Pays-Bas، وهي'), 'مقرها الاجتماعي في هولندا بـ Herengracht 450, 1017 CA Amsterdam، وهي');
    // Pays non nommé avant l'adresse : traduit comme avant.
    assert.equal(a('مقرها الاجتماعي بـ 12 rue de la Paix, 75002 Paris, France.'), 'مقرها الاجتماعي بـ 12 rue de la Paix, 75002 Paris, فرنسا.');
    // Autre pays nommé avant : on traduit, on ne retire pas.
    assert.equal(a('مقرها الاجتماعي بفرنسا بـ 5 Hauptstraße, Berlin, Allemagne.'), 'مقرها الاجتماعي بفرنسا بـ 5 Hauptstraße, Berlin, ألمانيا.');
    // Dénomination sociale : jamais touchée.
    assert.equal(a('شركة "Sistemas Avanzados de Tecnologia Maroc"'), 'شركة "Sistemas Avanzados de Tecnologia Maroc"');
    // Une seule correction par adresse (pas de retrait et de traduction superposés).
    const corr = runRegexPass({ text: 'مقرها الرئيسي بالولايات المتحدة الأمريكية بـ 800 Boylston Street, Boston, États-Unis.', docType, consignes: regles });
    assert.equal(corr.length, 1);
    assert.ok(!/États-Unis|الولايات المتحدة الأمريكية$/.test(corr[0].suggested.trim().replace(/\.$/, '')) || !corr[0].suggested.includes('États-Unis'));
    assert.ok(corr[0].original.includes('États-Unis') && !corr[0].suggested.includes('États-Unis') && corr[0].suggested.split('الولايات المتحدة الأمريكية').length <= 2);
  }
});

test('A-17 et DEC-F-10 : totalité du capital = « 100% من رأس المال »', async () => {
  const { applyRules } = await import('../api/analyze.js');
  for (const [code, docType] of [['A-17', 'cp_ar'], ['DEC-F-10', 'decision_ar']]) {
    const a = t => applyRules(t, docType, seed.filter(c => c.code === code));
    assert.equal(a('الاستحواذ على مجموع رأس المال الاجتماعي وحقوق التصويت'), 'الاستحواذ على 100% من رأس المال الاجتماعي وحقوق التصويت');
    assert.equal(a('عبر اقتناء كامل رأسمالها'), 'عبر اقتناء 100% من رأسمالها');
    assert.equal(a('الاستحواذ على جميع أسهم شركة X'), 'الاستحواذ على 100% من أسهم شركة X');
    assert.equal(a('ويحتفظ بمجموع رأس المال'), 'ويحتفظ بنسبة 100% من رأس المال');
    assert.equal(a('يبلغ مجموع رأس المال 10 ملايين درهم'), 'يبلغ مجموع رأس المال 10 ملايين درهم');
    assert.equal(a('على 100% من رأس المال'), 'على 100% من رأس المال');
  }
});

test('DEC-F-11 : visa « حول مشروع التركيز الاقتصادي »', async () => {
  const { applyRules } = await import('../api/analyze.js');
  const regles = seed.filter(c => c.code === 'DEC-F-11');
  const a = s => applyRules(s, 'decision_ar', regles);
  assert.equal(a('وبعد نشر بلاغ مجلس المنافسة حول عملية التركيز الاقتصادي بإحدى الجرائد؛'), 'وبعد نشر بلاغ مجلس المنافسة حول مشروع التركيز الاقتصادي بإحدى الجرائد؛');
  assert.equal(a('وبعد نشر بلاغ مجلس المنافسة حول مشروع التركيز الاقتصادي بإحدى الجرائد؛'), 'وبعد نشر بلاغ مجلس المنافسة حول مشروع التركيز الاقتصادي بإحدى الجرائد؛');
  assert.equal(a('يرخص مجلس المنافسة بعملية التركيز الاقتصادي'), 'يرخص مجلس المنافسة بعملية التركيز الاقتصادي');
});

test('DEC-F-02 et toutes les consignes AR : les guillemets « » ne sont plus convertis', async () => {
  const { applyRules } = await import('../api/analyze.js');
  const toutes = seed.filter(c => c.active !== false);
  for (const dt of ['cp_ar', 'decision_ar', 'lettre_ar']) {
    const t = 'تولي شركة « Alpha SA » المراقبة الحصرية لشركة "Beta SARL"';
    assert.ok(applyRules(t, dt, toutes).includes('« Alpha SA »'), dt);
  }
});

test('A-01 : « وتتميمهما » sans espace ; D-01 : incise « la prise, par X, du contrôle »', async () => {
  const { applyRules } = await import('../api/analyze.js');
  const a1 = seed.find(c => c.code === 'A-01');
  assert.ok(!/و تتميم/.test(a1.text + a1.examples + seed.find(c => c.code === 'A-03').text));
  assert.equal(applyRules('كما تم تغييرهما و تتميمهما، يضع', 'cp_ar', [a1]), 'كما تم تغييرهما وتتميمهما، يضع');
  assert.equal(applyRules('كما تم تغييره وتتميمه', 'cp_ar', [a1]), 'كما تم تغييره وتتميمه');
  const d1 = [seed.find(c => c.code === 'D-01')];
  const f = x => applyRules(x, 'cp_fr', d1);
  assert.equal(f('concernant la prise, par la société « Quickstep UK Bidco Limited », du contrôle exclusif de la société « Stars Jersey Equityco Limited »'),
    'concernant la prise de contrôle exclusif, par la société « Quickstep UK Bidco Limited », de la société « Stars Jersey Equityco Limited »');
  assert.equal(f('la prise, par la société « A », du contrôle conjoint indirect des sociétés « B » et « C »'), 'la prise de contrôle conjoint indirect, par la société « A », des sociétés « B » et « C »');
  const ok = 'la prise de contrôle exclusif de la société « Y » par la société « X »';
  assert.equal(f(ok), ok);
  assert.ok(seed.find(c => c.code === 'A-18' && c.doctype === 'cp_ar'));
});

test('A-13 : point parasite devant le jour d’une date', async () => {
  const { applyRules } = await import('../api/analyze.js');
  for (const [code, dt] of [['A-13', 'cp_ar'], ['DEC-F-04', 'decision_ar']]) {
    const r = [seed.find(c => c.code === code)];
    assert.equal(applyRules('بتاريخ .8 دجنبر 2026', dt, r), 'بتاريخ 8 دجنبر 2026', code);
    assert.equal(applyRules('تحت عدد .12 في', dt, r), 'تحت عدد 12. في', code);
  }
});

test('Test A-Ware : pays après un point, virgule arabe, mois collé, « sis », « S.L. »', async () => {
  const { applyRules, harmonizeWithRules } = await import('../api/analyze.js');
  const toutes = seed.filter(c => c.active !== false);
  for (const dt of ['cp_ar', 'decision_ar']) {
    const a = t => applyRules(t, dt, toutes);
    assert.equal(a('ويقع مقرها الاجتماعي بِـ Rembrandtsplein 1, 3411 HA Lopik ، .Pays-Bas وتتولى'), 'ويقع مقرها الاجتماعي بِـ Rembrandtsplein 1, 3411 HA Lopik، هولندا. وتتولى');
    assert.equal(a('بِـ Avenida del Ferrocarril, 2-4, 08840 Viladecans  ،Barcelone، . Espagne'), 'بِـ Avenida del Ferrocarril, 2-4, 08840 Viladecans، Barcelone، إسبانيا.');
    assert.equal(a('مقرها الاجتماعي بإسبانيا بِـ Avenida 2, 08840 Viladecans، . Espagne'), 'مقرها الاجتماعي بإسبانيا بِـ Avenida 2, 08840 Viladecans.');
    assert.equal(a('حرر في الرباط بتاريخ 17 دجنبر2026.'), 'حرر في الرباط بتاريخ 17 دجنبر 2026.');
    assert.equal(a('بتاريخ 17دجنبر 2026'), 'بتاريخ 17 دجنبر 2026');
    for (const t of ['الأولى، والثانية', '10،5 مليون', '«X»، وشركة']) assert.equal(a(t), t);
  }
  const f = t => applyRules(t, 'cp_fr', toutes);
  assert.equal(f('dont le siège social est situé Rembrandtsplein 1'), 'dont le siège social est sis Rembrandtsplein 1');
  assert.equal(f('dont le siège social est situé au 12 rue X'), 'dont le siège social est situé au 12 rue X');
  assert.equal(f('de la société « Grupo Teodoro Garcia Trabadelo, S.L »'), 'de la société « Grupo Teodoro Garcia Trabadelo, S.L. »');
  assert.equal(f('« Grupo, S.L. »'), '« Grupo, S.L. »');
  assert.equal(f('dont les bureaux sont situés 1601 K Street'), 'dont les bureaux sont sis 1601 K Street');
  assert.equal(f('elle est située Calle Mayor 3'), 'elle est sise Calle Mayor 3');
  const h = harmonizeWithRules([{ original: 'dont le siège social est sis Rembrandtsplein', suggested: 'dont le siège social est situé Rembrandtsplein' }], 'cp_fr', toutes);
  assert.equal(h.length, 0, 'la suggestion « situé » sans préposition est écartée');
});

test('A-05 : entreprise commune = « منشأة مشتركة »', async () => {
  const { applyRules } = await import('../api/analyze.js');
  const f = t => applyRules(t, 'cp_ar', seed);
  assert.equal(f('إحداث مؤسسة مشتركة بين الطرفين'), 'إحداث منشأة مشتركة بين الطرفين');
  assert.equal(f('المراقبة على رأسمال للمؤسسة المشتركة'), 'المراقبة على رأسمال للمنشأة المشتركة');
  for (const ok of ['إحداث منشأة مشتركة', 'مؤسسة عمومية', 'مؤسسة مالية مشتركة']) assert.equal(f(ok), ok);
});

test('rapports et fiches : leurs règles sont des consignes de la liste', () => {
  assert.deepEqual(seed.filter(c => ['rapport', 'fiche', 'rapports_fiches'].includes(c.doctype)).map(c => c.code), ['R-01', 'R-02', 'FI-05', 'FI-06']);
});
test('pays : mêmes règles dans les communiqués et les décisions (A-14, DEC-F-05)', () => {
  assert.deepEqual(seed.find(c => c.code === 'DEC-F-05').regex, seed.find(c => c.code === 'A-14').regex);
});
