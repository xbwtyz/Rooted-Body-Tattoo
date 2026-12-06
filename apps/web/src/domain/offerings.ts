// Pure internal offering catalog, public link resolution and calendar adapter.
// No HTTP routes, mutations, payments, real rates or authenticated storage.
import {isId,isArtist,isMoney,isInstant,isTimeRange,publicArtist} from "./contracts.ts";
import type {Artist,BookingMode,Money,TimeRange} from "./contracts.ts";
import {isWholeMinute} from "./calendar-time.ts";
import {isCalendarConfig,calculateAvailability,revalidateCandidate} from "./calendar.ts";
import type {CalendarConfig,CalendarError,CalendarIssue,Candidate} from "./calendar.ts";

type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
function dense(v:unknown):v is unknown[]{return Array.isArray(v)&&Array.from(v).every((_,i)=>Object.prototype.hasOwnProperty.call(v,i));}
const mode=(v:unknown):v is BookingMode=>v==="instant"||v==="approval"||v==="both";
export type BookingPathMode="instant"|"approval";
export function isBookingSlug(v:unknown):v is string{return typeof v==="string"&&v.length<=80&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v);}
type BaseOffering=Readonly<{id:string;artistId:string;revision:string;slug:string;name:string;description:string;published:boolean;enabled:boolean;bookingMode:BookingMode|null}>;
export type OfferingDefinition=
 | (BaseOffering&Readonly<{kind:"defined";durationMinutes:number;price:Money}>)
 | (BaseOffering&Readonly<{kind:"custom";hourlyRate:Money}>);
export type BookingArtistRecord=Readonly<{artist:Artist;revision:string;slug:string;formerSlugs:readonly string[];calendar:CalendarConfig;offerings:readonly OfferingDefinition[]}>;
export type BookingCatalog=readonly BookingArtistRecord[];
export function isOfferingDefinition(v:unknown):v is OfferingDefinition{
 if(!obj(v)||!isId(v.id)||!isId(v.artistId)||!isId(v.revision)||!isBookingSlug(v.slug)||
 typeof v.name!=="string"||!v.name.trim()||typeof v.description!=="string"||
 typeof v.published!=="boolean"||typeof v.enabled!=="boolean"||!(v.bookingMode===null||mode(v.bookingMode)))return false;
 if(v.kind==="defined")return isWholeMinute(v.durationMinutes,1)&&isMoney(v.price)&&!("hourlyRate" in v);
 return v.kind==="custom"&&isMoney(v.hourlyRate)&&!("durationMinutes" in v)&&!("price" in v);
}
export function isBookingArtistRecord(v:unknown):v is BookingArtistRecord{
 if(!obj(v)||!isArtist(v.artist)||!isId(v.revision)||!isBookingSlug(v.slug)||!dense(v.formerSlugs)||!v.formerSlugs.every(isBookingSlug)||
 !isCalendarConfig(v.calendar)||v.calendar.artistId!==v.artist.id||!dense(v.offerings)||!v.offerings.every(isOfferingDefinition))return false;
 const artistId=v.artist.id;
 if(v.offerings.some(o=>o.artistId!==artistId))return false;
 if(new Set([v.slug,...v.formerSlugs]).size!==v.formerSlugs.length+1)return false;
 return new Set(v.offerings.map(o=>o.slug)).size===v.offerings.length&&new Set(v.offerings.map(o=>o.id)).size===v.offerings.length;
}
export function isBookingCatalog(v:unknown):v is BookingCatalog{
 if(!dense(v)||!v.every(isBookingArtistRecord))return false;
 const artists=new Set<string>(),slugs=new Set<string>(),offers=new Set<string>();
 for(const r of v){
  if(artists.has(r.artist.id))return false;artists.add(r.artist.id);
  for(const slug of [r.slug,...r.formerSlugs]){if(slugs.has(slug))return false;slugs.add(slug);}
  for(const o of r.offerings){if(offers.has(o.id))return false;offers.add(o.id);}
 }
 return true;
}
export function bookingPath(artistSlug:unknown,offeringSlug?:unknown):string|null{
 if(!isBookingSlug(artistSlug)||(offeringSlug!==undefined&&!isBookingSlug(offeringSlug)))return null;
 return "/book/"+artistSlug+(offeringSlug===undefined?"":"/"+offeringSlug);
}
export function effectiveBookingMode(artist:Artist,offering:OfferingDefinition):BookingMode{return offering.bookingMode??artist.bookingMode;}
function permits(m:BookingMode,requested:BookingPathMode):boolean{return m==="both"||m===requested;}
function availableOffering(record:BookingArtistRecord,o:OfferingDefinition):boolean{
 return o.published&&o.enabled&&(o.kind==="defined"||record.calendar.customDuration!==null);
}
function money(m:Money):Money{return {currency:"USD",minor:m.minor};}
export type PublicOffering=Readonly<{slug:string;name:string;description:string;path:string;bookingMode:BookingMode;
 duration:Readonly<{kind:"defined";minutes:number}|{kind:"custom";minimum:number;maximum:number;increment:number}>;
 price:Readonly<{kind:"fixed"|"hourly-estimate";money:Money}>|null}>;
