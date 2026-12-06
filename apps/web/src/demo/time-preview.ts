// Fictional fixture only; all times are fixed, no external calendar connection.
import {TimeGarden} from "../domain/time-garden.ts";
import type {ArtistGrove} from "../domain/artist-grove.ts";
import type {BookingArtistRecord} from "../domain/offerings.ts";
import {initialStudio,demoNow} from "./model.ts";
export const sampleWindow={start:"2030-01-07T18:00:00.000Z",end:"2030-01-08T02:00:00.000Z"};
export const sampleBusy={id:"sample-import",range:{start:"2030-01-07T19:00:00.000Z",end:"2030-01-07T21:00:00.000Z"}};
export function createTimePreview(grove:ArtistGrove){
 const catalog:BookingArtistRecord[]=initialStudio().map((artist,i)=>{
  const base={artistId:artist.id,revision:"initial",description:"Fictional service",published:true,enabled:true,bookingMode:null};
  return {artist,revision:"initial",slug:"sample-artist-"+(i+1),formerSlugs:["former-artist-"+(i+1)],calendar:{artistId:artist.id,revision:"initial",timeZone:"America/Los_Angeles",weekly:[{weekday:1,startMinute:600,endMinute:1080}],exceptions:[],customDuration:{minimum:60,maximum:240,increment:30},startIncrement:30,bufferBefore:15,bufferAfter:15,minimumNotice:0,bookingHorizon:86400},offerings:[
   {...base,id:artist.id+"-fixed",slug:"fixed-session",name:"Sample fixed session",kind:"defined",durationMinutes:60,price:{currency:"USD",minor:15000}},
   {...base,id:artist.id+"-custom",slug:"custom-session",name:"Sample custom duration",kind:"custom",hourlyRate:{currency:"USD",minor:10000}}]};
 });
 return new TimeGarden(catalog,catalog.map(r=>({id:r.artist.id+"-appointment",artistId:r.artist.id,session:{start:"2030-01-07T19:30:00.000Z",end:"2030-01-07T20:30:00.000Z"},occupied:{start:"2030-01-07T19:15:00.000Z",end:"2030-01-07T20:45:00.000Z"}})),grove,demoNow);
}
