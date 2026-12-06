"use client";
import {useState} from "react";
import type {TendingHands} from "../../domain/tending-hands.ts";
import type {TimeRange} from "../../domain/contracts.ts";
import type {PublicOffering} from "../../domain/offerings.ts";
import {Surface} from "../ui/surface";
import {ConsultationPreview} from "./consultation-preview";
import {AppointmentPreview} from "./appointment-preview";
type Found=Extract<ReturnType<TendingHands["visitorAvailability"]>,{ok:true}>;
const money=(minor:number)=>"$"+(minor/100).toFixed(2);
const duration=(o:PublicOffering)=>o.duration.kind==="defined"?o.duration.minutes:o.duration.minimum;
const initialMode=(o:PublicOffering)=>o.bookingMode==="approval"?"approval":"instant";
function windowFor(date:string):TimeRange|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 const start=date+"T00:00:00.000Z",epoch=Date.parse(start);
 if(!Number.isFinite(epoch)||new Date(epoch).toISOString()!==start)return null;
 const end=new Date(epoch+86400000).toISOString();return {start,end};
}
export function VisitorPreview({store,reference,now,onAdvance,onCommit}:{store:TendingHands;reference:string;now:string;onAdvance:()=>void;onCommit:()=>void}){
 const [artist,setArtist]=useState(""),[service,setService]=useState("");
 const [link,setLink]=useState(""),[mode,setMode]=useState("instant"),[minutes,setMinutes]=useState("60");
 const [day,setDay]=useState("2030-01-07"),[found,setFound]=useState<Found|null>(null),[selected,setSelected]=useState("");
 const [message,setMessage]=useState("Choose a published artist and service.");
 const directory=store.visitorDirectory(now),page=directory.find(p=>p.artistSlug===artist);
 const offering=page?.offerings.find(o=>o.slug===service);
 const current=found!==null&&found.version===store.visitorVersion(artist,now);
 const actualMode=offering&&offering.bookingMode!=="both"?offering.bookingMode:mode;
 const actualMinutes=offering?.duration.kind==="defined"?offering.duration.minutes:Number(minutes);
 function clear(){setFound(null);setSelected("");setMessage("Check current availability before selecting a time.");}
 function selectArtist(slug:string){setArtist(slug);setService("");clear();}
 function selectOffering(o:PublicOffering){setService(o.slug);setMode(initialMode(o));setMinutes(String(duration(o)));clear();}
 function resolve(){
  const parts=link.split("/");
  if(parts.length<3||parts.length>4||parts[0]!==""||parts[1]!=="book"){
   setMessage("Booking link unavailable.");return;
  }
  let result=store.visitorLink(parts[2],parts[3],now);
  if(result.kind==="redirect"){
   const redirected=result.path.split("/");result=store.visitorLink(redirected[2],redirected[3],now);
  }
  if(result.kind==="artist"||result.kind==="offering"){
   selectArtist(result.page.artistSlug);
   if(result.kind==="offering")selectOffering(result.offering);
   setMessage("Sample booking link resolved.");
  }else if(result.kind==="unavailable"){
   selectArtist(result.artistPath.split("/")[2]);setMessage("Service unavailable. Choose another published service.");
  }else{selectArtist("");setMessage("Booking link unavailable.");}
 }
 function search(){
  const window=windowFor(day);
  if(!window||!offering){setMessage("Choose a valid service and day.");return;}
  const result=store.visitorAvailability(artist,service,actualMode,actualMinutes,now,window);
  setSelected("");setFound(result.ok?result:null);
  setMessage(result.ok?result.slots.length+" available sample starts. No time is held.":"Availability unavailable: "+result.reason);
 }
 function check(){
  const window=windowFor(day),slot=found?.slots.find(s=>s.start===selected);
  if(!window||!found||!slot){setMessage("Choose an available time first.");return;}
  const result=store.visitorCheck(artist,service,actualMode,actualMinutes,now,window,found.version,slot);
  setMessage(result.ok?"Sample time selected — no reservation created.":"Availability changed. Check current availability again.");
  if(!result.ok){setFound(null);setSelected("");}
 }
 return <section aria-labelledby="visitor-heading">
  <h2 id="visitor-heading">The Welcoming Gate</h2>
  <p>Fictional customer preview sharing the artist workspace on this page. No real booking, payment, account or data collection. All times shown in UTC.</p>
  <div className="demo-grid">
   <Surface><h3>Find an artist</h3>
    <label>Visitor artist<select value={page?artist:""} onChange={e=>selectArtist(e.target.value)}><option value="">Choose artist</option>{directory.map(p=><option key={p.artistSlug} value={p.artistSlug}>{p.artistName}</option>)}</select></label>
    <p data-testid="visitor-directory">{directory.length} published sample artists</p>
    {page&&<p data-testid="visitor-artist-link">{page.path}</p>}
    <label>Sample booking link<input value={link} placeholder="/book/sample-artist-1" onChange={e=>setLink(e.target.value)}/></label>
    <button type="button" onClick={resolve}>Resolve sample booking link</button>
   </Surface>
   <Surface><h3>Choose a service</h3>
    <label>Visitor service<select disabled={!page} value={offering?service:""} onChange={e=>{const o=page?.offerings.find(x=>x.slug===e.target.value);if(o)selectOffering(o);else{setService("");clear();}}}><option value="">Choose service</option>{page?.offerings.map(o=><option key={o.slug} value={o.slug}>{o.name}</option>)}</select></label>
    {offering&&<>
     <p>{offering.description}</p><p data-testid="visitor-price">{offering.price?money(offering.price.money.minor)+(offering.price.kind==="hourly-estimate"?" per hour (estimate)":" fixed price"):"Price not publicly displayed"}</p>
     <label>Visitor booking method<select value={actualMode} onChange={e=>{setMode(e.target.value);clear();}}>
      {offering.bookingMode!=="approval"&&<option value="instant">Instant booking</option>}
      {offering.bookingMode!=="instant"&&<option value="approval">Request artist approval</option>}
     </select></label>
     {offering.duration.kind==="defined"?<p>Duration: {offering.duration.minutes} minutes</p>:<label>Visitor duration (minutes)<input type="number" min={offering.duration.minimum} max={offering.duration.maximum} step={offering.duration.increment} value={minutes} onChange={e=>{setMinutes(e.target.value);clear();}}/></label>}
     {current&&found.price&&offering.price&&<p data-testid="visitor-estimate">Selected duration: {money(found.price.minor)}{offering.duration.kind==="custom"?" estimated":""}</p>}
    </>}
   </Surface>
   <Surface><h3>Choose an available time</h3>
    <label>Visitor date (UTC)<input type="date" value={day} onChange={e=>{setDay(e.target.value);clear();}}/></label>
    <button type="button" disabled={!offering} onClick={search}>Check visitor availability</button>
    {found&&!current&&<p data-testid="visitor-stale">Availability changed. Refresh before choosing a new time.</p>}
    {found&&current&&offering&&<label>Visitor available time<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose time</option>{found.slots.map(s=><option key={s.start} value={s.start}>{s.start.replace("T"," ").replace(".000Z"," UTC")}</option>)}</select></label>}
    <button type="button" disabled={!found||!selected} onClick={check}>Check selected sample time</button>
    <p data-testid="visitor-message" aria-live="polite">{message}</p>
   </Surface>
  </div>
  <ConsultationPreview key={"consultation-"+reference} store={store} reference={reference} now={now} acceptedPrice={current?found?.price??null:null} artist={artist} service={service} mode={actualMode} minutes={actualMinutes} preferred={found?.slots.find(s=>s.start===selected)??null} selectionVersion={found?.version??null} onCommit={onCommit}/>
  <AppointmentPreview key={"appointment-"+reference} store={store} reference={reference} now={now} onAdvance={onAdvance} onCommit={onCommit}/>
 </section>;
}
