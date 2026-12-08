// LC-04–06: local synthetic scheduling/catalog editor, sharing the Grove's verified
// identity boundary. Never use client fixture sessions or this store for live writes.
import {isId,isInstant,isTimeRange} from "./contracts.ts";
import type {TimeRange,Artist,BookingMode} from "./contracts.ts";
import {isCalendarConfig,isOccupiedInterval,calculateAvailability} from "./calendar.ts";
import type {CalendarConfig,OccupiedInterval} from "./calendar.ts";
import {isBookingCatalog,isOfferingDefinition,resolveBookingLink,availabilityForOffering} from "./offerings.ts";
import type {BookingArtistRecord,OfferingDefinition,BookingCatalog} from "./offerings.ts";
import type {ArtistGrove,GroveRecord} from "./artist-grove.ts";
import {denseArray} from "./intake.ts";
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const copy=<T>(v:T):T=>structuredClone(v);
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const exact=(v:Obj,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
type Appointment=Readonly<{id:string;artistId:string;session:TimeRange;occupied:TimeRange}>;
const appointment=(v:unknown):v is Appointment=>obj(v)&&isId(v.id)&&isId(v.artistId)&&isTimeRange(v.session)&&isTimeRange(v.occupied)&&v.occupied.start<=v.session.start&&v.occupied.end>=v.session.end;
type Busy=Readonly<{id:string;range:TimeRange}>;
const busy=(v:unknown):v is Busy=>obj(v)&&exact(v,["id","range"])&&isId(v.id)&&isTimeRange(v.range);
type CalendarEdit=Omit<CalendarConfig,"artistId"|"revision">;
type OfferEdit=Readonly<{id:string;name:string;description:string;published:boolean;enabled:boolean;bookingMode:BookingMode|null;durationMinutes:number|null;priceMinor:number}>;
const offerEdit=(v:unknown):v is OfferEdit=>obj(v)&&exact(v,["id","name","description","published","enabled","bookingMode","durationMinutes","priceMinor"])&&isId(v.id)&&typeof v.name==="string"&&v.name.trim().length>0&&v.name.length<=100&&typeof v.description==="string"&&v.description.length<=1000&&typeof v.published==="boolean"&&typeof v.enabled==="boolean"&&(v.bookingMode===null||v.bookingMode==="both"||v.bookingMode==="instant"||v.bookingMode==="approval")&&(v.durationMinutes===null||typeof v.durationMinutes==="number")&&typeof v.priceMinor==="number"&&Number.isSafeInteger(v.priceMinor)&&v.priceMinor>=0;
export type TimeEdit=Readonly<{slug:string;calendar:CalendarEdit;offerings:readonly OfferEdit[];busy:readonly Busy[]}>;
export type TimeRecord=Readonly<{revision:number;profileRevision:number;catalog:BookingArtistRecord;busy:readonly Busy[];appointments:readonly Appointment[];conflicts:readonly string[]}>;
export type BookingTimeRecord=Omit<TimeRecord,"conflicts">;
type Stored=Readonly<{revision:number;catalog:BookingArtistRecord;busy:readonly Busy[]}>;
type Result=Readonly<{ok:true;record:TimeRecord}>|Readonly<{ok:false;reason:"DENIED"|"STALE_REVISION"|"INVALID_EDIT"|"STALE_AUTHORITY"}>;
const fail=(reason:Extract<Result,{ok:false}>["reason"]):Result=>({ok:false,reason});
const overlap=(a:TimeRange,b:TimeRange)=>a.start<b.end&&b.start<a.end;
export function timeDraft(r:TimeRecord):TimeEdit{
 const {artistId,revision,...calendar}=r.catalog.calendar;
 return copy({slug:r.catalog.slug,calendar,offerings:r.catalog.offerings.map(o=>({id:o.id,name:o.name,description:o.description,published:o.published,enabled:o.enabled,bookingMode:o.bookingMode,durationMinutes:o.kind==="defined"?o.durationMinutes:null,priceMinor:o.kind==="defined"?o.price.minor:o.hourlyRate.minor})),busy:r.busy});
}
function calendarEdit(v:unknown):v is CalendarEdit{
 if(!obj(v)||!exact(v,["timeZone","weekly","exceptions","customDuration","startIncrement","bufferBefore","bufferAfter","minimumNotice","bookingHorizon"]))return false;
 return isCalendarConfig({...v,artistId:"validation",revision:"validation"});
}
function editValid(v:unknown):v is TimeEdit{
 return obj(v)&&exact(v,["slug","calendar","offerings","busy"])&&typeof v.slug==="string"&&calendarEdit(v.calendar)&&denseArray(v.offerings)&&v.offerings.every(offerEdit)&&new Set(v.offerings.map(o=>o.id)).size===v.offerings.length&&denseArray(v.busy)&&v.busy.every(busy)&&new Set(v.busy.map(b=>b.id)).size===v.busy.length;
}
function occupancy(r:TimeRecord):OccupiedInterval[]{
 const artistId=r.catalog.artist.id;
 return [...r.appointments.map(a=>({artistId,kind:"confirmed" as const,range:a.occupied})),...r.busy.map(b=>({artistId,kind:"external-busy" as const,range:b.range}))];
}
// Existing appointment occupies its accepted buffered range. Do not recompute it
// from new settings. Check coverage using existing calendar engine, with notice,
// start grid and current buffers neutralized for historical coverage only.
function conflicts(calendar:CalendarConfig,appointments:readonly Appointment[],busy:readonly Busy[]):string[]{
 return appointments.filter(a=>{
  if(busy.some(b=>overlap(b.range,a.occupied)))return true;
  const start=Date.parse(a.occupied.start),end=Date.parse(a.occupied.end),duration=(end-start)/60000;
  if(!Number.isSafeInteger(duration)||duration<1)return true;
  const result=calculateAvailability({...calendar,startIncrement:1,bufferBefore:0,bufferAfter:0,minimumNotice:0,bookingHorizon:0},
   {artistId:a.artistId,now:a.occupied.start,window:{start:a.occupied.start,end:new Date(start+1).toISOString()},duration:{kind:"defined",minutes:duration}},[]);
  return !result.ok||!result.slots.some(s=>same(s.session,a.occupied));
 }).map(a=>a.id);
}
export class TimeGarden {
 private rows:Map<string,Stored>;
 private readonly appointments:readonly Appointment[];
 private liveAppointments:((now:string)=>readonly Appointment[])|null=null;
 // Internal preview composition only, never a visitor mutation port.
 bindLiveAppointments(source:(now:string)=>readonly Appointment[]){if(this.liveAppointments)throw Error("TIME_SOURCE_ALREADY_BOUND");this.liveAppointments=source;}
 private readonly grove:ArtistGrove;
 private clock:string;
 private generation=0;
 constructor(catalog:unknown,appointments:unknown,grove:ArtistGrove,now:string){
  if(!isInstant(now)||!isBookingCatalog(catalog)||!denseArray(appointments)||!appointments.every(appointment)||new Set(appointments.map(a=>a.id)).size!==appointments.length||!appointments.every(a=>catalog.some(r=>r.artist.id===a.artistId)))throw Error("INVALID_TIME_GARDEN_SEED");
  this.rows=new Map(catalog.map(r=>[r.artist.id,{revision:0,catalog:copy(r),busy:[]}]));
  this.appointments=copy(appointments);this.grove=grove;this.clock=now;
 }
 private resolve(reference:unknown,id:unknown,now:string){
  if(!isId(id)||!isInstant(now)||now<this.clock)return null;
  const version=this.generation,row=this.rows.get(id),profile=this.grove.read(reference,id,now);
  if(!row||!profile||profile.artist.accountId!==row.catalog.artist.accountId||profile.artist.engagement!==row.catalog.artist.engagement||version!==this.generation||now<this.clock)return null;
  return {row,profile};
 }
 private catalogFor(row:Stored,profile:GroveRecord):BookingArtistRecord{
  return {...row.catalog,artist:profile.artist,revision:"time-"+row.revision+"-profile-"+profile.revision};
 }
 private bookingSnapshot(row:Stored,profile:GroveRecord,now:string):BookingTimeRecord{
  const catalog=this.catalogFor(row,profile),appointments=[...new Map([...this.appointments,...(this.liveAppointments?.(now)??[])].map(a=>[a.id,a])).values()].filter(a=>a.artistId===catalog.artist.id);
  return copy({revision:row.revision,profileRevision:profile.revision,catalog,busy:row.busy,appointments});
 }
 private snapshot(row:Stored,profile:GroveRecord,now:string):TimeRecord{
  const base=this.bookingSnapshot(row,profile,now);
  return {...base,conflicts:conflicts(base.catalog.calendar,base.appointments,base.busy)};
 }
 // Trusted booking input, not an availability decision. Retains every accepted
 // occupied interval, busy block, profile/catalog revision and fresh authority.
 // Only the derived historical-conflict display is omitted.
 trustedBookingRecord(id:unknown,now:string):BookingTimeRecord|null{
  if(!isId(id)||!isInstant(now)||now<this.clock)return null;
  const row=this.rows.get(id),profile=this.grove.trustedRecord(id,now);
  return row&&profile&&profile.artist.accountId===row.catalog.artist.accountId?this.bookingSnapshot(row,profile,now):null;
 }
 // Internal synthetic catalog port, not a visitor-facing API. Caller must
 // authenticate and scope each operation independently.
 trustedRecord(id:unknown,now:string):TimeRecord|null{
  if(!isId(id)||!isInstant(now)||now<this.clock)return null;
  const row=this.rows.get(id),profile=this.grove.trustedRecord(id,now);
  return row&&profile&&profile.artist.accountId===row.catalog.artist.accountId?this.snapshot(row,profile,now):null;
 }
 // Internal read-only current catalog port; never expose its raw records to visitors.
 trustedCatalog(id:unknown,now:string):BookingArtistRecord|null{
  if(!isId(id)||!isInstant(now)||now<this.clock)return null;
  const row=this.rows.get(id),profile=this.grove.trustedRecord(id,now);
  return row&&profile&&profile.artist.accountId===row.catalog.artist.accountId?copy(this.catalogFor(row,profile)):null;
 }
 read(reference:unknown,id:unknown,now:string):TimeRecord|null{
  const c=this.resolve(reference,id,now);return c?this.snapshot(c.row,c.profile,now):null;
 }
 private wholeCatalog(own:BookingArtistRecord):BookingCatalog{
  return [...this.rows.values()].map(r=>r.catalog.artist.id===own.artist.id?own:r.catalog);
 }
 private prepare(reference:unknown,id:unknown,revision:unknown,profileRevision:unknown,input:unknown,now:string):Result{
  const c=this.resolve(reference,id,now);if(!c)return fail("DENIED");
  const {row,profile}=c;
  if(revision!==row.revision||profileRevision!==profile.revision||row.revision===Number.MAX_SAFE_INTEGER||this.generation===Number.MAX_SAFE_INTEGER)return fail("STALE_REVISION");
  if(!editValid(input)||input.offerings.length!==row.catalog.offerings.length)return fail("INVALID_EDIT");
  const next=row.revision+1,rev="time-"+next;
  // Preserve artist identity, historical aliases, stable offering IDs and slugs.
  // Former artist slugs cannot be reactivated or reassigned.
  if(input.slug!==row.catalog.slug&&row.catalog.formerSlugs.includes(input.slug))return fail("INVALID_EDIT");
  const calendar:CalendarConfig={...copy(input.calendar),artistId:profile.artist.id,revision:rev};
  if(!isCalendarConfig(calendar))return fail("INVALID_EDIT");
  const offerings:OfferingDefinition[]=[];
  for(const o of row.catalog.offerings){
   const e=input.offerings.find(x=>x.id===o.id);if(!e)return fail("INVALID_EDIT");
   const base={id:o.id,artistId:o.artistId,revision:rev,slug:o.slug,name:e.name.trim(),description:e.description,published:e.published,enabled:e.enabled,bookingMode:e.bookingMode};
   const price={currency:"USD" as const,minor:e.priceMinor};
   if(o.kind==="defined"&&e.durationMinutes===null||o.kind==="custom"&&e.durationMinutes!==null)return fail("INVALID_EDIT");
   const updated=o.kind==="defined"?{...base,kind:"defined" as const,durationMinutes:e.durationMinutes!,price}:{...base,kind:"custom" as const,hourlyRate:price};
   if(!isOfferingDefinition(updated))return fail("INVALID_EDIT");offerings.push(updated);
  }
  const catalog:BookingArtistRecord={artist:profile.artist,revision:rev,slug:input.slug,formerSlugs:input.slug===row.catalog.slug?row.catalog.formerSlugs:[...row.catalog.formerSlugs,row.catalog.slug],calendar,offerings};
  if(!isBookingCatalog(this.wholeCatalog(catalog))||!input.busy.every(b=>isOccupiedInterval({artistId:profile.artist.id,kind:"external-busy",range:b.range})))return fail("INVALID_EDIT");
  return {ok:true,record:this.snapshot({revision:next,catalog,busy:copy(input.busy)},profile,now)};
 }
 review(reference:unknown,id:unknown,revision:unknown,profileRevision:unknown,input:unknown,now:string):Result{
  try{return this.prepare(reference,id,revision,profileRevision,copy(input),now);}catch{return fail("INVALID_EDIT");}
 }
 commit(reference:unknown,id:unknown,revision:unknown,profileRevision:unknown,input:unknown,now:string):Result{
  try{
   const generation=this.generation,edit=copy(input),first=this.prepare(reference,id,revision,profileRevision,edit,now);
   if(!first.ok)return first;
   const second=this.prepare(reference,id,revision,profileRevision,edit,now);
   if(!second.ok||generation!==this.generation||!isId(id)||this.rows.get(id)?.revision!==revision||now<this.clock||!same(first.record,second.record))return fail("STALE_AUTHORITY");
   this.rows.set(id,copy({revision:second.record.revision,catalog:second.record.catalog,busy:second.record.busy}));this.generation++;this.clock=now;
   return copy(second);
  }catch{return fail("INVALID_EDIT");}
 }
 link(reference:unknown,id:unknown,now:string,slug?:string,offeringSlug?:string){
  const c=this.resolve(reference,id,now);if(!c)return null;
  const own=this.catalogFor(c.row,c.profile);
  // Restrict this editor's lookup to its own current/former aliases.
  if(slug!==undefined&&slug!==own.slug&&!own.formerSlugs.includes(slug))return {kind:"not-found" as const};
  return resolveBookingLink([own],slug??own.slug,offeringSlug);
 }
 availability(reference:unknown,id:unknown,now:string,offeringId:unknown,mode:unknown,durationMinutes:unknown,window:unknown){
  const c=this.resolve(reference,id,now);if(!c)return null;
  const r=this.snapshot(c.row,c.profile,now);
  return availabilityForOffering([r.catalog],{artistId:r.catalog.artist.id,offeringId,mode,durationMinutes},now,window,occupancy(r));
 }
}
