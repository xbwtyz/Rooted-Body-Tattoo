import {test} from "node:test";
import assert from "node:assert/strict";
import {GuardianVines} from "../apps/web/src/domain/guardian-vines.ts";
import {TrustedIdentityDirectory} from "../apps/web/src/domain/trusted-identity.ts";
import {PrivatePassage} from "../apps/web/src/domain/private-passage.ts";
import {repo,access,other,guestCustomer,account,command,secondInput,event,t1,t2,t3,usd} from "./fixtures/bloom.ts";
import {clock,instantInput,acceptedRequest} from "./fixtures/reservations.ts";
import {catalog} from "./fixtures/offerings.ts";
import {customer,resident,guest,confirmed} from "./fixtures/studio.ts";
const end="2030-01-08T00:01:00.000Z";
const request=acceptedRequest();
const guestBooking={...confirmed,id:"bloom-guest-booking",customerId:guestCustomer.id};
const guestInput=instantInput(catalog,guestBooking.id);
const grant=(purpose,id="instant-a",accountId="manager-a")=>({id:"grant-"+purpose+"-"+id,accountId,bookingId:id,purpose,issuedAt:clock,expiresAt:end});
const proof=subject=>({subject,email:"fixture@example.invalid",emailVerified:true,issuedAt:clock,expiresAt:end,sessionId:"session-"+subject,purpose:"session",targetId:null});
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
function fixture(opts={}){
 const r=repo({requests:[request],verifiedEvents:opts.events??[event()]});
 const refs=new Map([["manager-proof",proof("manager-subject")],["artist-proof",proof("artist-subject")],["guest-artist-proof",proof("guest-artist-subject")],["client-proof",proof("client-subject")],["other-proof",proof("other-subject")]]);
 let verifyHook;
 const ids=new TrustedIdentityDirectory({now:clock,accounts:[
  {id:"manager-a",subject:"manager-subject",status:"active",binding:{kind:"management"}},
  {id:resident.accountId,subject:"artist-subject",status:"active",binding:{kind:"artist",artistId:resident.id}},
  {id:guest.accountId,subject:"guest-artist-subject",status:"active",binding:{kind:"artist",artistId:guest.id}},
  {id:customer.accountId,subject:"client-subject",status:"active",binding:{kind:"customer",customerId:customer.id}},
  {id:other.accountId,subject:"other-subject",status:"active",binding:{kind:"customer",customerId:other.id}}],
  artists:[resident,guest],customers:access.customers,bookings:[guestBooking,{...confirmed,id:"instant-a"}, {...confirmed,id:request.id}]},
  {verify(ref){const value=refs.get(ref)??null;verifyHook?.(ref);return value;}});
 const proofs=new Map();
 const passage=new PrivatePassage({now:clock,access,bookings:[guestBooking,{...confirmed,id:"instant-a"}],
  entitlements:[{bookingId:guestBooking.id,scopes:["view","retry","cancel"]},{bookingId:"instant-a",scopes:["view"]}],
  policy:{sessionMinutes:1440,recoveryCooldownMinutes:5}},{verify:ref=>proofs.get(ref)??null},ids);
 const g=new GuardianVines(r,ids,passage,opts.grants??[grant("booking-support"),grant("financial-reconciliation"),grant("deposit-waiver")]);
 return {r,ids,passage,refs,proofs,g,hook(fn){verifyHook=fn;}};
}
const checkout={kind:"instant",input:instantInput()};
const start=f=>ok(f.g.transact(0,clock,"client-proof",checkout));
const confirm=f=>{start(f);ok(f.r.transact(1,t1,[{kind:"verified-event",eventId:"bloom-event"}]));};
function guestReady(f){
 ok(f.r.transact(0,clock,[command(guestInput,{kind:"grant",grantId:"bloom-grant"},guestCustomer.id)]));
 f.passage.requestRecovery(0,clock,{bookingId:guestBooking.id,email:guestCustomer.email},"link-a");
 const p={kind:"link",recordId:"link-a",linkId:"link-a",bookingId:guestBooking.id,customerId:guestCustomer.id,verified:true,issuedAt:clock,expiresAt:end};
 f.proofs.set("link-proof",p);ok(f.passage.redeem(1,clock,"link-proof","session-a"));
 f.proofs.set("guest-proof",{...p,kind:"session",recordId:"session-a"});
}
test("verified account checkout derives customer and actor, ignoring forged fields",()=>{
 const f=fixture();ok(f.g.transact(0,clock,"client-proof",{...checkout,actor:{kind:"account",accountId:other.accountId},customerId:other.id,principal:{kind:"management"}}));
 assert.equal(f.r.snapshot().ledger.reservations[0].customerId,customer.id);
});
test("raw account IDs, grant IDs, and principal objects cannot authenticate",()=>{
 const f=fixture(),before=f.r.snapshot();
 for(const ref of [customer.accountId,"bloom-grant","missing",{kind:"customer",accountId:customer.accountId}])assert.equal(f.g.transact(0,clock,ref,checkout).ok,false);
 assert.deepEqual(f.r.snapshot(),before);
});
test("customer and artist ownership on reads, no raw intake or financial events",()=>{
 const f=fixture();confirm(f);const v=f.g.appointment("client-proof","instant-a",t1);
 assert.equal(v.status,"confirmed");assert.ok(!("intake" in v)&&!("intent" in v));
 assert.equal(f.g.appointment("other-proof","instant-a",t1),null);
 assert.equal(f.g.appointment("guest-artist-proof","instant-a",t1),null);
 assert.equal(f.g.appointment("artist-proof","instant-a",t1).id,"instant-a");
 assert.equal(f.g.appointment("manager-proof","instant-a",t1),null);
 assert.equal(f.g.history("client-proof",t1).length,1);assert.deepEqual(f.g.history("other-proof",t1),[]);
});
test("approval target is authoritative, other customer cannot consume it",()=>{
 const f=fixture();const input={requestId:request.id,requestRevision:request.revision,offerId:request.offer.id,acceptedPrice:request.offer.price};
 assert.equal(f.g.transact(0,clock,"other-proof",{kind:"approval",input,customerId:customer.id}).ok,false);
 ok(f.g.transact(0,clock,"client-proof",{kind:"approval",input}));
 assert.equal(f.r.snapshot().ledger.reservations[0].id,request.id);
});
test("trusted artist queue excludes another artist and management",()=>{
 const f=fixture();assert.equal(f.g.artistQueue("artist-proof",clock).length,1);
 assert.deepEqual(f.g.artistQueue("guest-artist-proof",clock),[]);
 assert.deepEqual(f.g.artistQueue("manager-proof",clock),[]);
});
test("deactivation blocks new bookings and artist access while preserving customer history",()=>{
 const f=fixture();confirm(f);const before=f.r.snapshot();
 ok(f.ids.deactivateArtist(0,t2,"manager-proof",resident.id));
 assert.equal(f.g.appointment("artist-proof","instant-a",t2),null);
 assert.deepEqual(f.g.artistQueue("artist-proof",t2),[]);
 assert.equal(f.g.transact(2,t2,"client-proof",{kind:"instant",input:instantInput(catalog,"new-booking")}).ok,false);
 assert.equal(f.g.appointment("client-proof","instant-a",t2).status,"confirmed");assert.deepEqual(f.r.snapshot(),before);
});
test("deactivated artist denies previously valid retry and price proposal paths",()=>{
 const f=fixture();start(f);ok(f.ids.deactivateArtist(0,t1,"manager-proof",resident.id));
 for(const [ref,req] of [["client-proof",{kind:"retry",bookingId:"instant-a"}],["artist-proof",{kind:"propose-price",bookingId:"instant-a",proposal:{id:"p",price:usd(19000)}}]])
  assert.equal(f.g.transact(1,t1,ref,req).ok,false);
 assert.equal(f.r.snapshot().revision,1);
});
test("revoked provider evidence is rejected on every request",()=>{
 const f=fixture();start(f);f.refs.delete("client-proof");
 assert.equal(f.g.appointment("client-proof","instant-a",clock),null);assert.deepEqual(f.g.history("client-proof",clock),[]);
 assert.equal(f.g.transact(1,clock,"client-proof",{kind:"retry",bookingId:"instant-a"}).ok,false);
});
test("guest session reads only its exact booking; no legacy or account bypass",()=>{
 const f=fixture();guestReady(f);
 assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,clock).id,guestBooking.id);
 assert.equal(f.g.guestAppointment("guest-proof","instant-a",clock),null);
 assert.equal(f.g.guestAppointment("bloom-grant",guestBooking.id,clock),null);
 assert.equal(f.g.appointment("guest-proof",guestBooking.id,clock),null);
 assert.deepEqual(f.g.history("guest-proof",clock),[]);
 assert.equal(f.g.transact(1,clock,"guest-proof",{kind:"retry",bookingId:guestBooking.id}).ok,false);
});
test("guest logout and emergency revocation propagate immediately",()=>{
 const f=fixture();guestReady(f);ok(f.passage.revokeSession(2,t1,"guest-proof"));
 assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,t1),null);
 const second=fixture();guestReady(second);ok(second.passage.revokeBooking(2,t1,"manager-proof",guestBooking.id));
 assert.equal(second.g.guestAppointment("guest-proof",guestBooking.id,t1),null);
});
test("guest proof expiration and cross-customer substitution fail closed",()=>{
 const f=fixture();guestReady(f);const p=f.proofs.get("guest-proof");
 f.proofs.set("guest-proof",{...p,customerId:customer.id});assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,clock),null);
 f.proofs.set("guest-proof",p);assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,end),null);
});
test("management case grants permit minimal audited purpose-specific reads",()=>{
 const f=fixture();start(f);const b=f.g.operationalRead("manager-proof","instant-a","booking-support",clock);
 assert.equal(b.id,"instant-a");assert.ok(!("finalPrice" in b)&&!("intake" in b)&&!("customerId" in b));
 const finance=f.g.operationalRead("manager-proof","instant-a","financial-reconciliation",clock);
 assert.deepEqual(finance.finalPrice,usd(18000));assert.ok(!("intent" in finance)&&!("intake" in finance));
 assert.deepEqual(f.g.auditSnapshot().map(a=>[a.action,a.purpose,a.actorAccountId]),[["read","booking-support","manager-a"],["read","financial-reconciliation","manager-a"]]);
});
test("management grant cannot expand purpose, case, caller or expiration",()=>{
 const f=fixture({grants:[grant("booking-support")]});start(f);
 for(const [ref,id,p,at] of [["manager-proof","instant-a","financial-reconciliation",clock],["manager-proof","other","booking-support",clock],["artist-proof","instant-a","booking-support",clock],["manager-proof","instant-a","booking-support",end],["manager-proof","instant-a","raw-intake",clock]])
  assert.equal(f.g.operationalRead(ref,id,p,at),null);
 assert.deepEqual(f.g.auditSnapshot(),[]);
});
test("invalid and duplicate operational grants are rejected",()=>{
 for(const grants of [[{...grant("booking-support"),purpose:"anything"}],[grant("booking-support"),grant("booking-support")]])assert.throws(()=>fixture({grants}),/INVALID_OPERATIONAL_GRANTS/);
});
test("management waiver requires case grant and retains engine audit",()=>{
 const denied=fixture({grants:[]});start(denied);assert.equal(denied.g.transact(1,clock,"manager-proof",{kind:"waive",bookingId:"instant-a",reason:"fixture"}).ok,false);
 const f=fixture();start(f);ok(f.g.transact(1,clock,"manager-proof",{kind:"waive",bookingId:"instant-a",reason:"fixture"}));
 const r=f.r.snapshot().ledger.reservations[0];assert.equal(r.status,"confirmed");assert.equal(r.waiver.accountId,"manager-a");
 assert.equal(f.g.auditSnapshot()[0].action,"waive");
});
test("artist proposes and customer explicitly accepts; management cannot substitute",()=>{
 const f=fixture();confirm(f);const p={kind:"propose-price",bookingId:"instant-a",proposal:{id:"price",price:usd(19000)}};
 assert.equal(f.g.transact(2,t1,"manager-proof",p).ok,false);assert.equal(f.g.transact(2,t1,"guest-artist-proof",p).ok,false);
 ok(f.g.transact(2,t1,"artist-proof",p));const a={kind:"accept-price",bookingId:"instant-a",acceptance:{id:"price",price:usd(19000)}};
 assert.equal(f.g.transact(3,t1,"other-proof",a).ok,false);ok(f.g.transact(3,t1,"client-proof",a));
 assert.deepEqual(f.r.snapshot().ledger.reservations[0].finalPrice,usd(19000));
});
test("public authority boundary rejects event confirmation, expiry, grant mutation and schedule override",()=>{
 const f=fixture();start(f);const before=f.r.snapshot();
 for(const kind of ["verified-event","expire","revoke-grant","availability.edit","payment.confirm","booking.confirm","refund"])
  assert.equal(f.g.transact(1,clock,"manager-proof",{kind,eventId:"bloom-event",bookingId:"instant-a"}).ok,false);
 assert.deepEqual(f.r.snapshot(),before);
});
test("revalidate provider session before publication; revoked second proof rolls draft back",()=>{
 const f=fixture();let calls=0;f.hook(ref=>{if(ref==="client-proof"&&++calls===1)f.refs.delete(ref);});
 const before=f.r.snapshot();assert.equal(f.g.transact(0,clock,"client-proof",checkout).reason,"STALE_AUTHORITY");
 assert.deepEqual(f.r.snapshot(),before);
});
test("authority revision changing during guard prevents stale draft commit",()=>{
 const f=fixture();let calls=0;f.hook(ref=>{if(ref==="client-proof"&&++calls===2)ok(f.ids.deactivateArtist(0,clock,"manager-proof",resident.id));});
 const before=f.r.snapshot();assert.equal(f.g.transact(0,clock,"client-proof",checkout).reason,"STALE_AUTHORITY");
 assert.deepEqual(f.r.snapshot(),before);
});
test("repository reentrant commit cannot be overwritten by stale guarded draft",()=>{
 const f=fixture();const result=f.r.transact(0,clock,[command()],()=>{ok(f.r.transact(0,clock,[{kind:"expire"}]));return true;});
 assert.equal(result.reason,"STALE_REPOSITORY");assert.equal(f.r.snapshot().revision,1);assert.equal(f.r.snapshot().ledger.reservations.length,0);
});
test("false/throwing precommit guard preserves ledger, history and revision",()=>{
 const f=fixture(),before=f.r.snapshot();
 for(const guard of [()=>false,()=>{throw Error("fixture");}])assert.equal(f.r.transact(0,clock,[command()],guard).reason,"STALE_AUTHORITY");
 assert.deepEqual(f.r.snapshot(),before);
});
test("stale expected revisions and invalid time fail without audit or mutation",()=>{
 const f=fixture();assert.equal(f.g.transact(1,clock,"client-proof",checkout).reason,"STALE_REPOSITORY");
 assert.equal(f.g.transact(0,"bad","client-proof",checkout).ok,false);assert.equal(f.r.snapshot().revision,0);assert.deepEqual(f.g.auditSnapshot(),[]);
});
test("customer intent remains governed by existing policy and ownership",()=>{
 const f=fixture();confirm(f);
 assert.equal(f.g.changeIntent("client-proof","instant-a","cancel",t1),"review-intent");
 assert.equal(f.g.changeIntent("other-proof","instant-a","cancel",t1),"denied");
 assert.equal(f.g.changeIntent("manager-proof","instant-a","reschedule",t1),"denied");
});
test("audits and returned projections are detached; denial adds no successful-read audit",()=>{
 const f=fixture();start(f);const v=f.g.operationalRead("manager-proof","instant-a","booking-support",clock);v.status="confirmed";
 const a=f.g.auditSnapshot();a[0].purpose="other";a.length=0;
 assert.equal(f.g.auditSnapshot()[0].purpose,"booking-support");
 assert.equal(f.g.appointment("client-proof","instant-a",clock).status,"awaiting_deposit");
});

