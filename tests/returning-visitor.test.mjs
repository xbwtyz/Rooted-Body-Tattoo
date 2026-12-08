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

import {performance} from "node:perf_hooks";
import {timeDraft} from "../apps/web/src/domain/time-garden.ts";
test("RV-02 complete instant journey, deposit credit, price acceptance, and review intents preserve accepted interval",()=>{
 const f=fixture(),{h}=f;visible(f);
 const p=instantPayload(h),r=h.acquireInstant("customer-a",own(h).revision,p,now);ok(r);
 const id=r.appointment.id;
 ok(h.simulateDeposit("customer-a",own(h).revision,id,now));
 const before=own(h).appointments.find(x=>x.id===id);
 ok(h.priceAction("resident",own(h).revision,id,"propose",{id:"price-first",price:{currency:"USD",minor:18000}},now));
 ok(h.priceAction("resident",own(h).revision,id,"propose",{id:"price-latest",price:{currency:"USD",minor:19000}},now));
 assert.equal(h.priceAction("customer-a",own(h).revision,id,"accept",{id:"price-first",price:{currency:"USD",minor:18000}},now).ok,false);
 ok(h.priceAction("customer-a",own(h).revision,id,"accept",{id:"price-latest",price:{currency:"USD",minor:19000}},now));
 ok(h.appointmentChange("customer-a",own(h).revision,id,"cancel",now));
 ok(h.appointmentChange("customer-a",own(h).revision,id,"reschedule",now));
 const after=own(h).appointments.find(x=>x.id===id);
 assert.equal(after.finalPrice.minor,19000);assert.equal(after.creditedDeposit.minor,5000);
 assert.equal(after.balance.due.minor,14000);assert.equal(after.status,"confirmed");
 assert.deepEqual(after.session,before.session);
});
test("RV-03 accepted consultation is nonoccupying until acquisition and retains exact quote after confirmation",()=>{
 const {h}=fixture(),before=h.visitorAvailability(slug,service,"approval",60,now,sampleWindow).slots,c=handoff(h);
 assert.deepEqual(h.visitorAvailability(slug,service,"approval",60,now,sampleWindow).slots,before);
 assert.equal(h.acquireApproval("customer-a",{...c,acceptedPrice:{currency:"USD",minor:1}},now).ok,false);
 const r=h.acquireApproval("customer-a",c,now);ok(r);ok(h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now));
 const appointment=own(h).appointments.find(x=>x.id===r.appointment.id);
 assert.equal(appointment.finalPrice.minor,16000);assert.equal(appointment.balance.due.minor,11000);
 assert.ok(!h.artistView("resident",a,now).requests.some(q=>q.id===r.appointment.id));
});
test("RV-04 released hold permits independent new checkout while other artist hold remains occupied",()=>{
 const f=fixture(),{h}=f;visible(f);visible(f,b,"visiting");
 const first=h.acquireInstant("customer-a",own(h).revision,instantPayload(h),now);ok(first);
 const later=plus(10),second=h.acquireInstant("customer-b",h.customerView("customer-b",later).revision,instantPayload(h,"sample-artist-2",later),later);ok(second);
 const at=plus(30);
 ok(h.expireCheckoutHolds(own(h,later).revision,at));
 assert.equal(own(h,at).appointments.find(x=>x.id===first.appointment.id).status,"expired");
 assert.equal(h.customerView("customer-b",at).appointments.find(x=>x.id===second.appointment.id).status,"awaiting_deposit");
 const replacement=h.acquireInstant("customer-a",own(h,at).revision,instantPayload(h,slug,at),at);ok(replacement);
 assert.notEqual(replacement.appointment.id,first.appointment.id);
 assert.equal(h.simulateDeposit("customer-a",own(h,at).revision,first.appointment.id,at).ok,false);
});
test("RV-05 wrong-email future recovery cannot initialize or poison private recovery clock; replay and scope remain gated",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),instantPayload(h),now);ok(r);
 const id=r.appointment.id;
 const wrong=h.requestGuestRecovery({bookingId:id,email:"wrong@example.invalid"},plus(20));
 assert.deepEqual(wrong,h.requestGuestRecovery({bookingId:"missing",email:sampleGuest.email},now));
 assert.deepEqual(wrong,h.requestGuestRecovery({bookingId:id,email:sampleGuest.email},now));
 assert.equal(h.redeemGuestMailbox("customer-a",id,now).ok,false);
 ok(h.redeemGuestMailbox("guest-checkout",id,now));
 assert.equal(h.redeemGuestMailbox("guest-checkout",id,now).ok,false);
 assert.equal(h.guestAction("guest-checkout",id,"accept-price",now),"step-up-required");
 assert.equal(h.guestAction("guest-checkout",id,"balance",now),"step-up-required");
 assert.equal(h.guestAppointment("anonymous",id,now),null);
 assert.equal(h.guestAppointment("guest-checkout",id,plus(1440)),null);
});
test("RV-06 checkout output and public/customer projections omit private intake, proof and payment metadata",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),{...instantPayload(h),mockReference:true},now);ok(r);
 const id=r.appointment.id;
 const serialized=JSON.stringify([r,h.visitorDirectory(now),h.customerView("customer-a",now)]);
 for(const secret of ["Fictional fern","references/","guest@example.invalid","demo-guest-account","resourceNeeds","intentId","chargeId","storageKey"])assert.ok(!serialized.includes(secret),secret);
 h.requestGuestRecovery({bookingId:id,email:sampleGuest.email},now);ok(h.redeemGuestMailbox("guest-checkout",id,now));
 const projection=h.guestAppointment("guest-checkout",id,now);
 assert.ok(projection);assert.ok(!JSON.stringify(projection).includes("storageKey"));
 assert.equal(h.customerView("guest-checkout",now),null);
 assert.equal(h.customerView("guest-linked",now),null);
});
test("RV-07 offboarding counts consumed request once, excludes logical expiry and preserves accepted history",()=>{
 const {h}=fixture(),c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);
 const id=r.appointment.id,prior=own(h).appointments;
 ok(h.deactivate("management",own(h).revision,a,now));
 const flags=h.managementView("management",now).resolutionFlags;
 assert.equal(flags.filter(x=>x.id===id).length,1);
 assert.equal(flags.find(x=>x.id===id).status,"awaiting_deposit");
 assert.equal(h.managementView("management",plus(30)).resolutionFlags.some(x=>x.id===id),false);
 assert.deepEqual(own(h).appointments,prior);
 assert.equal(h.visitorLink(slug,service,now).kind,"not-found");
});
test("RV-07 imported busy periods flag confirmed conflicts without moving the appointment; management cannot edit schedule",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("customer-a",own(h).revision,instantPayload(h),now);ok(r);
 ok(h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now));
 const prior=own(h).appointments.find(x=>x.id===r.appointment.id);
 const t=f.time.read("resident",a,now),d=timeDraft(t);d.busy=[{id:"new-busy",range:session}];
 assert.equal(f.time.commit("management",a,t.revision,t.profileRevision,d,now).ok,false);
 ok(f.time.commit("resident",a,t.revision,t.profileRevision,d,now));
 assert.ok(f.time.read("resident",a,now).conflicts.includes(r.appointment.id));
 assert.deepEqual(own(h).appointments.find(x=>x.id===r.appointment.id),prior);
});
test("RV-06 hidden price, revoked publication, malformed checkout and stale selection fail closed",()=>{
 const f=fixture(),{h}=f;
 const hidden=h.visitorAvailability(slug,service,"instant",60,now,sampleWindow);ok(hidden);assert.equal(hidden.price,null);
 const p={artistSlug:slug,offeringSlug:service,durationMinutes:60,version:hidden.version,session,acceptedPrice:{currency:"USD",minor:15000},intakeRevision:h.visitorIntakeView(slug,now).revision,answers,mockReference:false};
 assert.equal(h.acquireInstant("customer-a",own(h).revision,p,now).reason,"PRICE_NOT_PUBLIC");
 visible(f);const visiblePayload=instantPayload(h);
 assert.equal(h.acquireInstant("customer-a",own(h).revision,{...visiblePayload,answers:()=>{}},now).reason,"INVALID_RESERVATION");
 const row=f.grove.read("resident",a,now);ok(f.grove.commit("resident",a,row.revision,{...groveDraft(row),published:false},now));
 assert.equal(h.acquireInstant("customer-a",own(h).revision,visiblePayload,now).ok,false);
 assert.equal(own(h).appointments.length,1);
});
test("RV-08 measured integrated engine operations, three independent synthetic samples",()=>{
 const samples={};
 function measure(key,fn){const start=performance.now(),r=fn();const ms=performance.now()-start;assert.ok(Number.isFinite(ms)&&ms>=0);(samples[key]??=[]).push(ms);return r;}
 for(let i=0;i<3;i++){
  const f=fixture(),{h}=f;visible(f);
  assert.equal(measure("directory",()=>h.visitorDirectory(now)).length,2);
  const slots=measure("availability",()=>h.visitorAvailability(slug,service,"approval",60,now,sampleWindow));ok(slots);
  const req=measure("consultationSubmit",()=>h.submitVisitorRequest("customer-a",own(h).revision,{artistSlug:slug,offeringSlug:service,durationMinutes:60,version:slots.version,preferred:null,intakeRevision:h.visitorIntakeView(slug,now).revision,answers,mockReference:false},now));ok(req);
  const v=h.artistView("resident",a,now),q=v.requests.find(x=>x.id===req.requestId);
  ok(measure("quote",()=>h.requestAction("resident",v.revision,q.id,q.revision,"quote",{id:"measure-quote",session,durationMinutes:60,price},now)));
  const cv=own(h),offer=cv.requests.find(x=>x.id===q.id);
  ok(measure("accept",()=>h.accept("customer-a",cv.revision,q.id,offer.revision,{offerId:offer.offer.id,price,session},now)));
  const current=own(h),accepted=current.requests.find(x=>x.id===q.id);
  const c=measure("handoff",()=>h.prepareCheckoutHandoff("customer-a",current.revision,q.id,accepted.revision,now));ok(c);
  const r=measure("checkout",()=>h.acquireApproval("customer-a",c.handoff,now));ok(r);
  ok(measure("deposit",()=>h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now)));
  assert.ok(measure("appointments",()=>own(h)).appointments.some(x=>x.id===r.appointment.id));
  ok(measure("changeIntent",()=>h.appointmentChange("customer-a",own(h).revision,r.appointment.id,"reschedule",now)));
  const g=fixture();visible(g);const guest= g.h.acquireInstant("guest-checkout",g.h.visitorWorkspaceRevision("guest-checkout",now),instantPayload(g.h),now);ok(guest);
  measure("recovery",()=>g.h.requestGuestRecovery({bookingId:guest.appointment.id,email:sampleGuest.email},now));
  ok(measure("redeem",()=>g.h.redeemGuestMailbox("guest-checkout",guest.appointment.id,now)));
  assert.ok(measure("guestRead",()=>g.h.guestAppointment("guest-checkout",guest.appointment.id,now)));
 }
 const result=Object.fromEntries(Object.entries(samples).map(([key,values])=>{const sorted=values.sort((a,b)=>a-b);return [key,{samples:sorted.length,minMs:sorted[0],medianMs:sorted[1],maxMs:sorted[2]}];}));
 console.log("RETURNING_ENGINE "+JSON.stringify(result));
});

