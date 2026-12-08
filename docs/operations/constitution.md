# 🌿 Seeds of Intent — Owner requirements constitution

Recorded 2026-12-05 Pacific from the owner's expanded ballot. All 49 answers received: 41 Yes, 6 No, 2 Conditional.

This is authoritative product-direction documentation, not implementation, architecture, release, merge, or deployment approval. Preserve the owner's response polarity; descriptions are faithful summaries rather than new business policies. D01–D49 are ballot IDs, distinct from the D-001 style governance ledger IDs. No private financial terms, client records or credentials belong in this public repository.

## 1. Vision

| ID | Answer | Requirement / owner detail |
|---|---|---|
| D01 | Conditional | A dedicated website, not a website builder. Whether to retire Wix hosting remains unresolved. |
| D02 | Yes | Eventually handle most daily digital studio operations. |
| D03 | Yes | Support additional resident artists. |
| D04 | Yes | Support visiting guest artists. |
| D05 | Yes | Artists must be able to log in and adjust their galleries and profiles without code. |
| D06 | Yes | Minimize recurring software costs. |
| D07 | Yes | Purpose-built for Rooted Body, not a product sold to other studios. |

## 2. Public Garden

| ID | Answer | Requirement / owner detail |
|---|---|---|
| D08 | Yes | Premium organic botanical aesthetic; use greens, lavenders and teals, not the white/pastel/beige/tan aesthetic. |
| D09 | Yes | Preserve existing logo and core brand identity. |
| D10 | Yes | Individual artist profiles and portfolios. |
| D11 | No | Do not implement gallery filtering by tattoo style. |
| D12 | Yes | Artists upload and manage their own portfolio images. |
| D13 | Conditional | Public rates/starting prices are an artist-controlled choice. |
| D14 | Yes | Tattoo preparation, aftercare and FAQ educational content. |

## 3. Booking Grove

| ID | Answer | Requirement / owner detail |
|---|---|---|
| D15 | No | Reject mandatory request-only booking as the universal workflow; precise instant versus approval routing is unresolved (D19). |
| D16 | Yes | Clients can request a specific artist. |
| D17 | Yes | Clients can submit reference images. |
| D18 | Yes | Intake includes placement, approximate size, concept and budget; field requiredness unresolved. |
| D19 | Yes | Artists can accept or decline appointment requests; reconcile with D15. |
| D20 | Yes | Clients can see available dates online. |
| D21 | Yes | Clients can request rescheduling or cancellation online; exact policy unresolved. |

## 4. Artist Canopy

| ID | Answer | Requirement / owner detail |
|---|---|---|
| D22 | Yes | Individual artist accounts. |
| D23 | Yes | Artists manage their own availability. |
| D24 | Yes | Artists block vacation, personal and unavailable dates. |
| D25 | No | Management must not override artist schedules. |
| D26 | Yes | Artists manage their own appointment requests. |
| D27 | No | Guest artists receive the same type of account as normal artists, not a restricted temporary account type. |
| D28 | Yes | Privately track guest artist fees and studio revenue splits; actual terms not documented here. |

## 5. Seed Vault

| ID | Answer | Requirement / owner detail |
|---|---|---|
| D29 | Yes | Online deposits through Stripe. |
| D30 | Yes | Collect deposits when clients book the reservation, generally before confirmation; artist chooses an amount or percentage. Approval and payment ordering still unresolved. |
| D31 | Yes | Deposits configurable by artist or appointment. |
| D32 | Yes | Management may waive deposit requirements; scope and timing unresolved. |
| D33 | Yes | Clients may pay remaining tattoo balances through the platform. |
| D34 | Yes | Management can issue refunds via admin console. |
| D35 | Yes | Private financial reporting by artist. |

## 6. Messenger Vines

| ID | Answer | Requirement / owner detail |
|---|---|---|
| D36 | Yes | Automatic appointment-request acknowledgment emails. |
| D37 | Yes | Automated confirmation and reminder emails. |
| D38 | Yes | Automated preparation and aftercare instructions. |
| D39 | Yes | Notify artists of new requests. |
| D40 | Yes | Eventual SMS notification support. |
| D41 | Yes | Optional client accounts for viewing appointment history. |
| D42 | Yes | Optional marketing newsletter with separate consent. |

