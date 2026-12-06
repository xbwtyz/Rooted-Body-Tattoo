"use client";
import {useState} from "react";
import type {TendingHands} from "../../domain/tending-hands.ts";
import {sampleGuest} from "../../demo/grove-preview.ts";
import {Surface} from "../ui/surface";
const money=(n:number)=>"$"+(n/100).toFixed(2);
export function AppointmentPreview({store,reference,now,onAdvance,onCommit}:{store:TendingHands;reference:string;now:string;onAdvance:()=>void;onCommit:()=>void}){
 const [booking,setBooking]=useState(""),[message,setMessage]=useState("Synthetic appointment management. No real payment or email.");
 const customer=store.customerView(reference,now);
 const guest=store.guestAppointment(reference,booking,now);
 const recovery=guest?store.recoveryAudit(reference,booking,now):null;
 const changes=store.ownChanges(reference,now);
 function apply(r:{ok:boolean;reason?:string},success:string){setMessage(r.ok?success:"Operation rejected: "+r.reason);if(r.ok)onCommit();}
 return <section aria-labelledby="appointment-heading"><h2 id="appointment-heading">Sample appointment management</h2>
  <div className="demo-grid">
   <Surface><h3>My sample appointments</h3>
    {customer?customer.appointments.map(r=>{const payment=store.paymentView(reference,r.id,now);return <div key={r.id} className="demo-inset" data-testid={"visitor-appointment-"+r.id}>
     <p>{r.id} · {r.status}</p><p>{r.session.start} — {r.session.end} (UTC)</p>
     <p>Agreed price: {money(r.finalPrice.minor)} · credited deposit: {money(r.creditedDeposit.minor)}</p>
     <p>Balance: {money(r.balance?.due.minor??0)}</p>
     {payment&&<div data-testid={"sample-payment-"+r.id}><p>Sample payment: {payment.state}</p>{payment.attempt!==null&&<p>Attempt: {payment.attempt}</p>}
      {payment.receipt&&<p>Sample deposit receipt: {money(payment.receipt.amount.minor)} · {payment.receipt.creditedAt}</p>}
      {payment.state==="reconciliation-required"&&<p>Payment review required. No new collection is permitted.</p>}
     </div>}
     {r.holdExpiresAt&&<p>Hold expires: {r.holdExpiresAt}</p>}
     {payment?.state==="payment-required"&&<><p>Sample deposit due: {money(payment.amount?.minor??0)}</p><button type="button" onClick={()=>apply(store.simulateDeposit(reference,customer.revision,r.id,now),"Synthetic provider confirmation recorded — no actual payment.")}>Simulate deposit confirmation</button><button type="button" onClick={()=>apply(store.simulateDepositFailure(reference,customer.revision,r.id,now),"Synthetic payment failure recorded. Original hold remains.")}>Simulate deposit failure</button></>}
     {payment?.state==="retry-required"&&<button type="button" onClick={()=>apply(store.retrySampleDeposit(reference,customer.revision,r.id,now),"Synthetic retry prepared. Original hold remains.")}>Retry sample deposit</button>}
     {r.status==="expired"&&payment?.attempt!==null&&payment&&<button type="button" onClick={()=>{const result=store.sampleRestartEligibility(reference,r.id,now);setMessage(result?"Restart review: "+result.kind+". No booking created.":"Restart review unavailable.");}}>Check sample restart eligibility</button>}
     {(r.balance?.overpaid.minor??0)>0&&<p>Overpayment to review: {money(r.balance!.overpaid.minor)}. No refund executed.</p>}
     {r.status==="confirmed"&&<><button type="button" onClick={()=>apply(store.appointmentChange(reference,customer.revision,r.id,"cancel",now),"Cancellation review intent saved; appointment unchanged.")}>Request sample cancellation</button><button type="button" onClick={()=>apply(store.appointmentChange(reference,customer.revision,r.id,"reschedule",now),"Rescheduling review intent saved; appointment unchanged.")}>Request sample rescheduling</button></>}
     {r.priceProposals.slice(-1).filter(p=>!p.acceptedAt&&r.status==="confirmed").map(p=><div key={p.id}><p>Proposed price: {money(p.proposed.minor)}</p><button type="button" onClick={()=>apply(store.priceAction(reference,customer.revision,r.id,"accept",{id:p.id,price:p.proposed},now),"Exact price change accepted.")}>Accept visitor appointment price</button></div>)}
     {changes.filter(c=>c.bookingId===r.id).map(c=><p key={c.id}>{c.action} · awaiting review</p>)}
    </div>}):<p>Use a verified fictional account or guest recovery.</p>}
    {store.visitorCanCheckout(reference,now)&&<button type="button" onClick={onAdvance}>Advance fictional clock 30 minutes</button>}
    <p>Fictional time: {now}</p>
   </Surface>
   <Surface><h3>Guest recovery simulation</h3><p>Only fictional mailbox evidence is supported. No credentials, messages or real email.</p>
    <label>Sample appointment reference<input value={booking} onChange={e=>setBooking(e.target.value)}/></label>
    <button type="button" onClick={()=>{store.requestGuestRecovery({bookingId:booking,email:sampleGuest.email},now);setMessage("If access is available, simulated recovery instructions would be sent.");}}>Request sample guest recovery</button>
    {reference==="guest-checkout"&&<><button type="button" onClick={()=>apply(store.redeemGuestMailbox(reference,booking,now),"Fictional mailbox link redeemed.")}>Redeem fictional mailbox link</button>
     {store.visitorCanCheckout(reference,now)&&<button type="button" onClick={()=>apply(store.linkGuestAccount(reference,store.visitorWorkspaceRevision(reference,now),now),"Optional sample account linked. Select the linked account session above.")}>Link optional sample account</button>}</>}
    {guest&&<div data-testid="guest-appointment"><p>{guest.id} · {guest.status}</p><p>{guest.session.start} — {guest.session.end}</p><p>Balance: {money(guest.balance?.due.minor??0)}</p>{recovery&&<div data-testid="sample-recovery-audit"><h4>Sample recovery history</h4>{recovery.map((r,i)=><p key={i}>Issued: {r.issuedAt} · {r.lifecycle} · {r.delivery}</p>)}</div>}<button type="button" onClick={()=>setMessage(store.guestAction(reference,booking,"cancel",now)==="step-up-required"?"Additional guest verification required; no change made.":"Guest action denied.")}>Check guest cancellation access</button></div>}
   </Surface>
  </div><p aria-live="polite" data-testid="appointment-message">{message}</p>
 </section>;
}
