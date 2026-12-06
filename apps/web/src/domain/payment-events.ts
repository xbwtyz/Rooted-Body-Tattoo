// Trusted synthetic fixture registry schema. Not a provider signature verifier.
import {isId,isInstant,isMoney} from "./contracts.ts";
import type {Money} from "./contracts.ts";
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
export type SyntheticPaymentEvent=Readonly<{
 id:string;bookingId:string;intentId:string;attempt:number;occurredAt:string;
 amount:Money;outcome:"failed"|"succeeded";chargeId:string|null;
}>;
export function isSyntheticPaymentEvent(v:unknown):v is SyntheticPaymentEvent{
 return obj(v)&&isId(v.id)&&isId(v.bookingId)&&isId(v.intentId)&&typeof v.attempt==="number"&&Number.isSafeInteger(v.attempt)&&v.attempt>=1&&
 isInstant(v.occurredAt)&&isMoney(v.amount)&&v.amount.minor>0&&
 (v.outcome==="failed"&&v.chargeId===null||v.outcome==="succeeded"&&isId(v.chargeId));
}
export type PaymentIntent=Readonly<{id:string;bookingId:string;amount:Money;holdStart:string;holdEnd:string;attempt:number;attemptStartedAt:string;attemptStarts:readonly string[];state:"pending"|"failed"|"paid"|"waived"|"expired"}>;
export type EventDisposition="failed"|"ignored-stale-failure"|"confirmed"|"reconcile-late"|"reconcile-delayed"|"reconcile-additional"|"reconcile-stale-attempt"|"duplicate-charge";
export type PaymentReceipt=Readonly<{event:SyntheticPaymentEvent;receivedAt:string;disposition:EventDisposition}>;
export type WaiverAudit=Readonly<{bookingId:string;accountId:string;at:string;reason:string;waivedAmount:Money}>;
export type PriceProposal=Readonly<{id:string;previous:Money;proposed:Money;issuedAt:string;acceptedAt:string|null}>;

 // Compare canonical financial fields, never caller-controlled serialization order.
export function samePaymentEvent(a:SyntheticPaymentEvent,b:SyntheticPaymentEvent):boolean{
 return a.id===b.id&&a.bookingId===b.bookingId&&a.intentId===b.intentId&&a.attempt===b.attempt&&
 a.occurredAt===b.occurredAt&&a.amount.currency===b.amount.currency&&a.amount.minor===b.amount.minor&&
 a.outcome===b.outcome&&a.chargeId===b.chargeId;
}