## 7. Studio Canopy

| ID | Answer | Requirement / owner detail |
|---|---|---|
| D43 | Yes | Central management dashboard. |
| D44 | Yes | Private customer profiles and appointment histories. |
| D45 | Yes | Eventual integrated digital consent forms. |
| D46 | No | No private staff notes feature; this does not remove necessary system audit trails. |
| D47 | Yes | Track inquiries, confirmed appointments, cancellations and conversion rates. |
| D48 | No | No studio supply inventory management. |
| D49 | Yes | Eventual Google Calendar integration. |

## Current decision authority

All 16 follow-up questions were answered on 2026-12-05 Pacific. Read [Strengthening the Roots](constitutional-follow-up.md) for the operative refinements and remaining decisions. Original D01–D49 responses and the original queue below are retained as historical evidence; where wording conflicts, the later follow-up takes precedence subject to explicitly identified ambiguities. No implementation authorization.

## Original interpretation boundaries (historical)

- No general-purpose website builder. Content editing is scoped to structured studio/artist content. Wix hosting retirement and domain cutover require separate approval.
- Artist self-management is central. Management financial powers do not imply scheduling override. Guest and resident accounts share the same artist account type; engagement dates, status and offboarding are separate unresolved lifecycle questions.
- D15/D19 are not treated as an approved instant-only or request-only flow. A hybrid with artist-defined direct-bookable services and custom requests is a recommendation, not an owner decision.
- D30 fixed or percentage deposit requires an authoritative price basis and clear payment/hold sequencing. No specific rates, percentages, fees, refund policy or payout model are authorized.
- Rejected features are excluded from roadmap unless explicitly revisited. Future SMS, consent forms and calendar integration are accepted directions, not initial-release commitments.
- Brand direction is approved at the level of color families and existing logo preservation, not final colors, copy, layouts or assets.

## Original follow-up decision queue (answered; historical)

| ID | Question | Why it matters |
|---|---|---|
| F01 | Can an artist choose direct booking, request review, or both per service? | D15/D19 booking authority |
| F02 | Which services can be directly booked, and how are duration, buffer and price determined? | Availability and percentage deposit basis |
| F03 | For custom requests, is deposit collected after artist acceptance or before review; when is a slot held/confirmed? | D19/D30; prevent charges without clear acceptance |
| F04 | How long should provisional holds last; what happens on expired, failed or duplicate payments? | Booking concurrency and recovery |
| F05 | Can clients book without an account, and how do they securely retrieve/reschedule/cancel bookings? | D21/D41/D44 |
| F06 | How do artist-defined prices, fixed/percentage deposits and per-appointment overrides interact; who can waive and when? | D13/D30–32; authority and price disclosure |
| F07 | How are cancellation, no-show, rescheduling, refunds and remaining balances handled? | D21/D33/D34 |
| F08 | Who receives Stripe funds, how are artist settlements accounted for, and what reporting/access is appropriate? | D28/D35; private terms kept outside public Git |
| F09 | How are artists invited, activated, deactivated and offboarded, including guests with the same account type? | D22/D27; least privilege and retained history |
| F10 | Who may edit public studio-wide content, approve portfolio uploads, and access customer records? | D05/D12/D43/D44; role matrix |
| F11 | How are shared studio resources and schedule conflicts resolved without management overriding artist availability? | D25; chair/resource concurrency |
| F12 | What customer intake fields are required, image limits, eligibility, consent and retention rules? | D17/D18/D45; privacy and legal review |
| F13 | Should Google Calendar export only or also import busy periods; how are external conflicts reconciled without overriding artist schedules? | D23–25/D49 |
| F14 | What notification timing, sender, SMS consent, marketing opt-in and unsubscribe behavior are required? | D36–42 |
| F15 | Will the existing Wix-hosted website be fully replaced after approval; what content, domain/DNS and redirect migration is needed? | D01; no live change |
| F16 | Which capabilities are launch-critical versus later, and what recurring cost ceiling is acceptable? | D02/D06; avoid premature expansion |

All follow-up answers are recorded in the linked follow-up document; consult its remaining decision queue for current open questions. Before implementation approve a bounded scope, role/state model and relevant policies. Privacy, accessibility, authorization, concurrency, payment verification and backup/recovery remain required engineering safeguards.
