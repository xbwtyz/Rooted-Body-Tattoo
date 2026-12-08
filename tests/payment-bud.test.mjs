import {test} from "node:test";
import assert from "node:assert/strict";
import {roundMinor,depositAmount,calculateBalance} from "../apps/web/src/domain/money.ts";
import {reservationBalance} from "../apps/web/src/domain/reservations.ts";
import {catalog,artistRecord,guestRecord,custom,fixed,customRequest} from "./fixtures/offerings.ts";
import {client,customer,manager,artistA,artistB,anon} from "./fixtures/studio.ts";
import {clock,deadline,beforeDeadline,ledger,instantInput,acceptedRequest} from "./fixtures/reservations.ts";
const usd=minor=>({currency:"USD",minor});
const t1="2030-01-07T00:05:00.000Z",t2="2030-01-07T00:10:00.000Z",t3="2030-01-07T00:15:00.000Z",late="2030-01-07T00:32:00.000Z";
const event=(changes={})=>({id:"event-one",bookingId:"instant-a",intentId:"instant-a",attempt:1,occurredAt:t1,amount:usd(2700),outcome:"succeeded",chargeId:"charge-one",...changes});
const failed=(changes={})=>event({outcome:"failed",chargeId:null,...changes});
const unwrap=r=>{assert.equal(r.ok,true,JSON.stringify(r));return r.reservation;};
const fail=reason=>({ok:false,reason});
const start=(events=[],changes={},input=instantInput())=>{const l=ledger({verifiedEvents:events,...changes});unwrap(l.beginInstant(0,clock,client,customer,input));return l;};
const apply=(l,id="event-one",now=t1)=>l.applyVerifiedEvent(l.snapshot().revision,now,id);
const disposition=l=>l.snapshot().receipts.at(-1).disposition;
test("half-up rounding below, at and above half cent and safe overflow",()=>{
 assert.equal(roundMinor(49n,100n),0);assert.equal(roundMinor(50n,100n),1);assert.equal(roundMinor(51n,100n),1);
 assert.equal(roundMinor(149n,100n),1);assert.equal(roundMinor(150n,100n),2);
 assert.equal(roundMinor(-1n,100n),null);assert.equal(roundMinor(1n,0n),null);
 assert.equal(roundMinor(BigInt(Number.MAX_SAFE_INTEGER)*2n+1n,2n),null);
});
test("fixed cap, percentage, zero, missing policy and invalid currency",()=>{
 assert.deepEqual(depositAmount(usd(100),{kind:"amount",amount:usd(200)}),usd(100));
 assert.deepEqual(depositAmount(usd(3),{kind:"percentage",basisPoints:5000}),usd(2));
 assert.deepEqual(depositAmount(usd(1),{kind:"percentage",basisPoints:4999}),usd(0));
 assert.deepEqual(depositAmount(usd(0),null),usd(0));assert.equal(depositAmount(usd(1),null),null);
 assert.equal(depositAmount({currency:"EUR",minor:1},null),null);
 assert.deepEqual(depositAmount(usd(Number.MAX_SAFE_INTEGER),{kind:"percentage",basisPoints:10000}),usd(Number.MAX_SAFE_INTEGER));
});
test("reservation uses rounded zero deposit without a hold",()=>{
 const cat=[{...artistRecord,artist:{...artistRecord.artist,deposit:{kind:"percentage",basisPoints:1}},offerings:[{...fixed,price:usd(1)}]},guestRecord];
 const l=start([],{catalog:cat},instantInput(cat));const r=l.snapshot().reservations[0];
 assert.equal(r.status,"confirmed");assert.equal(r.intent,null);assert.equal(r.depositDue.minor,0);
});
test("payment intent binds exact due and original hold",()=>{
 const r=start().snapshot().reservations[0];
 assert.deepEqual(r.depositDue,usd(2700));assert.deepEqual(r.intent.amount,r.depositDue);
 assert.equal(r.intent.holdStart,clock);assert.equal(r.intent.holdEnd,deadline);assert.equal(r.intent.bookingId,r.id);
 assert.equal(r.intent.attempt,1);assert.equal(r.creditedDeposit.minor,0);
});
test("only seeded verified events can enter the internal adapter",()=>{
 const l=start();assert.deepEqual(apply(l),fail("UNVERIFIED_EVENT"));assert.deepEqual(l.applyVerifiedEvent(1,t1,event()),fail("UNVERIFIED_EVENT"));
 assert.equal(l.snapshot().reservations[0].status,"awaiting_deposit");
 assert.throws(()=>ledger({verifiedEvents:[event(),event()]}),/INVALID_LEDGER_SEED/);
 assert.throws(()=>ledger({verifiedEvents:[event({amount:{currency:"EUR",minor:2700}})]}),/INVALID_LEDGER_SEED/);
});
test("verified matching success confirms once and credits deposit",()=>{
 const l=start([event()]);const r=unwrap(apply(l));assert.equal(r.status,"confirmed");assert.equal(r.intent.state,"paid");
 assert.deepEqual(r.creditedDeposit,usd(2700));assert.deepEqual(reservationBalance(r),{due:usd(15300),overpaid:usd(0)});
 assert.equal(disposition(l),"confirmed");const snap=l.snapshot();unwrap(apply(l));assert.deepEqual(l.snapshot(),snap);
});
test("wrong amount, booking, intent, future time or unknown attempt denied",()=>{
 for(const patch of [{amount:usd(2701)},{bookingId:"other"},{intentId:"other"},{occurredAt:t2},{attempt:2},{occurredAt:"2030-01-07T00:00:00.000Z"}]){
  const l=start([event(patch)]);assert.deepEqual(apply(l),fail("EVENT_MISMATCH"));assert.equal(l.snapshot().revision,1);assert.equal(l.snapshot().receipts.length,0);
 }
});
test("verified approval payment uses explicitly accepted artist quote",()=>{
 const a=acceptedRequest(catalog,"request-a",{id:"quote-one",durationMinutes:90,session:{start:"2030-01-07T18:30:00.000Z",end:"2030-01-07T20:00:00.000Z"},price:usd(20000)});
 const e=event({bookingId:a.id,intentId:a.id,amount:usd(3000)});
 const l=ledger({requests:[a],verifiedEvents:[e]});
 unwrap(l.beginApproval(0,clock,client,customer,{requestId:a.id,requestRevision:a.revision,offerId:a.offer.id,acceptedPrice:a.offer.price}));
 const r=unwrap(apply(l));assert.equal(r.mode,"approval");assert.equal(r.status,"confirmed");assert.deepEqual(reservationBalance(r).due,usd(17000));
});
test("failure allows owner retry without changing deadline",()=>{
 const l=start([failed(),event({id:"event-two",attempt:2,occurredAt:t3})]);
 assert.equal(unwrap(apply(l)).intent.state,"failed");
 assert.deepEqual(l.retryPayment(2,t2,manager,customer,"instant-a"),fail("DENIED"));
 const r=unwrap(l.retryPayment(2,t2,client,customer,"instant-a"));assert.equal(r.intent.attempt,2);assert.equal(r.intent.holdEnd,deadline);
 assert.equal(unwrap(apply(l,"event-two",t3)).status,"confirmed");
});
test("retry before failure and after hold expiry rejected",()=>{
 const l=start([failed()]);assert.deepEqual(l.retryPayment(1,t1,client,customer,"instant-a"),fail("RETRY_NOT_ALLOWED"));
 unwrap(apply(l));assert.deepEqual(l.retryPayment(2,deadline,client,customer,"instant-a"),fail("HOLD_INACTIVE"));
});
test("stale attempt success and contradictory success after failure reconcile",()=>{
 for(const retry of [false,true]){
  const l=start([failed(),event({id:"event-two",occurredAt:t3})]);unwrap(apply(l));
  if(retry)unwrap(l.retryPayment(2,t2,client,customer,"instant-a"));
  const r=unwrap(apply(l,"event-two",t3));assert.equal(r.status,"awaiting_deposit");assert.equal(r.creditedDeposit.minor,0);assert.equal(disposition(l),"reconcile-stale-attempt");
 }
});
test("out-of-order failure cannot undo paid confirmation",()=>{
 const l=start([event(),failed({id:"event-two",occurredAt:clock})]);unwrap(apply(l));
 assert.equal(unwrap(apply(l,"event-two",t2)).status,"confirmed");assert.equal(disposition(l),"ignored-stale-failure");
});
test("duplicate charge notification never credits twice",()=>{
 const l=start([event(),event({id:"event-two"})]);unwrap(apply(l));
 const r=unwrap(apply(l,"event-two",t2));assert.equal(disposition(l),"duplicate-charge");assert.equal(r.creditedDeposit.minor,2700);
});
test("different successful charge after confirmation goes to reconciliation",()=>{
 const l=start([event(),event({id:"event-two",chargeId:"charge-two",occurredAt:t2})]);unwrap(apply(l));
 const r=unwrap(apply(l,"event-two",t2));assert.equal(disposition(l),"reconcile-additional");assert.equal(r.creditedDeposit.minor,2700);
});
test("charge identity collision across bookings denied",()=>{
 const a=event(),b=event({id:"event-two",bookingId:"instant-b",intentId:"instant-b",occurredAt:t2});
 const l=start([a,b]);unwrap(apply(l));
 const input=instantInput(catalog,"instant-b",{artistId:guestRecord.artist.id,offeringId:"fixed-b",mode:"instant",durationMinutes:120});
 unwrap(l.beginInstant(2,t1,client,customer,input));
 assert.deepEqual(apply(l,"event-two",t2),fail("CHARGE_COLLISION"));
});
test("late payment at exact expiry never reclaims slot",()=>{
 const l=start([event({occurredAt:deadline})]);const r=unwrap(apply(l,"event-one",deadline));
 assert.equal(r.status,"expired");assert.equal(disposition(l),"reconcile-late");assert.equal(r.creditedDeposit.minor,0);
});
test("timely payment notification delayed past deadline is distinguished",()=>{
 const l=start([event()]);const r=unwrap(apply(l,"event-one",late));
 assert.equal(r.status,"expired");assert.equal(disposition(l),"reconcile-delayed");
});
test("delayed payment cannot reclaim reassigned appointment",()=>{
 const l=start([event()]);const b=unwrap(l.beginInstant(1,deadline,client,customer,instantInput(catalog,"instant-b")));
 const r=unwrap(apply(l,"event-one",late));assert.equal(r.status,"expired");assert.equal(disposition(l),"reconcile-delayed");
 assert.equal(l.snapshot().reservations.find(x=>x.id===b.id).status,"awaiting_deposit");
});
test("last millisecond before deadline can confirm",()=>{
 const l=start([event({occurredAt:beforeDeadline})]);assert.equal(unwrap(apply(l,"event-one",beforeDeadline)).status,"confirmed");
});
test("management waiver audited, original deposit basis retained, no collection",()=>{
 const l=start();for(const p of [anon,client,artistA,{...manager,status:"deactivated"}])assert.deepEqual(l.waiveDeposit(1,t1,p,"instant-a","Synthetic exception"),fail("DENIED"));
 assert.deepEqual(l.waiveDeposit(1,t1,manager,"instant-a"," "),fail("INVALID_WAIVER"));
 const r=unwrap(l.waiveDeposit(1,t1,manager,"instant-a","Synthetic exception"));assert.equal(r.status,"confirmed");assert.equal(r.intent.state,"waived");
 assert.deepEqual(r.waiver.waivedAmount,usd(2700));assert.equal(r.waiver.accountId,manager.accountId);assert.equal(r.creditedDeposit.minor,0);
 assert.deepEqual(reservationBalance(r).due,usd(18000));
});
test("waiver rejected after collection or expiry; no stale revision race",()=>{
 const l=start([event()]);unwrap(apply(l));assert.deepEqual(l.waiveDeposit(1,t2,manager,"instant-a","Synthetic"),fail("STALE_LEDGER"));
 assert.deepEqual(l.waiveDeposit(2,t2,manager,"instant-a","Synthetic"),fail("WAIVER_NOT_ALLOWED"));
 const other=start();assert.deepEqual(other.waiveDeposit(1,deadline,manager,"instant-a","Synthetic"),fail("WAIVER_NOT_ALLOWED"));
});
test("payment arriving after waiver requires reconciliation and no credit",()=>{
 const l=start([event({occurredAt:t2})]);unwrap(l.waiveDeposit(1,t1,manager,"instant-a","Synthetic"));
 const r=unwrap(apply(l,"event-one",t2));assert.equal(r.status,"confirmed");assert.equal(r.intent.state,"waived");assert.equal(disposition(l),"reconcile-additional");assert.equal(r.creditedDeposit.minor,0);
});
test("known unresolved collection prevents waiver",()=>{
 const l=start([failed(),event({id:"event-two",occurredAt:t2})]);unwrap(apply(l));unwrap(apply(l,"event-two",t2));
 assert.deepEqual(l.waiveDeposit(3,t3,manager,"instant-a","Synthetic"),fail("WAIVER_NOT_ALLOWED"));
});
test("price proposals require artist ownership and exact customer acceptance",()=>{
 const l=start([event()]);unwrap(apply(l));
 for(const p of [manager,artistB,client])assert.deepEqual(l.proposePrice(2,t2,p,"instant-a",{id:"price-one",price:usd(20000)}),fail("DENIED"));
 const proposed=unwrap(l.proposePrice(2,t2,artistA,"instant-a",{id:"price-one",price:usd(20000)}));assert.equal(proposed.finalPrice.minor,18000);
 assert.deepEqual(l.acceptPrice(3,t3,artistA,customer,"instant-a",{id:"price-one",price:usd(20000)}),fail("DENIED"));
 assert.deepEqual(l.acceptPrice(3,t3,client,customer,"instant-a",{id:"price-one",price:usd(20001)}),fail("TERMS_MISMATCH"));
 const r=unwrap(l.acceptPrice(3,t3,client,customer,"instant-a",{id:"price-one",price:usd(20000)}));
 assert.equal(r.acceptedPrice.minor,18000);assert.equal(r.depositDue.minor,2700);assert.equal(r.finalPrice.minor,20000);assert.equal(reservationBalance(r).due.minor,17300);
});
test("replaced price proposal cannot be accepted; overpayment flagged not refunded",()=>{
 const l=start([event()]);unwrap(apply(l));
 unwrap(l.proposePrice(2,t2,artistA,"instant-a",{id:"price-one",price:usd(1000)}));
 unwrap(l.proposePrice(3,t2,artistA,"instant-a",{id:"price-two",price:usd(2000)}));
 assert.deepEqual(l.acceptPrice(4,t3,client,customer,"instant-a",{id:"price-one",price:usd(1000)}),fail("TERMS_MISMATCH"));
 const r=unwrap(l.acceptPrice(4,t3,client,customer,"instant-a",{id:"price-two",price:usd(2000)}));
 assert.deepEqual(reservationBalance(r),{due:usd(0),overpaid:usd(700)});assert.equal(r.creditedDeposit.minor,2700);
});
test("balance rejects malformed input and never becomes negative",()=>{
 assert.equal(calculateBalance(usd(-1),usd(0)),null);assert.deepEqual(calculateBalance(usd(1),usd(2)),{due:usd(0),overpaid:usd(1)});
});
test("event and waiver snapshots detached, stale command cannot mutate state",()=>{
 const l=start([event()]);const r=unwrap(apply(l));const snap=l.snapshot();r.intent.state="failed";snap.receipts[0].event.amount.minor=0;
 assert.equal(l.snapshot().reservations[0].intent.state,"paid");assert.equal(l.snapshot().receipts[0].event.amount.minor,2700);
 assert.deepEqual(l.applyVerifiedEvent(1,t2,"event-one"),fail("STALE_LEDGER"));
});