test("GV-02–05 integrated approval payment failure, retry, isolation and receipt",()=>{
 const {h}=fixture(),c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);
 const id=r.appointment.id,revision=own(h).revision,expires=r.appointment.holdExpiresAt;
 assert.equal(h.paymentView("customer-b",id,now),null);
 assert.equal(h.paymentView("resident",id,now),null);
 assert.equal(h.paymentView("guest-checkout",id,now),null);
 assert.equal(h.simulateDepositFailure("customer-b",revision,id,now).ok,false);
 ok(h.simulateDepositFailure("customer-a",revision,id,now));
 assert.equal(h.paymentView("customer-a",id,now).state,"retry-required");
 assert.equal(h.simulateDeposit("customer-a",own(h).revision,id,now).ok,false);
 ok(h.retrySampleDeposit("customer-a",own(h).revision,id,plus(1)));
 assert.equal(h.retrySampleDeposit("customer-a",own(h,plus(1)).revision,id,plus(1)).ok,false);
 assert.equal(h.paymentView("customer-a",id,plus(1)).attempt,2);
 assert.equal(own(h,plus(1)).appointments.find(x=>x.id===id).holdExpiresAt,expires);
 ok(h.simulateDeposit("customer-a",own(h,plus(1)).revision,id,plus(1)));
 const p=h.paymentView("customer-a",id,plus(1));assert.equal(p.state,"paid");assert.equal(p.receipt.amount.minor,5000);
 assert.equal(h.simulateDeposit("customer-a",own(h,plus(1)).revision,id,plus(1)).ok,false);
 assert.ok(!JSON.stringify(p).includes("fixture-charge")&&!JSON.stringify(p).includes("fixture-event"));
});
test("GV-04 expired instant checkout revalidation is advisory and preserves history",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("customer-a",own(h).revision,instantPayload(h),now);ok(r);const id=r.appointment.id;
 ok(h.simulateDepositFailure("customer-a",own(h).revision,id,now));
 ok(h.expireCheckoutHolds(own(h).revision,plus(30)));
 const before=own(h,plus(30));
 assert.equal(h.retrySampleDeposit("customer-a",before.revision,id,plus(30)).ok,false);
 assert.equal(h.sampleRestartEligibility("customer-b",id,plus(30)),null);
 assert.equal(h.sampleRestartEligibility("customer-a",id,plus(30)).kind,"identity-policy-pending");
 assert.deepEqual(own(h,plus(30)),before);
});
test("GV-06 fresh integrated timing harvest, three independent synthetic samples",()=>{
 const samples={};
 const measure=(key,fn)=>{const t=performance.now(),r=fn(),ms=performance.now()-t;assert.ok(Number.isFinite(ms)&&ms>=0);(samples[key]??=[]).push(ms);return r;};
 for(let i=0;i<3;i++){
  const {h}=fixture(),c=handoff(h);
  const r=measure("checkout",()=>h.acquireApproval("customer-a",c,now));ok(r);const id=r.appointment.id;
  ok(measure("failure",()=>h.simulateDepositFailure("customer-a",own(h).revision,id,now)));
  ok(measure("retry",()=>h.retrySampleDeposit("customer-a",own(h).revision,id,now)));
  ok(measure("deposit",()=>h.simulateDeposit("customer-a",own(h).revision,id,now)));
  assert.equal(measure("receipt",()=>h.paymentView("customer-a",id,now)).state,"paid");
  const f=fixture();visible(f);const j=f.h.acquireInstant("customer-a",own(f.h).revision,instantPayload(f.h),now);ok(j);
  ok(f.h.simulateDepositFailure("customer-a",own(f.h).revision,j.appointment.id,now));
  ok(f.h.expireCheckoutHolds(own(f.h).revision,plus(30)));
  assert.equal(measure("restartAdvisory",()=>f.h.sampleRestartEligibility("customer-a",j.appointment.id,plus(30))).kind,"identity-policy-pending");
 }
 console.log("GOLDEN_ENGINE "+JSON.stringify(Object.fromEntries(Object.entries(samples).map(([k,v])=>{v.sort((a,b)=>a-b);return [k,{samples:v.length,minMs:v[0],medianMs:v[1],maxMs:v[2]}];}))));
});

