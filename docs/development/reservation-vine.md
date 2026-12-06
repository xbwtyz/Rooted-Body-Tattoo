# The Reservation Vine and The Twin Paths — D-026

Owner approved operations 05–06 as one bounded synthetic batch. Exact baseline 0da0a122cfd1de0213b53e956ecdf8f0f1803147 passed 47616539355, all five jobs and 154/154 Node tests. No production or provider actions.

| Phase | Implementation |
|---|---|
| RV-01 | Synthetic reservation record with accepted price, source, candidate, intake, deposit classification and canonical Booking projection. |
| RV-02 | Active holds and confirmed appointments project occupied buffered intervals into Calendar Roots. |
| RV-03 | Exclusive checkout hold exactly CHECKOUT_HOLD_MINUTES (30), no retry extension. |
| RV-04 | Instant path checks current offering, previous selection, candidate, explicit accepted price, customer intent and intake. |
| RV-05 | Approval path consumes trusted accepted offer by request ID/revision and offer ID, retains accepted quote; revalidates current candidate. |
| RV-06 | Half-open expiry, logical release at deadline, explicit sweep and historical record retention. |
| RV-07 | Single-process synchronous compare-and-swap simulation, competing stale revision rejection and retry revalidation. |
| TP-01 | Both paths share one reservation creation and lifecycle: awaiting_deposit or confirmed (zero due), then expired if unpaid. |
| TP-02 | Ownership checks reuse established intent contracts; no payment confirmation method or client payment/waiver flags honored. |
| TP-03 | Synthetic deterministic regression and preserved CI. |

Boundaries and choices: fixture-only ledger, snapshots detached and no mutable state exposed. Catalog, intake configuration, external occupancy and accepted requests are trusted immutable seed records, not live repositories. Ledger revision protects only synchronous commands against this one instance. No real parallel processes or DB uniqueness/transaction guarantees; operation 09 must implement atomic repository boundary and later real DB enforcement. Accepted request consumed by booking ID, preventing duplicate conversion even after expiry; repeat checkout for expired request/booking requires later retry/re-offer policy. The approval request remains historical in seed, reservation source links its exact revision; future persistent transaction must atomically mark conversion and exclude from review queue. Successful checkout before offer expiry receives the full approved 30 minutes; offer deadline cannot start a new hold. A successful command also materializes expired holds; failed commands do not mutate state; expiry is logically effective at exact deadline even before sweep. Explicit expiry is trusted internal simulation. No payment retry execution, late-event processing or paid confirmation yet. A free price or explicit zero artist deposit confirms without hold; positive configuration creates a hold but no actual deposit amount computed. Null or fixed deposit exceeding accepted price fails closed pending policy. Percentage rounding, waiver timing and payment verification deferred to Operation 07. No customer-supplied payment status can confirm. Actual policy for restarting checkout after expiry and minimum payment lead time before appointment remains gated. Explicit artist quote on approval path retained (including when hourly estimate has pending fractional rounding); instant path requires exact price. No production booking, customer data, real authentication, external integrations, storage, email, deployment or merge. No dependencies changed.

Qualification target: 32 new deterministic Node tests, 186 total; retain 78 route witnesses. Exact-head CI pending.


## Subsequent owner policy refinement — D-027

The [Payment Bud ratification](../operations/payment-bud-ratification.md) resolves the deferred rounding and deposit ceiling/waiver direction; excessive fixed deposits must be capped rather than rejected in the next authorized payment implementation. Accepted-price credit and late-payment reconciliation rules ratified. This is a future implementation requirement; existing D-026 code remains unchanged. Exact D-026 head b466d34218268ef3cfbe19f424f20070def2a9e3 qualified in run 47617337346, five jobs, 186/186 Node tests.
