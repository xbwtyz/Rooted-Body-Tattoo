import {test} from "node:test";
import assert from "node:assert/strict";
import {initialArtist,editArtist,publicPreview,initialStudio,inviteSample,deactivateSample,demoManager,demoArtist} from "../apps/web/src/demo/model.ts";
test("artist edits are immutable and projection hides unpublished information",()=>{
  const original=initialArtist();const next=editArtist(original,{kind:"profile",name:"Demo revised",biography:"Synthetic",published:true});
  assert.equal(publicPreview(next).displayName,"Demo revised");assert.equal(original.artist.displayName,"Sample Artist A");assert.equal(publicPreview(next).startingPrice,null);
  const shown=editArtist(next,{kind:"pricing",visible:true});assert.equal(publicPreview(shown).startingPrice.minor,12500);
  assert.equal(publicPreview(editArtist(shown,{kind:"profile",name:"Demo revised",biography:"Synthetic",published:false})),null);
});
test("invalid profile and deposits reject without mutation",()=>{
  const s=initialArtist();
  assert.equal(editArtist(s,{kind:"profile",name:" ",biography:"",published:true}),s);
  assert.equal(editArtist(s,{kind:"deposit",setting:{kind:"percentage",basisPoints:10001}}),s);
  assert.equal(editArtist(s,{kind:"deposit",setting:{kind:"percentage",basisPoints:1750}}).artist.deposit.basisPoints,1750);
});
test("artist preview has scoped changes, including booking mode and availability",()=>{
  const s=initialArtist();let next=editArtist(s,{kind:"portfolio",published:true});assert.equal(next.portfolio.published,true);
  next=editArtist(next,{kind:"availability",available:false});assert.equal(next.block.kind,"unavailable");
  next=editArtist(next,{kind:"mode",mode:"approval"});assert.equal(next.artist.bookingMode,"approval");assert.equal(next.request,s.request);
});
test("management and unrelated artist cannot change an artist's demo state",()=>{
  const s=initialArtist();
  for(const principal of [demoManager,{...demoArtist,artistId:"other"},{...demoArtist,status:"deactivated"}]){
    assert.equal(editArtist(s,{kind:"availability",available:false},principal),s);
    assert.equal(editArtist(s,{kind:"profile",name:"Other",biography:"",published:true},principal),s);
    assert.equal(editArtist(s,{kind:"portfolio",published:true},principal),s);
  }
});
test("sample account invitation is idempotent and management scoped",()=>{
  const s=initialStudio();assert.equal(inviteSample(s,demoArtist),s);
  const next=inviteSample(s);assert.equal(next.length,3);assert.equal(next[2].status,"invited");assert.equal(inviteSample(next),next);assert.equal(s.length,2);
});
test("sample deactivation preserves other records and is management scoped",()=>{
  const s=initialStudio();assert.equal(deactivateSample(s,s[0].id,demoArtist),s);
  const next=deactivateSample(s,s[0].id);assert.equal(next[0].status,"deactivated");assert.equal(next[1],s[1]);assert.equal(s[0].status,"active");assert.equal(deactivateSample(next,s[0].id),next);
});
test("fresh previews reset independent state, no shared mutable records",()=>{
  const s=initialArtist();editArtist(s,{kind:"availability",available:false});assert.equal(initialArtist().block.kind,"available");
  assert.equal(initialStudio().length,2);
});
