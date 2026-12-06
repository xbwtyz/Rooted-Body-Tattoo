import type {IntakeConfig} from "../../apps/web/src/domain/intake.ts";
import {customRequest} from "./offerings.ts";
export const intakeConfig:IntakeConfig={artistId:"artist-a",revision:"intake-one",studioFields:[
 {id:"placement",label:"Synthetic placement",required:true,kind:"text",maxLength:80},
 {id:"size",label:"Synthetic size",required:false,kind:"text",maxLength:80},
 {id:"concept",label:"Synthetic concept",required:true,kind:"text",maxLength:200},
 {id:"budget",label:"Synthetic budget",required:false,kind:"budget"}],
 artistFields:[{id:"sample-extra",label:"Sample extra",required:false,kind:"text",maxLength:80}],
 references:{enabled:true,required:false,maxCount:2,maxBytes:100000,allowedTypes:["image/webp"]}};
export const intake={revision:"intake-one",answers:[{fieldId:"placement",value:"Synthetic placement"},{fieldId:"concept",value:"Synthetic concept"}],references:[]};
export const requestInput={id:"request-a",selection:customRequest,preferred:null,intake};
export const quote={id:"quote-one",durationMinutes:90,session:{start:"2030-01-07T18:30:00.000Z",end:"2030-01-07T20:00:00.000Z"},price:{currency:"USD",minor:13500}};
