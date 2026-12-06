// RN-04–06: trusted synthetic persistence boundary. No live provider or public route.
import {SyntheticBookingRepository} from "./booking-repository.ts";
import type {RepositorySnapshot,TransactionResult} from "./booking-repository.ts";
import type {Reservation} from "./reservations.ts";
import {denseArray} from "./intake.ts";
import {isInstant,isId} from "./contracts.ts";
type Batch=Readonly<{at:string;commands:readonly unknown[]}>;
type Policy=Readonly<{studioRevision:string;artistRevision:string}>;
type Addition=Reservation&Readonly<{policy:Policy}>;
export type PersistedHistory=Readonly<{seed:unknown;revision:number;batches:readonly Batch[]}>;
export type Commit=Readonly<{expected:number;at:string;commands:readonly unknown[];add:readonly Addition[];expire:readonly string[]}>;
export interface RootNetworkStore {
 load():Promise<PersistedHistory>;
 commit(change:Commit):Promise<boolean>;
}
const fail=(reason:string):TransactionResult=>({ok:false,reason});
const object=(v:unknown):v is Record<string,unknown>=>typeof v==="object"&&v!==null&&!Array.isArray(v);
// Only checkout and expiry in this batch. Payment and identity events require their own ledgers.
function supported(commands:unknown):commands is readonly unknown[]{
 return denseArray(commands)&&commands.length>0&&commands.every(c=>object(c)&&["instant","approval","expire"].includes(String(c.kind)));
}
export class PersistentBookingRepository {
 constructor(privateStore:RootNetworkStore,privatePolicies:Readonly<Record<string,Policy>>){
  this.store=privateStore;this.policies=structuredClone(privatePolicies);
 }
 private readonly store:RootNetworkStore;
 private readonly policies:Readonly<Record<string,Policy>>;
 private async restore(){
  const h=await this.store.load();
  if(!Number.isSafeInteger(h.revision)||h.revision<0||!denseArray(h.batches)||h.batches.length!==h.revision)throw new Error("INVALID_PERSISTED_HISTORY");
  const r=new SyntheticBookingRepository(h.seed);
  for(const b of h.batches){
   if(!object(b)||!isInstant(b.at)||!supported(b.commands))throw new Error("INVALID_PERSISTED_HISTORY");
   if(!r.transact(r.snapshot().revision,b.at,b.commands).ok)throw new Error("INVALID_PERSISTED_HISTORY");
  }
  return r;
 }
 async snapshot():Promise<RepositorySnapshot>{return (await this.restore()).snapshot();}
 async availableSessions(selection:unknown,now:string,window:unknown){return (await this.restore()).availableSessions(selection,now,window);}
 async transact(expected:unknown,now:string,commands:unknown):Promise<TransactionResult>{
  if(!supported(commands))return fail("PERSISTENCE_SCOPE_PENDING");
  const r=await this.restore(),before=r.snapshot();
  const result=r.transact(expected,now,commands);
  if(!result.ok)return result;
  const after=r.snapshot(),prior=new Map(before.ledger.reservations.map(x=>[x.id,x]));
  const add:Addition[]=[],expire:string[]=[];
  for(const x of after.ledger.reservations){
   const old=prior.get(x.id);
   if(!old){
    const p=this.policies[x.artistId];
    if(!p||!isId(p.artistRevision)||!isId(p.studioRevision))return fail("POLICY_VERSION_PENDING");
    if(x.status==="expired")return fail("PERSISTENCE_SCOPE_PENDING");
    add.push({...x,policy:p});
   }else if(old.status!==x.status){
    if(old.status!=="awaiting_deposit"||x.status!=="expired")return fail("PERSISTENCE_SCOPE_PENDING");
    expire.push(x.id);
   }
  }
  // Store commits revision, relational projections and replay journal together or none.
  // A stale CAS must be retried only after fresh engine validation.
  return await this.store.commit({expected:before.revision,at:now,commands:structuredClone(commands),add,expire})?result:fail("STALE_REPOSITORY");
 }
}
