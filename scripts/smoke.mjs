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
  const html = await response.text();
  assert.match(html, /<html[^>]*lang="en"/);
  assert.match(html, /<h1[^>]*>Root System Foundation<\/h1>/);
  assert.match(html, /Development preview/);
  assert.match(html, /name="robots"[^>]*content="noindex, nofollow"/);
  assert.match(html, /No appointments, payments, accounts or external services/);
  assert.match(html, /id="preview-note"/);
  const missing = await fetch("http://127.0.0.1:" + port + "/not-a-real-route");
  assert.equal(missing.status, 404);
  console.log("Production HTTP smoke: passed (preview, metadata, disclaimer, missing route)");
} finally {
  if (server.exitCode === null) server.kill("SIGTERM");
  await Promise.race([exited, delay(3000, undefined, { ref: false })]);
  if (server.exitCode === null && server.signalCode === null) server.kill("SIGKILL");
}
