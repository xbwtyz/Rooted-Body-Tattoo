"use client";
import {useState} from "react";
import type {TendingHands} from "../../domain/tending-hands.ts";
import type {TimeRange} from "../../domain/contracts.ts";
import type {IntakeAnswer} from "../../domain/intake.ts";
import {groveNow} from "../../demo/grove-preview.ts";
import {Surface} from "../ui/surface";
type Props={store:TendingHands;reference:string;artist:string;service:string;mode:string;minutes:number;preferred:TimeRange|null;selectionVersion:string|null;onCommit:()=>void};
const money=(n:number)=>"$"+(n/100).toFixed(2);
export function ConsultationPreview({store,reference,artist,service,mode,minutes,preferred,selectionVersion,onCommit}:Props){
 const [answers,setAnswers]=useState<Record<string,string>>({}),[mock,setMock]=useState(false),[message,setMessage]=useState("Choose a fictional customer session to submit a sample request.");
 const customer=store.customerView(reference,groveNow),config=store.visitorIntakeView(artist,groveNow);
 const validSelection=!!config&&!!service&&mode==="approval"&&store.visitorLink(artist,service,groveNow).kind==="offering";
 function submit(){
  if(!customer||!config||!validSelection)return;
  const version=preferred?selectionVersion:store.visitorVersion(artist,groveNow);
  if(!version){setMessage("Refresh sample availability.");return;}
  const fields:IntakeAnswer[]=[];
  for(const field of config.fields){
   const value=answers[field.id]??"";
   if(!value.trim())continue;
   if(field.kind==="budget"){
    if(!/^\d+(?:\.\d{1,2})?$/.test(value)){setMessage("Enter a nonnegative sample budget with at most two decimals.");return;}
    const [whole,fraction=""]=value.split("."),minor=Number(whole)*100+Number(fraction.padEnd(2,"0"));
    if(!Number.isSafeInteger(minor)){setMessage("Invalid sample budget.");return;}
    fields.push({fieldId:field.id,value:{currency:"USD",minor}});
   }else fields.push({fieldId:field.id,value});
  }
  const result=store.submitVisitorRequest(reference,customer.revision,{artistSlug:artist,offeringSlug:service,durationMinutes:minutes,version,preferred,intakeRevision:config.revision,answers:fields,mockReference:mock},groveNow);
  if(!result.ok){setMessage("Request rejected: "+result.reason);return;}
  setAnswers({});setMock(false);setMessage("Sample request submitted — no time held.");onCommit();
 }
 return <section aria-labelledby="consultation-heading">
  <h2 id="consultation-heading">Sample consultation</h2>
  <p>Use fictional information only. No real contact details, reference uploads, accounts, reservations or payments. Select a customer session above to submit or track your own requests.</p>
  <div className="demo-grid">
   <Surface><h3>Describe your sample tattoo</h3>
    {customer&&config&&validSelection?<><p>{preferred?"Preferred sample time: "+preferred.start:"No preferred time — artist can propose one."}</p>
     {config.fields.map(f=><label key={f.id}>{"Sample "+f.label.toLowerCase()+(f.required?" (required)":" (optional)")}
      {f.kind==="text"?<textarea rows={2} maxLength={f.maxLength} required={f.required} value={answers[f.id]??""} onChange={e=>setAnswers({...answers,[f.id]:e.target.value})}/>:<input inputMode="decimal" value={answers[f.id]??""} onChange={e=>setAnswers({...answers,[f.id]:e.target.value})}/>}
     </label>)}
     {config.mockReference&&<label className="demo-check"><input type="checkbox" checked={mock} onChange={e=>setMock(e.target.checked)}/>Include fictional reference metadata</label>}
     <button type="button" onClick={submit}>Submit sample consultation</button>
    </>:<p>Choose an approval-based service and a fictional customer session.</p>}
    <p data-testid="consultation-message" aria-live="polite">{message}</p>
   </Surface>
   <Surface><h3>My sample consultations</h3>
    {!customer?<p>Choose a fictional customer session.</p>:<>
     <p data-testid="visitor-request-count">{customer.requests.length} own sample requests</p>
     {customer.requests.map(r=><div className="demo-inset" key={r.id} data-testid={"visitor-request-"+r.id}>
      <p>{r.status} · revision {r.revision}</p>
      {r.offer&&<><p>Exact quote: {money(r.offer.price.minor)} · {r.offer.durationMinutes} minutes</p><p>{r.offer.session.start} — {r.offer.session.end} (UTC)</p><p>Expires: {r.offer.expiresAt}</p>
       {r.status==="expired"?<p>Offer expired.</p>:r.offer.acceptedAt?<><p>Accepted — no time held.</p><button type="button" onClick={()=>{const result=store.prepareCheckoutHandoff(reference,customer.revision,r.id,r.revision,groveNow);setMessage(result.ok?"Checkout handoff validated — checkout disabled; no time held.":"Handoff rejected: "+result.reason);}}>Validate sample checkout handoff</button></>:<button type="button" onClick={()=>{const result=store.accept(reference,customer.revision,r.id,r.revision,{offerId:r.offer!.id,price:r.offer!.price,session:r.offer!.session},groveNow);setMessage(result.ok?"Exact quote accepted — no time held.":"Acceptance rejected: "+result.reason);if(result.ok)onCommit();}}>Accept current visitor quote</button>}
      </>}
     </div>)}
    </>}
   </Surface>
  </div>
 </section>;
}
