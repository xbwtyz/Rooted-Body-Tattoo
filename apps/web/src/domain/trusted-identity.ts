// KG-01–04: trusted provider-independent identity simulation.
// Evidence references are synthetic verifier inputs, NOT credentials, cookies or bearer tokens.
// Never expose this class or construct its verifier from client-controlled records.
import {isId,isInstant,isCustomer,isArtist,isBooking} from "./contracts.ts";
import type {AccountStatus,Artist,Customer,Booking} from "./contracts.ts";
import {decide} from "./authorization.ts";
import type {Principal} from "./authorization.ts";
import {denseArray} from "./intake.ts";

type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const copy=<T>(v:T):T=>structuredClone(v);
const email=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const status=(v:unknown):v is AccountStatus=>v==="active"||v==="invited"||v==="deactivated";
type RoleBinding=Readonly<{kind:"management"}|{kind:"artist";artistId:string}|{kind:"customer";customerId:string}>;
export type IdentityAccount=Readonly<{id:string;subject:string|null;status:AccountStatus;binding:RoleBinding}>;
export type IdentityEvidence=Readonly<{subject:string;email:string;emailVerified:true;issuedAt:string;expiresAt:string;sessionId:string;
 purpose:"session"|"artist-invitation"|"customer-claim";targetId:string|null}>;
export interface TrustedIdentityVerifier {
 // Only verified, live evidence may be returned. Revoked/missing provider sessions return null.
 // A purpose-specific claim must attest the invitation/customer record, not just an email.
 verify(reference:string,now:string):unknown;
}
export type ArtistInvitation=Readonly<{id:string;accountId:string;artistId:string;email:string;issuedBy:string;issuedAt:string;expiresAt:string;usedAt:string|null;revokedAt:string|null}>;
type Audit=Readonly<{revision:number;at:string;actorAccountId:string;action:"artist.invite"|"artist.accept"|"artist.deactivate"|"customer.link";targetAccountId:string;targetId:string}>;
export type IdentitySeed=Readonly<{now:string;accounts:readonly IdentityAccount[];artists:readonly Artist[];customers:readonly Customer[];bookings:readonly Booking[]}>;
export type IdentitySnapshot=Readonly<{revision:number;now:string;accounts:readonly IdentityAccount[];artists:readonly Artist[];customers:readonly Customer[];bookings:readonly Booking[];invitations:readonly ArtistInvitation[];resolutionFlags:readonly string[];audit:readonly Audit[]}>;
type Result=Readonly<{ok:true;revision:number}>|Readonly<{ok:false;reason:"DENIED"|"STALE_IDENTITY"|"INVALID_TIME"|"INVALID_REQUEST"|"CONFLICT"}>;
const fail=(reason:Extract<Result,{ok:false}>["reason"]):Result=>({ok:false,reason});
const unique=<T>(xs:readonly T[])=>new Set(xs).size===xs.length;
const binding=(v:unknown):v is RoleBinding=>obj(v)&&(v.kind==="management"||v.kind==="artist"&&isId(v.artistId)||v.kind==="customer"&&isId(v.customerId));
function validAccount(v:unknown):v is IdentityAccount{
 return obj(v)&&isId(v.id)&&status(v.status)&&binding(v.binding)&&(v.subject===null||isId(v.subject))
  &&(v.status==="invited"?v.subject===null:v.status!=="active"||v.subject!==null);
}
function evidence(v:unknown,now:string,purpose:IdentityEvidence["purpose"],target:string|null):v is IdentityEvidence{
 return obj(v)&&isId(v.subject)&&isId(v.sessionId)&&email(v.email)&&v.emailVerified===true&&
  isInstant(v.issuedAt)&&isInstant(v.expiresAt)&&v.issuedAt<=now&&now<v.expiresAt&&
  v.purpose===purpose&&v.targetId===target;
}
function validSeed(v:unknown):v is IdentitySeed{
 if(!obj(v)||!isInstant(v.now)||!denseArray(v.accounts)||!v.accounts.every(validAccount)||
 !denseArray(v.artists)||!v.artists.every(isArtist)||!denseArray(v.customers)||!v.customers.every(isCustomer)||
 !denseArray(v.bookings)||!v.bookings.every(isBooking))return false;
 const accounts=v.accounts,artists=v.artists,customers=v.customers;
 if(!unique(accounts.map(x=>x.id))||!unique(accounts.flatMap(x=>x.subject===null?[]:[x.subject]))||
 !unique(artists.map(x=>x.id))||!unique(customers.map(x=>x.id))||!unique(v.bookings.map(x=>x.id)))return false;
 if(!accounts.every(a=>{
  const b=a.binding;
  if(b.kind==="management")return a.status!=="invited";
  if(b.kind==="artist")return artists.some(x=>x.id===b.artistId&&x.accountId===a.id&&x.status===a.status);
  return a.status!=="invited"&&customers.some(x=>x.id===b.customerId&&x.accountId===a.id);
 }))return false;
 return artists.every(x=>accounts.some(a=>a.id===x.accountId&&a.binding.kind==="artist"&&a.binding.artistId===x.id&&a.status===x.status))&&
 customers.every(x=>x.accountId===null||accounts.some(a=>a.id===x.accountId&&a.binding.kind==="customer"&&a.binding.customerId===x.id))&&
 v.bookings.every(x=>artists.some(a=>a.id===x.artistId)&&customers.some(c=>c.id===x.customerId));
}

