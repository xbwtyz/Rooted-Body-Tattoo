import {test} from "node:test";
import assert from "node:assert/strict";
import {createGroveEnvironment,groveNow as now} from "../apps/web/src/demo/grove-preview.ts";
import {createTimePreview,sampleWindow} from "../apps/web/src/demo/time-preview.ts";
import {createTendingPreview} from "../apps/web/src/demo/tending-preview.ts";
import {groveDraft} from "../apps/web/src/domain/artist-grove.ts";
import {timeDraft} from "../apps/web/src/domain/time-garden.ts";
import {TendingHands} from "../apps/web/src/domain/tending-hands.ts";
import {SyntheticReservationLedger} from "../apps/web/src/domain/reservations.ts";
const a="demo-artist-a",b="demo-artist-b",slug="sample-artist-1",service="fixed-session";
function fixture(){const e=createGroveEnvironment(),time=createTimePreview(e.grove);return {...e,time,h:createTendingPreview(e.directory,time)};}
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
const search=(h,offering=service,mode="instant",duration=60)=>h.visitorAvailability(slug,offering,mode,duration,now,sampleWindow);
function profile(f,patch){const r=f.grove.read("resident",a,now);ok(f.grove.commit("resident",a,r.revision,{...groveDraft(r),...patch},now));}
function schedule(f,change){const r=f.time.read("resident",a,now),d=timeDraft(r);change(d);ok(f.time.commit("resident",a,r.revision,r.profileRevision,d,now));}
test("VP-01 directory and canonical aliases use live public catalog without raw identities",()=>{
 const f=fixture(),d=f.h.visitorDirectory(now);assert.equal(d.length,2);
 assert.equal(f.h.visitorLink("former-artist-1",service,now).path,"/book/sample-artist-1/fixed-session");
 const raw=JSON.stringify(d);for(const privateText of ["demo-account","demo-artist","deposit","customerId","occupied","hourlyRate"])assert.ok(!raw.includes(privateText));
 assert.equal(f.h.visitorLink("../sample-artist-1",undefined,now).kind,"not-found");
 assert.equal(f.h.visitorLink("sample-artist-3",undefined,now).kind,"not-found");
 profile(f,{name:"Revised fictional artist"});assert.equal(f.h.visitorLink(slug,undefined,now).page.artistName,"Revised fictional artist");
 schedule(f,d=>{d.slug="new-artist-slug";});assert.equal(f.h.visitorLink(slug,service,now).path,"/book/new-artist-slug/fixed-session");
});
test("VP-01 hidden profiles, offerings and deactivation fail closed",()=>{
 const f=fixture();
 schedule(f,d=>{d.offerings[0].published=false;});
 assert.equal(f.h.visitorLink(slug,service,now).kind,"not-found");assert.equal(search(f.h).ok,false);
 schedule(f,d=>{d.offerings[0].published=true;d.offerings[0].enabled=false;});
 assert.equal(f.h.visitorLink(slug,service,now).kind,"unavailable");
 profile(f,{published:false});assert.equal(f.h.visitorDirectory(now).length,1);assert.equal(f.h.visitorLink(slug,undefined,now).kind,"not-found");
 profile(f,{published:true});ok(f.h.deactivate("management",0,a,now));
 assert.equal(f.h.visitorDirectory(now).length,1);assert.equal(search(f.h).ok,false);
 assert.equal(f.h.customerView("customer-a",now).appointments.length,1);
});
test("VP-02 fixed/custom selection validates exact duration and current modes; hides prices",()=>{
 const f=fixture();const fixed=search(f.h);ok(fixed);assert.equal(fixed.price,null);
 assert.equal(search(f.h,service,"instant",90).reason,"DURATION_NOT_ALLOWED");
 assert.equal(search(f.h,"custom-session","instant",75).reason,"DURATION_NOT_ALLOWED");
 profile(f,{publicPricing:true,bookingMode:"approval"});
 assert.equal(search(f.h).reason,"MODE_NOT_ALLOWED");
 const custom=search(f.h,"custom-session","approval",90);ok(custom);assert.equal(custom.price.minor,15000);
 assert.equal(search(f.h,service,"approval").price.minor,15000);
 profile(f,{publicPricing:false});assert.equal(search(f.h,"custom-session","approval",90).price,null);
});
test("VP-03 availability preserves accepted buffered occupancy, filters capacity and returns session times only",()=>{
 const f=fixture(),catalog=[a,b].map(id=>f.time.trustedRecord(id,now).catalog);
 const ledger=new SyntheticReservationLedger({catalog,intakeConfigs:[],requests:[],occupancy:[],now});
 const h=new TendingHands(f.directory,f.time,ledger,[],{resources:[{id:"chair",capacity:1}],rules:[{offeringId:a+"-fixed",needs:[{resourceId:"chair",units:1}]}],occupied:[{resourceId:"chair",units:1,range:{start:"2030-01-07T22:00:00.000Z",end:"2030-01-07T23:00:00.000Z"}}]},{[a+"-fixed"]:a},now);
 const result=search(h);ok(result);assert.ok(result.slots.length>0);assert.ok(result.slots.every(s=>Object.keys(s).sort().join(",")==="end,start"));
 assert.ok(!result.slots.some(s=>s.start==="2030-01-07T21:00:00.000Z"||s.start==="2030-01-07T23:00:00.000Z"));
 assert.ok(!result.slots.some(s=>s.start==="2030-01-07T19:30:00.000Z"));
 const before=search(f.h);ok(before);assert.ok(before.slots.some(s=>s.start==="2030-01-07T22:00:00.000Z"));
});
test("VP-03 stale candidate rejects after schedule or capacity revision, no reservation side effect",()=>{
 const f=fixture(),first=search(f.h);ok(first);assert.ok(first.slots.length);
 const check=r=>f.h.visitorCheck(slug,service,"instant",60,now,sampleWindow,r.version,r.slots[0]);
 const before=f.h.customerView("customer-a",now);ok(check(first));assert.deepEqual(f.h.customerView("customer-a",now),before);
 schedule(f,d=>{d.calendar.bufferAfter=30;});assert.equal(check(first).reason,"STALE_CANDIDATE");
 const second=search(f.h);ok(second);assert.ok(second.slots.length);
 ok(f.h.setCapacity("management",0,"shared-chair",3,now));assert.equal(check(second).reason,"STALE_CANDIDATE");
 assert.deepEqual(f.h.customerView("customer-a",now).appointments,before.appointments);
});
test("VP-03 current busy imports affect customer availability while requests never occupy time",()=>{
 const f=fixture(),first=search(f.h);ok(first);assert.ok(first.slots.length);
 const slot=first.slots[0];
 schedule(f,d=>{d.busy=[{id:"visitor-busy",range:slot}];});
 const after=search(f.h);ok(after);assert.ok(!after.slots.some(s=>s.start===slot.start));
 assert.equal(f.h.customerView("customer-a",now).requests.length,1);
 assert.equal(f.h.visitorAvailability(slug,service,"instant",60,now,{start:now,end:"2030-12-01T00:00:00.000Z"}).reason,"QUERY_TOO_WIDE");
});
