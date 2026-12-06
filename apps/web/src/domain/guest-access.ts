// Verified-context simulation only. Grant IDs are fixture identifiers, NOT bearer tokens.
import {isId,isInstant,isCustomer,isBooking} from "./contracts.ts";
import type {Customer,Booking} from "./contracts.ts";
import type {Principal} from "./authorization.ts";
import {decide} from "./authorization.ts";
import {denseArray} from "./intake.ts";
import {reservationBalance} from "./reservations.ts";
import type {Reservation} from "./reservations.ts";
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
export const guestScopes=["view","checkout","retry","accept-price","cancel","reschedule","balance"] as const;
export type GuestScope=typeof guestScopes[number];
export type CustomerAccount=Readonly<{accountId:string;customerId:string;status:"active"|"invited"|"deactivated"}>;
export type AccessGrant=Readonly<{id:string;bookingId:string;customerId:string;issuedAt:string;expiresAt:string;revokedAt:string|null;scopes:readonly GuestScope[]}>;
export type AccessPolicy=Readonly<{maximumGrantMinutes:number}>;
export type CustomerAccessSeed=Readonly<{customers:readonly Customer[];accounts:readonly CustomerAccount[];grants:readonly AccessGrant[];policy:AccessPolicy}>;
export type CustomerActor=Readonly<{kind:"account";accountId:string}|{kind:"grant";grantId:string}>;
export type ChangePolicy=Readonly<{artistId:string;cancel:"disabled"|"review"|"automatic";reschedule:"disabled"|"review"|"automatic"}>;
export type AccessContext=Readonly<{principal:Principal;customer:Customer}>;
const scope=(v:unknown):v is GuestScope=>typeof v==="string"&&(guestScopes as readonly string[]).includes(v);
const account=(v:unknown):v is CustomerAccount=>obj(v)&&isId(v.accountId)&&isId(v.customerId)&&(v.status==="active"||v.status==="invited"||v.status==="deactivated");
export function isAccessGrant(v:unknown):v is AccessGrant{
 return obj(v)&&isId(v.id)&&isId(v.bookingId)&&isId(v.customerId)&&isInstant(v.issuedAt)&&isInstant(v.expiresAt)&&v.issuedAt<v.expiresAt&&
 (v.revokedAt===null||isInstant(v.revokedAt)&&v.revokedAt>=v.issuedAt)&&denseArray(v.scopes)&&v.scopes.length>0&&v.scopes.every(scope)&&new Set(v.scopes).size===v.scopes.length;
}
export function isChangePolicy(v:unknown):v is ChangePolicy{
 return obj(v)&&isId(v.artistId)&&(v.cancel==="disabled"||v.cancel==="review"||v.cancel==="automatic")&&(v.reschedule==="disabled"||v.reschedule==="review"||v.reschedule==="automatic");
}
export function isCustomerAccessSeed(v:unknown):v is CustomerAccessSeed{
 if(!obj(v)||!denseArray(v.customers)||!v.customers.every(isCustomer)||!denseArray(v.accounts)||!v.accounts.every(account)||!denseArray(v.grants)||!v.grants.every(isAccessGrant)||!obj(v.policy))return false;
 const max=v.policy.maximumGrantMinutes;
 if(typeof max!=="number"||!Number.isSafeInteger(max)||max<1||!Number.isSafeInteger(max*60000))return false;
 const customers=new Map(v.customers.map(c=>[c.id,c])),accounts=new Map(v.accounts.map(a=>[a.accountId,a]));
 if(customers.size!==v.customers.length||accounts.size!==v.accounts.length||new Set(v.grants.map(g=>g.id)).size!==v.grants.length)return false;
 const bindings=new Map<string,string>();
 for(const g of v.grants){
  const owner=bindings.get(g.bookingId);
  if(owner!==undefined&&owner!==g.customerId)return false;
  bindings.set(g.bookingId,g.customerId);
 }
 return v.accounts.every(a=>customers.get(a.customerId)?.accountId===a.accountId)&&
 v.customers.every(c=>c.accountId===null||accounts.get(c.accountId)?.customerId===c.id)&&
 v.grants.every(g=>customers.has(g.customerId)&&Date.parse(g.expiresAt)-Date.parse(g.issuedAt)<=max*60000);
}
// Callers supply actor references from a trusted synthetic adapter. Never use
// user-provided account/grant IDs as authentication in a real transport.
export function resolveCustomerAccess(seed:CustomerAccessSeed,actor:unknown,bookingId:unknown,customerId:unknown,action:GuestScope,now:unknown):AccessContext|null{
 if(!obj(actor)||!isId(bookingId)||!isId(customerId)||!isInstant(now)||!scope(action))return null;
 const customer=seed.customers.find(c=>c.id===customerId);if(!customer)return null;
 if(actor.kind==="account"){
  const a=seed.accounts.find(a=>a.accountId===actor.accountId);
  if(!a||a.status!=="active"||a.customerId!==customer.id||customer.accountId!==a.accountId)return null;
  return {customer,principal:{kind:"customer",accountId:a.accountId,customerId:customer.id,status:"active"}};
 }
 if(actor.kind!=="grant")return null;
 const g=seed.grants.find(g=>g.id===actor.grantId);
 if(!g||g.bookingId!==bookingId||g.customerId!==customer.id||now<g.issuedAt||now>=g.expiresAt||g.revokedAt!==null||!g.scopes.includes(action))return null;
 return {customer,principal:{kind:"guest-booking",bookingId,expiresAt:g.expiresAt,revoked:false}};
}
export function revokeGrant(seed:CustomerAccessSeed,id:unknown,now:unknown):CustomerAccessSeed|null{
 if(!isId(id)||!isInstant(now))return null;
 const g=seed.grants.find(g=>g.id===id);
 if(!g||g.revokedAt!==null||now<g.issuedAt)return null;
 return {...seed,grants:seed.grants.map(x=>x.id===id?{...x,revokedAt:now}:x)};
}
export function customerAppointmentProjection(r:Reservation){
 return {id:r.id,artistId:r.artistId,status:r.status,mode:r.mode,session:{start:r.candidate.session.start,end:r.candidate.session.end},holdExpiresAt:r.status==="awaiting_deposit"?r.hold?.range.end??null:null,
  finalPrice:{currency:r.finalPrice.currency,minor:r.finalPrice.minor},creditedDeposit:{currency:r.creditedDeposit.currency,minor:r.creditedDeposit.minor},balance:reservationBalance(r)};
}
export type ManagementIntent="cancel"|"reschedule"|"balance";
export type IntentResult="denied"|"disabled"|"review-intent"|"automatic-policy-pending"|"balance-intent"|"policy-pending";
export function appointmentIntent(context:AccessContext|null,booking:Booking,action:ManagementIntent,policy:ChangePolicy|undefined,now:string):IntentResult{
 if(!context||!isBooking(booking)||booking.customerId!==context.customer.id||decide(context.principal,"booking.read",{kind:"booking",booking,customer:context.customer},now)!=="allow-intent")return "denied";
 if(booking.status!=="confirmed")return "denied";
 if(action==="balance")return "balance-intent";
 if(!policy||policy.artistId!==booking.artistId)return "policy-pending";
 const mode=policy[action];
 return mode==="disabled"?"disabled":mode==="review"?"review-intent":"automatic-policy-pending";
}