function validSnapshot(value:unknown):value is IdentitySnapshot{
 if(!obj(value)||!validSeed(value))return false;
 const s=value as IdentitySeed & Obj;
 const revision=s.revision;
 if(typeof revision!=="number"||!Number.isSafeInteger(revision)||revision<0||
  !denseArray(s.invitations)||!denseArray(s.audit)||!denseArray(s.resolutionFlags)||
  s.audit.length!==revision)return false;
 const invitations=s.invitations, audit=s.audit, flags=s.resolutionFlags;
 if(!invitations.every((i):i is ArtistInvitation=>{
  if(!obj(i)||!isId(i.id)||!isId(i.accountId)||!isId(i.artistId)||!email(i.email)||!isId(i.issuedBy)||
   !isInstant(i.issuedAt)||!isInstant(i.expiresAt)||i.issuedAt>s.now||
   Date.parse(i.expiresAt)-Date.parse(i.issuedAt)!==72*3600000||
   !(i.usedAt===null||isInstant(i.usedAt)&&i.usedAt>=i.issuedAt&&i.usedAt<i.expiresAt&&i.usedAt<=s.now)||
   !(i.revokedAt===null||isInstant(i.revokedAt)&&i.revokedAt>=i.issuedAt&&i.revokedAt<=s.now)||
   i.usedAt!==null&&i.revokedAt!==null)return false;
  const account=s.accounts.find(a=>a.id===i.accountId);
  return !!account&&account.binding.kind==="artist"&&account.binding.artistId===i.artistId&&
   s.accounts.some(a=>a.id===i.issuedBy&&a.binding.kind==="management")&&
   (i.usedAt!==null?account.subject!==null&&account.status!=="invited":
    i.revokedAt!==null?account.status==="deactivated":account.status==="invited");
 }))return false;
 if(!unique(invitations.map(i=>i.id))||!unique(invitations.map(i=>i.accountId)))return false;
 if(!audit.every((a,index):a is Audit=>obj(a)&&a.revision===index+1&&isInstant(a.at)&&a.at<=s.now&&
  isId(a.actorAccountId)&&isId(a.targetAccountId)&&isId(a.targetId)&&
  s.accounts.some(x=>x.id===a.actorAccountId)&&s.accounts.some(x=>x.id===a.targetAccountId)&&
  (a.action==="artist.invite"||a.action==="artist.accept"||a.action==="artist.deactivate"||a.action==="customer.link")))return false;
 if(audit.some((a,index)=>index>0&&audit[index-1].at>a.at))return false;
 for(const i of invitations){
  const events=audit.filter(a=>obj(a)&&a.targetAccountId===i.accountId&&a.targetId===i.artistId);
  if(!events.some(a=>a.action==="artist.invite"&&a.at===i.issuedAt&&a.actorAccountId===i.issuedBy)||
   (i.usedAt!==null)!==events.some(a=>a.action==="artist.accept"&&a.at===i.usedAt)||
   (i.revokedAt!==null&&!events.some(a=>a.action==="artist.deactivate"&&a.at===i.revokedAt)))return false;
 }
 if(!flags.every(x=>isId(x)&&s.bookings.some(b=>b.id===x))||!unique(flags))return false;
 return true;
}

