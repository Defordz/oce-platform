// Comparaison des versions française et arabe d'un même dossier. Les textes viennent des deux
// documents déposés ; l'appel à /api/compare est indépendant des corrections.
import { useState, useEffect } from "react";
import { C, H2, Card, appelServeur } from "./ui.jsx";
import { CATEGORIES, wordEcarts } from "./rapportEcarts.js";
import { nomSur } from "./archive.js";

const COULEURS = { chiffre:["#dbeafe","#1e40af"], date:["#fdf5e0","#7a4a00"], qualification:["#f0e8f8","#4a1a6e"], terminologie:["#e8f5ec","#1a5c2a"], autre:["#ece9e0","#5a5a4a"] };
const couleurGravite = s => s === "haute" ? C.red : s === "basse" ? C.text3 : C.amber;

export default function ComparaisonVersions({ consignes, fr, ar, titre, runId, ouvert, onStatut, commande }) {
  const [phase, setPhase] = useState("idle");
  const [discrepancies, setDiscrepancies] = useState([]);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const [termine, setTermine] = useState(0);

  const compare = async () => {
    setError(""); setPhase("loading");
    try {
      const d = await appelServeur("/api/compare", { textFr: fr.lecture.texte, textAr: ar.lecture.texte, consignes });
      setDiscrepancies(d.discrepancies || []);
      setSummary(d.summary || "");
      setPhase("results");
    } catch (err) { setError(err.message); setPhase("idle"); }
  };
  useEffect(() => { if (runId) compare().finally(() => setTermine(runId)); }, [runId]);
  useEffect(() => { onStatut({ phase, termine, error, n: discrepancies.length }); }, [phase, termine, error, discrepancies.length]);

  const preparerWord = async () => ({ blob: await wordEcarts({ nomFr: fr.nom, nomAr: ar.nom, ecarts: discrepancies, resume: summary }), nom: `Ecarts FR-AR ${nomSur(titre)}.docx` });
  useEffect(() => { commande.current = preparerWord; });

  return (
    <div hidden={!ouvert} className="resultats">
      {phase==="results" && (
        <div style={{display:"flex",flexDirection:"column",gap:12}}>
          <Card>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
              <h2 style={{...H2,fontSize: 17}}>Cohérence bilingue</h2>
              <span style={{background:discrepancies.length?C.amberLight:C.greenLight,color:discrepancies.length?C.amber:C.green,padding:"2px 9px",borderRadius:20,fontSize:12.5,fontWeight:600}}>{discrepancies.length} écart(s)</span>
            </div>
            {summary && <div style={{fontSize:12.5,color:C.text2,lineHeight:1.6,padding:"9px 11px",background:C.cream2,borderRadius:6}}>{summary}</div>}
          </Card>

          {discrepancies.length === 0 ? (
            <Card style={{borderLeft:`3px solid ${C.green}`,background:C.greenLight}}>
              <div style={{fontSize:13.5,fontWeight:600,color:C.green,marginBottom:4}}>Aucun écart relevé</div>
              <div style={{fontSize:12.5,color:C.text2,lineHeight:1.5}}>Les deux versions concordent sur les points vérifiés : chiffres, dates, qualification de l'opération et terminologie.</div>
            </Card>
          ) : (
            <Card>
              <h2 style={{...H2,marginBottom:10}}>Écarts relevés ({discrepancies.length})</h2>
              {discrepancies.map((d,i) => {
                const cb = COULEURS[d.category] || COULEURS.autre;
                return (
                  <div key={i} style={{padding:"10px 12px",border:`1px solid ${C.border}`,borderLeft:`3px solid ${couleurGravite(d.severity)}`,borderRadius:8,marginBottom:6,background:"#fff"}}>
                    <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:6}}>
                      <span style={{fontSize:12.5,fontWeight:600,letterSpacing:".04em",padding:"2px 7px",borderRadius:4,background:cb[0],color:cb[1]}}>{CATEGORIES[d.category] || CATEGORIES.autre}</span>
                      {d.deterministic && <span style={{fontSize:12.5,color:C.text3}}>vérification automatique</span>}
                      <span style={{marginLeft:"auto",fontSize:12.5,color:couleurGravite(d.severity)}}>{d.severity === "haute" ? "Important" : d.severity === "basse" ? "Mineur" : "À vérifier"}</span>
                    </div>
                    <div style={{display:"grid",gridTemplateColumns:"26px 1fr",gap:"4px 8px",alignItems:"baseline"}}>
                      <span style={{fontSize:12.5,color:C.text3,fontWeight:600}}>FR</span>
                      <span style={{fontSize:12.5,color:C.text,unicodeBidi:"plaintext"}}>{d.fr}</span>
                      <span style={{fontSize:12.5,color:C.text3,fontWeight:600}}>AR</span>
                      <span style={{fontSize:12.5,color:C.text,unicodeBidi:"plaintext"}}>{d.ar}</span>
                    </div>
                    {d.note && <div style={{fontSize:12.5,color:C.text2,marginTop:6,lineHeight:1.5}}>{d.note}</div>}
                  </div>
                );
              })}
            </Card>
          )}

        </div>
      )}
    </div>
  );
}
