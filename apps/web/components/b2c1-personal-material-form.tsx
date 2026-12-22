"use client";
import {useState} from "react";
import {Input} from "@/components/ui/input";
import {PendingSubmitButton} from "@/components/pending-submit-button";
import {normalizePersonalTube,personalTubeMass} from "@/lib/b2c1-personal-material";
import {addPersonalTube} from "@/app/(italian)/progetti/actions";
const labels={
 it:{title:"Aggiungi un tubo in acciaio",shape:"Forma",round:"Tondo",square:"Quadro",rectangular:"Rettangolare",method:"Metodo di calcolo",geo:"Geometrico",diameter:"Diametro esterno (mm)",width:"Larghezza esterna (mm)",height:"Altezza esterna (mm)",thickness:"Spessore (mm)",length:"Lunghezza pezzo (m)",pieces:"Numero pezzi",mass:"Peso teorico",add:"Aggiungi alla distinta",pending:"Salvataggio…",hint:"Densità 7.850 kg/m³. Stima del peso, non verifica strutturale o certificazione.",invalid:"Inserisci misure e quantità valide. I metodi EN non ammettono angoli sovrapposti."},
 en:{title:"Add a steel tube",shape:"Shape",round:"Round",square:"Square",rectangular:"Rectangular",method:"Calculation method",geo:"Geometric",diameter:"Outside diameter (mm)",width:"Outside width (mm)",height:"Outside height (mm)",thickness:"Wall thickness (mm)",length:"Piece length (m)",pieces:"Pieces",mass:"Theoretical weight",add:"Add to bill of materials",pending:"Saving…",hint:"Density 7,850 kg/m³. Weight estimate, not structural verification or certification.",invalid:"Enter valid dimensions and quantities. EN methods do not support overlapping corners."}
};
const field="mt-1.5 h-11 w-full";
const select="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-base)] px-3 text-sm";
export function PersonalMaterialForm({locale,project,request}:{locale:"it"|"en";project:string;request:string}){
 const c=labels[locale], [shape,setShape]=useState("round"),[method,setMethod]=useState("geometric"),[a,setA]=useState(""),[b,setB]=useState(""),[t,setT]=useState(""),[l,setL]=useState(""),[q,setQ]=useState("1");
 const tube=normalizePersonalTube({shape,method,side_a_mm:a,side_b_mm:shape==="rectangular"?b:null,thickness_mm:t,length_m:l,pieces:q});
 const mass=tube?personalTubeMass(tube):null;
 const fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:3});
 return <form action={addPersonalTube} className="space-y-4 rounded-xl border border-[var(--border-strong)] p-4 sm:p-5">
 <h3 className="font-semibold text-[var(--brand-deep)]">{c.title}</h3>
 <input type="hidden" name="locale" value={locale}/><input type="hidden" name="project" value={project}/><input type="hidden" name="request" value={request}/>
 <div className="grid gap-3 sm:grid-cols-2">
 <label className="block min-w-0 text-sm font-medium">{c.shape}<select name="shape" className={select} value={shape} onChange={e=>setShape(e.target.value)}><option value="round">{c.round}</option><option value="square">{c.square}</option><option value="rectangular">{c.rectangular}</option></select></label>
 <label className="block min-w-0 text-sm font-medium">{c.method}<select name="method" className={select} value={method} onChange={e=>setMethod(e.target.value)}><option value="geometric">{c.geo}</option><option value="en10219">EN 10219</option><option value="en10210">EN 10210</option></select></label>
 <label className="block min-w-0 text-sm font-medium">{shape==="round"?c.diameter:c.width}<Input name="side_a_mm" inputMode="decimal" required maxLength={8} value={a} onChange={e=>setA(e.target.value)} className={field}/></label>
 {shape==="rectangular"?<label className="block min-w-0 text-sm font-medium">{c.height}<Input name="side_b_mm" inputMode="decimal" required maxLength={8} value={b} onChange={e=>setB(e.target.value)} className={field}/></label>:null}
 <label className="block min-w-0 text-sm font-medium">{c.thickness}<Input name="thickness_mm" inputMode="decimal" required maxLength={8} value={t} onChange={e=>setT(e.target.value)} className={field}/></label>
 <label className="block min-w-0 text-sm font-medium">{c.length}<Input name="length_m" inputMode="decimal" required maxLength={8} value={l} onChange={e=>setL(e.target.value)} className={field}/></label>
 <label className="block min-w-0 text-sm font-medium">{c.pieces}<Input name="pieces" inputMode="numeric" required maxLength={4} value={q} onChange={e=>setQ(e.target.value)} className={field}/></label>
 </div>
 <div aria-live="polite" className="rounded-lg bg-[var(--surface-subtle)] p-3"><p className="text-sm font-semibold text-[var(--brand-deep)]">{mass?.ok?c.mass+": "+fmt.format(mass.totalKg)+" kg · "+fmt.format(mass.totalMeters)+" m":c.invalid}</p><p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{c.hint}</p></div>
 <PendingSubmitButton disabled={!tube} pendingLabel={c.pending} className="app-primary min-h-11 w-full rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{c.add}</PendingSubmitButton>
 </form>;
}
