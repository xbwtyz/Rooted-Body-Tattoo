// D-091 inactive concrete driver composition. Explicit server call only.
import {createRequire} from "node:module";
import {X509Certificate} from "node:crypto";
import {devConnectionConfig,devAuthOrigin,devIssuer,PinnedGatewayPool} from "./living-connection.ts";
import type {DevPoolOptions,PgConnectionPort,PgPoolPort,VerificationFactory} from "./living-connection.ts";
import {SupabaseIdentityVerifier} from "./supabase-identity-verifier.ts";
import {GatewayPostgresIdentityBackend} from "./postgres-identity.ts";
import {PersistentIdentityAuthority} from "./persistent-identity.ts";
import {ServerIdentityBoundary} from "./identity-boundary.ts";
import {PostgresSessionVault,VaultCipher} from "./secret-garden.ts";
import {ServerSessionCoordinator,SupabaseTokenClient} from "./living-session.ts";
import {createAuthHandlers,SupabaseAuthActions} from "./first-breath.ts";
import {createLoginAdmission} from "./login-admission.ts";
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
const require=createRequire(import.meta.url);
type ManagedPool=PgPoolPort&{end():Promise<void>;on(event:"error",listener:()=>void):unknown};
type RawClient=PgConnectionPort&{on(event:"error",listener:()=>void):unknown;removeListener(event:"error",listener:()=>void):unknown};
// Replace, rather than intersect, the public connect signature so TypeScript
// retains the checked-out client event methods at the driver boundary.
type RawPool=Omit<ManagedPool,"connect">&{connect():Promise<RawClient>};
export function createDriverPool(options:DevPoolOptions):ManagedPool{
 if(options.ssl.rejectUnauthorized!==true||options.ssl.servername!==options.host||options.ssl.minVersion!=="TLSv1.2")throw Error("BRIDGE_TLS_REQUIRED");
 const certificates=options.ssl.ca.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
 if(!certificates?.length)throw Error("BRIDGE_CA_REQUIRED");
 for(const certificate of certificates)new X509Certificate(certificate);
 const pg=require("pg") as {Pool:new (options:DevPoolOptions)=>RawPool};
 const pool=new pg.Pool(options);
 // Never log driver errors containing connection data. Failed idle clients
 // are removed by pg; active query failures are destroyed by pinned adapter.
 pool.on("error",()=>{});
 return {
  async connect(){
   const raw=await pool.connect();
   let failed=false,released=false;
   // pg's pool handles idle-client errors, but checked-out clients need
   // their own listener. Never log or forward raw driver error details.
   const markFailed=()=>{failed=true;};
   raw.on("error",markFailed);
   return {
    async query(text,values){
     if(failed||released)throw Error("BRIDGE_CONNECTION_UNAVAILABLE");
     try{return await raw.query(text,values);}catch{failed=true;throw Error("BRIDGE_QUERY_FAILED");}
    },
    release(destroy){
     if(released)return;
     released=true;
     try{raw.release(Boolean(destroy)||failed);}finally{raw.removeListener("error",markFailed);}
    }
   };
  },
  end:()=>pool.end(),
  on:(event,listener)=>pool.on(event,listener)
 };
}
export function createSdkVerification(fetcher:typeof fetch):VerificationFactory{
 return (url,key,options)=>{
  const {createClient}=require("@supabase/supabase-js") as {createClient(url:string,key:string,options:unknown):{auth:ReturnType<VerificationFactory>}};
  const client=createClient(url,key,{...options,global:{fetch:(input:RequestInfo|URL,init?:RequestInit)=>{
   const target=new URL(input instanceof Request?input.url:String(input));
   if(target.origin!==devAuthOrigin||!target.pathname.startsWith("/auth/v1/"))throw Error("BRIDGE_AUTH_ENDPOINT");
   return fetcher(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
  }}});
  return {getClaims:token=>client.auth.getClaims(token),getUser:token=>client.auth.getUser(token)};
 };
}
export function loadVaultCipher(active:string,serialized:string):VaultCipher{
 let parsed:unknown;try{parsed=JSON.parse(serialized);}catch{throw Error("BRIDGE_KEYRING");}
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw Error("BRIDGE_KEYRING");
 const keys=new Map<string,Uint8Array>();
 for(const [id,encoded] of Object.entries(parsed)){
  if(typeof encoded!=="string"||! /^[A-Za-z0-9_-]{43}$/.test(encoded))throw Error("BRIDGE_KEYRING");
  const bytes=Buffer.from(encoded,"base64url");if(bytes.length!==32||bytes.toString("base64url")!==encoded)throw Error("BRIDGE_KEYRING");keys.set(id,bytes);
 }
 return new VaultCipher(active,keys);
}
// No environment read, routes, secret provisioning or invocation on import.
// Actual session lifetime must be ratified before this can be activated.
export function buildLivingBridge(env:Readonly<Record<string,string|undefined>>,siteOrigin:string,retentionMs:number,clock:()=>number,fetcher:typeof fetch,requireAdmission=false){
 const config=devConnectionConfig(env,siteOrigin);
 const cipher=loadVaultCipher(env.ROOTED_VAULT_ACTIVE_KEY??"",env.ROOTED_VAULT_KEYS??"");
 if(!Number.isSafeInteger(retentionMs)||retentionMs<=0)throw Error("BRIDGE_RETENTION");
 const client=createSdkVerification(fetcher)(devAuthOrigin,config.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:"pkce"}});
 const verifier=new SupabaseIdentityVerifier(devIssuer,client);
 const pool=createDriverPool(config.pool),pinned=new PinnedGatewayPool(pool,config.sessionAffinity);
 const vault=new PostgresSessionVault(pinned,cipher,clock,retentionMs);
 const sessions=new ServerSessionCoordinator(vault,new SupabaseTokenClient(config.publishableKey,fetcher),verifier,clock);
 const identity=new ServerIdentityBoundary(devIssuer,verifier,new PersistentIdentityAuthority(new GatewayPostgresIdentityBackend(pinned)),()=>new Date(clock()).toISOString());
 const admit=requireAdmission?createLoginAdmission(pinned,env.ROOTED_LOGIN_GUARD_KEY??""):undefined;
 const handle=createAuthHandlers(config.siteOrigin,sessions,identity,new SupabaseAuthActions(config.publishableKey,fetcher,config.siteOrigin),admit);
 return {sessions,identity,vault,handle,close:()=>pool.end()};
}
