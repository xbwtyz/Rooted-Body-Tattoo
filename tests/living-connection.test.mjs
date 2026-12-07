import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {devConnectionConfig,devAuthOrigin,devProject,devIssuer,PinnedGatewayPool} from "../apps/web/src/server/living-connection.ts";
import {SupabaseTokenClient,ServerSessionCoordinator,opaqueCookie,sessionCookie,flowCookie,allowMutation,privateResponseHeaders} from "../apps/web/src/server/living-session.ts";
const origin="https://preview.example.invalid";
const env={ROOTED_AUTH_MODE:"dev-approved",ROOTED_PROJECT_REF:devProject,ROOTED_AUTH_URL:devAuthOrigin,ROOTED_DB_HOST:"db."+devProject+".supabase.co",ROOTED_DB_PORT:"5432",ROOTED_DB_USER:"root_identity_runtime_login",ROOTED_DB_NAME:"postgres",ROOTED_SITE_ORIGIN:origin,ROOTED_DB_PASSWORD:"synthetic only",ROOTED_DB_CA:["-----BEGIN CERTIFICATE-----","fixture","-----END CERTIFICATE-----"].join("\n"),ROOTED_AUTH_PUBLISHABLE:"sb_"+"publishable_fixture"};
test("DEV connection is explicit, pinned and requires verified TLS",()=>{
 const c=devConnectionConfig(env,origin);assert.equal(c.pool.ssl.rejectUnauthorized,true);assert.equal(c.pool.ssl.servername,c.pool.host);assert.equal(c.pool.max,2);
 for(const patch of [{ROOTED_AUTH_MODE:"off"},{ROOTED_PROJECT_REF:"other"},{ROOTED_AUTH_URL:"https://other.invalid"},{ROOTED_DB_HOST:"localhost"},{ROOTED_DB_USER:"postgres"},{ROOTED_DB_PORT:"6543"},{VERCEL_ENV:"production"},{ROOTED_DB_CA:""},{ROOTED_AUTH_PUBLISHABLE:"sb_"+"secret_fixture"}])assert.throws(()=>devConnectionConfig({...env,...patch},origin));
 assert.throws(()=>devConnectionConfig({...env,ROOTED_SITE_ORIGIN:"https://rootedbodytattoo.com"},"https://rootedbodytattoo.com"));
});
function mock(options={}){
 let current=options.owner?"postgres":"root_identity_runtime_login";const calls=[],releases=[];
 const client={async query(sql,values){calls.push([sql,values]);if(sql.startsWith("SELECT current_user"))return {rows:[{active_role:current,login_role:options.owner?"postgres":"root_identity_runtime_login"}]};if(sql.startsWith("SET ROLE"))current="root_identity_runtime_guarded";if(sql==="DISCARD ALL"){if(options.resetFail)throw Error("fixture");current="root_identity_runtime_login";}if(sql==="SELECT failure")throw Error("fixture");if(sql==="SELECT data")return {rows:[{value:7}]};return {rows:[]};},release(destroy){releases.push(destroy);}};
 return {pool:new PinnedGatewayPool({async connect(){return client;}}),calls,releases};
}
test("pinned connection binds parameters, commits and resets",async()=>{
 const m=mock(),c=await m.pool.connect();await c.query("BEGIN");assert.deepEqual(await c.query("SELECT data",["not SQL"]),[7]);await c.query("COMMIT");await c.release(false);await c.release(false);
 assert.deepEqual(m.calls.find(x=>x[0]==="SELECT data")[1],["not SQL"]);assert.equal(m.calls.filter(x=>x[0]==="DISCARD ALL").length,1);assert.deepEqual(m.releases,[false]);
});
test("wrong database login is rejected and destroyed",async()=>{const m=mock({owner:true});await assert.rejects(m.pool.connect(),/IDENTITY_POOL_ROLE/);assert.deepEqual(m.releases,[true]);});
test("query failure, unfinished transaction, and reset failure destroy client",async()=>{
 let m=mock(),c=await m.pool.connect();await c.query("BEGIN");await assert.rejects(c.query("SELECT failure"));await c.release(false);assert.deepEqual(m.releases,[true]);
 m=mock();c=await m.pool.connect();await c.query("BEGIN");await c.release(false);assert.deepEqual(m.releases,[true]);
 m=mock({resetFail:true});c=await m.pool.connect();await c.query("BEGIN");await c.query("COMMIT");await c.release(false);assert.deepEqual(m.releases,[true]);
});
test("cookie flags, same-origin POST and no-store response policy",()=>{
 const h="a".repeat(43);for(const n of [sessionCookie,flowCookie]){assert.match(opaqueCookie(n,h),/; Path=\/; Secure; HttpOnly; SameSite=Lax$/);assert.match(opaqueCookie(n,null),/Max-Age=0$/);}
 assert.throws(()=>opaqueCookie(sessionCookie,"x; Domain=evil"));assert.equal(allowMutation("POST",origin,"same-origin",origin),true);
 for(const [method,o,site] of [["GET",origin,"same-origin"],["POST",null,"same-origin"],["POST","https://evil.invalid","same-origin"],["POST",origin,"same-site"]])assert.equal(allowMutation(method,o,site,origin),false);
 assert.equal(privateResponseHeaders["Cache-Control"],"private, no-store");
});
test("token endpoint pinned with no redirects, correct grant, no cache",async()=>{
 const calls=[];const c=new SupabaseTokenClient(env.ROOTED_AUTH_PUBLISHABLE,async(url,init)=>{calls.push([url,init]);return new Response(JSON.stringify({access_token:"fixture-access",refresh_token:"fixture-refresh"}));});
 assert.deepEqual(await c.exchange("code","v".repeat(43)),{access:"fixture-access",refresh:"fixture-refresh"});await c.refresh("fixture-refresh");
 assert.equal(calls[0][0],devAuthOrigin+"/auth/v1/token?grant_type=pkce");assert.deepEqual(JSON.parse(calls[0][1].body),{auth_code:"code",code_verifier:"v".repeat(43)});assert.equal(calls[0][1].redirect,"error");assert.equal(calls[0][1].cache,"no-store");
 assert.equal(calls[1][0],devAuthOrigin+"/auth/v1/token?grant_type=refresh_token");assert.equal(await c.exchange("code","bad"),null);
 const bad=new SupabaseTokenClient(env.ROOTED_AUTH_PUBLISHABLE,async()=>{throw Error("fixture");});assert.equal(await bad.refresh("fixture"),null);
});
function fixture(){
 const flows=new Map(),sessions=new Map();let queue=Promise.resolve(),now=Date.parse("2030-01-01T00:00:00Z"),exchanges=0,refreshes=0,wrong=false,fail=false;
 const subject="10000000-0000-4000-8000-000000000001",sessionId="20000000-0000-4000-8000-000000000001";
 const vault={async putFlow(id,f){assert.ok(!flows.has(id));flows.set(id,f);},async takeFlow(id){const f=flows.get(id);flows.delete(id);return f??null;},async putSession(id,s){assert.ok(!sessions.has(id));sessions.set(id,s);},useSession(id,work){const p=queue.then(async()=>{const r=await work(sessions.get(id)??null);if(r.next)sessions.set(id,r.next);else sessions.delete(id);return r.result;});queue=p.catch(()=>{});return p;}};
 const client={async exchange(){exchanges++;return {access:"first",refresh:"one"};},async refresh(){refreshes++;return fail?null:{access:"second",refresh:"two"};}};
 const verifier={async verify(access){return {issuer:devIssuer,audience:"authenticated",anonymous:false,subject:wrong?"10000000-0000-4000-8000-000000000002":subject,sessionId,email:"fixture@example.invalid",emailVerified:true,issuedAt:"2030-01-01T00:00:00.000Z",expiresAt:access==="first"?"2030-01-01T00:01:00.000Z":"2030-01-01T00:10:00.000Z"};}};
 return {service:new ServerSessionCoordinator(vault,client,verifier,()=>now),flows,sessions,tick:ms=>now+=ms,counts:()=>[exchanges,refreshes],wrong:()=>wrong=true,fail:()=>fail=true};
}
const cookieValue=s=>s.split(";")[0].split("=")[1];
async function open(f){const start=await f.service.begin();const completed=await f.service.complete(start.state,start.state,"code");assert.ok(completed);return cookieValue(completed.cookie);}
test("PKCE is S256, cookie bound, single use, opaque session",async()=>{
 const f=fixture(),s=await f.service.begin();assert.equal(s.challenge,createHash("sha256").update(f.flows.get(s.state).verifier).digest("base64url"));assert.equal(await f.service.complete("a".repeat(43),s.state,"code"),null);
 const result=await Promise.all([f.service.complete(s.state,s.state,"code"),f.service.complete(s.state,s.state,"code")]);assert.equal(result.filter(Boolean).length,1);assert.deepEqual(f.counts(),[1,0]);assert.ok(!JSON.stringify(result).includes("first"));assert.equal(await f.service.accessForServer(cookieValue(result.find(Boolean).cookie)),"first");
});
test("expired PKCE challenge never exchanges",async()=>{const f=fixture(),s=await f.service.begin();f.tick(600000);assert.equal(await f.service.complete(s.state,s.state,"code"),null);assert.deepEqual(f.counts(),[0,0]);});
test("refresh serialized and bound to original subject and session",async()=>{
 const f=fixture(),id=await open(f);f.tick(60000);assert.deepEqual(await Promise.all([f.service.accessForServer(id),f.service.accessForServer(id)]),["second","second"]);assert.deepEqual(f.counts(),[1,1]);f.wrong();assert.equal(await f.service.accessForServer(id),null);assert.equal(f.sessions.size,0);
});
test("refresh failure clears vault; local revoke prevents reuse",async()=>{
 let f=fixture(),id=await open(f);f.tick(60000);f.fail();assert.equal(await f.service.accessForServer(id),null);assert.equal(f.sessions.size,0);
 f=fixture();id=await open(f);assert.match(await f.service.clearLocal(id),/Max-Age=0/);assert.equal(await f.service.accessForServer(id),null);
});

