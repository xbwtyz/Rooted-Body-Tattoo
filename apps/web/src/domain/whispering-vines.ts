// D-060 MV-01–03: trusted synthetic notification contracts. No addresses,
// provider calls, HTML, real messages, credentials or durable transport.
import {isId,isInstant} from "./contracts.ts";
import type {TimeRange} from "./contracts.ts";
import type {AppointmentRequest} from "./requests.ts";
import type {Reservation} from "./reservations.ts";
import type {IdentitySnapshot} from "./trusted-identity.ts";
type Kind="request-acknowledgment"|"artist-new-request"|"quote-issued"|"quote-accepted"|"appointment-confirmed";
type Recipient=Readonly<{kind:"customer"|"artist";id:string}>;
export type Notice=Readonly<{kind:Kind;bookingId:string;artistId:string;recipient:Recipient;at:string;version:number;session:TimeRange|null}>;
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
const headings:Record<Kind,string>={"request-acknowledgment":"Request received","artist-new-request":"New appointment request","quote-issued":"Quote ready for review","quote-accepted":"Quote accepted; checkout still required","appointment-confirmed":"Appointment confirmed"};
const courtesyText:Record<Courtesy,string>={none:"",welcome:"Thank you for visiting our studio.",thanks:"Thank you for your interest."};
export type RenderedNotice=Readonly<{subject:string;body:string;classification:"transactional-required"}>;
// Required state and reference cannot be replaced by optional studio/artist
// choices. Fixed synthetic text choices only; final editable copy is not ratified.
// Never interpolate intake, price, customer email, token, link or raw event data.
export function renderNotice(n:Notice,settings:TemplateSettings):RenderedNotice{
 const subject=headings[n.kind];
 const required=[subject,"Reference: "+n.bookingId];
 if(n.kind==="appointment-confirmed"&&n.session)required.push("Session (UTC): "+n.session.start+" — "+n.session.end);
 const choice=Object.hasOwn(settings.artists,n.artistId)?settings.artists[n.artistId]:settings.studio;
 const extra=isCourtesy(choice)?courtesyText[choice]:"";
 return {subject,body:[...required,...(extra?[extra]:[])].join("\n"),classification:"transactional-required"};
}
export type OutboxEntry=Readonly<{key:string;notice:Notice;rendered:RenderedNotice;state:"pending"|"failed"|"simulated-delivered";attempt:number;updatedAt:string}>;
export type Outbox=readonly OutboxEntry[];
const keyFor=(n:Notice)=>JSON.stringify([n.kind,n.bookingId,n.version,n.recipient.kind,n.recipient.id]);
// Immutable staging before authoritative commit; collision with changed content
// rejects the entire draft. Eligibility loss never silently discards a required
// notice: it remains queued, and delivery is blocked by the current directory.
export function stageNotices(base:Outbox,events:readonly Notice[],settings:TemplateSettings):Outbox|null{
 const draft=[...base];
 for(const n of events){
  if(!isId(n.bookingId)||!isId(n.artistId)||!isId(n.recipient.id)||!isInstant(n.at))return null;
  const key=keyFor(n),previous=draft.find(x=>x.key===key);
  if(previous){if(!same(previous.notice,n))return null;continue;}
  draft.push({key,notice:copy(n),rendered:renderNotice(n,settings),state:"pending",attempt:1,updatedAt:n.at});
 }
 return draft;
}
type DeliveryResult=Readonly<{ok:true;outbox:Outbox;changed:boolean}>|Readonly<{ok:false;reason:string}>;
const fail=(reason:string):DeliveryResult=>({ok:false,reason});
// Internal disposable worker, never a public endpoint. Attempt CAS, immutable
// staged content, current recipient authority and monotonic time. No automatic
// retry schedule, provider idempotency claim or actual delivery.
export function simulateNoticeDelivery(base:Outbox,key:unknown,expectedAttempt:unknown,now:string,identity:IdentitySnapshot,action:unknown):DeliveryResult{
 const row=base.find(x=>x.key===key);
 if(!row||!isInstant(now)||now<row.updatedAt||now<identity.now||!recipientEligible(row.notice,identity))return fail("DENIED");
 if(expectedAttempt!==row.attempt)return fail("STALE_ATTEMPT");
 if(action!=="fail"&&action!=="deliver"&&action!=="retry")return fail("INVALID_ACTION");
 if(action==="retry"){
  if(row.state!=="failed"||row.attempt===Number.MAX_SAFE_INTEGER)return fail("RETRY_NOT_ALLOWED");
  return {ok:true,changed:true,outbox:base.map(x=>x.key===key?{...x,state:"pending",attempt:x.attempt+1,updatedAt:now}:x)};
 }
 const state=action==="fail"?"failed":"simulated-delivered";
 if(row.state===state)return {ok:true,changed:false,outbox:base};
 if(row.state!=="pending")return fail("INVALID_TRANSITION");
 return {ok:true,changed:true,outbox:base.map(x=>x.key===key?{...x,state,updatedAt:now}:x)};
}
