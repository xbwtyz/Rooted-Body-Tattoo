// Explicit no-network activation config witness; not a default build hook.
import {execFileSync} from "node:child_process";
import {gateOriginDecision} from "../apps/web/src/server/open-gate.ts";
const fail=reason=>{console.log("ROOTED_GATE_BUILD_DENIED "+reason);process.exitCode=1;};
try{
 const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();
 if(sha!==process.env.ROOTED_AUTH_APPROVED_SHA)fail("CHECKOUT");
 else if(process.env.GITHUB_ACTIONS!==undefined)fail("CI_CONTEXT");
 else{
  const result=gateOriginDecision(process.env);
  if(!result.ok)fail(result.reason);
  else if(process.env.ROOTED_VAULT_RETENTION_MS!=="3600000")fail("RETENTION");
  else console.log("ROOTED_GATE_BUILD_OK");
 }
}catch{fail("OTHER");}
