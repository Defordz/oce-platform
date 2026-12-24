// Lecture d'un fichier déposé : vrai format (signature), puis texte par paragraphe.
// Seul le .docx est accepté : un PDF ou un ancien .doc donnerait un texte illisible
// à l'analyse et aucun Word corrigé à télécharger.
import JSZip from "jszip";

// Le texte des balises <w:t> est du XML : « & » y est écrit « &amp; ». On le
// décode à la lecture (extraction et moteur) et on le recode à l'écriture.
export const decodeXml = s => String(s).replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|lt|gt|quot|apos|amp);/g, (m, h, d) => h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ({"&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'","&amp;":"&"})[m]);

// Signature du fichier (octets de tête), indépendante de l'extension, qui peut mentir :
//   - .docx = archive ZIP : 50 4B ("PK") ; .doc ancien = fichier OLE2 : D0 CF 11 E0
export function sniffFileKind(arrayBuffer) {
  const b = new Uint8Array(arrayBuffer.slice(0, 8));
  if (b[0] === 0x50 && b[1] === 0x4b) return "zip";
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return "ole";
  return "other";
}

const MESSAGES = {
  ole: "Ancien format Word (.doc). Ouvrez-le dans Word, choisissez Fichier, Enregistrer sous, Document Word (.docx), puis déposez le nouveau fichier.",
  other: "Ce n'est pas un document Word. Déposez un fichier .docx (un PDF doit d'abord être ouvert et enregistré dans Word).",
  illisible: "Le fichier ne peut pas être lu. Ouvrez-le dans Word, enregistrez-le de nouveau au format .docx, puis redéposez-le.",
  vide: "Ce document ne contient aucun texte. S'il s'agit d'un document numérisé, déposez la version Word d'origine.",
};

// Texte PAR PARAGRAPHE, pour préserver la structure du document. Coller toutes les lignes
// bout à bout fabriquait de fausses corrections, à cheval sur deux paragraphes.
export const texteDuDocument = docXml => [...docXml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map(p => {
  const t = decodeXml([...p[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join(""));
  return t.replace(/[ \t\u00a0\u202f\u2009]+/g, " ").trim();
}).filter(t => t.length).join("\n");

// Renvoie { octets, zip, docXml, texte } ou lève une erreur dont le message dit quoi faire.
export async function lireWord(fichier) {
  let octets;
  try { octets = await fichier.arrayBuffer(); } catch { throw new Error(MESSAGES.illisible); }
  const genre = sniffFileKind(octets);
  if (genre !== "zip") throw new Error(MESSAGES[genre]);
  let zip, docXml;
  try {
    zip = await JSZip.loadAsync(octets);
    docXml = await zip.file("word/document.xml").async("string");
  } catch { throw new Error(zip ? MESSAGES.other : MESSAGES.illisible); }
  const texte = texteDuDocument(docXml);
  if (!texte) throw new Error(MESSAGES.vide);
  return { octets, zip, docXml, texte };
}
