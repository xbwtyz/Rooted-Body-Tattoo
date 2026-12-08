# 🌿 Strengthening the Roots — Constitutional follow-up

Owner responses received 2026-12-05 Pacific. All 16 follow-up choices answered. This record refines the [original constitution](constitution.md); original D01–D49 responses remain historical evidence. Implementation, architecture/toolchain approval, merge and deployment are not authorized. Financial details are summarized at the architectural level only; confidential compensation terms, settlement records, and account information must remain private.

| ID | Owner decision |
|---|---|
| F01 | Artists may choose instant booking, approval-based booking, or both. |
| F02 | Support artist-defined services with duration and price, and client-selected duration with estimated price. |
| F03 | Collect deposits for approval-based appointments after artist approval. |
| F04 | Temporarily reserve the slot for 30 minutes during deposit payment. |
| F05 | Permit booking and appointment management without an account via secure emailed links; accounts remain optional. |
| F06 | Fixed settings per artist (configuration scope, not necessarily a fixed-dollar deposit). D30 still allows amount or percentage. |
| F07 | Studio-wide minimum cancellation, rescheduling, no-show and refund rules with artist customization. |
| F08 | Centralized payment collection and internal artist accounting; automated split payouts are not required. Private commercial and settlement details deliberately omitted. |
| F09 | Management invites and deactivates artists. |
| F10 | Artists publish their own profile and portfolio changes without management preapproval. |
| F11 | Support optional shared physical resource constraints. |
| F12 | Studio-wide required intake fields plus artist-customizable fields. |
| F13 | Export appointments to Google Calendar and import busy periods; no full two-way appointment editing. |
| F14 | Studio communication defaults with artist customization. |
| F15 | Retire Wix website hosting after readiness approval; migrate website to Vercel and retain existing domain. No cutover authorized. |
| F16 | Initial public launch waits for website, booking, artist portal and payments to be ready. Other feature timing remains open; no release authorization. |

## Reconciliation

- D01 is clarified by F15: a purpose-built site, no website builder, with eventual Wix hosting retirement.
- D15/D19/D30/D41 are reconciled by F01–F05: dual booking paths, approval before deposit on request path, 30-minute payment hold, optional accounts.
- D31 originally allowed artist or appointment deposit settings; F06 narrows this to artist-level settings. Working interpretation: no artist-side per-appointment override, amount or percentage still selectable at artist level. D32 management waiver remains approved. Confirm whether exceptional overrides other than management waivers are intended before schema or implementation.
- D25/D27 remain intact with F09/F11/F13: management controls account lifecycle, not artist schedules. Resource capacity checks and imported busy periods affect bookability, not permission to edit confirmed appointments or artist calendars.
- F10 permits self-publication, not bypassing upload security, image rights, account authorization or incident response.
- F07/F14 establish policy hierarchy but not exact policy values or which fields are customizable. Required legal, consent and transactional information cannot be silently disabled.

## Remaining decisions — all open unless specified

| ID | Open design/policy question |
|---|---|
| R01 | Booking mode granularity: per artist, service or both; duration choices, pricing estimation and service buffers; whether client-selected duration may qualify for instant booking. |
| R02 | Percentage deposit price basis for estimated/hourly work; whether exact quote is mandatory, estimated-price deposit with later balance reconciliation, or fixed amount for unquoted work. Confirm F06/D31 interpretation and waiver scope. |
| R03 | Approved-request offer expiry versus 30-minute checkout hold: when hold begins, competing slot claims, unpaid offers, late payment, failed payment, retries and expired holds. |
| R04 | Exact studio policy floor, permitted artist variations, refunds/no-shows/reschedules, remaining balance and any price changes. Keep actual confidential terms private. |
| R05 | Private settlement/reporting design: reconciliation, fees/refunds, accounting responsibility and jurisdiction/contract review as applicable. No automated payout requirement; no private financial arrangements in Git. |
| R06 | Role matrix, guest/resident lifecycle, existing bookings on deactivation, customer access, public studio-wide content ownership and resource capacity configuration. |
| R07 | Required intake fields and validation; image/consent/eligibility requirements, secure link expiry/revocation, data access and retention. |
| R08 | Google Calendar conflict handling, sync frequency and failure recovery; imported busy blocks never silently cancel or move confirmed bookings. |
| R09 | Notification timing, editable content, mandatory templates, sender, opt-in/SMS/marketing consent and unsubscribe rules. |
| R10 | Initial launch support scope: minimum management tools, transactional emails, optional client accounts, education, resource constraints, consent, and calendar integration timing; cost ceiling, domain migration, rollback and staging. |
| R11 | Approve actual framework/runtime, deployment and data environment boundaries, role/state model, and bounded implementation scope. |

These are design questions, not an additional mandatory ballot before any approved independent work. Resolve the affected questions before implementing each dependent capability. Preserve privacy, accessibility, transactional integrity and payment verification.


## Additional owner-approved requirement (D-020, 2026-12-05 Pacific)

Personalized shareable booking URLs and appointment-specific deep links; the public page adapts to the artist's own enabled predefined appointment types, customer-selected duration options/increments, pricing visibility, instant/approval modes and calendar settings. Both session models F01–F02 remain intact. No change to deposit scope, management waiver authority, studio policy floor or secure private guest links. Exact link format and lifecycle, booking mode granularity, allowable duration/pricing/buffers and other unresolved policies remain open. See [Booking Grove](../planning/cultivation-iii.md). This records product direction only; no implementation, provisioning, merge or deployment authorization.


## The Seed of Time (D-021, 2026-12-05 Pacific)

See [Seed of Time ballot](seed-of-time.md) for all 25 owner responses and reconciliation. 22 approved as written, three modified. S02 and S21 require explanation and ratification; S23 establishes optional per-artist online cancellation/rescheduling, with detailed behavior pending. This refines D21, R01–R04 and R06 without reopening accepted artist autonomy, guest account parity, optional customer accounts, 30-minute payment holds, studio policy floor or other constitutional requirements. S15 resolves F06/D31 deposit-scope ambiguity (artist-level amount/percentage; management-only audited appointment waiver). S13 adopts accepted estimate as percentage-deposit basis. Remaining design/implementation questions in the new record govern dependent work; no implementation or release authorization.


## Final Seed of Time ratification (D-022)

[Final ratification](seed-of-time-ratification.md) supersedes the pending S02/S21/S23 detail descriptions above. Artist choice for custom-duration instant/approval routing; failed payment retry within original hold and late-payment reconciliation; separate per-artist self-service switches and configurable automatic/review changes subject to studio policy floor. All Seed of Time ballot clarifications resolved, but remaining implementation/policy values and R05–R11 dependencies are not automatically approved. No authorization to implement or deploy.


## Payment Bud ratification (D-027)

[Payment Bud owner ballot](payment-bud-ratification.md) records all five Yes responses. P01–P05 refine R02–R04, D32/D33, S13/S15/S16/S20/S21 and the temporary D-026 deposit classification: nearest-cent half-up rounding; fixed deposit capped at accepted price; management-only audited waiver of unpaid deposit before confirmation; collected funds require separate refund; late payments reconciled without automatic slot reclaim; deposits credited toward final agreed price, material changes explicitly accepted. Earlier pending descriptions superseded only in these respects. No implementation, provider or launch authorization.
