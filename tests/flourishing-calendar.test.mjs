import {test} from "node:test";
import {performance} from "node:perf_hooks";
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
import {ArtistGrove,groveDraft} from "../apps/web/src/domain/artist-grove.ts";
import {TrustedIdentityDirectory} from "../apps/web/src/domain/trusted-identity.ts";
import {TendingHands} from "../apps/web/src/domain/tending-hands.ts";
import {SyntheticReservationLedger} from "../apps/web/src/domain/reservations.ts";
import {sampleWindow} from "../apps/web/src/demo/time-preview.ts";
const future=minutes=>new Date(Date.parse(now)+minutes*60000).toISOString();
test("FC-02 resident and visiting artists cannot edit across workspace boundaries",()=>{
 const f=fixture(),aRecord=f.grove.read("resident",a,now),bRecord=f.grove.read("visiting",b,now),draft=groveDraft(bRecord);
 assert.equal(f.grove.commit("resident",b,0,draft,now).ok,false);
 assert.equal(f.time.commit("management",a,0,0,timeDraft(f.time.read("resident",a,now)),now).ok,false);
 assert.equal(f.h.setNeed("resident",0,b,b+"-fixed","shared-chair",1,now).ok,false);
 assert.deepEqual(f.grove.read("resident",a,now),aRecord);
 assert.deepEqual(f.grove.read("visiting",b,now),bRecord);
});
test("FC-03 profile and schedule edits propagate while historical appointment terms remain intact",()=>{
 const f=fixture(),before=view(f.h).appointments,profile=f.grove.read("resident",a,now);
 ok(f.grove.commit("resident",a,0,{...groveDraft(profile),name:"New sample name",publicPricing:true},now));
 const t=f.time.read("resident",a,now),edit=timeDraft(t);
 edit.calendar.bufferAfter=60;edit.calendar.exceptions=[{date:"2030-01-07",windows:[]}];
 ok(f.time.commit("resident",a,t.revision,t.profileRevision,edit,now));
 assert.equal(f.time.link("resident",a,now).page.artistName,"New sample name");
 assert.equal(view(f.h).conflicts.length,1);assert.deepEqual(view(f.h).appointments,before);
 assert.equal(f.h.requestAction("resident",0,a+"-request",1,"quote",q,now).ok,false);
});
test("FC-04 expiry boundary removes actionable quote but retains customer record",()=>{
 const {h}=fixture(),r=view(h).requests[0],before=view(h).appointments;
 ok(h.requestAction("resident",0,r.id,r.revision,"quote",{...q,acceptanceMinutes:5},now));
 assert.equal(h.artistView("resident",a,future(4)).requests.length,1);
 assert.equal(h.artistView("resident",a,future(5)).requests.length,0);
 const expired=h.customerView("customer-a",future(5)).requests[0];
 assert.equal(expired.status,"expired");assert.equal(expired.offer.price.minor,q.price.minor);
 assert.equal(h.accept("customer-a",1,r.id,expired.revision,{offerId:expired.offer.id,price:expired.offer.price,session:expired.offer.session},future(5)).reason,"OFFER_EXPIRED");
 assert.equal(h.customerView("customer-a",future(5)).revision,1);
 assert.deepEqual(h.artistView("resident",a,future(5)).appointments,before);
});
test("FC-04 accepted but unreserved offer expires without occupying time",()=>{
 const {h}=fixture(),r=view(h).requests[0],before=view(h).appointments;
 ok(h.requestAction("resident",0,r.id,r.revision,"quote",{...q,acceptanceMinutes:5},now));ok(accept(h));
 const expired=h.customerView("customer-a",future(5)).requests[0];
 assert.equal(expired.status,"expired");assert.equal(expired.offer.acceptedAt,now);
 assert.deepEqual(h.artistView("resident",a,future(5)).appointments,before);
});
test("FC-05 shared resource seed rejects concurrent overcommit rather than deleting accepted allocations",()=>{
 const f=fixture(),catalog=[a,b].map(id=>f.time.trustedRecord(id,now).catalog);
 const ledger=new SyntheticReservationLedger({catalog,intakeConfigs:[],requests:[],occupancy:[],now});
 const occupied=[0,1].map(()=>({resourceId:"chair",units:1,range:q.session}));
 assert.throws(()=>new TendingHands(f.directory,f.time,ledger,[],{resources:[{id:"chair",capacity:1}],rules:[],occupied},{},now),/INVALID_TENDING_SEED/);
 assert.doesNotThrow(()=>new TendingHands(f.directory,f.time,ledger,[],{resources:[{id:"chair",capacity:2}],rules:[],occupied},{},now));
});
test("FC-05 future resource requirement change leaves accepted terms and allocation protection intact",()=>{
 const {h}=fixture(),before=view(h).appointments;ok(h.setNeed("resident",0,a,a+"-fixed","shared-chair",0,now));
 assert.equal(h.setCapacity("management",1,"shared-chair",1,now).reason,"RESOURCE_CONFLICT");
 assert.deepEqual(view(h).appointments,before);assert.equal(h.managementView("management",now).resources[0].capacity,2);
});
test("FC-06 customer and management projections omit intake, contact and raw receipts",()=>{
 const {h}=fixture(),cv=h.customerView("customer-a",now),m=h.managementView("management",now);
 assert.equal(cv.requests.length,1);assert.equal(cv.appointments.length,1);
 assert.ok(!("intake" in cv.requests[0])&&!JSON.stringify(cv).includes("client-b@example.invalid"));
 for(const key of ["requests","appointments","receipts","customers","intake"])assert.ok(!(key in m));
 assert.ok(!("receipts" in view(h).appointments[0])&&!JSON.stringify(view(h)).includes("@example.invalid"));
});
test("FC-07 offboarding excludes expired offers and preserves the accepted appointment",()=>{
 const {h}=fixture(),r=view(h).requests[0];ok(h.requestAction("resident",0,r.id,r.revision,"quote",{...q,acceptanceMinutes:5},now));
 const before=h.customerView("customer-a",future(5)).appointments;
 ok(h.deactivate("management",1,a,future(5)));
 assert.deepEqual(h.managementView("management",future(5)).resolutionFlags.map(x=>x.id),[a+"-appointment"]);
 assert.equal(h.artistView("resident",a,future(5)),null);
 assert.deepEqual(h.customerView("customer-a",future(5)).appointments,before);
});
test("FC-07 reentrant workspace mutation aborts stale outer offboarding",()=>{
 const base=fixture(),seed=base.directory.snapshot();let hook;
 const refs={management:"subject-manager",resident:"subject-demo-artist-a",visiting:"subject-demo-artist-b"};
 const directory=new TrustedIdentityDirectory(seed,{verify(ref){if(!Object.hasOwn(refs,ref))return null;hook?.(ref);return {subject:refs[ref],email:"fixture@example.invalid",emailVerified:true,issuedAt:now,expiresAt:future(1440),sessionId:ref,purpose:"session",targetId:null};}});
 const grove=new ArtistGrove([base.grove.read("resident",a,now),base.grove.read("visiting",b,now)],directory,now);
 const time=createTimePreview(grove),h=createTendingPreview(directory,time);let calls=0;
 hook=ref=>{if(ref==="management"&&++calls===2)ok(h.setNeed("resident",0,a,a+"-fixed","shared-chair",2,now));};
 assert.equal(h.deactivate("management",0,a,now).reason,"STALE_IDENTITY");
 hook=undefined;assert.equal(directory.snapshot().revision,0);assert.equal(view(h).revision,1);assert.equal(view(h).rules.find(x=>x.offeringId===a+"-fixed").needs[0].units,2);
 ok(h.deactivate("management",1,a,now));assert.equal(view(h),null);assert.equal(h.managementView("management",now).revision,2);
});
test("FC-07 directory precommit guard failure and reentrant revision change preserve authority CAS",()=>{
 const f=fixture();
 assert.equal(f.directory.deactivateArtist(0,now,"management",a,()=>false).reason,"STALE_IDENTITY");
 assert.equal(f.directory.snapshot().revision,0);
 assert.equal(f.directory.deactivateArtist(0,now,"management",a,()=>{ok(f.directory.deactivateArtist(0,now,"management",b));return true;}).reason,"STALE_IDENTITY");
 assert.equal(f.directory.snapshot().revision,1);assert.ok(view(f.h));assert.equal(f.h.artistView("visiting",b,now),null);
});
test("FC-08 measured synthetic engine and workspace paths",()=>{
 const f=fixture();
 function stats(fn,n=5){fn();const samples=[];for(let i=0;i<n;i++){const start=performance.now();fn();samples.push(performance.now()-start);}samples.sort((a,b)=>a-b);return {samples:n,minMs:samples[0],medianMs:samples[Math.floor(n/2)],maxMs:samples.at(-1)};}
 const profile=stats(()=>assert.ok(f.grove.read("resident",a,now)));
 const schedule=stats(()=>assert.ok(f.time.read("resident",a,now)));
 const workspace=stats(()=>assert.ok(view(f.h)));
 const availability=stats(()=>ok(f.time.availability("resident",a,now,a+"-fixed","instant",60,sampleWindow)));
 const denied=stats(()=>assert.equal(f.h.artistView("management",a,now),null));
 const writeSamples=[];for(let i=0;i<3;i++){const fresh=fixture(),r=view(fresh.h).requests[0],start=performance.now();ok(fresh.h.requestAction("resident",0,r.id,r.revision,"quote",q,now));writeSamples.push(performance.now()-start);}
 writeSamples.sort((a,b)=>a-b);const quote={samples:3,minMs:writeSamples[0],medianMs:writeSamples[1],maxMs:writeSamples[2]};
 const report={profile,schedule,workspace,availability,denied,quote};
 for(const v of Object.values(report))assert.ok(Number.isFinite(v.minMs)&&v.minMs>=0&&v.minMs<=v.medianMs&&v.medianMs<=v.maxMs);
 console.log("FLOURISHING_ENGINE "+JSON.stringify(report));
});
