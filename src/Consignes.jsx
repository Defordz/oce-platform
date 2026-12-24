// Consignes : la liste affichée est toujours celle du serveur. Ajouter, modifier, supprimer ou importer
// demande le mot de passe administrateur une fois, puis s'enregistre aussitôt.
import { useState, useRef, useEffect } from "react";
import { C, Icon, Spinner, Dialogue, TYPE_LABELS, appelServeur, telechargerFichier } from "./ui.jsx";
import { pluriel } from "./messages.js";

const CATEGORIES = [["FORME","Forme"],["FOND","Fond"],["TERMINOLOGIE","Terminologie"],["BILINGUE","Comparaison FR / AR"]];
const PREFIXE = {FORME:"F",FOND:"D",TERMINOLOGIE:"T",BILINGUE:"B"};
const ORIGINE = { ajoutee: "Ajoutée par vous", modifiee: "Modifiée par vous" };
const OBLIGATOIRES = [["code","le code"],["label","l'intitulé"],["text","la règle complète"]];

function Champ({ label, champ, form, setForm, erreurs = {}, lignes, exemple, children }) {
  const id = `consigne-${champ}`, manque = erreurs[champ];
  const props = { id, value: form[champ] || "", onChange: e => setForm(f => ({ ...f, [champ]: e.target.value })), "aria-invalid": !!manque || undefined, "aria-describedby": manque ? id + "-err" : undefined,
    style: { width:"100%", minHeight:42, padding:"8px 10px", border:`${manque ? 2 : 1}px solid ${manque ? C.red : C.border2}`, borderRadius:6, background:"#fff", color:C.text, fontSize:14, lineHeight:1.5, resize:"vertical" } };
  return (
    <div className="champ">
      <label htmlFor={id}>{label}</label>
      {children ? <select {...props}>{children}</select> : lignes ? <textarea dir="auto" rows={lignes} placeholder={exemple} {...props}/> : <input type="text" dir="auto" placeholder={exemple} {...props}/>}
      {manque && <small id={id + "-err"} role="alert" style={{color:C.red}}>{manque}</small>}
    </div>
  );
}

