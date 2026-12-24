// Page « Corriger » : on dépose tout en une fois, la plateforme reconnaît et range les documents,
// un seul bouton lance les corrections, un seul bouton les télécharge.
import { useState, useEffect, useRef } from "react";
import { computeDeadline, isThursday, formatLongFR } from "../lib/dates.js";
import { TYPES, typesPour, estCommunique } from "./reconnaissance.js";
import { cleCmp } from "./useDossiers.js";
import { pluriel, duree } from "./messages.js";
import { C, Icon, Spinner } from "./ui.jsx";
import CorrectionDocument from "./CorrectionDocument.jsx";
import ComparaisonVersions from "./ComparaisonVersions.jsx";

function Chrono({ debut }) {
  const [, battre] = useState(0);
  useEffect(() => { const t = setInterval(() => battre(n => n + 1), 1000); return () => clearInterval(t); }, []);
  return <span className="chrono">{duree(Math.max(0, Math.round((Date.now() - debut) / 1000)))}</span>;
}
const EnCours = ({ debut, detail }) => <span className="encours"><Spinner/><span>{detail || "En cours"} · <Chrono debut={debut}/></span></span>;

function Dates({ g, maj }) {
  return (
    <div className="dates">
      <label className="case"><input type="checkbox" checked={g.dateOn} onChange={e => maj({ dateOn: e.target.checked })}/> Insérer ou rectifier les dates des communiqués, en suivi des modifications</label>
      {g.dateOn && <div className="rang">
        <div className="champ">
          <label htmlFor={`pub-${g.id}`}>Date de publication</label>
          <input id={`pub-${g.id}`} type="date" value={g.pubDate} onChange={e => maj({ pubDate: e.target.value, ...(g.manuel ? {} : { deadline: computeDeadline(e.target.value) }) })}/>
          <small style={g.pubDate && !isThursday(g.pubDate) ? { color: C.amber } : undefined}>{formatLongFR(g.pubDate)}{g.pubDate && !isThursday(g.pubDate) ? " · ce n'est pas un jeudi" : ""}</small>
        </div>
        <div className="champ">
          <label htmlFor={`lim-${g.id}`}>Date limite des observations</label>
          <input id={`lim-${g.id}`} type="date" value={g.deadline} onChange={e => maj({ deadline: e.target.value, manuel: true })}/>
          <small>{formatLongFR(g.deadline)}{g.manuel ? <> · <button type="button" className="lien" onClick={() => maj({ deadline: computeDeadline(g.pubDate), manuel: false })}>Recalculer</button></> : " · 10 jours après, reportée au lundi si week-end"}</small>
        </div>
      </div>}
    </div>
  );
}

