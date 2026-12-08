// Actual isolated TLS PostgreSQL. No hosted credentials or network.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {devProject,devAuthOrigin} from "../../apps/web/src/server/living-connection.ts";
import {createDriverPool} from "../../apps/web/src/server/living-bridge.ts";
import {keykeeperProbe} from "../../apps/web/src/server/keykeeper-preflight.ts";
const origin="https://keykeeper-fixture.vercel.app",host="aws-0-us-east-2.pooler.supabase.com"; // owner-confirmed host; transport still isolated
const env={VERCEL_ENV:"preview",ROOTED_PREFLIGHT_MODE:"approved-dev-probe",ROOTED_AUTH_MODE:"dev-approved",ROOTED_AUTH_APPROVED_ORIGIN:origin,ROOTED_SITE_ORIGIN:origin,ROOTED_PROJECT_REF:devProject,ROOTED_AUTH_URL:devAuthOrigin,ROOTED_DB_MODE:"session-pooler",ROOTED_DB_HOST:host,ROOTED_DB_APPROVED_POOLER_HOST:host,ROOTED_DB_PORT:"5432",ROOTED_DB_USER:"root_identity_runtime_login."+devProject,ROOTED_DB_NAME:"postgres",ROOTED_DB_PASSWORD:"fixture only",ROOTED_DB_CA:readFileSync("/tmp/bridge-ca.crt","utf8"),ROOTED_AUTH_PUBLISHABLE:"sb_publishable_fixture",ROOTED_VAULT_ACTIVE_KEY:"fixture",ROOTED_VAULT_KEYS:JSON.stringify({fixture:Buffer.alloc(32,5).toString("base64url")}),ROOTED_LOGIN_GUARD_KEY:Buffer.alloc(32,9).toString("base64url"),ROOTED_VAULT_RETENTION_MS:"3600000"};
let calls=0;
const factory=o=>{calls++;assert.equal(o.host,host);assert.equal(o.user,"root_identity_runtime_login."+devProject);assert.equal(o.ssl.servername,host);return createDriverPool({...o,host:"127.0.0.1",database:"bridge_identity",user:"root_identity_runtime_login",ssl:{...o.ssl,servername:"127.0.0.1"}});};
for(const patch of [{ROOTED_PREFLIGHT_MODE:undefined},{ROOTED_AUTH_ACTIVATION:"approved-dev-preview"},{VERCEL_ENV:"production"},{ROOTED_DB_MODE:"direct"},{ROOTED_DB_APPROVED_POOLER_HOST:undefined},{ROOTED_DB_CA:"invalid"},{ROOTED_DB_CA:env.ROOTED_DB_CA+"extra"},{ROOTED_VAULT_KEYS:"{}"},{ROOTED_VAULT_ACTIVE_KEY:"missing"},{ROOTED_LOGIN_GUARD_KEY:Buffer.alloc(32,5).toString("base64url")},{ROOTED_VAULT_RETENTION_MS:"0"}]){
 assert.deepEqual(await keykeeperProbe({...env,...patch},factory),{ok:false,stage:"configuration"});
}
assert.deepEqual(await keykeeperProbe({...env,ROOTED_DB_HOST:"aws-1-us-east-2.pooler.supabase.com",ROOTED_DB_APPROVED_POOLER_HOST:"aws-1-us-east-2.pooler.supabase.com"},factory),{ok:false,stage:"configuration"});
assert.equal(calls,0);
assert.deepEqual(await keykeeperProbe(env,factory),{ok:true,stage:"complete"});assert.equal(calls,1);
const bad=()=>{throw Error("arbitrary synthetic sensitive material");};
assert.deepEqual(await keykeeperProbe(env,bad),{ok:false,stage:"connection"});
const wrongCA=readFileSync("/tmp/bridge-wrong-ca.crt","utf8");
assert.deepEqual(await keykeeperProbe({...env,ROOTED_DB_CA:wrongCA},factory),{ok:false,stage:"connection"});
console.log("KEYKEEPER_PREFLIGHT_OK",JSON.stringify({deniedBeforeConnection:12,actualPostgres:true,readOnly:true,wrongCaRejected:true,sanitizedFailure:true,hosted:false}));

 // D-104 additional witness: actual TLS fixture through exact build guard.