test("SV checkout contract and receipt require current verified customer ownership",()=>{
 const f=fixture();start(f);
 assert.equal(f.g.checkout("client-proof","instant-a",clock).kind,"payment-required");
 for(const ref of ["other-proof","artist-proof","manager-proof","client-a","bloom-grant","missing"]){
  assert.equal(f.g.checkout(ref,"instant-a",clock),null);
  assert.equal(f.g.depositReceipt(ref,"instant-a",clock),null);
 }
 assert.equal(f.g.depositReceipt("client-proof","instant-a",clock),null);
 ok(f.r.transact(1,t1,[{kind:"verified-event",eventId:"bloom-event"}]));
 assert.equal(f.g.checkout("client-proof","instant-a",t1).kind,"paid");
 assert.deepEqual(f.g.depositReceipt("client-proof","instant-a",t1),{bookingId:"instant-a",amount:usd(2700),creditedAt:t1});
 f.refs.delete("client-proof");assert.equal(f.g.depositReceipt("client-proof","instant-a",t1),null);
});
test("SV guest read is scoped and checkout remains step-up gated",()=>{
 const f=fixture();guestReady(f);
 assert.equal(f.g.checkout("guest-proof",guestBooking.id,clock),null);
 assert.equal(f.g.guestDepositReceipt("guest-proof","instant-a",clock),null);
 assert.equal(f.g.guestDepositReceipt("bloom-grant",guestBooking.id,clock),null);
 assert.equal(f.g.guestDepositReceipt("guest-proof",guestBooking.id,clock),null);
});

