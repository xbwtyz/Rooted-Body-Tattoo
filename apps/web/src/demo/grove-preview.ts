// Explicit client-only synthetic scenario. These references are fixture selectors,
// not credentials; this module must never handle real records or live authorization.
import {ArtistGrove} from "../domain/artist-grove.ts";
import type {GroveRecord} from "../domain/artist-grove.ts";
import {TrustedIdentityDirectory} from "../domain/trusted-identity.ts";
import {demoNow,initialStudio} from "./model.ts";
export const groveNow=demoNow;
export const scenarios=[
 {value:"anonymous",label:"No session",artistId:"demo-artist-a"},
 {value:"resident",label:"Resident artist",artistId:"demo-artist-a"},
 {value:"visiting",label:"Visiting artist",artistId:"demo-artist-b"},
 {value:"management",label:"Management",artistId:"demo-artist-a"},
 {value:"cross-artist",label:"Resident accessing another artist",artistId:"demo-artist-b"},
 {value:"inactive",label:"Deactivated artist",artistId:"demo-artist-c"},
 {value:"customer-a",label:"Customer A — explicit acceptance",artistId:"demo-artist-a"},
 {value:"customer-b",label:"Customer B — explicit acceptance",artistId:"demo-artist-b"},
 {value:"guest-checkout",label:"Fictional guest (no account)",artistId:"demo-artist-a"},
 {value:"guest-linked",label:"Fictional guest after optional account link",artistId:"demo-artist-a"}
] as const;
export type Scenario=typeof scenarios[number]["value"];
export const sampleCustomers=[
 {id:"demo-client-a",accountId:"demo-client-account-a",email:"client-a@example.invalid"},
 {id:"demo-client-b",accountId:"demo-client-account-b",email:"client-b@example.invalid"}
] as const;
export const sampleGuest={id:"demo-client-guest",accountId:null,email:"guest@example.invalid"} as const;
export function createGroveEnvironment(){
 const artists=[...initialStudio(),{...initialStudio()[0],id:"demo-artist-c",accountId:"demo-account-c",displayName:"Sample inactive artist",status:"deactivated" as const}];
 const directory=new TrustedIdentityDirectory({now:groveNow,artists,customers:[...sampleCustomers,sampleGuest],bookings:[],accounts:[
 ...sampleCustomers.map(c=>({id:c.accountId,subject:"subject-"+c.id,status:"active",binding:{kind:"customer",customerId:c.id}})),
 ...artists.map(a=>({id:a.accountId,subject:"subject-"+a.id,status:a.status,binding:{kind:"artist",artistId:a.id}})),
 {id:"demo-manager",subject:"subject-manager",status:"active",binding:{kind:"management"}}]},
 {verify(reference,now){
  const subjects:Record<string,string>={resident:"subject-demo-artist-a",visiting:"subject-demo-artist-b",management:"subject-manager","cross-artist":"subject-demo-artist-a",inactive:"subject-demo-artist-c","customer-a":"subject-demo-client-a","customer-b":"subject-demo-client-b"};
  if(reference==="guest-claim")return {subject:"subject-demo-client-guest",email:sampleGuest.email,emailVerified:true,sessionId:"fixture-guest-claim",issuedAt:groveNow,expiresAt:"2030-01-02T12:00:00.000Z",purpose:"customer-claim",targetId:sampleGuest.id};
  subjects["guest-linked"]="subject-demo-client-guest";
  if(!Object.hasOwn(subjects,reference))return null;
  return {subject:subjects[reference],email:"fixture@example.invalid",emailVerified:true,sessionId:"fixture-"+reference,
   issuedAt:groveNow,expiresAt:"2030-01-02T12:00:00.000Z",purpose:"session",targetId:null};
 }});
 const seed:GroveRecord[]=artists.map(a=>({revision:0,artist:a,portfolio:[1,2].map(n=>({id:a.id+"-art-"+n,artistId:a.id,assetId:"sample-leaf-"+n,alt:"Abstract leaf sample "+n,published:false}))}));
 return {grove:new ArtistGrove(seed,directory,groveNow),directory};
}
export function createGrovePreview(){return createGroveEnvironment().grove;}
export function parseGroveDeposit(kind:"none"|"amount"|"percentage",value:string){
 if(kind==="none")return {ok:true as const,setting:null};
 if(!/^\d+(?:\.\d{1,2})?$/.test(value))return {ok:false as const};
 const [whole,fraction=""]=value.split(".");
 const units=Number(whole)*100+Number(fraction.padEnd(2,"0"));
 if(!Number.isSafeInteger(units)||(kind==="percentage"&&units>10000))return {ok:false as const};
 return {ok:true as const,setting:kind==="amount"?{kind:"amount" as const,amount:{currency:"USD" as const,minor:units}}:{kind:"percentage" as const,basisPoints:units}};
}
