// CA-04–06. Trusted synthetic reporting contracts; no provider or external I/O.
// Amounts are exact integer cents, not revenue recognition or settlement.
import type {Money,TimeRange} from "./contracts.ts";
import type {Reservation,ReservationSnapshot} from "./reservations.ts";
import type {AppointmentRequest} from "./requests.ts";
import {financialRecoveryProjection} from "./balanced-harvest.ts";
import {isTimeRange} from "./contracts.ts";
const money=(n:bigint):Money|null=>n<=BigInt(Number.MAX_SAFE_INTEGER)?{currency:"USD",minor:Number(n)}:null;
const copy=<T>(v:T):T=>structuredClone(v);
export function financialStatement(ledger:ReservationSnapshot,now:string,artistId?:string){
 const rows=ledger.reservations.filter(r=>artistId===undefined||r.artistId===artistId);
 const confirmed=rows.filter(r=>r.status==="confirmed");
 let agreed=BigInt(0),credited=BigInt(0),due=BigInt(0),overpaid=BigInt(0),unresolved=BigInt(0);
 let unresolvedOverflow=false,reconciliationCases=0,unresolvedCount=0;
 for(const r of rows){
  const p=financialRecoveryProjection(r,ledger.receipts);
  if(r.status==="confirmed"){
   agreed+=BigInt(p.finalPrice.minor);credited+=BigInt(p.creditedDeposit.minor);
   due+=BigInt(p.balance?.due.minor??0);overpaid+=BigInt(p.balance?.overpaid.minor??0);
  }
  if(p.reviewRequired)reconciliationCases++;
  unresolvedCount+=p.unresolvedCollections.count;
  if(p.unresolvedCollections.amount===null)unresolvedOverflow=true;
  else unresolved+=BigInt(p.unresolvedCollections.amount.minor);
 }
 return {asOf:now,scope:artistId===undefined?"studio-aggregate" as const:"own-artist" as const,
  confirmedAppointments:confirmed.length,agreedAppointmentValue:money(agreed),creditedDeposits:money(credited),
  remainingBalances:money(due),overpayments:money(overpaid),reconciliationCases,
  unresolvedCollections:{count:unresolvedCount,amount:unresolvedOverflow?null:money(unresolved)},
  actualRevenue:null,settlement:"policy-pending" as const};
}
const identity=(r:{id:string;customerId:string;artistId:string})=>JSON.stringify([r.id,r.customerId,r.artistId]);
function rate(numerator:number,denominator:number){
 return {numerator,denominator,fraction:denominator===0?null:numerator/denominator};
}
// Cumulative snapshot of authoritative records, NOT a time-window event funnel.
// Count each inquiry once even after it becomes an approval reservation.
// Direct booking attempts are independent of consultation conversion.
export function lifecycleAnalytics(requests:readonly AppointmentRequest[],ledger:ReservationSnapshot,now:string){
 const inquiries=new Set(requests.map(identity));
 const converted=new Set<string>(),direct=new Set<string>(),directConfirmed=new Set<string>();
 const confirmed=new Set<string>();
 for(const r of ledger.reservations){
  const key=identity(r);
  if(r.status==="confirmed")confirmed.add(key);
  if(r.source.kind==="approval"&&r.status==="confirmed"&&inquiries.has(key))converted.add(key);
  if(r.source.kind==="instant"){direct.add(key);if(r.status==="confirmed")directConfirmed.add(key);}
 }
 return {asOf:now,scope:"cumulative-synthetic-snapshot" as const,inquiries:inquiries.size,confirmedAppointments:confirmed.size,
  consultationConversion:rate(converted.size,inquiries.size),directBookingConversion:rate(directConfirmed.size,direct.size),
  cancellations:{count:null,status:"lifecycle-not-implemented" as const},completion:{count:null,status:"lifecycle-not-implemented" as const}};
}
// Readiness only: no legal text, signature, form upload or eligibility decision.
export function consentFormReadiness(r:Reservation){
 return {bookingId:r.id,formStatus:"policy-pending" as const,signatureCapture:"disabled" as const,
  eligibilityVerification:"in-person-policy-pending" as const,retention:"policy-pending" as const,
  acceptedFormVersion:null,completionEvidence:null};
}
// Own-artist confirmed appointment export manifest, minimal UTC range only.
// No customer identifiers, titles, prices or notes. Imported busy ranges are
// constraints, not instructions to move appointments.
export function calendarReadiness(ledger:ReservationSnapshot,artistId:string){
 return copy({connection:"disabled" as const,exportMode:"confirmed-appointments-only" as const,
  appointments:ledger.reservations.filter(r=>r.artistId===artistId&&r.status==="confirmed").map(r=>({bookingId:r.id,range:r.candidate.session})),
  importMode:"busy-only" as const,conflictPolicy:"flag-only" as const,automaticAppointmentEdits:false as const,
  syncFrequency:"policy-pending" as const,credentials:"not-connected" as const});
}
export function busyImportReadiness(ledger:ReservationSnapshot,artistId:string,range:unknown){
 if(!isTimeRange(range))return null;
 const busy:TimeRange=range;
 return {status:"synthetic-conflict-preview" as const,conflictingAppointments:ledger.reservations.filter(r=>r.artistId===artistId&&r.status==="confirmed"&&
  r.candidate.occupied.start<busy.end&&busy.start<r.candidate.occupied.end).map(r=>r.id),
  appliesChanges:false as const};
}
