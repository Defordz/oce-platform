import { useState, useRef, useEffect, useMemo } from "react";
import { nextThursday, computeDeadline, isThursday, formatLongFR, toISO, addDays, weekday } from "../lib/dates.js";
import { holidayOn } from "../lib/feries.js";
import { DELAI_AUDITION_LEGAL, DELAI_REPONSE_MIN } from "../lib/lettres.js";
import { decodeXml, sniffFileKind, lireWord } from "./lectureWord.js";
import { TYPES_NOM, typeDuDocument, partiesDe, groupesDe, operationDesParties, operationDe, nomDocument, nomSur, nomUnique } from "./nommage.js";

// Prochain jour ouvré (aujourd'hui compris) : ni samedi, ni dimanche, ni jour férié.
const nextWorkingDay = () => {
  const t = new Date();
  let d = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()));
  for (let i = 0; i < 15; i++) { const iso = toISO(d); if (![0, 6].includes(weekday(iso)) && !holidayOn(iso)) return iso; d = addDays(d, 1); }
  return toISO(d);
};

// --- Mot de passe partage de l'application ---
// Stocke en sessionStorage (efface a la fermeture de l'onglet) et joint a chaque
// appel /api/* via l'en-tete x-app-password, que les endpoints verifient.
const PW_KEY = "oce_app_pw";
const getPw = () => { try { return sessionStorage.getItem(PW_KEY) || ""; } catch { return ""; } };
const setPw = v => { try { sessionStorage.setItem(PW_KEY, v); } catch {} };
const clearPw = () => { try { sessionStorage.removeItem(PW_KEY); } catch {} };
// Encode : un en-tete HTTP refuse les caracteres accentues (mot de passe avec é, à, ç...).
const authHeaders = () => { const p = getPw(); return p ? { "x-app-password": encodeURIComponent(p) } : {}; };

// Logo du Conseil de la concurrence (PNG optimise, integre en base64).
const LOGO_CC = "data:image/png;base64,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";
import JSZip from "jszip";
import { addComments, footnoteTexts, normalize as normTexte } from "./wordComments.js";
import { controlesChiffres, controleMemeFait, controleNoms } from "./chiffres.js";
import { controlesFiche, reancrerOmission } from "./fiche.js";
import { surligner } from "./surlignage.js";
import { detecterNoms, construireTable, pseudonymiser, restaurer, restaurerCorrection, restaurerObservation } from "./pseudonyme.js";
import { verifierFichierFinal } from "./integrite.js";
import { controleRenvois } from "./renvois.js";
import { jourLocal, NOUVEAUTES, nouveautesAAfficher, marquerVues, enAvant } from "./nouveautes.js";
import { signaler } from "./usage.js";

// ── PALETTE ──
const C = {
  navy:"#12284F", navy2:"#1F3B6E",
  cream:"#F7F5EF", cream2:"#F1EEE5", cream3:"#E6E1D5",
  gold:"#C9A646",
  green:"#1E6B3A", greenLight:"#E8F3EC", greenLine:"#BFD9C8",
  red:"#A3261F", redLight:"#FDF6F5", redLine:"#F0D3CF",
  amber:"#7A4A00", amberLight:"#FFFAEE", amberLine:"#EEDDB4",
  purple:"#4a1a6e", purpleLight:"#f0e8f8",
  blueLight:"#E9EEF7",
  text:"#1C2333", text2:"#4D5566", text3:"#5F6675",
  border:"#E3DED2", border2:"#C9D3E6", line:"#EEEAE0",
};
// Titres : serif institutionnelle ; texte courant : Inter (polices chargées dans main.jsx).
const SERIF = "'Source Serif 4', Georgia, serif";
const H2 = { fontFamily: SERIF, fontSize: 19, fontWeight: 600, color: C.navy, lineHeight: 1.3, margin: 0 };

// Les consignes sont desormais chargees depuis le serveur (/api/consignes).
// Cette liste locale ne sert que de repli si le serveur est injoignable.
const DEFAULT_CONSIGNES = [];

const DEMO_TEXT = `Conformément à l'article 13 de la loi n°104-12 relative à la liberté des prix et de la concurrence et l'article 10 du décret n° 2-14-652 pris pour son application, tels qu'ils ont été modifiés et complétés, le Conseil de la Concurence dsdmet à la disposition du public le « résumé de l'opération » ci-dessous.

Ces informations ont été élaborées par les parties notifiantes, qui en sont seules responsables. Les renseignements inexacts ne préjugent nullement de la position du Conseil de la Codsdncurrence sur l'opération envisagée.

La publication de ce communiqué n'atteste pas de la complétude du dossier prévue à l'article 9 du décret n°2-14-652 pris pdsour l'application de la loi n°104-12.

Noms des entreprises et groupes concernées :
- L'acquéreur : « Société X SA » ;
- La cible : « Société Y SARL ».

Nature de l'opération : Prise du contrôle exclusif.
Secteurs économiques concernés : Marché de la distribution de produits alimentaire.

Délai dans lequel les tiers indstéressés sont invités à faire connaître leurs observations : 10 jours, soit le 27 avril 2026.

RÉSUMÉ NON CONFIDENTIEL DE L'OPÉRATION FOURNI PAR LES PARTIES

Le Conseil de la Concurrence a reçu la notification d'une opération de projet de concentration économique concernant la prise du contrôle exclusif par la Société X SA de la société Y SARL, société anonyme de droit marocain.

Fait à Rabat le 23 avril 2026`;

const TYPE_LABELS = {cp_fr:"CP Français",cp_ar:"بلاغ AR",bilingue:"Bilingue",decision_ar:"Décision AR",lettre_ar:"Lettre AR",lettre_fr:"Lettre FR",lettres:"Lettres (FR et AR)",rapport:"Rapport d'instruction",fiche:"Fiche de synthèse",rapports_fiches:"Rapports et fiches de synthèse",tous:"Tous"};
const CAT_BG = {FORME:"#dbeafe",FOND:"#fdf5e0",TERMINOLOGIE:"#e8f5ec",BILINGUE:"#f0e8f8"};
const CAT_FG = {FORME:"#1e40af",FOND:"#7a4a00",TERMINOLOGIE:"#1a5c2a",BILINGUE:"#4a1a6e"};
const TYPE_BORDER = {forme:"#3b82f6",fond:C.gold,terminologie:C.green,bilingue:C.purple};

const DOC_ANCIEN_MSG = "Ce fichier est un ancien format Word (.doc). Ouvrez-le dans Word puis enregistrez-le au format .docx (Fichier ▸ Enregistrer sous ▸ Document Word .docx), et rechargez-le ici.";

function Spinner() {
  return <div style={{width:26,height:26,border:`2px solid ${C.cream3}`,borderTopColor:C.navy2,borderRadius:"50%",animation:"spin .7s linear infinite"}}/>;
}

function Badge({t, small}) {
  return <span style={{background:CAT_BG[t]||"#f0f0f0",color:CAT_FG[t]||"#555",padding:small?"2px 5px":"2px 8px",borderRadius:20,fontSize:small?9:10,fontWeight:600,letterSpacing:".03em"}}>{t}</span>;
}

// Icônes au trait (SVG en ligne, couleur du texte parent) : remplacent les émojis,
// dont le rendu varie d'un poste à l'autre.
const ICONES = {
  doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></>,
  liste: <><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/></>,
  telecharger: <path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>,
  horloge: <><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></>,
  exporter: <path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>,
  alerte: <><path d="M12 3.5l9 16H3z"/><path d="M12 10v4.5M12 17.2v.3"/></>,
  ok: <path d="M5 12.5l4.5 4.5L19 7"/>,
  non: <path d="M6 6l12 12M18 6L6 18"/>,
  horloge: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  comparer: <path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3"/>,
  enregistrer: <><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/></>,
  dossier: <path d="M3 6.5h6l2 2h10V19H3z"/>,
  assistant: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>,
  bouclier: <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>,
  cadenas: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  etiquette: <><path d="M11 4H4v7l9 9 7-7z"/><path d="M8 8v.01"/></>,
  crayon: <path d="M4 20h4L19 9l-4-4L4 16z"/>,
  etoile: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>,
};
function Icon({ n, size = 16, stroke = 2, style }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flexShrink:0,...style}}>{ICONES[n]}</svg>;
}

// Fiches : éléments surlignés pour l'acquéreur et la cible, dans l'ordre de lecture.
const ELEMENTS_OPERATION = [["procedure","Procédure accélérée"],["closing","Closing"]];
const ELEMENTS_FICHE = [["identite","Identité"],["droit","Droit applicable"],["groupe","Groupe"],["activite_monde","Activité dans le monde"],["activite_maroc","Activité au Maroc"],["filiales","Filiales et participations"],["ca_monde","CA dans le monde"],["ca_maroc","CA au Maroc"]];

