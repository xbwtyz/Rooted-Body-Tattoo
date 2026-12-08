import {test} from "node:test";
import assert from "node:assert/strict";
import {SyntheticReservationLedger,reservationBooking,reservationOccupancy} from "../apps/web/src/domain/reservations.ts";
import {isBooking,isCheckoutHold} from "../apps/web/src/domain/contracts.ts";
import {decide} from "../apps/web/src/domain/authorization.ts";
import {catalog,artistRecord,guestRecord,fixed,custom,customRequest,fixedRequest} from "./fixtures/offerings.ts";
import {customer,client,artistA,artistB,manager,anon} from "./fixtures/studio.ts";
import {query,busy} from "./fixtures/calendar.ts";
import {intakeConfig,intake,requestInput,quote} from "./fixtures/requests.ts";
import {clock,deadline,beforeDeadline,ledger,instantInput,acceptedRequest,noDepositCatalog} from "./fixtures/reservations.ts";
const fail=reason=>({ok:false,reason});
const unwrap=r=>{assert.equal(r.ok,true,JSON.stringify(r));assert.ok(isBooking(reservationBooking(r.reservation)));return r.reservation;};
const begin=(l,input=instantInput(),rev=0,now=clock,p=client,c=customer)=>l.beginInstant(rev,now,p,c,input);
const approvalInput=r=>({requestId:r.id,requestRevision:r.revision,offerId:r.offer.id,acceptedPrice:r.offer.price});
const beginApproval=(l,r,rev=0,now=clock,p=client,c=customer,input=approvalInput(r))=>l.beginApproval(rev,now,p,c,input);
test("invalid or duplicate trusted seed records fail closed",()=>{
 for(const changes of [{now:"bad"},{catalog:null},{occupancy:[{}]},{intakeConfigs:[intakeConfig,intakeConfig]},{requests:new Array(1)}])assert.throws(()=>ledger(changes),/INVALID_LEDGER_SEED/);
 const r=acceptedRequest();assert.throws(()=>ledger({requests:[r,r]}),/INVALID_LEDGER_SEED/);
});
test("instant booking creates exclusive 30-minute hold and canonical booking projection",()=>{
 const l=ledger(),r=unwrap(begin(l));
 assert.equal(r.status,"awaiting_deposit");assert.equal(r.deposit,"required");assert.ok(isCheckoutHold(r.hold));
 assert.deepEqual(r.hold.range,{start:clock,end:deadline});assert.equal(r.hold.bookingId,r.id);
 assert.deepEqual(reservationBooking(r).slot,r.candidate.session);assert.equal(l.snapshot().revision,1);
 assert.deepEqual(reservationOccupancy(r,clock).range,r.candidate.occupied);
});
test("zero configured deposit confirms without payment hold",()=>{
 const l=ledger({catalog:noDepositCatalog}),r=unwrap(begin(l,instantInput(noDepositCatalog)));
 assert.equal(r.status,"confirmed");assert.equal(r.hold,null);assert.equal(r.deposit,"not-required");
 assert.equal(reservationOccupancy(r,deadline).kind,"confirmed");
});
test("free appointment confirms without payment even when artist has positive deposit setting",()=>{
 const cat=[{...artistRecord,offerings:[{...fixed,price:{currency:"USD",minor:0}}]},guestRecord];
 const r=unwrap(begin(ledger({catalog:cat}),instantInput(cat)));
 assert.equal(r.acceptedPrice.minor,0);assert.equal(r.status,"confirmed");assert.equal(r.hold,null);
});
test("missing deposit policy blocks; excessive fixed deposit caps under P02",()=>{
 for(const deposit of [null]){
  const cat=[{...artistRecord,artist:{...artistRecord.artist,deposit}},guestRecord];
  const l=ledger({catalog:cat});assert.deepEqual(begin(l,instantInput(cat)),fail("DEPOSIT_POLICY_PENDING"));assert.equal(l.snapshot().revision,0);
 }
 const cat=[{...artistRecord,artist:{...artistRecord.artist,deposit:{kind:"amount",amount:{currency:"USD",minor:999999}}}},guestRecord];
 const r=unwrap(begin(ledger({catalog:cat}),instantInput(cat)));assert.equal(r.depositDue.minor,r.acceptedPrice.minor);assert.equal(r.status,"awaiting_deposit");
});
test("zero percent setting confirms without a hold",()=>{
 const cat=[{...artistRecord,artist:{...artistRecord.artist,deposit:{kind:"percentage",basisPoints:0}}},guestRecord];
 assert.equal(unwrap(begin(ledger({catalog:cat}),instantInput(cat))).status,"confirmed");
});
test("two simultaneous instant attempts from the same revision cannot both commit",()=>{
 const l=ledger(),a=instantInput(),b=instantInput(catalog,"instant-b");
 unwrap(begin(l,a));assert.deepEqual(begin(l,b),fail("STALE_LEDGER"));
 assert.deepEqual(begin(l,b,1),fail("STALE_CANDIDATE"));assert.equal(l.snapshot().reservations.length,1);
});
test("hold occupies buffers, not just session",()=>{
 const l=ledger(),a=instantInput(),b=instantInput(catalog,"instant-b");
 unwrap(begin(l,a));
 const shifted={...b.candidate,session:{start:"2030-01-07T20:30:00.000Z",end:"2030-01-07T22:30:00.000Z"},occupied:{start:"2030-01-07T20:15:00.000Z",end:"2030-01-07T23:00:00.000Z"}};
 assert.deepEqual(begin(l,{...b,candidate:shifted},1),fail("STALE_CANDIDATE"));
});
test("hold releases at exact deadline; no earlier release",()=>{
 const l=ledger(),a=unwrap(begin(l)),b=instantInput(catalog,"instant-b");
 assert.ok(reservationOccupancy(a,beforeDeadline));assert.equal(reservationOccupancy(a,deadline),null);
 assert.deepEqual(begin(l,b,1,beforeDeadline),fail("STALE_CANDIDATE"));
 const replacement=unwrap(begin(l,b,1,deadline));assert.equal(replacement.status,"awaiting_deposit");
 const snapshot=l.snapshot();assert.equal(snapshot.reservations[0].status,"expired");assert.equal(snapshot.reservations[0].hold.range.end,deadline);
});
test("explicit expiry respects boundary and records expired IDs exactly once",()=>{
 const l=ledger();unwrap(begin(l));
 assert.deepEqual(l.expire(1,beforeDeadline),{ok:true,revision:2,expired:[]});
 assert.deepEqual(l.expire(2,deadline),{ok:true,revision:3,expired:["instant-a"]});
 assert.deepEqual(l.expire(3,deadline),{ok:true,revision:4,expired:[]});
 assert.equal(l.snapshot().reservations[0].status,"expired");
});
test("retrying same booking cannot extend its original hold",()=>{
 const l=ledger(),a=instantInput();unwrap(begin(l,a));
 assert.deepEqual(begin(l,a,1,beforeDeadline),fail("DUPLICATE_BOOKING"));
 assert.deepEqual(begin(l,a,1,deadline),fail("DUPLICATE_BOOKING"));
 assert.equal(l.snapshot().reservations[0].hold.range.end,deadline);
});
test("confirmed appointment remains occupied after hypothetical hold deadline",()=>{
 const l=ledger({catalog:noDepositCatalog});unwrap(begin(l,instantInput(noDepositCatalog)));
 assert.deepEqual(begin(l,instantInput(noDepositCatalog,"instant-b"),1,deadline),fail("STALE_CANDIDATE"));
 assert.deepEqual(l.expire(1,deadline).expired,[]);assert.equal(l.snapshot().reservations[0].status,"confirmed");
});
test("instant requires matching terms, catalog revisions and candidate",()=>{
 const l=ledger(),a=instantInput();
 assert.deepEqual(begin(l,{...a,acceptedPrice:{currency:"USD",minor:1}}),fail("TERMS_MISMATCH"));
 assert.deepEqual(begin(l,{...a,previous:{...a.previous,offeringRevision:"stale"}}),fail("STALE_OFFERING"));
 assert.deepEqual(begin(l,{...a,candidate:{...a.candidate,occupied:a.candidate.session}}),fail("STALE_CANDIDATE"));
 assert.equal(l.snapshot().revision,0);
});
test("instant rejects invalid mode, intake and reference scope",()=>{
 const l=ledger(),a=instantInput();
 assert.deepEqual(begin(l,{...a,selection:{...a.selection,mode:"approval"}}),fail("INVALID_RESERVATION"));
 assert.deepEqual(begin(l,{...a,intake:{...intake,answers:[]}}),fail("REQUIRED_FIELD"));
 assert.deepEqual(begin(l,{...a,intake:{...intake,references:[{id:"image-a",bookingId:"other",storageKey:"references/other/image-a",contentType:"image/webp",bytes:1}]}}),fail("INVALID_REFERENCE"));
});
test("customer and scoped guest ownership enforced; management cannot book on behalf",()=>{
 const l=ledger(),a=instantInput();
 for(const p of [anon,manager,artistA,artistB,{...client,customerId:"other"},{...client,accountId:"other"}])assert.deepEqual(begin(l,a,0,clock,p),fail("DENIED"));
 const guest={kind:"guest-booking",bookingId:a.id,expiresAt:deadline,revoked:false};
 assert.deepEqual(begin(l,a,0,clock,{...guest,bookingId:"other"}),fail("DENIED"));
 assert.deepEqual(begin(l,a,0,clock,{...guest,revoked:true}),fail("DENIED"));
 assert.equal(unwrap(begin(l,a,0,clock,guest,{...customer,accountId:null})).customerId,customer.id);
});
test("client payment and waiver flags cannot confirm a paid booking",()=>{
 const l=ledger(),a={...instantInput(),paid:true,paymentVerified:true,depositWaived:true,status:"confirmed"};
 const r=unwrap(begin(l,a));assert.equal(r.status,"awaiting_deposit");assert.equal(r.deposit,"required");
 assert.equal(typeof l.confirmPayment,"undefined");assert.equal(decide(client,"booking.confirm",{kind:"booking",booking:reservationBooking(r)}),"deny");
 assert.equal(decide(manager,"payment.confirm",{kind:"booking",booking:reservationBooking(r)}),"deny");
});
test("accepted approval converges on same reservation hold contract",()=>{
 const a=acceptedRequest(),l=ledger({requests:[a]});const r=unwrap(beginApproval(l,a));
 assert.equal(r.mode,"approval");assert.equal(r.id,a.id);assert.equal(r.source.offerId,a.offer.id);assert.equal(r.source.requestRevision,a.revision);
 assert.deepEqual(r.acceptedPrice,a.offer.price);assert.deepEqual(r.hold.range,{start:clock,end:deadline});
});
test("accepted explicit approval quote is honored rather than current estimate",()=>{
 const a=acceptedRequest(catalog,"request-a",{...quote,price:{currency:"USD",minor:20000}});
 const r=unwrap(beginApproval(ledger({requests:[a]}),a));assert.equal(r.acceptedPrice.minor,20000);assert.equal(r.selection.price.amount.minor,13500);
});
test("approval with zero deposit confirms through same lifecycle",()=>{
 const a=acceptedRequest(noDepositCatalog),r=unwrap(beginApproval(ledger({catalog:noDepositCatalog,requests:[a]}),a));
 assert.equal(r.status,"confirmed");assert.equal(r.hold,null);
});
test("approval requires accepted offer and exact revision, ID and price",()=>{
 const a=acceptedRequest(),unaccepted={...a,offer:{...a.offer,acceptedAt:null}};
 assert.deepEqual(beginApproval(ledger({requests:[unaccepted]}),unaccepted),fail("OFFER_NOT_ACCEPTED"));
 const l=ledger({requests:[a]});
 for(const [patch,reason] of [[{requestRevision:1},"STALE_REQUEST"],[{offerId:"other"},"TERMS_MISMATCH"],[{acceptedPrice:{currency:"USD",minor:1}},"TERMS_MISMATCH"]])assert.deepEqual(beginApproval(l,a,0,clock,client,customer,{...approvalInput(a),...patch}),fail(reason));
});
test("approval offer expiry prevents new hold at deadline, but checkout begun before expiry has full 30 minutes",()=>{
 const a=acceptedRequest(catalog,"request-a",{...quote,acceptanceMinutes:2});
 const l=ledger({requests:[a]});
 assert.deepEqual(beginApproval(l,a,0,a.offer.expiresAt),fail("OFFER_EXPIRED"));
 const r=unwrap(beginApproval(l,a));assert.equal(r.hold.range.end,deadline);assert.ok(r.hold.range.end>a.offer.expiresAt);
});
test("approval cannot be converted twice, even after expiry",()=>{
 const a=acceptedRequest(),l=ledger({requests:[a]});unwrap(beginApproval(l,a));
 assert.deepEqual(beginApproval(l,a,1),fail("DUPLICATE_BOOKING"));assert.deepEqual(beginApproval(l,a,1,deadline),fail("DUPLICATE_BOOKING"));
});
test("instant and approval compete for same slot regardless of order",()=>{
 const a=acceptedRequest(),i=instantInput();
 for(const first of ["instant","approval"]){
  const l=ledger({requests:[a]});
  if(first==="instant"){unwrap(begin(l,i));assert.deepEqual(beginApproval(l,a,1),fail("STALE_CANDIDATE"));}
  else{unwrap(beginApproval(l,a));assert.deepEqual(begin(l,i,1),fail("STALE_CANDIDATE"));}
  assert.equal(l.snapshot().reservations.length,1);
 }
});
test("overlapping accepted offers compete without prior reservation",()=>{
 const a=acceptedRequest(),b=acceptedRequest(catalog,"request-b"),l=ledger({requests:[a,b]});
 assert.equal(l.snapshot().reservations.length,0);unwrap(beginApproval(l,a));assert.deepEqual(beginApproval(l,b),fail("STALE_LEDGER"));
 assert.deepEqual(beginApproval(l,b,1),fail("STALE_CANDIDATE"));
});
test("different artists can occupy the same clock time",()=>{
 const l=ledger(),a=instantInput(),b=instantInput(catalog,"instant-b",{...fixedRequest,artistId:guestRecord.artist.id,offeringId:"fixed-b"});
 unwrap(begin(l,a));const r=unwrap(begin(l,b,1));assert.equal(r.artistId,guestRecord.artist.id);assert.equal(l.snapshot().reservations.length,2);
});
test("external authoritative occupancy and deactivation prevent reservation",()=>{
 assert.deepEqual(begin(ledger({occupancy:[busy]})),fail("STALE_CANDIDATE"));
 const a=acceptedRequest(),cat=[{...artistRecord,artist:{...artistRecord.artist,status:"deactivated"}},guestRecord];
 assert.deepEqual(beginApproval(ledger({catalog:cat,requests:[a]}),a),fail("OFFERING_UNAVAILABLE"));
});
test("approval revalidates changed catalog and buffers",()=>{
 const a=acceptedRequest(),cat=[{...artistRecord,offerings:[fixed,{...custom,revision:"new-offer"}]},guestRecord];
 assert.deepEqual(beginApproval(ledger({catalog:cat,requests:[a]}),a),fail("STALE_OFFERING"));
});
test("approval conversion cannot be performed by another customer or artist",()=>{
 const a=acceptedRequest(),l=ledger({requests:[a]});
 for(const p of [anon,manager,artistA,{...client,customerId:"other"}])assert.deepEqual(beginApproval(l,a,0,clock,p),fail("DENIED"));
});
test("instant cannot reuse a request ID",()=>{
 const a=acceptedRequest(),l=ledger({requests:[a]});assert.deepEqual(begin(l,instantInput(catalog,a.id)),fail("DUPLICATE_BOOKING"));
});
test("backward clock, malformed time and stale expiry leave ledger unchanged",()=>{
 const l=ledger();unwrap(begin(l));const before=l.snapshot();
 assert.deepEqual(l.expire(0,deadline),fail("STALE_LEDGER"));
 assert.deepEqual(l.expire(1,"2030-01-07T00:00:00.000Z"),fail("INVALID_TIME"));
 assert.deepEqual(l.expire(1,"bad"),fail("INVALID_TIME"));assert.deepEqual(l.snapshot(),before);
});
test("returned reservation and snapshot cannot mutate authoritative synthetic state",()=>{
 const l=ledger(),r=unwrap(begin(l));r.status="confirmed";r.candidate.session.start="bad";const s=l.snapshot();s.reservations.length=0;
 assert.equal(l.snapshot().reservations.length,1);assert.equal(l.snapshot().reservations[0].status,"awaiting_deposit");
 assert.notEqual(l.snapshot().reservations[0].candidate.session.start,"bad");
});

test("request without an offer cannot be converted even by its owner",()=>{
 const a=acceptedRequest(),r={...a,status:"requested",offer:null};
 const l=ledger({requests:[r]});
 assert.deepEqual(l.beginApproval(0,clock,client,customer,approvalInput(a)),fail("OFFER_NOT_ACCEPTED"));
 assert.equal(l.snapshot().revision,0);
});
