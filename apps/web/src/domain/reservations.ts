// Synthetic, single-process compare-and-swap reservation model. No I/O, payments,
// credentials, public endpoints or production transaction guarantees.
import {isId,isInstant,isMoney,isCustomer,isTimeRange,isBooking,isCheckoutHold,CHECKOUT_HOLD_MINUTES} from "./contracts.ts";
import type {Booking,CheckoutHold,DepositSetting,Money,TimeRange} from "./contracts.ts";
import {decide} from "./authorization.ts";
import {isResourceConfig,capacityAvailable} from "./resources.ts";
import type {ResourceConfig,ResourceNeed,ResourceUse} from "./resources.ts";
import {depositAmount,calculateBalance} from "./money.ts";
import {isSyntheticPaymentEvent,samePaymentEvent,hasRecordedAttemptFailure} from "./payment-events.ts";
import type {PaymentIntent,PaymentReceipt,SyntheticPaymentEvent,WaiverAudit,PriceProposal,EventDisposition} from "./payment-events.ts";
import {isBookingCatalog,availabilityForOffering,revalidateOfferingCandidate,sameSelection} from "./offerings.ts";
import type {BookingCatalog,PreparedOffering} from "./offerings.ts";
import {isOccupiedInterval} from "./calendar.ts";
import type {Candidate,OccupiedInterval} from "./calendar.ts";
import {MINUTE_MS,isSupportedEpoch} from "./calendar-time.ts";
import {denseArray,isIntakeConfig,validateIntake} from "./intake.ts";
import type {IntakeConfig,ValidatedIntake} from "./intake.ts";
import {isAppointmentRequest} from "./requests.ts";
import type {AppointmentRequest} from "./requests.ts";

type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const copy=<T>(v:T):T=>structuredClone(v);
const rangeEqual=(a:TimeRange,b:TimeRange)=>a.start===b.start&&a.end===b.end;
export type ReservationSource=Readonly<{kind:"instant"}|{kind:"approval";requestRevision:number;offerId:string}>;
export type Reservation=Readonly<{
 id:string;artistId:string;customerId:string;mode:"instant"|"approval";
 status:"awaiting_deposit"|"confirmed"|"expired";createdAt:string;updatedAt:string;
 selection:PreparedOffering;candidate:Candidate;acceptedPrice:Money;intake:ValidatedIntake;
 source:ReservationSource;deposit:"required"|"not-required";hold:CheckoutHold|null;
 resourceNeeds:readonly ResourceNeed[];depositBasis:DepositSetting|null;depositDue:Money;creditedDeposit:Money;finalPrice:Money;intent:PaymentIntent|null;waiver:WaiverAudit|null;priceProposals:readonly PriceProposal[];
}>;
export function reservationBalance(r:Reservation){return calculateBalance(r.finalPrice,r.creditedDeposit);}
// Shared allowlisted financial values for all authorized appointment projections.
export function reservationFinancialProjection(r:Reservation){
 return {finalPrice:{currency:r.finalPrice.currency,minor:r.finalPrice.minor},
  creditedDeposit:{currency:r.creditedDeposit.currency,minor:r.creditedDeposit.minor},balance:reservationBalance(r)};
}
export type ReservationSnapshot=Readonly<{revision:number;now:string;reservations:readonly Reservation[];receipts:readonly PaymentReceipt[]}>;
export type ReservationResult=Readonly<{ok:true;revision:number;reservation:Reservation}>|Readonly<{ok:false;reason:string}>;
// Advisory only: no reservation, new identity, charge or policy decision is made.
export type RestartEligibility=Readonly<{bookingId:string;kind:"hold-active"|"unavailable"|"reconciliation-required"|
 "payment-evidence-pending"|"terms-changed"|"offer-unavailable"|"slot-unavailable"|"identity-policy-pending"}>;
