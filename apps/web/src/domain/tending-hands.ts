// LC-07–09: synthetic consultation, shared capacity and own-appointment workspace.
// Private in-memory ports only. Never expose fixture references as authentication.
import {isId,isInstant,isMoney,isTimeRange} from "./contracts.ts";
import type {Money,TimeRange,Customer} from "./contracts.ts";
import type {Principal} from "./authorization.ts";
import {decide} from "./authorization.ts";
import {artistQueueSummary,isAppointmentRequest,reviewRequest,issueOffer,acceptOffer,submitRequest} from "./requests.ts";
import type {AppointmentRequest,RequestResult} from "./requests.ts";
import {isResourceConfig,capacityAvailable} from "./resources.ts";
import type {ResourceConfig,ResourceUse} from "./resources.ts";
import {reservationBooking,reservationOccupancy} from "./reservations.ts";
import {hasUnresolvedCollection} from "./payment-events.ts";
import {checkoutContract,privateDepositReceipt} from "./sealed-vault.ts";
import {requestNotices,appointmentNotices,stageNotices,notificationDefaults,isCourtesy,recipientEligible,revalidateScheduledNotices,optionalDefaults,isOptionalChoices,optionalMessagePlan} from "./whispering-vines.ts";
import type {Outbox,TemplateSettings,OptionalSettings} from "./whispering-vines.ts";
import type {SyntheticReservationLedger,Reservation} from "./reservations.ts";
import {customerAppointmentProjection,appointmentIntent} from "./guest-access.ts";
import type {ChangePolicy} from "./guest-access.ts";
import {PrivatePassage} from "./private-passage.ts";
import type {GuestProof} from "./private-passage.ts";
import {recoveryDeliveryDraft,recoveryDeliveryEligibility,simulateRecoveryDelivery,recoveryAuditProjection,consentDefault,isCommunicationConsent,communicationEligibility} from "./secret-petals.ts";
import type {RecoveryDelivery,CommunicationConsent} from "./secret-petals.ts";
import {operationalRows,operationalDashboard,operationalCaseProjection} from "./keepers-ledger.ts";
import type {OperationalGrant} from "./guardian-vines.ts";
import {financialStatement,lifecycleAnalytics} from "./orchards-yield.ts";
import type {TrustedIdentityDirectory} from "./trusted-identity.ts";
import type {TimeGarden,BookingTimeRecord} from "./time-garden.ts";
import type {OccupiedInterval} from "./calendar.ts";
import {denseArray,isIntakeConfig} from "./intake.ts";
import type {IntakeConfig} from "./intake.ts";
import {resolveBookingLink,availabilityForOffering,isBookingCatalog,revalidateOfferingCandidate} from "./offerings.ts";
import type {BookingCatalog,PublicBookingPage} from "./offerings.ts";
import type {Money as VisitorMoney} from "./contracts.ts";
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
const copy=<T>(v:T):T=>structuredClone(v);
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const fail=(reason:string)=>({ok:false as const,reason});
type Success=Readonly<{ok:true;revision:number}>;
type VisitorFixture=Readonly<{verifyGuest:(reference:unknown,now:string)=>string|null;claimReference:string;accountId:string;changePolicies:readonly ChangePolicy[]}>;
type GuestWorkspace={passage:PrivatePassage;proofs:Map<string,GuestProof>;sessionReference:string|null;delivery:readonly RecoveryDelivery[]};
const recoveryAck=()=>({accepted:true as const,message:"If access is available, recovery instructions will be sent."});
type Result=Success|Readonly<{ok:false;reason:string}>;
const positive=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>0;
function occupied(t:BookingTimeRecord):OccupiedInterval[]{
 const artistId=t.catalog.artist.id;
 return [...t.appointments.map(a=>({artistId,kind:"confirmed" as const,range:a.occupied})),...t.busy.map(b=>({artistId,kind:"external-busy" as const,range:b.range}))];
}
function liveRequestStatus(r:AppointmentRequest,now:string){
 return r.status==="approved_offer"&&r.offer&&now>=r.offer.expiresAt?"expired" as const:r.status;
}
function allocationsFit(config:ResourceConfig){
 return config.occupied.every((u,i)=>capacityAvailable({...config,occupied:[]},[u],u.range,config.occupied.filter((_,j)=>i!==j)));
}
function requestView(r:AppointmentRequest,now:string){
 return {id:r.id,status:liveRequestStatus(r,now),revision:r.revision,preferred:copy(r.preferred),durationMinutes:r.selection.duration.minutes,
  intake:r.intake.answers.map(a=>({fieldId:a.fieldId,value:copy(a.value)})),referenceCount:r.intake.references.length,
  offer:r.offer?{id:r.offer.id,price:copy(r.offer.price),session:copy(r.offer.candidate.session),durationMinutes:r.offer.selection.duration.minutes,expiresAt:r.offer.expiresAt,acceptedAt:r.offer.acceptedAt}:null};
}
export class TendingHands {
 private requests:AppointmentRequest[];
 private resources:ResourceConfig;
 private ledger:SyntheticReservationLedger;
 private revision=0;
 private clock:string;
 private readonly directory:TrustedIdentityDirectory;
 private readonly time:TimeGarden;
 private readonly offeringOwners:Readonly<Record<string,string>>;
 private readonly visitorIntake:readonly IntakeConfig[];
 private readonly visitorFixture?:VisitorFixture;
 private readonly guestWorkspaces=new Map<string,GuestWorkspace>();
 private outbox:Outbox=[];
 private templates:TemplateSettings=notificationDefaults;
 private optionalMessages:OptionalSettings=optionalDefaults;
 private communicationConsents=new Map<string,CommunicationConsent>();
 private reportAudit:Readonly<{at:string;accountId:string;purpose:"studio-operations-and-finance";workspaceRevision:number;identityRevision:number;ledgerRevision:number}>[]=[];
 private artistStatementAudit:Readonly<{at:string;accountId:string;artistId:string;purpose:"artist-finance";workspaceRevision:number;identityRevision:number;ledgerRevision:number}>[]=[];
 private readonly caseGrants:readonly OperationalGrant[];
 private caseAudit:Readonly<{at:string;accountId:string;purpose:"booking-support";cases:readonly Readonly<{bookingId:string;grantId:string}>[];workspaceRevision:number;identityRevision:number;ledgerRevision:number}>[]=[];
 private changes:{id:string;bookingId:string;customerId:string;action:"cancel"|"reschedule";at:string}[]=[];
 constructor(directory:TrustedIdentityDirectory,time:TimeGarden,ledger:SyntheticReservationLedger,requests:unknown,resources:unknown,offeringOwners:Readonly<Record<string,string>>,now:string,visitorIntake:readonly IntakeConfig[]=[],visitorFixture?:VisitorFixture,caseGrants:readonly OperationalGrant[]=[]){
  if(!isInstant(now)||!denseArray(requests)||!requests.every(isAppointmentRequest)||new Set(requests.map(r=>r.id)).size!==requests.length||
   !isResourceConfig(resources)||!allocationsFit(resources)||!resources.rules.every(r=>Object.hasOwn(offeringOwners,r.offeringId))||now<directory.snapshot().now||now<ledger.snapshot().now||
   !requests.every(r=>r.updatedAt<=now&&offeringOwners[r.selection.offeringId]===r.artistId&&directory.snapshot().customers.some(c=>c.id===r.customerId)))throw Error("INVALID_TENDING_SEED");
  if(!denseArray(visitorIntake)||!visitorIntake.every(isIntakeConfig)||new Set(visitorIntake.map(c=>c.artistId)).size!==visitorIntake.length||!visitorIntake.every(c=>Object.values(offeringOwners).includes(c.artistId)))throw Error("INVALID_VISITOR_INTAKE_SEED");
  if(!denseArray(caseGrants)||!caseGrants.every(g=>obj(g)&&isId(g.id)&&isId(g.accountId)&&isId(g.bookingId)&&g.purpose==="booking-support"&&isInstant(g.issuedAt)&&isInstant(g.expiresAt)&&g.issuedAt<g.expiresAt)||new Set(caseGrants.map(g=>g.id)).size!==caseGrants.length)throw Error("INVALID_CASE_GRANTS");
  this.caseGrants=copy(caseGrants);
  this.visitorIntake=copy(visitorIntake);this.visitorFixture=visitorFixture;
  this.directory=directory;this.time=time;this.ledger=ledger.fork();this.requests=copy(requests);this.resources=copy(resources);this.offeringOwners=copy(offeringOwners);this.clock=now;
 }
 private stamp(){return {revision:this.revision,authority:this.directory.snapshot().revision,ledger:this.ledger.snapshot().revision};}
 private actor(reference:unknown,now:string){
  if(!isId(reference)||!isInstant(now)||now<this.clock)return null;
  const s=this.stamp(),p=this.directory.resolve(reference,now);
  return p&&same(s,this.stamp())?p:null;
 }
 private check(expected:unknown,now:string){
  return !isInstant(now)||now<this.clock?"INVALID_TIME":expected!==this.revision||this.revision===Number.MAX_SAFE_INTEGER?"STALE_WORKSPACE":null;
 }
 private live(reference:unknown,artistId:string,now:string){
  const p=this.actor(reference,now),t=this.time.trustedRecord(artistId,now);
  if(!p||!t||p.kind!=="artist"||decide(p,"artist.profile.edit",{kind:"artist",artist:t.catalog.artist},now)!=="allow-intent")return null;
  return {p,t};
 }
 // Settings need current artist authority/catalog, not occupied-range conflict
 // computation. Keep the same second verified actor and ownership predicate.
 private settingsArtist(reference:unknown,artistId:string,now:string){
  const p=this.actor(reference,now),catalog=this.time.trustedCatalog(artistId,now);
  return p?.kind==="artist"&&catalog&&decide(p,"artist.profile.edit",{kind:"artist",artist:catalog.artist},now)==="allow-intent"?p:null;
 }
 private customer(reference:unknown,customerId:string,now:string){
  const p=this.actor(reference,now),c=this.directory.snapshot().customers.find(x=>x.id===customerId);
  return p?.kind==="customer"&&c&&c.accountId===p.accountId&&p.customerId===c.id?{p,c}:null;
 }
 private manager(reference:unknown,now:string){const p=this.actor(reference,now);return p?.kind==="management"&&p.status==="active"?p:null;}
 // Read-only previews for the actual recipient only; no global management
 // mailbox and no guest-sensitive actions. Delivery remains an internal port.
 notificationView(reference:unknown,now:string){
  const stamp=this.stamp(),p=this.actor(reference,now),identity=this.directory.snapshot();
  if(!p||!same(stamp,this.stamp())||(p.kind!=="customer"&&p.kind!=="artist"))return [];
  const id=p.kind==="customer"?p.customerId:p.artistId;
  const current=revalidateScheduledNotices(this.outbox,this.ledger.snapshot().reservations.map(reservationBooking),now);
  return copy(current.filter(x=>x.notice.recipient.kind===p.kind&&x.notice.recipient.id===id&&recipientEligible(x.notice,identity)).map(x=>({
   kind:x.notice.kind,bookingId:x.notice.bookingId,at:x.notice.at,rendered:x.rendered,state:x.state,
   ...(x.notice.dueAt?{dueAt:x.notice.dueAt}:{}),...(x.suppression?{suppression:x.suppression}:{})
  })));
 }
 // Role-scoped settings; no global message history or other artist's choices.
 notificationSettings(reference:unknown,now:string){
  const stamp=this.stamp(),p=this.actor(reference,now);
  if(!p||!same(stamp,this.stamp()))return null;
  if(p.kind==="management")return copy({revision:this.revision,artistId:null,courtesy:this.templates.studio,optional:this.optionalMessages.studio});
  if(p.kind!=="artist"||!same(p,this.settingsArtist(reference,p.artistId,now))||!same(stamp,this.stamp()))return null;
  return copy({revision:this.revision,artistId:p.artistId,
   courtesy:Object.hasOwn(this.templates.artists,p.artistId)?this.templates.artists[p.artistId]:this.templates.studio,
   optional:Object.hasOwn(this.optionalMessages.artists,p.artistId)?this.optionalMessages.artists[p.artistId]:this.optionalMessages.studio});
 }
 // Only a fixed synthetic courtesy choice may be edited. Required content,
 // recipient, transactional status and existing rendered messages are immutable.
 setNotificationCourtesy(reference:unknown,expected:unknown,artistId:unknown,choice:unknown,now:string):Result{
  const err=this.check(expected,now);if(err)return fail(err);
  if(!isCourtesy(choice))return fail("INVALID_TEMPLATE");
  const stamp=this.stamp(),p=this.actor(reference,now);
  if(!p||!same(stamp,this.stamp()))return fail("DENIED");
  if(artistId===null){
   if(p.kind!=="management")return fail("DENIED");
   this.templates={...this.templates,studio:choice};
  }else{
   if(!isId(artistId)||p.kind!=="artist"||p.artistId!==artistId||!same(p,this.settingsArtist(reference,artistId,now))||!same(stamp,this.stamp()))return fail("DENIED");
   this.templates={...this.templates,artists:{...this.templates.artists,[artistId]:choice}};
  }
  return this.finish(now);
 }
 // Studio defaults and own-artist choices only. No reminder toggle, marketing,
 // health instructions or actual delivery scheduling authorized by these fields.
 setOptionalCommunications(reference:unknown,expected:unknown,artistId:unknown,choice:unknown,now:string):Result{
  const err=this.check(expected,now);if(err)return fail(err);
  let input:unknown;try{input=copy(choice);}catch{return fail("INVALID_TEMPLATE");}
  if(!isOptionalChoices(input))return fail("INVALID_TEMPLATE");
  const stamp=this.stamp(),p=this.actor(reference,now);
  if(!p||!same(stamp,this.stamp()))return fail("DENIED");
  if(artistId===null){
   if(p.kind!=="management")return fail("DENIED");
   this.optionalMessages={...this.optionalMessages,studio:input};
  }else{
   if(!isId(artistId)||p.kind!=="artist"||p.artistId!==artistId||!same(p,this.settingsArtist(reference,artistId,now))||!same(stamp,this.stamp()))return fail("DENIED");
   this.optionalMessages={...this.optionalMessages,artists:{...this.optionalMessages.artists,[artistId]:input}};
  }
  return this.finish(now);
 }
 optionalCommunications(reference:unknown,id:unknown,now:string){
  const stamp=this.stamp(),r=this.ledger.snapshot().reservations.find(r=>r.id===id);
  if(!r)return null;
  const authorized=this.customer(reference,r.customerId,now)||this.live(reference,r.artistId,now);
  if(!authorized||!same(stamp,this.stamp()))return null;
  return copy(optionalMessagePlan(reservationBooking(r),this.optionalMessages));
 }
 // Account owner only; no staff or artist opt-in on another person's behalf.
 // Explicit synthetic preferences are not production consent evidence.
 setCommunicationConsent(reference:unknown,expected:unknown,choice:unknown,now:string):Result{
  const err=this.check(expected,now);if(err)return fail(err);
  let input:unknown;try{input=copy(choice);}catch{return fail("INVALID_CONSENT");}
  if(!isCommunicationConsent(input))return fail("INVALID_CONSENT");
  const stamp=this.stamp(),p=this.actor(reference,now);
  if(p?.kind!=="customer"||!this.customer(reference,p.customerId,now)||!same(stamp,this.stamp()))return fail("DENIED");
  this.communicationConsents.set(p.customerId,input);return this.finish(now);
 }
 communicationConsent(reference:unknown,now:string){
  const stamp=this.stamp(),p=this.actor(reference,now);
  if(p?.kind!=="customer"||!this.customer(reference,p.customerId,now)||!same(stamp,this.stamp()))return null;
  const choices=this.communicationConsents.get(p.customerId)??consentDefault;
  return copy({choices,requiredEmail:communicationEligibility(choices,"transactional-required","email"),
   marketingEmail:communicationEligibility(choices,"marketing","email"),sms:communicationEligibility(choices,"transactional-required","sms")});
 }
 private finish(now:string){
  if(this.outbox.some(x=>x.notice.kind==="appointment-reminder"&&x.state!=="simulated-delivered"&&x.state!=="suppressed"))
   this.outbox=revalidateScheduledNotices(this.outbox,this.ledger.snapshot().reservations.map(reservationBooking),now);
  this.clock=now;this.revision++;return {ok:true as const,revision:this.revision};
 }
 private currentOccupancy(t:BookingTimeRecord,now:string):OccupiedInterval[]{
  return [...occupied(t),...this.ledger.snapshot().reservations.flatMap(r=>{const i=reservationOccupancy(r,now);return i?[i]:[];})];
 }
 private resourceUses(now:string):ResourceUse[]{
  return this.ledger.snapshot().reservations.flatMap(r=>{
   const interval=reservationOccupancy(r,now);return interval?r.resourceNeeds.map(n=>({...n,range:interval.range})):[];
  });
 }
 private resourceCheck(offeringId:string,range:TimeRange,now=this.clock){
  const needs=this.resources.rules.find(r=>r.offeringId===offeringId)?.needs??[];
  return capacityAvailable(this.resources,needs,range,this.resourceUses(now));
 }
 // Internal artist calendar projection. Accepted ranges are never recomputed.
 trustedCalendarAppointments(now:string){
  return this.ledger.snapshot().reservations.flatMap(r=>reservationOccupancy(r,now)?
   [{id:r.id,artistId:r.artistId,session:copy(r.candidate.session),occupied:copy(r.candidate.occupied)}]:[]);
 }
 private checkoutDraft(now:string){
  const catalog=this.visitorCatalog(now);if(!catalog)return null;
  const ids=new Set(catalog.map(r=>r.artist.id)),offers=new Set(catalog.flatMap(r=>r.offerings.map(o=>o.id)));
  // Independent calendar blocks only; ledger-owned holds expire dynamically.
  const owned=new Set(this.ledger.snapshot().reservations.map(r=>r.id));
  const occupancy:OccupiedInterval[]=[];
  for(const r of catalog){
   const t=this.time.trustedBookingRecord(r.artist.id,now);
   if(!t||!same(t.catalog,r))return null;
   occupancy.push(...occupied({...t,appointments:t.appointments.filter(a=>!owned.has(a.id))}));
  }
  return this.ledger.forkCurrent({catalog,intakeConfigs:this.visitorIntake.filter(c=>ids.has(c.artistId)),
   requests:this.requests.filter(r=>ids.has(r.artistId)),occupancy,
   resources:{...this.resources,rules:this.resources.rules.filter(r=>offers.has(r.offeringId))}},now);
 }
 private guestCustomer(reference:unknown,now:string):Customer|null{
  if(!this.visitorFixture||!isInstant(now)||now<this.clock)return null;
  const stamp=this.stamp();let id:string|null;
  try{id=this.visitorFixture.verifyGuest(reference,now);}catch{return null;}
  const state=this.directory.snapshot(),c=state.customers.find(c=>c.id===id);
  if(!same(stamp,this.stamp())||now<this.clock||now<state.now||!c)return null;
  if(c.accountId!==null&&!state.accounts.some(a=>a.id===c.accountId&&a.status==="active"&&a.binding.kind==="customer"&&a.binding.customerId===c.id))return null;
  return c;
 }
 visitorCanCheckout(reference:unknown,now:string){return this.actor(reference,now)?.kind==="customer"||this.guestCustomer(reference,now)?.accountId===null;}
 visitorWorkspaceRevision(reference:unknown,now:string){return this.visitorCanCheckout(reference,now)?this.revision:null;}
 private checkoutActor(reference:unknown,id:string,now:string){
  const p=this.actor(reference,now);
  if(p?.kind==="customer")return this.customer(reference,p.customerId,now);
  const c=this.guestCustomer(reference,now);
  if(!c||c.accountId!==null)return null;
  const expiresAt=new Date(Date.parse(now)+30*60000).toISOString();
  if(!isInstant(expiresAt))return null;
  const principal:Principal={kind:"guest-booking",bookingId:id,expiresAt,revoked:false};
  return {p:principal,c};
 }
 private appointmentProjection(r:Reservation,now:string){
  const v=customerAppointmentProjection(r);
  if(r.status==="awaiting_deposit"&&r.hold&&now>=r.hold.range.end)return {...v,status:"expired" as const,holdExpiresAt:null};
  return v;
 }
 // Atomic approval checkout: no externally supplied private records or prices
 // beyond the exact, previously accepted handoff. Commit only after final CAS.
 acquireApproval(reference:unknown,input:unknown,now:string){
  try{input=copy(input);}catch{return fail("STALE_HANDOFF");}
  const stamp=this.stamp(),validated=this.validateCheckoutHandoff(reference,input,now);
  if(!validated.ok)return validated;
  const handoff=validated.handoff,r=this.requests.find(x=>x.id===handoff.requestId)!;
  const ctx=this.customer(reference,r.customerId,now),draft=this.checkoutDraft(now);
  if(!ctx||!draft||!same(stamp,this.stamp()))return fail("STALE_AUTHORITY");
  const result=draft.beginApproval(draft.snapshot().revision,now,ctx.p,ctx.c,{requestId:r.id,requestRevision:r.revision,offerId:handoff.offerId,acceptedPrice:handoff.acceptedPrice});
  if(!result.ok)return result;
  if(!same(stamp,this.stamp())||!this.validateCheckoutHandoff(reference,handoff,now).ok)return fail("STALE_AUTHORITY");
  const notices=stageNotices(this.outbox,appointmentNotices(null,result.reservation),this.templates);
  if(!notices)return fail("NOTIFICATION_CONFLICT");
  this.ledger=draft;this.outbox=notices;return {...this.finish(now),appointment:this.appointmentProjection(result.reservation,now)};
 }
 // Instant checkout: require explicit visible price and exact advisory version,
 // plus validated synthetic intake. Hidden-price work must use approval path.
 acquireInstant(reference:unknown,expected:unknown,input:unknown,now:string){
  const error=this.check(expected,now);if(error)return fail(error);
  try{input=copy(input);}catch{return fail("INVALID_RESERVATION");}
  const stamp=this.stamp(),id="visitor-booking-"+(this.revision+1),ctx=this.checkoutActor(reference,id,now);
  if(!ctx||!same(stamp,this.stamp()))return fail("DENIED");
  if(!obj(input)||typeof input.artistSlug!=="string"||typeof input.offeringSlug!=="string"||!isTimeRange(input.session)||
   !isMoney(input.acceptedPrice)||typeof input.mockReference!=="boolean")return fail("INVALID_RESERVATION");
  const catalog=this.visitorCatalog(now);
  if(!catalog)return fail("OFFERING_UNAVAILABLE");
  const link=resolveBookingLink(catalog,input.artistSlug,input.offeringSlug);
  if(link.kind!=="offering")return fail("OFFERING_UNAVAILABLE");
  const row=catalog.find(r=>r.slug===link.page.artistSlug)!,o=row.offerings.find(o=>o.slug===link.offering.slug)!;
  if(!row.artist.publicPricing)return fail("PRICE_NOT_PUBLIC");
  const t=this.time.trustedBookingRecord(row.artist.id,now),conf=this.visitorIntake.find(c=>c.artistId===row.artist.id);
  if(!t||!conf||!same(row,t.catalog)||input.version!==this.visitorVersion(input.artistSlug,now))return fail("STALE_WORKSPACE");
  if(input.intakeRevision!==conf.revision)return fail("INVALID_INTAKE");
  const session=input.session,selection={artistId:row.artist.id,offeringId:o.id,mode:"instant",durationMinutes:input.durationMinutes};
  const window={start:session.start,end:new Date(Date.parse(session.start)+1).toISOString()};
  const available=availabilityForOffering(catalog,selection,now,window,this.currentOccupancy(t,now));
  if(!available.ok)return available;
  const candidate=available.slots.find(c=>same(c.session,session));if(!candidate)return fail("STALE_CANDIDATE");
  if(!this.resourceCheck(o.id,candidate.occupied,now))return fail("RESOURCE_UNAVAILABLE");
  const references=input.mockReference?[{id:"sample-reference",bookingId:id,storageKey:"references/"+id+"/sample-reference",contentType:"image/png",bytes:128}]:[];
  const draft=this.checkoutDraft(now);if(!draft)return fail("STALE_AUTHORITY");
  const result=draft.beginInstant(draft.snapshot().revision,now,ctx.p,ctx.c,{id,selection,previous:available.selection,candidate,acceptedPrice:input.acceptedPrice,intake:{revision:conf.revision,answers:input.answers,references}});
  if(!result.ok)return result;
  if(!same(stamp,this.stamp())||!same(ctx,this.checkoutActor(reference,id,now))||!same(t,this.time.trustedBookingRecord(row.artist.id,now))||
    input.version!==this.visitorVersion(input.artistSlug,now))return fail("STALE_AUTHORITY");
  const notices=stageNotices(this.outbox,appointmentNotices(null,result.reservation),this.templates);
  if(!notices)return fail("NOTIFICATION_CONFLICT");
  this.ledger=draft;this.outbox=notices;return {...this.finish(now),appointment:this.appointmentProjection(result.reservation,now)};
 }
 // Owner-only synthetic payment projection. No provider IDs or private event data.
 paymentView(reference:unknown,id:unknown,now:string){
  const stamp=this.stamp(),snapshot=this.ledger.snapshot(),r=snapshot.reservations.find(r=>r.id===id);
  if(!r||!this.customer(reference,r.customerId,now)||!same(stamp,this.stamp()))return null;
  const contract=checkoutContract(r,now,snapshot.receipts);
  return {state:contract.kind,amount:contract.kind==="payment-required"?copy(contract.amount):null,
   receipt:privateDepositReceipt(r,snapshot.receipts),attempt:r.intent?.attempt??null};
 }
 // Fixed synthetic provider witness only. Callers cannot choose event fields,
 // charge amount, provider IDs or arbitrary payment status. Guest actions gated.
 private simulatePayment(reference:unknown,expected:unknown,id:unknown,now:string,outcome:"succeeded"|"failed"){
  const error=this.check(expected,now);if(error)return fail(error);
  const stamp=this.stamp(),snapshot=this.ledger.snapshot(),r=snapshot.reservations.find(r=>r.id===id);
  if(!r)return fail("DENIED");
  const ctx=this.customer(reference,r.customerId,now),i=r.intent;
  if(!ctx||!same(stamp,this.stamp()))return fail("DENIED");
  if(!i||r.status!=="awaiting_deposit"||now>=i.holdEnd||now>=r.candidate.session.start)return fail("HOLD_INACTIVE");
  if(hasUnresolvedCollection(r.id,snapshot.receipts))return fail("RECONCILIATION_REQUIRED");
  if(i.state!=="pending")return fail("INVALID_TRANSITION");
  const event={id:"fixture-event-"+(this.revision+1),bookingId:r.id,intentId:i.id,attempt:i.attempt,occurredAt:now,amount:i.amount,outcome,
   chargeId:outcome==="succeeded"?"fixture-charge-"+(this.revision+1):null};
  const draft=this.ledger.forkVerifiedFixture(event),result=draft.applyVerifiedEvent(draft.snapshot().revision,now,event.id);
  if(!result.ok)return result;
  if(!same(ctx,this.customer(reference,r.customerId,now))||!same(stamp,this.stamp()))return fail("STALE_AUTHORITY");
  const notices=stageNotices(this.outbox,appointmentNotices(r,result.reservation),this.templates);
  if(!notices)return fail("NOTIFICATION_CONFLICT");
  this.ledger=draft;this.outbox=notices;return {...this.finish(now),appointment:this.appointmentProjection(result.reservation,now)};
 }
 simulateDeposit(reference:unknown,expected:unknown,id:unknown,now:string){
  return this.simulatePayment(reference,expected,id,now,"succeeded");
 }
 simulateDepositFailure(reference:unknown,expected:unknown,id:unknown,now:string){
  return this.simulatePayment(reference,expected,id,now,"failed");
 }
 retrySampleDeposit(reference:unknown,expected:unknown,id:unknown,now:string){
  const error=this.check(expected,now);if(error)return fail(error);
  const stamp=this.stamp(),r=this.ledger.snapshot().reservations.find(r=>r.id===id);
  if(!r)return fail("DENIED");
  const ctx=this.customer(reference,r.customerId,now),artist=this.time.trustedRecord(r.artistId,now);
  if(!ctx||!artist||artist.catalog.artist.status!=="active"||!same(stamp,this.stamp()))return fail("DENIED");
  const draft=this.ledger.fork(),result=draft.retryPayment(draft.snapshot().revision,now,ctx.p,ctx.c,id);
  if(!result.ok)return result;
  if(!same(ctx,this.customer(reference,r.customerId,now))||!same(artist,this.time.trustedRecord(r.artistId,now))||!same(stamp,this.stamp()))return fail("STALE_AUTHORITY");
  this.ledger=draft;return {...this.finish(now),appointment:this.appointmentProjection(result.reservation,now)};
 }
 // Read-only revalidation on current schedule/catalog, no new booking identity.
 sampleRestartEligibility(reference:unknown,id:unknown,now:string){
  const stamp=this.stamp(),r=this.ledger.snapshot().reservations.find(r=>r.id===id);
  if(!r)return null;
  const ctx=this.customer(reference,r.customerId,now);
  if(!ctx||!same(stamp,this.stamp()))return null;
  const draft=this.checkoutDraft(now);
  if(!draft)return null;
  const result=draft.restartEligibility(ctx.p,ctx.c,id,now);
  return same(ctx,this.customer(reference,r.customerId,now))&&same(stamp,this.stamp())?result:null;
 }
 // Trusted simulated clock; no customer-supplied extension.
 expireCheckoutHolds(expected:unknown,now:string){
  const error=this.check(expected,now);if(error)return fail(error);
  const draft=this.ledger.fork(),r=draft.expire(draft.snapshot().revision,now);
  if(!r.ok)return r;
  this.ledger=draft;return {...this.finish(now),expired:r.expired.length};
 }
 // Customer change requests are intents only, never automatic cancellation,
 // movement, forfeiture or refunds. Per-artist fixture policies are explicit.
 appointmentChange(reference:unknown,expected:unknown,id:unknown,action:unknown,now:string){
  const error=this.check(expected,now);if(error)return fail(error);
  const stamp=this.stamp(),r=this.ledger.snapshot().reservations.find(r=>r.id===id);
  if(!r||!(action==="cancel"||action==="reschedule"))return fail("DENIED");
  const ctx=this.customer(reference,r.customerId,now);
  if(!ctx||!same(stamp,this.stamp()))return fail("DENIED");
  const policy=this.visitorFixture?.changePolicies.find(p=>p.artistId===r.artistId);
  const proposed=appointmentIntent({principal:ctx.p,customer:ctx.c},reservationBooking(r),action,policy,now);
  const intent=proposed==="balance-intent"&&hasUnresolvedCollection(r.id,this.ledger.snapshot().receipts)?"policy-pending" as const:proposed;
  if(intent!=="review-intent")return fail(intent);
  if(this.changes.some(x=>x.bookingId===r.id&&x.action===action))return fail("DUPLICATE_INTENT");
  if(!same(ctx,this.customer(reference,r.customerId,now))||!same(stamp,this.stamp()))return fail("STALE_AUTHORITY");
  this.changes=[...this.changes,{id:"change-"+(this.revision+1),bookingId:r.id,customerId:r.customerId,action,at:now}];
  return this.finish(now);
 }
 ownChanges(reference:unknown,now:string){
  const stamp=this.stamp(),p=this.actor(reference,now);
  return p?.kind==="customer"&&this.customer(reference,p.customerId,now)&&same(stamp,this.stamp())?copy(this.changes.filter(c=>c.customerId===p.customerId).map(({id,bookingId,action,at})=>({id,bookingId,action,at}))):[];
 }
 artistChanges(reference:unknown,artistId:string,now:string){
  const stamp=this.stamp();if(!this.live(reference,artistId,now)||!same(stamp,this.stamp()))return [];
  return copy(this.changes.filter(c=>this.ledger.snapshot().reservations.some(r=>r.id===c.bookingId&&r.artistId===artistId)).map(({id,bookingId,action,at})=>({id,bookingId,action,at})));
 }
 // Optional account linking requires the purpose-specific verified fixture claim.
 linkGuestAccount(reference:unknown,expected:unknown,now:string){
  const error=this.check(expected,now);if(error)return fail(error);
  const stamp=this.stamp(),c=this.guestCustomer(reference,now),fixture=this.visitorFixture;
  if(!c||c.accountId!==null||!fixture||!same(stamp,this.stamp()))return fail("DENIED");
  const result=this.directory.linkCustomer(this.directory.snapshot().revision,now,fixture.claimReference,c.id,fixture.accountId);
  return result.ok?this.finish(now):result;
 }
 private guestWorkspace(r:Reservation,now:string):GuestWorkspace|null{
  const existing=this.guestWorkspaces.get(r.id);if(existing)return existing;
  const state=this.directory.snapshot(),c=state.customers.find(c=>c.id===r.customerId);
  if(!c)return null;
  const accounts=state.accounts.flatMap(a=>a.binding.kind==="customer"&&a.binding.customerId===c.id?[{accountId:a.id,customerId:c.id,status:a.status}]:[]);
  const proofs=new Map<string,GuestProof>();
  const passage=new PrivatePassage({now,access:{customers:[c],accounts,grants:[],policy:{maximumGrantMinutes:1440}},bookings:[reservationBooking(r)],
   entitlements:[{bookingId:r.id,scopes:["view","checkout","retry","accept-price","cancel","reschedule","balance"]}],policy:{sessionMinutes:1440,recoveryCooldownMinutes:5}},
   {verify(ref){return proofs.get(ref)??null;}},this.directory);
  const w:GuestWorkspace={passage,proofs,sessionReference:null,delivery:[]};this.guestWorkspaces.set(r.id,w);return w;
 }
 // Uniform acknowledgement: no public existence, destination or link IDs.
 requestGuestRecovery(input:unknown,now:string){
  if(!isInstant(now)||now<this.clock||!obj(input)||!isId(input.bookingId))return recoveryAck();
  const state=this.directory.snapshot();
  if(now<state.now)return recoveryAck();
  const r=this.ledger.snapshot().reservations.find(r=>r.id===input.bookingId);
  const c=r?state.customers.find(c=>c.id===r.customerId):undefined;
  if(!r||!c||input.email!==c.email||c.accountId!==null&&!state.accounts.some(a=>a.id===c.accountId&&a.status==="active"&&a.binding.kind==="customer"&&a.binding.customerId===c.id))return recoveryAck();
  const w=this.guestWorkspace(r,now);if(!w)return recoveryAck();
  const n=w.passage.snapshot().revision;
  const response=w.passage.requestRecovery(n,now,input,"fixture-link-"+(n+1));
  w.delivery=recoveryDeliveryDraft(w.passage.snapshot(),w.delivery);
  return response;
 }
 // This is a verified fictional mailbox simulation, not a public bearer-link API.
 redeemGuestMailbox(reference:unknown,id:unknown,now:string){
  const c=this.guestCustomer(reference,now),r=this.ledger.snapshot().reservations.find(r=>r.id===id),w=r?this.guestWorkspaces.get(r.id):undefined;
  if(!c||!r||r.customerId!==c.id||!w)return fail("DENIED");
  const state=w.passage.snapshot(),link=state.links.filter(l=>l.customerId===c.id&&l.usedAt===null&&l.revokedAt===null&&now<l.expiresAt).at(-1);
  if(!link||recoveryDeliveryEligibility(state,link.id,this.directory.snapshot(),[reservationBooking(r)],now)!=="eligible")return fail("DENIED");
  // The verified fictional mailbox witness simulates delivery, not possession
  // of a generated credential. No expired/failed delivery is silently retried.
  const delivery=w.delivery.find(x=>x.linkId===link.id);
  if(!delivery||delivery.state==="failed")return fail("DENIED");
  const outcome=simulateRecoveryDelivery(state,w.delivery,link.id,delivery.attempt,now,this.directory.snapshot(),[reservationBooking(r)],"deliver");
  if(!outcome.ok)return fail("DENIED");
  const ref="verified-fixture-link-"+(state.revision+1),sessionId="fixture-session-"+(state.revision+1);
  w.proofs.set(ref,{kind:"link",recordId:link.id,bookingId:r.id,customerId:c.id,linkId:link.id,issuedAt:link.issuedAt,expiresAt:link.expiresAt,verified:true});
  const result=w.passage.redeem(state.revision,now,ref,sessionId);w.proofs.delete(ref);
  if(!result.ok)return result;
  w.delivery=outcome.rows;
  const session=w.passage.snapshot().sessions.find(s=>s.id===sessionId)!;
  const sessionReference="verified-fixture-session-"+result.revision;
  w.proofs.clear();w.proofs.set(sessionReference,{kind:"session",recordId:session.id,bookingId:r.id,customerId:c.id,linkId:session.linkId,issuedAt:session.issuedAt,expiresAt:session.expiresAt,verified:true});
  w.sessionReference=sessionReference;return {ok:true as const};
 }
 guestAppointment(reference:unknown,id:unknown,now:string){
  const c=this.guestCustomer(reference,now),r=this.ledger.snapshot().reservations.find(r=>r.id===id),w=r?this.guestWorkspaces.get(r.id):undefined;
  if(!c||!r||r.customerId!==c.id||!w?.sessionReference||w.passage.authorize(w.sessionReference,id,"view",now).kind!=="allowed")return null;
  return this.appointmentProjection(r,now);
 }
 guestAction(reference:unknown,id:unknown,action:unknown,now:string){
  const c=this.guestCustomer(reference,now),r=this.ledger.snapshot().reservations.find(r=>r.id===id),w=r?this.guestWorkspaces.get(r.id):undefined;
  if(!c||!r||r.customerId!==c.id||!w?.sessionReference)return "denied";
  return w.passage.authorize(w.sessionReference,id,action,now).kind;
 }
 // Recovery history requires an authenticated account owner or a verified
 // appointment-scoped session. No mailbox existence oracle for anonymous callers.
 recoveryAudit(reference:unknown,id:unknown,now:string){
  const stamp=this.stamp(),r=this.ledger.snapshot().reservations.find(r=>r.id===id);
  if(!r)return null;
  const authorized=this.customer(reference,r.customerId,now)||this.guestAppointment(reference,id,now);
  if(!authorized||!same(stamp,this.stamp()))return null;
  const w=this.guestWorkspaces.get(r.id);
  return w?recoveryAuditProjection(w.passage.snapshot(),w.delivery,r.id,now):[];
 }
 // VP-01–03: public, read-only synthetic projections from the SAME live stores.
 // No account IDs, private intake, resource details, buffered ranges or hidden prices.
 private visitorCatalog(now:unknown):BookingCatalog|null{
  if(!isInstant(now)||now<this.clock)return null;
  const authority=this.directory.snapshot();
  if(now<authority.now||now<this.ledger.snapshot().now)return null;
  const rows=authority.artists.flatMap(a=>{
   const r=this.time.trustedCatalog(a.id,now);return r?[r]:[];
  });
  return isBookingCatalog(rows)?rows:null;
 }
 visitorDirectory(now:unknown):readonly PublicBookingPage[]{
  const catalog=this.visitorCatalog(now);if(!catalog)return [];
  return catalog.flatMap(r=>{
   const p=resolveBookingLink(catalog,r.slug);return p.kind==="artist"?[p.page]:[];
  }).sort((a,b)=>a.artistName.localeCompare(b.artistName));
 }
 visitorLink(slug:unknown,offeringSlug:unknown,now:unknown){
  const catalog=this.visitorCatalog(now);
  return catalog?resolveBookingLink(catalog,slug,offeringSlug):{kind:"not-found" as const};
 }
 visitorVersion(slug:unknown,now:unknown):string|null{
  const catalog=this.visitorCatalog(now);
  if(!catalog)return null;
  const p=resolveBookingLink(catalog,slug);
  if(p.kind!=="artist")return null;
  const r=catalog.find(x=>x.slug===p.page.artistSlug)!;
  return r.revision+"-workspace-"+this.revision+"-authority-"+this.directory.snapshot().revision+"-ledger-"+this.ledger.snapshot().revision;
 }
 visitorAvailability(slug:unknown,offeringSlug:unknown,mode:unknown,durationMinutes:unknown,now:unknown,window:unknown):
  Readonly<{ok:true;version:string;slots:readonly TimeRange[];price:VisitorMoney|null}>|Readonly<{ok:false;reason:string}>{
  if(!isInstant(now)||!isTimeRange(window)||typeof offeringSlug!=="string")return fail("INVALID_QUERY");
  const catalog=this.visitorCatalog(now);
  if(!catalog)return fail("OFFERING_UNAVAILABLE");
  const p=resolveBookingLink(catalog,slug,offeringSlug);
  if(p.kind!=="offering")return fail("OFFERING_UNAVAILABLE");
  const row=catalog.find(x=>x.slug===p.page.artistSlug)!;
  const o=row.offerings.find(x=>x.slug===p.offering.slug)!;
  const t=this.time.trustedRecord(row.artist.id,now);
  const version=this.visitorVersion(slug,now);
  if(!t||!version||!same(row,t.catalog))return fail("OFFERING_UNAVAILABLE");
  // Historical accepted buffered intervals remain authoritative. Ledger occupancy
  // is included as well; repeated overlapping intervals do not create new uses.
  const reservations=this.ledger.snapshot().reservations.flatMap(r=>{
   const interval=reservationOccupancy(r,now);return interval?[interval]:[];
  });
  const result=availabilityForOffering(catalog,{artistId:row.artist.id,offeringId:o.id,mode,durationMinutes},now,window,[...occupied(t),...reservations]);
  if(!result.ok)return fail(result.reason);
  const slots=result.slots.filter(c=>this.resourceCheck(o.id,c.occupied,now)).map(c=>copy(c.session));
  const price=row.artist.publicPricing&&result.selection.price.kind!=="rounding-pending"?copy(result.selection.price.amount):null;
  return {ok:true,version,slots,price};
 }
 visitorCheck(slug:unknown,offeringSlug:unknown,mode:unknown,durationMinutes:unknown,now:unknown,window:unknown,version:unknown,session:unknown){
  if(!isTimeRange(session)||typeof version!=="string")return fail("STALE_CANDIDATE");
  const current=this.visitorAvailability(slug,offeringSlug,mode,durationMinutes,now,window);
  if(!current.ok||current.version!==version||!current.slots.some(s=>same(s,session)))return fail("STALE_CANDIDATE");
  // This is advisory only. No request, accepted terms, hold or allocation.
  return {ok:true as const,session:copy(session)};
 }
 // VP-04–06: derive the customer from the verified synthetic session.
 visitorIntakeView(slug:unknown,now:string){
  const catalog=this.visitorCatalog(now),row=catalog?.find(r=>r.slug===slug);
  if(!row||resolveBookingLink(catalog,slug).kind!=="artist")return null;
  const c=this.visitorIntake.find(c=>c.artistId===row.artist.id);
  return c?copy({revision:c.revision,fields:[...c.studioFields,...c.artistFields],mockReference:c.references.enabled}):null;
 }
 submitVisitorRequest(reference:unknown,expected:unknown,input:unknown,now:string){
  const err=this.check(expected,now);if(err)return fail(err);
  const stamp=this.stamp(),p=this.actor(reference,now);
  if(p?.kind!=="customer")return fail("DENIED");
  const ctx=this.customer(reference,p.customerId,now);
  if(!ctx||!same(stamp,this.stamp()))return fail("DENIED");
  if(!obj(input)||typeof input.artistSlug!=="string"||typeof input.offeringSlug!=="string"||
    typeof input.version!=="string"||typeof input.mockReference!=="boolean"||!(input.preferred===null||isTimeRange(input.preferred)))return fail("INVALID_REQUEST");
  const catalog=this.visitorCatalog(now);
  if(!catalog)return fail("OFFERING_UNAVAILABLE");
  const link=resolveBookingLink(catalog,input.artistSlug,input.offeringSlug);
  if(link.kind!=="offering")return fail("OFFERING_UNAVAILABLE");
  const row=catalog.find(r=>r.slug===link.page.artistSlug)!,o=row.offerings.find(o=>o.slug===link.offering.slug)!;
  const t=this.time.trustedRecord(row.artist.id,now),c=this.visitorIntake.find(c=>c.artistId===row.artist.id);
  if(!t||!c||!same(row,t.catalog)||input.version!==this.visitorVersion(input.artistSlug,now))return fail("STALE_WORKSPACE");
  if(input.intakeRevision!==c.revision)return fail("INVALID_INTAKE");
  const id="visitor-request-"+(this.revision+1);
  if(this.requests.some(r=>r.id===id)||this.ledger.snapshot().reservations.some(r=>r.id===id))return fail("DUPLICATE_BOOKING");
  const selection={artistId:row.artist.id,offeringId:o.id,mode:"approval",durationMinutes:input.durationMinutes};
  const preferred=input.preferred;
  if(preferred!==null){
   const end=Date.parse(preferred.start)+1;
   const slots=availabilityForOffering(catalog,selection,now,{start:preferred.start,end:new Date(end).toISOString()},this.currentOccupancy(t,now));
   if(!slots.ok)return fail(slots.reason);
   const candidate=slots.slots.find(s=>same(s.session,preferred));
   if(!candidate)return fail("STALE_CANDIDATE");
   if(!this.resourceCheck(o.id,candidate.occupied,now))return fail("RESOURCE_UNAVAILABLE");
  }
  // Internally generated mock descriptor only: no files, user paths or storage.
  const references=input.mockReference?[{id:"sample-reference",bookingId:id,storageKey:"references/"+id+"/sample-reference",contentType:"image/png",bytes:128}]:[];
  const result=submitRequest(catalog,c,ctx.p,ctx.c,{id,selection,preferred,intake:{revision:c.revision,answers:input.answers,references}},now,this.currentOccupancy(t,now));
  if(!result.ok)return result;
  if(!same(ctx,this.customer(reference,p.customerId,now))||!same(t,this.time.trustedRecord(row.artist.id,now))||
    !same(stamp,this.stamp())||input.version!==this.visitorVersion(input.artistSlug,now))return fail("STALE_AUTHORITY");
  const notices=stageNotices(this.outbox,requestNotices(null,result.request),this.templates);
  if(!notices)return fail("NOTIFICATION_CONFLICT");
  this.requests=[...this.requests,copy(result.request)];this.outbox=notices;
  return {...this.finish(now),requestId:id};
 }
 // Read-only CAS contract: future checkout must validate inside the same
 // transaction that acquires the hold. This is not a credential or reservation.
 prepareCheckoutHandoff(reference:unknown,expected:unknown,id:unknown,requestRevision:unknown,now:string){
  const err=this.check(expected,now);if(err)return fail(err);
  const stamp=this.stamp(),r=this.requests.find(r=>r.id===id);
  if(!r)return fail("DENIED");
  const ctx=this.customer(reference,r.customerId,now);
  if(!ctx||!same(stamp,this.stamp()))return fail("DENIED");
  if(r.revision!==requestRevision)return fail("STALE_REQUEST");
  const o=r.offer;
  if(!o||r.status!=="approved_offer"||!o.acceptedAt)return fail("OFFER_NOT_ACCEPTED");
  if(now<r.updatedAt)return fail("INVALID_TIME");
  if(now>=o.expiresAt)return fail("OFFER_EXPIRED");
  if(this.ledger.snapshot().reservations.some(b=>b.id===r.id))return fail("DUPLICATE_BOOKING");
  const t=this.time.trustedBookingRecord(r.artistId,now);
  if(!t)return fail("OFFERING_UNAVAILABLE");
  const version=this.visitorVersion(t.catalog.slug,now);
  if(!version)return fail("OFFERING_UNAVAILABLE");
  const selection={artistId:r.artistId,offeringId:o.selection.offeringId,mode:"approval",durationMinutes:o.selection.duration.minutes};
  const window={start:o.candidate.session.start,end:new Date(Date.parse(o.candidate.session.start)+1).toISOString()};
  const checked=revalidateOfferingCandidate([t.catalog],selection,now,window,this.currentOccupancy(t,now),o.selection,o.candidate);
  if(!checked.ok)return fail(checked.reason);
  if(!this.resourceCheck(o.selection.offeringId,checked.candidate.occupied,now))return fail("RESOURCE_UNAVAILABLE");
  if(!same(ctx,this.customer(reference,r.customerId,now))||!same(t,this.time.trustedBookingRecord(r.artistId,now))||
    !same(stamp,this.stamp())||version!==this.visitorVersion(t.catalog.slug,now))return fail("STALE_AUTHORITY");
  return {ok:true as const,handoff:copy({workspaceRevision:this.revision,version,requestId:r.id,requestRevision:r.revision,offerId:o.id,acceptedPrice:o.price,session:o.candidate.session,expiresAt:o.expiresAt})};
 }
 validateCheckoutHandoff(reference:unknown,input:unknown,now:string){
  if(!obj(input))return fail("STALE_HANDOFF");
  const current=this.prepareCheckoutHandoff(reference,input.workspaceRevision,input.requestId,input.requestRevision,now);
  if(!current.ok)return current;
  return same(current.handoff,input)?current:fail("STALE_HANDOFF");
 }
 artistView(reference:unknown,artistId:unknown,now:string){
  if(!isId(artistId))return null;
  const s=this.stamp(),ctx=this.live(reference,artistId,now);if(!ctx||!same(s,this.stamp()))return null;
  const {p,t}=ctx;
  const requests=artistQueueSummary(p,t.catalog.artist,this.requests.filter(r=>liveRequestStatus(r,now)!=="expired"&&!this.ledger.snapshot().reservations.some(b=>b.id===r.id))).map(q=>requestView(this.requests.find(r=>r.id===q.id)!,now));
  const appointments=this.ledger.snapshot().reservations.filter(r=>r.artistId===artistId&&decide(p,"booking.read",{kind:"booking",booking:reservationBooking(r),artist:t.catalog.artist},now)==="allow-intent").map(r=>({
   ...this.appointmentProjection(r,now),customer:{reference:r.customerId},priceProposals:copy(r.priceProposals),occupied:copy(r.candidate.occupied)
  }));
  return copy({revision:this.revision,requests,appointments,resources:this.resources.resources,rules:this.resources.rules.filter(r=>this.offeringOwners[r.offeringId]===artistId),offerings:t.catalog.offerings.map(o=>({id:o.id,name:o.name})),conflicts:t.conflicts});
 }
 customerView(reference:unknown,now:string){
  const s=this.stamp(),p=this.actor(reference,now);if(p?.kind!=="customer"||!this.customer(reference,p.customerId,now)||!same(s,this.stamp()))return null;
  return copy({revision:this.revision,requests:this.requests.filter(r=>r.customerId===p.customerId).map(r=>{
   const v=requestView(r,now);return {id:v.id,status:v.status,revision:v.revision,offer:v.offer};
  }),appointments:this.ledger.snapshot().reservations.filter(r=>r.customerId===p.customerId).map(r=>({...this.appointmentProjection(r,now),priceProposals:copy(r.priceProposals)}))});
 }
 // AS-08: same exact-cent qualified statement over this live synthetic ledger.
 // Explicit own-artist scope, current verified authority and revalidation.
 artistStatement(reference:unknown,artistId:unknown,purpose:unknown,now:string){
  if(purpose!=="artist-finance"||!isId(artistId))return null;
  const s=this.stamp(),count=this.artistStatementAudit.length,p=this.settingsArtist(reference,artistId,now);
  if(!p||p.artistId!==artistId||!same(s,this.stamp())||count!==this.artistStatementAudit.length)return null;
  const report=financialStatement(this.ledger.snapshot(),now,artistId);
  if(!same(p,this.settingsArtist(reference,artistId,now))||!same(s,this.stamp())||count!==this.artistStatementAudit.length)return null;
  this.artistStatementAudit.push({at:now,accountId:p.accountId,artistId,purpose,workspaceRevision:s.revision,identityRevision:s.authority,ledgerRevision:s.ledger});
  return copy(report);
 }
 // Private synthetic diagnostic evidence; not exposed in the UI.
 artistStatementAuditSnapshot(){return copy(this.artistStatementAudit);}
 // Management preview uses the same reporting contracts as Guardian Vines,
 // against this workspace's authoritative live requests and reservation ledger.
 // Combined aggregate read requires both capabilities; no private case list.
 managementReport(reference:unknown,why:unknown,now:string){
  if(why!=="studio-operations-and-finance")return null;
  const s=this.stamp(),count=this.reportAudit.length,p=this.manager(reference,now);
  if(!p||!same(s,this.stamp())||count!==this.reportAudit.length||
   decide(p,"studio.dashboard.read",{kind:"studio"},now)!=="allow-intent"||
   decide(p,"studio.finance.read",{kind:"studio"},now)!=="allow-intent")return null;
  const ledger=this.ledger.snapshot(),identity=this.directory.snapshot();
  const dashboard=operationalDashboard(operationalRows(this.requests,ledger.reservations,now),identity,now);
  const finance=financialStatement(ledger,now),analytics=lifecycleAnalytics(this.requests,ledger,now);
  const reviewIntents={cancellation:this.changes.filter(x=>x.action==="cancel").length,rescheduling:this.changes.filter(x=>x.action==="reschedule").length};
  const final=this.manager(reference,now);
  if(!same(p,final)||!same(s,this.stamp())||count!==this.reportAudit.length)return null;
  this.reportAudit.push({at:now,accountId:p.accountId,purpose:why,workspaceRevision:s.revision,identityRevision:s.authority,ledgerRevision:s.ledger});
  return copy({dashboard,finance,analytics,reviewIntents});
 }
 // KO-05: purpose-limited history over the SAME live ledger as the dashboard.
 // The trusted fixture supplies immutable grants at construction. Callers cannot
 // create grants, choose a customer identity or enumerate private records.
 managementCaseHistory(reference:unknown,id:unknown,purpose:unknown,now:string){
  if(purpose!=="booking-support"||!isId(id))return null;
  const s=this.stamp(),count=this.caseAudit.length,p=this.manager(reference,now);
  if(!p||!same(s,this.stamp())||count!==this.caseAudit.length||decide(p,"studio.dashboard.read",{kind:"studio"},now)!=="allow-intent")return null;
  const grant=(bookingId:string)=>this.caseGrants.find(g=>g.accountId===p.accountId&&g.bookingId===bookingId&&g.purpose===purpose&&g.issuedAt<=now&&now<g.expiresAt);
  if(!grant(id))return null;
  const rows=operationalRows(this.requests,this.ledger.snapshot().reservations,now),anchors=rows.filter(r=>r.id===id);
  if(anchors.length!==1)return null;
  const anchor=anchors[0],identity=this.directory.snapshot(),customer=identity.customers.find(c=>c.id===anchor.customerId);
  if(!customer||(customer.accountId!==null&&!identity.accounts.some(a=>a.id===customer.accountId&&a.status==="active"&&a.binding.kind==="customer"&&a.binding.customerId===customer.id)))return null;
  const scoped=rows.filter(r=>r.customerId===anchor.customerId&&rows.filter(x=>x.id===r.id).length===1).flatMap(row=>{const g=grant(row.id);return g?[{row,grant:g}]:[];});
  if(!scoped.some(x=>x.row.id===id)||!same(p,this.manager(reference,now))||!same(s,this.stamp())||count!==this.caseAudit.length||!scoped.every(x=>grant(x.row.id)?.id===x.grant.id))return null;
  this.caseAudit.push({at:now,accountId:p.accountId,purpose,cases:scoped.map(x=>({bookingId:x.row.id,grantId:x.grant.id})),workspaceRevision:s.revision,identityRevision:s.authority,ledgerRevision:s.ledger});
  return copy({anchor:id,scope:"granted-cases-only" as const,cases:scoped.map(x=>operationalCaseProjection(x.row))});
 }
 // Private diagnostic evidence; no raw audit data exposed in the UI.
 managementCaseAuditSnapshot(){return copy(this.caseAudit);}
 // Private diagnostic evidence; never a visitor/staff notes or export feature.
 managementReportAuditSnapshot(){return copy(this.reportAudit);}
 managementView(reference:unknown,now:string){
  const s=this.stamp(),p=this.manager(reference,now);if(!p||!same(s,this.stamp()))return null;
  const state=this.directory.snapshot(),inactive=new Set(state.artists.filter(a=>a.status==="deactivated").map(a=>a.id));
  // Derive from current authoritative synthetic records, not stale directory seed bookings.
  const reservations=this.ledger.snapshot().reservations,consumed=new Set(reservations.map(r=>r.id));
  const resolutionFlags=[...this.requests.filter(r=>inactive.has(r.artistId)&&!consumed.has(r.id)&&!["declined","expired"].includes(liveRequestStatus(r,now))).map(r=>({id:r.id,artistId:r.artistId,status:r.status})),
   ...reservations.filter(r=>inactive.has(r.artistId)&&this.appointmentProjection(r,now).status!=="expired").map(r=>({id:r.id,artistId:r.artistId,status:r.status}))];
  return copy({revision:this.revision,resources:this.resources.resources,artists:state.artists.map(a=>({id:a.id,name:a.displayName,status:a.status})),resolutionFlags});
 }
 requestAction(reference:unknown,expected:unknown,id:unknown,requestRevision:unknown,action:unknown,proposal:unknown,now:string):Result{
  const error=this.check(expected,now);if(error)return fail(error);
  const r=this.requests.find(r=>r.id===id);if(!r||this.ledger.snapshot().reservations.some(b=>b.id===r.id))return fail("DENIED");
  const stamp=this.stamp(),ctx=this.live(reference,r.artistId,now);
  if(!ctx||!same(stamp,this.stamp()))return fail("DENIED");
  const {p,t}=ctx;let result:RequestResult;
  if(action==="review"||action==="decline")result=reviewRequest(r,p,t.catalog.artist,requestRevision,now,action);
  else if(action==="quote")result=issueOffer(r,p,[t.catalog],requestRevision,now,copy(proposal),this.currentOccupancy(t,now));
  else return fail("DENIED");
  if(!result.ok)return result;
  if(action==="quote"&&result.request.offer&&!this.resourceCheck(result.request.offer.selection.offeringId,result.request.offer.candidate.occupied,now))return fail("RESOURCE_UNAVAILABLE");
  const final=this.live(reference,r.artistId,now);
  if(!final||!same(stamp,this.stamp())||!same(final,ctx))return fail("STALE_AUTHORITY");
  const notices=stageNotices(this.outbox,requestNotices(r,result.request),this.templates);
  if(!notices)return fail("NOTIFICATION_CONFLICT");
  this.requests=this.requests.map(x=>x.id===r.id?copy(result.request):x);this.outbox=notices;return this.finish(now);
 }
 accept(reference:unknown,expected:unknown,id:unknown,requestRevision:unknown,terms:unknown,now:string):Result{
  const error=this.check(expected,now);if(error)return fail(error);
  const r=this.requests.find(r=>r.id===id);if(!r)return fail("DENIED");
  const stamp=this.stamp(),ctx=this.customer(reference,r.customerId,now),t=this.time.trustedRecord(r.artistId,now);
  if(!ctx||!t||!same(stamp,this.stamp()))return fail("DENIED");
  const result=acceptOffer(r,ctx.p,ctx.c,[t.catalog],requestRevision,now,copy(terms),this.currentOccupancy(t,now));
  if(!result.ok)return result;
  const o=result.request.offer!;
  if(!this.resourceCheck(o.selection.offeringId,o.candidate.occupied,now))return fail("RESOURCE_UNAVAILABLE");
  if(!same(ctx,this.customer(reference,r.customerId,now))||!same(t,this.time.trustedRecord(r.artistId,now))||!same(stamp,this.stamp()))return fail("STALE_AUTHORITY");
  const notices=stageNotices(this.outbox,requestNotices(r,result.request),this.templates);
  if(!notices)return fail("NOTIFICATION_CONFLICT");
  this.requests=this.requests.map(x=>x.id===r.id?copy(result.request):x);this.outbox=notices;return this.finish(now);
 }
 setCapacity(reference:unknown,expected:unknown,id:unknown,capacity:unknown,now:string):Result{
  const err=this.check(expected,now);if(err)return fail(err);
  const stamp=this.stamp(),p=this.manager(reference,now);
  if(!p||!same(stamp,this.stamp()))return fail("DENIED");
  if(!isId(id)||!positive(capacity)||!this.resources.resources.some(r=>r.id===id))return fail("INVALID_RESOURCE");
  const candidate={...this.resources,resources:this.resources.resources.map(r=>r.id===id?{...r,capacity}:r)};
  if(!isResourceConfig(candidate))return fail("INVALID_RESOURCE");
  // Every accepted allocation must fit concurrently. Never delete or rewrite uses.
  if(!allocationsFit({...candidate,occupied:[...candidate.occupied,...this.resourceUses(now)]}))return fail("RESOURCE_CONFLICT");
  if(!same(p,this.manager(reference,now))||!same(stamp,this.stamp()))return fail("STALE_AUTHORITY");
  this.resources=copy(candidate);return this.finish(now);
 }
 setNeed(reference:unknown,expected:unknown,artistId:unknown,offeringId:unknown,resourceId:unknown,units:unknown,now:string):Result{
  const err=this.check(expected,now);if(err)return fail(err);
  if(!isId(artistId)||!isId(offeringId)||!isId(resourceId)||this.offeringOwners[offeringId]!==artistId)return fail("DENIED");
  const stamp=this.stamp(),ctx=this.live(reference,artistId,now);
  if(!ctx||!ctx.t.catalog.offerings.some(o=>o.id===offeringId)||!same(stamp,this.stamp()))return fail("DENIED");
  if(typeof units!=="number"||!Number.isSafeInteger(units)||units<0||!this.resources.resources.some(r=>r.id===resourceId))return fail("INVALID_RESOURCE");
  const old=this.resources.rules.find(r=>r.offeringId===offeringId)?.needs??[];
  const needs=[...old.filter(n=>n.resourceId!==resourceId),...(units?[{resourceId,units}]:[])];
  const candidate={...this.resources,rules:[...this.resources.rules.filter(r=>r.offeringId!==offeringId),{offeringId,needs}]};
  if(!isResourceConfig(candidate))return fail("INVALID_RESOURCE");
  if(!same(ctx,this.live(reference,artistId,now))||!same(stamp,this.stamp()))return fail("STALE_AUTHORITY");
  this.resources=copy(candidate);return this.finish(now);
 }
 priceAction(reference:unknown,expected:unknown,id:unknown,action:unknown,input:unknown,now:string):Result{
  const err=this.check(expected,now);if(err)return fail(err);
  const r=this.ledger.snapshot().reservations.find(r=>r.id===id);if(!r)return fail("DENIED");
  const stamp=this.stamp(),draft=this.ledger.fork(),version=draft.snapshot().revision;
  if(action==="propose"){
   const ctx=this.live(reference,r.artistId,now);if(!ctx||!same(stamp,this.stamp()))return fail("DENIED");
   const result=draft.proposePrice(version,now,ctx.p,r.id,copy(input));if(!result.ok)return result;
   if(!same(ctx,this.live(reference,r.artistId,now))||!same(stamp,this.stamp()))return fail("STALE_AUTHORITY");
  }else if(action==="accept"){
   const ctx=this.customer(reference,r.customerId,now);if(!ctx||!same(stamp,this.stamp()))return fail("DENIED");
   const result=draft.acceptPrice(version,now,ctx.p,ctx.c,r.id,copy(input));if(!result.ok)return result;
   if(!same(ctx,this.customer(reference,r.customerId,now))||!same(stamp,this.stamp()))return fail("STALE_AUTHORITY");
  }else return fail("DENIED");
  this.ledger=draft;return this.finish(now);
 }
 deactivate(reference:unknown,expected:unknown,artistId:unknown,now:string):Result{
  const err=this.check(expected,now);if(err)return fail(err);
  const stamp=this.stamp(),p=this.manager(reference,now);
  if(!p||!same(stamp,this.stamp()))return fail("DENIED");
  const result=this.directory.deactivateArtist(stamp.authority,now,reference,artistId,()=>same(stamp,this.stamp()));
  if(!result.ok)return result;
  // Directory transition is already committed, never mutate historical records.
  return this.finish(now);
 }
}
