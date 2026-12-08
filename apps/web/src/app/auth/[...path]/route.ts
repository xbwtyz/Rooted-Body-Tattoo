// No provider connection until exact approved DEV preview configuration is present.
import {gateOriginDecision,gateRequestDenial,createOpenGate,inactiveGate} from "../../../server/open-gate.ts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
let cached:ReturnType<typeof createOpenGate>|undefined;
let cachedOrigin:string|undefined;
async function dispatch(req:Request){
 // Emit at most one fixed marker per rejected login-page request, never URL,
 // header value, secret, or callback query. External denial remains identical.
 const logDenial=(reason:string)=>{
  if(process.env.VERCEL_ENV==="preview"&&req.method==="GET"&&new URL(req.url).pathname==="/auth/login")console.warn("ROOTED_GATE_DENIED "+reason);
  return inactiveGate();
 };
 const result=gateOriginDecision(process.env);
 if(!result.ok)return logDenial(result.reason);
 const origin=result.origin,requestDenial=gateRequestDenial(req,origin);
 if(requestDenial)return logDenial(requestDenial);
 let stage:"import"|"build"|"dispatch"="import";
 try{
  if(!cached||cachedOrigin!==origin){
   const retention=Number(process.env.ROOTED_VAULT_RETENTION_MS);
   if(!Number.isSafeInteger(retention)||retention<=0)return logDenial("RETENTION");
   const {buildLivingBridge}=await import("../../../server/living-bridge.ts");
   if(!cached||cachedOrigin!==origin){
    stage="build";
    // Only the exact approved deployment origin reaches the provider adapter.
    const bridge=buildLivingBridge({...process.env,ROOTED_SITE_ORIGIN:origin,ROOTED_AUTH_APPROVED_ORIGIN:origin},origin,retention,Date.now,fetch,true);
    cached=createOpenGate(origin,bridge.handle);cachedOrigin=origin;
   }
  }
  stage="dispatch";
  return await cached(req);
 }catch(error){
  // Fixed diagnostic identifiers only. Never log raw error text, stack,
  // request URL, credentials, provider response, cookie or token.
  const allowed=["IDENTITY_ENVIRONMENT_DENIED","IDENTITY_SITE_DENIED","IDENTITY_CREDENTIAL_CONFIGURATION","BRIDGE_KEYRING","BRIDGE_RETENTION","BRIDGE_TLS_REQUIRED","BRIDGE_CA_REQUIRED","VAULT_KEY_CONFIG","VAULT_RETENTION","AUTH_CONFIG","MODULE_NOT_FOUND","ERR_MODULE_NOT_FOUND"];
  const code=error instanceof Error&&"code" in error?error.code:undefined;
  const message=error instanceof Error?error.message:undefined;
  const reason=allowed.find(x=>x===code||x===message)??"OTHER";
  console.warn("ROOTED_AUTH_FAILURE "+stage+" "+reason);
  return new Response("Access unavailable",{status:503,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});}
}
export const GET=dispatch;
export const POST=dispatch;