function principal(a:IdentityAccount):Principal{
 const b=a.binding;
 if(b.kind==="artist")return {kind:"artist",accountId:a.id,artistId:b.artistId,status:a.status};
 if(b.kind==="customer")return {kind:"customer",accountId:a.id,customerId:b.customerId,status:a.status};
 return {kind:"management",accountId:a.id,status:a.status};
}
export class TrustedIdentityDirectory {
 private state:IdentitySnapshot;
 private readonly verifier:TrustedIdentityVerifier;
 constructor(seed:unknown,verifier:TrustedIdentityVerifier){
  if(!validSeed(seed)||!verifier||typeof verifier.verify!=="function")throw new Error("INVALID_IDENTITY_SEED");
  this.state=copy({...seed,revision:0,invitations:[],resolutionFlags:[],audit:[]});
  this.verifier=verifier;
 }

 // Server persistence only: restore a complete authoritative snapshot, not a seed.
 // Historical identity evidence must survive process restart.
 static restore(snapshot:unknown,verifier:TrustedIdentityVerifier):TrustedIdentityDirectory{
  const s=copy(snapshot);
  if(!validSnapshot(s))throw new Error("INVALID_IDENTITY_SNAPSHOT");
  const directory=new TrustedIdentityDirectory(s,verifier);
  directory.state=copy(s);
  return directory;
 }
 snapshot():IdentitySnapshot{return copy(this.state);}
 private verify(reference:unknown,now:string,purpose:IdentityEvidence["purpose"],target:string|null):IdentityEvidence|null{
  if(!isId(reference)||!isInstant(now)||now<this.state.now)return null;
  try{
   const revision=this.state.revision;
   const proof=this.verifier.verify(reference,now);
   // A trusted adapter callback may be reentrant; never use evidence from a
   // different authority revision or a clock that advanced during verification.
   return revision===this.state.revision&&now>=this.state.now&&evidence(proof,now,purpose,target)?copy(proof):null;
  }catch{return null;}
 }
 private sessionAccount(reference:unknown,now:string):IdentityAccount|null{
  const proof=this.verify(reference,now,"session",null);
  return proof?this.state.accounts.find(a=>a.subject===proof.subject&&a.status==="active")??null:null;
 }
 resolve(reference:unknown,now:string):Principal|null{
  const a=this.sessionAccount(reference,now);return a?principal(a):null;
 }
 private preflight(expected:unknown,now:unknown):Result|null{
  if(!isInstant(now)||now<this.state.now)return fail("INVALID_TIME");
  if(expected!==this.state.revision||this.state.revision===Number.MAX_SAFE_INTEGER)return fail("STALE_IDENTITY");
  return null;
 }
 private commit(now:string,change:Partial<IdentitySnapshot>,audit:Omit<Audit,"at"|"revision">):Result{
  const revision=this.state.revision+1;
  this.state=copy({...this.state,...change,now,revision,audit:[...this.state.audit,{...audit,at:now,revision}]});
  return {ok:true,revision};
 }
 // The management actor comes from a verified session, not a caller's role or account ID.
 // Artist creation is an invited unpublished profile supplied by the trusted admin adapter.
 inviteArtist(expected:unknown,now:string,managerReference:unknown,input:unknown):Result{
  const err=this.preflight(expected,now);if(err)return err;
  const manager=this.sessionAccount(managerReference,now);
  if(!manager||decide(principal(manager),"artist.invite",{kind:"studio"},now)!=="allow-intent")return fail("DENIED");
  if(!obj(input)||!isId(input.id)||!email(input.email)||!isArtist(input.artist)||input.artist.status!=="invited"||input.artist.published)return fail("INVALID_REQUEST");
  const artist=input.artist,id=input.id,address=input.email;
  if(this.state.accounts.some(a=>a.id===artist.accountId)||this.state.artists.some(a=>a.id===artist.id)||
   this.state.invitations.some(i=>i.id===id||i.email===address&&i.usedAt===null&&i.revokedAt===null&&now<i.expiresAt))return fail("CONFLICT");
  const end=new Date(Date.parse(now)+72*3600000);
  if(!Number.isFinite(end.getTime())||!isInstant(end.toISOString()))return fail("INVALID_TIME");
  const invite:ArtistInvitation={id,accountId:artist.accountId,artistId:artist.id,email:address,issuedBy:manager.id,issuedAt:now,expiresAt:end.toISOString(),usedAt:null,revokedAt:null};
  const account:IdentityAccount={id:artist.accountId,subject:null,status:"invited",binding:{kind:"artist",artistId:artist.id}};
  return this.commit(now,{accounts:[...this.state.accounts,account],artists:[...this.state.artists,artist],invitations:[...this.state.invitations,invite]},
   {actorAccountId:manager.id,action:"artist.invite",targetAccountId:account.id,targetId:artist.id});
 }
 // Invitation ID alone is insufficient. The trusted verifier binds verified email AND purpose/target.
 acceptArtist(expected:unknown,now:string,reference:unknown,invitationId:unknown):Result{
  const err=this.preflight(expected,now);if(err)return err;
  if(!isId(invitationId))return fail("DENIED");
  const i=this.state.invitations.find(x=>x.id===invitationId);
  const proof=this.verify(reference,now,"artist-invitation",invitationId);
  if(!proof||!i||i.usedAt!==null||i.revokedAt!==null||now<i.issuedAt||now>=i.expiresAt||proof.email!==i.email)return fail("DENIED");
  const a=this.state.accounts.find(x=>x.id===i.accountId);
  const artist=this.state.artists.find(x=>x.id===i.artistId);
  if(!a||!artist||a.status!=="invited"||a.subject!==null||artist.status!=="invited"||
   this.state.accounts.some(x=>x.subject===proof.subject))return fail("DENIED");
  return this.commit(now,{accounts:this.state.accounts.map(x=>x.id===a.id?{...x,subject:proof.subject,status:"active"}:x),
   artists:this.state.artists.map(x=>x.id===artist.id?{...x,status:"active"}:x),
   invitations:this.state.invitations.map(x=>x.id===i.id?{...x,usedAt:now}:x)},
   {actorAccountId:a.id,action:"artist.accept",targetAccountId:a.id,targetId:artist.id});
 }
 // Explicit trusted claim of the particular pre-existing guest customer record.
 // Email equality alone never discovers, merges or links a customer account.
 linkCustomer(expected:unknown,now:string,reference:unknown,customerId:unknown,accountId:unknown):Result{
  const err=this.preflight(expected,now);if(err)return err;
  if(!isId(customerId)||!isId(accountId))return fail("DENIED");
  const p=this.verify(reference,now,"customer-claim",customerId);
  const c=this.state.customers.find(x=>x.id===customerId);
  if(!p||!c||c.accountId!==null||c.email!==p.email||this.state.accounts.some(a=>a.id===accountId||a.subject===p.subject))return fail("DENIED");
  const a:IdentityAccount={id:accountId,subject:p.subject,status:"active",binding:{kind:"customer",customerId}};
  return this.commit(now,{accounts:[...this.state.accounts,a],customers:this.state.customers.map(x=>x.id===c.id?{...x,accountId}:x)},
   {actorAccountId:a.id,action:"customer.link",targetAccountId:a.id,targetId:c.id});
 }
 // No calendar mutation. Preserve all booking records and flag outstanding ones.
 deactivateArtist(expected:unknown,now:string,managerReference:unknown,artistId:unknown,beforeCommit?:()=>boolean):Result{
  const err=this.preflight(expected,now);if(err)return err;
  const manager=this.sessionAccount(managerReference,now);
  const artist=this.state.artists.find(x=>x.id===artistId);
  if(!manager||!artist||decide(principal(manager),"artist.deactivate",{kind:"artist",artist},now)!=="allow-intent")return fail("DENIED");
  // Trusted synchronous caller may guard a coupled workspace revision. No I/O
  // or caller-controlled callback. Recheck our own CAS after the guard as well.
  if(beforeCommit){
   try{if(beforeCommit()!==true)return fail("STALE_IDENTITY");}catch{return fail("STALE_IDENTITY");}
   const stale=this.preflight(expected,now);if(stale)return stale;
  }
  const outstanding=this.state.bookings.filter(b=>b.artistId===artist.id&&!["completed","canceled","declined","expired"].includes(b.status)).map(b=>b.id);
  return this.commit(now,{accounts:this.state.accounts.map(a=>a.id===artist.accountId?{...a,status:"deactivated"}:a),
   artists:this.state.artists.map(x=>x.id===artist.id?{...x,status:"deactivated"}:x),
   invitations:this.state.invitations.map(i=>i.accountId===artist.accountId&&i.usedAt===null&&i.revokedAt===null?{...i,revokedAt:now}:i),
   resolutionFlags:[...new Set([...this.state.resolutionFlags,...outstanding])]},
   {actorAccountId:manager.id,action:"artist.deactivate",targetAccountId:artist.accountId,targetId:artist.id});
 }
}
