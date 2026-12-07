// Disposable PostgreSQL integration. No real auth, network, credentials or data.
// psql transport is CI-only; parameter values become hex-encoded text, never
// interpolated SQL syntax. Each transaction uses one dedicated psql connection.
import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
const db="nursery_secret_garden";
const args=["exec","-i","nursery-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-h","127.0.0.1","-d",db];
assert.equal(execFileSync("docker",["inspect","-f","{{.HostConfig.NetworkMode}}","nursery-db"],{encoding:"utf8"}).trim(),"none");
assert.equal(execFileSync("docker",["inspect","-f","{{len .HostConfig.PortBindings}}","nursery-db"],{encoding:"utf8"}).trim(),"0");
const q=sql=>execFileSync("docker",args,{input:sql,encoding:"utf8",timeout:20000}).trim();
const literal=v=>v===null?"NULL":"convert_from(decode('"+Buffer.from(String(v)).toString("hex")+"','hex'),'UTF8')";
const rolePool=role=>({async connect(){
 const proc=spawn("docker",args,{stdio:["pipe","pipe","pipe"]});let pending=null,seq=0,closed=false,errors="";
 const lines=createInterface({input:proc.stdout});
 const done=new Promise(resolve=>{proc.on("close",code=>{closed=true;if(pending){clearTimeout(pending.timer);pending.reject(Error("IDENTITY_PSQL_"+code));pending=null;}resolve(code);});});
 proc.on("error",()=>{if(pending){clearTimeout(pending.timer);pending.reject(Error("IDENTITY_PSQL_SPAWN"));pending=null;}});
 proc.stdin.on("error",()=>{});proc.stderr.on("data",x=>errors+=x);
 lines.on("line",line=>{if(!pending)return;if(line===pending.marker){const p=pending;pending=null;clearTimeout(p.timer);try{p.resolve(p.lines.map(x=>JSON.parse(x)));}catch(e){p.reject(e);}}else if(line)pending.lines.push(line);});
 const connection={query(sql,parameters=[]){
  if(pending||closed)return Promise.reject(Error("IDENTITY_PSQL_STATE"));
  const bound=sql.replace(/\$(\d+)/g,(_,n)=>{const i=Number(n)-1;if(i<0||i>=parameters.length)throw Error("IDENTITY_PSQL_PARAMETER");return literal(parameters[i]);});
  return new Promise((resolve,reject)=>{const marker="IDENTITY_END_"+(++seq);const timer=setTimeout(()=>{proc.kill();reject(Error("IDENTITY_PSQL_TIMEOUT"));},25000);pending={marker,timer,resolve,reject,lines:[]};proc.stdin.write(bound+";\n\\echo "+marker+"\n");});
 },async release(discard){if(!closed){proc.stdin.end();}const code=await done;if(!discard&&code!==0)throw Error("IDENTITY_PSQL_COMMIT_"+code);if(discard&&errors)console.log("IDENTITY_SQL_ABORT",errors.trim());}};
 await connection.query("SET statement_timeout='20s'");
 await connection.query("SET SESSION AUTHORIZATION "+role);return connection;
}});