export type ExpiryResult=Readonly<{ok:true;revision:number;expired:readonly string[]}>|Readonly<{ok:false;reason:string}>;
const fail=(reason:string):Readonly<{ok:false;reason:string}>=>({ok:false,reason});
export function reservationBooking(r:Reservation):Booking{
 return {id:r.id,artistId:r.artistId,customerId:r.customerId,mode:r.mode,status:r.status,slot:copy(r.candidate.session)};
}
export function reservationOccupancy(r:Reservation,now:string):OccupiedInterval|null{
 if(!isInstant(now)||now<r.createdAt)return null;
 if(r.status==="confirmed")return {artistId:r.artistId,kind:"confirmed",range:copy(r.candidate.occupied)};
 if(r.status==="awaiting_deposit"&&r.hold&&now<r.hold.range.end)return {artistId:r.artistId,kind:"synthetic-occupied",range:copy(r.candidate.occupied)};
 return null;
}
function ownsCustomer(principal:unknown,customer:unknown,booking:Booking,now:string):boolean{
 if(!obj(principal)||(principal.kind!=="customer"&&principal.kind!=="guest-booking")||!isCustomer(customer)||customer.id!==booking.customerId)return false;
 return decide(principal,"booking.read",{kind:"booking",booking,customer},now)==="allow-intent";
}
function startWindow(session:TimeRange):TimeRange|null{
 const end=Date.parse(session.start)+1;
 return isSupportedEpoch(end)?{start:session.start,end:new Date(end).toISOString()}:null;
}
function sameCandidate(a:Candidate,b:unknown):boolean{
 return obj(b)&&a.artistId===b.artistId&&a.revision===b.revision&&isTimeRange(b.session)&&isTimeRange(b.occupied)&&rangeEqual(a.session,b.session)&&rangeEqual(a.occupied,b.occupied);
}
type LedgerSeed=Readonly<{catalog:BookingCatalog;intakeConfigs:readonly IntakeConfig[];requests:readonly AppointmentRequest[];occupancy:readonly OccupiedInterval[];now:string;verifiedEvents?:readonly SyntheticPaymentEvent[];resources?:ResourceConfig}>;
function validSeed(v:unknown):v is LedgerSeed{
 if(!obj(v)||!isInstant(v.now)||!isSupportedEpoch(Date.parse(v.now))||!isBookingCatalog(v.catalog)||
 !denseArray(v.intakeConfigs)||!v.intakeConfigs.every(isIntakeConfig)||!denseArray(v.requests)||!v.requests.every(isAppointmentRequest)||
 !denseArray(v.occupancy)||!v.occupancy.every(isOccupiedInterval))return false;
 const events=v.verifiedEvents;
 if(events!==undefined&&(!denseArray(events)||!events.every(isSyntheticPaymentEvent)||new Set(events.map(e=>e.id)).size!==events.length))return false;
 const artistIds=new Set(v.catalog.map(a=>a.artist.id)),now=v.now;
 const config=v.resources;
 if(config!==undefined){
  if(!isResourceConfig(config))return false;
  const ids=new Set(v.catalog.flatMap(a=>a.offerings.map(o=>o.id)));
  if(!config.rules.every(r=>ids.has(r.offeringId)))return false;
 }
 return new Set(v.intakeConfigs.map(c=>c.artistId)).size===v.intakeConfigs.length&&v.intakeConfigs.every(c=>artistIds.has(c.artistId))&&
 new Set(v.requests.map(r=>r.id)).size===v.requests.length&&v.requests.every(r=>artistIds.has(r.artistId)&&r.updatedAt<=now);
}
// Trusted fixture snapshot, intentionally not an application singleton or repository.
// Each successful method is synchronous and commits one revision. Callers simulate
// races using the same expected revision; retry must recalculate from the new state.
// Returned snapshots are detached. The future DB must implement equivalent atomic
// compare/check/write across catalog, schedule, requests, holds and resources.
export class SyntheticReservationLedger{
 private readonly seed:LedgerSeed;
 private records:Reservation[]=[];
 private receipts:PaymentReceipt[]=[];
 private revision=0;
 private clock:string;
 constructor(seed:unknown){
  if(!validSeed(seed))throw new Error("INVALID_LEDGER_SEED");
  this.seed=copy(seed);this.clock=this.seed.now;
 }
 // Internal trusted persistence restoration only: never accept a client-supplied checkpoint.
 // The private store verifies canonical digest, revision and relational projection first.
 static restoreCheckpoint(seed:unknown,s:ReservationSnapshot):SyntheticReservationLedger{
  const next=new SyntheticReservationLedger(seed);
  if(!obj(s)||!Number.isSafeInteger(s.revision)||s.revision<0||!isInstant(s.now)||s.now<next.clock||
   !denseArray(s.reservations)||!denseArray(s.receipts))throw new Error("INVALID_LEDGER_CHECKPOINT");
  const ids=new Set<string>();
  for(const r of s.reservations){
   if(!obj(r)||!obj(r.candidate)||!obj(r.selection)||!obj(r.source)||!isId(r.id)||ids.has(r.id)||
    !isId(r.artistId)||!isId(r.customerId)||!isInstant(r.createdAt)||!isInstant(r.updatedAt)||
    r.createdAt<next.clock||r.updatedAt<r.createdAt||r.updatedAt>s.now||
    !["awaiting_deposit","confirmed","expired"].includes(r.status)||
    !isTimeRange(r.candidate.session)||!isTimeRange(r.candidate.occupied)||
    r.candidate.occupied.start>r.candidate.session.start||r.candidate.occupied.end<r.candidate.session.end||
    r.artistId!==r.selection.artistId||r.artistId!==r.candidate.artistId||
    !isBooking(reservationBooking(r))||!isMoney(r.acceptedPrice)||!isMoney(r.depositDue)||!isMoney(r.finalPrice)||!isMoney(r.creditedDeposit)||
    r.depositDue.minor>r.acceptedPrice.minor||!denseArray(r.resourceNeeds)||!denseArray(r.priceProposals)||
    !next.seed.catalog.some(a=>a.artist.id===r.artistId&&a.offerings.some(o=>o.id===r.selection.offeringId))||
    (r.depositDue.minor>0&&(!r.hold||!isCheckoutHold(r.hold)||r.hold.bookingId!==r.id||!r.intent))||
    (r.depositDue.minor===0&&(r.hold!==null||r.intent!==null))||
    (r.status==="awaiting_deposit"&&!r.hold)||
    !validateIntake(next.seed.intakeConfigs.find(c=>c.artistId===r.artistId),r.id,r.intake).ok)
    throw new Error("INVALID_LEDGER_CHECKPOINT");
   ids.add(r.id);
  }
  const events=new Set<string>();
  const same=(a:SyntheticPaymentEvent,b:SyntheticPaymentEvent)=>a.id===b.id&&a.bookingId===b.bookingId&&a.intentId===b.intentId&&a.attempt===b.attempt&&a.occurredAt===b.occurredAt&&a.amount.currency===b.amount.currency&&a.amount.minor===b.amount.minor&&a.outcome===b.outcome&&a.chargeId===b.chargeId;
  for(const r of s.receipts){
   if(!obj(r)||!isSyntheticPaymentEvent(r.event)||events.has(r.event.id)||!ids.has(r.event.bookingId)||
    !isInstant(r.receivedAt)||r.receivedAt<r.event.occurredAt||r.receivedAt>s.now||
    !next.seed.verifiedEvents?.some(e=>same(e,r.event)))throw new Error("INVALID_LEDGER_CHECKPOINT");
   events.add(r.event.id);
  }
  next.records=copy([...s.reservations]);next.receipts=copy([...s.receipts]);next.revision=s.revision;next.clock=s.now;
  return next;
 }
 snapshot():ReservationSnapshot{return copy({revision:this.revision,now:this.clock,reservations:this.records,receipts:this.receipts});}
 // Internal detached transaction draft. No live repository or public mutation access.
 fork():SyntheticReservationLedger{
  const next=new SyntheticReservationLedger(this.seed);
  next.records=copy(this.records);next.receipts=copy(this.receipts);next.clock=this.clock;next.revision=this.revision;
  return next;
 }
 // Trusted synthetic transaction draft only. Current inputs are resolved by the
 // owning workspace; never accept client-supplied catalog, records or events.
 // Keep historical accepted records/receipts and the original ledger clock.
 forkCurrent(inputs:Pick<LedgerSeed,"catalog"|"intakeConfigs"|"requests"|"occupancy"|"resources">,now:string):SyntheticReservationLedger{
  if(!isInstant(now)||now<this.clock)throw Error("INVALID_TIME");
  const next=new SyntheticReservationLedger({...this.seed,...inputs,now});
  next.records=copy(this.records);next.receipts=copy(this.receipts);next.revision=this.revision;next.clock=this.clock;
  return next;
 }
 // Same trusted fixture boundary, preserving original seed for financial events.
 forkVerifiedFixture(event:SyntheticPaymentEvent):SyntheticReservationLedger{
  const next=new SyntheticReservationLedger({...this.seed,verifiedEvents:[...(this.seed.verifiedEvents??[]),event]});
  next.records=copy(this.records);next.receipts=copy(this.receipts);next.revision=this.revision;next.clock=this.clock;return next;
 }
 private check(expected:unknown,now:unknown):string|null{
  if(!isInstant(now)||!isSupportedEpoch(Date.parse(now))||now<this.clock)return "INVALID_TIME";
  if(expected!==this.revision||this.revision===Number.MAX_SAFE_INTEGER)return "STALE_LEDGER";
  return null;
 }
 private occupancy(now:string):OccupiedInterval[]{
  const result=[...this.seed.occupancy];
  for(const r of this.records){const occupied=reservationOccupancy(r,now);if(occupied)result.push(occupied);}
  return result;
 }
 private resourceAvailable(offeringId:string,candidate:Candidate,now:string):boolean{
  const config=this.seed.resources;
  if(!config)return true;
  const needs=config.rules.find(r=>r.offeringId===offeringId)?.needs??[];
  const occupied:ResourceUse[]=[];
  for(const r of this.records){const use=reservationOccupancy(r,now);if(use)for(const n of r.resourceNeeds)occupied.push({...n,range:use.range});}
  return capacityAvailable(config,needs,candidate.occupied,occupied);
 }
 // Internal advisory projection, using the same resource predicate as acquisition.
 // Does not expose price, internal selection, resource identity or occupancy.
 availableSessions(selection:unknown,now:string,window:unknown){
  if(!isInstant(now)||!isSupportedEpoch(Date.parse(now))||now<this.clock)return {ok:false as const,reason:"INVALID_TIME"};
  const result=availabilityForOffering(this.seed.catalog,selection,now,window,this.occupancy(now));
  if(!result.ok)return result;
  return {ok:true as const,sessions:result.slots.filter(c=>this.resourceAvailable(result.selection.offeringId,c,now)).map(c=>copy(c.session))};
 }
 private expired(now:string):{records:Reservation[];ids:string[]}{
  const ids:string[]=[];
  const records=this.records.map(r=>{
   if(r.status==="awaiting_deposit"&&r.hold&&now>=r.hold.range.end){ids.push(r.id);return {...r,status:"expired" as const,updatedAt:now,intent:r.intent?{...r.intent,state:"expired" as const}:null};}
   return r;
  });
  return {records,ids};
 }
 private commit(records:Reservation[],now:string,receipts:PaymentReceipt[]=this.receipts):void{
  const nextRecords=copy(records),nextReceipts=copy(receipts);
  this.records=nextRecords;this.receipts=nextReceipts;this.clock=now;this.revision++;
 }
 private reserve(id:string,customerId:string,selection:PreparedOffering,candidate:Candidate,price:Money,intake:ValidatedIntake,source:ReservationSource,now:string):ReservationResult{
  const artist=this.seed.catalog.find(a=>a.artist.id===selection.artistId)?.artist;
  if(!artist)return fail("OFFERING_UNAVAILABLE");
  const needs=this.seed.resources?.rules.find(r=>r.offeringId===selection.offeringId)?.needs??[];
  if(!this.resourceAvailable(selection.offeringId,candidate,now))return fail("RESOURCE_UNAVAILABLE");
  const due=depositAmount(price,artist.deposit);
  if(!due)return fail("DEPOSIT_POLICY_PENDING");
  const deposit=due.minor>0?"required":"not-required";
  let hold:CheckoutHold|null=null;
  if(deposit==="required"){
   const expires=Date.parse(now)+CHECKOUT_HOLD_MINUTES*MINUTE_MS;
   if(!isSupportedEpoch(expires))return fail("INVALID_TIME");
   hold={bookingId:id,range:{start:now,end:new Date(expires).toISOString()}};
   if(!isCheckoutHold(hold))return fail("INVALID_HOLD");
  }
  const reservation:Reservation={id,artistId:selection.artistId,customerId,mode:selection.mode,status:hold?"awaiting_deposit":"confirmed",
   createdAt:now,updatedAt:now,selection,candidate,acceptedPrice:{currency:"USD",minor:price.minor},intake,source,deposit,hold,resourceNeeds:copy(needs),depositBasis:copy(artist.deposit),depositDue:due,creditedDeposit:{currency:"USD",minor:0},finalPrice:{currency:"USD",minor:price.minor},waiver:null,priceProposals:[],
   intent:hold?{id,bookingId:id,amount:due,holdStart:hold.range.start,holdEnd:hold.range.end,attempt:1,attemptStartedAt:now,attemptStarts:[now],state:"pending"}:null};
  if(!isBooking(reservationBooking(reservation)))return fail("INVALID_RESERVATION");
  this.commit([...this.expired(now).records,reservation],now);
  return {ok:true,revision:this.revision,reservation:copy(reservation)};
 }
 beginInstant(expected:unknown,now:string,principal:unknown,customer:unknown,input:unknown):ReservationResult{
  const error=this.check(expected,now);if(error)return fail(error);
  if(!obj(input)||!isId(input.id)||!isCustomer(customer)||!obj(input.selection)||input.selection.mode!=="instant"||
   !obj(input.candidate)||!isTimeRange(input.candidate.session)||!isMoney(input.acceptedPrice))return fail("INVALID_RESERVATION");
  const id=input.id,session=input.candidate.session;
  // Request IDs and reservation IDs share a namespace; instant cannot consume an approval request.
  if(this.records.some(r=>r.id===id)||this.seed.requests.some(r=>r.id===id))return fail("DUPLICATE_BOOKING");
  const window=startWindow(session);if(!window)return fail("INVALID_TIME");
  const checked=revalidateOfferingCandidate(this.seed.catalog,input.selection,now,window,this.occupancy(now),input.previous,input.candidate);
  if(!checked.ok)return fail(checked.reason);
  const s=checked.selection;
  if(s.price.kind==="rounding-pending")return fail("PRICE_ROUNDING_PENDING");
  if(input.acceptedPrice.minor!==s.price.amount.minor)return fail("TERMS_MISMATCH");
  if(!ownsCustomer(principal,customer,{id,artistId:s.artistId,customerId:customer.id,mode:"instant",status:"confirmed",slot:session},now))return fail("DENIED");
  const conf=this.seed.intakeConfigs.find(c=>c.artistId===s.artistId);
  const intake=validateIntake(conf,id,input.intake);if(!intake.ok)return fail(intake.reason);
  return this.reserve(id,customer.id,s,checked.candidate,s.price.amount,intake.intake,{kind:"instant"},now);
 }
 beginApproval(expected:unknown,now:string,principal:unknown,customer:unknown,input:unknown):ReservationResult{
  const error=this.check(expected,now);if(error)return fail(error);
  if(!obj(input)||!isId(input.requestId)||!isId(input.offerId)||!isCustomer(customer)||!isMoney(input.acceptedPrice))return fail("INVALID_RESERVATION");
  const r=this.seed.requests.find(r=>r.id===input.requestId);
  if(!r)return fail("REQUEST_UNAVAILABLE");
  const o=r.offer;
  if(!ownsCustomer(principal,customer,{id:r.id,artistId:r.artistId,customerId:r.customerId,mode:"approval",status:r.status,slot:null},now))return fail("DENIED");
  if(this.records.some(b=>b.id===r.id))return fail("DUPLICATE_BOOKING");
  if(r.revision!==input.requestRevision)return fail("STALE_REQUEST");
  if(r.status!=="approved_offer"||!o||o.acceptedAt===null)return fail("OFFER_NOT_ACCEPTED");
  if(now<r.updatedAt||now<o.acceptedAt)return fail("INVALID_TIME");
  if(now>=o.expiresAt)return fail("OFFER_EXPIRED");
  if(o.id!==input.offerId||o.price.minor!==input.acceptedPrice.minor)return fail("TERMS_MISMATCH");
  const window=startWindow(o.candidate.session);if(!window)return fail("INVALID_TIME");
  const s=o.selection;
  const available=availabilityForOffering(this.seed.catalog,{artistId:s.artistId,offeringId:s.offeringId,mode:"approval",durationMinutes:s.duration.minutes},now,window,this.occupancy(now));
  if(!available.ok)return fail(available.reason);
  if(!sameSelection(available.selection,s))return fail("STALE_OFFERING");
  const candidate=available.slots.find(c=>sameCandidate(c,o.candidate));
  if(!candidate)return fail("STALE_CANDIDATE");
  // Accepted artist quote, not the current estimate, is the authoritative price.
  // Explicit quotes can resolve fractional hourly estimates without automatic rounding.
  return this.reserve(r.id,r.customerId,available.selection,candidate,o.price,r.intake,{kind:"approval",requestRevision:r.revision,offerId:o.id},now);
 }
 // Trusted synthetic clock operation only. No customer can extend a hold by retrying.
 expire(expected:unknown,now:string):ExpiryResult{
  const error=this.check(expected,now);if(error)return fail(error);
  const next=this.expired(now);
  this.commit(next.records,now);
  return {ok:true,revision:this.revision,expired:next.ids};
 }
 private replace(r:Reservation,now:string,receipts:PaymentReceipt[]=this.receipts):ReservationResult{
  const next=this.expired(now).records.map(old=>old.id===r.id?r:old);
  this.commit(next,now,receipts);
  return {ok:true,revision:this.revision,reservation:copy(r)};
 }
 retryPayment(expected:unknown,now:string,principal:unknown,customer:unknown,id:unknown):ReservationResult{
  const error=this.check(expected,now);if(error)return fail(error);
  const r=this.records.find(r=>r.id===id);
  if(!r||!ownsCustomer(principal,customer,reservationBooking(r),now))return fail("DENIED");
  const i=r.intent;
  if(!i||r.status!=="awaiting_deposit"||now>=i.holdEnd||now>=r.candidate.session.start)return fail("HOLD_INACTIVE");
  if(i.state!=="failed"||i.attempt===Number.MAX_SAFE_INTEGER)return fail("RETRY_NOT_ALLOWED");
  if(this.receipts.some(x=>x.event.bookingId===id&&x.event.outcome==="succeeded"))return fail("RECONCILIATION_REQUIRED");
  if(!hasRecordedAttemptFailure(i,i.attempt,this.receipts))return fail("RETRY_NOT_ALLOWED");
  return this.replace({...r,updatedAt:now,intent:{...i,state:"pending",attempt:i.attempt+1,attemptStartedAt:now,attemptStarts:[...i.attemptStarts,now]}},now);
 }
 // RC06: revalidate the original session against current authoritative inputs.
 // Read-only by design: identity allocation, policy-version acceptance and
 // conclusive provider settlement evidence remain separately gated.
 restartEligibility(principal:unknown,customer:unknown,id:unknown,now:string):RestartEligibility|null{
  if(!isInstant(now)||!isSupportedEpoch(Date.parse(now))||now<this.clock||!isId(id))return null;
  const r=this.records.find(r=>r.id===id);
  if(!r||!ownsCustomer(principal,customer,reservationBooking(r),now))return null;
  const result=(kind:RestartEligibility["kind"]):RestartEligibility=>({bookingId:r.id,kind});
  const i=r.intent;
  if(!i||r.status==="confirmed")return result("unavailable");
  if(this.receipts.some(x=>x.event.bookingId===id&&x.event.outcome==="succeeded"))return result("reconciliation-required");
  if(now<i.holdEnd)return result("hold-active");
  // Require recorded failed evidence for every original attempt. Missing evidence
  // and failures delivered only after logical expiry remain conservatively gated.
  if(i.attemptStarts.length!==i.attempt||!i.attemptStarts.every((_,a)=>hasRecordedAttemptFailure(i,a+1,this.receipts)))
   return result("payment-evidence-pending");
  if(now>=r.candidate.session.start)return result("slot-unavailable");
  const artist=this.seed.catalog.find(a=>a.artist.id===r.artistId)?.artist;
  if(!artist||artist.status!=="active")return result("slot-unavailable");
  const due=depositAmount(r.acceptedPrice,artist.deposit);
  if(!due||due.minor!==r.depositDue.minor||JSON.stringify(artist.deposit)!==JSON.stringify(r.depositBasis)||
   !validateIntake(this.seed.intakeConfigs.find(c=>c.artistId===r.artistId),id,r.intake).ok)return result("terms-changed");
  if(r.source.kind==="approval"){
   const source=r.source;
   const request=this.seed.requests.find(q=>q.id===id),offer=request?.offer;
   if(!request||request.revision!==source.requestRevision||request.status!=="approved_offer"||
    request.customerId!==r.customerId||!offer||offer.id!==source.offerId||offer.acceptedAt===null||
    now<offer.acceptedAt||now>=offer.expiresAt||offer.price.minor!==r.acceptedPrice.minor||
    !sameSelection(r.selection,offer.selection)||!sameCandidate(r.candidate,offer.candidate))return result("offer-unavailable");
  }
  const s=r.selection,window=startWindow(r.candidate.session);
  if(!window)return result("slot-unavailable");
  const available=availabilityForOffering(this.seed.catalog,{artistId:s.artistId,offeringId:s.offeringId,mode:s.mode,durationMinutes:s.duration.minutes},now,window,this.occupancy(now));
  if(!available.ok)return result("slot-unavailable");
  if(!sameSelection(available.selection,s))return result("terms-changed");
  if(s.mode==="instant"&&(available.selection.price.kind==="rounding-pending"||
    available.selection.price.amount.minor!==r.acceptedPrice.minor))return result("terms-changed");
  if(!available.slots.some(c=>sameCandidate(c,r.candidate))||!this.resourceAvailable(s.offeringId,r.candidate,now))
   return result("slot-unavailable");
  return result("identity-policy-pending");
 }
 waiveDeposit(expected:unknown,now:string,principal:unknown,id:unknown,reason:unknown):ReservationResult{
  const error=this.check(expected,now);if(error)return fail(error);
  if(!obj(principal)||principal.kind!=="management"||principal.status!=="active"||!isId(principal.accountId))return fail("DENIED");
  if(typeof reason!=="string"||!reason.trim()||reason.length>1000)return fail("INVALID_WAIVER");
  const r=this.records.find(r=>r.id===id),i=r?.intent;
  if(!r||!i||r.status!=="awaiting_deposit"||now>=i.holdEnd||now>=r.candidate.session.start||r.creditedDeposit.minor!==0||
   this.receipts.some(x=>x.event.bookingId===id&&x.event.outcome==="succeeded"))return fail("WAIVER_NOT_ALLOWED");
  const waiver:WaiverAudit={bookingId:r.id,accountId:principal.accountId,at:now,reason,waivedAmount:copy(r.depositDue)};
  return this.replace({...r,status:"confirmed",updatedAt:now,waiver,intent:{...i,state:"waived"}},now);
 }
 // Internal binding check for the verified-delivery adapter. No event discovery or raw data exposed.
 matchesVerifiedEvent(event:unknown):event is SyntheticPaymentEvent{
  return isSyntheticPaymentEvent(event)&&!!this.seed.verifiedEvents?.some(e=>samePaymentEvent(e,event));
 }
 // Trusted INTERNAL synthetic adapter: only pre-seeded fixture events can enter.
 // Never expose this method as a customer endpoint; event IDs are not credentials.
 applyVerifiedEvent(expected:unknown,now:string,eventId:unknown):ReservationResult{
  const error=this.check(expected,now);if(error)return fail(error);
  if(!isId(eventId))return fail("UNVERIFIED_EVENT");
  const e=this.seed.verifiedEvents?.find(e=>e.id===eventId);
  if(!e)return fail("UNVERIFIED_EVENT");
  const r=this.records.find(r=>r.id===e.bookingId),i=r?.intent;
  if(!r||!i||e.intentId!==i.id||e.amount.minor!==i.amount.minor||e.amount.currency!==i.amount.currency||
   e.attempt>i.attempt||e.occurredAt<i.holdStart||e.occurredAt>now||
   !i.attemptStarts[e.attempt-1]||e.occurredAt<i.attemptStarts[e.attempt-1])return fail("EVENT_MISMATCH");
  if(this.receipts.some(x=>x.event.id===e.id))return {ok:true,revision:this.revision,reservation:copy(r)};
  let next=r,disposition:EventDisposition;
  const prior=e.chargeId===null?undefined:this.receipts.find(x=>x.event.chargeId===e.chargeId);
  const active=r.status==="awaiting_deposit"&&now<i.holdEnd&&now<r.candidate.session.start;
  if(prior){
   if(prior.event.bookingId!==e.bookingId||prior.event.intentId!==e.intentId||prior.event.attempt!==e.attempt||
    prior.event.amount.minor!==e.amount.minor||prior.event.occurredAt!==e.occurredAt)return fail("CHARGE_COLLISION");
   disposition="duplicate-charge";
  }else if(e.outcome==="failed"){
   if(active&&i.state==="pending"&&e.attempt===i.attempt){disposition="failed";next={...r,updatedAt:now,intent:{...i,state:"failed"}};}
   else disposition="ignored-stale-failure";
  }else if(e.occurredAt>=i.holdEnd){
   disposition="reconcile-late";
  }else if(r.status==="confirmed"){
   disposition="reconcile-additional";
  }else if(!active){
   disposition="reconcile-delayed";
  }else if(this.receipts.some(x=>x.event.bookingId===r.id&&x.event.outcome==="succeeded")){
   // A distinct collection is already known and unresolved. Do not select a
   // deposit credit or confirm automatically while reconciliation is outstanding.
   disposition="reconcile-additional";
  }else if(e.attempt!==i.attempt||i.state!=="pending"){
   disposition="reconcile-stale-attempt";
  }else{
   disposition="confirmed";
   next={...r,status:"confirmed",updatedAt:now,creditedDeposit:copy(e.amount),intent:{...i,state:"paid"}};
  }
  // Do not undo a logical expiry when recording a non-confirming event.
  if(next.status==="awaiting_deposit"&&now>=i.holdEnd)next={...next,status:"expired",updatedAt:now,intent:{...i,state:"expired"}};
  return this.replace(next,now,[...this.receipts,{event:copy(e),receivedAt:now,disposition}]);
 }
 proposePrice(expected:unknown,now:string,principal:unknown,id:unknown,proposal:unknown):ReservationResult{
  const error=this.check(expected,now);if(error)return fail(error);
  const r=this.records.find(r=>r.id===id);
  const artist=this.seed.catalog.find(a=>a.artist.id===r?.artistId)?.artist;
  if(!r||decide(principal,"artist.pricing.edit",{kind:"artist",artist})!=="allow-intent")return fail("DENIED");
  if(r.status!=="confirmed")return fail("INVALID_TRANSITION");
  if(!obj(proposal)||!isId(proposal.id)||!isMoney(proposal.price)||r.priceProposals.some(p=>p.id===proposal.id))return fail("INVALID_PRICE_PROPOSAL");
  const p:PriceProposal={id:proposal.id,previous:copy(r.finalPrice),proposed:{currency:"USD",minor:proposal.price.minor},issuedAt:now,acceptedAt:null};
  return this.replace({...r,updatedAt:now,priceProposals:[...r.priceProposals,p]},now);
 }
 acceptPrice(expected:unknown,now:string,principal:unknown,customer:unknown,id:unknown,acceptance:unknown):ReservationResult{
  const error=this.check(expected,now);if(error)return fail(error);
  const r=this.records.find(r=>r.id===id);
  if(!r||!ownsCustomer(principal,customer,reservationBooking(r),now))return fail("DENIED");
  const p=r.priceProposals[r.priceProposals.length-1];
  if(r.status!=="confirmed"||!p||p.acceptedAt!==null||p.previous.minor!==r.finalPrice.minor)return fail("INVALID_TRANSITION");
  if(!obj(acceptance)||acceptance.id!==p.id||!isMoney(acceptance.price)||acceptance.price.minor!==p.proposed.minor)return fail("TERMS_MISMATCH");
  return this.replace({...r,updatedAt:now,finalPrice:copy(p.proposed),priceProposals:[...r.priceProposals.slice(0,-1),{...p,acceptedAt:now}]},now);
 }

}
