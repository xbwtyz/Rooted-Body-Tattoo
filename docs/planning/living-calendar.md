# Cultivation IV-06 — The Living Calendar (proposed)
Goal: a functional synthetic artist portal using the existing identity/authorization, schedule, offering, request, booking and resource engines. Not authorization for implementation or live provider work. Keep real credentials, customer data and hosted changes gated; do not expose raw fixture actors or private ledger. Resident and visiting artists receive identical permissions; management cannot override artist schedules.
| Batch | ID | Proposed objective |
|---|---|---|
| I — The Artist's Grove | LC-01 | Protected synthetic portal shell, verified artist identity, accessible navigation and role-specific routing. |
| I | LC-02 | Self-service profile, portfolio and publication controls; preserve existing logo/brand; no real uploads. |
| I | LC-03 | Artist booking mode, visibility and deposit settings; validated versioned edit/review/commit. |
| II — The Time Garden | LC-04 | Weekly availability, timezone, notice, horizon and duration/buffer editor using current calendar validation. |
| II | LC-05 | Exceptions, busy blocks and read-only appointment calendar; no automatic moves/cancellations. |
| II | LC-06 | Defined/custom offerings, own pricing, personal booking URL and safe former-slug behavior. |
| III — The Tending Hands | LC-07 | Artist's own request queue, review, quote/counteroffer and explicit client acceptance flow. |
| III | LC-08 | Resource needs and conflict presentation; management configures shared capacity, never artist schedules. |
| III | LC-09 | Own appointments, safe customer projection and price proposal; flags for outstanding appointments on deactivation. |
| IV — The Flourishing Calendar | LC-10 | Integrated synthetic portal, mobile/desktop/accessibility tests, atomic version checks, error/rollback evidence and next roadmap. |
Acceptance: verified principal derived at boundary; no client actor/role trust; cross-artist and management schedule edits denied; stale changes rejected; public changes respect current version; existing immutable booking state and paid reservations not mutated by settings edits; resource conflict checks reuse authority engine. Establish trusted synthetic edit transaction/version architecture before implementing editors. Do not introduce duplicate calendar/booking rules. All earlier tests retained. No production auth/real media/storage, real Google sync, payment execution, deployment or merge. Calendar export/import provider work separate; only synthetic busy constraints contemplated. Actual durable runtime writer and account/session integration need distinct approval before real use. Each batch needs owner approval.
