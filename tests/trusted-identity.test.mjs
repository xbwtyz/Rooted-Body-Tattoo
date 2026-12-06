import {test} from "node:test";
import assert from "node:assert/strict";
import {TrustedIdentityDirectory} from "../apps/web/src/domain/trusted-identity.ts";
import {decide} from "../apps/web/src/domain/authorization.ts";
import {publicArtist} from "../apps/web/src/domain/contracts.ts";
import {resident,guest,customer,request,confirmed,now} from "./fixtures/studio.ts";
const later="2030-01-01T12:01:00.000Z",end="2030-01-05T12:00:00.000Z";
const address="invited@example.invalid",guestCustomer={id:"unlinked-customer",accountId:null,email:"visitor@example.invalid"};
const artist={...guest,id:"invited-artist",accountId:"invited-account",status:"invited",published:false};
const newInvite={id:"invite-one",email:address,artist};
const proof=(subject,overrides={})=>({subject,email:"fixture@example.invalid",emailVerified:true,issuedAt:now,expiresAt:end,sessionId:"session-"+subject,purpose:"session",targetId:null,...overrides});
const base=()=>({now,accounts:[
 {id:"manager-a",subject:"manager-subject",status:"active",binding:{kind:"management"}},
 {id:resident.accountId,subject:"artist-subject",status:"active",binding:{kind:"artist",artistId:resident.id}},
 {id:customer.accountId,subject:"customer-subject",status:"active",binding:{kind:"customer",customerId:customer.id}}],
 artists:[resident],customers:[customer,guestCustomer],bookings:[request,{...confirmed,id:"completed-a",status:"completed"}]});
