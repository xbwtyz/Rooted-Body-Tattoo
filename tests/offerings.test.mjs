import {test} from "node:test";
import assert from "node:assert/strict";
import {isBookingSlug,bookingPath,isOfferingDefinition,isBookingArtistRecord,isBookingCatalog,resolveBookingLink,prepareOffering,availabilityForOffering,publicSlotTimes,revalidateOfferingCandidate} from "../apps/web/src/domain/offerings.ts";
import {calculateAvailability} from "../apps/web/src/domain/calendar.ts";
import {decide} from "../apps/web/src/domain/authorization.ts";
import {fixed,custom,artistRecord,guestRecord,catalog,fixedRequest,customRequest} from "./fixtures/offerings.ts";
import {calendar,query,busy} from "./fixtures/calendar.ts";
import {resident,artistA,artistB,manager,anon} from "./fixtures/studio.ts";
const single=(changes={})=>[{...artistRecord,...changes}];
const withOffer=(offer)=>single({offerings:[offer]});
const prepared=(c=catalog,r=fixedRequest)=>{const x=prepareOffering(c,r);assert.equal(x.ok,true,JSON.stringify(x));return x.selection;};
const avail=(c=catalog,r=fixedRequest,b=[])=>{const x=availabilityForOffering(c,r,query.now,query.window,b);assert.equal(x.ok,true,JSON.stringify(x));return x;};
const failure=(reason)=>({ok:false,reason});
test("both offering shapes and resident/guest records validate",()=>{
 assert.ok(isOfferingDefinition(fixed));assert.ok(isOfferingDefinition(custom));assert.ok(isBookingArtistRecord(artistRecord));assert.ok(isBookingArtistRecord(guestRecord));assert.ok(isBookingCatalog(catalog));
});
test("offering discriminants and safe integer currency/duration validation",()=>{
 for(const o of [{...fixed,hourlyRate:custom.hourlyRate},{...custom,price:fixed.price},{...custom,durationMinutes:30},{...fixed,durationMinutes:0},{...fixed,price:{currency:"USD",minor:1.5}},{...custom,hourlyRate:{currency:"EUR",minor:2}},{...fixed,bookingMode:"bad"},{...fixed,name:" "},{...fixed,slug:"../a"}])assert.equal(isOfferingDefinition(o),false);
});
test("slug paths allow only canonical local segments",()=>{
 assert.equal(bookingPath("sample-artist","sample-offer"),"/book/sample-artist/sample-offer");
 for(const s of ["","A","a/b","..","a%2fb","a?x=1","a#b","//host","https://host","a--b","-a","a-","a".repeat(81),null]){assert.equal(isBookingSlug(s),false);assert.equal(bookingPath(s),null);assert.equal(bookingPath("artist",s),null);}
});
test("catalog rejects cross-artist schedule or offering ownership",()=>{
 assert.equal(isBookingArtistRecord({...artistRecord,calendar:guestRecord.calendar}),false);
 assert.equal(isBookingArtistRecord({...artistRecord,offerings:guestRecord.offerings}),false);
});
test("catalog rejects duplicate current/former slugs and offer IDs including inactive artists",()=>{
 for(const c of [[artistRecord,{...guestRecord,slug:artistRecord.slug}],[artistRecord,{...guestRecord,formerSlugs:[artistRecord.slug]}],[artistRecord,{...guestRecord,slug:artistRecord.formerSlugs[0],artist:{...guestRecord.artist,status:"deactivated"}}],[artistRecord,{...guestRecord,offerings:[{...guestRecord.offerings[0],id:fixed.id}]}],[artistRecord,artistRecord]])assert.equal(isBookingCatalog(c),false);
 assert.equal(isBookingArtistRecord({...artistRecord,formerSlugs:[artistRecord.slug]}),false);
 assert.equal(isBookingArtistRecord({...artistRecord,offerings:[fixed,{...custom,slug:fixed.slug}]}),false);
});
test("malformed or sparse records fail closed",()=>{
 assert.equal(isBookingCatalog(new Array(1)),false);
 assert.equal(isBookingArtistRecord({...artistRecord,offerings:new Array(1)}),false);
 assert.deepEqual(resolveBookingLink(null,artistRecord.slug),{kind:"invalid-catalog"});
});
test("personalized artist path provides both enabled models and canonical deep links",()=>{
 const result=resolveBookingLink(catalog,artistRecord.slug);assert.equal(result.kind,"artist");
 assert.deepEqual(result.page.offerings.map(x=>x.slug),[custom.slug,fixed.slug]);
 assert.deepEqual(result.page.offerings[0].duration,{kind:"custom",minimum:60,maximum:360,increment:30});
 assert.equal(result.page.offerings[1].path,bookingPath(artistRecord.slug,fixed.slug));
});
test("appointment deep link resolves only inside the chosen artist",()=>{
 const result=resolveBookingLink(catalog,artistRecord.slug,custom.slug);assert.equal(result.kind,"offering");assert.equal(result.offering.slug,custom.slug);
 assert.deepEqual(resolveBookingLink(catalog,guestRecord.slug,custom.slug),{kind:"not-found"});
 assert.deepEqual(resolveBookingLink(catalog,"unknown"),{kind:"not-found"});
});
test("former artist slug redirects locally to same active artist and offering",()=>{
 assert.deepEqual(resolveBookingLink(catalog,"former-artist-a"),{kind:"redirect",path:bookingPath(artistRecord.slug)});
 assert.deepEqual(resolveBookingLink(catalog,"former-artist-a",fixed.slug),{kind:"redirect",path:bookingPath(artistRecord.slug,fixed.slug)});
});
test("inactive or unpublished artists and their aliases disclose no data",()=>{
 for(const a of [{...resident,status:"invited"},{...resident,status:"deactivated"},{...resident,published:false}]){
  const c=single({artist:a});for(const slug of [artistRecord.slug,"former-artist-a"])assert.deepEqual(resolveBookingLink(c,slug,fixed.slug),{kind:"not-found"});
  assert.deepEqual(prepareOffering(c,fixedRequest),failure("OFFERING_UNAVAILABLE"));
 }
});
test("disabled published offering gets generic fallback; draft is indistinguishable from unknown",()=>{
 const disabled=withOffer({...fixed,enabled:false});
 assert.deepEqual(resolveBookingLink(disabled,artistRecord.slug,fixed.slug),{kind:"unavailable",artistPath:bookingPath(artistRecord.slug)});
 assert.deepEqual(resolveBookingLink(disabled,"former-artist-a",fixed.slug),{kind:"unavailable",artistPath:bookingPath(artistRecord.slug)});
 const draft=withOffer({...fixed,published:false});assert.deepEqual(resolveBookingLink(draft,artistRecord.slug,fixed.slug),{kind:"not-found"});
 assert.deepEqual(resolveBookingLink(disabled,artistRecord.slug).page.offerings,[]);
 for(const c of [disabled,draft])assert.deepEqual(prepareOffering(c,fixedRequest),failure("OFFERING_UNAVAILABLE"));
});
test("custom model disabled by absent artist duration configuration",()=>{
 const c=single({calendar:{...calendar,customDuration:null}});
 assert.deepEqual(resolveBookingLink(c,artistRecord.slug,custom.slug),{kind:"unavailable",artistPath:bookingPath(artistRecord.slug)});
 assert.deepEqual(prepareOffering(c,customRequest),failure("OFFERING_UNAVAILABLE"));
 assert.equal(prepareOffering(c,fixedRequest).ok,true);
});
test("public pricing hidden across both models and aliases; no internal fields leaked",()=>{
 const result=resolveBookingLink(catalog,artistRecord.slug);assert.equal(result.kind,"artist");
 assert.ok(result.page.offerings.every(o=>o.price===null));
 const value=JSON.stringify(result);
 for(const field of ["accountId","deposit","startingPrice","hourlyRate","revision","calendar","bufferBefore","18000","9000","offeringId","artistId"])assert.ok(!value.includes(field),field);
 assert.equal(prepared().price.amount.minor,18000);
});
test("visible public rates distinguish fixed total from hourly estimate and zero is valid",()=>{
 const r=resolveBookingLink(single({artist:{...resident,publicPricing:true}}),artistRecord.slug);
 assert.deepEqual(r.page.offerings.find(o=>o.slug===fixed.slug).price,{kind:"fixed",money:{currency:"USD",minor:18000}});
 assert.deepEqual(r.page.offerings.find(o=>o.slug===custom.slug).price,{kind:"hourly-estimate",money:{currency:"USD",minor:9000}});
 assert.deepEqual(prepared(withOffer({...fixed,price:{currency:"USD",minor:0}})).price,{kind:"fixed",amount:{currency:"USD",minor:0}});
});
test("booking mode defaults and explicit offering override, both paths when configured",()=>{
 assert.equal(prepared().mode,"instant");assert.equal(prepared(catalog,{...fixedRequest,mode:"approval"}).mode,"approval");
 assert.deepEqual(prepareOffering(catalog,{...customRequest,mode:"instant"}),failure("MODE_NOT_ALLOWED"));
 assert.equal(prepared(withOffer({...custom,bookingMode:"instant"}),{...customRequest,mode:"instant"}).mode,"instant");
 assert.deepEqual(prepareOffering(single({artist:{...resident,bookingMode:"approval"}}),fixedRequest),failure("MODE_NOT_ALLOWED"));
 assert.equal(prepared(single({artist:{...resident,bookingMode:"approval"},offerings:[{...fixed,bookingMode:"instant"}]})).mode,"instant");
});
test("fixed duration cannot be altered; custom choices follow calendar min max and increment",()=>{
 assert.deepEqual(prepareOffering(catalog,{...fixedRequest,durationMinutes:90}),failure("DURATION_NOT_ALLOWED"));
 for(const minutes of [30,75,390])assert.deepEqual(prepareOffering(catalog,{...customRequest,durationMinutes:minutes}),failure("DURATION_NOT_ALLOWED"));
 for(const minutes of [60,90,360])assert.equal(prepared(catalog,{...customRequest,durationMinutes:minutes}).duration.minutes,minutes);
});
test("foreign offering IDs and malformed selection fail",()=>{
 assert.deepEqual(prepareOffering(catalog,{...fixedRequest,artistId:guestRecord.artist.id}),failure("OFFERING_UNAVAILABLE"));
 for(const request of [null,{...fixedRequest,mode:"both"},{...fixedRequest,durationMinutes:-1}])assert.deepEqual(prepareOffering(catalog,request),failure("INVALID_SELECTION"));
});
test("hourly estimate uses exact minor units, distinct from fixed price",()=>{
 assert.deepEqual(prepared(catalog,customRequest).price,{kind:"estimated",amount:{currency:"USD",minor:13500}});
 assert.deepEqual(prepared(withOffer({...custom,hourlyRate:{currency:"USD",minor:0}}),customRequest).price,{kind:"estimated",amount:{currency:"USD",minor:0}});
});
test("fractional minor units remain explicit pending rounding, never silently charged",()=>{
 const c=withOffer({...custom,hourlyRate:{currency:"USD",minor:1}});
 const result=avail(c,customRequest);
 assert.deepEqual(result.selection.price,{kind:"rounding-pending",numeratorMinorMinutes:"90",denominator:60});
 assert.ok(result.slots.length>0);
 assert.deepEqual(revalidateOfferingCandidate(c,customRequest,query.now,query.window,[],result.selection,result.slots[0]),failure("PRICE_ROUNDING_PENDING"));
});
test("out-of-range price estimates fail closed with exact overflow checking",()=>{
 assert.deepEqual(prepareOffering(withOffer({...custom,hourlyRate:{currency:"USD",minor:Number.MAX_SAFE_INTEGER}}),customRequest),failure("PRICE_OUT_OF_RANGE"));
 assert.equal(prepared(withOffer({...custom,hourlyRate:{currency:"USD",minor:Number.MAX_SAFE_INTEGER}}),{...customRequest,durationMinutes:60}).price.amount.minor,Number.MAX_SAFE_INTEGER);
});
test("fixed offering calendar adapter matches qualified engine and preserves buffers",()=>{
 const r=avail();const expected=calculateAvailability(calendar,{...query,duration:{kind:"defined",minutes:120}},[]);
 assert.deepEqual(r.slots,expected.slots);assert.deepEqual(r.issues,expected.issues);
 assert.equal(r.slots.length,11);assert.equal(r.slots[0].occupied.start,"2030-01-07T18:15:00.000Z");
});
test("custom offering availability applies actual selected duration and conflicts",()=>{
 const r=avail(catalog,customRequest,[busy]);const expected=calculateAvailability(calendar,{...query,duration:{kind:"custom",minutes:90}},[busy]);
 assert.deepEqual(r.slots,expected.slots);assert.ok(r.slots.length>0);
 assert.equal(Date.parse(r.slots[0].session.end)-Date.parse(r.slots[0].session.start),90*60000);
});
test("public slot projection excludes occupied buffers, revisions and internal quote",()=>{
 const r=avail();assert.deepEqual(publicSlotTimes(r),r.slots.map(s=>s.session));
 assert.ok(publicSlotTimes(r).every(x=>Object.keys(x).sort().join(",")==="end,start"));
 assert.deepEqual(publicSlotTimes(failure("INVALID_SELECTION")),[]);
});
test("availability cannot bypass disabled offering, incompatible mode or invalid query",()=>{
 assert.deepEqual(availabilityForOffering(withOffer({...fixed,enabled:false}),fixedRequest,query.now,query.window,[]),failure("OFFERING_UNAVAILABLE"));
 assert.deepEqual(availabilityForOffering(catalog,{...customRequest,mode:"instant"},query.now,query.window,[]),failure("MODE_NOT_ALLOWED"));
 assert.deepEqual(availabilityForOffering(catalog,fixedRequest,"bad",query.window,[]),failure("INVALID_QUERY"));
});
test("revalidation detects catalog revisions, price changes, mode changes and newly occupied time",()=>{
 const r=avail(),slot=r.slots[0];
 const check=(c,b=[],previous=r.selection)=>revalidateOfferingCandidate(c,fixedRequest,query.now,query.window,b,previous,slot);
 assert.deepEqual(check(catalog),{ok:true,selection:r.selection,candidate:slot});
 for(const c of [single({revision:"artist-rev-two"}),withOffer({...fixed,revision:"offer-two"}),withOffer({...fixed,price:{currency:"USD",minor:18100}}),single({calendar:{...calendar,revision:"calendar-two"}})])assert.deepEqual(check(c),failure("STALE_OFFERING"));
 assert.deepEqual(check(withOffer({...fixed,bookingMode:"approval"})),failure("MODE_NOT_ALLOWED"));
 assert.deepEqual(check(catalog,[busy]),failure("STALE_CANDIDATE"));
 assert.deepEqual(check(catalog,[],{...r.selection,price:{kind:"fixed",amount:{currency:"USD",minor:1}}}),failure("STALE_OFFERING"));
});
test("offering edit and link edit intents require active owning artist, guest parity",()=>{
 const target={kind:"offering",artist:resident,offering:fixed};const link={kind:"booking-artist",record:artistRecord};
 for(const [action,t] of [["offering.edit",target],["artist.booking-link.edit",link]]){
  assert.equal(decide(artistA,action,t),"allow-intent");
  for(const p of [manager,anon,artistB,{...artistA,status:"deactivated"}])assert.equal(decide(p,action,t),"deny");
 }
 assert.equal(decide(artistA,"offering.edit",{...target,offering:guestRecord.offerings[0]}),"deny");
 assert.equal(decide(artistB,"offering.edit",{kind:"offering",artist:guestRecord.artist,offering:guestRecord.offerings[0]}),"allow-intent");
 assert.equal(decide(artistB,"artist.booking-link.edit",{kind:"booking-artist",record:guestRecord}),"allow-intent");
});