function LigneDocument({ doc, g, s, consignes, ouvert, basculer, onChangerConsigne }) {
  const st = s.statuts[doc.id] || {}, etat = s.etatDoc(doc), type = doc.type && TYPES[doc.type];
  const p = st.progress;
  const detail = p ? [p.total ? `Langue : partie ${Math.min(p.faits + 1, p.total)} sur ${p.total}` : "", p.coherence ? `cohérence ${p.coherence}` : ""].filter(Boolean).join(", ") : "";
  const sansRegle = type && type.variant === "lettre" && !consignes.some(c => c && c.active !== false && ["lettre_ar", "lettre_fr", "lettres"].includes(c.doctype));
  const bilan = etat === "fini" ? [pluriel((st.corrections || []).length, "correction"), st.observations ? pluriel(st.observations, "observation") : ""].filter(Boolean).join(" · ") : "";
  const autres = s.dossiers.filter(d => d.id !== g.id);
  return (
    <div className="doc">
      <div className="rang">
        <div className="large">
          <div className="nom"><bdi dir="ltr">{doc.nom}</bdi></div>
          {etat !== "pret" && <div className="muet">{type.label}{bilan && ` · ${bilan}`}{etat === "fini" && st.aVerifier > 0 && <> · <strong className="ambre">{st.aVerifier} {st.aVerifier > 1 ? "points à vérifier" : "point à vérifier"}</strong></>}</div>}
        </div>
        {etat === "pret" && <>
          <select aria-label={`Type de ${doc.nom}`} value={doc.type || ""} onChange={e => s.changerType(doc.id, e.target.value)} className={doc.type ? "" : "manque"}>
            {!doc.type && <option value="" disabled>Choisir le type</option>}
            {typesPour(doc.langue).map(t => <option key={t} value={t}>{TYPES[t].label}</option>)}
          </select>
          <button type="button" className="lien" aria-label={`Retirer ${doc.nom}`} onClick={() => s.retirer([doc.id])}>Retirer</button>
        </>}
        {etat === "attente" && <span className="muet">En attente de son tour</span>}
        {etat === "cours" && <EnCours debut={doc.debut} detail={detail}/>}
        {etat === "fini" && <>
          <button type="button" className="lien" aria-expanded={ouvert} onClick={basculer}>{ouvert ? "Masquer les corrections" : "Voir les corrections"}</button>
          <button type="button" className="bouton" aria-label={`Télécharger le Word corrigé de ${doc.nom}`} onClick={() => s.telecharger(doc.id)}><Icon n="telecharger" size={17}/> Word</button>
        </>}
        {etat === "erreur" && <>
          <button type="button" className="bouton" onClick={() => s.reessayer(doc.id)}>Réessayer</button>
          <button type="button" className="lien" aria-label={`Retirer ${doc.nom}`} onClick={() => s.retirer([doc.id])}>Retirer</button>
        </>}
      </div>
      {etat === "pret" && !doc.type && <p className="note">Type non reconnu : choisissez-le dans la liste pour pouvoir corriger ce document.</p>}
      {etat === "pret" && sansRegle && <p className="note">Aucune consigne de lettre n'est active : seuls le modèle et les contrôles de dates s'appliqueront.</p>}
      {etat === "erreur" && <p role="alert" className="note rouge">{st.error}</p>}
      {etat === "fini" && st.technique > 0 && !ouvert && <p className="note">Une partie du traitement mérite votre attention : ouvrez « Voir les corrections ».</p>}
      {etat === "fini" && (st.manques > 0 || st.fichierARevoir) && <p className="note">{st.manques > 0 ? `${pluriel(st.manques, "correction")} à faire à la main : la liste est en bas de « Voir les corrections ».` : "Le Word relu comporte des points à contrôler : voir en bas de « Voir les corrections »."}</p>}
      {doc.type && (
        <CorrectionDocument key={`${doc.id}/${doc.serie}`} consignes={consignes} doc={doc} variant={type.variant} runId={doc.runId}
          dates={estCommunique(doc.type) && g.dateOn && g.pubDate ? { publication: g.pubDate, deadline: g.deadline } : null}
          modifiable={etat === "pret" || etat === "erreur"} ouvert={ouvert && etat === "fini"} onStatut={x => s.majStatut(doc.id, x)} commande={s.commande(doc.id)} onChangerConsigne={onChangerConsigne}
          reglagesDossier={etat === "pret" && (autres.length > 0 || s.docs.filter(d => d.dossier === g.id).length > 1) && (
            <div className="champ">
              <label htmlFor={`dos-${doc.id}`}>Dossier</label>
              <select id={`dos-${doc.id}`} value={g.id} onChange={e => s.deplacer(doc.id, e.target.value || null)}>
                <option value={g.id}>{g.titre}</option>
                {autres.filter(d => !s.docs.some(x => x.dossier === d.id && x.type === doc.type)).map(d => <option key={d.id} value={d.id}>{d.titre}</option>)}
                <option value="">Nouveau dossier</option>
              </select>
            </div>
          )}/>
      )}
      {etat === "fini" && ouvert && <button type="button" className="lien" onClick={() => s.recommencer(doc.id)}>Corriger de nouveau, avec un autre type ou d'autres réglages</button>}
    </div>
  );
}

function Dossier({ g, s, consignes, pretes, ouverts, basculer, onChangerConsigne }) {
  const [reglage, setReglage] = useState(false);
  const docs = s.docs.filter(d => d.dossier === g.id), paire = s.paireDe(g);
  const etats = docs.map(s.etatDoc), aFaire = etats.includes("pret"), communique = docs.some(d => estCommunique(d.type));
  const cmp = g.cmp && paire ? s.etatCmp(g) : null, stCmp = s.statuts[cleCmp(g)] || {};
  const lot = s.aTelecharger([g])[0], nFichiers = lot ? lot.cles.length : 0;
  const resume = [communique && (g.dateOn && g.pubDate ? `Publication ${formatLongFR(g.pubDate)}, observations jusqu'au ${formatLongFR(g.deadline)}` : "Dates non modifiées"), paire && !g.cmp && (g.comparer ? "versions FR et AR comparées" : "versions FR et AR non comparées")].filter(Boolean).join(" · ");
  return (
    <section className="carte" id={`dossier-${g.id}`} aria-label={`Dossier ${g.titre}`} tabIndex={-1}>
      <div className="rang">
        <div className="large">
          <h2 dir="auto">{g.titre}</h2>
          {aFaire && communique && <div className="muet">{resume} · <button type="button" className="lien" aria-expanded={reglage} onClick={() => setReglage(v => !v)}>{reglage ? "Fermer" : "Modifier"}</button></div>}
        </div>
        {nFichiers > 1 && <button type="button" className="bouton or" disabled={s.preparation} onClick={() => s.telecharger([g.id])}><Icon n="telecharger" size={17}/> Télécharger le dossier</button>}
      </div>
      {aFaire && communique && reglage && (
        <div className="reglage-dossier">
          <Dates g={g} maj={x => s.majDossier(g.id, x)}/>
          {paire && !g.cmp && <div className="rang">
            <label className="case large"><input type="checkbox" checked={g.comparer} onChange={e => s.majDossier(g.id, { comparer: e.target.checked })}/> Comparer les versions FR et AR</label>
            <button type="button" className="lien" disabled={!pretes} onClick={() => s.comparer(g.id)}>Comparer maintenant, sans corriger</button>
          </div>}
        </div>
      )}
      {docs.map(d => <LigneDocument key={d.id} doc={d} g={g} s={s} consignes={consignes} ouvert={!!ouverts[d.id]} basculer={() => basculer(d.id)} onChangerConsigne={onChangerConsigne}/>)}
      {cmp && (
        <div className="doc">
          <div className="rang">
            <div className="large">
              <div className="nom">Comparaison FR / AR</div>
              {cmp === "fini" && <div>{stCmp.n ? <strong className="ambre">{pluriel(stCmp.n, "écart")} entre les deux versions</strong> : <span className="vert">Les deux versions concordent</span>}</div>}
            </div>
            {cmp === "attente" && <span className="muet">En attente de son tour</span>}
            {cmp === "cours" && <EnCours debut={g.cmp.debut}/>}
            {cmp === "erreur" && <button type="button" className="bouton" onClick={() => s.comparer(g.id)}>Réessayer</button>}
            {cmp === "fini" && <>
              <button type="button" className="lien" aria-expanded={!!ouverts[cleCmp(g)]} onClick={() => basculer(cleCmp(g))}>{ouverts[cleCmp(g)] ? "Masquer les écarts" : "Voir les écarts"}</button>
              <button type="button" className="bouton" aria-label={`Télécharger le rapport des écarts de ${g.titre}`} onClick={() => s.telecharger(cleCmp(g))}><Icon n="telecharger" size={17}/> Word</button>
            </>}
          </div>
          {cmp === "erreur" && <p role="alert" className="note rouge">{stCmp.error}</p>}
          <ComparaisonVersions key={`${paire.fr.id}/${paire.ar.id}`} consignes={consignes} fr={paire.fr} ar={paire.ar} titre={g.titre} runId={g.cmp.runId}
            ouvert={cmp === "fini" && !!ouverts[cleCmp(g)]} onStatut={x => s.majStatut(cleCmp(g), x)} commande={s.commande(cleCmp(g))}/>
        </div>
      )}
      {paire && !g.cmp && !aFaire && <p className="muet">Les versions FR et AR n'ont pas été comparées. <button type="button" className="lien" disabled={!pretes} onClick={() => s.comparer(g.id)}>Comparer maintenant</button></p>}
    </section>
  );
}

export default function Corriger({ s, consignes, etatConsignes, onRechargerConsignes, onChangerConsigne }) {
  const choix = useRef(null);
  const [ouverts, setOuverts] = useState({});
  const [survol, setSurvol] = useState(false);
  const [notif, setNotif] = useState(() => (typeof Notification === "undefined" ? "denied" : Notification.permission));
  const basculer = id => setOuverts(p => ({ ...p, [id]: !p[id] }));
  const pretes = etatConsignes === "ok";
  const partants = s.docs.filter(s.envoyable), prets = s.docs.filter(d => s.etatDoc(d) === "pret");
  const noms = prets.filter(d => (s.statuts[d.id] || {}).nomsAVerifier).length;
  const lots = s.aTelecharger(s.dossiers), nFichiers = lots.reduce((n, l) => n + l.cles.length, 0);
  const vide = !s.docs.length;

  return (
    <div className="page">
      <div>
        <h1>Corriger</h1>
        <p className="muet">Déposez tout en une fois. La plateforme reconnaît la langue, le type et les documents d'un même dossier.</p>
      </div>

      {etatConsignes === "erreur" && (
        <div role="alert" className="alerte rouge rang">
          <span className="large"><strong>Les consignes n'ont pas pu être chargées.</strong> La correction est bloquée, car elle se ferait sans vos règles.</span>
          <button type="button" className="bouton" onClick={onRechargerConsignes}>Réessayer</button>
        </div>
      )}
      {s.refus.length > 0 && (
        <div role="alert" className="alerte rang">
          <div className="large">{s.refus.map((r, i) => <div key={i}><strong><bdi dir="ltr">{r.nom}</bdi></strong> n'a pas été ajouté. {r.message}</div>)}</div>
          <button type="button" className="lien" onClick={s.fermerRefus}>Fermer</button>
        </div>
      )}
      {s.erreur && <div role="alert" className="alerte rouge rang"><span className="large">{s.erreur}</span><button type="button" className="lien" onClick={s.fermerErreur}>Fermer</button></div>}

      <button type="button" className={`depot${vide ? "" : " petit"}${survol ? " survol" : ""}`} onClick={() => choix.current.click()}
        onDragEnter={() => setSurvol(true)} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setSurvol(false); }} onDrop={() => setSurvol(false)}>
        {vide && <Icon n="doc" size={34} stroke={1.5}/>}
        <b>{s.lecture ? "Lecture des documents…" : vide ? "Déposez vos documents Word ici" : "Déposer d'autres documents"}</b>
        <span className="muet">{vide ? "un ou plusieurs dossiers à la fois, en français et en arabe, ou cliquez pour les choisir" : "même pendant une analyse"}</span>
      </button>
      <input ref={choix} type="file" multiple accept=".docx" hidden aria-label="Choisir des documents Word" onChange={e => { s.deposer(e.target.files); e.target.value = ""; }}/>

      {prets.length > 0 && (
        <div>
          <button type="button" className="bouton fort grand" disabled={!partants.length || !pretes} onClick={s.lancer}>
            {partants.length > 1 ? `Corriger les ${partants.length} documents` : "Corriger le document"}
          </button>
          {etatConsignes === "chargement" && <p className="muet centre">Chargement des consignes…</p>}
          {noms > 0 && <p className="note centre">{noms > 1 ? `${noms} rapports attendent` : "Un rapport attend"} votre vérification des noms avant de pouvoir partir.</p>}
        </div>
      )}
      {s.actifs > 0 && notif === "default" && (
        <p className="muet">Vous pouvez travailler ailleurs pendant l'analyse, sans fermer cet onglet. <button type="button" className="lien" onClick={() => Promise.resolve(Notification.requestPermission()).then(setNotif)}>Me prévenir quand c'est prêt</button></p>
      )}
      {lots.length > 1 && (
        <button type="button" className="bouton or grand" disabled={s.preparation} onClick={() => s.telecharger(lots.map(l => l.g.id))}>
          <Icon n="telecharger" size={19}/> {s.preparation ? "Préparation de l'archive…" : `Tout télécharger (${nFichiers} fichiers, ZIP)`}
        </button>
      )}
      <div role="status" className="invisible">{s.actifs ? `${pluriel(s.actifs, "traitement")} en cours` : nFichiers ? `${pluriel(nFichiers, "fichier")} à télécharger` : ""}</div>

      {s.dossiers.slice().reverse().map(g => <Dossier key={g.id} g={g} s={s} consignes={consignes} pretes={pretes} ouverts={ouverts} basculer={basculer} onChangerConsigne={onChangerConsigne}/>)}
    </div>
  );
}
