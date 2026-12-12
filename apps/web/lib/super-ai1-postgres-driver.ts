import "server-only";
import postgres from "postgres";
import {checkServerIdentity} from "node:tls";
import {PLANNER_SQL,type CommittedPlannerQuery} from "./super-ai1-committed-planner-ledger";

export const STAGING_REF="lwrrrphakpbjhbzljqhn";
export const RUNTIME_ROLE="sss_super_ai1_runtime";
type Env=Readonly<Record<string,string|undefined>>;
type Config={host:string;username:string;password:string;ca:string};
const operations=new Map<string,number>([[PLANNER_SQL.reserve,6],[PLANNER_SQL.claim,4],[PLANNER_SQL.record,9],[PLANNER_SQL.consume,5]]);

/** No default connection string, production target, shared owner role or
 * environment fallback. Explicit staging-only TLS host, credentials and CA.
 * Session pooler on port 5432, not transaction pooler or a generic URL. */
export function plannerDatabaseConfig(env:Env):Config|null{
 if(env.VERCEL_ENV!=="preview"||env.SUPER_AI1_GENERATIVE_PILOT!=="1"||
   env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"")!=="https://"+STAGING_REF+".supabase.co")return null;
 const host=env.SUPER_AI1_GENERATIVE_DB_HOST??"";
 const direct=host==="db."+STAGING_REF+".supabase.co";
 const pooler=/^aws-[0-9]+-eu-west-3\.pooler\.supabase\.com$/.test(host);
 const password=env.SUPER_AI1_GENERATIVE_DB_PASSWORD??"";
 const ca=env.SUPER_AI1_GENERATIVE_DB_CA_PEM??"";
 if((!direct&&!pooler)||password.length<32||password.length>512||/[\x00-\x1f\x7f]/.test(password)||
   ca.length<100||ca.length>20000||!ca.startsWith("-----BEGIN CERTIFICATE-----")||!ca.includes("-----END CERTIFICATE-----"))return null;
 return {host,username:direct?RUNTIME_ROLE:RUNTIME_ROLE+"."+STAGING_REF,password,ca};
}
export function assertPlannerStatement(statement:string,params:readonly (string|number|boolean|null)[]){
 if(operations.get(statement)!==params.length||params.some(v=>v!==null&&
  !(typeof v==="string"&&v.length<=256||typeof v==="number"&&Number.isSafeInteger(v)||typeof v==="boolean")))
  throw Error("planner_statement_denied");
}

type Client=ReturnType<typeof postgres>;
/** Internal factory used by hosted composition and isolated PG acceptance.
 * A committed result is returned only after BEGIN callback AND COMMIT.
 * An uncertain connection error is never retried. */
export function committedPlannerPostgresQuery(connect:()=>Client):CommittedPlannerQuery{
 return async(statement,params)=>{
  assertPlannerStatement(statement,params);
  let db:Client|undefined;
  try{
   db=connect();
   return await db.begin("isolation level read committed",async tx=>{
    await tx.unsafe("set local search_path = ''");
    await tx.unsafe("set local lock_timeout = '1500ms'");
    await tx.unsafe("set local statement_timeout = '2500ms'");
    const identity=await tx.unsafe("select sss_super_ai1_pilot.runtime_context() as value");
    const v=identity[0]?.value;
    if(identity.length!==1||!v||v.target!==STAGING_REF||v.actor!==RUNTIME_ROLE||v.safe!==true)
      throw Error("planner_runtime_denied");
    // All four statements are exact immutable strings from PLANNER_SQL;
    // user/model data is supplied only as bound PostgreSQL parameters.
    return Array.from(await tx.unsafe(statement,[...params]));
   });
  }catch{throw Error("planner_database_unavailable");}
  finally{if(db)await db.end({timeout:1}).catch(()=>{});}
 };
}
export function createStagingPlannerQuery(env:Env=process.env):CommittedPlannerQuery|null{
 const c=plannerDatabaseConfig(env);
 if(!c)return null;
 return committedPlannerPostgresQuery(()=>postgres({
  host:c.host,port:5432,database:"postgres",username:c.username,password:c.password,
  ssl:{ca:c.ca,servername:c.host,rejectUnauthorized:true,checkServerIdentity},
  max:1,prepare:false,fetch_types:false,connect_timeout:3,idle_timeout:2,max_lifetime:30,
  onnotice:()=>{},connection:{application_name:"sss-super-ai1-pilot"}
 }));
}
