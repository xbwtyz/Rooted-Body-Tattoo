// Pure civil-time/instant conversion. Scheduling instants use the existing canonical UTC contract.
import {isTimeRange} from "./contracts.ts";
import type {TimeRange} from "./contracts.ts";

export const MINUTE_MS=60_000;
export const DAY_MS=86_400_000;
export type EpochRange=Readonly<{start:number;end:number}>;
export type WallResolution=
 | Readonly<{kind:"unique";instant:string}>
 | Readonly<{kind:"ambiguous";instants:readonly string[]}>
 | Readonly<{kind:"nonexistent"}>
 | Readonly<{kind:"invalid"}>;

export function isCivilDate(value:unknown):value is string{
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith("0000"))return false;
 const t=Date.parse(value+"T00:00:00.000Z");
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value;
}
export function isWholeMinute(value:unknown,min=0):value is number{
 return typeof value==="number"&&Number.isSafeInteger(value)&&value>=min&&Number.isSafeInteger(value*MINUTE_MS);
}
export function civilEpoch(date:string):number{return Date.parse(date+"T00:00:00.000Z");}
export function civilDate(epoch:number):string{return new Date(epoch).toISOString().slice(0,10);}
export function isSupportedEpoch(epoch:number):boolean{
 return Number.isSafeInteger(epoch)&&epoch>=Date.parse("0001-01-03T00:00:00.000Z")&&epoch<=Date.parse("9999-12-28T00:00:00.000Z");
}
export function createZoneFormatter(zone:unknown):Intl.DateTimeFormat|null{
 if(typeof zone!=="string"||!zone.trim()||/^[+-]/.test(zone))return null;
 try{return new Intl.DateTimeFormat("en-CA",{timeZone:zone,calendar:"gregory",numberingSystem:"latn",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});}catch{return null;}
}
// A per-evaluation index of actual instants for each local minute. Enumerating actual
// UTC minutes, rather than guessing an offset, detects gaps and repeated minutes,
// including non-hour DST shifts. Sub-minute historical offsets are not scheduled.
// The search envelope is +/- one UTC day around the nominal civil day; IANA offsets
// are inside that envelope. No global cache or implicit clock.
export class CivilMinuteIndex{
 private readonly formatter:Intl.DateTimeFormat;
 private readonly days=new Map<string,Map<number,number[]>>();
 constructor(formatter:Intl.DateTimeFormat){this.formatter=formatter;}
 private day(date:string):Map<number,number[]>{
  const cached=this.days.get(date);if(cached)return cached;
  const map=new Map<number,number[]>();
  const nominal=civilEpoch(date);
  for(let t=nominal-DAY_MS;t<nominal+2*DAY_MS;t+=MINUTE_MS){
   const parts=this.formatter.formatToParts(t);
   const get=(key:string)=>parts.find(p=>p.type===key)?.value??"";
   const key=get("year").padStart(4,"0")+"-"+get("month")+"-"+get("day");
   if(key!==date||get("second")!=="00")continue;
   const minute=Number(get("hour"))*60+Number(get("minute"));
   if(!Number.isInteger(minute)||minute<0||minute>=1440)continue;
   const values=map.get(minute);if(values)values.push(t);else map.set(minute,[t]);
  }
  this.days.set(date,map);return map;
 }
 instants(date:string,minute:number):readonly number[]{
  if(!isCivilDate(date)||!isSupportedEpoch(civilEpoch(date))||!isWholeMinute(minute)||minute>1440)return [];
  if(minute===1440)return this.instants(civilDate(civilEpoch(date)+DAY_MS),0);
  return this.day(date).get(minute)??[];
 }
}
export function resolveWallMinute(zone:unknown,date:unknown,minute:unknown):WallResolution{
 const formatter=createZoneFormatter(zone);
 if(!formatter||!isCivilDate(date)||!isSupportedEpoch(civilEpoch(date))||!isWholeMinute(minute)||minute>1440)return {kind:"invalid"};
 const matches=new CivilMinuteIndex(formatter).instants(date,minute).map(t=>new Date(t).toISOString());
 return matches.length===0?{kind:"nonexistent"}:matches.length===1?{kind:"unique",instant:matches[0]}:{kind:"ambiguous",instants:matches};
}
export function toEpochRange(range:TimeRange):EpochRange|null{
 if(!isTimeRange(range))return null;
 const start=Date.parse(range.start),end=Date.parse(range.end);
 return isSupportedEpoch(start)&&isSupportedEpoch(end)?{start,end}:null;
}
export function overlaps(a:EpochRange,b:EpochRange):boolean{return a.start<b.end&&b.start<a.end;}
export function mergeRanges(ranges:readonly EpochRange[]):EpochRange[]{
 const sorted=[...ranges].sort((a,b)=>a.start-b.start||a.end-b.end);
 const merged:EpochRange[]=[];
 for(const r of sorted){
  const last=merged[merged.length-1];
  if(last&&r.start<=last.end)merged[merged.length-1]={start:last.start,end:Math.max(last.end,r.end)};
  else merged.push({start:r.start,end:r.end});
 }
 return merged;
}
export function asTimeRange(range:EpochRange):TimeRange{return {start:new Date(range.start).toISOString(),end:new Date(range.end).toISOString()};}
