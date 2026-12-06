import {test} from "node:test";
import assert from "node:assert/strict";
import {decide} from "../apps/web/src/domain/authorization.ts";
import {initialArtist,editArtist,publicArtworkPreview,demoManager,demoArtist} from "../apps/web/src/demo/model.ts";
test("malformed status cannot invoke coercion or throw in permission evaluation",()=>{
  for(const status of [{toString:null},Object.create(null),["active"],null,42]){
    assert.equal(decide({...demoManager,status},"studio.dashboard.read",{kind:"studio"}),"deny");
    assert.equal(decide({...demoManager,status},"artist.public.read",{kind:"artist",artist:initialArtist().artist}),"deny");
  }
});
test("published portfolio is hidden by unpublished profile and restored without changing item intent",()=>{
  const state=editArtist(initialArtist(),{kind:"portfolio",published:true});
  assert.ok(publicArtworkPreview(state));
  const hidden=editArtist(state,{kind:"profile",name:state.artist.displayName,biography:state.artist.biography,published:false});
  assert.equal(hidden.portfolio.published,true);assert.equal(publicArtworkPreview(hidden),null);
  const restored=editArtist(hidden,{kind:"profile",name:state.artist.displayName,biography:state.artist.biography,published:true});
  assert.deepEqual(publicArtworkPreview(restored),publicArtworkPreview(state));
});
test("malformed demo actions do not throw or coerce values",()=>{
  const state=initialArtist();
  for(const edit of [null,undefined,42,{kind:"profile",name:null,biography:"",published:true},{kind:"availability",available:"false"}]) assert.equal(editArtist(state,edit),state);
});
test("imported busy blocks cannot be changed by either demo role",()=>{
  const state=initialArtist();const busy={...state,block:{...state.block,kind:"external-busy"}};
  for(const actor of [demoArtist,demoManager])assert.equal(editArtist(busy,{kind:"availability",available:true},actor),busy);
});
