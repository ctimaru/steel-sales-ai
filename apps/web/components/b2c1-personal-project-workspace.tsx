import Link from "next/link";
import {randomUUID} from "node:crypto";
import {consumerContext} from "@/lib/b2c1-consumer-server";
import {consumerPath} from "@/lib/b2c1-consumer-policy";
import {MATERIAL_LIMIT,normalizePersonalTube,personalUuid,personalTubeLine,personalTotals} from "@/lib/b2c1-personal-material";
import {PersonalMaterialForm} from "@/components/b2c1-personal-material-form";
import {removePersonalTube} from "@/app/(italian)/progetti/actions";
const copy={
 it:{back:"Tutti i progetti",bill:"Distinta del progetto",empty:"Nessun materiale aggiunto.",meters:"Metri totali",kg:"Peso teorico totale",remove:"Rimuovi",saved:"Materiale aggiunto.",unknown:"Progetto non disponibile o non autorizzato.",unavailable:"Non è possibile leggere l'intera distinta. Nessun totale parziale.",limit:"Limite di 100 righe per progetto; rimuovi una riga per aggiungerne un'altra."},
 en:{back:"All projects",bill:"Project bill of materials",empty:"No materials added.",meters:"Total metres",kg:"Total theoretical weight",remove:"Remove",saved:"Material added.",unknown:"Project unavailable or unauthorized.",unavailable:"The complete bill is unavailable. No partial total.",limit:"100 rows per project; remove a row before adding another."}
};
export async function PersonalProjectWorkspace({locale,project,materialSaved}:{locale:"it"|"en";project:string;materialSaved?:string}){
 const c=copy[locale],path=consumerPath(locale),id=personalUuid(project);
 const ctx=await consumerContext();
 const panel="mt-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-base)] p-4 sm:p-6";
 if(!id||ctx.state!=="ready"||!("userId" in ctx))return <p role="status" className={panel}>{c.unknown}</p>;
 const p=await ctx.supabase.from("b2c1_personal_projects").select("id,title").eq("id",id).eq("owner_user_id",ctx.userId).maybeSingle();
 if(p.error||!p.data)return <p role="status" className={panel}>{c.unknown}</p>;
 const result=await ctx.supabase.from("b2c1_personal_materials").select("id,shape,method,side_a_mm,side_b_mm,thickness_mm,length_m,pieces").eq("project_id",id).eq("owner_user_id",ctx.userId).order("created_at",{ascending:true}).order("id",{ascending:true}).limit(MATERIAL_LIMIT+1);
 const rows=(result.data??[]).flatMap(({id,...raw})=>{const tube=normalizePersonalTube(raw);return tube?[{id,tube}]:[]});
 const totals=result.error||rows.length!==(result.data?.length??0)||rows.length>MATERIAL_LIMIT?null:personalTotals(rows,locale);
 const fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:3});
 return <section className={panel} aria-label={c.bill}>
  <Link href={path} className="text-sm font-semibold underline underline-offset-4">{c.back}</Link>
  <h2 className="mt-3 break-words text-2xl font-semibold text-[var(--brand-deep)]">{p.data.title}</h2><p className="mt-2 text-sm text-[var(--text-secondary)]">{c.bill}</p>
  {materialSaved==="1"?<p role="status" className="mt-3 text-sm">{c.saved}</p>:null}
  {!totals?<p role="alert" className="mt-4 text-sm">{c.unavailable}</p>:<div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
   {rows.length<MATERIAL_LIMIT?<PersonalMaterialForm key={id+":"+rows.length} locale={locale} project={id} request={randomUUID()}/>:<p className="text-sm">{c.limit}</p>}
   <div className="min-w-0 rounded-xl bg-[var(--surface-subtle)] p-4">
    <div className="grid grid-cols-2 gap-3"><div><p className="text-xs text-[var(--text-secondary)]">{c.meters}</p><p className="break-words text-xl font-semibold">{fmt.format(totals.totalMeters)} m</p></div><div><p className="text-xs text-[var(--text-secondary)]">{c.kg}</p><p className="break-words text-xl font-semibold">{fmt.format(totals.totalTonnes*1000)} kg</p></div></div>
    {rows.length?<ul className="mt-4 divide-y divide-[var(--border-strong)]">{rows.map(row=>{const line=personalTubeLine(row.id,row.tube,locale);if(!line)return null;return <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-3"><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{line.description}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{row.tube.pieces} × {fmt.format(row.tube.length_m)} m · {fmt.format((line.tonnes??0)*1000)} kg{line.standard?" · "+line.standard:""}</p></div><form action={removePersonalTube}><input type="hidden" name="locale" value={locale}/><input type="hidden" name="project" value={id}/><input type="hidden" name="material" value={row.id}/><button type="submit" aria-label={c.remove+" "+line.description} className="min-h-11 rounded-lg border border-[var(--border-strong)] px-3 text-sm font-semibold">{c.remove}</button></form></li>})}</ul>:<p className="mt-5 text-sm text-[var(--text-secondary)]">{c.empty}</p>}
   </div>
  </div>}
 </section>;
}
