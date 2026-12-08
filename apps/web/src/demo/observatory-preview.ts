// Isolated fictional management workspace. No live identity or case grants.
import {createGroveEnvironment,groveNow} from "./grove-preview.ts";
import {createTimePreview} from "./time-preview.ts";
import {createTendingPreview} from "./tending-preview.ts";
import {inviteSample} from "./model.ts";
import type {OperationalGrant} from "../domain/guardian-vines.ts";
export const observatoryNow=groveNow;
export const observatoryCaseOptions=[
 {value:"demo-artist-a-appointment",label:"Sample granted appointment"},
 {value:"demo-artist-a-request",label:"Sample independently granted request"},
 {value:"demo-artist-b-appointment",label:"Sample ungranted appointment"},
 {value:"missing-sample-case",label:"Unavailable sample reference"}
] as const;
export const observatorySessions=[
 {value:"anonymous",label:"No verified session"},
 {value:"management",label:"Verified fictional management"},
 {value:"resident",label:"Fictional resident artist"},
 {value:"visiting",label:"Fictional visiting artist"},
 {value:"customer-a",label:"Fictional customer"},
 {value:"inactive",label:"Deactivated artist"}
] as const;
export function createObservatoryPreview(){
 const e=createGroveEnvironment(),time=createTimePreview(e.grove);
 const grants:OperationalGrant[]=[
 {id:"sample-support-a",accountId:"demo-manager",bookingId:"demo-artist-a-appointment",purpose:"booking-support",issuedAt:groveNow,expiresAt:"2030-01-01T13:00:00.000Z"},
 {id:"sample-support-request-a",accountId:"demo-manager",bookingId:"demo-artist-a-request",purpose:"booking-support",issuedAt:groveNow,expiresAt:"2030-01-01T12:30:00.000Z"}
 ];
 const store=createTendingPreview(e.directory,time,grants);
 function invite(reference:string,now:string){
  const s=e.directory.snapshot(),next=inviteSample(s.artists),artist=next.find(a=>a.id==="demo-invitation");
  if(next===s.artists||!artist)return false;
  return e.directory.inviteArtist(s.revision,now,reference,{id:"sample-management-invitation",email:"invited@example.invalid",artist}).ok;
 }
 return {store,time,invite};
}
