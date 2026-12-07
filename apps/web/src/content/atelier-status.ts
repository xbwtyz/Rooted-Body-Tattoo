import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {atelierAssets} from "./atelier-assets.ts";
import type {AtelierKey} from "./atelier-assets.ts";
export function approvedAtelier(key:AtelierKey):string|null{
 if(!Object.hasOwn(atelierAssets,key))return null;
 const a=atelierAssets[key];
 for(const root of [resolve(process.cwd(),"public","atelier"),resolve(process.cwd(),"apps","web","public","atelier")]){
  try{const b=readFileSync(resolve(root,a.filename));if(b.length===a.bytes&&createHash("sha256").update(b).digest("hex")===a.sha256)return "/atelier/"+a.filename;}catch{/* Missing or unavailable decorative asset: retain existing design. */}
 }
 return null;
}
