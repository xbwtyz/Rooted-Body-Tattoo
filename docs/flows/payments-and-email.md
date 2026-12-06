# Payments and notifications — draft

Owner direction (D29–D35): Stripe deposits at reservation booking, configurable fixed amount or percentage by artist/appointment, generally before confirmation; management can waive deposits and issue refunds; clients can pay balances online; private artist-level financial reporting and fee/split tracking. Pricing basis, authorization scope, request/payment ordering, settlement and refund rules remain open. Actual commercial terms must stay private.

Stripe proposal: hosted checkout in sandbox; server creates a payment session tied to an authoritative booking/hold; signed webhook reconciles the outcome idempotently. Never use a success-page redirect as proof of payment. Test duplicates, out-of-order events, failed/expired sessions and refunds. No actual charges or live keys until approved.

Owner direction (D36–D42): request acknowledgments, artist notifications, confirmations, reminders, preparation and aftercare; eventual SMS; optional client accounts and separately consented newsletter.

Resend proposal: transactional emails for request receipt, booking decision, confirmation, reminders, cancellation and relevant receipts. Verify sender domain; use test recipients and approved templates; avoid sensitive intake details. Record delivery attempts and handle retry without duplicate sends.

Unresolved: deposit calculation basis, hold/acceptance timing, refund/cancellation rules, balances, settlement model, sender identity, templates, reminder cadence and consent. See constitution F03–F08 and F14. No external service calls are authorized by this document.