export type PublicBookingPage=Readonly<{artistSlug:string;artistName:string;path:string;offerings:readonly PublicOffering[]}>;
function projectOffering(r:BookingArtistRecord,o:OfferingDefinition):PublicOffering{
 const d=r.calendar.customDuration;
 const duration:PublicOffering["duration"]=o.kind==="defined"?{kind:"defined",minutes:o.durationMinutes}:{kind:"custom",minimum:d!.minimum,maximum:d!.maximum,increment:d!.increment};
 const price:PublicOffering["price"]=r.artist.publicPricing?(o.kind==="defined"?{kind:"fixed",money:money(o.price)}:{kind:"hourly-estimate",money:money(o.hourlyRate)}):null;
 return {slug:o.slug,name:o.name,description:o.description,path:bookingPath(r.slug,o.slug)!,bookingMode:effectiveBookingMode(r.artist,o),duration,price};
}
function page(r:BookingArtistRecord):PublicBookingPage{
 return {artistSlug:r.slug,artistName:r.artist.displayName,path:bookingPath(r.slug)!,offerings:r.offerings.filter(o=>availableOffering(r,o)).map(o=>projectOffering(r,o)).sort((a,b)=>a.slug.localeCompare(b.slug))};
}
export type BookingLinkResult=
 | Readonly<{kind:"artist";page:PublicBookingPage}>
 | Readonly<{kind:"offering";page:PublicBookingPage;offering:PublicOffering}>
 | Readonly<{kind:"redirect";path:string}>
 | Readonly<{kind:"unavailable";artistPath:string}>
 | Readonly<{kind:"not-found"|"invalid-catalog"}>;
