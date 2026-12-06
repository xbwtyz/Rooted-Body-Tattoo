import {test} from "node:test";
import assert from "node:assert/strict";
import {migrationPlan,migrationRedirectsEnabled} from "../apps/web/src/content/migration-plan.ts";
import {brandAssets} from "../apps/web/src/content/brand-assets.ts";
import {approvedAsset} from "../apps/web/src/content/asset-status.ts";
import {readFileSync} from "node:fs";
test("migration inventory has unique local sources and no self redirects",()=>{
 assert.equal(new Set(migrationPlan.map(x=>x.source)).size,migrationPlan.length);
 for(const entry of migrationPlan){assert.match(entry.source,/^\/[a-z0-9/-]+$/);if(entry.destination!==null){assert.match(entry.destination,/^\/[a-z0-9/-]+$/);assert.notEqual(entry.source,entry.destination);}assert.ok(entry.reason.trim());}
});
test("sensitive intake and unimplemented booking migration remain blocked",()=>{
 assert.equal(migrationPlan.find(x=>x.source==="/intake-form").destination,null);
 for(const p of ["/sara-booking-seattle","/sara-inquiry","/aftercare","/intake-form"])assert.equal(migrationPlan.find(x=>x.source===p).status,"blocked");
 assert.equal(migrationRedirectsEnabled,false);
});
test("preview config contains no activated redirects and retains noindex",()=>{
 const config=readFileSync(new URL("../apps/web/next.config.ts",import.meta.url),"utf8");
 assert.doesNotMatch(config,/async redirects\s*\(/);assert.match(config,/X-Robots-Tag/);assert.match(config,/noindex, nofollow/);
});
test("original image budget and resolver are intact",()=>{
 assert.ok(brandAssets.logo.bytes+brandAssets.portrait.bytes<=450000);
 assert.equal(approvedAsset("logo"),"/brand/rooted-body-logo.webp");
 assert.equal(approvedAsset("portrait"),"/brand/sara-berlin.webp");
});
