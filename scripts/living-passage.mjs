// Explicit operator entry point. Not a build hook, HTTP route or CI task.
import {execFileSync} from "node:child_process";
try{
 const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();
 const {livingPassage}=await import("../apps/web/src/server/living-passage.ts");
 const {createDriverPool}=await import("../apps/web/src/server/living-bridge.ts");
 const result=await livingPassage(process.env,sha,createDriverPool);
 if(result.ok&&result.stage==="complete")console.log("LIVING_PASSAGE_OK");
 else{console.log(result.stage==="connection"?"LIVING_PASSAGE_CONNECTION_DENIED":"LIVING_PASSAGE_CONFIGURATION_DENIED");process.exitCode=1;}
}catch{console.log("LIVING_PASSAGE_CONFIGURATION_DENIED");process.exitCode=1;}
