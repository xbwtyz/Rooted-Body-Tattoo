"use client";
import {useState} from "react";
import type {TendingHands} from "../../domain/tending-hands.ts";
import {groveNow} from "../../demo/grove-preview.ts";
import {Surface} from "../ui/surface";
type Props={store:TendingHands;reference:string;artistId:string;onCommit?:()=>void};
const usd=(minor:number)=>({currency:"USD" as const,minor});
export function TendingPreview({store,reference,artistId,onCommit}:Props){
 const [tick,setTick]=useState(0),[message,setMessage]=useState("Fictional workspace — no payment or appointment changes.");
 const [price,setPrice]=useState("16000"),[start,setStart]=useState("2030-01-07T22:00:00.000Z"),[end,setEnd]=useState("2030-01-07T23:00:00.000Z"),[duration,setDuration]=useState("60");
 const [pendingOffboard,setPendingOffboard]=useState<string|null>(null);
 const [capacity,setCapacity]=useState("2"),[units,setUnits]=useState("1"),[changePrice,setChangePrice]=useState("17500");
 const artist=store.artistView(reference,artistId,groveNow),customer=store.customerView(reference,groveNow),management=store.managementView(reference,groveNow);
 function apply(r:{ok:boolean;reason?:string}){setMessage(r.ok?"Sample operation saved.": "Operation rejected: "+r.reason);setTick(tick+1);if(r.ok)onCommit?.();}
 if(!artist&&!customer&&!management)return null;
 return <section aria-labelledby="tending-heading">
 <h2 id="tending-heading">The Tending Hands</h2><p data-testid="tending-message" role="note" aria-live="polite">{message}</p>
 {artist&&<div className="demo-grid">
  <Surface><h3>Appointment requests</h3><p data-testid="tending-schedule-conflicts">{artist.conflicts.length} current schedule conflicts</p><p>Offers are not reservations and never occupy time.</p>
   {artist.requests.map(r=><div key={r.id} data-testid={"artist-request-"+r.id} className="demo-inset grove-art"><p data-testid="tending-request-status">{r.status} · revision {r.revision}</p>
    {r.referenceCount>0&&<p>Mock references: {r.referenceCount}</p>}{r.intake.map(a=><p key={a.fieldId}>{a.fieldId}: {typeof a.value==="string"?a.value:"$"+(a.value.minor/100).toFixed(2)}</p>)}
    {r.offer&&<p data-testid="tending-offer">{r.offer.acceptedAt?"Customer accepted — checkout still required":"Awaiting explicit customer acceptance"} · {r.offer.price.minor} cents</p>}
    {r.status==="requested"&&<button type="button" onClick={()=>apply(store.requestAction(reference,artist.revision,r.id,r.revision,"review",null,groveNow))}>Review sample request</button>}
    {["requested","under_review"].includes(r.status)&&<button type="button" onClick={()=>apply(store.requestAction(reference,artist.revision,r.id,r.revision,"decline",null,groveNow))}>Decline sample request</button>}
    {(!r.offer||!r.offer.acceptedAt)&&<><label>Quote price (USD cents)<input type="number" value={price} onChange={e=>setPrice(e.target.value)}/></label><label>Quote start (UTC ISO)<input value={start} onChange={e=>setStart(e.target.value)}/></label><label>Quote end (UTC ISO)<input value={end} onChange={e=>setEnd(e.target.value)}/></label><label>Quote duration (minutes)<input type="number" value={duration} onChange={e=>setDuration(e.target.value)}/></label>
    <button type="button" onClick={()=>apply(store.requestAction(reference,artist.revision,r.id,r.revision,"quote",{id:"quote-"+(r.revision+1),session:{start,end},durationMinutes:duration.trim()?Number(duration):NaN,price:usd(price.trim()?Number(price):NaN)},groveNow))}>{r.offer?"Issue counteroffer":"Issue sample quote"}</button></>}
   </div>)}
  </Surface>
  <Surface><h3>Service resource requirements</h3><p>Capacity is configured by management. Your requirements apply to future availability only.</p>{artist.resources.map(r=><p key={r.id}>{r.id}: {r.capacity} units</p>)}
   <label>Required chair units<input type="number" min="0" value={units} onChange={e=>setUnits(e.target.value)}/></label>
   {artist.offerings.map(o=><div className="demo-inset" key={o.id}><p>{o.name}: {artist.rules.find(r=>r.offeringId===o.id)?.needs.find(n=>n.resourceId==="shared-chair")?.units??0} units</p><button type="button" onClick={()=>apply(store.setNeed(reference,artist.revision,artistId,o.id,"shared-chair",units.trim()?Number(units):NaN,groveNow))}>Save needs for {o.name}</button></div>)}
  </Surface>
  <Surface><h3>Own appointments and customers</h3>{artist.appointments.map(r=><div key={r.id} className="demo-inset grove-art"><p>{r.customer.reference} · {r.status}</p><p>{r.session.start} — {r.session.end}</p><p data-testid="tending-final-price">Agreed price: {r.finalPrice.minor} cents</p>{r.priceProposals.at(-1)&&<p data-testid="tending-price-proposal">Proposed price: {r.priceProposals.at(-1)!.proposed.minor} cents · {r.priceProposals.at(-1)!.acceptedAt?"Accepted":"Awaiting customer"}</p>}
  <label>Proposed appointment price (USD cents)<input type="number" value={changePrice} onChange={e=>setChangePrice(e.target.value)}/></label><button type="button" onClick={()=>apply(store.priceAction(reference,artist.revision,r.id,"propose",{id:"price-"+(artist.revision+1),price:usd(changePrice.trim()?Number(changePrice):NaN)},groveNow))}>Propose sample price change</button></div>)}</Surface>
 </div>}
 {customer&&<div className="demo-grid"><Surface><h3>Customer acceptance simulation</h3><p>Separate fictional customer identity. No checkout or actual payment.</p>{customer.requests.map(r=><div key={r.id} className="demo-inset"><p>{r.status}</p>{r.offer&&<><p>{r.offer.session.start} — {r.offer.session.end} · {r.offer.price.minor} cents</p>{r.status==="expired"?<p>Offer expired — no reservation created</p>:r.offer.acceptedAt?<p data-testid="tending-customer-accepted">Quote accepted — no reservation created</p>:<button type="button" onClick={()=>apply(store.accept(reference,customer.revision,r.id,r.revision,{offerId:r.offer!.id,price:r.offer!.price,session:r.offer!.session},groveNow))}>Accept exact sample quote</button>}</>}</div>)}{customer.appointments.map(r=>{const p=r.priceProposals.at(-1);return <div key={r.id} className="demo-inset"><p>Agreed price: {r.finalPrice.minor} cents</p>{p&&!p.acceptedAt&&<><p>Proposed price: {p.proposed.minor} cents</p><button type="button" onClick={()=>apply(store.priceAction(reference,customer.revision,r.id,"accept",{id:p.id,price:p.proposed},groveNow))}>Accept exact sample price change</button></>}</div>;})}</Surface></div>}
 {management&&<div className="demo-grid"><Surface><h3>Shared studio capacity</h3>{management.resources.map(r=><div key={r.id} className="demo-inset"><p data-testid="tending-capacity">{r.id}: {r.capacity} units</p><label>Shared chair capacity<input type="number" min="1" value={capacity} onChange={e=>setCapacity(e.target.value)}/></label><button type="button" onClick={()=>apply(store.setCapacity(reference,management.revision,r.id,capacity.trim()?Number(capacity):NaN,groveNow))}>Save shared capacity</button></div>)}<p>Existing accepted allocations cannot be removed or overcommitted.</p></Surface>
 <Surface><h3>Offboarding resolution</h3>{management.artists.filter(a=>a.status==="active").map(a=><button type="button" key={a.id} onClick={()=>setPendingOffboard(a.id)}>Deactivate {a.name} in simulation</button>)}{pendingOffboard&&<div className="demo-inset demo-confirm"><p>Deactivate {management.artists.find(a=>a.id===pendingOffboard)?.name}? Existing appointments remain unchanged.</p><button type="button" onClick={()=>setPendingOffboard(null)}>Cancel simulated deactivation</button><button type="button" onClick={()=>{apply(store.deactivate(reference,management.revision,pendingOffboard,groveNow));setPendingOffboard(null);}}>Confirm simulated deactivation</button></div>}<p data-testid="tending-resolution">{management.resolutionFlags.length} outstanding records</p>{management.resolutionFlags.map(r=><p key={r.id}>{r.id}: {r.status} — preserved</p>)}</Surface></div>}
 </section>;
}
