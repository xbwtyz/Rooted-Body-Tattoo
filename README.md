# 🌿 Rooted Body Tattoo — Studio Platform

Independent public website, artist portal, booking system, and staff console for Rooted Body Tattoo.

**Development:** 0.1.0-dev · Cultivation I — Root System Foundation  
**Status:** ratified architecture, public route shells and internal application preview; no live deployment.

## Begin here

- [Owner requirements constitution](docs/operations/constitution.md) — 49 recorded decisions and open questions.
- [Agent charter](AGENTS.md) — owner approval, engineering and reporting rules.
- [Development policy](docs/contributing/development-rules.md) — daily workflow and qualification.
- [Cultivation roadmap](docs/planning/roadmap.md) — seven growth cycles.
- [Architecture proposal](docs/planning/architecture.md) — ratified framework; provider setup separately gated.
- [Current checkpoint](docs/development/checkpoints/current.md) — handoff for Chat and Work.
- [Brand direction](docs/brand/direction.md) — internal and public identity.

## Repository

`apps/` public website and future booking/staff areas; `packages/` shared modules when justified; `supabase/` reviewed migrations and functions; `docs/` decisions and evidence; `tests/` qualification.

Ratified stack: Next.js/TypeScript, Supabase, Vercel, Stripe and Resend. Only Next.js, React and TypeScript are installed in the foundation manifest; provider SDKs, credentials, client records, migrations and external service changes are excluded.

## Foundation checks

Use Node.js 22. `npm test` runs structural, design, domain, authorization and synthetic prototype checks without installing dependencies. Use `npm ci`, `npm run dev`, `npm run build`, `npm run typecheck` and `npm run smoke`. The dependency lockfile is committed; CI requires it and uses npm ci. See the current checkpoint and exact GitHub run for qualification. The internal preview is not a launch-ready website.

The current public website stays live until explicit, separately approved cutover. This public repository must never contain private customer or artist records, booking exports, consent forms, secret keys, private business terms or payment details.

All rights reserved unless a separate license is approved.

## Emerging Garden qualification

Seed Checks builds and exercises the eight preview routes; Garden Guard checks dependency advisories and tracked-file credential heuristics; Canopy Witness runs locked Playwright Chromium and Firefox at desktop and two narrow viewports. Qualification requires all jobs on the exact candidate. Browser screenshots contain preview-only content. No booking, account, payment or external service is connected. See [batch scope](docs/development/emerging-garden.md).

## Underground Network

Provider-independent TypeScript domain contracts and authorization-intent rules live under `apps/web/src/domain/`. `npm test` uses Node 22 TypeScript stripping for the synthetic contract and permission suites. No provider connection, live data, authentication or booking writes. See [contract boundaries](docs/development/underground-network.md).

## Twin Canopies

Local synthetic previews: `/preview/artist` and `/preview/management`. These are intentionally unauthenticated demo pages, not actual portals. No persistence, real users, payments or provider access. See [prototype scope](docs/development/twin-canopies.md).

## First Sprout

[Integrated audit](docs/development/first-sprout.md) · [Manual QA](docs/development/manual-qa.md) · [Proposed next cultivation](docs/planning/cultivation-ii.md). No production release.

## Botanical Identity

[Public content inventory](docs/brand/content-migration-inventory.md) · [Design refinement](docs/development/botanical-identity.md). Original logo and content approvals still required. Protected Vercel staging only after exact-head qualification, explicit staging target and owner-authorized scope.

## Public Garden

[Batch scope](docs/development/public-garden.md). Original approved logo/portrait transfer is required at apps/web/public/brand. Garden Guard checks exact bytes before qualification; no unqualified deployment.

## Living Content

[Batch scope](docs/development/living-content.md). Education placeholders and synthetic booking journey only. Automatic Git deployment disabled in app-root configuration; protected staging after qualification only.
