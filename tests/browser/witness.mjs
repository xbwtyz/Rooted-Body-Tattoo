import assert from "node:assert/strict";
import { chromium, firefox } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const engine = process.argv[2];
assert.ok(engine === "chromium" || engine === "firefox", "Specify browser");
const port = 3180;
const origin = "http://127.0.0.1:" + port;
const dir = "test-results/" + engine;
await mkdir(dir, { recursive: true });
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "apps/web", "--hostname", "127.0.0.1", "--port", String(port)], { stdio: "inherit" });
const exited = once(server, "exit");
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error("Server exited");
    try { ready = (await fetch(origin, { signal: AbortSignal.timeout(1000) })).ok; } catch {}
    if (ready) break;
    await delay(500);
  }
  assert.ok(ready, "Server readiness");
  browser = await (engine === "chromium" ? chromium : firefox).launch();
  const routes = [["/", "Art with roots."], ["/artists", "Artists"], ["/gallery", "Gallery"], ["/booking", "Booking"], ["/information", "Information"], ["/design-preview", "Root System Foundation"]];
  for (const [profile, viewport] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }], ["narrow", { width: 320, height: 720 }]]) {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors = [], external = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => { if (!r.url().startsWith(origin + "/") && !r.url().startsWith("data:")) external.push(r.url()); });
    try {
      for (const [route, heading] of routes) {
        const response = await page.goto(origin + route);
        assert.equal(response.status(), 200, route);
        await page.locator("h1").waitFor();
        assert.equal(await page.locator("h1").count(), 1, route);
        assert.equal(await page.locator("h1").innerText(), heading);
        assert.equal(await page.locator("main").count(), 1);
        assert.ok(await page.getByRole("navigation", { name: "Primary navigation" }).isVisible());
        assert.ok(await page.getByText("Development preview · Not accepting bookings or payments", { exact: true }).isVisible());
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), route + " overflows " + profile);
        if (route !== "/design-preview") {
          const current = page.locator('nav [aria-current="page"]');
          assert.equal(await current.count(), 1);
          assert.equal(await current.getAttribute("href"), route);
        }
        if (route === "/booking") {
          assert.equal(await page.locator("form").count(), 0);
          assert.ok(await page.getByText("Booking is not available in this preview.", { exact: true }).isVisible());
        }
        if (profile !== "narrow" && (route === "/" || route === "/booking")) await page.screenshot({ path: dir + "/" + profile + (route === "/" ? "-home" : "-booking") + ".png", fullPage: true });
      }
      await page.goto(origin + "/");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Skip to content");
      await page.keyboard.press("Enter");
      assert.equal(await page.evaluate(() => document.activeElement?.id), "main-content");
      await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Artists" }).click();
      await page.waitForURL(origin + "/artists");
      assert.equal(await page.locator("h1").innerText(), "Artists");
      await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Booking" }).click();
      await page.waitForURL(origin + "/booking");
      assert.equal(await page.locator("h1").innerText(), "Booking");
      assert.equal((await page.goto(origin + "/not-a-real-route")).status(), 404);
      assert.ok(await page.getByRole("link", { name: "Return home" }).isVisible());
      assert.deepEqual(errors, [], "uncaught browser errors");
      assert.deepEqual(external, [], "unexpected external network requests");
      console.log(engine + " " + profile + ": six routes, navigation, keyboard skip, layout, no live forms, 404, no external requests passed");
    } catch (error) {
      await page.screenshot({ path: dir + "/" + profile + "-failure.png", fullPage: true }).catch(() => {});
      throw error;
    } finally { await context.close(); }
  }
} finally {
  await browser?.close();
  if (server.exitCode === null) server.kill("SIGTERM");
  await Promise.race([exited, delay(3000, undefined, { ref: false })]);
  if (server.exitCode === null && server.signalCode === null) server.kill("SIGKILL");
}