import {requestNotices,confirmationNotices,stageNotices,simulateNoticeDelivery,notificationDefaults,renderNotice} from "../apps/web/src/domain/whispering-vines.ts";
test("MV-01 committed consultation, quote and acceptance route to exact recipient, not a confirmation",()=>{
 const {h}=fixture(),c=handoff(h);
 const customer=h.notificationView("customer-a",now),artist=h.notificationView("resident",now);
 assert.deepEqual(customer.map(n=>n.kind),["request-acknowledgment","quote-issued"]);
 assert.deepEqual(artist.map(n=>n.kind),["artist-new-request","quote-accepted"]);
 assert.deepEqual(h.notificationView("customer-b",now),[]);
 assert.deepEqual(h.notificationView("visiting",now),[]);
 assert.deepEqual(h.notificationView("management",now),[]);
 assert.deepEqual(h.notificationView("guest-checkout",now),[]);
 assert.ok(customer.every(n=>n.bookingId===c.requestId));
 assert.ok(!JSON.stringify([...customer,...artist]).includes("Fictional fern"));
 assert.ok(!JSON.stringify([...customer,...artist]).includes("@example.invalid"));
});
test("MV-01 confirmation queued once only after successful payment, not hold or failure",()=>{
 const {h}=fixture(),c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);const id=r.appointment.id;
 const count=()=>h.notificationView("customer-a",now).filter(n=>n.kind==="appointment-confirmed").length;
 assert.equal(count(),0);ok(h.simulateDepositFailure("customer-a",own(h).revision,id,now));assert.equal(count(),0);
 ok(h.retrySampleDeposit("customer-a",own(h).revision,id,now));assert.equal(count(),0);
 ok(h.simulateDeposit("customer-a",own(h).revision,id,now));assert.equal(count(),1);
 assert.equal(h.simulateDeposit("customer-a",own(h).revision,id,now).ok,false);assert.equal(count(),1);
 const n=h.notificationView("customer-a",now).at(-1);
 assert.match(n.rendered.body,/Appointment confirmed/);assert.match(n.rendered.body,/2030-01-07T22:00/);
 n.rendered.body="changed";assert.match(h.notificationView("customer-a",now).at(-1).rendered.body,/Appointment confirmed/);
});
test("MV-01 invalid or stale checkout cannot publish a notification",()=>{
 const {h}=fixture(),c=handoff(h),before=h.notificationView("customer-a",now);
 assert.equal(h.acquireApproval("customer-a",{...c,acceptedPrice:{currency:"USD",minor:1}},now).ok,false);
 assert.deepEqual(h.notificationView("customer-a",now),before);
 const r=h.acquireApproval("customer-a",c,now);ok(r);
 assert.equal(h.acquireApproval("customer-a",c,now).ok,false);
 assert.deepEqual(h.notificationView("customer-a",now),before);
});
test("MV-02 studio defaults and artist override preserve required content and existing renders",()=>{
 const {h}=fixture();
 ok(h.setNotificationCourtesy("management",own(h).revision,null,"welcome",now));
 assert.equal(h.setNotificationCourtesy("resident",own(h).revision,null,"thanks",now).ok,false);
 assert.equal(h.setNotificationCourtesy("resident",own(h).revision,b,"thanks",now).ok,false);
 assert.equal(h.setNotificationCourtesy("management",own(h).revision,a,"thanks",now).ok,false);
 assert.equal(h.setNotificationCourtesy("resident",own(h).revision,a,"<script>",now).ok,false);
 ok(h.setNotificationCourtesy("resident",own(h).revision,a,"thanks",now));
 const c=handoff(h),old=h.notificationView("customer-a",now);
 assert.ok(old.every(n=>n.rendered.body.includes("Thank you for your interest.")&&n.rendered.body.includes(c.requestId)));
 assert.ok(old.every(n=>n.rendered.classification==="transactional-required"));
 ok(h.setNotificationCourtesy("resident",own(h).revision,a,"none",now));
 assert.deepEqual(h.notificationView("customer-a",now),old);
});
test("MV-03 outbox collision, deduplication, immutable required rendering and attempt CAS",()=>{
 const f=fixture(),identity=f.directory.snapshot();
 const notice={kind:"appointment-confirmed",bookingId:"sample-booking",artistId:a,recipient:{kind:"customer",id:identity.customers[0].id},at:now,version:0,session};
 const queue=stageNotices([], [notice],notificationDefaults);
 assert.equal(queue.length,1);
 assert.deepEqual(stageNotices(queue,[notice],{studio:"thanks",artists:{}}),queue);
 assert.equal(stageNotices(queue,[{...notice,at:plus(1)}],notificationDefaults),null);
 const key=queue[0].key;
 const failed=simulateNoticeDelivery(queue,key,1,now,identity,"fail");ok(failed);
 assert.equal(queue[0].state,"pending");
 assert.equal(simulateNoticeDelivery(failed.outbox,key,1,now,identity,"fail").changed,false);
 assert.equal(simulateNoticeDelivery(failed.outbox,key,1,now,identity,"deliver").ok,false);
 const retry=simulateNoticeDelivery(failed.outbox,key,1,plus(1),identity,"retry");ok(retry);
 assert.equal(simulateNoticeDelivery(retry.outbox,key,1,plus(1),identity,"deliver").reason,"STALE_ATTEMPT");
 const sent=simulateNoticeDelivery(retry.outbox,key,2,plus(1),identity,"deliver");ok(sent);
 assert.equal(sent.outbox[0].state,"simulated-delivered");
 assert.equal(simulateNoticeDelivery(sent.outbox,key,2,plus(1),identity,"deliver").changed,false);
 assert.equal(simulateNoticeDelivery(sent.outbox,key,2,plus(1),identity,"retry").ok,false);
 assert.equal(simulateNoticeDelivery(sent.outbox,key,2,now,identity,"deliver").ok,false);
});
test("MV-03 delivery rechecks assigned artist identity and refuses deactivated or substituted recipients",()=>{
 const f=fixture(),identity=f.directory.snapshot(),notice={kind:"artist-new-request",bookingId:"sample-request",artistId:a,recipient:{kind:"artist",id:a},at:now,version:1,session:null};
 const q=stageNotices([], [notice],notificationDefaults),key=q[0].key;
 const failed=simulateNoticeDelivery(q,key,1,now,identity,"fail");ok(failed);
 ok(f.h.deactivate("management",own(f.h).revision,a,now));
 assert.equal(simulateNoticeDelivery(failed.outbox,key,1,now,f.directory.snapshot(),"retry").ok,false);
 const wrong=stageNotices([],[{...notice,recipient:{kind:"artist",id:b}}],notificationDefaults);
 assert.equal(simulateNoticeDelivery(wrong,wrong[0].key,1,now,identity,"deliver").ok,false);
 assert.equal(failed.outbox[0].state,"failed");
});

