import {SyntheticReservationLedger} from "../../apps/web/src/domain/reservations.ts";
import {availabilityForOffering} from "../../apps/web/src/domain/offerings.ts";
import {submitRequest,issueOffer,acceptOffer} from "../../apps/web/src/domain/requests.ts";
import {catalog,artistRecord,guestRecord,fixedRequest,customRequest} from "./offerings.ts";
import {query} from "./calendar.ts";
import {client,customer,artistA} from "./studio.ts";
import {intakeConfig,intake,requestInput,quote} from "./requests.ts";
export const clock="2030-01-07T00:01:00.000Z";
export const deadline="2030-01-07T00:31:00.000Z";
export const beforeDeadline="2030-01-07T00:30:59.999Z";
export const noDepositCatalog=[{...artistRecord,artist:{...artistRecord.artist,deposit:{kind:"amount" as const,amount:{currency:"USD" as const,minor:0}}}},guestRecord];
export function instantInput(cat:unknown=catalog,id="instant-a",selection:unknown=fixedRequest){
 const result=availabilityForOffering(cat,selection,clock,query.window,[]);
 if(!result.ok||result.slots.length===0||result.selection.price.kind==="rounding-pending")throw new Error("Invalid fixture");
 return {id,selection,previous:result.selection,candidate:result.slots[0],acceptedPrice:result.selection.price.amount,intake};
}
export function acceptedRequest(cat:unknown=catalog,id="request-a",proposal:unknown=quote){
 const request=submitRequest(cat,intakeConfig,client,customer,{...requestInput,id},query.now,[]);
 if(!request.ok)throw new Error(request.reason);
 const offered=issueOffer(request.request,artistA,cat,request.request.revision,query.now,proposal,[]);
 if(!offered.ok||!offered.request.offer)throw new Error("Fixture offer failed");
 const o=offered.request.offer;
 const accepted=acceptOffer(offered.request,client,customer,cat,offered.request.revision,clock,{offerId:o.id,price:o.price,session:o.candidate.session},[]);
 if(!accepted.ok)throw new Error(accepted.reason);
 return accepted.request;
}
export function ledger(changes:Record<string,unknown>={}){
 return new SyntheticReservationLedger({catalog,intakeConfigs:[intakeConfig,{...intakeConfig,artistId:guestRecord.artist.id}],requests:[],occupancy:[],now:clock,...changes});
}
