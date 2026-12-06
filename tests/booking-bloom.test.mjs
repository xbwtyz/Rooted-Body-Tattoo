import {test} from "node:test";
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {resolveBookingLink,availabilityForOffering} from "../apps/web/src/domain/offerings.ts";
import {submitRequest,reviewRequest,issueOffer,acceptOffer} from "../apps/web/src/domain/requests.ts";
import {isCustomerAccessSeed} from "../apps/web/src/domain/guest-access.ts";
import {decide} from "../apps/web/src/domain/authorization.ts";
import {capacityAvailable} from "../apps/web/src/domain/resources.ts";
import {catalog,artistRecord,guestRecord,fixed,custom,fixedRequest,customRequest} from "./fixtures/offerings.ts";
import {customer,client,artistA,artistB,manager,resident} from "./fixtures/studio.ts";
import {intakeConfig,requestInput,quote,intake} from "./fixtures/requests.ts";
import {query} from "./fixtures/calendar.ts";
import {clock,deadline,instantInput,acceptedRequest,noDepositCatalog} from "./fixtures/reservations.ts";
import {t1,t2,t3,access,account,guestActor,otherActor,guestCustomer,resources,usd,event,failed,repo,command,secondSelection,secondInput,approvalCommand} from "./fixtures/bloom.ts";
const ok=r=>{assert.equal(r.ok,true,JSON.stringify(r));return r;};
const fail=(reason,index)=>({ok:false,reason,...(index===undefined?{}:{index})});
const receipt=r=>r.snapshot().ledger.receipts.at(-1);
const booking=r=>r.snapshot().ledger.reservations[0];
test("instant journey: former artist link, fixed offering, availability, checkout, verified confirmation, customer history",()=>{
 const alias=resolveBookingLink(catalog,"former-artist-a",fixed.slug);
 assert.equal(alias.kind,"redirect");assert.equal(alias.path,"/book/sample-artist-a/sample-fixed");
 const link=resolveBookingLink(catalog,artistRecord.slug,fixed.slug);assert.equal(link.kind,"offering");assert.equal(link.offering.price,null);
 const r=repo({verifiedEvents:[event()],resources});
 const slots=ok(r.availableSessions(fixedRequest,clock,query.window)).sessions;
 const input=instantInput();assert.deepEqual(slots[0],input.candidate.session);
 ok(r.transact(0,clock,[command(input)]));assert.equal(booking(r).status,"awaiting_deposit");
 ok(r.transact(1,t1,[{kind:"verified-event",eventId:"bloom-event"}]));
 const view=r.customerAppointment(account,input.id,t1);
 assert.equal(view.status,"confirmed");assert.deepEqual(view.creditedDeposit,usd(2700));assert.deepEqual(view.balance.due,usd(15300));
 assert.deepEqual(r.customerHistory(otherActor,t1),[]);assert.equal(r.customerHistory(account,t1).length,1);
 assert.ok(!("intent" in view)&&!("intake" in view));
});
test("approval journey: custom link, private intake, review, counteroffer, acceptance, checkout and payment",()=>{
 const link=resolveBookingLink(catalog,artistRecord.slug,custom.slug);assert.equal(link.kind,"offering");assert.equal(link.offering.duration.kind,"custom");
 const submitted=ok(submitRequest(catalog,intakeConfig,client,customer,requestInput,query.now,[])).request;
 const review=ok(reviewRequest(submitted,artistA,resident,submitted.revision,query.now,"review")).request;
 const offered=ok(issueOffer(review,artistA,catalog,review.revision,query.now,quote,[])).request;
 const counter={...quote,id:"quote-two",price:usd(16000)};
 const revised=ok(issueOffer(offered,artistA,catalog,offered.revision,query.now,counter,[])).request;
 assert.deepEqual(acceptOffer(revised,client,customer,catalog,revised.revision,clock,{offerId:offered.offer.id,price:offered.offer.price,session:quote.session},[]),fail("TERMS_MISMATCH"));
 const accepted=ok(acceptOffer(revised,client,customer,catalog,revised.revision,clock,{offerId:revised.offer.id,price:revised.offer.price,session:quote.session},[])).request;
 const e=event({bookingId:accepted.id,intentId:accepted.id,amount:usd(2400)});
 const r=repo({requests:[accepted],verifiedEvents:[e],resources});
 assert.equal(r.snapshot().ledger.reservations.length,0);assert.equal(r.artistQueue(artistA,resident).length,1);
 ok(r.transact(0,clock,[approvalCommand(accepted)]));assert.deepEqual(r.artistQueue(artistA,resident),[]);
 ok(r.transact(1,t1,[{kind:"verified-event",eventId:e.id}]));
 assert.equal(booking(r).status,"confirmed");assert.equal(booking(r).acceptedPrice.minor,16000);assert.equal(booking(r).creditedDeposit.minor,2400);
});
test("public deep links fail closed for unpublished, disabled, deactivated and cross-artist offerings",()=>{
 const disabled=[{...artistRecord,offerings:[{...fixed,enabled:false},custom]},guestRecord];
 assert.deepEqual(resolveBookingLink(disabled,artistRecord.slug,fixed.slug),{kind:"unavailable",artistPath:"/book/sample-artist-a"});
 const hidden=[{...artistRecord,offerings:[{...fixed,published:false},custom]},guestRecord];
 assert.deepEqual(resolveBookingLink(hidden,artistRecord.slug,fixed.slug),{kind:"not-found"});
 const inactive=[{...artistRecord,artist:{...resident,status:"deactivated"}},guestRecord];
 assert.deepEqual(resolveBookingLink(inactive,"former-artist-a",fixed.slug),{kind:"not-found"});
 assert.deepEqual(resolveBookingLink(catalog,guestRecord.slug,custom.slug),{kind:"not-found"});
});
test("resource-aware slot browsing uses the same buffered acquisition predicate",()=>{
 const r=repo({resources});const first=instantInput(),second=secondInput();
 const initial=ok(r.availableSessions(secondSelection,clock,query.window)).sessions;
 assert.ok(initial.some(s=>s.start===second.candidate.session.start));
 ok(r.transact(0,clock,[command(first)]));
 const live=ok(r.availableSessions(secondSelection,clock,query.window)).sessions;
 assert.ok(!live.some(s=>s.start===second.candidate.session.start));
 assert.ok(live.length>0);
 assert.deepEqual(r.transact(1,clock,[command(second)]),fail("RESOURCE_UNAVAILABLE",0));
 const released=ok(r.availableSessions(secondSelection,deadline,query.window)).sessions;
 assert.deepEqual(released,initial);
 ok(r.transact(1,deadline,[command(second)]));
 assert.equal(r.snapshot().ledger.reservations[0].status,"expired");
 assert.deepEqual(r.availableSessions(fixedRequest,clock,query.window),fail("INVALID_TIME"));
});
test("confirmed resource occupation remains hidden from other artist availability after hold deadline",()=>{
 const r=repo({resources,verifiedEvents:[event()]});
 ok(r.transact(0,clock,[command()]));ok(r.transact(1,t1,[{kind:"verified-event",eventId:"bloom-event"}]));
 const sessions=ok(r.availableSessions(secondSelection,deadline,query.window)).sessions;
 assert.ok(!sessions.some(s=>s.start===secondInput().candidate.session.start));
});
test("public slot projection exposes only session range and no reservation or pricing identifiers",()=>{
 const r=repo({resources});
 const slots=ok(r.availableSessions(fixedRequest,clock,query.window));
 assert.deepEqual(Object.keys(slots).sort(),["ok","sessions"]);
 assert.ok(slots.sessions.every(s=>Object.keys(s).sort().join(",")==="end,start"));
 assert.equal(r.snapshot().revision,0);
});
test("artist queue uses authoritative artist status and account binding rather than stale caller record",()=>{
 const a=acceptedRequest();
 for(const changed of [{...resident,status:"deactivated"},{...resident,accountId:"replacement-account"}]){
  const r=repo({requests:[a],catalog:[{...artistRecord,artist:changed},guestRecord]});
  assert.deepEqual(r.artistQueue(artistA,resident),[]);
 }
});
test("expired offers disappear from actionable queue without erasing request history",()=>{
 const a=acceptedRequest(catalog,"request-a",{...quote,acceptanceMinutes:2});
 const r=repo({requests:[a]});assert.equal(r.artistQueue(artistA,resident).length,1);
 assert.deepEqual(r.artistQueue(artistA,resident,a.offer.expiresAt),[]);
 assert.deepEqual(r.snapshot().consumedRequestIds,[]);
});
test("conflicting preallocated grant owners rejected, multiple scopes for same owner allowed",()=>{
 const g=access.grants[0],same={...g,id:"same-owner-grant",scopes:["view"]};
 assert.ok(isCustomerAccessSeed({...access,grants:[g,same]}));
 const invalid={...access,grants:[g,{...same,customerId:customer.id}]};
 assert.equal(isCustomerAccessSeed(invalid),false);assert.throws(()=>repo({access:invalid}),/INVALID_REPOSITORY_SEED/);
});
test("guest instant journey and expiry/revocation prevent access without affecting confirmed occupation",()=>{
 const id="bloom-guest-booking",input=instantInput(catalog,id);
 const e=event({bookingId:id,intentId:id});
 const r=repo({verifiedEvents:[e],resources});
 ok(r.transact(0,clock,[command(input,guestActor,guestCustomer.id)]));
 ok(r.transact(1,t1,[{kind:"verified-event",eventId:e.id}]));
 assert.equal(r.customerAppointment(guestActor,id,t1).status,"confirmed");
 assert.equal(r.customerAppointment(account,id,t1),null);
 ok(r.transact(2,t2,[{kind:"revoke-grant",grantId:"bloom-grant"}]));
 assert.equal(r.customerAppointment(guestActor,id,t2),null);
 assert.deepEqual(r.transact(3,t2,[command(secondInput())]),fail("RESOURCE_UNAVAILABLE",0));
 assert.equal(booking(r).status,"confirmed");
});
test("unresolved stale-attempt collection blocks automatic credit of a second distinct charge",()=>{
 const r=repo({verifiedEvents:[failed(),event({id:"stale-success",occurredAt:t2}),event({id:"retry-success",attempt:2,occurredAt:t3,chargeId:"second-charge"})]});
 ok(r.transact(0,clock,[command()]));
 ok(r.transact(1,t1,[{kind:"verified-event",eventId:"bloom-event"},{kind:"retry",bookingId:"instant-a",actor:account}]));
 ok(r.transact(2,t2,[{kind:"verified-event",eventId:"stale-success"}]));assert.equal(receipt(r).disposition,"reconcile-stale-attempt");
 ok(r.transact(3,t3,[{kind:"verified-event",eventId:"retry-success"}]));
 assert.equal(receipt(r).disposition,"reconcile-additional");assert.equal(booking(r).creditedDeposit.minor,0);assert.equal(booking(r).status,"awaiting_deposit");
 assert.deepEqual(r.transact(4,t3,[{kind:"waive",bookingId:"instant-a",principal:manager,reason:"Fixture"}]),fail("WAIVER_NOT_ALLOWED",0));
});
test("late payment and competing booking atomic batch rollback then safe release",()=>{
 const e=event({occurredAt:deadline});
 const r=repo({resources,verifiedEvents:[e]});ok(r.transact(0,clock,[command()]));
 const before=r.snapshot();
 assert.deepEqual(r.transact(1,deadline,[{kind:"verified-event",eventId:e.id},command(secondInput()),{kind:"unknown"}]),fail("INVALID_COMMAND",2));assert.deepEqual(r.snapshot(),before);
 ok(r.transact(1,deadline,[{kind:"verified-event",eventId:e.id},command(secondInput())]));
 assert.equal(receipt(r).disposition,"reconcile-late");assert.equal(r.snapshot().ledger.reservations[0].status,"expired");assert.equal(r.snapshot().ledger.reservations[1].status,"awaiting_deposit");
});
test("same-revision contenders for shared capacity cannot both commit",()=>{
 const r=repo({resources});const commands=[command(),command(secondInput())];
 ok(r.transact(0,clock,[commands[1]]));
 assert.deepEqual(r.transact(0,clock,[commands[0]]),fail("STALE_REPOSITORY"));
 assert.deepEqual(r.transact(1,clock,[commands[0]]),fail("RESOURCE_UNAVAILABLE",0));
 assert.equal(r.snapshot().ledger.reservations.length,1);
});
test("bounded capacity sweep agrees with independent minute-by-minute oracle",()=>{
 const cfg={resources:[{id:"chair",capacity:3}],rules:[],occupied:[]};
 const at=m=>new Date(Date.UTC(2030,0,7,18,m)).toISOString();
 for(let a=0;a<6;a++)for(let b=a+1;b<=6;b++)for(let c=0;c<6;c++){
  const use=[{resourceId:"chair",units:2,range:{start:at(a),end:at(b)}},{resourceId:"chair",units:1,range:{start:at(c),end:at(c+1)}}];
  const need=[{resourceId:"chair",units:1}],range={start:at(0),end:at(6)};
  const oracle=Array.from({length:6},(_,m)=>1+use.reduce((sum,u)=>sum+(u.range.start<=at(m)&&at(m)<u.range.end?u.units:0),0)).every(n=>n<=3);
  assert.equal(capacityAvailable(cfg,need,range,use),oracle);
 }
});
test("management cannot use finance authority to edit artist schedule or confirm through public intent",()=>{
 const block={id:"block",artistId:resident.id,kind:"unavailable",range:quote.session};
 assert.equal(decide(manager,"availability.edit",{kind:"availability",artist:resident,block}),"deny");
 assert.equal(decide(manager,"availability.schedule.edit",{kind:"schedule",artist:resident,schedule:artistRecord.calendar}),"deny");
 assert.equal(decide(manager,"payment.confirm",{kind:"booking",booking:{}}),"deny");
 assert.equal(decide(artistB,"offering.edit",{kind:"offering",artist:resident,offering:fixed}),"deny");
});
test("routine bounded engine timing evidence (diagnostic, not latency gate)",()=>{
 const samples={day:[],week:[],checkout:[],event:[],history:[]};
 const measure=(name,fn)=>{const start=performance.now();const result=fn();samples[name].push(performance.now()-start);return result;};
 const week={start:query.window.start,end:new Date(Date.parse(query.window.start)+7*86400000).toISOString()};
 for(let i=0;i<3;i++){
  const r=repo({resources,verifiedEvents:[event()]});const input=instantInput();
  const day=ok(measure("day",()=>r.availableSessions(fixedRequest,clock,query.window)));
  const weekly=ok(measure("week",()=>r.availableSessions(fixedRequest,clock,week)));
  assert.ok(day.sessions.length>0&&weekly.sessions.length>=day.sessions.length);
  ok(measure("checkout",()=>r.transact(0,clock,[command(input)])));
  ok(measure("event",()=>r.transact(1,t1,[{kind:"verified-event",eventId:"bloom-event"}])));
  assert.equal(measure("history",()=>r.customerHistory(account,t1)).length,1);
 }
 const metrics=Object.fromEntries(Object.entries(samples).map(([name,values])=>{const sorted=[...values].sort((a,b)=>a-b);return [name,{samples:values.length,minMs:Number(sorted[0].toFixed(3)),medianMs:Number(sorted[1].toFixed(3)),maxMs:Number(sorted[2].toFixed(3))}];}));
 console.log("BOOKING_BLOOM_PERFORMANCE "+JSON.stringify({node:process.version,arch:process.arch,metrics}));
});