test("SV restart advisory is owner scoped, read-only and does not enable guest mutation",()=>{
 const f=fixture();start(f);const expires="2030-01-07T00:31:00.000Z",before=f.r.snapshot();
 assert.deepEqual(f.g.restartEligibility("client-proof","instant-a",expires),{bookingId:"instant-a",kind:"payment-evidence-pending"});
 for(const ref of ["other-proof","artist-proof","manager-proof","client-a","bloom-grant","missing"])
  assert.equal(f.g.restartEligibility(ref,"instant-a",expires),null);
 assert.equal(f.g.transact(1,expires,"client-proof",{kind:"restart",bookingId:"instant-a"}).ok,false);
 assert.deepEqual(f.r.snapshot(),before);
 f.refs.delete("client-proof");assert.equal(f.g.restartEligibility("client-proof","instant-a",expires),null);
});
test("SV delayed verified collection changes authoritative checkout to reconciliation without receipt",()=>{
 const f=fixture();start(f);const expires="2030-01-07T00:31:00.000Z";
 ok(f.r.transact(1,expires,[{kind:"verified-event",eventId:"bloom-event"}]));
 assert.deepEqual(f.g.checkout("client-proof","instant-a",expires),{kind:"reconciliation-required",bookingId:"instant-a"});
 assert.equal(f.g.depositReceipt("client-proof","instant-a",expires),null);
 assert.equal(f.g.restartEligibility("client-proof","instant-a",expires).kind,"reconciliation-required");
});

