// KG-05–07. Private, synthetic lifecycle; no public endpoint, email or bearer credentials.
// Reference verification and ID allocation belong to trusted adapters. Never treat a
// link/session record ID or a caller-supplied proof object as authentication.
import {isId,isInstant,isBooking} from "./contracts.ts";
import type {Booking} from "./contracts.ts";
import {denseArray} from "./intake.ts";
import {guestScopes,isCustomerAccessSeed,resolveCustomerAccess} from "./guest-access.ts";
import type {GuestScope,CustomerAccessSeed,AccessGrant,AccessContext} from "./guest-access.ts";
import type {TrustedIdentityDirectory} from "./trusted-identity.ts";

type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const copy=<T>(v:T):T=>structuredClone(v);
const unique=<T>(xs:readonly T[])=>new Set(xs).size===xs.length;
const scope=(v:unknown):v is GuestScope=>typeof v==="string"&&(guestScopes as readonly string[]).includes(v);
const scopes=(v:unknown):v is readonly GuestScope[]=>denseArray(v)&&v.length>0&&v.every(scope)&&unique(v);
const email=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const minutes=(v:unknown,max:number):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=1&&v<=max;
const addMinutes=(now:string,n:number):string|null=>{
 const d=new Date(Date.parse(now)+n*60000);
 if(!Number.isFinite(d.getTime()))return null;
 const s=d.toISOString();return isInstant(s)?s:null;
};
export const GUEST_LINK_MINUTES=30;
export const GUEST_SESSION_MAX_MINUTES=1440;
type Entitlement=Readonly<{bookingId:string;scopes:readonly GuestScope[]}>;
const isEntitlement=(v:unknown):v is Entitlement=>obj(v)&&isId(v.bookingId)&&scopes(v.scopes);
export type PassageSeed=Readonly<{now:string;access:CustomerAccessSeed;bookings:readonly Booking[];entitlements:readonly Entitlement[];
 policy:Readonly<{sessionMinutes:number;recoveryCooldownMinutes:number}>}>;
export type LinkRecord=Readonly<{id:string;bookingId:string;customerId:string;email:string;scopes:readonly GuestScope[];issuedAt:string;expiresAt:string;usedAt:string|null;revokedAt:string|null}>;
export type SessionRecord=AccessGrant&Readonly<{linkId:string}>;
export type GuestProof=Readonly<{kind:"link"|"session";recordId:string;bookingId:string;customerId:string;linkId:string;
 issuedAt:string;expiresAt:string;verified:true}>;
export interface TrustedGuestVerifier {
 // Must verify possession and purpose of opaque credentials, NOT merely record IDs.
 // Return null for revoked, invalid or missing evidence. Fixture implementation only.
 verify(reference:string,now:string):unknown;
}
type DeliveryIntent=Readonly<{linkId:string;destination:string;at:string}>;
type Audit=Readonly<{revision:number;at:string;action:"link.issue"|"link.redeem"|"session.revoke"|"booking.revoke";bookingId:string;recordId:string;actorAccountId:string|null}>;
export type PassageSnapshot=Readonly<{revision:number;now:string;links:readonly LinkRecord[];sessions:readonly SessionRecord[];
 deliveries:readonly DeliveryIntent[];blockedBookings:readonly string[];audit:readonly Audit[]}>;
