import {test} from "node:test";
import assert from "node:assert/strict";
import {PrivatePassage,GUEST_LINK_MINUTES,GUEST_SESSION_MAX_MINUTES} from "../apps/web/src/domain/private-passage.ts";
import {TrustedIdentityDirectory} from "../apps/web/src/domain/trusted-identity.ts";
import {confirmed,customer,resident,now} from "./fixtures/studio.ts";
const visitor={id:"visitor",accountId:null,email:"visitor@example.invalid"};
const b={...confirmed,id:"visitor-booking",customerId:visitor.id};
const sibling={...b,id:"visitor-other-booking"};
const linked={...confirmed,id:"linked-booking"};
const t=n=>new Date(Date.parse(now)+n*60000).toISOString();
const scopes=["view","checkout","retry","accept-price","cancel","reschedule","balance"];
const seed=()=>({now,access:{customers:[visitor,customer],accounts:[{accountId:customer.accountId,customerId:customer.id,status:"active"}],
 grants:[{id:"legacy-grant",bookingId:b.id,customerId:visitor.id,issuedAt:now,expiresAt:t(60),revokedAt:null,scopes:["view"]}],policy:{maximumGrantMinutes:2880}},
 bookings:[b,sibling,linked],entitlements:[{bookingId:b.id,scopes},{bookingId:sibling.id,scopes:["view"]},{bookingId:linked.id,scopes:["view"]}],
 policy:{sessionMinutes:1440,recoveryCooldownMinutes:5}});
const response={accepted:true,message:"If access is available, recovery instructions will be sent."};
const request={bookingId:b.id,email:visitor.email};
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
const proof=(kind,recordId,linkId,changes={})=>({kind,recordId,linkId,bookingId:b.id,customerId:visitor.id,
 issuedAt:now,expiresAt:t(3000),verified:true,...changes});