test("SV-07 customer, assigned artist and authorized management share exact accepted financial amounts",()=>{
 const f=fixture();confirm(f);
 ok(f.g.transact(2,t2,"artist-proof",{kind:"propose-price",bookingId:"instant-a",proposal:{id:"harvest",price:usd(2000)}}));
 ok(f.g.transact(3,t3,"client-proof",{kind:"accept-price",bookingId:"instant-a",acceptance:{id:"harvest",price:usd(2000)}}));
 const a=f.g.appointment("client-proof","instant-a",t3),b=f.g.appointment("artist-proof","instant-a",t3),m=f.g.operationalRead("manager-proof","instant-a","financial-reconciliation",t3);
 for(const v of [a,b,m]){assert.deepEqual(v.finalPrice,usd(2000));assert.deepEqual(v.creditedDeposit,usd(2700));assert.deepEqual(v.balance,{due:usd(0),overpaid:usd(700)});}
 assert.equal(f.g.appointment("other-proof","instant-a",t3),null);
 assert.equal(f.g.appointment("guest-artist-proof","instant-a",t3),null);
});
test("SV-08 refund review needs separate live case grant, is audited and replay safe",()=>{
 const f=fixture({grants:[grant("refund-review"),grant("financial-reconciliation"),grant("deposit-waiver")]});confirm(f);
 const request={kind:"refund-review",id:"review-a",bookingId:"instant-a",amount:usd(1000)},before=f.r.snapshot();
 for(const ref of ["client-proof","artist-proof","guest-artist-proof","other-proof","missing","manager-a"])
  assert.equal(f.g.financialReview(2,t2,ref,request).ok,false);
 assert.equal(f.g.financialReview(1,t2,"manager-proof",request).reason,"STALE_REPOSITORY");
 assert.equal(f.g.financialReview(2,t2,"manager-proof",{...request,amount:usd(2701)}).ok,false);
 assert.deepEqual(f.g.financialReview(2,t2,"manager-proof",request),{ok:true,status:"policy-pending",recorded:true});
 assert.deepEqual(f.g.financialReview(2,t3,"manager-proof",request),{ok:true,status:"policy-pending",recorded:false});
 assert.equal(f.g.financialReview(2,t3,"manager-proof",{...request,amount:usd(1001)}).ok,false);
 assert.equal(f.g.reviewSnapshot().length,1);assert.equal(f.g.auditSnapshot().length,1);
 assert.equal(f.g.auditSnapshot()[0].action,"refund-review");
 const review=f.g.reviewSnapshot();review[0].proposal.amount.minor=0;assert.equal(f.g.reviewSnapshot()[0].proposal.amount.minor,1000);
 assert.deepEqual(f.r.snapshot(),before);
 assert.equal(f.g.transact(2,t3,"manager-proof",{kind:"refund",bookingId:"instant-a",amount:usd(1000)}).ok,false);
 const denied=fixture();confirm(denied);assert.equal(denied.g.financialReview(2,t2,"manager-proof",request).ok,false);
});
test("SV-08 revoked second identity proof prevents recording refund review",()=>{
 const f=fixture({grants:[grant("refund-review")]});confirm(f);let calls=0;
 f.hook(ref=>{if(ref==="manager-proof"&&++calls===1)f.refs.delete(ref);});
 const before=f.r.snapshot();
 assert.equal(f.g.financialReview(2,t2,"manager-proof",{kind:"refund-review",id:"review-a",bookingId:"instant-a",amount:usd(1)}).ok,false);
 assert.deepEqual(f.g.reviewSnapshot(),[]);assert.deepEqual(f.g.auditSnapshot(),[]);assert.deepEqual(f.r.snapshot(),before);
});
test("SV-09 recovery read and review require exact financial case grant, with no resolution mutation",()=>{
 const f=fixture({events:[event(),event({id:"additional",chargeId:"additional-charge",occurredAt:t2})]});confirm(f);
 ok(f.r.transact(2,t2,[{kind:"verified-event",eventId:"additional"}]));
 const before=f.r.snapshot(),q={kind:"reconciliation-review",id:"review-a",bookingId:"instant-a"};
 for(const ref of ["artist-proof","client-proof","other-proof","missing"]){
  assert.equal(f.g.financialRecovery(ref,"instant-a",t2),null);
  assert.equal(f.g.financialReview(3,t2,ref,q).ok,false);
 }
 assert.equal(f.g.financialRecovery("manager-proof","unknown",t2),null);
 assert.equal(f.g.financialRecovery("manager-proof","instant-a",end),null);
 const v=f.g.financialRecovery("manager-proof","instant-a",t2);
 assert.equal(v.unresolvedCollections.count,1);assert.equal(v.reviewRequired,true);
 assert.ok(!("customerId" in v)&&!("receipts" in v)&&!("intake" in v));
 assert.deepEqual(f.g.financialReview(3,t2,"manager-proof",q),{ok:true,status:"policy-pending",recorded:true});
 assert.equal(f.g.changeIntent("client-proof","instant-a","balance",t2),"policy-pending");
 assert.equal(f.g.transact(3,t2,"manager-proof",{kind:"resolve-reconciliation",bookingId:"instant-a"}).ok,false);
 assert.deepEqual(f.r.snapshot(),before);assert.deepEqual(f.g.auditSnapshot().map(a=>a.action),["read","reconciliation-review"]);
});

