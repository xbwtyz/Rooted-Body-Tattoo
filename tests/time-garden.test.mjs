import {test} from "node:test";
import assert from "node:assert/strict";
import {createGrovePreview,groveNow} from "../apps/web/src/demo/grove-preview.ts";
import {createTimePreview,sampleWindow,sampleBusy} from "../apps/web/src/demo/time-preview.ts";
import {timeDraft} from "../apps/web/src/domain/time-garden.ts";
import {groveDraft} from "../apps/web/src/domain/artist-grove.ts";
import {revalidateOfferingCandidate} from "../apps/web/src/domain/offerings.ts";
const a="demo-artist-a",b="demo-artist-b",now=groveNow;
function fixture(){const g=createGrovePreview(),t=createTimePreview(g);return {g,t};}
const read=t=>t.read("resident",a,now);
const edit=t=>timeDraft(read(t));
const commit=(t,d)=>t.commit("resident",a,read(t).revision,read(t).profileRevision,d,now);
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
test("session and cross-owner gates protect schedule, service, links and availability",()=>{
 const {t}=fixture();for(const ref of ["anonymous","management","cross-artist","inactive","demo-account-a",{kind:"artist"}]){
  const id=ref==="cross-artist"?b:a;
  assert.equal(t.read(ref,id,now),null);assert.equal(t.link(ref,id,now),null);assert.equal(t.availability(ref,id,now,a+"-fixed","instant",60,sampleWindow),null);
  assert.equal(t.commit(ref,id,0,0,edit(t),now).ok,false);
 }
});
test("resident and visiting artist schedule edits are isolated",()=>{
 const {t}=fixture();const r=t.read("visiting",b,now),d=timeDraft(r);d.calendar.bufferAfter=45;
 ok(t.commit("visiting",b,0,0,d,now));assert.equal(t.read("visiting",b,now).catalog.calendar.bufferAfter,45);assert.equal(read(t).revision,0);
});
test("weekly windows, timezone and buffers use existing validator and atomic review",()=>{
 const {t}=fixture(),d=edit(t),before=read(t);
 d.calendar.weekly.push({weekday:2,startMinute:600,endMinute:720});d.calendar.bufferBefore=30;d.calendar.timeZone="America/New_York";
 ok(t.review("resident",a,0,0,d,now));assert.deepEqual(read(t),before);ok(commit(t,d));
 assert.equal(read(t).catalog.calendar.weekly.length,2);assert.equal(read(t).catalog.calendar.bufferBefore,30);assert.equal(read(t).catalog.calendar.timeZone,"America/New_York");
});
test("invalid time zone, inverted hours, duplicate exceptions and invalid notice roll back",()=>{
 const {t}=fixture(),before=read(t);
 for(const patch of [{timeZone:"not-a-zone"},{weekly:[{weekday:1,startMinute:700,endMinute:600}]},{exceptions:[{date:"2030-01-07",windows:[]},{date:"2030-01-07",windows:[]}]},{minimumNotice:999999999},{startIncrement:0}]){
  const d=edit(t);Object.assign(d.calendar,patch);assert.equal(commit(t,d).ok,false);assert.deepEqual(read(t),before);
 }
});
test("day off and conflicting imported busy flag immutable accepted appointment",()=>{
 const {t}=fixture(),before=read(t),d=edit(t);
 assert.deepEqual(before.conflicts,[]);
 d.calendar.exceptions=[{date:"2030-01-07",windows:[]}];d.busy=[sampleBusy];
 const review=t.review("resident",a,0,0,d,now);ok(review);assert.deepEqual(review.record.conflicts,[before.appointments[0].id]);assert.deepEqual(read(t),before);
 ok(commit(t,d));assert.deepEqual(read(t).appointments,before.appointments);assert.deepEqual(read(t).conflicts,[before.appointments[0].id]);
 assert.equal(t.availability("resident",a,now,a+"-fixed","instant",60,sampleWindow).slots.length,0);
});
test("busy intervals remove availability without recomputing accepted occupation",()=>{
 const {t}=fixture(),before=read(t);const initial=t.availability("resident",a,now,a+"-fixed","instant",60,sampleWindow);ok(initial);
 const d=edit(t);d.busy=[{id:"busy",range:{start:"2030-01-07T21:00:00.000Z",end:"2030-01-08T02:00:00.000Z"}}];ok(commit(t,d));
 const next=t.availability("resident",a,now,a+"-fixed","instant",60,sampleWindow);ok(next);assert.ok(next.slots.length<initial.slots.length);assert.deepEqual(read(t).appointments,before.appointments);
});
test("invalid busy range and caller-supplied artist or appointment data cannot mutate",()=>{
 const {t}=fixture(),d=edit(t),before=read(t);
 for(const input of [{...d,appointments:[]},{...d,calendar:{...d.calendar,artistId:b}},{...d,busy:[{...sampleBusy,artistId:b}]},{...d,busy:[{id:"bad",range:{start:sampleBusy.range.end,end:sampleBusy.range.start}}]}]){
 assert.equal(commit(t,input).ok,false);assert.deepEqual(read(t),before);}
});
test("defined and custom offering settings reuse price and mode qualification",()=>{
 const {t}=fixture(),d=edit(t);d.offerings[0].priceMinor=20000;d.offerings[0].durationMinutes=90;d.offerings[1].priceMinor=12000;
 ok(commit(t,d));const r=t.availability("resident",a,now,a+"-custom","approval",90,sampleWindow);ok(r);assert.equal(r.selection.price.amount.minor,18000);
 assert.equal(t.availability("resident",a,now,a+"-fixed","instant",60,sampleWindow).reason,"DURATION_NOT_ALLOWED");
});
test("disabled and hidden offerings, custom disabled and hidden prices use existing link projection",()=>{
 const {t}=fixture(),d=edit(t);d.offerings[0].enabled=false;d.calendar.customDuration=null;ok(commit(t,d));
 assert.equal(t.link("resident",a,now).page.offerings.length,0);
 assert.equal(t.link("resident",a,now,undefined,"fixed-session").kind,"unavailable");
 const next=edit(t);next.offerings[0].published=false;ok(commit(t,next));
 assert.equal(t.link("resident",a,now,undefined,"fixed-session").kind,"not-found");
});
test("artist rename reserves historical slug and redirects only own matching offering",()=>{
 const {t}=fixture(),d=edit(t);d.slug="new-artist";ok(commit(t,d));
 assert.deepEqual(t.link("resident",a,now,"sample-artist-1","fixed-session"),{kind:"redirect",path:"/book/new-artist/fixed-session"});
 assert.equal(t.link("resident",a,now,"sample-artist-2").kind,"not-found");
 for(const slug of ["sample-artist-2","former-artist-2","sample-artist-1","https://bad"]){const x=edit(t);x.slug=slug;assert.equal(commit(t,x).ok,false);}
});
test("profile edits update link name, pricing and publication and invalidate stale time drafts",()=>{
 const {g,t}=fixture(),old=edit(t),r=g.read("resident",a,now);
 ok(g.commit("resident",a,0,{...groveDraft(r),name:"Updated",publicPricing:true},now));
 assert.equal(t.commit("resident",a,0,0,old,now).reason,"STALE_REVISION");
 assert.equal(t.link("resident",a,now).page.artistName,"Updated");assert.equal(t.link("resident",a,now).page.offerings[0].price.money.minor,10000);
 ok(g.commit("resident",a,1,{...groveDraft(g.read("resident",a,now)),published:false},now));assert.equal(t.link("resident",a,now).kind,"not-found");
});
test("stale time revision and cross-offering edits cannot overwrite committed state",()=>{
 const {t}=fixture(),d=edit(t);ok(t.commit("resident",a,0,0,d,now));assert.equal(t.commit("resident",a,0,0,d,now).reason,"STALE_REVISION");
 const x=edit(t);x.offerings[0].id=b+"-fixed";assert.equal(commit(t,x).ok,false);assert.equal(read(t).revision,1);
});
test("calendar and offering revisions invalidate old prepared selection",()=>{
 const {t}=fixture(),old=t.availability("resident",a,now,a+"-fixed","instant",60,sampleWindow);ok(old);assert.ok(old.slots.length);
 const d=edit(t);d.calendar.bufferAfter=30;ok(commit(t,d));
 const current=read(t);
 assert.equal(revalidateOfferingCandidate([current.catalog],{artistId:a,offeringId:a+"-fixed",mode:"instant",durationMinutes:60},now,sampleWindow,[],old.selection,old.slots[0]).reason,"STALE_OFFERING");
});
test("detached snapshots and fresh sessions do not persist changes",()=>{
 const {t}=fixture(),r=read(t);r.appointments[0].session.start="bad";r.catalog.slug="bad";assert.notEqual(read(t).catalog.slug,"bad");assert.notEqual(read(t).appointments[0].session.start,"bad");assert.equal(read(fixture().t).revision,0);
});
