import { test } from "node:test";
import assert from "node:assert/strict";
import { decide } from "../apps/web/src/domain/authorization.ts";
import { now, resident, guest, portfolio, block, customer, request, confirmed, anon, manager, artistA, artistB, client, guestLink } from "./fixtures/studio.ts";
const artistTarget=(artist=resident)=>({kind:"artist",artist});
const portfolioTarget=(artist=resident,item=portfolio)=>({kind:"portfolio",artist,item});
const availabilityTarget=(artist=resident,b=block)=>({kind:"availability",artist,block:b});
const bookingTarget=(booking=confirmed,a=resident,c=customer)=>({kind:"booking",booking,artist:a,customer:c});
const customerTarget={kind:"customer",customer};
const studio={kind:"studio"};
const allowed=(p,a,t)=>assert.equal(decide(p,a,t,now),"allow-intent",a);
const denied=(p,a,t)=>assert.equal(decide(p,a,t,now),"deny",a);
const pending=(p,a,t)=>assert.equal(decide(p,a,t,now),"policy-pending",a);

test("unknown or malformed principal/action/target fail closed",()=>{
  for(const p of [null,{}, {kind:"admin",accountId:"x",status:"active"},{kind:"artist",artistId:"artist-a",status:"active"}]) denied(p,"artist.profile.edit",artistTarget());
  denied(manager,"unknown.action",studio); denied(manager,"artist.invite",null); denied(manager,"artist.invite",artistTarget());
});
test("public projection capability does not expose draft or deactivated profiles",()=>{
  allowed(anon,"artist.public.read",artistTarget()); allowed(anon,"portfolio.public.read",portfolioTarget());
  denied(anon,"artist.public.read",artistTarget({...resident,published:false}));
  denied(anon,"portfolio.public.read",portfolioTarget({...resident,status:"deactivated"}));
  denied(anon,"portfolio.public.read",portfolioTarget(guest));
});
test("artists control own profile, pricing, deposit and booking mode but not another artist",()=>{
  for(const action of ["artist.profile.edit","artist.pricing.edit","artist.deposit.edit","artist.booking-mode.edit"]){
    allowed(artistA,action,artistTarget()); allowed(artistB,action,artistTarget(guest));
    for(const p of [anon,manager,artistB,client,guestLink]) denied(p,action,artistTarget());
  }
});
test("artist account and active state must match authoritative artist record",()=>{
  for(const p of [{...artistA,accountId:"forged"},{...artistA,status:"invited"},{...artistA,status:"deactivated"}]) denied(p,"artist.profile.edit",artistTarget());
  denied(artistA,"artist.profile.edit",artistTarget({...resident,status:"deactivated"}));
});
test("self-publishing checks both item and artist ownership",()=>{
  allowed(artistA,"portfolio.edit",portfolioTarget());
  allowed(artistB,"portfolio.edit",portfolioTarget(guest,{...portfolio,artistId:guest.id}));
  denied(artistA,"portfolio.edit",portfolioTarget(guest));
  denied(artistB,"portfolio.edit",portfolioTarget(guest,portfolio));
  denied(manager,"portfolio.edit",portfolioTarget());
});
test("management cannot override schedules; imported busy blocks are not editable here",()=>{
  allowed(artistA,"availability.edit",availabilityTarget());
  allowed(artistB,"availability.edit",availabilityTarget(guest,{...block,artistId:guest.id}));
  for(const p of [manager,artistB,client,anon,guestLink]) denied(p,"availability.edit",availabilityTarget());
  denied(artistA,"availability.edit",availabilityTarget(resident,{...block,kind:"external-busy"}));
  denied(artistA,"availability.edit",availabilityTarget(resident,{...block,artistId:guest.id}));
});
test("management invites/deactivates only; inactive management denied",()=>{
  allowed(manager,"artist.invite",studio); allowed(manager,"artist.deactivate",artistTarget());
  denied(manager,"artist.deactivate",artistTarget({...resident,status:"deactivated"}));
  denied({...manager,status:"deactivated"},"artist.invite",studio);
  for(const p of [artistA,artistB,client,anon,guestLink]) {denied(p,"artist.invite",studio);denied(p,"artist.deactivate",artistTarget());}
});
test("assigned artist reviews only active approval requests",()=>{
  allowed(artistA,"booking.request.review",bookingTarget(request));
  for(const p of [manager,artistB,client,anon,guestLink]) denied(p,"booking.request.review",bookingTarget(request));
  denied(artistA,"booking.request.review",bookingTarget(confirmed));
  denied(artistA,"booking.request.review",bookingTarget({...request,mode:"instant"}));
});
test("client booking and history are ownership and account scoped",()=>{
  allowed(client,"booking.read",bookingTarget()); allowed(client,"booking.change.request",bookingTarget());
  allowed(client,"customer.history.read",customerTarget); allowed(client,"customer.profile.read",customerTarget);
  denied(client,"booking.read",bookingTarget({...confirmed,customerId:"another"}));
  denied({...client,accountId:"wrong"},"customer.history.read",customerTarget);
  denied(client,"booking.change.request",bookingTarget(request));
  denied(anon,"booking.read",bookingTarget());
});
test("assigned artist sees booking capability, not unrelated customer profile",()=>{
  allowed(artistA,"booking.read",bookingTarget()); denied(artistB,"booking.read",bookingTarget());
  denied(artistA,"customer.profile.read",customerTarget);
  denied(artistA,"customer.history.read",customerTarget);
  pending(manager,"booking.read",bookingTarget()); pending(manager,"customer.profile.read",customerTarget);
});
test("guest grant scoped to one booking, no customer history or account authority",()=>{
  allowed(guestLink,"booking.read",bookingTarget()); allowed(guestLink,"booking.change.request",bookingTarget());
  denied(guestLink,"booking.read",bookingTarget({...confirmed,id:"another"}));
  denied(guestLink,"customer.history.read",customerTarget); denied(guestLink,"customer.profile.read",customerTarget);
  denied(guestLink,"artist.profile.edit",artistTarget());
  denied({...guestLink,revoked:true},"booking.read",bookingTarget());
  assert.equal(decide(guestLink,"booking.read",bookingTarget(),guestLink.expiresAt),"deny");
  assert.equal(decide(guestLink,"booking.read",bookingTarget(),undefined),"deny");
});
test("management financial dashboard intent, no money or booking confirmation authority",()=>{
  allowed(manager,"studio.dashboard.read",studio); allowed(manager,"studio.finance.read",studio);
  pending(manager,"booking.deposit.waive",bookingTarget()); pending(manager,"booking.refund.request",bookingTarget());
  pending(manager,"studio.content.edit",studio); pending(manager,"resource.configure",studio);
  for(const p of [artistA,artistB,client,anon,guestLink]){
    denied(p,"studio.finance.read",studio); denied(p,"booking.deposit.waive",bookingTarget()); denied(p,"booking.refund.request",bookingTarget());
  }
  for(const p of [manager,artistA,artistB,client,anon,guestLink]){
    denied(p,"payment.confirm",bookingTarget()); denied(p,"booking.confirm",bookingTarget()); denied(p,"reference.read",bookingTarget());
  }
});
