// Exact partition of tracked routine test files; reject omissions and duplicates.
import {readdirSync} from "node:fs";
import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
const groups=[["reservations"],["payment-bud"],["calendar","time-garden"],["offerings","flourishing-calendar","welcoming-gate"],["requests","tending-hands","first-consultation","reserved-seed","returning-visitor"],["woven-garden"],["booking-bloom"],["authorization","first-sprout","trusted-identity","living-connection","secret-garden","first-breath","open-gate"],["contracts","foundation","guardian-vines"],["demo","living-content","golden-key"],["design","public-garden","artist-grove"],["second-bloom","security","private-passage"]];
const all=groups.flat().map(x=>"tests/"+x+".test.mjs");
const actual=readdirSync("tests").filter(x=>x.endsWith(".test.mjs")).map(x=>"tests/"+x).sort();
assert.equal(new Set(all).size,all.length,"Duplicate test assignment");
assert.deepEqual([...all].sort(),actual,"Shard plan does not cover every routine test file");
const i=Number(process.argv[2]);assert.ok(Number.isInteger(i)&&i>=1&&i<=groups.length);
const selected=groups[i-1].map(x=>"tests/"+x+".test.mjs");
console.log("Node shard "+i+"/"+groups.length+": "+selected.join(", "));
const result=spawnSync(process.execPath,["--experimental-strip-types","--test",...selected],{stdio:"inherit"});
if(result.error)throw result.error;
process.exitCode=result.status??1;
