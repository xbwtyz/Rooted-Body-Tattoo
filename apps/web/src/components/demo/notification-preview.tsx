"use client";
import {useState} from "react";
import type {TendingHands} from "../../domain/tending-hands.ts";
import {Surface} from "../ui/surface";
export function NotificationPreview({store,reference,now,onCommit}:{store:TendingHands;reference:string;now:string;onCommit:()=>void}){
 const [message,setMessage]=useState("No actual messages are sent.");
 const settings=store.notificationSettings(reference,now),consent=store.communicationConsent(reference,now),customer=store.customerView(reference,now);
 const notices=store.notificationView(reference,now);
 if(!settings&&!consent)return null;
 function apply(r:{ok:boolean;reason?:string}){setMessage(r.ok?"Sample communication settings saved. No actual messages sent.":"Operation rejected: "+r.reason);if(r.ok)onCommit();}
 return <section aria-labelledby="notification-heading"><h2 id="notification-heading">Sample communications</h2>
 <p>Fictional notification records only. No real email, SMS, marketing or live delivery.</p>
 <div className="demo-grid">
 {settings&&<Surface><h3>{settings.artistId===null?"Studio communication defaults":"Own artist communication settings"}</h3>
 <label>Sample courtesy message<select value={settings.courtesy} onChange={e=>apply(store.setNotificationCourtesy(reference,settings.revision,settings.artistId,e.target.value,now))}>
 <option value="none">No extra message</option><option value="welcome">Thank you for visiting our studio.</option><option value="thanks">Thank you for your interest.</option></select></label>
 <label className="demo-check"><input type="checkbox" checked={settings.optional.preparation} onChange={e=>apply(store.setOptionalCommunications(reference,settings.revision,settings.artistId,{...settings.optional,preparation:e.target.checked},now))}/>Plan sample preparation instructions</label>
 <label className="demo-check"><input type="checkbox" checked={settings.optional.aftercare} onChange={e=>apply(store.setOptionalCommunications(reference,settings.revision,settings.artistId,{...settings.optional,aftercare:e.target.checked},now))}/>Plan sample aftercare instructions</label>
 <p>Required confirmations and reminders cannot be switched off. Preparation and aftercare delivery policies remain pending.</p></Surface>}
 {consent&&customer&&<Surface><h3>My sample communication preferences</h3>
 <p>Required transactional notices are independent of optional choices.</p>
 <label className="demo-check"><input type="checkbox" checked={consent.choices.marketingEmail} onChange={e=>apply(store.setCommunicationConsent(reference,customer.revision,{...consent.choices,marketingEmail:e.target.checked},now))}/>Sample marketing email preference</label>
 <label className="demo-check"><input type="checkbox" checked={consent.choices.sms} onChange={e=>apply(store.setCommunicationConsent(reference,customer.revision,{...consent.choices,sms:e.target.checked},now))}/>Sample future SMS preference</label>
 <p data-testid="notification-consent">Marketing: {consent.marketingEmail} · SMS: {consent.sms}</p>
 <p>No marketing or SMS delivery is enabled by these choices.</p></Surface>}
 {(consent||settings?.artistId)&&<Surface><h3>My sample notifications</h3><div data-testid="notification-inbox">
 {notices.length===0?<p>No sample notifications.</p>:<p>{notices.length} sample notifications</p>}
 {notices.map((n,i)=><article className="demo-inset" key={n.kind+"-"+n.bookingId+"-"+i} data-testid={"notification-"+n.kind}>
 <h4>{n.rendered.subject}</h4><p>State: {n.state}</p><p>Recorded: {n.at}</p>{n.dueAt&&<p>Reminder due: {n.dueAt}</p>}{n.suppression&&<p>Suppression: {n.suppression}</p>}
 {n.rendered.body.split("\n").slice(1).map((line,j)=><p key={j}>{line}</p>)}</article>)}</div></Surface>}
 </div><p data-testid="notification-message" role="status" aria-live="polite" aria-atomic="true">{message}</p></section>;
}
