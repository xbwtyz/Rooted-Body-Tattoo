import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../apps/web/src/domain/contracts.ts";
import { resident, guest, portfolio, block, customer, request, confirmed, range, offering } from "./fixtures/studio.ts";

test("synthetic records satisfy contract and guest/resident shape parity", () => {
  for (const artist of [resident, guest]) assert.ok(c.isArtist(artist));
  assert.ok(c.isPortfolioItem(portfolio)); assert.ok(c.isAvailabilityBlock(block));
  assert.ok(c.isCustomer(customer)); assert.ok(c.isCustomer({...customer, accountId:null}));
  assert.ok(c.isBooking(request)); assert.ok(c.isBooking(confirmed)); assert.ok(c.isOffering(offering));
});
test("IDs reject empty, whitespace, paths and nonstrings", () => {
  for (const v of ["", " a", "a/b", "../a", 7, null]) assert.equal(c.isId(v), false);
});
test("canonical UTC instants reject normalized invalid dates and noncanonical offsets", () => {
  for (const v of ["2030-02-30T12:00:00.000Z", "2030-01-01T12:00:00+00:00", "bad", null]) assert.equal(c.isInstant(v), false);
  assert.ok(c.isInstant(range.start));
});
test("ranges require strictly positive duration", () => {
  assert.ok(c.isTimeRange(range));
  assert.equal(c.isTimeRange({start:range.end,end:range.start}),false);
  assert.equal(c.isTimeRange({start:range.start,end:range.start}),false);
});
test("USD money uses safe nonnegative integer minor units", () => {
  for (const minor of [-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER+1, "100"]) assert.equal(c.isMoney({currency:"USD",minor}),false);
  assert.equal(c.isMoney({currency:"EUR",minor:100}),false);
  assert.ok(c.isMoney({currency:"USD",minor:0}));
});
test("deposit is exactly one of fixed amount or percentage; zero is representable, policy deferred", () => {
  assert.ok(c.isDepositSetting({kind:"amount",amount:{currency:"USD",minor:100}}));
  for (const b of [0, 10000, 1500]) assert.ok(c.isDepositSetting({kind:"percentage",basisPoints:b}));
  for (const b of [-1,10001,1.5]) assert.equal(c.isDepositSetting({kind:"percentage",basisPoints:b}),false);
  assert.equal(c.isDepositSetting({kind:"percentage",basisPoints:100,amount:{currency:"USD",minor:1}}),false);
});
test("defined and estimated offerings are distinct; unknown estimate remains unresolved", () => {
  assert.ok(c.isOffering({...offering,kind:"estimated",price:undefined,estimate:null})===false);
  assert.ok(c.isOffering({kind:"estimated",id:"offer",artistId:resident.id,durationMinutes:30,estimate:null}));
  assert.equal(c.isOffering({...offering,durationMinutes:0}),false);
});
test("booking state shape rejects instant request review and missing confirmed slot", () => {
  assert.equal(c.isBooking({...request,mode:"instant"}),false);
  assert.equal(c.isBooking({...confirmed,slot:null}),false);
  assert.equal(c.isBooking({...confirmed,status:"paid-by-client-claim"}),false);
});
test("checkout hold is 30 minutes, independent of appointment duration", () => {
  assert.ok(c.isCheckoutHold({bookingId:confirmed.id,range:{start:"2030-01-01T12:00:00.000Z",end:"2030-01-01T12:30:00.000Z"}}));
  assert.equal(c.isCheckoutHold({bookingId:confirmed.id,range}),false);
});
test("public artist projection excludes account, deposit, status and hidden price", () => {
  const v=c.publicArtist({...resident,privateEmail:"secret@example.invalid"});
  assert.deepEqual(Object.keys(v).sort(),["biography","displayName","id","startingPrice"]);
  assert.equal(v.startingPrice,null);
  const visible=c.publicArtist({...resident,publicPricing:true,startingPrice:{...resident.startingPrice,privateField:"not public"}});
  assert.deepEqual(visible.startingPrice,resident.startingPrice);
  for (const a of [{...resident,published:false},{...resident,status:"deactivated"},{...resident,status:"invited"},null]) assert.equal(c.publicArtist(a),null);
});
test("public portfolio requires publication and matching active published artist", () => {
  assert.deepEqual(c.publicPortfolio({...portfolio,privateField:"not public"},resident),portfolio.id && {id:portfolio.id,artistId:portfolio.artistId,assetId:portfolio.assetId,alt:portfolio.alt});
  for (const [item,artist] of [[portfolio,guest],[{...portfolio,published:false},resident],[portfolio,{...resident,status:"deactivated"}]]) assert.equal(c.publicPortfolio(item,artist),null);
});
test("reference assets are separate and bound to booking storage namespace", () => {
  assert.ok(c.isReferenceAsset({id:"image",bookingId:"booking-a",storageKey:"references/booking-a/image"}));
  for (const key of ["public/image","references/booking-b/image","references/booking-a/../image"]) assert.equal(c.isReferenceAsset({id:"image",bookingId:"booking-a",storageKey:key}),false);
});
