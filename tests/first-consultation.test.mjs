import {test} from "node:test";
import assert from "node:assert/strict";
import {createGroveEnvironment,groveNow as now} from "../apps/web/src/demo/grove-preview.ts";
import {createTimePreview,sampleWindow} from "../apps/web/src/demo/time-preview.ts";
import {createTendingPreview} from "../apps/web/src/demo/tending-preview.ts";
import {timeDraft} from "../apps/web/src/domain/time-garden.ts";
const a="demo-artist-a",b="demo-artist-b",slug="sample-artist-1",service="fixed-session";
function fixture(){const e=createGroveEnvironment(),time=createTimePreview(e.grove);return {...e,time,h:createTendingPreview(e.directory,time)};}
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
const own=h=>h.customerView("customer-a",now);
const artist=h=>h.artistView("resident",a,now);
const price={currency:"USD",minor:16000};
const session={start:"2030-01-07T22:00:00.000Z",end:"2030-01-07T23:00:00.000Z"};
const answers=[{fieldId:"concept",value:"Fictional fern"},{fieldId:"placement",value:"Sample arm"},{fieldId:"size",value:"Sample 5 cm"}];
const payload=h=>({artistSlug:slug,offeringSlug:service,durationMinutes:60,version:h.visitorVersion(slug,now),preferred:null,intakeRevision:h.visitorIntakeView(slug,now).revision,answers,mockReference:true});
function submit(h){const r=h.submitVisitorRequest("customer-a",own(h).revision,payload(h),now);ok(r);return r.requestId;}
function quote(h,id,offerId="sample-quote",amount=price,acceptanceMinutes=undefined){const v=artist(h),r=v.requests.find(r=>r.id===id);ok(h.requestAction("resident",v.revision,id,r.revision,"quote",{id:offerId,session,durationMinutes:60,price:amount,acceptanceMinutes},now));}
function accept(h,id){const v=own(h),r=v.requests.find(r=>r.id===id);const result=h.accept("customer-a",v.revision,id,r.revision,{offerId:r.offer.id,price:r.offer.price,session:r.offer.session},now);ok(result);}
function handoff(h,id,at=now){const v=h.customerView("customer-a",at),r=v.requests.find(r=>r.id===id);return h.prepareCheckoutHandoff("customer-a",v.revision,id,r.revision,at);}
const available=h=>h.visitorAvailability(slug,service,"approval",60,now,sampleWindow).slots;
test("VP-04 required intake, invalid budget, stale intake revision and unauthorized submission are rejected without mutation",()=>{
 const {h}=fixture(),before=own(h),p=payload(h);
 assert.equal(h.submitVisitorRequest("anonymous",0,p,now).reason,"DENIED");
 assert.equal(h.submitVisitorRequest("resident",0,p,now).reason,"DENIED");
 assert.equal(h.submitVisitorRequest("customer-a",0,{...p,answers:[]},now).reason,"REQUIRED_FIELD");
 assert.equal(h.submitVisitorRequest("customer-a",0,{...p,answers:[...answers,{fieldId:"budget",value:{currency:"USD",minor:-1}}]},now).reason,"INVALID_INTAKE");
 assert.equal(h.submitVisitorRequest("customer-a",0,{...p,intakeRevision:"wrong"},now).reason,"INVALID_INTAKE");
 assert.deepEqual(own(h),before);
});
test("VP-04 mock reference and budget validated; private details only in owning artist queue",()=>{
 const {h}=fixture(),p=payload(h),r=h.submitVisitorRequest("customer-a",0,{...p,answers:[...answers,{fieldId:"budget",value:{currency:"USD",minor:20000}}]},now);ok(r);
 const v=artist(h).requests.find(q=>q.id===r.requestId);assert.equal(v.referenceCount,1);assert.equal(v.intake.length,4);
 assert.ok(!("references" in v));assert.ok(!JSON.stringify(v).includes("references/"));
 assert.ok(!JSON.stringify(own(h)).includes("Fictional fern"));
 assert.ok(!h.customerView("customer-b",now).requests.some(q=>q.id===r.requestId));
 assert.ok(!h.artistView("visiting",b,now).requests.some(q=>q.id===r.requestId));
 assert.ok(!JSON.stringify(h.visitorDirectory(now)).includes("Fictional fern"));
});
test("VP-05 stale duplicate submit and preferred-time revalidation preserve existing occupancy",()=>{
 const f=fixture(),{h}=f,p=payload(h),before=available(h),old=own(h).appointments;
 const r=h.submitVisitorRequest("customer-a",0,{...p,preferred:before[0]},now);ok(r);
 assert.equal(h.submitVisitorRequest("customer-a",0,p,now).reason,"STALE_WORKSPACE");
 assert.deepEqual(available(h),before);assert.deepEqual(own(h).appointments,old);
 const t=f.time.read("resident",a,now),d=timeDraft(t);d.busy=[{id:"busy",range:before[0]}];ok(f.time.commit("resident",a,t.revision,t.profileRevision,d,now));
 assert.equal(h.submitVisitorRequest("customer-a",1,{...payload(h),preferred:before[0]},now).reason,"STALE_CANDIDATE");
});
test("VP-05 artist owns review and counteroffer; customer cannot accept outdated quote",()=>{
 const {h}=fixture(),id=submit(h),v=artist(h),r=v.requests.find(r=>r.id===id);
 assert.equal(h.requestAction("visiting",v.revision,id,r.revision,"review",null,now).reason,"DENIED");
 ok(h.requestAction("resident",v.revision,id,r.revision,"review",null,now));
 quote(h,id);const original=own(h).requests.find(r=>r.id===id);
 quote(h,id,"counter-quote",{currency:"USD",minor:17000});
 const current=own(h).requests.find(r=>r.id===id);
 assert.equal(h.accept("customer-a",own(h).revision,id,current.revision,{offerId:original.offer.id,price:original.offer.price,session},now).reason,"TERMS_MISMATCH");
 assert.equal(h.accept("customer-b",own(h).revision,id,current.revision,{offerId:current.offer.id,price:current.offer.price,session},now).reason,"DENIED");
 accept(h,id);assert.equal(own(h).requests.find(r=>r.id===id).offer.price.minor,17000);
});
test("VP-06 accepted quote yields exact read-only CAS contract; tampering and foreign owner denied",()=>{
 const {h}=fixture(),before=available(h),appointments=own(h).appointments,id=submit(h);
 assert.equal(handoff(h,id).reason,"OFFER_NOT_ACCEPTED");quote(h,id);accept(h,id);
 const result=handoff(h,id);ok(result);const contract=result.handoff;
 assert.equal(contract.requestId,id);assert.equal(contract.acceptedPrice.minor,16000);assert.equal(contract.offerId,"sample-quote");
 ok(h.validateCheckoutHandoff("customer-a",contract,now));
 assert.equal(h.validateCheckoutHandoff("customer-b",contract,now).reason,"DENIED");
 assert.equal(h.validateCheckoutHandoff("customer-a",{...contract,acceptedPrice:{currency:"USD",minor:1}},now).reason,"STALE_HANDOFF");
 assert.deepEqual(available(h),before);assert.deepEqual(own(h).appointments,appointments);
 ok(h.setCapacity("management",own(h).revision,"shared-chair",3,now));
 assert.equal(h.validateCheckoutHandoff("customer-a",contract,now).reason,"STALE_WORKSPACE");
});
test("VP-06 expiry, calendar revision and deactivation invalidate accepted checkout handoff without occupation",()=>{
 const f=fixture(),{h}=f,id=submit(h);quote(h,id,"sample-quote",price,5);accept(h,id);const c=handoff(h,id);ok(c);
 const future=new Date(Date.parse(now)+5*60000).toISOString();
 assert.equal(h.validateCheckoutHandoff("customer-a",c.handoff,future).reason,"OFFER_EXPIRED");
 const t=f.time.read("resident",a,now),d=timeDraft(t);d.calendar.bufferAfter=30;ok(f.time.commit("resident",a,t.revision,t.profileRevision,d,now));
 assert.equal(h.validateCheckoutHandoff("customer-a",c.handoff,now).ok,false);
 const old=own(h).appointments;ok(h.deactivate("management",own(h).revision,a,now));assert.equal(handoff(h,id).ok,false);assert.deepEqual(own(h).appointments,old);
});
test("VP-06 resource need change invalidates prior handoff without deleting accepted quote",()=>{
 const {h}=fixture(),id=submit(h);quote(h,id);accept(h,id);
 const r=own(h).requests.find(r=>r.id===id),first=handoff(h,id);ok(first);
 ok(h.setNeed("resident",own(h).revision,a,a+"-fixed","shared-chair",2,now));
 assert.equal(h.validateCheckoutHandoff("customer-a",first.handoff,now).ok,false);
 assert.deepEqual(own(h).requests.find(q=>q.id===id),r);
});
