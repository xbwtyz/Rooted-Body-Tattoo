// KG-08–09: synchronous, synthetic trusted server boundary, never a public handler.
// The raw engine, identity directory, passage and fixture verifier are private dependencies.
// No async I/O between final authorization and commit. Durable writers must revalidate
// within the same DB transaction; this class is NOT a hosted persistence adapter.
import {isId,isInstant} from "./contracts.ts";
import {decide} from "./authorization.ts";
import type {Principal} from "./authorization.ts";
import {reservationBooking} from "./reservations.ts";
import type {Reservation} from "./reservations.ts";
import {customerAppointmentProjection} from "./guest-access.ts";
import type {ManagementIntent} from "./guest-access.ts";
import type {SyntheticBookingRepository,TransactionResult} from "./booking-repository.ts";
import type {TrustedIdentityDirectory,IdentitySnapshot} from "./trusted-identity.ts";
import type {PrivatePassage} from "./private-passage.ts";
import {denseArray} from "./intake.ts";
import {checkoutContract,privateDepositReceipt} from "./sealed-vault.ts";
import {reservationFinancialProjection} from "./reservations.ts";
import {financialRecoveryProjection,reviewProposal} from "./balanced-harvest.ts";
import type {FinancialReviewProposal} from "./balanced-harvest.ts";
import {operationalDashboard,operationalCaseProjection} from "./keepers-ledger.ts";
import {financialStatement,consentFormReadiness,calendarReadiness,busyImportReadiness} from "./orchards-yield.ts";
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const copy=<T>(v:T):T=>structuredClone(v);
const fail=(reason:string):TransactionResult=>({ok:false,reason});
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const purposes=["booking-support","financial-reconciliation","deposit-waiver","refund-review"] as const;
type Purpose=typeof purposes[number];
export type OperationalGrant=Readonly<{id:string;accountId:string;bookingId:string;purpose:Purpose;issuedAt:string;expiresAt:string}>;
type Audit=Readonly<{at:string;actorAccountId:string;bookingId:string;purpose:Purpose;grantId:string;action:"read"|"waive"|"refund-review"|"reconciliation-review";bookingRevision:number;authorityRevision:number}>;
const purpose=(x:unknown):x is Purpose=>typeof x==="string"&&(purposes as readonly string[]).includes(x);
function validGrant(v:unknown):v is OperationalGrant{
 return obj(v)&&isId(v.id)&&isId(v.accountId)&&isId(v.bookingId)&&purpose(v.purpose)&&isInstant(v.issuedAt)&&isInstant(v.expiresAt)&&v.issuedAt<v.expiresAt;
}
type Actor=Extract<Principal,{kind:"customer"|"artist"|"management"}>;
type Stamp=Readonly<{booking:number;identity:number;passage:number}>;
type ReviewRecord=Readonly<{id:string;bookingId:string;accountId:string;grantId:string;at:string;bookingRevision:number;proposal:FinancialReviewProposal}>;
type Plan=Readonly<{command:Obj;grant?:OperationalGrant;actor:Actor}>;
type OperationsAudit=Readonly<{at:string;actorAccountId:string;purpose:"studio-operations"|"booking-support"|"studio-finance"|"artist-finance"|"studio-analytics"|"financial-reconciliation"|"refund-review";action:"dashboard-read"|"case-history-read"|"financial-statement-read"|"analytics-read"|"financial-review-read";
 cases:readonly Readonly<{bookingId:string;grantId:string}>[];bookingRevision:number;authorityRevision:number}>;
