import {test} from "node:test";
import {performance} from "node:perf_hooks";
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
 const r=repo({requests:[request],verifiedEvents:[event()]});
 const refs=new Map([["manager-proof",proof("manager-subject")],["artist-proof",proof("artist-subject")],["guest-artist-proof",proof("guest-artist-subject")],["client-proof",proof("client-subject")],["other-proof",proof("other-subject")]]);
 let verifyHook,guestHook;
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
  policy:{sessionMinutes:1440,recoveryCooldownMinutes:5}},{verify(ref){const value=proofs.get(ref)??null;guestHook?.(ref);return value;}},ids);
 const g=new GuardianVines(r,ids,passage,opts.grants??[grant("booking-support"),grant("financial-reconciliation"),grant("deposit-waiver")]);
 return {r,ids,passage,refs,proofs,g,hook(fn){verifyHook=fn;},guestHook(fn){guestHook=fn;}};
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

const invite={id:"golden-invite",email:"new-artist@example.invalid",artist:{...guest,id:"golden-artist",accountId:"golden-artist-account",status:"invited",published:false}};
function inviteAndActivate(f){
 ok(f.ids.inviteArtist(0,clock,"manager-proof",invite));
 f.refs.set("invite-proof",{...proof("new-artist-subject"),purpose:"artist-invitation",targetId:invite.id,email:invite.email});
 ok(f.ids.acceptArtist(1,clock,"invite-proof",invite.id));
 f.refs.set("new-artist-proof",proof("new-artist-subject"));
}
test("GK-02 full invited visiting artist lifecycle with existing booking boundary",()=>{
 const f=fixture();inviteAndActivate(f);
 assert.equal(f.ids.resolve("new-artist-proof",clock).artistId,invite.artist.id);
 assert.equal(f.g.appointment("new-artist-proof","instant-a",clock),null);
 assert.equal(f.ids.snapshot().artists.at(-1).published,false);
 ok(f.ids.deactivateArtist(2,t1,"manager-proof",invite.artist.id));
 assert.equal(f.ids.resolve("new-artist-proof",t1),null);
 assert.equal(f.ids.snapshot().invitations[0].usedAt,clock);
 assert.deepEqual(f.ids.snapshot().audit.map(x=>x.action),["artist.invite","artist.accept","artist.deactivate"]);
});
test("GK-02 customer record claim does not bypass immutable booking authority",()=>{
 const f=fixture();guestReady(f);
 f.refs.set("claim-proof",{...proof("claimed-guest"),email:guestCustomer.email,purpose:"customer-claim",targetId:guestCustomer.id});
 ok(f.ids.linkCustomer(0,clock,"claim-proof",guestCustomer.id,"claimed-account"));
 f.refs.set("claimed-session",proof("claimed-guest"));
 assert.equal(f.ids.resolve("claimed-session",clock).customerId,guestCustomer.id);
 assert.deepEqual(f.g.history("claimed-session",clock),[]);
 assert.equal(f.g.transact(1,clock,"claimed-session",{kind:"retry",bookingId:guestBooking.id}).ok,false);
 // Existing guest evidence remains appointment-scoped; no account-wide authority.
 assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,clock).id,guestBooking.id);
});
test("GK-03 replacement link redemption invalidates old session at integrated boundary",()=>{
 const f=fixture();guestReady(f);
 const replacementAt=new Date(Date.parse(clock)+5*60000).toISOString();
 // t1 is only four minutes after clock. Recovery must acknowledge without issuing.
 const before=f.passage.snapshot();
 const early=f.passage.requestRecovery(2,t1,{bookingId:guestBooking.id,email:guestCustomer.email},"replacement");
 assert.deepEqual(f.passage.snapshot(),before);
 assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,t1).id,guestBooking.id);
 const accepted=f.passage.requestRecovery(2,replacementAt,{bookingId:guestBooking.id,email:guestCustomer.email},"replacement");
 assert.deepEqual(accepted,early);
 assert.equal(f.passage.snapshot().revision,3);
 assert.equal(f.passage.snapshot().links.at(-1).issuedAt,replacementAt);
 assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,replacementAt).id,guestBooking.id);
 const p={...f.proofs.get("link-proof"),recordId:"replacement",linkId:"replacement",issuedAt:replacementAt};
 f.proofs.set("replacement-proof",p);ok(f.passage.redeem(3,replacementAt,"replacement-proof","replacement-session"));
 f.proofs.set("new-guest-proof",{...p,kind:"session",recordId:"replacement-session"});
 assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,replacementAt),null);
 assert.equal(f.g.guestAppointment("new-guest-proof",guestBooking.id,replacementAt).id,guestBooking.id);
 assert.equal(f.g.guestAppointment("new-guest-proof","instant-a",replacementAt),null);
 assert.equal(f.g.transact(1,replacementAt,"new-guest-proof",{kind:"retry",bookingId:guestBooking.id}).ok,false);
});
test("GK-04 deactivation preserves customer appointment and blocks new approval",()=>{
 const f=fixture();confirm(f);
 const before=f.r.snapshot();
 ok(f.ids.deactivateArtist(0,t2,"manager-proof",resident.id));
 const input={requestId:request.id,requestRevision:request.revision,offerId:request.offer.id,acceptedPrice:request.offer.price};
 assert.equal(f.g.transact(2,t2,"client-proof",{kind:"approval",input}).ok,false);
 assert.equal(f.g.appointment("artist-proof","instant-a",t2),null);
 assert.equal(f.g.appointment("client-proof","instant-a",t2).status,"confirmed");
 assert.deepEqual(f.r.snapshot(),before);
});
test("GK-05 cross-role read and mutation matrix",()=>{
 const f=fixture();confirm(f);
 for(const ref of ["other-proof","guest-artist-proof","manager-proof","missing","manager-a","bloom-grant"]){
  assert.equal(f.g.appointment(ref,"instant-a",t1),null);
  assert.equal(f.g.transact(2,t1,ref,{kind:"accept-price",bookingId:"instant-a",acceptance:{id:"fake",price:usd(19000)}}).ok,false);
 }
 assert.deepEqual(f.g.auditSnapshot(),[]);
 assert.equal(f.r.snapshot().revision,2);
});
test("GK-06 waiver denied after collection leaves successful-read audit unchanged",()=>{
 const f=fixture();confirm(f);
 assert.equal(f.g.operationalRead("manager-proof","instant-a","financial-reconciliation",t1).id,"instant-a");
 const before=f.g.auditSnapshot(),state=f.r.snapshot();
 assert.equal(f.g.transact(2,t1,"manager-proof",{kind:"waive",bookingId:"instant-a",reason:"fixture"}).ok,false);
 assert.deepEqual(f.g.auditSnapshot(),before);assert.deepEqual(f.r.snapshot(),state);
});
test("GK-07 reentrant identity verification cannot commit on stale authority",()=>{
 const f=fixture();let fired=false;
 f.hook(ref=>{if(ref==="manager-proof"&&!fired){fired=true;ok(f.ids.deactivateArtist(0,clock,"manager-proof",resident.id));}});
 const r=f.ids.inviteArtist(0,clock,"manager-proof",invite);
 assert.equal(r.ok,false);const s=f.ids.snapshot();assert.equal(s.revision,1);
 assert.equal(s.invitations.length,0);assert.equal(s.audit[0].action,"artist.deactivate");
});
test("GK-07 invitation proof cannot accept after unrelated reentrant authority transition",()=>{
 const f=fixture();ok(f.ids.inviteArtist(0,clock,"manager-proof",invite));
 f.refs.set("invite-proof",{...proof("new-artist-subject"),purpose:"artist-invitation",targetId:invite.id,email:invite.email});
 let fired=false;f.hook(ref=>{if(ref==="invite-proof"&&!fired){fired=true;ok(f.ids.deactivateArtist(1,clock,"manager-proof",resident.id));}});
 assert.equal(f.ids.acceptArtist(1,clock,"invite-proof",invite.id).ok,false);
 assert.equal(f.ids.snapshot().revision,2);assert.equal(f.ids.snapshot().invitations[0].usedAt,null);
});
test("GK-07 reentrant link verifier cannot commit using outdated passage revision",()=>{
 const f=fixture();f.passage.requestRecovery(0,clock,{bookingId:guestBooking.id,email:guestCustomer.email},"link-a");
 f.proofs.set("link-proof",{kind:"link",recordId:"link-a",linkId:"link-a",bookingId:guestBooking.id,customerId:guestCustomer.id,verified:true,issuedAt:clock,expiresAt:end});
 let fired=false;f.guestHook(ref=>{if(ref==="link-proof"&&!fired){fired=true;f.passage.requestRecovery(1,clock,{bookingId:"instant-a",email:customer.email},"other-link");}});
 assert.equal(f.passage.redeem(1,clock,"link-proof","session-a").ok,false);
 const s=f.passage.snapshot();assert.equal(s.revision,2);assert.equal(s.sessions.length,0);assert.equal(s.links[0].usedAt,null);
});
test("GK-07 emergency revocation cannot overwrite reentrant passage change",()=>{
 const f=fixture();guestReady(f);let fired=false;
 f.hook(ref=>{if(ref==="manager-proof"&&!fired){fired=true;ok(f.passage.revokeSession(2,clock,"guest-proof"));}});
 assert.equal(f.passage.revokeBooking(2,clock,"manager-proof",guestBooking.id).reason,"STALE_PASSAGE");
 const s=f.passage.snapshot();assert.equal(s.revision,3);assert.deepEqual(s.blockedBookings,[]);
 assert.equal(s.sessions[0].revokedAt,clock);assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,clock),null);
});
test("GK-07 reentrant guest verification fails read instead of using changed authority",()=>{
 const f=fixture();guestReady(f);let fired=false;
 f.guestHook(ref=>{if(ref==="guest-proof"&&!fired){fired=true;f.passage.requestRecovery(2,clock,{bookingId:"instant-a",email:customer.email},"other-link");}});
 assert.equal(f.g.guestAppointment("guest-proof",guestBooking.id,clock),null);
 assert.equal(f.passage.snapshot().revision,3);
});
test("GK-08 measured synthetic authorization overhead",()=>{
 const f=fixture();confirm(f);
 const stats=(a)=>{const s=[...a].sort((x,y)=>x-y);return {minMs:s[0],medianMs:s[Math.floor(s.length/2)],maxMs:s.at(-1)};};
 const sample=(fn,n=60)=>{for(let i=0;i<5;i++)fn();const a=[];for(let i=0;i<n;i++){const start=performance.now();fn();a.push(performance.now()-start);}return stats(a);};
 const raw=sample(()=>assert.equal(f.r.customerAppointment(account,"instant-a",t1).id,"instant-a"));
 const guarded=sample(()=>assert.equal(f.g.appointment("client-proof","instant-a",t1).id,"instant-a"));
 const denied=sample(()=>assert.equal(f.g.appointment("other-proof","instant-a",t1),null));
 const guestFixture=fixture();guestReady(guestFixture);
 const guestRead=sample(()=>assert.equal(guestFixture.g.guestAppointment("guest-proof",guestBooking.id,clock).id,guestBooking.id));
 const managed=sample(()=>assert.equal(f.g.operationalRead("manager-proof","instant-a","booking-support",t1).id,"instant-a"));
 const baselineWrites=[],guardedWrites=[];
 for(let i=0;i<5;i++){
  const a=fixture(),b=fixture();let at=performance.now();ok(a.r.transact(0,clock,[command()]));baselineWrites.push(performance.now()-at);
  at=performance.now();ok(b.g.transact(0,clock,"client-proof",checkout));guardedWrites.push(performance.now()-at);
  assert.deepEqual(a.r.snapshot(),b.r.snapshot());
 }
 const data={readSamples:60,checkoutSamples:5,raw,guarded,denied,guestRead,managed,baselineCheckout:stats(baselineWrites),guardedCheckout:stats(guardedWrites)};
 for(const v of [raw,guarded,denied,guestRead,managed,data.baselineCheckout,data.guardedCheckout])assert.ok(Number.isFinite(v.minMs)&&v.minMs>=0&&v.minMs<=v.medianMs&&v.medianMs<=v.maxMs);
 console.log("GOLDEN_KEY_PERFORMANCE "+JSON.stringify(data));
});
