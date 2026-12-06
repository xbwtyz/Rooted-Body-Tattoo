# 🌿 Rooted Body Tattoo — Studio Platform

Independent public website, artist portal, booking system, and staff console for Rooted Body Tattoo.

**Development:** 0.1.0-dev · Cultivation I — Root System Foundation  
**Status:** ratified architecture and initial internal application preview; no live deployment.

## Begin here

- [Owner requirements constitution](docs/operations/constitution.md) — 49 recorded decisions and open questions.
- [Agent charter](AGENTS.md) — owner approval, engineering and reporting rules.
- [Development policy](docs/contributing/development-rules.md) — daily workflow and qualification.
- [Cultivation roadmap](docs/planning/roadmap.md) — seven growth cycles.
- [Architecture proposal](docs/planning/architecture.md) — pending framework and service decisions.
- [Current checkpoint](docs/development/checkpoints/current.md) — handoff for Chat and Work.
- [Brand direction](docs/brand/direction.md) — internal and public identity.

## Repository

`apps/` public website and future booking/staff areas; `packages/` shared modules when justified; `supabase/` reviewed migrations and functions; `docs/` decisions and evidence; `tests/` qualification.

Ratified stack: Next.js/TypeScript, Supabase, Vercel, Stripe and Resend. Only Next.js, React and TypeScript are installed in the foundation manifest; provider SDKs, credentials, client records, migrations and external service changes are excluded.

## Foundation checks

Use Node.js 22. `npm test` runs structural and design-token checks without installing dependencies. After the lockfile is captured and committed, use `npm ci`, `npm run dev`, `npm run build`, `npm run typecheck` and `npm run smoke`. Initial CI bootstraps a lock candidate when missing, but deliberately cannot qualify reproducibility until it is committed. The internal preview is not a launch-ready website.

The current public website stays live until explicit, separately approved cutover. This public repository must never contain private customer or artist records, booking exports, consent forms, secret keys, private business terms or payment details.

All rights reserved unless a separate license is approved.
