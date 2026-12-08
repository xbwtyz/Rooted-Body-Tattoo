// Actual built Next.js server, synthetic provider transport and isolated real PostgreSQL.
import assert from "node:assert/strict";
import {request} from "node:http";
import {readFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
import {performance} from "node:perf_hooks";
const origin="https://rooted-body-tattoo-fixture01-xbwtyzs-projects.vercel.app";
function send(path,{method="GET",cookie="",body,host="rooted-body-tattoo-fixture01-xbwtyzs-projects.vercel.app",headers={}}={}){
 return new Promise((resolve,reject)=>{
  const req=request({hostname:"127.0.0.1",port:443,path,method,headers:{host,"x-forwarded-proto":"https",...(cookie?{cookie}:{}),...(body?{"content-type":"application/json","content-length":Buffer.byteLength(body)}:{}),...headers}},res=>{
   const chunks=[];res.on("data",c=>chunks.push(c));res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));});
  req.setTimeout(20000,()=>req.destroy(Error("FIRST_LIGHT_HTTP_TIMEOUT")));req.on("error",reject);req.end(body);
 });
}
let ready;
for(let i=0;i<40;i++){try{ready=await send("/auth/login");break;}catch{await sleep(500);}}
assert.equal(ready?.status,200,"actual activated Next route");
assert.match(ready.body,/Send sign-in link/);
assert.match(ready.headers["cache-control"],/no-store/);
assert.match(ready.headers["content-security-policy"],/default-src 'none'/);
assert.equal(ready.headers["referrer-policy"],"no-referrer");
assert.equal((await send("/auth/portal/management")).status,401);
assert.equal((await send("/auth/login",{host:"other.vercel.app"})).status,404);
assert.equal((await send("/auth/login",{headers:{"x-forwarded-host":"other.vercel.app"}})).status,404);
assert.equal((await send("/auth/begin",{method:"POST",body:JSON.stringify({email:"fixture@example.invalid"}),headers:{origin:"https://untrusted.invalid","sec-fetch-site":"cross-site"}})).status,403);
const started=performance.now();
const begin=await send("/auth/begin",{method:"POST",body:JSON.stringify({email:"fixture@example.invalid"}),headers:{origin,"sec-fetch-site":"same-origin"}});
assert.equal(begin.status,202);
const flow=begin.headers["set-cookie"].find(c=>c.startsWith("__Host-rooted-pkce="));
assert.ok(flow&&/HttpOnly/i.test(flow)&&/Secure/i.test(flow)&&/SameSite=Lax/i.test(flow));
const callback=new URL(readFileSync("/tmp/first-light-callback","utf8"));assert.equal(callback.origin,origin);assert.equal(callback.pathname,"/auth/callback");callback.searchParams.set("code","fixture-code");
const completed=await send(callback.pathname+callback.search,{cookie:flow.split(";")[0],headers:{"sec-fetch-mode":"navigate","sec-fetch-dest":"document"}});
assert.equal(completed.status,303);assert.equal(completed.headers.location,"/auth/landing");
const cookies=completed.headers["set-cookie"];assert.equal(cookies.length,2);
const session=cookies.find(c=>c.startsWith("__Host-rooted-session="));assert.ok(session&&/HttpOnly/i.test(session)&&/Secure/i.test(session)&&/SameSite=Lax/i.test(session));
const cookie=session.split(";")[0];
const landing=await send("/auth/landing",{cookie});assert.equal(landing.status,303);assert.equal(landing.headers.location,"/auth/portal/management");
const portal=await send("/auth/portal/management",{cookie});assert.equal(portal.status,200);assert.match(portal.body,/Management portal/);
const ms=performance.now()-started;
for(const role of ["artist","customer"])assert.equal((await send("/auth/portal/"+role,{cookie})).status,403);
assert.equal((await send(callback.pathname+callback.search,{cookie:flow.split(";")[0]})).status,403);
assert.equal((await send("/auth/portal/management",{cookie})).status,200);
const logout=await send("/auth/logout",{method:"POST",cookie,headers:{origin,"sec-fetch-site":"same-origin"}});
assert.equal(logout.status,200);assert.equal((await send("/auth/portal/management",{cookie})).status,401);
console.log("FIRST_LIGHT_NEXT_OK",JSON.stringify({actualNext:true,actualDatabase:true,syntheticProvider:true,loginJourneyMs:ms,crossRoleDenied:2,replayDenied:true,logout:true}));
