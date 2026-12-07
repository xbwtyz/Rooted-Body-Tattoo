// Synthetic local workspace; accepted historical appointments are seeded via the
// qualified reservation engine with an explicit zero-deposit fixture, no payments.
import {TendingHands} from "../domain/tending-hands.ts";
import type {OperationalGrant} from "../domain/guardian-vines.ts";
import {SyntheticReservationLedger} from "../domain/reservations.ts";
import {submitRequest} from "../domain/requests.ts";
import {availabilityForOffering} from "../domain/offerings.ts";
import type {IntakeConfig} from "../domain/intake.ts";
import type {Principal} from "../domain/authorization.ts";
import type {TrustedIdentityDirectory} from "../domain/trusted-identity.ts";
import type {TimeGarden} from "../domain/time-garden.ts";
import {groveNow,sampleCustomers,sampleGuest} from "./grove-preview.ts";
export function createTendingPreview(directory:TrustedIdentityDirectory,time:TimeGarden,caseGrants:readonly OperationalGrant[]=[]){
 const records=["demo-artist-a","demo-artist-b"].map(id=>time.trustedRecord(id,groveNow)!);
 const catalog=records.map(r=>r.catalog);
 const historical=catalog.map(r=>({...r,artist:{...r.artist,deposit:{kind:"amount" as const,amount:{currency:"USD" as const,minor:0}}}}));
 const intakeConfigs:IntakeConfig[]=catalog.map(r=>({artistId:r.artist.id,revision:"sample-intake",studioFields:[
  {id:"placement",kind:"text",label:"Placement",required:true,maxLength:80},{id:"size",kind:"text",label:"Size",required:true,maxLength:80},
  {id:"concept",kind:"text",label:"Concept",required:true,maxLength:200},{id:"budget",kind:"budget",label:"Budget",required:false}],
  artistFields:[],references:{enabled:false,required:false,maxCount:0,maxBytes:1,allowedTypes:[]}}));
 const intake={revision:"sample-intake",answers:[{fieldId:"placement",value:"Sample forearm"},{fieldId:"size",value:"Sample 5 cm"},{fieldId:"concept",value:"Abstract botanical study"}],references:[]};
 const ledger=new SyntheticReservationLedger({catalog:historical,intakeConfigs,requests:[],occupancy:[],now:groveNow});
 const requests=catalog.map((r,i)=>{
  const customer=sampleCustomers[i],principal:Principal={kind:"customer",accountId:customer.accountId,customerId:customer.id,status:"active"};
  const request=submitRequest(catalog,intakeConfigs[i],principal,customer,{id:r.artist.id+"-request",selection:{artistId:r.artist.id,offeringId:r.offerings[0].id,mode:"approval",durationMinutes:60},preferred:null,intake},groveNow,[]);
  if(!request.ok)throw Error(request.reason);
  const appointment=records[i].appointments[0];
  const selection={artistId:r.artist.id,offeringId:r.offerings[0].id,mode:"instant",durationMinutes:60};
  const slots=availabilityForOffering(historical,selection,groveNow,{start:appointment.session.start,end:new Date(Date.parse(appointment.session.start)+1).toISOString()},[]);
  if(!slots.ok||!slots.slots.length||slots.selection.price.kind==="rounding-pending")throw Error("INVALID_HISTORY_FIXTURE");
  const result=ledger.beginInstant(ledger.snapshot().revision,groveNow,principal,customer,{id:appointment.id,selection,previous:slots.selection,candidate:slots.slots[0],acceptedPrice:slots.selection.price.amount,intake});
  if(!result.ok||result.reservation.status!=="confirmed"||JSON.stringify(result.reservation.candidate.occupied)!==JSON.stringify(appointment.occupied))throw Error("INVALID_HISTORY_FIXTURE");
  return request.request;
 });
 const offeringOwners=Object.fromEntries(catalog.flatMap(r=>r.offerings.map(o=>[o.id,r.artist.id])));
 const resources={resources:[{id:"shared-chair",capacity:2}],rules:Object.keys(offeringOwners).map(offeringId=>({offeringId,needs:[{resourceId:"shared-chair",units:1}]})),
  occupied:records.flatMap(r=>r.appointments.map(a=>({resourceId:"shared-chair",units:1,range:a.occupied})))};
 // New mock-only visitor fixture; original historical intake limits unchanged.
 const visitorIntake:IntakeConfig[]=intakeConfigs.map(c=>({...c,revision:"visitor-intake-v1",references:{enabled:true,required:false,maxCount:1,maxBytes:128,allowedTypes:["image/png"]}}));
 const hands=new TendingHands(directory,time,ledger,requests,resources,offeringOwners,groveNow,visitorIntake,{
  verifyGuest(reference,now){return reference==="guest-checkout"&&now>=groveNow&&now<"2030-01-02T12:00:00.000Z"?sampleGuest.id:null;},
  claimReference:"guest-claim",accountId:"demo-guest-account",
  changePolicies:catalog.map(r=>({artistId:r.artist.id,cancel:"review",reschedule:"review"}))
 },caseGrants);
 time.bindLiveAppointments(now=>hands.trustedCalendarAppointments(now));
 return hands;
}
