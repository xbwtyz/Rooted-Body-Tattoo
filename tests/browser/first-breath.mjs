// Local HTTPS browser fixture, never mounted in deployed app.
import assert from "node:assert/strict";
import {createServer} from "node:https";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {chromium,firefox} from "playwright";
import {providerFixture,memoryVault,fixtureKey,email} from "../fixtures/first-breath.mjs";
import {createSdkVerification} from "../../apps/web/src/server/living-bridge.ts";
import {devAuthOrigin,devIssuer} from "../../apps/web/src/server/living-connection.ts";
import {SupabaseIdentityVerifier} from "../../apps/web/src/server/supabase-identity-verifier.ts";
import {ServerSessionCoordinator,SupabaseTokenClient} from "../../apps/web/src/server/living-session.ts";
import {createAuthHandlers,SupabaseAuthActions} from "../../apps/web/src/server/first-breath.ts";
const engine=process.argv[2];assert.ok(["chromium","firefox"].includes(engine));
const dir=mkdtempSync(join(tmpdir(),"first-breath-"));
execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=localhost","-keyout",join(dir,"key.pem"),"-out",join(dir,"cert.pem")],{stdio:"ignore"});
const provider=providerFixture(),verifier=new SupabaseIdentityVerifier(devIssuer,createSdkVerification(provider.fetcher)(devAuthOrigin,fixtureKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:"pkce"}}));
const sessions=new ServerSessionCoordinator(memoryVault(),new SupabaseTokenClient(fixtureKey,provider.fetcher),verifier,Date.now);
let handle,origin,browser;
const server=createServer({key:readFileSync(join(dir,"key.pem")),cert:readFileSync(join(dir,"cert.pem"))},async(req,res)=>{
 try{
  if(req.url==="/"||req.url==="/auth/landing"){res.writeHead(200,{"content-type":"text/html","cache-control":"no-store"});res.end("<!doctype html><title>Authentication fixture</title><main>Authentication fixture</main>");return;}
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const request=new Request(origin+req.url,{method:req.method,headers:req.headers,...(req.method==="GET"||req.method==="HEAD"?{}:{body:Buffer.concat(chunks)})});
  const r=await handle(request);
  for(const [k,v] of r.headers)if(k!=="set-cookie")res.setHeader(k,v);
  const cookies=r.headers.getSetCookie();if(cookies.length)res.setHeader("set-cookie",cookies);
  res.statusCode=r.status;res.end(Buffer.from(await r.arrayBuffer()));
 }catch{res.writeHead(500);res.end();}
});
try{
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 origin="https://127.0.0.1:"+server.address().port;
 const authority={async execute(access,cmd){assert.equal(cmd.kind,"session");const p=await verifier.verify(access);return p?{ok:true,principal:{kind:"management",accountId:"fixture",status:"active"}}:{ok:false,reason:"DENIED"};}};
 handle=createAuthHandlers(origin,sessions,authority,new SupabaseAuthActions(fixtureKey,provider.fetcher,origin));
 browser=await (engine==="chromium"?chromium:firefox).launch();
 const context=await browser.newContext({ignoreHTTPSErrors:true});
 const page=await context.newPage();await page.goto(origin);
 const call=(path,method="GET",body)=>page.evaluate(async({path,method,body})=>{const r=await fetch(path,{method,...(body===undefined?{}:{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};},{path,method,body});
 assert.equal((await call("/auth/session")).status,401);
 assert.equal((await call("/auth/begin","POST",{email,role:"management"})).status,400);
 assert.equal((await call("/auth/begin","POST",{email})).status,202);
 const flow=(await context.cookies()).find(c=>c.name==="__Host-rooted-pkce");assert.ok(flow?.httpOnly&&flow.secure&&flow.sameSite==="Lax");
 assert.equal(await page.evaluate(()=>document.cookie),"");
 const callback=new URL(provider.callback());callback.searchParams.set("code","fixture-code");await page.goto(callback.href);assert.equal(page.url(),origin+"/auth/landing");
 const sess=(await context.cookies()).find(c=>c.name==="__Host-rooted-session");assert.ok(sess?.httpOnly&&sess.secure&&sess.sameSite==="Lax");assert.equal((await context.cookies()).some(c=>c.name==="__Host-rooted-pkce"),false);
 assert.equal(await page.evaluate(()=>document.cookie),"");assert.deepEqual(await call("/auth/session"),{status:200,body:{ok:true,role:"management"}});
 await page.reload();assert.equal((await call("/auth/session")).status,200);
 const isolated=await browser.newContext({ignoreHTTPSErrors:true});const other=await isolated.newPage();await other.goto(origin);assert.equal(await other.evaluate(async()=> (await fetch("/auth/session")).status),401);await isolated.close();
 assert.equal((await call("/auth/logout","GET")).status,403);assert.equal((await call("/auth/logout","POST",{})).status,200);assert.equal((await call("/auth/session")).status,401);assert.equal((await context.cookies()).some(c=>c.name==="__Host-rooted-session"),false);
 console.log("FIRST_BREATH_BROWSER_OK "+engine);
 await context.close();
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true});}