test("known unresolved collection stops another retry without extending hold",()=>{
 const l=start([failed(),event({id:"event-two",occurredAt:t2})]);unwrap(apply(l));unwrap(apply(l,"event-two",t2));
 assert.deepEqual(l.retryPayment(3,t3,client,customer,"instant-a"),fail("RECONCILIATION_REQUIRED"));
 assert.equal(l.snapshot().reservations[0].intent.holdEnd,deadline);
});
test("historical attempt start times reject impossible occurrence timestamps",()=>{
 const l=start([failed(),failed({id:"event-two",attempt:2,occurredAt:t3}),event({id:"event-three",attempt:2,occurredAt:t1})]);
 unwrap(apply(l));unwrap(l.retryPayment(2,t2,client,customer,"instant-a"));unwrap(apply(l,"event-two",t3));
 unwrap(l.retryPayment(4,t3,client,customer,"instant-a"));
 assert.deepEqual(apply(l,"event-three",t3),fail("EVENT_MISMATCH"));
 assert.deepEqual(l.snapshot().reservations[0].intent.attemptStarts,[clock,t2,t3]);
});
test("deposit basis snapshot preserves artist setting independently of final price",()=>{
 const l=start([event()]);const r=unwrap(apply(l));assert.deepEqual(r.depositBasis,{kind:"percentage",basisPoints:1500});
 assert.equal(r.depositDue.minor,2700);
});

