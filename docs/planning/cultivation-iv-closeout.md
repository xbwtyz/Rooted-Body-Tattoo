# Cultivation IV closeout — requirements and release gap ledger
Candidate D-067 pending exact-head routine qualification. Last qualified D-066 head 55a8e7035e1714c54b2e777149bb5e8ae0f4b248, run 47720909997 (22/22). Synthetic means scoped fixture contracts/preview only; not live readiness. Excluded means owner rejected. Partial means additional implementation or policy required.

| Original ballot | State | Evidence / remaining gap |
|---|---|---|
| D01 | Partial | Purpose-built site; Wix retirement/domain separately gated F15. |
| D02 | Partial | Booking, artist and management prototypes; real operations absent. |
| D03 | Synthetic | Resident artist account contracts. |
| D04 | Synthetic | Guest artist parity. |
| D05 | Partial | Own-profile/gallery editor; real login/uploads gated. |
| D06 | Partial | Minimize cost; actual usage/cost approval needed. |
| D07 | Synthetic | Dedicated studio design; not multi-tenant product. |
| D08 | Partial | Botanical direction; final visual review Cultivation V. |
| D09 | Partial | Existing logo requirement retained; final asset approval. |
| D10 | Synthetic | Public artist profiles/portfolio projection. |
| D11 | Excluded | No style filters. |
| D12 | Partial | Synthetic portfolio editing; actual private upload security gated. |
| D13 | Synthetic | Artist price visibility. |
| D14 | Partial | Education scaffold; approved copy review. |
| D15 | Excluded | No universal request-only route; F01 dual paths. |
| D16 | Synthetic | Artist booking links. |
| D17 | Partial | Mock reference validation; storage/access gated. |
| D18 | Synthetic | Intake field rules; real eligibility/retention gated. |
| D19 | Synthetic | Artist review/offer/decline. |
| D20 | Synthetic | Availability candidate engine. |
| D21 | Partial | Change review intent; actual cancellation/reschedule transitions and policy gated. |
| D22 | Partial | Artist identity fixtures; actual authentication gated. |
| D23 | Synthetic | Own availability. |
| D24 | Synthetic | Own exceptions/busy constraints. |
| D25 | Excluded | No management schedule override. |
| D26 | Synthetic | Own request queue/review. |
| D27 | Excluded | No restricted guest artist account type. |
| D28 | Partial | Financial projections; private compensation/fees/settlement gated. |
| D29 | Partial | Synthetic verified deposit events; actual Stripe gated. |
| D30 | Synthetic | Deposit selection and hold/confirmation. |
| D31 | Synthetic | F06/S15 artist-level settings; management waiver separate. |
| D32 | Synthetic | Audited unpaid waiver contract. |
| D33 | Partial | Balance projection/intent; actual collection gated. |
| D34 | Partial | Scoped refund review; execution and eligibility gated. |
| D35 | Synthetic | Own artist statements; actual accounting gated. |
| D36 | Partial | Synthetic acknowledgment; actual email gated. |
| D37 | Partial | Confirmation/reminder staging; actual delivery gated. |
| D38 | Partial | Preparation/aftercare planning; timing/content/completion gated. |
| D39 | Partial | Assigned artist notification intent; actual email gated. |
| D40 | Gated | Future SMS preference only; no transport. |
| D41 | Partial | Own history and optional account linking; live auth gated. |
| D42 | Partial | Separate reversible preference; newsletter/unsubscribe gated. |
| D43 | Synthetic | Authorized aggregate management dashboard. |
| D44 | Partial | Own and case-scoped history; no global directory; profile/data rights gated. |
| D45 | Gated | Readiness only; legal forms/signatures absent. |
| D46 | Excluded | No private staff notes. |
| D47 | Partial | Inquiry/confirmation/conversion snapshot; cancellation/completion unavailable. |
| D48 | Excluded | No inventory. |
| D49 | Partial | Calendar readiness/busy conflict constraints; OAuth/sync gated. |

Follow-up mapping: F01–04 dual route, duration/price, post-approval deposit, 30min hold synthetic; F05 optional account/guest synthetic, real verified email link gated; F06 artist-level settings synthetic; F07 policy floor/change/refund execution partial; F08 accounting/settlement partial; F09 invitation/deactivation synthetic; F10 artist self-publication synthetic; F11 resource constraints synthetic; F12 intake partial (real references/eligibility); F13 calendar partial; F14 communication defaults synthetic, delivery partial; F15 migration gated; F16 launch approval gated.
S01–S25 and P01–P05 remain operative as ratified in Seed of Time and Payment Bud; no new policy or changed limits. Payment P01 exact minor-unit rounding, P02 cap, P03 unpaid waiver, P04 late reconciliation, P05 credit/explicit price acceptance are synthetic. Actual collection/refund/settlement separate.

Covenant mapping: RC01–05 partial policy/review intents, actual changes/no-show/refunds/version retention gated; RC06 restart advisory; RC07–08 scoped case/own authority synthetic; RC09 72h invite synthetic; RC10 deactivation/history synthetic; RC11 resources synthetic; RC12 artist content synthetic/studio editor partial; RC13–14 intake partial; RC15 legal eligibility gated; RC16 mock reference only; RC17–18 retention and data-rights workflows gated; RC19–21 guest recovery/session/neutral response synthetic, live transport gated; RC22 aliases synthetic with retirement policy still open; RC23 financial projections partial; RC24 separate environments synthetic/protected preview, real persistence gated; RC25 actual cost review; RC26 backups/restoration evidence absent; RC27 deactivation/revocation contracts partial, studio-wide control policy remains gated; RC28 notification intents and separate consent partial; RC29 busy constraints synthetic, actual sync gated.

## Remaining policy and production blockers
R01–R03 ratified portions implemented synthetically; final offering values, quote/hold details and real concurrency require evidence. R04 cancellation/rescheduling/no-show/refund/collection mechanics; R05 accounting and private terms; R06 actual role matrix/RLS, operational grant issuance/revocation; R07 eligibility, consent, storage, retention and verified access/deletion; R08 calendar sync/failure semantics; R09 approved templates, sender, timing, opt-in/unsubscribe; R10 launch scope/cost, migration and rollback; R11 actual infrastructure and adapter scope. Do not resolve by inference.
Before launch: separately authorized real dev schema/RLS/transactional persistence, authentication and guest token transport, private storage, verified provider sandbox/payment/webhook/reconciliation, durable outbox, actual approved communications, backup/restore exercise, legal/business policy approval, secure configuration, exact-head protected staging and manual review, separate deep Root Audit approval/evidence, accessibility/usability review, cost confirmation, migration/rollback, owner approval for merge/deployment/domain. Repository protections and actual provider configuration not independently qualified by routine CI. No actual system changes authorized in D-067.
