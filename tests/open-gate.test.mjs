import test from "node:test";
import assert from "node:assert/strict";
import {approvedGateOrigin,approvedGateRequest,gateOriginDecision,gateRequestDenial,createOpenGate} from "../apps/web/src/server/open-gate.ts";
import {createLoginAdmission} from "../apps/web/src/server/login-admission.ts";
const origin="https://rooted-body-tattoo-fixture01-xbwtyzs-projects.vercel.app",sha="a".repeat(40),env={VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",VERCEL_PROJECT_ID:"prj_1toQGGfAOG1BC2k3Vof1MPAABRuM",VERCEL_GIT_PROVIDER:"github",VERCEL_GIT_REPO_OWNER:"xbwtyz",VERCEL_GIT_REPO_SLUG:"Rooted-Body-Tattoo",VERCEL_GIT_COMMIT_REF:"feature/studio-foundation",VERCEL_GIT_COMMIT_SHA:sha,VERCEL_DEPLOYMENT_ID:"dpl_fixture",VERCEL_URL:new URL(origin).host,ROOTED_AUTH_APPROVED_SHA:sha,ROOTED_AUTH_MODE:"dev-approved",ROOTED_AUTH_ACTIVATION:"approved-dev-preview",ROOTED_AUTH_APPROVED_ORIGIN:origin,ROOTED_SITE_ORIGIN:origin};
test("production, unset and mismatched activation origins remain inactive",()=>{
 assert.equal(approvedGateOrigin(env),origin);
 for(const patch of [{VERCEL_ENV:"production"},{VERCEL_ENV:undefined},{ROOTED_AUTH_ACTIVATION:undefined},{ROOTED_SITE_ORIGIN:"https://other.vercel.app"},{ROOTED_AUTH_APPROVED_ORIGIN:"https://rootedbodytattoo.com",ROOTED_SITE_ORIGIN:"https://rootedbodytattoo.com"}])assert.equal(approvedGateOrigin({...env,...patch}),null);
});
test("portal uses only server-derived role and denies cross-role access",async()=>{
 const gate=createOpenGate(origin,async()=>new Response(JSON.stringify({ok:true,role:"artist"}),{status:200}));
 const get=p=>gate(new Request(origin+p));assert.equal((await get("/auth/portal/management")).status,403);
 assert.equal((await get("/auth/portal/customer")).status,403);
 assert.equal((await get("/auth/landing")).headers.get("location"),"/auth/portal/artist");
 assert.match(await (await get("/auth/portal/artist")).text(),/Artist portal/);
 assert.equal((await get("/auth/portal/artist?role=management")).status,404);
});
test("anonymous portal denied and login UI no-store",async()=>{
 const gate=createOpenGate(origin,async()=>new Response(null,{status:401}));
 assert.equal((await gate(new Request(origin+"/auth/portal/management"))).status,401);
 const r=await gate(new Request(origin+"/auth/login"));assert.equal(r.headers.get("cache-control"),"private, no-store");assert.match(await r.text(),/label for="email"/);
});
test("login limiter uses keyed normalized identifiers, rejects malformed keys",async()=>{
 const seen=[];let commits=0;
 const pool={async connect(){return {async query(sql,p=[]){if(sql==="COMMIT")commits++;if(p.length){seen.push(p[0]);return [true];}return [];},async release(){}};}};
 const admit=createLoginAdmission(pool,Buffer.alloc(32,7).toString("base64url"));assert.throws(()=>createLoginAdmission(pool,"bad"));
 assert.equal(await admit("A@example.invalid"),true);assert.equal(await admit("a@example.invalid"),true);assert.equal(seen[0],seen[1]);assert.match(seen[0],/^[a-f0-9]{64}$/);assert.equal(commits,2);
});

test("Anchored Canopy binds exact reviewed source and deployment-generated origin",()=>{
 const bound={...env,ROOTED_AUTH_ORIGIN_MODE:"deployment-bound",ROOTED_SITE_ORIGIN:undefined,ROOTED_AUTH_APPROVED_ORIGIN:undefined};
 const snapshot=JSON.stringify(bound);
 assert.equal(approvedGateOrigin(bound),origin);assert.equal(JSON.stringify(bound),snapshot);
 const denials=[
  {VERCEL:undefined},{VERCEL_ENV:"production"},{VERCEL_TARGET_ENV:"production"},{VERCEL_TARGET_ENV:"custom"},
  {ROOTED_AUTH_ACTIVATION:undefined},{ROOTED_AUTH_MODE:"other"},{ROOTED_PREFLIGHT_MODE:"approved-dev-probe"},
  {VERCEL_PROJECT_ID:undefined},{VERCEL_PROJECT_ID:"prj_other"},{VERCEL_GIT_PROVIDER:"gitlab"},
  {VERCEL_GIT_REPO_OWNER:"other"},{VERCEL_GIT_REPO_SLUG:"other"},{VERCEL_GIT_COMMIT_REF:"main"},
  {ROOTED_AUTH_APPROVED_SHA:undefined},{ROOTED_AUTH_APPROVED_SHA:"a".repeat(39)},
  {VERCEL_GIT_COMMIT_SHA:"b".repeat(40)},{VERCEL_DEPLOYMENT_ID:undefined},{VERCEL_DEPLOYMENT_ID:"bad"},
  {VERCEL_URL:undefined},{VERCEL_URL:"https://"+new URL(origin).host},
  {VERCEL_URL:"rooted-body-tattoo-git-feature-xbwtyzs-projects.vercel.app"},
  {VERCEL_URL:"other-project-fixture01-xbwtyzs-projects.vercel.app"},
  {VERCEL_URL:new URL(origin).host+".evil.invalid"},{VERCEL_URL:new URL(origin).host+":443"},
  {ROOTED_SITE_ORIGIN:origin},{ROOTED_AUTH_APPROVED_ORIGIN:origin},{ROOTED_AUTH_ORIGIN_MODE:"other"},
  {ROOTED_AUTH_ORIGIN_MODE:undefined}
 ];
 for(const patch of denials)assert.equal(approvedGateOrigin({...bound,...patch}),null);
 assert.equal(approvedGateOrigin({...env,VERCEL_URL:"rooted-body-tattoo-fixture02-xbwtyzs-projects.vercel.app"}),null);
});
test("Anchored Canopy rejects alternate request host and forwarded-origin mismatches",()=>{
 const host=new URL(origin).host,req=(url,headers)=>new Request(url,{headers});
 assert.equal(approvedGateRequest(req(origin+"/auth/login",{host}),origin),true);
 assert.equal(approvedGateRequest(req(origin+"/auth/callback?state=fixture&code=fixture",{host,"x-forwarded-host":host,"x-forwarded-proto":"https","x-forwarded-port":"443"}),origin),true);
 const bad=[
  [origin+"/auth/login",{}],
  [origin+"/auth/login",{host:"other.vercel.app"}],
  [origin+"/auth/login",{host,"x-forwarded-host":"other.vercel.app"}],
  [origin+"/auth/login",{host,"x-forwarded-host":host+",other.vercel.app"}],
  [origin+"/auth/login",{host,"x-forwarded-proto":"http"}],
  [origin+"/auth/login",{host,"x-forwarded-port":"80"}],
  ["http://"+host+"/auth/login",{host}],
  ["https://other.vercel.app/auth/login",{host}]
 ];
 for(const [url,headers] of bad)assert.equal(approvedGateRequest(req(url,headers),origin),false);
});

test("gate diagnosis emits only fixed reason identifiers, preserving every deny",()=>{
 const cases=[
  [{VERCEL:undefined},"PLATFORM"],[{VERCEL_ENV:"production"},"ENVIRONMENT"],
  [{VERCEL_TARGET_ENV:undefined},"TARGET"],[{ROOTED_AUTH_MODE:"private sentinel"},"AUTH_MODE"],
  [{ROOTED_AUTH_ACTIVATION:"disabled"},"ACTIVATION"],[{ROOTED_PREFLIGHT_MODE:"private sentinel"},"PROBE_MODE"],
  [{VERCEL_PROJECT_ID:"private sentinel"},"PROJECT"],[{VERCEL_GIT_PROVIDER:"other"},"GIT_PROVIDER"],
  [{VERCEL_GIT_REPO_OWNER:"other"},"GIT_OWNER"],[{VERCEL_GIT_REPO_SLUG:"other"},"GIT_REPO"],
  [{VERCEL_GIT_COMMIT_REF:"main"},"GIT_BRANCH"],[{ROOTED_AUTH_APPROVED_SHA:"private sentinel"},"APPROVED_SHA"],
  [{VERCEL_GIT_COMMIT_SHA:"private sentinel"},"COMMIT_SHA"],[{VERCEL_DEPLOYMENT_ID:undefined},"DEPLOYMENT_ID"],
  [{VERCEL_URL:"private sentinel"},"DEPLOYMENT_URL"],
  [{ROOTED_AUTH_ORIGIN_MODE:"deployment-bound"},"MIXED_ORIGINS"],
  [{ROOTED_SITE_ORIGIN:"private sentinel"},"EXPLICIT_ORIGINS"],
  [{ROOTED_AUTH_ORIGIN_MODE:"private sentinel"},"ORIGIN_MODE"]
 ];
 for(const [patch,reason] of cases){
  assert.deepEqual(gateOriginDecision({...env,...patch}),{ok:false,reason});
  assert.equal(approvedGateOrigin({...env,...patch}),null);
 }
 assert.deepEqual(gateOriginDecision(env),{ok:true,origin});
 const host=new URL(origin).host;
 const bad=[
  [origin+"/auth/login",{host:"private sentinel"},"HOST"],
  [origin+"/auth/login",{host,"x-forwarded-host":"private sentinel"},"FORWARDED_HOST"],
  [origin+"/auth/login",{host,"x-forwarded-proto":"http"},"FORWARDED_PROTO"],
  [origin+"/auth/login",{host,"x-forwarded-port":"80"},"FORWARDED_PORT"],
  ["https://other.vercel.app/auth/login",{host},"REQUEST_URL"]
 ];
 for(const [url,headers,reason] of bad)assert.equal(gateRequestDenial(new Request(url,{headers}),origin),reason);
 assert.equal(gateRequestDenial(new Request(origin+"/auth/login",{headers:{host}}),origin),null);
});
