// Combined real database browser witness: host TLS HTTP fixture forwards
// only synthetic requests over docker exec stdin; database network stays none.
import assert from "node:assert/strict";
import {createServer} from "node:https";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync,spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {once} from "node:events";
import {chromium,firefox} from "playwright";
const engine=process.argv[2];assert.ok(["chromium","firefox"].includes(engine));
assert.equal(execFileSync("docker",["inspect","-f","{{.HostConfig.NetworkMode}}","bridge-tls"],{encoding:"utf8"}).trim(),"none");
const dir=mkdtempSync(join(tmpdir(),"open-gate-"));
execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=localhost","-keyout",join(dir,"key.pem"),"-out",join(dir,"cert.pem")],{stdio:"ignore"});
let proc,browser,origin,seq=0;const pending=new Map();
const rpc=m=>new Promise((resolve,reject)=>{
 const n=++seq;const timer=setTimeout(()=>{pending.delete(n);reject(Error("OG_RPC_TIMEOUT"));},30000);
 pending.set(n,{resolve,reject,timer});
 proc.stdin.write(JSON.stringify({...m,seq:n})+"\n");
});
const server=createServer({key:readFileSync(join(dir,"key.pem")),cert:readFileSync(join(dir,"cert.pem"))},async(req,res)=>{
 try{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const r=await rpc({kind:"request",method:req.method,path:req.url,headers:req.headers,body:Buffer.concat(chunks).toString("base64")});
  if(r.error)throw Error("OG_RPC_ERROR");
  res.writeHead(r.status,Object.fromEntries([...r.headers,...(r.cookies.length?[["set-cookie",r.cookies]]:[])]));res.end(Buffer.from(r.body,"base64"));
 }catch{res.writeHead(500);res.end();}
});
try{
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 origin="https://127.0.0.1:"+server.address().port;
 const sid="20000000-0000-4000-8000-00000000000"+(engine==="chromium"?"2":"3");
 proc=spawn("docker",["exec","-i","-w","/tmp/bridge","bridge-tls","/tmp/bridge-node","--experimental-strip-types","tests/database/open-gate-worker.mjs",origin,sid],{stdio:["pipe","pipe","inherit"]});
 proc.stdin.on("error",()=>{});
 const closed=once(proc,"close");
 proc.on("close",()=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error("OG_WORKER_EXIT"));}pending.clear();});
 createInterface({input:proc.stdout}).on("line",line=>{if(line==="OPEN_GATE_RATE_LIMIT_OK")console.log(line);if(!line.startsWith("OG_RPC "))return;const r=JSON.parse(line.slice(7)),p=pending.get(r.seq);if(p){pending.delete(r.seq);clearTimeout(p.timer);p.resolve(r);}});
 browser=await (engine==="chromium"?chromium:firefox).launch();
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:390,height:844}});
 const page=await context.newPage();
 assert.equal((await page.goto(origin+"/auth/portal/management")).status(),401);
 await page.goto(origin+"/auth/login");await page.getByLabel("Email address").fill("fixture@example.invalid");
 await page.getByRole("button",{name:"Send sign-in link"}).click();
 await page.getByRole("status").getByText("If your account is eligible, check your email.").waitFor();
 assert.equal(await page.evaluate(()=>document.cookie),"");
 const callback=new URL((await rpc({kind:"callback"})).url);callback.searchParams.set("code","fixture-code");
 await page.goto(callback.href);assert.equal(page.url(),origin+"/auth/portal/management");assert.ok(await page.getByRole("heading",{name:"Management portal"}).isVisible());
 assert.equal(await page.evaluate(()=>document.cookie),"");
 const session=(await context.cookies()).find(c=>c.name==="__Host-rooted-session");assert.ok(session?.httpOnly&&session.secure&&session.sameSite==="Lax");
 assert.equal((await page.goto(origin+"/auth/portal/artist")).status(),403);
 assert.equal((await page.goto(origin+"/auth/portal/customer")).status(),403);
 await page.goto(origin+"/auth/portal/management");await page.reload();assert.ok(await page.getByRole("heading",{name:"Management portal"}).isVisible());
 const other=await browser.newContext({ignoreHTTPSErrors:true});const p=await other.newPage();assert.equal((await p.goto(origin+"/auth/portal/management")).status(),401);await other.close();
 await page.getByRole("button",{name:"Sign out"}).click();await page.waitForURL(origin+"/auth/login");
 assert.equal((await page.goto(origin+"/auth/portal/management")).status(),401);
 await context.close();
 console.log("OPEN_GATE_BROWSER_DATABASE_OK",JSON.stringify({engine,actualDatabase:true,crossRoleDenied:2,anonymousDenied:true,logout:true}));
 proc.stdin.end();assert.equal((await closed)[0],0);
}finally{await browser?.close();if(proc&&proc.exitCode===null){proc.stdin.end();proc.kill();}await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true});}