export class GuardianVines {
 private readonly engine:SyntheticBookingRepository;
 private readonly directory:TrustedIdentityDirectory;
 private readonly passage:PrivatePassage;
 private readonly grants:readonly OperationalGrant[];
 private audit:Audit[]=[];
 private reviews:ReviewRecord[]=[];
 private operationsAudit:OperationsAudit[]=[];
 constructor(engine:SyntheticBookingRepository,directory:TrustedIdentityDirectory,passage:PrivatePassage,grants:unknown){
  if(!denseArray(grants)||!grants.every(validGrant)||new Set(grants.map(g=>g.id)).size!==grants.length)
   throw new Error("INVALID_OPERATIONAL_GRANTS");
  this.engine=engine;this.directory=directory;this.passage=passage;this.grants=copy(grants);
 }
 // Private synthetic evidence only; not a staff notes feature or public log.
 operationsAuditSnapshot():readonly OperationsAudit[]{return copy(this.operationsAudit);}
 // Management capability permits aggregate operational counts, not identity rows.
 // Explicit fixed purpose, current verified session, and audit before release.
 dashboard(reference:unknown,why:unknown,now:string){
  if(why!=="studio-operations"||!this.validTime(now))return null;
  const s=this.stamp(),count=this.operationsAudit.length,p=this.actor(reference,now);
  if(!p||p.kind!=="management"||decide(p,"studio.dashboard.read",{kind:"studio"},now)!=="allow-intent"||!this.unchanged(s)||count!==this.operationsAudit.length)return null;
  const output=operationalDashboard(this.engine.operationalRows(now),this.directory.snapshot(),now);
  const final=this.actor(reference,now);
  if(!final||!same(p,final)||!this.unchanged(s)||count!==this.operationsAudit.length)return null;
  this.operationsAudit.push({at:now,actorAccountId:p.accountId,purpose:"studio-operations",action:"dashboard-read",cases:[],bookingRevision:s.booking,authorityRevision:s.identity});
  return copy(output);
 }
 // A live booking-support grant anchors the case. Other history for that
 // customer is visible ONLY when separately covered by live support grants.
 // No customer search, caller-selected customer ID, financial or contact data.
 operationalHistory(reference:unknown,id:unknown,why:unknown,now:string){
  if(why!=="booking-support"||!isId(id)||!this.validTime(now))return null;
  const s=this.stamp(),count=this.operationsAudit.length,p=this.actor(reference,now);
  if(!p||p.kind!=="management"||!this.grant(p,id,why,now)||!this.unchanged(s)||count!==this.operationsAudit.length)return null;
  const rows=this.engine.operationalRows(now),anchors=rows.filter(x=>x.id===id);
  if(anchors.length!==1)return null; // ambiguous record identity fails closed
  const anchor=anchors[0],state=this.directory.snapshot();
  if(!this.activeCustomer(anchor.customerId,state))return null;
  const scoped=rows.filter(x=>x.customerId===anchor.customerId&&rows.filter(y=>y.id===x.id).length===1)
   .flatMap(x=>{const grant=this.grant(p,x.id,why,now);return grant?[{row:x,grant}]:[];});
  const final=this.actor(reference,now);
  if(!final||!same(p,final)||!this.unchanged(s)||count!==this.operationsAudit.length||
   !scoped.every(x=>this.grant(final,x.row.id,why,now)?.id===x.grant.id))return null;
  const cases=scoped.map(x=>({bookingId:x.row.id,grantId:x.grant.id}));
  this.operationsAudit.push({at:now,actorAccountId:p.accountId,purpose:"booking-support",action:"case-history-read",cases,bookingRevision:s.booking,authorityRevision:s.identity});
  return copy({anchor:id,scope:"granted-cases-only" as const,cases:scoped.map(x=>operationalCaseProjection(x.row))});
 }
 // Studio aggregate or own active artist statement. No caller-selected artist.
 financeStatement(reference:unknown,why:unknown,now:string){
  if(!this.validTime(now)||(why!=="studio-finance"&&why!=="artist-finance"))return null;
  const s=this.stamp(),count=this.operationsAudit.length,p=this.actor(reference,now);
  if(!p||!this.unchanged(s)||count!==this.operationsAudit.length)return null;
  if(why==="studio-finance"){
   if(p.kind!=="management"||decide(p,"studio.finance.read",{kind:"studio"},now)!=="allow-intent")return null;
  }else if(p.kind!=="artist"||!this.activeArtist(p.artistId,this.directory.snapshot()))return null;
  const output=financialStatement(this.engine.snapshot().ledger,now,p.kind==="artist"?p.artistId:undefined);
  const final=this.actor(reference,now);
  if(!final||!same(p,final)||!this.unchanged(s)||count!==this.operationsAudit.length)return null;
  this.operationsAudit.push({at:now,actorAccountId:p.accountId,purpose:why,action:"financial-statement-read",cases:[],bookingRevision:s.booking,authorityRevision:s.identity});
  return copy(output);
 }
 analytics(reference:unknown,why:unknown,now:string){
  if(why!=="studio-analytics"||!this.validTime(now))return null;
  const s=this.stamp(),count=this.operationsAudit.length,p=this.actor(reference,now);
  if(!p||p.kind!=="management"||decide(p,"studio.dashboard.read",{kind:"studio"},now)!=="allow-intent"||!this.unchanged(s)||count!==this.operationsAudit.length)return null;
  const result=this.engine.lifecycleAnalytics(now),final=this.actor(reference,now);
  if(!result||!final||!same(p,final)||!this.unchanged(s)||count!==this.operationsAudit.length)return null;
  this.operationsAudit.push({at:now,actorAccountId:p.accountId,purpose:why,action:"analytics-read",cases:[],bookingRevision:s.booking,authorityRevision:s.identity});
  return copy(result);
 }
 // Review history belongs to the current case and purpose, never all staff cases.
 financialReviewHistory(reference:unknown,id:unknown,why:unknown,now:string){
  if(!isId(id)||!this.validTime(now)||(why!=="financial-reconciliation"&&why!=="refund-review"))return null;
  const s=this.stamp(),count=this.operationsAudit.length,reviewCount=this.reviews.length,p=this.actor(reference,now);
  const grant=p?this.grant(p,id,why,now):undefined;
  if(!p||p.kind!=="management"||!grant||!this.record(id)||!this.unchanged(s)||count!==this.operationsAudit.length||reviewCount!==this.reviews.length)return null;
  const kind=why==="refund-review"?"refund-review":"reconciliation-review";
  const output=this.reviews.filter(x=>x.bookingId===id&&x.proposal.kind===kind).map(x=>({at:x.at,proposal:copy(x.proposal),status:"policy-pending" as const}));
  const final=this.actor(reference,now);
  if(!final||!same(p,final)||this.grant(final,id,why,now)?.id!==grant.id||!this.unchanged(s)||count!==this.operationsAudit.length||reviewCount!==this.reviews.length)return null;
  this.operationsAudit.push({at:now,actorAccountId:p.accountId,purpose:why,action:"financial-review-read",cases:[{bookingId:id,grantId:grant.id}],bookingRevision:s.booking,authorityRevision:s.identity});
  return copy(output);
 }
 // No legal signature or sensitive guest action. Reuse qualified appointment access.
 consentReadiness(reference:unknown,id:unknown,now:string){
  const s=this.stamp();
  if(!this.appointment(reference,id,now)||!this.unchanged(s))return null;
  const r=this.record(id);
  return r&&this.unchanged(s)?consentFormReadiness(r):null;
 }
 // Own artist only. No external event details, calendar credentials or mutation.
 calendarPlan(reference:unknown,now:string){
  if(!this.validTime(now))return null;
  const s=this.stamp(),p=this.actor(reference,now);
  if(!p||p.kind!=="artist"||!this.activeArtist(p.artistId,this.directory.snapshot())||!this.unchanged(s))return null;
  const result=calendarReadiness(this.engine.snapshot().ledger,p.artistId);
  const final=this.actor(reference,now);
  return final&&same(p,final)&&this.unchanged(s)?result:null;
 }
 calendarBusyPreview(reference:unknown,range:unknown,now:string){
  if(!this.validTime(now))return null;
  let input:unknown;try{input=copy(range);}catch{return null;}
  const s=this.stamp(),p=this.actor(reference,now);
  if(!p||p.kind!=="artist"||!this.activeArtist(p.artistId,this.directory.snapshot())||!this.unchanged(s))return null;
  const result=busyImportReadiness(this.engine.snapshot().ledger,p.artistId,input),final=this.actor(reference,now);
  return final&&same(p,final)&&this.unchanged(s)?result:null;
 }
 // Private evidence inspection only. No audit/directory records exposed to visitors.
 auditSnapshot():readonly Audit[]{return copy(this.audit);}
 private stamp():Stamp{return {booking:this.engine.snapshot().revision,identity:this.directory.snapshot().revision,passage:this.passage.snapshot().revision};}
 private unchanged(s:Stamp){return same(s,this.stamp());}
 private validTime(now:unknown):now is string{
  return isInstant(now)&&now>=this.engine.snapshot().now&&now>=this.directory.snapshot().now&&now>=this.passage.snapshot().now;
 }
 private actor(ref:unknown,now:string):Actor|null{
  if(!isId(ref)||!this.validTime(now))return null;
  const p=this.directory.resolve(ref,now);
  return p&&(p.kind==="customer"||p.kind==="artist"||p.kind==="management")&&p.status==="active"?p:null;
 }
 private activeCustomer(id:unknown,state:IdentitySnapshot){
  const c=state.customers.find(x=>x.id===id);
  if(!c)return null;
  if(c.accountId!==null&&!state.accounts.some(a=>a.id===c.accountId&&a.status==="active"&&a.binding.kind==="customer"&&a.binding.customerId===c.id))return null;
  return c;
 }
 private customerActor(p:Actor,state:IdentitySnapshot){
  if(p.kind!=="customer")return null;
  const c=this.activeCustomer(p.customerId,state);
  // Newly linked identity cannot be silently inserted into the immutable booking seed.
  const base=this.engine.snapshot().access.customers.find(x=>x.id===p.customerId);
  return c&&base&&c.accountId===p.accountId&&base.accountId===p.accountId&&base.email===c.email?c:null;
 }
 private activeArtist(id:unknown,state:IdentitySnapshot){
  const a=state.artists.find(x=>x.id===id&&x.status==="active");
  return a&&state.accounts.some(x=>x.id===a.accountId&&x.status==="active"&&x.binding.kind==="artist"&&x.binding.artistId===a.id)?a:null;
 }
 private grant(p:Actor,id:unknown,why:unknown,now:string){
  if(p.kind!=="management"||!isId(id)||!purpose(why))return undefined;
  return this.grants.find(g=>g.accountId===p.accountId&&g.bookingId===id&&g.purpose===why&&g.issuedAt<=now&&now<g.expiresAt);
 }
 private record(id:unknown):Reservation|undefined{return this.engine.snapshot().ledger.reservations.find(r=>r.id===id);}
 private view(r:Reservation,now:string){
  const p=customerAppointmentProjection(r);
  return r.status==="awaiting_deposit"&&r.hold&&now>=r.hold.range.end?{...p,status:"expired" as const,holdExpiresAt:null}:p;
 }
 private bookingOnly(r:Reservation,now:string){
  const v=this.view(r,now);
  return {id:v.id,artistId:v.artistId,status:v.status,mode:v.mode,session:v.session,holdExpiresAt:v.holdExpiresAt};
 }
 // Only explicit action fields are copied into commands. Caller-supplied actor,
 // customer, principal, role, staff/system event and grant fields are never used.
 private plan(ref:unknown,input:Obj,now:string):Plan|null{
  const p=this.actor(ref,now);if(!p)return null;
  const state=this.directory.snapshot();
  if(input.kind==="instant"||input.kind==="approval"){
   const c=this.customerActor(p,state);
   if(!c||!obj(input.input))return null;
   if(input.kind==="instant"){
    if(!obj(input.input.selection)||!this.activeArtist(input.input.selection.artistId,state))return null;
    return {actor:p,command:{kind:"instant",actor:{kind:"account",accountId:c.accountId},customerId:c.id,input:copy(input.input)}};
   }
   const target=this.engine.authorizationTarget(input.input.requestId);
   if(!target||target.customerId!==c.id||!this.activeArtist(target.artistId,state))return null;
   return {actor:p,command:{kind:"approval",actor:{kind:"account",accountId:c.accountId},input:copy(input.input)}};
  }
  if(!isId(input.bookingId))return null;
  const r=this.record(input.bookingId);if(!r)return null;
  if(input.kind==="retry"||input.kind==="accept-price"){
   const c=this.customerActor(p,state);if(!c||c.id!==r.customerId)return null;
   if(input.kind==="retry"&&!this.activeArtist(r.artistId,state))return null;
   return {actor:p,command:input.kind==="retry"?{kind:"retry",bookingId:r.id,actor:{kind:"account",accountId:c.accountId}}:
    {kind:"accept-price",bookingId:r.id,actor:{kind:"account",accountId:c.accountId},acceptance:copy(input.acceptance)}};
  }
  if(input.kind==="propose-price"){
   if(p.kind!=="artist"||decide(p,"artist.pricing.edit",{kind:"artist",artist:this.activeArtist(r.artistId,state)},now)!=="allow-intent")return null;
   return {actor:p,command:{kind:"propose-price",bookingId:r.id,principal:p,proposal:copy(input.proposal)}};
  }
  if(input.kind==="waive"){
   const g=this.grant(p,r.id,"deposit-waiver",now);
   if(!g||!this.activeArtist(r.artistId,state))return null;
   return {actor:p,grant:g,command:{kind:"waive",bookingId:r.id,principal:p,reason:copy(input.reason)}};
  }
  return null;
 }
 // Single request, synchronous synthetic CAS. The public caller never selects
 // a repository actor or system command. Guest mutations remain step-up gated.
 transact(expected:unknown,now:string,reference:unknown,request:unknown):TransactionResult{
  if(!this.validTime(now)||!obj(request))return fail("DENIED");
  const s=this.stamp();if(expected!==s.booking)return fail("STALE_REPOSITORY");
  let input:Obj,plan:Plan|null;
  try{input=copy(request);plan=this.plan(reference,input,now);}catch{return fail("DENIED");}
  if(!plan||!this.unchanged(s))return fail("DENIED");
  const authorized=plan;
  const result=this.engine.transact(expected,now,[authorized.command],()=>{
   // Re-query trusted session and live directory, not a previously issued principal.
   const next=this.plan(reference,input,now);
   return next!==null&&same(next,authorized)&&this.unchanged(s);
  });
  if(result.ok&&authorized.grant&&authorized.actor.kind==="management"){
   this.audit.push({at:now,actorAccountId:authorized.actor.accountId,bookingId:authorized.grant.bookingId,
    purpose:authorized.grant.purpose,grantId:authorized.grant.id,action:"waive",bookingRevision:result.revision,authorityRevision:s.identity});
  }
  return result;
 }
 // Account/artist appointment read, authoritative record only.
 appointment(reference:unknown,id:unknown,now:string){
  if(!isId(id)||!this.validTime(now))return null;
  const s=this.stamp(),p=this.actor(reference,now),r=this.record(id);
  if(!p||!r||!this.unchanged(s))return null;
  const state=this.directory.snapshot(),customer=this.activeCustomer(r.customerId,state),artist=this.activeArtist(r.artistId,state);
  if(p.kind==="customer"&&this.customerActor(p,state)?.id!==r.customerId)return null;
  if(p.kind!=="customer"&&p.kind!=="artist")return null;
  if(decide(p,"booking.read",{kind:"booking",booking:reservationBooking(r),customer,artist},now)!=="allow-intent")return null;
  return this.unchanged(s)?copy(this.view(r,now)):null;
 }
 guestAppointment(reference:unknown,id:unknown,now:string){
  if(!isId(id)||!this.validTime(now))return null;
  const s=this.stamp(),gate=this.passage.authorize(reference,id,"view",now),r=this.record(id);
  if(gate.kind!=="allowed"||!r||gate.context.customer.id!==r.customerId||!this.unchanged(s))return null;
  const current=this.activeCustomer(r.customerId,this.directory.snapshot());
  if(!current||current.email!==gate.context.customer.email||
   decide(gate.context.principal,"booking.read",{kind:"booking",booking:reservationBooking(r),customer:current},now)!=="allow-intent")return null;
  return this.unchanged(s)?copy(this.view(r,now)):null;
 }
 // Checkout contract requires a live account and active artist; guest sensitive actions stay gated.
 checkout(reference:unknown,id:unknown,now:string){
  if(!isId(id)||!this.validTime(now))return null;
  const s=this.stamp(),p=this.actor(reference,now),r=this.record(id);
  if(!p||p.kind!=="customer"||!r||!this.unchanged(s))return null;
  const state=this.directory.snapshot();
  if(this.customerActor(p,state)?.id!==r.customerId||!this.activeArtist(r.artistId,state)||!this.unchanged(s))return null;
  const result=checkoutContract(r,now,this.engine.snapshot().ledger.receipts);
  return this.unchanged(s)?result:null;
 }
 // Account-only restart advisory. Guest sensitive actions remain gated.
 restartEligibility(reference:unknown,id:unknown,now:string){
  if(!isId(id)||!this.validTime(now))return null;
  const s=this.stamp(),p=this.actor(reference,now),r=this.record(id);
  if(!p||p.kind!=="customer"||!r||!this.unchanged(s))return null;
  const state=this.directory.snapshot();
  if(this.customerActor(p,state)?.id!==r.customerId||!this.activeArtist(r.artistId,state)||!this.unchanged(s))return null;
  const result=this.engine.restartEligibility({kind:"account",accountId:p.accountId},id,now);
  return this.unchanged(s)?result:null;
 }
 // Receipt access is customer-only. A verified guest view can read its own credited
 // deposit, but cannot initiate any payment, retry or other sensitive action here.
 depositReceipt(reference:unknown,id:unknown,now:string){
  if(!isId(id)||!this.validTime(now))return null;
  const s=this.stamp(),p=this.actor(reference,now),r=this.record(id);
  if(!p||p.kind!=="customer"||!r||!this.unchanged(s)||this.customerActor(p,this.directory.snapshot())?.id!==r.customerId)return null;
  const result=privateDepositReceipt(r,this.engine.snapshot().ledger.receipts);
  return this.unchanged(s)?result:null;
 }
 guestDepositReceipt(reference:unknown,id:unknown,now:string){
  if(!isId(id)||!this.validTime(now))return null;
  const s=this.stamp();
  if(!this.guestAppointment(reference,id,now)||!this.unchanged(s))return null;
  const r=this.record(id);
  const result=r?privateDepositReceipt(r,this.engine.snapshot().ledger.receipts):null;
  return this.unchanged(s)?result:null;
 }
 history(reference:unknown,now:string){
  if(!this.validTime(now))return [];
  const s=this.stamp(),p=this.actor(reference,now);
  if(!p||p.kind!=="customer"||!this.customerActor(p,this.directory.snapshot())||!this.unchanged(s))return [];
  const result=this.engine.customerHistory({kind:"account",accountId:p.accountId},now);
  return this.unchanged(s)?copy(result):[];
 }
 artistQueue(reference:unknown,now:string){
  if(!this.validTime(now))return [];
  const s=this.stamp(),p=this.actor(reference,now);
  if(!p||p.kind!=="artist"||!this.unchanged(s))return [];
  const artist=this.activeArtist(p.artistId,this.directory.snapshot());if(!artist)return [];
  const result=this.engine.artistQueue(p,artist,now);
  return this.unchanged(s)?copy(result):[];
 }
 changeIntent(reference:unknown,id:unknown,action:ManagementIntent,now:string){
  if(!this.validTime(now)||!isId(id)||!["cancel","reschedule","balance"].includes(action))return "denied";
  const s=this.stamp(),p=this.actor(reference,now),r=this.record(id);
  if(!p||p.kind!=="customer"||!r||this.customerActor(p,this.directory.snapshot())?.id!==r.customerId||!this.unchanged(s))return "denied";
  const result=this.engine.changeIntent({kind:"account",accountId:p.accountId},id,action,now);
  return this.unchanged(s)?result:"denied";
 }
 // Private synthetic intent evidence. Never a customer projection or a provider
 // instruction. Kept in memory until separately approved durable workflow.
 reviewSnapshot():readonly ReviewRecord[]{return copy(this.reviews);}
 // A separate case-scoped refund-review grant is required for a refund request.
 // Reconciliation grants authorize review only, never resolution. No financial
 // state is mutated, no refund eligibility inferred, no slot reclaimed.
 financialReview(expected:unknown,now:string,reference:unknown,request:unknown){
  const deny=()=>({ok:false as const,reason:"DENIED"});
  if(!this.validTime(now)||!obj(request))return deny();
  let input:Obj;
  try{input=copy(request);}catch{return deny();}
  const kind=input.kind;
  if((kind!=="refund-review"&&kind!=="reconciliation-review")||!isId(input.id)||!isId(input.bookingId)||
   Object.keys(input).some(k=>!["kind","id","bookingId","amount"].includes(k)))return deny();
  const id=input.id,bookingId=input.bookingId,why=kind==="refund-review"?"refund-review":"financial-reconciliation";
  const stamp=this.stamp(),reviewCount=this.reviews.length;
  if(expected!==stamp.booking)return {ok:false as const,reason:"STALE_REPOSITORY"};
  const p=this.actor(reference,now),r=this.record(bookingId),g=p?this.grant(p,bookingId,why,now):undefined;
  if(!p||p.kind!=="management"||!r||!g||!this.unchanged(stamp)||reviewCount!==this.reviews.length)return deny();
  const proposal=reviewProposal(r,this.engine.snapshot().ledger.receipts,kind,input.amount);
  if(!proposal)return deny();
  const second=this.actor(reference,now),secondGrant=second?this.grant(second,bookingId,why,now):undefined;
  if(!second||second.kind!=="management"||second.accountId!==p.accountId||secondGrant?.id!==g.id||
   !this.unchanged(stamp)||reviewCount!==this.reviews.length)return deny();
  const prior=this.reviews.find(x=>x.id===id);
  if(prior){
   if(prior.bookingId!==bookingId||prior.accountId!==p.accountId||prior.grantId!==g.id||
    prior.bookingRevision!==stamp.booking||!same(prior.proposal,proposal))return deny();
   return {ok:true as const,status:"policy-pending" as const,recorded:false};
  }
  this.reviews.push({id,bookingId,accountId:p.accountId,grantId:g.id,at:now,bookingRevision:stamp.booking,proposal:copy(proposal)});
  this.audit.push({at:now,actorAccountId:p.accountId,bookingId,purpose:why,grantId:g.id,action:kind,
   bookingRevision:stamp.booking,authorityRevision:stamp.identity});
  return {ok:true as const,status:"policy-pending" as const,recorded:true};
 }
 // Case-bound recovery projection, audited separately from ordinary reads.
 financialRecovery(reference:unknown,id:unknown,now:string){
  if(!this.validTime(now)||!isId(id))return null;
  const s=this.stamp(),p=this.actor(reference,now),r=this.record(id);
  const g=p?this.grant(p,id,"financial-reconciliation",now):undefined;
  if(!p||p.kind!=="management"||!g||!r||!this.unchanged(s))return null;
  const result=financialRecoveryProjection(r,this.engine.snapshot().ledger.receipts);
  if(!this.unchanged(s))return null;
  this.audit.push({at:now,actorAccountId:p.accountId,bookingId:id,purpose:"financial-reconciliation",grantId:g.id,
   action:"read",bookingRevision:s.booking,authorityRevision:s.identity});
  return copy(result);
 }
 // Purpose-bound, case-bound, expiring private operational grant. Read only,
 // audit before returning. No broad list, intake, reference or raw payment event.
 operationalRead(reference:unknown,id:unknown,why:unknown,now:string){
  if(!this.validTime(now)||!isId(id)||(why!=="booking-support"&&why!=="financial-reconciliation"))return null;
  const s=this.stamp(),p=this.actor(reference,now),r=this.record(id);
  const g=p?this.grant(p,id,why,now):undefined;
  if(!p||p.kind!=="management"||!g||!r||!this.unchanged(s))return null;
  const output=why==="booking-support"?this.bookingOnly(r,now):{id:r.id,artistId:r.artistId,status:this.view(r,now).status,
   ...reservationFinancialProjection(r)};
  if(!this.unchanged(s))return null;
  this.audit.push({at:now,actorAccountId:p.accountId,bookingId:r.id,purpose:why,grantId:g.id,action:"read",bookingRevision:s.booking,authorityRevision:s.identity});
  return copy(output);
 }
}
