// Full nine-migration real TLS database + actual SDK + encrypted vault + HTTP handlers.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {createDriverPool,createSdkVerification,loadVaultCipher} from "../../apps/web/src/server/living-bridge.ts";
import {PinnedGatewayPool,devAuthOrigin,devIssuer} from "../../apps/web/src/server/living-connection.ts";
import {SupabaseIdentityVerifier} from "../../apps/web/src/server/supabase-identity-verifier.ts";
import {GatewayPostgresIdentityBackend} from "../../apps/web/src/server/postgres-identity.ts";
import {PersistentIdentityAuthority} from "../../apps/web/src/server/persistent-identity.ts";
import {ServerIdentityBoundary} from "../../apps/web/src/server/identity-boundary.ts";
import {PostgresSessionVault} from "../../apps/web/src/server/secret-garden.ts";
import {ServerSessionCoordinator,SupabaseTokenClient} from "../../apps/web/src/server/living-session.ts";
import {createAuthHandlers,SupabaseAuthActions} from "../../apps/web/src/server/first-breath.ts";
import {providerFixture,fixtureKey,email} from "../fixtures/first-breath.mjs";
import {createLoginAdmission} from "../../apps/web/src/server/login-admission.ts";
import {createOpenGate} from "../../apps/web/src/server/open-gate.ts";
import {createInterface} from "node:readline";
const ca=readFileSync("/tmp/bridge-ca.crt","utf8");
const options={host:"127.0.0.1",port:5432,database:"bridge_identity",user:"root_identity_runtime_login",password:"fixture only",ssl:{rejectUnauthorized:true,ca,servername:"127.0.0.1",minVersion:"TLSv1.2"},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:10000,lock_timeout:5000,query_timeout:15000,idle_in_transaction_session_timeout:15000};
const origin=process.argv[2],id=process.argv[3];
assert.ok(/^https:\/\/127\.0\.0\.1:\d+$/.test(origin));assert.match(id,/^20000000-0000-4000-8000-00000000000[23]$/);
const provider=providerFixture(id);
const construct=()=>{
 const pool=createDriverPool(options),pinned=new PinnedGatewayPool(pool);
 const sdk=createSdkVerification(provider.fetcher)(devAuthOrigin,fixtureKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:"pkce"}});
 const verifier=new SupabaseIdentityVerifier(devIssuer,sdk);
 const vault=new PostgresSessionVault(pinned,loadVaultCipher("fixture",JSON.stringify({fixture:Buffer.alloc(32,5).toString("base64url")})),Date.now,3600000);
 const sessions=new ServerSessionCoordinator(vault,new SupabaseTokenClient(fixtureKey,provider.fetcher),verifier,Date.now);
 const identity=new ServerIdentityBoundary(devIssuer,verifier,new PersistentIdentityAuthority(new GatewayPostgresIdentityBackend(pinned)),()=>new Date().toISOString());
 const admit=createLoginAdmission(pinned,Buffer.alloc(32,9).toString("base64url"));
 return {handle:createOpenGate(origin,createAuthHandlers(origin,sessions,identity,new SupabaseAuthActions(fixtureKey,provider.fetcher,origin),admit)),identity,pool,admit};
};

const app=construct();
try{
 if(id.endsWith("2")){
  const other=construct();
  try{
   const results=await Promise.all(Array.from({length:6},(_,i)=>(i%2?app:other).admit("limit-fixture@example.invalid")));
   assert.equal(results.filter(Boolean).length,5);
   assert.equal(await app.admit("LIMIT-FIXTURE@example.invalid"),false);
   console.log("OPEN_GATE_RATE_LIMIT_OK");
  }finally{await other.pool.end();}
 }
 for await(const line of createInterface({input:process.stdin})){
  const m=JSON.parse(line);let result;
  try{
   if(m.kind==="callback")result={url:provider.callback()};
   else{
    const r=await app.handle(new Request(origin+m.path,{method:m.method,headers:m.headers,...(m.method==="GET"||m.method==="HEAD"?{}:{body:Buffer.from(m.body,"base64")})}));
    result={status:r.status,headers:[...r.headers].filter(([k])=>k!=="set-cookie"),cookies:r.headers.getSetCookie(),body:Buffer.from(await r.arrayBuffer()).toString("base64")};
   }
  }catch{result={error:true};}
  process.stdout.write("OG_RPC "+JSON.stringify({seq:m.seq,...result})+"\n");
 }
}finally{await app.pool.end();}
