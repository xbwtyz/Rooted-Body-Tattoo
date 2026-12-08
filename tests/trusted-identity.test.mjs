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

import {ServerIdentityBoundary,serverEvidenceReference} from "../apps/web/src/server/identity-boundary.ts";
const issuer="https://fixture.example.invalid/auth/v1";
const subjects={manager:"10000000-0000-4000-8000-000000000001",artist:"10000000-0000-4000-8000-000000000002",customer:"10000000-0000-4000-8000-000000000003",invite:"10000000-0000-4000-8000-000000000004",claim:"10000000-0000-4000-8000-000000000005"};
function serverFixture(){
 let current=null,clock=now,verificationGate=null;
 const seed=base();seed.accounts.forEach((a,i)=>a.subject=Object.values(subjects)[i]);
 const directory=new TrustedIdentityDirectory(seed,{verify(ref){return ref===serverEvidenceReference?current:null;}});
 const tokens=new Map(),sessions=new Map(),claims=new Map();
 for(const [i,[name,subject]] of Object.entries(subjects).entries()){
  const sessionId="20000000-0000-4000-8000-00000000000"+(i+1);
  const token={issuer,audience:"authenticated",anonymous:false,subject,sessionId,email:name==="invite"?address:name==="claim"?guestCustomer.email:"fixture@example.invalid",emailVerified:true,issuedAt:now,expiresAt:end};
  tokens.set(name,token);sessions.set(sessionId,{issuer,subject,sessionId,active:true,issuedAt:now,expiresAt:end,revokedAt:null});
 }
 for(const [name,purpose,targetId] of [["invite","artist-invitation",newInvite.id],["claim","customer-claim",guestCustomer.id]]){
  const p=tokens.get(name);claims.set(name,{id:name,purpose,targetId,subject:p.subject,sessionId:p.sessionId,email:p.email,issuedAt:now,expiresAt:end,consumedAt:null,revokedAt:null});
 }
 const provider={async verify(ref){if(verificationGate)await verificationGate;return tokens.get(ref)??null;}};
 const store={async transaction(fn){return fn({
  currentSession:id=>sessions.get(id)??null,
  claim:(purpose,target,id)=>[...claims.values()].find(c=>c.purpose===purpose&&c.targetId===target&&c.sessionId===id)??null,
  directoryFor(evidence){current=evidence;return directory;},
  target(action,id){if(id==="studio")return {kind:"studio"};if(id===resident.id)return {kind:"artist",artist:directory.snapshot().artists.find(x=>x.id===id)};if(id===customer.id)return {kind:"customer",customer:directory.snapshot().customers.find(x=>x.id===id)};return null;},
  consumeClaim(id,at){const c=claims.get(id);if(!c||c.consumedAt)return false;c.consumedAt=at;return true;}
 });}};
 const gate=new ServerIdentityBoundary(issuer,provider,store,()=>clock);
 return {gate,directory,tokens,sessions,claims,provider,store,setClock(v){clock=v;},pause(p){verificationGate=p;}};
}
test("AI-01/02 verified server identity ignores forged roles, rejects foreign issuer and unverified sessions",async()=>{
 const f=serverFixture(),{gate,tokens}=f;
 tokens.set("spoof",{...tokens.get("customer"),role:"management",app_metadata:{role:"management"},user_metadata:{role:"management"}});
 const r=await gate.execute("spoof",{kind:"session",principal:{kind:"management"}});
 assert.equal(r.ok,true);assert.equal(r.principal.kind,"customer");
 for(const patch of [{issuer:"https://other.example.invalid/auth/v1"},{audience:"anon"},{anonymous:true},{emailVerified:false},{subject:"manager"},{sessionId:"forged"},{expiresAt:now},{issuedAt:later}]){
  tokens.set("bad",{...tokens.get("manager"),...patch});
  assert.equal((await gate.execute("bad",{kind:"session"})).ok,false);
 }
 assert.equal((await gate.execute({role:"management"},{kind:"session"})).ok,false);
 assert.equal((await gate.execute("missing",{kind:"session"})).ok,false);
 assert.throws(()=>new ServerIdentityBoundary("http://fixture.example.invalid/auth/v1",f.provider,f.store,()=>now),/INVALID_IDENTITY_ISSUER/);
});
test("AI-03 session existence, expiry, current subject and revocation are checked independently",async()=>{
 const {gate,sessions,tokens}=serverFixture(),id=tokens.get("manager").sessionId,original=sessions.get(id);
 for(const patch of [{active:false},{revokedAt:now},{subject:subjects.artist},{expiresAt:now},{issuer:"other"},{issuedAt:later}]){
  sessions.set(id,{...original,...patch});assert.equal((await gate.execute("manager",{kind:"session"})).ok,false);
 }
 sessions.delete(id);assert.equal((await gate.execute("manager",{kind:"session"})).ok,false);
 sessions.set(id,original);assert.equal((await gate.execute("manager",{kind:"session"})).principal.kind,"management");
});
test("AI-04/08 server-authoritative target and existing authorization matrix, no forged principal or target",async()=>{
 const {gate}=serverFixture();
 assert.equal((await gate.execute("manager",{kind:"authorize",action:"studio.dashboard.read",targetId:"studio"})).decision,"allow-intent");
 assert.equal((await gate.execute("artist",{kind:"authorize",action:"studio.dashboard.read",targetId:"studio"})).decision,"deny");
 assert.equal((await gate.execute("artist",{kind:"authorize",action:"artist.profile.edit",targetId:resident.id})).decision,"allow-intent");
 assert.equal((await gate.execute("manager",{kind:"authorize",action:"artist.profile.edit",targetId:resident.id})).decision,"deny");
 assert.equal((await gate.execute("customer",{kind:"authorize",action:"customer.profile.read",targetId:customer.id})).decision,"allow-intent");
 assert.equal((await gate.execute("manager",{kind:"authorize",action:"customer.profile.read",targetId:customer.id})).decision,"policy-pending");
 assert.equal((await gate.execute("artist",{kind:"authorize",action:"artist.profile.edit",targetId:"other",target:{kind:"artist",artist:resident}})).decision,"deny");
 assert.equal((await gate.execute("manager",{kind:"authorize",action:"payment.confirm",targetId:"studio"})).decision,"deny");
});
test("AI-05 invite activation needs verified session, exact live purpose claim and single use",async()=>{
 const {gate,directory,claims}=serverFixture();
 const command={kind:"invite",expected:0,invitation:newInvite};
 assert.equal((await gate.execute("artist",command)).ok,false);
 assert.equal((await gate.execute("invite",{kind:"session"})).ok,false);
 ok(await gate.execute("manager",command));
 const accept={kind:"accept",expected:1,invitationId:newInvite.id};
 const original={...claims.get("invite")};
 for(const patch of [{subject:subjects.customer},{sessionId:"wrong"},{targetId:"wrong"},{email:"wrong@example.invalid"},{purpose:"customer-claim"},{expiresAt:now},{revokedAt:now},{consumedAt:now}]){
  claims.set("invite",{...original,...patch});assert.equal((await gate.execute("invite",accept)).ok,false);
 }
 claims.set("invite",original);
 ok(await gate.execute("invite",accept));assert.equal(claims.get("invite").consumedAt,now);
 assert.equal((await gate.execute("invite",{kind:"session"})).principal.artistId,artist.id);
 assert.equal(directory.snapshot().artists.at(-1).published,false);
 assert.equal((await gate.execute("invite",{...accept,expected:2})).ok,false);
});
test("AI-06 optional customer claim cannot discover or bind another customer's history",async()=>{
 const {gate,directory,claims}=serverFixture();
 const command={kind:"link",expected:0,customerId:guestCustomer.id,accountId:"new-client"};
 assert.equal((await gate.execute("customer",command)).ok,false);
 assert.equal((await gate.execute("claim",{...command,customerId:customer.id})).ok,false);
 assert.equal(directory.snapshot().customers[1].accountId,null);
 ok(await gate.execute("claim",command));assert.equal(claims.get("claim").consumedAt,now);
 assert.equal((await gate.execute("claim",{kind:"session"})).principal.customerId,guestCustomer.id);
 assert.equal((await gate.execute("claim",{...command,expected:1,accountId:"duplicate"})).ok,false);
});
test("AI-07 deactivation invalidates every later request despite still-valid provider session",async()=>{
 const {gate,directory}=serverFixture(),before=directory.snapshot().bookings;
 assert.equal((await gate.execute("artist",{kind:"session"})).ok,true);
 ok(await gate.execute("manager",{kind:"deactivate",expected:0,artistId:resident.id}));
 assert.equal((await gate.execute("artist",{kind:"session"})).ok,false);
 assert.deepEqual(directory.snapshot().bookings,before);
 assert.deepEqual(directory.snapshot().resolutionFlags,[request.id]);
});
test("AI-03/10 async verification cannot admit mutated commands or revoked sessions",async()=>{
 const f=serverFixture();let release;
 f.pause(new Promise(resolve=>{release=resolve;}));
 const cmd={kind:"authorize",action:"artist.profile.edit",targetId:resident.id};
 const pending=f.gate.execute("artist",cmd);cmd.action="studio.dashboard.read";release();
 assert.equal((await pending).decision,"allow-intent");
 const g=serverFixture();let unblock;g.pause(new Promise(resolve=>{unblock=resolve;}));
 const request=g.gate.execute("manager",{kind:"session"});
 g.sessions.get(g.tokens.get("manager").sessionId).revokedAt=now;unblock();
 assert.equal((await request).ok,false);
 const z=serverFixture();let go;z.pause(new Promise(resolve=>{go=resolve;}));
 const expiry=z.gate.execute("manager",{kind:"session"});z.setClock(end);go();
 assert.equal((await expiry).ok,false);
});
test("AI-10 verification, transaction and claim-storage failures deny without exposing provider errors",async()=>{
 const f=serverFixture();
 for(const [provider,store] of [[{async verify(){throw Error("private error");}},f.store],[f.provider,{async transaction(){throw Error("private store error");}}]]){
  const g=new ServerIdentityBoundary(issuer,provider,store,()=>now);
  assert.deepEqual(await g.execute("manager",{kind:"session"}),{ok:false,reason:"DENIED"});
 }
});

