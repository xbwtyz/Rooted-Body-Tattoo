# Current cultivation checkpoint

Cycle III — The Booking Grove, Payment Bud (07). Version 0.1.0-dev. Branch feature/studio-foundation; draft PR #1.

Last qualified head 4e44c0375633bd81aaeaac6965896ae9655e728e run 47618487522, all five jobs; preceding 186/186 application baseline b466d34218268ef3cfbe19f424f20070def2a9e3 run 47617337346. Second Bloom protected staging unchanged.

D-028 approved PB-01–PB-10. See payment-bud.md. P01–P05 integrated: exact rounding/capped deposits, synthetic immutable intent, audited management waiver, verified fixture event handling, attempt retries/replay/late reconciliation and booking confirmation; accepted price proposal and balance credit. 30 new Node tests (216 planned); two previous policy-pending tests revised to enforce ratified rules. No actual payment, refunds, provider adapter, live data, activation, provisioning, merge or deployment. Single-process simulation only, future atomic DB/provider verification/reconciliation and privacy gates remain.

Next: verify exact candidate CI on owner signal. Guest Passage separately proposed after qualification. No waiting/polling.


Corrective qualification: 4ba9bf7c8389dc44ee08e0cb33c10a23c4a858a2 run 47619156127 passed 212/216 tests, four management waiver tests failed because their calls omitted booking ID (the reason was passed in the ID position). Garden Guard passed; build and browser qualification not reached. Corrected eight test calls to use the existing five-argument contract, retained all assertions and added explicit malformed/missing-ID regression with unchanged ledger assertion. Engine and validation unchanged. New target 217 tests. Exact corrective-head qualification pending.