import {appointmentNotices,reminderDueAt,revalidateScheduledNotices,optionalMessagePlan,optionalDefaults} from "../apps/web/src/domain/whispering-vines.ts";
test("MV-04 integrated reminder is queued exactly once on confirmation, not a hold or failed payment",()=>{
 const {h}=fixture(),c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);
 const id=r.appointment.id,read=()=>h.notificationView("customer-a",now).filter(n=>n.kind==="appointment-reminder");
 assert.deepEqual(read(),[]);ok(h.simulateDepositFailure("customer-a",own(h).revision,id,now));assert.deepEqual(read(),[]);
 ok(h.retrySampleDeposit("customer-a",own(h).revision,id,now));ok(h.simulateDeposit("customer-a",own(h).revision,id,now));
 assert.equal(read().length,1);assert.equal(read()[0].dueAt,"2030-01-05T22:00:00.000Z");
 assert.equal(read()[0].state,"pending");assert.match(read()[0].rendered.body,/Session \(UTC\)/);
 assert.equal(h.simulateDeposit("customer-a",own(h).revision,id,now).ok,false);assert.equal(read().length,1);
 assert.equal(h.notificationView("customer-b",now).length,0);
});
test("MV-04 reminder is exactly 48 elapsed hours across spring/fall DST and fails outside supported instants",()=>{
 assert.equal(reminderDueAt("2030-03-11T17:00:00.000Z"),"2030-03-09T17:00:00.000Z");
 assert.equal(reminderDueAt("2030-11-04T18:00:00.000Z"),"2030-11-02T18:00:00.000Z");
 assert.equal(reminderDueAt("2030-03-11T10:00:00-07:00"),null);
 assert.equal(reminderDueAt("0001-01-03T00:00:00.000Z"),null);
});
function reminderFixture(){
 const f=fixture(),identity=f.directory.snapshot(),customerId=identity.customers[0].id;
 const booking={id:"sample-reminder",artistId:a,customerId,mode:"instant",status:"confirmed",slot:session};
 const notice={kind:"appointment-reminder",bookingId:booking.id,artistId:a,recipient:{kind:"customer",id:customerId},at:now,version:0,session,dueAt:reminderDueAt(session.start)};
 const queue=stageNotices([], [notice],notificationDefaults);
 return {...f,identity,booking,notice,queue,key:queue[0].key};
}
test("MV-04 worker requires authoritative booking and exact due boundary; deduplicates retries",()=>{
 const {identity,booking,notice,queue,key}=reminderFixture(),due=notice.dueAt;
 const before=new Date(Date.parse(due)-1).toISOString();
 assert.equal(simulateNoticeDelivery(queue,key,1,due,identity,"deliver").reason,"AUTHORITATIVE_BOOKING_REQUIRED");
 assert.equal(simulateNoticeDelivery(queue,key,1,before,identity,"deliver",[booking]).reason,"NOT_DUE");
 assert.equal(stageNotices([], [{...notice,dueAt:before}],notificationDefaults),null);
 assert.deepEqual(stageNotices(queue,[notice],notificationDefaults),queue);
 const failed=simulateNoticeDelivery(queue,key,1,due,identity,"fail",[booking]);ok(failed);
 const retried=simulateNoticeDelivery(failed.outbox,key,1,due,identity,"retry",[booking]);ok(retried);
 assert.equal(simulateNoticeDelivery(retried.outbox,key,1,due,identity,"deliver",[booking]).reason,"STALE_ATTEMPT");
 const delivered=simulateNoticeDelivery(retried.outbox,key,2,due,identity,"deliver",[booking]);ok(delivered);
 assert.equal(simulateNoticeDelivery(delivered.outbox,key,2,due,identity,"deliver",[booking]).changed,false);
 assert.deepEqual(revalidateScheduledNotices(delivered.outbox,[],session.end),delivered.outbox);
});
test("MV-04 short-notice confirmation retains policy-pending schedule and cannot auto-send",()=>{
 const {notice,booking,identity}=reminderFixture(),at=new Date(Date.parse(notice.dueAt)+1).toISOString();
 const q=stageNotices([], [{...notice,at}],notificationDefaults);
 assert.equal(q[0].state,"policy-pending");
 assert.equal(simulateNoticeDelivery(q,q[0].key,1,at,identity,"deliver",[booking]).reason,"TIMING_POLICY_PENDING");
});
test("MV-05 optional communications are own-artist configurable and cannot disable required reminder",()=>{
 const {h}=fixture();
 ok(h.setOptionalCommunications("management",own(h).revision,null,{preparation:false,aftercare:true},now));
 assert.equal(h.setOptionalCommunications("management",own(h).revision,a,{preparation:true,aftercare:true},now).ok,false);
 assert.equal(h.setOptionalCommunications("resident",own(h).revision,b,{preparation:true,aftercare:true},now).ok,false);
 assert.equal(h.setOptionalCommunications("customer-a",own(h).revision,a,{preparation:true,aftercare:true},now).ok,false);
 assert.equal(h.setOptionalCommunications("resident",own(h).revision,a,{preparation:true,aftercare:false,reminder:false},now).ok,false);
 ok(h.setOptionalCommunications("resident",own(h).revision,a,{preparation:true,aftercare:false},now));
 const c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);ok(h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now));
 const view=h.optionalCommunications("customer-a",r.appointment.id,now);
 assert.equal(view.preparation,"timing-content-policy-pending");assert.equal(view.aftercare,"disabled");
 assert.deepEqual(h.optionalCommunications("resident",r.appointment.id,now),view);
 assert.equal(h.optionalCommunications("customer-b",r.appointment.id,now),null);
 assert.equal(h.optionalCommunications("management",r.appointment.id,now),null);
 assert.equal(h.notificationView("customer-a",now).filter(n=>n.kind==="appointment-reminder").length,1);
});
test("MV-05 aftercare needs authoritative completion and is never queued by elapsed time",()=>{
 const {booking}=reminderFixture();
 assert.equal(optionalMessagePlan(booking,optionalDefaults).aftercare,"completion-evidence-required");
 assert.equal(optionalMessagePlan({...booking,status:"completed"},optionalDefaults).aftercare,"timing-content-policy-pending");
 assert.equal(optionalMessagePlan({...booking,status:"canceled"},optionalDefaults).aftercare,"appointment-ineligible");
});
test("MV-06 obsolete reminders are suppressed without deleting history and cannot revive",()=>{
 const {booking,notice,queue,key,identity}=reminderFixture(),due=notice.dueAt;
 for(const bookings of [[],[{...booking,status:"canceled"}],[{...booking,status:"expired"}],[{...booking,customerId:"other"}],[{...booking,slot:{start:session.start,end:"2030-01-07T23:30:00.000Z"}}]]){
  assert.equal(simulateNoticeDelivery(queue,key,1,due,identity,"deliver",bookings).reason,"NOTIFICATION_OBSOLETE");
  const suppressed=revalidateScheduledNotices(queue,bookings,due);
  assert.equal(suppressed.length,1);assert.equal(suppressed[0].state,"suppressed");assert.equal(suppressed[0].suppression,"appointment-obsolete");
  assert.deepEqual(suppressed[0].notice,notice);assert.deepEqual(revalidateScheduledNotices(suppressed,[booking],due),suppressed);
  assert.equal(simulateNoticeDelivery(suppressed,key,1,due,identity,"deliver",[booking]).reason,"NOTIFICATION_SUPPRESSED");
 }
 assert.equal(revalidateScheduledNotices(queue,[booking],session.start)[0].suppression,"appointment-started");
 assert.equal(queue[0].state,"pending");
});
test("MV-06 deactivated artist blocks reminder delivery but preserves confirmed appointment and review intents do not cancel it",()=>{
 const f=reminderFixture(),{booking,queue,key,notice}=f;
 ok(f.h.deactivate("management",own(f.h).revision,a,now));
 assert.equal(simulateNoticeDelivery(queue,key,1,notice.dueAt,f.directory.snapshot(),"deliver",[booking]).reason,"ARTIST_INACTIVE");
 assert.equal(revalidateScheduledNotices(queue,[booking],notice.dueAt)[0].state,"pending");
 const {h}=fixture(),c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);ok(h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now));
 ok(h.appointmentChange("customer-a",own(h).revision,r.appointment.id,"cancel",now));
 assert.equal(h.notificationView("customer-a",now).find(n=>n.kind==="appointment-reminder").state,"pending");
 assert.deepEqual(h.notificationView("customer-a",session.start),[]); // expired fictional login cannot read history
 assert.equal(revalidateScheduledNotices(queue,[booking],session.start)[0].suppression,"appointment-started");
});

import {communicationEligibility,consentDefault} from "../apps/web/src/domain/secret-petals.ts";
test("MV-08 consent defaults deny marketing and SMS independently of required transactional notices",()=>{
 assert.equal(communicationEligibility(consentDefault,"transactional-required","email"),"synthetic-transactional-only");
 assert.equal(communicationEligibility(consentDefault,"marketing","email"),"marketing-consent-required");
 assert.equal(communicationEligibility(consentDefault,"transactional-required","sms"),"sms-consent-required");
 assert.equal(communicationEligibility({marketingEmail:true,sms:false},"marketing","email"),"marketing-policy-pending");
 assert.equal(communicationEligibility({marketingEmail:false,sms:true},"marketing","sms"),"sms-policy-pending");
 assert.equal(communicationEligibility({marketingEmail:false,sms:true},"marketing","email"),"marketing-consent-required");
 assert.equal(communicationEligibility(consentDefault,"unknown","email"),"denied");
});
test("MV-08 consent is customer-owned, explicit, reversible and does not enroll bookings",()=>{
 const {h}=fixture();
 assert.deepEqual(h.communicationConsent("customer-a",now).choices,consentDefault);
 for(const ref of ["management","resident","guest-checkout","anonymous"])assert.equal(h.setCommunicationConsent(ref,own(h).revision,{marketingEmail:true,sms:true},now).ok,false);
 assert.equal(h.setCommunicationConsent("customer-a",own(h).revision,{marketingEmail:true},now).ok,false);
 const rev=own(h).revision;
 ok(h.setCommunicationConsent("customer-a",rev,{marketingEmail:true,sms:false},now));
 assert.equal(h.setCommunicationConsent("customer-a",rev,{marketingEmail:false,sms:false},now).ok,false);
 assert.equal(h.communicationConsent("customer-a",now).marketingEmail,"marketing-policy-pending");
 assert.deepEqual(h.communicationConsent("customer-b",now).choices,consentDefault);
 ok(h.setCommunicationConsent("customer-a",own(h).revision,{marketingEmail:false,sms:false},now));
 const c=handoff(h);assert.ok(c);
 assert.deepEqual(h.communicationConsent("customer-a",now).choices,consentDefault);
 assert.ok(h.notificationView("customer-a",now).some(n=>n.kind==="request-acknowledgment"));
});
test("MV-09 fictional mailbox recovery audit requires verified session and omits link and address metadata",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),instantPayload(h),now);ok(r);const id=r.appointment.id;
 const ack=h.requestGuestRecovery({bookingId:id,email:sampleGuest.email},now);
 assert.deepEqual(ack,h.requestGuestRecovery({bookingId:"missing",email:sampleGuest.email},now));
 assert.deepEqual(ack,h.requestGuestRecovery({bookingId:id,email:"wrong@example.invalid"},now));
 assert.equal(h.recoveryAudit("guest-checkout",id,now),null);
 assert.equal(h.recoveryAudit("customer-a",id,now),null);
 ok(h.redeemGuestMailbox("guest-checkout",id,now));
 const audit=h.recoveryAudit("guest-checkout",id,now);
 assert.equal(audit.length,1);assert.equal(audit[0].lifecycle,"consumed");assert.equal(audit[0].delivery,"simulated-delivered");
 assert.ok(!JSON.stringify(audit).includes("fixture-link")&&!JSON.stringify(audit).includes(sampleGuest.email));
 assert.equal(h.redeemGuestMailbox("guest-checkout",id,now).ok,false);
 assert.equal(h.guestAction("guest-checkout",id,"balance",now),"step-up-required");
 assert.equal(h.recoveryAudit("guest-checkout",id,plus(1440)),null);
});
test("MV-07 exact recovery expiry rejects simulated mailbox delivery; replacement remains possible",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),instantPayload(h),now);ok(r);const id=r.appointment.id;
 h.requestGuestRecovery({bookingId:id,email:sampleGuest.email},now);
 assert.equal(h.redeemGuestMailbox("guest-checkout",id,plus(30)).ok,false);
 h.requestGuestRecovery({bookingId:id,email:sampleGuest.email},plus(30));
 ok(h.redeemGuestMailbox("guest-checkout",id,plus(30)));
 const audit=h.recoveryAudit("guest-checkout",id,plus(30));
 assert.equal(audit.length,2);
 assert.equal(audit[1].delivery,"simulated-delivered");assert.equal(audit[1].lifecycle,"consumed");
});

