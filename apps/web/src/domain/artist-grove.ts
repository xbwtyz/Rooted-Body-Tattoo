// LC-01–03: provider-independent versioned editor. Private trusted directory and
// synthetic store. No live credentials, public endpoints, uploads or booking mutations.
import {isArtist,isId,isInstant,isPortfolioItem,isDepositSetting,publicArtist,publicPortfolio} from "./contracts.ts";
import type {Artist,PortfolioItem,DepositSetting,BookingMode} from "./contracts.ts";
import {decide} from "./authorization.ts";
import type {TrustedIdentityDirectory} from "./trusted-identity.ts";
import {denseArray} from "./intake.ts";
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const copy=<T>(v:T):T=>structuredClone(v);
const unique=(ids:readonly string[])=>new Set(ids).size===ids.length;
export type GroveRecord=Readonly<{revision:number;artist:Artist;portfolio:readonly PortfolioItem[]}>;
export type GroveEdit=Readonly<{name:string;biography:string;published:boolean;publicPricing:boolean;bookingMode:BookingMode;deposit:DepositSetting|null;portfolio:readonly Readonly<{id:string;alt:string;published:boolean}>[]}>;
type ItemEdit=GroveEdit["portfolio"][number];
const itemEdit=(v:unknown):v is ItemEdit=>obj(v)&&isId(v.id)&&typeof v.alt==="string"&&v.alt.trim().length>0&&v.alt.length<=300&&typeof v.published==="boolean";
const exact=(v:Obj,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function validEdit(v:unknown):v is GroveEdit{
 return obj(v)&&exact(v,["name","biography","published","publicPricing","bookingMode","deposit","portfolio"])&&
 typeof v.name==="string"&&v.name.trim().length>0&&v.name.length<=100&&typeof v.biography==="string"&&v.biography.length<=1000&&
 typeof v.published==="boolean"&&typeof v.publicPricing==="boolean"&&
 (v.bookingMode==="both"||v.bookingMode==="instant"||v.bookingMode==="approval")&&
 (v.deposit===null||isDepositSetting(v.deposit))&&denseArray(v.portfolio)&&v.portfolio.every(itemEdit)&&
 v.portfolio.every(i=>exact(i,["id","alt","published"]))&&unique(v.portfolio.map(i=>i.id));
}
function validRecord(v:unknown):v is GroveRecord{
 if(!obj(v)||!isArtist(v.artist)||!denseArray(v.portfolio)||!v.portfolio.every(isPortfolioItem)||v.revision!==0)return false;
 const a=v.artist;return unique(v.portfolio.map(i=>i.id))&&v.portfolio.every(i=>i.artistId===a.id);
}
export function groveDraft(r:GroveRecord):GroveEdit{
 return copy({name:r.artist.displayName,biography:r.artist.biography,published:r.artist.published,publicPricing:r.artist.publicPricing,
 bookingMode:r.artist.bookingMode,deposit:r.artist.deposit,portfolio:r.portfolio.map(i=>({id:i.id,alt:i.alt,published:i.published}))});
}
export function groveProjection(r:GroveRecord){
 return {profile:publicArtist(r.artist),portfolio:r.portfolio.map(i=>publicPortfolio(i,r.artist)).filter(i=>i!==null)};
}
type Result=Readonly<{ok:true;record:GroveRecord}>|Readonly<{ok:false;reason:"DENIED"|"STALE_REVISION"|"INVALID_EDIT"|"STALE_AUTHORITY"}>;
const fail=(reason:Extract<Result,{ok:false}>["reason"]):Result=>({ok:false,reason});
export class ArtistGrove {
 private rows:Map<string,GroveRecord>;
 private readonly directory:TrustedIdentityDirectory;
 private clock:string;
 constructor(seed:unknown,directory:TrustedIdentityDirectory,now:string){
  if(!isInstant(now)||!denseArray(seed)||!seed.every(validRecord)||!unique(seed.map(r=>r.artist.id))||
   !unique(seed.flatMap(r=>r.portfolio.map(i=>i.id))))throw Error("INVALID_GROVE_SEED");
  const authority=directory.snapshot();
  if(now<authority.now||!seed.every(r=>authority.artists.some(a=>a.id===r.artist.id&&a.accountId===r.artist.accountId&&a.engagement===r.artist.engagement&&a.status===r.artist.status)))throw Error("INVALID_GROVE_SEED");
  this.rows=new Map(seed.map(r=>[r.artist.id,copy(r)]));this.directory=directory;this.clock=now;
 }
 private resolve(reference:unknown,id:unknown,now:string){
  if(!isId(reference)||!isId(id)||!isInstant(now)||now<this.clock)return null;
  const before=this.directory.snapshot(),row=this.rows.get(id);
  const principal=this.directory.resolve(reference,now),after=this.directory.snapshot();
  const live=after.artists.find(a=>a.id===id);
  if(!row||!principal||principal.kind!=="artist"||!live||live.accountId!==row.artist.accountId||
   live.engagement!==row.artist.engagement||before.revision!==after.revision||now<after.now||now<this.clock||this.rows.get(id)!==row||
   decide(principal,"artist.profile.edit",{kind:"artist",artist:live},now)!=="allow-intent")return null;
  return {row,principal,authorityRevision:after.revision};
 }
 // Internal synthetic authority adapter only, not a client-facing read. The
 // consumer must authenticate/authorize its own operation before using it.
 trustedRecord(id:unknown,now:string):GroveRecord|null{
  if(!isId(id)||!isInstant(now)||now<this.clock)return null;
  const state=this.directory.snapshot(),row=this.rows.get(id),artist=state.artists.find(a=>a.id===id);
  if(now<state.now||!row||!artist||artist.status!=="active"||artist.accountId!==row.artist.accountId||
   !state.accounts.some(a=>a.id===artist.accountId&&a.status==="active"&&a.binding.kind==="artist"&&a.binding.artistId===id))return null;
  return copy(row);
 }
 read(reference:unknown,id:unknown,now:string):GroveRecord|null{
  const r=this.resolve(reference,id,now);return r?copy(r.row):null;
 }
 // No arbitrary patch/identity/asset changes. Every proposed field is explicitly
 // projected; no artist/portfolio ownership or status supplied by the caller.
 private prepare(reference:unknown,id:unknown,expected:unknown,input:unknown,now:string):Result{
  const ctx=this.resolve(reference,id,now);
  if(!ctx)return fail("DENIED");
  const {row,principal}=ctx;
  if(expected!==row.revision||row.revision===Number.MAX_SAFE_INTEGER)return fail("STALE_REVISION");
  if(!validEdit(input)||input.portfolio.length!==row.portfolio.length)return fail("INVALID_EDIT");
  const target={kind:"artist",artist:row.artist};
  for(const action of ["artist.profile.edit","artist.pricing.edit","artist.booking-mode.edit","artist.deposit.edit"]){
   if(decide(principal,action,target,now)!=="allow-intent")return fail("DENIED");
  }
  const artist:Artist={...row.artist,displayName:input.name.trim(),biography:input.biography,published:input.published,
   publicPricing:input.publicPricing,bookingMode:input.bookingMode,
   deposit:input.deposit===null?null:input.deposit.kind==="amount"?{kind:"amount",amount:{currency:"USD",minor:input.deposit.amount.minor}}:{kind:"percentage",basisPoints:input.deposit.basisPoints}};
  if(!isArtist(artist))return fail("INVALID_EDIT");
  const portfolio:PortfolioItem[]=[];
  for(const item of row.portfolio){
   const e=input.portfolio.find(x=>x.id===item.id);
   if(!e)return fail("INVALID_EDIT");
   if(decide(principal,"portfolio.edit",{kind:"portfolio",artist:row.artist,item},now)!=="allow-intent")return fail("DENIED");
   const updated={...item,alt:e.alt.trim(),published:e.published};
   if(!isPortfolioItem(updated))return fail("INVALID_EDIT");portfolio.push(updated);
  }
  return {ok:true,record:{revision:row.revision+1,artist,portfolio}};
 }
 review(reference:unknown,id:unknown,expected:unknown,input:unknown,now:string):Result{
  try{return copy(this.prepare(reference,id,expected,copy(input),now));}catch{return fail("INVALID_EDIT");}
 }
 commit(reference:unknown,id:unknown,expected:unknown,input:unknown,now:string):Result{
  try{
   const before=this.directory.snapshot().revision,edit=copy(input),first=this.prepare(reference,id,expected,edit,now);
   if(!first.ok)return first;
   const second=this.prepare(reference,id,expected,edit,now);
   if(!second.ok||before!==this.directory.snapshot().revision||!isId(id)||this.rows.get(id)?.revision!==expected||
    now<this.clock||JSON.stringify(first.record)!==JSON.stringify(second.record))return fail("STALE_AUTHORITY");
   this.rows.set(id,copy(second.record));this.clock=now;return copy(second);
  }catch{return fail("INVALID_EDIT");}
 }
}
