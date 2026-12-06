# The Payment Bud — PB-01–PB-10 (D-028)

Owner authorized pure synthetic implementation following D-027 P01–P05. Exact preceding head 4e44c0375633bd81aaeaac6965896ae9655e728e qualified in 47618487522 (five jobs). Previous application baseline 186 passing Node tests.

| Phase | Implementation |
|---|---|
| PB-01 | Shared BigInt intermediate arithmetic, half-up rounding of final minor units, safe-integer overflow check. |
| PB-02 | Fixed deposit capped; percentage against accepted quote; zero calculated due confirms without hold. |
| PB-03 | Active verified-context management-only unpaid waiver on active hold; explicit audit entry, no refund or schedule override. |
| PB-04 | Immutable intent identity/amount/hold binding with attempt state. |
| PB-05 | Synthetic trusted event registry; apply by event ID only; event occurrence separate from delivery. No public entry point or actual verification adapter. |
| PB-06 | Event replay and charge identity deduplication, cross-booking collision rejection, exact amount/currency/intent binding. |
| PB-07 | Failed attempt retry by owning customer within unchanged hold, no timer restart. |
| PB-08 | Late, delayed, stale-attempt and additional collections recorded as reconciliation outcomes; no reclaim/refund. |
| PB-09 | Verified matching success for current pending attempt on active hold confirms atomically in single-process model; no client flags. |
| PB-10 | Deposit-credit balance and versioned artist proposal/customer acceptance, synthetic regressions. |

Engineering boundaries: existing ledger extended; seeded event registry is a trusted test adapter only, not evidence of actual Stripe signatures. Event IDs unique in seed; attempt/booking/intent, amount, occurrence and delivery validated. Intent ID uses booking ID in a separate intent namespace; one deposit intent per reservation, retry increments attempt without new hold. One successful charge identity credited at most once; duplicate charge notifications retained without credit, distinct extra collections enter reconciliation. Mismatched event rejected rather than treated as proof of payment; production provider exception queue must handle real mismatches and unknown events. A late event never reclaims expired slot; delayed timely events after deadline likewise require reconciliation, even if still free. Timely success on current pending attempt before deadline confirms; stale/contradictory attempts are conservative reconciliation. Waiver after known collected payment prohibited; synthetic registry does not prove no in-flight provider collection; real waiver must atomically cancel/verify provider state, later receipts after waiver reconciled. Confirmations do not occur after session start. No automatic refund or customer alternative booking. Explicit management audit and payment receipts retained in detached snapshots, no real persistence. Artist price proposal on confirmed booking, customer explicitly accepts exact current proposal and amount; all changes require acceptance conservatively; original deposit basis preserved, current balance computed from credited deposit, overpayment flagged, no actual balance charge/refund. Actual policies for revised price after completion, partial collection, refund authority, reconciliation action, tax/fees, provider event races and database atomicity remain separate gates. Previously pending fractional-cent and over-ceiling tests updated to assert newly ratified behavior, not removed. No dependency, UI, CI or production changes.

Qualification target: 30 new deterministic tests, 216 total, existing browser regressions retained. Exact-head CI pending.

Retry history records each attempt start; impossible prior-attempt occurrence times rejected. Known successful collection awaiting reconciliation blocks additional retry and waiver. Deposit basis snapshots the artist setting at reservation creation. The legacy rounding-pending type remains a defensive guard for historical invalid/unresolved selections; new offering estimates use P01.


Corrective qualification: 4ba9bf7c8389dc44ee08e0cb33c10a23c4a858a2 run 47619156127 passed 212/216 tests, four management waiver tests failed because their calls omitted booking ID (the reason was passed in the ID position). Garden Guard passed; build and browser qualification not reached. Corrected eight test calls to use the existing five-argument contract, retained all assertions and added explicit malformed/missing-ID regression with unchanged ledger assertion. Engine and validation unchanged. New target 217 tests. Exact corrective-head qualification pending.
