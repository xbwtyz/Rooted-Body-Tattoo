# The Payment Bud — owner ratification (D-027)

Owner approved all five P01–P05 ballot proposals (5 Yes, 0 No, 0 Modify). Recorded as product requirements, not implementation, provider setup, payment execution, merge or deployment authorization. D-021/D-022 and all earlier approved constitutional requirements remain operative except for the explicit refinements below. No confidential terms, real customer data or actual rates.

| ID | Response | Approved rule |
|---|---|---|
| P01 | Yes | Round fractional-cent monetary calculations to the nearest cent, with half a cent rounded upward. |
| P02 | Yes | Deposit cannot exceed accepted appointment price; automatically cap fixed deposit at that price. |
| P03 | Yes | Authorized management may waive unpaid deposits before confirmation. Already collected deposits require a separate refund action. |
| P04 | Yes | Payments received after hold expiration enter reconciliation for refund or customer-approved alternative arrangements. Never automatically reclaim the slot. |
| P05 | Yes | Deposits credited toward final agreed appointment price; material price changes require explicit customer acceptance. |

## Reconciliation

- P01 resolves deferred hourly-estimate and deposit rounding in Offering Grove and R02. Compute with integer minor units and exact intermediate arithmetic, round final calculated amounts, reject overflow. Nonnegative USD amounts only for current contracts; other currencies, signed adjustments and tax/fee treatment remain outside scope. P01 does not approve arbitrary intermediate rounding.
- P02 supersedes D-026's temporary excessive-fixed-deposit rejection. Retain artist-level fixed/percentage configuration (F06/S15); derive from accepted fixed price or accepted estimate/explicit artist quote (S13). A positive-price appointment with missing deposit configuration still fails closed; free appointments and zero calculated deposits need no payment hold (S16). No real deposit settings or amounts inferred.
- P03 refines D32/S15: management-only, audited waiver of unpaid deposit before confirmation. Waiver never grants schedule override or permits conflicting confirmation. Already collected funds cannot be erased by waiver; authorized refunds remain separate. Actual provider races, audit persistence, partial collections and refund authority/terms need further design. No automatic refund execution implied.
- P04 preserves S20/S21: 30-minute exclusive hold, retries inside original deadline, no restart or double booking. Distinguish verified payment occurrence from event delivery. A timely payment whose notification is delayed must be reconciled against authoritative evidence and current occupation; no expired/reassigned slot automatically reclaimed. Genuinely late payments enter reconciliation, never automatic confirmation. Customer-approved alternative arrangement is a separate future process, not an automatic rebooking.
- P05 preserves D33/F08 and S13: deposit credits reduce balance against agreed price; material price changes require explicit acceptance. Centralized collection and internal artist accounting, not automatic split payouts. Negative balances/overpayments require reconciliation rather than invented refund or new charge. Actual final-balance collection, refund/no-show/cancellation rules and private settlement/reporting remain gated.

R02 rounding, fixed ceiling and waiver direction resolved; R03 late-payment policy reaffirmed; R04 balance credit and material price acceptance resolved at product-direction level. D-005/D-006 remain partially open for unrelated role, refund, cancellation and notification details. R05–R11 and provider integration requirements remain open as applicable. No change to artist schedule autonomy, guest parity, account optionality, intake/privacy or launch gates.

## Proposed Operation 07 — The Payment Bud (PB-01–PB-10)

Separate owner implementation approval required. Pure provider-independent synthetic engine and deterministic tests only. Extend existing qualified reservation ledger, not a parallel booking engine.

- PB-01/02: exact nonnegative minor-unit arithmetic, round half up, cap fixed deposits, calculate percentage against accepted quote; integrate offering estimates and zero-due classification. Preserve overflow, stale price and explicit acceptance checks. Record deposit amount and basis at reservation creation.
- PB-03: synthetic trusted management waiver intent with audit record; only unpaid pre-confirmation deposit on still-valid occupation, cannot override calendar or erase collected funds. Model races conservatively and do not execute refunds.
- PB-04/05: immutable intent bound to booking, hold, amount and currency; trusted synthetic verification boundary, no client paid flag, no actual Stripe SDK or webhooks; identity and event integrity validation. Provider occurrence time distinct from delivery time.
- PB-06/07: replay/idempotency protection, reject mismatched amount/currency/intent/booking, prevent duplicate confirmation or charge accounting, simulate failures and retries with unchanged original deadline.
- PB-08/09: classify genuinely late and delayed timely events; never reclaim expired or reassigned slots automatically. Route unresolved events to reconciliation, preserve historical payment evidence. Confirm only from authorized zero-due/waiver or verified matching payment on valid exclusive reservation. No automatic refunds or alternative booking execution.
- PB-10: test both booking paths, cent boundaries, over-cap deposits, zero due, stale revisions, unauthorized waiver/confirmation, conflicting reservations, duplicate/out-of-order/mismatched events, retry and expiry boundaries, delayed notifications, balance-credit calculation and explicit material-price acceptance contracts. Do not implement actual balance collection or cancellation/refund workflows.

No real payments, integrations, database provisioning, live booking, credentials, emails, deployment, production changes or merge. No new dependency required by proposal. Actual verified provider adapters, transaction locking, reconciliation operator workflows, refund and accounting rules, live security and consent remain gated. Qualify against exact preceding head and launch routine CI without waiting after authorized implementation.
