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
