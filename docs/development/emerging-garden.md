# The Emerging Garden — First Leaves and Garden Guard

Owner-approved bounded scope, 2026-12-05 Pacific.

## First Leaves
Public route shells: home, artists, gallery, booking, information. Preserve prior internal design preview at /design-preview. Shared keyboard-accessible navigation and responsive styling; no customer inputs, real artist profiles, logo, pricing, legal or medical guidance, images, auth, scheduling or payments. Text wordmark and botanical SVG are temporary review material. Noindex in page metadata and response header. No live deployment.

## Garden Guard
- Baseline security headers: deny framing, nosniff, strict-origin-when-cross-origin, camera/microphone/geolocation disabled, partial CSP restricting frames, base, objects and form destinations. Full script/style CSP and HTTPS/HSTS production policy deferred to deployment design.
- Tracked-file credential-pattern heuristic plus tests. No matches printed; no guarantee of detection of every secret, binary asset, encoded secret or historical commit.
- npm audit both committed locks with high/critical failure threshold; lesser findings remain visible. Audit service errors fail the job. No automatic dependency updates.
- Isolated Playwright 1.56.1 locked from previously used Mappo browser test tooling. Chromium and Firefox separate jobs; each runs 1440x900, 390x844 and 320x720 viewport witnesses. These are viewport tests, not physical mobile device/Safari tests or a complete accessibility audit.
- Each profile checks six routes, landmarks, current navigation, no overflow, keyboard skip link, client navigation, booking disclaimer/no form, 404, browser errors, no external requests. Capture homepage and booking screenshots at desktop/mobile plus failures; artifact retention seven days.
- Require exact same-run aggregate for foundation, Garden Guard, and both browser jobs. Preserve prior tests; no branch protection change or full Root Audit.

Remaining: final site content, logo, photo rights, actual authentication and RLS, checkout and full security controls, production environment boundaries. No claim of production readiness.

## Runner compatibility correction

Run 47595672233 passed foundation and Garden Guard; browser installation failed on Ubuntu 26.04 (ubuntu-latest) before witnesses ran. Pin only Canopy Witness jobs to ubuntu-24.04, supported by the locked Playwright tooling. No tests, audit thresholds, browser versions or aggregate requirements changed. New qualification pending.
