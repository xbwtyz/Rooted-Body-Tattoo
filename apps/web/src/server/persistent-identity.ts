// LI-01/02/06–08: durable identity transaction adapter. Server only.
// Backend must provide a single authoritative SQL transaction, not REST calls.
import {TrustedIdentityDirectory} from "../domain/trusted-identity.ts";
import type {IdentitySnapshot,IdentityEvidence} from "../domain/trusted-identity.ts";
import {serverEvidenceReference} from "./identity-boundary.ts";
import type {IdentityAuthorityStore,IdentityAuthorityTransaction,VerifiedIdentitySession} from "./identity-boundary.ts";
if(typeof window!=="undefined")throw new Error("SERVER_IDENTITY_ONLY");
type Purpose="artist-invitation"|"customer-claim";
export type PersistentClaim=Readonly<{id:string;purpose:Purpose;targetId:string;sessionId:string;subject:string;email:string;issuedAt:string;expiresAt:string;consumedAt:string|null;revokedAt:string|null}>;
export type ClaimConsumption=Readonly<{id:string;at:string}>;
export interface LockedIdentityState {
 // Read full normalized identity, booking flags and history after taking locks.
 // Must fail closed on missing singleton, conflicting role bindings, or partial data.
 snapshot():Promise<unknown>;
 // These synchronous projections MUST come from locked, authoritative rows,
 // including current auth.sessions and local session denials; no JWT-only fallback.
 currentSession(id:string):unknown;
 claims(purpose:Purpose,targetId:string,sessionId:string):readonly PersistentClaim[];
 target(action:string,id:string,snapshot:IdentitySnapshot):unknown;
 // Atomic CAS: update identity revision, account/role/profile/customer records,
 // invitation state, audit, flags and optional claim consumption in one commit.
 // Must return false on stale revision, lost lock, session/claim conflict or
 // persistence failure. Never replace unrelated domain state or booking data.
 commit(before:IdentitySnapshot,after:IdentitySnapshot,consumption:ClaimConsumption|null,sessionId:string):Promise<boolean>;
}
export interface IdentityTransactionBackend {
 // Must roll back on throw, return only after successful commit, never auto-retry.
 locked<T>(work:(state:LockedIdentityState)=>Promise<T>,session?:VerifiedIdentitySession):Promise<T>;
}
export class PersistentIdentityAuthority implements IdentityAuthorityStore {
 private readonly backend:IdentityTransactionBackend;
 constructor(backend:IdentityTransactionBackend){this.backend=backend;}
 async transaction<T>(work:(tx:IdentityAuthorityTransaction)=>T,session?:VerifiedIdentitySession):Promise<T>{
  return this.backend.locked(async locked=>{
   const loaded=await locked.snapshot();
   let directory:TrustedIdentityDirectory|null=null;
   let admitted:IdentityEvidence|null=null;
   let claim:PersistentClaim|null=null;
   let consumption:ClaimConsumption|null=null;
   const before=TrustedIdentityDirectory.restore(loaded,{verify:()=>null}).snapshot();
   const tx:IdentityAuthorityTransaction={
    currentSession:id=>structuredClone(locked.currentSession(id)),
    claim:(purpose,id,session)=>{
     if(claim)throw Error("IDENTITY_CLAIM_REPEAT");
     const rows=locked.claims(purpose,id,session);
     if(rows.length!==1)return null;
     claim=structuredClone(rows[0]);return structuredClone(claim);
    },
    directoryFor:evidence=>{
     if(directory)throw Error("IDENTITY_DIRECTORY_REPEAT");
     admitted=structuredClone(evidence);
     directory=TrustedIdentityDirectory.restore(before,{verify:ref=>ref===serverEvidenceReference?admitted:null});
     return directory;
    },
    target:(action,id)=>structuredClone(locked.target(action,id,before)),
    consumeClaim:(id,at)=>{
     if(!claim||claim.id!==id||claim.consumedAt!==null||claim.revokedAt!==null||consumption)return false;
     consumption={id,at};return true;
    }
   };
   const result=work(tx);
   // TS control flow cannot see assignments performed in the synchronous callback.
   const active=directory as TrustedIdentityDirectory|null;
   const evidence=admitted as IdentityEvidence|null;
   const consumed=consumption as ClaimConsumption|null;
   if(active){
    const after=active.snapshot();
    if(after.revision!==before.revision){
     if(!evidence||after.revision!==before.revision+1||
       (evidence.purpose!=="session")!==Boolean(consumed)||
       !await locked.commit(before,after,consumed,evidence.sessionId))throw Error("IDENTITY_COMMIT_CONFLICT");
    }else if(consumed)throw Error("IDENTITY_CLAIM_WITHOUT_TRANSITION");
   }else if(consumed)throw Error("IDENTITY_CLAIM_WITHOUT_DIRECTORY");
   return structuredClone(result);
  },session);
 }
}
