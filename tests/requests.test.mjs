import {test} from "node:test";
import assert from "node:assert/strict";
import {validateIntake,isIntakeConfig} from "../apps/web/src/domain/intake.ts";
import {submitRequest,reviewRequest,issueOffer,acceptOffer,expireOffer,isAppointmentRequest,artistQueueSummary,DEFAULT_OFFER_ACCEPTANCE_MINUTES} from "../apps/web/src/domain/requests.ts";
import {decide} from "../apps/web/src/domain/authorization.ts";
import {catalog,artistRecord,custom,customRequest,guestRecord} from "./fixtures/offerings.ts";
import {calendar,query,busy} from "./fixtures/calendar.ts";
import {resident,customer,client,artistA,artistB,manager,anon} from "./fixtures/studio.ts";
import {intakeConfig,intake,requestInput,quote} from "./fixtures/requests.ts";
const now=query.now, later="2030-01-07T00:01:00.000Z";
const fail=reason=>({ok:false,reason});
const unwrap=r=>{assert.equal(r.ok,true,JSON.stringify(r));assert.ok(isAppointmentRequest(r.request));return r.request;};
const submit=(input=requestInput,p=client,c=customer,conf=intakeConfig,cat=catalog,occ=[])=>submitRequest(cat,conf,p,c,input,now,occ);
const fresh=()=>unwrap(submit());
const issued=(r=fresh(),proposal=quote,cat=catalog,occ=[])=>issueOffer(r,artistA,cat,r.revision,now,proposal,occ);
const offer=()=>unwrap(issued());
const terms=r=>({offerId:r.offer.id,price:r.offer.price,session:r.offer.candidate.session});
const accept=(r=offer(),input=terms(r),p=client,cat=catalog,occ=[],time=later)=>acceptOffer(r,p,customer,cat,r.revision,time,input,occ);
test("intake config requires approved base fields without inventing requiredness",()=>{
 assert.ok(isIntakeConfig(intakeConfig));assert.ok(isIntakeConfig({...intakeConfig,studioFields:intakeConfig.studioFields.map(f=>({...f,required:false}))}));
 assert.equal(isIntakeConfig({...intakeConfig,studioFields:intakeConfig.studioFields.slice(1)}),false);
 assert.equal(isIntakeConfig({...intakeConfig,artistFields:[intakeConfig.studioFields[0]]}),false);
});
test("intake rejects missing required, duplicate, unknown, wrong revision and malformed answers",()=>{
 assert.deepEqual(validateIntake(intakeConfig,"request-a",{...intake,answers:[]}),fail("REQUIRED_FIELD"));
 for(const v of [{...intake,revision:"old"},{...intake,answers:[...intake.answers,intake.answers[0]]},{...intake,answers:[...intake.answers,{fieldId:"unknown",value:"x"}]},{...intake,answers:[...intake.answers,{fieldId:"budget",value:"123"}]},{...intake,answers:new Array(1)}])assert.deepEqual(validateIntake(intakeConfig,"request-a",v),fail("INVALID_INTAKE"));
});
test("artist required additions are enforced and valid budget uses minor units",()=>{
 const conf={...intakeConfig,artistFields:[{...intakeConfig.artistFields[0],required:true}]};
 assert.deepEqual(validateIntake(conf,"request-a",intake),fail("REQUIRED_FIELD"));
 const r=validateIntake(conf,"request-a",{...intake,answers:[...intake.answers,{fieldId:"sample-extra",value:"Synthetic"},{fieldId:"budget",value:{currency:"USD",minor:1000,private:"not copied"}}]});
 assert.ok(r.ok);assert.deepEqual(r.intake.answers.at(-1).value,{currency:"USD",minor:1000});
});
const ref={id:"image-a",bookingId:"request-a",storageKey:"references/request-a/image-a",contentType:"image/webp",bytes:500};
test("private reference metadata is request scoped and explicit",()=>{
 const r=validateIntake(intakeConfig,"request-a",{...intake,references:[{...ref,publicUrl:"not copied"}]});
 assert.ok(r.ok);assert.deepEqual(r.intake.references,[ref]);
 for(const bad of [{...ref,bookingId:"other"},{...ref,storageKey:"public/image"},{...ref,bytes:100001},{...ref,contentType:"image/png"}])assert.deepEqual(validateIntake(intakeConfig,"request-a",{...intake,references:[bad]}),fail("INVALID_REFERENCE"));
 assert.deepEqual(validateIntake(intakeConfig,"request-a",{...intake,references:[ref,ref]}),fail("INVALID_REFERENCE"));
});
test("reference requiredness and enablement are configurable only",()=>{
 assert.deepEqual(validateIntake({...intakeConfig,references:{...intakeConfig.references,required:true}},"request-a",intake),fail("REQUIRED_REFERENCE"));
 assert.deepEqual(validateIntake({...intakeConfig,references:{...intakeConfig.references,enabled:false}},"request-a",{...intake,references:[ref]}),fail("INVALID_REFERENCE"));
});
test("request submission uses authoritative approval selection and no reservation",()=>{
 const r=fresh();assert.equal(r.status,"requested");assert.equal(r.revision,1);assert.equal(r.offer,null);assert.equal(r.preferred,null);assert.equal(r.selection.mode,"approval");assert.ok(!("hold" in r));
 assert.deepEqual(submit({...requestInput,selection:{...customRequest,mode:"instant"}}),fail("INVALID_REQUEST"));
 assert.deepEqual(submit({...requestInput,selection:{...customRequest,durationMinutes:75}}),fail("DURATION_NOT_ALLOWED"));
});
test("customer ownership and scoped guest grants required; no public anonymous submission",()=>{
 for(const p of [anon,manager,artistA,{...client,customerId:"other"},{...client,accountId:"wrong"}])assert.deepEqual(submit(requestInput,p),fail("DENIED"));
 const c={...customer,accountId:null};
 const guest={kind:"guest-booking",bookingId:"request-a",expiresAt:"2030-01-07T01:00:00.000Z",revoked:false};
 assert.ok(submit(requestInput,guest,c).ok);
 for(const g of [{...guest,bookingId:"other"},{...guest,revoked:true},{...guest,expiresAt:now}])assert.deepEqual(submit(requestInput,g,c),fail("DENIED"));
});
test("preferred time validated with calendar and buffers; overlapping requests do not occupy",()=>{
 const a=unwrap(submit({...requestInput,preferred:quote.session}));
 const b=unwrap(submit({...requestInput,id:"request-b",preferred:quote.session}));
 assert.deepEqual(a.preferred,b.preferred);assert.equal(a.offer,null);
 assert.deepEqual(submit({...requestInput,preferred:quote.session},client,customer,intakeConfig,catalog,[busy]),fail("STALE_CANDIDATE"));
});
test("intake must match artist and current revision",()=>{
 assert.deepEqual(submit(requestInput,client,customer,{...intakeConfig,artistId:"artist-b"}),fail("INVALID_INTAKE_CONFIG"));
});
test("artist own request review and decline, management and other artists denied",()=>{
 const r=fresh();const reviewed=unwrap(reviewRequest(r,artistA,resident,1,later,"review"));assert.equal(reviewed.status,"under_review");assert.equal(reviewed.revision,2);
 for(const p of [manager,artistB,client,anon,{...artistA,status:"deactivated"}])assert.deepEqual(reviewRequest(r,p,resident,1,later,"review"),fail("DENIED"));
 assert.deepEqual(reviewRequest(reviewed,artistA,resident,1,later,"decline"),fail("STALE_REQUEST"));
 const declined=unwrap(reviewRequest(reviewed,artistA,resident,2,later,"decline"));assert.equal(declined.status,"declined");
 assert.deepEqual(reviewRequest(declined,artistA,resident,3,later,"review"),fail("INVALID_TRANSITION"));
});
test("offer is non-reserving and uses approved default 48 hour deadline",()=>{
 const r=offer();assert.equal(r.status,"approved_offer");assert.equal(r.offer.acceptedAt,null);
 assert.equal(Date.parse(r.offer.expiresAt)-Date.parse(now),DEFAULT_OFFER_ACCEPTANCE_MINUTES*60000);
 assert.equal(r.offer.price.minor,13500);assert.equal(r.offer.candidate.session.start,quote.session.start);assert.ok(!("hold" in r));
});
test("custom offer deadline validated; no hidden scheduling defaults",()=>{
 const r=unwrap(issued(fresh(),{...quote,acceptanceMinutes:60}));assert.equal(r.offer.expiresAt,"2030-01-07T01:00:00.000Z");
 for(const minutes of [0,-1,1.5,Number.MAX_SAFE_INTEGER])assert.deepEqual(issued(fresh(),{...quote,acceptanceMinutes:minutes}),fail("INVALID_OFFER"));
});
test("artist counteroffer can change duration time and explicitly quoted price",()=>{
 const r=offer();const next={...quote,id:"quote-two",durationMinutes:120,session:{start:"2030-01-07T20:00:00.000Z",end:"2030-01-07T22:00:00.000Z"},price:{currency:"USD",minor:20000}};
 const counter=unwrap(issueOffer(r,artistA,catalog,r.revision,later,next,[]));assert.equal(counter.offer.id,"quote-two");assert.equal(counter.offer.selection.duration.minutes,120);assert.equal(counter.offer.price.minor,20000);assert.equal(counter.offer.acceptedAt,null);
 assert.deepEqual(accept(counter,terms(r)),fail("TERMS_MISMATCH"));
 assert.equal(r.offer.id,"quote-one");
});
test("counteroffer cannot change fixed duration outside configured offering",()=>{
 const input={...requestInput,selection:{...customRequest,offeringId:"fixed-a",durationMinutes:120}};
 const r=unwrap(submit(input));assert.deepEqual(issued(r,quote),fail("DURATION_NOT_ALLOWED"));
});
test("offer issue rejects unauthorized artist, stale revision and occupied time",()=>{
 const r=fresh();
 for(const p of [manager,artistB,client,anon])assert.deepEqual(issueOffer(r,p,catalog,1,now,quote,[]),fail("DENIED"));
 assert.deepEqual(issueOffer(r,artistA,catalog,2,now,quote,[]),fail("STALE_REQUEST"));
 assert.deepEqual(issued(r,quote,catalog,[busy]),fail("STALE_CANDIDATE"));
});
test("two overlapping approved offers remain possible and non-reserving",()=>{
 const a=offer(),b=unwrap(issued(unwrap(submit({...requestInput,id:"request-b"}))));
 assert.deepEqual(a.offer.candidate,b.offer.candidate);assert.equal(a.offer.acceptedAt,null);assert.equal(b.offer.acceptedAt,null);
});
test("explicit customer acceptance matches version, price and time; no confirmation",()=>{
 const r=offer();const a=unwrap(accept(r));assert.equal(a.status,"approved_offer");assert.equal(a.offer.acceptedAt,later);assert.equal(a.revision,r.revision+1);
 assert.deepEqual(accept(a),fail("INVALID_TRANSITION"));
 assert.deepEqual(acceptOffer(r,client,customer,catalog,1,later,terms(r),[]),fail("STALE_REQUEST"));
 for(const t of [{...terms(r),price:{currency:"USD",minor:1}},{...terms(r),session:{...quote.session,end:"2030-01-07T20:01:00.000Z"}},{...terms(r),offerId:"other"}])assert.deepEqual(accept(r,t),fail("TERMS_MISMATCH"));
});
test("offer acceptance is customer scoped and guest grant must be live",()=>{
 const r=offer();for(const p of [manager,artistA,anon,{...client,customerId:"other"}])assert.deepEqual(accept(r,terms(r),p),fail("DENIED"));
 const p={kind:"guest-booking",bookingId:r.id,expiresAt:"2030-01-07T01:00:00.000Z",revoked:false};
 assert.ok(accept(r,terms(r),p).ok);assert.deepEqual(accept(r,terms(r),{...p,revoked:true}),fail("DENIED"));
});
test("acceptance revalidates current catalog, mode, price revision and occupancy",()=>{
 const r=offer();assert.deepEqual(accept(r,terms(r),client,catalog,[busy]),fail("STALE_CANDIDATE"));
 const changed=[{...artistRecord,offerings:[{...custom,hourlyRate:{currency:"USD",minor:9100}}]}];assert.deepEqual(accept(r,terms(r),client,changed),fail("STALE_OFFERING"));
 const disabled=[{...artistRecord,offerings:[{...custom,enabled:false}]}];assert.deepEqual(accept(r,terms(r),client,disabled),fail("OFFERING_UNAVAILABLE"));
});
test("deadline boundary denies acceptance and expires without holding time",()=>{
 const r=unwrap(issued(fresh(),{...quote,acceptanceMinutes:60}));
 assert.deepEqual(accept(r,terms(r),client,catalog,[],r.offer.expiresAt),fail("OFFER_EXPIRED"));
 assert.deepEqual(expireOffer(r,r.revision,later),fail("INVALID_TRANSITION"));
 const expired=unwrap(expireOffer(r,r.revision,r.offer.expiresAt));assert.equal(expired.status,"expired");assert.equal(expired.offer.acceptedAt,null);
});
test("accepted but not reserved offer can expire; no checkout extension in this batch",()=>{
 const r=unwrap(issued(fresh(),{...quote,acceptanceMinutes:60}));const a=unwrap(accept(r));assert.equal(unwrap(expireOffer(a,a.revision,r.offer.expiresAt)).status,"expired");
});
test("artist queue is isolated, excludes terminal requests and private intake",()=>{
 const a=fresh(),b={...a,id:"request-b",status:"declined"},c={...a,id:"request-c",artistId:"artist-b",selection:{...a.selection,artistId:"artist-b"}};
 const rows=artistQueueSummary(artistA,resident,[c,b,a]);assert.deepEqual(rows.map(x=>x.id),[a.id]);assert.ok(!JSON.stringify(rows).includes("intake"));assert.ok(!JSON.stringify(rows).includes("customerId"));
 for(const p of [manager,artistB,anon])assert.deepEqual(artistQueueSummary(p,resident,[a]),[]);
 assert.deepEqual(artistQueueSummary(artistA,resident,[a,{}]),[]);
});
test("private image access remains denied pending privacy policy",()=>{
 assert.equal(decide(artistA,"reference.read",{kind:"reference",reference:ref}),"deny");
});
test("malformed records and backward time fail closed",()=>{
 const r=fresh();assert.equal(isAppointmentRequest({...r,revision:0}),false);assert.equal(isAppointmentRequest({...r,offer:{}}),false);
 assert.deepEqual(reviewRequest({...r,status:"confirmed"},artistA,resident,1,later,"review"),fail("INVALID_REQUEST"));
 assert.deepEqual(reviewRequest(r,artistA,resident,1,"2030-01-06T00:00:00.000Z","review"),fail("INVALID_REQUEST"));
});
