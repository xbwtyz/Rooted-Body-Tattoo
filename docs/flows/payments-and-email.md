# Payments and notifications — draft

Stripe proposal: hosted checkout in sandbox; server creates a payment session tied to an authoritative booking/hold; signed webhook reconciles the outcome idempotently. Never use a success-page redirect as proof of payment. Test duplicates, out-of-order events, failed/expired sessions and refunds. No actual charges or live keys until approved.

Resend proposal: transactional emails for request receipt, booking decision, confirmation, reminders, cancellation and relevant receipts. Verify sender domain; use test recipients and approved templates; avoid sensitive intake details. Record delivery attempts and handle retry without duplicate sends.

Unresolved: deposit amount, timing, refund/cancellation rules, sender identity and templates. No external service calls are authorized by this document.