function fixture(s=seed()){
 const proofs=new Map(),identities=new Map([
  ["manager-proof",{subject:"manager-subject",email:"manager@example.invalid",emailVerified:true,issuedAt:now,expiresAt:t(3000),sessionId:"manager-session",purpose:"session",targetId:null}],
  ["artist-proof",{subject:"artist-subject",email:"artist@example.invalid",emailVerified:true,issuedAt:now,expiresAt:t(3000),sessionId:"artist-session",purpose:"session",targetId:null}]]);
 const directory=new TrustedIdentityDirectory({now,accounts:[{id:"manager-a",subject:"manager-subject",status:"active",binding:{kind:"management"}},
  {id:resident.accountId,subject:"artist-subject",status:"active",binding:{kind:"artist",artistId:resident.id}},
  {id:customer.accountId,subject:"customer-subject",status:"active",binding:{kind:"customer",customerId:customer.id}}],
  artists:[resident],customers:[visitor,customer],bookings:[b,sibling,linked]},{verify:r=>identities.get(r)??null});
 const p=new PrivatePassage(s,{verify:r=>proofs.get(r)??null},directory);
 return {p,proofs,identities};
}
function issue(p,link="link-a",at=now,input=request){
 assert.deepEqual(p.requestRecovery(p.snapshot().revision,at,input,link),response);
}
function redeem(p,proofs,link="link-a",sid="session-a",at=now,changes={}){
 proofs.set("link-proof-"+link,proof("link",link,link,{issuedAt:at,...changes}));
 ok(p.redeem(p.snapshot().revision,at,"link-proof-"+link,sid));
 proofs.set("session-proof-"+sid,proof("session",sid,link,{issuedAt:at,...changes}));
}
function ready(){
 const {p,proofs,identities}=fixture();issue(p);redeem(p,proofs);return {p,proofs,identities};
}
test("ratified time bounds and valid configurable shorter sessions",()=>{
 assert.equal(GUEST_LINK_MINUTES,30);assert.equal(GUEST_SESSION_MAX_MINUTES,1440);
 for(const n of [0,1441,1.5]){const s=seed();s.policy.sessionMinutes=n;assert.throws(()=>fixture(s),/INVALID_PASSAGE_SEED/);}
 const s=seed();s.policy.sessionMinutes=60;const {p,proofs}=fixture(s);issue(p);redeem(p,proofs);
 assert.equal(p.snapshot().sessions[0].expiresAt,t(60));
});
test("invalid seeds reject duplicate entitlements, invalid scopes or unknown ownership",()=>{
 const a=seed();a.entitlements.push(a.entitlements[0]);assert.throws(()=>fixture(a),/INVALID_PASSAGE_SEED/);
 const c=seed();c.entitlements[0]={bookingId:b.id,scopes:["manage"]};assert.throws(()=>fixture(c),/INVALID_PASSAGE_SEED/);
 const d=seed();d.bookings[0]={...b,customerId:"missing"};assert.throws(()=>fixture(d),/INVALID_PASSAGE_SEED/);
 const e=seed();e.policy.recoveryCooldownMinutes=0;assert.throws(()=>fixture(e),/INVALID_PASSAGE_SEED/);
});
test("recovery has identical public result for eligible, unknown, wrong email and malformed input",()=>{
 const {p}=fixture();
 for(const input of [{...request,bookingId:"unknown"},{...request,email:"wrong@example.invalid"},null,{}, {...request,email:"VISITOR@example.invalid"}])
  assert.deepEqual(p.requestRecovery(0,now,input,"link-a"),response);
 assert.equal(p.snapshot().revision,0);assert.equal(p.snapshot().deliveries.length,0);
 issue(p);assert.equal(p.snapshot().deliveries.length,1);
 assert.deepEqual(Object.keys(response).sort(),["accepted","message"]);
});
test("delivery destination and scopes come only from authoritative records",()=>{
 const {p}=fixture();issue(p,"link-a",now,{...request,destination:"wrong@example.invalid",scopes:["manage"]});
 const s=p.snapshot();assert.deepEqual(s.deliveries,[{linkId:"link-a",destination:visitor.email,at:now}]);
 assert.deepEqual(s.links[0].scopes,scopes);assert.equal(s.links[0].expiresAt,t(30));
 assert.equal(s.audit[0].action,"link.issue");assert.equal("email" in s.audit[0],false);
});
test("recovery cooldown suppresses repeated delivery without revealing throttle",()=>{
 const {p}=fixture();issue(p);issue(p,"link-b",t(4));assert.equal(p.snapshot().links.length,1);
 issue(p,"link-b",t(5));assert.equal(p.snapshot().links.length,2);
 assert.equal(p.snapshot().links[0].revokedAt,null);
});
test("recovery stale revision, duplicate IDs and clock rewind do not mutate",()=>{
 const {p}=fixture();issue(p,"link-a",t(5));const before=p.snapshot();
 for(const [revision,at,id] of [[0,t(10),"link-b"],[1,t(10),"link-a"],[1,now,"link-c"],[1,t(10),"legacy-grant"]])
  assert.deepEqual(p.requestRecovery(revision,at,request,id),response);
 assert.deepEqual(p.snapshot(),before);
});
test("unlinked customer may redeem without an account",()=>{
 const {p,proofs}=fixture();issue(p);redeem(p,proofs);
 const r=p.authorize("session-proof-session-a",b.id,"view",now);
 assert.equal(r.kind,"allowed");assert.equal(r.context.customer.accountId,null);
 assert.equal(r.context.principal.bookingId,b.id);
 assert.equal(p.snapshot().sessions[0].expiresAt,t(1440));
});
test("linked customer still uses guest appointment scope, not account authority",()=>{
 const {p,proofs}=fixture();issue(p,"link-linked",now,{bookingId:linked.id,email:customer.email});
 redeem(p,proofs,"link-linked","session-linked",now,{bookingId:linked.id,customerId:customer.id});
 const r=p.authorize("session-proof-session-linked",linked.id,"view",now);
 assert.equal(r.kind,"allowed");assert.equal(r.context.principal.kind,"guest-booking");
 assert.equal(p.authorize("session-proof-session-linked",b.id,"view",now).kind,"denied");
});
test("inactive linked account is not recoverable in this conservative foundation",()=>{
 const s=seed();s.access.accounts[0].status="deactivated";const {p}=fixture(s);
 issue(p,"link-linked",now,{bookingId:linked.id,email:customer.email});assert.equal(p.snapshot().links.length,0);
});
test("raw record IDs and forged proof objects do not authenticate",()=>{
 const {p,proofs}=fixture();issue(p);
 proofs.set("link-a",proof("link","link-a","link-a"));
 assert.equal(p.redeem(1,now,"link-a","session-a").ok,false);
 assert.equal(p.redeem(1,now,proof("link","link-a","link-a"),"session-a").ok,false);
 redeem(p,proofs);proofs.set("session-a",proof("session","session-a","link-a"));
 assert.equal(p.authorize("session-a",b.id,"view",now).kind,"denied");
 assert.equal(p.authorize("legacy-grant",b.id,"view",now).kind,"denied");
 assert.equal(p.authorize({kind:"grant",grantId:"session-a"},b.id,"view",now).kind,"denied");
});
test("link proof is purpose, appointment, customer, link and validity bound",()=>{
 const {p,proofs}=fixture();issue(p);const before=p.snapshot();
 for(const changes of [{kind:"session"},{bookingId:sibling.id},{customerId:customer.id},{linkId:"other"},{verified:false},{expiresAt:now},{issuedAt:t(1)}]){
  proofs.set("bad-proof",proof("link","link-a","link-a",changes));
  assert.equal(p.redeem(1,now,"bad-proof","session-a").ok,false);
 }
 assert.deepEqual(p.snapshot(),before);
});
test("link expiration is exclusive at 30 minutes even with longer proof validity",()=>{
 const {p,proofs}=fixture();issue(p);proofs.set("proof",proof("link","link-a","link-a"));
 assert.equal(p.redeem(1,t(30),"proof","session-a").ok,false);
 ok(p.redeem(1,t(29),"proof","session-a"));
});
test("single-use redemption and stale CAS reject replay without mutation",()=>{
 const {p,proofs}=ready();const before=p.snapshot();
 assert.equal(p.redeem(1,now,"link-proof-link-a","session-b").reason,"STALE_PASSAGE");
 assert.equal(p.redeem(2,now,"link-proof-link-a","session-b").ok,false);
 assert.deepEqual(p.snapshot(),before);
 assert.equal(p.snapshot().links[0].usedAt,now);
});
test("session proof has exact source link, appointment, customer and proof time",()=>{
 const {p,proofs}=ready();const original=proofs.get("session-proof-session-a");
 for(const changes of [{kind:"link"},{recordId:"missing"},{linkId:"other"},{bookingId:sibling.id},{customerId:customer.id},{verified:false},{issuedAt:t(1)},{expiresAt:now}]){
  proofs.set("bad-proof",{...original,...changes});
  assert.equal(p.authorize("bad-proof",b.id,"view",now).kind,"denied");
 }
 assert.equal(p.authorize("session-proof-session-a",sibling.id,"view",now).kind,"denied");
});
test("sensitive operations require step-up; unentitled operations are denied",()=>{
 const {p,proofs}=ready();
 for(const action of scopes.filter(s=>s!=="view"))assert.equal(p.authorize("session-proof-session-a",b.id,action,now).kind,"step-up-required");
 assert.equal(p.authorize("session-proof-session-a",b.id,"payment.confirm",now).kind,"denied");
 issue(p,"link-b",now,{bookingId:sibling.id,email:visitor.email});
 redeem(p,proofs,"link-b","session-b",now,{bookingId:sibling.id});
 assert.equal(p.authorize("session-proof-session-b",sibling.id,"cancel",now).kind,"denied");
});
test("session expiration is exclusive at 24 hours, independent of link expiry",()=>{
 const {p}=ready();assert.equal(p.authorize("session-proof-session-a",b.id,"view",t(30)).kind,"allowed");
 assert.equal(p.authorize("session-proof-session-a",b.id,"view",t(1439)).kind,"allowed");
 assert.equal(p.authorize("session-proof-session-a",b.id,"view",t(1440)).kind,"denied");
});
test("replacement requests cannot revoke a live session until verified redemption",()=>{
 const {p,proofs}=ready();issue(p,"link-b",t(5));
 assert.equal(p.authorize("session-proof-session-a",b.id,"view",t(5)).kind,"allowed");
 redeem(p,proofs,"link-b","session-b",t(5));
 assert.equal(p.authorize("session-proof-session-a",b.id,"view",t(5)).kind,"denied");
 assert.equal(p.authorize("session-proof-session-b",b.id,"view",t(5)).kind,"allowed");
});
test("verified redemption revokes only sibling unused links for the same booking",()=>{
 const {p,proofs}=fixture();issue(p);issue(p,"link-b",t(5));issue(p,"other-link",t(5),{bookingId:sibling.id,email:visitor.email});
 redeem(p,proofs,"link-b","session-b",t(5));const s=p.snapshot();
 assert.equal(s.links.find(l=>l.id==="link-a").revokedAt,t(5));assert.equal(s.links.find(l=>l.id==="other-link").revokedAt,null);
 proofs.set("old-proof",proof("link","link-a","link-a"));assert.equal(p.redeem(s.revision,t(5),"old-proof","session-old").ok,false);
});
test("verified logout revokes only its session; later recovery remains possible",()=>{
 const {p,proofs}=ready();ok(p.revokeSession(2,t(1),"session-proof-session-a"));
 assert.equal(p.authorize("session-proof-session-a",b.id,"view",t(1)).kind,"denied");
 assert.equal(p.revokeSession(3,t(1),"session-proof-session-a").ok,false);
 issue(p,"link-b",t(5));redeem(p,proofs,"link-b","session-b",t(5));
 assert.equal(p.authorize("session-proof-session-b",b.id,"view",t(5)).kind,"allowed");
});
test("management emergency revocation blocks current sessions and further recovery for one booking",()=>{
 const {p,proofs}=ready();issue(p,"link-b",t(5));issue(p,"other-link",t(5),{bookingId:sibling.id,email:visitor.email});
 redeem(p,proofs,"other-link","other-session",t(5),{bookingId:sibling.id});
 ok(p.revokeBooking(p.snapshot().revision,t(6),"manager-proof",b.id));
 assert.equal(p.authorize("session-proof-session-a",b.id,"view",t(6)).kind,"denied");
 assert.equal(p.authorize("session-proof-other-session",sibling.id,"view",t(6)).kind,"allowed");
 assert.equal(p.snapshot().links.find(l=>l.id==="link-b").revokedAt,t(6));
 const before=p.snapshot();issue(p,"link-c",t(10));assert.deepEqual(p.snapshot(),before);
 assert.equal(before.audit.at(-1).actorAccountId,"manager-a");
});
test("forged, artist, revoked manager evidence cannot emergency revoke",()=>{
 const {p,identities}=ready();const before=p.snapshot();
 for(const ref of ["artist-proof","manager-a",{kind:"management",accountId:"manager-a"}])
  assert.equal(p.revokeBooking(2,now,ref,b.id).ok,false);
 identities.delete("manager-proof");assert.equal(p.revokeBooking(2,now,"manager-proof",b.id).ok,false);
 assert.deepEqual(p.snapshot(),before);
});
test("verifier failure and removed session proof fail closed",()=>{
 const {p,proofs}=ready();proofs.delete("session-proof-session-a");
 assert.equal(p.authorize("session-proof-session-a",b.id,"view",now).kind,"denied");
 const bad=new PrivatePassage(seed(),{verify(){throw Error("fixture offline");}},{resolve(){throw Error("fixture offline");}});
 issue(bad);assert.equal(bad.redeem(1,now,"proof","session-a").ok,false);
 assert.equal(bad.revokeBooking(1,now,"manager-proof",b.id).ok,false);
});
test("detached snapshots cannot alter access, audit or delivery state",()=>{
 const {p}=ready();const s=p.snapshot();s.sessions[0].revokedAt=now;s.audit.length=0;s.deliveries[0].destination="bad@example.invalid";
 assert.equal(p.authorize("session-proof-session-a",b.id,"view",now).kind,"allowed");
 assert.equal(p.snapshot().audit.length,2);assert.equal(p.snapshot().deliveries[0].destination,visitor.email);
});

