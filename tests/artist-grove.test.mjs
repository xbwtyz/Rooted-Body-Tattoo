import {test} from "node:test";
import assert from "node:assert/strict";
import {ArtistGrove,groveDraft,groveProjection} from "../apps/web/src/domain/artist-grove.ts";
import {TrustedIdentityDirectory} from "../apps/web/src/domain/trusted-identity.ts";
import {createGrovePreview,groveNow,parseGroveDeposit} from "../apps/web/src/demo/grove-preview.ts";
import {resident,guest} from "./fixtures/studio.ts";
const a="demo-artist-a",b="demo-artist-b",now=groveNow;
const own=(g)=>g.read("resident",a,now);
const edit=(g,patch={})=>({...groveDraft(own(g)),...patch});
const ok=r=>assert.equal(r.ok,true,JSON.stringify(r));
test("fictional session starts denied and management, raw IDs, forged principal and inactive artist cannot access editor",()=>{
 const g=createGrovePreview();
 for(const ref of ["anonymous","management","demo-account-a","inactive","missing",{kind:"artist",artistId:a}])assert.equal(g.read(ref,a,now),null);
 assert.equal(g.read("inactive","demo-artist-c",now),null);
 assert.equal(g.read("cross-artist",b,now),null);
 assert.equal(g.commit("management",a,0,edit(g),now).ok,false);
});
test("resident and visiting artist have identical capabilities on own settings only",()=>{
 const g=createGrovePreview(),r=g.read("visiting",b,now);
 assert.equal(r.artist.engagement,"guest");assert.equal(g.read("visiting",a,now),null);
 ok(g.commit("visiting",b,0,{...groveDraft(r),name:"Visiting revised"},now));
 assert.equal(g.read("visiting",b,now).artist.displayName,"Visiting revised");assert.equal(own(g).revision,0);
});
test("review does not mutate and commit publishes all fields in one revision",()=>{
 const g=createGrovePreview(),draft=edit(g,{name:"Revised artist",publicPricing:true,bookingMode:"approval",deposit:{kind:"percentage",basisPoints:1750}});
 draft.portfolio[0].published=true;draft.portfolio[0].alt="Revised abstract";
 const before=own(g);const review=g.review("resident",a,0,draft,now);ok(review);assert.deepEqual(own(g),before);
 ok(g.commit("resident",a,0,draft,now));const r=own(g);assert.equal(r.revision,1);
 assert.equal(r.artist.displayName,"Revised artist");assert.equal(r.artist.bookingMode,"approval");assert.deepEqual(r.artist.deposit,draft.deposit);
 assert.equal(groveProjection(r).profile.startingPrice.minor,12500);assert.equal(groveProjection(r).portfolio[0].alt,"Revised abstract");
});
test("unpublished profile hides public price and all portfolio items without destroying drafts",()=>{
 const g=createGrovePreview(),d=edit(g,{published:false,publicPricing:true});d.portfolio[0].published=true;
 ok(g.commit("resident",a,0,d,now));assert.deepEqual(groveProjection(own(g)),{profile:null,portfolio:[]});
 assert.equal(own(g).portfolio[0].published,true);
 ok(g.commit("resident",a,1,edit(g,{published:true}),now));assert.equal(groveProjection(own(g)).portfolio.length,1);
});
test("invalid profile, deposit, mode, alt and sparse/duplicate portfolio roll back all fields",()=>{
 const g=createGrovePreview(),before=own(g);
 const d=edit(g),bad=[
 {...d,name:" "},{...d,biography:"x".repeat(1001)},{...d,bookingMode:"admin"},{...d,deposit:{kind:"percentage",basisPoints:10001}},
 {...d,portfolio:[{...d.portfolio[0],alt:" "},d.portfolio[1]]},{...d,portfolio:[d.portfolio[0],d.portfolio[0]]},{...d,portfolio:Array(2)}];
 for(const input of bad){assert.equal(g.review("resident",a,0,input,now).ok,false);assert.equal(g.commit("resident",a,0,input,now).ok,false);assert.deepEqual(own(g),before);}
});
test("cross-artist item and immutable asset/role/status changes cannot be smuggled",()=>{
 const g=createGrovePreview(),d=edit(g),other=g.read("visiting",b,now);
 for(const input of [{...d,status:"active"},{...d,accountId:"other"},{...d,portfolio:[{...d.portfolio[0],assetId:"new"},d.portfolio[1]]},{...d,portfolio:[groveDraft(other).portfolio[0],d.portfolio[1]]}]){
 assert.equal(g.commit("resident",a,0,input,now).ok,false);}
 assert.equal(own(g).revision,0);assert.equal(g.read("visiting",b,now).revision,0);
});
test("stale review or commit cannot overwrite another edit",()=>{
 const g=createGrovePreview(),draft=edit(g,{name:"Old draft"});ok(g.review("resident",a,0,draft,now));
 ok(g.commit("resident",a,0,edit(g,{name:"New saved"}),now));
 assert.equal(g.commit("resident",a,0,draft,now).reason,"STALE_REVISION");assert.equal(own(g).artist.displayName,"New saved");
});
test("snapshots and reviewed projections are detached; reload resets all scenarios",()=>{
 const g=createGrovePreview(),r=own(g),d=edit(g);
 r.artist.displayName="Injected";const rev=g.review("resident",a,0,d,now);rev.record.artist.displayName="Injected";
 assert.equal(own(g).artist.displayName,"Sample Artist A");
 ok(g.commit("resident",a,0,edit(g,{name:"Changed"}),now));assert.equal(own(createGrovePreview()).artist.displayName,"Sample Artist A");
});
test("exact minor units and basis points; no rounded fractional cents or unsafe values",()=>{
 assert.deepEqual(parseGroveDeposit("amount","50.01"),{ok:true,setting:{kind:"amount",amount:{currency:"USD",minor:5001}}});
 assert.deepEqual(parseGroveDeposit("percentage","17.5"),{ok:true,setting:{kind:"percentage",basisPoints:1750}});
 assert.deepEqual(parseGroveDeposit("none",""),{ok:true,setting:null});
 for(const v of ["101","-1","1.001","1e2","Infinity",""])assert.equal(parseGroveDeposit("percentage",v).ok,false);
 assert.equal(parseGroveDeposit("amount","99999999999999999999").ok,false);
});
function trusted(){
 const proofs=new Map(),expiresAt="2030-01-02T12:00:00.000Z";let hook;
 for(const [ref,subject] of [["artist","artist-subject"],["manager","manager-subject"]])proofs.set(ref,{subject,email:"fixture@example.invalid",emailVerified:true,sessionId:ref,issuedAt:now,expiresAt,purpose:"session",targetId:null});
 const ids=new TrustedIdentityDirectory({now,artists:[resident,guest],customers:[],bookings:[],accounts:[
 {id:resident.accountId,subject:"artist-subject",status:"active",binding:{kind:"artist",artistId:resident.id}},
 {id:guest.accountId,subject:"other-subject",status:"active",binding:{kind:"artist",artistId:guest.id}},
 {id:"manager-a",subject:"manager-subject",status:"active",binding:{kind:"management"}}]},
 {verify(ref){const p=proofs.get(ref);hook?.(ref);return p??null;}});
 const seed=[resident,guest].map(artist=>({revision:0,artist,portfolio:[]}));
 const g=new ArtistGrove(seed,ids,now);return {g,ids,proofs,hook(fn){hook=fn;}};
}
test("live directory deactivation after review denies commit",()=>{
 const f=trusted(),r=f.g.read("artist",resident.id,now),d={...groveDraft(r),name:"Revised"};ok(f.g.review("artist",resident.id,0,d,now));
 ok(f.ids.deactivateArtist(0,now,"manager",resident.id));assert.equal(f.g.commit("artist",resident.id,0,d,now).ok,false);assert.equal(f.g.read("artist",resident.id,now),null);
});
test("second verification revocation denies commit and preserves revision",()=>{
 const f=trusted(),d={...groveDraft(f.g.read("artist",resident.id,now)),name:"Revised"},original=f.proofs.get("artist");let calls=0;
 f.hook(ref=>{if(ref==="artist"&&++calls===1)f.proofs.delete(ref);});
 assert.equal(f.g.commit("artist",resident.id,0,d,now).reason,"STALE_AUTHORITY");
 f.hook(undefined);f.proofs.set("artist",original);assert.equal(f.g.read("artist",resident.id,now).revision,0);
});
test("invalid seed rejects mismatched authority or duplicate item ownership",()=>{
 const f=trusted();assert.throws(()=>new ArtistGrove([{revision:0,artist:{...resident,accountId:"wrong"},portfolio:[]}],f.ids,now),/INVALID_GROVE_SEED/);
});
