# Booking flow — owner direction and open design

See [the constitution](../operations/constitution.md), D15–D28, D29–D32 and F01–F13. The owner rejected a mandatory request-only model but also wants artists to accept/decline requests. The precise routing is not approved.

Proposed hybrid for discussion only:
- Direct-bookable offering: artist-controlled availability and defined duration/price → intake → provisional slot hold → deposit when required → confirmed booking only after authoritative conditions are met.
- Custom request: intake and reference images → artist accepts/declines or proposes a session → agreed price/duration and slot → deposit when required → confirmation. Whether deposit is required before acceptance is unresolved.

Client selects artist and sees available dates; intake covers placement, approximate size, concept, budget and reference uploads. Clients can request rescheduling/cancellation. Optional accounts must not be silently turned into mandatory sign-up; anonymous booking and secure retrieval remain a decision.

Artists manage their own schedule and blocks, with no management schedule override. Guest artists use the same account type. Shared resource conflicts and offboarding are unresolved. Management financial authority is separate from schedule authority.

Possible conceptual states (not schema): requested, under_review, provisional_hold, awaiting_deposit, confirmed, declined, canceled, completed, expired. Resolve explicit transitions and timing before implementation.

Require transactional conflict prevention, signed/idempotent payment events, clear status, recoverable notifications, concurrency tests, input/privacy review and cancellation/refund decisions. No implementation or production authorization.
