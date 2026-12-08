# Seed of Time — final clarification and ratification (D-022)

Owner responses received 2026-12-05 Pacific, following the original 25-response D-021 ballot. Original responses remain historical evidence. All four clarification questions resolved; no rejection. This approves product requirements only, not implementation, provisioning, merge or deployment.

| ID | Owner response | Operative requirement |
|---|---|---|
| S02 | Artist choice | Customer-selected duration offerings can use instant booking or artist approval, according to artist/offer configuration. S01 and S07 eligibility, duration limits, increments, buffers, pricing and availability checks apply to both. |
| S21 | Yes | Retry failed payments within the original 30-minute checkout hold without restarting the timer. Expired/reassigned slots cannot be confirmed by late payments. Reconcile verified payment state and handle refunds as appropriate under authorized policy. Distinguish genuinely late payment from delayed notification of timely payment; transactional reconciliation must never create a conflicting booking. |
| S23A | Yes | Independent per-artist online cancellation and rescheduling switches. Disabling either removes that self-service path, not applicable cancellation/refund rights; provide a contact alternative. |
| S23B | Artist configurable | For enabled online changes, artist-configurable automatic processing when allowed by policy or artist review. Studio policy floor and S24 safe rescheduling still apply. |

## Authority and boundaries

D-022 resolves the specific open S02, S21 and S23A/B questions recorded in D-021. All 25 Seed of Time items are settled at product-direction level: 22 original Yes, three original Modify with subsequent clarification. Do not rewrite original response polarity. The 49-answer constitution, F01–F16 and D-020 remain operative except as explicitly refined by D-021/D-022. No invented fees, rates, customer data or financial terms.

S02 resolves R01's instant eligibility question, S21 refines R03 payment failure/expiry direction, and S23A/B refine R04 change permissions. S15 already resolved the artist-level deposit and management-only audited waiver scope. Exact business policy values, scheduling default values, timezone/interval implementation choices, slug retirement mechanics, payment event races and rounding/waiver timing, versioning of accepted policy/price, intake/privacy, role matrix, resources, provider integration and R05–R11 details remain gated as applicable. No all-purpose automatic refund authority is implied.

## Proposed next bounded implementation: 02 — The Calendar Roots

Requires separate explicit approval. Provider-independent time and availability contracts and deterministic tests only; do not implement booking transactions, prices, actual payment/hold execution, cancellation UI, routes or persistent data.

- Model instants and IANA scheduling timezones; Seattle/Pacific fixtures are synthetic. Explicitly handle daylight-saving ambiguous/nonexistent wall times without silently choosing a policy. Validate timestamps and interval boundaries.
- Model recurring artist-local weekly availability and date-specific exceptions; propose date-specific rules replacing regular availability for that date. Blocks and imported-busy fixtures subtract availability; no calendar integration. Explicit artist-level ownership; management cannot mutate artist schedules. Do not alter existing confirmed appointments.
- Compute candidate customer-visible session start/end and separate occupied pre/post buffers; enforce configured duration choices, start-time increments, minimum notice and booking horizon. Full occupied interval must fit valid availability. Treat intervals as half-open [start,end) so adjacent non-overlapping intervals are legal. Config values supplied as synthetic fixture inputs only; do not invent real defaults.
- Reject malformed ranges, invalid config, conflicts, stale candidates and unrepresentable local times; return deterministic ordered candidate slots and reason codes. Queries take explicit reference time. Model confirmed appointments and synthetic occupied intervals as conflicts, not actual reservation/hold transactions.
- Verify DST transitions, midnight, adjacency, multiple sessions, notice/horizon boundaries, date exceptions, blocks, buffers, deterministic output, authorization and cross-artist isolation. Optional resource constraints deferred to operation 09. No real database, Google Calendar, Stripe, emails, new dependencies without approval, public booking activation or production changes.
- Inspect existing contracts and tests before implementation; retain all qualified regressions. Run exact-head GitHub CI; report evidence and stop for owner signal. No deployment for pure engine work unless separately authorized. Subsequent operations 03–10 require separately bounded approvals.

This scope is a proposal, not a work authorization. If a semantic choice would change business behavior, record it and seek approval before implementing dependent logic.
