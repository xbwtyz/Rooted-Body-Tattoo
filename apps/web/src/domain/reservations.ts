// Synthetic, single-process compare-and-swap reservation model. No I/O, payments,
// credentials, public endpoints or production transaction guarantees.
import {isId,isInstant,isMoney,isCustomer,isTimeRange,isBooking,isCheckoutHold,CHECKOUT_HOLD_MINUTES} from "./contracts.ts";
import type {Artist,Booking,CheckoutHold,Money,TimeRange} from "./contracts.ts";
import {decide} from "./authorization.ts";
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
}>;
export type ReservationSnapshot=Readonly<{revision:number;now:string;reservations:readonly Reservation[]}>;
export type ReservationResult=Readonly<{ok:true;revision:number;reservation:Reservation}>|Readonly<{ok:false;reason:string}>;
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
// Only classify the approved artist-level policy. No amount calculation, waiver,
// rounding, or payment verification. Missing configuration is not zero due.
function depositRequirement(artist:Artist,price:Money):"required"|"not-required"|"pending"{
 if(price.minor===0)return "not-required";
 const d=artist.deposit;if(!d)return "pending";
 if(d.kind==="amount"){
  if(d.amount.minor>price.minor)return "pending";
  return d.amount.minor===0?"not-required":"required";
 }
 return d.basisPoints===0?"not-required":"required";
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
type LedgerSeed=Readonly<{catalog:BookingCatalog;intakeConfigs:readonly IntakeConfig[];requests:readonly AppointmentRequest[];occupancy:readonly OccupiedInterval[];now:string}>;
function validSeed(v:unknown):v is LedgerSeed{
 if(!obj(v)||!isInstant(v.now)||!isSupportedEpoch(Date.parse(v.now))||!isBookingCatalog(v.catalog)||
 !denseArray(v.intakeConfigs)||!v.intakeConfigs.every(isIntakeConfig)||!denseArray(v.requests)||!v.requests.every(isAppointmentRequest)||
 !denseArray(v.occupancy)||!v.occupancy.every(isOccupiedInterval))return false;
 const artistIds=new Set(v.catalog.map(a=>a.artist.id)),now=v.now;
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
 private revision=0;
 private clock:string;
 constructor(seed:unknown){
  if(!validSeed(seed))throw new Error("INVALID_LEDGER_SEED");
  this.seed=copy(seed);this.clock=this.seed.now;
 }
 snapshot():ReservationSnapshot{return copy({revision:this.revision,now:this.clock,reservations:this.records});}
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
 private expired(now:string):{records:Reservation[];ids:string[]}{
  const ids:string[]=[];
  const records=this.records.map(r=>{
   if(r.status==="awaiting_deposit"&&r.hold&&now>=r.hold.range.end){ids.push(r.id);return {...r,status:"expired" as const,updatedAt:now};}
   return r;
  });
  return {records,ids};
 }
 private commit(records:Reservation[],now:string):void{
  this.records=copy(records);this.clock=now;this.revision++;
 }
 private reserve(id:string,customerId:string,selection:PreparedOffering,candidate:Candidate,price:Money,intake:ValidatedIntake,source:ReservationSource,now:string):ReservationResult{
  const artist=this.seed.catalog.find(a=>a.artist.id===selection.artistId)?.artist;
  if(!artist)return fail("OFFERING_UNAVAILABLE");
  const deposit=depositRequirement(artist,price);
  if(deposit==="pending")return fail("DEPOSIT_POLICY_PENDING");
  let hold:CheckoutHold|null=null;
  if(deposit==="required"){
   const expires=Date.parse(now)+CHECKOUT_HOLD_MINUTES*MINUTE_MS;
   if(!isSupportedEpoch(expires))return fail("INVALID_TIME");
   hold={bookingId:id,range:{start:now,end:new Date(expires).toISOString()}};
   if(!isCheckoutHold(hold))return fail("INVALID_HOLD");
  }
  const reservation:Reservation={id,artistId:selection.artistId,customerId,mode:selection.mode,status:hold?"awaiting_deposit":"confirmed",
   createdAt:now,updatedAt:now,selection,candidate,acceptedPrice:{currency:"USD",minor:price.minor},intake,source,deposit,hold};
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
 // Paid confirmation intentionally absent until Operation 07 establishes verified
 // payment evidence, idempotency and reconciliation. No payment flag accepted here.
}
