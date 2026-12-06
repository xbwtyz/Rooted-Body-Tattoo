"use client";
import {useEffect,useState} from "react";
import type {GroveEdit,GroveRecord} from "../../domain/artist-grove.ts";
import {groveDraft,groveProjection} from "../../domain/artist-grove.ts";
import {createGroveEnvironment,groveNow,scenarios,parseGroveDeposit} from "../../demo/grove-preview.ts";
import type {Scenario} from "../../demo/grove-preview.ts";
import {DemoNotice,DemoStatus,LeafSample,Metric} from "./demo-shell";
import {Surface} from "../ui/surface";
import {createTimePreview} from "../../demo/time-preview.ts";
import {TimePreview} from "./time-preview";
import {createTendingPreview} from "../../demo/tending-preview.ts";
import {TendingPreview} from "./tending-preview";
import {VisitorPreview} from "./visitor-preview";
import {NotificationPreview} from "./notification-preview";
type Kind="none"|"amount"|"percentage";
const money=(n:number)=>"$"+(n/100).toFixed(2);
function describe(r:GroveRecord){
 const d=r.artist.deposit;
 return d===null?"Not configured":d.kind==="amount"?money(d.amount.minor):(d.basisPoints/100)+"%";
}
export function GrovePreview(){
 const [environment,setEnvironment]=useState(()=>{const e=createGroveEnvironment(),time=createTimePreview(e.grove);return {...e,time,tending:createTendingPreview(e.directory,time)};});
 const store=environment.grove,timeStore=environment.time;
 const [,refreshWorkspace]=useState(0);
 const [now,setNow]=useState(groveNow);
 const [showVisitor,setShowVisitor]=useState(false);
 const [scenario,setScenario]=useState<Scenario>("anonymous");
 const [ready,setReady]=useState(false);
 const [record,setRecord]=useState<GroveRecord|null>(null);
 const [draft,setDraft]=useState<GroveEdit|null>(null);
 const [review,setReview]=useState<GroveRecord|null>(null);
 const [reviewedEdit,setReviewedEdit]=useState<GroveEdit|null>(null);
 const [kind,setKind]=useState<Kind>("none"),[value,setValue]=useState("");
 const [message,setMessage]=useState("Choose a fictional session to begin.");
 useEffect(()=>setReady(true),[]);
 const target=scenarios.find(s=>s.value===scenario)!;
 function load(next:Scenario,source=store,at=now){
  const s=scenarios.find(x=>x.value===next)!;
  const r=source.read(next,s.artistId,at);
  setScenario(next);setRecord(r);setDraft(r?groveDraft(r):null);setReview(null);setReviewedEdit(null);
  const d=r?.artist.deposit;setKind(d?.kind??"none");setValue(d?String(d.kind==="amount"?d.amount.minor/100:d.basisPoints/100):"");
  setMessage(r?"Fictional artist session verified.":next==="anonymous"?"Choose a fictional session to begin.":next.startsWith("customer-")?"Fictional customer session selected.":"Artist access denied.");
 }
 function change(patch:Partial<GroveEdit>){if(draft&&!review)setDraft({...draft,...patch});}
 function reviewChanges(){
  if(!draft||!record)return;
  const parsed=parseGroveDeposit(kind,value);
  if(!parsed.ok){setMessage("Invalid deposit. Enter a nonnegative amount or percentage up to 100%, with up to two decimals.");return;}
  const edit={...draft,deposit:parsed.setting};
  const result=store.review(scenario,target.artistId,record.revision,edit,now);
  if(!result.ok){setMessage("Review rejected: "+result.reason);return;}
  setReview(result.record);setReviewedEdit(edit);setMessage("Review ready. Nothing has been committed.");
 }
 function commit(){
  if(!record||!reviewedEdit||!review)return;
  const result=store.commit(scenario,target.artistId,record.revision,reviewedEdit,now);
  if(!result.ok){setReview(null);setReviewedEdit(null);setMessage("Commit rejected: "+result.reason);return;}
  load(scenario);setMessage("Sample settings committed.");
 }
 const projected=record?groveProjection(record):null;
 return <>
  <DemoNotice>All accounts and artwork are fictional. This client-only scenario tests our authorization rules; it is not a real login or a protected production route. No real uploads or live changes.</DemoNotice>
  <div className="demo-grid"><Surface><h2>Session simulation</h2><label>Fictional session<select disabled={!ready} value={scenario} onChange={e=>load(e.target.value as Scenario)}>{scenarios.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select></label><button type="button" disabled={!ready} onClick={()=>load("anonymous")}>End sample session</button><button type="button" disabled={!ready} onClick={()=>{const fresh=createGroveEnvironment(),time=createTimePreview(fresh.grove);setEnvironment({...fresh,time,tending:createTendingPreview(fresh.directory,time)});setShowVisitor(false);setNow(groveNow);load("anonymous",fresh.grove,groveNow);}}>Reset Grove</button></Surface></div>
  <DemoStatus>{message}</DemoStatus>
  {record&&draft&&<>
   <div className="demo-metrics"><Metric label="Artist" value={record.artist.displayName}/><Metric label="Engagement" value={record.artist.engagement}/><Metric label="Saved revision" value={<span data-testid="grove-revision">{record.revision}</span>}/></div>
   <nav className="grove-nav" aria-label="Artist portal sections"><a href="#grove-profile">Profile</a><a href="#grove-portfolio">Portfolio</a><a href="#grove-booking">Booking settings</a><a href="#grove-review">Review and commit</a><a href="#time-garden-heading">Time Garden</a><a href="#tending-heading">Consultations</a></nav>
   <div className="demo-grid">
    <Surface><h2 id="grove-profile">Profile</h2><fieldset disabled={!!review} className="demo-fields"><label>Artist display name<input maxLength={100} value={draft.name} onChange={e=>change({name:e.target.value})}/></label><label>Artist biography<textarea maxLength={1000} rows={4} value={draft.biography} onChange={e=>change({biography:e.target.value})}/></label><label className="demo-check"><input type="checkbox" checked={draft.published} onChange={e=>change({published:e.target.checked})}/>Publish artist profile</label><label className="demo-check"><input type="checkbox" checked={draft.publicPricing} onChange={e=>change({publicPricing:e.target.checked})}/>Display starting price</label></fieldset></Surface>
    <Surface><h2 id="grove-portfolio">Portfolio</h2><fieldset disabled={!!review} className="demo-fields">{draft.portfolio.map((item,i)=><div key={item.id} className="demo-inset grove-art"><LeafSample/><label>Artwork {i+1} description<input maxLength={300} value={item.alt} onChange={e=>change({portfolio:draft.portfolio.map(x=>x.id===item.id?{...x,alt:e.target.value}:x)})}/></label><label className="demo-check"><input type="checkbox" checked={item.published} onChange={e=>change({portfolio:draft.portfolio.map(x=>x.id===item.id?{...x,published:e.target.checked}:x)})}/>Publish artwork {i+1}</label></div>)}</fieldset><p>Existing abstract samples only. Uploads and removal are not enabled.</p></Surface>
    <Surface><h2 id="grove-booking">Booking settings</h2><fieldset disabled={!!review} className="demo-fields"><label>Artist booking mode<select value={draft.bookingMode} onChange={e=>change({bookingMode:e.target.value as GroveEdit["bookingMode"]})}><option value="both">Both methods</option><option value="instant">Instant booking</option><option value="approval">Artist approval</option></select></label><label>Artist deposit type<select value={kind} onChange={e=>{setKind(e.target.value as Kind);setValue("");}}><option value="none">Not configured</option><option value="amount">Fixed amount (USD)</option><option value="percentage">Percentage</option></select></label>{kind!=="none"&&<label>Artist deposit value<input inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)}/></label>}</fieldset><p>Preferences are artist-level only. Existing appointments and payments are untouched.</p></Surface>
    <Surface><h2>Saved public projection</h2><p data-testid="grove-public-name">{projected?.profile?.displayName??"Profile hidden"}</p>{projected?.profile&&<><p>{projected.profile.biography}</p><p data-testid="grove-public-price">{projected.profile.startingPrice?money(projected.profile.startingPrice.minor):"Price hidden"}</p></>}<p data-testid="grove-public-art">{projected?.portfolio.length??0} published artworks</p><p data-testid="grove-saved-deposit">Saved deposit: {describe(record)}</p></Surface>
    <Surface><h2 id="grove-review">Review and commit</h2>{review?<><p>Proposed revision {review.revision}. Review the proposed settings before committing.</p><dl><dt>Display name</dt><dd>{review.artist.displayName}</dd><dt>Biography</dt><dd>{review.artist.biography||"None"}</dd><dt>Profile</dt><dd>{review.artist.published?"Published":"Hidden"}</dd><dt>Pricing</dt><dd>{review.artist.publicPricing?"Visible":"Hidden"}</dd><dt>Booking mode</dt><dd>{review.artist.bookingMode}</dd><dt>Deposit</dt><dd>{describe(review)}</dd><dt>Artwork</dt><dd>{review.portfolio.map(i=>i.alt+" ("+(i.published?"published":"draft")+")").join("; ")}</dd></dl><button type="button" onClick={commit}>Commit reviewed changes</button><button type="button" onClick={()=>{setReview(null);setReviewedEdit(null);setMessage("Review discarded. Draft retained.");}}>Return to editing</button></>:<><p>Saved settings stay unchanged until a reviewed draft is committed.</p><button type="button" onClick={reviewChanges}>Review artist changes</button><button type="button" onClick={()=>load(scenario)}>Discard draft</button></>}</Surface>
   </div>
   <TimePreview key={scenario+"-"+record.revision+"-"+now} store={timeStore} reference={scenario} artistId={target.artistId} now={now} onCommit={()=>refreshWorkspace(n=>n+1)}/>
  </>}
  <TendingPreview key={scenario+"-"+(record?.revision??0)} store={environment.tending} reference={scenario} artistId={target.artistId} now={now} onCommit={()=>refreshWorkspace(n=>n+1)}/>
  <NotificationPreview key={"notification-"+scenario} store={environment.tending} reference={scenario} now={now} onCommit={()=>refreshWorkspace(n=>n+1)}/>
  <Surface><h2>Customer journey simulation</h2><button type="button" disabled={!ready} aria-expanded={showVisitor} onClick={()=>setShowVisitor(v=>!v)}>{showVisitor?"Close visitor preview":"Open visitor preview"}</button></Surface>
  {showVisitor&&<VisitorPreview store={environment.tending} reference={scenario} now={now} onAdvance={()=>{const next=new Date(Date.parse(now)+30*60000).toISOString();const revision=environment.tending.visitorWorkspaceRevision(scenario,now);if(revision!==null&&environment.tending.expireCheckoutHolds(revision,next).ok){setNow(next);load(scenario,store,next);refreshWorkspace(n=>n+1);}}} onCommit={()=>refreshWorkspace(n=>n+1)}/> }
 </>;
}
