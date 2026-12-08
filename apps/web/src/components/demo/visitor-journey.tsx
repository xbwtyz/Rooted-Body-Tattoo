"use client";
import {useState,useRef,useEffect} from "react";
import type {ReactNode} from "react";
import {ArtPanel,ArtButton,ArtField,ArtStatus} from "../ui/art-primitives";
import {createJourneyPreview,journeyNow,journeyCustomer,journeyArtists,journeyModes,journeyDurations,journeyWindow,journeyIntakeOptions} from "../../demo/journey-preview.ts";
import type {TendingHands} from "../../domain/tending-hands.ts";
import type {TimeRange} from "../../domain/contracts.ts";
import type {IntakeAnswer} from "../../domain/intake.ts";
type Stage="service"|"time"|"intake"|"artist"|"quote"|"reservation"|"care";
type Found=Extract<ReturnType<TendingHands["visitorAvailability"]>,{ok:true}>;
const labels:Record<Stage,string>={service:"Choose your artist and service",time:"Choose a sample time",intake:"Describe your sample tattoo",artist:"Sample artist review",quote:"Review your exact offer",reservation:"Your reservation",care:"Prepare for your visit"};
const money=(n:number)=>"$"+(n/100).toFixed(2);
const utc=(s:string)=>s.replace("T"," ").replace(".000Z"," UTC");
export function VisitorJourney({art}:{art:Readonly<Record<"session"|"quote"|"reservation"|"care",ReactNode>>}){
 const [store,setStore]=useState(createJourneyPreview),[now,setNow]=useState(journeyNow),[ready,setReady]=useState(false);
 const [stage,setStage]=useState<Stage>("service"),[artist,setArtist]=useState(""),[service,setService]=useState(""),[mode,setMode]=useState<"instant"|"approval"|"">(""),[minutes,setMinutes]=useState(0);
 const [day,setDay]=useState("2030-01-07"),[found,setFound]=useState<Found|null>(null),[selected,setSelected]=useState(""),[preferred,setPreferred]=useState<TimeRange|null>(null);
 const [answers,setAnswers]=useState<Record<string,string>>({}),[mock,setMock]=useState(false),[requestId,setRequestId]=useState(""),[bookingId,setBookingId]=useState("");
 const [message,setMessage]=useState("Choose a fictional artist to begin."),[revision,setRevision]=useState(0);
 const heading=useRef<HTMLHeadingElement>(null),feedback=useRef<HTMLParagraphElement>(null),focusNext=useRef(false);
 const [missing,setMissing]=useState<readonly string[]>([]),[focusError,setFocusError]=useState("");
 useEffect(()=>setReady(true),[]);
 useEffect(()=>{if(focusNext.current){heading.current?.focus();focusNext.current=false;}},[stage]);
 useEffect(()=>{if(focusError){document.getElementById("journey-"+focusError)?.focus();setFocusError("");}},[focusError]);
 const directory=store.visitorDirectory(now),page=directory.find(p=>p.artistSlug===artist),offering=page?.offerings.find(o=>o.slug===service);
 const modes=offering?journeyModes(offering):[],durations=offering?journeyDurations(offering):[];
 const valid=!!offering&&mode!==""&&modes.includes(mode)&&durations.includes(minutes);
 const current=found&&found.version===store.visitorVersion(artist,now);
 const selectedSlot=current?found.slots.find(s=>s.start===selected)??null:null;
 const customer=store.customerView(journeyCustomer,now),request=customer?.requests.find(r=>r.id===requestId),booking=customer?.appointments.find(r=>r.id===bookingId);
 const payment=booking?store.paymentView(journeyCustomer,booking.id,now):null;
 const config=store.visitorIntakeView(artist,now);
 const sequence:Stage[]=mode==="approval"?["service","time","intake","artist","quote","reservation","care"]:["service","time","intake","reservation","care"];
 function go(next:Stage){setMissing([]);setFocusError("");if(next===stage)heading.current?.focus();else{focusNext.current=true;setStage(next);}}
 function clearTime(){setFound(null);setSelected("");setPreferred(null);}
 function changed(){clearTime();setAnswers({});setMock(false);}
 function reset(){setStore(createJourneyPreview());setNow(journeyNow);setArtist("");setService("");setMode("");setMinutes(0);setDay("2030-01-07");changed();setRequestId("");setBookingId("");setMessage("Sample journey reset. No real records.");setRevision(0);go("service");}
 function fail(reason:string){setMessage("Sample operation unavailable: "+reason);}
 function search(){
  const window=journeyWindow(day);if(!valid||!window){fail("Choose a valid sample day and service.");return;}
  const r=store.visitorAvailability(artist,service,mode,minutes,now,window);
  setFound(r.ok?r:null);setSelected("");setPreferred(null);setMessage(r.ok?r.slots.length+" available sample starts. Nothing is held.":"Availability unavailable: "+r.reason);
 }
 function chooseTime(skip=false){
  if(!valid)return;
  if(skip&&mode==="approval"){setPreferred(null);setMessage("No preferred time. The sample artist can propose one.");go("intake");return;}
  const window=journeyWindow(day);
  if(!window||!found||!selectedSlot){fail("Refresh and select a sample time.");return;}
  const r=store.visitorCheck(artist,service,mode,minutes,now,window,found.version,selectedSlot);
  if(!r.ok){clearTime();fail(r.reason);return;}
  if(mode==="instant"&&!found.price){fail("Exact price is not available.");return;}
  setPreferred(r.session);setMessage("Sample time selected. No reservation yet.");go("intake");
 }
 function submit(){
  if(!valid||!config||!customer)return;
  const version=preferred?found?.version:store.visitorVersion(artist,now);
  if(!version){fail("Refresh availability.");return;}
  const fields:IntakeAnswer[]=[];
  for(const f of config.fields){const value=answers[f.id];if(value&&journeyIntakeOptions[f.id]?.includes(value))fields.push({fieldId:f.id,value});}
  const absent=config.fields.filter(f=>f.required&&!fields.some(a=>a.fieldId===f.id)).map(f=>f.id);
  if(absent.length){setMissing(absent);setFocusError(absent[0]);fail("Complete the required fictional choices.");return;}
  setMissing([]);
  const payload={artistSlug:artist,offeringSlug:service,durationMinutes:minutes,version,preferred,intakeRevision:config.revision,answers:fields,mockReference:mock};
  if(mode==="approval"){
   const r=store.submitVisitorRequest(journeyCustomer,customer.revision,payload,now);
   if(!r.ok){fail(r.reason);return;}setRequestId(r.requestId);clearTime();setMessage("Sample request submitted. No time held or deposit collected.");setRevision(n=>n+1);go("artist");
  }else{
   if(!preferred||!found?.price){fail("Select a current time and exact price.");return;}
   const r=store.acquireInstant(journeyCustomer,customer.revision,{...payload,session:preferred,acceptedPrice:found.price},now);
   if(!r.ok){fail(r.reason);return;}setBookingId(r.appointment.id);setMessage("Sample checkout created. No actual payment.");setRevision(n=>n+1);go("reservation");
  }
 }
 function issueQuote(){
  if(!request||mode!=="approval"||!selectedSlot||!current||!Object.hasOwn(journeyArtists,artist))return;
  const actor=journeyArtists[artist as keyof typeof journeyArtists],view=store.artistView(actor.reference,actor.id,now),row=view?.requests.find(r=>r.id===request.id);
  if(!view||!row){fail("Artist review unavailable.");return;}
  const r=store.requestAction(actor.reference,view.revision,row.id,row.revision,"quote",{id:"quote-"+row.id,session:selectedSlot,durationMinutes:minutes,price:{currency:"USD",minor:16000}},now);
  if(!r.ok){fail(r.reason);return;}setRevision(n=>n+1);setMessage("Sample artist issued an exact offer. No time held.");go("quote");
 }
 function acceptQuote(){
  if(!customer||!request?.offer||request.offer.acceptedAt)return;
  const offer=request.offer,r=store.accept(journeyCustomer,customer.revision,request.id,request.revision,{offerId:offer.id,price:offer.price,session:offer.session},now);
  if(!r.ok){fail(r.reason);return;}setRevision(n=>n+1);setMessage("Exact sample quote accepted. No time held.");feedback.current?.focus();
 }
 function beginApproval(){
  if(!customer||!request?.offer?.acceptedAt)return;
  const h=store.prepareCheckoutHandoff(journeyCustomer,customer.revision,request.id,request.revision,now);
  if(!h.ok){fail(h.reason);return;}const r=store.acquireApproval(journeyCustomer,h.handoff,now);
  if(!r.ok){fail(r.reason);return;}setBookingId(r.appointment.id);setRevision(n=>n+1);setMessage("Sample checkout created. No actual payment.");go("reservation");
 }
 function paymentAction(action:"confirm"|"fail"|"retry"){
  if(!booking||!customer)return;
  const r=action==="confirm"?store.simulateDeposit(journeyCustomer,customer.revision,booking.id,now):action==="fail"?store.simulateDepositFailure(journeyCustomer,customer.revision,booking.id,now):store.retrySampleDeposit(journeyCustomer,customer.revision,booking.id,now);
  if(!r.ok){fail(r.reason);return;}setRevision(n=>n+1);setMessage(action==="confirm"?"Synthetic provider confirmation recorded. No actual payment.":action==="fail"?"Sample payment failed. Original hold unchanged.":"Sample retry prepared. Original hold unchanged.");feedback.current?.focus();
 }
 function advance(){
  if(!customer)return;const next=new Date(Date.parse(now)+30*60000).toISOString(),r=store.expireCheckoutHolds(customer.revision,next);
  if(!r.ok){fail(r.reason);return;}setNow(next);setRevision(n=>n+1);setMessage("Fictional clock advanced. Expired holds cannot reclaim a slot.");feedback.current?.focus();
 }
 const artKey=stage==="artist"||stage==="quote"?"quote":stage==="reservation"?"reservation":stage==="care"?"care":"session";
 const timeControls=<><ArtField id="journey-day" label="Sample date (UTC)"><input id="journey-day" type="date" value={day} onChange={e=>{setDay(e.target.value);clearTime();}}/></ArtField><ArtButton onClick={search}>Find sample availability</ArtButton>{found&&!current&&<p>Availability changed. Search again.</p>}{current&&<><p>{found.slots.length} sample times available.</p>{found.price&&<p data-testid="journey-exact-price">Selected duration: {money(found.price.minor)}{offering?.duration.kind==="custom"?" estimated":""}</p>}<ArtField id="journey-slot" label="Available sample time"><select id="journey-slot" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select a time</option>{found.slots.map(s=><option value={s.start} key={s.start}>{utc(s.start)}</option>)}</select></ArtField></>}</>;
 return <div className="art-system journey" data-testid="visitor-journey" data-revision={revision}>
  <aside className="journey-notice"><strong>Fictional booking journey · no real appointments or payments</strong><p>Sample Customer A and fictional artists only. No personal data or live login. This separate workspace resets on reload; all times UTC.</p></aside>
  <p className="pocket-step" aria-hidden="true">Step {sequence.indexOf(stage)+1} of {sequence.length} · {labels[stage]}</p><ol className="journey-progress" data-steps={sequence.length} aria-label="Booking steps">{sequence.map((s,i)=><li key={s} aria-current={s===stage?"step":undefined}><span className="journey-step-number">{i+1}</span><span className="journey-step-label">{labels[s]}</span></li>)}</ol>
  <div className="journey-layout">
   <ArtPanel><p className="art-kicker">Step {sequence.indexOf(stage)+1} of {sequence.length}</p><h2 id="journey-stage-heading" ref={heading} tabIndex={-1} data-testid="journey-heading">{labels[stage]}</h2>
    <fieldset disabled={!ready} className="journey-fields" aria-labelledby="journey-stage-heading">
     {stage==="service"&&<>
      <ArtField id="journey-artist" label="Sample artist"><select id="journey-artist" value={artist} onChange={e=>{setArtist(e.target.value);setService("");setMode("");setMinutes(0);changed();}}><option value="">Choose an artist</option>{directory.map(p=><option value={p.artistSlug} key={p.artistSlug}>{p.artistName}</option>)}</select></ArtField>
      <ArtField id="journey-service" label="Sample service"><select id="journey-service" disabled={!page} value={service} onChange={e=>{const o=page?.offerings.find(x=>x.slug===e.target.value);setService(o?.slug??"");setMode(o?journeyModes(o)[0]??"":"");setMinutes(o?journeyDurations(o)[0]:0);changed();}}><option value="">Choose a service</option>{page?.offerings.map(o=><option value={o.slug} key={o.slug}>{o.name}</option>)}</select></ArtField>
      {offering&&<><p data-testid="journey-public-price">{offering.price?money(offering.price.money.minor)+(offering.price.kind==="hourly-estimate"?" per hour (estimate)":" fixed"):"Price not publicly displayed"}</p>
      <ArtField id="journey-mode" label="Booking method"><select id="journey-mode" value={mode} onChange={e=>{setMode(e.target.value as "instant"|"approval");changed();}}>{modes.map(m=><option key={m} value={m}>{m==="instant"?"Instant booking":"Request artist approval"}</option>)}</select></ArtField>
      <ArtField id="journey-duration" label="Sample duration (minutes)"><select id="journey-duration" value={minutes} onChange={e=>{setMinutes(Number(e.target.value));changed();}}>{durations.map(d=><option value={d} key={d}>{d} minutes</option>)}</select></ArtField></>}
      <ArtButton disabled={!valid} onClick={()=>go("time")}>Continue to time</ArtButton>
     </>}
     {stage==="time"&&<>{timeControls}<ArtButton disabled={!selectedSlot} onClick={()=>chooseTime()}>Continue with selected time</ArtButton>{mode==="approval"&&<ArtButton variant="quiet" onClick={()=>chooseTime(true)}>Continue without preferred time</ArtButton>}<ArtButton variant="outline" onClick={()=>go("service")}>Back to service</ArtButton></>}
     {stage==="intake"&&<><p>{preferred?"Selected sample time: "+utc(preferred.start):"No preferred time."}</p>{config?.fields.map(f=><ArtField key={f.id} id={"journey-"+f.id} label={"Sample "+f.label.toLowerCase()+(f.required?" (required)":" (optional)")} error={missing.includes(f.id)?"Choose a fictional "+f.label.toLowerCase()+" option.":undefined}>{journeyIntakeOptions[f.id]?<select id={"journey-"+f.id} required={f.required} value={answers[f.id]??""} onChange={e=>{const value=e.target.value;setAnswers(old=>({...old,[f.id]:value}));if(journeyIntakeOptions[f.id]?.includes(value))setMissing(old=>old.filter(id=>id!==f.id));}}><option value="">Choose a fictional option</option>{journeyIntakeOptions[f.id].map(v=><option key={v}>{v}</option>)}</select>:<input id={"journey-"+f.id} disabled value="Not entered in this sample" readOnly/>}</ArtField>)}{config?.mockReference&&<label className="journey-check"><input type="checkbox" checked={mock} onChange={e=>setMock(e.target.checked)}/>Include fictional reference metadata</label>}<ArtButton onClick={submit}>{mode==="instant"?"Accept exact "+(found?.price?money(found.price.minor):"price")+" and begin sample checkout":"Submit sample request"}</ArtButton><ArtButton variant="outline" onClick={()=>go("time")}>Back to time</ArtButton></>}
     {stage==="artist"&&<><ArtStatus tone="info">Separate fictional artist review</ArtStatus><p>Request {request?.status??"unavailable"}. An offer does not reserve time. The sample artist proposes a fixed fictional quote of $160.00.</p>{timeControls}<ArtButton disabled={!selectedSlot||!request} onClick={issueQuote}>Issue sample artist quote</ArtButton></>}
     {stage==="quote"&&<>{request?.offer?<><p data-testid="journey-quote">Exact sample offer: {money(request.offer.price.minor)}</p><p>{utc(request.offer.session.start)} — {utc(request.offer.session.end)}</p><p>Offer expiry: {utc(request.offer.expiresAt)}</p>{request.offer.acceptedAt?<><ArtStatus tone="info">Accepted — no time held</ArtStatus><ArtButton onClick={beginApproval}>Begin sample approval checkout</ArtButton></>:<ArtButton onClick={acceptQuote}>Accept exact sample quote</ArtButton>}</>:<p>Offer unavailable.</p>}</>}
     {stage==="reservation"&&<>{booking?<><ArtStatus tone={booking.status==="confirmed"?"success":booking.status==="expired"?"warning":"info"}><span data-testid="journey-reservation-state">{booking.status}</span></ArtStatus><p>{utc(booking.session.start)} — {utc(booking.session.end)}</p><dl className="journey-summary"><dt>Agreed value</dt><dd>{money(booking.finalPrice.minor)}</dd><dt>Credited deposit</dt><dd>{money(booking.creditedDeposit.minor)}</dd><dt>Remaining balance</dt><dd>{money(booking.balance?.due.minor??0)}</dd>{booking.holdExpiresAt&&<><dt>Hold expires</dt><dd data-testid="journey-hold">{utc(booking.holdExpiresAt)}</dd></>}</dl>{payment&&<><p data-testid="journey-payment-state">Sample payment: {payment.state}</p>{payment.receipt&&<p>Sample deposit receipt: {money(payment.receipt.amount.minor)}</p>}{payment.state==="payment-required"&&<><p>Sample deposit due: {money(payment.amount?.minor??0)}</p><ArtButton onClick={()=>paymentAction("confirm")}>Simulate deposit confirmation</ArtButton><ArtButton variant="outline" onClick={()=>paymentAction("fail")}>Simulate deposit failure</ArtButton></>}{payment.state==="retry-required"&&<ArtButton onClick={()=>paymentAction("retry")}>Retry sample deposit</ArtButton>}{payment.state==="reconciliation-required"&&<p>Payment review required. No new collection permitted.</p>}</>}{booking.status==="awaiting_deposit"&&<ArtButton variant="quiet" onClick={advance}>Advance fictional clock 30 minutes</ArtButton>}{booking.status==="expired"&&<ArtButton variant="outline" onClick={()=>{const r=store.sampleRestartEligibility(journeyCustomer,booking.id,now);setMessage(r?"Restart review: "+r.kind+". No booking created.":"Restart review unavailable.");}}>Check sample restart eligibility</ArtButton>}{booking.status==="confirmed"&&<ArtButton onClick={()=>go("care")}>Explore preparation and aftercare</ArtButton>}</>:<p>Reservation unavailable.</p>}</>}
     {stage==="care"&&<><ArtStatus tone="success">Confirmed fictional reservation</ArtStatus><p>Preparation and aftercare content awaits studio approval. No medical guidance or actual messages here.</p><a href="/information/preparation">Preparation preview</a><a href="/information/aftercare">Aftercare preview</a><ArtButton variant="outline" onClick={()=>go("reservation")}>Back to reservation</ArtButton></>}
    </fieldset>
    <p ref={feedback} tabIndex={-1} className="art-feedback" role="status" aria-live="polite" aria-atomic="true" data-testid="journey-message">{message}</p>
   </ArtPanel>
   <aside className="journey-art">{page&&<ArtPanel><h3>Your selection</h3><p>{page.artistName}</p>{offering&&<p>{offering.name} · {minutes} minutes</p>}<p>{mode==="approval"?"Artist approval":mode==="instant"?"Instant booking":"Choose booking method"}</p></ArtPanel>}<div className="journey-illustration">{art[artKey]}</div><p>Decorative Botanical Atelier artwork. Booking status is shown only by the qualified synthetic engine.</p></aside>
  </div>
  <ArtButton variant="outline" disabled={!ready} onClick={reset}>Reset entire fictional journey</ArtButton>
 </div>;
}
