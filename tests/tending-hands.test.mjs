import {test} from "node:test";
import assert from "node:assert/strict";
import {createGroveEnvironment,groveNow} from "../apps/web/src/demo/grove-preview.ts";
import {createTimePreview} from "../apps/web/src/demo/time-preview.ts";
import {createTendingPreview} from "../apps/web/src/demo/tending-preview.ts";
import {timeDraft} from "../apps/web/src/domain/time-garden.ts";
const a="demo-artist-a",b="demo-artist-b",now=groveNow;
function fixture(){const e=createGroveEnvironment(),time=createTimePreview(e.grove);return {...e,time,h:createTendingPreview(e.directory,time)};}
const view=h=>h.artistView("resident",a,now);
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
const q={id:"quote-a",session:{start:"2030-01-07T22:00:00.000Z",end:"2030-01-07T23:00:00.000Z"},durationMinutes:60,price:{currency:"USD",minor:16000}};
const quote=h=>{const v=view(h),r=v.requests[0];return h.requestAction("resident",v.revision,r.id,r.revision,"quote",q,now);};
const accept=h=>{const v=h.customerView("customer-a",now),r=v.requests[0];return h.accept("customer-a",v.revision,r.id,r.revision,{offerId:r.offer.id,price:r.offer.price,session:r.offer.session},now);};
test("only verified artist can see own requests, intake, appointments and minimal customer projection",()=>{
 const {h}=fixture(),v=view(h);assert.equal(v.requests.length,1);assert.equal(v.appointments.length,1);
 assert.deepEqual(Object.keys(v.appointments[0].customer),["reference"]);assert.ok(!("references" in v.requests[0]));
 assert.equal(h.artistView("visiting",a,now),null);assert.equal(h.artistView("management",a,now),null);assert.equal(h.artistView("customer-a",a,now),null);
 assert.equal(h.artistView("cross-artist",b,now),null);assert.equal(h.artistView("visiting",b,now).requests[0].id,b+"-request");
});
test("review, quote, counteroffer and explicit customer acceptance never reserve time",()=>{
 const {h}=fixture(),v=view(h),before=v.appointments,r=v.requests[0];
 ok(h.requestAction("resident",0,r.id,r.revision,"review",null,now));ok(quote(h));
 const offered=view(h).requests[0];ok(h.requestAction("resident",2,r.id,offered.revision,"quote",{...q,id:"counter",price:{currency:"USD",minor:17000}},now));
 assert.equal(h.accept("customer-a",3,r.id,view(h).requests[0].revision,{offerId:"quote-a",price:q.price,session:q.session},now).reason,"TERMS_MISMATCH");
 ok(accept(h));assert.ok(view(h).requests[0].offer.acceptedAt);assert.deepEqual(view(h).appointments,before);
});
test("artist or other customer cannot accept quote, management cannot issue quote",()=>{
 const {h}=fixture();ok(quote(h));const r=view(h).requests[0],terms={offerId:r.offer.id,price:r.offer.price,session:r.offer.session};
 for(const ref of ["resident","visiting","management","customer-b","anonymous"])assert.equal(h.accept(ref,1,r.id,r.revision,terms,now).ok,false);
 assert.equal(h.requestAction("management",1,r.id,r.revision,"quote",{...q,id:"other"},now).ok,false);
 assert.equal(view(h).revision,1);
});
test("stale workspace and request revisions reject mutations; decline is explicit",()=>{
 const {h}=fixture(),r=view(h).requests[0];assert.equal(h.requestAction("resident",9,r.id,r.revision,"review",null,now).reason,"STALE_WORKSPACE");
 assert.equal(h.requestAction("resident",0,r.id,999,"review",null,now).reason,"STALE_REQUEST");
 ok(h.requestAction("resident",0,r.id,r.revision,"decline",null,now));assert.deepEqual(view(h).requests,[]);assert.equal(h.customerView("customer-a",now).requests[0].status,"declined");
});
test("schedule change revalidates quote acceptance against current catalog",()=>{
 const {h,time}=fixture();ok(quote(h));const t=time.read("resident",a,now),d=timeDraft(t);d.calendar.exceptions=[{date:"2030-01-07",windows:[]}];
 ok(time.commit("resident",a,t.revision,t.profileRevision,d,now));assert.equal(accept(h).ok,false);assert.equal(view(h).requests[0].offer.acceptedAt,null);
});
test("management capacity cannot reduce below simultaneous accepted uses",()=>{
 const {h}=fixture(),before=view(h).appointments;assert.equal(h.setCapacity("resident",0,"shared-chair",3,now).ok,false);
 assert.equal(h.setCapacity("management",0,"shared-chair",1,now).reason,"RESOURCE_CONFLICT");
 ok(h.setCapacity("management",0,"shared-chair",3,now));assert.equal(h.managementView("management",now).resources[0].capacity,3);assert.deepEqual(view(h).appointments,before);
});
test("artists configure own service resource needs; management and other artists cannot substitute",()=>{
 const {h}=fixture();for(const ref of ["management","visiting","anonymous"])assert.equal(h.setNeed(ref,0,a,a+"-fixed","shared-chair",2,now).ok,false);
 assert.equal(h.setNeed("resident",0,a,b+"-fixed","shared-chair",1,now).ok,false);
 assert.equal(h.setNeed("resident",0,a,a+"-fixed","shared-chair",3,now).ok,false);
 ok(h.setNeed("resident",0,a,a+"-fixed","shared-chair",2,now));assert.equal(view(h).rules.find(r=>r.offeringId===a+"-fixed").needs[0].units,2);
 assert.equal(h.artistView("visiting",b,now).rules.find(r=>r.offeringId===b+"-fixed").needs[0].units,1);
});
test("resource conflict blocks quote even when own schedule permits it",()=>{
 const {h,time}=fixture();const t=time.read("resident",a,now);
 // Accepted own appointment blocks the original simultaneous window; quote after it succeeds.
 const bad={...q,session:t.appointments[0].session};const r=view(h).requests[0];
 assert.equal(h.requestAction("resident",0,r.id,r.revision,"quote",bad,now).ok,false);ok(quote(h));
});
test("price proposals leave agreed price unchanged until correct customer's explicit acceptance",()=>{
 const {h}=fixture(),r=view(h).appointments[0],p={id:"p",price:{currency:"USD",minor:17500}};
 assert.equal(h.priceAction("management",0,r.id,"propose",p,now).ok,false);
 assert.equal(h.priceAction("visiting",0,r.id,"propose",p,now).ok,false);
 ok(h.priceAction("resident",0,r.id,"propose",p,now));assert.equal(view(h).appointments[0].finalPrice.minor,15000);
 assert.equal(h.priceAction("customer-b",1,r.id,"accept",p,now).ok,false);
 assert.equal(h.priceAction("customer-a",1,r.id,"accept",{...p,price:{currency:"USD",minor:1}},now).ok,false);
 ok(h.priceAction("customer-a",1,r.id,"accept",p,now));assert.equal(view(h).appointments[0].finalPrice.minor,17500);
 assert.deepEqual(view(h).appointments[0].session,r.session);
});
test("deactivation revokes workspace and flags outstanding records without deletion",()=>{
 const {h}=fixture(),before=h.customerView("customer-a",now);
 assert.equal(h.deactivate("resident",0,a,now).ok,false);ok(h.deactivate("management",0,a,now));
 assert.equal(view(h),null);assert.equal(h.artistView("visiting",b,now).appointments.length,1);
 assert.deepEqual(h.managementView("management",now).resolutionFlags.map(r=>r.id),[a+"-request",a+"-appointment"]);
 assert.deepEqual(h.customerView("customer-a",now).appointments,before.appointments);
});
test("returned projections are detached and fresh fixture resets state",()=>{
 const {h}=fixture(),v=view(h);v.requests[0].intake[0].value="tampered";v.appointments[0].finalPrice.minor=0;
 assert.notEqual(view(h).requests[0].intake[0].value,"tampered");assert.equal(view(h).appointments[0].finalPrice.minor,15000);
 ok(quote(h));assert.equal(view(fixture().h).requests[0].offer,null);
});
