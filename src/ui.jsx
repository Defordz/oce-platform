// Éléments communs de l'interface : palette, icônes, boutons, cartes, et accès au serveur.
import { useEffect, useRef } from "react";
import { messageErreur } from "./messages.js";

// --- Mot de passe partage de l'application ---
// Stocke en sessionStorage (efface a la fermeture de l'onglet) et joint a chaque
// appel /api/* via l'en-tete x-app-password, que les endpoints verifient.
export const PW_KEY = "oce_app_pw";
export const getPw = () => { try { return sessionStorage.getItem(PW_KEY) || ""; } catch { return ""; } };
export const setPw = v => { try { sessionStorage.setItem(PW_KEY, v); } catch {} };
export const clearPw = () => { try { sessionStorage.removeItem(PW_KEY); } catch {} };
// Encode : un en-tete HTTP refuse les caracteres accentues (mot de passe avec é, à, ç...).
export const authHeaders = () => { const p = getPw(); return p ? { "x-app-password": encodeURIComponent(p) } : {}; };

// Logo du Conseil de la concurrence (PNG optimise, integre en base64).
export const LOGO_CC = "data:image/png;base64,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";
// ── PALETTE ──
export const C = {
  navy:"#12284F", navy2:"#1F3B6E",
  cream:"#F7F5EF", cream2:"#F1EEE5", cream3:"#E6E1D5",
  gold:"#C9A646",
  green:"#1E6B3A", greenLight:"#E8F3EC", greenLine:"#BFD9C8",
  red:"#A3261F", redLight:"#FDF6F5", redLine:"#F0D3CF",
  amber:"#7A4A00", amberLight:"#FFFAEE", amberLine:"#EEDDB4",
  purple:"#4a1a6e", purpleLight:"#f0e8f8",
  blueLight:"#E9EEF7",
  text:"#1C2333", text2:"#4D5566", text3:"#5F6675",
  border:"#E3DED2", border2:"#8794AD", line:"#EEEAE0",
};
// Titres : serif institutionnelle ; texte courant : Inter (polices chargées dans main.jsx).
export const SERIF = "'Source Serif 4', Georgia, serif";
export const H2 = { fontFamily: SERIF, fontSize: 19, fontWeight: 600, color: C.navy, lineHeight: 1.3, margin: 0 };

export const TYPE_LABELS = {cp_fr:"Communiqué FR",cp_ar:"Communiqué AR",bilingue:"Communiqués FR et AR",decision_ar:"Décision AR",lettre_ar:"Lettre AR",lettre_fr:"Lettre FR",lettres:"Lettres (FR et AR)",rapport:"Rapport d'instruction",fiche:"Fiche de synthèse",rapports_fiches:"Rapports et fiches de synthèse",tous:"Tous les documents"};
export const CAT_BG = {FORME:"#dbeafe",FOND:"#fdf5e0",TERMINOLOGIE:"#e8f5ec",BILINGUE:"#f0e8f8"};
export const CAT_FG = {FORME:"#1e40af",FOND:"#7a4a00",TERMINOLOGIE:"#1a5c2a",BILINGUE:"#4a1a6e"};
export const TYPE_BORDER = {forme:"#3b82f6",fond:C.gold,terminologie:C.green,bilingue:C.purple};

export function Spinner() {
  return <div style={{width:26,height:26,border:`2px solid ${C.cream3}`,borderTopColor:C.navy2,borderRadius:"50%",animation:"spin .7s linear infinite"}}/>;
}

export function Badge({t, small}) {
  return <span style={{background:CAT_BG[t]||"#f0f0f0",color:CAT_FG[t]||"#555",padding:small?"2px 5px":"2px 8px",borderRadius:20,fontSize:12.5,fontWeight:600,letterSpacing:".03em"}}>{t}</span>;
}

// Icônes au trait (SVG en ligne, couleur du texte parent) : remplacent les émojis,
// dont le rendu varie d'un poste à l'autre.
export const ICONES = {
  doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></>,
  liste: <><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/></>,
  telecharger: <path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>,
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
  crayon: <path d="M4 20h4L19 9l-4-4L4 16z"/>,
  etoile: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>,
};
export function Icon({ n, size = 16, stroke = 2, style }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flexShrink:0,...style}}>{ICONES[n]}</svg>;
}

// Boutons de choix (Garder / Écarter) et boutons icônes (Accepter / Rejeter).
export const btnChoix = on => ({minHeight:34,padding:"0 14px",borderRadius:6,border:`1px solid ${on ? C.navy : C.border2}`,background:on ? C.navy : "#fff",color:on ? "#fff" : C.navy,fontSize: 13,fontWeight:500,cursor:"pointer"});
export const btnIcone = (on, sorte) => {
  const [fg, bg, bd] = sorte === "ok" ? [C.green, C.greenLight, C.greenLine] : [C.red, C.redLight, C.redLine];
  return {width:36,height:36,borderRadius:6,border:`1px solid ${on ? bd : C.border}`,background:on ? bg : "#fff",color:on ? fg : C.text3,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",padding:0};
};
export const btnSecondaire = {minHeight:34,padding:"0 12px",borderRadius:6,border:`1px solid ${C.border2}`,background:"#fff",color:C.navy,fontSize: 13,fontWeight:500,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:6};

export function PageHeader({title, sub, right}) {
  return (
    <div style={{padding:"26px var(--marge) 0",background:C.cream,flexShrink:0}}>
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

export function Card({children, style}) {
  return <div style={{background:"#fff",border:`1px solid ${C.border}`,borderRadius:8,padding:"18px 20px",...style}}>{children}</div>;
}

export function SLabel({children}) {
  return <h2 style={{fontFamily:SERIF,fontSize: 17,fontWeight:600,color:C.navy,margin:"0 0 12px",lineHeight:1.3}}>{children}</h2>;
}


// Appel au serveur ; en cas d'échec, l'erreur porte un message en français qui dit quoi faire.
export async function appelServeur(url, body, entetes = {}) {
  let r;
  try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...authHeaders(), ...entetes }, body: JSON.stringify(body) }); }
  catch (e) { throw new Error(messageErreur(e)); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(messageErreur(d.error || `HTTP ${r.status}`, r.status));
  return d;
}

export function telechargerFichier(blob, nom) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Case à cocher avec un titre et une explication, utilisable au clavier.
export function Option({ on, onChange, titre, aide, disabled }) {
  return (
    <label className={"option" + (on ? " on" : "")}>
      <input type="checkbox" checked={on} disabled={disabled} onChange={e => onChange(e.target.checked)}/>
      <span><b>{titre}</b>{aide && <small>{aide}</small>}</span>
    </label>
  );
}

// Fenêtre native : touche Échap, focus gardé à l'intérieur.
export function Dialogue({ titre, onClose, children, cote, largeur = 520 }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className={cote ? "volet" : "fenetre"} style={{ width: largeur }} aria-label={titre} onClose={onClose}>
      {children(() => ref.current && ref.current.close())}
    </dialog>
  );
}
