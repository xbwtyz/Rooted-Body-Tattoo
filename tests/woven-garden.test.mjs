import {test} from "node:test";
import assert from "node:assert/strict";
import {SyntheticBookingRepository} from "../apps/web/src/domain/booking-repository.ts";
import {isCustomerAccessSeed,resolveCustomerAccess} from "../apps/web/src/domain/guest-access.ts";
import {isResourceConfig,capacityAvailable} from "../apps/web/src/domain/resources.ts";
import {catalog,artistRecord,guestRecord,fixedRequest} from "./fixtures/offerings.ts";
import {customer,client,artistA,artistB,manager,resident} from "./fixtures/studio.ts";
import {intakeConfig} from "./fixtures/requests.ts";
import {clock,deadline,ledger,instantInput,acceptedRequest,noDepositCatalog} from "./fixtures/reservations.ts";
const t1="2030-01-07T00:05:00.000Z",t2="2030-01-07T00:10:00.000Z";
const guestCustomer={id:"customer-guest",accountId:null,email:"guest@example.invalid"};
const other={id:"customer-other",accountId:"account-other",email:"other@example.invalid"};
const access={customers:[customer,guestCustomer,other],accounts:[{accountId:customer.accountId,customerId:customer.id,status:"active"},{accountId:other.accountId,customerId:other.id,status:"active"}],grants:[{id:"grant-a",bookingId:"guest-booking-a",customerId:guestCustomer.id,issuedAt:clock,expiresAt:deadline,revokedAt:null,scopes:["view","checkout","retry","accept-price","cancel","reschedule","balance"]}],policy:{maximumGrantMinutes:60}};
const account={kind:"account",accountId:customer.accountId},guestActor={kind:"grant",grantId:"grant-a"},otherActor={kind:"account",accountId:other.accountId};
const policies=[{artistId:resident.id,cancel:"review",reschedule:"automatic"}];
const resources={resources:[{id:"chair",capacity:1}],rules:[{offeringId:"fixed-a",needs:[{resourceId:"chair",units:1}]},{offeringId:"fixed-b",needs:[{resourceId:"chair",units:1}]},{offeringId:"custom-a",needs:[{resourceId:"chair",units:1}]}],occupied:[]};
const event={id:"event-one",bookingId:"instant-a",intentId:"instant-a",attempt:1,occurredAt:t1,amount:{currency:"USD",minor:2700},outcome:"succeeded",chargeId:"charge-one"};
const repo=(changes={})=>new SyntheticBookingRepository({catalog,intakeConfigs:[intakeConfig,{...intakeConfig,artistId:guestRecord.artist.id}],requests:[],occupancy:[],now:clock,access,policies,...changes});
const command=(input=instantInput(),actor=account,customerId=customer.id)=>({kind:"instant",input,actor,customerId});
const guestCommand=()=>command(instantInput(catalog,"guest-booking-a"),guestActor,guestCustomer.id);
const guestArtistInput=(id="instant-b")=>instantInput(catalog,id,{...fixedRequest,artistId:guestRecord.artist.id,offeringId:"fixed-b"});
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
const fail=(reason,index)=>({ok:false,reason,...(index===undefined?{}:{index})});
test("optional accounts and explicit grant lifetime contract",()=>{
 assert.ok(isCustomerAccessSeed(access));assert.equal(access.customers[1].accountId,null);
 for(const patch of [{policy:{maximumGrantMinutes:1}},{accounts:[...access.accounts,access.accounts[0]]},{grants:[...access.grants,access.grants[0]]},{customers:[...access.customers,customer]}])assert.equal(isCustomerAccessSeed({...access,...patch}),false);
});
test("account identity must be active and bound to customer",()=>{
 assert.ok(resolveCustomerAccess(access,account,"instant-a",customer.id,"view",clock));
 assert.equal(resolveCustomerAccess(access,otherActor,"instant-a",customer.id,"view",clock),null);
 const disabled={...access,accounts:access.accounts.map(a=>({...a,status:"deactivated"}))};
 assert.equal(resolveCustomerAccess(disabled,account,"instant-a",customer.id,"view",clock),null);
});
test("grant checks scope customer booking issuance and exact expiry",()=>{
 assert.ok(resolveCustomerAccess(access,guestActor,"guest-booking-a",guestCustomer.id,"checkout",clock));
 for(const [id,c,action,now] of [["other",guestCustomer.id,"checkout",clock],["guest-booking-a",customer.id,"checkout",clock],["guest-booking-a",guestCustomer.id,"checkout",deadline],["guest-booking-a",guestCustomer.id,"view","2030-01-07T00:00:00.000Z"]])assert.equal(resolveCustomerAccess(access,guestActor,id,c,action,now),null);
 const narrow={...access,grants:[{...access.grants[0],scopes:["view"]}]};
 assert.equal(resolveCustomerAccess(narrow,guestActor,"guest-booking-a",guestCustomer.id,"checkout",clock),null);
});
test("guest booking without account and customer projection excludes private metadata",()=>{
 const r=repo();ok(r.transact(0,clock,[guestCommand()]));
 const view=r.customerAppointment(guestActor,"guest-booking-a",clock);assert.equal(view.status,"awaiting_deposit");
 for(const key of ["customerId","intake","candidate","intent","waiver","depositBasis","resourceNeeds","source"])assert.ok(!(key in view));
 assert.equal(r.customerAppointment(account,"guest-booking-a",clock),null);
 assert.deepEqual(r.customerHistory(guestActor,clock),[]);
 assert.equal(r.customerAppointment(guestActor,"guest-booking-a",deadline),null);
});
test("account history only owns bookings and logical expiry visible",()=>{
 const r=repo();ok(r.transact(0,clock,[command()]));
 assert.equal(r.customerHistory(account,clock).length,1);assert.deepEqual(r.customerHistory(otherActor,clock),[]);
 assert.equal(r.customerAppointment(account,"instant-a",deadline).status,"expired");
});
test("raw principal and mismatched preallocated grant binding denied",()=>{
 const r=repo();assert.deepEqual(r.transact(0,clock,[command(instantInput(),client)]),fail("DENIED",0));
 assert.deepEqual(r.transact(0,clock,[command(instantInput(catalog,"guest-booking-a"))]),fail("DENIED",0));
});
test("revocation immediately blocks guest operations and is not reversible",()=>{
 const r=repo();ok(r.transact(0,clock,[guestCommand()]));ok(r.transact(1,t1,[{kind:"revoke-grant",grantId:"grant-a"}]));
 assert.equal(r.customerAppointment(guestActor,"guest-booking-a",t1),null);
 assert.deepEqual(r.transact(2,t2,[{kind:"revoke-grant",grantId:"grant-a"}]),fail("INVALID_GRANT_REVOCATION",0));
});
test("revocation and later denied checkout roll back together",()=>{
 const r=repo(),before=r.snapshot();assert.deepEqual(r.transact(0,clock,[{kind:"revoke-grant",grantId:"grant-a"},guestCommand()]),fail("DENIED",1));assert.deepEqual(r.snapshot(),before);
 ok(r.transact(0,clock,[guestCommand()]));
});
test("scope restrictions apply to payment retry and price acceptance",()=>{
 const narrow={...access,grants:[{...access.grants[0],scopes:["view","checkout"]}]};
 const r=repo({access:narrow});ok(r.transact(0,clock,[guestCommand()]));
 for(const kind of ["retry","accept-price"])assert.deepEqual(r.transact(1,t1,[{kind,bookingId:"guest-booking-a",actor:guestActor}]),fail("DENIED",0));
});
test("artist change settings independent; automatic remains pending studio policy",()=>{
 const r=repo({catalog:noDepositCatalog});ok(r.transact(0,clock,[command(instantInput(noDepositCatalog))]));
 assert.equal(r.changeIntent(account,"instant-a","cancel",clock),"review-intent");
 assert.equal(r.changeIntent(account,"instant-a","reschedule",clock),"automatic-policy-pending");
 assert.equal(r.changeIntent(account,"instant-a","balance",clock),"balance-intent");
 assert.equal(r.changeIntent(otherActor,"instant-a","cancel",clock),"denied");
 const disabled=repo({catalog:noDepositCatalog,policies:[{artistId:resident.id,cancel:"disabled",reschedule:"review"}]});
 ok(disabled.transact(0,clock,[command(instantInput(noDepositCatalog))]));assert.equal(disabled.changeIntent(account,"instant-a","cancel",clock),"disabled");
 assert.equal(disabled.changeIntent(account,"instant-a","reschedule",clock),"review-intent");
});
test("missing change policy and unconfirmed booking fail closed",()=>{
 const r=repo({catalog:noDepositCatalog,policies:[]});ok(r.transact(0,clock,[command(instantInput(noDepositCatalog))]));
 assert.equal(r.changeIntent(account,"instant-a","cancel",clock),"policy-pending");
 const held=repo();ok(held.transact(0,clock,[command()]));assert.equal(held.changeIntent(account,"instant-a","reschedule",clock),"denied");
});
test("single successful batch uses one repository revision with internal revisions separate",()=>{
 const r=repo();ok(r.transact(0,clock,[command(),command(guestArtistInput())]));
 const s=r.snapshot();assert.equal(s.revision,1);assert.equal(s.ledger.revision,2);assert.equal(s.ledger.reservations.length,2);
 assert.deepEqual(r.transact(0,clock,[{kind:"expire"}]),fail("STALE_REPOSITORY"));
});
test("failed second reservation rolls back first reservation",()=>{
 const r=repo(),before=r.snapshot();assert.deepEqual(r.transact(0,clock,[command(),command(instantInput(catalog,"instant-b"))]),fail("STALE_CANDIDATE",1));assert.deepEqual(r.snapshot(),before);
});
test("payment and booking rollback atomically on later failure",()=>{
 const r=repo({verifiedEvents:[event]});ok(r.transact(0,clock,[command()]));
 const before=r.snapshot();assert.deepEqual(r.transact(1,t1,[{kind:"verified-event",eventId:event.id},{kind:"unknown"}]),fail("INVALID_COMMAND",1));assert.deepEqual(r.snapshot(),before);
 ok(r.transact(1,t1,[{kind:"verified-event",eventId:event.id}]));assert.equal(r.snapshot().ledger.reservations[0].status,"confirmed");
 ok(r.transact(2,t2,[{kind:"verified-event",eventId:event.id}]));assert.equal(r.snapshot().ledger.receipts.length,1);
});
test("unknown verified event and unauthorized waiver cannot commit",()=>{
 const r=repo();ok(r.transact(0,clock,[command()]));const before=r.snapshot();
 assert.deepEqual(r.transact(1,t1,[{kind:"verified-event",eventId:"fake"}]),fail("UNVERIFIED_EVENT",0));
 assert.deepEqual(r.transact(1,t1,[{kind:"waive",principal:client,bookingId:"instant-a",reason:"Fixture"}]),fail("DENIED",0));
 assert.deepEqual(r.snapshot(),before);
});
test("approval consumption and artist queue update share same transaction",()=>{
 const a=acceptedRequest(),r=repo({requests:[a]});assert.equal(r.artistQueue(artistA,resident).length,1);
 const cmd={kind:"approval",actor:account,input:{requestId:a.id,requestRevision:a.revision,offerId:a.offer.id,acceptedPrice:a.offer.price}};
 assert.deepEqual(r.transact(0,clock,[cmd,{kind:"unknown"}]),fail("INVALID_COMMAND",1));assert.equal(r.artistQueue(artistA,resident).length,1);
 ok(r.transact(0,clock,[cmd]));assert.deepEqual(r.snapshot().consumedRequestIds,[a.id]);assert.deepEqual(r.artistQueue(artistA,resident),[]);
});
test("detached snapshots and ledger forks cannot mutate original",()=>{
 const l=ledger(),d=l.fork();ok(d.beginInstant(0,clock,client,customer,instantInput()));assert.equal(l.snapshot().reservations.length,0);
 const r=repo();ok(r.transact(0,clock,[command()]));const s=r.snapshot();s.ledger.reservations[0].status="confirmed";s.access.grants.length=0;
 assert.equal(r.snapshot().ledger.reservations[0].status,"awaiting_deposit");assert.equal(r.snapshot().access.grants.length,1);
});
test("resource configuration validates unique known resource and offering rules",()=>{
 assert.ok(isResourceConfig(resources));
 for(const c of [{...resources,resources:[...resources.resources,resources.resources[0]]},{...resources,rules:[...resources.rules,resources.rules[0]]},{...resources,rules:[{offeringId:"fixed-a",needs:[{resourceId:"unknown",units:1}]}]},{...resources,resources:[{id:"chair",capacity:0}]}])assert.equal(isResourceConfig(c),false);
 assert.throws(()=>repo({resources:{...resources,rules:[{offeringId:"unknown",needs:[{resourceId:"chair",units:1}]}]}}),/INVALID_LEDGER_SEED/);
});
test("optional shared capacity blocks cross-artist competition and rolls back batch",()=>{
 const r=repo({resources});const before=r.snapshot();
 assert.deepEqual(r.transact(0,clock,[command(),command(guestArtistInput())]),fail("RESOURCE_UNAVAILABLE",1));assert.deepEqual(r.snapshot(),before);
 ok(r.transact(0,clock,[command()]));assert.deepEqual(r.transact(1,clock,[command(guestArtistInput())]),fail("RESOURCE_UNAVAILABLE",0));
});
test("capacity two permits simultaneous different artists; no configuration is unconstrained",()=>{
 for(const cfg of [undefined,{...resources,resources:[{id:"chair",capacity:2}]}]){
  const r=repo({resources:cfg});ok(r.transact(0,clock,[command(),command(guestArtistInput())]));assert.equal(r.snapshot().ledger.reservations.length,2);
 }
});
test("resource hold release at exact deadline allows different artist",()=>{
 const r=repo({resources});ok(r.transact(0,clock,[command()]));
 ok(r.transact(1,deadline,[command(guestArtistInput())]));assert.equal(r.snapshot().ledger.reservations[0].status,"expired");
});
test("confirmed reservation retains shared resource after checkout deadline",()=>{
 const r=repo({resources,verifiedEvents:[event]});ok(r.transact(0,clock,[command()]));ok(r.transact(1,t1,[{kind:"verified-event",eventId:event.id}]));
 assert.deepEqual(r.transact(2,deadline,[command(guestArtistInput())]),fail("RESOURCE_UNAVAILABLE",0));
});
test("resource sweep permits touching and disjoint occupation without overcounting",()=>{
 const config={resources:[{id:"chair",capacity:2}],rules:[],occupied:[]};
 const range={start:"2030-01-07T18:00:00.000Z",end:"2030-01-07T22:00:00.000Z"};
 const needs=[{resourceId:"chair",units:1}],use=(start,end)=>({resourceId:"chair",units:1,range:{start,end}});
 assert.equal(capacityAvailable(config,needs,range,[use(range.start,"2030-01-07T20:00:00.000Z"),use("2030-01-07T20:00:00.000Z",range.end)]),true);
 assert.equal(capacityAvailable(config,needs,range,[use(range.start,range.end),use("2030-01-07T20:00:00.000Z",range.end)]),false);
});
test("external resource occupation checks buffer-only overlap",()=>{
 const a=instantInput();
 const config={...resources,occupied:[{resourceId:"chair",units:1,range:{start:a.candidate.occupied.start,end:a.candidate.session.start}}]};
 assert.deepEqual(repo({resources:config}).transact(0,clock,[command(a)]),fail("RESOURCE_UNAVAILABLE",0));
});
test("approval uses same resource capacity path",()=>{
 const a=acceptedRequest(),r=repo({requests:[a],resources});
 ok(r.transact(0,clock,[command(guestArtistInput())]));
 const cmd={kind:"approval",actor:account,input:{requestId:a.id,requestRevision:a.revision,offerId:a.offer.id,acceptedPrice:a.offer.price}};
 assert.deepEqual(r.transact(1,clock,[cmd]),fail("RESOURCE_UNAVAILABLE",0));
});
test("malformed command and stale/backward time leave state unchanged",()=>{
 const r=repo(),before=r.snapshot();
 assert.deepEqual(r.transact(0,clock,[]),fail("INVALID_TRANSACTION"));
 assert.deepEqual(r.transact(0,clock,new Array(1)),fail("INVALID_TRANSACTION"));
 assert.deepEqual(r.transact(0,"bad",[{kind:"expire"}]),fail("INVALID_TIME"));
 assert.deepEqual(r.transact(1,clock,[{kind:"expire"}]),fail("STALE_REPOSITORY"));
 assert.deepEqual(r.snapshot(),before);
});
