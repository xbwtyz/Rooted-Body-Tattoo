// Optional synthetic shared capacity. No live resource configuration authority.
import {isId,isTimeRange} from "./contracts.ts";
import type {TimeRange} from "./contracts.ts";
import {denseArray} from "./intake.ts";
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const positive=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
export type Resource=Readonly<{id:string;capacity:number}>;
export type ResourceNeed=Readonly<{resourceId:string;units:number}>;
export type ResourceRule=Readonly<{offeringId:string;needs:readonly ResourceNeed[]}>;
export type ResourceUse=ResourceNeed&Readonly<{range:TimeRange}>;
export type ResourceConfig=Readonly<{resources:readonly Resource[];rules:readonly ResourceRule[];occupied:readonly ResourceUse[]}>;
const resource=(v:unknown):v is Resource=>obj(v)&&isId(v.id)&&positive(v.capacity);
const need=(v:unknown):v is ResourceNeed=>obj(v)&&isId(v.resourceId)&&positive(v.units);
const rule=(v:unknown):v is ResourceRule=>obj(v)&&isId(v.offeringId)&&denseArray(v.needs)&&v.needs.every(need)&&new Set(v.needs.map(n=>n.resourceId)).size===v.needs.length;
const use=(v:unknown):v is ResourceUse=>obj(v)&&isTimeRange(v.range)&&need(v);
export function isResourceConfig(v:unknown):v is ResourceConfig{
 if(!obj(v)||!denseArray(v.resources)||!v.resources.every(resource)||!denseArray(v.rules)||!v.rules.every(rule)||!denseArray(v.occupied)||!v.occupied.every(use))return false;
 const resources=new Map(v.resources.map(r=>[r.id,r.capacity]));
 if(resources.size!==v.resources.length||new Set(v.rules.map(r=>r.offeringId)).size!==v.rules.length)return false;
 const within=(n:ResourceNeed)=>resources.has(n.resourceId)&&n.units<=resources.get(n.resourceId)!;
 return v.rules.every(r=>r.needs.every(within))&&v.occupied.every(within);
}
// Sweep the intersection of each occupied interval with the proposed interval.
// Half-open endpoints: release before acquisition at equal times. BigInt avoids
// overflow when many otherwise individually valid allocations overlap.
export function capacityAvailable(config:ResourceConfig,needs:readonly ResourceNeed[],range:TimeRange,existing:readonly ResourceUse[]):boolean{
 for(const n of needs){
  const cap=config.resources.find(r=>r.id===n.resourceId)?.capacity;
  if(cap===undefined||n.units>cap)return false;
  const points=new Map<string,bigint>();
  const add=(at:string,delta:bigint)=>points.set(at,(points.get(at)??BigInt(0))+delta);
  for(const u of [...config.occupied,...existing]){
   if(u.resourceId!==n.resourceId||u.range.start>=range.end||u.range.end<=range.start)continue;
   add(u.range.start>range.start?u.range.start:range.start,BigInt(u.units));
   add(u.range.end<range.end?u.range.end:range.end,-BigInt(u.units));
  }
  let total=BigInt(n.units);
  for(const at of [...points.keys()].sort()){
   total+=points.get(at)!;
   if(at<range.end&&total>BigInt(cap))return false;
  }
 }
 return true;
}
