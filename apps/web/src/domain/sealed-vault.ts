// D-055 / SV-01–03. Private provider-independent contracts; no I/O or real verification.
// Fixture references are deterministic test evidence, never bearer secrets or signatures.
import {isId,isInstant} from "./contracts.ts";
import type {Money} from "./contracts.ts";
import {isSupportedEpoch} from "./calendar-time.ts";
import {denseArray} from "./intake.ts";
import {isSyntheticPaymentEvent,samePaymentEvent,hasUnresolvedCollection} from "./payment-events.ts";
import type {SyntheticPaymentEvent,PaymentReceipt} from "./payment-events.ts";
import type {Reservation} from "./reservations.ts";
import type {SyntheticBookingRepository,TransactionResult} from "./booking-repository.ts";
type Obj=Record<string,unknown>;
const object=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const exact=(v:Obj,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const copy=<T>(v:T):T=>structuredClone(v);
const eventKeys=["id","bookingId","intentId","attempt","occurredAt","amount","outcome","chargeId"];
type Delivery=Readonly<{reference:string;event:SyntheticPaymentEvent}>;
function validDelivery(v:unknown):v is Delivery{
 return object(v)&&exact(v,["reference","event"])&&isId(v.reference)&&object(v.event)&&
 exact(v.event,eventKeys)&&object(v.event.amount)&&exact(v.event.amount,["currency","minor"])&&
 isSyntheticPaymentEvent(v.event);
}
export type CheckoutContract=Readonly<{kind:"payment-required";bookingId:string;intentId:string;attempt:number;amount:Money;holdExpiresAt:string}>
 |Readonly<{kind:"no-payment-required"|"paid"|"waived"|"retry-required"|"reconciliation-required"|"unavailable";bookingId:string}>;
 // Only call on authoritative owned reservation data. No client-selected amount, URL,
 // card data, provider identifier or claim that money has actually been collected.
export function checkoutContract(r:Reservation,now:string,receipts:readonly PaymentReceipt[]=[]):CheckoutContract{
 const bookingId=r.id,i=r.intent;
 if(!isInstant(now)||!isSupportedEpoch(Date.parse(now))||now<r.updatedAt)return {kind:"unavailable",bookingId};
 if(hasUnresolvedCollection(bookingId,receipts))return {kind:"reconciliation-required",bookingId};
 if(r.status==="confirmed"){
  if(r.depositDue.minor===0&&i===null)return {kind:"no-payment-required",bookingId};
  if(i?.state==="paid")return {kind:"paid",bookingId};
  if(i?.state==="waived")return {kind:"waived",bookingId};
 }
 if(r.status!=="awaiting_deposit"||!i||now>=i.holdEnd||now>=r.candidate.session.start)return {kind:"unavailable",bookingId};
 if(i.state==="failed")return {kind:"retry-required",bookingId};
 if(i.state!=="pending"||i.amount.minor<=0)return {kind:"unavailable",bookingId};
 return {kind:"payment-required",bookingId,intentId:i.id,attempt:i.attempt,amount:copy(i.amount),holdExpiresAt:i.holdEnd};
}
export type PrivateDepositReceipt=Readonly<{bookingId:string;amount:Money;creditedAt:string}>;
 // Only the one actually credited deposit, not failed, late or duplicate events.
 // No raw payment IDs, reconciliation, customer metadata, or waiver details.
export function privateDepositReceipt(r:Reservation,receipts:readonly PaymentReceipt[]):PrivateDepositReceipt|null{
 if(r.status!=="confirmed"||r.intent?.state!=="paid"||r.creditedDeposit.minor<=0)return null;
 const matches=receipts.filter(p=>p.disposition==="confirmed"&&p.event.outcome==="succeeded"&&
 p.event.bookingId===r.id&&p.event.intentId===r.intent?.id&&p.event.attempt===r.intent?.attempt&&
 p.event.amount.currency===r.creditedDeposit.currency&&p.event.amount.minor===r.creditedDeposit.minor);
 if(matches.length!==1)return null;
 return {bookingId:r.id,amount:copy(r.creditedDeposit),creditedAt:matches[0].receivedAt};
}
export class SyntheticVerifiedPaymentAdapter{
 #fixtures:Map<string,SyntheticPaymentEvent>;
 constructor(fixtures:unknown){
  const source=copy(fixtures);
  if(!denseArray(source)||!source.every(validDelivery))throw Error("INVALID_PAYMENT_FIXTURES");
  this.#fixtures=new Map();
  const events=new Map<string,SyntheticPaymentEvent>();
  for(const {reference,event} of source){
   const prior=events.get(event.id);
   if(this.#fixtures.has(reference)||reference===event.id||reference===event.bookingId||reference===event.intentId||
    reference===event.chargeId||(prior&&!samePaymentEvent(prior,event)))throw Error("INVALID_PAYMENT_FIXTURES");
   this.#fixtures.set(reference,event);events.set(event.id,event);
  }
  // A fixture reference cannot be any event identifier, even from another fixture.
  for(const ref of this.#fixtures.keys())for(const event of events.values())
   if(ref===event.id||ref===event.bookingId||ref===event.intentId||ref===event.chargeId)throw Error("INVALID_PAYMENT_FIXTURES");
 }
 // No raw event ID, client success flag, caller-selected verifier or mutable proof.
 // Both the full delivery and the ledger's own trusted seed must match.
 ingest(repository:Pick<SyntheticBookingRepository,"applyVerifiedPaymentDelivery">,expected:unknown,now:string,delivery:unknown):TransactionResult{
  let input:unknown;
  try{input=copy(delivery);}catch{return {ok:false,reason:"UNVERIFIED_EVENT"};}
  if(!validDelivery(input))return {ok:false,reason:"UNVERIFIED_EVENT"};
  const verified=this.#fixtures.get(input.reference);
  if(!verified||!samePaymentEvent(verified,input.event))return {ok:false,reason:"UNVERIFIED_EVENT"};
  return repository.applyVerifiedPaymentDelivery(expected,now,copy(verified));
 }
}
