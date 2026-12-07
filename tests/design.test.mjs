import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const tokens = readFileSync(new URL("../apps/web/src/styles/tokens.css", import.meta.url), "utf8");
const palette = Object.fromEntries([...tokens.matchAll(/(--color-[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(m => [m[1], m[2]]));
function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
}
function contrast(a, b) {
  const values = [luminance(palette[a]), luminance(palette[b])].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}
for (const background of ["--color-bg", "--color-surface"]) {
  for (const foreground of ["--color-text", "--color-muted", "--color-accent", "--color-secondary"]) {
    test(foreground + " on " + background + " meets 4.5:1", () => {
      const ratio = contrast(foreground, background);
      assert.ok(ratio >= 4.5, ratio.toFixed(2));
    });
  }
}
test("focus color meets 3:1 on both surfaces", () => {
  for (const background of ["--color-bg", "--color-surface"]) assert.ok(contrast("--color-focus", background) >= 3);
});
test("accent fill text contrast", () => {
  assert.ok(contrast("--color-on-accent", "--color-accent") >= 4.5);
});

for (const background of ["--color-bg", "--color-surface"]) {
  test("lavender text on " + background + " meets 4.5:1", () => assert.ok(contrast("--color-lavender", background) >= 4.5));
  test("control border on " + background + " meets 3:1", () => assert.ok(contrast("--color-border", background) >= 3));
}
test("secondary action fill text contrast", () => assert.ok(contrast("--color-on-secondary", "--color-secondary") >= 4.5));
test("secondary action focus indicator contrasts with surrounding dark surfaces", () => {
  for (const background of ["--color-bg", "--color-surface"]) assert.ok(contrast("--color-focus", background) >= 3);
});

import {atlas,atlasRoles,atlasPage,atlasTransition} from "../apps/web/src/demo/garden-atlas.ts";
test("GA-02 atlas has four distinct roles, unique pages and valid local transitions",()=>{
 assert.deepEqual(atlasRoles.map(r=>r.id),["public","customer","artist","management"]);
 for(const {id:role} of atlasRoles){
  const pages=atlas[role];assert.ok(pages.length>=5);
  assert.equal(new Set(pages.map(p=>p.id)).size,pages.length);
  for(const p of pages){assert.ok(p.title&&p.description&&p.boundary&&p.panels.length>=2);for(const to of p.next)assert.equal(atlasTransition(role,p.id,to)?.id,to);}
 }
 assert.equal(atlasPage("toString","home"),null);
 assert.equal(atlasPage("unknown","home"),null);
 assert.equal(atlasTransition("public","home","finance"),null);
});
test("GA-05 guided journeys branch at service choice and converge at deposit",()=>{
 assert.equal(atlasTransition("customer","choose","instant").id,"instant");
 assert.equal(atlasTransition("customer","choose","request").id,"request");
 assert.equal(atlasTransition("customer","request","checkout"),null);
 assert.equal(atlasTransition("customer","request","quote").id,"quote");
 assert.equal(atlasTransition("customer","quote","checkout").id,"checkout");
 assert.equal(atlasTransition("customer","instant","checkout").id,"checkout");
 assert.match(atlasPage("customer","checkout").boundary,/No real payment/);
});
test("GA-06–08 wireframe privacy and artist autonomy remain explicit",()=>{
 assert.equal(atlasPage("public","cases"),null);
 assert.equal(atlasPage("management","calendar"),null);
 assert.equal(atlasPage("artist","accounts"),null);
 assert.match(atlasPage("management","cases").boundary,/No unrestricted search/);
 assert.match(atlasPage("customer","appointments").boundary,/step-up/);
 assert.match(atlasPage("artist","calendar").boundary,/No management override/);
 assert.match(atlasPage("public","gallery").description,/without taxonomy or tattoo-style filters/);
});

const artStyles=readFileSync(new URL("../apps/web/src/styles/art.css",import.meta.url),"utf8");
const artPalette=Object.fromEntries([...artStyles.matchAll(/(--art-[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(m=>[m[1],m[2]]));
function artContrast(a,b){const [hi,lo]=[luminance(artPalette["--art-"+a]),luminance(artPalette["--art-"+b])].sort((x,y)=>y-x);return (hi+.05)/(lo+.05);}
test("CO-09 candidate text and status colors meet 4.5:1 on all three surfaces",()=>{
 for(const bg of ["bg","surface","raised"])for(const fg of ["text","muted","sage","teal","lavender","success","warning","danger"])assert.ok(artContrast(fg,bg)>=4.5,fg+" / "+bg);
});
test("CO-09 control borders and focus meet 3:1 on all candidate surfaces",()=>{
 for(const bg of ["bg","surface","raised"])for(const fg of ["border","focus"])assert.ok(artContrast(fg,bg)>=3,fg+" / "+bg);
});
test("CO-05 filled actions retain readable ink",()=>{for(const bg of ["teal","lavender","sage"])assert.ok(artContrast("ink",bg)>=4.5,bg);});
test("CO-02 candidate styling remains scoped and uses no imported fonts",()=>{
 assert.match(artStyles,/^\/\* D-069[\s\S]*?\.art-system\s*\{/);
 assert.doesNotMatch(artStyles,/@font-face|@import|url\(/i);
 assert.match(artStyles,/min-height:44px/);
});

const welcomeStyles=readFileSync(new URL("../apps/web/src/styles/welcoming.css",import.meta.url),"utf8");
test("WG-01–09 public palette aliases reuse qualified candidate semantic colors",()=>{
 for(const [legacy,candidate] of [["bg","bg"],["surface","surface"],["text","text"],["muted","muted"],["accent","teal"],["secondary","lavender"],["border","border"],["focus","focus"],["canopy","raised"]])assert.ok(welcomeStyles.includes("--color-"+legacy+":var(--art-"+candidate+")"),legacy);
 assert.match(welcomeStyles,/body\.public-theme:has\(\.public-content\)/);
 assert.doesNotMatch(welcomeStyles,/@font-face|@import|url\(/i);
});

const pocketStyles=readFileSync(new URL("../apps/web/src/styles/pocket.css",import.meta.url),"utf8");
test("PG-02–09 mobile presentation keeps native interaction and avoids external assets",()=>{
 assert.match(pocketStyles,/@media\(max-width:47\.99rem\)/);
 assert.match(pocketStyles,/@media\(max-width:63\.99rem\)/);
 assert.match(pocketStyles,/min-height:48px/);
 assert.doesNotMatch(pocketStyles,/@font-face|@import|url\(/i);
 assert.doesNotMatch(pocketStyles,/touch-action:\s*none|user-select:\s*none|overflow-x:\s*hidden/i);
});

const accessibleStyles=readFileSync(new URL("../apps/web/src/styles/accessible.css",import.meta.url),"utf8");
test("AG-05/08 accessible candidate preserves native scaling and visible focus in reduced motion and forced colors",()=>{
 assert.match(accessibleStyles,/prefers-reduced-motion:reduce/);
 assert.match(accessibleStyles,/forced-colors:active/);
 assert.match(accessibleStyles,/outline:3px solid Highlight/);
 assert.match(accessibleStyles,/aria-invalid="true"/);
 assert.doesNotMatch(accessibleStyles,/user-select:\s*none|touch-action:\s*none|text-size-adjust:\s*none|outline:\s*none/i);
});

test("GB-02 shared candidate chrome remains scoped to public and integrated role workspaces",()=>{
 assert.match(welcomeStyles,/body\.public-theme:has\(\.public-content\),\s*body\.public-theme:has\(\.journey,\.sanctuary\)/);
 for(const token of ["bg","text","surface","border","focus"])assert.match(welcomeStyles,new RegExp("--color-"+token+":var\\(--art-"+token+"\\)"));
});
