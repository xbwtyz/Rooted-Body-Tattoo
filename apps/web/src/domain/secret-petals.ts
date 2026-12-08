// MV-07–09. Trusted synthetic contracts only. No addresses in projections,
// no tokens, URLs, message transport, marketing delivery or SMS activation.
import {isId,isInstant} from "./contracts.ts";
import type {IdentitySnapshot} from "./trusted-identity.ts";
import type {PassageSnapshot,LinkRecord} from "./private-passage.ts";
import type {Booking} from "./contracts.ts";
export type RecoveryDeliveryState="pending"|"failed"|"simulated-delivered";
export type RecoveryDelivery=Readonly<{linkId:string;state:RecoveryDeliveryState;attempt:number;updatedAt:string}>;
const copy=<T>(v:T):T=>structuredClone(v);
export function liveRecoveryRecipient(link:LinkRecord,identity:IdentitySnapshot,booking:Booking|undefined,now:string):boolean{
 if(!isInstant(now)||now<identity.now||!booking||booking.id!==link.bookingId||booking.customerId!==link.customerId)return false;
 const c=identity.customers.find(c=>c.id===link.customerId&&c.email===link.email);
 return !!c&&(c.accountId===null||identity.accounts.some(a=>a.id===c.accountId&&a.status==="active"&&a.binding.kind==="customer"&&a.binding.customerId===c.id));
}
// Separate delivery from link consumption. A simulated delivery is not proof
// of possession; only PrivatePassage's verifier may authorize redemption.
export function recoveryDeliveryEligibility(passage:PassageSnapshot,linkId:unknown,identity:IdentitySnapshot,bookings:readonly Booking[],now:string){
 if(!isId(linkId)||!isInstant(now)||now<passage.now||now<identity.now)return "denied" as const;
 const l=passage.links.find(l=>l.id===linkId),intent=passage.deliveries.find(d=>d.linkId===linkId);
 if(!l||!intent||intent.at!==l.issuedAt||intent.destination!==l.email)return "denied" as const;
 if(passage.blockedBookings.includes(l.bookingId)||l.revokedAt!==null)return "revoked" as const;
 if(l.usedAt!==null)return "consumed" as const;
 if(now<l.issuedAt||now>=l.expiresAt)return "expired" as const;
 return liveRecoveryRecipient(l,identity,bookings.find(b=>b.id===l.bookingId),now)?"eligible" as const:"denied" as const;
}
export function recoveryDeliveryDraft(passage:PassageSnapshot,base:readonly RecoveryDelivery[]):readonly RecoveryDelivery[]{
 const rows=[...base];
 for(const d of passage.deliveries){
  if(!rows.some(x=>x.linkId===d.linkId))rows.push({linkId:d.linkId,state:"pending",attempt:1,updatedAt:d.at});
 }
 return rows;
}
export function simulateRecoveryDelivery(passage:PassageSnapshot,base:readonly RecoveryDelivery[],linkId:unknown,attempt:unknown,now:string,identity:IdentitySnapshot,bookings:readonly Booking[],action:unknown){
 const row=base.find(x=>x.linkId===linkId);
 const eligibility=recoveryDeliveryEligibility(passage,linkId,identity,bookings,now);
 const fail=(reason:string)=>({ok:false as const,reason});
 if(!row||eligibility!=="eligible"||now<row.updatedAt)return fail("DENIED");
 if(attempt!==row.attempt)return fail("STALE_ATTEMPT");
 if(action!=="fail"&&action!=="deliver"&&action!=="retry")return fail("INVALID_ACTION");
 if(action==="retry"){
  if(row.state!=="failed"||row.attempt===Number.MAX_SAFE_INTEGER)return fail("RETRY_NOT_ALLOWED");
  return {ok:true as const,changed:true,rows:base.map(x=>x.linkId===linkId?{...x,state:"pending" as const,attempt:x.attempt+1,updatedAt:now}:x)};
 }
 const state=action==="fail"?"failed" as const:"simulated-delivered" as const;
 if(row.state===state)return {ok:true as const,changed:false,rows:base};
 if(row.state!=="pending")return fail("INVALID_TRANSITION");
 return {ok:true as const,changed:true,rows:base.map(x=>x.linkId===linkId?{...x,state,updatedAt:now}:x)};
}
// Called only after an account owner or verified appointment-scoped guest
// has been authorized. No record identifiers, destinations, proofs or raw audit.
export function recoveryAuditProjection(passage:PassageSnapshot,rows:readonly RecoveryDelivery[],bookingId:string,now:string){
 if(!isInstant(now)||now<passage.now)return [];
 return copy(passage.links.filter(l=>l.bookingId===bookingId).map(l=>{
  const row=rows.find(x=>x.linkId===l.id);
  const lifecycle=passage.blockedBookings.includes(l.bookingId)||l.revokedAt!==null?"revoked":l.usedAt!==null?"consumed":now>=l.expiresAt?"expired":"available";
  return {classification:"transactional-required" as const,issuedAt:l.issuedAt,expiresAt:l.expiresAt,lifecycle,delivery:row?.state??"pending",attempt:row?.attempt??1};
 }));
}
export type CommunicationConsent=Readonly<{marketingEmail:boolean;sms:boolean}>;
export const consentDefault:CommunicationConsent=Object.freeze({marketingEmail:false,sms:false});
export function isCommunicationConsent(v:unknown):v is CommunicationConsent{
 if(typeof v!=="object"||v===null||Array.isArray(v))return false;
 const x=v as Record<string,unknown>;
 return Object.keys(x).length===2&&Object.hasOwn(x,"marketingEmail")&&Object.hasOwn(x,"sms")&&typeof x.marketingEmail==="boolean"&&typeof x.sms==="boolean";
}
// This is classification/consent planning only, never permission to send.
// A booking or optional transactional preference is not marketing consent.
// SMS purpose-specific consent, unsubscribe, final copy and transport are gated.
export function communicationEligibility(consent:CommunicationConsent,category:unknown,channel:unknown){
 if(!isCommunicationConsent(consent))return "denied" as const;
 if(channel==="sms")return category==="marketing"||category==="transactional-required"||category==="optional-transactional"?(consent.sms?"sms-policy-pending":"sms-consent-required"):"denied";
 if(channel!=="email")return "denied" as const;
 if(category==="transactional-required")return "synthetic-transactional-only" as const;
 if(category==="optional-transactional")return "optional-policy-pending" as const;
 if(category==="marketing")return consent.marketingEmail?"marketing-policy-pending" as const:"marketing-consent-required" as const;
 return "denied" as const;
}
