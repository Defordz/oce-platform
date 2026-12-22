// Ajoute à lib/consignesEmpreintes.js les empreintes du référentiel actuel.
// À lancer après toute modification de lib/consignesSeed.js : node scripts/empreintes.mjs
// (un test échoue si on l'oublie). Les empreintes déjà connues ne sont jamais retirées.
// Arguments facultatifs : d'anciennes copies de consignesSeed.js, à ajouter aussi.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { empreinte } from '../lib/consignesHash.js';

const cible = new URL('../lib/consignesEmpreintes.js', import.meta.url);
const connues = await import(cible).then(m => m.default, () => ({}));
for (const f of [...process.argv.slice(2).map(p => pathToFileURL(resolve(p)).href), new URL('../lib/consignesSeed.js', import.meta.url).href]) {
  for (const c of (await import(f)).default) {
    const h = empreinte(c), l = (connues[c.code] ||= []);
    if (!l.includes(h)) l.push(h);
  }
}
writeFileSync(cible, `// Fichier produit par scripts/empreintes.mjs : ne pas modifier à la main.
// Empreintes de toutes les versions publiées de chaque consigne du référentiel. Une consigne
// du store qui porte l'une d'elles n'a pas été retouchée : elle suit le référentiel.
export default ${JSON.stringify(connues, null, 1)};\n`);
console.log(Object.keys(connues).length, 'consignes');
