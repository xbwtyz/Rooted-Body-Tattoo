// D-057 / SV-07–09. Trusted private synthetic financial projections and review
// intents. No provider I/O, accounting settlement, actual refund or collection.
import {isMoney} from "./contracts.ts";
import type {Money} from "./contracts.ts";
import {reservationFinancialProjection} from "./reservations.ts";
import type {Reservation} from "./reservations.ts";
import type {PaymentReceipt} from "./payment-events.ts";
import {privateDepositReceipt} from "./sealed-vault.ts";
const categories=["reconcile-late","reconcile-delayed","reconcile-additional","reconcile-stale-attempt"] as const;
export type CollectionCategory=typeof categories[number];
const money=(minor:bigint):Money|null=>minor<=BigInt(Number.MAX_SAFE_INTEGER)?{currency:"USD",minor:Number(minor)}:null;
// One collection per distinct charge; duplicate notifications are not funds.
// Never sum into a lossy JS number. No raw event/charge IDs in returned views.
export function financialRecoveryProjection(r:Reservation,receipts:readonly PaymentReceipt[]){
 const seen=new Set<string>();
 const counts:Record<CollectionCategory,number>={"reconcile-late":0,"reconcile-delayed":0,"reconcile-additional":0,"reconcile-stale-attempt":0};
 let unresolved=BigInt(0),duplicateNotifications=0;
 for(const p of receipts){
  const e=p.event;
  if(e.bookingId!==r.id||e.outcome!=="succeeded"||e.chargeId===null)continue;
  if(p.disposition==="duplicate-charge"){duplicateNotifications++;continue;}
  if(seen.has(e.chargeId))continue;
  seen.add(e.chargeId);
  for(const category of categories)if(p.disposition===category){counts[category]++;unresolved+=BigInt(e.amount.minor);}
 }
 const finance=reservationFinancialProjection(r);
 const unresolvedCount=Object.values(counts).reduce((a,b)=>a+b,0);
 return {bookingId:r.id,artistId:r.artistId,...finance,
  acceptedPrice:{currency:r.acceptedPrice.currency,minor:r.acceptedPrice.minor},
  depositDue:{currency:r.depositDue.currency,minor:r.depositDue.minor},
  depositWaived:r.intent?.state==="waived",
  unresolvedCollections:{count:unresolvedCount,amount:money(unresolved),byCategory:counts},
  duplicateNotifications,
  reviewRequired:unresolvedCount>0||(finance.balance?.overpaid.minor??0)>0,
  settlement:"policy-pending" as const};
}
export type FinancialReviewKind="refund-review"|"reconciliation-review";
export type FinancialReviewProposal=Readonly<{kind:"refund-review";amount:Money}|{kind:"reconciliation-review"}>;
// Refund review is limited to the verified credited deposit. This is not
// eligibility or a refundable-balance assertion: policy/provider truth is gated.
// Uncredited collections are handled separately via reconciliation review.
export function reviewProposal(r:Reservation,receipts:readonly PaymentReceipt[],kind:FinancialReviewKind,amount:unknown):FinancialReviewProposal|null{
 if(kind==="reconciliation-review")
  return amount===undefined&&financialRecoveryProjection(r,receipts).reviewRequired?{kind}:null;
 if(kind!=="refund-review"||!isMoney(amount)||amount.minor<=0)return null;
 const credited=privateDepositReceipt(r,receipts);
 if(!credited||amount.currency!==credited.amount.currency||amount.minor>credited.amount.minor)return null;
 return {kind,amount:{currency:amount.currency,minor:amount.minor}};
}