test("AI-10 claim consumption conflict aborts the transaction rather than reporting successful binding",async()=>{
 const f=serverFixture();
 let committed=null,attempted=false;
 const store={async transaction(work){
  let evidence=null;
  const candidateSeed=base();candidateSeed.accounts.forEach((a,i)=>a.subject=Object.values(subjects)[i]);
  const draft=new TrustedIdentityDirectory(candidateSeed,{verify(ref){return ref===serverEvidenceReference?evidence:null;}});
  const result=work({currentSession:id=>f.sessions.get(id),claim:()=>f.claims.get("claim"),directoryFor(p){evidence=p;return draft;},target(){return null;},consumeClaim(){attempted=true;return false;}});
  committed=draft.snapshot();return result;
 }};
 const gate=new ServerIdentityBoundary(issuer,f.provider,store,()=>now);
 assert.deepEqual(await gate.execute("claim",{kind:"link",expected:0,customerId:guestCustomer.id,accountId:"new-client"}),{ok:false,reason:"DENIED"});
 assert.equal(attempted,true);assert.equal(committed,null);
});

import {PersistentIdentityAuthority} from "../apps/web/src/server/persistent-identity.ts";
import {SupabaseIdentityVerifier,managementBootstrapCandidate} from "../apps/web/src/server/supabase-identity-verifier.ts";
test("LI restore retains full revision, invitation, audit and deactivation history",()=>{
 const {d,proofs}=fixture();ok(d.inviteArtist(0,now,"manager",newInvite));ok(d.acceptArtist(1,later,"accept",newInvite.id));
 ok(d.deactivateArtist(2,later,"manager",resident.id));
 const saved=d.snapshot(), restored=TrustedIdentityDirectory.restore(saved,{verify:r=>proofs.get(r)});
 assert.deepEqual(restored.snapshot(),saved);
 assert.equal(restored.resolve("artist",later),null);
 assert.equal(restored.acceptArtist(3,later,"accept",newInvite.id).ok,false);
 for(const change of [{revision:0},{audit:[]},{invitations:[{...saved.invitations[0],usedAt:null}]},{resolutionFlags:["unknown"]}]){
  assert.throws(()=>TrustedIdentityDirectory.restore({...saved,...change},{verify:()=>null}),/INVALID_IDENTITY_SNAPSHOT/);
 }
});
function persistentFixture(){
 const f=serverFixture();let stored=f.directory.snapshot(),commits=0,conflict=false;
 const backend={async locked(work){
  const initial=structuredClone(stored),draftClaims=structuredClone(f.claims);
  let next=null;
  const result=await work({async snapshot(){return initial;},currentSession:id=>f.sessions.get(id),
   claims:(purpose,target,session)=>[...draftClaims.values()].filter(c=>c.purpose===purpose&&c.targetId===target&&c.sessionId===session),
   target:()=>({kind:"studio"}),async commit(before,after,consume,session){
    if(conflict||before.revision!==stored.revision||!f.sessions.has(session))return false;
    if(consume){const c=draftClaims.get(consume.id);if(!c||c.consumedAt||c.revokedAt)return false;c.consumedAt=consume.at;}
    next=after;return true;
   }});
  if(next){stored=structuredClone(next);for(const [k,v] of draftClaims)f.claims.set(k,v);commits++;}
  return result;
 }};
 const gate=()=>new ServerIdentityBoundary(issuer,f.provider,new PersistentIdentityAuthority(backend),()=>now);
 return {...f,gate,snapshot:()=>structuredClone(stored),commits:()=>commits,conflict:()=>{conflict=true;}};
}
test("LI persistent adapter restores across requests; invitation and claim commit together",async()=>{
 const f=persistentFixture();ok(await f.gate().execute("manager",{kind:"invite",expected:0,invitation:newInvite}));
 ok(await f.gate().execute("invite",{kind:"accept",expected:1,invitationId:newInvite.id}));
 assert.equal(f.snapshot().revision,2);assert.equal(f.snapshot().audit.length,2);
 assert.equal(f.claims.get("invite").consumedAt,now);
 assert.equal((await f.gate().execute("invite",{kind:"session"})).principal.artistId,artist.id);
 assert.equal((await f.gate().execute("invite",{kind:"accept",expected:2,invitationId:newInvite.id})).ok,false);
 assert.equal(f.commits(),2);
});
test("LI persistent CAS failure rolls back claim and identity; deactivation survives reload",async()=>{
 const f=persistentFixture();ok(await f.gate().execute("manager",{kind:"deactivate",expected:0,artistId:resident.id}));
 assert.equal((await f.gate().execute("artist",{kind:"session"})).ok,false);
 const before=f.snapshot();f.conflict();
 assert.equal((await f.gate().execute("claim",{kind:"link",expected:1,customerId:guestCustomer.id,accountId:"new-client"})).ok,false);
 assert.deepEqual(f.snapshot(),before);assert.equal(f.claims.get("claim").consumedAt,null);assert.equal(f.commits(),1);
});
test("LI provider adapter requires verified claims and authoritative confirmed user, ignores metadata",async()=>{
 const f=serverFixture(),t=f.tokens.get("manager");
 const c={iss:issuer,aud:"authenticated",is_anonymous:false,sub:t.subject,session_id:t.sessionId,email:t.email,iat:Date.parse(now)/1000,exp:Date.parse(end)/1000,app_metadata:{role:"management"}};
 const u={id:t.subject,email:t.email,is_anonymous:false,email_confirmed_at:now};
 let claims=c,user=u,error=null;
 const verifier=new SupabaseIdentityVerifier(issuer,{async getClaims(){return {data:{claims},error};},async getUser(){return {data:{user},error:null};}});
 const p=await verifier.verify("fixture-token");assert.deepEqual(p,t);
 for(const patch of [{sub:"bad"},{iss:"wrong"},{aud:"anon"},{is_anonymous:true},{exp:"invalid"}]){claims={...c,...patch};assert.equal(await verifier.verify("fixture-token"),null);}
 claims=c;
 for(const patch of [{id:subjects.artist},{email:"wrong@example.invalid"},{email_confirmed_at:null},{is_anonymous:true}]){user={...u,...patch};assert.equal(await verifier.verify("fixture-token"),null);}
 user=u;error={message:"invalid signature"};assert.equal(await verifier.verify("fixture-token"),null);
 assert.equal(managementBootstrapCandidate({kind:"management-bootstrap",subject:t.subject,email:t.email},p,0),true);
 assert.equal(managementBootstrapCandidate({kind:"management-bootstrap",subject:t.subject,email:t.email},p,1),false);
});
