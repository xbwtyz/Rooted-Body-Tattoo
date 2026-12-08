// VJ-01–10: disposable fictional scenario; not a live auth/booking adapter.
import {createGroveEnvironment,groveNow} from "./grove-preview.ts";
import {createTimePreview} from "./time-preview.ts";
import {createTendingPreview} from "./tending-preview.ts";
import {groveDraft} from "../domain/artist-grove.ts";
import type {PublicOffering} from "../domain/offerings.ts";
import type {TimeRange} from "../domain/contracts.ts";
export const journeyNow=groveNow;
export const journeyCustomer="customer-a";
export const journeyArtists={
 "sample-artist-1":{reference:"resident",id:"demo-artist-a"},
 "sample-artist-2":{reference:"visiting",id:"demo-artist-b"}
} as const;
export function createJourneyPreview(){
 const e=createGroveEnvironment(),time=createTimePreview(e.grove);
 // Explicitly simulate artist A publishing prices; B's existing hidden pricing
 // remains unchanged. No real artist preference is represented.
 const artist=e.grove.read("resident","demo-artist-a",groveNow);
 if(!artist||!e.grove.commit("resident","demo-artist-a",artist.revision,{...groveDraft(artist),publicPricing:true},groveNow).ok)throw Error("INVALID_JOURNEY_FIXTURE");
 return createTendingPreview(e.directory,time);
}
export function journeyModes(o:PublicOffering):readonly ("instant"|"approval")[]{
 return [...(o.price&&o.bookingMode!=="approval"?["instant" as const]:[]),...(o.bookingMode!=="instant"?["approval" as const]:[])];
}
export function journeyDurations(o:PublicOffering):readonly number[]{
 if(o.duration.kind==="defined")return [o.duration.minutes];
 const {minimum,maximum,increment}=o.duration;
 return Array.from({length:Math.floor((maximum-minimum)/increment)+1},(_,i)=>minimum+i*increment);
}
export function journeyWindow(day:string):TimeRange|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 const start=day+"T00:00:00.000Z",epoch=Date.parse(start);
 if(!Number.isFinite(epoch)||new Date(epoch).toISOString()!==start)return null;
 return {start,end:new Date(epoch+86400000).toISOString()};
}
// Fixed sample choices avoid soliciting real client information.
export const journeyIntakeOptions:Readonly<Record<string,readonly string[]>>={
 concept:["Fictional fern","Fictional wildflower","Fictional abstract leaves"],
 placement:["Sample forearm","Sample shoulder","Sample calf"],
 size:["Sample 5 cm","Sample 10 cm","Sample 15 cm"]
};