const poolHost="aws-0-us-east-2.pooler.supabase.com"; // owner-confirmed DEV endpoint; no network in this test
const pooled={...env,ROOTED_DB_MODE:"session-pooler",ROOTED_DB_HOST:poolHost,ROOTED_DB_APPROVED_POOLER_HOST:poolHost,ROOTED_DB_USER:"root_identity_runtime_login."+devProject};
test("session pooler requires exact separately approved Ohio host, project login and session port",()=>{
 const cfg=devConnectionConfig(pooled,origin);
 assert.equal(cfg.sessionAffinity,true);assert.equal(cfg.pool.host,poolHost);
 assert.equal(cfg.pool.user,"root_identity_runtime_login."+devProject);
 assert.equal(cfg.pool.ssl.servername,poolHost);assert.equal(cfg.pool.ssl.rejectUnauthorized,true);assert.equal(cfg.pool.ssl.minVersion,"TLSv1.2");assert.equal(cfg.pool.max,2);
 assert.equal(devConnectionConfig(env,origin).sessionAffinity,false);
 for(const patch of [{ROOTED_DB_MODE:undefined},{ROOTED_DB_MODE:"transaction-pooler"},{ROOTED_DB_PORT:"6543"},{ROOTED_DB_APPROVED_POOLER_HOST:undefined},{ROOTED_DB_APPROVED_POOLER_HOST:"aws-1-us-east-2.pooler.supabase.com"},{ROOTED_DB_HOST:"aws-0-us-east-1.pooler.supabase.com",ROOTED_DB_APPROVED_POOLER_HOST:"aws-0-us-east-1.pooler.supabase.com"},{ROOTED_DB_HOST:poolHost+".evil.invalid",ROOTED_DB_APPROVED_POOLER_HOST:poolHost+".evil.invalid"},{ROOTED_DB_HOST:"localhost",ROOTED_DB_APPROVED_POOLER_HOST:"localhost"},{ROOTED_DB_USER:"postgres."+devProject},{ROOTED_DB_USER:"root_identity_runtime_login.other"},{ROOTED_DB_USER:"root_identity_runtime_login"},{ROOTED_PROJECT_REF:"other"},{VERCEL_ENV:"production"}])assert.throws(()=>devConnectionConfig({...pooled,...patch},origin));
});
function affinityFixture(){
 let role="root_identity_runtime_login",pid=101,swapOn="",calls=[],released=[];
 const client={async query(sql){calls.push(sql);if(sql.startsWith("SELECT current_user"))return {rows:[{active_role:role,login_role:"root_identity_runtime_login",backend_pid:pid}]};if(sql.startsWith("SET ROLE"))role="root_identity_runtime_guarded";if(sql==="DISCARD ALL")role="root_identity_runtime_login";if(sql===swapOn)pid++;return {rows:sql==="SELECT data"?[{value:7}]:[]};},release(destroy){released.push(destroy);}};
 return {pool:new PinnedGatewayPool({async connect(){return client;}},true),calls,released,swap:()=>pid++,swapOn:sql=>swapOn=sql};
}
test("session affinity verifies roles and physical backend through commit and reset",async()=>{
 const f=affinityFixture(),c=await f.pool.connect();await c.query("BEGIN");assert.deepEqual(await c.query("SELECT data"),[7]);await c.query("COMMIT");await c.release(false);assert.deepEqual(f.released,[false]);assert.ok(f.calls.filter(s=>s.includes("pg_backend_pid")).length>=9);
});
test("session affinity rejects backend substitution before authoritative work",async()=>{
 let f=affinityFixture(),c=await f.pool.connect();f.swapOn("BEGIN");await assert.rejects(c.query("BEGIN"),/IDENTITY_POOL_QUERY/);await c.release(false);assert.deepEqual(f.released,[true]);assert.ok(!f.calls.includes("SELECT data"));
 f=affinityFixture();c=await f.pool.connect();await c.query("BEGIN");f.swap();await assert.rejects(c.query("SELECT data"),/IDENTITY_POOL_QUERY/);await c.release(false);assert.ok(!f.calls.includes("SELECT data"));assert.deepEqual(f.released,[true]);
 f=affinityFixture();c=await f.pool.connect();await c.query("BEGIN");await c.query("COMMIT");f.swapOn("DISCARD ALL");await c.release(false);assert.deepEqual(f.released,[true]);
});

test("owner-confirmed pooler pin rejects another Ohio shard even if both environment values agree",()=>{
 for(const host of ["aws-1-us-east-2.pooler.supabase.com","aws-00-us-east-2.pooler.supabase.com","aws-0-us-east-2.pooler.supabase.com."]){
  assert.throws(()=>devConnectionConfig({...pooled,ROOTED_DB_HOST:host,ROOTED_DB_APPROVED_POOLER_HOST:host},origin),/IDENTITY_ENVIRONMENT_DENIED/);
 }
 assert.equal(devConnectionConfig(pooled,origin).pool.host,poolHost);
});