import {recoveryDeliveryDraft,recoveryDeliveryEligibility,simulateRecoveryDelivery,recoveryAuditProjection} from "../apps/web/src/domain/secret-petals.ts";
function deliveryIdentity(){
 return {now,customers:[visitor,customer],accounts:[{id:customer.accountId,status:"active",binding:{kind:"customer",customerId:customer.id}}]};
}
test("MV-07 only authoritative committed recovery intents create one synthetic delivery",()=>{
 const {p}=fixture(),identity=deliveryIdentity();
 issue(p,"link-a",now,{...request,email:"wrong@example.invalid"});
 assert.deepEqual(recoveryDeliveryDraft(p.snapshot(),[]),[]);
 issue(p);const s=p.snapshot(),rows=recoveryDeliveryDraft(s,[]);
 assert.equal(rows.length,1);assert.deepEqual(recoveryDeliveryDraft(s,rows),rows);
 assert.equal(recoveryDeliveryEligibility(s,"link-a",identity,[b,sibling],now),"eligible");
 assert.equal(recoveryDeliveryEligibility(s,"link-a",identity,[sibling],now),"denied");
 assert.equal(recoveryDeliveryEligibility(s,"link-a",{...identity,customers:[{...visitor,email:"changed@example.invalid"},customer]},[b],now),"denied");
 assert.equal(recoveryDeliveryEligibility(s,"link-a",identity,[b],t(30)),"expired");
});
test("MV-07 recovery delivery attempts are monotonic and do not themselves grant access",()=>{
 const {p}=fixture();issue(p);const s=p.snapshot(),identity=deliveryIdentity(),rows=recoveryDeliveryDraft(s,[]);
 const failed=simulateRecoveryDelivery(s,rows,"link-a",1,now,identity,[b],"fail");ok(failed);
 assert.equal(simulateRecoveryDelivery(s,failed.rows,"link-a",1,now,identity,[b],"fail").changed,false);
 const retry=simulateRecoveryDelivery(s,failed.rows,"link-a",1,t(1),identity,[b],"retry");ok(retry);
 assert.equal(simulateRecoveryDelivery(s,retry.rows,"link-a",1,t(1),identity,[b],"deliver").reason,"STALE_ATTEMPT");
 const delivered=simulateRecoveryDelivery(s,retry.rows,"link-a",2,t(1),identity,[b],"deliver");ok(delivered);
 assert.equal(simulateRecoveryDelivery(s,delivered.rows,"link-a",2,t(1),identity,[b],"deliver").changed,false);
 assert.equal(simulateRecoveryDelivery(s,delivered.rows,"link-a",2,t(30),identity,[b],"deliver").ok,false);
 assert.deepEqual(p.snapshot(),s);assert.equal(p.authorize("link-a",b.id,"view",t(1)).kind,"denied");
});
test("MV-09 consumed links, superseded siblings and emergency revocation block delivery",()=>{
 const {p,proofs}=fixture(),identity=deliveryIdentity();
 issue(p);issue(p,"link-b",t(5));issue(p,"other-link",t(5),{bookingId:sibling.id,email:visitor.email});
 redeem(p,proofs,"link-b","session-b",t(5));const s=p.snapshot(),rows=recoveryDeliveryDraft(s,[]);
 assert.equal(recoveryDeliveryEligibility(s,"link-a",identity,[b,sibling],t(5)),"revoked");
 assert.equal(recoveryDeliveryEligibility(s,"link-b",identity,[b,sibling],t(5)),"consumed");
 assert.equal(recoveryDeliveryEligibility(s,"other-link",identity,[b,sibling],t(5)),"eligible");
 ok(p.revokeBooking(s.revision,t(6),"manager-proof",b.id));
 assert.equal(simulateRecoveryDelivery(p.snapshot(),rows,"link-b",1,t(6),identity,[b,sibling],"deliver").ok,false);
 const audit=recoveryAuditProjection(p.snapshot(),rows,b.id,t(6));
 assert.equal(audit.length,2);assert.ok(audit.every(x=>x.lifecycle==="revoked"));
 assert.ok(!JSON.stringify(audit).includes("link-a")&&!JSON.stringify(audit).includes("@example.invalid"));
 assert.equal(recoveryAuditProjection(p.snapshot(),rows,sibling.id,t(6)).length,1);
});
test("MV-09 changed current account authority and substituted destination block recovery delivery",()=>{
 const {p}=fixture(),identity=deliveryIdentity();
 issue(p,"linked-link",now,{bookingId:linked.id,email:customer.email});
 const s=p.snapshot(),rows=recoveryDeliveryDraft(s,[]);
 assert.equal(recoveryDeliveryEligibility(s,"linked-link",identity,[linked],now),"eligible");
 const inactive={...identity,accounts:identity.accounts.map(a=>({...a,status:"deactivated"}))};
 assert.equal(simulateRecoveryDelivery(s,rows,"linked-link",1,now,inactive,[linked],"deliver").ok,false);
 const altered={...s,deliveries:s.deliveries.map(x=>({...x,destination:visitor.email}))};
 assert.equal(recoveryDeliveryEligibility(altered,"linked-link",identity,[linked],now),"denied");
});
