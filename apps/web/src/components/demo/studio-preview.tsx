"use client";
import {useEffect,useState} from "react";
import {initialStudio,inviteSample,deactivateSample,sampleMetrics} from "../../demo/model.ts";
import type {AccountStatus} from "../../domain/contracts.ts";
import {Surface} from "../ui/surface";
import {DemoNotice,DemoStatus,Metric} from "./demo-shell";

export function StudioPreview() {
  const [artists,setArtists]=useState(initialStudio);
  const [filter,setFilter]=useState<"all"|AccountStatus>("all");
  const [message,setMessage]=useState("Ready for synthetic account administration.");
  const [ready,setReady]=useState(false);
  useEffect(()=>setReady(true),[]);
  const [pending,setPending]=useState<string|null>(null);
  const visible=artists.filter(a=>filter==="all"||a.status===filter);
  function focusStatus(){document.querySelector<HTMLElement>(".demo-status")?.focus();}
  function invite(){const next=inviteSample(artists);setArtists(next);if(next!==artists)setFilter("all");focusStatus();setMessage(next===artists?"Sample invitation already exists.":"Sample invitation added. No email sent.");}
  function deactivate(id:string){const next=deactivateSample(artists,id);setArtists(next);setPending(null);focusStatus();setMessage(next===artists?"Sample action rejected.":"Sample account deactivated. Schedules and appointments unchanged.");}
  function reset(){setArtists(initialStudio());setFilter("all");setPending(null);setMessage("Management preview reset.");}
  return <>
    <DemoNotice>Management perspective: fictional account administration and aggregate reports. No real customer records, scheduling overrides, financial transactions or invitation emails.</DemoNotice>
    <div className="demo-metrics"><Metric label="Active sample artists" value={artists.filter(a=>a.status==="active").length}/><Metric label="Sample inquiries" value={sampleMetrics.inquiries}/><Metric label="Sample appointments" value={sampleMetrics.confirmed}/></div>
    <DemoStatus>{message}</DemoStatus>
    <div className="demo-grid">
      <Surface><h2>Artist accounts</h2><p>Resident and guest artists share the same account type.</p><label>Account filter<select disabled={!ready} value={filter} onChange={e=>{setFilter(e.target.value as "all"|AccountStatus);setPending(null);}}><option value="all">All accounts</option><option value="active">Active</option><option value="invited">Invited</option><option value="deactivated">Deactivated</option></select></label>
        <button type="button" disabled={!ready||artists.some(a=>a.id==="demo-invitation")} onClick={invite}>Add sample invitation</button>
        <ul className="demo-account-list">{visible.map(a=><li key={a.id}><div><strong>{a.displayName}</strong><p>{a.engagement} · <span data-testid={"status-"+a.id}>{a.status}</span></p></div>{a.status!=="deactivated"&&(pending===a.id?<div className="demo-confirm"><p>Deactivate this sample account only?</p><button type="button" onClick={()=>deactivate(a.id)}>Confirm sample deactivation</button><button type="button" onClick={()=>{setPending(null);focusStatus();}}>Cancel</button></div>:<button type="button" disabled={!ready} onClick={()=>setPending(a.id)}>Deactivate {a.displayName}</button>)}</li>)}</ul>
        {!visible.length&&<p>No sample accounts match.</p>}
      </Surface>
      <Surface><h2>Appointment overview</h2><p>Illustrative aggregate only; detailed access rules are pending.</p><div className="demo-inset"><p>Inquiries: {sampleMetrics.inquiries}</p><p>Confirmed: {sampleMetrics.confirmed}</p><p>Cancellations: {sampleMetrics.cancellations}</p></div><p>Management cannot override artist availability. Deactivation does not change any sample appointments.</p></Surface>
      <Surface><h2>Financial overview</h2><Metric label="Illustrative receipts (not actual revenue)" value={"$"+(sampleMetrics.sampleReceivedMinor/100).toFixed(2)}/><p>Private reporting, refunds and waivers require approved policies and server enforcement. No financial action is available.</p></Surface>
      <Surface><h2>Studio settings</h2><p>Studio-wide policy defaults, customizable communications and optional resource constraints are planned. No actual policy values are set here.</p><div className="demo-inset">Configuration pending owner decisions.</div></Surface>
    </div>
    <button type="button" className="demo-reset" disabled={!ready} onClick={reset}>Reset management preview</button>
  </>;
}
