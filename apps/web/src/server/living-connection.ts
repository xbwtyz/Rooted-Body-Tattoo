// D-088 inactive DEV-only adapter. No driver import, network call or env read
// on module load. Only an approved server composition may construct a pool.
import type {IdentitySqlConnection,IdentitySqlPool} from "./postgres-identity.ts";
import {GatewayPostgresIdentityBackend} from "./postgres-identity.ts";
import {PersistentIdentityAuthority} from "./persistent-identity.ts";
import {ServerIdentityBoundary} from "./identity-boundary.ts";
import {SupabaseIdentityVerifier} from "./supabase-identity-verifier.ts";
import type {SupabaseVerificationClient} from "./supabase-identity-verifier.ts";
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
export const devProject="dotiwyybrvdvwdkmwylu";
export const devAuthOrigin="https://"+devProject+".supabase.co";
export const devIssuer=devAuthOrigin+"/auth/v1";
// Owner confirmed the exact DEV dashboard Session pooler hostname (D-100).
export const devSessionPoolerHost="aws-0-us-east-2.pooler.supabase.com";
const role="root_identity_runtime_guarded",login="root_identity_runtime_login";
export type DevPoolOptions=Readonly<{host:string;port:number;database:string;user:string;password:string;ssl:Readonly<{rejectUnauthorized:true;ca:string;servername:string;minVersion:"TLSv1.2"}>;max:number;connectionTimeoutMillis:number;idleTimeoutMillis:number;statement_timeout:number;lock_timeout:number;query_timeout:number;idle_in_transaction_session_timeout:number}>;
type Config=Readonly<{pool:DevPoolOptions;publishableKey:string;siteOrigin:string;sessionAffinity:boolean}>;
const obj=(x:unknown):x is Record<string,unknown>=>typeof x==="object"&&x!==null&&!Array.isArray(x);
const str=(x:unknown):x is string=>typeof x==="string"&&x.length>0;
export function devConnectionConfig(env:Readonly<Record<string,string|undefined>>,approvedSiteOrigin:string):Config{
 // Vercel production, ambient DATABASE_URL, PG overrides and arbitrary host
 // strings are never used. Actual environment setup requires separate approval.
 if(env.ROOTED_AUTH_MODE!=="dev-approved"||env.VERCEL_ENV==="production"||
 env.ROOTED_PROJECT_REF!==devProject||env.ROOTED_AUTH_URL!==devAuthOrigin||
 env.ROOTED_DB_NAME!=="postgres"||env.ROOTED_DB_PORT!=="5432")throw Error("IDENTITY_ENVIRONMENT_DENIED");
 // Session mode is explicitly selected and separately origin/host-approved.
 // The dashboard supplies the exact shared pooler host; no inferred shard,
 // arbitrary hostname, transaction port, privileged login or fallback.
 const mode=env.ROOTED_DB_MODE??"direct";
 const sessionAffinity=mode==="session-pooler";
 const host=env.ROOTED_DB_HOST;
 const user=env.ROOTED_DB_USER;
 if(sessionAffinity){
  if(host!==devSessionPoolerHost||host!==env.ROOTED_DB_APPROVED_POOLER_HOST||user!==login+"."+devProject)throw Error("IDENTITY_ENVIRONMENT_DENIED");
 }else if(mode!=="direct"||host!=="db."+devProject+".supabase.co"||user!==login||env.ROOTED_DB_APPROVED_POOLER_HOST!==undefined)throw Error("IDENTITY_ENVIRONMENT_DENIED");
 const origin=new URL(approvedSiteOrigin);
 if(origin.protocol!=="https:"||origin.origin!==approvedSiteOrigin||origin.username||origin.password||env.ROOTED_SITE_ORIGIN!==approvedSiteOrigin||origin.hostname==="rootedbodytattoo.com"||origin.hostname.endsWith(".rootedbodytattoo.com"))throw Error("IDENTITY_SITE_DENIED");
 const pass=env.ROOTED_DB_PASSWORD,ca=env.ROOTED_DB_CA,key=env.ROOTED_AUTH_PUBLISHABLE;
 if(!str(pass)||!str(ca)||!ca.startsWith("-----BEGIN CERTIFICATE-----")||!ca.includes("-----END CERTIFICATE-----")||!str(key)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))throw Error("IDENTITY_CREDENTIAL_CONFIGURATION");
 return Object.freeze({pool:Object.freeze({host,port:5432,database:"postgres",user,password:pass,ssl:Object.freeze({rejectUnauthorized:true as const,ca,servername:host,minVersion:"TLSv1.2" as const}),max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:10000,lock_timeout:5000,query_timeout:15000,idle_in_transaction_session_timeout:15000}),publishableKey:key,siteOrigin:origin.origin,sessionAffinity});
}
export interface PgConnectionPort{
 query(text:string,values?:unknown[]):Promise<{rows:readonly Record<string,unknown>[]}>;
 release(destroy?:boolean):void;
}
export interface PgPoolPort{connect():Promise<PgConnectionPort>;}
export type PgPoolFactory=(options:DevPoolOptions)=>PgPoolPort;
export type VerificationFactory=(url:string,key:string,options:Readonly<{auth:Readonly<{persistSession:false;autoRefreshToken:false;detectSessionInUrl:false;flowType:"pkce"}>}>)=>SupabaseVerificationClient;
export class PinnedGatewayPool implements IdentitySqlPool{
 private readonly pool:PgPoolPort;
 private readonly sessionAffinity:boolean;
 constructor(pool:PgPoolPort,sessionAffinity=false){this.pool=pool;this.sessionAffinity=sessionAffinity;}
 async connect():Promise<IdentitySqlConnection>{
  const c=await this.pool.connect();
  let released=false,failed=false,state:"ready"|"transaction"|"finished"="ready";
  const affinity=this.sessionAffinity;
  let backendPid:number|undefined;
  const identity=async(expected:string)=>{
   const r=await c.query("SELECT current_user AS active_role,session_user AS login_role"+(affinity?",pg_backend_pid() AS backend_pid":""));
   if(r.rows.length!==1||r.rows[0].active_role!==expected||r.rows[0].login_role!==login)throw Error("IDENTITY_POOL_ROLE");
   if(affinity){
    const pid=r.rows[0].backend_pid;
    if(typeof pid!=="number"||!Number.isSafeInteger(pid)||pid<=0||(backendPid!==undefined&&backendPid!==pid))throw Error("IDENTITY_POOL_AFFINITY");
    backendPid=pid;
   }
  };
  try{
   await identity(login);await c.query("SET ROLE "+role);await identity(role);
  }catch{c.release(true);throw Error("IDENTITY_POOL_ROLE");}
  return {
   async query(sql,parameters=[]){
    if(released||failed)throw Error("IDENTITY_POOL_UNAVAILABLE");
    const command=sql.trim();
    if((command==="BEGIN"&&state!=="ready")||(command!=="BEGIN"&&state!=="transaction")){failed=true;throw Error("IDENTITY_POOL_TRANSACTION");}
    try{
     // Session-pooler mode rejects backend changes, including after BEGIN,
     // before any authoritative work can run in an unverified transaction.
     if(affinity)await identity(role);
     const r=await c.query(sql,[...parameters]);
     if(affinity)await identity(role);
     if(command==="BEGIN")state="transaction";
     else if(command==="COMMIT"||command==="ROLLBACK")state="finished";
     // Only the existing server-owned SQL adapter supplies commands; never
     // expose this port as a user-driven query endpoint.
     if(!Array.isArray(r.rows)||r.rows.some(x=>!obj(x)||Object.keys(x).length!==1||!Object.hasOwn(x,"value")))throw Error("IDENTITY_POOL_RESULT");
     return r.rows.map(x=>x.value);
    }catch{failed=true;throw Error("IDENTITY_POOL_QUERY");}
   },
   async release(discard){
    if(released)return;released=true;
    // Any failed or unfinished transaction destroys the physical connection.
    // A clean committed/rolled back connection is reset before reuse.
    let destroy=discard||failed||state!=="finished";
    if(!destroy){try{await c.query("DISCARD ALL");await identity(login);}catch{destroy=true;}}
    c.release(destroy);
   }
  };
 }
}
// Composition candidate: trusted factories only, no implicit fallback.
// Per-request verification factory is stateless; no shared browser session.
export function composeDevIdentity(config:Config,poolFactory:PgPoolFactory,verificationFactory:VerificationFactory,clock:()=>string):ServerIdentityBoundary{
 const pool=new PinnedGatewayPool(poolFactory(config.pool),config.sessionAffinity);
 const auth=verificationFactory(devAuthOrigin,config.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:"pkce"}});
 return new ServerIdentityBoundary(devIssuer,new SupabaseIdentityVerifier(devIssuer,auth),new PersistentIdentityAuthority(new GatewayPostgresIdentityBackend(pool)),clock);
}
