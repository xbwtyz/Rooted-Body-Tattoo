// CA-02–03: private trusted operational projections. Never a public handler.
// No raw customer contact, intake, financial events, grants or staff notes.
import type {AppointmentRequest} from "./requests.ts";
import type {Reservation} from "./reservations.ts";
import type {TimeRange} from "./contracts.ts";
import type {IdentitySnapshot} from "./trusted-identity.ts";
export type OperationalRow=Readonly<{id:string;customerId:string;artistId:string;kind:"request"|"appointment";
 status:"requested"|"under_review"|"approved_offer"|"declined"|"expired"|"awaiting_deposit"|"confirmed";
 mode:"instant"|"approval";createdAt:string;session:TimeRange|null;holdExpiresAt:string|null}>;
const copy=<T>(v:T):T=>structuredClone(v);
export function operationalRows(requests:readonly AppointmentRequest[],reservations:readonly Reservation[],now:string):readonly OperationalRow[]{
 // A consumed approval request is a historical inquiry, not a second active case.
 // Match ownership and source; do not conflate unrelated equal identifiers.
 const consumed=new Set(reservations.filter(b=>b.source.kind==="approval").map(b=>JSON.stringify([b.id,b.customerId,b.artistId])));
 const rows:OperationalRow[]=requests.filter(q=>!consumed.has(JSON.stringify([q.id,q.customerId,q.artistId]))).map(q=>({
  id:q.id,customerId:q.customerId,artistId:q.artistId,kind:"request",mode:"approval",
  status:q.status==="approved_offer"&&q.offer&&now>=q.offer.expiresAt?"expired":q.status,
  createdAt:q.createdAt,session:null,holdExpiresAt:null
 }));
 for(const b of reservations){
  const expired=b.status==="awaiting_deposit"&&b.hold!==null&&now>=b.hold.range.end;
  rows.push({id:b.id,customerId:b.customerId,artistId:b.artistId,kind:"appointment",mode:b.mode,status:expired?"expired":b.status,
   createdAt:b.createdAt,session:copy(b.candidate.session),holdExpiresAt:b.status==="awaiting_deposit"&&!expired?b.hold?.range.end??null:null});
 }
 return rows;
}
export function operationalDashboard(rows:readonly OperationalRow[],identity:IdentitySnapshot,now:string){
 const requests=rows.filter(x=>x.kind==="request"),appointments=rows.filter(x=>x.kind==="appointment");
 const inactive=new Set(identity.artists.filter(x=>x.status==="deactivated").map(x=>x.id));
 return {asOf:now,scope:"synthetic-current-state" as const,
  artists:{active:identity.artists.filter(x=>x.status==="active").length,invited:identity.artists.filter(x=>x.status==="invited").length,deactivated:inactive.size},
  requests:{total:requests.length,requested:requests.filter(x=>x.status==="requested").length,underReview:requests.filter(x=>x.status==="under_review").length,
   approvedOffer:requests.filter(x=>x.status==="approved_offer").length,declined:requests.filter(x=>x.status==="declined").length,expired:requests.filter(x=>x.status==="expired").length},
  appointments:{total:appointments.length,awaitingDeposit:appointments.filter(x=>x.status==="awaiting_deposit").length,
   confirmed:appointments.filter(x=>x.status==="confirmed").length,expired:appointments.filter(x=>x.status==="expired").length},
  offboarding:{outstanding:rows.filter(x=>inactive.has(x.artistId)&&x.status!=="expired"&&x.status!=="declined").length}};
}
// Customer ID stays in the internal row, never in an operational response.
// Appointment details are purpose-limited, no payment/intake/raw request fields.
export function operationalCaseProjection(row:OperationalRow){
 return copy({id:row.id,artistId:row.artistId,kind:row.kind,status:row.status,mode:row.mode,
  createdAt:row.createdAt,session:row.session,holdExpiresAt:row.holdExpiresAt});
}
