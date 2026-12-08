// D-104 explicit build-only witness; no automatic import-time network or route.
import {keykeeperProbe} from "./keykeeper-preflight.ts";
type Env=Readonly<Record<string,string|undefined>>;
type Probe=typeof keykeeperProbe;
type Factory=Parameters<Probe>[1];
export async function livingPassage(env:Env,checkedOutSha:string,factory:Factory,clock:()=>number=Date.now):Promise<Awaited<ReturnType<Probe>>>{
 const denied=()=>Object.freeze({ok:false,stage:"configuration" as const});
 try{
  const sha=env.ROOTED_PREFLIGHT_APPROVED_SHA;
  if(env.VERCEL!=="1"||env.VERCEL_ENV!=="preview"||env.VERCEL_GIT_PROVIDER!=="github"||
     env.VERCEL_GIT_REPO_OWNER?.toLowerCase()!=="xbwtyz"||
     env.VERCEL_GIT_REPO_SLUG?.toLowerCase()!=="rooted-body-tattoo"||
     env.VERCEL_GIT_COMMIT_REF!=="feature/studio-foundation"||
     !sha||! /^[0-9a-f]{40}$/.test(sha)||sha!==env.VERCEL_GIT_COMMIT_SHA||sha!==checkedOutSha||
     env.GITHUB_ACTIONS!==undefined||env.ROOTED_PREFLIGHT_MODE!=="approved-dev-probe"||
     env.ROOTED_AUTH_ACTIVATION!==undefined||env.ROOTED_SITE_ORIGIN!==undefined||
     env.ROOTED_AUTH_APPROVED_ORIGIN!==undefined||env.ROOTED_VAULT_RETENTION_MS!=="3600000")return denied();
  const host=env.VERCEL_URL;
  if(!host||! /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/.test(host))return denied();
  // The deployment-specific origin is local to the probe; never mutate env
  // or implicitly authorize a later authentication origin or callback.
  const origin="https://"+host;
  return await keykeeperProbe({...env,ROOTED_SITE_ORIGIN:origin,ROOTED_AUTH_APPROVED_ORIGIN:origin},factory,clock);
 }catch{return denied();}
}