test("SG-03 malformed and category-confused notification records fail closed without partial staging",()=>{
 const {notice,queue,identity,booking}=reminderFixture();
 for(const invalid of [{...notice,kind:"marketing"},{...notice,version:-1},{...notice,session:null},{...notice,recipient:{kind:"artist",id:a}},{...notice,recipient:null},{...notice,kind:"quote-issued",dueAt:undefined,session:null,version:0}]){
  assert.equal(stageNotices([], [notice,invalid],notificationDefaults),null);
 }
 const forged=[{...queue[0],notice:{...notice,kind:"marketing"}}];
 assert.equal(simulateNoticeDelivery(forged,queue[0].key,1,notice.dueAt,identity,"deliver",[booking]).ok,false);
 assert.equal(queue[0].state,"pending");
});
test("SG-02/06 notification settings and projections remain role-scoped through consultation and confirmation",()=>{
 const {h}=fixture();
 const s=h.notificationSettings("management",now);
 assert.equal(s.artistId,null);
 assert.equal(h.notificationSettings("customer-a",now),null);
 assert.equal(h.notificationSettings("anonymous",now),null);
 assert.equal(h.notificationSettings("resident",now).artistId,a);
 ok(h.setNotificationCourtesy("resident",s.revision,a,"welcome",now));
 const c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);
 ok(h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now));
 const customer=h.notificationView("customer-a",now),artist=h.notificationView("resident",now);
 assert.deepEqual(customer.map(n=>n.kind).sort(),["appointment-confirmed","appointment-reminder","quote-issued","request-acknowledgment"]);
 assert.deepEqual(artist.map(n=>n.kind),["artist-new-request","quote-accepted"]);
 assert.ok(customer.every(n=>n.rendered.body.includes("Thank you for visiting our studio.")));
 assert.deepEqual(h.notificationView("management",now),[]);
 assert.deepEqual(h.notificationView("customer-b",now),[]);
 ok(h.deactivate("management",own(h).revision,a,now));
 assert.equal(h.notificationSettings("resident",now),null);
 assert.deepEqual(h.notificationView("resident",now),[]);
 assert.deepEqual(h.notificationView("customer-a",now),customer);
});
test("SG-04/06 consent withdrawal and optional preferences do not alter committed reminder or appointment",()=>{
 const {h}=fixture(),c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);ok(h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now));
 const before=h.notificationView("customer-a",now),appointments=own(h).appointments;
 ok(h.setCommunicationConsent("customer-a",own(h).revision,{marketingEmail:true,sms:true},now));
 ok(h.setCommunicationConsent("customer-a",own(h).revision,{marketingEmail:false,sms:false},now));
 ok(h.setOptionalCommunications("resident",own(h).revision,a,{preparation:false,aftercare:false},now));
 assert.deepEqual(h.notificationView("customer-a",now),before);
 assert.deepEqual(own(h).appointments,appointments);
 assert.equal(h.optionalCommunications("customer-a",r.appointment.id,now).preparation,"disabled");
});
test("SG-07 measured integrated notification operations, three independent synthetic samples",()=>{
 const samples={};
 const measure=(key,fn)=>{const t=performance.now(),r=fn(),ms=performance.now()-t;assert.ok(Number.isFinite(ms)&&ms>=0);(samples[key]??=[]).push(ms);return r;};
 for(let i=0;i<3;i++){
  const {h}=fixture(),c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);
  ok(measure("confirmWithOutbox",()=>h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now)));
  assert.equal(measure("customerInbox",()=>h.notificationView("customer-a",now)).length,4);
  assert.equal(measure("artistInbox",()=>h.notificationView("resident",now)).length,2);
  ok(measure("consentUpdate",()=>h.setCommunicationConsent("customer-a",own(h).revision,{marketingEmail:true,sms:false},now)));
  assert.ok(measure("settingsRead",()=>h.notificationSettings("resident",now)));
  const f=reminderFixture();
  ok(measure("scheduledDelivery",()=>simulateNoticeDelivery(f.queue,f.key,1,f.notice.dueAt,f.identity,"deliver",[f.booking])));
  const g=fixture();visible(g);const guest=g.h.acquireInstant("guest-checkout",g.h.visitorWorkspaceRevision("guest-checkout",now),instantPayload(g.h),now);ok(guest);
  measure("recoveryRequest",()=>g.h.requestGuestRecovery({bookingId:guest.appointment.id,email:sampleGuest.email},now));
  ok(measure("recoveryRedemption",()=>g.h.redeemGuestMailbox("guest-checkout",guest.appointment.id,now)));
  assert.equal(measure("recoveryAudit",()=>g.h.recoveryAudit("guest-checkout",guest.appointment.id,now)).length,1);
 }
 console.log("SINGING_ENGINE "+JSON.stringify(Object.fromEntries(Object.entries(samples).map(([k,v])=>{v.sort((a,b)=>a-b);return [k,{samples:v.length,minMs:v[0],medianMs:v[1],maxMs:v[2]}];}))));
});

test("CA-07 integrated management report follows committed booking/payment state without exposing private notices",()=>{
 const {h}=fixture(),read=()=>h.managementReport("management","studio-operations-and-finance",now);
 const initial=read();assert.equal(initial.dashboard.appointments.confirmed,2);assert.equal(initial.finance.agreedAppointmentValue.minor,30000);
 const c=handoff(h),r=h.acquireApproval("customer-a",c,now);ok(r);
 const id=r.appointment.id,held=read();
 assert.equal(held.dashboard.appointments.awaitingDeposit,1);assert.equal(held.analytics.inquiries,3);
 assert.equal(held.finance.agreedAppointmentValue.minor,30000);
 ok(h.simulateDepositFailure("customer-a",own(h).revision,id,now));assert.deepEqual(read(),held);
 ok(h.retrySampleDeposit("customer-a",own(h).revision,id,now));
 ok(h.simulateDeposit("customer-a",own(h).revision,id,now));
 const paid=read();assert.equal(paid.dashboard.appointments.confirmed,3);assert.equal(paid.finance.creditedDeposits.minor,5000);
 assert.deepEqual(paid.analytics.consultationConversion,{numerator:1,denominator:3,fraction:1/3});
 assert.equal(h.simulateDeposit("customer-a",own(h).revision,id,now).ok,false);
 assert.deepEqual(read(),paid);
 ok(h.appointmentChange("customer-a",own(h).revision,id,"cancel",now));
 assert.equal(read().reviewIntents.cancellation,1);assert.equal(read().analytics.cancellations.count,null);
 assert.equal(h.notificationView("customer-a",now).filter(n=>n.kind==="appointment-confirmed").length,1);
 assert.deepEqual(h.notificationView("management",now),[]);
 for(const value of ["Fictional fern","@example.invalid","customerId",id,"chargeId","intake"])assert.ok(!JSON.stringify(read()).includes(value),value);
 const before=h.managementReportAuditSnapshot().length;
 for(const ref of ["resident","customer-a","customer-b","guest-checkout","anonymous"])assert.equal(h.managementReport(ref,"studio-operations-and-finance",now),null);
 assert.equal(h.managementReport("management","booking-support",now),null);
 assert.equal(h.managementReportAuditSnapshot().length,before);
 ok(h.deactivate("management",own(h).revision,a,now));assert.equal(read().dashboard.appointments.confirmed,3);
 assert.ok(read().dashboard.offboarding.outstanding>=2);
 assert.equal(h.notificationSettings("resident",now),null);
 assert.equal(h.notificationView("resident",now).length,0);
});
test("CA-07 guest recovery audit stays appointment scoped while management sees only aggregate",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),instantPayload(h),now);ok(r);const id=r.appointment.id;
 const baseline=h.managementReport("management","studio-operations-and-finance",now);
 h.requestGuestRecovery({bookingId:id,email:sampleGuest.email},now);
 assert.equal(h.recoveryAudit("management",id,now),null);assert.equal(h.recoveryAudit("guest-checkout",id,now),null);
 ok(h.redeemGuestMailbox("guest-checkout",id,now));
 assert.equal(h.recoveryAudit("guest-checkout",id,now)[0].lifecycle,"consumed");
 assert.equal(h.recoveryAudit("customer-a",id,now),null);
 assert.equal(h.recoveryAudit("management",id,now),null);
 assert.deepEqual(h.managementReport("management","studio-operations-and-finance",now),baseline);
 assert.equal(h.guestAction("guest-checkout",id,"cancel",now),"step-up-required");
});
test("CA-08 lightweight settings path does not evaluate full calendar conflicts and preserves ownership and expiry",()=>{
 const f=fixture(),{h,time}=f;
 const original=time.trustedRecord;let reads=0;
 time.trustedRecord=function(...args){reads++;return original.apply(this,args);};
 const s=h.notificationSettings("resident",now);assert.ok(s);
 ok(h.setNotificationCourtesy("resident",s.revision,a,"thanks",now));
 const v=h.notificationSettings("resident",now);assert.equal(v.courtesy,"thanks");
 ok(h.setOptionalCommunications("resident",v.revision,a,{preparation:false,aftercare:true},now));
 assert.equal(h.notificationSettings("resident",now).optional.preparation,false);
 assert.equal(h.setNotificationCourtesy("resident",h.notificationSettings("resident",now).revision,b,"thanks",now).ok,false);
 assert.equal(h.notificationSettings("resident",plus(1440)),null);assert.equal(reads,0);
 ok(h.deactivate("management",own(h).revision,a,now));assert.equal(h.notificationSettings("resident",now),null);
});
test("CA-08 integrated response time samples for checkout, settings and live management aggregates",()=>{
 const samples={};
 const measure=(key,fn)=>{const start=performance.now(),r=fn(),ms=performance.now()-start;assert.ok(Number.isFinite(ms)&&ms>=0);(samples[key]??=[]).push(ms);return r;};
 for(let i=0;i<3;i++){
  const {h}=fixture(),c=handoff(h);
  const r=measure("approvalCheckout",()=>h.acquireApproval("customer-a",c,now));ok(r);
  ok(measure("depositWithOutbox",()=>h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now)));
  const s=measure("settingsRead",()=>h.notificationSettings("resident",now));assert.ok(s);
  ok(measure("settingsWrite",()=>h.setNotificationCourtesy("resident",s.revision,a,"welcome",now)));
  assert.equal(measure("managementReport",()=>h.managementReport("management","studio-operations-and-finance",now)).dashboard.appointments.confirmed,3);
 }
 console.log("CANOPY_ENGINE "+JSON.stringify(Object.fromEntries(Object.entries(samples).map(([k,v])=>{v.sort((a,b)=>a-b);return [k,{samples:v.length,minMs:v[0],medianMs:v[1],maxMs:v[2]}];}))));
});

