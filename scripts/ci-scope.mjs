// Conservative base-to-candidate routing. Uncertainty runs the DB suite.
import {execFileSync} from "node:child_process";
import {appendFileSync} from "node:fs";
const out=process.env.GITHUB_OUTPUT;
let required=true;
try{
 const base=process.env.DIFF_BASE;
 if(!base||!(/^[0-9a-f]{40}$/).test(base)||/^0+$/.test(base))throw new Error("No usable base");
 const paths=execFileSync("git",["diff","--no-renames","--name-only","-z",base,"HEAD"],{encoding:"utf8",maxBuffer:16*1024*1024}).split("\0").filter(Boolean);
 // Only explicitly safe documentation/presentation-only paths may skip.
 // Changes to package, CI, source domain, fixtures, SQL, unknown paths run DB tests.
 const safe=p=>/^docs\//.test(p)&&!/^docs\/(operations|flows|contributing)\//.test(p)
  ||/^apps\/web\/src\/(app|components)\/.*\.(css|svg|png|webp|jpg|jpeg)$/.test(p)
  ||/^public\/.*\.(svg|png|webp|jpg|jpeg)$/.test(p);
 required=paths.some(p=>!safe(p));
 console.log("Compared "+base+" to candidate; "+paths.length+" changed paths; database="+required);
}catch(e){console.log("Conservative database route: "+e.message);}
appendFileSync(out,"database="+String(required)+"\n");