test("CA-02 dashboard counts authoritative request and reservation states without customer records",()=>{
 const f=fixture(),initial=f.g.dashboard("manager-proof","studio-operations",clock);
 assert.equal(initial.requests.total,1);assert.equal(initial.requests.approvedOffer,1);
 assert.equal(initial.appointments.total,0);assert.equal(initial.artists.active,2);
 start(f);const held=f.g.dashboard("manager-proof","studio-operations",clock);
 assert.equal(held.appointments.awaitingDeposit,1);assert.equal(held.requests.total,1);
 const expired=f.g.dashboard("manager-proof","studio-operations","2030-01-07T00:31:00.000Z");
 assert.equal(expired.appointments.awaitingDeposit,0);assert.equal(expired.appointments.expired,1);
 for(const value of [customer.id,customer.email,"instant-a",request.id,"bloom-charge","intake"])assert.ok(!JSON.stringify(held).includes(value),value);
 assert.equal(f.g.operationsAuditSnapshot().length,3);
 assert.ok(f.g.operationsAuditSnapshot().every(x=>x.action==="dashboard-read"&&x.cases.length===0));
});
test("CA-02 approval consumption does not double count the same operational case",()=>{
 const f=fixture();
 ok(f.g.transact(0,clock,"client-proof",{kind:"approval",input:{requestId:request.id,requestRevision:request.revision,offerId:request.offer.id,acceptedPrice:request.offer.price}}));
 const dashboard=f.g.dashboard("manager-proof","studio-operations",clock);
 assert.equal(dashboard.requests.total,0);assert.equal(dashboard.appointments.total,1);
});
test("CA-02 dashboard denies untrusted roles, wrong purpose, missing evidence and session revocation",()=>{
 const f=fixture();
 for(const ref of ["artist-proof","guest-artist-proof","client-proof","other-proof","manager-a","missing"])assert.equal(f.g.dashboard(ref,"studio-operations",clock),null);
 assert.equal(f.g.dashboard("manager-proof","booking-support",clock),null);
 let calls=0;f.hook(ref=>{if(ref==="manager-proof"&&++calls===1)f.refs.delete(ref);});
 assert.equal(f.g.dashboard("manager-proof","studio-operations",clock),null);
 assert.deepEqual(f.g.operationsAuditSnapshot(),[]);
});
test("CA-03 history anchor requires case grant; additional customer rows need independent support grants",()=>{
 const f=fixture({grants:[grant("booking-support"),grant("financial-reconciliation",request.id)]});start(f);
 const result=f.g.operationalHistory("manager-proof","instant-a","booking-support",clock);
 assert.equal(result.scope,"granted-cases-only");assert.deepEqual(result.cases.map(x=>x.id),["instant-a"]);
 assert.equal(f.g.operationalHistory("manager-proof",request.id,"booking-support",clock),null);
 assert.equal(f.g.operationalHistory("manager-proof","instant-a","financial-reconciliation",clock),null);
 assert.equal(f.g.operationalHistory("client-proof","instant-a","booking-support",clock),null);
 assert.equal(f.g.operationalHistory("manager-proof",customer.id,"booking-support",clock),null);
 assert.deepEqual(f.g.operationsAuditSnapshot()[0].cases,[{bookingId:"instant-a",grantId:"grant-booking-support-instant-a"}]);
 const full=fixture({grants:[grant("booking-support"),grant("booking-support",request.id)]});start(full);
 const view=full.g.operationalHistory("manager-proof",request.id,"booking-support",clock);
 assert.deepEqual(view.cases.map(x=>x.id).sort(),["instant-a",request.id].sort());
 assert.equal(view.cases.find(x=>x.id===request.id).kind,"request");
 for(const value of ["customerId","email","intake","acceptedPrice","intent","chargeId","storageKey","grantId"])assert.ok(!JSON.stringify(view).includes(value),value);
 assert.equal(full.g.operationsAuditSnapshot()[0].cases.length,2);
});
test("CA-03 expired grants, authority changes during reads and detached outputs fail closed",()=>{
 const f=fixture({grants:[{...grant("booking-support"),expiresAt:t1}]});start(f);
 const before=f.r.snapshot(),result=f.g.operationalHistory("manager-proof","instant-a","booking-support",clock);
 result.cases[0].status="confirmed";const audit=f.g.operationsAuditSnapshot();audit[0].cases.length=0;
 assert.equal(f.g.operationsAuditSnapshot()[0].cases.length,1);
 assert.deepEqual(f.r.snapshot(),before);
 assert.equal(f.g.operationalHistory("manager-proof","instant-a","booking-support",t1),null);
 const stale=fixture();start(stale);let calls=0;
 stale.hook(ref=>{if(ref==="manager-proof"&&++calls===1)stale.refs.delete(ref);});
 assert.equal(stale.g.operationalHistory("manager-proof","instant-a","booking-support",clock),null);
 assert.deepEqual(stale.g.operationsAuditSnapshot(),[]);
});
test("CA-03 deactivation flags outstanding cases without granting schedule authority or changing history",()=>{
 const f=fixture();confirm(f);const before=f.r.snapshot();
 ok(f.ids.deactivateArtist(0,t2,"manager-proof",resident.id));
 const dash=f.g.dashboard("manager-proof","studio-operations",t2);
 assert.equal(dash.artists.deactivated,1);assert.equal(dash.offboarding.outstanding,2);
 assert.equal(dash.appointments.confirmed,1);
 assert.equal(f.g.operationalHistory("manager-proof","instant-a","booking-support",t2).cases[0].status,"confirmed");
 assert.equal(f.g.transact(2,t2,"manager-proof",{kind:"propose-price",bookingId:"instant-a",proposal:{id:"forged",price:usd(1)}}).ok,false);
 assert.deepEqual(f.r.snapshot(),before);
});