// Boutons de choix (Garder / Écarter) et boutons icônes (Accepter / Rejeter).
const btnChoix = on => ({minHeight:34,padding:"0 14px",borderRadius:6,border:`1px solid ${on ? C.navy : C.border2}`,background:on ? C.navy : "#fff",color:on ? "#fff" : C.navy,fontSize: 13,fontWeight:500,cursor:"pointer"});
const btnIcone = (on, sorte) => {
  const [fg, bg, bd] = sorte === "ok" ? [C.green, C.greenLight, C.greenLine] : [C.red, C.redLight, C.redLine];
  return {width:36,height:36,borderRadius:6,border:`1px solid ${on ? bd : C.border}`,background:on ? bg : "#fff",color:on ? fg : C.text3,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",padding:0};
};
const btnSecondaire = {minHeight:34,padding:"0 12px",borderRadius:6,border:`1px solid ${C.border2}`,background:"#fff",color:C.navy,fontSize: 13,fontWeight:500,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:6};

const champNom = {flex:1,minWidth:0,width:"100%",padding:"8px 10px",border:`1px solid ${C.border2}`,borderRadius:6,fontFamily:"inherit",fontSize:14,color:C.text,background:"#fff",boxSizing:"border-box"};
const lienNom = {padding:0,border:0,background:"transparent",color:C.navy2,fontSize:12.5,textDecoration:"underline",cursor:"pointer"};
const telechargerBlob = (blob, nom) => {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// Fenêtre « Nouvelle version » : <dialog> natif (touche Échap, focus gardé dans la fenêtre).
function NouveautesDialog({onClose, onEssayer}) {
  const ref = useRef(null);
  const [plus, setPlus] = useState(false);
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className="oce-nouveautes" aria-labelledby="oce-nouveautes-titre" onClose={() => onClose(plus)} onClick={e => { if (e.target === ref.current) ref.current.close(); }}
      style={{width:520,maxWidth:"calc(100vw - 32px)",maxHeight:"calc(100vh - 32px)",padding:0,border:0,borderTop:`4px solid ${C.gold}`,borderRadius:10,background:"#fff",color:C.text,boxShadow:"0 24px 70px rgba(18,40,79,.28)"}}>
      <div style={{padding:"26px 30px 24px"}}>
        <div style={{fontSize:13,fontWeight:500,color:C.text2,marginBottom:4}}>{NOUVEAUTES.date}</div>
        <h2 id="oce-nouveautes-titre" style={{...H2,fontSize:24,marginBottom:20}}>{NOUVEAUTES.titre}</h2>
        <ul style={{listStyle:"none",margin:0,padding:0,display:"flex",flexDirection:"column",gap:16}}>
          {NOUVEAUTES.points.map(p => (
            <li key={p.titre} style={{display:"flex",gap:14}}>
              <span style={{width:36,height:36,borderRadius:8,background:C.blueLight,color:C.navy,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}><Icon n={p.icone} size={18}/></span>
              <div>
                <div style={{fontSize:15,fontWeight:600,color:C.navy}}>{p.titre}</div>
                <div style={{fontSize:14,color:C.text2,lineHeight:1.5,marginTop:2}}>{p.texte}</div>
              </div>
            </li>
          ))}
        </ul>
        <div style={{display:"flex",flexWrap:"wrap",gap:10,marginTop:26}}>
          <button type="button" autoFocus onClick={() => { onEssayer(); ref.current.close(); }} style={{flex:"1 1 200px",minHeight:46,border:"none",borderRadius:6,background:C.navy,color:"#fff",fontSize:15,fontWeight:600,cursor:"pointer"}}>Essayer l'envoi groupé</button>
          <button type="button" onClick={() => ref.current.close()} style={{...btnSecondaire,minHeight:46,flex:"0 1 130px",justifyContent:"center",fontSize:15}}>Fermer</button>
        </div>
        <label style={{display:"flex",alignItems:"center",gap:9,minHeight:24,marginTop:16,fontSize:13.5,color:C.text2,cursor:"pointer"}}>
          <input type="checkbox" checked={plus} onChange={e => setPlus(e.target.checked)} style={{width:16,height:16,accentColor:C.navy}}/> Ne plus afficher ce message
        </label>
      </div>
    </dialog>
  );
}

function Sidebar({page, setPage, onNouveautes}) {
  const item = (id, label) => {
    const on = page === id;
    return (
      <button type="button" className="oce-nav" onClick={() => setPage(id)} aria-current={on ? "page" : undefined}
        style={{display:"block",width:"100%",textAlign:"left",border:0,cursor:"pointer",padding:"9px 12px",borderRadius:6,background:on ? "rgba(255,255,255,.12)" : "transparent",boxShadow:on ? `inset 3px 0 0 ${C.gold}` : "none",color:on ? "#fff" : "#DCE3F0",fontSize: 13.5,fontWeight:on ? 500 : 400,lineHeight:1.4,transition:"background .15s"}}>
        {enAvant(id) ? (
          <span style={{display:"flex",alignItems:"center",gap:8}}>
            <svg className={on ? undefined : "oce-etoile"} width="16" height="16" viewBox="0 0 24 24" fill={C.gold} aria-hidden="true" style={{flexShrink:0}}><path d="M12 1.5l2.6 7.9 7.9 2.6-7.9 2.6L12 22.5l-2.6-7.9L1.5 12l7.9-2.6z"/></svg>
            <span style={{fontWeight:600,color:"#fff"}}>{label}</span>
            <span style={{marginLeft:"auto",padding:"2px 8px",borderRadius:999,background:C.gold,color:C.navy,fontSize:11.5,fontWeight:600,lineHeight:1.4}}>Nouveau</span>
          </span>
        ) : label}
      </button>
    );
  };
  const rubrique = t => <div style={{fontSize: 11,letterSpacing:".1em",textTransform:"uppercase",color:"#AEBBD3",padding:"16px 12px 6px"}}>{t}</div>;
  return (
    <aside style={{width:236,background:C.navy,display:"flex",flexDirection:"column",flexShrink:0,height:"100vh",overflowY:"auto"}}>
      <div style={{padding:"22px 20px 18px",borderBottom:"1px solid rgba(255,255,255,.14)"}}>
        <div style={{background:"#fff",borderRadius:6,padding:"8px 10px",display:"flex",justifyContent:"center"}}>
          <img src={LOGO_CC} alt="Conseil de la concurrence" style={{width:"100%",maxWidth:186,height:"auto",display:"block"}}/>
        </div>
        <div style={{marginTop:13,fontSize: 11,letterSpacing:".08em",textTransform:"uppercase",color:"#C9D3E6"}}>Correction OCE · version 2</div>
        <button type="button" onClick={onNouveautes} style={{marginTop:6,padding:0,border:0,background:"transparent",color:"#DCE3F0",fontSize:12.5,textDecoration:"underline",textUnderlineOffset:3,cursor:"pointer"}}>Voir les nouveautés</button>
      </div>
      <nav aria-label="Navigation principale" style={{display:"flex",flexDirection:"column",gap:2,padding:"4px 12px 20px"}}>
        {rubrique("Rapporteur")}
        {item("correction","Communiqués")}
        {item("bilingue","Envoi groupé")}
        {item("nommage","Nommer les documents")}
        {item("decisions","Décisions")}
        {item("lettres","Lettres")}
        {item("rapports","Rapports d'instruction")}
        {item("fiches","Fiches de synthèse")}
        {item("comparaison","Comparaison FR / AR")}
        {item("historique","Historique")}
        {rubrique("Administration")}
        {item("dashboard","Tableau de bord")}
        {item("consignes","Fiches de consignes")}
      </nav>
    </aside>
  );
}

function PageHeader({title, sub, right}) {
  return (
    <div style={{padding:"26px 36px 0",background:C.cream,flexShrink:0}}>
      <div style={{display:"flex",flexWrap:"wrap",alignItems:"flex-end",justifyContent:"space-between",gap:16,paddingBottom:16,borderBottom:`2px solid ${C.gold}`}}>
        <div style={{minWidth:0}}>
          <h1 style={{fontFamily:SERIF,fontSize: 28,fontWeight:600,color:C.navy,margin:0,lineHeight:1.2}}>{title}</h1>
          {sub && <p style={{fontSize: 14,color:C.text2,margin:"6px 0 0"}}>{sub}</p>}
        </div>
        {right}
      </div>
    </div>
  );
}

function Card({children, style}) {
  return <div style={{background:"#fff",border:`1px solid ${C.border}`,borderRadius:8,padding:"18px 20px",...style}}>{children}</div>;
}

function SLabel({children}) {
  return <h2 style={{fontFamily:SERIF,fontSize: 17,fontWeight:600,color:C.navy,margin:"0 0 12px",lineHeight:1.3}}>{children}</h2>;
}

// Recherche tolerante aux espaces : on normalise les blancs (espaces, tabs,
// espaces insecables) tout en gardant le mapping vers le texte brut, pour
// localiser une correction meme si l'espacement differe legerement.
function buildNormMap(s) {
  const isWs = ch => ch === " " || ch === "\t" || ch === "\u00a0" || ch === "\u202f" || ch === "\u2009" || ch === "\f" || ch === "\u000b";
  const isApos = ch => ch === "\u0027" || ch === "\u2019" || ch === "\u02bc" || ch === "\uff07" || ch === "\u2018";
  let norm = "", map = [], i = 0;
  while (i < s.length) {
    if (isWs(s[i])) { norm += " "; map.push(i); i++; while (i < s.length && isWs(s[i])) i++; }
    else if (isApos(s[i])) { norm += "'"; map.push(i); i++; }
    else { norm += s[i]; map.push(i); i++; }
  }
  map.push(s.length);
  return { norm, map };
}
function normSpaces(s) { return s.replace(/[ \t\u00a0\u202f\u2009\f\u000b]+/g, " ").replace(/[\u0027\u2019\u02bc\uff07\u2018]/g, "'"); }

// Diff caractere par caractere (LCS) entre le texte original et la correction.
// Renvoie des "ilots" minimaux : seules les parties reellement modifiees, pour
// que la revision ne barre pas la phrase entiere mais juste le mot touche.
function diffIslands(a, b) {
  // Ajout pur en tete ou en fin d'extrait (ex. une ligne « الفاضل المحترم » inseree
  // avant la qualite d'un ministre) : une seule insertion, sans partager un
  // prefixe commun qui couperait la marque de revision au milieu d'un mot.
  if (a && b.length > a.length && b.endsWith(a) && /\n\s*$|\s$/.test(b.slice(0, b.length - a.length))) return [{ start: 0, del: "", ins: b.slice(0, b.length - a.length) }];
  if (a && b.length > a.length && b.startsWith(a) && /^\s/.test(b.slice(a.length))) return [{ start: a.length, del: "", ins: b.slice(a.length) }];
  // Ligne ajoutee en tete (« الفاضل المحترم⏎ » + qualite corrigee) : la ligne
  // entiere est une insertion, puis la qualite est comparee a l'original. Evite
  // une marque qui partage « ال » avec « السيدة » et coupe la ligne au milieu.
  if (a && !a.includes("\n") && b.includes("\n")) {
    const k = b.lastIndexOf("\n");
    const head = b.slice(0, k + 1), rest = diffIslands(a, b.slice(k + 1));
    if (rest.length && rest[0].start === 0) { rest[0].ins = head + rest[0].ins; return rest; }
    return [{ start: 0, del: "", ins: head }, ...rest];
  }
  const isApos = c => c === "\u0027" || c === "\u2019" || c === "\u02bc" || c === "\uff07" || c === "\u2018";
  // Espace insécable du document face à une espace ordinaire de la suggestion (le texte
  // relu a ses espaces normalisées) : identiques, pour ne jamais retirer une insécable.
  const isInsec = c => c === "\u00a0" || c === "\u202f" || c === "\u2009";
  const eq = (x, y) => x === y || (isApos(x) && isApos(y)) || (isInsec(x) && y === " ");
  const n = a.length, m = b.length;
  const dp = [];
  for (let i = 0; i <= n; i++) dp.push(new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  let i = 0, j = 0; const ops = [];
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { ops.push([0, a[i]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push([1, a[i]]); i++; }
    else { ops.push([2, b[j]]); j++; }
  }
  while (i < n) { ops.push([1, a[i]]); i++; }
  while (j < m) { ops.push([2, b[j]]); j++; }
  const islands = []; let cur = null, ai = 0;
  for (const [t, ch] of ops) {
    if (t === 0) { if (cur) { islands.push(cur); cur = null; } ai++; }
    else if (t === 1) { if (!cur) cur = { start: ai, del: "", ins: "" }; cur.del += ch; ai++; }
    else { if (!cur) cur = { start: ai, del: "", ins: "" }; cur.ins += ch; }
  }
  if (cur) islands.push(cur);

  // Coalescer les ilots separes par un court texte identique (evite les marques
  // en miettes du type "soci" + "ete"). Le texte identique du trou est repris des
  // deux cotes (suppression + insertion), ce qui ne change pas le resultat final.
  const GAP = 6;
  const merged = [];
  for (const isl of islands) {
    const last = merged[merged.length - 1];
    if (last) {
      const gapStart = last.start + last.del.length;
      const gap = isl.start - gapStart;
      if (gap >= 0 && gap <= GAP) {
        const gapText = a.slice(gapStart, isl.start);
        last.del += gapText + isl.del;
        last.ins += gapText + isl.ins;
        continue;
      }
    }
    merged.push({ start: isl.start, del: isl.del, ins: isl.ins });
  }
  // Numéro à points ou à tirets (loi 104.12, décret 2.14.652) : il est barré et réécrit en
  // entier. Marqué par morceaux (« 1 », « 2.104 » barré, « 04.12 » ajouté), il restait
  // illisible dans un paragraphe arabe et semblait toujours à l'envers.
  for (const m of a.matchAll(/\d+(?:[.\-]\d+)+/g)) {
    const d = m.index, f = d + m[0].length;
    const dedans = merged.filter(x => x.start < f && x.start + x.del.length > d || (!x.del && x.start > d && x.start < f));
    if (dedans.length !== 1) continue;
    const x = dedans[0], fin = x.start + x.del.length;
    const g = a.slice(Math.min(d, x.start), x.start), dr = a.slice(fin, Math.max(f, fin));
    x.start -= g.length; x.del = g + x.del + dr; x.ins = g + x.ins + dr;
  }
  // Si la phrase est trop remaniee (diff tres fragmente), revenir a un simple
  // remplacement global : une seule marque "ancien -> nouveau", lisible.
  if (merged.length > 8) return [{ start: 0, del: a, ins: b }];
  return merged;
}

// ── CORRECTION PAGE ──
// Variantes de la page de correction : communiqués (defaut) et décisions.
const CORRECTION_VARIANTS = {
  communique: {
    title: "Corriger les communiqués de presse",
    sub: "Import du communiqué · Export Word avec suivi des modifications",
    docTypes: [["cp_fr","Communiqué FR","CP presse français"],["cp_ar","بلاغ AR","البلاغ الصحفي"]],
    defaultType: "cp_fr",
    allowDemo: true,
  },
  decision: {
    title: "Corriger les décisions",
    sub: "Import de la décision (قرار) · Export Word avec suivi des modifications",
    docTypes: [["decision_ar","قرار AR","القرار بالعربية"]],
    defaultType: "decision_ar",
    allowDemo: false,
  },
  lettre: {
    title: "Corriger les lettres",
    sub: "Import de la lettre · Contrôle des dates et des délais · Export Word avec suivi des modifications",
    docTypes: [["lettre_ar","رسالة AR","المراسلة بالعربية"],["lettre_fr","Lettre FR","Courrier en français"]],
    defaultType: "lettre_ar",
    allowDemo: false,
    letters: true,
  },
  rapport: {
    title: "Corriger les rapports d'instruction",
    sub: "Langue en suivi des modifications · Cohérence, renvois et omissions en commentaires Word",
    docTypes: [["rapport","Rapport d'instruction","En français"]],
    defaultType: "rapport",
    allowDemo: false,
    rapport: true,
  },
  fiche: {
    title: "Corriger les fiches de synthèse",
    sub: "Langue en suivi des modifications · Chiffres, cohérence et modèle de fiche en commentaires Word",
    docTypes: [["fiche","Fiche de synthèse","En français"]],
    defaultType: "fiche",
    allowDemo: false,
    fiche: true,
  },
};

// Rapports : découpage en parties de taille raisonnable, aux limites de paragraphes.
const RAPPORT_PARTIE = 8000; // parties plus courtes : relecture plus attentive (consignes mises en cache)
const RAPPORT_PARALLELE = 3;
function decouper(text, max = RAPPORT_PARTIE) {
  const parts = []; let cur = "";
  for (const para of String(text || "").split("\n")) {
    if (cur && cur.length + para.length + 1 > max) { parts.push(cur); cur = ""; }
    if (para.length > max) { for (let i = 0; i < para.length; i += max) parts.push(para.slice(i, i + max)); continue; }
    cur = cur ? cur + "\n" + para : para;
  }
  if (cur) parts.push(cur);
  return parts;
}
const NOMS_MODELES = { "claude-opus-5-6": "Opus 5.6", "claude-haiku-5-5": "Haiku 5.5", "claude-sonnet-5-5": "Sonnet 5.5", "claude-opus-5-5": "Opus 5.5" };
const dollars = v => (v == null ? "?" : v.toLocaleString("fr-FR", { minimumFractionDigits: v < 0.1 ? 3 : 2, maximumFractionDigits: v < 0.1 ? 3 : 2 }) + " $");
const CAT_OBS = {contradiction:"Contradiction",chiffres:"Chiffres",renvoi:"Renvoi",omission:"Omission",dates:"Dates",denominations:"Dénominations",qualification:"Qualification",conclusion:"Conclusion",renvois:"Renvois",autre:"Observation"};

// embedded : page intégrée à l'envoi groupé (EnvoiGroupePage). Le fichier, le type,
// les dates et le lancement viennent de la page parente ; l'appel à /api/analyze,
// les consignes, les passes et l'export Word restent exactement ceux de la page seule.
function CorrectionPage({consignes, history, setHistory, variant, embedded}) {
  const cfg = CORRECTION_VARIANTS[variant] || CORRECTION_VARIANTS.communique;
  // Rapports et fiches de synthèse : relecture de la langue (suivi des modifications)
  // et de la cohérence (commentaires Word). Seuls les rapports sont pseudonymisés.
  const relu = !!(cfg.rapport || cfg.fiche);
  const [docType, setDocType] = useState((embedded && embedded.docType) || cfg.defaultType);
  const [fileName, setFileName] = useState("");
  const [fileContent, setFileContent] = useState("");
  const [fileBytes, setFileBytes] = useState(null);
  const [opts, setOpts] = useState({forme:true, fond:true, terminologie:true, bilingue:false});
  // Dates du communique : publication le jeudi, date limite J+10 reportee au lundi.
  const hasDates = cfg.docTypes.some(([id]) => id === "cp_fr" || id === "cp_ar");
  const [dateOn, setDateOn] = useState(true);
  const [pubDate, setPubDate] = useState(() => nextThursday());
  const [deadline, setDeadline] = useState(() => computeDeadline(nextThursday()));
  const [deadlineManual, setDeadlineManual] = useState(false);
  const onPubChange = v => { setPubDate(v); if (!deadlineManual) setDeadline(computeDeadline(v)); };
  const recalcDeadline = () => { setDeadline(computeDeadline(pubDate)); setDeadlineManual(false); };
  const [phase, setPhase] = useState("idle");
  // Analyse lancée ou résultats prêts : remonter en haut de la zone, où s'affichent la progression puis le résumé.
  const zoneRef = useRef(null);
  useEffect(() => { if ((phase === "results" || phase === "loading") && zoneRef.current) zoneRef.current.scrollTo({ top: 0, behavior: "smooth" }); }, [phase]);
  const [loadStep, setLoadStep] = useState(0);
  const [corrections, setCorrections] = useState([]);
  const [synthese, setSynthese] = useState("");
  const [appel, setAppel] = useState(null);
  const [grille, setGrille] = useState(null);
  const [score, setScore] = useState(null);
  const [statuses, setStatuses] = useState({});
  const [error, setError] = useState("");
  const [notApplied, setNotApplied] = useState([]);
  const [warnings, setWarnings] = useState([]);
  // Lettres : date d'envoi prevue (base des delais) et verification en ligne des denominations.
  const [envoi, setEnvoi] = useState(() => nextWorkingDay());
  const [verifierEnLigne, setVerifierEnLigne] = useState(true);
  const modele = "claude-opus-5-6";
  const [verifications, setVerifications] = useState([]);
  const [destinataire, setDestinataire] = useState("auto");
  const [categorie, setCategorie] = useState(null);
  // Rapports : deux relectures indépendantes, progression, observations de cohérence.
  const [optsR, setOptsR] = useState({ langue: true, coherence: true, surlignage: true });
  // Fiches : passages essentiels (acquéreur, cible) à surligner en jaune dans le fichier relu.
  const [surlignages, setSurlignages] = useState([]);
  // Rapports et fiches : la relecture de la langue a-t-elle été demandée ? Sinon (cohérence ou
  // surlignage seuls), le fichier relu ne porte aucune modification du texte, pas même la
  // réduction des doubles espaces.
  const [langueRelue, setLangueRelue] = useState(true);
  const [progress, setProgress] = useState(null);
  const [observations, setObservations] = useState([]);
  const [obsStatus, setObsStatus] = useState({});
  const [notes, setNotes] = useState([]); // notes de bas de page du rapport
  const [docXmlRapport, setDocXmlRapport] = useState(null); // document.xml et styles.xml du rapport (tableaux, capitales)
  const [cout, setCout] = useState(null);  // coût réel de l'analyse, en dollars
  // Modèle fixé, sans choix pour l'utilisateur : Opus, retenu après les essais du
  // 13/11 (Haiku : une faute sur six sur Kenta ; Sonnet : moins de fautes relevées et
  // des corrections fautives sur CVC/IFF). La cohérence passe aussi par Opus.
  const modeleLangue = "claude-opus-5-6";
  // Rapports : noms des sociétés et des personnes remplacés par des codes avant l'envoi.
  const [pseudoOn, setPseudoOn] = useState(true);
  const [noms, setNoms] = useState([]);
  const [ajoutsNoms, setAjoutsNoms] = useState("");
  const [apercu, setApercu] = useState(false);
  const [tableAnalyse, setTableAnalyse] = useState(null); // codes utilisés lors de la dernière analyse
  const [controleFinal, setControleFinal] = useState(null); // contrôle du fichier Word relu
  const texteRapport = cfg.rapport && fileContent ? (notes.length ? fileContent + "\n" + notes.flatMap(n => n.paras).join("\n") : fileContent) : "";
  useEffect(() => { setNoms(texteRapport ? detecterNoms(texteRapport, docXmlRapport || {}).entites : []); setAjoutsNoms(""); setApercu(false); }, [texteRapport, docXmlRapport]);
  const tablePseudo = useMemo(() => (pseudoOn && texteRapport ? construireTable(texteRapport, noms, ajoutsNoms.split("\n").map(x => x.trim()).filter(Boolean)) : null), [pseudoOn, texteRapport, noms, ajoutsNoms]);
  const fileRef = useRef();
  // Communiqués et fiches : le Word téléchargé porte le nom de l'opération, modifiable, au lieu de
  // celui du fichier reçu (« CPFR.docx »), suivi de la date du jour. Dans l'envoi groupé, tous les
  // documents reprennent l'opération lue dans le communiqué français.
  const operationFr = (embedded && embedded.operationFr) || "";
  const nomPropose = useMemo(() => {
    const lue = fileContent && TYPES_NOM[docType] ? operationDe(fileContent, docType) : "";
    return nomDocument(docType, operationFr || lue, jourLocal(new Date()));
  }, [fileContent, docType, operationFr]);
  const nomOrigine = nomSur((fileName || "document").replace(/\.docx$/i, ""));
  const [nomSaisi, setNomSaisi] = useState(null); // null : nom proposé
  useEffect(() => setNomSaisi(null), [fileContent, docType]);
  const nomWord = (nomSaisi === null ? nomPropose : nomSur(nomSaisi)) || nomOrigine;
  const suffixe = relu ? "_relu.docx" : "_corrections.docx";

  const handleFile = async f => {
    if (!f) return;
    setError("");
    // Lire en binaire (necessaire pour l'extraction du texte ET pour le suivi
    // des modifications dans le docx). On detecte le vrai format par signature.
    const arrayBuffer = await f.arrayBuffer();
    const kind = sniffFileKind(arrayBuffer);
    const lower = f.name.toLowerCase();

    // Ancien .doc (format binaire OLE2) : non lisible ici. On invite a convertir
    // et on n'active pas l'analyse, pour ne jamais produire d'extraction corrompue.
    if (kind === "ole" || (lower.endsWith(".doc") && kind !== "zip")) {
      setFileName(""); setFileContent(""); setFileBytes(null);
      setError(DOC_ANCIEN_MSG);
      return;
    }

    setFileName(f.name);
    setFileBytes(arrayBuffer);
    if (kind === "zip") {
      // Extraire le texte du docx avec JSZip.
      try {
        const zip = await JSZip.loadAsync(arrayBuffer);
        const docXml = await zip.file("word/document.xml").async("string");
        // Extraire le texte PAR PARAGRAPHE pour preserver la structure du document.
        // Coller toutes les lignes bout a bout fabriquait de fausses corrections
        // (mots de deux lignes voisines colles) et des corrections a cheval sur
        // deux paragraphes, impossibles a reappliquer.
        const paras = [...docXml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map(p => {
          const t = decodeXml([...p[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join(""));
          return t.replace(/[ \t\u00a0\u202f\u2009]+/g, " ").trim();
        }).filter(t => t.length);
        const extracted = paras.join("\n");
        setFileContent(extracted);
        // Rapports : les notes de bas de page sont relues aussi (langue et cohérence).
        const fn = zip.file("word/footnotes.xml");
        setNotes(relu && fn ? footnoteTexts(await fn.async("string"), docXml) : []);
        setDocXmlRapport(cfg.rapport ? { documentXml: docXml, stylesXml: zip.file("word/styles.xml") ? await zip.file("word/styles.xml").async("string") : null } : null);
      } catch(e) {
        setError("Lecture du fichier impossible. Vérifiez qu'il s'agit bien d'un .docx valide.");
        setFileName(""); setFileBytes(null);
      }
    } else {
      // .txt ou autre format texte : lecture simple.
      const r = new FileReader();
      r.onload = e2 => setFileContent(e2.target.result);
      r.readAsText(f);
    }
  };

  const steps = ["Lecture du document…","Chargement des consignes…","Analyse forme et fond…","Vérification terminologique…","Génération des corrections…"];

  const post = async (url, body) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || `HTTP ${res.status}`);
    return d;
  };

  // Rapport d'instruction : la langue est relue partie par partie (3 à la fois),
  // la cohérence sur le document entier, les deux en parallèle.
  const analyzeRapport = async text => {
    if (!optsR.langue && !optsR.coherence && !(cfg.fiche && optsR.surlignage)) { setError("Choisissez au moins une relecture."); return; }
    setSurlignages([]);
    setLangueRelue(!!optsR.langue);
    // Fiches de synthèse : pas de remplacement des noms (document de synthèse, comme un communiqué).
    const table = cfg.rapport && pseudoOn ? tablePseudo : null;
    if (table && table.collision) { setError("Le rapport contient déjà des crochets du type [SOC_1] : la pseudonymisation ne peut pas être appliquée sans risque. Décochez-la ou retirez ces crochets."); return; }
    // Seul le texte codé quitte le navigateur ; les noms sont remis au retour.
    const coder = s => (table ? pseudonymiser(s, table) : s);
    setTableAnalyse(table); setControleFinal(null);
    setPhase("loading"); setError(""); setNotApplied([]); setWarnings([]); setStatuses({}); setObsStatus({}); setObservations([]); setGrille(null); setAppel(null); setCout(null);
    let coutLangue = 0;
    // Langue : corps puis notes de bas de page (texte brut, pour que les extraits se retrouvent).
    const texteLangue = notes.length ? text + "\n" + notes.flatMap(n => n.paras).join("\n") : text;
    // Cohérence : notes numérotées comme dans le document.
    const texteCoherence = notes.length ? text + "\n\nNOTES DE BAS DE PAGE :\n" + notes.map(n => `(${n.num || "?"}) ${n.text}`).join("\n") : text;
    const parts = optsR.langue ? decouper(coder(texteLangue)) : [];
    let faits = 0;
    setProgress({ total: parts.length, faits: 0, coherence: optsR.coherence ? "en cours" : null });
    const avert = [];
    const langue = (async () => {
      if (!parts.length) return [];
      const res = new Array(parts.length);
      let next = 0;
      const worker = async () => {
        while (next < parts.length) {
          const k = next++;
          let essai = 0;
          while (true) {
            try { const d = await post("/api/analyze", { text: parts[k], docType: cfg.defaultType, opts: { forme: true }, consignes, modele: modeleLangue, pseudonyme: !!table }); res[k] = d.corrections || []; if (d.appel && d.appel.cout) coutLangue += d.appel.cout; break; }
            catch (e) { if (++essai >= 2) { res[k] = []; avert.push({ kind: "langue", message: `Partie ${k + 1} sur ${parts.length} non relue (${e.message}). Relancez l'analyse pour la reprendre.` }); break; } }
          }
          faits++; setProgress(p => ({ ...p, faits }));
        }
      };
      await Promise.all(Array.from({ length: Math.min(RAPPORT_PARALLELE, parts.length) }, worker));
      // Fusion sans doublons (une même faute relevée deux fois à la jonction de deux parties).
      const vu = new Set(), out = [];
      res.flat().forEach(c => { const key = c.original + "\u0000" + c.suggested; if (!vu.has(key)) { vu.add(key); out.push(c); } });
      return out;
    })();
    // Fiches : la cohérence et le surlignage de l'essentiel se demandent dans le même appel.
    const surlignage = !!(cfg.fiche && optsR.surlignage);
    const coherence = optsR.coherence || surlignage ? post("/api/coherence", { text: coder(texteCoherence), docType: cfg.defaultType, pseudonyme: !!table, coherence: optsR.coherence, surlignage })
      .then(d => { setProgress(p => ({ ...p, coherence: "terminée" })); return d; })
      .catch(e => { avert.push({ kind: "coherence", message: "Relecture de cohérence non effectuée : " + e.message }); setProgress(p => ({ ...p, coherence: "échec" })); return null; })
      : Promise.resolve(null);
    let [corr, coh] = await Promise.all([langue, coherence]);
    if (table) {
      // Retour aux vrais noms. Une correction qui touche à un nom codé (article ou
      // élision devant le nom, code modifié) est écartée : elle serait fausse en clair.
      const n0 = corr.length;
      corr = corr.map(c => restaurerCorrection(c, table)).filter(Boolean);
      if (corr.length < n0) avert.push({ kind: "pseudonymes", message: `${n0 - corr.length} correction(s) de langue écartée(s) : elles portaient sur un nom remplacé par un code (article ou élision devant le nom).` });
      if (coh) coh = { ...coh, observations: (coh.observations || []).map(o => restaurerObservation(o, table)), synthese: restaurer(coh.synthese || "", table).texte };
    }
    if (coh && coh.avertissement) avert.push({ kind: "coherence", message: coh.avertissement });
    // Contrôles chiffrés sans modèle (totaux des tableaux, même fait cité avec deux chiffres) :
    // ils priment sur une observation du modèle qui porte sur le même passage.
    let regles = [], correctionsFiche = [], procedureFiche = null, ancresFiche = null;
    if ((optsR.coherence || cfg.fiche) && fileBytes) {
      try {
        const z = await JSZip.loadAsync(fileBytes);
        const lireXml = async n => (z.file(n) ? await z.file(n).async("string") : null);
        const documentXml = await lireXml("word/document.xml");
        const stylesXml = await lireXml("word/styles.xml");
        if (cfg.fiche) {
          // Fiches : modèle de fiche, en-tête, lignes combinées, conversions, unités, pourcentages,
          // formats et polices ; puis même fait cité avec deux chiffres, même personne nommée deux fois.
          const f = controlesFiche({ documentXml, stylesXml, themeXml: await lireXml("word/theme/theme1.xml") });
          if (optsR.coherence) regles = f.observations.concat(controleMemeFait(texteLangue), controleNoms(texteLangue));
          if (optsR.langue) correctionsFiche = f.corrections;
          procedureFiche = f.procedure;
          ancresFiche = f.ancres;
          avert.push(...f.avertissements);
        } else {
          // Contrôles sans modèle : chiffres (totaux, même fait, noms) et renvois (sommaire, numérotation des tableaux).
          regles = controlesChiffres({ documentXml, text: texteLangue }).concat(controleRenvois({ text: texteLangue, documentXml, stylesXml }));
        }
      } catch (e) { avert.push({ kind: "chiffres", message: "Contrôles automatiques (chiffres, " + (cfg.fiche ? "modèle de fiche" : "renvois") + ") non effectués : " + e.message }); }
    }
    // Corrections fixes des fiches d'abord ; une correction du modèle sur le même extrait est écartée.
    // Guillemets : si le modèle corrige déjà le passage (par exemple « indirect: «X» : est »), sa
    // correction, plus complète, l'emporte ; deux corrections superposées doubleraient l'espace.
    if (correctionsFiche.length) {
      const couvert = c => c.code === "FI-04" && c.paragraphe && corr.some(m => {
        if (!m.original || m.original === c.original) return false;
        const n = t => t.replace(/[\u00a0\u202f]/g, " "), par = n(c.paragraphe), i = par.indexOf(n(c.original)), j = par.indexOf(n(m.original));
        return i >= 0 && j >= 0 && i < j + m.original.length && j < i + c.original.length; // espaces insécables comprises
      });
      const fixes = correctionsFiche.filter(c => !couvert(c));
      const memes = new Set(fixes.map(c => c.original));
      corr = fixes.concat(corr.filter(c => !memes.has(c.original)));
    }
    const grandsNombres = t => new Set((String(t).replace(/(\d)[ \u00a0\u202f](?=\d{3})/g, "$1").match(/\d{5,}/g) || []));
    const recoupe = o => regles.some(r => {
      if ([r.extrait, r.extrait_lie].filter(Boolean).some(x => { const a = normTexte(x), b = normTexte(o.extrait); return a && b && (a.includes(b) || b.includes(a)); })) return true;
      const nr = grandsNombres(r.observation), no = grandsNombres(o.observation + " " + o.extrait);
      return [...nr].some(x => no.has(x));
    });
    const obs = regles.map(r => ({ ...r, localise: true })).concat((coh ? coh.observations || [] : []).filter(o => !recoupe(o)).map(o => (cfg.fiche ? reancrerOmission(o, ancresFiche) : o)));
    setCorrections(corr);
    setObservations(obs);
    if (cfg.fiche) {
      // La demande de procédure accélérée est surlignée par la plateforme (passage repéré dans la fiche).
      const proc = optsR.surlignage && procedureFiche === "acceleree" && ancresFiche && ancresFiche.procedure
        ? [{ partie: "operation", element: "procedure", extrait: ancresFiche.procedure }] : [];
      setSurlignages(proc.concat(coh && Array.isArray(coh.surlignages) ? coh.surlignages : []));
    }
    setWarnings(avert);
    setScore(null);
    setSynthese([procedureFiche ? (procedureFiche === "acceleree" ? "Fiche en procédure accélérée-simplifiée (demande mentionnée dans la fiche)." : "Fiche en procédure normale : aucun avis sur la procédure n'est attendu.") : "", optsR.langue ? (cfg.fiche ? `${corr.length} correction(s) de langue et de forme.` : `${corr.length} correction(s) de langue sur ${parts.length} partie(s) relue(s).`) : "", coh ? coh.synthese : ""].filter(Boolean).join(" "));
    setAppel(null);
    setCout({ langue: optsR.langue ? coutLangue : null, coherence: coh && coh.appel ? coh.appel.cout : null, modeleLangue: NOMS_MODELES[modeleLangue] });
    setHistory(h => [{ id: Date.now(), file: fileName || (cfg.fiche ? "Fiche" : "Rapport"), type: cfg.defaultType, corrections: corr.length, score: null, date: new Date().toLocaleDateString("fr-FR"), data: corr, synthese: `${obs.length} observation(s) de cohérence` }, ...h]);
    setProgress(null);
    setPhase("results");
  };

  const analyze = async () => {
    const text = fileContent || (cfg.allowDemo ? DEMO_TEXT : "");
    if (!text) { setError("Veuillez d'abord charger un document (.docx)."); return; }
    if (relu) return analyzeRapport(text);
    setPhase("loading"); setLoadStep(0); setStatuses({}); setError(""); setNotApplied([]); setWarnings([]); setVerifications([]); setCategorie(null);

    // Les étapes défilent pendant l'analyse : elles ne retardent pas l'envoi du texte.
    const defilement = setInterval(() => setLoadStep(i => Math.min(i + 1, steps.length - 1)), 550);

    try {
      // La cle Anthropic reste cote serveur : on passe par /api/analyze.
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ text, docType, opts, consignes, modele, dates: embedded ? (embedded.dates || null) : (hasDates && dateOn && pubDate) ? { publication: pubDate, deadline } : null,
          ...(cfg.letters ? { envoi, verifierEnLigne, destinataire } : {}) }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      const parsed = await res.json();

      setCorrections(parsed.corrections || []);
      setSynthese(parsed.synthese || "");
      setAppel(parsed.appel || null);
      setCout(parsed.appel && parsed.appel.cout != null ? { total: parsed.appel.cout } : null);
      setGrille(parsed.grille || null);
      setWarnings(parsed.warnings || []);
      setVerifications(parsed.verifications || []);
      setCategorie(parsed.categorie || null);
      setScore(parsed.score);
      setHistory(h => [{id:Date.now(),file:fileName||"Document démo",type:docType,corrections:(parsed.corrections||[]).length,score:parsed.score,date:new Date().toLocaleDateString("fr-FR"),data:parsed.corrections,synthese:parsed.synthese},...h]);
    } catch (err) {
      setError("Erreur lors de l'analyse : " + err.message);
      setPhase("idle");
      return;
    } finally {
      clearInterval(defilement);
    }
    setPhase("results");
  };

  // Envoi groupé : fichier déposé et lancement commandés par la page parente,
  // état renvoyé à celle-ci (texte extrait pour la comparaison, nombre de corrections).
  const embFile = embedded && embedded.file;
  useEffect(() => { if (embFile) handleFile(embFile); }, [embFile]);
  const embRun = embedded ? embedded.runId : 0;
  useEffect(() => { if (embRun) analyze(); }, [embRun]);
  const embStatus = embedded && embedded.onStatus;
  useEffect(() => { if (embStatus) embStatus({ fileName, text: fileContent, phase, n: corrections.length + (relu ? observations.length : 0), error, manques: notApplied.length, aVerifier: !!controleFinal && !controleFinal.ok, nomWord: nomWord + suffixe }); }, [nomWord, fileName, fileContent, phase, corrections.length, observations.length, error, notApplied, controleFinal]);

  const setStatus = (i, s) => setStatuses(p => ({...p, [i]: s}));
  const acceptAll = () => { const m = {}; corrections.forEach((_, i) => m[i] = "accepted"); setStatuses(m); };
  const rejectAll = () => { const m = {}; corrections.forEach((_, i) => m[i] = "rejected"); setStatuses(m); };

  const escXml = s => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");

  const RUN_RE_SRC = "(<w:r[ >](?:(?!<w:r[ >])[\\s\\S])*?<\\/w:r>)";

  // Splice cible : remplace la plage brute [start,end) du paragraphe par une
  // suppression (texte supprime) et/ou une insertion, en preservant la mise en
  // forme et les runs voisins. end==start => insertion pure ; ins vide => suppression pure.
  // Orientation du texte dans les documents arabes : chaque run porte ou non la
  // marque de droite a gauche <w:rtl/>. Un texte insere ou supprime recoit
  // l'orientation de son CONTENU (arabe : droite a gauche ; latin : gauche a
  // droite ; chiffres ou ponctuation seuls : celle du run d'origine), au lieu
  // d'heriter aveuglement de celle du run voisin. Sans cela, une date arabe
  // inseree pres de pointilles s'affichait a l'envers (annee en tete) et un
  // « SARLAU » insere pres d'un guillemet passait devant le nom de la societe.
  const AR_CHARS = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LATIN_CHARS = /[A-Za-z\u00C0-\u024F]/;
  const RTL_TAG_SRC = "<w:rtl(?:\\s+w:val=\"[^\"]*\")?\\s*\\/>";
  const textDir = t => AR_CHARS.test(t) ? "rtl" : LATIN_CHARS.test(t) ? "ltr" : null;
  const isRtlRpr = rpr => { const m = rpr.match(new RegExp(RTL_TAG_SRC)); return !!m && !/w:val="(?:0|false|off)"/.test(m[0]); };
  const rprWithDir = (rpr, text) => {
    const dir = textDir(text);
    if (!dir || isRtlRpr(rpr) === (dir === "rtl")) return rpr;
    let r = rpr.replace(new RegExp(RTL_TAG_SRC, "g"), "");
    if (dir === "rtl") {
      if (!r) return "<w:rPr><w:rtl/></w:rPr>";
      // Ordre impose par le schema Word : <w:rtl/> precede <w:cs/>, <w:em>, <w:lang>...
      const m = r.match(/<w:(?:cs|em|lang|eastAsianLayout|specVanish|oMath)\b/);
      r = m ? r.slice(0, m.index) + "<w:rtl/>" + r.slice(m.index) : r.replace("</w:rPr>", "<w:rtl/></w:rPr>");
    }
    return r === "<w:rPr></w:rPr>" ? "" : r;
  };

  const spliceRange = (paraXml, combined, start, end, ins, changeId, date) => {
    const RUN_RE = new RegExp(RUN_RE_SRC, "g");
    const runs = [...paraXml.matchAll(RUN_RE)];
    if (!runs.length) return paraXml;
    const texts = runs.map(m => {
      const t = m[0].match(/<w:t[^>]*>([^<]*)<\/w:t>/);
      return t ? decodeXml(t[1]) : "";
    });
    let cum = 0, sR = null, eR = null;
    for (let i = 0; i < texts.length; i++) {
      const runEnd = cum + texts[i].length;
      if (sR === null && runEnd > start) sR = i;
      if (sR !== null && runEnd >= end) { eR = i; break; }
      cum += texts[i].length;
    }
    if (sR === null) sR = texts.length - 1;
    if (eR === null) eR = sR;
    if (eR < sR) eR = sR;

    const rprOf = run => { const m = run[0].match(/<w:rPr>[\s\S]*?<\/w:rPr>/); return m ? m[0] : ""; };
    const rpr = rprOf(runs[sR]);          // mise en forme du debut de la plage
    const rprEnd = rprOf(runs[eR]);       // mise en forme de la fin (texte conserve apres)
    const spanStart = texts.slice(0, sR).join("").length;
    const spanEnd = texts.slice(0, eR + 1).join("").length;
    const rawDel = combined.slice(start, end);
    const pre = combined.slice(spanStart, start);
    const post = combined.slice(end, spanEnd);

    let out = "";
    if (pre) out += `<w:r>${rpr}<w:t xml:space="preserve">${escXml(pre)}</w:t></w:r>`;
    if (rawDel) out += `<w:del w:id="${changeId[0]++}" w:author="OCE Correction" w:date="${date}"><w:r>${rprWithDir(rpr, rawDel)}<w:delText xml:space="preserve">${escXml(rawDel)}</w:delText></w:r></w:del>`;
    // Un retour a la ligne dans le texte insere devient un saut de ligne Word (<w:br/>).
    if (ins) out += `<w:ins w:id="${changeId[0]++}" w:author="OCE Correction" w:date="${date}"><w:r>${rprWithDir(rpr, ins)}<w:t xml:space="preserve">${escXml(ins).split("\n").join('</w:t><w:br/><w:t xml:space="preserve">')}</w:t></w:r></w:ins>`;
    if (post) out += `<w:r>${rprEnd}<w:t xml:space="preserve">${escXml(post)}</w:t></w:r>`;

    const firstStart = runs[sR].index;
    const lastEnd = runs[eR].index + runs[eR][0].length;
    return paraXml.slice(0, firstStart) + out + paraXml.slice(lastEnd);
  };

  // Applique les corrections a un paragraphe :
  //  1. localise chaque correction (recherche tolerante aux espaces) contre le
  //     texte ORIGINAL du paragraphe et calcule ses marques minimales ;
  //  2. resout les chevauchements au niveau des PLAGES de correction : si deux
  //     corrections visent une zone qui se recoupe, on garde la plus large (pour
  //     eviter d'appliquer deux corrections contradictoires et de dupliquer le
  //     texte). Une correction ecartee mais redondante (ses marques sont deja
  //     couvertes par la correction gardee) est comptee comme appliquee ;
  //  3. applique les marques retenues de la fin vers le debut.
  const applyTrackChangesToPara = (paraXml, corrections, appliedFlags, changeId, date) => {
    const RUN_RE = new RegExp(RUN_RE_SRC, "g");
    const runs0 = [...paraXml.matchAll(RUN_RE)];
    if (!runs0.length) return paraXml;
    const texts0 = runs0.map(m => {
      const t = m[0].match(/<w:t[^>]*>([^<]*)<\/w:t>/);
      return t ? decodeXml(t[1]) : "";
    });
    const combined = texts0.join("");
    const { norm, map } = buildNormMap(combined);

    // 1. localiser chaque correction + calculer ses ilots (positions absolues)
    const located = [];
    for (let ci = 0; ci < corrections.length; ci++) {
      const { original, suggested } = corrections[ci];
      if (!original) continue;
      const no = normSpaces(original);
      if (!no.trim()) continue;
      const k = norm.indexOf(no);
      if (k === -1) continue;
      const ps = map[k], pe = map[k + no.length];
      if (ps == null || pe == null) continue;
      const rawO = combined.slice(ps, pe);
      // Garde : une correction qui, à cet endroit, créerait un mot répété (« il il sera
      // procédé », « de de ») n'est pas posée ici (l'extrait se retrouve ailleurs).
      const fen = (t, a, b) => t.slice(Math.max(0, a - 25), b + 25);
      const doublon = t => { const r = /(?:^|[^\p{L}])(\p{L}+)[\s\u00a0]+\1(?![\p{L}])/giu; const out = new Set(); let x; while ((x = r.exec(t))) out.add(x[1].toLowerCase()); return out; };
      const apresTxt = combined.slice(0, ps) + suggested + combined.slice(pe);
      const avantD = doublon(fen(combined, ps, pe)), apresD = doublon(fen(apresTxt, ps, ps + suggested.length));
      if ([...apresD].some(w => !avantD.has(w))) continue;
      // De même pour une double espace que la correction créerait (espace déjà présente après l'extrait).
      if (/[ \u00a0]{2}/.test(fen(apresTxt, ps, ps + suggested.length)) && !/[ \u00a0]{2}/.test(fen(combined, ps, pe))) continue;
      const isls = diffIslands(rawO, suggested).map(isl => {
        const a = ps + isl.start;
        return { a, b: a + isl.del.length, ins: isl.ins };
      });
      located.push({ ci, ps, pe, isls });
    }
    // Espaces multiples : suites de 2+ espaces ASCII a reduire a une seule.
    // Invisibles a l'analyse (le texte est normalise avant l'envoi au serveur),
    // on les traite donc ici, directement sur le document brut. On ne touche pas
    // aux espaces insecables (\u00a0), typographiquement corrects en francais.
    const wsRuns = [];
    { const wre = relu ? /[ \u00a0]{2,}/g : / {2,}/g; let wm; while ((wm = wre.exec(combined)) !== null) wsRuns.push({ a: wm.index + 1, b: wm.index + wm[0].length, ins: "", n: wm[0].length, debut: wm.index }); }
    // Rapports : les suites d'espaces de mise en page (en bord de paragraphe, ou de trois
    // espaces et plus) ne sont pas des fautes ; seule une double espace entre deux mots l'est.
    // Rapports et fiches : les suites d'espaces de mise en page (en début ou en fin de ligne,
    // ou de trois espaces et plus, par exemple pour pousser « Rapporteur : » à droite) restent.
    // Une espace suivie d'une espace insécable (« : \u00a00,9 ») se voit aussi comme une double espace.
    if (relu && !langueRelue) wsRuns.length = 0;
    if (relu) {
      const t0 = combined.search(/\S/), t1 = combined.length - (combined.match(/\s*$/) || [""])[0].length;
      for (let k = wsRuns.length - 1; k >= 0; k--) { const w = wsRuns[k]; if (w.n !== 2 || t0 < 0 || w.debut < t0 || w.debut + w.n > t1) wsRuns.splice(k, 1); }
    }
    if (!located.length && !wsRuns.length) return paraXml;

    // 2. resoudre les chevauchements de plages : par debut croissant, puis plage
    //    la plus large d'abord ; on garde les plages disjointes.
    located.sort((x, y) => (x.ps - y.ps) || ((y.pe - y.ps) - (x.pe - x.ps)));
    const kept = [];
    // Deux corrections dont les extraits se chevauchent mais dont les changements ne se
    // touchent pas (« le seuil réglementaire de lien fixé » / « fixé à 400 millions de
    // dirhams). ») sont posées toutes les deux ; sinon la plus large l'emporte.
    const memeIlot = (x, y) => x.a === y.a && x.b === y.b && x.ins === y.ins;
    const conflit = (x, y) => !memeIlot(x, y) && (x.a < y.b && y.a < x.b || x.a === y.a || (x.a === x.b && x.a > y.a && x.a < y.b) || (y.a === y.b && y.a > x.a && y.a < x.b));
    for (const c of located) {
      const overlaps = kept.some(k => c.ps < k.pe && c.pe > k.ps);
      const compatible = overlaps && c.isls.length && c.isls.some(it => !kept.some(k => k.isls.some(ki => memeIlot(it, ki)))) && !c.isls.some(it => kept.some(k => k.isls.some(ki => conflit(it, ki))));
      if (!overlaps || compatible) { kept.push(c); if (appliedFlags) appliedFlags[c.ci] = true; }
      else c.overlapped = true;
    }

    // 3. liste des ilots a appliquer (corrections gardees), dedupliques
    const applyIslands = []; const seen = new Set();
    for (const c of kept) {
      for (const it of c.isls) {
        const key = it.a + "|" + it.b + "|" + it.ins;
        if (seen.has(key)) continue;
        seen.add(key); applyIslands.push(it);
      }
    }
    // corrections ecartees mais COUVERTES -> comptees appliquees ; sinon orange.
    // "couverte" = soit ses marques sont deja posees a l'identique (redondance
    // d'ilots), soit sa zone est entierement incluse dans celle d'une correction
    // gardee : cette derniere reecrit toute la zone, donc appliquer la petite
    // serait redondant ou en conflit. On evite ainsi une fausse alerte orange
    // (ex: petit correctif de guillemet avale par une reecriture de phrase).
    for (const c of located) {
      if (!c.overlapped) continue;
      const islandRedundant = c.isls.length > 0 && c.isls.every(it => seen.has(it.a + "|" + it.b + "|" + it.ins));
      const spanCovered = kept.some(k => k.ps <= c.ps && k.pe >= c.pe);
      if ((islandRedundant || spanCovered) && appliedFlags) appliedFlags[c.ci] = true;
    }

    // 3b. espaces multiples : on ajoute les reductions qui ne chevauchent pas
    //     une correction deja retenue (celle-ci reecrit deja sa zone).
    for (const w of wsRuns) {
      if (kept.some(k => w.a < k.pe && w.b > k.ps)) continue;
      const key = w.a + "|" + w.b + "|" + w.ins;
      if (seen.has(key)) continue;
      seen.add(key); applyIslands.push(w);
    }

    // 4. appliquer de la fin vers le debut pour garder les positions valides
    let result = paraXml;
    applyIslands.sort((x, y) => y.a - x.a);
    for (const it of applyIslands) {
      result = spliceRange(result, combined, it.a, it.b, it.ins, changeId, date);
    }
    return result;
  };

  const downloadWord = async () => {
    const accepted = corrections.filter((_, i) => statuses[i] !== "rejected");
    const obsGardees = observations.filter((_, i) => obsStatus[i] !== "rejected");
    if (!accepted.length && !obsGardees.length && !surlignages.length) { setError("Aucune correction à télécharger."); return; }
    if (!fileBytes) { setError("Chargez un fichier .docx pour utiliser cette fonctionnalité."); return; }

    try {
      setNotApplied([]); setControleFinal(null);
      const zip = await JSZip.loadAsync(fileBytes);
      const docOrigine = await zip.file("word/document.xml").async("string");
      // Fiches : l'essentiel est surligné en jaune sur le document d'origine, avant les corrections
      // suivies (le moteur garde la mise en forme). Le texte n'est pas modifié.
      const marquage = cfg.fiche && surlignages.length ? surligner(docOrigine, surlignages.map(x => x.extrait)) : null;
      const docXml = marquage ? marquage.xml : docOrigine;
      const date = new Date().toISOString().split(".")[0] + "Z";
      const changeId = [100];

      // Process paragraph by paragraph
      const correctionsList = accepted.map(c => ({ original: c.original, suggested: c.suggested }));
      const appliedFlags = new Array(correctionsList.length).fill(false);
      // Rapports : les lignes du sommaire (styles « TM n » / « TOC n ») ne sont pas retouchées :
      // le sommaire se régénère depuis les titres corrigés.
      const ligneSommaire = para => cfg.rapport && /<w:pStyle w:val="(?:TM|TOC|toc) ?\d"/.test(para);
      const result = docXml.replace(/(<w:p\b[\s\S]*?<\/w:p>)/g, (para) =>
        ligneSommaire(para) ? para : applyTrackChangesToPara(para, correctionsList, appliedFlags, changeId, date)
      );

      zip.file("word/document.xml", result);

      // Rapports : les corrections de langue s'appliquent aussi aux notes de bas de page.
      let notesXml = zip.file("word/footnotes.xml") ? await zip.file("word/footnotes.xml").async("string") : null;
      const notesAvant = notesXml;
      if (relu && notesXml) {
        notesXml = notesXml.replace(/(<w:p\b[\s\S]*?<\/w:p>)/g, para => applyTrackChangesToPara(para, correctionsList, appliedFlags, changeId, date));
        zip.file("word/footnotes.xml", notesXml);
      }

      // Observations de cohérence : commentaires Word ancrés sur le paragraphe cité.
      let docFinal = result, commentsFinal = null, nonLocalises = 0;
      if (obsGardees.length) {
        const lire = async n => (zip.file(n) ? await zip.file(n).async("string") : null);
        const out = addComments({
          documentXml: result,
          commentsXml: await lire("word/comments.xml"),
          relsXml: await lire("word/_rels/document.xml.rels"),
          contentTypesXml: await lire("[Content_Types].xml"),
          footnotesXml: notesXml,
          date,
          comments: obsGardees.map(o => ({
            extrait: o.extrait,
            // Fiches : le commentaire se lit comme une remarque manuscrite, sans étiquette de relecture.
            texte: cfg.fiche ? o.observation
              : `[${o.gravite === "importante" ? "Important" : "À vérifier"} · ${CAT_OBS[o.categorie] || "Observation"}] ${o.observation}` + (o.extrait_lie ? `\nPassage lié : « ${o.extrait_lie} »` : ""),
          })),
        });
        zip.file("word/document.xml", out.documentXml);
        zip.file("word/comments.xml", out.commentsXml);
        docFinal = out.documentXml; commentsFinal = out.commentsXml; nonLocalises = out.nonLocalises;
        zip.file("word/_rels/document.xml.rels", out.relsXml);
        zip.file("[Content_Types].xml", out.contentTypesXml);
      }
      // Rapports : contrôle du fichier relu contre l'original (texte intact, noms remis, aucun code restant).
      if (relu) setControleFinal((v => (marquage ? { ...v, controles: v.controles.concat([{ ok: !marquage.nonTrouves.length,
        libelle: `${marquage.poses} passage${marquage.poses > 1 ? "s" : ""} surligné${marquage.poses > 1 ? "s" : ""} en jaune sur ${surlignages.length}`,
        detail: marquage.nonTrouves.length ? `Non retrouvé${marquage.nonTrouves.length > 1 ? "s" : ""} : « ${marquage.nonTrouves.slice(0, 3).join(" », « ")} »` : "" }]) } : v))(verifierFichierFinal({
        docAvant: docOrigine, docApres: docFinal, notesAvant, notesApres: notesXml, commentsApres: commentsFinal, table: tableAnalyse,
        corrections: { retenues: accepted.length, appliquees: appliedFlags.filter(Boolean).length },
        commentaires: obsGardees.length ? { total: obsGardees.length, nonLocalises } : null, fiche: !!cfg.fiche,
      })));
      const blob = await zip.generateAsync({
        type: "blob",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nomWord + suffixe;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      // Filet de securite : signaler les corrections qui n'ont pas pu etre placees
      const manques = accepted.filter((_, i) => !appliedFlags[i]);
      setNotApplied(manques);
    } catch(e) {
      setError("Erreur lors de la génération du fichier : " + e.message);
    }
  };
  // Envoi groupé : le bouton de téléchargement est aussi en haut de la page parente.
  useEffect(() => { if (embedded && embedded.dl) embedded.dl.current = downloadWord; });

  return (
    <div style={embedded ? {display:"flex",flexDirection:"column"} : {display:"flex",flexDirection:"column",height:"100%",overflow:"hidden"}}>
      {!embedded && <PageHeader
        title={cfg.title}
        sub={cfg.sub}
        right={<span style={{fontSize: 13,padding:"6px 12px",background:C.greenLight,borderRadius:999,color:C.green,display:"flex",alignItems:"center",gap:7}}><Icon n="bouclier" size={14}/>{consignes.filter(c => c.active !== false).length} consignes actives</span>}
      />}

      {error && <div role="alert" style={{margin:embedded ? "16px 0 0" : "16px 36px 0",padding:"11px 16px",background:C.redLight,border:`1px solid ${C.redLine}`,borderRadius:8,fontSize: 13.5,color:C.red}}>{error}</div>}
      {cfg.letters && !consignes.some(c => c && c.active !== false && ["lettre_ar","lettre_fr","lettres"].includes(c.doctype)) && (
        <div style={{margin:"16px 36px 0",padding:"11px 16px",background:C.amberLight,border:`1px solid ${C.amberLine}`,borderRadius:8,fontSize: 13.5,color:C.text}}>
          Aucune consigne de lettre n'est chargée : seuls le modèle et les contrôles de dates s'appliqueront. Importez le fichier de consignes des lettres (Fiches de consignes · Importer JSON · Enregistrer sur le serveur), puis rechargez la page.
        </div>
      )}

      {cfg.rapport && (
        <div role="note" style={{margin:"16px 36px 0",display:"flex",gap:12,alignItems:"flex-start",padding:"13px 16px",background:"#fff",border:`1px solid ${C.border}`,borderRadius:8,fontSize: 13.5,color:"#2E3646",lineHeight:1.55}}>
          <Icon n="cadenas" size={19} stroke={1.8} style={{color:C.navy,marginTop:1}}/>
          <div>Rapport confidentiel : avant l'envoi au modèle d'Anthropic, les noms des sociétés et des personnes, les adresses et les numéros d'immatriculation sont remplacés par des codes dans votre navigateur, et remis en clair dans le résultat : le modèle ne reçoit jamais le rapport réel. Vérifiez la liste avant de lancer l'analyse. Les chiffres, les dates et les marques non cochées restent lisibles.</div>
        </div>
      )}

      <div ref={zoneRef} style={embedded ? {padding:"16px 0 0"} : {flex:1,overflowY:"auto",padding:"20px 36px 36px",display:"grid",gridTemplateColumns:"minmax(320px,420px) minmax(0,1fr)",gap:20,alignItems:"start"}}>
        {/* Gauche (masquée dans l'envoi groupé : la page parente porte le fichier, les dates et le bouton) */}
        <div style={embedded ? {display:"none"} : {display:"flex",flexDirection:"column",gap:16}}>
          <Card>
            <SLabel>{relu ? "1 · Document" : "Document à corriger"}</SLabel>
            <div
              role="button" tabIndex={0}
              onClick={() => fileRef.current.click()}
              onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileRef.current.click(); } }}
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }}
              style={{border:`1.5px dashed ${fileName?C.navy2:C.border2}`,background:fileName?C.blueLight:C.cream,borderRadius:8,padding:"22px 16px",textAlign:"center",cursor:"pointer",transition:"all .2s"}}
            >
              <div style={{display:"flex",justifyContent:"center",color:C.navy,marginBottom:8}}><Icon n="doc" size={30} stroke={1.5}/></div>
              <div style={{fontSize: 14,fontWeight:500,color:C.text,wordBreak:"break-word"}}>{fileName || "Déposer le fichier ici ou cliquer pour le choisir"}</div>
              <div style={{fontSize: 12.5,color:C.text3,marginTop:4}}>{relu ? "Word (.docx) en français" : "Word (.docx) en français ou en arabe"} · les anciens .doc sont à convertir</div>
              {!fileName && cfg.allowDemo && <div style={{fontSize: 12.5,color:C.text3,marginTop:5,fontStyle:"italic"}}>Sans fichier : document de démonstration utilisé</div>}
            </div>
            <input ref={fileRef} type="file" accept=".docx,.doc,.pdf,.txt" style={{display:"none"}} onChange={e => handleFile(e.target.files[0])} />
          </Card>

          {!relu && (
          <Card>
            <SLabel>Type de document</SLabel>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:7}}>
              {cfg.docTypes.map(([id,label,sub]) => (
                <div key={id} onClick={() => setDocType(id)} style={{padding:"8px 12px",border:`1px solid ${docType===id?C.navy2:C.border}`,borderRadius:7,cursor:"pointer",background:docType===id?C.navy2:"#fff",color:docType===id?"#fff":C.text,transition:"all .15s"}}>
                  <div style={{fontSize:13,fontWeight:500}}>{label}</div>
                  <div style={{fontSize:11,opacity:.6,marginTop:2}}>{sub}</div>
                </div>
              ))}
            </div>
          </Card>
          )}

          {hasDates && (
          <Card>
            <SLabel>Dates du communiqué</SLabel>
            <div onClick={() => setDateOn(v => !v)} style={{display:"flex",alignItems:"center",gap:9,padding:"7px 10px",border:`1px solid ${dateOn?C.navy2:C.border}`,borderRadius:7,cursor:"pointer",background:dateOn?C.blueLight:"#fff",marginBottom:dateOn?8:0,transition:"all .15s"}}>
              <div style={{width:15,height:15,border:`1.5px solid ${dateOn?C.navy2:C.border2}`,borderRadius:4,background:dateOn?C.navy2:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                {dateOn && <svg width="9" height="7" viewBox="0 0 9 7" fill="none"><path d="M1 3.5L3 5.5L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round"/></svg>}
              </div>
              <div>
                <div style={{fontSize:13,fontWeight:500,color:C.text}}>Insérer ou rectifier les dates</div>
                <div style={{fontSize:11,color:C.text3,marginTop:1}}>« Fait à Rabat, le… » et « soit le… », en suivi des modifications</div>
              </div>
            </div>
            {dateOn && (
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                <div>
                  <div style={{fontSize:11.5,fontWeight:500,color:C.text2,marginBottom:4}}>Date de publication</div>
                  <input type="date" value={pubDate} onChange={e => onPubChange(e.target.value)} style={{width:"100%",padding:"6px 8px",border:`1px solid ${C.border2}`,borderRadius:6,fontFamily:"inherit",fontSize:13,color:C.text,boxSizing:"border-box"}}/>
                  <div style={{fontSize:11,marginTop:3,color:pubDate && !isThursday(pubDate)?C.amber:C.text3}}>{formatLongFR(pubDate)}{pubDate && !isThursday(pubDate) ? " · ce n'est pas un jeudi" : ""}</div>
                </div>
                <div>
                  <div style={{fontSize:11.5,fontWeight:500,color:C.text2,marginBottom:4}}>Date limite des observations</div>
                  <input type="date" value={deadline} onChange={e => { setDeadline(e.target.value); setDeadlineManual(true); }} style={{width:"100%",padding:"6px 8px",border:`1px solid ${C.border2}`,borderRadius:6,fontFamily:"inherit",fontSize:13,color:C.text,boxSizing:"border-box"}}/>
                  <div style={{fontSize:11,marginTop:3,color:C.text3}}>
                    {formatLongFR(deadline)}{" · "}
                    {deadlineManual
                      ? <span onClick={recalcDeadline} style={{color:C.navy2,textDecoration:"underline",cursor:"pointer"}}>recalculer</span>
                      : "J+10, reportée au lundi si week-end"}
                  </div>
                </div>
              </div>
            )}
          </Card>
          )}

          {cfg.letters && (
          <Card>
            <SLabel>Envoi et contrôles</SLabel>
            <div style={{fontSize:11.5,fontWeight:500,color:C.text2,marginBottom:4}}>Date d'envoi prévue</div>
            <input type="date" value={envoi} onChange={e => setEnvoi(e.target.value)} style={{width:"100%",padding:"6px 8px",border:`1px solid ${C.border2}`,borderRadius:6,fontFamily:"inherit",fontSize:13,color:C.text,boxSizing:"border-box"}}/>
            <div style={{fontSize:11,marginTop:3,color:envoi && ([0,6].includes(weekday(envoi)) || holidayOn(envoi))?C.amber:C.text3}}>
              {formatLongFR(envoi)}{envoi && [0,6].includes(weekday(envoi)) ? " · week-end" : ""}{envoi && holidayOn(envoi) ? ` · jour férié (${holidayOn(envoi).nom})` : ""}
            </div>
            <div style={{fontSize:11.5,color:C.text3,lineHeight:1.5,margin:"8px 0"}}>
              Contrôlés à partir de cette date : convocation au moins {DELAI_AUDITION_LEGAL} jours avant l'audition (décret n° 2.14.652, art. 18), réponse au moins {DELAI_REPONSE_MIN} jours après l'envoi, jamais un week-end ni un jour férié, références antérieures à l'envoi.
            </div>
            <div onClick={() => setVerifierEnLigne(v => !v)} style={{display:"flex",alignItems:"center",gap:9,padding:"7px 10px",border:`1px solid ${verifierEnLigne?C.navy2:C.border}`,borderRadius:7,cursor:"pointer",background:verifierEnLigne?C.blueLight:"#fff",transition:"all .15s"}}>
              <div style={{width:15,height:15,border:`1.5px solid ${verifierEnLigne?C.navy2:C.border2}`,borderRadius:4,background:verifierEnLigne?C.navy2:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                {verifierEnLigne && <svg width="9" height="7" viewBox="0 0 9 7" fill="none"><path d="M1 3.5L3 5.5L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round"/></svg>}
              </div>
              <div>
                <div style={{fontSize:13,fontWeight:500,color:C.text}}>Vérifier en ligne les dénominations</div>
                <div style={{fontSize:11,color:C.text3,marginTop:1}}>Ministères, départements, directions et organismes, qualité des destinataires · 10 recherches au plus, sources citées</div>
              </div>
            </div>
            {docType === "lettre_ar" && (
              <div style={{marginTop:10}}>
                <div style={{fontSize:11.5,fontWeight:500,color:C.text2,marginBottom:4}}>Destinataire (formules de politesse)</div>
                <select value={destinataire} onChange={e => setDestinataire(e.target.value)} style={{width:"100%",padding:"6px 8px",border:`1px solid ${C.border2}`,borderRadius:6,fontSize:13,color:C.text,background:"#fff"}}>
                  <option value="auto">Détection automatique</option>
                  <option value="public">Ministre ou dirigeant d'établissement public</option>
                  <option value="autre">Autre (société, association, avocat…)</option>
                </select>
                <div style={{fontSize:11,color:C.text3,marginTop:3,lineHeight:1.5}}>
                  {categorie ? `Catégorie retenue : ${categorie === "public" ? "ministre ou dirigeant d'établissement public" : "autre destinataire"}.` : phase === "done" && destinataire === "auto" ? "Catégorie non reconnue : choisissez-la pour appliquer les formules." : "Public : « الفاضل المحترم », « أحيط سيادتكم علما », « أطلب منكم التفضل مشكورين ». Autre : « أحيطكم علما », « أطلب من سيادتكم »."}
                </div>
              </div>
            )}
          </Card>
          )}

          {cfg.rapport && fileContent && (
          <Card>
            <SLabel>2 · Noms remplacés avant l'envoi</SLabel>
            <div onClick={() => setPseudoOn(v => !v)} style={{display:"flex",alignItems:"center",gap:9,padding:"7px 10px",border:`1px solid ${pseudoOn?C.navy2:C.border}`,borderRadius:7,cursor:"pointer",background:pseudoOn?C.blueLight:"#fff",marginBottom:8,transition:"all .15s"}}>
              <div style={{width:15,height:15,border:`1.5px solid ${pseudoOn?C.navy2:C.border2}`,borderRadius:4,background:pseudoOn?C.navy2:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                {pseudoOn && <svg width="9" height="7" viewBox="0 0 9 7" fill="none"><path d="M1 3.5L3 5.5L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round"/></svg>}
              </div>
              <div>
                <div style={{fontSize:13,fontWeight:500,color:C.text}}>Remplacer les noms des sociétés et des personnes</div>
                <div style={{fontSize:11,color:C.text3,marginTop:1}}>Avec les adresses et les numéros d'immatriculation. Le modèle ne voit que des codes ([SOC_1], [PERS_2], [ADR_3]…) ; les vrais noms sont remis dans le rapport relu</div>
              </div>
            </div>
            {pseudoOn && (<>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:6,marginBottom:12}}>
                {[["SOC","sociétés"],["PERS","personnes"],["ADR","adresses"],["ID","numéros"]].map(([t,l]) => (
                  <div key={t} style={{background:C.cream,borderRadius:6,padding:"8px 10px"}}>
                    <div style={{fontSize: 20,fontWeight:600,color:C.navy,lineHeight:1.2}}>{noms.filter(e => e.type === t && e.coche).length}</div>
                    <div style={{fontSize: 12,color:C.text2}}>{l}</div>
                  </div>
                ))}
              </div>
              {[["SOC","Sociétés et groupes","Le nom distinctif est remplacé ; « SA », « Groupe », « Maroc »… restent lisibles."],["PERS","Personnes","Prénoms et noms."],["ADR","Adresses","Numéro, voie, code postal, quartier et ville."],["ID","Numéros d'immatriculation","Registre du commerce, ICE, identifiant fiscal…"],["NOM","Autres noms propres repérés","Marques, lieux, concurrents cités dans les tableaux… Cochez ceux qui sont des sociétés ou des personnes."]].map(([type,titre,aide]) => {
                const liste = noms.filter(e => e.type === type);
                if (!liste.length) return null;
                const coches = liste.filter(e => e.coche).length;
                return (
                  <div key={type} style={{marginBottom:8}}>
                    <div style={{display:"flex",alignItems:"baseline",gap:8,marginBottom:3}}>
                      <span style={{fontSize:12,fontWeight:500,color:C.text2}}>{titre} · {coches} sur {liste.length}</span>
                      <span onClick={() => setNoms(ns => ns.map(e => e.type === type ? { ...e, coche: coches < liste.length } : e))} style={{fontSize:11,color:C.navy2,textDecoration:"underline",cursor:"pointer"}}>{coches < liste.length ? "tout cocher" : "tout décocher"}</span>
                    </div>
                    <div style={{fontSize:11,color:C.text3,marginBottom:4}}>{aide}</div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:4,maxHeight:type === "NOM" ? 120 : 160,overflowY:"auto"}}>
                      {liste.map(e => (
                        <span key={e.cle} role="checkbox" aria-checked={e.coche} tabIndex={0} title={e.formes.map(f => `${f.forme} (${f.n})`).join(" · ")} onClick={() => setNoms(ns => ns.map(x => x.cle === e.cle ? { ...x, coche: !x.coche } : x))}
                          onKeyDown={ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setNoms(ns => ns.map(x => x.cle === e.cle ? { ...x, coche: !x.coche } : x)); } }}
                          style={{fontSize: 12.5,padding:"3px 10px",borderRadius:999,cursor:"pointer",border:`1px solid ${e.coche?"transparent":C.border}`,background:e.coche?C.blueLight:"#fff",color:e.coche?C.navy:C.text3,textDecoration:e.coche?"none":"line-through"}}>
                          {e.libelle} <span style={{opacity:.6}}>{e.n}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
              <div style={{fontSize:11.5,fontWeight:500,color:C.text2,margin:"6px 0 3px"}}>Ajouter un nom oublié (un par ligne)</div>
              <textarea value={ajoutsNoms} onChange={e => setAjoutsNoms(e.target.value)} rows={2} placeholder={"Ex. : Sothema\nnuméro de registre du commerce"} style={{width:"100%",padding:"6px 8px",border:`1px solid ${C.border2}`,borderRadius:6,fontFamily:"inherit",fontSize:12.5,color:C.text,boxSizing:"border-box",resize:"vertical"}}/>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:4}}>
                <span style={{fontSize:11,color:tablePseudo && tablePseudo.collision ? C.red : C.text3}}>{tablePseudo ? (tablePseudo.collision ? "Le rapport contient déjà des codes entre crochets : remplacement impossible." : `${tablePseudo.nombre} élément(s) remplacé(s)`) : ""}</span>
                <span onClick={() => setApercu(v => !v)} style={{fontSize:11.5,color:C.navy2,textDecoration:"underline",cursor:"pointer"}}>{apercu ? "Masquer le texte envoyé" : "Voir le texte envoyé"}</span>
              </div>
              {apercu && tablePseudo && (
                <pre style={{marginTop:6,maxHeight:220,overflowY:"auto",whiteSpace:"pre-wrap",fontFamily:"inherit",fontSize:11.5,lineHeight:1.5,color:C.text2,background:C.cream2,border:`1px solid ${C.border}`,borderRadius:6,padding:"8px 10px"}}>{pseudonymiser(texteRapport.slice(0, 6000), tablePseudo)}{texteRapport.length > 6000 ? "\n…" : ""}</pre>
              )}
            </>)}
          </Card>
          )}

          <Card>
            <SLabel>{cfg.rapport ? `${fileContent ? 3 : 2} · Relectures` : cfg.fiche ? "2 · Relectures" : "Options de correction"}</SLabel>
            {relu && [["langue","Langue","Orthographe, grammaire, syntaxe, ponctuation · suivi des modifications"],["coherence","Cohérence",cfg.fiche ? "Chiffres et calculs, contradictions, omissions, modèle de fiche · commentaires Word" : "Contradictions de faits, erreurs de chiffres, renvois, omissions importantes · commentaires Word"],
              ...(cfg.fiche ? [["surlignage","Surlignage de l'essentiel","Procédure accélérée, closing ; acquéreur et cible : identité, droit applicable, groupe, activités, filiales, chiffres d'affaires · surligné en jaune"]] : [])].map(([k,label,sub]) => (
              <div key={k} onClick={() => setOptsR(o => ({...o,[k]:!o[k]}))} style={{display:"flex",alignItems:"center",gap:9,padding:"7px 10px",border:`1px solid ${optsR[k]?C.navy2:C.border}`,borderRadius:7,cursor:"pointer",background:optsR[k]?C.blueLight:"#fff",marginBottom:5,transition:"all .15s"}}>
                <div style={{width:15,height:15,border:`1.5px solid ${optsR[k]?C.navy2:C.border2}`,borderRadius:4,background:optsR[k]?C.navy2:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                  {optsR[k] && <svg width="9" height="7" viewBox="0 0 9 7" fill="none"><path d="M1 3.5L3 5.5L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round"/></svg>}
                </div>
                <div>
                  <div style={{fontSize:13,fontWeight:500,color:C.text}}>{label}</div>
                  <div style={{fontSize:11,color:C.text3,marginTop:1}}>{sub}</div>
                </div>
              </div>
            ))}
            {cfg.rapport && fileContent && <div style={{fontSize:11,color:C.text3,margin:"2px 0 4px"}}>{decouper(fileContent + "\n" + notes.flatMap(n => n.paras).join("\n")).length} partie(s) à relire pour la langue · {Math.round(fileContent.length / 1000)} 000 caractères{notes.length ? ` et ${notes.length} notes de bas de page` : ""}</div>}
            {!relu && [["forme","Corrections de forme","Orthographe, syntaxe, typographie"],["fond","Corrections de fond","Qualification juridique, structure"],["terminologie","Terminologie consacrée","Termes loi n°104-12"]].map(([k,label,sub]) => (
              <div key={k} onClick={() => setOpts(o => ({...o,[k]:!o[k]}))} style={{display:"flex",alignItems:"center",gap:9,padding:"7px 10px",border:`1px solid ${opts[k]?C.navy2:C.border}`,borderRadius:7,cursor:"pointer",background:opts[k]?C.blueLight:"#fff",marginBottom:5,transition:"all .15s"}}>
                <div style={{width:15,height:15,border:`1.5px solid ${opts[k]?C.navy2:C.border2}`,borderRadius:4,background:opts[k]?C.navy2:"#fff",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                  {opts[k] && <svg width="9" height="7" viewBox="0 0 9 7" fill="none"><path d="M1 3.5L3 5.5L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round"/></svg>}
                </div>
                <div>
                  <div style={{fontSize:13,fontWeight:500,color:C.text}}>{label}</div>
                  <div style={{fontSize:11,color:C.text3,marginTop:1}}>{sub}</div>
                </div>
              </div>
            ))}
            <button onClick={analyze} disabled={phase==="loading"} style={{width:"100%",marginTop:12,minHeight:48,padding:"10px",border:"none",borderRadius:6,background:phase==="loading"?"#8B93A3":C.navy,color:"#fff",fontSize: 15,fontWeight:600,cursor:phase==="loading"?"not-allowed":"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:10}}>
              {phase==="loading" ? <><Spinner/><span>Analyse en cours…</span></> : <span>Analyser et corriger</span>}
            </button>
          </Card>
        </div>

        {/* Droite */}
        <div>
          {phase==="idle" && (
            <Card style={{textAlign:"center",padding:"52px 24px"}}>
              <div style={{display:"flex",justifyContent:"center",color:C.border2,marginBottom:12}}><Icon n="liste" size={40} stroke={1.4}/></div>
              <p style={{fontSize: 14,color:C.text3,lineHeight:1.6,margin:0}}>Chargez un document et lancez l'analyse<br/>pour voir les corrections suggérées</p>
            </Card>
          )}

          {phase==="loading" && progress && (
            <Card style={{padding:"30px 20px"}}>
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:12}}>
                <Spinner/>
                {progress.total > 0 && (
                  <div style={{width:"100%",maxWidth:300}}>
                    <div style={{fontSize:12.5,color:C.navy2,marginBottom:5}}>Langue : partie {Math.min(progress.faits + 1, progress.total)} sur {progress.total}{progress.faits === progress.total ? " · terminé" : ""}</div>
                    <div style={{height:6,background:C.cream3,borderRadius:3,overflow:"hidden"}}><div style={{height:"100%",width:`${Math.round(100 * progress.faits / progress.total)}%`,background:C.navy2,transition:"width .4s"}}/></div>
                  </div>
                )}
                {progress.coherence && <div style={{fontSize:12.5,color:progress.coherence === "échec" ? C.red : C.navy2}}>Cohérence du rapport entier : {progress.coherence}</div>}
                <div style={{fontSize:11.5,color:C.text3,textAlign:"center",lineHeight:1.5}}>Un long rapport demande plusieurs minutes. Gardez cette page ouverte.</div>
              </div>
            </Card>
          )}

          {phase==="loading" && !progress && (
            <Card style={{padding:"36px 20px"}}>
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:14}}>
                <Spinner/>
                <div style={{display:"flex",flexDirection:"column",gap:7,width:"100%",maxWidth:240}}>
                  {steps.map((s,i) => (
                    <div key={i} style={{fontSize:12.5,color:i<loadStep?C.green:i===loadStep?C.navy2:C.text3,display:"flex",alignItems:"center",gap:7,fontWeight:i===loadStep?500:400,transition:"color .3s"}}>
                      <span style={{width:6,height:6,borderRadius:"50%",background:i<loadStep?C.green:i===loadStep?C.navy2:C.cream3,flexShrink:0}}/>
                      {s}
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {phase==="results" && (
            <div style={{display:"flex",flexDirection:"column",gap:16}}>
              <Card>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:14}}>
                  <h2 style={H2}>Résumé de l'analyse</h2>
                  {!relu && score != null && <span style={{background:score>=7?C.greenLight:C.amberLight,color:score>=7?C.green:C.amber,padding:"4px 11px",borderRadius:999,fontSize: 13,fontWeight:600}}>Score : {score}/10</span>}
                </div>
                <div style={{display:"grid",gridTemplateColumns:`repeat(${relu ? 3 : 4},minmax(0,1fr))`,gap:12,marginBottom:14}}>
                  {(relu
                    ? [[cfg.fiche ? "corrections de langue et de forme" : "corrections de langue",corrections.length,C.navy],["observations importantes",observations.filter(o=>o.gravite==="importante").length,C.red],["points à vérifier",observations.filter(o=>o.gravite!=="importante").length,C.amber]]
                    : [["forme",corrections.filter(c=>c.type==="forme").length,C.navy],["fond",corrections.filter(c=>c.type==="fond").length,C.amber],["terminologie",corrections.filter(c=>c.type==="terminologie"||c.type==="bilingue").length,C.green],["score",score+"/10",C.navy]]).map(([label,val,color]) => (
                    <div key={label}>
                      <div style={{fontSize: 28,fontWeight:600,color,lineHeight:1.15}}>{val}</div>
                      <div style={{fontSize: 13,color:C.text2,marginTop:2}}>{label}</div>
                    </div>
                  ))}
                </div>
                <div style={{fontSize: 13.5,color:C.text2,lineHeight:1.6,padding:"10px 12px",background:C.cream,borderRadius:6}}>{synthese}</div>
                {grille && (grille.societes.length > 0 || grille.sens.length > 0) && (
                  <details style={{marginTop:8,fontSize:12.5,color:C.text2}}>
                    <summary style={{cursor:"pointer",color:C.navy2,fontWeight:500}}>Grille de relecture ({grille.societes.length} société(s), {grille.sens.length} fait(s) vérifié(s))</summary>
                    <div style={{marginTop:6,lineHeight:1.6}}>
                      {grille.societes.map((g, i) => {
                        const pb = [g.forme_juridique === "manquante" && "forme juridique", ["a_corriger","absent"].includes(g.droit_applicable) && "droit applicable", ["a_corriger","absente"].includes(g.immatriculation) && "immatriculation", g.denomination_constante === false && "dénomination variable"].filter(Boolean);
                        return <div key={"s"+i} dir="auto">{pb.length ? "⚠" : "✓"} {g.societe}{pb.length ? " : " + pb.join(", ") : ""}</div>;
                      })}
                      {grille.sens.filter(f => f.verdict === "incoherent").map((f, i) => <div key={"f"+i} dir="auto" style={{color:C.amber}}>⚠ {f.fait}</div>)}
                      {grille.sens.length > 0 && !grille.sens.some(f => f.verdict === "incoherent") && <div>✓ Aucun contresens relevé dans les faits du communiqué.</div>}
                    </div>
                  </details>
                )}
                {appel && <div style={{marginTop:8,fontSize: 12,color:C.text3}}>Modèle : {appel.modele}</div>}
              </Card>

              {verifications.length > 0 && (
              <Card>
                <h2 style={{...H2,marginBottom:10}}>Dénominations vérifiées en ligne ({verifications.length})</h2>
                {verifications.map((v,i) => (
                  <div key={i} style={{fontSize:12.5,color:C.text,lineHeight:1.5,padding:"7px 10px",border:`1px solid ${C.border}`,borderRadius:6,marginBottom:5,unicodeBidi:"plaintext"}}>
                    <span style={{fontWeight:600,color:v.statut==="confirme"?C.green:v.statut==="a_corriger"?C.amber:C.text3}}>{v.statut==="confirme"?"Confirmé":v.statut==="a_corriger"?"À corriger":"Non vérifié"}</span>
                    {" · "}{v.entite}{v.explication ? ` : ${v.explication}` : ""}
                    {v.source_url && <> · <a href={v.source_url} target="_blank" rel="noopener noreferrer" style={{color:C.navy2}}>{v.source_titre || "source"}</a></>}
                  </div>
                ))}
              </Card>
              )}

              {warnings.length > 0 && (
              <Card>
                <h2 style={{...H2,marginBottom:10,display:"flex",alignItems:"center",gap:8}}><Icon n="alerte" size={18} style={{color:C.amber}}/>Vérifications structurelles ({warnings.length})</h2>
                {warnings.map((w,i) => (
                  <div key={i} style={{fontSize: 13.5,color:C.text,lineHeight:1.55,padding:"10px 13px",background:C.amberLight,border:`1px solid ${C.amberLine}`,borderRadius:6,marginBottom:8,unicodeBidi:"plaintext"}}>{w.message}</div>
                ))}
                <div style={{fontSize:11.5,color:C.text3,fontStyle:"italic",marginTop:2}}>Signalements pour relecture, sans correction automatique du fichier.</div>
              </Card>
              )}

              {cfg.fiche && surlignages.length > 0 && (
                <Card>
                  <h2 style={{...H2,marginBottom:4}}>Essentiel surligné ({surlignages.length})</h2>
                  <p style={{fontSize: 13,color:C.text3,margin:"0 0 12px"}}>Ces passages sont surlignés en jaune dans la fiche relue, pour aller à l'essentiel.</p>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:16}}>
                    {[["operation","Opération",ELEMENTS_OPERATION],["acquereur","Acquéreur",ELEMENTS_FICHE],["cible","Cible",ELEMENTS_FICHE]].map(([partie, titre, liste]) => {
                      const elements = liste.filter(([e]) => surlignages.some(x => x.partie === partie && x.element === e));
                      // Procédure normale : pas de demande à surligner, ce n'est pas un manque.
                      const absents = liste.filter(([e]) => e !== "procedure" && !surlignages.some(x => x.partie === partie && x.element === e));
                      return (
                        <div key={partie}>
                          <div style={{fontSize: 13,fontWeight:600,color:C.navy,marginBottom:6}}>{titre}</div>
                          {elements.map(([e, libelle]) => (
                            <div key={e} style={{marginBottom:7}}>
                              <div style={{fontSize: 11.5,fontWeight:600,letterSpacing:".04em",textTransform:"uppercase",color:C.text3}}>{libelle}</div>
                              {surlignages.filter(x => x.partie === partie && x.element === e).map((x, i) => (
                                <div key={i} style={{fontSize: 13.5,color:C.text,lineHeight:1.5,marginTop:2}}><mark style={{background:"#FFF176",color:"inherit",padding:"0 2px",borderRadius:2}}>{x.extrait}</mark></div>
                              ))}
                            </div>
                          ))}
                          {absents.length > 0 && <div style={{fontSize: 12.5,color:C.text3,marginTop:6}}>Non repéré dans la fiche : {absents.map(([, l]) => (l.startsWith("CA") ? l : l.charAt(0).toLowerCase() + l.slice(1))).join(", ")}.</div>}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              {relu && observations.length > 0 && (
              <Card>
                <h2 style={{...H2,marginBottom:4}}>Observations de cohérence ({observations.length})</h2>
                <p style={{fontSize: 13,color:C.text3,margin:"0 0 12px"}}>Chaque observation gardée devient un commentaire dans la marge du fichier Word, sur le paragraphe cité. Le texte n'est pas modifié.</p>
                {observations.map((o,i) => {
                  const ecartee = obsStatus[i] === "rejected";
                  const imp = o.gravite === "importante";
                  return (
                    <article key={i} style={{padding:"12px 14px",border:`1px solid ${imp?C.redLine:C.amberLine}`,borderRadius:6,marginBottom:10,background:imp?C.redLight:C.amberLight,opacity:ecartee?.45:1,transition:"opacity .2s"}}>
                      <div style={{fontSize: 12,fontWeight:600,letterSpacing:".04em",textTransform:"uppercase",color:imp?C.red:C.amber}}>
                        {imp?"Important":"À vérifier"} · {CAT_OBS[o.categorie] || "Observation"}{o.source === "regle" ? " · contrôle automatique" : ""}{!o.localise ? " · passage non localisé" : ""}
                      </div>
                      <p style={{fontSize: 14,color:C.text,lineHeight:1.55,margin:"5px 0 6px"}}>{o.observation}</p>
                      <div dir="auto" style={{fontSize: 13,color:C.text2,fontStyle:"italic",unicodeBidi:"plaintext"}}>« {o.extrait} »</div>
                      {o.extrait_lie && <div dir="auto" style={{fontSize: 13,color:C.text2,marginTop:3,fontStyle:"italic",unicodeBidi:"plaintext"}}>Passage lié : « {o.extrait_lie} »</div>}
                      <div style={{display:"flex",gap:8,marginTop:10}}>
                        <button type="button" aria-pressed={!ecartee} onClick={() => setObsStatus(p => ({...p,[i]:"accepted"}))} style={btnChoix(!ecartee)}>Garder</button>
                        <button type="button" aria-pressed={ecartee} onClick={() => setObsStatus(p => ({...p,[i]:"rejected"}))} style={btnChoix(ecartee)}>Écarter</button>
                      </div>
                    </article>
                  );
                })}
              </Card>
              )}

              {(!relu || corrections.length > 0) && (
              <Card>
                <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:10}}>
                  <h2 style={H2}>{cfg.fiche ? "Corrections de langue et de forme" : relu ? "Corrections de langue" : "Corrections suggérées"} ({corrections.length})</h2>
                  <div style={{display:"flex",gap:8}}>
                    <button type="button" onClick={acceptAll} style={btnSecondaire}>Tout accepter</button>
                    <button type="button" onClick={rejectAll} style={btnSecondaire}>Tout rejeter</button>
                  </div>
                </div>
                {corrections.map((c,i) => {
                  const rejetee = statuses[i] === "rejected";
                  return (
                    <div key={i} style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:"8px 16px",padding:"11px 0",borderTop:`1px solid ${C.line}`,opacity:rejetee?.45:1,transition:"opacity .2s"}}>
                      <div style={{minWidth:0,flex:"1 1 320px"}}>
                        <div style={{display:"flex",flexWrap:"wrap",alignItems:"baseline",gap:"2px 7px"}}>
                          <span style={{fontSize: 14,color:C.red,textDecoration:"line-through",wordBreak:"break-word"}}>{c.original}</span>
                          <span aria-hidden="true" style={{color:C.text3}}>→</span>
                          <span style={{fontSize: 14,color:C.green,fontWeight:500,whiteSpace:"pre-line",wordBreak:"break-word"}}>{c.suggested}</span>
                        </div>
                        <div style={{fontSize: 12.5,color:C.text2,marginTop:3,lineHeight:1.5,display:"flex",flexWrap:"wrap",alignItems:"center",gap:6}}>
                          {!relu && c.type && <Badge t={c.type.toUpperCase()} small/>}
                          {c.code && <span style={{color:C.text3,fontFamily:"monospace"}}>{c.code}</span>}
                          <span>{c.reason}</span>
                        </div>
                      </div>
                      <div style={{display:"flex",gap:6,flexShrink:0}}>
                        <button type="button" aria-label="Accepter" title="Accepter" aria-pressed={!rejetee} onClick={() => setStatus(i,"accepted")} style={btnIcone(!rejetee,"ok")}><Icon n="ok"/></button>
                        <button type="button" aria-label="Rejeter" title="Rejeter" aria-pressed={rejetee} onClick={() => setStatus(i,"rejected")} style={btnIcone(rejetee,"non")}><Icon n="non"/></button>
                      </div>
                    </div>
                  );
                })}
              </Card>
              )}

              {TYPES_NOM[docType] && fileBytes && (
                <Card>
                  <label htmlFor={`nom-word-${docType}`} style={{display:"block",fontSize:13.5,fontWeight:600,color:C.navy,marginBottom:6}}>Nom du fichier Word</label>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <input id={`nom-word-${docType}`} type="text" value={nomSaisi === null ? nomWord : nomSaisi} onChange={e => setNomSaisi(e.target.value)} style={champNom}/>
                    <span style={{fontSize:13,color:C.text2,flexShrink:0}}>{suffixe}</span>
                  </div>
                  <div style={{display:"flex",flexWrap:"wrap",gap:12,alignItems:"center",marginTop:8,fontSize:12.5,color:C.text2}}>
                    <span style={{wordBreak:"break-word"}}>{nomPropose ? "" : "Les noms des parties n'ont pas été trouvés dans le document. "}Fichier reçu : {fileName}</span>
                    {nomPropose && nomWord !== nomOrigine && <button type="button" onClick={() => setNomSaisi(nomOrigine)} style={lienNom}>Garder le nom reçu</button>}
                    {nomPropose && nomWord !== nomPropose && <button type="button" onClick={() => setNomSaisi(null)} style={lienNom}>Reprendre le nom de l'opération</button>}
                  </div>
                </Card>
              )}

              <button onClick={downloadWord} style={{width:"100%",minHeight:54,padding:"12px",border:"none",borderRadius:8,background:C.gold,color:C.text,fontSize: 15,fontWeight:600,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:10}}>
                <Icon n="telecharger" size={18}/> {cfg.rapport ? "Télécharger le rapport relu (.docx)" : cfg.fiche ? "Télécharger la fiche relue (.docx)" : "Télécharger Word (.docx) avec corrections"}
              </button>

              {relu && controleFinal && (
                <Card style={{border:`1px solid ${controleFinal.ok ? C.greenLine : C.redLine}`}}>
                  <div style={{fontSize: 15,fontWeight:600,color:controleFinal.ok ? C.green : C.red,marginBottom:8,display:"flex",alignItems:"center",gap:8}}><Icon n={controleFinal.ok ? "ok" : "alerte"} size={18}/>{controleFinal.ok ? "Fichier relu vérifié" : "Fichier relu : points à vérifier"}</div>
                  {controleFinal.controles.map((c, i) => (
                    <div key={i} style={{fontSize: 13.5,color:"#2E3646",lineHeight:1.5,marginBottom:4,display:"flex",gap:8}}>
                      <Icon n={c.ok ? "ok" : "non"} size={15} style={{color:c.ok ? C.green : C.red,marginTop:3}}/>
                      <div>{c.libelle}{c.detail && <div style={{fontSize: 12.5,color:C.text3,marginTop:2}}>{c.detail}</div>}</div>
                    </div>
                  ))}
                </Card>
              )}

              {notApplied.length > 0 && (
                <Card style={{border:`1px solid ${C.amberLine}`,background:C.amberLight}}>
                  <div style={{fontSize: 15,fontWeight:600,color:C.amber,marginBottom:6,display:"flex",alignItems:"center",gap:8}}><Icon n="alerte" size={18}/>{notApplied.length} correction(s) non appliquée(s) au fichier Word</div>
                  <div style={{fontSize:12,color:C.text2,marginBottom:8,lineHeight:1.5}}>Ces corrections n'ont pas pu être localisées exactement dans le document et doivent être faites à la main. Toutes les autres ont bien été appliquées dans le fichier téléchargé.</div>
                  {notApplied.map((c,i) => (
                    <div key={i} style={{fontSize:12,padding:"6px 9px",background:"#fff",border:`1px solid ${C.border}`,borderRadius:6,marginBottom:5}}>
                      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:3}}>
                        {c.code && <span style={{fontFamily:"monospace",color:C.text3,fontSize:10.5}}>{c.code}</span>}
                        {c.reason && <span style={{color:C.text3,fontSize:11}}>{c.reason}</span>}
                      </div>
                      <span style={{color:C.red,textDecoration:"line-through"}}>{c.original}</span>
                      <span style={{color:C.text3,margin:"0 5px"}}>→</span>
                      <span style={{color:C.green,fontWeight:500,whiteSpace:"pre-line"}}>{c.suggested}</span>
                    </div>
                  ))}
                </Card>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── HISTORIQUE ──
function HistoriquePage({history}) {
  return (
    <div style={{display:"flex",flexDirection:"column",height:"100%"}}>
      <PageHeader title="Historique" sub="Documents traités dans cette session"/>
      <div style={{padding:"22px 36px 36px",flex:1,overflowY:"auto"}}>
        <Card>
          {history.length === 0 ? (
            <div style={{textAlign:"center",padding:"44px 20px",color:C.text3}}>
              <div style={{display:"flex",justifyContent:"center",color:C.border2,marginBottom:12}}><Icon n="horloge" size={38} stroke={1.4}/></div>
              <p style={{fontSize: 14,margin:0}}>Aucune correction effectuée dans cette session</p>
            </div>
          ) : (
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:12.5}}>
              <thead>
                <tr style={{borderBottom:`1px solid ${C.cream3}`}}>
                  {["Document","Type","Corrections","Score","Date"].map(h => <th key={h} style={{padding:"8px 13px",textAlign:"left",fontSize:10.5,fontWeight:500,color:C.text3,textTransform:"uppercase",letterSpacing:".05em"}}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {history.map(h => (
                  <tr key={h.id} style={{borderBottom:`1px solid ${C.cream2}`}}>
                    <td style={{padding:"9px 13px",fontWeight:500}}>{h.file}</td>
                    <td style={{padding:"9px 13px"}}><span style={{background:CAT_BG.FORME,color:CAT_FG.FORME,padding:"1px 7px",borderRadius:20,fontSize:10.5,fontWeight:600}}>{TYPE_LABELS[h.type]||h.type}</span></td>
                    <td style={{padding:"9px 13px"}}>{h.corrections}</td>
                    <td style={{padding:"9px 13px"}}><span style={{background:h.score>=7?C.greenLight:C.amberLight,color:h.score>=7?C.green:C.amber,padding:"2px 7px",borderRadius:20,fontSize:11,fontWeight:600}}>{h.score}/10</span></td>
                    <td style={{padding:"9px 13px",color:C.text3}}>{h.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}

// ── DASHBOARD ──
// Utilisation de la plateforme par tous (comptage anonyme, api/usage.js).
function UtilisationCard() {
  const [u, setU] = useState(null);
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    fetch(`/api/usage?version=${NOUVEAUTES.id}`, { headers: authHeaders() })
      .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(setU).catch(() => setErreur(true));
  }, []);
  const max = u ? Math.max(1, ...u.jours.map(j => j.n)) : 1;
  const jours = u ? u.jours.slice(-14) : [];
  const jj = iso => { const [a, m, d] = iso.split("-").map(Number); return new Date(a, m - 1, d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }); };
  return (
    <Card style={{flexShrink:0}}>
      <h2 style={{...H2,fontSize:17}}>Utilisation par tous les collègues</h2>
      <p style={{fontSize:12.5,color:C.text2,margin:"4px 0 14px",lineHeight:1.5}}>Depuis la version de {NOUVEAUTES.date.toLowerCase()}. Comptage anonyme par navigateur : une personne qui utilise deux ordinateurs compte deux fois.</p>
      {erreur ? <div role="alert" style={{fontSize:13,color:C.red}}>Les chiffres n'ont pas pu être chargés. Rouvrez le tableau de bord pour réessayer.</div>
        : !u ? <div style={{fontSize:13,color:C.text3}}>Chargement…</div>
        : <>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:16}}>
            {[[u.navigateurs,"navigateurs actifs"],[u.fenetre,"ont vu l'annonce"],[u.refus,"ont choisi « Ne plus afficher »"],[u.groupe,"ont utilisé l'envoi groupé"]].map(([n, label]) => (
              <div key={label}><div style={{fontSize:26,fontWeight:600,color:C.navy,lineHeight:1.1}}>{n}</div><div style={{fontSize:12.5,color:C.text2,marginTop:2}}>{label}</div></div>
            ))}
          </div>
          {jours.length > 0 && <div style={{marginTop:18}}>
            <div style={{fontSize:13,fontWeight:600,color:C.navy,marginBottom:8}}>Navigateurs actifs par jour</div>
            {jours.map(j => (
              <div key={j.jour} style={{display:"flex",alignItems:"center",gap:10,fontSize:12.5,marginBottom:6}}>
                <span style={{flex:"0 0 96px",color:C.text2}}>{jj(j.jour)}</span>
                <div style={{flex:1,height:8,background:C.cream2,borderRadius:4}}><div style={{height:8,borderRadius:4,background:C.navy2,width:`${Math.round(100 * j.n / max)}%`}}/></div>
                <span style={{minWidth:24,textAlign:"right",fontWeight:600,color:C.text}}>{j.n}</span>
              </div>
            ))}
          </div>}
        </>}
    </Card>
  );
}

function DashboardPage({history}) {
  const total = history.length;
  const totalCorr = history.reduce((s,h) => s+h.corrections, 0);
  const avg = total ? (history.reduce((s,h) => s+h.score, 0)/total).toFixed(1) : "-";
  const freq = {};
  history.forEach(h => h.data?.forEach(c => { const k = c.original.substring(0,26); freq[k] = (freq[k]||0)+1; }));
  const sorted = Object.entries(freq).sort((a,b) => b[1]-a[1]).slice(0,5);
  const maxF = sorted[0]?.[1]||1;
  const types = {};
  history.forEach(h => h.data?.forEach(c => { types[c.type] = (types[c.type]||0)+1; }));
  const typeTotal = Object.values(types).reduce((s,v) => s+v, 0)||1;
  const tc = {forme:"#3b82f6",fond:C.gold,terminologie:C.green,bilingue:C.purple};

  return (
    <div style={{display:"flex",flexDirection:"column",height:"100%"}}>
      <PageHeader title="Tableau de bord" sub="Statistiques et erreurs fréquentes"/>
      <div style={{flex:1,overflowY:"auto",padding:"22px 36px 36px",display:"flex",flexDirection:"column",gap:14}}>
        <UtilisationCard/>
        <h2 style={{...H2,fontSize:17,marginTop:8}}>Votre session en cours</h2>
        <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:11}}>
          {[["doc",total,"Documents traités",C.blueLight,C.navy],["crayon",totalCorr,"Corrections totales",C.amberLight,C.amber],["ok",0,"Acceptées",C.greenLight,C.green],["etoile",avg,"Score moyen",C.cream2,C.navy]].map(([icon,num,label,bg,fg]) => (
            <div key={label} style={{background:"#fff",border:`1px solid ${C.border}`,borderRadius:8,padding:"16px 18px",display:"flex",alignItems:"center",gap:13}}>
              <div style={{width:40,height:40,borderRadius:8,background:bg,color:fg,display:"flex",alignItems:"center",justifyContent:"center"}}><Icon n={icon} size={20} stroke={1.8}/></div>
              <div><div style={{fontSize: 26,fontWeight:600,color:C.navy,lineHeight:1.1}}>{num}</div><div style={{fontSize:12.5,color:C.text2,marginTop:2}}>{label}</div></div>
            </div>
          ))}
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
          <Card>
            <h2 style={{...H2,fontSize: 17,marginBottom:12}}>Erreurs les plus fréquentes</h2>
            {sorted.length === 0 ? <div style={{fontSize:13,color:C.text3,textAlign:"center",padding:18}}>Aucune donnée disponible</div> :
              sorted.map(([k,v]) => (
                <div key={k} style={{display:"flex",alignItems:"center",gap:9,padding:"6px 9px",background:C.cream2,borderRadius:5,marginBottom:5,fontSize:12.5}}>
                  <span style={{flex:"0 0 130px",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={k}>{k}</span>
                  <div style={{flex:1,height:3,background:C.cream3,borderRadius:2}}><div style={{height:3,background:C.navy2,borderRadius:2,width:`${Math.round(v/maxF*100)}%`}}/></div>
                  <span style={{fontSize:11.5,color:C.text3,minWidth:22,textAlign:"right"}}>{v}×</span>
                </div>
              ))
            }
          </Card>
          <Card>
            <h2 style={{...H2,fontSize: 17,marginBottom:12}}>Répartition par type</h2>
            {Object.keys(types).length === 0 ? <div style={{fontSize:13,color:C.text3,textAlign:"center",padding:18}}>Aucune donnée disponible</div> :
              Object.entries(types).map(([t,v]) => (
                <div key={t} style={{display:"flex",alignItems:"center",gap:9,fontSize:12.5,marginBottom:9}}>
                  <div style={{width:9,height:9,borderRadius:2,background:tc[t]||"#aaa",flexShrink:0}}/>
                  <div style={{flex:1}}>{t.charAt(0).toUpperCase()+t.slice(1)}</div>
                  <div style={{minWidth:70}}><div style={{height:3,background:C.cream3,borderRadius:2}}><div style={{height:3,background:tc[t]||"#aaa",borderRadius:2,width:`${Math.round(v/typeTotal*100)}%`}}/></div></div>
                  <div style={{minWidth:22,textAlign:"right",color:C.text3}}>{v}</div>
                </div>
              ))
            }
          </Card>
        </div>
      </div>
    </div>
  );
}

// ── CONSIGNES FORM HELPERS (must be outside ConsignesPage to preserve focus) ──
function FInput({label, field, ph, area, form, setForm}) {
  return (
    <div>
      <div style={{fontSize:10.5,fontWeight:500,color:C.text2,textTransform:"uppercase",letterSpacing:".05em",marginBottom:4}}>{label}</div>
      {area
        ? <textarea value={form[field]||""} onChange={e => setForm(f => ({...f,[field]:e.target.value}))} placeholder={ph} rows={area} style={{width:"100%",padding:"7px 10px",border:`1px solid ${C.border}`,borderRadius:7,fontFamily:"inherit",fontSize:13,color:C.text,resize:"vertical",lineHeight:1.5}}/>
        : <input value={form[field]||""} onChange={e => setForm(f => ({...f,[field]:e.target.value}))} placeholder={ph} style={{width:"100%",padding:"7px 10px",border:`1px solid ${C.border}`,borderRadius:7,fontFamily:"inherit",fontSize:13,color:C.text}}/>
      }
    </div>
  );
}

function FSel({label, field, opts, form, setForm}) {
  return (
    <div>
      <div style={{fontSize:10.5,fontWeight:500,color:C.text2,textTransform:"uppercase",letterSpacing:".05em",marginBottom:4}}>{label}</div>
      <select value={form[field]||""} onChange={e => setForm(f => ({...f,[field]:e.target.value}))} style={{width:"100%",padding:"6px 9px",border:`1px solid ${C.border}`,borderRadius:7,fontFamily:"inherit",fontSize:13,color:C.text}}>
        {opts.map(([v,l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

const CODE_PREFIX = {FORME:"F",FOND:"D",TERMINOLOGIE:"T",BILINGUE:"B"};

// ── ASSISTANT DE CONSIGNES ──
// L'utilisateur décrit la correction voulue ; le serveur renvoie une fiche
// complète (et, pour une règle automatique, le résultat de ses essais).
function AssistantConsigne({consignes, onAdd, onClose}) {
  const [msgs, setMsgs] = useState([{role:"assistant", content:"Décrivez la correction que vous voulez voir appliquée, avec vos mots. Si possible, donnez un exemple : le texte fautif, puis le texte corrigé, et le type de document concerné (communiqué, décision, lettre).", intro:true}]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [essai, setEssai] = useState("");
  const [essaiRes, setEssaiRes] = useState(null);
  const endRef = useRef(null);
  useEffect(() => { if (endRef.current) endRef.current.scrollIntoView({block:"end"}); }, [msgs, busy]);
  const last = [...msgs].reverse().find(m => m.consigne);
  const light = consignes.map(c => ({code:c.code, doctype:c.doctype, mode:c.mode, label:c.label, active:c.active, text:c.text, examples:c.examples, regex:c.regex}));

  const send = async () => {
    const text = input.trim(); if (!text || busy) return;
    const next = [...msgs, {role:"user", content:text}];
    setMsgs(next); setInput(""); setBusy(true); setErr(""); setEssaiRes(null);
    try {
      const payload = next.filter(m => !m.intro).map(m => ({role:m.role, content: m.consigne ? `${m.content}\n[Proposition faite : ${JSON.stringify({doctype:m.consigne.doctype, category:m.consigne.category, mode:m.consigne.mode, label:m.consigne.label, text:m.consigne.text, examples:m.consigne.examples, regex:m.consigne.regex})}]` : m.content}));
      const r = await fetch("/api/assistant-consigne", {method:"POST", headers:{"Content-Type":"application/json", ...authHeaders()}, body: JSON.stringify({messages: payload, consignes: light})});
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
      setMsgs(m => [...m, {role:"assistant", content:d.message || "", consigne:d.consigne || null, essais:d.essais || [], doublon:d.doublon || "", alertes:d.alertes || []}]);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const tester = async () => {
    if (!essai.trim() || !last) return;
    setEssaiRes(null);
    try {
      const r = await fetch("/api/assistant-consigne", {method:"POST", headers:{"Content-Type":"application/json", ...authHeaders()}, body: JSON.stringify({essai, consigne:last.consigne})});
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
      setEssaiRes(d.corrections || []);
    } catch (e) { setErr(e.message); }
  };
  const ar = t => /[؀-ۿ]/.test(t || "");
  const bubble = (m, i) => (
    <div key={i} style={{alignSelf:m.role==="user"?"flex-end":"flex-start",maxWidth:"88%",background:m.role==="user"?C.navy:"#fff",color:m.role==="user"?"#fff":C.text,border:m.role==="user"?"none":`1px solid ${C.border}`,borderRadius:10,padding:"9px 12px",fontSize:13.5,lineHeight:1.55,whiteSpace:"pre-wrap"}}>
      <div dir="auto">{m.content}</div>
      {m.doublon && <div style={{marginTop:6,fontSize:12,color:C.amber}}>Consigne existante concernée : {m.doublon}</div>}
      {(m.alertes || []).map((a, k) => <div key={k} dir="auto" role="alert" style={{marginTop:6,fontSize:12.5,color:C.red}}>À trancher avant d'ajouter : {a}</div>)}
      {m.consigne && (
        <div style={{marginTop:9,border:`1px solid ${C.border2}`,borderRadius:8,padding:"10px 12px",background:C.cream}}>
          <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center",marginBottom:6}}>
            <span style={{fontWeight:600,color:C.navy,fontSize:13.5}}>{m.consigne.code} · {m.consigne.label}</span>
            <span style={{fontSize:11,background:"#fff",border:`1px solid ${C.border}`,borderRadius:8,padding:"1px 7px",color:C.text2}}>{TYPE_LABELS[m.consigne.doctype] || m.consigne.doctype}</span>
            <span style={{fontSize:11,background:m.consigne.mode==="regex"?C.greenLight:C.amberLight,color:m.consigne.mode==="regex"?C.green:C.amber,borderRadius:10,padding:"1px 7px"}}>{m.consigne.mode==="regex" ? "Correction automatique" : "Appliquée à la lecture par le correcteur"}</span>
          </div>
          <div dir="auto" style={{fontSize:13,color:C.text,lineHeight:1.55}}>{m.consigne.text}</div>
          {m.consigne.examples && <div dir="auto" style={{fontSize:12.5,color:C.text2,marginTop:6,whiteSpace:"pre-line"}}>{m.consigne.examples}</div>}
          {m.essais && m.essais.length > 0 && (
            <div style={{marginTop:8}}>
              <div style={{fontSize:11.5,fontWeight:600,color:C.text2,marginBottom:3}}>Essais exécutés</div>
              {m.essais.map((t, k) => (
                <div key={k} dir="auto" style={{fontSize:12.5,color:t.ok?C.green:C.red,lineHeight:1.5}}>
                  {t.ok ? "✓" : "✗"} {t.avant}{t.avant === t.attendu ? "  (inchangé, comme attendu)" : `  →  ${t.obtenu}`}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
  return (
    <div style={{position:"fixed",inset:0,background:"rgba(15,38,80,.35)",zIndex:50,display:"flex",justifyContent:"flex-end"}}>
      <div style={{width:"min(560px,100%)",height:"100%",background:C.cream,display:"flex",flexDirection:"column",boxShadow:"-6px 0 24px rgba(0,0,0,.15)"}}>
        <div style={{padding:"14px 18px",background:"#fff",borderBottom:`1px solid ${C.border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div>
            <div style={{fontSize:14,fontWeight:600,color:C.navy}}>Assistant de consignes</div>
            <div style={{fontSize:12,color:C.text3}}>Décrivez la correction ; l'assistant rédige la consigne et la vérifie.</div>
          </div>
          <button onClick={onClose} style={{border:`1px solid ${C.border2}`,background:"#fff",borderRadius:6,padding:"5px 10px",fontSize:13,cursor:"pointer",color:C.text2}}>Fermer</button>
        </div>
        <div style={{flex:1,overflowY:"auto",padding:"14px 18px",display:"flex",flexDirection:"column",gap:9}}>
          {msgs.map(bubble)}
          {busy && <div style={{alignSelf:"flex-start",fontSize:13,color:C.text3,display:"flex",gap:7,alignItems:"center"}}><Spinner/> Rédaction et vérification de la consigne…</div>}
          {err && <div style={{fontSize:13,color:C.red,background:C.redLight,border:"1px solid #f5b7b7",borderRadius:8,padding:"7px 10px"}}>Erreur : {err}</div>}
          <div ref={endRef}/>
        </div>
        {last && !busy && last === msgs[msgs.length-1] && (
          <div style={{padding:"10px 18px",background:"#fff",borderTop:`1px solid ${C.border}`}}>
            {last.consigne.mode === "regex" && (
              <div style={{marginBottom:8}}>
                <div style={{fontSize:11.5,fontWeight:500,color:C.text2,marginBottom:3}}>Essayer sur un texte (facultatif) : collez un passage d'un vrai document</div>
                <div style={{display:"flex",gap:6}}>
                  <textarea dir="auto" value={essai} onChange={e => setEssai(e.target.value)} rows={2} style={{flex:1,padding:"6px 8px",border:`1px solid ${C.border2}`,borderRadius:6,fontSize:13,resize:"vertical"}}/>
                  <button onClick={tester} style={{padding:"0 12px",border:`1px solid ${C.border2}`,background:"#fff",borderRadius:6,fontSize:13,cursor:"pointer",color:C.text2}}>Essayer</button>
                </div>
                {essaiRes && <div style={{marginTop:5,fontSize:12.5,color:C.text2,maxHeight:90,overflowY:"auto"}}>
                  {essaiRes.length === 0 ? "La consigne ne change rien dans ce texte." : essaiRes.map((c, k) => <div key={k} dir="auto">« {c.original} » → « {c.suggested} »</div>)}
                </div>}
              </div>
            )}
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              <button onClick={() => onAdd(last.consigne)} style={{padding:"8px 14px",border:"none",borderRadius:7,background:C.green,color:"#fff",fontSize:13.5,fontWeight:500,cursor:"pointer"}}>✓ Ajouter cette consigne</button>
              <span style={{fontSize:12,color:C.text3}}>ou écrivez ci-dessous ce qu'il faut changer.</span>
            </div>
          </div>
        )}
        <div style={{padding:"10px 18px 14px",background:"#fff",borderTop:`1px solid ${C.border}`,display:"flex",gap:8}}>
          <textarea dir="auto" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} rows={3} placeholder={"Ex. : dans les lettres en arabe, écrire « بواسطة البريد الإلكتروني » et non « عبر الإيميل »"} style={{flex:1,padding:"8px 10px",border:`1px solid ${C.border2}`,borderRadius:8,fontSize:13.5,resize:"none",color:C.text}}/>
          <button onClick={send} disabled={busy || !input.trim()} style={{padding:"0 16px",border:"none",borderRadius:8,background:busy||!input.trim()?"#9ca3af":C.navy,color:"#fff",fontSize:13.5,fontWeight:500,cursor:busy||!input.trim()?"not-allowed":"pointer"}}>Envoyer</button>
        </div>
      </div>
    </div>
  );
}

// ── CONSIGNES ──
function ConsignesPage({consignes, setConsignes, infos, onSaveServer, onReloadServer}) {
  const inactives = consignes.filter(c => c.active === false).length;
  const ORIGINE = { ajoutee: "Ajoutée par vous", modifiee: "Modifiée par vous" };
  const [selected, setSelected] = useState(null);
  const [filterType, setFilterType] = useState("");
  const [filterCat, setFilterCat] = useState("");
  const [form, setForm] = useState({});
  const [isNew, setIsNew] = useState(false);
  const [saved, setSaved] = useState(false);
  const [adminToken, setAdminToken] = useState("");
  const [serverMsg, setServerMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [assistant, setAssistant] = useState(false);
  // Consigne proposée par l'assistant : ajoutée à la liste, puis enregistrée sur
  // le serveur si le mot de passe administrateur est déjà saisi.
  const addFromAssistant = async fiche => {
    let code = fiche.code;
    if (consignes.some(c => c.code === code)) { const m = /^(.*-)(\d+)$/.exec(code); let n = m ? +m[2] : 1; do { n++; code = (m ? m[1] : code + "-") + String(n).padStart(2,"0"); } while (consignes.some(c => c.code === code)); }
    const nc = {...fiche, code, id: code};
    const liste = [...consignes, nc];
    setConsignes(liste); setSelected(nc.id); setForm({...nc}); setIsNew(false); setAssistant(false);
    if (!adminToken) { setServerMsg(`✓ Consigne ${code} ajoutée à la liste. Saisissez le mot de passe administrateur puis cliquez sur « Enregistrer sur le serveur » pour la conserver.`); return; }
    setBusy(true);
    try { const r = await onSaveServer(liste, adminToken); setServerMsg(`✓ Consigne ${code} ajoutée et enregistrée sur le serveur (${r.count} consignes).`); }
    catch (e) { setServerMsg("Erreur : consigne ajoutée à la liste mais non enregistrée (" + e.message + ")."); }
    setBusy(false);
  };

  const filtered = consignes.filter(c => (!filterType||c.doctype===filterType) && (!filterCat||c.category===filterCat));
  const selC = selected ? consignes.find(c => c.id===selected) : null;

  const selectC = c => { setSelected(c.id); setForm({...c}); setIsNew(false); setSaved(false); };
  const autoCode = (category, existing) => {
    const prefix = CODE_PREFIX[category] || "X";
    const nums = existing
      .filter(c => c.code && c.code.startsWith(prefix+"-"))
      .map(c => parseInt(c.code.split("-")[1])||0);
    const next = nums.length ? Math.max(...nums)+1 : 1;
    return `${prefix}-${String(next).padStart(2,"0")}`;
  };
  const newC = () => {
    const cat = "FORME";
    const code = autoCode(cat, consignes);
    setSelected(null); setIsNew(true); setSaved(false);
    setForm({code, id:code, doctype:"cp_fr", category:cat, mode:"claude", scope:["tout"], active:true, regex:null, label:"", text:"", examples:"", notes:"", version:"1.0"});
  };

  const save = () => {
    if (!form.code || !form.label || !form.text) return;
    if (isNew) {
      const nc = {...form, id:form.code, created:new Date().toLocaleDateString("fr-FR")};
      setConsignes(c => [...c, nc]);
      setSelected(nc.id); setIsNew(false);
    } else {
      setConsignes(cs => cs.map(c => c.id===selected ? {...c,...form,version:(parseFloat(c.version)+0.1).toFixed(1)} : c));
    }
    setSaved(true); setTimeout(() => setSaved(false), 2000);
  };

  // Suppression en deux clics (pas de window.confirm, bloqué dans certains navigateurs).
  const [confirmDel, setConfirmDel] = useState(false);
  const del = () => {
    if (!selected) return;
    if (!confirmDel) { setConfirmDel(true); setTimeout(() => setConfirmDel(false), 4000); return; }
    setConfirmDel(false);
    setConsignes(cs => cs.filter(c => c.id !== selected));
    setSelected(null); setIsNew(false);
  };

  const dup = () => {
    const c = consignes.find(x => x.id===selected); if (!c) return;
    const nc = {...c, id:c.code+"-bis", code:c.code+"-bis", created:new Date().toLocaleDateString("fr-FR"), version:"1.0"};
    setConsignes(cs => [...cs, nc]);
    setSelected(nc.id); setForm({...nc}); setIsNew(false);
  };

  const saveToServer = async () => {
    if (!adminToken) { setServerMsg("Saisissez d'abord le mot de passe administrateur."); return; }
    setBusy(true); setServerMsg("Enregistrement sur le serveur…");
    try {
      const r = await onSaveServer(consignes, adminToken);
      setServerMsg(`✓ Enregistré sur le serveur (${r.count} consignes)`);
      setTimeout(() => setServerMsg(""), 4000);
    } catch (e) {
      setServerMsg("Erreur : " + e.message);
    }
    setBusy(false);
  };

  const reloadFromServer = async () => {
    setBusy(true); setServerMsg("Rechargement depuis le serveur…");
    try {
      await onReloadServer();
      setSelected(null); setIsNew(false);
      setServerMsg("✓ Liste rechargée depuis le serveur");
      setTimeout(() => setServerMsg(""), 3000);
    } catch (e) {
      setServerMsg("Erreur : " + e.message);
    }
    setBusy(false);
  };

  return (
    <div style={{display:"flex",flexDirection:"column",height:"100%",overflow:"hidden"}}>
      <PageHeader
        title="Fiches de consignes"
        sub={`Règles de correction par type de document · ${consignes.length} consignes${inactives ? `, dont ${inactives} inactive${inactives > 1 ? "s" : ""}` : ""}`}
        right={
          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",justifyContent:"flex-end"}}>
            <input
              type="password"
              value={adminToken}
              onChange={e => setAdminToken(e.target.value)}
              placeholder="Mot de passe admin"
              style={{padding:"7px 10px",border:`1px solid ${C.border2}`,borderRadius:7,fontFamily:"inherit",fontSize:13,color:C.text,width:160}}
            />
            <button onClick={saveToServer} disabled={busy} style={{padding:"7px 14px",border:"none",borderRadius:7,background:busy?"#9ca3af":C.green,color:"#fff",fontSize:13.5,fontWeight:500,cursor:busy?"not-allowed":"pointer"}}>
              <Icon n="enregistrer" size={15} style={{verticalAlign:"-3px",marginRight:6}}/>Enregistrer sur le serveur
            </button>
            <button onClick={reloadFromServer} disabled={busy} style={{padding:"7px 14px",border:`1px solid ${C.border2}`,borderRadius:7,background:"#fff",color:C.text2,fontSize:13.5,fontWeight:500,cursor:busy?"not-allowed":"pointer"}}>
              ↻ Recharger
            </button>
            <button onClick={() => {
              const input = document.createElement("input");
              input.type = "file";
              input.accept = ".json";
              input.onchange = async e => {
                try {
                  const text = await e.target.files[0].text();
                  const data = JSON.parse(text);
                  const fiches = data.consignes || data;
                  if (!Array.isArray(fiches)) throw new Error("Format invalide");
                  // Pas de window.confirm : certains navigateurs (volet intégré de
                  // l'app Claude) bloquent les dialogues et annulent l'import.
                  // L'import ne touche que la liste locale ; « Recharger » l'annule.
                  setConsignes(fiches);
                  setSelected(null); setIsNew(false);
                  setServerMsg(`✓ ${fiches.length} fiches importées dans la liste. Cliquez sur « Enregistrer sur le serveur » pour les conserver (« Recharger » annule l'import).`);
                } catch(err) {
                  setServerMsg("Erreur d'import : " + err.message);
                }
              };
              input.click();
            }} style={{padding:"7px 14px",border:`1px solid ${C.border2}`,borderRadius:7,background:"#fff",color:C.text2,fontSize:13.5,fontWeight:500,cursor:"pointer"}}>
              <Icon n="dossier" size={15} style={{verticalAlign:"-3px",marginRight:6}}/>Importer JSON
            </button>
            <button onClick={() => {
              const data = JSON.stringify({version:"3.0",source:"OCE Platform",created:new Date().toLocaleDateString("fr-FR"),count:consignes.length,consignes}, null, 2);
              const blob = new Blob([data], {type:"application/json"});
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url; a.download = "fiches_consignes.json"; a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }} style={{padding:"7px 14px",border:`1px solid ${C.border2}`,borderRadius:7,background:"#fff",color:C.text2,fontSize:13.5,fontWeight:500,cursor:"pointer"}}>
              <Icon n="telecharger" size={15} style={{verticalAlign:"-3px",marginRight:6}}/>Exporter JSON
            </button>
            <button onClick={() => setAssistant(true)} style={{padding:"7px 14px",border:"none",borderRadius:7,background:C.gold,color:C.text,fontSize:13.5,fontWeight:600,cursor:"pointer"}}><Icon n="assistant" size={15} style={{verticalAlign:"-3px",marginRight:6}}/>Créer avec l'assistant</button>
            <button onClick={newC} style={{padding:"7px 14px",border:`1px solid ${C.border2}`,borderRadius:7,background:"#fff",color:C.text2,fontSize:13.5,fontWeight:500,cursor:"pointer"}}>+ Saisie manuelle</button>
          </div>
        }
      />
      {assistant && <AssistantConsigne consignes={consignes} onAdd={addFromAssistant} onClose={() => setAssistant(false)}/>}
      {serverMsg && <div style={{margin:"16px 36px 0",padding:"8px 14px",background:serverMsg.startsWith("Erreur")?C.redLight:C.greenLight,border:`1px solid ${serverMsg.startsWith("Erreur")?"#f5b7b7":"#a7d7b7"}`,borderRadius:8,fontSize:13.5,color:serverMsg.startsWith("Erreur")?C.red:C.green}}>{serverMsg}</div>}
      {infos.controle && <div style={{margin:"16px 36px 0",padding:"9px 14px",background:infos.controle.length?C.amberLight:C.greenLight,borderRadius:8,fontSize:13.5,lineHeight:1.5,color:infos.controle.length?C.amber:C.green}}>
        {infos.controle.length === 0 ? "✓ Contrôle de la liste enregistrée : aucun doublon ni contradiction détecté." : <>
          <strong>{infos.controle.length} point{infos.controle.length>1?"s":""} à trancher dans la liste enregistrée</strong>
          {infos.controle.map((a, k) => <div key={k} dir="auto">{a.genre === "doublon" ? "Doublon" : "Contradiction"} : {a.message}</div>)}</>}
      </div>}
      <div style={{flex:1,padding:"20px 36px 28px",overflow:"hidden",display:"grid",gridTemplateColumns:"300px minmax(0,1fr)",gap:14}}>
        {/* Liste */}
        <div style={{background:"#fff",border:`1px solid ${C.border}`,borderRadius:8,overflow:"hidden",display:"flex",flexDirection:"column"}}>
          <div style={{padding:"10px 12px",borderBottom:`1px solid ${C.border}`,display:"flex",gap:5}}>
            <select value={filterType} onChange={e => setFilterType(e.target.value)} style={{flex:1,minWidth:0,padding:"4px 7px",border:`1px solid ${C.border}`,borderRadius:5,fontSize:11.5,fontFamily:"inherit"}}>
              <option value="">Tous types</option>
              {Object.entries(TYPE_LABELS).filter(([k]) => k!=="tous").map(([v,l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select value={filterCat} onChange={e => setFilterCat(e.target.value)} style={{flex:1,minWidth:0,padding:"4px 7px",border:`1px solid ${C.border}`,borderRadius:5,fontSize:11.5,fontFamily:"inherit"}}>
              <option value="">Toutes</option>
              {["FORME","FOND","TERMINOLOGIE","BILINGUE"].map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div style={{overflowY:"auto",flex:1}}>
            {filtered.map(c => (
              <div key={c.id} onClick={() => selectC(c)} style={{padding:"8px 12px",borderBottom:`1px solid ${C.cream2}`,cursor:"pointer",display:"flex",alignItems:"center",gap:7,background:selected===c.id?"#edf2ff":"#fff",borderLeft:selected===c.id?`3px solid ${C.navy2}`:"3px solid transparent",opacity:c.active===false?.5:1,transition:"all .1s"}}>
                <span style={{fontSize:10.5,fontWeight:600,color:C.text3,minWidth:32,fontFamily:"monospace"}}>{c.code}</span>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:12,fontWeight:500,color:C.text,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{c.label}{c.active===false?" (inactive)":""}</div>
                  <div style={{fontSize:10.5,color:C.text3,marginTop:1}}>{TYPE_LABELS[c.doctype]||c.doctype}{infos.origines[c.code] && <strong style={{color:C.amber}}> · {ORIGINE[infos.origines[c.code]]}</strong>}</div>
                </div>
                <span style={{background:CAT_BG[c.category]||"#f0f0f0",color:CAT_FG[c.category]||"#555",padding:"1px 5px",borderRadius:20,fontSize:9,fontWeight:600,flexShrink:0}}>{c.category}</span>
              </div>
            ))}
            {filtered.length === 0 && <div style={{padding:18,fontSize:13,color:C.text3,textAlign:"center"}}>Aucune consigne</div>}
          </div>
          <div style={{padding:"7px 12px",borderTop:`1px solid ${C.cream2}`,fontSize:10.5,color:C.text3}}>{filtered.length} consigne{filtered.length>1?"s":""}</div>
        </div>

        {/* Éditeur */}
        <div style={{background:"#fff",border:`1px solid ${C.border}`,borderRadius:8,padding:20,overflowY:"auto",display:"flex",flexDirection:"column",gap:12}}>
          {!selected && !isNew ? (
            <div style={{textAlign:"center",padding:"44px 20px",color:C.text3}}>
              <div style={{display:"flex",justifyContent:"center",color:C.border2,marginBottom:12}}><Icon n="liste" size={38} stroke={1.4}/></div>
              <p style={{fontSize: 14,margin:0}}>Sélectionnez une consigne ou créez-en une nouvelle</p>
            </div>
          ) : (
            <>
              <div style={{display:"flex",alignItems:"center",gap:9,paddingBottom:12,borderBottom:`1px solid ${C.cream2}`}}>
                <div style={{flex:1,fontSize:13,fontWeight:500,color:C.navy2}}>{isNew ? "Nouvelle consigne" : `Consigne ${selC?.code}`}</div>
                {!isNew && <span style={{fontSize:10.5,padding:"2px 7px",background:C.cream2,border:`1px solid ${C.border}`,borderRadius:20,color:C.text2}}>v{selC?.version}</span>}
                <label style={{display:"flex",alignItems:"center",gap:5,fontSize:12,color:C.text2,cursor:"pointer"}}>
                  <input type="checkbox" checked={form.active!==false} onChange={e => setForm(f => ({...f,active:e.target.checked}))}/>
                  Active
                </label>
                {saved && <span style={{fontSize:11,color:C.green,fontWeight:500}}>✓ Enregistré (local)</span>}
                <button onClick={save} style={{padding:"5px 13px",border:"none",borderRadius:6,background:C.navy,color:"#fff",fontSize:12,fontWeight:500,cursor:"pointer"}}>Appliquer</button>
                {!isNew && <button onClick={dup} style={{padding:"5px 11px",border:`1px solid ${C.border2}`,borderRadius:6,background:"#fff",fontSize:12,cursor:"pointer",color:C.text2}}>Dupliquer</button>}
                {!isNew && <button onClick={del} style={{padding:"5px 11px",border:"1px solid #f5b7b7",borderRadius:6,background:C.redLight,fontSize:12,cursor:"pointer",color:C.red,fontWeight:confirmDel?600:400}}>{confirmDel ? "Confirmer la suppression" : "Supprimer"}</button>}
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:9}}>
                <FInput label="Code" field="code" ph="ex : F-01" form={form} setForm={setForm}/>
                <FSel label="Type de document" field="doctype" opts={[["cp_fr","CP Français"],["cp_ar","بلاغ AR"],["bilingue","Bilingue"],["decision_ar","Décision AR"],["lettre_ar","Lettre AR"],["lettre_fr","Lettre FR"],["lettres","Lettres (FR et AR)"],["rapport","Rapport d'instruction"],["fiche","Fiche de synthèse"],["rapports_fiches","Rapports et fiches de synthèse"],["tous","Tous types"]]} form={form} setForm={setForm}/>
                <div>
                <div style={{fontSize:10.5,fontWeight:500,color:C.text2,textTransform:"uppercase",letterSpacing:".05em",marginBottom:4}}>Catégorie</div>
                <select value={form.category||""} onChange={e => {
                  const cat = e.target.value;
                  const newCode = isNew ? autoCode(cat, consignes) : form.code;
                  setForm(f => ({...f, category:cat, code:newCode, id:newCode}));
                }} style={{width:"100%",padding:"6px 9px",border:`1px solid ${C.border}`,borderRadius:7,fontFamily:"inherit",fontSize:13,color:C.text}}>
                  {[["FORME","Forme"],["FOND","Fond"],["TERMINOLOGIE","Terminologie"],["BILINGUE","Bilingue"]].map(([v,l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              </div>
              <FInput label="Intitulé de la consigne" field="label" ph="ex : Formule d'ouverture FR" form={form} setForm={setForm}/>
              <FInput label="Description / règle complète" field="text" ph="Décrire la règle de correction, les formulations correctes, les erreurs à détecter…" area={4} form={form} setForm={setForm}/>
              <FInput label="Exemples (incorrect → correct)" field="examples" ph="Incorrect : xxx → Correct : yyy" area={3} form={form} setForm={setForm}/>
              <FInput label="Notes / source" field="notes" ph="ex : Article 13 loi n°104-12" form={form} setForm={setForm}/>
              <div style={{fontSize:11.5,color:C.text3,lineHeight:1.6,padding:"9px 11px",background:C.cream2,borderRadius:6}}>
                Après « Appliquer », cliquez sur « Enregistrer sur le serveur » (en haut) pour rendre vos changements permanents. Sinon ils restent dans cette session seulement.
              </div>
              {!isNew && <div style={{fontSize:11.5,color:C.text3,paddingTop:8,borderTop:`1px solid ${C.cream2}`}}>Créé le {selC?.created} · Version {selC?.version} · Mode {selC?.mode||"claude"}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── UTILISATEURS ──
// ── ROOT ──
// Envoi groupé d'un dossier : communiqué FR, communiqué AR et fiche de synthèse, chacun
// facultatif (case à cocher). Un seul bouton lance, en parallèle, des traitements identiques
// à ceux des pages séparées : une page Communiqués par version, la page Fiches de synthèse
// et, quand les deux communiqués sont envoyés, la page Comparaison. Chaque document garde ses
// propres appels au serveur : aucun n'est fusionné ni réduit.
function EnvoiGroupePage({consignes, history, setHistory}) {
  const [files, setFiles] = useState({});                              // fr, ar, fiche
  const [coches, setCoches] = useState({ fr: false, ar: false, fiche: false, cmp: true });
  const [runs, setRuns] = useState({ fr: 0, ar: 0, fiche: 0, cmp: 0 }); // un compteur par traitement : seuls les documents cochés partent
  const [stFr, setStFr] = useState({});
  const [stAr, setStAr] = useState({});
  const [stFiche, setStFiche] = useState({});
  const [stCmp, setStCmp] = useState({});
  const [tab, setTab] = useState(null);
  const [dateOn, setDateOn] = useState(true);
  const [pubDate, setPubDate] = useState(() => nextThursday());
  const [deadline, setDeadline] = useState(() => computeDeadline(nextThursday()));
  const [deadlineManual, setDeadlineManual] = useState(false);
  const refs = { fr: useRef(null), ar: useRef(null), fiche: useRef(null) };
  const dl = { fr: useRef(null), ar: useRef(null), fiche: useRef(null), cmp: useRef(null) }; // téléchargement de chaque traitement
  const st = { fr: stFr, ar: stAr, fiche: stFiche, cmp: stCmp };
  const dates = dateOn && pubDate ? { publication: pubDate, deadline } : null;
  const enCours = Object.values(st).some(x => x.phase === "loading");
  const envoye = { fr: coches.fr && !!stFr.text, ar: coches.ar && !!stAr.text, fiche: coches.fiche && !!stFiche.text };
  const deuxVersions = envoye.fr && envoye.ar;
  envoye.cmp = deuxVersions && coches.cmp;
  const nDocs = ["fr","ar","fiche"].filter(k => envoye[k]).length;
  const pret = nDocs > 0 && !enCours;
  const operationFr = useMemo(() => (coches.fr && stFr.text ? operationDe(stFr.text, "cp_fr") : ""), [coches.fr, stFr.text]);

  // Déposer un fichier coche le document ; cocher sans fichier ouvre le choix du fichier.
  const deposer = (k, f) => { if (!f || enCours) return; setFiles(p => ({ ...p, [k]: f })); setCoches(p => ({ ...p, [k]: true })); };
  const cocher = k => { if (enCours) return; if (!files[k]) { refs[k].current.click(); return; } setCoches(p => ({ ...p, [k]: !p[k] })); };
  const lancer = () => {
    if (!pret) return;
    signaler("groupe", authHeaders());
    setRuns(r => Object.fromEntries(Object.keys(r).map(k => [k, r[k] + (envoye[k] ? 1 : 0)])));
    if (!tab || !envoye[tab]) setTab(["fr","ar","fiche"].find(k => envoye[k]));
  };

  const zone = (k, titre, label, sub) => (
    <Card>
      <label style={{display:"flex",alignItems:"center",gap:9,marginBottom:10,fontSize:14,fontWeight:600,color:C.navy,cursor:enCours?"default":"pointer"}}>
        <input type="checkbox" checked={coches[k]} disabled={enCours} onChange={() => cocher(k)} style={{width:17,height:17,accentColor:C.navy}}/>{titre}
      </label>
      <div role="button" tabIndex={0} aria-label={label}
        onClick={() => !enCours && refs[k].current.click()}
        onKeyDown={e => { if ((e.key === "Enter" || e.key === " ") && !enCours) { e.preventDefault(); refs[k].current.click(); } }}
        onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); deposer(k, e.dataTransfer.files[0]); }}
        style={{border:`1.5px dashed ${coches[k]?C.navy2:C.border2}`,background:coches[k]?C.blueLight:C.cream,opacity:files[k] && !coches[k] ? .6 : 1,borderRadius:8,padding:"18px 14px",textAlign:"center",cursor:enCours?"default":"pointer",transition:"all .2s"}}>
        <div style={{display:"flex",justifyContent:"center",color:C.navy,marginBottom:6}}><Icon n="doc" size={26} stroke={1.5}/></div>
        <div style={{fontSize:13.5,fontWeight:500,color:C.text,wordBreak:"break-word"}}>{st[k].fileName || label}</div>
        <div style={{fontSize:12,color:C.text3,marginTop:3}}>{files[k] && !coches[k] ? "Non coché : ne sera pas envoyé" : sub}</div>
      </div>
      <input ref={refs[k]} type="file" accept=".docx,.doc,.txt" style={{display:"none"}} onChange={e => { deposer(k, e.target.files[0]); e.target.value = ""; }} />
      {st[k].error && <div role="alert" style={{fontSize:12,color:C.red,marginTop:8}}>{st[k].error}</div>}
    </Card>
  );

  const etat = (x, unite) => x.phase === "loading" ? <Spinner/> : x.phase === "results" ? <span style={{fontSize:12,fontWeight:600}}>{x.n} {unite}</span> : null;
  const onglets = [["fr","Communiqué FR","corr."],["ar","Communiqué AR","corr."],["cmp","Écarts FR / AR","écart(s)"],["fiche","Fiche de synthèse","remarque(s)"]].filter(([k]) => runs[k] > 0);

  return (
    <div style={{display:"flex",flexDirection:"column",height:"100%",overflow:"hidden"}}>
      <PageHeader
        title="Envoi groupé"
        sub="Communiqué FR, communiqué AR et fiche de synthèse en un seul envoi · Cochez les documents prêts"
        right={<span style={{fontSize: 13,padding:"6px 12px",background:C.greenLight,borderRadius:999,color:C.green,display:"flex",alignItems:"center",gap:7}}><Icon n="bouclier" size={14}/>{consignes.filter(c => c.active !== false).length} consignes actives</span>}
      />
      <div style={{flex:1,overflowY:"auto",padding:"20px 36px 36px"}}>
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr)) minmax(300px,1.3fr)",gap:16,alignItems:"stretch"}}>
          {zone("fr", "Communiqué FR", "Déposer le communiqué FR", "Word (.docx) en français")}
          {zone("ar", "Communiqué AR", "Déposer le communiqué AR", "Word (.docx) en arabe")}
          {zone("fiche", "Fiche de synthèse", "Déposer la fiche de synthèse", "Word (.docx) en français")}
          <Card>
            <SLabel>Envoi</SLabel>
            <label style={{display:"flex",alignItems:"center",gap:8,fontSize:13,color:deuxVersions?C.text:C.text3,cursor:deuxVersions?"pointer":"default",marginBottom:8}}>
              <input type="checkbox" checked={deuxVersions && coches.cmp} disabled={!deuxVersions || enCours} onChange={e => setCoches(p => ({ ...p, cmp: e.target.checked }))}/> Comparer les versions FR et AR
            </label>
            <label style={{display:"flex",alignItems:"center",gap:8,fontSize:13,color:C.text,cursor:"pointer",marginBottom:8}}>
              <input type="checkbox" checked={dateOn} onChange={e => setDateOn(e.target.checked)}/> Insérer ou rectifier les dates des communiqués
            </label>
            {dateOn && (
              <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) minmax(0,1fr)",gap:8}}>
                <div>
                  <div style={{fontSize:11.5,fontWeight:500,color:C.text2,marginBottom:4}}>Publication</div>
                  <input type="date" aria-label="Date de publication" value={pubDate} onChange={e => { setPubDate(e.target.value); if (!deadlineManual) setDeadline(computeDeadline(e.target.value)); }} style={{width:"100%",padding:"6px 4px",border:`1px solid ${C.border2}`,borderRadius:6,fontFamily:"inherit",fontSize:12.5,color:C.text,boxSizing:"border-box"}}/>
                  <div style={{fontSize:11,marginTop:3,color:pubDate && !isThursday(pubDate)?C.amber:C.text3}}>{formatLongFR(pubDate)}{pubDate && !isThursday(pubDate) ? " · pas un jeudi" : ""}</div>
                </div>
                <div>
                  <div style={{fontSize:11.5,fontWeight:500,color:C.text2,marginBottom:4}}>Date limite</div>
                  <input type="date" aria-label="Date limite" value={deadline} onChange={e => { setDeadline(e.target.value); setDeadlineManual(true); }} style={{width:"100%",padding:"6px 4px",border:`1px solid ${C.border2}`,borderRadius:6,fontFamily:"inherit",fontSize:12.5,color:C.text,boxSizing:"border-box"}}/>
                  <div style={{fontSize:11,marginTop:3,color:C.text3}}>{formatLongFR(deadline)}{deadlineManual ? <> · <span onClick={() => { setDeadline(computeDeadline(pubDate)); setDeadlineManual(false); }} style={{color:C.navy2,textDecoration:"underline",cursor:"pointer"}}>recalculer</span></> : " · J+10"}</div>
                </div>
              </div>
            )}
            <button onClick={lancer} disabled={!pret} style={{width:"100%",marginTop:12,minHeight:46,padding:"10px",border:"none",borderRadius:6,background:pret?C.navy:"#8B93A3",color:"#fff",fontSize:14.5,fontWeight:500,cursor:pret?"pointer":"default",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
              {enCours ? <><Spinner/><span>Analyse en cours…</span></> : <span>{nDocs > 1 ? `Envoyer les ${nDocs} documents` : "Envoyer le document"}</span>}
            </button>
            {nDocs === 0 && <div style={{fontSize:11.5,color:C.text3,marginTop:6,textAlign:"center"}}>Déposez au moins un document.</div>}
          </Card>
        </div>

        {/* Téléchargements en haut : chaque bouton s'active dès que son document est prêt. */}
        {onglets.length > 0 && (
          <div role="group" aria-label="Téléchargements" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12,marginTop:16,alignItems:"start"}}>
            {[["fr","Communiqué FR (.docx)"],["ar","Communiqué AR (.docx)"],["fiche","Fiche relue (.docx)"],["cmp","Rapport des écarts"]].filter(([k]) => runs[k] > 0).map(([k, label]) => {
              const x = st[k], prete = x.phase === "results", word = k !== "cmp";
              return (
                <div key={k}>
                  <button type="button" disabled={!prete} aria-label={`Télécharger : ${label}`} onClick={() => dl[k].current && dl[k].current()}
                    style={{width:"100%",minHeight:50,padding:"10px 12px",border:word && prete ? "1px solid transparent" : `1px solid ${C.border2}`,borderRadius:8,background:!prete ? C.cream : word ? C.gold : "#fff",color:prete ? C.text : C.text3,fontSize:14.5,fontWeight:600,cursor:prete ? "pointer" : "default",display:"flex",alignItems:"center",justifyContent:"center",gap:9}}>
                    {x.phase === "loading" ? <Spinner/> : <Icon n="telecharger" size={17}/>}{label}
                  </button>
                  {word && prete && x.nomWord && (
                    <button type="button" onClick={() => setTab(k)} title="Modifier le nom du fichier" style={{display:"block",width:"100%",border:0,background:"transparent",padding:"5px 2px 0",fontSize:12.5,color:C.text2,textAlign:"left",wordBreak:"break-word",cursor:"pointer"}}>{x.nomWord}</button>
                  )}
                  {(x.manques > 0 || x.aVerifier) && (
                    <button type="button" onClick={() => setTab(k)} style={{display:"block",width:"100%",border:0,background:"transparent",padding:"5px 2px 0",fontSize:12.5,color:C.amber,textAlign:"left",textDecoration:"underline",cursor:"pointer"}}>
                      {x.manques > 0 ? `${x.manques} correction${x.manques > 1 ? "s" : ""} à faire à la main : voir en bas de l'onglet` : "Points à vérifier : voir en bas de l'onglet"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {onglets.length > 0 && <div role="tablist" style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:22,borderBottom:`1px solid ${C.border}`}}>
          {onglets.map(([id,label,unite]) => (
            <button key={id} role="tab" aria-selected={tab===id} onClick={() => setTab(id)}
              style={{display:"flex",alignItems:"center",gap:8,padding:"9px 16px",border:"none",borderBottom:`2.5px solid ${tab===id?C.gold:"transparent"}`,background:"transparent",color:tab===id?C.navy:C.text2,fontSize:14,fontWeight:tab===id?600:500,cursor:"pointer",marginBottom:-1}}>
              {label}{etat(st[id], unite)}
            </button>
          ))}
        </div>}

        {/* Toujours montées (elles lisent le fichier déposé), affichées une fois lancées. */}
        <div style={{display:tab==="fr"?"block":"none"}}>
          <CorrectionPage consignes={consignes} history={history} setHistory={setHistory}
            embedded={{ file: files.fr, docType: "cp_fr", runId: runs.fr, dates, onStatus: setStFr, dl: dl.fr }}/>
        </div>
        <div style={{display:tab==="ar"?"block":"none"}}>
          <CorrectionPage consignes={consignes} history={history} setHistory={setHistory}
            embedded={{ file: files.ar, docType: "cp_ar", runId: runs.ar, dates, onStatus: setStAr, dl: dl.ar, operationFr }}/>
        </div>
        <div style={{display:tab==="fiche"?"block":"none"}}>
          <CorrectionPage variant="fiche" consignes={consignes} history={history} setHistory={setHistory}
            embedded={{ file: files.fiche, docType: "fiche", runId: runs.fiche, onStatus: setStFiche, dl: dl.fiche, operationFr }}/>
        </div>
        <div style={{display:tab==="cmp"?"block":"none"}}>
          <ComparaisonPage consignes={consignes}
            embedded={{ textFr: stFr.text, textAr: stAr.text, frName: stFr.fileName, arName: stAr.fileName, runId: runs.cmp, onStatus: setStCmp, dl: dl.cmp }}/>
        </div>
      </div>
    </div>
  );
}

// Nommer les documents : dépôt en vrac, nom tiré du contenu, téléchargement. Rien n'est envoyé :
// les fichiers sont lus dans le navigateur et rendus à l'identique, seul leur nom change.
function NommagePage() {
  const [docs, setDocs] = useState([]); // { id, recu, octets, texte, type, parties, saisie } ; saisie : opération écrite à la main, sinon null
  const [date, setDate] = useState(() => jourLocal(new Date()));
  const [refus, setRefus] = useState([]);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const ref = useRef(null), compteur = useRef(0);

  const deposer = async liste => {
    const fichiers = [...(liste || [])];
    if (!fichiers.length || occupe) return;
    setOccupe(true); setErreur("");
    const lus = [], refuses = [];
    for (const f of fichiers) {
      try {
        const { octets, texte } = await lireWord(f), type = typeDuDocument(texte) || "";
        lus.push({ id: ++compteur.current, recu: f.name, octets, texte, type, parties: partiesDe(texte, type), saisie: null });
      } catch (e) { refuses.push({ nom: f.name, message: e.message }); }
    }
    setDocs(p => [...p, ...lus]); setRefus(refuses); setOccupe(false);
  };
  const maj = (id, x) => setDocs(p => p.map(d => (d.id === id ? { ...d, ...x } : d)));
  const changerType = (d, type) => maj(d.id, { type, parties: partiesDe(d.texte, type) });

  // Sans type ou sans opération, le document garde le nom reçu.
  // Les groupes lus dans un communiqué servent aux autres documents des mêmes sociétés.
  const pris = new Set(), groupes = groupesDe(docs.map(d => d.parties));
  const lignes = docs.map(d => {
    const operation = d.saisie === null ? operationDesParties(d.parties, groupes) : d.saisie;
    const nouveau = nomDocument(d.type, operation, date);
    return { ...d, operation, renomme: !!nouveau, nom: nomUnique(nouveau || nomSur(d.recu.replace(/\.docx$/i, "")) || "document", pris) + ".docx" };
  });
  const aCompleter = lignes.filter(l => !l.renomme).length;
  const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const telecharger = async () => {
    if (!lignes.length) return;
    if (lignes.length === 1) { telechargerBlob(new Blob([lignes[0].octets], { type: mime }), lignes[0].nom); return; }
    try {
      const zip = new JSZip();
      lignes.forEach(l => zip.file(l.nom, l.octets));
      telechargerBlob(await zip.generateAsync({ type: "blob" }), `Documents OCE ${new Date().toLocaleDateString("fr-CA")}.zip`);
    } catch (e) { setErreur("Le fichier ZIP n'a pas pu être préparé : " + e.message); }
  };

  return (
    <div style={{display:"flex",flexDirection:"column",height:"100%",overflow:"hidden"}}>
      <PageHeader title="Nommer les documents" sub="Communiqués et fiches de synthèse · Le nom de l'opération est lu dans le document, dont le contenu ne change pas"/>
      <div style={{flex:1,overflowY:"auto",padding:"20px 36px 36px",display:"flex",flexDirection:"column",gap:16}}>
        <Card>
          <div role="button" tabIndex={0} aria-label="Déposer les documents à nommer"
            onClick={() => ref.current.click()}
            onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ref.current.click(); } }}
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); deposer(e.dataTransfer.files); }}
            style={{border:`1.5px dashed ${C.border2}`,background:C.cream,borderRadius:8,padding:"24px 16px",textAlign:"center",cursor:"pointer"}}>
            <div style={{display:"flex",justifyContent:"center",color:C.navy,marginBottom:8}}>{occupe ? <Spinner/> : <Icon n="etiquette" size={30} stroke={1.5}/>}</div>
            <div style={{fontSize:14.5,fontWeight:500,color:C.text}}>{docs.length ? "Ajouter d'autres documents" : "Déposer tous les documents ici ou cliquer pour les choisir"}</div>
            <div style={{fontSize:12.5,color:C.text2,marginTop:4}}>Word (.docx), en français ou en arabe · les fichiers restent sur votre ordinateur</div>
          </div>
          <input ref={ref} type="file" multiple accept=".docx,.doc" style={{display:"none"}} onChange={e => { deposer(e.target.files); e.target.value = ""; }}/>
        </Card>

        {refus.length > 0 && (
          <div role="alert" style={{padding:"11px 16px",background:C.redLight,border:`1px solid ${C.redLine}`,borderRadius:8,fontSize:13.5,color:C.red}}>
            {refus.map((r, i) => <div key={i}><strong>{r.nom}</strong> : {r.message}</div>)}
          </div>
        )}
        {erreur && <div role="alert" style={{padding:"11px 16px",background:C.redLight,border:`1px solid ${C.redLine}`,borderRadius:8,fontSize:13.5,color:C.red}}>{erreur}</div>}

        {lignes.length > 0 && (<>
          <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:12}}>
            <div style={{fontSize:14,color:aCompleter ? C.amber : C.text2}}>
              {aCompleter ? `${aCompleter} document${aCompleter > 1 ? "s" : ""} à compléter : choisissez le type et écrivez l'opération, sinon le nom reçu est gardé.` : "Vérifiez les noms, corrigez-les si besoin, puis téléchargez."}
            </div>
            <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:10}}>
              <label style={{display:"flex",alignItems:"center",gap:8,fontSize:13.5,color:C.text}}>Date dans le nom
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={{...champNom,width:"auto"}}/>
              </label>
              <button type="button" onClick={() => { setDocs([]); setRefus([]); }} style={{...btnSecondaire,minHeight:46}}>Vider la liste</button>
              <button type="button" onClick={telecharger} style={{minHeight:46,padding:"0 20px",border:"none",borderRadius:8,background:C.gold,color:C.text,fontSize:15,fontWeight:600,cursor:"pointer",display:"flex",alignItems:"center",gap:9}}>
                <Icon n="telecharger" size={18}/>{lignes.length > 1 ? `Télécharger les ${lignes.length} documents (ZIP)` : "Télécharger le document"}
              </button>
            </div>
          </div>
          {lignes.map(l => (
            <Card key={l.id} style={l.renomme ? undefined : {border:`1px solid ${C.amberLine}`}}>
              <div style={{display:"flex",alignItems:"flex-start",gap:12}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:12.5,color:C.text2,wordBreak:"break-word"}}>Reçu : {l.recu}</div>
                  <div style={{fontSize:15.5,fontWeight:600,color:l.renomme ? C.navy : C.amber,wordBreak:"break-word",margin:"2px 0 12px"}}>{l.nom}</div>
                </div>
                <button type="button" aria-label={`Télécharger ${l.nom}`} title="Télécharger ce document" onClick={() => telechargerBlob(new Blob([l.octets], { type: mime }), l.nom)} style={{...btnIcone(false,"ok"),color:C.navy}}><Icon n="telecharger"/></button>
                <button type="button" aria-label={`Retirer ${l.recu}`} title="Retirer de la liste" onClick={() => setDocs(p => p.filter(d => d.id !== l.id))} style={btnIcone(false,"non")}><Icon n="non"/></button>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"minmax(150px,210px) minmax(0,1fr)",gap:10}}>
                <select aria-label={`Type de ${l.recu}`} value={l.type} onChange={e => changerType(l, e.target.value)} style={champNom}>
                  <option value="">Type à choisir</option>
                  {Object.entries(TYPES_NOM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <input type="text" dir="auto" aria-label={`Opération de ${l.recu}`} placeholder="Acquéreur & Cible" value={l.operation} onChange={e => maj(l.id, { saisie: e.target.value })} style={champNom}/>
              </div>
            </Card>
          ))}
        </>)}
      </div>
    </div>
  );
}

// embedded : comparaison intégrée à l'envoi groupé. Les textes viennent des deux
// pages de correction (même extraction), l'appel à /api/compare est inchangé.
function ComparaisonPage({consignes, embedded}) {
  const [frName, setFrName] = useState("");
  const [frText, setFrText] = useState("");
  const [arName, setArName] = useState("");
  const [arText, setArText] = useState("");
  const [phase, setPhase] = useState("idle");
  // Analyse lancée ou résultats prêts : remonter en haut de la zone, où s'affichent la progression puis le résumé.
  const zoneRef = useRef(null);
  useEffect(() => { if ((phase === "results" || phase === "loading") && zoneRef.current) zoneRef.current.scrollTo({ top: 0, behavior: "smooth" }); }, [phase]);
  const [discrepancies, setDiscrepancies] = useState([]);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const frRef = useRef(null);
  const arRef = useRef(null);

  // Extraction par paragraphe, identique a la page de correction.
  const extractDocx = async ab => {
    const zip = await JSZip.loadAsync(ab);
    const docXml = await zip.file("word/document.xml").async("string");
    const paras = [...docXml.matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map(p => {
      const t = decodeXml([...p[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join(""));
      return t.replace(/[ \t\u00a0\u202f\u2009]+/g, " ").trim();
    }).filter(t => t.length);
    return paras.join("\n");
  };

  // Charge un cote (FR ou AR) avec detection du vrai format par signature.
  const loadSide = async (f, setName, setText, label) => {
    if (!f) return;
    setError("");
    const ab = await f.arrayBuffer();
    const kind = sniffFileKind(ab);
    const lower = f.name.toLowerCase();
    if (kind === "ole" || (lower.endsWith(".doc") && kind !== "zip")) {
      setName(""); setText("");
      setError(`Le fichier ${label} est un ancien format Word (.doc). Ouvrez-le dans Word puis enregistrez-le au format .docx, et rechargez-le ici.`);
      return;
    }
    setName(f.name);
    if (kind === "zip") {
      try { setText(await extractDocx(ab)); }
      catch { setText(await f.text()); }
    } else {
      setText(await f.text());
    }
  };

  const handleFr = f => loadSide(f, setFrName, setFrText, "français (FR)");
  const handleAr = f => loadSide(f, setArName, setArText, "arabe (AR)");

  const compare = async () => {
    setError("");
    const textFr = embedded ? embedded.textFr : frText, textAr = embedded ? embedded.textAr : arText;
    if (!textFr || !textAr) { setError("Charge les deux fichiers : la version française et la version arabe."); return; }
    setPhase("loading");
    try {
      const res = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ textFr, textAr, consignes }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || ("HTTP " + res.status)); }
      const d = await res.json();
      setDiscrepancies(d.discrepancies || []);
      setSummary(d.summary || "");
      setPhase("results");
    } catch (err) {
      setError("Erreur lors de la comparaison : " + err.message);
      setPhase("idle");
    }
  };

  const embRun = embedded ? embedded.runId : 0;
  useEffect(() => { if (embRun) compare(); }, [embRun]);
  const embStatus = embedded && embedded.onStatus;
  useEffect(() => { if (embStatus) embStatus({ phase, n: discrepancies.length, error }); }, [phase, discrepancies.length, error]);

  const CATB = { chiffre:["#dbeafe","#1e40af"], date:["#fdf5e0","#7a4a00"], qualification:["#f0e8f8","#4a1a6e"], terminologie:["#e8f5ec","#1a5c2a"], autre:["#ece9e0","#5a5a4a"] };
  const CATL = { chiffre:"CHIFFRE", date:"DATE", qualification:"QUALIFICATION", terminologie:"TERMINOLOGIE", autre:"AUTRE" };
  const sevColor = s => s === "haute" ? C.red : s === "basse" ? C.text3 : C.amber;

  const exportReport = () => {
    const esc = s => String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    const rows = discrepancies.map(d => `<tr>
      <td class="cat">${esc((CATL[d.category]||d.category||"").toLowerCase())}</td>
      <td>${esc(d.fr)}</td>
      <td dir="auto">${esc(d.ar)}</td>
      <td class="note">${esc(d.note||"")}</td></tr>`).join("");
    const body = discrepancies.length
      ? `<table><thead><tr><th>Type</th><th>Version FR</th><th>Version AR</th><th>Écart</th></tr></thead><tbody>${rows}</tbody></table>`
      : `<p class="ok">Aucun écart détecté : les deux versions sont cohérentes.</p>`;
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Rapport de comparaison bilingue</title>
<style>body{font-family:Georgia,serif;color:#1a1a2e;max-width:900px;margin:24px auto;padding:0 20px}
h1{font-size:20px;color:#0f2650}.meta{font-size:12px;color:#6a6a7a;margin-bottom:16px}
.sum{background:#f0ede4;padding:12px 14px;border-radius:8px;font-size:13px;margin-bottom:18px}
table{width:100%;border-collapse:collapse;font-size:12.5px}th,td{border:1px solid #d8d3c8;padding:7px 9px;text-align:left;vertical-align:top}
th{background:#0f2650;color:#fff;font-weight:600}.cat{font-variant:small-caps;color:#1e40af}.note{color:#4a4a6a}.ok{color:#1a5c2a;font-size:14px}</style></head>
<body><h1>Rapport de comparaison bilingue FR / AR</h1>
<div class="meta">FR : ${esc((embedded ? embedded.frName : frName)||"version française")} &nbsp;·&nbsp; AR : ${esc((embedded ? embedded.arName : arName)||"version arabe")} &nbsp;·&nbsp; ${discrepancies.length} écart(s)</div>
${summary ? `<div class="sum">${esc(summary)}</div>` : ""}
${body}</body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "comparaison_bilingue.html"; a.click();
    URL.revokeObjectURL(url);
  };
  useEffect(() => { if (embedded && embedded.dl) embedded.dl.current = exportReport; });

  const dropZone = (name, onFile, ref, label, sub) => (
    <div
      onClick={() => ref.current.click()}
      onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}
      style={{border:`1.5px dashed ${name?C.navy2:C.border2}`,background:name?C.blueLight:C.cream,borderRadius:8,padding:"18px 14px",textAlign:"center",cursor:"pointer",transition:"all .2s"}}
    >
      <div style={{display:"flex",justifyContent:"center",color:C.navy,marginBottom:6}}><Icon n="doc" size={26} stroke={1.5}/></div>
      <div style={{fontSize:13,fontWeight:500,color:C.text}}>{name || label}</div>
      <div style={{fontSize:11.5,color:C.text3,marginTop:3}}>{sub}</div>
      <input ref={ref} type="file" accept=".docx,.doc,.txt" style={{display:"none"}} onChange={e => onFile(e.target.files[0])} />
    </div>
  );

  return (
    <div style={embedded ? {display:"flex",flexDirection:"column"} : {display:"flex",flexDirection:"column",height:"100%",overflow:"hidden"}}>
      {!embedded && <PageHeader
        title="Comparaison des communiqués FR et AR"
        sub="Charger la version FR et la version AR · Rapport des écarts entre les deux"
        right={<span style={{fontSize:11,padding:"3px 10px",background:C.cream2,border:`1px solid ${C.border}`,borderRadius:20,color:C.text2}}>FR ↔ AR</span>}
      />}

      {error && <div style={{margin:embedded ? "16px 0 0" : "16px 36px 0",padding:"10px 14px",background:C.redLight,border:`1px solid ${C.redLine}`,borderRadius:8,fontSize: 13.5,color:C.red}}>{error}</div>}

      <div ref={zoneRef} style={embedded ? {padding:"16px 0 0"} : {flex:1,overflowY:"auto",padding:"20px 36px 36px",display:"grid",gridTemplateColumns:"minmax(320px,420px) minmax(0,1fr)",gap:20,alignItems:"start"}}>
        {/* Gauche : les deux fichiers (masquée dans l'envoi groupé) */}
        <div style={embedded ? {display:"none"} : {display:"flex",flexDirection:"column",gap:12}}>
          <Card>
            <SLabel>Version française</SLabel>
            {dropZone(frName, handleFr, frRef, "Déposer le communiqué FR", "Word (.docx) en français")}
          </Card>
          <Card>
            <SLabel>Version arabe</SLabel>
            {dropZone(arName, handleAr, arRef, "Déposer le communiqué AR", "البلاغ بالعربية (.docx)")}
          </Card>
          <button onClick={compare} disabled={phase==="loading"} style={{width:"100%",minHeight:48,padding:"10px",border:"none",borderRadius:6,background:phase==="loading"?"#8B93A3":C.navy,color:"#fff",fontSize: 15,fontWeight:600,cursor:phase==="loading"?"not-allowed":"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:7}}>
            {phase==="loading" ? <><Spinner/><span>Comparaison en cours…</span></> : <span>Comparer les deux versions</span>}
          </button>
        </div>

        {/* Droite : rapport */}
        <div>
          {phase==="idle" && (
            <Card style={{textAlign:"center",padding:"44px 20px"}}>
              <div style={{display:"flex",justifyContent:"center",color:C.border2,marginBottom:12}}><Icon n="comparer" size={40} stroke={1.4}/></div>
              <p style={{fontSize:13.5,color:C.text3,lineHeight:1.6}}>Chargez les deux versions et lancez la comparaison<br/>pour voir le rapport d'écarts</p>
            </Card>
          )}

          {phase==="loading" && (
            <Card style={{padding:"40px 20px"}}>
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:12}}>
                <Spinner/>
                <div style={{fontSize:13,color:C.text2}}>Comparaison des chiffres, dates et terminologie…</div>
              </div>
            </Card>
          )}

          {phase==="results" && (
            <div style={{display:"flex",flexDirection:"column",gap:12}}>
              <Card>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
                  <h2 style={{...H2,fontSize: 17}}>Cohérence bilingue</h2>
                  <span style={{background:discrepancies.length?C.amberLight:C.greenLight,color:discrepancies.length?C.amber:C.green,padding:"2px 9px",borderRadius:20,fontSize:12,fontWeight:600}}>{discrepancies.length} écart(s)</span>
                </div>
                {summary && <div style={{fontSize:12.5,color:C.text2,lineHeight:1.6,padding:"9px 11px",background:C.cream2,borderRadius:6}}>{summary}</div>}
              </Card>

              {discrepancies.length === 0 ? (
                <Card style={{borderLeft:`3px solid ${C.green}`,background:C.greenLight}}>
                  <div style={{fontSize:13.5,fontWeight:600,color:C.green,marginBottom:4}}>✓ Aucun écart détecté</div>
                  <div style={{fontSize:12,color:C.text2,lineHeight:1.5}}>Les deux versions concordent sur les points vérifiés : chiffres, dates, qualification de l'opération et terminologie.</div>
                </Card>
              ) : (
                <Card>
                  <h2 style={{...H2,marginBottom:10}}>Écarts relevés ({discrepancies.length})</h2>
                  {discrepancies.map((d,i) => {
                    const cb = CATB[d.category] || CATB.autre;
                    return (
                      <div key={i} style={{padding:"10px 12px",border:`1px solid ${C.border}`,borderLeft:`3px solid ${sevColor(d.severity)}`,borderRadius:8,marginBottom:6,background:"#fff"}}>
                        <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:6}}>
                          <span style={{fontSize:10,fontWeight:600,letterSpacing:".04em",padding:"2px 7px",borderRadius:4,background:cb[0],color:cb[1]}}>{CATL[d.category]||"AUTRE"}</span>
                          {d.deterministic && <span style={{fontSize:10,color:C.text3}}>vérif. auto</span>}
                          <span style={{marginLeft:"auto",fontSize:10.5,color:sevColor(d.severity)}}>{d.severity||"moyenne"}</span>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:"26px 1fr",gap:"4px 8px",alignItems:"baseline"}}>
                          <span style={{fontSize:10.5,color:C.text3,fontWeight:600}}>FR</span>
                          <span style={{fontSize:12.5,color:C.text,unicodeBidi:"plaintext"}}>{d.fr}</span>
                          <span style={{fontSize:10.5,color:C.text3,fontWeight:600}}>AR</span>
                          <span style={{fontSize:12.5,color:C.text,unicodeBidi:"plaintext"}}>{d.ar}</span>
                        </div>
                        {d.note && <div style={{fontSize:11.5,color:C.text2,marginTop:6,lineHeight:1.5}}>{d.note}</div>}
                      </div>
                    );
                  })}
                </Card>
              )}

              <button onClick={exportReport} style={{width:"100%",padding:"10px",border:`1px solid ${C.navy2}`,borderRadius:7,background:"#fff",color:C.navy,fontSize:13,fontWeight:500,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:7}}>
                <Icon n="exporter" size={17}/> Exporter le rapport (.html)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function LoginScreen({ onSuccess }) {
  const [pw, setPwInput] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!pw) { setError("Entrez le mot de passe."); return; }
    setError(""); setBusy(true);
    setPw(pw); // stocke en session, lu ensuite par authHeaders()
    try {
      const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() } });
      if (r.ok) { onSuccess(); return; }
      clearPw();
      setError(r.status === 401 ? "Mot de passe incorrect." : r.status === 503 ? "Accès fermé : le mot de passe de l'application n'est pas configuré sur Vercel (variable APP_PASSWORD)." : "Erreur serveur (" + r.status + ").");
    } catch (e) {
      clearPw(); setError("Connexion impossible : " + e.message);
    } finally { setBusy(false); }
  };

  return (
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:C.cream,padding:20}}>
      <div style={{width:380,maxWidth:"100%",background:"#fff",border:`1px solid ${C.border}`,borderTop:`3px solid ${C.gold}`,borderRadius:8,padding:"32px 30px",boxShadow:"0 12px 40px rgba(18,40,79,.08)"}}>
        <img src={LOGO_CC} alt="Conseil de la concurrence" style={{display:"block",width:220,maxWidth:"100%",height:"auto",margin:"0 auto 22px"}} />
        <h1 style={{fontFamily:SERIF,fontSize: 24,fontWeight:600,color:C.navy,margin:"0 0 4px"}}>Plateforme OCE</h1>
        <p style={{fontSize: 14,color:C.text2,margin:"0 0 22px",lineHeight:1.5}}>Correction des communiqués, décisions, lettres et rapports d'instruction</p>
        <label htmlFor="oce-mdp" style={{display:"block",fontSize: 13.5,fontWeight:500,color:C.text,marginBottom:6}}>Mot de passe</label>
        <input
          id="oce-mdp" type="password" value={pw} autoFocus autoComplete="current-password"
          onChange={e => setPwInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") submit(); }}
          style={{width:"100%",minHeight:44,padding:"10px 12px",border:`1px solid ${C.border2}`,borderRadius:6,fontSize: 15,marginBottom:14}}
        />
        {error && <div role="alert" style={{fontSize: 13.5,color:C.red,marginBottom:12}}>{error}</div>}
        <button onClick={submit} disabled={busy} style={{width:"100%",minHeight:46,border:"none",borderRadius:6,background:busy?"#8B93A3":C.navy,color:"#fff",fontSize: 15,fontWeight:600,cursor:busy?"not-allowed":"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:10}}>
          {busy ? <><Spinner/><span>Vérification…</span></> : "Entrer"}
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [page, setPage] = useState("correction");
  const [consignes, setConsignes] = useState(DEFAULT_CONSIGNES);
  const [infosConsignes, setInfosConsignes] = useState({ origines: {}, controle: null }); // calculées par le serveur sur la liste enregistrée
  const [history, setHistory] = useState([]);
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [nouveautes, setNouveautes] = useState(() => nouveautesAAfficher());

  // Charge les consignes depuis le serveur (source unique).
  const loadConsignes = async () => {
    const r = await fetch("/api/consignes", { headers: { ...authHeaders() } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json();
    if (Array.isArray(d.consignes)) { setConsignes(d.consignes); setInfosConsignes({ origines: d.origines || {}, controle: d.controle || null }); }
  };

  // Au demarrage : valide un mot de passe deja en session, le cas echeant.
  useEffect(() => {
    (async () => {
      if (!getPw()) { setChecking(false); return; }
      try {
        const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders() } });
        if (r.ok) setAuthed(true); else clearPw();
      } catch { /* reseau indisponible : on retombe sur l'ecran de connexion */ }
      setChecking(false);
    })();
  }, []);

  // Comptage anonyme : une visite par jour et par navigateur.
  useEffect(() => { if (authed) signaler(nouveautes ? "fenetre" : "visite", authHeaders()); }, [authed]);

  // Charge les consignes une fois connecte.
  useEffect(() => {
    if (authed) loadConsignes().catch(e => console.warn("Consignes : lecture serveur impossible, repli local.", e));
  }, [authed]);

  // Enregistre la liste complete sur le serveur (jeton admin + mot de passe app).
  const saveConsignesToServer = async (liste, jeton) => {
    const r = await fetch("/api/consignes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-token": jeton, ...authHeaders() },
      body: JSON.stringify({ consignes: liste }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error([d.error || ("HTTP " + r.status), d.detail].filter(Boolean).join(" : "));
    setInfosConsignes({ origines: d.origines || {}, controle: d.controle || null });
    return d;
  };

  if (checking) return (
    <>
      <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:C.cream,color:C.text3,fontSize: 14}}>Chargement…</div>
    </>
  );
  if (!authed) return <LoginScreen onSuccess={() => setAuthed(true)} />;

  return (
    <>
      <div style={{display:"flex",height:"100vh",overflow:"hidden",background:C.cream}}>
        <Sidebar page={page} setPage={setPage} onNouveautes={() => setNouveautes(true)}/>
        <main style={{flex:1,overflow:"hidden",display:"flex",flexDirection:"column"}}>
          {page==="correction"    && <CorrectionPage consignes={consignes} history={history} setHistory={setHistory}/>}
          {page==="decisions"     && <CorrectionPage variant="decision" consignes={consignes} history={history} setHistory={setHistory}/>}
          {page==="lettres"       && <CorrectionPage variant="lettre" consignes={consignes} history={history} setHistory={setHistory}/>}
          {page==="rapports"      && <CorrectionPage variant="rapport" consignes={consignes} history={history} setHistory={setHistory}/>}
          {page==="fiches"        && <CorrectionPage key="fiche" variant="fiche" consignes={consignes} history={history} setHistory={setHistory}/>}
          {page==="bilingue"      && <EnvoiGroupePage consignes={consignes} history={history} setHistory={setHistory}/>}
          {page==="nommage"       && <NommagePage/>}
          {page==="comparaison"   && <ComparaisonPage consignes={consignes}/>}
          {page==="historique"    && <HistoriquePage history={history}/>}
          {page==="dashboard"     && <DashboardPage history={history}/>}
          {page==="consignes"     && <ConsignesPage consignes={consignes} setConsignes={setConsignes} infos={infosConsignes} onSaveServer={saveConsignesToServer} onReloadServer={loadConsignes}/>}
        </main>
      </div>
      {nouveautes && <NouveautesDialog onClose={plusAfficher => { marquerVues(plusAfficher); if (plusAfficher) signaler("refus", authHeaders()); setNouveautes(false); }} onEssayer={() => setPage("bilingue")}/>}
    </>
  );
}
