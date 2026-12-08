// Durable bounded admission. No raw email stored or logged.
import {createHmac} from "node:crypto";
import type {IdentitySqlPool} from "./postgres-identity.ts";
if(typeof window!=="undefined")throw Error("SERVER_IDENTITY_ONLY");
export type LoginAdmission=(email:string)=>Promise<boolean>;
export function createLoginAdmission(pool:IdentitySqlPool,encoded:string):LoginAdmission{
 if(!/^[A-Za-z0-9_-]{43}$/.test(encoded))throw Error("LOGIN_GUARD_KEY");
 const key=Buffer.from(encoded,"base64url");
 if(key.length!==32||key.toString("base64url")!==encoded)throw Error("LOGIN_GUARD_KEY");
 return async email=>{
  const bucket=createHmac("sha256",key).update("rooted-dev-login|"+email.trim().toLowerCase()).digest("hex");
  const c=await pool.connect();let committed=false;
  try{
   await c.query("BEGIN");
   const r=await c.query("SELECT to_jsonb(root_login_guard.admit($1::text)) AS value",[bucket]);
   const admitted=r[0];
   if(r.length!==1||typeof admitted!=="boolean")throw Error("LOGIN_GUARD_RESULT");
   await c.query("COMMIT");committed=true;return admitted;
  }finally{await c.release(!committed);}
 };
}