// Only validated local segments, not an arbitrary URL or redirect target. A hidden
// offering behaves like an unknown offering; an explicitly disabled published one
// gets a generic notice. Former artist aliases remain bound to the same artist.
export function resolveBookingLink(catalog:unknown,artistSlug:unknown,offeringSlug?:unknown):BookingLinkResult{
 if(!bookingPath(artistSlug,offeringSlug))return {kind:"not-found"};
 if(!isBookingCatalog(catalog))return {kind:"invalid-catalog"};
 const r=catalog.find(a=>a.slug===artistSlug||a.formerSlugs.some(s=>s===artistSlug));
 if(!r||!publicArtist(r.artist))return {kind:"not-found"};
 if(offeringSlug!==undefined){
  const o=r.offerings.find(o=>o.slug===offeringSlug);
  if(!o||!o.published)return {kind:"not-found"};
  if(!availableOffering(r,o))return {kind:"unavailable",artistPath:bookingPath(r.slug)!};
  if(artistSlug!==r.slug)return {kind:"redirect",path:bookingPath(r.slug,o.slug)!};
  return {kind:"offering",page:page(r),offering:projectOffering(r,o)};
 }
 if(artistSlug!==r.slug)return {kind:"redirect",path:bookingPath(r.slug)!};
 return {kind:"artist",page:page(r)};
}
export type OfferingSelectionRequest=Readonly<{artistId:string;offeringId:string;mode:BookingPathMode;durationMinutes:number}>;
export type PriceEstimate=Readonly<{kind:"fixed"|"estimated";amount:Money}>|Readonly<{kind:"rounding-pending";numeratorMinorMinutes:string;denominator:60}>;
export type PreparedOffering=Readonly<{artistId:string;artistRevision:string;offeringId:string;offeringRevision:string;calendarRevision:string;mode:BookingPathMode;duration:Readonly<{kind:"defined"|"custom";minutes:number}>;price:PriceEstimate}>;
export type OfferingError="INVALID_CATALOG"|"INVALID_SELECTION"|"OFFERING_UNAVAILABLE"|"MODE_NOT_ALLOWED"|"DURATION_NOT_ALLOWED"|"PRICE_OUT_OF_RANGE";
export type OfferingPreparation=Readonly<{ok:true;selection:PreparedOffering}>|Readonly<{ok:false;reason:OfferingError}>;
function selectionValid(v:unknown):v is OfferingSelectionRequest{
 return obj(v)&&isId(v.artistId)&&isId(v.offeringId)&&(v.mode==="instant"||v.mode==="approval")&&isWholeMinute(v.durationMinutes,1);
}
function durationAllowed(r:BookingArtistRecord,o:OfferingDefinition,minutes:number):boolean{
 if(o.kind==="defined")return minutes===o.durationMinutes;
 const d=r.calendar.customDuration;return d!==null&&minutes>=d.minimum&&minutes<=d.maximum&&(minutes-d.minimum)%d.increment===0;
}
// Exact integer minor units only. No invented cent-rounding or deposit policy.
// A fraction of a cent is represented explicitly, not silently rounded or free.
function estimatePrice(o:OfferingDefinition,minutes:number):PriceEstimate|null{
 if(o.kind==="defined")return {kind:"fixed",amount:money(o.price)};
 const numerator=BigInt(o.hourlyRate.minor)*BigInt(minutes);
 const denominator=BigInt(60);
 if(numerator>BigInt(Number.MAX_SAFE_INTEGER)*denominator)return null;
 if(numerator%denominator!==BigInt(0))return {kind:"rounding-pending",numeratorMinorMinutes:numerator.toString(),denominator:60};
 return {kind:"estimated",amount:{currency:"USD",minor:Number(numerator/denominator)}};
}
// Internal server-side result: contains price even if public pricing is hidden.
// It is neither an accepted quote nor a booking/payment authorization.
export function prepareOffering(catalog:unknown,request:unknown):OfferingPreparation{
 if(!isBookingCatalog(catalog))return {ok:false,reason:"INVALID_CATALOG"};
 if(!selectionValid(request))return {ok:false,reason:"INVALID_SELECTION"};
 const r=catalog.find(a=>a.artist.id===request.artistId);
 const o=r?.offerings.find(o=>o.id===request.offeringId);
 if(!r||!o||!publicArtist(r.artist)||!availableOffering(r,o))return {ok:false,reason:"OFFERING_UNAVAILABLE"};
 if(!permits(effectiveBookingMode(r.artist,o),request.mode))return {ok:false,reason:"MODE_NOT_ALLOWED"};
 if(!durationAllowed(r,o,request.durationMinutes))return {ok:false,reason:"DURATION_NOT_ALLOWED"};
 const price=estimatePrice(o,request.durationMinutes);if(!price)return {ok:false,reason:"PRICE_OUT_OF_RANGE"};
 return {ok:true,selection:{artistId:r.artist.id,artistRevision:r.revision,offeringId:o.id,offeringRevision:o.revision,calendarRevision:r.calendar.revision,mode:request.mode,duration:{kind:o.kind,minutes:request.durationMinutes},price}};
}
export type OfferingAvailability=Readonly<{ok:true;selection:PreparedOffering;slots:readonly Candidate[];issues:readonly CalendarIssue[]}>|Readonly<{ok:false;reason:OfferingError|CalendarError}>;
export function availabilityForOffering(catalog:unknown,request:unknown,now:unknown,window:unknown,occupancy:unknown):OfferingAvailability{
 const prepared=prepareOffering(catalog,request);if(!prepared.ok)return prepared;
 if(!isInstant(now)||!isTimeRange(window))return {ok:false,reason:"INVALID_QUERY"};
 const s=prepared.selection;
 // prepareOffering validated the catalog. No caller-supplied schedule or duration
 // bypasses offering ownership, publication, routing or custom duration rules.
 const r=(catalog as BookingCatalog).find(a=>a.artist.id===s.artistId)!;
 const result=calculateAvailability(r.calendar,{artistId:s.artistId,now,window,duration:s.duration},occupancy);
 return result.ok?{ok:true,selection:s,slots:result.slots,issues:result.issues}:result;
}
export function publicSlotTimes(result:OfferingAvailability):readonly TimeRange[]{
 return result.ok?result.slots.map(s=>({start:s.session.start,end:s.session.end})):[];
}
function priceEqual(a:PriceEstimate,b:unknown):boolean{
 if(!obj(b)||a.kind!==b.kind)return false;
 if(a.kind==="rounding-pending")return a.numeratorMinorMinutes===b.numeratorMinorMinutes&&a.denominator===b.denominator;
 return isMoney(b.amount)&&a.amount.minor===b.amount.minor;
}
export function sameSelection(a:PreparedOffering,b:unknown):boolean{
 return obj(b)&&a.artistId===b.artistId&&a.artistRevision===b.artistRevision&&a.offeringId===b.offeringId&&a.offeringRevision===b.offeringRevision&&
 a.calendarRevision===b.calendarRevision&&a.mode===b.mode&&obj(b.duration)&&a.duration.kind===b.duration.kind&&a.duration.minutes===b.duration.minutes&&priceEqual(a.price,b.price);
}
export type OfferingRevalidation=Readonly<{ok:true;selection:PreparedOffering;candidate:Candidate}>|Readonly<{ok:false;reason:OfferingError|CalendarError|"STALE_OFFERING"|"STALE_CANDIDATE"|"PRICE_ROUNDING_PENDING"}>;
// Re-evaluate against current authoritative catalog and occupancy. An availability
// result with pending rounding can be browsed but cannot pass transactional preparation.
// Even success here is advisory; future atomic reservation and quote acceptance required.
export function revalidateOfferingCandidate(catalog:unknown,request:unknown,now:unknown,window:unknown,occupancy:unknown,previous:unknown,candidate:unknown):OfferingRevalidation{
 const prepared=prepareOffering(catalog,request);if(!prepared.ok)return prepared;
 const s=prepared.selection;
 if(!sameSelection(s,previous))return {ok:false,reason:"STALE_OFFERING"};
 if(s.price.kind==="rounding-pending")return {ok:false,reason:"PRICE_ROUNDING_PENDING"};
 if(!isInstant(now)||!isTimeRange(window))return {ok:false,reason:"INVALID_QUERY"};
 const r=(catalog as BookingCatalog).find(a=>a.artist.id===s.artistId)!;
 const result=revalidateCandidate(r.calendar,{artistId:s.artistId,now,window,duration:s.duration},occupancy,candidate);
 return result.ok?{ok:true,selection:s,candidate:result.candidate}:result;
}