test("FG-03/06 checkout reads retain all booking inputs and skip only historical conflict diagnostics",()=>{
 const f=fixture(),{h,time}=f,c=handoff(h);
 const full=time.trustedRecord(a,now),light=time.trustedBookingRecord(a,now);
 const {conflicts,...base}=full;assert.deepEqual(light,base);
 light.appointments[0].occupied.start="bad";assert.deepEqual(time.trustedBookingRecord(a,now),base);
 let fullReads=0,bookingReads=0;
 const original=time.trustedRecord,booking=time.trustedBookingRecord;
 time.trustedRecord=function(...args){fullReads++;return original.apply(this,args);};
 time.trustedBookingRecord=function(...args){bookingReads++;return booking.apply(this,args);};
 const r=h.acquireApproval("customer-a",c,now);ok(r);
 assert.equal(fullReads,0);assert.ok(bookingReads>=4);
 assert.equal(r.appointment.status,"awaiting_deposit");
 assert.equal(h.acquireApproval("customer-a",c,now).ok,false);
 ok(h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now));
 assert.equal(h.notificationView("customer-a",now).filter(n=>n.kind==="appointment-confirmed").length,1);
});
test("FG-02/03 changed busy intervals invalidate checkout and missing draft record fails closed",()=>{
 const f=fixture(),{h,time}=f,c=handoff(h),prior=own(h);
 const row=time.read("resident",a,now),draft=timeDraft(row);
 ok(time.commit("resident",a,row.revision,row.profileRevision,{...draft,busy:[...draft.busy,{id:"flourishing-busy",range:session}]},now));
 assert.equal(h.acquireApproval("customer-a",c,now).ok,false);
 assert.deepEqual(own(h).appointments,prior.appointments);
 const g=fixture(),handoff2=handoff(g.h),before=own(g.h),read=g.time.trustedBookingRecord;
 g.time.trustedBookingRecord=function(id,at){return id===b?null:read.call(this,id,at);};
 assert.equal(g.h.acquireApproval("customer-a",handoff2,now).ok,false);
 assert.deepEqual(own(g.h).appointments,before.appointments);
});
test("FG-04/05 wrong-role payments and consent cannot affect guest checkout or reporting",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),instantPayload(h),now);ok(r);
 const id=r.appointment.id,report=()=>h.managementReport("management","studio-operations-and-finance",now),before=report();
 h.requestGuestRecovery({bookingId:id,email:sampleGuest.email},now);ok(h.redeemGuestMailbox("guest-checkout",id,now));
 for(const ref of ["management","resident","customer-a","customer-b","guest-checkout"]){
  assert.equal(h.simulateDeposit(ref,own(h).revision,id,now).ok,false);
  assert.equal(h.paymentView(ref,id,now),null);
 }
 assert.equal(h.setCommunicationConsent("guest-checkout",own(h).revision,{marketingEmail:true,sms:true},now).ok,false);
 assert.equal(h.guestAction("guest-checkout",id,"cancel",now),"step-up-required");
 assert.deepEqual(report(),before);
 assert.deepEqual(h.notificationView("management",now),[]);
});
test("FG-07 final engine witness, three independent complete synthetic scenarios",()=>{
 const samples={};
 const measure=(key,fn)=>{const start=performance.now(),r=fn(),ms=performance.now()-start;assert.ok(Number.isFinite(ms)&&ms>=0);(samples[key]??=[]).push(ms);return r;};
 for(let i=0;i<3;i++){
  const f=fixture(),{h}=f,c=handoff(h);
  const r=measure("approvalCheckout",()=>h.acquireApproval("customer-a",c,now));ok(r);
  ok(measure("deposit",()=>h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now)));
  assert.equal(measure("managementReport",()=>h.managementReport("management","studio-operations-and-finance",now)).dashboard.appointments.confirmed,3);
  assert.ok(measure("settingsRead",()=>h.notificationSettings("resident",now)));
  assert.equal(measure("customerInbox",()=>h.notificationView("customer-a",now)).length,4);
  const guest=fixture();visible(guest);const payload=instantPayload(guest.h);
  const booked=measure("instantCheckout",()=>guest.h.acquireInstant("guest-checkout",guest.h.visitorWorkspaceRevision("guest-checkout",now),payload,now));ok(booked);
  measure("recoveryRequest",()=>guest.h.requestGuestRecovery({bookingId:booked.appointment.id,email:sampleGuest.email},now));
  ok(measure("recoveryRedemption",()=>guest.h.redeemGuestMailbox("guest-checkout",booked.appointment.id,now)));
 }
 console.log("FLOURISHING_ENGINE "+JSON.stringify(Object.fromEntries(Object.entries(samples).map(([k,v])=>{v.sort((a,b)=>a-b);return [k,{samples:v.length,minMs:v[0],medianMs:v[1],maxMs:v[2]}];}))));
});