test("management waiver requires explicit correct booking ID and separate reason",()=>{
 const l=start();const before=l.snapshot();
 assert.deepEqual(l.waiveDeposit(1,t1,manager,"Synthetic exception"),fail("INVALID_WAIVER"));
 assert.deepEqual(l.waiveDeposit(1,t1,manager,"missing-booking","Synthetic exception"),fail("WAIVER_NOT_ALLOWED"));
 assert.deepEqual(l.snapshot(),before);
 const r=unwrap(l.waiveDeposit(1,t1,manager,"instant-a","Synthetic exception"));
 assert.equal(r.waiver.bookingId,"instant-a");assert.equal(r.waiver.reason,"Synthetic exception");
});

import {SyntheticVerifiedPaymentAdapter,checkoutContract,privateDepositReceipt} from "../apps/web/src/domain/sealed-vault.ts";
import {repo as vaultRepo,command as vaultCommand,secondInput as vaultSecondInput} from "./fixtures/bloom.ts";
import {noDepositCatalog} from "./fixtures/reservations.ts";
const delivery=(e,reference="fixture-delivery-a")=>({reference,event:e});
const vaultStart=(events=[event()])=>{const r=vaultRepo({verifiedEvents:events});assert.ok(r.transact(0,clock,[vaultCommand()]).ok);return r;};
test("SV-01 checkout reads accepted amount, zero-deposit and original deadline",()=>{
 const r=vaultStart().snapshot().ledger.reservations[0];
 assert.deepEqual(checkoutContract(r,clock),{kind:"payment-required",bookingId:r.id,intentId:r.intent.id,attempt:1,amount:usd(2700),holdExpiresAt:deadline});
 assert.equal(checkoutContract(r,deadline).kind,"unavailable");
 const z=vaultRepo({catalog:noDepositCatalog});assert.ok(z.transact(0,clock,[vaultCommand(instantInput(noDepositCatalog))]).ok);
 assert.deepEqual(checkoutContract(z.snapshot().ledger.reservations[0],clock),{kind:"no-payment-required",bookingId:"instant-a"});
});
test("SV-02 exact verified delivery binds every field and rejects extra claims",()=>{
 const e=event(),d=delivery(e),a=new SyntheticVerifiedPaymentAdapter([d]),r=vaultStart(),before=r.snapshot();
 for(const bad of [e.id,e,{...d,reference:e.id},{...d,verified:true},delivery({...e,bookingId:"other"}),delivery({...e,intentId:"other"}),delivery({...e,attempt:2}),delivery({...e,occurredAt:t2}),delivery({...e,amount:usd(2701)}),delivery({...e,amount:{currency:"EUR",minor:2700}}),delivery({...e,chargeId:"other"}),delivery({...e,outcome:"failed",chargeId:null}),delivery({...e,extra:true})]){
  assert.deepEqual(a.ingest(r,1,t1,bad),fail("UNVERIFIED_EVENT"));assert.deepEqual(r.snapshot(),before);
 }
 assert.equal(a.ingest(r,0,t1,d).reason,"STALE_REPOSITORY");
 assert.equal(a.ingest(r,1,clock,d).ok,false);
 assert.ok(a.ingest(r,1,t1,d).ok);
 assert.equal(r.snapshot().ledger.reservations[0].status,"confirmed");
});
test("SV-02 immutable fixture and independent ledger binding",()=>{
 const e=event(),d=delivery(e),a=new SyntheticVerifiedPaymentAdapter([d]);
 d.event.amount.minor=999;assert.equal(a.ingest(vaultStart(),1,t1,d).ok,false);
 const original=delivery(event());assert.ok(a.ingest(vaultStart(),1,t1,original).ok);
 const r=vaultStart([event({amount:usd(2701)})]),before=r.snapshot();
 assert.equal(a.ingest(r,1,t1,original).ok,false);assert.deepEqual(r.snapshot(),before);
 assert.throws(()=>new SyntheticVerifiedPaymentAdapter([original,delivery(event({amount:usd(1)}),"fixture-other")]),/INVALID_PAYMENT_FIXTURES/);
 assert.throws(()=>new SyntheticVerifiedPaymentAdapter([delivery(event(),"event-one")]),/INVALID_PAYMENT_FIXTURES/);
});
test("SV-03 duplicate delivery is a true repository and ledger no-op",()=>{
 const e=event(),d=delivery(e),again=delivery(e,"fixture-delivery-b"),a=new SyntheticVerifiedPaymentAdapter([d,again]),r=vaultStart();
 assert.ok(a.ingest(r,1,t1,d).ok);const before=r.snapshot();
 for(const v of [d,again]){assert.deepEqual(a.ingest(r,2,t2,v),{ok:true,revision:2,applied:0});assert.deepEqual(r.snapshot(),before);}
 assert.equal(a.ingest(r,1,t2,d).reason,"STALE_REPOSITORY");
});
test("SV-03 duplicate charge and cross-booking collision retain ledger authority",()=>{
 const e=event(),dup=event({id:"event-two"}),collision=event({id:"event-three",bookingId:"instant-b",intentId:"instant-b",occurredAt:t2});
 const d=delivery(e),d2=delivery(dup,"fixture-delivery-b"),d3=delivery(collision,"fixture-delivery-c");
 const r=vaultStart([e,dup,collision]),a=new SyntheticVerifiedPaymentAdapter([d,d2,d3]);
 assert.ok(a.ingest(r,1,t1,d).ok);assert.ok(a.ingest(r,2,t1,d2).ok);
 const snapshot=r.snapshot();assert.equal(snapshot.ledger.receipts.at(-1).disposition,"duplicate-charge");
 assert.equal(snapshot.ledger.reservations[0].creditedDeposit.minor,2700);
 assert.ok(r.transact(3,t1,[vaultCommand(vaultSecondInput())]).ok);
 const before=r.snapshot();assert.equal(a.ingest(r,4,t2,d3).reason,"CHARGE_COLLISION");assert.deepEqual(r.snapshot(),before);
});
test("SV-03 only credited deposits produce detached private receipts",()=>{
 const e=event(),dup=event({id:"event-two"}),d=delivery(e),d2=delivery(dup,"fixture-delivery-b");
 const a=new SyntheticVerifiedPaymentAdapter([d,d2]),r=vaultStart([e,dup]);
 const view=()=>{const s=r.snapshot();return privateDepositReceipt(s.ledger.reservations[0],s.ledger.receipts);};
 assert.equal(view(),null);assert.ok(a.ingest(r,1,t1,d).ok);assert.ok(a.ingest(r,2,t2,d2).ok);
 const receipt=view();assert.deepEqual(receipt,{bookingId:"instant-a",amount:usd(2700),creditedAt:t1});
 receipt.amount.minor=0;assert.equal(view().amount.minor,2700);
 const late=event({occurredAt:deadline}),l=vaultStart([late]),adapter=new SyntheticVerifiedPaymentAdapter([delivery(late)]);
 assert.ok(adapter.ingest(l,1,deadline,delivery(late)).ok);
 const s=l.snapshot();assert.equal(privateDepositReceipt(s.ledger.reservations[0],s.ledger.receipts),null);
});

