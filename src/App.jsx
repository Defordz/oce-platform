import { useState, useRef, useEffect } from "react";
import { NOUVEAUTES, nouveautesAAfficher, marquerVues, enAvant } from "./nouveautes.js";
import { signaler } from "./usage.js";
import { TYPES } from "./reconnaissance.js";
import { messageErreur } from "./messages.js";
import { C, SERIF, H2, LOGO_CC, Card, Icon, Spinner, btnSecondaire, getPw, setPw, clearPw, authHeaders } from "./ui.jsx";
import { useDossiers } from "./useDossiers.js";
import Corriger from "./Corriger.jsx";
import ConsignesPage from "./Consignes.jsx";

// Fenêtre « Nouvelle version » : <dialog> natif (touche Échap, focus gardé dans la fenêtre).
function NouveautesDialog({onClose, onEssayer}) {
  const ref = useRef(null);
  const [plus, setPlus] = useState(false);
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className="fenetre" aria-labelledby="oce-nouveautes-titre" onClose={() => onClose(plus)} onClick={e => { if (e.target === ref.current) ref.current.close(); }}
      style={{width:520,maxWidth:"calc(100vw - 32px)",maxHeight:"calc(100vh - 32px)",padding:0}}>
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
          <button type="button" autoFocus onClick={() => { onEssayer(); ref.current.close(); }} style={{flex:"1 1 200px",minHeight:46,border:"none",borderRadius:6,background:C.navy,color:"#fff",fontSize:15,fontWeight:600,cursor:"pointer"}}>Essayer la page Corriger</button>
          <button type="button" onClick={() => ref.current.close()} style={{...btnSecondaire,minHeight:46,flex:"0 1 130px",justifyContent:"center",fontSize:15}}>Fermer</button>
        </div>
        <label style={{display:"flex",alignItems:"center",gap:9,minHeight:24,marginTop:16,fontSize:13.5,color:C.text2,cursor:"pointer"}}>
          <input type="checkbox" checked={plus} onChange={e => setPlus(e.target.checked)} style={{width:16,height:16,accentColor:C.navy}}/> Ne plus afficher ce message
        </label>
      </div>
    </dialog>
  );
}

const MENU = [["corriger", "Corriger"], ["historique", "Historique"], ["consignes", "Consignes"], ["tableau", "Tableau de bord"]];
function Menu({ page, setPage, enCours, prets, onNouveautes }) {
  return (
    <aside className="menu">
      <div className="menu-tete">
        <div className="menu-logo"><img src={LOGO_CC} alt="Conseil de la concurrence" style={{width:"100%",height:"auto",display:"block"}}/></div>
        <button type="button" onClick={onNouveautes} style={{marginTop:10,padding:"4px 0",border:0,background:"transparent",color:"#DCE3F0",fontSize:13.5,textDecoration:"underline",textUnderlineOffset:3,cursor:"pointer"}}>Voir les nouveautés</button>
      </div>
      <nav aria-label="Navigation principale">
        {MENU.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setPage(id)} aria-current={page === id ? "page" : undefined}>
            <span style={{display:"flex",alignItems:"center",gap:8}}>
              {enAvant(id) && <svg className={page === id ? undefined : "oce-etoile"} width="16" height="16" viewBox="0 0 24 24" fill={C.gold} aria-hidden="true" style={{flexShrink:0}}><path d="M12 1.5l2.6 7.9 7.9 2.6-7.9 2.6L12 22.5l-2.6-7.9L1.5 12l7.9-2.6z"/></svg>}
              {label}
            </span>
            {id === "corriger" && enCours > 0 ? <span className="pastille">{enCours} en cours</span> : id === "historique" && prets > 0 ? <span className="pastille" aria-label={`${prets} documents corrigés`}>{prets}</span> : id === "corriger" && enAvant(id) ? <span className="pastille">Nouveau</span> : null}
          </button>
        ))}
      </nav>
    </aside>
  );
}

