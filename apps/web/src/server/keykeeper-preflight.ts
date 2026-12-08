// D-099 server-only, explicit read-only preflight; no route or invocation on import.
import {X509Certificate} from "node:crypto";
import {devConnectionConfig,PinnedGatewayPool} from "./living-connection.ts";
import type {PgPoolPort,DevPoolOptions} from "./living-connection.ts";
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
type Env=Readonly<Record<string,string|undefined>>;
const fail=()=>{throw Error("KEYKEEPER_CONFIGURATION_DENIED");};
export function inspectKeykeeper(env:Env,clock:()=>number=Date.now){
 // Preflight is a distinct, explicitly authorized mode. No active auth.
 if(env.VERCEL_ENV!=="preview"||env.ROOTED_AUTH_ACTIVATION!==undefined||env.ROOTED_PREFLIGHT_MODE!=="approved-dev-probe"||env.ROOTED_DB_MODE!=="session-pooler")return fail();
 const origin=env.ROOTED_AUTH_APPROVED_ORIGIN;
 if(!origin)return fail();
 const u=new URL(origin);if(u.origin!==origin||u.protocol!=="https:"||!u.hostname.endsWith(".vercel.app"))return fail();
 const config=devConnectionConfig(env,origin);
 // CA must be an actual PEM bundle, without private keys or trailing material.
 const pem=config.pool.ssl.ca,certs=pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
 if(!certs?.length||pem.replace(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g,"").trim())return fail();
 const now=clock();if(!Number.isFinite(now))return fail();
 for(const c of certs){const cert=new X509Certificate(c);if(!cert.ca||now<Date.parse(cert.validFrom)||now>=Date.parse(cert.validTo))return fail();}
 const key=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{43}$/.test(v)&&Buffer.from(v,"base64url").length===32&&Buffer.from(v,"base64url").toString("base64url")===v;
 const active=env.ROOTED_VAULT_ACTIVE_KEY,guard=env.ROOTED_LOGIN_GUARD_KEY;
 if(!active||! /^[A-Za-z0-9_-]{1,32}$/.test(active)||!key(guard))return fail();
 let parsed:unknown;try{parsed=JSON.parse(env.ROOTED_VAULT_KEYS??"");}catch{return fail();}
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return fail();
 const entries=Object.entries(parsed);
 if(!entries.length||!Object.hasOwn(parsed,active)||entries.some(([id,v])=>! /^[A-Za-z0-9_-]{1,32}$/.test(id)||!key(v)||v===guard)||new Set(entries.map(([,v])=>v)).size!==entries.length)return fail();
 const retention=Number(env.ROOTED_VAULT_RETENTION_MS);
 if(!Number.isSafeInteger(retention)||retention<=0)return fail();
 // Return only the typed internal driver config, never serialize or log this.
 return config;
}
type Managed=PgPoolPort&{end():Promise<void>};
export async function keykeeperProbe(env:Env,factory:(o:DevPoolOptions)=>Managed,clock:()=>number=Date.now):Promise<Readonly<{ok:boolean;stage:"configuration"|"connection"|"complete"}>>{
 let stage:"configuration"|"connection"="configuration";let raw:Managed|undefined;let ok=false;
 try{
  const cfg=inspectKeykeeper(env,clock);stage="connection";raw=factory(cfg.pool);
  // The adapter intentionally destroys connections on reset failure. Observe
  // that disposition so a successful query alone cannot pass the witness.
  const managed=raw;
  let released=false,destroyed=false;
  const observed:PgPoolPort={async connect(){
   const client=await managed.connect();
   return {
    query:(sql,values)=>client.query(sql,values),
    release(destroy){released=true;destroyed=Boolean(destroy);client.release(destroy);}
   };
  }};
  const pool=new PinnedGatewayPool(observed,cfg.sessionAffinity);
  const c=await pool.connect();let clean=false;
  try{
   await c.query("BEGIN");await c.query("SET TRANSACTION READ ONLY");
   const rows=await c.query("SELECT jsonb_build_object('readOnly',current_setting('transaction_read_only')='on','value',$1::text) AS value",["rooted-dev-preflight"]);
   const v=rows[0];
   if(rows.length!==1||!v||typeof v!=="object"||!("readOnly" in v)||v.readOnly!==true||!("value" in v)||v.value!=="rooted-dev-preflight")throw Error("KEYKEEPER_PROBE_DENIED");
   await c.query("ROLLBACK");clean=true;
  }finally{await c.release(!clean);}
  if(!released||destroyed)throw Error("KEYKEEPER_RESET_DENIED");
  ok=true;
 }catch{/* only fixed stage identifiers leave this boundary */}
 finally{if(raw){try{await raw.end();}catch{ok=false;}}}
 return Object.freeze(ok?{ok:true,stage:"complete"}:{ok:false,stage});
}
