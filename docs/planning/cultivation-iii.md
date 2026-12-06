# 🌿 Cultivation III — The Booking Grove (proposed)

Goal: establish a provider-independent booking engine with deterministic tests before connecting real data. No operation authorized by this roadmap alone. Resolve affected R01–R11 questions before dependent implementation. Initial release still requires public website, booking, artist portal and payments.

| Operation | Objective | Evidence / gate |
|---|---|---|
| 01 — The Seed of Time | Resolve R01–R04: service routing, duration/buffer, deposit basis, holds, cancellation | Owner-approved state/policy decisions; no invented values |
| 02 — The Calendar Roots | Timezone-aware availability and intervals | Pacific DST, boundaries, overlaps and artist autonomy tests |
| 03 — The Offering Grove | Defined and estimated session contracts | Valid durations, mode eligibility and pricing basis; no actual rates |
| 04 — The Request Bud | Approval path and intake contract | Explicit acceptance/decline, validation and authorization; synthetic only |
| 05 — The Reservation Vine | Instant route and provisional holds | 30-minute rule, concurrency and expiry simulations |
| 06 — The Twin Paths | Booking lifecycle and transition authority | Both paths converge without client-reported confirmation; invalid transition tests |
| 07 — The Payment Bud | Deposit intent and event contract | Fixed/percentage rules only after approval; mock events, replay/late-event tests |
| 08 — The Guest Passage | Optional account and secure-link grant design | Scoped expiry/revocation, no actual emails or tokens |
| 09 — The Woven Garden | Transactional repository boundary, resource constraints and conflict tests | Synthetic atomic transactions; independent server/DB enforcement still required |
| 10 — The Booking Bloom | Integrated booking engine QA and readiness review | Exact-head regression, adversarial cases and remaining integration gates |

Recommended first batch 01 planning and 02 time-contract design once approved. Then 03–04, 05–06, 07–09, 10. Do not implement a database migration, provision Supabase, collect customer details, send emails or process Stripe payments without separate approval. The actual production concurrency, RLS and payment evidence belongs to later integration qualification.