import {intakeConfig as vaultIntakeConfig} from "./fixtures/requests.ts";
test("SV-04 retry races, old failure and current attempt preserve original hold",()=>{
 const a=failed(),b=failed({id:"event-two",occurredAt:t2}),c=event({id:"event-three",attempt:2,occurredAt:t3});
 const r=vaultStart([a,b,c]),adapter=new SyntheticVerifiedPaymentAdapter([delivery(a),delivery(b,"fixture-b"),delivery(c,"fixture-c")]);
 assert.ok(adapter.ingest(r,1,t1,delivery(a)).ok);
 const retry={kind:"retry",bookingId:"instant-a",actor:{kind:"account",accountId:customer.accountId}};
 assert.ok(r.transact(2,t2,[retry]).ok);
 const before=r.snapshot();
 assert.equal(r.transact(2,t2,[retry]).reason,"STALE_REPOSITORY");
 assert.equal(r.transact(3,t2,[retry]).reason,"RETRY_NOT_ALLOWED");assert.deepEqual(r.snapshot(),before);
 assert.ok(adapter.ingest(r,3,t2,delivery(b,"fixture-b")).ok);
 assert.equal(r.snapshot().ledger.receipts.at(-1).disposition,"ignored-stale-failure");
 assert.equal(r.snapshot().ledger.reservations[0].intent.state,"pending");
 assert.ok(adapter.ingest(r,4,t3,delivery(c,"fixture-c")).ok);
 const i=r.snapshot().ledger.reservations[0].intent;
 assert.deepEqual(i.attemptStarts,[clock,t2]);assert.equal(i.holdEnd,deadline);assert.equal(i.state,"paid");
});
test("SV-04 replay of failed event cannot reset retry or consume a revision",()=>{
 const e=failed(),r=vaultStart([e]),a=new SyntheticVerifiedPaymentAdapter([delivery(e)]);
 assert.ok(a.ingest(r,1,t1,delivery(e)).ok);
 assert.ok(r.transact(2,t2,[{kind:"retry",bookingId:"instant-a",actor:{kind:"account",accountId:customer.accountId}}]).ok);
 const before=r.snapshot();
 assert.deepEqual(a.ingest(r,3,t3,delivery(e)),{ok:true,revision:3,applied:0});
 assert.deepEqual(r.snapshot(),before);
});
test("SV-05 restart advisory requires expiry, ownership and recorded failure",()=>{
 const e=failed(),l=start([e]),read=now=>l.restartEligibility(client,customer,"instant-a",now);
 assert.equal(read(clock).kind,"hold-active");
 assert.equal(read(deadline).kind,"payment-evidence-pending");
 unwrap(apply(l));const before=l.snapshot();
 assert.deepEqual(read(deadline),{bookingId:"instant-a",kind:"identity-policy-pending"});
 assert.equal(l.restartEligibility(manager,customer,"instant-a",deadline),null);
 assert.equal(l.restartEligibility(client,{...customer,id:"other"},"instant-a",deadline),null);
 assert.deepEqual(l.snapshot(),before);
 assert.equal(l.beginInstant(2,deadline,client,customer,instantInput()).reason,"DUPLICATE_BOOKING");
});
test("SV-05 pending retry and late failure do not prove expired checkout safe",()=>{
 const l=start([failed()]);unwrap(apply(l));unwrap(l.retryPayment(2,t2,client,customer,"instant-a"));
 assert.equal(l.restartEligibility(client,customer,"instant-a",deadline).kind,"payment-evidence-pending");
 const delayed=start([failed()]);unwrap(apply(delayed,"event-one",deadline));
 assert.equal(delayed.restartEligibility(client,customer,"instant-a",deadline).kind,"payment-evidence-pending");
});
test("SV-05 expired checkout revalidates occupancy and current terms without mutation",()=>{
 const l=start([failed()]);unwrap(apply(l));
 const r=l.snapshot().reservations[0],inputs={catalog,intakeConfigs:[vaultIntakeConfig,{...vaultIntakeConfig,artistId:guestRecord.artist.id}],requests:[],occupancy:[]};
 const changed=[{...artistRecord,offerings:[{...fixed,price:usd(19000)},custom]},guestRecord];
 const price=l.forkCurrent({...inputs,catalog:changed},deadline);
 assert.equal(price.restartEligibility(client,customer,r.id,deadline).kind,"terms-changed");
 const dep=l.forkCurrent({...inputs,catalog:[{...artistRecord,artist:{...artistRecord.artist,deposit:{kind:"percentage",basisPoints:2000}}},guestRecord]},deadline);
 assert.equal(dep.restartEligibility(client,customer,r.id,deadline).kind,"terms-changed");
 const busy=l.forkCurrent({...inputs,occupancy:[{artistId:r.artistId,kind:"confirmed",range:r.candidate.occupied}]},deadline);
 assert.equal(busy.restartEligibility(client,customer,r.id,deadline).kind,"slot-unavailable");
 const resources={resources:[{id:"chair",capacity:1}],rules:[{offeringId:fixed.id,needs:[{resourceId:"chair",units:1}]}],occupied:[{resourceId:"chair",units:1,range:r.candidate.occupied}]};
 const resource=l.forkCurrent({...inputs,resources},deadline);
 assert.equal(resource.restartEligibility(client,customer,r.id,deadline).kind,"slot-unavailable");
 unwrap(l.beginInstant(2,deadline,client,customer,instantInput(catalog,"instant-b")));
 const before=l.snapshot();assert.equal(l.restartEligibility(client,customer,r.id,deadline).kind,"slot-unavailable");
 assert.deepEqual(l.snapshot(),before);
});
test("SV-06 known stale collection blocks further checkout and all restart paths",()=>{
 const f=failed(),stale=event({id:"event-two",occurredAt:t3}),current=event({id:"event-three",attempt:2,occurredAt:t3,chargeId:"charge-two"});
 const l=start([f,stale,current]);unwrap(apply(l));unwrap(l.retryPayment(2,t2,client,customer,"instant-a"));
 unwrap(apply(l,"event-two",t3));
 const view=()=>{const s=l.snapshot();return checkoutContract(s.reservations[0],s.now,s.receipts);};
 assert.equal(view().kind,"reconciliation-required");
 assert.equal(l.restartEligibility(client,customer,"instant-a",deadline).kind,"reconciliation-required");
 unwrap(apply(l,"event-three",t3));assert.equal(disposition(l),"reconcile-additional");
 const s=l.snapshot();assert.equal(s.reservations[0].creditedDeposit.minor,0);
 assert.equal(privateDepositReceipt(s.reservations[0],s.receipts),null);
 assert.equal(view().kind,"reconciliation-required");
});
test("SV-06 delayed collection after reassignment cannot create receipt or reopen expired booking",()=>{
 const e=event(),l=start([e]);unwrap(l.beginInstant(1,deadline,client,customer,instantInput(catalog,"instant-b")));
 unwrap(apply(l,"event-one",late));const s=l.snapshot(),old=s.reservations[0],replacement=s.reservations[1];
 assert.equal(old.status,"expired");assert.equal(replacement.status,"awaiting_deposit");
 assert.equal(checkoutContract(old,late,s.receipts).kind,"reconciliation-required");
 assert.equal(privateDepositReceipt(old,s.receipts),null);
 assert.equal(l.restartEligibility(client,customer,old.id,late).kind,"reconciliation-required");
 assert.equal(replacement.creditedDeposit.minor,0);
});
test("SV-06 credited receipt survives additional collection but checkout signals reconciliation",()=>{
 const l=start([event(),event({id:"event-two",chargeId:"charge-two",occurredAt:t2})]);
 unwrap(apply(l));unwrap(apply(l,"event-two",t2));const s=l.snapshot(),r=s.reservations[0];
 assert.equal(checkoutContract(r,t2,s.receipts).kind,"reconciliation-required");
 assert.deepEqual(privateDepositReceipt(r,s.receipts),{bookingId:r.id,amount:usd(2700),creditedAt:t1});
 assert.equal(r.creditedDeposit.minor,2700);
});

