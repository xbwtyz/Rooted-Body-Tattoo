# The Golden Key — KG-10/GK-01–GK-10 (D-046)
Baseline f29c9d47833d511226bc4d5f0c578dabd89614fa, Seed Checks 47693010669 all 22 passed, 322 Node tests. Owner approved final bounded synthetic qualification; no deeper Root Audit or hosted work.
## GK-01 constitutional review
| Requirement | Current synthetic evidence | Remaining gate |
|---|---|---|
| RC07 purpose-limited management access | Guardian case/purpose/time grants, minimal audited reads and engine waiver audit | Durable grant issuance/revocation and atomic audit, contact/intake access separately scoped |
| RC08 own artist records; D25 schedule autonomy | Own appointment projection and queue; no management schedule override | Artist intake/private statements and real persistent editor |
| RC09 invitation | 72h, verified exact email/purpose, single use, unique subject | Real issuance, email and session provider |
| RC10 offboarding | Directory status revokes actor/new booking/retry; customer history retained; directory flags fixture bookings | Live reservation-derived resolution flags, durable authority transaction and provider revocation |
| F05/D41 optional accounts | Explicit record-bound claim; guest view no account | Existing immutable booking seed cannot automatically link new account; transactional linkage and guest checkout step-up pending |
| RC19/20/21 guest access | 30-minute link, session <=24h, uniform recovery body, appointment scope, view-only access, replacement/logout/revocation | Token entropy/hash storage, cookie/session transport, real mail, abuse/timing side channels, step-up mechanics |
| RC27 emergency revocation | Verified management blocks one booking's guest access and future recovery | Durable revocation/reinstatement and studio booking toggle |
| P01–P05 payment integrity | Existing payment rules unchanged, manager waiver scope, explicit price acceptance, no public event confirmation | Provider and refund integration separate |
| RC24 privacy/RC16/17/18 | Synthetic fixtures only; private projections deny raw intake and events | Actual storage/retention/deletion/consent and production review |
This is a scoped inspection of the authentication foundation, not full constitutional or release compliance. Other RC policies remain in their existing campaigns.
## GK-02–07, GK-09
Added cross-layer artist activation/offboarding, explicit customer claim and guest view, recovery replacement, cross-role denial, collected-payment waiver refusal/audit consistency and reentrant verifier regressions. Code inspection identified lifecycle CAS gap: a trusted verifier can change directory/passage revision before returning evidence; previous preflight only ran before callback. Now reject evidence if revision/clock changed during callback; emergency passage revocation also rechecks expected revision after identity resolution. Nested successful changes are retained, stale outer transition denied. This is synchronous synthetic protection, not durable multi-process transaction qualification. No safeguards or existing tests removed.
## GK-08 measurements
Routine CI measures 60 repetitions per read path (five warmups): raw repository, verified customer, denied cross-customer, verified guest, audited management. Five matched fresh-fixture checkout pairs, raw vs Guardian, assert exact same resulting booking snapshot. Min/median/max milliseconds; logs GOLDEN_KEY_PERFORMANCE. Single small in-memory fixture, no DB or network latency or production targets. No timing threshold or limit changed. Results pending CI.
## GK-10
12 new deterministic tests assigned existing Node Scout shard 10, 322 existing retained. Existing browser/database witnesses unchanged. No new schema. Candidate routine CI pending; no polling. Final qualification is explicitly synthetic only. Living Calendar roadmap is separate, approval required. No real provider, credentials, email, payments, charges, hosted changes, Root Audit, deployment, merge or production.
