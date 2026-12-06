# 🌿 Manual QA — Root System Foundation

Use the candidate branch locally, with Node 22 and npm. No provider credentials or real client details. These are instructions, not a completed manual test report.

```sh
git clone https://github.com/xbwtyz/Rooted-Body-Tattoo.git
cd Rooted-Body-Tattoo
git switch feature/studio-foundation
git rev-parse HEAD
npm ci
npm run dev
```

Open http://localhost:3000 (or the port printed by Next). For production-equivalent local check: stop dev, run npm run build then npm start. Existing live Wix site is unrelated. Use Firefox/Chromium, desktop and 390/320px widths; optionally real mobile, keyboard and 200% zoom. Record exact SHA, browser, viewport, steps, expected/actual and sanitized screenshot when reporting defects.

## Public pages

- [ ] Home, Artists, Gallery, Booking, Information navigate correctly; active nav indicator matches; footer links reach both prototypes and design preview.
- [ ] Refresh each page; unknown route shows a return-home link. Browser back/forward works.
- [ ] No horizontal overflow, clipped controls or unreadable text at narrow widths. Keyboard Tab reaches skip link first; Enter focuses main content. Focus visibly follows controls.
- [ ] Booking has both path descriptions but no real request form or payment controls. Development banner remains visible. No unapproved logo/photography or real artist information.

## Artist prototype — /preview/artist

- [ ] Change sample name and bio, save, check projection. Blank name rejected without changing saved projection.
- [ ] Toggle price visibility; sample price appears/disappears.
- [ ] Publish artwork, hide profile and save; artwork no longer public despite retained publication preference. Restore profile; artwork public again.
- [ ] Block/unblock sample time. Select instant/approval/both; no actual booking changes.
- [ ] Save sample fixed amount or percentage (17.5%); reject negative, 101% and over-two-decimal input without changing last accepted value.
- [ ] Reset returns defaults. Make another change and reload WITHOUT reset; original values return.

## Management prototype — /preview/management

- [ ] Resident and guest samples share account type. Filter active, add invitation; invitation shown, duplicate disabled; no email sent.
- [ ] Start deactivation, cancel with keyboard; account unchanged. Repeat and confirm; only target status changes. Focus moves to status message.
- [ ] Filter deactivated; active account hidden. Financial and appointment examples stay read-only. No management schedule override, refund, waiver, private reference access or staff notes.
- [ ] Reset, invite again, reload without reset; sample invitation gone. Artist preview unaffected by management prototype state.
- [ ] Check DevTools Network: no external service or mutation requests from these previews; no local/session storage records. No real data entered.

## Evidence

CI: npm test, npm run typecheck, npm run build, npm run smoke; browser screenshots in exact run artifacts canopy-chromium and canopy-firefox. Automated CI is authoritative; manual results supplement rather than replace it. Report failures without real customer data or secrets. Stop local server when finished.
