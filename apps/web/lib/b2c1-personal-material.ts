/** Steel-only geometry adapter: reuse both canonical numerical engines. */
import { estimatePublicTubeMass } from "@/lib/international-tube-mass";
import { calculateBuyerDistintaLine, calculateBuyerDistintaTotals } from "@/lib/buyer-distinta";
export const MATERIAL_LIMIT=100;
export type PersonalTube={shape:"round"|"square"|"rectangular";method:"geometric"|"en10219"|"en10210";side_a_mm:number;side_b_mm:number|null;thickness_mm:number;length_m:number;pieces:number};
export function personalUuid(v:unknown):string|null {
 return typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;
}
function decimal(v:unknown,max:number):number|null{
 if(typeof v!=="string"&&typeof v!=="number")return null;
 const s=String(v).trim();
 if(!/^[0-9]+(?:[.,][0-9]{1,3})?$/.test(s))return null;
 const n=Number(s.replace(",","."));
 return Number.isFinite(n)&&n>0&&n<=max?n:null;
}
export function normalizePersonalTube(value:unknown):PersonalTube|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).some(k=>!["shape","method","side_a_mm","side_b_mm","thickness_mm","length_m","pieces"].includes(k)))return null;
 const shape=v.shape,method=v.method;
 if(shape!=="round"&&shape!=="square"&&shape!=="rectangular")return null;
 if(method!=="geometric"&&method!=="en10219"&&method!=="en10210")return null;
 const a=decimal(v.side_a_mm,1000),b=shape==="rectangular"?decimal(v.side_b_mm,1000):null,t=decimal(v.thickness_mm,100),l=decimal(v.length_m,24),q=decimal(v.pieces,1000);
 if(a===null||t===null||l===null||q===null||!Number.isInteger(q)||(shape==="rectangular"&&b===null)||
 (shape!=="rectangular"&&v.side_b_mm!=null&&v.side_b_mm!=="")||a<=2*t||(b!==null&&b<=2*t))return null;
 if(shape!=="round"&&method!=="geometric"&&Math.min(a,b??a)<=6*t)return null;
 const tube:PersonalTube={shape,method,side_a_mm:a,side_b_mm:b,thickness_mm:t,length_m:l,pieces:q};
 return personalTubeMass(tube).ok?tube:null;
}
export function personalTubeMass(t:PersonalTube){
 return estimatePublicTubeMass({shape:t.shape,standard:t.method,outerDiameterMm:t.shape==="round"?t.side_a_mm:undefined,widthMm:t.shape!=="round"?t.side_a_mm:undefined,heightMm:t.side_b_mm??undefined,thicknessMm:t.thickness_mm,lengthM:t.length_m,bars:t.pieces,densityKgM3:7850});
}
export function personalTubeLine(id:string,t:PersonalTube,locale:"it"|"en"){
 const mass=personalTubeMass(t);if(!mass.ok)return null;
 const labels=locale==="it"?{round:"Tubo tondo",square:"Tubo quadro",rectangular:"Tubo rettangolare"}:{round:"Round tube",square:"Square tube",rectangular:"Rectangular tube"};
 const dim=t.shape==="round"?"Ø "+t.side_a_mm:t.side_a_mm+" × "+(t.side_b_mm??t.side_a_mm);
 return calculateBuyerDistintaLine({id,description:labels[t.shape]+" "+dim+" × "+t.thickness_mm+" mm",standard:t.method==="geometric"?"":t.method==="en10219"?"EN 10219":"EN 10210",grade:"",finish:"",quantityMode:"bars",quantity:String(t.pieces),barLengthM:String(t.length_m),weightKgM:String(mass.weightKgM),targetEurT:"",note:""});
}
export function personalTotals(rows:{id:string;tube:PersonalTube}[],locale:"it"|"en"){
 const lines=rows.map(({id,tube})=>personalTubeLine(id,tube,locale));
 if(lines.some(l=>!l||!l.complete))return null;
 return calculateBuyerDistintaTotals(lines.filter((l):l is NonNullable<typeof l>=>l!==null));
}
