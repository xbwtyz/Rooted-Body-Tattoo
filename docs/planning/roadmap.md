# 🌱 Cultivation roadmap

Target initial development version: 0.1.0-dev. No public release date or scope is approved yet. Product direction is recorded in [the constitution](../operations/constitution.md) and [follow-up](../operations/constitutional-follow-up.md); remaining implementation scope approvals stay open. Initial public launch must wait until website, booking, artist portal and payments are ready. Eventual Wix retirement and domain migration remain separately gated.

| Cycle | Goal | Exit evidence |
|---|---|---|
| I — Root System Foundation | Charter, architecture, skeleton, brand and workflow decisions | Owner-reviewed scaffold, verified foundation checks, approved stack |
| II — First Leaves | Public website, studio information, education, artist pages, self-managed profiles and galleries | Responsive browser witnesses, accessibility, approved content and images |
| III — The Booking Grove | Artist-configurable instant/request routing, both session models, intake, availability, 30-minute payment holds, secure guest links | Approved state model, conflict and authorization tests, clear client journey |
| IV — Branching Paths | Artist accounts, management invite/deactivate, self-managed scheduling, guest parity, optional resource limits and client accounts | Role matrix, timezone and concurrency tests |
| V — The Seed Vault | Artist-level amount/percentage deposits, management waivers, balance payments, refunds and internal accounting | Approved policy, sandbox payment/webhook and refund tests |
| VI — The Messenger Vines | Transactional email, reminders, preparation/aftercare, opt-in newsletter; SMS later | Approved templates, verified sending domain and test deliveries |
| VII — Studio Canopy | Staff console, customer records, reporting and operational readiness; consent and calendar integration later as prioritized | End-to-end workflow, audit trail, recovery and access review |

Release readiness is a separate Canopy review: security, accessibility, backups/restore, staged smoke tests, owner approval, rollback, and approved domain cutover.

Explicit exclusions: general-purpose website builder, style-based gallery filtering, management schedule override, restricted guest-only account type, private staff notes and inventory management. Booking and payment must be designed together across III–V before implementing confirmation. Future sequencing is proposed, not a launch promise. Resolve remaining launch support scope and cost ceiling; no public launch before separately approved acceptance and cutover.

## First ten steps

1. Establish and review repository charter and structure.
2. Confirm approved architecture (one Next.js app first versus separate apps).
3. Inventory current site content/assets and approved brand direction.
4. Map homepage, gallery, artist and information routes.
5. Define client and staff booking journeys.
6. Approve appointment state model and artist/availability concepts.
7. Approve data classification, roles and environment boundaries.
8. Design initial migration and authorization tests; apply only to approved development system.
9. Design sandbox deposit and notification flows with owner-approved policy.
10. Implement first public site shell and obtain browser evidence.

These are proposed steps, not blanket authority to implement external changes.

## Cultivation II detailed proposal

See [The Living Gallery](cultivation-ii.md) for ten proposed operations, dependency order and approval boundaries. Foundation audit is in docs/development/first-sprout.md. Verify exact-head qualification before advancing. No release authorization.
