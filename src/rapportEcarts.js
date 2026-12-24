// Rapport des écarts FR / AR au format Word, construit dans le navigateur.
import JSZip from "jszip";

export const CATEGORIES = { chiffre: "Chiffre", date: "Date", qualification: "Qualification", terminologie: "Terminologie", autre: "Autre" };
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const esc = s => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const arabe = s => /[\u0600-\u06FF]/.test(s);

// Un paragraphe est de droite à gauche si son texte est surtout arabe ; chaque passage reçoit
// ensuite l'orientation de son écriture, pour que les noms latins et les dates restent à l'endroit.
function para(texte, { gras, taille = 21, couleur, style, rtl } = {}) {
  const t = String(texte == null ? "" : texte);
  const droite = rtl != null ? rtl : (t.match(/[\u0600-\u06FF]/g) || []).length > (t.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  const morceaux = droite ? t.split(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9 .,&'’-]*[A-Za-zÀ-ÿ0-9])/).filter(Boolean) : [t];
  const runs = morceaux.map(m => {
    const r = droite && (arabe(m) || !/[A-Za-zÀ-ÿ]/.test(m));
    return `<w:r><w:rPr>${gras ? "<w:b/><w:bCs/>" : ""}${couleur ? `<w:color w:val="${couleur}"/>` : ""}<w:sz w:val="${taille}"/><w:szCs w:val="${taille}"/>${r ? "<w:rtl/>" : ""}</w:rPr><w:t xml:space="preserve">${esc(m)}</w:t></w:r>`;
  }).join("");
  return `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${droite ? "<w:bidi/>" : ""}<w:spacing w:after="80"/></w:pPr>${runs}</w:p>`;
}
const LARGEURS = [1500, 4600, 4600, 3868];
const cellule = (contenu, k, fond) => `<w:tc><w:tcPr><w:tcW w:w="${LARGEURS[k]}" w:type="dxa"/>${fond ? `<w:shd w:val="clear" w:color="auto" w:fill="${fond}"/>` : ""}</w:tcPr>${contenu}</w:tc>`;

/** @param {{ nomFr:string, nomAr:string, ecarts:{category:string, fr:string, ar:string, note?:string}[], resume?:string }} r */
export function documentEcarts({ nomFr, nomAr, ecarts, resume }) {
  const bord = c => `<w:${c} w:val="single" w:sz="4" w:space="0" w:color="B9BFCC"/>`;
  const lignes = [`<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${["Type", "Version française", "Version arabe", "Écart"].map((t, k) => cellule(para(t, { gras: true, couleur: "FFFFFF" }), k, "12284F")).join("")}</w:tr>`]
    .concat(ecarts.map(e => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${[para(CATEGORIES[e.category] || CATEGORIES.autre, { gras: true }), para(e.fr), para(e.ar), para(e.note)].map((c, k) => cellule(c, k)).join("")}</w:tr>`));
  const tableau = `<w:tbl><w:tblPr><w:tblW w:w="14568" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(bord).join("")}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="30" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${LARGEURS.map(l => `<w:gridCol w:w="${l}"/>`).join("")}</w:tblGrid>${lignes.join("")}</w:tbl>`;
  const n = ecarts.length;
  const corps = para("Écarts entre les versions française et arabe", { style: "Heading1", gras: true, taille: 32, couleur: "12284F" })
    + para(`Version française : ${nomFr}`, { rtl: false }) + para(`Version arabe : ${nomAr}`, { rtl: false })
    + para(n ? `${n} écart${n > 1 ? "s" : ""} relevé${n > 1 ? "s" : ""}.` : "Aucun écart relevé : les deux versions concordent sur les points vérifiés (chiffres, dates, qualification, terminologie).", { gras: true })
    + (resume ? para(resume) : "") + (n ? tableau : "") + para("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${W}><w:body>${corps}<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="fr-FR" w:bidi="ar-MA"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr></w:style></w:styles>`;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PKG = "http://schemas.openxmlformats.org/package/2006", MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml";

export async function wordEcarts(rapport, type = "blob") {
  const zip = new JSZip(), x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  zip.file("[Content_Types].xml", `${x}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${MIME}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${MIME}.styles+xml"/></Types>`);
  zip.file("_rels/.rels", `${x}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/_rels/document.xml.rels", `${x}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/></Relationships>`);
  zip.file("word/document.xml", documentEcarts(rapport));
  zip.file("word/styles.xml", STYLES);
  return zip.generateAsync({ type, mimeType: `${MIME}.document`, compression: "DEFLATE" });
}