import {financialStatement,lifecycleAnalytics} from "../apps/web/src/domain/orchards-yield.ts";
test("CA-04 own artist and studio statements separate confirmed value, credit and outstanding balance",()=>{
 const f=fixture();start(f);
 const pending=f.g.financeStatement("manager-proof","studio-finance",clock);
 assert.equal(pending.agreedAppointmentValue.minor,0);assert.equal(pending.confirmedAppointments,0);
 ok(f.r.transact(1,t1,[{kind:"verified-event",eventId:"bloom-event"}]));
 const studio=f.g.financeStatement("manager-proof","studio-finance",t1),artist=f.g.financeStatement("artist-proof","artist-finance",t1);
 assert.equal(studio.agreedAppointmentValue.minor,18000);assert.equal(studio.creditedDeposits.minor,2700);assert.equal(studio.remainingBalances.minor,15300);
 assert.equal(studio.actualRevenue,null);assert.equal(studio.settlement,"policy-pending");
 assert.equal(artist.creditedDeposits.minor,2700);assert.equal(f.g.financeStatement("guest-artist-proof","artist-finance",t1).creditedDeposits.minor,0);
 for(const [ref,why] of [["artist-proof","studio-finance"],["manager-proof","artist-finance"],["client-proof","artist-finance"],["missing","studio-finance"]])assert.equal(f.g.financeStatement(ref,why,t1),null);
 assert.ok(!JSON.stringify(studio).includes("bloom-charge"));assert.ok(!JSON.stringify(studio).includes(customer.id));
 assert.equal(f.g.operationsAuditSnapshot().length,4);
});
test("CA-04 unresolved collection and duplicate notification are not credited revenue",()=>{
 const f=fixture({events:[event(),event({id:"extra-event",chargeId:"extra-charge",occurredAt:t2}),event({id:"duplicate-event"}),event({id:"collision-event",occurredAt:t3})]});
 confirm(f);ok(f.r.transact(2,t2,[{kind:"verified-event",eventId:"extra-event"}]));
 ok(f.r.transact(3,t3,[{kind:"verified-event",eventId:"duplicate-event"}]));
 const afterDuplicate=f.r.snapshot();
 assert.equal(afterDuplicate.ledger.receipts.at(-1).disposition,"duplicate-charge");
 const collision=f.r.transact(4,t3,[{kind:"verified-event",eventId:"collision-event"}]);
 assert.deepEqual(collision,{ok:false,reason:"CHARGE_COLLISION",index:0});
 assert.deepEqual(f.r.snapshot(),afterDuplicate);
 const report=f.g.financeStatement("manager-proof","studio-finance",t3);
 assert.equal(report.creditedDeposits.minor,2700);assert.equal(report.unresolvedCollections.amount.minor,2700);
 assert.equal(report.unresolvedCollections.count,1);assert.equal(report.reconciliationCases,1);assert.equal(report.actualRevenue,null);
});
test("CA-04 exact aggregate overflow remains null rather than silently rounding",()=>{
 const f=fixture();confirm(f);const ledger=f.r.snapshot().ledger,r=ledger.reservations[0];
 const huge={...r,finalPrice:usd(Number.MAX_SAFE_INTEGER)};
 const report=financialStatement({...ledger,reservations:[huge,{...huge,id:"another-booking"}]},t1);
 assert.equal(report.agreedAppointmentValue,null);assert.equal(report.creditedDeposits.minor,5400);
});
test("CA-04 financial review history needs exact live case purpose and is detached",()=>{
 const f=fixture({grants:[grant("refund-review"),grant("financial-reconciliation")]});confirm(f);
 ok(f.g.financialReview(2,t1,"manager-proof",{kind:"refund-review",id:"sample-review",bookingId:"instant-a",amount:usd(100)}));
 const output=f.g.financialReviewHistory("manager-proof","instant-a","refund-review",t1);
 assert.equal(output.length,1);assert.equal(output[0].status,"policy-pending");
 assert.deepEqual(f.g.financialReviewHistory("manager-proof","instant-a","financial-reconciliation",t1),[]);
 assert.equal(f.g.financialReviewHistory("artist-proof","instant-a","refund-review",t1),null);
 assert.equal(f.g.financialReviewHistory("manager-proof","instant-a","refund-review",end),null);
 output[0].proposal.amount.minor=0;
 assert.equal(f.g.financialReviewHistory("manager-proof","instant-a","refund-review",t1)[0].proposal.amount.minor,100);
});
test("CA-05 consultation and direct conversion have independent explicit denominators",()=>{
 const f=fixture(),initial=f.g.analytics("manager-proof","studio-analytics",clock);
 assert.deepEqual(initial.consultationConversion,{numerator:0,denominator:1,fraction:0});
 assert.deepEqual(initial.directBookingConversion,{numerator:0,denominator:0,fraction:null});
 confirm(f);const report=f.g.analytics("manager-proof","studio-analytics",t1);
 assert.equal(report.inquiries,1);assert.equal(report.confirmedAppointments,1);
 assert.deepEqual(report.directBookingConversion,{numerator:1,denominator:1,fraction:1});
 assert.deepEqual(report.consultationConversion,initial.consultationConversion);
 assert.equal(report.cancellations.count,null);assert.equal(report.completion.count,null);
 assert.equal(f.g.analytics("artist-proof","studio-analytics",t1),null);
 const ledger=f.r.snapshot().ledger;
 const converted={...ledger.reservations[0],id:request.id,source:{kind:"approval",requestRevision:request.revision,offerId:request.offer.id}};
 const a=lifecycleAnalytics([request,request],{...ledger,reservations:[converted,converted]},t1);
 assert.equal(a.inquiries,1);assert.equal(a.confirmedAppointments,1);assert.deepEqual(a.consultationConversion,{numerator:1,denominator:1,fraction:1});
});
test("CA-06 form readiness is scoped and does not imply signed consent or eligibility",()=>{
 const f=fixture();confirm(f);const v=f.g.consentReadiness("client-proof","instant-a",t1);
 assert.equal(v.signatureCapture,"disabled");assert.equal(v.acceptedFormVersion,null);assert.equal(v.completionEvidence,null);
 assert.deepEqual(f.g.consentReadiness("artist-proof","instant-a",t1),v);
 for(const ref of ["other-proof","guest-artist-proof","manager-proof","missing"])assert.equal(f.g.consentReadiness(ref,"instant-a",t1),null);
});
test("CA-06 own confirmed UTC calendar manifest and busy conflict preview never mutate bookings",()=>{
 const f=fixture();start(f);assert.deepEqual(f.g.calendarPlan("artist-proof",clock).appointments,[]);
 ok(f.r.transact(1,t1,[{kind:"verified-event",eventId:"bloom-event"}]));
 const before=f.r.snapshot(),plan=f.g.calendarPlan("artist-proof",t1),r=before.ledger.reservations[0];
 assert.deepEqual(plan.appointments,[{bookingId:r.id,range:r.candidate.session}]);assert.equal(plan.connection,"disabled");
 assert.deepEqual(f.g.calendarPlan("guest-artist-proof",t1).appointments,[]);
 assert.equal(f.g.calendarPlan("manager-proof",t1),null);
 const conflict=f.g.calendarBusyPreview("artist-proof",r.candidate.occupied,t1);
 assert.deepEqual(conflict.conflictingAppointments,[r.id]);assert.equal(conflict.appliesChanges,false);
 assert.equal(f.g.calendarBusyPreview("artist-proof",{start:"bad",end:"bad"},t1),null);
 assert.deepEqual(f.r.snapshot(),before);
 ok(f.ids.deactivateArtist(0,t2,"manager-proof",resident.id));
 assert.equal(f.g.calendarPlan("artist-proof",t2),null);assert.equal(f.g.financeStatement("artist-proof","artist-finance",t2),null);
 assert.equal(f.g.financeStatement("manager-proof","studio-finance",t2).confirmedAppointments,1);
});
test("CA-04/05 reporting revalidates session before releasing or auditing aggregate",()=>{
 for(const method of ["financeStatement","analytics"]){
  const f=fixture();let calls=0;f.hook(ref=>{if(ref==="manager-proof"&&++calls===1)f.refs.delete(ref);});
  assert.equal(f.g[method]("manager-proof",method==="analytics"?"studio-analytics":"studio-finance",clock),null);
  assert.deepEqual(f.g.operationsAuditSnapshot(),[]);
 }
});

