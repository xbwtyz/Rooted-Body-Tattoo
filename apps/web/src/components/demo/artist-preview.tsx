"use client";
import { useEffect,useState } from "react";
import type { BookingMode, DepositSetting } from "../../domain/contracts.ts";
import { initialArtist,editArtist,publicPreview,publicArtworkPreview } from "../../demo/model.ts";
import { Surface } from "../ui/surface";
import { DemoNotice,DemoStatus,Metric,LeafSample } from "./demo-shell";

export function ArtistPreview() {
  const [state,setState]=useState(initialArtist);
  const [name,setName]=useState(state.artist.displayName);
  const [bio,setBio]=useState(state.artist.biography);
  const [published,setPublished]=useState(state.artist.published);
  const [kind,setKind]=useState<"amount"|"percentage">("amount");
  const [value,setValue]=useState("50");
  const [message,setMessage]=useState("Ready for synthetic edits.");
  const [ready,setReady]=useState(false);
  useEffect(()=>setReady(true),[]);
  const a=state.artist;
  const projection=publicPreview(state);
  const artwork=publicArtworkPreview(state);
  const portfolioLabel=artwork?"Published":state.portfolio.published?"Hidden with profile":"Draft";
  function apply(edit:Parameters<typeof editArtist>[1],success:string) {
    const next=editArtist(state,edit);
    setState(next);setMessage(next===state?"Preview edit rejected. Check the value and permission.":success);
  }
  function saveDeposit() {
    if(!/^\d+(?:\.\d{1,2})?$/.test(value)){setMessage("Enter a nonnegative number with up to two decimal places.");return;}
    const [whole,fraction=""]=value.split(".");
    const units=Number(whole)*100+Number(fraction.padEnd(2,"0"));
    if(!Number.isSafeInteger(units)){setMessage("Enter a valid amount.");return;}
    const setting:DepositSetting=kind==="amount"?{kind,amount:{currency:"USD",minor:units}}:{kind,basisPoints:units};
    apply({kind:"deposit",setting},"Sample deposit preference saved.");
  }
  function reset() {
    const fresh=initialArtist();setState(fresh);setName(fresh.artist.displayName);setBio(fresh.artist.biography);setPublished(fresh.artist.published);setKind("amount");setValue("50");setMessage("Artist preview reset.");
  }
  return <>
    <DemoNotice>Artist perspective: a fictional resident artist controls their own profile, portfolio, availability and booking preferences. Guest artists have the same account capabilities.</DemoNotice>
    <div className="demo-metrics"><Metric label="Sample profile" value={a.published?"Published":"Draft"}/><Metric label="Sample portfolio" value={portfolioLabel}/><Metric label="Sample requests" value="1"/></div>
    <DemoStatus>{message}</DemoStatus>
    <div className="demo-grid">
      <Surface><h2>Profile editor</h2><fieldset disabled={!ready} className="demo-fields">
        <label>Display name<input maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
        <label>Biography<textarea rows={3} maxLength={1000} value={bio} onChange={e=>setBio(e.target.value)}/></label>
        <label className="demo-check"><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)}/>Publish sample profile</label>
        <button type="button" onClick={()=>apply({kind:"profile",name,biography:bio,published},"Sample profile saved.")}>Save sample profile</button>
      </fieldset><div className="demo-inset"><h3>Public projection</h3><p data-testid="public-name">{projection?.displayName??"Profile not published"}</p>{projection&&<><p>{projection.biography}</p><p data-testid="public-price">{projection.startingPrice?"Starting at $"+(projection.startingPrice.minor/100).toFixed(2):"Price hidden"}</p></>}</div>
      <label className="demo-check"><input type="checkbox" disabled={!ready} checked={a.publicPricing} onChange={e=>apply({kind:"pricing",visible:e.target.checked},"Sample pricing visibility updated.")}/>Show sample starting price</label></Surface>
      <Surface><h2>Portfolio management</h2><LeafSample/><p>Abstract sample artwork. No uploads or real tattoo images.</p><label className="demo-check"><input type="checkbox" disabled={!ready} checked={state.portfolio.published} onChange={e=>apply({kind:"portfolio",published:e.target.checked},"Sample portfolio visibility updated.")}/>Publish sample artwork</label><p data-testid="portfolio-status">{artwork?"Artwork published in demo":state.portfolio.published?"Artwork hidden because profile is not public":"Artwork is a draft"}</p></Surface>
      <Surface><h2>Availability</h2><p>Sample block: January 2, 2030 · 10 AM–noon Pacific</p><p data-testid="availability-status">{state.block.kind==="available"?"Available":"Unavailable"}</p><button type="button" disabled={!ready} onClick={()=>apply({kind:"availability",available:state.block.kind!=="available"},"Sample availability updated.")}>{state.block.kind==="available"?"Block sample time":"Unblock sample time"}</button><p>No actual reservations are moved or created.</p></Surface>
      <Surface><h2>Booking preferences</h2><label>Booking mode<select disabled={!ready} value={a.bookingMode} onChange={e=>apply({kind:"mode",mode:e.target.value as BookingMode},"Sample booking mode updated.")}><option value="both">Both methods</option><option value="instant">Instant booking</option><option value="approval">Artist approval</option></select></label><p>One sample approval request is shown for context. Review transitions are deferred.</p><div className="demo-inset">Request status: {state.request.status}</div></Surface>
      <Surface><h2>Deposit settings</h2><p>Artist-level sample preference only. Percentage calculation and waiver policies remain open.</p><fieldset disabled={!ready} className="demo-fields"><label>Deposit type<select value={kind} onChange={e=>{setKind(e.target.value as "amount"|"percentage");setValue(e.target.value==="amount"?"50":"15");}}><option value="amount">Fixed amount (USD)</option><option value="percentage">Percentage</option></select></label><label>Deposit value<input inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)}/></label><button type="button" onClick={saveDeposit}>Save sample deposit</button></fieldset><p data-testid="deposit-status">{a.deposit?.kind==="percentage"?a.deposit.basisPoints/100+"%":a.deposit?.kind==="amount"?"$"+(a.deposit.amount.minor/100).toFixed(2):"Not configured"}</p></Surface>
    </div>
    <button type="button" className="demo-reset" disabled={!ready} onClick={reset}>Reset artist preview</button>
  </>;
}