// ── ASSISTANT DE CONSIGNES ──
// L'utilisateur décrit la correction voulue ; le serveur renvoie une fiche
// complète (et, pour une règle automatique, le résultat de ses essais).
// « reviser » : consigne existante à changer ; la proposition la remplace, sans créer de doublon.
function AssistantConsigne({consignes, onAdd, onClose, depart = "", reviser = null}) {
  const [msgs, setMsgs] = useState([{role:"assistant", content: reviser
    ? `La consigne ${reviser.code} (« ${reviser.label} ») sera révisée. Complétez le message ci-dessous : dites ce qu'il fallait écrire et, si possible, pourquoi.`
    : "Décrivez la correction que vous voulez voir appliquée, avec vos mots. Si possible, donnez un exemple : le texte fautif, puis le texte corrigé, et le type de document concerné (communiqué, décision, lettre).", intro:true}]);
  const [input, setInput] = useState(depart);
  const saisie = useRef(null);
  useEffect(() => { const e = saisie.current; if (e) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } }, []);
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
      const d = await appelServeur("/api/assistant-consigne", {messages: payload, consignes: light, ...(reviser ? {reviser: reviser.code} : {})});
      setMsgs(m => [...m, {role:"assistant", content:d.message || "", consigne:d.consigne || null, essais:d.essais || [], doublon:d.doublon || "", alertes:d.alertes || []}]);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const tester = async () => {
    if (!essai.trim() || !last) return;
    setEssaiRes(null);
    try {
      const d = await appelServeur("/api/assistant-consigne", {essai, consigne:last.consigne});
      setEssaiRes(d.corrections || []);
    } catch (e) { setErr(e.message); }
  };
  const bubble = (m, i) => (
    <div key={i} style={{alignSelf:m.role==="user"?"flex-end":"flex-start",maxWidth:"88%",background:m.role==="user"?C.navy:"#fff",color:m.role==="user"?"#fff":C.text,border:m.role==="user"?"none":`1px solid ${C.border}`,borderRadius:10,padding:"9px 12px",fontSize:13.5,lineHeight:1.55,whiteSpace:"pre-wrap"}}>
      <div dir="auto">{m.content}</div>
      {m.doublon && <div style={{marginTop:6,fontSize:12.5,color:C.amber}}>Consigne existante concernée : {m.doublon}</div>}
      {(m.alertes || []).map((a, k) => <div key={k} dir="auto" role="alert" style={{marginTop:6,fontSize:12.5,color:C.red}}>À trancher avant d'ajouter : {a}</div>)}
      {m.consigne && (
        <div style={{marginTop:9,border:`1px solid ${C.border2}`,borderRadius:8,padding:"10px 12px",background:C.cream}}>
          <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center",marginBottom:6}}>
            <span style={{fontWeight:600,color:C.navy,fontSize:13.5}}>{m.consigne.code} · {m.consigne.label}</span>
            <span style={{fontSize:12.5,background:"#fff",border:`1px solid ${C.border}`,borderRadius:8,padding:"1px 7px",color:C.text2}}>{TYPE_LABELS[m.consigne.doctype] || m.consigne.doctype}</span>
            <span style={{fontSize:12.5,background:m.consigne.mode==="regex"?C.greenLight:C.amberLight,color:m.consigne.mode==="regex"?C.green:C.amber,borderRadius:10,padding:"1px 7px"}}>{m.consigne.mode==="regex" ? "Correction automatique" : "Appliquée à la lecture par le correcteur"}</span>
          </div>
          <div dir="auto" style={{fontSize:13,color:C.text,lineHeight:1.55}}>{m.consigne.text}</div>
          {m.consigne.examples && <div dir="auto" style={{fontSize:12.5,color:C.text2,marginTop:6,whiteSpace:"pre-line"}}>{m.consigne.examples}</div>}
          {m.essais && m.essais.length > 0 && (
            <div style={{marginTop:8}}>
              <div style={{fontSize:12.5,fontWeight:600,color:C.text2,marginBottom:3}}>Essais exécutés</div>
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
    <Dialogue titre="Assistant de consignes" cote largeur={560} onClose={onClose}>{fermer => (
      <div style={{height:"100%",display:"flex",flexDirection:"column"}}>
        <div style={{padding:"14px 18px",background:"#fff",borderBottom:`1px solid ${C.border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div>
            <div style={{fontSize:14,fontWeight:600,color:C.navy}}>{reviser ? `Changer la consigne ${reviser.code}` : "Assistant de consignes"}</div>
            <div style={{fontSize:12.5,color:C.text3}}>Décrivez la correction ; l'assistant rédige la consigne et la vérifie.</div>
          </div>
          <button type="button" className="bouton" onClick={fermer}>Fermer</button>
        </div>
        <div style={{flex:1,overflowY:"auto",padding:"14px 18px",display:"flex",flexDirection:"column",gap:9}}>
          {msgs.map(bubble)}
          {busy && <div style={{alignSelf:"flex-start",fontSize:13,color:C.text3,display:"flex",gap:7,alignItems:"center"}}><Spinner/> Rédaction et vérification de la consigne…</div>}
          {err && <div style={{fontSize:13,color:C.red,background:C.redLight,border:`1px solid ${C.redLine}`,borderRadius:8,padding:"7px 10px"}}>{err}</div>}
          <div ref={endRef}/>
        </div>
        {last && !busy && last === msgs[msgs.length-1] && (
          <div style={{padding:"10px 18px",background:"#fff",borderTop:`1px solid ${C.border}`}}>
            {last.consigne.mode === "regex" && (
              <div style={{marginBottom:8}}>
                <div style={{fontSize:12.5,fontWeight:500,color:C.text2,marginBottom:3}}>Essayer sur un texte (facultatif) : collez un passage d'un vrai document</div>
                <div style={{display:"flex",gap:6}}>
                  <textarea aria-label="Texte d'essai" dir="auto" value={essai} onChange={e => setEssai(e.target.value)} rows={2} style={{flex:1,padding:"6px 8px",border:`1px solid ${C.border2}`,borderRadius:6,fontSize:13,resize:"vertical"}}/>
                  <button onClick={tester} style={{padding:"0 12px",border:`1px solid ${C.border2}`,background:"#fff",borderRadius:6,fontSize:13,cursor:"pointer",color:C.text2}}>Essayer</button>
                </div>
                {essaiRes && <div style={{marginTop:5,fontSize:12.5,color:C.text2,maxHeight:90,overflowY:"auto"}}>
                  {essaiRes.length === 0 ? "La consigne ne change rien dans ce texte." : essaiRes.map((c, k) => <div key={k} dir="auto">« {c.original} » → « {c.suggested} »</div>)}
                </div>}
              </div>
            )}
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              <button onClick={() => onAdd(last.consigne)} style={{padding:"8px 14px",border:"none",borderRadius:7,background:C.green,color:"#fff",fontSize:13.5,fontWeight:500,cursor:"pointer"}}>{reviser ? `Remplacer la consigne ${reviser.code}` : "Ajouter cette consigne"}</button>
              <span style={{fontSize:12.5,color:C.text3}}>ou écrivez ci-dessous ce qu'il faut changer.</span>
            </div>
          </div>
        )}
        <div style={{padding:"10px 18px 14px",background:"#fff",borderTop:`1px solid ${C.border}`,display:"flex",gap:8}}>
          <textarea ref={saisie} aria-label="Votre message" dir="auto" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} rows={reviser || depart ? 6 : 3} placeholder={"Ex. : dans les lettres en arabe, écrire « بواسطة البريد الإلكتروني » et non « عبر الإيميل »"} style={{flex:1,padding:"8px 10px",border:`1px solid ${C.border2}`,borderRadius:8,fontSize:13.5,resize:"none",color:C.text}}/>
          <button onClick={send} disabled={busy || !input.trim()} style={{padding:"0 16px",border:"none",borderRadius:8,background:busy||!input.trim()?"#9ca3af":C.navy,color:"#fff",fontSize:13.5,fontWeight:500,cursor:busy||!input.trim()?"not-allowed":"pointer"}}>Envoyer</button>
        </div>
      </div>
    )}</Dialogue>
  );
}

// ── PAGE ──
const sansAccent = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f\u064B-\u0652\u0640]/g, "").toLowerCase();
const versionSuivante = v => ((parseFloat(v) || 1) + 0.1).toFixed(1);

export default function ConsignesPage({ consignes, infos, etat, onSaveServer, onReloadServer, demande, onDemandeFinie }) {
  const [selected, setSelected] = useState(null);
  const [recherche, setRecherche] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterCat, setFilterCat] = useState("");
  const [form, setForm] = useState({});
  const [isNew, setIsNew] = useState(false);
  const [depart, setDepart] = useState({});       // fiche telle qu'ouverte, pour repérer une modification
  const [erreurs, setErreurs] = useState({});
  const [msg, setMsg] = useState(null);           // { ok, texte }
  const [jeton, setJeton] = useState("");          // mot de passe administrateur, gardé le temps de la page
  const [operation, setOperation] = useState(null); // enregistrement en attente de confirmation ou du mot de passe
  const [busy, setBusy] = useState(false);
  const [erreurOp, setErreurOp] = useState("");
  const [assistant, setAssistant] = useState(null);
  const [quitter, setQuitter] = useState(null);    // action demandée alors qu'une fiche n'est pas enregistrée
  const importer = useRef(null);

  const inactives = consignes.filter(c => c.active === false).length;
  const mots = sansAccent(recherche).split(/\s+/).filter(Boolean);
  const filtered = consignes.filter(c => (!filterType || c.doctype === filterType) && (!filterCat || c.category === filterCat)
    && mots.every(m => sansAccent([c.code, c.label, c.text, c.examples].join(" ")).includes(m)));
  const ouverte = isNew || !!selected;
  const modifiee = ouverte && JSON.stringify(form) !== JSON.stringify(depart);

  const afficher = (c, nouveau = false) => { setSelected(nouveau ? null : c.id); setIsNew(nouveau); setForm({ ...c }); setDepart({ ...c }); setErreurs({}); };
  const fermer = () => { setSelected(null); setIsNew(false); setForm({}); setDepart({}); setErreurs({}); };
  const siEnregistree = action => { if (modifiee) setQuitter(() => action); else action(); };

  const autoCode = category => {
    const prefixe = (PREFIXE[category] || "X") + "-";
    const nums = consignes.filter(c => c.code && c.code.startsWith(prefixe)).map(c => parseInt(c.code.slice(prefixe.length)) || 0);
    return prefixe + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(2, "0");
  };
  const nouvelle = (modele = {}) => {
    const category = modele.category || "FORME", code = autoCode(category);
    afficher({ doctype:"cp_fr", mode:"claude", scope:["tout"], regex:null, label:"", text:"", examples:"", notes:"", ...modele, category, code, id:code, active:true, version:"1.0" }, true);
  };

  // Toute modification passe ici : { liste, titre, detail, bouton, succes, apres, danger, confirmer }.
  const enregistrer = async (op, motDePasse) => {
    setBusy(true); setErreurOp("");
    try {
      const r = await onSaveServer(op.liste, motDePasse);
      setJeton(motDePasse); setOperation(null); setMsg({ ok: true, texte: `${op.succes} (${pluriel(r.count, "consigne")} dans la liste).` });
      if (op.apres) op.apres();
    } catch (e) {
      if (/mot de passe administrateur/.test(e.message)) setJeton("");
      setErreurOp(e.message); setOperation(op);
    }
    setBusy(false);
  };
  const demander = op => {
    setMsg(null); setErreurOp("");
    if (etat !== "ok" && !op.sansListe) { setMsg({ ok: false, texte: "La liste des consignes n'est pas chargée : rien ne peut être enregistré pour l'instant. Cliquez sur « Recharger »." }); return; }
    if (jeton && !op.confirmer) enregistrer(op, jeton); else setOperation(op);
  };

  const save = () => {
    const err = {};
    for (const [champ, nom] of OBLIGATOIRES) if (!String(form[champ] || "").trim()) err[champ] = `Indiquez ${nom} pour pouvoir enregistrer.`;
    const code = String(form.code || "").trim();
    if (code && consignes.some(c => c.code === code && (isNew || c.id !== selected))) err.code = `Le code ${code} est déjà utilisé par une autre consigne.`;
    setErreurs(err);
    const premier = OBLIGATOIRES.find(([c]) => err[c]);
    if (premier) { document.getElementById(`consigne-${premier[0]}`).focus(); return; }
    const fiche = isNew ? { ...form, code, id: code, created: new Date().toLocaleDateString("fr-FR") } : { ...form, code, version: versionSuivante(form.version) };
    demander({ liste: isNew ? [...consignes, fiche] : consignes.map(c => (c.id === selected ? fiche : c)), titre: `Enregistrer la consigne ${code}`, bouton: "Enregistrer", succes: `Consigne ${code} enregistrée`, apres: () => afficher(fiche) });
  };
  const supprimer = () => {
    const c = consignes.find(x => x.id === selected);
    demander({ liste: consignes.filter(x => x.id !== selected), titre: `Supprimer la consigne ${c.code} ?`, detail: `« ${c.label} » ne sera plus appliquée à aucun document. Pour la suspendre seulement, décochez « Active ».`, bouton: "Supprimer", danger: true, confirmer: true, succes: `Consigne ${c.code} supprimée`, apres: fermer });
  };
  const lireImport = async f => {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text()), fiches = data.consignes || data;
      if (!Array.isArray(fiches) || !fiches.length || fiches.some(c => !c || !c.code)) throw new Error();
      demander({ sansListe: true, confirmer: true, liste: fiches, titre: `Remplacer la liste par ce fichier ?`, detail: `Le fichier contient ${pluriel(fiches.length, "consigne")}. Il remplacera les ${consignes.length} consignes actuelles.`, bouton: "Remplacer la liste", danger: true, succes: "Liste importée", apres: fermer });
    } catch { setMsg({ ok: false, texte: "Ce fichier n'est pas une sauvegarde de consignes. Choisissez un fichier .json obtenu avec « Exporter »." }); }
  };
  const exporter = () => telechargerFichier(new Blob([JSON.stringify({ version:"3.0", source:"OCE Platform", created:new Date().toLocaleDateString("fr-FR"), count:consignes.length, consignes }, null, 2)], { type:"application/json" }), "fiches_consignes.json");
  const recharger = async () => {
    setBusy(true); setMsg(null);
    try { await onReloadServer(); fermer(); setMsg({ ok: true, texte: "Liste rechargée." }); } catch (e) { setMsg({ ok: false, texte: e.message }); }
    setBusy(false);
  };

  // Consigne proposée par l'assistant : elle remplace la consigne révisée, ou s'ajoute à la liste.
  const adopter = proposee => {
    const ancienne = assistant.reviser && consignes.find(c => c.code === assistant.reviser.code);
    let fiche, liste;
    if (ancienne) {
      const { doctype, category, mode, label, text, examples, regex } = proposee, jour = new Date().toLocaleDateString("fr-FR");
      fiche = { ...ancienne, doctype, category, mode, label, text, examples, regex, version: versionSuivante(ancienne.version), notes: [ancienne.notes, `[${jour}] Révisée avec l'assistant.`].filter(Boolean).join("\n") };
      liste = consignes.map(c => (c.id === ancienne.id ? fiche : c));
    } else {
      let code = proposee.code;
      if (consignes.some(c => c.code === code)) { const m = /^(.*-)(\d+)$/.exec(code); let n = m ? +m[2] : 1; do { n++; code = (m ? m[1] : code + "-") + String(n).padStart(2, "0"); } while (consignes.some(c => c.code === code)); }
      fiche = { ...proposee, code, id: code };
      liste = [...consignes, fiche];
    }
    demander({ liste, titre: ancienne ? `Remplacer la consigne ${fiche.code}` : `Ajouter la consigne ${fiche.code}`, detail: `« ${fiche.label} »`, bouton: "Enregistrer", succes: ancienne ? `Consigne ${fiche.code} révisée. Elle s'appliquera aux prochaines corrections` : `Consigne ${fiche.code} ajoutée`, apres: () => { setAssistant(null); if (!modifiee || selected === fiche.id) afficher(fiche); } });
  };

  // Demande venue d'une correction (« Changer la consigne »).
  useEffect(() => {
    if (!demande) return;
    const { correction: c, type } = demande, reviser = consignes.find(x => x.code && x.code === c.code) || null;
    setAssistant({ cle: Date.now(), reviser, depuisCorrection: true,
      depart: `Document : ${TYPE_LABELS[type] || type}.\nLa plateforme a remplacé « ${c.original} » par « ${c.suggested} ».\nIl fallait : ` });
    onDemandeFinie(false);
  }, [demande]);

  const petit = { minHeight: 40, padding: "0 13px", fontSize: 14 };
  return (
    <div className="consignes">
      <div className="page" style={{maxWidth:"none",margin:0,width:"100%",padding:"24px var(--marge) 0",gap:12}}>
        <div className="rang">
          <div className="large">
            <h1>Consignes</h1>
            <p className="muet">Les règles appliquées à vos documents : {consignes.length}{inactives ? `, dont ${inactives} inactive${inactives > 1 ? "s" : ""}` : ""}. La liste est commune à tous les collègues.</p>
          </div>
          <div className="rang">
            <button type="button" className="bouton" style={petit} disabled={busy} onClick={() => siEnregistree(recharger)}>Recharger</button>
            <button type="button" className="bouton" style={petit} onClick={() => importer.current.click()}>Importer</button>
            <button type="button" className="bouton" style={petit} disabled={!consignes.length} onClick={exporter}>Exporter</button>
            <button type="button" className="bouton" style={petit} onClick={() => siEnregistree(() => nouvelle())}>Saisie manuelle</button>
            <button type="button" className="bouton or" style={petit} onClick={() => siEnregistree(() => setAssistant({ cle: Date.now() }))}><Icon n="assistant" size={16}/> Créer avec l'assistant</button>
          </div>
        </div>
        <input ref={importer} type="file" accept=".json" hidden aria-label="Choisir une sauvegarde de consignes" onChange={e => { lireImport(e.target.files[0]); e.target.value = ""; }}/>
        {etat === "erreur" && <div role="alert" className="alerte rouge">Les consignes n'ont pas pu être chargées. Cliquez sur « Recharger ».</div>}
        {msg && <div role={msg.ok ? "status" : "alert"} className="alerte rang" style={msg.ok ? {background:C.greenLight,borderColor:C.greenLine,color:C.green} : {background:C.redLight,borderColor:C.redLine,color:C.red}}><span className="large">{msg.texte}</span><button type="button" className="lien" onClick={() => setMsg(null)}>Fermer</button></div>}
        {infos.controle && infos.controle.length > 0 && <details className="alerte" style={{color:C.amber}}>
          <summary style={{cursor:"pointer"}}><strong>{pluriel(infos.controle.length, "point")} à trancher dans la liste : doublon ou contradiction</strong></summary>
          {infos.controle.map((a, k) => <div key={k} dir="auto">{a.genre === "doublon" ? "Doublon" : "Contradiction"} : {a.message}</div>)}
        </details>}
      </div>

      <div className="consignes-corps">
        <div className="consignes-liste">
          <div style={{padding:12,borderBottom:`1px solid ${C.border}`,display:"flex",flexDirection:"column",gap:8}} className="page-filtres">
            <input type="search" aria-label="Rechercher une consigne" placeholder="Rechercher (code, mot, exemple)" value={recherche} onChange={e => setRecherche(e.target.value)} style={{width:"100%",minHeight:42,padding:"0 10px",border:`1px solid ${C.border2}`,borderRadius:6,fontSize:14}}/>
            <div style={{display:"flex",gap:8}}>
              {[["Type de document", filterType, setFilterType, "Tous les types", Object.entries(TYPE_LABELS)], ["Catégorie", filterCat, setFilterCat, "Toutes", CATEGORIES]].map(([label, v, set, tous, choix]) => (
                <select key={label} aria-label={label} value={v} onChange={e => set(e.target.value)} style={{flex:1,minWidth:0,minHeight:38,padding:"0 6px",border:`1px solid ${C.border2}`,borderRadius:6,background:"#fff",fontSize:13.5}}>
                  <option value="">{tous}</option>{choix.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              ))}
            </div>
          </div>
          <ul>
            {filtered.map(c => (
              <li key={c.id}><button type="button" aria-current={selected === c.id || undefined} onClick={() => selected !== c.id && siEnregistree(() => afficher(c))}>
                <strong style={{flex:"0 0 62px",fontSize:13}}>{c.code}</strong>
                <span style={{flex:1,minWidth:0,color:c.active === false ? C.text2 : undefined}}>
                  <span style={{fontWeight:500}}>{c.label}</span>
                  <span style={{display:"block",fontSize:13,color:C.text2}}>{TYPE_LABELS[c.doctype] || c.doctype}{c.active === false ? " · inactive" : ""}{infos.origines[c.code] && <strong style={{color:C.amber}}> · {ORIGINE[infos.origines[c.code]]}</strong>}</span>
                </span>
              </button></li>
            ))}
          </ul>
          <div role="status" style={{padding:"8px 12px",borderTop:`1px solid ${C.border}`,fontSize:13,color:C.text2}}>{filtered.length ? pluriel(filtered.length, "consigne") : "Aucune consigne ne correspond. Essayez un autre mot."}</div>
        </div>

        <div className="consignes-fiche">
          {!ouverte ? <p style={{margin:"auto",padding:30,color:C.text2,fontSize:15,textAlign:"center"}}>Choisissez une consigne dans la liste, ou créez-en une.</p> : <>
            <div className="rang" style={{paddingBottom:12,borderBottom:`1px solid ${C.border}`}}>
              <div className="large">
                <strong style={{fontSize:17,color:C.navy}}>{isNew ? "Nouvelle consigne" : `Consigne ${depart.code}`}</strong>
                {modifiee && !isNew && <div style={{fontSize:13.5,color:C.amber}}>Modifications non enregistrées</div>}
              </div>
              <label className="case"><input type="checkbox" checked={form.active !== false} onChange={e => setForm(f => ({ ...f, active: e.target.checked }))}/> Active</label>
              <button type="button" className="bouton fort" disabled={busy || (!modifiee && !isNew)} onClick={save}><Icon n="enregistrer" size={17}/> {busy ? "Enregistrement…" : "Enregistrer"}</button>
            </div>
            <div className="rang" style={{alignItems:"flex-start"}}>
              <Champ label="Type de document" champ="doctype" form={form} setForm={setForm}>{Object.entries(TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Champ>
              <Champ label="Catégorie" champ="category" form={form} setForm={maj => setForm(f => { const n = maj(f); return isNew ? { ...n, code: autoCode(n.category), id: autoCode(n.category) } : n; })}>{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Champ>
              <Champ label="Code" champ="code" form={form} setForm={setForm} erreurs={erreurs} exemple="Ex. : F-01"/>
            </div>
            <Champ label="Intitulé" champ="label" form={form} setForm={setForm} erreurs={erreurs} exemple="Ex. : Formule d'ouverture"/>
            <Champ label="Règle complète" champ="text" form={form} setForm={setForm} erreurs={erreurs} lignes={5} exemple="Ce qui est attendu, ce qui est fautif, les limites"/>
            <Champ label="Exemples (fautif, puis corrigé)" champ="examples" form={form} setForm={setForm} lignes={3} exemple="✗ sera procéder → ✓ sera procédé"/>
            <Champ label="Notes ou source" champ="notes" form={form} setForm={setForm} lignes={2} exemple="Ex. : article 13 de la loi n° 104-12"/>
            {!isNew && <div className="rang" style={{paddingTop:12,borderTop:`1px solid ${C.border}`}}>
              <span className="muet large">Version {depart.version}{depart.created ? `, créée le ${depart.created}` : ""} · {depart.mode === "regex" ? "correction automatique" : "appliquée à la lecture"}</span>
              <button type="button" className="lien" onClick={() => siEnregistree(() => { const c = consignes.find(x => x.id === selected); setAssistant({ cle: Date.now(), reviser: c }); })}>Changer avec l'assistant</button>
              <button type="button" className="lien" onClick={() => siEnregistree(() => nouvelle(depart))}>Partir de cette fiche pour une nouvelle</button>
              <button type="button" className="lien" style={{color:C.red}} onClick={supprimer}>Supprimer</button>
            </div>}
          </>}
        </div>
      </div>

      {assistant && <AssistantConsigne key={assistant.cle} consignes={consignes} depart={assistant.depart} reviser={assistant.reviser} onAdd={adopter}
        onClose={() => { const retour = assistant.depuisCorrection; setAssistant(null); if (retour) onDemandeFinie(true); }}/>}
      {operation && <Confirmation key={operation.titre} op={operation} jeton={jeton} busy={busy} erreur={erreurOp} onValider={mdp => enregistrer(operation, mdp)} onClose={() => setOperation(null)}/>}
      {quitter && <Dialogue titre="Modifications non enregistrées" onClose={() => setQuitter(null)}>{fermerFenetre => <>
        <h2>Abandonner vos modifications ?</h2>
        <p>La consigne {form.code} a été modifiée mais pas enregistrée.</p>
        <div className="rang">
          <button type="button" className="bouton fort" autoFocus onClick={fermerFenetre}>Continuer la modification</button>
          <button type="button" className="bouton danger" onClick={() => { const suite = quitter; fermer(); fermerFenetre(); suite(); }}>Abandonner</button>
        </div>
      </>}</Dialogue>}
    </div>
  );
}

// Demande le mot de passe administrateur (une fois par ouverture) et confirme les actions importantes.
function Confirmation({ op, jeton, busy, erreur, onValider, onClose }) {
  const [mdp, setMdp] = useState(jeton);
  const test = /-git-/.test(location.hostname);
  return (
    <Dialogue titre={op.titre} largeur={480} onClose={onClose}>{fermer => (
      <form onSubmit={e => { e.preventDefault(); if (mdp && !busy) onValider(mdp); }}>
        <h2>{op.titre}</h2>
        {op.detail && <p dir="auto">{op.detail}</p>}
        {test && <p style={{color:C.amber}}><strong>Version de test :</strong> elle partage sa liste avec la plateforme en service. Ce changement s'appliquera aussi pour vos collègues.</p>}
        {!jeton && <div className="champ" style={{marginBottom:14}}>
          <label htmlFor="mdp-admin">Mot de passe administrateur</label>
          <input id="mdp-admin" type="password" autoFocus autoComplete="off" value={mdp} onChange={e => setMdp(e.target.value)}/>
        </div>}
        {erreur && <p role="alert" style={{color:C.red}}>{erreur}</p>}
        <div className="rang">
          <button type="submit" className={`bouton ${op.danger ? "danger" : "fort"}`} disabled={busy || !mdp}>{busy ? <><Spinner/> Enregistrement…</> : op.bouton}</button>
          <button type="button" className="bouton" onClick={fermer}>Annuler</button>
        </div>
      </form>
    )}</Dialogue>
  );
}
