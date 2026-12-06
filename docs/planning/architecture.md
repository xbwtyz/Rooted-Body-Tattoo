# Architecture proposal — Root System Foundation

Status: proposed; no runtime dependencies installed.

Recommendation: one modular Next.js/TypeScript application initially, with public, booking and protected staff route groups. Deploy through Vercel after approval; use Supabase Postgres/Auth/Storage as appropriate, Stripe hosted payments and Resend transactional email. Split applications/packages only if measured operational or security needs justify it.

The directory map preserves room for separate apps while avoiding premature monorepo tooling. `apps/web` is the intended initial app; `apps/admin` and `apps/booking` are reserved, not standalone deployables. Shared package directories are placeholders. No Turborepo config until multiple real packages need orchestration.

## Boundaries

- Public pages can be rendered independently of staff access.
- Booking request API validates input and availability; database transactions enforce concurrency and state integrity.
- Staff console uses authenticated, server-authorized access with database policies; no reliance on hidden buttons.
- Payment and email adapters are server-only. Webhooks are authenticated and idempotent; event processing must be auditable and recoverable.
- Preview and staging use isolated synthetic data. Production secrets remain in provider-managed configuration, not GitHub.
- Current website remains live until acceptance, migration/cutover and rollback are approved.

## Decisions to resolve

Framework and supported runtime versions; hosting/project ownership; data model and role matrix; booking approval vs instant scheduling; artist availability; deposits/refunds; emails and sender verification; content ownership; staging environment; data retention; domain cutover and recovery. Record approvals in `docs/operations/decisions.md`.