import {createJourneyPreview,journeyCustomer,journeyModes,journeyDurations,journeyWindow} from "../apps/web/src/demo/journey-preview.ts";
test("VJ-02/03 guided fixture preserves artist-controlled price visibility and duration choices",()=>{
 const h=createJourneyPreview(),dir=h.visitorDirectory(now),first=dir.find(p=>p.artistSlug===slug),second=dir.find(p=>p.artistSlug==="sample-artist-2");
 const fixed=first.offerings.find(o=>o.slug===service),custom=first.offerings.find(o=>o.slug==="custom-session");
 assert.deepEqual(journeyModes(fixed),["instant","approval"]);assert.deepEqual(journeyDurations(fixed),[60]);
 assert.deepEqual(journeyDurations(custom),[60,90,120,150,180,210,240]);
 assert.deepEqual(journeyModes(second.offerings.find(o=>o.slug===service)),["approval"]);
 assert.equal(second.offerings[0].price,null);assert.equal(journeyWindow("2030-02-31"),null);
 assert.equal(journeyWindow("2030-01-07").start,"2030-01-07T00:00:00.000Z");
});
test("VJ-04–08 guided fixture uses real synthetic checkout, retry, expiry and unchanged hold",()=>{
 const h=createJourneyPreview(),p=instantPayload(h),r=h.acquireInstant(journeyCustomer,own(h).revision,p,now);ok(r);const id=r.appointment.id,hold=r.appointment.holdExpiresAt;
 ok(h.simulateDepositFailure(journeyCustomer,own(h).revision,id,now));ok(h.retrySampleDeposit(journeyCustomer,own(h).revision,id,now));
 assert.equal(own(h).appointments.find(x=>x.id===id).holdExpiresAt,hold);
 ok(h.expireCheckoutHolds(own(h).revision,plus(30)));
 assert.equal(own(h,plus(30)).appointments.find(x=>x.id===id).status,"expired");
 assert.equal(h.simulateDeposit(journeyCustomer,own(h,plus(30)).revision,id,plus(30)).ok,false);
});
test("VJ-06 guided fixture still requires explicit approval before checkout",()=>{
 const h=createJourneyPreview(),c=handoff(h),r=h.acquireApproval(journeyCustomer,c,now);ok(r);assert.equal(r.appointment.status,"awaiting_deposit");
 ok(h.simulateDeposit(journeyCustomer,own(h).revision,r.appointment.id,now));assert.equal(own(h).appointments.find(x=>x.id===r.appointment.id).status,"confirmed");
 assert.equal(h.paymentView("customer-b",r.appointment.id,now),null);
});

import {createReturningPreview,returningAvailability,returningCheckout,recoveryMessage} from "../apps/web/src/demo/returning-preview.ts";
test("RG-01/02/06 seeded account dashboard has real synthetic receipt, scoped history and review intents",()=>{
 const {store:h,accountBookingId:id}=createReturningPreview(),c=own(h),r=c.appointments.find(a=>a.id===id);
 assert.equal(r.status,"confirmed");assert.equal(h.paymentView("customer-a",id,now).receipt.amount.minor,5000);
 assert.equal(h.paymentView("customer-b",id,now),null);assert.equal(h.customerView("anonymous",now),null);
 assert.equal(h.customerView("customer-b",now).appointments.some(a=>a.id===id),false);
 ok(h.appointmentChange("customer-a",c.revision,id,"cancel",now));
 assert.deepEqual(own(h).appointments.find(a=>a.id===id),r);
 assert.equal(h.ownChanges("customer-a",now).some(a=>a.bookingId===id),true);assert.equal(h.ownChanges("customer-b",now).length,0);
});
test("RG-03–05 guest checkout, neutral acknowledgment, scoped redemption and optional linking",()=>{
 const {store:h,accountBookingId}=createReturningPreview(),f=returningAvailability(h,now);ok(f);const slot=f.slots[0];
 const booked=returningCheckout(h,"guest-checkout",now,slot.start,f.version);ok(booked);const id=booked.appointment.id;
 assert.equal(returningCheckout(h,"guest-checkout",now,slot.start,f.version).ok,false);
 assert.equal(h.customerView("guest-checkout",now),null);assert.equal(h.guestAppointment("guest-checkout",id,now),null);
 assert.deepEqual(h.requestGuestRecovery({bookingId:id,email:"wrong@example.invalid"},now),h.requestGuestRecovery({bookingId:"missing-sample-booking",email:sampleGuest.email},now));
 assert.equal(h.redeemGuestMailbox("guest-checkout",id,now).ok,false);
 h.requestGuestRecovery({bookingId:id,email:sampleGuest.email},now);
 assert.equal(h.redeemGuestMailbox("customer-b",id,now).ok,false);ok(h.redeemGuestMailbox("guest-checkout",id,now));
 assert.equal(h.redeemGuestMailbox("guest-checkout",id,now).ok,false);assert.equal(h.guestAppointment("guest-checkout",accountBookingId,now),null);
 assert.equal(h.guestAction("guest-checkout",id,"cancel",now),"step-up-required");assert.equal(h.paymentView("guest-checkout",id,now),null);
 ok(h.linkGuestAccount("guest-checkout",h.visitorWorkspaceRevision("guest-checkout",now),now));
 const linked=h.customerView("guest-linked",now);assert.equal(linked.appointments.length,1);assert.equal(linked.appointments[0].id,id);
 assert.equal(h.customerView("guest-linked",now).appointments.some(a=>a.id===accountBookingId),false);
});
test("RG-08/09 returning preview preferences and notices remain own-account and optional",()=>{
 const {store:h}=createReturningPreview();
 assert.ok(h.notificationView("customer-a",now).length>0);assert.deepEqual(h.notificationView("anonymous",now),[]);assert.deepEqual(h.notificationView("guest-checkout",now),[]);
 assert.equal(h.communicationConsent("guest-checkout",now),null);
 const baseline=h.notificationView("customer-a",now);ok(h.setCommunicationConsent("customer-a",own(h).revision,{marketingEmail:true,sms:false},now));
 assert.equal(h.communicationConsent("customer-b",now).choices.marketingEmail,false);
 assert.deepEqual(h.notificationView("customer-a",now),baseline);assert.equal(typeof recoveryMessage,"string");
});

test("AS-08 own artist statements are authoritative and audited, never cross-role or cross-artist",()=>{
 const f=fixture(),{h}=f;visible(f);
 const r=h.acquireInstant("customer-a",own(h).revision,instantPayload(h),now);ok(r);ok(h.simulateDeposit("customer-a",own(h).revision,r.appointment.id,now));
 for(const [ref,id] of [["resident",b],["visiting",a],["anonymous",a],["management",a],["inactive","demo-artist-c"],["customer-a",a]])assert.equal(h.artistStatement(ref,id,"artist-finance",now),null);
 assert.equal(h.artistStatement("resident",a,"studio-finance",now),null);
 assert.equal(h.artistStatementAuditSnapshot().length,0);
 const first=h.artistStatement("resident",a,"artist-finance",now),second=h.artistStatement("visiting",b,"artist-finance",now);
 assert.equal(first.scope,"own-artist");assert.equal(first.confirmedAppointments,2);assert.equal(first.creditedDeposits.minor,5000);
 assert.equal(second.confirmedAppointments,1);assert.equal(second.creditedDeposits.minor,0);
 assert.equal(first.actualRevenue,null);assert.equal(first.settlement,"policy-pending");
 assert.deepEqual(h.artistStatementAuditSnapshot().map(x=>x.artistId),[a,b]);
 first.creditedDeposits.minor=0;assert.equal(h.artistStatement("resident",a,"artist-finance",now).creditedDeposits.minor,5000);
 ok(h.deactivate("management",own(h).revision,a,now));
 assert.equal(h.artistStatement("resident",a,"artist-finance",now),null);assert.equal(h.artistStatement("visiting",b,"artist-finance",now).confirmedAppointments,1);
});
test("AS-01–09 resident and visiting artist have same own workspace capabilities, with cross-artist denial",()=>{
 const f=fixture(),{h}=f;
 for(const [ref,id,other] of [["resident",a,b],["visiting",b,a]]){
  assert.ok(f.grove.read(ref,id,now));assert.ok(f.time.read(ref,id,now));assert.ok(h.artistView(ref,id,now));
  assert.equal(f.grove.read(ref,other,now),null);assert.equal(f.time.read(ref,other,now),null);assert.equal(h.artistView(ref,other,now),null);
  assert.equal(h.notificationSettings(ref,now).artistId,id);assert.equal(h.artistStatement(ref,id,"artist-finance",now).scope,"own-artist");
 }
 assert.equal(f.time.read("management",a,now),null);
});

