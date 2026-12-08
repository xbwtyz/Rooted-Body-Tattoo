// Provider-independent availability only. Inputs must come from authoritative server
// records in a future adapter. A candidate is never a reservation or proof of payment.
import {isId,isInstant,isTimeRange,isAvailabilityBlock} from "./contracts.ts";
import type {TimeRange,AvailabilityBlock} from "./contracts.ts";
import {MINUTE_MS,DAY_MS,isCivilDate,isWholeMinute,isSupportedEpoch,civilEpoch,civilDate,createZoneFormatter,CivilMinuteIndex,toEpochRange,asTimeRange,mergeRanges,overlaps} from "./calendar-time.ts";
import type {EpochRange} from "./calendar-time.ts";

export type LocalWindow=Readonly<{startMinute:number;endMinute:number}>;
export type WeeklyWindow=LocalWindow&Readonly<{weekday:number}>;
export type DateException=Readonly<{date:string;windows:readonly LocalWindow[]}>;
export type DurationRule=Readonly<{minimum:number;maximum:number;increment:number}>;
export type CalendarConfig=Readonly<{
 artistId:string;revision:string;timeZone:string;
 weekly:readonly WeeklyWindow[];exceptions:readonly DateException[];
 customDuration:DurationRule|null;startIncrement:number;
 bufferBefore:number;bufferAfter:number;minimumNotice:number;bookingHorizon:number;
}>;
export type CalendarQuery=Readonly<{artistId:string;now:string;window:TimeRange;duration:Readonly<{kind:"defined"|"custom";minutes:number}>}>;
export type OccupiedInterval=Readonly<{artistId:string;kind:"personal"|"external-busy"|"confirmed"|"synthetic-occupied";range:TimeRange}>;
export type Candidate=Readonly<{artistId:string;revision:string;session:TimeRange;occupied:TimeRange}>;
export type CalendarIssue=Readonly<{date:string;minute:number;reason:"AMBIGUOUS_WALL_TIME"|"NONEXISTENT_WALL_TIME"}>;
export type CalendarError="INVALID_CONFIG"|"INVALID_QUERY"|"INVALID_OCCUPANCY"|"ARTIST_MISMATCH"|"DURATION_NOT_ALLOWED"|"QUERY_TOO_WIDE"|"UNSUPPORTED_TIME_RANGE";
export type CalendarResult=
 | Readonly<{ok:false;reason:CalendarError}>
 | Readonly<{ok:true;slots:readonly Candidate[];issues:readonly CalendarIssue[]}>;
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
function denseArray(v:unknown):v is unknown[]{return Array.isArray(v)&&Array.from(v).every((_,i)=>Object.prototype.hasOwnProperty.call(v,i));}
function windowValid(v:unknown):v is LocalWindow{
 return obj(v)&&isWholeMinute(v.startMinute)&&isWholeMinute(v.endMinute)&&v.startMinute<v.endMinute&&v.endMinute<=1440;
}
function weeklyValid(v:unknown):v is WeeklyWindow{
 return obj(v)&&isWholeMinute(v.weekday)&&v.weekday<=6&&windowValid(v);
}
function exceptionValid(v:unknown):v is DateException{
 return obj(v)&&isCivilDate(v.date)&&isSupportedEpoch(civilEpoch(v.date))&&denseArray(v.windows)&&v.windows.every(windowValid);
}
function durationValid(v:unknown):v is DurationRule{
 return obj(v)&&isWholeMinute(v.minimum,1)&&isWholeMinute(v.maximum,1)&&v.maximum>=v.minimum&&isWholeMinute(v.increment,1);
}
export function isCalendarConfig(v:unknown):v is CalendarConfig{
 if(!obj(v)||!isId(v.artistId)||!isId(v.revision)||!createZoneFormatter(v.timeZone)||
 !denseArray(v.weekly)||!v.weekly.every(weeklyValid)||!denseArray(v.exceptions)||!v.exceptions.every(exceptionValid)||
 !(v.customDuration===null||durationValid(v.customDuration))||!isWholeMinute(v.startIncrement,1)||v.startIncrement>1440||
 !isWholeMinute(v.bufferBefore)||!isWholeMinute(v.bufferAfter)||!isWholeMinute(v.minimumNotice)||!isWholeMinute(v.bookingHorizon)||
 v.minimumNotice>v.bookingHorizon)return false;
 return new Set(v.exceptions.map(e=>e.date)).size===v.exceptions.length;
}
export function isCalendarQuery(v:unknown):v is CalendarQuery{
 return obj(v)&&isId(v.artistId)&&isInstant(v.now)&&isTimeRange(v.window)&&obj(v.duration)&&
 (v.duration.kind==="defined"||v.duration.kind==="custom")&&isWholeMinute(v.duration.minutes,1);
}
export function isOccupiedInterval(v:unknown):v is OccupiedInterval{
 return obj(v)&&isId(v.artistId)&&isTimeRange(v.range)&&
 (v.kind==="personal"||v.kind==="external-busy"||v.kind==="confirmed"||v.kind==="synthetic-occupied");
}
// Existing unavailable/external-busy contracts can be translated; available blocks
// are not occupancy. Confirmed records require an authoritative buffered range;
// never infer that range from a historical session and today's buffer settings.
export function occupancyFromBlock(block:AvailabilityBlock):OccupiedInterval|null{
 if(!isAvailabilityBlock(block)||block.kind==="available")return null;
 return {artistId:block.artistId,kind:block.kind==="unavailable"?"personal":"external-busy",range:{start:block.range.start,end:block.range.end}};
}
// Technical request bounds, not studio duration/horizon defaults. No silent truncation.
export const MAX_QUERY_DAYS=31;
export const MAX_COVERAGE_DAYS=62;
export function calculateAvailability(config:unknown,query:unknown,occupancy:unknown):CalendarResult{
 if(!isCalendarConfig(config))return {ok:false,reason:"INVALID_CONFIG"};
 if(!isCalendarQuery(query))return {ok:false,reason:"INVALID_QUERY"};
 if(config.artistId!==query.artistId)return {ok:false,reason:"ARTIST_MISMATCH"};
 if(!denseArray(occupancy)||!occupancy.every(isOccupiedInterval))return {ok:false,reason:"INVALID_OCCUPANCY"};
 const bounds=toEpochRange(query.window),now=Date.parse(query.now);
 if(!bounds||!isSupportedEpoch(now))return {ok:false,reason:"UNSUPPORTED_TIME_RANGE"};
 if(bounds.end-bounds.start>MAX_QUERY_DAYS*DAY_MS)return {ok:false,reason:"QUERY_TOO_WIDE"};
 const duration=query.duration.minutes;
 // Defined durations are authoritative offering inputs; offering validation is operation 03.
 if(query.duration.kind==="custom"){
  const rule=config.customDuration;
  if(!rule||duration<rule.minimum||duration>rule.maximum||(duration-rule.minimum)%rule.increment!==0)return {ok:false,reason:"DURATION_NOT_ALLOWED"};
 }
 const before=config.bufferBefore*MINUTE_MS,after=config.bufferAfter*MINUTE_MS,elapsed=duration*MINUTE_MS;
 const earliest=now+config.minimumNotice*MINUTE_MS,latest=now+config.bookingHorizon*MINUTE_MS;
 const coverageStart=Math.floor((bounds.start-before)/DAY_MS)*DAY_MS-DAY_MS;
 const coverageEnd=Math.floor((bounds.end+elapsed+after)/DAY_MS)*DAY_MS+DAY_MS;
 if(![earliest,latest,coverageStart,coverageEnd,coverageEnd+DAY_MS].every(isSupportedEpoch))return {ok:false,reason:"UNSUPPORTED_TIME_RANGE"};
 if((coverageEnd-coverageStart)/DAY_MS+1>MAX_COVERAGE_DAYS)return {ok:false,reason:"QUERY_TOO_WIDE"};
 const busy:EpochRange[]=[];
 for(const interval of occupancy){
  if(interval.artistId!==config.artistId)continue;
  const range=toEpochRange(interval.range);if(!range)return {ok:false,reason:"INVALID_OCCUPANCY"};busy.push(range);
 }
 const conflicts=mergeRanges(busy);
 const formatter=createZoneFormatter(config.timeZone);if(!formatter)return {ok:false,reason:"INVALID_CONFIG"};
 const index=new CivilMinuteIndex(formatter);
 const dates:string[]=[];
 const open:EpochRange[]=[];
 const issues:CalendarIssue[]=[];
 const issueKeys=new Set<string>();
 function report(date:string,minute:number,matches:readonly number[]){
  const reason=matches.length>1?"AMBIGUOUS_WALL_TIME":"NONEXISTENT_WALL_TIME";
  const key=date+":"+minute+":"+reason;if(!issueKeys.has(key)){issues.push({date,minute,reason});issueKeys.add(key);}
 }
 const exceptions=new Map(config.exceptions.map(e=>[e.date,e.windows]));
 for(let day=coverageStart;day<=coverageEnd;day+=DAY_MS){
  const date=civilDate(day);dates.push(date);
  const windows=exceptions.get(date)??config.weekly.filter(w=>w.weekday===new Date(day).getUTCDay());
  for(const w of windows){
   const start=index.instants(date,w.startMinute),end=index.instants(date,w.endMinute);
   if(start.length!==1)report(date,w.startMinute,start);
   if(end.length!==1)report(date,w.endMinute,end);
   // No implicit DST policy: an unresolved window endpoint excludes that window.
   if(start.length===1&&end.length===1&&start[0]<end[0])open.push({start:start[0],end:end[0]});
  }
 }
 const availability=mergeRanges(open);
 const slots:Candidate[]=[];
 const seen=new Set<number>();
 // Start grid is artist-local midnight; duration is elapsed minutes, not wall-clock
 // subtraction. Ambiguous/nonexistent starts are omitted rather than guessed.
 for(const date of dates){
  if(civilEpoch(date)<Math.floor(bounds.start/DAY_MS)*DAY_MS-DAY_MS||civilEpoch(date)>Math.floor(bounds.end/DAY_MS)*DAY_MS+DAY_MS)continue;
  for(let minute=0;minute<1440;minute+=config.startIncrement){
   const matches=index.instants(date,minute);
   if(matches.length!==1){
    // Report ambiguous starts only when they could otherwise fall in the query and
    // open time; gap starts cannot be chosen. Window-boundary issues are above.
    if(matches.some(t=>t>=bounds.start&&t<bounds.end&&availability.some(a=>t>=a.start&&t<a.end)))report(date,minute,matches);
    continue;
   }
   const start=matches[0];
   if(start<bounds.start||start>=bounds.end||start<earliest||start>latest||seen.has(start))continue;
   const session={start,end:start+elapsed};
   const occupied={start:start-before,end:session.end+after};
   if(!availability.some(a=>occupied.start>=a.start&&occupied.end<=a.end))continue;
   if(conflicts.some(b=>overlaps(b,occupied)))continue;
   seen.add(start);slots.push({artistId:config.artistId,revision:config.revision,session:asTimeRange(session),occupied:asTimeRange(occupied)});
  }
 }
 slots.sort((a,b)=>a.session.start.localeCompare(b.session.start));
 issues.sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute||a.reason.localeCompare(b.reason));
 return {ok:true,slots,issues};
}
export type Revalidation=Readonly<{ok:true;candidate:Candidate}>|Readonly<{ok:false;reason:CalendarError|"STALE_CANDIDATE"}>;
// Re-evaluate against current authoritative snapshot and explicit current time.
// This is an advisory check only; later atomic booking must repeat it under lock.
export function revalidateCandidate(config:unknown,query:unknown,occupancy:unknown,candidate:unknown):Revalidation{
 if(!obj(candidate)||!isId(candidate.artistId)||!isId(candidate.revision)||!isTimeRange(candidate.session)||!isTimeRange(candidate.occupied))return {ok:false,reason:"STALE_CANDIDATE"};
 const result=calculateAvailability(config,query,occupancy);
 if(!result.ok)return result;
 const found=result.slots.find(s=>s.artistId===candidate.artistId&&s.revision===candidate.revision&&
 s.session.start===(candidate.session as TimeRange).start&&s.session.end===(candidate.session as TimeRange).end&&
 s.occupied.start===(candidate.occupied as TimeRange).start&&s.occupied.end===(candidate.occupied as TimeRange).end);
 return found?{ok:true,candidate:found}:{ok:false,reason:"STALE_CANDIDATE"};
}
