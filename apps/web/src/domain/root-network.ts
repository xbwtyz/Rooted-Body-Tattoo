// RN-04–06: trusted synthetic persistence boundary. No live provider or public route.
import {SyntheticBookingRepository} from "./booking-repository.ts";
import type {RepositorySnapshot,TransactionResult} from "./booking-repository.ts";
import type {Reservation} from "./reservations.ts";
import type {PaymentReceipt} from "./payment-events.ts";
import {denseArray} from "./intake.ts";
import {isInstant,isId} from "./contracts.ts";
type Batch=Readonly<{at:string;commands:readonly unknown[]}>;
type Policy=Readonly<{studioRevision:string;artistRevision:string}>;
type Addition=Reservation&Readonly<{policy:Policy}>;
export type PersistedHistory=Readonly<{seed:unknown;revision:number;batches:readonly Batch[]}>;
export type Commit=Readonly<{expected:number;at:string;commands:readonly unknown[];add:readonly Addition[];expire:readonly string[]}>;
export type FinancialCommit=Commit&Readonly<{updates:readonly Reservation[];receipts:readonly PaymentReceipt[]}>;
export type VerifiedCheckpoint=Readonly<{seed:unknown;revision:number;snapshot:RepositorySnapshot}>;
export interface RootNetworkStore {
 load():Promise<PersistedHistory>;
 commit(change:Commit):Promise<boolean>;
 commitFinancial?(change:FinancialCommit):Promise<boolean>;
 // Private store only; null means missing, stale or failed integrity verification.
 loadCheckpoint?():Promise<VerifiedCheckpoint|null>;
 commitCheckpoint?(change:FinancialCommit,snapshot:RepositorySnapshot):Promise<boolean>;
}
const fail=(reason:string):TransactionResult=>({ok:false,reason});
const object=(v:unknown):v is Record<string,unknown>=>typeof v==="object"&&v!==null&&!Array.isArray(v);
// Financial commands are single-command transactions in this first persistence adapter.
// Existing checkout/expiry batches remain supported. Guest grant mutations stay gated.
const financialKinds=["verified-event","retry","waive","propose-price","accept-price"];
function supported(commands:unknown,finance:boolean):commands is readonly unknown[]{
 if(!denseArray(commands)||commands.length===0||!commands.every(object))return false;
 return commands.every(c=>["instant","approval","expire"].includes(String(c.kind)))||
  (finance&&commands.length===1&&financialKinds.includes(String(commands[0].kind)));
}
export class PersistentBookingRepository {
 constructor(privateStore:RootNetworkStore,privatePolicies:Readonly<Record<string,Policy>>){
  this.store=privateStore;this.policies=structuredClone(privatePolicies);
 }
 private readonly store:RootNetworkStore;
 private readonly policies:Readonly<Record<string,Policy>>;
 private async restore(){
  if(this.store.loadCheckpoint&&this.store.commitCheckpoint){
   const c=await this.store.loadCheckpoint();
   if(c&&c.revision===c.snapshot?.revision){
    try{return SyntheticBookingRepository.restoreCheckpoint(c.seed,c.snapshot);}
    catch{ /* structurally invalid trusted cache: use immutable journal instead */ }
   }
  }
  const h=await this.store.load();
  if(!Number.isSafeInteger(h.revision)||h.revision<0||!denseArray(h.batches)||h.batches.length!==h.revision)throw new Error("INVALID_PERSISTED_HISTORY");
  const r=new SyntheticBookingRepository(h.seed);
  for(const b of h.batches){
   if(!object(b)||!isInstant(b.at)||!supported(b.commands,!!this.store.commitFinancial))throw new Error("INVALID_PERSISTED_HISTORY");
   if(!r.transact(r.snapshot().revision,b.at,b.commands).ok)throw new Error("INVALID_PERSISTED_HISTORY");
  }
  return r;
 }
 async snapshot():Promise<RepositorySnapshot>{return (await this.restore()).snapshot();}
 async availableSessions(selection:unknown,now:string,window:unknown){return (await this.restore()).availableSessions(selection,now,window);}
 async transact(expected:unknown,now:string,commands:unknown):Promise<TransactionResult>{
  // Snapshot the trusted command batch before the first asynchronous store read.
  // A caller mutating an object while I/O is pending must not silently change
  // the admitted command or the durable replay journal.
  let admitted:unknown;
  try{admitted=structuredClone(commands);}catch{return fail("PERSISTENCE_SCOPE_PENDING");}
  if(!supported(admitted,!!this.store.commitFinancial))return fail("PERSISTENCE_SCOPE_PENDING");
  const r=await this.restore(),before=r.snapshot();
  const result=r.transact(expected,now,admitted);
  if(!result.ok)return result;
  const after=r.snapshot(),prior=new Map(before.ledger.reservations.map(x=>[x.id,x]));
  const add:Addition[]=[],expire:string[]=[],updates:Reservation[]=[];
  for(const x of after.ledger.reservations){
   const old=prior.get(x.id);
   if(!old){
    const p=this.policies[x.artistId];
    if(!p||!isId(p.artistRevision)||!isId(p.studioRevision))return fail("POLICY_VERSION_PENDING");
    if(x.status==="expired")return fail("PERSISTENCE_SCOPE_PENDING");
    add.push({...x,policy:p});
   }else if(JSON.stringify(old)!==JSON.stringify(x)){
    if(old.status==="awaiting_deposit"&&x.status==="expired")expire.push(x.id);
    if(this.store.commitFinancial)updates.push(x);
    else if(old.status!==x.status&&!(old.status==="awaiting_deposit"&&x.status==="expired"))return fail("PERSISTENCE_SCOPE_PENDING");
   }
  }
  // Store commits revision, relational projections and replay journal together or none.
  // A stale CAS must be retried only after fresh engine validation.
  const change:Commit={expected:before.revision,at:now,commands:structuredClone(admitted),add,expire};
  const receipts=after.ledger.receipts.slice(before.ledger.receipts.length);
  const committed=this.store.commitCheckpoint&&this.store.loadCheckpoint
   ?await this.store.commitCheckpoint({...change,updates,receipts},after)
   :this.store.commitFinancial
   ?await this.store.commitFinancial({...change,updates,receipts})
   :await this.store.commit(change);
  return committed?result:fail("STALE_REPOSITORY");
 }
}