function fixture(){
 const proofs=new Map([["manager",proof("manager-subject")],["artist",proof("artist-subject")],["customer",proof("customer-subject")],
 ["accept",proof("new-artist-subject",{purpose:"artist-invitation",targetId:newInvite.id,email:address})],
 ["new-session",proof("new-artist-subject")],
 ["claim",proof("new-customer-subject",{purpose:"customer-claim",targetId:guestCustomer.id,email:guestCustomer.email})],
 ["customer-new-session",proof("new-customer-subject")]]);
 const d=new TrustedIdentityDirectory(base(),{verify(ref){return proofs.get(ref)??null;}});
 return {d,proofs};
}
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
test("identity requires verified session evidence, derives role from authoritative binding",()=>{
 const {d,proofs}=fixture();proofs.set("spoof",proof("customer-subject",{role:"management",accountId:"manager-a"}));
 assert.equal(d.resolve("spoof",now).kind,"customer");
 assert.equal(d.resolve({kind:"management",accountId:"manager-a"},now),null);
 assert.equal(d.resolve("manager-a",now),null);assert.equal(d.resolve("accept",now),null);
 assert.equal(d.resolve("manager",now).kind,"management");
});
test("unknown, unverified, expired and future identity proofs fail closed",()=>{
 const {d,proofs}=fixture();
 for(const [ref,p] of [["unknown",proof("unknown-subject")],["unverified",proof("manager-subject",{emailVerified:false})],["expired",proof("manager-subject",{expiresAt:now})],["future",proof("manager-subject",{issuedAt:later})]]){
  proofs.set(ref,p);assert.equal(d.resolve(ref,now),null);
 }
 assert.equal(d.resolve("manager",end),null);
 proofs.delete("manager");assert.equal(d.resolve("manager",now),null);
});
test("verifier failure denies rather than trusting the reference",()=>{
 const d=new TrustedIdentityDirectory(base(),{verify(){throw Error("fixture unavailable");}});
 assert.equal(d.resolve("manager",now),null);
});
test("seed rejects duplicate subjects and mismatched ownership",()=>{
 const seed=base();seed.accounts[1].subject=seed.accounts[0].subject;
 assert.throws(()=>new TrustedIdentityDirectory(seed,{verify(){return null;}}),/INVALID_IDENTITY_SEED/);
 const bad=base();bad.accounts[1].binding.artistId="other";
 assert.throws(()=>new TrustedIdentityDirectory(bad,{verify(){return null;}}),/INVALID_IDENTITY_SEED/);
});
test("manager issues 72-hour invitation; invited artist cannot publish or sign in",()=>{
 const {d}=fixture();ok(d.inviteArtist(0,now,"manager",newInvite));
 const s=d.snapshot();assert.equal(s.invitations[0].expiresAt,"2030-01-04T12:00:00.000Z");
 assert.equal(s.accounts.at(-1).status,"invited");assert.equal(s.accounts.at(-1).subject,null);
 assert.equal(publicArtist(s.artists.at(-1)),null);assert.equal(d.resolve("new-session",now),null);
 assert.equal(s.audit[0].action,"artist.invite");
});
test("artist/customer cannot issue invitations; rejected commands leave state intact",()=>{
 const {d}=fixture(),before=d.snapshot();
 for(const ref of ["artist","customer","unknown"]){assert.equal(d.inviteArtist(0,now,ref,newInvite).reason,"DENIED");}
 assert.deepEqual(d.snapshot(),before);
});
test("single-use email-bound invitation activates artist without publishing",()=>{
 const {d}=fixture();ok(d.inviteArtist(0,now,"manager",newInvite));ok(d.acceptArtist(1,later,"accept",newInvite.id));
 assert.equal(d.resolve("new-session",later).artistId,artist.id);
 assert.equal(d.snapshot().artists.at(-1).published,false);
 assert.equal(d.snapshot().invitations[0].usedAt,later);
 const before=d.snapshot();assert.equal(d.acceptArtist(2,later,"accept",newInvite.id).ok,false);assert.deepEqual(d.snapshot(),before);
});
test("wrong address, purpose, target, subject collision, and raw invitation ID cannot activate",()=>{
 const {d,proofs}=fixture();ok(d.inviteArtist(0,now,"manager",newInvite));const before=d.snapshot();
 const original=proofs.get("accept");
 for(const overrides of [{email:"wrong@example.invalid"},{targetId:"other"},{purpose:"session"},{subject:"manager-subject"},{emailVerified:false}]){
  proofs.set("accept",{...original,...overrides});assert.equal(d.acceptArtist(1,later,"accept",newInvite.id).ok,false);
 }
 assert.equal(d.acceptArtist(1,later,newInvite.id,newInvite.id).ok,false);assert.deepEqual(d.snapshot(),before);
});
test("invitation expiration is exclusive at 72 hours",()=>{
 const {d}=fixture();ok(d.inviteArtist(0,now,"manager",newInvite));
 assert.equal(d.acceptArtist(1,"2030-01-04T12:00:00.000Z","accept",newInvite.id).ok,false);
});
test("stale revision prevents duplicate concurrent invitation transitions",()=>{
 const {d}=fixture();ok(d.inviteArtist(0,now,"manager",newInvite));
 assert.equal(d.inviteArtist(0,now,"manager",{...newInvite,id:"other"}).reason,"STALE_IDENTITY");
 ok(d.acceptArtist(1,later,"accept",newInvite.id));assert.equal(d.acceptArtist(1,later,"accept",newInvite.id).reason,"STALE_IDENTITY");
});
test("customer account remains optional and requires explicit record-bound verified claim",()=>{
 const {d}=fixture();assert.equal(d.snapshot().customers[1].accountId,null);
 assert.equal(d.linkCustomer(0,now,"customer",guestCustomer.id,"new-client").ok,false);
 assert.equal(d.linkCustomer(0,now,"claim",customer.id,"new-client").ok,false);
 ok(d.linkCustomer(0,now,"claim",guestCustomer.id,"new-client"));
 assert.equal(d.resolve("customer-new-session",now).customerId,guestCustomer.id);
 assert.equal(d.linkCustomer(1,now,"claim",guestCustomer.id,"another-client").ok,false);
});
test("customer claim cannot reuse active subject or wrong verified email",()=>{
 const {d,proofs}=fixture(),original=proofs.get("claim");
 for(const overrides of [{subject:"manager-subject"},{email:"wrong@example.invalid"},{emailVerified:false}]){
  proofs.set("claim",{...original,...overrides});assert.equal(d.linkCustomer(0,now,"claim",guestCustomer.id,"new-client").ok,false);
 }
 assert.equal(d.snapshot().customers[1].accountId,null);
});
test("deactivation immediately denies active identity, disables public artist and flags only outstanding records",()=>{
 const {d}=fixture();const before=d.snapshot();ok(d.deactivateArtist(0,now,"manager",resident.id));
 assert.equal(d.resolve("artist",now),null);assert.equal(publicArtist(d.snapshot().artists[0]),null);
 assert.deepEqual(d.snapshot().bookings,before.bookings);assert.deepEqual(d.snapshot().resolutionFlags,[request.id]);
 assert.equal(d.snapshot().audit[0].action,"artist.deactivate");
});
test("deactivation of invited account revokes unused invitation",()=>{
 const {d}=fixture();ok(d.inviteArtist(0,now,"manager",newInvite));ok(d.deactivateArtist(1,later,"manager",artist.id));
 assert.equal(d.snapshot().invitations[0].revokedAt,later);
 assert.equal(d.acceptArtist(2,later,"accept",newInvite.id).ok,false);
});
test("manager cannot use identity to override calendar or read private appointment directly",()=>{
 const {d}=fixture();const p=d.resolve("manager",now);
 assert.equal(decide(p,"availability.edit",{kind:"availability",artist:resident},now),"deny");
 assert.equal(decide(p,"booking.read",{kind:"booking",booking:request,artist:resident,customer},now),"policy-pending");
 assert.equal(d.deactivateArtist(0,now,"artist",resident.id).ok,false);
});
test("snapshots are detached and time cannot rewind identity state",()=>{
 const {d}=fixture();ok(d.inviteArtist(0,later,"manager",newInvite));const s=d.snapshot();s.audit.length=0;s.accounts[0].status="deactivated";
 assert.equal(d.snapshot().audit.length,1);assert.equal(d.resolve("manager",later).kind,"management");
 assert.equal(d.resolve("manager",now),null);assert.equal(d.deactivateArtist(1,now,"manager",resident.id).reason,"INVALID_TIME");
});
