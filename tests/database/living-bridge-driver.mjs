// Runs only on isolated dependency-candidate CI after npm ci.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createSign,generateKeyPairSync} from "node:crypto";
import {createDriverPool,createSdkVerification,loadVaultCipher} from "../../apps/web/src/server/living-bridge.ts";
import {devAuthOrigin,devIssuer,PinnedGatewayPool} from "../../apps/web/src/server/living-connection.ts";
import {SupabaseIdentityVerifier} from "../../apps/web/src/server/supabase-identity-verifier.ts";
const now=Math.floor(Date.now()/1000);
const {publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const jwk={...publicKey.export({format:"jwk"}),kid:"fixture-key",alg:"RS256",use:"sig"};
const subject="10000000-0000-4000-8000-000000000001",session="20000000-0000-4000-8000-000000000001",email="fixture@example.invalid";
const base={iss:devIssuer,aud:"authenticated",sub:subject,session_id:session,is_anonymous:false,email,iat:now-1,exp:now+300,role:"service_role"};
const enc=v=>Buffer.from(JSON.stringify(v)).toString("base64url");
function jwt(claims){const s=enc({alg:"RS256",kid:jwk.kid,typ:"JWT"})+"."+enc(claims);return s+"."+createSign("RSA-SHA256").update(s).sign(privateKey).toString("base64url");}
const good=jwt(base);
let requests=0,wrongUser=false;
const fetcher=async(input,init)=>{
 const url=new URL(input instanceof Request?input.url:String(input));assert.equal(url.origin,devAuthOrigin);assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");requests++;
 const json=v=>new Response(JSON.stringify(v),{headers:{"content-type":"application/json"}});
 if(url.pathname==="/auth/v1/.well-known/jwks.json")return json({keys:[jwk]});
 if(url.pathname==="/auth/v1/user")return json({id:wrongUser?"10000000-0000-4000-8000-000000000002":subject,email,is_anonymous:false,email_confirmed_at:new Date(now*1000).toISOString(),role:"service_role",app_metadata:{role:"management"},user_metadata:{role:"management"},aud:"authenticated"});
 throw Error("Unexpected fixture endpoint "+url.pathname);
};
const verification=createSdkVerification(fetcher)(devAuthOrigin,"sb_"+"publishable_fixture",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:"pkce"}});
const verifier=new SupabaseIdentityVerifier(devIssuer,verification);
const proof=await verifier.verify(good);assert.ok(proof);assert.equal(proof.subject,subject);assert.equal(proof.sessionId,session);assert.equal("role" in proof,false);
const bad=good.split(".");bad[2]=(bad[2][0]==="A"?"B":"A")+bad[2].slice(1);assert.equal(await verifier.verify(bad.join(".")),null);
assert.equal(await verifier.verify(jwt({...base,iss:"https://wrong.invalid/auth/v1"})),null);wrongUser=true;assert.equal(await verifier.verify(good),null);assert.ok(requests>=2);
const key=Buffer.alloc(32,42).toString("base64url"),cipher=loadVaultCipher("fixture",JSON.stringify({fixture:key}));assert.equal(cipher.open(cipher.seal("ok","binding"),"binding"),"ok");assert.throws(()=>loadVaultCipher("fixture",'{}'));
console.log("BRIDGE_SDK_OK",JSON.stringify({requests,signatureRejection:true,issuerRejection:true,userMismatchRejection:true}));
if(process.argv.includes("--tls")){
 const ca=readFileSync("/tmp/bridge-ca.crt","utf8"),wrongCA=readFileSync("/tmp/bridge-wrong-ca.crt","utf8");
 const options={host:"127.0.0.1",port:5432,database:"postgres",user:"root_identity_runtime_login",password:"fixture only",ssl:{rejectUnauthorized:true,ca,servername:"127.0.0.1",minVersion:"TLSv1.2"},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:10000,lock_timeout:5000,query_timeout:15000,idle_in_transaction_session_timeout:15000};
 const pool=createDriverPool(options),pinned=new PinnedGatewayPool(pool);
 // Every checkout must release even if an assertion fails. Otherwise
 // pool.end() waits for a client that still holds an open transaction,
 // masking the original assertion with idle-in-transaction timeout.
 async function checkout(work){
  const c=await pinned.connect();let clean=false;
  try{const result=await work(c);clean=true;return result;}
  finally{await c.release(!clean);}
 }
 try{
  // Prove TLS on the login connection before switching to a NOINHERIT
  // role: stats visibility is determined by the backend's login role.
  const raw=await pool.connect();let loginPid;
  try{
   const r=await raw.query("SELECT ssl,version,pid FROM pg_stat_ssl WHERE pid=pg_backend_pid()");
   assert.equal(r.rows.length,1,"TLS statistics row missing");
   assert.equal(r.rows[0].ssl,true,"TLS required");
   assert.match(r.rows[0].version,/^TLSv1\.[23]$/,"TLS protocol");
   loginPid=r.rows[0].pid;
  }finally{raw.release();}
  console.log("BRIDGE_TLS_TRANSPORT_OK");
  const p1=await checkout(async c=>{
   await c.query("BEGIN");
   const pid=(await c.query("SELECT pg_backend_pid() AS value"))[0];
   assert.equal(pid,loginPid,"TLS-verified physical connection must be reused");
   assert.deepEqual(await c.query("SELECT to_jsonb($1::text) AS value",["fixture'; SELECT 1"]),["fixture'; SELECT 1"],"bound parameter round trip");
   await c.query("COMMIT");return pid;
  });
  console.log("BRIDGE_TLS_BOUND_QUERY_OK");
  const d=await pinned.connect();
  try{
   await d.query("BEGIN");
   assert.deepEqual(await d.query("SELECT pg_backend_pid() AS value"),[p1],"clean client reset and reuse");
   await assert.rejects(d.query("SELECT 1/0 AS value"));
  }finally{await d.release(true);}
  const ePid=await checkout(async e=>{
   await e.query("BEGIN");const pid=(await e.query("SELECT pg_backend_pid() AS value"))[0];
   assert.notEqual(pid,p1,"failed client must be replaced");
   await e.query("ROLLBACK");return pid;
  });
  assert.ok(Number.isInteger(ePid));
  console.log("BRIDGE_TLS_RECOVERY_OK");
  const wrong=createDriverPool({...options,ssl:{...options.ssl,ca:wrongCA}});
  try{await assert.rejects(async()=>{const x=await wrong.connect();x.release(true);},"wrong CA must reject");}finally{await wrong.end();}
  console.log("BRIDGE_TLS_OK",JSON.stringify({verified:true,reused:true,failedConnectionDiscarded:true,wrongCaRejected:true}));
 }finally{await pool.end();}
}
