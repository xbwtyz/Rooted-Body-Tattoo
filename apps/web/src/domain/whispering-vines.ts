// D-060 MV-01–03: trusted synthetic notification contracts. No addresses,
// provider calls, HTML, real messages, credentials or durable transport.
import {isId,isInstant,isTimeRange} from "./contracts.ts";
import type {TimeRange,Booking} from "./contracts.ts";
import {isSupportedEpoch} from "./calendar-time.ts";
import type {AppointmentRequest} from "./requests.ts";
import type {Reservation} from "./reservations.ts";
import type {IdentitySnapshot} from "./trusted-identity.ts";
type Kind="request-acknowledgment"|"artist-new-request"|"quote-issued"|"quote-accepted"|"appointment-confirmed"|"appointment-reminder";
type Recipient=Readonly<{kind:"customer"|"artist";id:string}>;
export type Notice=Readonly<{kind:Kind;bookingId:string;artistId:string;recipient:Recipient;at:string;version:number;session:TimeRange|null;dueAt?:string}>;
export type Courtesy="none"|"welcome"|"thanks";
export type TemplateSettings=Readonly<{studio:Courtesy;artists:Readonly<Record<string,Courtesy>>}>;
export const notificationDefaults:TemplateSettings=Object.freeze({studio:"none",artists:Object.freeze({})});
export function isCourtesy(v:unknown):v is Courtesy{return v==="none"||v==="welcome"||v==="thanks";}
const copy=<T>(v:T):T=>structuredClone(v);
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const customer=(r:{customerId:string}):Recipient=>({kind:"customer",id:r.customerId});
const artist=(r:{artistId:string}):Recipient=>({kind:"artist",id:r.artistId});
// Trusted transition arguments only: never derive from client-reported statuses.
// New request and each committed offer revision are distinct; acceptance is not
// appointment confirmation. No messages for seeded historical rows.
export function requestNotices(before:AppointmentRequest|null,after:AppointmentRequest):readonly Notice[]{
 if(before&&(before.id!==after.id||before.artistId!==after.artistId||before.customerId!==after.customerId||after.revision!==before.revision+1))return [];
 const event=(kind:Kind,recipient:Recipient,session:TimeRange|null=null):Notice=>({kind,bookingId:after.id,artistId:after.artistId,recipient,at:after.updatedAt,version:after.revision,session:copy(session)});
 if(!before&&after.status==="requested"&&after.revision===1)return [event("request-acknowledgment",customer(after)),event("artist-new-request",artist(after))];
 if(before&&after.status==="approved_offer"&&after.offer){
  const o=after.offer;
  if(o.acceptedAt===null)return [event("quote-issued",customer(after))];
  if(before.offer?.id===o.id&&before.offer.acceptedAt===null)return [event("quote-accepted",artist(after))];
 }
 return [];
}
export function confirmationNotices(before:Reservation|null,after:Reservation):readonly Notice[]{
 if(after.status!=="confirmed"||before&&(before.id!==after.id||before.artistId!==after.artistId||before.customerId!==after.customerId||before.status!=="awaiting_deposit"))return [];
 return [{kind:"appointment-confirmed",bookingId:after.id,artistId:after.artistId,recipient:customer(after),at:after.updatedAt,version:0,session:copy(after.candidate.session)}];
}
// RC28 is elapsed time, not two local calendar days. Canonical UTC is already
// authoritative; DST gaps/repeats cannot silently shift a scheduled instant.
export const REMINDER_LEAD_HOURS=48;
export function reminderDueAt(start:unknown):string|null{
 if(!isInstant(start))return null;
 const due=Date.parse(start)-REMINDER_LEAD_HOURS*60*60*1000;
 return isSupportedEpoch(due)?new Date(due).toISOString():null;
}
export function appointmentNotices(before:Reservation|null,after:Reservation):readonly Notice[]{
 const confirmation=confirmationNotices(before,after);
 if(!confirmation.length)return confirmation;
 const n=confirmation[0],dueAt=reminderDueAt(n.session?.start);
 // No new delivery rule is inferred for an unrepresentable schedule.
 return dueAt?[{...n,kind:"appointment-reminder",dueAt},...confirmation]:confirmation;
}
// Exact recipient binding is checked from authoritative identity snapshot.
// Accountless customer identity may receive a synthetic intent but never a
// credential or a real address; actual contact verification remains gated.
export function recipientEligible(n:Notice,identity:IdentitySnapshot):boolean{
 const r=n.recipient;
 if(r.kind==="artist"){
  const a=identity.artists.find(a=>a.id===r.id&&a.id===n.artistId&&a.status==="active");
  return !!a&&identity.accounts.some(x=>x.id===a.accountId&&x.status==="active"&&x.binding.kind==="artist"&&x.binding.artistId===a.id);
 }
 const c=identity.customers.find(c=>c.id===r.id);
 return !!c&&(c.accountId===null||identity.accounts.some(x=>x.id===c.accountId&&x.status==="active"&&x.binding.kind==="customer"&&x.binding.customerId===c.id));
}
const headings:Record<Kind,string>={"request-acknowledgment":"Request received","artist-new-request":"New appointment request","quote-issued":"Quote ready for review","quote-accepted":"Quote accepted; checkout still required","appointment-confirmed":"Appointment confirmed","appointment-reminder":"Upcoming appointment reminder"};
const courtesyText:Record<Courtesy,string>={none:"",welcome:"Thank you for visiting our studio.",thanks:"Thank you for your interest."};
export type RenderedNotice=Readonly<{subject:string;body:string;classification:"transactional-required"}>;
// Required state and reference cannot be replaced by optional studio/artist
// choices. Fixed synthetic text choices only; final editable copy is not ratified.
// Never interpolate intake, price, customer email, token, link or raw event data.
export function renderNotice(n:Notice,settings:TemplateSettings):RenderedNotice{
 const subject=headings[n.kind];
 const required=[subject,"Reference: "+n.bookingId];
 if((n.kind==="appointment-confirmed"||n.kind==="appointment-reminder")&&n.session)required.push("Session (UTC): "+n.session.start+" — "+n.session.end);
 const choice=Object.hasOwn(settings.artists,n.artistId)?settings.artists[n.artistId]:settings.studio;
 const extra=isCourtesy(choice)?courtesyText[choice]:"";
 return {subject,body:[...required,...(extra?[extra]:[])].join("\n"),classification:"transactional-required"};
}
export type OutboxEntry=Readonly<{key:string;notice:Notice;rendered:RenderedNotice;state:"pending"|"failed"|"simulated-delivered"|"policy-pending"|"suppressed";attempt:number;updatedAt:string;suppression?:"appointment-obsolete"|"appointment-started"}>;
export type Outbox=readonly OutboxEntry[];
const keyFor=(n:Notice)=>JSON.stringify([n.kind,n.bookingId,n.version,n.recipient.kind,n.recipient.id]);
// Reject malformed or category-confused internal records at the staging boundary.
// Shape validation is not authority: trusted transitions still own recipient IDs.
function validNotice(n:Notice):boolean{
 if(!n||typeof n!=="object"||!Object.hasOwn(headings,n.kind)||!isId(n.bookingId)||!isId(n.artistId)||!isInstant(n.at)||
  !n.recipient||!isId(n.recipient.id)||!Number.isSafeInteger(n.version)||n.version<0)return false;
 const artistKind=n.kind==="artist-new-request"||n.kind==="quote-accepted";
 if(n.recipient.kind!==(artistKind?"artist":"customer"))return false;
 const appointmentKind=n.kind==="appointment-confirmed"||n.kind==="appointment-reminder";
 return appointmentKind?isTimeRange(n.session)&&n.version===0:n.session===null&&n.version>=1;
}
// Immutable staging before authoritative commit; collision with changed content
// rejects the entire draft. Eligibility loss never silently discards a required
// notice: it remains queued, and delivery is blocked by the current directory.
export function stageNotices(base:Outbox,events:readonly Notice[],settings:TemplateSettings):Outbox|null{
 const draft=[...base];
 for(const n of events){
  if(!validNotice(n))return null;
  if(n.kind==="appointment-reminder"){
   if(n.recipient.kind!=="customer"||!isTimeRange(n.session)||!isInstant(n.dueAt)||n.dueAt!==reminderDueAt(n.session.start))return null;
  }else if(n.dueAt!==undefined)return null;
  const key=keyFor(n),previous=draft.find(x=>x.key===key);
  if(previous){if(!same(previous.notice,n))return null;continue;}
  draft.push({key,notice:copy(n),rendered:renderNotice(n,settings),state:n.kind==="appointment-reminder"&&n.dueAt!<n.at?"policy-pending":"pending",attempt:1,updatedAt:n.at});
 }
 return draft;
}
// Revalidate against authoritative booking state, not a caller-supplied
// delivery status. Historical sends and prior suppressions are immutable.
// A review request, imported busy interval, or artist deactivation is not a
// cancellation. Deactivation blocks delivery separately, without erasing the row.
function reminderObsolete(n:Notice,bookings:readonly Booking[],now:string):OutboxEntry["suppression"]{
 if(n.kind!=="appointment-reminder")return undefined;
 const b=bookings.find(x=>x.id===n.bookingId);
 if(!b||b.status!=="confirmed"||b.artistId!==n.artistId||b.customerId!==n.recipient.id||
  !b.slot||!n.session||b.slot.start!==n.session.start||b.slot.end!==n.session.end)return "appointment-obsolete";
 return now>=b.slot.start?"appointment-started":undefined;
}
export function revalidateScheduledNotices(base:Outbox,bookings:readonly Booking[],now:string):Outbox{
 if(!isInstant(now))return base;
 return base.map(row=>{
  if(row.notice.kind!=="appointment-reminder"||row.state==="simulated-delivered"||row.state==="suppressed"||now<row.updatedAt)return row;
  const suppression=reminderObsolete(row.notice,bookings,now);
  return suppression?{...row,state:"suppressed" as const,suppression,updatedAt:now}:row;
 });
}
// Preparation/aftercare are not active delivery events. Optional settings
// control only these proposed messages, never required transactional notices.
export type OptionalChoices=Readonly<{preparation:boolean;aftercare:boolean}>;
export type OptionalSettings=Readonly<{studio:OptionalChoices;artists:Readonly<Record<string,OptionalChoices>>}>;
export const optionalDefaults:OptionalSettings=Object.freeze({studio:Object.freeze({preparation:true,aftercare:true}),artists:Object.freeze({})});
export function isOptionalChoices(v:unknown):v is OptionalChoices{
 if(typeof v!=="object"||v===null||Array.isArray(v))return false;
 const x=v as Record<string,unknown>;
 return Object.keys(x).length===2&&Object.hasOwn(x,"preparation")&&Object.hasOwn(x,"aftercare")&&typeof x.preparation==="boolean"&&typeof x.aftercare==="boolean";
}
export function optionalMessagePlan(booking:Booking,settings:OptionalSettings){
 const choice=Object.hasOwn(settings.artists,booking.artistId)?settings.artists[booking.artistId]:settings.studio;
 return {bookingId:booking.id,classification:"optional-transactional" as const,
  preparation:!choice.preparation?"disabled" as const:booking.status==="confirmed"?"timing-content-policy-pending" as const:"appointment-ineligible" as const,
  aftercare:!choice.aftercare?"disabled" as const:booking.status==="completed"?"timing-content-policy-pending" as const:
   booking.status==="confirmed"?"completion-evidence-required" as const:"appointment-ineligible" as const};
}
type DeliveryResult=Readonly<{ok:true;outbox:Outbox;changed:boolean}>|Readonly<{ok:false;reason:string}>;
const fail=(reason:string):DeliveryResult=>({ok:false,reason});
// Internal disposable worker, never a public endpoint. Attempt CAS, immutable
// staged content, current recipient authority and monotonic time. No automatic
// retry schedule, provider idempotency claim or actual delivery.
export function simulateNoticeDelivery(base:Outbox,key:unknown,expectedAttempt:unknown,now:string,identity:IdentitySnapshot,action:unknown,bookings?:readonly Booking[]):DeliveryResult{
 const row=base.find(x=>x.key===key);
 if(!row||!validNotice(row.notice)||!isInstant(now)||now<row.updatedAt||now<identity.now||!recipientEligible(row.notice,identity))return fail("DENIED");
 if(expectedAttempt!==row.attempt)return fail("STALE_ATTEMPT");
 if(action!=="fail"&&action!=="deliver"&&action!=="retry")return fail("INVALID_ACTION");
 if(row.notice.kind==="appointment-reminder"){
  if(!bookings)return fail("AUTHORITATIVE_BOOKING_REQUIRED");
  if(row.state==="suppressed")return fail("NOTIFICATION_SUPPRESSED");
  if(row.state!=="simulated-delivered"&&reminderObsolete(row.notice,bookings,now))return fail("NOTIFICATION_OBSOLETE");
  if(row.state==="policy-pending")return fail("TIMING_POLICY_PENDING");
  const a=identity.artists.find(x=>x.id===row.notice.artistId&&x.status==="active");
  if(!a||!identity.accounts.some(x=>x.id===a.accountId&&x.status==="active"&&x.binding.kind==="artist"&&x.binding.artistId===a.id))
   return fail("ARTIST_INACTIVE");
  if(!isInstant(row.notice.dueAt)||now<row.notice.dueAt)return fail("NOT_DUE");
 }
 if(action==="retry"){
  if(row.state!=="failed"||row.attempt===Number.MAX_SAFE_INTEGER)return fail("RETRY_NOT_ALLOWED");
  return {ok:true,changed:true,outbox:base.map(x=>x.key===key?{...x,state:"pending",attempt:x.attempt+1,updatedAt:now}:x)};
 }
 const state=action==="fail"?"failed":"simulated-delivered";
 if(row.state===state)return {ok:true,changed:false,outbox:base};
 if(row.state!=="pending")return fail("INVALID_TRANSITION");
 return {ok:true,changed:true,outbox:base.map(x=>x.key===key?{...x,state,updatedAt:now}:x)};
}
