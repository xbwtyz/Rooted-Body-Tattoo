# 🌿 Rooted Body Tattoo — Agent Instructions

> Cultivate deliberately. Protect the roots. Grow only what has been approved.

Read [Development & Communication Policy](docs/contributing/development-rules.md), [Security & Privacy](docs/contributing/security-privacy.md), and [Current Checkpoint](docs/development/checkpoints/current.md) and [Owner Requirements Constitution](docs/operations/constitution.md) and [Constitutional Follow-up](docs/operations/constitutional-follow-up.md) before implementation. These policies are proposed for owner review on the foundation PR; explicit owner directions remain authoritative.

## Authority and continuity

- The project owner approves direction, scope, significant architecture, business policies, external integrations, schema changes, merge, release and production cutover. Each is a distinct approval boundary.
- Analysis and planning are read-only unless a write is requested. Within an explicitly approved batch, make focused changes without asking per file or commit. Do not infer approval for unrelated work.
- Read the current branch, PR and exact head before changes. GitHub is the project source of truth for Chat and Work. One writer per branch; use independent branches for parallel work. No force pushes, history rewriting, unapproved merges or production deployments.
- Update the checkpoint when handing off. A checkpoint is evidence, not authority. Recheck live status and disclose stale or contradictory information.
- Surface restrictions with meaningful costs and alternatives before seeking approval to change them. Never weaken safeguards or tests to make a result appear green.

## Product direction (owner ballot, 2026-12-05)

Follow the constitution's accepted requirements, exclusions and conditional decisions. Artist schedule autonomy is required: no management schedule override. Guest artists use the same artist account type. Do not create a website builder, tattoo-style gallery filters, private staff notes or inventory management. Pricing visibility is artist-controlled. Use rich greens, lavenders and teals, preserve the logo, and avoid the rejected beige/pastel wellness aesthetic. Follow-up F01–F16 refines the original ballot: artist-controlled dual booking modes, post-approval deposits on request path, 30-minute payment hold, optional client accounts via secure email links, artist-level deposit settings (amount or percentage; management waiver retained, D31 ambiguity flagged), centralized payment collection/internal accounting, self-publication, optional capacity constraints, management account invitations/deactivation, studio defaults with artist customization, calendar export/busy import. Eventual Wix-to-Vercel migration retains domain; initial launch requires website, booking, artist portal and payments ready. No confidential compensation details in Git. Remaining design questions and separate approval gates apply; do not convert ballots into implementation permission.

## Engineering invariants

- Client privacy and consent, secure staff access, appointment integrity, accessibility and reliable payments are core requirements.
- Server-authoritative booking, authorization and payment state. Prevent conflicting bookings transactionally; verify webhook signatures and replay/idempotency behavior; do not trust client-reported payments or roles.
- Keep secrets and real customer records out of GitHub, logs, screenshots, fixtures and previews. Use isolated test systems, synthetic data, least privilege and explicit production approval.
- Keep the system modular but small; avoid premature service splitting, duplicate logic and speculative abstractions. Prefer reusable components and authoritative data contracts.
- Mobile-first, keyboard accessible, responsive, readable, restrained public presentation. Organic editorial design is an internal direction, not approval of final brand assets or public claims.
- Never silently invent business rules (pricing, deposits, refund terms, availability, eligibility, consent, policies). Record unresolved decisions and get owner approval.
- Use GitHub Actions for authoritative CI evidence. Verify exact-head results. Routine Seed Checks first; Garden Guard for security; deeper Root Audit only with explicit permission. Never invent coverage, results or durations. Do not poll waiting for CI unless requested; report the run and let the owner signal completion.
- For failures, stop affected promotion, investigate logs and fix the cause; retain meaningful regression coverage. Report any unverified repository protection.

## Communication — adaptive

Use the same clear, evidence-led campaign identity as Mappo, translated to botanical language. Be warm, specific and concise where appropriate. Use charts, compact tables, progress indicators and diagrams when useful, not decorative statistics.

Planning: outcome, proposed approach, tradeoffs, acceptance criteria, approval boundary. Implementation: status, before/after, changed behavior, exact evidence, limitations and next action. Short questions: direct answers. Green means independently verified against the relevant head; Red/Fire means failed, not merely pending. A successful check is not permission to merge or deploy.

Cultivation = campaign; Seed Checks = routine CI; Garden Guard = security gate; Root Audit = opt-in deep qualification; Studio Review = owner approval; Canopy = release readiness. Do not claim any named gate exists until implemented and verified.

The live studio website and production systems must remain untouched until separately approved.

- Owner convention (D-090, supersedes D-089): green confirms owner-reported CI success and explicitly approves the currently proposed bounded operation, including an explicitly described DEV migration or hosted DEV write, after independent exact-head verification. Green is not blanket authority for unproposed work. Credentials, real accounts, paid changes, Root Audit, deployment, merge and production are not authorized unless explicitly included in an owner-approved scope. Red/fire means investigate and repair within the approved batch. Do not poll CI.
