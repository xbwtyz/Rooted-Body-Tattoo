// Isolated synthetic fixture. Never use as real auth, checkout or persistence.
import {createJourneyPreview,journeyNow} from "./journey-preview.ts";
import {sampleWindow} from "./time-preview.ts";
import type {TendingHands} from "../domain/tending-hands.ts";
export const returningNow=journeyNow;
export const returningReferences=[
 {value:"anonymous",label:"No verified session"},
 {value:"customer-a",label:"Sample Customer A"},
 {value:"customer-b",label:"Sample Customer B"},
 {value:"guest-checkout",label:"Verified fictional guest mailbox"},
 {value:"guest-linked",label:"Optional linked sample account"}
] as const;
export type ReturningReference=typeof returningReferences[number]["value"];
export const recoveryMessage="If access is available, simulated recovery instructions would be sent.";
export function returningAvailability(store:TendingHands,now:string){
 return store.visitorAvailability("sample-artist-1","fixed-session","instant",60,now,sampleWindow);
}
export function returningCheckout(store:TendingHands,reference:string,now:string,start:string,version:string){
 const found=returningAvailability(store,now),config=store.visitorIntakeView("sample-artist-1",now);
 if(!found.ok||!config||!found.price||found.version!==version)return {ok:false as const,reason:"STALE_CANDIDATE"};
 const session=found.slots.find(s=>s.start===start);
 if(!session)return {ok:false as const,reason:"STALE_CANDIDATE"};
 return store.acquireInstant(reference,store.visitorWorkspaceRevision(reference,now),{
  artistSlug:"sample-artist-1",offeringSlug:"fixed-session",durationMinutes:60,version,session,acceptedPrice:found.price,intakeRevision:config.revision,
  answers:[{fieldId:"placement",value:"Sample forearm"},{fieldId:"size",value:"Sample 5 cm"},{fieldId:"concept",value:"Fictional fern"}],mockReference:false
 },now);
}
export function createReturningPreview(){
 const store=createJourneyPreview(),found=returningAvailability(store,returningNow);
 if(!found.ok)throw Error("INVALID_RETURNING_FIXTURE");
 const slot=found.slots.find(s=>s.start==="2030-01-07T22:00:00.000Z");
 if(!slot)throw Error("INVALID_RETURNING_SLOT");
 const booked=returningCheckout(store,"customer-a",returningNow,slot.start,found.version);
 if(!booked.ok)throw Error("INVALID_RETURNING_CHECKOUT");
 const cv=store.customerView("customer-a",returningNow);
 if(!cv||!store.simulateDeposit("customer-a",cv.revision,booked.appointment.id,returningNow).ok)throw Error("INVALID_RETURNING_RECEIPT");
 return {store,accountBookingId:booked.appointment.id};
}
