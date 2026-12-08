# Payments and notifications — confirmed direction, detailed design pending

See [constitutional follow-up](../operations/constitutional-follow-up.md), F03–F08/F14 and remaining R02–R05/R09.

Owner direction: Stripe deposits at reservation booking, after approval for approval-based requests; 30-minute payment hold; artist-level settings with fixed-dollar or percentage options, management waiver retained. F06 narrows D31's original per-appointment configuration; confirm exception scope before implementation. Management refunds, online balance payments and private artist-level financial reporting remain required. Centralized collection and internal accounting, not automated payout distribution. Confidential commercial terms and settlement details are excluded.

Unresolved: percentage calculation for estimated-price bookings, hold start/expiry/recovery, waiver rules, exact studio minimum policies and permitted artist variations, refunds, balances and accounting reconciliation. No private data or payment amounts in Git.

Stripe proposal: hosted checkout in sandbox, server-created sessions tied to authoritative booking/hold, signed idempotent webhook reconciliation. Never use redirect as payment proof. Test duplicates, out-of-order events, failed/expired/late payment and refunds. No live charges or keys until approval.

Communications: studio defaults with artist customization; automatic request acknowledgments, artist notifications, confirmations, reminders, preparation and aftercare; eventual SMS; separate newsletter consent. Required transaction/consent content must remain reliable. Proposed Resend adapter, sender verification and test recipients; exact editable fields, templates, timing, opt-in and unsubscribe behavior pending. No external calls authorized.


## Operative refinements — D-027

See [Payment Bud ratification](../operations/payment-bud-ratification.md) and D-022 for current approved requirements, superseding earlier pending descriptions for those specific topics. Fixed and percentage deposits use accepted price basis; nearest-cent half-up rounding and fixed ceiling; authorized audited unpaid waiver before confirmation, separate refund action for collected funds. Late payment reconciliation without automatic slot reclaim, original 30-minute hold preserved, distinguish delayed notifications. Deposit credited toward final agreed price, material price changes require explicit customer acceptance. No live provider or refund execution authorized; exact cancellation/no-show/refund, settlement, notification and integration details remain open.
