// LI-03/04: server-only Supabase verifier adapter; no SDK instance or credentials wired.
// getClaims must be the trusted SDK cryptographic verifier, getUser the remote
// authenticated lookup. A decoded JWT or caller-supplied object is not a verifier.
import type {IdentityProviderVerifier} from "./identity-boundary.ts";
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
type Obj=Record<string,unknown>;
const obj=(x:unknown):x is Obj=>typeof x==="object"&&x!==null&&!Array.isArray(x);
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const instant=(x:unknown):string|null=>{
 if(typeof x!=="number"||!Number.isSafeInteger(x)||x<0)return null;
 const d=new Date(x*1000);return Number.isFinite(d.getTime())?d.toISOString():null;
};
export interface SupabaseVerificationClient {
 getClaims(token:string):Promise<unknown>;
 getUser(token:string):Promise<unknown>;
}
export class SupabaseIdentityVerifier implements IdentityProviderVerifier {
 private readonly issuer:string;
 private readonly client:SupabaseVerificationClient;
 constructor(issuer:string,client:SupabaseVerificationClient){
  this.issuer=issuer;this.client=client;
  const url=new URL(issuer);
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/auth/v1"||url.href!==issuer)throw Error("INVALID_IDENTITY_ISSUER");
 }
 async verify(token:string):Promise<unknown>{
  if(typeof token!=="string"||!token||token.length>8192)return null;
  try{
   const verified=await this.client.getClaims(token);
   if(!obj(verified)||verified.error||!obj(verified.data)||!obj(verified.data.claims))return null;
   const c=structuredClone(verified.data.claims);
   if(c.iss!==this.issuer||c.aud!=="authenticated"||c.is_anonymous!==false||!uuid(c.sub)||!uuid(c.session_id)||typeof c.email!=="string")return null;
   const issuedAt=instant(c.iat),expiresAt=instant(c.exp);
   if(!issuedAt||!expiresAt||issuedAt>=expiresAt)return null;
   const remote=await this.client.getUser(token);
   if(!obj(remote)||remote.error||!obj(remote.data)||!obj(remote.data.user))return null;
   const u=remote.data.user;
   if(u.id!==c.sub||u.email!==c.email||u.is_anonymous!==false||typeof u.email_confirmed_at!=="string"||
     !Number.isFinite(Date.parse(u.email_confirmed_at)))return null;
   // Role and app/user metadata are deliberately ignored. The local transaction
   // independently verifies session existence/revocation and current account.
   return {issuer:this.issuer,audience:"authenticated",anonymous:false,subject:c.sub,sessionId:c.session_id,email:c.email,emailVerified:true,issuedAt,expiresAt};
  }catch{return null;}
 }
}
// LI-05: operator-only bootstrap proposal validation, never invoked by a route.
// No account creation. Actual bootstrap must be separately approved and locked.
export function managementBootstrapCandidate(approved:unknown,verified:unknown,existingAccounts:number):boolean{
 if(existingAccounts!==0||!obj(approved)||!obj(verified))return false;
 return approved.kind==="management-bootstrap"&&uuid(approved.subject)&&
  typeof approved.email==="string"&&approved.email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(approved.email)&&
  verified.subject===approved.subject&&verified.email===approved.email&&verified.emailVerified===true&&verified.anonymous===false;
}
