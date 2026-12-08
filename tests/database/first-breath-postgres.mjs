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
const ca=readFileSync("/tmp/bridge-ca.crt","utf8");
const options={host:"127.0.0.1",port:5432,database:"bridge_identity",user:"root_identity_runtime_login",password:"fixture only",ssl:{rejectUnauthorized:true,ca,servername:"127.0.0.1",minVersion:"TLSv1.2"},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:10000,lock_timeout:5000,query_timeout:15000,idle_in_transaction_session_timeout:15000};
const provider=providerFixture(),origin="https://preview.example.invalid";
const construct=()=>{
 const pool=createDriverPool(options),pinned=new PinnedGatewayPool(pool);
 const sdk=createSdkVerification(provider.fetcher)(devAuthOrigin,fixtureKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:"pkce"}});
 const verifier=new SupabaseIdentityVerifier(devIssuer,sdk);
 const vault=new PostgresSessionVault(pinned,loadVaultCipher("fixture",JSON.stringify({fixture:Buffer.alloc(32,5).toString("base64url")})),Date.now,3600000);
 const sessions=new ServerSessionCoordinator(vault,new SupabaseTokenClient(fixtureKey,provider.fetcher),verifier,Date.now);
 const identity=new ServerIdentityBoundary(devIssuer,verifier,new PersistentIdentityAuthority(new GatewayPostgresIdentityBackend(pinned)),()=>new Date().toISOString());
 return {handle:createAuthHandlers(origin,sessions,identity,new SupabaseAuthActions(fixtureKey,provider.fetcher,origin)),identity,pool};
};
let app=construct();
const req=(path,method="GET",cookie="",body,site=origin)=>new Request(origin+path,{method,headers:{...(cookie?{cookie}:{}),...(method==="POST"?{origin:site,"sec-fetch-site":"same-origin","content-type":"application/json"}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
const cookies=r=>r.headers.getSetCookie().map(c=>c.split(";")[0]).filter(c=>!c.endsWith("=")).join("; ");
try{
 assert.equal((await app.handle(req("/auth/session"))).status,401);
 assert.equal((await app.handle(req("/auth/begin","POST","",{email},"https://evil.invalid"))).status,403);
 assert.equal((await app.handle(req("/auth/begin","POST","",{email,role:"management"}))).status,400);
 const t=performance.now(),begin=await app.handle(req("/auth/begin","POST","",{email}));assert.equal(begin.status,202);const flow=cookies(begin);assert.ok(flow.startsWith("__Host-rooted-pkce="));
 const cb=new URL(provider.callback());cb.searchParams.set("code","fixture-code");
 assert.equal((await app.handle(req(cb.pathname+cb.search+"&state=duplicate","GET",flow))).status,403);
 const login=await app.handle(req(cb.pathname+cb.search,"GET",flow));assert.equal(login.status,303);assert.equal(login.headers.get("location"),"/auth/landing");const session=cookies(login);assert.ok(session.startsWith("__Host-rooted-session="));
 assert.equal((await app.handle(req(cb.pathname+cb.search,"GET",flow))).status,403);assert.equal(provider.counts().exchanges,1);
 const auth=await app.handle(req("/auth/session","GET",session));assert.equal(auth.status,200);assert.deepEqual(await auth.json(),{ok:true,role:"management"});assert.equal(auth.headers.get("cache-control"),"private, no-store");
 console.log("FIRST_BREATH_LOGIN_MS",performance.now()-t);
 await app.pool.end();app=construct();
 const restored=await app.handle(req("/auth/session","GET",session));assert.equal(restored.status,200);assert.deepEqual(await restored.json(),{ok:true,role:"management"});
 assert.equal((await app.handle(req("/auth/logout","POST",session,{},"https://evil.invalid"))).status,403);
 provider.failLogout();const out=await app.handle(req("/auth/logout","POST",session,{}));assert.equal(out.status,200);assert.deepEqual(await out.json(),{ok:true,providerConfirmed:false});assert.equal(provider.counts().logouts,1);
 assert.equal((await app.handle(req("/auth/session","GET",session))).status,401);
 // Even direct replay of the formerly valid JWT is rejected by the durable ledger.
 assert.equal((await app.identity.execute(provider.access,{kind:"session"})).ok,false);
 console.log("FIRST_BREATH_DATABASE_OK",JSON.stringify({migrations:9,persistentRestore:true,replayDenied:true,providerFailureLocalRevoke:true}));
}finally{await app.pool.end();}
