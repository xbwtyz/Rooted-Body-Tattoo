# The Request Bud — RB-01–RB-10 (D-025)

Approved bounded provider-independent implementation. Baseline da3462fdc0c4d149b88b89e3a6f7cdc5c47b87be qualified in 47615289271, 130/130 Node, five jobs. No UI, database, external integrations, actual bookings, deployment or production changes.

| Phase | Implementation |
|---|---|
| RB-01 | Separate immutable request lifecycle, explicit revisions and timestamps; no confirmed state. |
| RB-02 | Versioned studio field definitions plus artist additions; placement/size/concept/budget present, requiredness and limits supplied by synthetic config. |
| RB-03 | Private request-bound reference metadata, explicit type/count/size config; no upload, download, content inspection or access grants. |
| RB-04 | Trusted customer or scoped verified guest principal; approval-mode selection and optional preferred session validated through existing offering/calendar engine. |
| RB-05 | Active owning artist review intent; isolated queue summaries omit intake, references and customer IDs. |
| RB-06 | Review/decline and explicit artist offer; no schedule mutation. |
| RB-07 | Versioned replacement counteroffer with changed time/duration/explicit price; only current unaccepted offer can be replaced before expiry. |
| RB-08 | Customer matches current offer ID, revision, price and session; current catalog and candidate revalidated. |
| RB-09 | Approved 48-hour default, configurable acceptance deadline; explicit expiry, no exclusive hold. |
| RB-10 | Synthetic regression tests plus retained full qualification. |

Engineering choices: request status approved_offer plus acceptedAt flag (not confirmed); all offers require explicit acceptance, even unchanged terms. Artist supplies explicit quoted amount rather than automatic fractional-cent rounding; accepted price does not authorize payment. Request may omit preferred time, but actual offers require a valid calendar candidate. Reuses sameSelection comparison from Offering Grove; explicitly quoted price may differ from computed estimate as S18 allows. Only the original offering can be counteroffered; a fixed-duration offering cannot change duration without a new valid offering selection (cross-offering counterproposal design pending). No claim to preserve a slot. No checkout handoff yet; accepted offers still expire at original deadline in this pure model, subject to later atomic hold transition. Expiry internal intent only. Revisions advisory until authoritative persistence. Supplied records assumed trusted; never accept user claims as authentication. Scoped guest principal is an existing verified-context contract, not actual email token generation, guest onboarding or auth; R07/R08 remain gated. Actual customer signup/guest submission transport and reference access, file validation/scanning, eligibility, consent, retention, field ownership, length/size defaults, studio policies, money rounding, accepted policy version, notification and cancellation paths remain unresolved; no collection/storage is enabled. Reference-read remains denied. Artist queue internal selection only; do not expose internal records, use summary projection; full private intake review authorization and access policy still gated. No hidden fee/rate/default policy. Existing authorization unchanged; future role and write enforcement remains required.

Qualification target: 24 new Node tests, 154 total, retained 78 browser route witnesses. Exact-head qualification pending.


Corrective note: first qualification 47616143786 passed 154/154 runtime tests but TypeScript rejected the extended reference predicate's property access after base-type narrowing. Reordered conjuncts to validate metadata before the base guard, preserving all validation requirements. Browser qualification was skipped and must be rerun; no guard or test removed.