import {createObservatoryPreview} from "../apps/web/src/demo/observatory-preview.ts";
test("KO-05 purpose-bound same-ledger case history needs independent live grants and audits only allowed reads",()=>{
 const {store:h}=createObservatoryPreview(),id=a+"-appointment",req=a+"-request";
 for(const ref of ["anonymous","resident","visiting","customer-a","inactive"])assert.equal(h.managementCaseHistory(ref,id,"booking-support",now),null);
 assert.equal(h.managementCaseHistory("management",id,"financial-reconciliation",now),null);
 assert.equal(h.managementCaseHistory("management",b+"-appointment","booking-support",now),null);
 assert.equal(h.managementCaseHistory("management","missing-sample-case","booking-support",now),null);
 assert.equal(h.managementCaseAuditSnapshot().length,0);
 const result=h.managementCaseHistory("management",id,"booking-support",now);
 assert.equal(result.scope,"granted-cases-only");assert.deepEqual(result.cases.map(r=>r.id).sort(),[id,req].sort());
 assert.deepEqual(Object.keys(result.cases[0]).sort(),["id","artistId","kind","status","mode","createdAt","session","holdExpiresAt"].sort());
 assert.equal(h.managementCaseAuditSnapshot()[0].cases.length,2);
 const partial=h.managementCaseHistory("management",id,"booking-support",plus(30));assert.deepEqual(partial.cases.map(x=>x.id),[id]);
 assert.equal(h.managementCaseHistory("management",req,"booking-support",plus(30)),null);
 assert.equal(h.managementCaseHistory("management",id,"booking-support",plus(60)),null);
 assert.equal(h.managementCaseAuditSnapshot().length,2);
});
test("KO-02/03/08/09 observatory lifecycle, shared resources and defaults remain authorized",()=>{
 const f=createObservatoryPreview(),h=f.store,baseline=h.managementReport("management","studio-operations-and-finance",now);
 assert.equal(baseline.finance.agreedAppointmentValue.minor,30000);
 assert.equal(f.invite("resident",now),false);assert.equal(f.invite("management",now),true);
 assert.equal(h.managementReport("management","studio-operations-and-finance",now).dashboard.artists.invited,1);
 const v=h.managementView("management",now);
 assert.equal(h.setCapacity("resident",v.revision,"shared-chair",3,now).ok,false);
 assert.equal(h.setCapacity("management",v.revision,"shared-chair",1,now).ok,false);
 ok(h.setCapacity("management",v.revision,"shared-chair",5,now));
 assert.equal(h.managementView("management",now).resources[0].capacity,5);
 const n=h.notificationSettings("management",now);ok(h.setOptionalCommunications("management",n.revision,null,{...n.optional,preparation:false},now));
 assert.equal(h.notificationSettings("resident",now).optional.preparation,false);
 assert.equal(h.setOptionalCommunications("resident",h.notificationSettings("resident",now).revision,null,{preparation:true,aftercare:true},now).ok,false);
 assert.equal(f.time.read("management",a,now),null);
 const before=h.customerView("customer-a",now).appointments;
 ok(h.deactivate("management",h.managementView("management",now).revision,a,now));
 assert.deepEqual(h.customerView("customer-a",now).appointments,before);
 assert.equal(h.managementReport("management","studio-operations-and-finance",now).dashboard.offboarding.outstanding,2);
});

test("GB-03–07 same-ledger visitor, customer, artist and manager agree on accepted terms without broadening access",()=>{
 const {store:h,time}=createObservatoryPreview(),before=h.managementReport("management","studio-operations-and-finance",now);
 const hand=handoff(h),booked=h.acquireApproval("customer-a",hand,now);ok(booked);const id=booked.appointment.id;
 const rev=own(h).revision,other=h.customerView("customer-b",now),artistB=h.artistView("visiting",b,now);
 assert.equal(h.simulateDeposit("customer-b",rev,id,now).ok,false);
 assert.equal(h.simulateDeposit("management",rev,id,now).ok,false);
 assert.equal(h.appointmentChange("customer-b",rev,id,"cancel",now).ok,false);
 assert.equal(h.priceAction("visiting",rev,id,"propose",{id:"foreign-price",price},now).ok,false);
 assert.equal(h.priceAction("management",rev,id,"propose",{id:"manager-price",price},now).ok,false);
 assert.equal(h.artistView("management",a,now),null);assert.equal(time.read("management",a,now),null);
 assert.equal(h.managementCaseHistory("management",id,"booking-support",now),null);
 assert.deepEqual(h.customerView("customer-b",now),other);
 assert.deepEqual(h.artistView("visiting",b,now),artistB);
 assert.equal(own(h).revision,rev);
 ok(h.simulateDeposit("customer-a",rev,id,now));
 const customer=own(h).appointments.find(r=>r.id===id),artist=h.artistView("resident",a,now).appointments.find(r=>r.id===id);
 assert.equal(customer.status,"confirmed");assert.deepEqual(artist.session,customer.session);assert.deepEqual(artist.finalPrice,customer.finalPrice);assert.deepEqual(artist.creditedDeposit,customer.creditedDeposit);
 assert.equal(h.paymentView("customer-a",id,now).receipt.amount.minor,5000);
 for(const ref of ["anonymous","customer-b","resident","visiting","management","guest-checkout"])assert.equal(h.paymentView(ref,id,now),null);
 assert.ok(h.notificationView("customer-a",now).some(n=>n.bookingId===id));
 assert.ok(h.notificationView("resident",now).some(n=>n.bookingId===id));
 for(const ref of ["anonymous","customer-b","visiting","management","guest-checkout"])assert.ok(!h.notificationView(ref,now).some(n=>n.bookingId===id));
 const finance=h.managementReport("management","studio-operations-and-finance",now),statement=h.artistStatement("resident",a,"artist-finance",now);
 assert.equal(finance.finance.agreedAppointmentValue.minor,before.finance.agreedAppointmentValue.minor+16000);
 assert.equal(finance.finance.creditedDeposits.minor,before.finance.creditedDeposits.minor+5000);
 assert.equal(statement.creditedDeposits.minor,5000);assert.equal(h.artistStatement("visiting",b,"artist-finance",now).creditedDeposits.minor,0);
 const granted=h.managementCaseHistory("management",a+"-appointment","booking-support",now);
 assert.equal(granted.cases.length,2);assert.ok(!granted.cases.some(c=>c.id===id));
 assert.doesNotMatch(JSON.stringify(granted),/demo-client|example\.invalid|Abstract botanical study|fixture-charge|sample-support-a/);
 assert.doesNotMatch(JSON.stringify(h.visitorDirectory(now)),/demo-client|example\.invalid|fixture-charge|sample-support-a/);
 ok(h.appointmentChange("customer-a",own(h).revision,id,"cancel",now));
 assert.equal(h.managementReport("management","studio-operations-and-finance",now).reviewIntents.cancellation,1);
 assert.deepEqual(own(h).appointments.find(r=>r.id===id),customer);
 ok(h.deactivate("management",h.managementView("management",now).revision,a,now));
 assert.equal(h.artistView("resident",a,now),null);assert.equal(h.artistStatement("resident",a,"artist-finance",now),null);assert.deepEqual(h.notificationView("resident",now),[]);
 assert.ok(!h.visitorDirectory(now).some(p=>p.artistSlug===slug));assert.ok(h.visitorDirectory(now).some(p=>p.artistSlug==="sample-artist-2"));
 assert.deepEqual(own(h).appointments.find(r=>r.id===id),customer);assert.equal(h.paymentView("customer-a",id,now).receipt.amount.minor,5000);
 assert.equal(h.managementReport("management","studio-operations-and-finance",now).dashboard.offboarding.outstanding,3);
 assert.equal(h.managementCaseHistory("management",a+"-appointment","booking-support",plus(60)),null);
 assert.equal(h.managementReport("management","studio-operations-and-finance",plus(1440)),null);assert.equal(h.customerView("customer-a",plus(1440)),null);
});
test("GB-08 final integrated synthetic engine timing sample with invariant checks",()=>{
 const samples={};const measure=(key,fn)=>{const t=performance.now(),r=fn(),ms=performance.now()-t;assert.ok(Number.isFinite(ms)&&ms>=0);(samples[key]??=[]).push(ms);return r;};
 for(let i=0;i<3;i++){
  const {store:h}=createObservatoryPreview();
  assert.equal(measure("directory",()=>h.visitorDirectory(now)).length,2);
  const c=measure("consultationToHandoff",()=>handoff(h));
  const r=measure("approvalCheckout",()=>h.acquireApproval("customer-a",c,now));ok(r);
  const id=r.appointment.id;ok(measure("deposit",()=>h.simulateDeposit("customer-a",own(h).revision,id,now)));
  assert.equal(measure("customerHistory",()=>own(h)).appointments.find(x=>x.id===id).status,"confirmed");
  assert.equal(measure("artistWorkspace",()=>h.artistView("resident",a,now)).appointments.find(x=>x.id===id).status,"confirmed");
  assert.equal(measure("artistStatement",()=>h.artistStatement("resident",a,"artist-finance",now)).creditedDeposits.minor,5000);
  assert.equal(measure("managementReport",()=>h.managementReport("management","studio-operations-and-finance",now)).finance.creditedDeposits.minor,5000);
  assert.equal(measure("authorizedCase",()=>h.managementCaseHistory("management",a+"-appointment","booking-support",now)).cases.length,2);
  assert.equal(measure("deniedCase",()=>h.managementCaseHistory("management",id,"booking-support",now)),null);
 }
 console.log("BLOOM_ENGINE "+JSON.stringify(Object.fromEntries(Object.entries(samples).map(([k,v])=>{v.sort((a,b)=>a-b);return [k,{samples:v.length,minMs:v[0],medianMs:v[1],maxMs:v[2]}];}))));
});
