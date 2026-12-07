"use client";
import {useState,useEffect} from "react";
import {emptyChoice,updateChoice,describeChoice,choiceFromQuery} from "../../demo/booking-entry";
import type {DemoAction} from "../../demo/booking-entry";
type ArtistOption=Readonly<{slug:string;name:string}>;
export function BookingEntry({artists}:{artists:readonly ArtistOption[]}){
 const [choice,setChoice]=useState(emptyChoice);
 const [ready,setReady]=useState(false);
 useEffect(()=>{setChoice(choiceFromQuery(window.location.search,artists.map(a=>a.slug)));setReady(true);},[artists]);
 const allowed=artists.map(a=>a.slug);
 const steps=describeChoice(choice);
 const apply=(action:DemoAction)=>setChoice(prev=>updateChoice(prev,action,allowed));
 return <section className="surface booking-entry" aria-labelledby="booking-entry-heading">
 <h2 id="booking-entry-heading">Explore a sample booking</h2>
 <p>Choose an artist and explore fictional booking scenarios. These are not actual artist preferences, services or availability.</p>
 <fieldset className="booking-fields" disabled={!ready}><legend>1. Choose an artist</legend>
 {artists.map(a=><label key={a.slug} className="booking-choice"><input type="radio" name="sample-artist" checked={choice.artistSlug===a.slug} onChange={()=>apply({type:"artist",slug:a.slug})}/>{a.name}</label>)}
 {!artists.length&&<p>No published artists available in this preview.</p>}</fieldset>
 <fieldset className="booking-fields" disabled={!ready||!choice.artistSlug}><legend>2. Explore a booking path</legend>
 {([{value:"instant",label:"Instant booking example"},{value:"approval",label:"Artist approval example"}] as const).map(m=><label key={m.value} className="booking-choice"><input type="radio" name="sample-mode" checked={choice.mode===m.value} onChange={()=>apply({type:"mode",mode:m.value})}/>{m.label}</label>)}</fieldset>
 <fieldset className="booking-fields" disabled={!ready||!choice.mode}><legend>3. Explore a session type</legend>
 {([{value:"defined",label:"Artist-defined session"},{value:"estimated",label:"Client-selected duration"}] as const).map(m=><label key={m.value} className="booking-choice"><input type="radio" name="sample-session" checked={choice.session===m.value} onChange={()=>apply({type:"session",session:m.value})}/>{m.label}</label>)}</fieldset>
 <div className="demo-inset" role="status" aria-live="polite" data-testid="booking-example-summary">{steps.length?<><h3>Illustrative journey</h3><ol>{steps.map(s=><li key={s}>{s}</li>)}</ol><p>Service routing, estimated-price deposits, hold timing and cancellation policies remain pending. Account creation will be optional.</p></>:<p>Select the sample options to see the journey.</p>}</div>
 <div className="booking-actions"><button type="button" className="booking-reset" disabled={!ready} onClick={()=>apply({type:"reset"})}>Reset booking example</button><button type="button" className="booking-disabled" disabled>Reservations unavailable</button></div>
 <p className="preview-copy">No personal information, reference files, date selection, actual prices, checkout or server submission. Reload resets this example.</p>
 </section>;
}
