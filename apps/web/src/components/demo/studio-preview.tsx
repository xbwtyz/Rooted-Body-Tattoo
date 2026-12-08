"use client";
import {useEffect,useState} from "react";
import {createManagementPreview} from "../../demo/management-preview.ts";
import type {AccountStatus,Money} from "../../domain/contracts.ts";
import {Surface} from "../ui/surface";
import {DemoNotice,DemoStatus,Metric} from "./demo-shell";
const amount=(v:Money|null)=>v===null?"Unavailable":"$"+(v.minor/100).toFixed(2);
const conversion=(v:{numerator:number;denominator:number;fraction:number|null})=>v.fraction===null?"Unavailable (0 attempts)":(v.fraction*100).toFixed(1)+"% ("+v.numerator+"/"+v.denominator+")";
function initial(){const environment=createManagementPreview();return {environment,view:environment.snapshot()};}
export function StudioPreview(){
 const [state,setState]=useState(initial);
 const [filter,setFilter]=useState<"all"|AccountStatus>("all");
 const [message,setMessage]=useState("Ready for synthetic account administration.");
 const [ready,setReady]=useState(false);
 useEffect(()=>setReady(true),[]);
 const [pending,setPending]=useState<string|null>(null);
 const artists=state.view.artists,report=state.view.report;
 const visible=artists.filter(a=>filter==="all"||a.status===filter);
 function focusStatus(){document.querySelector<HTMLElement>(".demo-status")?.focus();}
 function refresh(){setState({...state,view:state.environment.snapshot()});}
 function invite(){const ok=state.environment.invite();refresh();if(ok)setFilter("all");focusStatus();setMessage(ok?"Sample invitation added. No email sent.":"Sample invitation already exists or was rejected.");}
 function deactivate(id:string){const ok=state.environment.deactivate(id);refresh();setPending(null);focusStatus();setMessage(ok?"Sample account deactivated. Schedules and appointments unchanged.":"Sample action rejected.");}
 function reset(){setState(initial());setFilter("all");setPending(null);setMessage("Management preview reset.");}
 return <>
  <DemoNotice>Management perspective: fictional account administration and authoritative synthetic aggregate reports. No real customer records, scheduling overrides, financial transactions or invitation emails. This scenario is separate from the artist preview.</DemoNotice>
  <div className="demo-metrics" data-testid="management-summary">
   <Metric label="Active sample artists" value={report?.dashboard.artists.active??"Unavailable"}/>
   <Metric label="Sample inquiries" value={report?.analytics.inquiries??"Unavailable"}/>
   <Metric label="Sample appointments" value={report?.dashboard.appointments.confirmed??"Unavailable"}/>
  </div>
  <DemoStatus>{message}</DemoStatus>
  <div className="demo-grid">
   <Surface><h2>Artist accounts</h2><p>Resident and guest artists share the same account type.</p><label>Account filter<select disabled={!ready} value={filter} onChange={e=>{setFilter(e.target.value as "all"|AccountStatus);setPending(null);}}><option value="all">All accounts</option><option value="active">Active</option><option value="invited">Invited</option><option value="deactivated">Deactivated</option></select></label>
    <button type="button" disabled={!ready||artists.some(a=>a.id==="demo-invitation")} onClick={invite}>Add sample invitation</button>
    <ul className="demo-account-list">{visible.map(a=><li key={a.id}><div><strong>{a.displayName}</strong><p>{a.engagement} · <span data-testid={"status-"+a.id}>{a.status}</span></p></div>{a.status!=="deactivated"&&(pending===a.id?<div className="demo-confirm"><p>Deactivate this sample account only?</p><button type="button" onClick={()=>deactivate(a.id)}>Confirm sample deactivation</button><button type="button" onClick={()=>{setPending(null);focusStatus();}}>Cancel</button></div>:<button type="button" disabled={!ready} onClick={()=>setPending(a.id)}>Deactivate {a.displayName}</button>)}</li>)}</ul>
    {!visible.length&&<p>No sample accounts match.</p>}
   </Surface>
   {report?<><Surface><h2>Appointment overview</h2><div data-testid="management-operations" className="demo-inset">
    <dl><dt>Open request records</dt><dd>{report.dashboard.requests.total}</dd><dt>Confirmed appointments</dt><dd>{report.dashboard.appointments.confirmed}</dd><dt>Awaiting deposits</dt><dd>{report.dashboard.appointments.awaitingDeposit}</dd><dt>Expired reservations</dt><dd>{report.dashboard.appointments.expired}</dd><dt>Outstanding offboarding cases</dt><dd data-testid="management-offboarding">{report.dashboard.offboarding.outstanding}</dd></dl>
    </div><p>Management cannot override artist availability. Deactivation preserves appointments.</p></Surface>
    <Surface><h2>Financial overview</h2><div data-testid="management-finance"><dl>
     <dt>Agreed confirmed appointment value</dt><dd>{amount(report.finance.agreedAppointmentValue)}</dd><dt>Credited deposits</dt><dd>{amount(report.finance.creditedDeposits)}</dd><dt>Remaining balances</dt><dd>{amount(report.finance.remainingBalances)}</dd><dt>Overpayments</dt><dd>{amount(report.finance.overpayments)}</dd><dt>Unresolved collections</dt><dd>{amount(report.finance.unresolvedCollections.amount)}</dd><dt>Reconciliation cases</dt><dd>{report.finance.reconciliationCases}</dd>
     <dt>Actual revenue</dt><dd>Unavailable</dd><dt>Settlement</dt><dd>Policy pending</dd></dl></div><p>Not actual revenue. No financial action is available.</p></Surface>
    <Surface><h2>Lifecycle analytics</h2><div data-testid="management-analytics"><dl><dt>Consultation conversion</dt><dd>{conversion(report.analytics.consultationConversion)}</dd><dt>Direct booking conversion</dt><dd>{conversion(report.analytics.directBookingConversion)}</dd><dt>Cancellations</dt><dd>Unavailable — lifecycle not implemented</dd><dt>Completed appointments</dt><dd>Unavailable — lifecycle not implemented</dd><dt>Cancellation review intents</dt><dd>{report.reviewIntents.cancellation}</dd><dt>Rescheduling review intents</dt><dd>{report.reviewIntents.rescheduling}</dd></dl></div><p>Cumulative fictional records, not period analytics. Review intents are not completed changes.</p></Surface>
    <Surface><h2>Private operational cases</h2><p>Case-specific support and financial review contracts require separate live grants. This aggregate-only preview does not expose customer records or a searchable directory.</p></Surface></>:<Surface><h2>Reporting unavailable</h2><p>No authorized aggregate report is available.</p></Surface>}
   <Surface><h2>Studio settings</h2><p>Studio-wide policy defaults, customizable communications and optional resource constraints have separate authorization boundaries. No actual policy values are set here.</p><div className="demo-inset">Configuration pending owner decisions.</div></Surface>
  </div>
  <button type="button" className="demo-reset" disabled={!ready} onClick={reset}>Reset management preview</button>
 </>;
}
