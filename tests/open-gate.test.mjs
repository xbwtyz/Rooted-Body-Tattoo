import test from "node:test";
import assert from "node:assert/strict";
import {approvedGateOrigin,createOpenGate} from "../apps/web/src/server/open-gate.ts";
import {createLoginAdmission} from "../apps/web/src/server/login-admission.ts";
const origin="https://fixture.vercel.app",env={VERCEL_ENV:"preview",ROOTED_AUTH_MODE:"dev-approved",ROOTED_AUTH_ACTIVATION:"approved-dev-preview",ROOTED_AUTH_APPROVED_ORIGIN:origin,ROOTED_SITE_ORIGIN:origin};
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
