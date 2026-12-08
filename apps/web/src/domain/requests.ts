// Pure request lifecycle. A request or accepted offer is NOT a reservation.
// Caller must supply trusted principal, customer, catalog, intake config and current
// occupancy. Future transactional persistence must compare revisions atomically.
import {isId,isInstant,isTimeRange,isMoney,isCustomer,isArtist} from "./contracts.ts";
import type {Artist,Booking,Money,TimeRange} from "./contracts.ts";
import {decide} from "./authorization.ts";
import {prepareOffering,availabilityForOffering,sameSelection,isBookingCatalog} from "./offerings.ts";
import type {PreparedOffering,OfferingSelectionRequest} from "./offerings.ts";
import {isIntakeConfig,validateIntake,denseArray,isPrivateReference} from "./intake.ts";
import type {ValidatedIntake} from "./intake.ts";
import type {Candidate} from "./calendar.ts";
import {isWholeMinute,MINUTE_MS,isSupportedEpoch} from "./calendar-time.ts";

type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
export const DEFAULT_OFFER_ACCEPTANCE_MINUTES=48*60;
export type RequestStatus="requested"|"under_review"|"approved_offer"|"declined"|"expired";
export type OfferTerms=Readonly<{id:string;issuedAt:string;expiresAt:string;selection:PreparedOffering;candidate:Candidate;price:Money;acceptedAt:string|null}>;
export type AppointmentRequest=Readonly<{id:string;artistId:string;customerId:string;revision:number;createdAt:string;updatedAt:string;status:RequestStatus;selection:PreparedOffering;preferred:TimeRange|null;intake:ValidatedIntake;offer:OfferTerms|null}>;
export type RequestResult=Readonly<{ok:true;request:AppointmentRequest}>|Readonly<{ok:false;reason:string}>;
const fail=(reason:string):RequestResult=>({ok:false,reason});
const pass=(request:AppointmentRequest):RequestResult=>({ok:true,request});
const rangeEqual=(a:TimeRange,b:TimeRange)=>a.start===b.start&&a.end===b.end;
const copyRange=(r:TimeRange):TimeRange=>({start:r.start,end:r.end});
function bookingView(r:Pick<AppointmentRequest,"artistId"|"id"|"customerId"|"status">):Booking{
 return {id:r.id,artistId:r.artistId,customerId:r.customerId,mode:"approval",status:r.status,slot:null};
}
function ownerCustomer(p:unknown,c:unknown,r:AppointmentRequest,now:string):boolean{
 return obj(p)&&(p.kind==="customer"||p.kind==="guest-booking")&&isCustomer(c)&&c.id===r.customerId&&
 decide(p,"booking.read",{kind:"booking",booking:bookingView(r),customer:c},now)==="allow-intent";
}
function ownerArtist(p:unknown,a:unknown,r:Pick<AppointmentRequest,"artistId"|"id"|"customerId"|"status">):boolean{
 // Reuse established own-active-artist intent. Synthetic review view is intentionally
 // restricted to the request's owner; individual action/state checks remain below.
 return isArtist(a)&&a.id===r.artistId&&decide(p,"booking.request.review",{kind:"booking",booking:{...bookingView(r),status:"under_review"},artist:a})==="allow-intent";
}
function validPrice(p:unknown):boolean{
 return obj(p)&&((p.kind==="fixed"||p.kind==="estimated")&&isMoney(p.amount)||
 p.kind==="rounding-pending"&&typeof p.numeratorMinorMinutes==="string"&&/^\d+$/.test(p.numeratorMinorMinutes)&&p.denominator===60);
}
function validSelection(s:unknown,artistId:string):s is PreparedOffering{
 return obj(s)&&s.artistId===artistId&&isId(s.artistRevision)&&isId(s.offeringId)&&isId(s.offeringRevision)&&isId(s.calendarRevision)&&s.mode==="approval"&&obj(s.duration)&&
 (s.duration.kind==="defined"||s.duration.kind==="custom")&&isWholeMinute(s.duration.minutes,1)&&validPrice(s.price);
}
function validCandidate(c:unknown,s:PreparedOffering):c is Candidate{
 return obj(c)&&c.artistId===s.artistId&&c.revision===s.calendarRevision&&isTimeRange(c.session)&&isTimeRange(c.occupied)&&
 Date.parse(c.session.end)-Date.parse(c.session.start)===s.duration.minutes*MINUTE_MS&&c.occupied.start<=c.session.start&&c.occupied.end>=c.session.end;
}
function validIntake(v:unknown,id:string):v is ValidatedIntake{
 if(!obj(v)||!isId(v.revision)||!denseArray(v.answers)||!denseArray(v.references))return false;
 const fields=new Set<string>(),refs=new Set<string>();
 for(const a of v.answers){if(!obj(a)||!isId(a.fieldId)||fields.has(a.fieldId)||!(typeof a.value==="string"&&a.value.trim()||isMoney(a.value)))return false;fields.add(a.fieldId);}
 for(const r of v.references){if(!isPrivateReference(r)||r.bookingId!==id||refs.has(r.id))return false;refs.add(r.id);}
 return true;
}
export function isAppointmentRequest(v:unknown):v is AppointmentRequest{
 if(!obj(v)||!isId(v.id)||!isId(v.artistId)||!isId(v.customerId)||typeof v.revision!=="number"||!Number.isSafeInteger(v.revision)||v.revision<1||
 !isInstant(v.createdAt)||!isInstant(v.updatedAt)||v.updatedAt<v.createdAt||
 typeof v.status!=="string"||!["requested","under_review","approved_offer","declined","expired"].includes(v.status)||
 !validSelection(v.selection,v.artistId)||!(v.preferred===null||isTimeRange(v.preferred)&&Date.parse(v.preferred.end)-Date.parse(v.preferred.start)===v.selection.duration.minutes*MINUTE_MS)||
 !validIntake(v.intake,v.id))return false;
 if(v.offer===null)return v.status==="requested"||v.status==="under_review"||v.status==="declined";
 if(v.status!=="approved_offer"&&v.status!=="expired")return false;
 const o=v.offer;
 if(!obj(o)||!isId(o.id)||!isInstant(o.issuedAt)||!isInstant(o.expiresAt)||o.issuedAt<v.createdAt||o.issuedAt>v.updatedAt||o.expiresAt<=o.issuedAt||
 !validSelection(o.selection,v.artistId)||o.selection.offeringId!==v.selection.offeringId||!validCandidate(o.candidate,o.selection)||!isMoney(o.price))return false;
 if(o.acceptedAt!==null&&(!isInstant(o.acceptedAt)||o.acceptedAt<o.issuedAt||o.acceptedAt>=o.expiresAt||o.acceptedAt>v.updatedAt))return false;
 return v.status!=="expired"||v.updatedAt>=o.expiresAt;
}
function selectionInput(s:PreparedOffering,minutes=s.duration.minutes):OfferingSelectionRequest{
 return {artistId:s.artistId,offeringId:s.offeringId,mode:"approval",durationMinutes:minutes};
}
function candidateFor(catalog:unknown,selection:unknown,now:string,session:TimeRange,occupancy:unknown){
 // Query a one-millisecond start window. The calendar still validates the full
 // session and occupied buffers. No reservation is created.
 const end=Date.parse(session.start)+1;
 if(!isSupportedEpoch(end))return {ok:false as const,reason:"INVALID_QUERY"};
 const result=availabilityForOffering(catalog,selection,now,{start:session.start,end:new Date(end).toISOString()},occupancy);
 if(!result.ok)return result;
 const candidate=result.slots.find(s=>rangeEqual(s.session,session));
 return candidate?{ok:true as const,selection:result.selection,candidate}:{ok:false as const,reason:"STALE_CANDIDATE"};
}
export function submitRequest(catalog:unknown,intakeConfig:unknown,principal:unknown,customer:unknown,input:unknown,now:unknown,occupancy:unknown):RequestResult{
 if(!isInstant(now)||!isCustomer(customer)||!obj(input)||!isId(input.id)||!obj(input.selection)||input.selection.mode!=="approval")return fail("INVALID_REQUEST");
 if(!isIntakeConfig(intakeConfig)||intakeConfig.artistId!==input.selection.artistId)return fail("INVALID_INTAKE_CONFIG");
 const p=prepareOffering(catalog,input.selection);if(!p.ok)return fail(p.reason);
 const draft:AppointmentRequest={id:input.id,artistId:p.selection.artistId,customerId:customer.id,revision:1,createdAt:now,updatedAt:now,status:"requested",selection:p.selection,preferred:null,intake:{revision:intakeConfig.revision,answers:[],references:[]},offer:null};
 if(!ownerCustomer(principal,customer,draft,now))return fail("DENIED");
 if(input.preferred!==null){
  if(!isTimeRange(input.preferred))return fail("INVALID_REQUEST");
  const candidate=candidateFor(catalog,input.selection,now,input.preferred,occupancy);
  if(!candidate.ok)return fail(candidate.reason);
 }
 const intake=validateIntake(intakeConfig,input.id,input.intake);if(!intake.ok)return fail(intake.reason);
 return pass({...draft,preferred:input.preferred===null?null:copyRange(input.preferred as TimeRange),intake:intake.intake});
}
function transitionCheck(r:unknown,expectedRevision:unknown,now:unknown):string|null{
 if(!isAppointmentRequest(r)||!isInstant(now)||now<r.updatedAt)return "INVALID_REQUEST";
 if(expectedRevision!==r.revision||r.revision===Number.MAX_SAFE_INTEGER)return "STALE_REQUEST";
 return null;
}
function advance(r:AppointmentRequest,now:string,changes:Partial<Pick<AppointmentRequest,"status"|"offer">>):AppointmentRequest{
 return {...r,...changes,revision:r.revision+1,updatedAt:now};
}
export function reviewRequest(r:AppointmentRequest,principal:unknown,artist:unknown,expectedRevision:unknown,now:string,action:"review"|"decline"):RequestResult{
 const error=transitionCheck(r,expectedRevision,now);if(error)return fail(error);
 if(!ownerArtist(principal,artist,r))return fail("DENIED");
 if(action==="review"&&r.status==="requested")return pass(advance(r,now,{status:"under_review"}));
 if(action==="decline"&&(r.status==="requested"||r.status==="under_review"))return pass(advance(r,now,{status:"declined"}));
 return fail("INVALID_TRANSITION");
}
export type OfferProposal=Readonly<{id:string;session:TimeRange;durationMinutes:number;price:Money;acceptanceMinutes?:number}>;
export function issueOffer(r:AppointmentRequest,principal:unknown,catalog:unknown,expectedRevision:unknown,now:string,proposal:unknown,occupancy:unknown):RequestResult{
 const error=transitionCheck(r,expectedRevision,now);if(error)return fail(error);
 if(!isBookingCatalog(catalog))return fail("INVALID_CATALOG");
 const artist=catalog.find(a=>a.artist.id===r.artistId)?.artist;
 if(!ownerArtist(principal,artist,r))return fail("DENIED");
 if(r.status!=="requested"&&r.status!=="under_review"&&!(r.status==="approved_offer"&&r.offer?.acceptedAt===null&&now<r.offer.expiresAt))return fail("INVALID_TRANSITION");
 if(!obj(proposal)||!isId(proposal.id)||proposal.id===r.offer?.id||!isTimeRange(proposal.session)||!isWholeMinute(proposal.durationMinutes,1)||!isMoney(proposal.price))return fail("INVALID_OFFER");
 const minutes=proposal.acceptanceMinutes===undefined?DEFAULT_OFFER_ACCEPTANCE_MINUTES:proposal.acceptanceMinutes;
 if(!isWholeMinute(minutes,1))return fail("INVALID_OFFER");
 const expiry=Date.parse(now)+minutes*MINUTE_MS;
 if(!isSupportedEpoch(expiry))return fail("INVALID_OFFER");
 const available=candidateFor(catalog,selectionInput(r.selection,proposal.durationMinutes),now,proposal.session,occupancy);
 if(!available.ok)return fail(available.reason);
 // Artist explicitly quotes the total; this is not automatic cent rounding. All
 // offers, including unchanged terms, require the customer's explicit acceptance.
 const offer:OfferTerms={id:proposal.id,issuedAt:now,expiresAt:new Date(expiry).toISOString(),selection:available.selection,candidate:available.candidate,price:{currency:"USD",minor:proposal.price.minor},acceptedAt:null};
 return pass(advance(r,now,{status:"approved_offer",offer}));
}
export function acceptOffer(r:AppointmentRequest,principal:unknown,customer:unknown,catalog:unknown,expectedRevision:unknown,now:string,acceptance:unknown,occupancy:unknown):RequestResult{
 const error=transitionCheck(r,expectedRevision,now);if(error)return fail(error);
 if(!ownerCustomer(principal,customer,r,now))return fail("DENIED");
 const o=r.offer;
 if(r.status!=="approved_offer"||!o||o.acceptedAt!==null)return fail("INVALID_TRANSITION");
 if(now>=o.expiresAt)return fail("OFFER_EXPIRED");
 if(!obj(acceptance)||acceptance.offerId!==o.id||!isMoney(acceptance.price)||acceptance.price.minor!==o.price.minor||!isTimeRange(acceptance.session)||!rangeEqual(acceptance.session,o.candidate.session))return fail("TERMS_MISMATCH");
 const available=candidateFor(catalog,selectionInput(o.selection),now,o.candidate.session,occupancy);
 if(!available.ok)return fail(available.reason);
 if(!sameSelection(available.selection,o.selection)||!rangeEqual(available.candidate.occupied,o.candidate.occupied))return fail("STALE_OFFERING");
 return pass(advance(r,now,{offer:{...o,acceptedAt:now}}));
}
// A trusted internal expiry evaluation, not a customer/artist mutation endpoint.
// Accepted but not reserved offers remain subject to the original deadline here;
// the later hold/checkout operation must define handoff atomicity.
export function expireOffer(r:AppointmentRequest,expectedRevision:unknown,now:string):RequestResult{
 const error=transitionCheck(r,expectedRevision,now);if(error)return fail(error);
 if(r.status!=="approved_offer"||!r.offer||now<r.offer.expiresAt)return fail("INVALID_TRANSITION");
 return pass(advance(r,now,{status:"expired"}));
}
function artistRequestQueue(principal:unknown,artist:unknown,records:unknown):readonly AppointmentRequest[]{
 if(!isArtist(artist)||!denseArray(records)||!records.every(isAppointmentRequest))return [];
 if(!ownerArtist(principal,artist,{artistId:artist.id,id:"queue-intent",customerId:"queue-intent",status:"under_review"}))return [];
 // Intent-only queue summaries: no intake answers, customer identifiers or storage
 // references are sent to the artist by this function's public summary adapter.
 return records.filter(r=>r.artistId===artist.id&&(r.status==="requested"||r.status==="under_review"||r.status==="approved_offer")).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
}
export function artistQueueSummary(principal:unknown,artist:unknown,records:unknown){
 return artistRequestQueue(principal,artist,records).map(r=>({id:r.id,status:r.status,revision:r.revision,createdAt:r.createdAt,preferred:r.preferred?copyRange(r.preferred):null,offerExpiresAt:r.offer?.expiresAt??null}));
}