import {VaultCipher,PostgresSessionVault,hashVaultHandle} from "../../apps/web/src/server/secret-garden.ts";
q("GRANT CREATE ON DATABASE nursery_secret_garden TO nursery_migrator");
q("SET SESSION AUTHORIZATION nursery_migrator; "+readFileSync("supabase/proposals/secret-garden.sql","utf8"));
const pool=rolePool("root_identity_runtime_guarded"),oldKey=Buffer.alloc(32,1),newKey=Buffer.alloc(32,2);
let nowMs=Date.parse("2030-01-01T12:00:00Z");
const old=new VaultCipher("old",new Map([["old",oldKey]])),rot=new VaultCipher("next",new Map([["old",oldKey],["next",newKey]]));
const vault=cipher=>new PostgresSessionVault(pool,cipher,()=>nowMs,3600000);
const v=vault(old),w=vault(rot),flowId="a".repeat(43),sessionId="b".repeat(43),expired="c".repeat(43);
const flow={verifier:"d".repeat(43),expiresAt:nowMs+600000};
await v.putFlow(flowId,flow);
assert.equal(q("SELECT count(*) FROM root_session_vault.flows WHERE handle_hash='"+hashVaultHandle(flowId)+"'"),"1");
assert.equal(q("SELECT count(*) FROM root_session_vault.flows WHERE envelope LIKE '%"+flow.verifier+"%'"),"0");
const race=await Promise.all([v.takeFlow(flowId),w.takeFlow(flowId)]);assert.equal(race.filter(Boolean).length,1);assert.deepEqual(race.find(Boolean),flow);
const subject="30000000-0000-4000-8000-000000000001",sid="40000000-0000-4000-8000-000000000001";
const initial={subject,sessionId:sid,expiresAt:nowMs+1000,tokens:{access:"synthetic-access",refresh:"synthetic-refresh"}};
await v.putSession(sessionId,initial);assert.equal(q("SELECT count(*) FROM root_session_vault.sessions WHERE envelope LIKE '%synthetic%'"),"0");
let refresh=0;
nowMs+=1000;
const work=async s=>{assert.ok(s);if(s.expiresAt<=nowMs){refresh++;await new Promise(r=>setTimeout(r,50));return {next:{...s,expiresAt:nowMs+60000,tokens:{access:"rotated",refresh:"rotated-refresh"}},result:"rotated"};}return {next:s,result:s.tokens.access};};
const t=performance.now();assert.deepEqual(await Promise.all([w.useSession(sessionId,work),w.useSession(sessionId,work)]),["rotated","rotated"]);assert.equal(refresh,1);
console.log("SECRET_GARDEN_REFRESH_MS",performance.now()-t);
assert.equal(q("SELECT count(*) FROM root_session_vault.sessions WHERE envelope LIKE 'next.%'"),"1");
await assert.rejects(w.useSession(sessionId,async s=>({next:{...s,subject:"30000000-0000-4000-8000-000000000002"},result:"bad"})));
assert.equal(await w.useSession(sessionId,async s=>({next:s,result:s.tokens.access})),"rotated");
await w.revokeSession(sessionId);await w.revokeSession(sessionId);
assert.equal(q("SELECT count(*) FROM root_session_vault.sessions"),"0");
assert.equal(q("SELECT count(*) FROM root_private.identity_session_denials WHERE session_id='"+sid+"' AND subject='"+subject+"'"),"1");
await v.putFlow(expired,{verifier:flow.verifier,expiresAt:nowMs+1});nowMs+=1;
assert.equal(await w.cleanup(10),1);
const bad="e".repeat(43),sid2="40000000-0000-4000-8000-000000000002";
await v.putSession(bad,{...initial,sessionId:sid2,expiresAt:nowMs+1000});
q("UPDATE root_session_vault.sessions SET envelope=repeat('x',60) WHERE handle_hash='"+hashVaultHandle(bad)+"'");
assert.equal(await w.useSession(bad,async s=>({next:null,result:s})),null);assert.equal(q("SELECT count(*) FROM root_session_vault.sessions"),"0");
assert.equal(q("SELECT count(*) FROM root_private.identity_session_denials WHERE session_id='"+sid2+"' AND subject='"+subject+"'"),"1");
let denials=0;
for(const role of ["anon","authenticated","service_role","authenticator","root_booking_reader","root_identity_bootstrap_guarded"]){
 for(const sql of ["SELECT * FROM root_session_vault.flows","SELECT * FROM root_session_vault.sessions","SELECT root_session_vault.revoke_handle(NULL,NULL)"]){
  let e=null;try{q("SET SESSION AUTHORIZATION "+role+"; "+sql);}catch(x){e=x;}assert.ok(e);assert.match(String(e.stderr),/permission denied/);denials++;
 }
}
for(const sql of ["SELECT * FROM root_private.identity_session_denials","UPDATE root_session_vault.sessions SET subject=NULL","TRUNCATE root_session_vault.sessions","CREATE TABLE root_session_vault.attack(id int)"]){
 let e=null;try{q("SET SESSION AUTHORIZATION root_identity_runtime_guarded; "+sql);}catch(x){e=x;}assert.ok(e);assert.match(String(e.stderr),/permission denied/);denials++;
}
assert.equal(q("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_session_vault' AND c.relkind='r' AND c.relrowsecurity"),"2");
console.log("SECRET_GARDEN_OK",JSON.stringify({denials,encryptedTables:2,concurrentRefreshes:refresh}));