test("CA-07 audited case scope survives replay, failed grant and deactivation without financial mutation",()=>{
 const f=fixture({grants:[grant("booking-support"),grant("refund-review")]});confirm(f);
 const before=f.r.snapshot(),statement=f.g.financeStatement("manager-proof","studio-finance",t1);
 assert.equal(f.g.financialReviewHistory("manager-proof","instant-a","financial-reconciliation",t1),null);
 assert.equal(f.g.operationalHistory("manager-proof",request.id,"booking-support",t1),null);
 assert.equal(f.g.operationalHistory("other-proof","instant-a","booking-support",t1),null);
 ok(f.g.financialReview(2,t1,"manager-proof",{kind:"refund-review",id:"case-review",bookingId:"instant-a",amount:usd(100)}));
 assert.deepEqual(f.g.financialReview(2,t1,"manager-proof",{kind:"refund-review",id:"case-review",bookingId:"instant-a",amount:usd(100)}),{ok:true,status:"policy-pending",recorded:false});
 assert.deepEqual(f.g.financeStatement("manager-proof","studio-finance",t1),statement);
 assert.deepEqual(f.r.snapshot(),before);
 ok(f.ids.deactivateArtist(0,t2,"manager-proof",resident.id));
 assert.equal(f.g.financeStatement("artist-proof","artist-finance",t2),null);
 assert.equal(f.g.calendarPlan("artist-proof",t2),null);
 assert.equal(f.g.operationalHistory("manager-proof","instant-a","booking-support",t2).cases[0].status,"confirmed");
 assert.equal(f.g.financialReviewHistory("manager-proof","instant-a","refund-review",t2).length,1);
 assert.deepEqual(f.r.snapshot(),before);
});

test("FG-02/04 manager grant remains purpose-bound across confirmation, replay, and authority loss",()=>{
 const f=fixture({grants:[grant("booking-support"),grant("refund-review")]});confirm(f);
 const snapshot=f.r.snapshot();
 assert.equal(f.g.operationalHistory("manager-proof","instant-a","booking-support",t1).cases.length,1);
 assert.equal(f.g.financialRecovery("manager-proof","instant-a",t1),null);
 assert.equal(f.g.consentReadiness("manager-proof","instant-a",t1),null);
 assert.equal(f.g.calendarPlan("manager-proof",t1),null);
 assert.equal(f.g.financialReview(2,t1,"manager-proof",{kind:"reconciliation-review",id:"wrong-purpose",bookingId:"instant-a"}).ok,false);
 assert.deepEqual(f.r.snapshot(),snapshot);
 f.refs.delete("manager-proof");
 assert.equal(f.g.dashboard("manager-proof","studio-operations",t1),null);
 assert.equal(f.g.financeStatement("manager-proof","studio-finance",t1),null);
 assert.equal(f.g.operationalHistory("manager-proof","instant-a","booking-support",t1),null);
 assert.equal(f.g.operationsAuditSnapshot().length,1);
});
