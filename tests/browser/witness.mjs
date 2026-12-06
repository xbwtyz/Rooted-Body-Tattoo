import assert from "node:assert/strict";
import { chromium, firefox } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readdir } from "node:fs/promises";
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
  const routes = [["/", "Art with roots."], ["/artists", "Artists"], ["/artists/sara-berlin", "Sara Berlin"], ["/gallery", "Gallery"], ["/booking", "Booking"], ["/information", "Information"], ["/information/preparation","Tattoo preparation"], ["/information/aftercare","Tattoo aftercare"], ["/information/faq","Frequently asked questions"], ["/information/studio","Studio information"], ["/design-preview", "Root System Foundation"], ["/preview/artist", "Artist portal preview"], ["/preview/artist/grove", "The Artist\u0027s Grove"], ["/preview/management", "Management preview"]];
  for (const [profile, viewport] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }], ["narrow", { width: 320, height: 720 }]]) {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors = [], external = [], writes = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => { if (!r.url().startsWith(origin + "/") && !r.url().startsWith("data:")) external.push(r.url()); if(!["GET","HEAD","OPTIONS"].includes(r.method())) writes.push(r.method()+" "+new URL(r.url()).pathname); });
    try {
      const titles=new Set(),descriptions=new Set();
      for (const [route, heading] of routes) {
        const response = await page.goto(origin + route);
        assert.equal(response.status(), 200, route);
        await page.locator("h1").waitFor();
        assert.equal(await page.locator("h1").count(), 1, route);
        assert.equal(await page.locator("h1").innerText(), heading);
        assert.equal(await page.locator("main").count(), 1);
        const title=await page.title();
        const description=await page.locator('meta[name="description"]').getAttribute("content");
        assert.ok(title&&description,route+" metadata missing");
        assert.ok(!titles.has(title)&&!descriptions.has(description),route+" duplicate metadata");
        titles.add(title);descriptions.add(description);
        assert.equal(await page.getByRole("link",{name:"Rooted Body Tattoo home",exact:true}).count(),1);
        assert.equal(await page.locator(".site-header .logo-plate img").count(),1);
        assert.equal(await page.locator('[data-testid="logo-fallback"],[data-testid="portrait-fallback"]').count(),0);
        for(const img of await page.locator("img").all()){
          assert.ok(await img.evaluate(async el=>{await el.decode();return el.naturalWidth>0&&el.hasAttribute("alt")&&Number(el.getAttribute("width"))>0&&Number(el.getAttribute("height"))>0;}),route+" image contract");
        }
        if(route==="/")assert.equal(await page.locator(".hero-brand img").getAttribute("alt"),"");
        const badLinks=await page.locator("a[href]").evaluateAll(links=>links.filter(a=>!a.getAttribute("href")||a.getAttribute("href")==="#").map(a=>a.textContent));
        assert.deepEqual(badLinks,[],route+" invalid links");
        assert.ok(await page.getByRole("navigation", { name: "Primary navigation" }).isVisible());
        assert.ok(await page.getByText("Development preview · Not accepting bookings or payments", { exact: true }).isVisible());
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), route + " overflows " + profile);
        if(route === "/artists/sara-berlin") { assert.equal(await page.locator('nav [aria-current="location"]').getAttribute("href"),"/artists"); }
        if(route.startsWith("/information/")) { assert.equal(await page.locator('nav [aria-current="location"]').getAttribute("href"),"/information"); assert.ok(await page.getByText("Content awaiting studio approval",{exact:true}).isVisible()); }
        if (route !== "/design-preview" && !route.startsWith("/preview/") && route !== "/artists/sara-berlin" && !route.startsWith("/information/")) {
          const current = page.locator('nav [aria-current="page"]');
          assert.equal(await current.count(), 1);
          assert.equal(await current.getAttribute("href"), route);
        }
        if(route==="/artists"||route==="/artists/sara-berlin"){
          assert.ok(await page.getByText("Owner & lead artist",{exact:true}).isVisible());
          const portrait=page.locator(".artist-photo img");
          assert.equal(await portrait.count(),1,"approved portrait must render");
          await portrait.first().scrollIntoViewIfNeeded();assert.ok(await portrait.first().evaluate(async img=>{await img.decode();return img.naturalWidth>0;}));
        }
        if(route==="/gallery"){
          assert.equal(await page.locator(".gallery-figure").count(),3);
          assert.ok(await page.getByText(/These are not tattoos/).isVisible());
        }
        if(route==="/"||route==="/artists"||route==="/artists/sara-berlin"||route==="/gallery"){
          for(const img of await page.locator(".logo-plate img").all())assert.ok(await img.evaluate(async el=>{await el.decode();return el.naturalWidth>0;}));
          if(profile!=="narrow"&&route!=="/")await page.screenshot({path:dir+"/"+profile+"-"+(route==="/artists"?"directory":route==="/gallery"?"gallery":"profile")+".png",fullPage:true});
        }
        if (route === "/booking") {
          assert.equal(await page.locator("form").count(), 0);
          assert.ok(await page.getByText("Booking is not available in this preview.", { exact: true }).isVisible());
        }
        if(route === "/design-preview") {
          assert.equal(await page.getByRole("list", {name:"Proposed brand colors"}).getByRole("listitem").count(),6);
          assert.ok(await page.getByText(/Original approved logo displayed|Original logo supplied; asset transfer pending/).isVisible());
          await page.keyboard.press("Tab");
          await page.getByRole("link",{name:"Primary action",exact:true}).focus();
          assert.equal(await page.getByRole("link",{name:"Primary action",exact:true}).evaluate(el=>getComputedStyle(el).outlineStyle),"solid");
          if(profile!=="narrow") await page.screenshot({path:dir+"/"+profile+"-design.png",fullPage:true});
        }
        if (profile !== "narrow" && (route === "/" || route === "/booking")) await page.screenshot({ path: dir + "/" + profile + (route === "/" ? "-home" : "-booking") + ".png", fullPage: true });
      }
      assert.equal((await page.goto(origin+"/information/unknown")).status(),404);
      await page.goto(origin+"/information");
      await page.getByRole("link",{name:"Explore tattoo aftercare"}).click();
      await page.waitForURL(origin+"/information/aftercare");
      assert.ok(await page.getByText("Content awaiting studio approval",{exact:true}).isVisible());
      await page.goBack(); await page.waitForURL(origin+"/information");
      assert.equal(await page.locator("h1").innerText(),"Information");
      await page.goForward();await page.waitForURL(origin+"/information/aftercare");
      assert.equal(await page.locator("h1").innerText(),"Tattoo aftercare");
      if(profile!=="narrow")await page.screenshot({path:dir+"/"+profile+"-aftercare.png",fullPage:true});
      await page.goto(origin+"/booking");
      assert.equal(await page.getByRole("radio",{name:"Artist approval example"}).isDisabled(),true);
      await page.getByRole("radio",{name:"Sara Berlin",exact:true}).check();
      await page.getByRole("radio",{name:"Artist approval example"}).check();
      await page.getByRole("radio",{name:"Client-selected duration"}).check();
      assert.match(await page.getByTestId("booking-example-summary").innerText(),/Deposit after artist approval/);
      await page.getByRole("radio",{name:"Instant booking example"}).check();
      assert.equal(await page.getByRole("radio",{name:"Client-selected duration"}).isChecked(),false);
      await page.getByRole("radio",{name:"Artist-defined session"}).check();
      assert.match(await page.getByTestId("booking-example-summary").innerText(),/30-minute payment hold/);
      assert.equal(await page.getByRole("button",{name:"Reservations unavailable"}).isDisabled(),true);
      assert.equal(await page.locator("form, input[type=file], input[type=email], input[type=text]").count(),0);
      if(profile!=="narrow")await page.screenshot({path:dir+"/"+profile+"-booking-example.png",fullPage:true});
      await page.reload();
      assert.equal(await page.getByRole("radio",{name:"Sara Berlin",exact:true}).isChecked(),false);
      await page.getByRole("radio",{name:"Sara Berlin",exact:true}).check();
      await page.getByRole("button",{name:"Reset booking example"}).click();
      assert.equal(await page.getByRole("radio",{name:"Sara Berlin",exact:true}).isChecked(),false);
      assert.equal((await page.goto(origin+"/artists/unknown-artist")).status(),404);
      await page.goto(origin + "/artists");
      await page.getByRole("link",{name:"View Sara Berlin's profile"}).click();
      await page.waitForURL(origin+"/artists/sara-berlin");
      assert.equal(await page.locator("h1").innerText(),"Sara Berlin");
      await page.goto(origin + "/preview/artist");
      await page.getByRole("button",{name:"Save sample profile"}).waitFor();
      await page.getByLabel("Display name").fill("Sample revised");
      await page.getByRole("button",{name:"Save sample profile"}).click();
      assert.equal(await page.getByTestId("public-name").innerText(),"Sample revised");
      await page.getByLabel("Show sample starting price").check();
      assert.equal(await page.getByTestId("public-price").innerText(),"Starting at $125.00");
      await page.getByLabel("Publish sample artwork").check();
      assert.equal(await page.getByTestId("portfolio-status").innerText(),"Artwork published in demo");
      await page.getByLabel("Publish sample profile").uncheck();
      await page.getByRole("button",{name:"Save sample profile"}).click();
      assert.equal(await page.getByTestId("public-name").innerText(),"Profile not published");
      assert.equal(await page.getByTestId("public-price").count(),0);
      assert.equal(await page.getByTestId("portfolio-status").innerText(),"Artwork hidden because profile is not public");
      await page.getByLabel("Publish sample profile").check();
      await page.getByRole("button",{name:"Save sample profile"}).click();
      assert.equal(await page.getByTestId("portfolio-status").innerText(),"Artwork published in demo");
      await page.getByRole("button",{name:"Block sample time",exact:true}).click();
      assert.equal(await page.getByTestId("availability-status").innerText(),"Unavailable");
      await page.getByLabel("Booking mode").selectOption("approval");
      assert.equal(await page.getByLabel("Booking mode").inputValue(),"approval");
      await page.getByLabel("Deposit type").selectOption("percentage");
      await page.getByLabel("Deposit value").fill("17.5");
      await page.getByRole("button",{name:"Save sample deposit"}).click();
      assert.equal(await page.getByTestId("deposit-status").innerText(),"17.5%");
      await page.getByLabel("Deposit value").fill("101");
      await page.getByRole("button",{name:"Save sample deposit"}).click();
      assert.equal(await page.getByTestId("deposit-status").innerText(),"17.5%");
      if(profile!=="narrow") await page.screenshot({path:dir+"/"+profile+"-artist.png",fullPage:true});
      await page.getByRole("button",{name:"Reset artist preview"}).click();
      assert.equal(await page.getByTestId("public-name").innerText(),"Sample Artist A");
      assert.equal(await page.getByTestId("availability-status").innerText(),"Available");
      await page.getByRole("button",{name:"Block sample time",exact:true}).click();
      await page.reload();
      // Observe fresh state BEFORE invoking any reset action.
      assert.equal(await page.getByTestId("availability-status").innerText(),"Available");
      assert.equal(await page.getByTestId("public-price").innerText(),"Price hidden");
      assert.equal(await page.getByTestId("deposit-status").innerText(),"$50.00");
      assert.equal(await page.getByTestId("portfolio-status").innerText(),"Artwork is a draft");
      await page.goto(origin+"/preview/artist/grove");
      await page.getByLabel("Fictional session").selectOption("management");
      assert.equal(await page.getByRole("button",{name:"Review artist changes"}).count(),0);
      assert.match(await page.getByRole("status").innerText(),/access denied/);
      await page.getByLabel("Fictional session").selectOption("cross-artist");
      assert.equal(await page.getByLabel("Artist display name").count(),0);
      await page.getByLabel("Fictional session").selectOption("resident");
      await page.getByLabel("Artist display name").fill("Grove revised");
      await page.getByLabel("Publish artwork 1").check();
      await page.getByLabel("Display starting price").check();
      await page.getByLabel("Artist booking mode").selectOption("approval");
      await page.getByLabel("Artist deposit type").selectOption("percentage");
      await page.getByLabel("Artist deposit value").fill("101");
      await page.getByRole("button",{name:"Review artist changes"}).click();
      assert.match(await page.getByRole("status").innerText(),/Invalid deposit/);
      await page.getByLabel("Artist deposit value").fill("17.5");
      await page.getByRole("button",{name:"Review artist changes"}).click();
      assert.equal(await page.getByTestId("grove-public-name").innerText(),"Sample Artist A");
      assert.equal(await page.getByTestId("grove-revision").innerText(),"0");
      assert.ok(await page.getByLabel("Artist display name").isDisabled());
      await page.getByRole("button",{name:"Commit reviewed changes"}).click();
      assert.equal(await page.getByTestId("grove-public-name").innerText(),"Grove revised");
      assert.equal(await page.getByTestId("grove-revision").innerText(),"1");
      assert.equal(await page.getByTestId("grove-public-art").innerText(),"1 published artworks");
      assert.equal(await page.getByTestId("grove-saved-deposit").innerText(),"Saved deposit: 17.5%");
      assert.equal(await page.getByTestId("grove-public-price").innerText(),"$125.00");
      assert.equal(await page.getByLabel("Artist booking mode").inputValue(),"approval");
      assert.ok(await page.getByRole("navigation",{name:"Artist portal sections"}).isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      if(profile!=="narrow")await page.screenshot({path:dir+"/"+profile+"-grove.png",fullPage:true});
      const appointmentBefore=await page.getByTestId("time-appointment").innerText();
      await page.getByLabel("Window 1 end (minutes after midnight)").fill("500");
      await page.getByRole("button",{name:"Review Time Garden changes"}).click();
      assert.match(await page.getByTestId("time-message").innerText(),/INVALID_EDIT/);
      await page.getByLabel("Window 1 end (minutes after midnight)").fill("1080");
      await page.getByRole("button",{name:"Simulate busy import"}).click();
      await page.getByLabel("Artist booking slug").fill("grove-renamed");
      await page.getByLabel("Offering 1 price (USD cents)").fill("20000");
      await page.getByRole("button",{name:"Review Time Garden changes"}).click();
      assert.equal(await page.getByTestId("time-review-conflicts").innerText(),"1 proposed conflicts");
      assert.equal(await page.getByTestId("time-revision").innerText(),"0");
      assert.equal(await page.getByTestId("time-appointment").innerText(),appointmentBefore);
      await page.getByRole("button",{name:"Commit Time Garden changes"}).click();
      assert.equal(await page.getByTestId("time-revision").innerText(),"1");
      assert.equal(await page.getByTestId("time-conflicts").innerText(),"1 saved conflicts");
      assert.equal(await page.getByTestId("time-link").innerText(),"/book/grove-renamed");
      assert.equal(await page.getByTestId("time-appointment").innerText(),appointmentBefore);
      await page.getByRole("button",{name:"Check saved sample availability"}).click();
      assert.match(await page.getByTestId("time-slots").innerText(),/available sample starts/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      if(profile!=="narrow")await page.screenshot({path:dir+"/"+profile+"-time-garden.png",fullPage:true});
      await page.getByRole("button",{name:"Review sample request"}).click();
      assert.match(await page.getByTestId("tending-request-status").innerText(),/under_review/);
      await page.getByRole("button",{name:"Issue sample quote"}).click();
      assert.match(await page.getByTestId("tending-offer").innerText(),/Awaiting explicit customer acceptance/);
      await page.getByRole("button",{name:"Propose sample price change"}).click();
      assert.equal(await page.getByTestId("tending-final-price").innerText(),"Agreed price: 15000 cents");
      await page.getByLabel("Fictional session").selectOption("customer-a");
      await page.getByRole("button",{name:"Accept exact sample quote"}).click();
      assert.ok(await page.getByTestId("tending-customer-accepted").isVisible());
      await page.getByRole("button",{name:"Accept exact sample price change"}).click();
      await page.getByLabel("Fictional session").selectOption("resident");
      assert.equal(await page.getByTestId("tending-final-price").innerText(),"Agreed price: 17500 cents");
      assert.match(await page.getByTestId("tending-offer").innerText(),/Customer accepted/);
      if(profile!=="narrow")await page.screenshot({path:dir+"/"+profile+"-tending-hands.png",fullPage:true});
      await page.getByLabel("Fictional session").selectOption("management");
      await page.getByLabel("Shared chair capacity").fill("1");
      await page.getByRole("button",{name:"Save shared capacity"}).click();
      assert.match(await page.getByTestId("tending-message").innerText(),/RESOURCE_CONFLICT/);
      await page.getByLabel("Shared chair capacity").fill("3");
      await page.getByRole("button",{name:"Save shared capacity"}).click();
      assert.equal(await page.getByTestId("tending-capacity").innerText(),"shared-chair: 3 units");
      assert.equal(await page.getByLabel("Artist display name").count(),0);
      await page.getByLabel("Fictional session").selectOption("visiting");
      assert.equal(await page.getByTestId("grove-public-name").innerText(),"Sample Artist B");
      assert.equal(await page.getByTestId("time-revision").innerText(),"0");
      assert.equal(await page.getByTestId("grove-revision").innerText(),"0");
      await page.getByRole("button",{name:"End sample session"}).click();
      assert.equal(await page.getByLabel("Artist display name").count(),0);
      await page.reload();
      await page.getByLabel("Fictional session").selectOption("resident");
      assert.equal(await page.getByTestId("grove-public-name").innerText(),"Sample Artist A");
      assert.equal(await page.getByTestId("grove-revision").innerText(),"0");
      await page.goto(origin+"/preview/management");
      await page.getByLabel("Account filter").selectOption("active");
      await page.getByRole("button",{name:"Add sample invitation"}).click();
      assert.equal(await page.getByLabel("Account filter").inputValue(),"all");
      assert.ok(await page.getByRole("status").evaluate(el=>el===document.activeElement));
      assert.equal(await page.getByTestId("status-demo-invitation").innerText(),"invited");
      await page.getByRole("button",{name:"Deactivate Sample Artist A"}).click();
      await page.getByRole("button",{name:"Cancel",exact:true}).focus();
      await page.keyboard.press("Enter");
      assert.ok(await page.getByRole("status").evaluate(el=>el===document.activeElement));
      assert.equal(await page.getByTestId("status-demo-artist-a").innerText(),"active");
      await page.getByRole("button",{name:"Deactivate Sample Artist A"}).click();
      await page.getByRole("button",{name:"Confirm sample deactivation"}).focus();
      await page.keyboard.press("Enter");
      assert.ok(await page.getByRole("status").evaluate(el=>el===document.activeElement));
      assert.equal(await page.getByTestId("status-demo-artist-a").innerText(),"deactivated");
      await page.getByLabel("Account filter").selectOption("deactivated");
      assert.equal(await page.getByTestId("status-demo-artist-b").count(),0);
      assert.equal(await page.getByRole("button",{name:/block sample time|refund|waive/i}).count(),0);
      if(profile!=="narrow") await page.screenshot({path:dir+"/"+profile+"-management.png",fullPage:true});
      await page.getByRole("button",{name:"Reset management preview"}).click();
      assert.equal(await page.getByTestId("status-demo-artist-a").innerText(),"active");
      assert.equal(await page.getByTestId("status-demo-invitation").count(),0);
      await page.getByRole("button",{name:"Add sample invitation"}).click();
      await page.reload();
      assert.equal(await page.getByTestId("status-demo-invitation").count(),0);
      assert.equal(await page.getByTestId("status-demo-artist-a").innerText(),"active");
      assert.deepEqual(await page.evaluate(()=>({local:localStorage.length,session:sessionStorage.length})),{local:0,session:0});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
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
      assert.deepEqual(writes, [], "prototype must not send mutation requests");
      console.log(engine + " " + profile + ": fourteen routes, booking/education/public profile/gallery and artist/management interactions, navigation, keyboard skip, layout, no live booking forms, 404, no external requests passed");
    } catch (error) {
      await page.screenshot({ path: dir + "/" + profile + "-failure.png", fullPage: true }).catch(() => {});
      throw error;
    } finally { await context.close(); }
  }
  const evidence=await readdir(dir);
  for(const profile of ["desktop","mobile"]) for(const route of ["home","booking","artist","management","design","directory","gallery","profile","booking-example","aftercare","grove","time-garden","tending-hands"]) assert.ok(evidence.includes(profile+"-"+route+".png"),"missing browser evidence");
} finally {
  await browser?.close();
  if (server.exitCode === null) server.kill("SIGTERM");
  await Promise.race([exited, delay(3000, undefined, { ref: false })]);
  if (server.exitCode === null && server.signalCode === null) server.kill("SIGKILL");
}
