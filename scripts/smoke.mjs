import assert from "node:assert/strict";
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
    ["/preview/management", "Management preview"],
  ];
  for (const [route, heading] of routes) {
    const page = await fetch("http://127.0.0.1:" + port + route);
    assert.equal(page.status, 200, route);
    const html = await page.text();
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
    if (route === "/booking") {
      assert.ok(html.includes("Booking is not available in this preview."));
      assert.doesNotMatch(html, /<form(?:\s|>)/i);
    }
  }
  assert.equal((await fetch("http://127.0.0.1:"+port+"/artists/unknown-artist")).status,404);
  assert.equal((await fetch("http://127.0.0.1:"+port+"/information/unknown")).status,404);
  const missing = await fetch("http://127.0.0.1:" + port + "/not-a-real-route");
  assert.equal(missing.status, 404);
  console.log("Production HTTP smoke: passed (thirteen routes, security headers, noindex, booking guard, missing route)");
} finally {
  if (server.exitCode === null) server.kill("SIGTERM");
  await Promise.race([exited, delay(3000, undefined, { ref: false })]);
  if (server.exitCode === null && server.signalCode === null) server.kill("SIGKILL");
}
