// Protected operator CLI only. Never invoke from Next.js or a cron job.
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import ts from "typescript";
const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const modules=new Map();
const allowed=new Set(["net-eu-engine1-reasoning-pilot","net-eu-engine1-specialists","net-eu-engine1-monitor","net-eu-engine1-operations","net-eu-engine1-intelligence","net-eu-engine1-ai-budget","net-eu-engine1-reasoning","net-eu-engine1-reasoning-ledger","net-eu-engine1-reasoning-gateway"]);
function load(name){
 if(!allowed.has(name))throw Error("MODULE_NOT_ALLOWED");
 if(modules.has(name))return modules.get(name);
 const src=fs.readFileSync(path.join(root,"lib",name+".ts"),"utf8");
 const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const mod={exports:{}};
 const resolve=id=>id.startsWith("./net-eu-engine1-")?load(path.basename(id)):id==="node:crypto"?require(id):(()=>{throw Error("MODULE_NOT_ALLOWED");})();
 new Function("require","module","exports",js)(resolve,mod,mod.exports);modules.set(name,mod.exports);return mod.exports;
}
const {PILOT_SQL,planPilot,executePilot}=load("net-eu-engine1-reasoning-pilot");
const allowedSql=new Map([
 [PILOT_SQL.status,[]],[PILOT_SQL.authorize,["uuid","uuid","bigint","text","text","text","timestamptz","timestamptz"]],
 [PILOT_SQL.pause,["bigint"]],[PILOT_SQL.receipt,["uuid"]],
 ["SELECT private.net_eu_engine1_ai_reserve($1::uuid,$2::text,$3::text,$4::timestamptz,$5::text) AS value",["uuid","text","text","timestamptz","text"]],
 ["SELECT private.net_eu_engine1_ai_claim($1::uuid,$2::text,$3::text) AS value",["uuid","text","text"]],
 ["SELECT private.net_eu_engine1_ai_record($1::uuid,$2::text,$3::uuid,$4::text,$5::text,$6::bigint,$7::bigint,$8::boolean) AS value",["uuid","text","uuid","text","text","bigint","bigint","boolean"]]
]);
export function prepareSql(statement,params){
 const types=allowedSql.get(statement);
 if(!types||types.length!==params.length)throw Error("SQL_NOT_ALLOWED");
 const read=statement===PILOT_SQL.status||statement===PILOT_SQL.receipt;
 const wrap="SELECT to_jsonb(q.value)::text FROM ("+statement+") q";
 const arg=(v,t)=>{
  if(v===null)return "NULL::"+t;
  if(!["string","number","boolean"].includes(typeof v)||typeof v==="number"&&!Number.isSafeInteger(v)||String(v).length>4096)throw Error("SQL_PARAMETER");
  // Only encoded ASCII hex is interpolated into the fixed EXECUTE command.
  // PostgreSQL PREPARE supplies parameter types; values cannot alter SQL.
  return "convert_from(decode('"+Buffer.from(String(v),"utf8").toString("hex")+"','hex'),'UTF8')::"+t;
 };
 const stmt=types.length?"PREPARE g2b_pilot("+types.join(",")+") AS "+wrap+";\nEXECUTE g2b_pilot("+params.map((v,i)=>arg(v,types[i])).join(",")+");\n":wrap+";\n";
 return (read?"BEGIN READ ONLY;\n":"BEGIN ISOLATION LEVEL READ COMMITTED;\n")+"SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='10s'; SET LOCAL search_path='';\n"+stmt+"COMMIT;\n";
}
const PG_ENV=["PATH","HOME","LANG","LC_ALL","PGHOST","PGPORT","PGDATABASE","PGUSER","PGPASSWORD","PGSSLMODE","PGSSLROOTCERT","PGCONNECT_TIMEOUT","PGAPPNAME"];
export function privateQuery(statement,parameters){
 const sql=prepareSql(statement,parameters);
 const env=Object.fromEntries(PG_ENV.filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
 const p=spawnSync("psql",["-X","-qAt","-w","-v","ON_ERROR_STOP=1"],{input:sql,env,encoding:"utf8",timeout:18000,maxBuffer:262144});
 if(p.error||p.status!==0)throw Error("PRIVATE_LEDGER_QUERY_FAILED");
 // Result is accepted only after psql exits successfully following COMMIT.
 const out=p.stdout.trim(),v=out?JSON.parse(out):null;
 return Promise.resolve({rows:[{value:v}]});
}
async function main(){
 const [mode,...args]=process.argv.slice(2);
 if(process.env.G2B2_PROTECTED_LAUNCH!=="1"||!["plan","run"].includes(mode)||args.length!==(mode==="run"?2:1))throw Error("PROTECTED_LAUNCH_REQUIRED");
 const [file,manifest]=args;
 const st=fs.lstatSync(file);
 if(!st.isFile()||st.size>8192||st.size===0)throw Error("ATTESTATION_FILE");
 const options={query:privateQuery,attestation:JSON.parse(fs.readFileSync(file,"utf8")),gatewayKey:process.env.G2_PILOT_GATEWAY_KEY??"",
  publishableKey:process.env.G2_PILOT_STAGING_PUBLISHABLE_KEY??"",accessToken:process.env.G2_PILOT_OWNER_ACCESS_TOKEN??"",toolingSha:process.env.G2B2_TOOLING_SHA??""};
 if(mode==="plan"){
  const p=await planPilot(options);
  console.log(JSON.stringify({contract:"net-eu-g2b2-pilot-plan-v1",manifest:p.manifest,target:"staging",visibleFindings:p.owner.prepared.packet.entries.length,omitted:p.owner.prepared.packet.omitted,model:"openai/gpt-5.4-mini",maxRequests:1,paidCalls:0}));
 }else console.log(JSON.stringify(await executePilot(options,manifest)));
}
if(process.env.G2B2_PROTECTED_LAUNCH==="1")main().catch(e=>{
 // Do not log errors containing SQL, credentials, URLs, source JSON or provider data.
 const code=typeof e?.message==="string"&&/^[A-Z_]{3,80}$/.test(e.message)?e.message:"PILOT_FAILED_CLOSED";
 console.log(JSON.stringify({contract:"net-eu-g2b2-pilot-error-v1",code,requiresMaintenance:true}));process.exitCode=1;
});
