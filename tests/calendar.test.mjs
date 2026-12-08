import {test} from "node:test";
import assert from "node:assert/strict";
import {isCivilDate,resolveWallMinute,overlaps,mergeRanges} from "../apps/web/src/domain/calendar-time.ts";
import {calculateAvailability,revalidateCandidate,isCalendarConfig,isCalendarQuery,occupancyFromBlock,MAX_QUERY_DAYS} from "../apps/web/src/domain/calendar.ts";
import {decide} from "../apps/web/src/domain/authorization.ts";
import {calendar,query,busy} from "./fixtures/calendar.ts";
import {resident,guest,artistA,artistB,manager,anon,block} from "./fixtures/studio.ts";
const ok=(c=calendar,q=query,b=[])=>{const r=calculateAvailability(c,q,b);assert.equal(r.ok,true,JSON.stringify(r));return r;};
const starts=r=>r.slots.map(s=>s.session.start);
const iso=(hour,minute=0)=>new Date(Date.UTC(2030,0,7,hour,minute)).toISOString();
const withoutBuffers={...calendar,bufferBefore:0,bufferAfter:0};
const utcConfig={...withoutBuffers,timeZone:"UTC",weekly:[{weekday:1,startMinute:0,endMinute:1440}]};
const utcQuery={...query,window:{start:iso(0),end:iso(24)},duration:{kind:"defined",minutes:60}};
test("civil dates reject normalized invalid dates",()=>{
 for(const v of ["2030-02-30","2030-1-01","0000-01-01",null,123])assert.equal(isCivilDate(v),false);
 assert.equal(isCivilDate("2028-02-29"),true);
});
test("UTC and Pacific wall minutes resolve exact instants",()=>{
 assert.deepEqual(resolveWallMinute("UTC","2030-01-07",600),{kind:"unique",instant:iso(10)});
 assert.deepEqual(resolveWallMinute("America/Los_Angeles","2030-01-07",600),{kind:"unique",instant:iso(18)});
 assert.deepEqual(resolveWallMinute("America/Los_Angeles","2030-07-01",600),{kind:"unique",instant:"2030-07-01T17:00:00.000Z"});
});
test("Pacific DST gap and fold are explicit, no arbitrary offset",()=>{
 assert.deepEqual(resolveWallMinute("America/Los_Angeles","2026-03-08",150),{kind:"nonexistent"});
 assert.deepEqual(resolveWallMinute("America/Los_Angeles","2026-11-01",90),{kind:"ambiguous",instants:["2026-11-01T08:30:00.000Z","2026-11-01T09:30:00.000Z"]});
});
test("non-hour DST transition also detected",()=>{
 assert.deepEqual(resolveWallMinute("Australia/Lord_Howe","2026-04-05",105),{kind:"ambiguous",instants:["2026-04-04T14:45:00.000Z","2026-04-04T15:15:00.000Z"]});
});
test("midnight endpoint maps to following civil day, malformed zones rejected",()=>{
 assert.deepEqual(resolveWallMinute("UTC","2030-01-07",1440),{kind:"unique",instant:iso(24)});
 for(const [z,d,m] of [["Mars/Olympus","2030-01-07",0],["+04:00","2030-01-07",0],["UTC","2030-02-30",0],["UTC","2030-01-07",1441]])assert.deepEqual(resolveWallMinute(z,d,m),{kind:"invalid"});
});
test("half-open overlap and merged adjacency preserve interval semantics",()=>{
 assert.equal(overlaps({start:1,end:2},{start:2,end:3}),false);
 assert.equal(overlaps({start:1,end:3},{start:2,end:4}),true);
 assert.deepEqual(mergeRanges([{start:3,end:4},{start:1,end:3},{start:8,end:9}]),[{start:1,end:4},{start:8,end:9}]);
});
test("configuration rejects malformed ranges, duplicate dates and unsafe numeric settings",()=>{
 assert.equal(isCalendarConfig(calendar),true);
 for(const c of [null,{...calendar,artistId:"../a"},{...calendar,timeZone:"bad"},{...calendar,weekly:[{weekday:7,startMinute:0,endMinute:10}]},{...calendar,weekly:[{weekday:1,startMinute:900,endMinute:600}]},{...calendar,exceptions:[{date:"2030-01-07",windows:[]},{date:"2030-01-07",windows:[]}]},{...calendar,startIncrement:0},{...calendar,bufferAfter:-1},{...calendar,customDuration:{minimum:100,maximum:60,increment:30}},{...calendar,bookingHorizon:10,minimumNotice:11},{...calendar,bufferBefore:Number.MAX_SAFE_INTEGER}])assert.equal(isCalendarConfig(c),false);
});
test("query validation rejects noncanonical dates, invalid durations and mismatched artists",()=>{
 assert.equal(isCalendarQuery(query),true);
 for(const q of [{...query,now:"2030-01-07T00:00:00Z"},{...query,duration:{kind:"custom",minutes:0}},{...query,window:{start:iso(20),end:iso(19)}}])assert.deepEqual(calculateAvailability(calendar,q,[]),{ok:false,reason:"INVALID_QUERY"});
 assert.deepEqual(calculateAvailability(calendar,{...query,artistId:"artist-b"},[]),{ok:false,reason:"ARTIST_MISMATCH"});
});
test("weekly availability uses local time and occupied buffers",()=>{
 const r=ok();assert.equal(r.slots.length,11);
 assert.equal(r.slots[0].session.start,iso(18,30));assert.equal(r.slots[0].session.end,iso(20,30));
 assert.deepEqual(r.slots[0].occupied,{start:iso(18,15),end:iso(21)});
 assert.equal(r.slots.at(-1).session.start,iso(23,30));
});
test("empty weekly schedule yields no slots",()=>assert.deepEqual(ok({...calendar,weekly:[]}).slots,[]));
test("date exception replaces recurring availability, including closed day",()=>{
 assert.deepEqual(ok({...calendar,exceptions:[{date:"2030-01-07",windows:[]}]}).slots,[]);
 const r=ok({...withoutBuffers,exceptions:[{date:"2030-01-07",windows:[{startMinute:720,endMinute:840}]}]});
 assert.deepEqual(starts(r),[iso(20)]);
});
test("date exception opens a normally closed day",()=>{
 const r=ok({...withoutBuffers,weekly:[],exceptions:[{date:"2030-01-07",windows:[{startMinute:600,endMinute:720}]}]});
 assert.deepEqual(starts(r),[iso(18)]);
});
test("custom duration is minimum-anchored and optional; defined duration is independent",()=>{
 for(const minutes of [30,75,390])assert.deepEqual(calculateAvailability(calendar,{...query,duration:{kind:"custom",minutes}},[]),{ok:false,reason:"DURATION_NOT_ALLOWED"});
 assert.deepEqual(calculateAvailability({...calendar,customDuration:null},query,[]),{ok:false,reason:"DURATION_NOT_ALLOWED"});
 assert.ok(ok({...calendar,customDuration:null},{...query,duration:{kind:"defined",minutes:45}}).slots.length>0);
});
test("start increment grid anchored at artist-local midnight, not window start",()=>{
 const c={...withoutBuffers,startIncrement:60,weekly:[{weekday:1,startMinute:615,endMinute:780}]};
 assert.deepEqual(starts(ok(c)),[iso(19)]);
});
test("notice and horizon use explicit reference instant with inclusive start limits",()=>{
 const c={...withoutBuffers,minimumNotice:60,bookingHorizon:120};
 const q={...query,now:iso(18)};
 assert.deepEqual(starts(ok(c,q)),[iso(19),iso(19,30),iso(20)]);
});
test("query end is exclusive and a buffer cannot extend beyond available hours",()=>{
 assert.deepEqual(starts(ok(withoutBuffers,{...query,window:{start:iso(18),end:iso(18,30)}})),[iso(18)]);
 assert.deepEqual(ok(calendar,{...query,window:{start:iso(18),end:iso(18,30)}}).slots,[]);
});
test("all occupied kinds conflict, including buffer-only overlap",()=>{
 for(const kind of ["personal","external-busy","confirmed","synthetic-occupied"]){
  const r=ok(calendar,query,[{...busy,kind,range:{start:iso(18,15),end:iso(18,30)}}]);
  assert.ok(!starts(r).includes(iso(18,30)));
 }
});
test("adjacent appointments may share an endpoint but not occupied minutes",()=>{
 const q={...query,duration:{kind:"defined",minutes:60},window:{start:iso(18),end:iso(21)}};
 const r=ok(withoutBuffers,q,[busy]);assert.deepEqual(starts(r),[iso(18),iso(20),iso(20,30)]);
});
test("cross-artist occupancy is isolated; malformed occupancy is rejected",()=>{
 assert.deepEqual(ok(calendar,query,[{...busy,artistId:"artist-b"}]),ok());
 assert.deepEqual(calculateAvailability(calendar,query,[{...busy,range:{start:iso(20),end:iso(19)}}]),{ok:false,reason:"INVALID_OCCUPANCY"});
 assert.deepEqual(calculateAvailability(calendar,query,[{...busy,kind:"requested"}]),{ok:false,reason:"INVALID_OCCUPANCY"});
});
test("existing unavailable and external busy records adapt without inventing occupation",()=>{
 assert.equal(occupancyFromBlock(block),null);
 assert.deepEqual(occupancyFromBlock({...block,kind:"unavailable"}),{artistId:block.artistId,kind:"personal",range:block.range});
 assert.equal(occupancyFromBlock({...block,kind:"external-busy"}).kind,"external-busy");
});
test("midnight crossing requires contiguous availability on both civil days",()=>{
 const q={...utcQuery,window:{start:iso(23),end:iso(24)},duration:{kind:"defined",minutes:120}};
 assert.deepEqual(ok(utcConfig,q).slots,[]);
 const c={...utcConfig,weekly:[...utcConfig.weekly,{weekday:2,startMinute:0,endMinute:120}]};
 assert.deepEqual(starts(ok(c,q)),[iso(23),iso(23,30)]);
});
test("DST gaps omit nonexistent starts, elapsed session time stays exact",()=>{
 const c={...withoutBuffers,weekly:[{weekday:0,startMinute:0,endMinute:240}]};
 const q={...query,now:"2026-03-08T00:00:00.000Z",window:{start:"2026-03-08T08:00:00.000Z",end:"2026-03-08T11:00:00.000Z"},duration:{kind:"defined",minutes:60}};
 const r=ok(c,q);assert.deepEqual(starts(r),["2026-03-08T08:00:00.000Z","2026-03-08T08:30:00.000Z","2026-03-08T09:00:00.000Z","2026-03-08T09:30:00.000Z","2026-03-08T10:00:00.000Z"]);
 for(const s of r.slots)assert.equal(Date.parse(s.session.end)-Date.parse(s.session.start),3600000);
});
test("DST repeated starts are omitted and ambiguous window boundary fails closed",()=>{
 const c={...withoutBuffers,weekly:[{weekday:0,startMinute:0,endMinute:240}]};
 const q={...query,now:"2026-11-01T00:00:00.000Z",window:{start:"2026-11-01T07:00:00.000Z",end:"2026-11-01T12:00:00.000Z"},duration:{kind:"defined",minutes:60}};
 const r=ok(c,q);assert.deepEqual(starts(r),["2026-11-01T07:00:00.000Z","2026-11-01T07:30:00.000Z","2026-11-01T10:00:00.000Z","2026-11-01T10:30:00.000Z","2026-11-01T11:00:00.000Z"]);
 assert.ok(r.issues.some(i=>i.reason==="AMBIGUOUS_WALL_TIME"));
 const blocked=ok({...c,weekly:[{weekday:0,startMinute:60,endMinute:240}]},q);
 assert.deepEqual(blocked.slots,[]);assert.ok(blocked.issues.some(i=>i.minute===60&&i.reason==="AMBIGUOUS_WALL_TIME"));
});
test("DST nonexistent window endpoint is not normalized into availability",()=>{
 const c={...withoutBuffers,weekly:[{weekday:0,startMinute:150,endMinute:300}]};
 const q={...query,now:"2026-03-08T00:00:00.000Z",window:{start:"2026-03-08T08:00:00.000Z",end:"2026-03-08T12:00:00.000Z"}};
 const r=ok(c,q);assert.deepEqual(r.slots,[]);assert.ok(r.issues.some(i=>i.reason==="NONEXISTENT_WALL_TIME"&&i.minute===150));
});
test("slot order and result are deterministic under reordered occupancy and windows",()=>{
 const a={...calendar,weekly:[...calendar.weekly,{weekday:1,startMinute:720,endMinute:840}]};
 const b=[busy,{...busy,range:{start:iso(22),end:iso(22,30)}}];
 const first=ok(a,query,b);assert.deepEqual(first,ok({...a,weekly:[...a.weekly].reverse()},query,[...b].reverse()));
 assert.deepEqual(starts(first),[...new Set(starts(first))].sort());
});
test("candidate revalidation detects changed revision, newly occupied time and stale reference time",()=>{
 const candidate=ok().slots[0];assert.deepEqual(revalidateCandidate(calendar,query,[],candidate),{ok:true,candidate});
 for(const [c,q,b] of [[{...calendar,revision:"revision-two"},query,[]],[calendar,query,[busy]],[calendar,{...query,now:iso(19)},[]]])assert.deepEqual(revalidateCandidate(c,q,b,candidate),{ok:false,reason:"STALE_CANDIDATE"});
 assert.deepEqual(revalidateCandidate(calendar,query,[],{...candidate,occupied:candidate.session}),{ok:false,reason:"STALE_CANDIDATE"});
});
test("technical query bounds fail explicitly, not silently truncated",()=>{
 const end=new Date(Date.parse(query.window.start)+(MAX_QUERY_DAYS+1)*86400000).toISOString();
 assert.deepEqual(calculateAvailability(calendar,{...query,window:{start:query.window.start,end}},[]),{ok:false,reason:"QUERY_TOO_WIDE"});
});
test("schedule edit intent is own active artist only, guest parity and management exclusion",()=>{
 const target={kind:"schedule",artist:resident,schedule:calendar};
 assert.equal(decide(artistA,"availability.schedule.edit",target),"allow-intent");
 for(const p of [artistB,manager,anon,{...artistA,status:"deactivated"},{...artistA,accountId:"wrong"}])assert.equal(decide(p,"availability.schedule.edit",target),"deny");
 assert.equal(decide(artistA,"availability.schedule.edit",{...target,schedule:{...calendar,artistId:guest.id}}),"deny");
 assert.equal(decide(artistA,"availability.schedule.edit",{...target,artist:{...resident,status:"deactivated"}}),"deny");
 assert.equal(decide(artistB,"availability.schedule.edit",{kind:"schedule",artist:guest,schedule:{...calendar,artistId:guest.id}}),"allow-intent");
});

test("sparse or missing calendar arrays fail closed instead of throwing",()=>{
 const holes=new Array(1);
 for(const c of [{...calendar,weekly:holes},{...calendar,exceptions:holes},{...calendar,exceptions:[{date:"2030-01-07",windows:holes}]}])assert.deepEqual(calculateAvailability(c,query,[]),{ok:false,reason:"INVALID_CONFIG"});
 assert.deepEqual(calculateAvailability(calendar,query,holes),{ok:false,reason:"INVALID_OCCUPANCY"});
});
