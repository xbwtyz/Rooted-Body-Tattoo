// Independent, disposable management scenario built from the same qualified
// synthetic booking engine as Grove. Never a real admin session.
import {createGroveEnvironment,groveNow} from "./grove-preview.ts";
import {createTimePreview} from "./time-preview.ts";
import {createTendingPreview} from "./tending-preview.ts";
import {inviteSample} from "./model.ts";
export function createManagementPreview(){
 const e=createGroveEnvironment(),time=createTimePreview(e.grove),store=createTendingPreview(e.directory,time);
 const report=()=>store.managementReport("management","studio-operations-and-finance",groveNow);
 const snapshot=()=>({artists:e.directory.snapshot().artists,report:report()});
 const invite=()=>{
  const s=e.directory.snapshot(),next=inviteSample(s.artists),artist=next.find(a=>a.id==="demo-invitation");
  if(next===s.artists||!artist)return false;
  return e.directory.inviteArtist(s.revision,groveNow,"management",{id:"sample-management-invitation",email:"invited@example.invalid",artist}).ok;
 };
 const deactivate=(id:string)=>{
  const view=store.managementView("management",groveNow);
  return !!view&&store.deactivate("management",view.revision,id,groveNow).ok;
 };
 return {snapshot,invite,deactivate};
}
