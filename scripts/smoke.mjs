import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {atelierAssets} from "../apps/web/src/content/atelier-assets.ts";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const port = 3179;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "apps/web", "--hostname", "127.0.0.1", "--port", String(port)], { stdio: "inherit" });
const exited = once(server, "exit");
try {
  let response;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error("Preview server exited before readiness");
    try { response = await fetch("http://127.0.0.1:" + port, { signal: AbortSignal.timeout(1000) }); break; } catch { await delay(500); }
  }
  assert.ok(response, "Preview server did not become ready");
  assert.equal(response.status, 200);
  const routes = [
    ["/", "Art with roots."],
    ["/artists", "Artists"],
    ["/artists/sara-berlin", "Sara Berlin"],
    ["/gallery", "Gallery"],
    ["/booking", "Booking"],
    ["/information", "Information"],
    ["/information/preparation","Tattoo preparation"], ["/information/aftercare","Tattoo aftercare"], ["/information/faq","Frequently asked questions"], ["/information/studio","Studio information"],
    ["/design-preview", "Root System Foundation"],
    ["/preview/artist", "Artist portal preview"],
    ["/preview/artist/grove", "The Artist\u0027s Grove"], ["/preview/management", "Management preview"], ["/preview/atlas","The Garden Atlas"], ["/preview/color","The Color of Art"], ["/preview/booking","Guided booking preview"], ["/preview/customer","Returning customer preview"], ["/preview/artist/sanctuary","Artist sanctuary preview"], ["/preview/management/observatory","Keeper observatory preview"],
  ];
  const titles=new Set(),descriptions=new Set();
  const measurements=[];
  for (const [route, heading] of routes) {
    const page = await fetch("http://127.0.0.1:" + port + route);
    assert.equal(page.status, 200, route);
    const html = await page.text();
    const title=html.match(/<title>([^<]+)<\/title>/)?.[1];
    const description=html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    assert.ok(title&&description,route+" metadata missing");
    assert.ok(!titles.has(title),route+" duplicate title");
    assert.ok(!descriptions.has(description),route+" duplicate description");
    titles.add(title);descriptions.add(description);
    const bytes=Buffer.byteLength(html);
    assert.ok(bytes<=160000,route+" decoded HTML exceeds provisional 160 KB budget");
    measurements.push({route,htmlBytes:bytes});
    assert.match(html, /<html[^>]*lang="en"/);
    assert.ok(html.includes(heading), route + " missing heading");
    assert.match(html, /name="robots"[^>]*content="noindex, nofollow"/);
    assert.ok(html.includes("Not accepting bookings or payments"));
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");
    assert.equal(page.headers.get("x-frame-options"), "DENY");
    assert.equal(page.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.equal(page.headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=()");
    assert.equal(page.headers.get("content-security-policy"), "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'");
    assert.equal(page.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.equal(page.headers.get("x-powered-by"), null);
    if (route === "/preview/management/observatory") {assert.doesNotMatch(html, /<form(?:\s|>)/i);assert.ok(html.includes("Management workspace unavailable"));assert.ok(!html.includes("Granted cases only"));}
    if (route === "/preview/artist/sanctuary") {assert.doesNotMatch(html, /<form(?:\s|>)/i);assert.ok(html.includes("Artist workspace unavailable"));assert.ok(!html.includes("Private financial statement"));}
    if (route === "/preview/customer") {assert.doesNotMatch(html, /<form(?:\s|>)/i);assert.ok(html.includes("Fictional customer workspace"));assert.ok(!html.includes("visitor-booking-1 · confirmed"));}
    if (route === "/preview/booking") {assert.doesNotMatch(html, /<form(?:\s|>)/i);assert.ok(html.includes("Fictional booking journey"));}
    if (route === "/preview/color") {assert.doesNotMatch(html, /<form(?:\s|>)/i);assert.ok(html.includes("Fictional data only"));}
    if (route === "/preview/atlas") {assert.doesNotMatch(html, /<form(?:\s|>)/i);assert.ok(html.includes("fictional data only"));}
    if (route === "/booking") {
      assert.ok(html.includes("Booking is not available in this preview."));
      assert.doesNotMatch(html, /<form(?:\s|>)/i);
    }
  }
  assert.equal((await fetch("http://127.0.0.1:"+port+"/artists/unknown-artist")).status,404);
  assert.equal((await fetch("http://127.0.0.1:"+port+"/information/unknown")).status,404);
  for(const [path,expected] of [["/brand/rooted-body-logo.webp",329692],["/brand/sara-berlin.webp",80242]]){
    const asset=await fetch("http://127.0.0.1:"+port+path);
    assert.equal(asset.status,200);assert.match(asset.headers.get("content-type")||"",/image\/webp/);
    assert.equal((await asset.arrayBuffer()).byteLength,expected);
    measurements.push({route:path,assetBytes:expected});
  }
  const artwork=[];
  for(const [key,a] of Object.entries(atelierAssets)){
    const response=await fetch("http://127.0.0.1:"+port+"/atelier/"+a.filename);
    assert.equal(response.status,200);assert.match(response.headers.get("content-type")||"",/image\/webp/);
    const b=Buffer.from(await response.arrayBuffer());assert.equal(b.length,a.bytes);assert.equal(createHash("sha256").update(b).digest("hex"),a.sha256);
    artwork.push({key,state:"verified",bytes:b.length});
  }
  assert.equal(artwork.length,9);assert.ok(artwork.every(a=>a.state==="verified"),"Every approved artwork must be present and digest verified");
  console.log("ATELIER_ASSETS "+JSON.stringify(artwork));
  for(const legacy of ["/blank-4","/sara-booking-seattle","/sara-inquiry","/intake-form","/aftercare","/copy-of-tattoo","/event"]){
    const response=await fetch("http://127.0.0.1:"+port+legacy,{redirect:"manual"});
    assert.equal(response.status,404,"legacy redirect must remain inactive: "+legacy);
  }
  console.log("SECOND_BLOOM_PAYLOADS "+JSON.stringify(measurements));
  for(const path of ["/auth/login","/auth/session","/auth/portal/management","/auth/callback?code=fixture&state=fixture"]){const r=await fetch("http://127.0.0.1:"+port+path,{redirect:"manual"});assert.equal(r.status,404,"Inactive auth route "+path);assert.equal(r.headers.get("cache-control"),"private, no-store");}
  const missing = await fetch("http://127.0.0.1:" + port + "/not-a-real-route");
  assert.equal(missing.status, 404);
  console.log("Production HTTP smoke: passed (twenty routes, security headers, noindex, booking guard, missing route)");
} finally {
  if (server.exitCode === null) server.kill("SIGTERM");
  await Promise.race([exited, delay(3000, undefined, { ref: false })]);
  if (server.exitCode === null && server.signalCode === null) server.kill("SIGKILL");
}