import {financialRecoveryProjection,reviewProposal} from "../apps/web/src/domain/balanced-harvest.ts";
import {reservationFinancialProjection} from "../apps/web/src/domain/reservations.ts";
test("SV-07 financial projection retains accepted deposit credit after explicit price acceptance",()=>{
 const l=start([event()]);unwrap(apply(l));
 unwrap(l.proposePrice(2,t2,artistA,"instant-a",{id:"harvest-price",price:usd(2000)}));
 assert.equal(reservationFinancialProjection(l.snapshot().reservations[0]).finalPrice.minor,18000);
 unwrap(l.acceptPrice(3,t3,client,customer,"instant-a",{id:"harvest-price",price:usd(2000)}));
 const s=l.snapshot(),r=s.reservations[0],v=financialRecoveryProjection(r,s.receipts);
 assert.deepEqual(v.acceptedPrice,usd(18000));assert.deepEqual(v.depositDue,usd(2700));
 assert.deepEqual(v.finalPrice,usd(2000));assert.deepEqual(v.creditedDeposit,usd(2700));
 assert.deepEqual(v.balance,{due:usd(0),overpaid:usd(700)});assert.equal(v.reviewRequired,true);
 v.finalPrice.minor=0;assert.equal(l.snapshot().reservations[0].finalPrice.minor,2000);
});
test("SV-08 waiver never manufactures a credited collection or refund proposal",()=>{
 const l=start();unwrap(l.waiveDeposit(1,t1,manager,"instant-a","Synthetic waiver"));
 const s=l.snapshot(),r=s.reservations[0],v=financialRecoveryProjection(r,s.receipts);
 assert.equal(v.depositWaived,true);assert.deepEqual(v.creditedDeposit,usd(0));
 assert.equal(reviewProposal(r,s.receipts,"refund-review",usd(1)),null);
 assert.deepEqual(v.balance.due,usd(18000));
});
test("SV-08 refund review is bounded by verified credited deposit and never executes",()=>{
 const l=start([event()]);unwrap(apply(l));const s=l.snapshot(),r=s.reservations[0];
 for(const amount of [usd(0),usd(-1),usd(2701),{currency:"EUR",minor:1},null])assert.equal(reviewProposal(r,s.receipts,"refund-review",amount),null);
 assert.deepEqual(reviewProposal(r,s.receipts,"refund-review",usd(2700)),{kind:"refund-review",amount:usd(2700)});
 assert.equal(reviewProposal(r,[],"refund-review",usd(1)),null);assert.deepEqual(l.snapshot(),s);
});
test("SV-09 recovery counts distinct unresolved collections, not duplicate notices",()=>{
 const l=start([event(),event({id:"event-two",chargeId:"charge-two",occurredAt:t2}),event({id:"event-three",chargeId:"charge-two",occurredAt:t2})]);
 unwrap(apply(l));unwrap(apply(l,"event-two",t2));unwrap(apply(l,"event-three",t3));
 const s=l.snapshot(),v=financialRecoveryProjection(s.reservations[0],s.receipts);
 assert.deepEqual(v.creditedDeposit,usd(2700));assert.equal(v.duplicateNotifications,1);
 assert.deepEqual(v.unresolvedCollections,{count:1,amount:usd(2700),byCategory:{"reconcile-late":0,"reconcile-delayed":0,"reconcile-additional":1,"reconcile-stale-attempt":0}});
 assert.equal(v.reviewRequired,true);assert.equal(v.settlement,"policy-pending");
 assert.ok(!JSON.stringify(v).includes("charge-two")&&!JSON.stringify(v).includes("event-two"));
});
test("SV-09 late collection cannot be mistaken for credited refundable deposit",()=>{
 const l=start([event({occurredAt:deadline})]);unwrap(apply(l,"event-one",deadline));
 const s=l.snapshot(),r=s.reservations[0],v=financialRecoveryProjection(r,s.receipts);
 assert.equal(v.unresolvedCollections.byCategory["reconcile-late"],1);
 assert.deepEqual(v.creditedDeposit,usd(0));assert.equal(reviewProposal(r,s.receipts,"refund-review",usd(1)),null);
 assert.deepEqual(reviewProposal(r,s.receipts,"reconciliation-review",undefined),{kind:"reconciliation-review"});
 assert.equal(reviewProposal(r,s.receipts,"reconciliation-review",usd(1)),null);
});
test("SV-09 exact aggregate reports overflow without imprecise money",()=>{
 const l=start([event()]);unwrap(apply(l));const s=l.snapshot(),r=s.reservations[0];
 const make=(id)=>({event:{...event(),id,chargeId:id,amount:usd(Number.MAX_SAFE_INTEGER)},receivedAt:t2,disposition:"reconcile-additional"});
 const v=financialRecoveryProjection(r,[...s.receipts,make("large-a"),make("large-b")]);
 assert.equal(v.unresolvedCollections.count,2);assert.equal(v.unresolvedCollections.amount,null);
 assert.equal(v.reviewRequired,true);
});
