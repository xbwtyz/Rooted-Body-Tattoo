// D-082: server-side, provider-independent authentication boundary.
// No live token parsing, provider connection, public endpoint or credentials.
import {isId,isInstant} from "../domain/contracts.ts";
import {decide} from "../domain/authorization.ts";
import type {Principal,Decision} from "../domain/authorization.ts";
import type {TrustedIdentityDirectory,IdentityEvidence} from "../domain/trusted-identity.ts";
if(typeof window!=="undefined")throw new Error("SERVER_IDENTITY_ONLY");
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const email=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const reference="server-verified-evidence";
export const serverEvidenceReference=reference;
export type VerifiedIdentitySession=Readonly<{issuer:string;audience:"authenticated";anonymous:false;subject:string;sessionId:string;email:string;emailVerified:true;issuedAt:string;expiresAt:string}>;
type Purpose="artist-invitation"|"customer-claim";
export interface IdentityProviderVerifier {
 // Must verify signature/issuer/audience AND authoritative verified-email state.
 // Never decode and trust an unsigned client token, user_metadata, or role claim.
 verify(credential:string):Promise<unknown>;
}
export interface IdentityAuthorityTransaction {
 // All reads and writes below occur in ONE trusted transaction, with locks/CAS
 // covering current session/account, claim, target and coupled identity revision.
 // Missing provider session, local revocation or inconsistent state => null.
 currentSession(sessionId:string):unknown;
 claim(purpose:Purpose,targetId:string,sessionId:string):unknown;
 // Must hydrate authoritative directory state, bind ONLY supplied verified
 // evidence to serverEvidenceReference, and persist mutations atomically.
 // This adapter is deliberately not connected to the hosted database yet.
 directoryFor(evidence:IdentityEvidence):TrustedIdentityDirectory;
 // Authoritative target lookup, not user-supplied objects.
 target(action:string,targetId:string):unknown;
 consumeClaim(id:string,at:string):boolean;
}
export interface IdentityAuthorityStore {
 // Transaction must roll back all changes if callback throws, and not expose
 // results until commit. No automatic retry with stale provider evidence.
 transaction<T>(work:(tx:IdentityAuthorityTransaction)=>T,session?:VerifiedIdentitySession):Promise<T>;
}
type LifecycleResult=ReturnType<TrustedIdentityDirectory["inviteArtist"]>;
type Result=LifecycleResult|Readonly<{ok:true;principal:Principal}>|Readonly<{ok:true;decision:Decision}>;
const denied=():LifecycleResult=>({ok:false,reason:"DENIED"});
function verified(v:unknown,issuer:string,now:string):v is VerifiedIdentitySession{
 return obj(v)&&v.issuer===issuer&&v.audience==="authenticated"&&v.anonymous===false&&uuid(v.subject)&&uuid(v.sessionId)&&email(v.email)&&v.emailVerified===true&&isInstant(v.issuedAt)&&isInstant(v.expiresAt)&&v.issuedAt<=now&&now<v.expiresAt;
}
function validSession(v:unknown,p:VerifiedIdentitySession,now:string):v is {expiresAt:string;issuedAt:string}{
 return obj(v)&&v.issuer===p.issuer&&v.sessionId===p.sessionId&&v.subject===p.subject&&v.revokedAt===null&&v.active===true&&isInstant(v.issuedAt)&&isInstant(v.expiresAt)&&v.issuedAt<=p.issuedAt&&now<v.expiresAt;
}
type Claim=Readonly<{id:string;issuedAt:string;expiresAt:string}>;
function validClaim(v:unknown,p:VerifiedIdentitySession,purpose:Purpose,targetId:string,now:string):v is Claim{
 return obj(v)&&isId(v.id)&&v.purpose===purpose&&v.targetId===targetId&&v.subject===p.subject&&v.sessionId===p.sessionId&&v.email===p.email&&v.consumedAt===null&&v.revokedAt===null&&isInstant(v.issuedAt)&&isInstant(v.expiresAt)&&v.issuedAt<=now&&now<v.expiresAt;
}
export class ServerIdentityBoundary {
 private readonly issuer:string;
 private readonly provider:IdentityProviderVerifier;
 private readonly store:IdentityAuthorityStore;
 private readonly clock:()=>string;
 constructor(issuer:string,provider:IdentityProviderVerifier,store:IdentityAuthorityStore,clock:()=>string){
  const url=new URL(issuer);
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/auth/v1"||url.href!==issuer)throw new Error("INVALID_IDENTITY_ISSUER");
  this.issuer=issuer;this.provider=provider;this.store=store;this.clock=clock;
 }
 // Internal server contract. Never expose this as a generic client action route.
 // Caller may request a lifecycle command or target ID, never supply principal,
 // claim evidence, current time, transaction callback or resource object.
 async execute(credential:unknown,input:unknown):Promise<Result>{
  if(typeof credential!=="string"||credential.length===0||credential.length>8192)return denied();
  let admitted:unknown;
  try{admitted=structuredClone(input);}catch{return denied();}
  const command=admitted;
  if(!obj(command)||typeof command.kind!=="string"||!["session","authorize","invite","accept","link","deactivate"].includes(command.kind))return denied();
  try{
   const proof:unknown=structuredClone(await this.provider.verify(credential));
   if(!verified(proof,this.issuer,this.clock()))return denied();
   return await this.store.transaction((tx):Result=>{
    const now=this.clock();
    if(!isInstant(now)||!verified(proof,this.issuer,now))return denied();
    const live=tx.currentSession(proof.sessionId);
    if(!validSession(live,proof,now))return denied();
    const purpose:IdentityEvidence["purpose"]=command.kind==="accept"?"artist-invitation":command.kind==="link"?"customer-claim":"session";
    const targetId=purpose==="artist-invitation"?command.invitationId:purpose==="customer-claim"?command.customerId:null;
    let claim:Claim|null=null;
    if(purpose!=="session"){
     if(!isId(targetId))return denied();
     const c=tx.claim(purpose,targetId,proof.sessionId);
     if(!validClaim(c,proof,purpose,targetId,now))return denied();
     claim=c;
    }
    const issuedAt=claim&&claim.issuedAt>proof.issuedAt?claim.issuedAt:proof.issuedAt;
    const expiresAt=[proof.expiresAt,live.expiresAt,...(claim?[claim.expiresAt]:[])].sort()[0];
    const evidence:IdentityEvidence={subject:proof.subject,email:proof.email,emailVerified:true,sessionId:proof.sessionId,issuedAt,expiresAt,purpose,targetId:purpose==="session"?null:targetId as string};
    const directory=tx.directoryFor(evidence);
    if(purpose==="session"){
     const principal=directory.resolve(reference,now);
     if(!principal)return denied();
     switch(command.kind){
      case "session":return {ok:true,principal};
      case "authorize":{
       if(typeof command.action!=="string"||!isId(command.targetId))return denied();
       return {ok:true,decision:decide(principal,command.action,tx.target(command.action,command.targetId),now)};
      }
      case "invite":return directory.inviteArtist(command.expected,now,reference,command.invitation);
      case "deactivate":return directory.deactivateArtist(command.expected,now,reference,command.artistId);
      default:return denied();
     }
    }
    const result=purpose==="artist-invitation"
     ?directory.acceptArtist(command.expected,now,reference,targetId)
     :directory.linkCustomer(command.expected,now,reference,targetId,command.accountId);
    // Claim consumption and identity transition must commit or roll back together.
    if(result.ok&&(!claim||!tx.consumeClaim(claim.id,now)))throw new Error("IDENTITY_CLAIM_CONFLICT");
    return result;
   },proof);
  }catch{return denied();}
 }
}
