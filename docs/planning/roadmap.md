# 🌱 Cultivation roadmap

Target initial development version: 0.1.0-dev. No public release date or scope is approved yet.

| Cycle | Goal | Exit evidence |
|---|---|---|
| I — Root System Foundation | Charter, architecture, skeleton, brand and workflow decisions | Owner-reviewed scaffold, verified foundation checks, approved stack |
| II — First Leaves | Public website, studio information, galleries, artist pages, contact | Responsive browser witnesses, accessibility, approved content and images |
| III — The Booking Grove | Appointment requests, review, scheduling and availability | Approved state model, conflict and authorization tests, clear client journey |
| IV — Branching Paths | Artist availability, scheduling, staff workflows | Role matrix, timezone and concurrency tests |
| V — The Seed Vault | Deposits and payments | Approved policy, sandbox payment/webhook and refund tests |
| VI — The Messenger Vines | Transactional email and reminders | Approved templates, verified sending domain and test deliveries |
| VII — Studio Canopy | Staff console, reporting and operational readiness | End-to-end workflow, audit trail, recovery and access review |

Release readiness is a separate Canopy review: security, accessibility, backups/restore, staged smoke tests, owner approval, rollback, and approved domain cutover.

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
