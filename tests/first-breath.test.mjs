import test from "node:test";
import assert from "node:assert/strict";
import {createAuthHandlers} from "../apps/web/src/server/first-breath.ts";
const origin="https://preview.example.invalid",h="a".repeat(43);
const fixture=()=>{let calls=0;const session={async begin(){calls++;return {state:h,challenge:h,method:"S256",cookie:"__Host-rooted-pkce="+h};},async complete(){calls++;return null;},async accessForServer(){calls++;return "fixture";},async clearLocal(){calls++;return "__Host-rooted-session=; Path=/; Secure; HttpOnly; Max-Age=0";}};return {run:createAuthHandlers(origin,session,{async execute(){return {ok:true,principal:{kind:"management",status:"active",accountId:"private"}};}},{async begin(){calls++;return true;},async logout(){return false;}}),calls:()=>calls};};
test("reject wrong origin, method, malformed body and caller role before side effects",async()=>{
 const f=fixture();
 for(const [url,method,site,body] of [[origin+"/auth/begin","GET",origin,null],[origin+"/auth/begin","POST","https://evil.invalid",{email:"a@example.invalid"}],[origin+"/auth/begin","POST",origin,{email:"a@example.invalid",role:"management"}],["https://evil.invalid/auth/begin","POST",origin,{email:"a@example.invalid"}]]){
  const r=await f.run(new Request(url,{method,headers:{origin:site,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})}));assert.ok([400,403].includes(r.status));
 }
 assert.equal(f.calls(),0);
});
test("duplicate cookies and callback parameters fail closed",async()=>{
 const f=fixture(),c="__Host-rooted-pkce="+h;
 assert.equal((await f.run(new Request(origin+"/auth/callback?state="+h+"&code=x",{headers:{cookie:c+"; "+c}}))).status,403);
 assert.equal((await f.run(new Request(origin+"/auth/callback?state="+h+"&code=x&code=y",{headers:{cookie:c}}))).status,403);assert.equal(f.calls(),0);
});
test("session response projects role only; no account identifier or token",async()=>{
 const f=fixture(),r=await f.run(new Request(origin+"/auth/session",{headers:{cookie:"__Host-rooted-session="+h}}));assert.deepEqual(await r.json(),{ok:true,role:"management"});assert.equal(r.headers.get("cache-control"),"private, no-store");
});
test("logout requires same-origin POST and reports provider failure separately",async()=>{
 const f=fixture(),c="__Host-rooted-session="+h;
 assert.equal((await f.run(new Request(origin+"/auth/logout",{headers:{cookie:c}}))).status,403);
 const r=await f.run(new Request(origin+"/auth/logout",{method:"POST",headers:{cookie:c,origin,"sec-fetch-site":"same-origin"}}));assert.deepEqual(await r.json(),{ok:true,providerConfirmed:false});assert.equal(r.headers.getSetCookie().length,2);
});
