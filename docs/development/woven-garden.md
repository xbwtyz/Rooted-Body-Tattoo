# The Guest Passage and The Woven Garden — GP-01–WG-05 (D-029)

Owner authorized operations 08–09 together, synthetic only. Exact baseline 787be99af1497f1507c4741d6f0994247377b244 qualified in run 47619374683, all five jobs, 217/217 tests.

| Phase | Implementation |
|---|---|
| GP-01 | Trusted customer/account registry; optional account, unique account mapping, active account checks. |
| GP-02 | Configurable synthetic grant records bound to one booking, customer and explicit scopes; no token generation. |
| GP-03 | Explicit issuance, expiry, maximum lifetime and irreversible synthetic revocation; recheck per operation. |
| GP-04 | Account history limited to own customer; guest cannot list history; explicit customer-safe reservation projection. |
| GP-05 | Cancellation and rescheduling independently enabled/review/automatic-policy-pending; balance intent only; no execution. |
| WG-01 | Provider-independent synthetic transaction port and repository revision; detached trusted snapshot. |
| WG-02 | Isolated ledger fork, atomic commit of booking/payment/grant changes, rollback on failed command; consumed request queue projection. |
| WG-03 | Optional offering-linked resource capacity, buffered occupation, external fixture allocations and expiry-aware release. |
| WG-04 | Competing revision/transaction simulations, exact endpoint sweep, cross-artist shared capacity. |
| WG-05 | Integrated regression tests; retain prior checks. |

Boundary: IDs are NOT tokens or authentication. All actor references, staff principals, system commands, catalog and policy data originate from trusted synthetic adapters; no public endpoint may call transact directly. Existing intent-only engine remains internal. Actual onboarding, guest grant issuance/recovery/rotation, verified identity, secure token lifetime defaults, consent, access audit, retention, staff/management access and email delivery remain gated. Configured grant maximum lifetime is required input, not actual default. Revocation is internal trusted fixture operation only; no new staff authority inferred. Customer summary excludes intake, private assets, payment intent/charge details and staff waiver notes. Account history excludes unconverted requests in this scope. Change intents do not mutate reservations; automatic rules and actual cancellation/reschedule/refund/remaining balance collection require separately ratified studio policy and execution.

Repository transaction port models one synchronous instance only, not a database or real simultaneous process. Commands run on a detached fork, all succeed or none commit; one repository revision per batch, internal ledger revision remains separate. Same-time command order explicit, no-op event replay can advance repository revision but never accounting. Revoke in same batch affects later commands; rollback restores grants as well. Trusted payment events are fixture-only. Request conversion consumes by ID and removes queue entry in same committed snapshot. Existing request and catalog seed records remain immutable; future repository must include versioned live catalog/requests/customer grants/occupancy in atomic boundary. No arbitrary callback escapes or public access to drafts. Raw snapshots internal only.

Resource policy uses optional fixture capacities and per-offering demands, no default chairs/capacity assumed. Shared resources consume full buffered interval, active holds plus confirmed appointments and external fixture occupancy. Half-open boundaries and exact sweep avoid overcounting nonconcurrent use. Invalid/duplicate resources, rule ownership and unknown offerings rejected. No automatic artist schedule override, no real resource configuration privileges, no live capacity migration; capacity edits, resource assignment UX, actual availability publication filtering and database enforcement remain gated. No integrations, dependencies, deployment, real booking or production changes.

Qualification target: 26 new deterministic tests, 243 total. Existing CI and browser regressions unchanged. Exact-head qualification pending.
