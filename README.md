# 🌿 Rooted Body Tattoo — Studio Platform

Independent public website, artist portal, booking system, and staff console for Rooted Body Tattoo.

**Development:** 0.1.0-dev · Cultivation I — Root System Foundation  
**Status:** scaffold and proposed operating rules; no live application or deployment.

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

Proposed stack: Next.js/TypeScript, Supabase, Vercel, Stripe and Resend. No vendor SDKs, credentials, real client records, migrations or external service changes are included yet.

## Foundation checks

With Node.js 22 or later: `npm test`. No package install is required for the scaffold checks. These validate repository structure only, not an application. Do not treat them as release readiness.

The current public website stays live until explicit, separately approved cutover. This public repository must never contain private customer or artist records, booking exports, consent forms, secret keys, private business terms or payment details.

All rights reserved unless a separate license is approved.
