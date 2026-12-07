"use client";
import {useEffect,useState,useRef} from "react";
import type {ReactNode} from "react";
import type {TendingHands} from "../../domain/tending-hands.ts";
import {ArtPanel,ArtButton,ArtStatus} from "../ui/art-primitives";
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
const sanctuarySections=[{id:"overview",label:"Overview"},{id:"profile",label:"Profile, portfolio & deposits"},{id:"calendar",label:"Calendar & services"},{id:"requests",label:"Requests & appointments"},{id:"finance",label:"Private finances"},{id:"communications",label:"Communications & policies"}] as const;
type SanctuarySection=typeof sanctuarySections[number]["id"];
type Statement=NonNullable<ReturnType<TendingHands["artistStatement"]>>;
function SanctuaryPane({enabled,active,id,children}:{enabled:boolean;active:SanctuarySection;id:SanctuarySection;children:ReactNode}){
 return enabled?<section className="sanctuary-pane" hidden={active!==id} aria-label={sanctuarySections.find(s=>s.id===id)!.label}>{children}</section>:<>{children}</>;
}
function SanctuaryFinance({statement}:{statement:Statement|null}){
 const amount=(m:{minor:number}|null)=>m===null?"Unavailable":money(m.minor);
 return <ArtPanel><h2>Private financial statement</h2><p>Own artist only. Fictional exact-cent accounting; not revenue or payout.</p>{statement?<div data-testid="sanctuary-statement"><dl className="journey-summary"><dt>Confirmed appointments</dt><dd>{statement.confirmedAppointments}</dd><dt>Agreed appointment value</dt><dd>{amount(statement.agreedAppointmentValue)}</dd><dt>Credited deposits</dt><dd>{amount(statement.creditedDeposits)}</dd><dt>Remaining balances</dt><dd>{amount(statement.remainingBalances)}</dd><dt>Overpayments</dt><dd>{amount(statement.overpayments)}</dd><dt>Reconciliation cases</dt><dd>{statement.reconciliationCases}</dd><dt>Unresolved collections</dt><dd>{statement.unresolvedCollections.count} · {amount(statement.unresolvedCollections.amount)}</dd></dl><p>Actual revenue: unavailable. Settlement: {statement.settlement}.</p><p>As of {statement.asOf} (UTC)</p></div>:<p>Statement unavailable. Select an authorized artist session and this section to refresh.</p>}</ArtPanel>;
}
export function GrovePreview({sanctuary=false}:{sanctuary?:boolean}={}){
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
 const [section,setSection]=useState<SanctuarySection>("overview"),[statement,setStatement]=useState<Statement|null>(null);
 const sectionHeading=useRef<HTMLHeadingElement>(null),moveFocus=useRef(false);
 useEffect(()=>{if(moveFocus.current){sectionHeading.current?.focus();moveFocus.current=false;}},[section]);
 useEffect(()=>setReady(true),[]);
 const target=scenarios.find(s=>s.value===scenario)!;
 function load(next:Scenario,source=store,at=now){
  const s=scenarios.find(x=>x.value===next)!;
  const r=source.read(next,s.artistId,at);
  if(sanctuary){setSection("overview");setStatement(null);}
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
  load(scenario);if(sanctuary)setSection("profile");setMessage("Sample settings committed.");
 }
 const projected=record?groveProjection(record):null;
 const authorized=!!record&&(!sanctuary||!!store.read(scenario,target.artistId,now));
 const overview=sanctuary&&authorized?environment.tending.artistView(scenario,target.artistId,now):null;
 function navigate(next:SanctuarySection){
  if(!authorized)return;
  setStatement(next==="finance"?environment.tending.artistStatement(scenario,target.artistId,"artist-finance",now):null);
  if(section!==next){moveFocus.current=true;setSection(next);}
 }
 function refresh(){refreshWorkspace(n=>n+1);if(sanctuary)setStatement(null);}
 return <div className={sanctuary?"art-system sanctuary":undefined} data-testid={sanctuary?"artist-sanctuary":undefined}>
  <DemoNotice>All accounts and artwork are fictional. This client-only scenario tests our authorization rules; it is not a real login or a protected production route. No real uploads or live changes.</DemoNotice>
  <div className="demo-grid"><Surface><h2>Session simulation</h2><label>Fictional session<select id="grove-session" disabled={!ready} value={scenario} onChange={e=>load(e.target.value as Scenario)}>{scenarios.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select></label><button type="button" disabled={!ready} onClick={()=>{load("anonymous");if(sanctuary)document.getElementById("grove-session")?.focus();}}>End sample session</button><button type="button" disabled={!ready} onClick={()=>{const fresh=createGroveEnvironment(),time=createTimePreview(fresh.grove);setEnvironment({...fresh,time,tending:createTendingPreview(fresh.directory,time)});setShowVisitor(false);setNow(groveNow);load("anonymous",fresh.grove,groveNow);}}>Reset Grove</button></Surface></div>
  <DemoStatus>{message}</DemoStatus>
  {sanctuary&&!authorized&&<ArtPanel><h2>Artist workspace unavailable</h2><p data-testid="sanctuary-denied">Select a verified fictional artist session. Other roles cannot access an artist's workspace.</p></ArtPanel>}
  {authorized&&record&&draft&&<>
   <div className="demo-metrics"><Metric label="Artist" value={record.artist.displayName}/><Metric label="Engagement" value={record.artist.engagement}/><Metric label="Saved revision" value={<span data-testid="grove-revision">{record.revision}</span>}/></div>
   {sanctuary?<><nav className="sanctuary-nav" aria-label="Sanctuary sections">{sanctuarySections.map(s=><ArtButton key={s.id} variant={section===s.id?"secondary":"outline"} aria-current={section===s.id?"page":undefined} onClick={()=>navigate(s.id)}>{s.label}</ArtButton>)}</nav><h2 ref={sectionHeading} tabIndex={-1} data-testid="sanctuary-section">{sanctuarySections.find(s=>s.id===section)!.label}</h2><SanctuaryPane enabled active={section} id="overview"><ArtPanel><h3>Your workspace</h3><p>Manage your own fictional profile, schedule and requests. Resident and visiting artists use the same controls.</p>{overview&&<div className="demo-metrics" data-testid="sanctuary-overview"><Metric label="Own requests" value={overview.requests.length}/><Metric label="Own appointments" value={overview.appointments.length}/><Metric label="Schedule conflicts" value={overview.conflicts.length}/></div>}<p>No management schedule override. Existing appointments are preserved.</p></ArtPanel></SanctuaryPane></>:<nav className="grove-nav" aria-label="Artist portal sections"><a href="#grove-profile">Profile</a><a href="#grove-portfolio">Portfolio</a><a href="#grove-booking">Booking settings</a><a href="#grove-review">Review and commit</a><a href="#time-garden-heading">Time Garden</a><a href="#tending-heading">Consultations</a></nav>}
   <SanctuaryPane enabled={sanctuary} active={section} id="profile"><div className="demo-grid">
    <Surface><h2 id="grove-profile">Profile</h2><fieldset disabled={!!review} className="demo-fields" aria-labelledby="grove-profile"><label>Artist display name<input maxLength={100} value={draft.name} onChange={e=>change({name:e.target.value})}/></label><label>Artist biography<textarea maxLength={1000} rows={4} value={draft.biography} onChange={e=>change({biography:e.target.value})}/></label><label className="demo-check"><input type="checkbox" checked={draft.published} onChange={e=>change({published:e.target.checked})}/>Publish artist profile</label><label className="demo-check"><input type="checkbox" checked={draft.publicPricing} onChange={e=>change({publicPricing:e.target.checked})}/>Display starting price</label></fieldset></Surface>
    <Surface><h2 id="grove-portfolio">Portfolio</h2><fieldset disabled={!!review} className="demo-fields" aria-labelledby="grove-portfolio">{draft.portfolio.map((item,i)=><div key={item.id} className="demo-inset grove-art"><LeafSample/><label>Artwork {i+1} description<input maxLength={300} value={item.alt} onChange={e=>change({portfolio:draft.portfolio.map(x=>x.id===item.id?{...x,alt:e.target.value}:x)})}/></label><label className="demo-check"><input type="checkbox" checked={item.published} onChange={e=>change({portfolio:draft.portfolio.map(x=>x.id===item.id?{...x,published:e.target.checked}:x)})}/>Publish artwork {i+1}</label></div>)}</fieldset><p>Existing abstract samples only. Uploads and removal are not enabled.</p></Surface>
    <Surface><h2 id="grove-booking">Booking settings</h2><fieldset disabled={!!review} className="demo-fields" aria-labelledby="grove-booking"><label>Artist booking mode<select value={draft.bookingMode} onChange={e=>change({bookingMode:e.target.value as GroveEdit["bookingMode"]})}><option value="both">Both methods</option><option value="instant">Instant booking</option><option value="approval">Artist approval</option></select></label><label>Artist deposit type<select value={kind} onChange={e=>{setKind(e.target.value as Kind);setValue("");}}><option value="none">Not configured</option><option value="amount">Fixed amount (USD)</option><option value="percentage">Percentage</option></select></label>{kind!=="none"&&<label>Artist deposit value<input inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)}/></label>}</fieldset><p>Preferences are artist-level only. Existing appointments and payments are untouched.</p></Surface>
    <Surface><h2>Saved public projection</h2><p data-testid="grove-public-name">{projected?.profile?.displayName??"Profile hidden"}</p>{projected?.profile&&<><p>{projected.profile.biography}</p><p data-testid="grove-public-price">{projected.profile.startingPrice?money(projected.profile.startingPrice.minor):"Price hidden"}</p></>}<p data-testid="grove-public-art">{projected?.portfolio.length??0} published artworks</p><p data-testid="grove-saved-deposit">Saved deposit: {describe(record)}</p></Surface>
    <Surface><h2 id="grove-review">Review and commit</h2>{review?<><p>Proposed revision {review.revision}. Review the proposed settings before committing.</p><dl><dt>Display name</dt><dd>{review.artist.displayName}</dd><dt>Biography</dt><dd>{review.artist.biography||"None"}</dd><dt>Profile</dt><dd>{review.artist.published?"Published":"Hidden"}</dd><dt>Pricing</dt><dd>{review.artist.publicPricing?"Visible":"Hidden"}</dd><dt>Booking mode</dt><dd>{review.artist.bookingMode}</dd><dt>Deposit</dt><dd>{describe(review)}</dd><dt>Artwork</dt><dd>{review.portfolio.map(i=>i.alt+" ("+(i.published?"published":"draft")+")").join("; ")}</dd></dl><button type="button" onClick={commit}>Commit reviewed changes</button><button type="button" onClick={()=>{setReview(null);setReviewedEdit(null);setMessage("Review discarded. Draft retained.");}}>Return to editing</button></>:<><p>Saved settings stay unchanged until a reviewed draft is committed.</p><button type="button" onClick={reviewChanges}>Review artist changes</button><button type="button" onClick={()=>load(scenario)}>Discard draft</button></>}</Surface>
   </div></SanctuaryPane>
   <SanctuaryPane enabled={sanctuary} active={section} id="calendar"><TimePreview key={scenario+"-"+record.revision+"-"+now} store={timeStore} reference={scenario} artistId={target.artistId} now={now} onCommit={refresh}/></SanctuaryPane>
  </>}
  {(!sanctuary||authorized)&&<>
   <SanctuaryPane enabled={sanctuary} active={section} id="requests"><TendingPreview key={scenario+"-"+(record?.revision??0)} store={environment.tending} reference={scenario} artistId={target.artistId} now={now} onCommit={refresh}/></SanctuaryPane>
   {sanctuary&&<SanctuaryPane enabled active={section} id="finance"><SanctuaryFinance statement={statement}/></SanctuaryPane>}
   <SanctuaryPane enabled={sanctuary} active={section} id="communications"><NotificationPreview key={"notification-"+scenario} store={environment.tending} reference={scenario} now={now} onCommit={refresh}/>{sanctuary&&<ArtPanel><h3>Policy and calendar connections</h3><ArtStatus tone="warning">Policy pending</ArtStatus><p>Cancellation, rescheduling, refunds, eligibility, consent and retention require the ratified studio floor and further policy decisions. No live calendar connection or automatic appointment changes.</p></ArtPanel>}</SanctuaryPane>
  </>}
  {!sanctuary&&<><Surface><h2>Customer journey simulation</h2><button type="button" disabled={!ready} aria-expanded={showVisitor} onClick={()=>setShowVisitor(v=>!v)}>{showVisitor?"Close visitor preview":"Open visitor preview"}</button></Surface>
  {showVisitor&&<VisitorPreview store={environment.tending} reference={scenario} now={now} onAdvance={()=>{const next=new Date(Date.parse(now)+30*60000).toISOString();const revision=environment.tending.visitorWorkspaceRevision(scenario,now);if(revision!==null&&environment.tending.expireCheckoutHolds(revision,next).ok){setNow(next);load(scenario,store,next);refreshWorkspace(n=>n+1);}}} onCommit={()=>refreshWorkspace(n=>n+1)}/> }</>}
 </div>;
}
