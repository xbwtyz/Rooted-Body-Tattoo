import {test} from "node:test";
import assert from "node:assert/strict";
import {createGroveEnvironment,groveNow as now,sampleGuest} from "../apps/web/src/demo/grove-preview.ts";
import {createTimePreview,sampleWindow} from "../apps/web/src/demo/time-preview.ts";
import {createTendingPreview} from "../apps/web/src/demo/tending-preview.ts";
import {groveDraft} from "../apps/web/src/domain/artist-grove.ts";
const a="demo-artist-a",b="demo-artist-b",slug="sample-artist-1",service="fixed-session";
function fixture(){const e=createGroveEnvironment(),time=createTimePreview(e.grove);return {...e,time,h:createTendingPreview(e.directory,time)};}
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
const own=(h,at=now)=>h.customerView("customer-a",at);
const plus=m=>new Date(Date.parse(now)+m*60000).toISOString();
const session={start:"2030-01-07T22:00:00.000Z",end:"2030-01-07T23:00:00.000Z"};
const price={currency:"USD",minor:16000};
const answers=[{fieldId:"concept",value:"Fictional fern"},{fieldId:"placement",value:"Sample arm"},{fieldId:"size",value:"Sample 5 cm"}];
function handoff(h,customer="customer-a"){
 const cv=h.customerView(customer,now),r=h.submitVisitorRequest(customer,cv.revision,{artistSlug:slug,offeringSlug:service,durationMinutes:60,version:h.visitorVersion(slug,now),preferred:null,intakeRevision:h.visitorIntakeView(slug,now).revision,answers,mockReference:false},now);ok(r);
 const v=h.artistView("resident",a,now),request=v.requests.find(q=>q.id===r.requestId);
 ok(h.requestAction("resident",v.revision,request.id,request.revision,"quote",{id:"quote-"+r.requestId,session,durationMinutes:60,price},now));
 const fresh=h.customerView(customer,now),offer=fresh.requests.find(q=>q.id===r.requestId);
 ok(h.accept(customer,fresh.revision,offer.id,offer.revision,{offerId:offer.offer.id,price,session},now));
 const accepted=h.customerView(customer,now),q=accepted.requests.find(q=>q.id===r.requestId);
 const c=h.prepareCheckoutHandoff(customer,accepted.revision,q.id,q.revision,now);ok(c);return c.handoff;
}
function visible(f,id=a,ref="resident"){
 const r=f.grove.read(ref,id,now);ok(f.grove.commit(ref,id,r.revision,{...groveDraft(r),publicPricing:true},now));
}
function instantPayload(h,artistSlug=slug,at=now){
 const slots=h.visitorAvailability(artistSlug,service,"instant",60,at,sampleWindow);ok(slots);assert.ok(slots.slots.some(s=>s.start===session.start));
 return {artistSlug,offeringSlug:service,durationMinutes:60,version:slots.version,session,acceptedPrice:slots.price,intakeRevision:h.visitorIntakeView(artistSlug,at).revision,answers,mockReference:false};
}
test("VP-07 approval checkout uses current quote and deposit, exclusive thirty minute hold, CAS and history",()=>{
 const f=fixture(),{h}=f,c=handoff(h),old=own(h).appointments;
 assert.equal(h.acquireApproval("customer-b",c,now).reason,"DENIED");
 const r=h.acquireApproval("customer-a",c,now);ok(r);
 assert.equal(r.appointment.status,"awaiting_deposit");assert.equal(r.appointment.holdExpiresAt,plus(30));
 assert.deepEqual(own(h).appointments[0],old[0]);assert.equal(own(h).appointments.length,2);
 assert.ok(!h.visitorAvailability(slug,service,"approval",60,now,sampleWindow).slots.some(s=>s.start===session.start));
 assert.equal(h.acquireApproval("customer-a",c,now).ok,false);
 assert.ok(f.time.read("resident",a,now).appointments.some(a=>a.id===r.appointment.id));
});
test("VP-07 competing accepted offers cannot both reserve the same time; expiry releases without deleting history",()=>{
 const {h}=fixture(),first=handoff(h),second=handoff(h,"customer-b");
 const fresh=own(h),q=fresh.requests.find(q=>q.id===first.requestId),c=h.prepareCheckoutHandoff("customer-a",fresh.revision,q.id,q.revision,now);ok(c);
 const r=h.acquireApproval("customer-a",c.handoff,now);ok(r);
 assert.equal(h.acquireApproval("customer-b",second,now).ok,false);
 const other=h.customerView("customer-b",now),request=other.requests.find(q=>q.id===second.requestId);
 assert.equal(h.prepareCheckoutHandoff("customer-b",other.revision,request.id,request.revision,now).ok,false);
 assert.equal(own(h,plus(29)).appointments.find(a=>a.id===r.appointment.id).status,"awaiting_deposit");
 ok(h.expireCheckoutHolds(own(h).revision,plus(30)));
 assert.equal(own(h,plus(30)).appointments.find(a=>a.id===r.appointment.id).status,"expired");
 assert.ok(h.visitorAvailability(slug,service,"approval",60,plus(30),sampleWindow).slots.some(s=>s.start===session.start));
});
test("VP-07 instant acquisition uses live publication, exact accepted price and resource capacity",()=>{
 const f=fixture(),{h}=f;visible(f);visible(f,b,"visiting");
 const p=instantPayload(h),rev=own(h).revision;
 assert.equal(h.acquireInstant("customer-a",rev,{...p,acceptedPrice:{currency:"USD",minor:1}},now).reason,"TERMS_MISMATCH");
 ok(h.setNeed("resident",rev,a,a+"-fixed","shared-chair",2,now));
 assert.equal(h.acquireInstant("customer-a",own(h).revision,p,now).reason,"STALE_WORKSPACE");
 const r=h.acquireInstant("customer-a",own(h).revision,instantPayload(h),now);ok(r);
 const other=h.visitorAvailability("sample-artist-2",service,"instant",60,now,sampleWindow);ok(other);
 assert.ok(!other.slots.some(s=>s.start===session.start));
 assert.equal(h.setCapacity("management",own(h).revision,"shared-chair",1,now).ok,false);
});
test("VP-07 synthetic verified event credits exact deposit and preserves balance and slot",()=>{
 const {h}=fixture(),c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);
 assert.equal(h.simulateDeposit("customer-b",own(h).revision,r.appointment.id,now).reason,"DENIED");
 const p=h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now);ok(p);
 assert.equal(p.appointment.status,"confirmed");assert.equal(p.appointment.creditedDeposit.minor,5000);assert.equal(p.appointment.balance.due.minor,11000);
 assert.equal(h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now).ok,false);
 ok(h.expireCheckoutHolds(own(h).revision,plus(30)));
 assert.equal(own(h,plus(30)).appointments.find(a=>a.id===r.appointment.id).status,"confirmed");
});
test("VP-08 accountless instant checkout, uniform recovery, single-use redemption and step-up gate",()=>{
 const f=fixture(),{h}=f;visible(f);const p=instantPayload(h);
 const r=h.acquireInstant("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),p,now);ok(r);
 const id=r.appointment.id;assert.equal(h.customerView("guest-checkout",now),null);assert.equal(h.guestAppointment("guest-checkout",id,now),null);
 const ack=h.requestGuestRecovery({bookingId:id,email:sampleGuest.email},now);
 assert.deepEqual(h.requestGuestRecovery({bookingId:"missing",email:sampleGuest.email},now),ack);
 assert.equal(h.redeemGuestMailbox("customer-a",id,now).ok,false);
 ok(h.redeemGuestMailbox("guest-checkout",id,now));
 assert.equal(h.redeemGuestMailbox("guest-checkout",id,now).ok,false);
 assert.equal(h.guestAppointment("guest-checkout",id,now).id,id);
 assert.equal(h.guestAppointment("guest-checkout","demo-artist-a-appointment",now),null);
 assert.equal(h.guestAction("guest-checkout",id,"cancel",now),"step-up-required");
 assert.equal(h.guestAction("guest-checkout",id,"checkout",now),"step-up-required");
 assert.equal(h.guestAppointment("guest-checkout",id,plus(1440)),null);
});
test("VP-08 optional verified account linking preserves the same guest appointment without granting foreign history",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),instantPayload(h),now);ok(r);
 assert.equal(h.linkGuestAccount("customer-a",own(h).revision,now).ok,false);
 ok(h.linkGuestAccount("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),now));
 const linked=h.customerView("guest-linked",now);assert.equal(linked.appointments.length,1);assert.equal(linked.appointments[0].id,r.appointment.id);
 assert.equal(h.customerView("customer-a",now).appointments.length,1);
 assert.equal(h.linkGuestAccount("guest-checkout",linked.revision,now).ok,false);
});
test("VP-09 own change review intents and explicit price acceptance do not cancel, move or refund",()=>{
 const {h}=fixture(),r=own(h).appointments[0],before=own(h).appointments;
 assert.equal(h.appointmentChange("customer-b",own(h).revision,r.id,"cancel",now).reason,"DENIED");
 ok(h.appointmentChange("customer-a",own(h).revision,r.id,"cancel",now));
 ok(h.appointmentChange("customer-a",own(h).revision,r.id,"reschedule",now));
 assert.equal(h.appointmentChange("customer-a",own(h).revision,r.id,"cancel",now).reason,"DUPLICATE_INTENT");
 assert.deepEqual(own(h).appointments,before);assert.equal(h.ownChanges("customer-a",now).length,2);assert.equal(h.ownChanges("customer-b",now).length,0);
 assert.equal(h.artistChanges("resident",a,now).length,2);assert.equal(h.artistChanges("visiting",b,now).length,0);
 ok(h.priceAction("resident",own(h).revision,r.id,"propose",{id:"new-price",price:{currency:"USD",minor:18000}},now));
 ok(h.priceAction("customer-a",own(h).revision,r.id,"accept",{id:"new-price",price:{currency:"USD",minor:18000}},now));
 assert.equal(own(h).appointments[0].finalPrice.minor,18000);assert.deepEqual(own(h).appointments[0].session,r.session);
});
