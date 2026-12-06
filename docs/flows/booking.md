# Booking flow — draft for review

Proposed journey: artist or service information → appointment request → staff review and availability confirmation → deposit if required → confirmed appointment → reminders and follow-up. Alternative instant booking is not ruled out; owner decision required.

Possible states: requested, under_review, awaiting_deposit, confirmed, declined, canceled, completed, expired. These are conceptual, not database schema.

Design for simultaneous requests, rescheduling, cancellation, payment failure/replay, duplicate submissions and recovery after notification failures. Keep client-visible messages unambiguous and prevent confirmation before authoritative business conditions are met.

Open decisions: required intake fields, age/eligibility and consent handling, artist assignment, availability rules, appointment duration, hold expiry, deposit/refund policies and retention. Do not invent or publish policies.
