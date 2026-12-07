// D-093 inactive authentication HTTP handler; never mounted automatically.
import {allowMutation,flowCookie,sessionCookie,opaqueCookie,privateResponseHeaders} from "./living-session.ts";
import type {ServerSessionCoordinator} from "./living-session.ts";
import type {ServerIdentityBoundary} from "./identity-boundary.ts";
import {devAuthOrigin} from "./living-connection.ts";
import type {LoginAdmission} from "./login-admission.ts";
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
type LoginInput=Readonly<{email:string;challenge:string;callbackUrl:string}>;
export interface AuthProviderActions{
 begin(input:LoginInput):Promise<boolean>;
 logout(access:string):Promise<boolean>;
}
const handle=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9_-]{43}$/.test(x);
const token=(x:unknown):x is string=>typeof x==="string"&&x.length>0&&x.length<=8192&&!/[\s\x00-\x1f]/.test(x);
const validEmail=(x:unknown):x is string=>typeof x==="string"&&x.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
function cookie(header:string|null,name:string):string|null{
 if(!header||header.length>16384)return null;
 const values=header.split(";").map(x=>x.trim()).filter(x=>x.startsWith(name+"=")).map(x=>x.slice(name.length+1));
 return values.length===1&&handle(values[0])?values[0]:null;
}
function reply(status:number,body:unknown,cookies:string[]=[]):Response{
 const headers=new Headers({...privateResponseHeaders,"Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff"});
 for(const value of cookies)headers.append("Set-Cookie",value);
 return new Response(JSON.stringify(body),{status,headers});
}
function redirect(path:string,cookies:string[]):Response{
 const headers=new Headers({...privateResponseHeaders,Location:path});
 for(const value of cookies)headers.append("Set-Cookie",value);
 return new Response(null,{status:303,headers});
}
async function boundedJson(req:Request):Promise<unknown>{
 if(req.headers.get("content-type")?.split(";")[0].trim()!=="application/json")throw Error("AUTH_BODY");
 const reader=req.body?.getReader();if(!reader)throw Error("AUTH_BODY");
 const chunks:Uint8Array[]=[];let length=0;
 try{while(true){const item=await reader.read();if(item.done)break;length+=item.value.byteLength;if(length>4096){await reader.cancel();throw Error("AUTH_BODY");}chunks.push(item.value);}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
// Candidate existing-user email link flow only. No account creation or mail
// delivery is activated. Injected transport is used by synthetic witnesses.
export class SupabaseAuthActions implements AuthProviderActions{
 private readonly key:string;private readonly fetcher:typeof fetch;private readonly origin:string;
 constructor(key:string,fetcher:typeof fetch,origin:string){
  if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)||new URL(origin).origin!==origin||!origin.startsWith("https://"))throw Error("AUTH_CONFIG");
  this.key=key;this.fetcher=fetcher;this.origin=origin;
 }
 async begin(input:LoginInput):Promise<boolean>{
  try{
   const cb=new URL(input.callbackUrl);
   if(!validEmail(input.email)||!handle(input.challenge)||cb.origin!==this.origin||cb.pathname!=="/auth/callback"||!handle(cb.searchParams.get("state"))||[...cb.searchParams.keys()].length!==1||cb.hash)return false;
   const url=new URL(devAuthOrigin+"/auth/v1/otp");url.searchParams.set("redirect_to",cb.href);
   const r=await this.fetcher(url,{method:"POST",headers:{apikey:this.key,"Content-Type":"application/json"},body:JSON.stringify({email:input.email,create_user:false,code_challenge:input.challenge,code_challenge_method:"s256"}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
   return r.ok;
  }catch{return false;}
 }
 async logout(access:string):Promise<boolean>{
  if(!token(access))return false;
  try{const r=await this.fetcher(devAuthOrigin+"/auth/v1/logout?scope=local",{method:"POST",headers:{apikey:this.key,Authorization:"Bearer "+access},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});return r.ok;}catch{return false;}
 }
}
type Sessions=Pick<ServerSessionCoordinator,"begin"|"complete"|"accessForServer"|"clearLocal">;
type Identity=Pick<ServerIdentityBoundary,"execute">;
export function createAuthHandlers(origin:string,sessions:Sessions,identity:Identity,provider:AuthProviderActions,admit?:LoginAdmission){
 const site=new URL(origin);if(site.protocol!=="https:"||site.origin!==origin||site.username||site.password)throw Error("AUTH_ORIGIN");
 return async (req:Request):Promise<Response>=>{
  const url=new URL(req.url);if(url.origin!==origin)return reply(403,{ok:false});
  const rawCookie=req.headers.get("cookie");
  const session=cookie(rawCookie,sessionCookie),flow=cookie(rawCookie,flowCookie);
  if(rawCookie&&((rawCookie.split(";").some(x=>x.trim().startsWith(sessionCookie+"="))&&!session)||(rawCookie.split(";").some(x=>x.trim().startsWith(flowCookie+"="))&&!flow)))return reply(403,{ok:false});
  const mutation=()=>allowMutation(req.method,req.headers.get("origin"),req.headers.get("sec-fetch-site"),origin);
  try{
   if(url.pathname==="/auth/begin"){
    if(!mutation()||session||url.search)return reply(403,{ok:false});
    let body:unknown;try{body=await boundedJson(req);}catch{return reply(400,{ok:false});}
    if(typeof body!=="object"||body===null||Array.isArray(body)||Object.keys(body).length!==1||!("email" in body)||!validEmail(body.email))return reply(400,{ok:false});
    if(admit&&!await admit(body.email))return reply(429,{ok:false});
    const start=await sessions.begin();
    const cb=new URL(origin+"/auth/callback");cb.searchParams.set("state",start.state);
    // Generic response avoids distinguishing existing and unknown accounts.
    await provider.begin({email:body.email,challenge:start.challenge,callbackUrl:cb.href});
    // Same status, body and cookie shape even when provider denies an email.
    return reply(202,{ok:true},[start.cookie]);
   }
   if(url.pathname==="/auth/callback"){
    if(req.method!=="GET"||session||(req.headers.has("sec-fetch-mode")&&req.headers.get("sec-fetch-mode")!=="navigate")||(req.headers.has("sec-fetch-dest")&&req.headers.get("sec-fetch-dest")!=="document")||url.searchParams.getAll("state").length!==1||url.searchParams.getAll("code").length!==1||[...url.searchParams.keys()].length!==2||!flow)return reply(403,{ok:false});
    const result=await sessions.complete(flow,url.searchParams.get("state"),url.searchParams.get("code"));
    if(!result)return reply(403,{ok:false},[opaqueCookie(flowCookie,null)]);
    return redirect("/auth/landing",[result.cookie,result.clearFlow]);
   }
   if(url.pathname==="/auth/session"){
    if(req.method!=="GET"||url.search||!session)return reply(401,{ok:false});
    const access=await sessions.accessForServer(session);if(!access)return reply(401,{ok:false});
    const result=await identity.execute(access,{kind:"session"});
    if(!result.ok||!("principal" in result)||!["management","artist","customer"].includes(result.principal.kind))return reply(403,{ok:false});
    return reply(200,{ok:true,role:result.principal.kind});
   }
   if(url.pathname==="/auth/logout"){
    if(!mutation()||url.search)return reply(403,{ok:false});
    if(!session)return reply(200,{ok:true,providerConfirmed:false},[opaqueCookie(sessionCookie,null),opaqueCookie(flowCookie,null)]);
    const access=await sessions.accessForServer(session);
    // Local durable revocation first; external failure cannot undo it.
    const clear=await sessions.clearLocal(session);
    const confirmed=access?await provider.logout(access):false;
    return reply(200,{ok:true,providerConfirmed:confirmed},[clear,opaqueCookie(flowCookie,null)]);
   }
   return reply(404,{ok:false});
  }catch{return reply(503,{ok:false});}
 };
}
