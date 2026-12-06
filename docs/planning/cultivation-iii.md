# 🌿 Cultivation III — The Booking Grove (proposed)

Goal: establish a provider-independent booking engine with deterministic tests before connecting real data. No operation authorized by this roadmap alone. Resolve affected R01–R11 questions before dependent implementation. Initial release still requires public website, booking, artist portal and payments.

| Operation | Objective | Evidence / gate |
|---|---|---|
| 01 — The Seed of Time | Resolve R01–R04: service routing, duration/buffer, deposit basis, holds, cancellation; booking-link lifecycle | Owner-approved state/policy decisions; no invented values |
| 02 — The Calendar Roots | Timezone-aware availability and intervals | Pacific DST, boundaries, overlaps and artist autonomy tests |
| 03 — The Offering Grove | Artist-managed appointment types and custom-duration offerings; personalized booking URLs and offering deep links | Valid durations/increments, mode eligibility, pricing visibility, correct artist/offer resolution and disabled-offering tests; no actual rates |
| 04 — The Request Bud | Approval path and intake contract | Explicit acceptance/decline, validation and authorization; synthetic only |
| 05 — The Reservation Vine | Instant route and provisional holds | 30-minute rule, concurrency and expiry simulations |
| 06 — The Twin Paths | Booking lifecycle and transition authority | Both paths converge without client-reported confirmation; invalid transition tests |
| 07 — The Payment Bud | Deposit intent and event contract | Fixed/percentage rules only after approval; mock events, replay/late-event tests |
| 08 — The Guest Passage | Optional account and secure-link grant design | Scoped expiry/revocation, no actual emails or tokens |
| 09 — The Woven Garden | Transactional repository boundary, resource constraints and conflict tests | Synthetic atomic transactions; independent server/DB enforcement still required |
| 10 — The Booking Bloom | Integrated booking engine QA and readiness review | Exact-head regression, shareable-link journeys, adversarial cases and remaining integration gates |

Recommended first batch 01 planning and 02 time-contract design once approved. Then 03–04, 05–06, 07–09, 10. Do not implement a database migration, provision Supabase, collect customer details, send emails or process Stripe payments without separate approval. The actual production concurrency, RLS and payment evidence belongs to later integration qualification.


## D-020 — Artist-owned booking entry points (approved requirement, not implementation authorization)

- Each artist has a shareable public booking URL, suitable for social profiles, messages and printed materials. Proposed route: `/book/{artist-slug}`.
- Artists may share a direct link to a specific appointment type or offering, e.g. `/book/{artist-slug}/{offering-slug}`. Exact URL shape remains a design proposal.
- The public booking page reflects the selected artist's current configuration: artist-defined services with names, descriptions and durations; client-selected duration with artist-configured allowable choices/increments; either or both offering types; artist-controlled pricing visibility; artist-controlled booking mode and availability. Deposit configuration remains subject to the existing artist-level scope and waiver decisions.
- No public link grants private access, reserves a slot, locks historical pricing, bypasses disabled offerings, booking mode, availability, approval or payment rules. Server resolves and validates current published/active state and offering ownership. Unknown, unavailable, hidden or retired targets fail safely without leaking private records.
- Define slug stability, renamed/deactivated links, service-specific routing and actual duration/price/buffer rules before implementation. Preserve R01–R04 and R06–R07; no example service names, prices or durations become studio policy.
- Distinguish public entry links from private expiring guest appointment-management grants (operation 08). Public links are not bearer authorization credentials.
- Witness both link types across mobile/desktop, configurable offering visibility and disabled/unknown/cross-artist cases. No actual reservation or provider connection until separately approved.


## Seed of Time ballot (D-021)

See [owner responses](../operations/seed-of-time.md). S01/S03–S20/S22/S24–S25 accepted as recorded, except S02/S21 pending and S23 modified. Artist-optional online cancellation/rescheduling replaces universal self-service interpretation. Independent toggles and automatic vs reviewed change details remain proposed. Booking engine operations remain unapproved for implementation. Resolve affected remaining questions before dependent work; next gate is clarification of S02/S21/S23 detail and scoped authorization for Calendar Roots.


## Final Seed of Time ratification (D-022)

[Final owner ratification and Calendar Roots proposal](../operations/seed-of-time-ratification.md) closes S02/S21/S23 clarification gates. All 25 ballot items settled at product-direction level. Operation 01 requirements ratified, not an implementation or deployment authorization. Operation 02 is now proposed as a bounded provider-independent time/availability contract and test batch; await explicit approval. All remaining dependent business decisions and operations 03–10 stay separately gated.


## Calendar Roots authorization (D-023)

Owner approved CR-01–CR-10 as a bounded pure-engine batch. See [Calendar Roots](../development/calendar-roots.md). No booking activation, integrations, provisioning, production, merge or deployment. Exact-head qualification required; subsequent operations remain separately gated.


## Offering Grove authorization (D-024)

Owner approved OG-01–OG-10 as a bounded provider-independent offering and link-resolution batch with Calendar Roots integration. See [Offering Grove](../development/offering-grove.md). No actual booking routes/activation, real pricing, providers, provisioning, production, merge or deployment. Remaining URL lifecycle, price/rounding, policies and operations 04–10 separately gated.


## Request Bud authorization (D-025)

Owner approved RB-01–RB-10 as one provider-independent request batch. See [Request Bud](../development/request-bud.md). No reservations, real data, active routes, integrations, provisioning, merge, production or deployment. Remaining intake/privacy, transactional checkout handoff and policy values explicitly gated. Subsequent operations separately authorized.


## Reservation Vine and Twin Paths authorization (D-026)

Owner approved operations 05–06 as one synthetic batch. See [Reservation Vine](../development/reservation-vine.md). No payment processing or client-reported payment confirmation, live booking, integration, provisioning, production, merge or deployment. Payment Bud and Woven Garden remain separate gates.


## Payment Bud policies ratified (D-027)

All five P01–P05 approved. See [operative policy and proposed PB-01–PB-10 batch](../operations/payment-bud-ratification.md). Operation 07 implementation awaits separate authorization; no actual payment processing, deployment or integration. Operations 08–10 remain separately gated.


## Payment Bud implementation authorization (D-028)

Owner authorized PB-01–PB-10 as one pure synthetic batch. See [Payment Bud](../development/payment-bud.md). No actual payment or refund execution, providers, provisioning, deployment, production, merge or live activation. Later operations separately gated.


## Guest Passage and Woven Garden authorization (D-029)

Owner approved GP-01–WG-05 as one synthetic batch. See [Guest Passage and Woven Garden](../development/woven-garden.md). No actual authentication, token generation, email, provider integration, provisioning, live booking, merge or deployment. Booking Bloom separately gated.


## Booking Bloom authorization (D-030)

Owner approved BB-01–BB-10 as final bounded synthetic qualification. See [Booking Bloom](../development/booking-bloom.md), [constitutional audit](../development/booking-bloom-audit.md) and [proposed Cultivation IV](cultivation-iv.md). No deep Root Audit, provider actions, live booking, provisioning, production, merge or deployment. Exact-head qualification required; next cultivation separately authorized.
