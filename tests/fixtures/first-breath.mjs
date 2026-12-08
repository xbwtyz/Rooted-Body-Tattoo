// Synthetic provider. No external network, email or account operations.
import assert from "node:assert/strict";
import {createHash,createSign,generateKeyPairSync} from "node:crypto";
import {devAuthOrigin,devIssuer} from "../../apps/web/src/server/living-connection.ts";
export const subject="10000000-0000-4000-8000-000000000001",sessionId="20000000-0000-4000-8000-000000000001",email="fixture@example.invalid";
export const fixtureKey="sb_"+"publishable_fixture";
export function providerFixture(fixtureSessionId=sessionId){
 const now=Math.floor(Date.now()/1000),{publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const jwk={...publicKey.export({format:"jwk"}),kid:"first-breath-fixture",alg:"RS256",use:"sig"};
 const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const base={iss:devIssuer,aud:"authenticated",sub:subject,session_id:fixtureSessionId,is_anonymous:false,email,iat:now-1,exp:now+300,role:"service_role"};
 function jwt(claims){const s=enc({alg:"RS256",kid:jwk.kid,typ:"JWT"})+"."+enc(claims);return s+"."+createSign("RSA-SHA256").update(s).sign(privateKey).toString("base64url");}
 const access=jwt(base);let challenge="",callback="",used=false,logouts=0,exchanges=0,failLogout=false;
 const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{"content-type":"application/json"}});
 const fetcher=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input));assert.equal(url.origin,devAuthOrigin);assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");
  if(url.pathname==="/auth/v1/.well-known/jwks.json")return json({keys:[jwk]});
  if(url.pathname==="/auth/v1/user")return json({id:subject,email,is_anonymous:false,email_confirmed_at:new Date(now*1000).toISOString(),aud:"authenticated",app_metadata:{role:"artist"}});
  if(url.pathname==="/auth/v1/otp"){const b=JSON.parse(init.body);assert.equal(b.create_user,false);assert.equal(b.code_challenge_method,"s256");challenge=b.code_challenge;callback=url.searchParams.get("redirect_to");used=false;return json({});}
  if(url.pathname==="/auth/v1/token"&&url.searchParams.get("grant_type")==="pkce"){
   const b=JSON.parse(init.body);if(used||b.auth_code!=="fixture-code"||createHash("sha256").update(b.code_verifier).digest("base64url")!==challenge)return json({},400);
   used=true;exchanges++;return json({access_token:access,refresh_token:"synthetic-refresh"});
  }
  if(url.pathname==="/auth/v1/logout"){assert.equal(url.searchParams.get("scope"),"local");logouts++;return json({},failLogout?503:200);}
  throw Error("Unexpected synthetic endpoint");
 };
 return {fetcher,callback:()=>callback,counts:()=>({exchanges,logouts}),failLogout:()=>{failLogout=true;},access};
}
export function memoryVault(){
 const flows=new Map(),sessions=new Map();let queue=Promise.resolve();
 return {async putFlow(id,f){assert.ok(!flows.has(id));flows.set(id,f);},async takeFlow(id){const f=flows.get(id);flows.delete(id);return f??null;},async putSession(id,s){assert.ok(!sessions.has(id));sessions.set(id,s);},async revokeSession(id){sessions.delete(id);},useSession(id,work){const p=queue.then(async()=>{const r=await work(sessions.get(id)??null);if(r.next)sessions.set(id,r.next);else sessions.delete(id);return r.result;});queue=p.catch(()=>{});return p;}};
}
