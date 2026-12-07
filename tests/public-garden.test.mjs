import {test} from "node:test";
import assert from "node:assert/strict";
import {listProfiles,findProfile,projectProfiles,gallerySamples} from "../apps/web/src/content/public-artists.ts";
import {brandAssets} from "../apps/web/src/content/brand-assets.ts";
import {approvedAsset} from "../apps/web/src/content/asset-status.ts";
import {resident} from "./fixtures/studio.ts";
test("owner-approved profile contains only public metadata, no account or prices",()=>{
 const list=listProfiles();assert.equal(list.length,1);assert.equal(list[0].name,"Sara Berlin");assert.equal(list[0].role,"Owner & lead artist");assert.deepEqual(Object.keys(list[0]).sort(),["biography","name","portrait","role","slug"]);assert.equal(list[0].biography,"");
});
test("unknown profile does not resolve",()=>assert.equal(findProfile("unknown-artist"),null));
test("draft, deactivated, invited or invalid-slug profiles are not projected",()=>{
 const row={slug:"sample",role:"Synthetic",artist:resident,portrait:null};
 assert.equal(projectProfiles([row]).length,1);
 for(const artist of [{...resident,published:false},{...resident,status:"deactivated"},{...resident,status:"invited"}])assert.deepEqual(projectProfiles([{...row,artist}]),[]);
 assert.deepEqual(projectProfiles([{...row,slug:"../unsafe"}]),[]);
});
test("gallery samples are layout-only and have distinct ratios",()=>{
 assert.deepEqual(gallerySamples.map(x=>x.aspect),["portrait","landscape","square"]);assert.equal(new Set(gallerySamples.map(x=>x.id)).size,3);
});
test("approved image resolver emits only local manifest URLs or safe fallback",()=>{
 for(const key of Object.keys(brandAssets)){const actual=approvedAsset(key);assert.ok(actual===null||actual==="/brand/"+brandAssets[key].filename);}
});

import {choiceFromQuery} from "../apps/web/src/demo/booking-entry.ts";
test("WG-06 artist-specific preview links accept exactly one published artist and no booking state",()=>{
 const allowed=["sara-berlin"];
 assert.deepEqual(choiceFromQuery("?artist=sara-berlin&mode=instant&session=defined",allowed),{artistSlug:"sara-berlin",mode:null,session:null});
 for(const query of ["","?artist=unknown","?artist=sara-berlin&artist=unknown","?artist=sara-berlin&artist=sara-berlin","?artist=__proto__"])assert.deepEqual(choiceFromQuery(query,allowed),{artistSlug:null,mode:null,session:null});
});
