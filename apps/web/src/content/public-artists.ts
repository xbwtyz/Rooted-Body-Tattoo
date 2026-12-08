import {publicArtist} from "../domain/contracts.ts";
import type {Artist} from "../domain/contracts.ts";
export type PublicProfile=Readonly<{slug:string;name:string;role:string;biography:string;portrait:"portrait"|null}>;
export type ProfileSource=Readonly<{slug:string;role:string;artist:Artist;portrait:"portrait"|null}>;
// Real owner-approved name and role; synthetic identifier only, not a connected account.
const source:readonly ProfileSource[]=[{
  slug:"sara-berlin",role:"Owner & lead artist",portrait:"portrait",
  artist:{id:"preview-sara",accountId:"synthetic-account-sara",status:"active",engagement:"resident",displayName:"Sara Berlin",biography:"",published:true,bookingMode:"both",publicPricing:false,startingPrice:null,deposit:null}
}];
export function projectProfiles(records:readonly ProfileSource[]):PublicProfile[]{
  return records.flatMap(r=>{
    const a=publicArtist(r.artist);
    if(!a||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.slug)))return [];
    return [{slug:r.slug,name:a.displayName,role:r.role,biography:a.biography,portrait:r.portrait}];
  });
}
export function listProfiles():PublicProfile[]{return projectProfiles(source);}
export function findProfile(slug:string):PublicProfile|null{return listProfiles().find(a=>a.slug===slug)??null;}
// Geometry-only layout illustrations, never attributed to an artist or presented as tattoos.
export const gallerySamples=[
  {id:"sample-one",label:"Tall image layout",aspect:"portrait"},
  {id:"sample-two",label:"Wide image layout",aspect:"landscape"},
  {id:"sample-three",label:"Square image layout",aspect:"square"},
] as const;
