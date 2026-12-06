# Architecture proposal — Root System Foundation

Status: proposed; no runtime dependencies installed.

Recommendation: one modular Next.js/TypeScript application initially, with public, booking, optional client-account, artist-portal and protected management route groups. Deploy through Vercel after approval; use Supabase Postgres/Auth/Storage as appropriate, Stripe hosted payments and Resend transactional email. Split applications/packages only if measured operational or security needs justify it.

The directory map preserves room for separate apps while avoiding premature monorepo tooling. `apps/web` is the intended initial app; `apps/admin` and `apps/booking` are reserved, not standalone deployables. Shared package directories are placeholders. No Turborepo config until multiple real packages need orchestration.

## Boundaries

- Public pages can be rendered independently of staff access.
- Booking API supports artist-configurable instant/approval paths, both predefined service and duration/estimate models, 30-minute payment holds, optional shared capacity constraints and secure emailed guest-management links. Database transactions enforce concurrency and state integrity; hold lifecycle and estimated-price rules remain pending.
- Artist portal supports self-managed profiles, portfolios, pricing visibility, availability, appointment requests and deposit settings; guest and resident artists share the same account type. Management cannot override artist schedules. Management invites/deactivates accounts; artists self-publish profile and gallery updates. Detailed role matrix and offboarding remain pending.
- Staff console uses authenticated, server-authorized access with database policies; no reliance on hidden buttons.
- Payment and email adapters are server-only. Centralized collection and internal artist accounting; no automated split-payout requirement. Studio defaults permit bounded artist customization. Calendar integration exports appointments and imports busy periods; no two-way appointment mutation. Webhooks are authenticated and idempotent; event processing must be auditable and recoverable.
- Preview and staging use isolated synthetic data. Production secrets remain in provider-managed configuration, not GitHub.
- Current website remains live until acceptance, migration/cutover and rollback are approved.

## Decisions to resolve

Framework and supported runtime versions; hosting/project ownership; data model and role matrix; remaining booking, pricing, deposit and hold details (follow-up R01–R04); artist availability/resource conflict policy; refunds; emails and sender verification; content ownership; staging environment; data retention; domain cutover and recovery. Read [current constitutional follow-up](../operations/constitutional-follow-up.md). Record approvals in `docs/operations/decisions.md`.
