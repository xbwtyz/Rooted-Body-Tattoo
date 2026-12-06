# The Keeper's Ledger — D-064 / CA-01–03
Baseline 1782768e1328c5a62d7b43c26a724eb93fc31897; Seed Checks 47716969047 all 22 passed. D-063 Messenger Vines qualified synthetically.

## CA-01 — constitution and authorization audit
| Requirement group | Synthetic evidence / boundary |
|---|---|
| D01–14, F10/F15 | Purpose-built site, public profiles/portfolio, artist publication, education; real uploads, final design, migration gated. No website builder/style filter. |
| D15–27, F01–07/F09/F11–13, RC01–16/22/29 | Dual booking, scoped artist controls, calendar/resources, intake, holds, explicit prices, account lifecycle, review intents; actual auth/RLS, policy resolution, uploads and external calendar gated. No management schedule override or special restricted guest-artist role. |
| D28–35, F08, P01–05, RC23 | Qualified synthetic payment/credit/reconciliation and case review contracts; private commercial terms, actual Stripe, refund execution, settlement and reporting completion gated. |
| D36–42, F05/F14, RC19–21/28 | Synthetic transactional events, reminders, scoped recovery and separate consent; real tokens, messaging, preparation/aftercare policies, legal consent and SMS/marketing gated. |
| D43–49, RC07/08/10/17/18/27 | Aggregate management and case projections, scoped audit, retained history; private customer profile editing, full analytics, legal consent forms, retention/access requests, real calendar gated. No staff notes or inventory. |
| RC24–26, F16 | Synthetic disposable CI, protected staging separately gated, no production readiness claim. Costs and backups/recovery require separate actual evidence. |

Role boundaries: anonymous public projection only; customer own verified records; guest one appointment and sensitive step-up; active resident/guest artist own profile, schedule, requests and customer appointments; management studio aggregates and current case-specific grants, no unrestricted personal records or schedule override. Raw engine ports trusted only. Routine green is not Root Audit or production compliance.

## CA-02/03
Add authoritative current-state counts to GuardianVines under explicit studio-operations purpose and verified management role; audit every successful aggregate read. Count unconsumed requests and reservations separately, exclude consumed approvals from active case counts, logical expiry at hold/offer boundary, deactivated artist outstanding flags. No cancellation/conversion analytics yet; reservations do not implement cancellation/completion transitions. CA-05 defines historical inquiry denominator separately.
Operational history anchored to a current booking-support grant, including request-only case; every other returned record independently requires same-purpose live grant and same customer. Ambiguous identifiers denied. No broad customer directory, contact, raw intake, financial events or staff notes. Revalidate session and authority/repository stamps immediately before read audit; private detached operations audit records exact cases/grants, purpose and revisions. Separate from existing financial audit to preserve existing contracts. No grant issuance/revocation policy invented; current trusted fixture grants remain the authority. Durable audit/storage and actual management UI remain gated.
Six additional deterministic cases in existing shard. No existing tests/limits changed. Protected preview unchanged. No hosted changes, providers, credentials, real payments/emails, charges, Root Audit, deployment, merge or production. CI pending.
