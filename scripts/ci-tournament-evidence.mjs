// Validate exactly one result from each engine, matching workload and sample.
import {readFileSync,appendFileSync} from "node:fs";
import assert from "node:assert/strict";
const [file,rawSize,sample]=process.argv.slice(2),size=Number(rawSize);
assert.ok([10,50,100,250,500].includes(size));
assert.ok(["all","1","2","3"].includes(sample));
const lines=readFileSync(file,"utf8").split(/\r?\n/);
function metric(marker,completion){
 const matches=lines.filter(l=>l.startsWith(marker+" "));
 assert.equal(matches.length,1,"Missing or duplicate "+marker);
 assert.equal(lines.filter(l=>l===completion).length,1,"Missing completion "+completion);
 const x=JSON.parse(matches[0].slice(marker.length+1));
 assert.equal(x.bookings,size);assert.equal(x.sample,sample);
 assert.equal(x.sampleCount,sample==="all"?3:1);
 const sizes=[10,50,100,250,500],index=sizes.indexOf(size);
 assert.equal(x.revision,(index+1)*2);
 assert.equal(x.batchSize,size-(sizes[index-1]??0)-1);
 for(const n of [x.batchMs,x.singleCheckoutMs,x.databaseBytes,x.journalBytes,
  ...[x.load,x.restore].flatMap(v=>[v.minMs,v.medianMs,v.maxMs])]){
   assert.ok(Number.isFinite(n)&&n>0,"Invalid timing or size");
 }
 for(const v of [x.load,x.restore]){
  assert.ok(v.minMs<=v.medianMs&&v.medianMs<=v.maxMs);
  if(sample!=="all")assert.equal(v.minMs,v.maxMs,"One sample expected");
 }
 return x;
}
const baseline=metric("ROOT_NETWORK_PERFORMANCE","ROOT_NETWORK_STORM_OK");
const checkpoint=metric("EVERGREEN_PERFORMANCE","EVERGREEN_BENCHMARK_OK");
assert.equal(baseline.revision,checkpoint.revision);
assert.equal(baseline.journalBytes,checkpoint.journalBytes,"Unequal command journal");
const speedup=baseline.singleCheckoutMs/checkpoint.singleCheckoutMs;
const report={size,sample,baseline,checkpoint,checkoutSpeedup:speedup};
console.log("EVERGREEN_PAIRED_SAMPLE "+JSON.stringify(report));
if(process.env.GITHUB_STEP_SUMMARY){
 const f=n=>n.toFixed(2);
 appendFileSync(process.env.GITHUB_STEP_SUMMARY,
  "### Evergreen paired sample — "+size+" bookings / "+sample+"\n\n"+
  "| Metric | Reference (ms) | Checkpoint (ms) |\n|---|---:|---:|\n"+
  "| Batch fill | "+f(baseline.batchMs)+" | "+f(checkpoint.batchMs)+" |\n"+
  "| Single checkout | "+f(baseline.singleCheckoutMs)+" | "+f(checkpoint.singleCheckoutMs)+" |\n"+
  "| Load (median) | "+f(baseline.load.medianMs)+" | "+f(checkpoint.load.medianMs)+" |\n"+
  "| Restore (median) | "+f(baseline.restore.medianMs)+" | "+f(checkpoint.restore.medianMs)+" |\n\n"+
  "Paired checkout speedup: **"+f(speedup)+"×**. Each numbered lane has one load and one recovery sample per engine; combine three lanes by size for cross-runner medians.\n");
}
