"use client";
import {useState} from "react";
import type {TimeGarden,TimeRecord,TimeEdit} from "../../domain/time-garden.ts";
import {timeDraft} from "../../domain/time-garden.ts";
import {sampleBusy,sampleWindow} from "../../demo/time-preview.ts";
import {Surface} from "../ui/surface";
const days=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const format=(n:number)=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
export function TimePreview({store,reference,artistId,now,onCommit}:{store:TimeGarden;reference:string;artistId:string;now:string;onCommit?:()=>void}){
 const [saved,setSaved]=useState(()=>store.read(reference,artistId,now));
 const [draft,setDraft]=useState(()=>saved?timeDraft(saved):null);
 const [review,setReview]=useState<TimeRecord|null>(null);
 const [message,setMessage]=useState("Schedule and services are local fictional settings.");
 const [slotMessage,setSlotMessage]=useState("");
 const [day,setDay]=useState("2030-01-07");
 const [busyStart,setBusyStart]=useState(sampleBusy.range.start),[busyEnd,setBusyEnd]=useState(sampleBusy.range.end);
 if(!saved||!draft)return null;
 const c=draft.calendar;
 const change=(patch:Partial<TimeEdit>)=>{if(!review)setDraft({...draft,...patch});};
 const calendar=(patch:Partial<TimeEdit["calendar"]>)=>change({calendar:{...c,...patch}});
 const number=(v:string)=>v.trim()===""?NaN:Number(v);
 function reload(){
  const r=store.read(reference,artistId,now);setSaved(r);setDraft(r?timeDraft(r):null);setReview(null);setSlotMessage("");
 }
 function evaluate(commit:boolean){
  if(!saved||!draft||commit&&!review)return;
  const r=commit?store.commit(reference,artistId,saved.revision,saved.profileRevision,draft,now):store.review(reference,artistId,saved.revision,saved.profileRevision,draft,now);
  if(!r.ok){setReview(null);setMessage("Time Garden rejected: "+r.reason);return;}
  if(commit){reload();setMessage("Schedule and offering settings committed.");onCommit?.();}else{setReview(r.record);setMessage("Review ready. Existing appointments are unchanged.");}
 }
 const link=store.link(reference,artistId,now);
 const publicPage=link?.kind==="artist"?link.page:null;
 function sampleSlots(){
  const current=store.read(reference,artistId,now);if(!current)return;
  const offer=current.catalog.offerings.find(o=>o.kind==="defined");
  if(!offer||offer.kind!=="defined")return;
  const mode=(offer.bookingMode??current.catalog.artist.bookingMode)==="approval"?"approval":"instant";
  const result=store.availability(reference,artistId,now,offer.id,mode,offer.durationMinutes,sampleWindow);
  setSlotMessage(result?.ok?result.slots.length+" available sample starts":result?.reason??"Denied");
 }
 return <section aria-labelledby="time-garden-heading">
  <h2 id="time-garden-heading">The Time Garden</h2><p>Local fictional schedule and service editor. Weekly times use the selected time zone; busy intervals use explicit UTC. Existing appointments are read-only.</p>
  <p role="status" aria-live="polite" aria-atomic="true" data-testid="time-message">{message}</p><p>Schedule revision: <strong data-testid="time-revision">{saved.revision}</strong></p>
  <div className="demo-grid">
   <Surface><h3 id="time-weekly-heading">Weekly availability</h3><fieldset disabled={!!review} className="demo-fields" aria-labelledby="time-weekly-heading">
    <label>Time zone<input value={c.timeZone} onChange={e=>calendar({timeZone:e.target.value})}/></label>
    {c.weekly.map((w,i)=><div key={i} className="demo-inset grove-art"><label>Window {i+1} weekday<select value={w.weekday} onChange={e=>calendar({weekly:c.weekly.map((x,j)=>j===i?{...x,weekday:number(e.target.value)}:x)})}>{days.map((d,j)=><option key={d} value={j}>{d}</option>)}</select></label>
    <label>Window {i+1} start (minutes after midnight)<input type="number" min="0" max="1439" value={Number.isFinite(w.startMinute)?w.startMinute:""} onChange={e=>calendar({weekly:c.weekly.map((x,j)=>j===i?{...x,startMinute:number(e.target.value)}:x)})}/></label>
    <label>Window {i+1} end (minutes after midnight)<input type="number" min="1" max="1440" value={Number.isFinite(w.endMinute)?w.endMinute:""} onChange={e=>calendar({weekly:c.weekly.map((x,j)=>j===i?{...x,endMinute:number(e.target.value)}:x)})}/></label><p>{format(w.startMinute)}–{format(w.endMinute)}</p>
    <button type="button" onClick={()=>calendar({weekly:c.weekly.filter((_,j)=>j!==i)})}>Remove window {i+1}</button></div>)}
    <button type="button" onClick={()=>calendar({weekly:[...c.weekly,{weekday:1,startMinute:600,endMinute:1080}]})}>Add weekly window</button>
    {([["startIncrement","Start increment"],["minimumNotice","Minimum notice"],["bookingHorizon","Booking horizon"],["bufferBefore","Buffer before"],["bufferAfter","Buffer after"]] as const).map(([key,label])=><label key={key}>{label} (minutes)<input type="number" min="0" value={Number.isFinite(c[key])?c[key]:""} onChange={e=>calendar({[key]:number(e.target.value)})}/></label>)}
    <label className="demo-check"><input type="checkbox" checked={c.customDuration!==null} onChange={e=>calendar({customDuration:e.target.checked?{minimum:60,maximum:240,increment:30}:null})}/>Allow custom duration</label>
    {c.customDuration&&(["minimum","maximum","increment"] as const).map(key=><label key={key}>Custom duration {key} (minutes)<input type="number" min="1" value={Number.isFinite(c.customDuration![key])?c.customDuration![key]:""} onChange={e=>calendar({customDuration:{...c.customDuration!,[key]:number(e.target.value)}})}/></label>)}
   </fieldset></Surface>
   <Surface><h3 id="time-exceptions-heading">Exceptions and busy periods</h3><fieldset disabled={!!review} className="demo-fields" aria-labelledby="time-exceptions-heading"><label>Exception date<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
    <button type="button" onClick={()=>calendar({exceptions:[...c.exceptions.filter(x=>x.date!==day),{date:day,windows:[]}]})}>Add day off</button>
    <button type="button" onClick={()=>calendar({exceptions:[...c.exceptions.filter(x=>x.date!==day),{date:day,windows:[{startMinute:600,endMinute:1080}]}]})}>Add special hours</button>
    {c.exceptions.map((x,i)=><div key={x.date} className="demo-inset"><p>{x.date}: {x.windows.length?"Special hours":"Day off"}</p>{x.windows.map((w,j)=><div key={j}><label>Exception {i+1} window {j+1} start (minutes)<input type="number" value={Number.isFinite(w.startMinute)?w.startMinute:""} onChange={e=>calendar({exceptions:c.exceptions.map((y,k)=>k===i?{...y,windows:y.windows.map((z,l)=>l===j?{...z,startMinute:number(e.target.value)}:z)}:y)})}/></label><label>Exception {i+1} window {j+1} end (minutes)<input type="number" value={Number.isFinite(w.endMinute)?w.endMinute:""} onChange={e=>calendar({exceptions:c.exceptions.map((y,k)=>k===i?{...y,windows:y.windows.map((z,l)=>l===j?{...z,endMinute:number(e.target.value)}:z)}:y)})}/></label></div>)}<button type="button" onClick={()=>calendar({exceptions:c.exceptions.filter((_,j)=>j!==i)})}>Remove exception {i+1}</button></div>)}
    <label>Busy start (UTC ISO)<input value={busyStart} onChange={e=>setBusyStart(e.target.value)}/></label><label>Busy end (UTC ISO)<input value={busyEnd} onChange={e=>setBusyEnd(e.target.value)}/></label>
    <button type="button" onClick={()=>change({busy:[...draft.busy,{id:"busy-"+(draft.busy.reduce((n,b)=>Math.max(n,Number(b.id.split("-").at(-1))||0),0)+1),range:{start:busyStart,end:busyEnd}}]})}>Simulate busy import</button>
    {draft.busy.map((b,i)=><div key={b.id} className="demo-inset"><p>{b.range.start} — {b.range.end}</p><button type="button" onClick={()=>change({busy:draft.busy.filter(x=>x.id!==b.id)})}>Remove simulated busy period {i+1}</button></div>)}</fieldset>
   </Surface>
   <Surface><h3 id="time-offerings-heading">Offerings and personal links</h3><fieldset disabled={!!review} className="demo-fields" aria-labelledby="time-offerings-heading"><label>Artist booking slug<input value={draft.slug} onChange={e=>change({slug:e.target.value})}/></label>
    {draft.offerings.map((o,i)=>{
     const patch=(p:Partial<typeof o>)=>change({offerings:draft.offerings.map((x,j)=>j===i?{...x,...p}:x)});
     return <div className="demo-inset grove-art" key={o.id}><h3>{o.durationMinutes===null?"Custom duration":"Defined session"} {i+1}</h3><label>Offering {i+1} name<input value={o.name} onChange={e=>patch({name:e.target.value})}/></label><label>Offering {i+1} description<textarea value={o.description} onChange={e=>patch({description:e.target.value})}/></label>{o.durationMinutes!==null&&<label>Offering {i+1} duration (minutes)<input type="number" min="1" value={Number.isFinite(o.durationMinutes)?o.durationMinutes:""} onChange={e=>patch({durationMinutes:number(e.target.value)})}/></label>}
     <label>Offering {i+1} {o.durationMinutes===null?"hourly rate":"price"} (USD cents)<input type="number" min="0" value={Number.isFinite(o.priceMinor)?o.priceMinor:""} onChange={e=>patch({priceMinor:number(e.target.value)})}/></label>
     <label>Offering {i+1} booking mode<select value={o.bookingMode??"inherit"} onChange={e=>patch({bookingMode:e.target.value==="inherit"?null:e.target.value as typeof o.bookingMode})}><option value="inherit">Artist default</option><option value="both">Both</option><option value="instant">Instant</option><option value="approval">Approval</option></select></label>
     <label className="demo-check"><input type="checkbox" checked={o.published} onChange={e=>patch({published:e.target.checked})}/>Publish offering {i+1}</label><label className="demo-check"><input type="checkbox" checked={o.enabled} onChange={e=>patch({enabled:e.target.checked})}/>Enable offering {i+1}</label></div>;
    })}
    </fieldset><p>Saved sample booking path: <span data-testid="time-link">{publicPage?.path??"Unavailable"}</span></p>
    {publicPage?.offerings.map(o=><p key={o.slug}>{o.path} — {o.price?"$"+(o.price.money.minor/100).toFixed(2):"Price hidden"}</p>)}
    <p>Paths are local projections, not activated public booking routes.</p>
   </Surface>
   <Surface><h3>Read-only appointment calendar</h3><p data-testid="time-conflicts">{saved.conflicts.length} saved conflicts</p>
    {saved.appointments.map(a=><div key={a.id} className="demo-inset"><p>Confirmed sample appointment</p><p data-testid="time-appointment">{a.session.start} — {a.session.end}</p><p>Accepted occupied interval: {a.occupied.start} — {a.occupied.end}</p>{saved.conflicts.includes(a.id)&&<p>Conflict flagged — appointment preserved.</p>}</div>)}
    <button type="button" onClick={sampleSlots}>Check saved sample availability</button><p>Calendar-only preview. Shared resources are checked during consultation.</p><p aria-live="polite" data-testid="time-slots">{slotMessage}</p>
   </Surface>
   <Surface><h3>Review schedule and services</h3>{review?<><p>Proposed revision {review.revision}</p><p data-testid="time-review-conflicts">{review.conflicts.length} proposed conflicts</p><p>{review.catalog.calendar.timeZone} · {review.catalog.calendar.weekly.length} weekly windows · {review.catalog.calendar.exceptions.length} exceptions · {review.busy.length} busy intervals</p><p>Booking path: {review.catalog.slug}</p><p>{review.catalog.offerings.map(o=>o.name+(o.enabled?" (enabled)":" (disabled)")).join("; ")}</p><button type="button" onClick={()=>evaluate(true)}>Commit Time Garden changes</button><button type="button" onClick={()=>{setReview(null);setMessage("Review discarded. Draft retained.");}}>Return to schedule editing</button></>:<><button type="button" onClick={()=>evaluate(false)}>Review Time Garden changes</button><button type="button" onClick={reload}>Discard schedule draft</button></>}</Surface>
  </div>
 </section>;
}
