// Synthetic transaction port. Trusted adapters only; no public handlers, auth or I/O.
// One repository revision per successful batch, isolated drafts, rollback on failure.
import {SyntheticReservationLedger,reservationBooking} from "./reservations.ts";
import type {ReservationSnapshot} from "./reservations.ts";
import {isId,isInstant,isArtist} from "./contracts.ts";
import type {Artist} from "./contracts.ts";
import {isCustomerAccessSeed,isChangePolicy,resolveCustomerAccess,revokeGrant,customerAppointmentProjection,appointmentIntent} from "./guest-access.ts";
import type {CustomerAccessSeed,ChangePolicy,ManagementIntent,GuestScope} from "./guest-access.ts";
import {denseArray} from "./intake.ts";
import {isBookingCatalog} from "./offerings.ts";
import {isAppointmentRequest,artistQueueSummary} from "./requests.ts";
import type {AppointmentRequest} from "./requests.ts";
import {isSupportedEpoch} from "./calendar-time.ts";
import {samePaymentEvent,hasUnresolvedCollection} from "./payment-events.ts";
import {operationalRows} from "./keepers-ledger.ts";
import {lifecycleAnalytics} from "./orchards-yield.ts";
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const copy=<T>(v:T):T=>structuredClone(v);
const fail=(reason:string)=>({ok:false as const,reason});
export type RepositorySnapshot=Readonly<{revision:number;now:string;ledger:ReservationSnapshot;access:CustomerAccessSeed;consumedRequestIds:readonly string[]}>;
export type TransactionResult=Readonly<{ok:true;revision:number;applied:number}>|Readonly<{ok:false;reason:string;index?:number}>;
export interface BookingRepository{
 snapshot():RepositorySnapshot;
 transact(expected:unknown,now:string,commands:unknown):TransactionResult;
}
export class SyntheticBookingRepository implements BookingRepository{
 private ledger:SyntheticReservationLedger;
 private access:CustomerAccessSeed;
 private readonly policies:readonly ChangePolicy[];
 private readonly requests:readonly AppointmentRequest[];
 private readonly artists:readonly Artist[];
 private revision=0;
 private clock:string;
 constructor(seed:unknown){
  if(!obj(seed)||!isInstant(seed.now)||!isSupportedEpoch(Date.parse(seed.now))||!isCustomerAccessSeed(seed.access)||!denseArray(seed.policies)||!seed.policies.every(isChangePolicy)||!isBookingCatalog(seed.catalog)||!denseArray(seed.requests)||!seed.requests.every(isAppointmentRequest))throw new Error("INVALID_REPOSITORY_SEED");
  const ids=new Set(seed.catalog.map(a=>a.artist.id));
  if(new Set(seed.policies.map(p=>p.artistId)).size!==seed.policies.length||!seed.policies.every(p=>ids.has(p.artistId)))throw new Error("INVALID_REPOSITORY_SEED");
  const customers=new Set(seed.access.customers.map(c=>c.id));
  if(!seed.requests.every(r=>customers.has(r.customerId)))throw new Error("INVALID_REPOSITORY_SEED");
  // Existing request grants cannot be bound to the wrong customer; preallocated
  // synthetic instant IDs may exist before checkout.
  const requests=seed.requests;
  if(seed.access.grants.some(g=>requests.some(r=>r.id===g.bookingId&&r.customerId!==g.customerId)))throw new Error("INVALID_REPOSITORY_SEED");
  this.ledger=new SyntheticReservationLedger(seed);this.access=copy(seed.access);this.policies=copy(seed.policies);this.requests=copy(requests);this.artists=copy(seed.catalog.map(a=>a.artist));this.clock=seed.now;
 }
 // Trusted checkpoint hydration. Identity/grant mutation is not enabled by this adapter;
 // immutable seed access is retained rather than trusting copied permission fields.
 static restoreCheckpoint(seed:unknown,s:RepositorySnapshot):SyntheticBookingRepository{
  const r=new SyntheticBookingRepository(seed);
  if(!obj(s)||!Number.isSafeInteger(s.revision)||s.revision<0||!isInstant(s.now)||s.now<r.clock||
   !obj(s.ledger)||!isInstant(s.ledger.now)||s.ledger.now>s.now||!denseArray(s.consumedRequestIds))
   throw new Error("INVALID_REPOSITORY_CHECKPOINT");
  r.ledger=SyntheticReservationLedger.restoreCheckpoint(seed,s.ledger);
  const customers=new Set(r.access.customers.map(c=>c.id));
  if(s.ledger.reservations.some(b=>!customers.has(b.customerId)))throw new Error("INVALID_REPOSITORY_CHECKPOINT");
  const consumed=s.ledger.reservations.filter(b=>b.source.kind==="approval").map(b=>b.id);
  if(consumed.length!==s.consumedRequestIds.length||consumed.some((id,i)=>id!==s.consumedRequestIds[i]))
   throw new Error("INVALID_REPOSITORY_CHECKPOINT");
  r.revision=s.revision;r.clock=s.now;return r;
 }
 snapshot():RepositorySnapshot{
  const ledger=this.ledger.snapshot();
  return copy({revision:this.revision,now:this.clock,ledger,access:this.access,consumedRequestIds:ledger.reservations.filter(r=>r.source.kind==="approval").map(r=>r.id)});
 }
 private context(actor:unknown,id:unknown,customerId:unknown,scope:GuestScope,now:string,access=this.access){
  return resolveCustomerAccess(access,actor,id,customerId,scope,now);
 }
 // Each command is evaluated against the current transaction draft. Staff and
 // system commands are supplied by trusted test adapters, not public clients.
 transact(expected:unknown,now:string,commands:unknown,beforeCommit?:()=>boolean):TransactionResult{
  if(!isInstant(now)||!isSupportedEpoch(Date.parse(now))||now<this.clock)return fail("INVALID_TIME");
  if(expected!==this.revision||this.revision===Number.MAX_SAFE_INTEGER)return fail("STALE_REPOSITORY");
  if(!denseArray(commands)||commands.length===0)return fail("INVALID_TRANSACTION");
  const draft=this.ledger.fork();let access=copy(this.access);
  for(let index=0;index<commands.length;index++){
   const c=commands[index];
   const reject=(reason:string)=>({ok:false as const,reason,index});
   if(!obj(c))return reject("INVALID_COMMAND");
   const version=draft.snapshot().revision;
   if(c.kind==="revoke-grant"){
    // Internal-only simulated revocation; issuing/recovery authority is unresolved.
    const next=revokeGrant(access,c.grantId,now);
    if(!next)return reject("INVALID_GRANT_REVOCATION");
    access=next;continue;
   }
   if(c.kind==="expire"){
    const r=draft.expire(version,now);if(!r.ok)return reject(r.reason);continue;
   }
   if(c.kind==="verified-event"){
    const r=draft.applyVerifiedEvent(version,now,c.eventId);if(!r.ok)return reject(r.reason);continue;
   }
   if(c.kind==="waive"){
    const r=draft.waiveDeposit(version,now,c.principal,c.bookingId,c.reason);if(!r.ok)return reject(r.reason);continue;
   }
   if(c.kind==="propose-price"){
    const r=draft.proposePrice(version,now,c.principal,c.bookingId,c.proposal);if(!r.ok)return reject(r.reason);continue;
   }
   if(c.kind==="instant"||c.kind==="approval"){
    if(!obj(c.input))return reject("INVALID_COMMAND");
    const id=c.kind==="instant"?c.input.id:c.input.requestId;
    const request=this.requests.find(r=>r.id===id);
    const customerId=c.kind==="approval"?request?.customerId:c.customerId;
    const ctx=this.context(c.actor,id,customerId,"checkout",now,access);
    if(!ctx)return reject("DENIED");
    // A reserved grant binding for a preallocated ID cannot be reassigned.
    if(access.grants.some(g=>g.bookingId===id&&g.customerId!==ctx.customer.id))return reject("DENIED");
    const r=c.kind==="instant"?draft.beginInstant(version,now,ctx.principal,ctx.customer,c.input):draft.beginApproval(version,now,ctx.principal,ctx.customer,c.input);
    if(!r.ok)return reject(r.reason);continue;
   }
   if(c.kind==="retry"||c.kind==="accept-price"){
    const r=draft.snapshot().reservations.find(r=>r.id===c.bookingId);
    const ctx=r?this.context(c.actor,r.id,r.customerId,c.kind==="retry"?"retry":"accept-price",now,access):null;
    if(!r||!ctx)return reject("DENIED");
    const result=c.kind==="retry"?draft.retryPayment(version,now,ctx.principal,ctx.customer,r.id):draft.acceptPrice(version,now,ctx.principal,ctx.customer,r.id,c.acceptance);
    if(!result.ok)return reject(result.reason);continue;
   }
   return reject("INVALID_COMMAND");
  }
  // Trusted synchronous boundary: revalidate authority immediately before publishing
  // the draft. A failed or reentrant guard cannot commit a stale draft.
  if(beforeCommit){
   try{if(!beforeCommit())return fail("STALE_AUTHORITY");}catch{return fail("STALE_AUTHORITY");}
   if(expected!==this.revision)return fail("STALE_REPOSITORY");
  }
  this.ledger=draft;this.access=access;this.clock=now;this.revision++;
  return {ok:true,revision:this.revision,applied:commands.length};
 }
 // Trusted adapter only. Full normalized event must agree with immutable ledger fixture.
 // Duplicate delivery does not advance either repository or ledger revision.
 applyVerifiedPaymentDelivery(expected:unknown,now:string,event:unknown):TransactionResult{
  if(!isInstant(now)||!isSupportedEpoch(Date.parse(now))||now<this.clock)return fail("INVALID_TIME");
  if(expected!==this.revision||this.revision===Number.MAX_SAFE_INTEGER)return fail("STALE_REPOSITORY");
  if(!this.ledger.matchesVerifiedEvent(event)||event.occurredAt>now)return fail("UNVERIFIED_EVENT");
  const previous=this.ledger.snapshot().receipts.find(r=>r.event.id===event.id);
  if(previous)return samePaymentEvent(previous.event,event)?{ok:true,revision:this.revision,applied:0}:fail("EVENT_MISMATCH");
  return this.transact(expected,now,[{kind:"verified-event",eventId:event.id}]);
 }
 // Trusted account/scope reference only, using ledger-owned authoritative inputs.
 // No new booking or payment attempt is generated by advisory revalidation.
 restartEligibility(actor:unknown,id:unknown,now:string){
  if(!isInstant(now)||now<this.clock)return null;
  const r=this.ledger.snapshot().reservations.find(r=>r.id===id);
  if(!r)return null;
  const ctx=this.context(actor,r.id,r.customerId,"retry",now);
  return ctx?this.ledger.restartEligibility(ctx.principal,ctx.customer,id,now):null;
 }
 availableSessions(selection:unknown,now:string,window:unknown){
  if(!isInstant(now)||now<this.clock)return fail("INVALID_TIME");
  return this.ledger.availableSessions(selection,now,window);
 }
 customerAppointment(actor:unknown,id:unknown,now:string){
  if(!isInstant(now)||now<this.clock)return null;
  const r=this.ledger.snapshot().reservations.find(r=>r.id===id);
  if(!r||!this.context(actor,r.id,r.customerId,"view",now))return null;
  const p=customerAppointmentProjection(r);
  // Logical expiry applies even before an explicit sweep.
  return r.status==="awaiting_deposit"&&r.hold&&now>=r.hold.range.end?{...p,status:"expired" as const,holdExpiresAt:null}:p;
 }
 customerHistory(actor:unknown,now:string){
  if(!obj(actor)||actor.kind!=="account"||!isInstant(now)||now<this.clock)return [];
  const account=this.access.accounts.find(a=>a.accountId===actor.accountId);
  if(!account||account.status!=="active")return [];
  return this.ledger.snapshot().reservations.filter(r=>r.customerId===account.customerId).map(r=>this.customerAppointment(actor,r.id,now)).filter(r=>r!==null);
 }
 changeIntent(actor:unknown,id:unknown,action:ManagementIntent,now:string){
  if(!isInstant(now)||now<this.clock||(action!=="cancel"&&action!=="reschedule"&&action!=="balance"))return "denied";
  const r=this.ledger.snapshot().reservations.find(r=>r.id===id);
  if(!r)return "denied";
  const ctx=this.context(actor,r.id,r.customerId,action,now);
  const intent=appointmentIntent(ctx,reservationBooking(r),action,this.policies.find(p=>p.artistId===r.artistId),now);
  return intent==="balance-intent"&&hasUnresolvedCollection(r.id,this.ledger.snapshot().receipts)?"policy-pending":intent;
 }
 // Trusted cumulative snapshot; keep consumed inquiry history in denominator.
 lifecycleAnalytics(now:string){
  if(!isInstant(now)||now<this.clock)return null;
  return lifecycleAnalytics(this.requests,this.ledger.snapshot(),now);
 }
 // Trusted-only minimal case rows for Guardian Vines. Never pass directly to
 // clients: customer binding is necessary for case authorization only.
 operationalRows(now:string){
  if(!isInstant(now)||now<this.clock)return [];
  return operationalRows(this.requests,this.ledger.snapshot().reservations,now);
 }
 // Trusted adapter metadata only; do not expose raw request/intake to clients.
 authorizationTarget(id:unknown){
  const r=this.requests.find(x=>x.id===id);
  return r?{id:r.id,artistId:r.artistId,customerId:r.customerId}:null;
 }
 // Consumed approval requests remain historical but are not actionable queue entries.
 artistQueue(principal:unknown,artist:unknown,now:string=this.clock){
  if(!isArtist(artist)||!isInstant(now)||now<this.clock)return [];
  const current=this.artists.find(a=>a.id===artist.id);
  if(!current)return [];
  const consumed=new Set(this.snapshot().consumedRequestIds);
  return artistQueueSummary(principal,current,this.requests.filter(r=>!consumed.has(r.id)&&!(r.status==="approved_offer"&&r.offer&&now>=r.offer.expiresAt)));
 }
}