type Result=Readonly<{ok:true;revision:number}>|Readonly<{ok:false;reason:"DENIED"|"STALE_PASSAGE"|"INVALID_TIME"}>;
type Gate=Readonly<{kind:"allowed";context:AccessContext}>|Readonly<{kind:"denied"|"step-up-required"}>;
const fail=(reason:Extract<Result,{ok:false}>["reason"]):Result=>({ok:false,reason});
const ack=()=>({accepted:true as const,message:"If access is available, recovery instructions will be sent."});
const denied=():Gate=>({kind:"denied"});
function validSeed(v:unknown):v is PassageSeed{
 if(!obj(v)||!isInstant(v.now)||!isCustomerAccessSeed(v.access)||!denseArray(v.bookings)||!v.bookings.every(isBooking)||
  !denseArray(v.entitlements)||!v.entitlements.every(isEntitlement)||
  !obj(v.policy)||!minutes(v.policy.sessionMinutes,GUEST_SESSION_MAX_MINUTES)||
  !minutes(v.policy.recoveryCooldownMinutes,GUEST_LINK_MINUTES)||v.policy.sessionMinutes>v.access.policy.maximumGrantMinutes)return false;
 const bookings=v.bookings,access=v.access;
 return unique(bookings.map(b=>b.id))&&unique(v.entitlements.map(e=>e.bookingId))&&
  bookings.every(b=>access.customers.some(c=>c.id===b.customerId))&&
  v.entitlements.every(e=>bookings.some(b=>b.id===e.bookingId));
}
function proofValid(v:unknown,now:string,kind:GuestProof["kind"]):v is GuestProof{
 return obj(v)&&v.kind===kind&&v.verified===true&&isId(v.recordId)&&isId(v.bookingId)&&isId(v.customerId)&&isId(v.linkId)&&
  isInstant(v.issuedAt)&&isInstant(v.expiresAt)&&v.issuedAt<=now&&now<v.expiresAt;
}
export class PrivatePassage {
 private readonly seed:PassageSeed;
 private readonly verifier:TrustedGuestVerifier;
 private readonly identities:Pick<TrustedIdentityDirectory,"resolve">;
 private state:PassageSnapshot;
 constructor(seed:unknown,verifier:TrustedGuestVerifier,identities:Pick<TrustedIdentityDirectory,"resolve">){
  if(!validSeed(seed)||!verifier||typeof verifier.verify!=="function"||!identities||typeof identities.resolve!=="function")
   throw new Error("INVALID_PASSAGE_SEED");
  this.seed=copy(seed);this.verifier=verifier;this.identities=identities;
  this.state={revision:0,now:seed.now,links:[],sessions:[],deliveries:[],blockedBookings:[],audit:[]};
 }
 // Private diagnostic snapshot, never a public recovery response.
 snapshot():PassageSnapshot{return copy(this.state);}
 private preflight(expected:unknown,now:unknown):Result|null{
  if(!isInstant(now)||now<this.state.now)return fail("INVALID_TIME");
  if(expected!==this.state.revision||this.state.revision===Number.MAX_SAFE_INTEGER)return fail("STALE_PASSAGE");
  return null;
 }
 private commit(now:string,change:Partial<PassageSnapshot>,event:Omit<Audit,"revision"|"at">):Result{
  const revision=this.state.revision+1;
  this.state=copy({...this.state,...change,revision,now,audit:[...this.state.audit,{...event,revision,at:now}]});
  return {ok:true,revision};
 }
 private availableId(id:unknown):id is string{
  return isId(id)&&!this.state.links.some(l=>l.id===id)&&!this.state.sessions.some(s=>s.id===id)&&!this.seed.access.grants.some(g=>g.id===id);
 }
 private owner(bookingId:unknown){
  if(!isId(bookingId)||this.state.blockedBookings.includes(bookingId))return null;
  const b=this.seed.bookings.find(x=>x.id===bookingId);
  const e=this.seed.entitlements.find(x=>x.bookingId===bookingId);
  const c=b?this.seed.access.customers.find(x=>x.id===b.customerId):undefined;
  if(!b||!e||!c)return null;
  if(c.accountId!==null&&!this.seed.access.accounts.some(a=>a.accountId===c.accountId&&a.customerId===c.id&&a.status==="active"))return null;
  return {booking:b,customer:c,entitlement:e};
 }
 private verify(reference:unknown,now:string,kind:GuestProof["kind"]):GuestProof|null{
  if(!isId(reference)||!isInstant(now)||now<this.state.now)return null;
  // IDs are metadata, even if a broken test verifier maps one to valid evidence.
  if(this.state.links.some(l=>l.id===reference)||this.state.sessions.some(s=>s.id===reference)||
   this.seed.access.grants.some(g=>g.id===reference))return null;
  try{const revision=this.state.revision;const p=this.verifier.verify(reference,now);return revision===this.state.revision&&now>=this.state.now&&proofValid(p,now,kind)?copy(p):null;}
  catch{return null;}
 }
 // The trusted adapter allocates linkId and supplies revision/clock. The public
 // caller supplies only appointment reference and email; never destination or scopes.
 // Every path returns the identical acknowledgement, even stale/invalid/throttled.
 requestRecovery(expected:unknown,now:string,input:unknown,linkId:unknown){
  if(this.preflight(expected,now)||!obj(input)||!email(input.email)||!this.availableId(linkId))return ack();
  const o=this.owner(input.bookingId);
  if(!o||o.customer.email!==input.email)return ack();
  const last=this.state.links.filter(l=>l.bookingId===o.booking.id).at(-1);
  if(last&&Date.parse(now)-Date.parse(last.issuedAt)<this.seed.policy.recoveryCooldownMinutes*60000)return ack();
  const expiresAt=addMinutes(now,GUEST_LINK_MINUTES);if(!expiresAt)return ack();
  const link:LinkRecord={id:linkId,bookingId:o.booking.id,customerId:o.customer.id,email:o.customer.email,
   scopes:copy(o.entitlement.scopes),issuedAt:now,expiresAt,usedAt:null,revokedAt:null};
  // Recovery requests alone never revoke an existing link/session: only verified redemption does.
  this.commit(now,{links:[...this.state.links,link],deliveries:[...this.state.deliveries,{linkId,destination:o.customer.email,at:now}]},
   {action:"link.issue",bookingId:o.booking.id,recordId:linkId,actorAccountId:null});
  return ack();
 }
 redeem(expected:unknown,now:string,reference:unknown,sessionId:unknown):Result{
  const err=this.preflight(expected,now);if(err)return err;
  if(!this.availableId(sessionId)||sessionId===reference)return fail("DENIED");
  const p=this.verify(reference,now,"link");
  const l=p?this.state.links.find(x=>x.id===p.recordId):undefined;
  if(!p||!l||p.linkId!==l.id||p.bookingId!==l.bookingId||p.customerId!==l.customerId||
   p.issuedAt<l.issuedAt||now<l.issuedAt||now>=l.expiresAt||l.usedAt!==null||l.revokedAt!==null)return fail("DENIED");
  const o=this.owner(l.bookingId);
  if(!o||o.customer.id!==l.customerId||o.customer.email!==l.email)return fail("DENIED");
  const expiresAt=addMinutes(now,this.seed.policy.sessionMinutes);
  if(!expiresAt)return fail("INVALID_TIME");
  const s:SessionRecord={id:sessionId,linkId:l.id,bookingId:l.bookingId,customerId:l.customerId,issuedAt:now,expiresAt,revokedAt:null,
   scopes:l.scopes.filter(x=>o.entitlement.scopes.includes(x))};
  if(!s.scopes.length)return fail("DENIED");
  // Successful verified redemption consumes this link and invalidates sibling
  // unused links and older sessions for this booking only, in one revision.
  return this.commit(now,{
   links:this.state.links.map(x=>x.id===l.id?{...x,usedAt:now}:x.bookingId===l.bookingId&&x.usedAt===null&&x.revokedAt===null?{...x,revokedAt:now}:x),
   sessions:[...this.state.sessions.map(x=>x.bookingId===l.bookingId&&x.revokedAt===null?{...x,revokedAt:now}:x),s]},
   {action:"link.redeem",bookingId:l.bookingId,recordId:l.id,actorAccountId:null});
 }
 private verifiedSession(reference:unknown,now:string):SessionRecord|null{
  const p=this.verify(reference,now,"session");
  const s=p?this.state.sessions.find(x=>x.id===p.recordId):undefined;
  if(!p||!s||p.linkId!==s.linkId||p.bookingId!==s.bookingId||p.customerId!==s.customerId||
   p.issuedAt<s.issuedAt||now<s.issuedAt||now>=s.expiresAt||s.revokedAt!==null)return null;
  const l=this.state.links.find(x=>x.id===s.linkId);
  const o=this.owner(s.bookingId);
  return l&&l.usedAt!==null&&l.revokedAt===null&&o&&o.customer.id===s.customerId&&o.customer.email===l.email?s:null;
 }
 authorize(reference:unknown,bookingId:unknown,action:unknown,now:string):Gate{
  if(!isId(bookingId)||!scope(action))return denied();
  const s=this.verifiedSession(reference,now);
  if(!s||s.bookingId!==bookingId||!s.scopes.includes(action))return denied();
  const o=this.owner(bookingId);
  if(!o||!o.entitlement.scopes.includes(action))return denied();
  // Reuse the qualified scope/owner/expiry predicate. Old synthetic grants cannot
  // be passed directly to this boundary, nor can a caller choose customer ID.
  const context=resolveCustomerAccess({...this.seed.access,grants:[s]},{kind:"grant",grantId:s.id},bookingId,s.customerId,action,now);
  if(!context)return denied();
  // RC20: exact sensitive-action verification mechanics remain a policy gate.
  // Only view can produce usable access here. All other scopes require future
  // step-up verification; no mutation or payment authorization is implied.
  return action==="view"?{kind:"allowed",context:copy(context)}:{kind:"step-up-required"};
 }
 revokeSession(expected:unknown,now:string,reference:unknown):Result{
  const err=this.preflight(expected,now);if(err)return err;
  const s=this.verifiedSession(reference,now);if(!s)return fail("DENIED");
  return this.commit(now,{sessions:this.state.sessions.map(x=>x.id===s.id?{...x,revokedAt:now}:x)},
   {action:"session.revoke",bookingId:s.bookingId,recordId:s.id,actorAccountId:null});
 }
 // RC27 emergency management revocation. No record deletion or appointment changes.
 // Recovery remains blocked until a separately approved trusted reinstatement flow.
 revokeBooking(expected:unknown,now:string,managerReference:unknown,bookingId:unknown):Result{
  const err=this.preflight(expected,now);if(err)return err;
  let manager;
  try{manager=this.identities.resolve(managerReference,now);}catch{return fail("DENIED");}
  if(this.preflight(expected,now))return fail("STALE_PASSAGE");
  if(!manager||manager.kind!=="management"||manager.status!=="active"||!isId(bookingId)||
   this.state.blockedBookings.includes(bookingId)||!this.seed.entitlements.some(e=>e.bookingId===bookingId))return fail("DENIED");
  return this.commit(now,{
   links:this.state.links.map(l=>l.bookingId===bookingId&&l.usedAt===null&&l.revokedAt===null?{...l,revokedAt:now}:l),
   sessions:this.state.sessions.map(s=>s.bookingId===bookingId&&s.revokedAt===null?{...s,revokedAt:now}:s),
   blockedBookings:[...this.state.blockedBookings,bookingId]},
   {action:"booking.revoke",bookingId,recordId:bookingId,actorAccountId:manager.accountId});
 }
}
