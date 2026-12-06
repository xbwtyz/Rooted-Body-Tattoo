// Provider-independent synthetic intake contracts. No collection endpoint or storage access.
import {isId,isMoney,isReferenceAsset} from "./contracts.ts";
import type {Money,ReferenceAsset} from "./contracts.ts";
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>typeof v==="object"&&v!==null&&!Array.isArray(v);
export function denseArray(v:unknown):v is unknown[]{return Array.isArray(v)&&Array.from(v).every((_,i)=>Object.prototype.hasOwnProperty.call(v,i));}
const integer=(v:unknown,min=0):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min;
const baseFields=["placement","size","concept","budget"] as const;
type Field=Readonly<{id:string;label:string;required:boolean;kind:"text";maxLength:number}|{id:string;label:string;required:boolean;kind:"budget"}>;
export type IntakeConfig=Readonly<{artistId:string;revision:string;studioFields:readonly Field[];artistFields:readonly Field[];references:Readonly<{enabled:boolean;required:boolean;maxCount:number;maxBytes:number;allowedTypes:readonly string[]}>}>;
export type IntakeAnswer=Readonly<{fieldId:string;value:string|Money}>;
export type PrivateReference=ReferenceAsset&Readonly<{contentType:string;bytes:number}>;
export type ValidatedIntake=Readonly<{revision:string;answers:readonly IntakeAnswer[];references:readonly PrivateReference[]}>;
const imageTypes=["image/jpeg","image/png","image/webp"];
const fieldValid=(v:unknown):v is Field=>obj(v)&&isId(v.id)&&typeof v.label==="string"&&!!v.label.trim()&&typeof v.required==="boolean"&&
 ((v.kind==="text"&&integer(v.maxLength,1))||v.kind==="budget");
export function isPrivateReference(v:unknown):v is PrivateReference{
 return obj(v)&&isReferenceAsset(v)&&typeof v.contentType==="string"&&imageTypes.includes(v.contentType)&&integer(v.bytes,1);
}
export function isIntakeConfig(v:unknown):v is IntakeConfig{
 if(!obj(v)||!isId(v.artistId)||!isId(v.revision)||!denseArray(v.studioFields)||!v.studioFields.every(fieldValid)||!denseArray(v.artistFields)||!v.artistFields.every(fieldValid)||!obj(v.references))return false;
 const studioFields=v.studioFields;
 const fields=[...studioFields,...v.artistFields], refs=v.references;
 if(new Set(fields.map(f=>f.id)).size!==fields.length)return false;
 // Approved base fields must be present in studio config; requiredness is supplied.
 if(!baseFields.every(id=>studioFields.some(f=>f.id===id&&f.kind===(id==="budget"?"budget":"text"))))return false;
 return typeof refs.enabled==="boolean"&&typeof refs.required==="boolean"&&integer(refs.maxCount)&&integer(refs.maxBytes,1)&&
 denseArray(refs.allowedTypes)&&refs.allowedTypes.every(t=>typeof t==="string"&&imageTypes.includes(t))&&
 new Set(refs.allowedTypes).size===refs.allowedTypes.length&&(!refs.required||refs.enabled)&&
 (!refs.enabled||refs.maxCount>0&&refs.allowedTypes.length>0);
}
export type IntakeResult=Readonly<{ok:true;intake:ValidatedIntake}>|Readonly<{ok:false;reason:"INVALID_INTAKE_CONFIG"|"INVALID_INTAKE"|"REQUIRED_FIELD"|"INVALID_REFERENCE"|"REQUIRED_REFERENCE"}>;
export function validateIntake(config:unknown,requestId:unknown,input:unknown):IntakeResult{
 if(!isIntakeConfig(config))return {ok:false,reason:"INVALID_INTAKE_CONFIG"};
 if(!isId(requestId)||!obj(input)||input.revision!==config.revision||!denseArray(input.answers)||!denseArray(input.references))return {ok:false,reason:"INVALID_INTAKE"};
 const fields=[...config.studioFields,...config.artistFields],answers: IntakeAnswer[]=[];
 const seen=new Set<string>();
 for(const answer of input.answers){
  if(!obj(answer)||!isId(answer.fieldId)||seen.has(answer.fieldId))return {ok:false,reason:"INVALID_INTAKE"};
  const field=fields.find(f=>f.id===answer.fieldId);if(!field)return {ok:false,reason:"INVALID_INTAKE"};
  seen.add(field.id);
  if(field.kind==="text"){
   if(typeof answer.value!=="string"||answer.value.length>field.maxLength||!answer.value.trim())return {ok:false,reason:"INVALID_INTAKE"};
   answers.push({fieldId:field.id,value:answer.value});
  }else{
   if(!isMoney(answer.value))return {ok:false,reason:"INVALID_INTAKE"};
   answers.push({fieldId:field.id,value:{currency:"USD",minor:answer.value.minor}});
  }
 }
 if(fields.some(f=>f.required&&!seen.has(f.id)))return {ok:false,reason:"REQUIRED_FIELD"};
 const refs=config.references;
 if((!refs.enabled&&input.references.length>0)||input.references.length>refs.maxCount)return {ok:false,reason:"INVALID_REFERENCE"};
 if(refs.required&&!input.references.length)return {ok:false,reason:"REQUIRED_REFERENCE"};
 const references:PrivateReference[]=[],ids=new Set<string>();
 for(const r of input.references){
  if(!isPrivateReference(r)||r.bookingId!==requestId||ids.has(r.id)||!refs.allowedTypes.includes(r.contentType)||r.bytes>refs.maxBytes)return {ok:false,reason:"INVALID_REFERENCE"};
  ids.add(r.id);references.push({id:r.id,bookingId:r.bookingId,storageKey:r.storageKey,contentType:r.contentType,bytes:r.bytes});
 }
 return {ok:true,intake:{revision:config.revision,answers,references}};
}
