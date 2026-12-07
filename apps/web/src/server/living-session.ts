// D-088 server-only session/PKCE contracts. No routes, actual vault, auth
// provider invocation or real credentials. Browser receives opaque handles only.
import {createHash,randomBytes,timingSafeEqual} from "node:crypto";
import {devAuthOrigin,devIssuer} from "./living-connection.ts";
import type {IdentityProviderVerifier,VerifiedIdentitySession} from "./identity-boundary.ts";
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
const token=(x:unknown):x is string=>typeof x==="string"&&x.length>0&&x.length<=8192&&!/[\s\x00-\x1f]/.test(x);
const handle=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9_-]{43}$/.test(x);
const fresh=()=>randomBytes(32).toString("base64url");
const equal=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export const sessionCookie="__Host-rooted-session",flowCookie="__Host-rooted-pkce";
export const privateResponseHeaders=Object.freeze({"Cache-Control":"private, no-store","Pragma":"no-cache","Referrer-Policy":"no-referrer"});
export function opaqueCookie(name:typeof sessionCookie|typeof flowCookie,value:string|null):string{
 if(name!==sessionCookie&&name!==flowCookie)throw Error("IDENTITY_COOKIE_NAME");
 if(value!==null&&!handle(value))throw Error("IDENTITY_COOKIE_VALUE");
 return name+"="+(value??"")+"; Path=/; Secure; HttpOnly; SameSite=Lax"+(value===null?"; Max-Age=0":"");
}
export function allowMutation(method:string,origin:string|null,fetchSite:string|null,expectedOrigin:string):boolean{
 // Origin required for unsafe operations. No missing-header fallback,
 // sibling subdomain, wildcard, cross-site request, or GET mutation.
 try{const u=new URL(expectedOrigin);return u.protocol==="https:"&&u.origin===expectedOrigin&&method==="POST"&&origin===expectedOrigin&&(fetchSite===null||fetchSite==="same-origin");}catch{return false;}
}
type Tokens=Readonly<{access:string;refresh:string}>;
export type Session=Readonly<{tokens:Tokens;subject:string;sessionId:string;expiresAt:number}>;
export type Flow=Readonly<{verifier:string;expiresAt:number}>;
export interface SessionVault{
 // Atomic one-use flow take; insert must fail on collision. Store only server
 // side. Real implementation must be durable across instances, private,
 // protected at rest, TTL-cleaned; do not substitute an in-process map.
 putFlow(id:string,flow:Flow):Promise<void>;
 takeFlow(id:string):Promise<Flow|null>;
 putSession(id:string,session:Session):Promise<void>;
 // Serialize refresh and revoke across instances, no retry of callback.
 // Return result only after atomically replacing/deleting session.
 revokeSession?(id:string):Promise<void>;
 useSession<T>(id:string,work:(session:Session|null)=>Promise<Readonly<{next:Session|null;result:T}>>):Promise<T>;
}
export interface TokenClient{
 exchange(code:string,verifier:string):Promise<Tokens|null>;
 refresh(refresh:string):Promise<Tokens|null>;
}
// GoTrue token endpoint from provider OpenAPI, fixed origin, no redirects.
// Trusted injected transport only; no default network fetch.
export class SupabaseTokenClient implements TokenClient{
 private readonly key:string;
 private readonly fetcher:typeof fetch;
 constructor(key:string,fetcher:typeof fetch){
  if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))throw Error("IDENTITY_PUBLIC_KEY_REQUIRED");
  this.key=key;this.fetcher=fetcher;
 }
 private async request(grant:"pkce"|"refresh_token",body:Record<string,string>):Promise<Tokens|null>{
  try{
   const r=await this.fetcher(devAuthOrigin+"/auth/v1/token?grant_type="+grant,{method:"POST",headers:{apikey:this.key,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(body),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
   if(!r.ok)return null;
   const v:unknown=await r.json();
   if(typeof v!=="object"||v===null)return null;
   const data=v as Record<string,unknown>;
   return token(data.access_token)&&token(data.refresh_token)?{access:data.access_token,refresh:data.refresh_token}:null;
  }catch{return null;}
 }
 exchange(code:string,verifier:string){return token(code)&&handle(verifier)?this.request("pkce",{auth_code:code,code_verifier:verifier}):Promise.resolve(null);}
 refresh(refresh:string){return token(refresh)?this.request("refresh_token",{refresh_token:refresh}):Promise.resolve(null);}
}
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
function validProof(v:unknown,now:number):v is VerifiedIdentitySession{
 if(typeof v!=="object"||v===null)return false;
 const p=v as Record<string,unknown>;
 return p.issuer===devIssuer&&p.audience==="authenticated"&&p.anonymous===false&&p.emailVerified===true&&uuid(p.subject)&&uuid(p.sessionId)&&typeof p.email==="string"&&typeof p.issuedAt==="string"&&typeof p.expiresAt==="string"&&Date.parse(p.issuedAt)<=now&&now<Date.parse(p.expiresAt);
}
export class ServerSessionCoordinator{
 private readonly vault:SessionVault;
 private readonly client:TokenClient;
 private readonly verifier:IdentityProviderVerifier;
 private readonly now:()=>number;
 constructor(vault:SessionVault,client:TokenClient,verifier:IdentityProviderVerifier,now:()=>number){this.vault=vault;this.client=client;this.verifier=verifier;this.now=now;}
 // Call only from a same-origin admitted POST. Caller initiates provider
 // flow with challenge and state; actual sign-in method/redirect gated.
 async begin(){
  const id=fresh(),verifier=fresh();
  await this.vault.putFlow(id,{verifier,expiresAt:this.now()+600000});
  return {state:id,challenge:createHash("sha256").update(verifier).digest("base64url"),method:"S256" as const,cookie:opaqueCookie(flowCookie,id)};
 }
 async complete(cookie:unknown,state:unknown,code:unknown):Promise<Readonly<{cookie:string;clearFlow:string}>|null>{
  if(!handle(cookie)||!handle(state)||!equal(cookie,state)||!token(code))return null;
  try{
   const flow=await this.vault.takeFlow(state);
   if(!flow||!handle(flow.verifier)||this.now()>=flow.expiresAt)return null;
   const tokens=await this.client.exchange(code,flow.verifier);
   if(!tokens)return null;
   const proof=await this.verifier.verify(tokens.access);
   if(!validProof(proof,this.now()))return null;
   const id=fresh();await this.vault.putSession(id,{tokens,subject:proof.subject,sessionId:proof.sessionId,expiresAt:Date.parse(proof.expiresAt)});
   return {cookie:opaqueCookie(sessionCookie,id),clearFlow:opaqueCookie(flowCookie,null)};
  }catch{return null;}
 }
 // Internal server-only access token for ServerIdentityBoundary.execute.
 // No JWT-only authorization, no token returned in an HTTP body.
 async accessForServer(id:unknown):Promise<string|null>{
  if(!handle(id))return null;
  try{return await this.vault.useSession<string|null>(id,async s=>{
   if(!s)return {next:null,result:null};
   try{
    const tokens=this.now()>=s.expiresAt?await this.client.refresh(s.tokens.refresh):s.tokens;
    if(!tokens)return {next:null,result:null};
    const p=await this.verifier.verify(tokens.access);
    if(!validProof(p,this.now())||p.subject!==s.subject||p.sessionId!==s.sessionId)return {next:null,result:null};
    return {next:{tokens,subject:p.subject,sessionId:p.sessionId,expiresAt:Date.parse(p.expiresAt)},result:tokens.access};
   }catch{return {next:null,result:null};}
  });}catch{return null;}
 }
 // Durable vault may atomically append local provider-session denial.
 // Provider sign-out remains separately required before activation.
 async clearLocal(id:unknown):Promise<string>{
  if(handle(id)){if(this.vault.revokeSession)await this.vault.revokeSession(id);else await this.vault.useSession(id,async()=>({next:null,result:null}));}
  return opaqueCookie(sessionCookie,null);
 }
}