const {livingPassage}=await import("../../apps/web/src/server/living-passage.ts");
const sha="a".repeat(40);
const buildEnv={...env,ROOTED_SITE_ORIGIN:undefined,ROOTED_AUTH_APPROVED_ORIGIN:undefined,
 VERCEL:"1",VERCEL_ENV:"preview",VERCEL_GIT_PROVIDER:"github",
 VERCEL_GIT_REPO_OWNER:"xbwtyz",VERCEL_GIT_REPO_SLUG:"Rooted-Body-Tattoo",
 VERCEL_GIT_COMMIT_REF:"feature/studio-foundation",VERCEL_GIT_COMMIT_SHA:sha,
 ROOTED_PREFLIGHT_APPROVED_SHA:sha,VERCEL_URL:"keykeeper-fixture.vercel.app"};
const saved=JSON.stringify(buildEnv);
const denials=[
 {VERCEL:undefined},{VERCEL_ENV:"production"},{VERCEL_ENV:"development"},
 {VERCEL_GIT_PROVIDER:"gitlab"},{VERCEL_GIT_REPO_OWNER:"other"},{VERCEL_GIT_REPO_SLUG:"other"},
 {VERCEL_GIT_COMMIT_REF:"main"},{ROOTED_PREFLIGHT_APPROVED_SHA:undefined},
 {ROOTED_PREFLIGHT_APPROVED_SHA:"a".repeat(39)},{VERCEL_GIT_COMMIT_SHA:"b".repeat(40)},
 {GITHUB_ACTIONS:"true"},{ROOTED_PREFLIGHT_MODE:undefined},{ROOTED_AUTH_ACTIVATION:"approved-dev-preview"},
 {ROOTED_SITE_ORIGIN:origin},{ROOTED_AUTH_APPROVED_ORIGIN:origin},{ROOTED_VAULT_RETENTION_MS:"3600001"},
 {VERCEL_URL:undefined},{VERCEL_URL:"https://keykeeper-fixture.vercel.app"},
 {VERCEL_URL:"keykeeper-fixture.vercel.app/path"},{VERCEL_URL:"keykeeper-fixture.vercel.app.evil.example"}
];
const before=calls;
for(const patch of denials)assert.deepEqual(await livingPassage({...buildEnv,...patch},sha,factory),{ok:false,stage:"configuration"});
assert.deepEqual(await livingPassage(buildEnv,"b".repeat(40),factory),{ok:false,stage:"configuration"});
assert.equal(calls,before);
assert.deepEqual(await livingPassage(buildEnv,sha,factory),{ok:true,stage:"complete"});
assert.equal(calls,before+1);
assert.equal(JSON.stringify(buildEnv),saved);
let destroyedOnReset=false,closedAfterReset=false;
const resetFailure=o=>{
 const raw=factory(o);
 return {async connect(){
  const c=await raw.connect();
  return {query:(sql,values)=>sql==="DISCARD ALL"?Promise.reject(Error("synthetic sensitive reset failure")):c.query(sql,values),
   release(destroy){destroyedOnReset=Boolean(destroy);c.release(destroy);}};
 },async end(){await raw.end();closedAfterReset=true;}};
};
assert.deepEqual(await livingPassage(buildEnv,sha,resetFailure),{ok:false,stage:"connection"});
assert.equal(destroyedOnReset,true);assert.equal(closedAfterReset,true);
const closeFailure=o=>{const raw=factory(o);return {connect:()=>raw.connect(),async end(){await raw.end();throw Error("synthetic close failure");}};};
assert.deepEqual(await livingPassage(buildEnv,sha,closeFailure),{ok:false,stage:"connection"});
assert.deepEqual(await livingPassage({...buildEnv,ROOTED_DB_CA:wrongCA},sha,factory),{ok:false,stage:"connection"});
assert.deepEqual(await livingPassage(buildEnv,sha,bad),{ok:false,stage:"connection"});
console.log("LIVING_PASSAGE_DISPOSABLE_OK",JSON.stringify({deniedBeforeConnection:denials.length+1,actualPostgres:true,resetFailureRejected:true,closeFailureRejected:true,wrongCaRejected:true,originUnchanged:true,hosted:false}));
