// No provider connection until exact approved DEV preview configuration is present.
import {approvedGateOrigin,createOpenGate,inactiveGate} from "../../../server/open-gate.ts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
let cached:ReturnType<typeof createOpenGate>|undefined;
let cachedOrigin:string|undefined;
async function dispatch(req:Request){
 const origin=approvedGateOrigin(process.env);
 if(!origin||new URL(req.url).origin!==origin)return inactiveGate();
 try{
  if(!cached||cachedOrigin!==origin){
   const retention=Number(process.env.ROOTED_VAULT_RETENTION_MS);
   if(!Number.isSafeInteger(retention)||retention<=0)return inactiveGate();
   const {buildLivingBridge}=await import("../../../server/living-bridge.ts");
   if(!cached||cachedOrigin!==origin){
    const bridge=buildLivingBridge(process.env,origin,retention,Date.now,fetch,true);
    cached=createOpenGate(origin,bridge.handle);cachedOrigin=origin;
   }
  }
  return await cached(req);
 }catch{return new Response("Access unavailable",{status:503,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});}
}
export const GET=dispatch;
export const POST=dispatch;
