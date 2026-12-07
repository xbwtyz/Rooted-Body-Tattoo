// Sunlit Passage: real driver and PostgreSQL TLS; explicit local transport
// substitution only, not a claim that actual Supavisor has been connected.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {devConnectionConfig,devProject,devAuthOrigin,PinnedGatewayPool} from "../../apps/web/src/server/living-connection.ts";
import {createDriverPool} from "../../apps/web/src/server/living-bridge.ts";
const origin="https://sunlit-passage.vercel.app",host="aws-0-us-east-2.pooler.supabase.com"; // owner-confirmed host; transport still isolated
const ca=readFileSync("/tmp/bridge-ca.crt","utf8");
const config=devConnectionConfig({ROOTED_AUTH_MODE:"dev-approved",VERCEL_ENV:"preview",ROOTED_PROJECT_REF:devProject,ROOTED_AUTH_URL:devAuthOrigin,ROOTED_DB_MODE:"session-pooler",ROOTED_DB_HOST:host,ROOTED_DB_APPROVED_POOLER_HOST:host,ROOTED_DB_USER:"root_identity_runtime_login."+devProject,ROOTED_DB_NAME:"postgres",ROOTED_DB_PORT:"5432",ROOTED_SITE_ORIGIN:origin,ROOTED_DB_PASSWORD:"fixture only",ROOTED_DB_CA:ca,ROOTED_AUTH_PUBLISHABLE:"sb_publishable_fixture"},origin);
assert.equal(config.pool.user,"root_identity_runtime_login."+devProject);assert.equal(config.pool.ssl.servername,host);assert.equal(config.pool.ssl.rejectUnauthorized,true);assert.equal(config.sessionAffinity,true);
const options={...config.pool,host:"127.0.0.1",database:"bridge_identity",user:"root_identity_runtime_login",ssl:{...config.pool.ssl,servername:"127.0.0.1"}};
const raw=createDriverPool(options),pool=new PinnedGatewayPool(raw,config.sessionAffinity);
async function work(fn){const c=await pool.connect();let clean=false;try{await c.query("BEGIN");const v=await fn(c);await c.query("COMMIT");clean=true;return v;}finally{await c.release(!clean);}}
try{
 const transport=await raw.connect();try{const r=await transport.query("SELECT ssl,version FROM pg_stat_ssl WHERE pid=pg_backend_pid()");assert.equal(r.rows[0].ssl,true);assert.match(r.rows[0].version,/^TLSv1\.[23]$/);}finally{transport.release();}
 const pids=await Promise.all([1,2].map(i=>work(async c=>{
  const [pid]=await c.query("SELECT pg_backend_pid() AS value");
  assert.deepEqual(await c.query("SELECT to_jsonb($1::text) AS value",["bound "+i]),["bound "+i]);
  assert.deepEqual(await c.query("SELECT pg_backend_pid() AS value"),[pid]);return pid;
 })));
 assert.notEqual(pids[0],pids[1]);
 const reused=await work(async c=>(await c.query("SELECT pg_backend_pid() AS value"))[0]);assert.ok(pids.includes(reused));
 // Failure must discard rather than reuse a failed physical client.
 const failed=await pool.connect();let failedPid;
 try{await failed.query("BEGIN");[failedPid]=await failed.query("SELECT pg_backend_pid() AS value");await assert.rejects(failed.query("SELECT 1/0 AS value"));}finally{await failed.release(false);}
 const next=await work(async c=>(await c.query("SELECT pg_backend_pid() AS value"))[0]);assert.notEqual(next,failedPid);
 console.log("SUNLIT_PASSAGE_DRIVER_OK",JSON.stringify({actualPostgres:true,tls:true,parallelSessions:2,sessionAffinity:true,reset:true,failedClientDiscarded:true,hostedPooler:false}));
}finally{await raw.end();}
