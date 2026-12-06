# Booking flow — confirmed direction, detailed design pending

Read [constitutional follow-up](../operations/constitutional-follow-up.md), F01–F07 and remaining R01–R04. Both instant and approval-based booking are supported, configurable by artist; both predefined service/duration/price and client-selected duration/estimated-price models are supported. Per-service routing and price basis still need definition.

- Instant path: artist-enabled offering and available time → intake → provisional payment hold → required deposit → authoritative confirmation.
- Approval path: request/intake → artist accepts or declines → proposed/accepted session → payment hold → required deposit → authoritative confirmation. Deposit is collected only after artist approval.
- Payment hold duration: 30 minutes. Exact start trigger, approved offer expiry, concurrent requests, failed/late payments and recovery remain open. Do not equate artist acceptance with confirmed paid booking.
- Optional client accounts; guest clients may book/manage through secure emailed links. Secure token lifetime, scope and revocation pending.
- Intake: studio-required fields plus artist-customizable fields; placement, size, concept, budget and references; field specifics and privacy/consent rules pending.
- Artist-controlled availability and blocks; no management overrides. Optional shared resource constraints. Management invites/deactivates artist accounts; guest accounts use same type. Calendar exports appointments and imports busy periods, not external appointment edits.
- Studio-wide cancellation/reschedule/no-show/refund minimum rules plus artist customization; actual rules pending.

Possible conceptual states (not schema): requested, under_review, approved_offer, provisional_hold, awaiting_deposit, confirmed, declined, canceled, completed, expired. Explicit transition design still requires approval. Ensure transactional conflict prevention, signed/idempotent payment events, recoverable notifications, clear status, privacy and concurrency tests. No implementation or production authorization.