// ── HISTORIQUE ──
function HistoriquePage({ s, ouvrir }) {
  const faits = s.dossiers.map(g => ({ g, docs: s.docs.filter(d => d.dossier === g.id && s.etatDoc(d) === "fini") })).filter(x => x.docs.length).reverse();
  return (
    <div className="page">
      <div><h1>Historique</h1><p className="muet">Les dossiers corrigés depuis l'ouverture de cet onglet. Ils ne sont pas conservés après sa fermeture.</p></div>
      {!faits.length && <div className="carte muet">Aucun dossier corrigé pour l'instant. Commencez par la page « Corriger ».</div>}
      {faits.map(({ g, docs }) => (
        <section className="carte" key={g.id}>
          <div className="rang">
            <h2 className="large" dir="auto">{g.titre}</h2>
            <button type="button" className="bouton" onClick={() => ouvrir(g.id)}>Rouvrir</button>
            <button type="button" className="bouton or" disabled={s.preparation} onClick={() => s.telecharger(docs.length > 1 || g.cmp ? [g.id] : docs[0].id)}><Icon n="telecharger" size={17}/> Télécharger</button>
          </div>
          <div className="deroule"><table className="tableau" style={{marginTop:10}}>
            <thead><tr><th scope="col">Document</th><th scope="col">Type</th><th scope="col">Corrections</th><th scope="col">Heure</th><th scope="col">Note</th></tr></thead>
            <tbody>{docs.map(d => { const st = s.statuts[d.id]; return (
              <tr key={d.id}><td style={{fontWeight:600,overflowWrap:"anywhere"}}><bdi dir="ltr">{d.nom}</bdi></td><td>{TYPES[d.type].label}</td><td>{st.corrections.length}</td>
                <td>{new Date(d.debut).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</td><td>{st.score != null ? `${st.score}/10` : "Sans note"}</td></tr>
            ); })}</tbody>
          </table></div>
        </section>
      ))}
    </div>
  );
}

// ── TABLEAU DE BORD ──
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
    <Card >
      <h2 style={{...H2,fontSize:17}}>Utilisation par tous les collègues</h2>
      <p style={{fontSize:12.5,color:C.text2,margin:"4px 0 14px",lineHeight:1.5}}>Depuis la version de {NOUVEAUTES.date.toLowerCase()}. Comptage anonyme par navigateur : une personne qui utilise deux ordinateurs compte deux fois.</p>
      {erreur ? <div role="alert" style={{fontSize:13,color:C.red}}>Les chiffres n'ont pas pu être chargés. Rouvrez le tableau de bord pour réessayer.</div>
        : !u ? <div style={{fontSize:13,color:C.text3}}>Chargement…</div>
        : <>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:16}}>
            {[[u.navigateurs,"navigateurs actifs"],[u.fenetre,"ont vu l'annonce"],[u.refus,"ont choisi « Ne plus afficher »"],[u.groupe,"ont corrigé plusieurs documents en un envoi"]].map(([n, label]) => (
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

function TableauPage({ s }) {
  const faits = s.docs.filter(d => s.etatDoc(d) === "fini").map(d => s.statuts[d.id]);
  const corrections = faits.flatMap(x => x.corrections), notes = faits.map(x => x.score).filter(n => n != null);
  const somme = k => faits.reduce((t, x) => t + (x[k] || 0), 0);
  const compter = cle => Object.entries(corrections.reduce((m, c) => { const k = cle(c); if (k) m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const frequentes = compter(c => c.original).slice(0, 5), types = compter(c => c.type);
  const barres = (liste, nom) => liste.length === 0 ? <p className="muet">Aucune correction pour l'instant.</p> : liste.map(([k, n]) => (
    <div key={k} style={{marginTop:10}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,fontSize:14}}><span dir="auto" style={{overflowWrap:"anywhere"}}>{nom(k)}</span><strong>{n}</strong></div>
      <div style={{height:7,marginTop:4,background:C.cream2,borderRadius:4}}><div style={{height:7,borderRadius:4,background:C.navy2,width:`${Math.round(100 * n / liste[0][1])}%`}}/></div>
    </div>
  ));
  return (
    <div className="page">
      <div><h1>Tableau de bord</h1><p className="muet">Votre session, puis l'utilisation par tous les collègues.</p></div>
      <div className="chiffres">
        {[[faits.length, "documents corrigés"], [corrections.length, "corrections proposées"], [somme("rejetees"), "corrections rejetées par vous"], [somme("aVerifier") + somme("observations"), "points à vérifier"],
          ...(notes.length ? [[(notes.reduce((a, b) => a + b, 0) / notes.length).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + "/10", notes.length === faits.length ? "note moyenne" : `note moyenne, sur ${notes.length} document${notes.length > 1 ? "s notés" : " noté"}`]] : [])].map(([n, label]) => (
          <div className="carte" key={label}><div style={{fontSize:32,fontWeight:600,color:C.navy,lineHeight:1.1}}>{n}</div><div className="muet" style={{marginTop:4}}>{label}</div></div>
        ))}
      </div>
      <div className="deux">
        <section className="carte"><h2>Erreurs les plus fréquentes</h2>{barres(frequentes, k => (k.length > 80 ? k.slice(0, 80) + "…" : k))}</section>
        <section className="carte"><h2>Corrections par catégorie</h2>{barres(types, k => k.charAt(0).toUpperCase() + k.slice(1))}</section>
      </div>
      <UtilisationCard/>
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
      clearPw(); setError(messageErreur(e).replace("cliquez sur « Réessayer »", "réessayez"));
    } finally { setBusy(false); }
  };

  return (
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:C.cream,padding:20}}>
      <div style={{width:380,maxWidth:"100%",background:"#fff",border:`1px solid ${C.border}`,borderTop:`3px solid ${C.gold}`,borderRadius:8,padding:"32px 30px",boxShadow:"0 12px 40px rgba(18,40,79,.08)"}}>
        <img src={LOGO_CC} alt="Conseil de la concurrence" style={{display:"block",width:220,maxWidth:"100%",height:"auto",margin:"0 auto 22px"}} />
        <h1 style={{fontFamily:SERIF,fontSize: 24,fontWeight:600,color:C.navy,margin:"0 0 4px"}}>Plateforme OCE</h1>
        <p style={{fontSize: 14,color:C.text2,margin:"0 0 22px",lineHeight:1.5}}>Correction des communiqués, décisions, lettres et rapports d'instruction, avec suivi des modifications</p>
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
  const [page, setPage] = useState("corriger");
  const [consignes, setConsignes] = useState([]);
  const [etatConsignes, setEtatConsignes] = useState("chargement"); // chargement, ok ou erreur
  const [infosConsignes, setInfosConsignes] = useState({ origines: {}, controle: null }); // calculées par le serveur sur la liste enregistrée
  const [demande, setDemande] = useState(null); // correction dont l'utilisateur veut changer la consigne
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [nouveautes, setNouveautes] = useState(() => nouveautesAAfficher());
  const s = useDossiers({ consignesPretes: etatConsignes === "ok", onEnvoi: n => { if (n > 1) signaler("groupe", authHeaders()); } });

  // Charge les consignes depuis le serveur (source unique). Sans elles, aucune correction ne part.
  const loadConsignes = async () => {
    try {
      const r = await fetch("/api/consignes", { headers: { ...authHeaders() } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(messageErreur(d.error || `HTTP ${r.status}`, r.status));
      if (!Array.isArray(d.consignes) || !d.consignes.some(c => c && c.active !== false)) throw new Error("La liste des consignes est vide. Importez votre dernière sauvegarde, puis enregistrez-la.");
      setConsignes(d.consignes); setInfosConsignes({ origines: d.origines || {}, controle: d.controle || null });
      setEtatConsignes("ok");
    } catch (e) { setEtatConsignes(x => (x === "ok" ? x : "erreur")); throw new Error(messageErreur(e)); }
  };
  const recharger = () => { setEtatConsignes("chargement"); loadConsignes().catch(() => {}); };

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
  useEffect(() => { if (authed) recharger(); }, [authed]);

  // Un fichier lâché n'importe où dans la page est déposé ; sans cela, le navigateur l'ouvrirait à la place.
  const depot = useRef(null);
  depot.current = f => { setPage("corriger"); s.deposer(f); };
  useEffect(() => {
    if (!authed) return;
    const fichiers = e => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    const dessus = e => { if (fichiers(e)) e.preventDefault(); };
    const lacher = e => { if (fichiers(e)) { e.preventDefault(); depot.current(e.dataTransfer.files); } };
    window.addEventListener("dragover", dessus); window.addEventListener("drop", lacher);
    return () => { window.removeEventListener("dragover", dessus); window.removeEventListener("drop", lacher); };
  }, [authed]);

  // Enregistre la liste complete sur le serveur (jeton admin + mot de passe app).
  const saveConsignesToServer = async (liste, jeton) => {
    const r = await fetch("/api/consignes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-token": jeton, ...authHeaders() },
      body: JSON.stringify({ consignes: liste }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error("Le mot de passe administrateur n'est pas le bon. Rien n'a été enregistré.");
    if (!r.ok) throw new Error(d.detail ? `Rien n'a été enregistré : ${d.detail}` : messageErreur(d.error || `HTTP ${r.status}`, r.status));
    setConsignes(liste); setEtatConsignes("ok");
    setInfosConsignes({ origines: d.origines || {}, controle: d.controle || null });
    return d;
  };

  if (checking) return (
    <>
      <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:C.cream,color:C.text3,fontSize: 14}}>Chargement…</div>
    </>
  );
  if (!authed) return <LoginScreen onSuccess={() => setAuthed(true)} />;

  const ouvrir = id => { setPage("corriger"); setTimeout(() => { const e = document.getElementById(`dossier-${id}`); if (e) { e.scrollIntoView({ block: "start" }); e.focus({ preventScroll: true }); } }, 60); };
  // « Corriger » et « Consignes » restent montées : ni analyse interrompue, ni saisie perdue.
  return (
    <>
      <div className="cadre">
        <Menu page={page} setPage={setPage} enCours={s.actifs} prets={s.docs.filter(d => s.etatDoc(d) === "fini").length} onNouveautes={() => setNouveautes(true)}/>
        <main>
          <div className="defile" hidden={page !== "corriger"}>
            <Corriger s={s} consignes={consignes} etatConsignes={etatConsignes} onRechargerConsignes={recharger} onChangerConsigne={(correction, type) => { setDemande({ correction, type }); setPage("consignes"); }}/>
          </div>
          {page === "historique" && <div className="defile"><HistoriquePage s={s} ouvrir={ouvrir}/></div>}
          <div hidden={page !== "consignes"}>
            <ConsignesPage consignes={consignes} infos={infosConsignes} etat={etatConsignes} onSaveServer={saveConsignesToServer} onReloadServer={loadConsignes} demande={demande} onDemandeFinie={retour => { setDemande(null); if (retour) setPage("corriger"); }}/>
          </div>
          {page === "tableau" && <div className="defile"><TableauPage s={s}/></div>}
        </main>
      </div>
      {nouveautes && <NouveautesDialog onClose={plusAfficher => { marquerVues(plusAfficher); if (plusAfficher) signaler("refus", authHeaders()); setNouveautes(false); }} onEssayer={() => setPage("corriger")}/>}
    </>
  );
}
