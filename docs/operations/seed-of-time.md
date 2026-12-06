# The Seed of Time — owner ballot (D-021)

Received 2026-12-05 Pacific. All 25 responses received: 22 Yes, 3 Modify, 0 No. S02 and S21 require clarification; S23 specifies a modified requirement, with detailed behavior still open. This is a requirements record, not authorization to implement, provision, merge or deploy. Earlier constitution, follow-up and D-020 remain authoritative except where explicitly refined below.

| ID | Owner response | Accepted rule or unresolved proposal |
|---|---|---|
| S01 | Yes | Artist default booking mode; individual appointment types can configure instant or approval routing. |
| S02 | Modify — not sure what this means | OPEN: whether artist-enabled instant booking can apply to customer-selected durations. Both offering models already approved; no decision inferred from this response. |
| S03 | Yes | Artist controls appointment names, descriptions, durations, prices, publication and booking method. |
| S04 | Yes | Artist chooses unique booking slug; previous URLs redirect to renamed URL while artist remains active. Exact route shape and offering-slug lifecycle remain design details. |
| S05 | Yes | Disabled appointment link displays unavailable notice and offers a link to the artist's other available services, without exposing private records. |
| S06 | Yes | Artist configures recurring weekly hours and date-specific exceptions. |
| S07 | Yes | Artist configures minimum and maximum customer-selected durations and increments. |
| S08 | Yes | Artist independently configures appointment start-time increments. |
| S09 | Yes | Artist configures pre/post-session buffers; blocked time is separate from customer's session duration. |
| S10 | Yes | Artist configures minimum booking notice and maximum booking horizon. |
| S11 | Yes | Multiple appointments per day allowed subject to duration, buffers, availability and optional shared resources. |
| S12 | Yes | Fixed-price appointment types and hourly estimates for customer-selected durations. |
| S13 | Yes | Percentage deposit for estimated session uses disclosed, customer-accepted estimate; final balance reconciles against agreed final price. |
| S14 | Yes | Public browsing prices optional; actual charged amount disclosed and accepted before payment. |
| S15 | Yes | Artist-level fixed amount or percentage deposit; only authorized management may waive individual appointment deposit with audit record. |
| S16 | Yes | Free appointments allowed; no payment or payment hold when nothing is due. |
| S17 | Yes | Unapproved requests do not hold calendar time; overlapping requests allowed for review, never conflicting confirmations. |
| S18 | Yes | Artist may counteroffer date/time/duration/price; material changes require customer acceptance. |
| S19 | Yes | Configurable approved-offer acceptance deadline, studio default 48 hours; offer approval alone does not guarantee slot. |
| S20 | Yes | Exclusive 30-minute checkout hold begins after availability revalidation; unpaid expired hold releases slot automatically. |
| S21 | Modify — wat? | OPEN: retry failed payment within original hold and handle late payments through reconciliation/refund rather than confirming expired/reassigned slot. Specific proposal not ratified. |
| S22 | Yes | Management sets studio policy floor for cancellation, rescheduling, refunds, no-show; artist customization within boundaries. |
| S23 | Modify — make optional and per artist | APPROVED modified direction: customer online cancellation/rescheduling optional, per artist, rather than universal. Independent toggles, contact fallback, automatic vs review rules and timing of policy changes remain proposed details. |
| S24 | Yes | Existing confirmed slot remains reserved until replacement is successfully secured; deposits transfer where applicable policy permits. |
| S25 | Yes | Artist can cancel own appointments with required notifications/refund handling. Deactivation blocks new bookings; existing appointments/history preserved for resolution without management schedule override. |

## Reconciliation

- D-020, F01–F02 and S01/S03/S06–S12 establish artist-level and offering-level configuration, including personalized URLs, direct offering links, durations, calendar controls and both session models. S02 remains open specifically for instant booking of a client-selected duration.
- S04–S05 refine D-020. Former artist slugs must not redirect to another artist or reveal inactive/private records. Implementation details such as old slug reservation and service-specific rename behavior remain open.
- S13–S16 clarify R02 and resolve the F06/D31 ambiguity: artist-level deposit configuration, management-only appointment waiver, accepted estimated price basis and free appointments. Waiver timing, monetary rounding, changes to accepted estimates and refund calculations require implementation design.
- S17–S20 clarify R03: requests and offers are not reservations; approval has a configurable deadline (48 hours studio default); actual payment hold is 30 minutes. Confirm availability again at checkout. No double booking or unauthorized confirmation is permitted regardless of S21 outcome.
- S23 modifies earlier D21's universal interpretation. Online cancellation/rescheduling is artist-optional. F05 private guest links and F07/S22 studio policy floor remain intact. Do not interpret disabled self-service as eliminating applicable consumer rights. S24 applies when rescheduling is authorized.
- S25 refines R06 deactivation lifecycle but leaves detailed role/access and resolution processes open. No management schedule override or restricted guest-only accounts.
- Historical constitution and all other follow-up decisions preserved. No example service price/duration, policy fee or additional business terms approved.

## Outstanding before dependent implementation

1. S02: May an artist enable either instant or approval-based booking for client-selected duration offerings? Example: a customer selects three hours rather than a predefined named service. Recommendation: artist choice, subject to approved eligibility/availability checks.
2. S21: May failed deposit payments retry within the original 30-minute hold, without restarting it? After an unpaid hold expires, never confirm an appointment from a late payment if the slot is expired/reassigned; reconcile against authoritative payment state and refund as appropriate under approved authority/policy. Distinguish delayed notification of an on-time payment from a genuinely late payment. Recommendation only; not yet approved.
3. S23 detail: recommend separate cancellation and rescheduling toggles, clear customer contact instructions if disabled, and accepted-policy version handling. Need approval on whether toggles are independent and whether enabled changes execute automatically when policy permits or require artist review. S23 optional-per-artist direction already approved.
4. R04 exact studio floor, deadlines, refund/no-show and price-change values not supplied. R01 remaining scheduling defaults and slug lifecycle mechanics, R02 rounding/waiver timing, R03 event race/retry/expiry details, R06–R11 applicable design questions remain open. R05 financial reporting, R07 intake/privacy, R08 calendar, R09 messaging, R10 release scope/cost, R11 environment/state/implementation authorization remain separately gated. Do not invent operational values.

Independent provider-neutral time/interval work may be proposed after approval; no engine implementation authorized by recording this ballot.

## Final clarification — D-022 (2026-12-05 Pacific)

The original responses above are preserved as historical evidence. Owner subsequently ratified S02: Artist choice; S21: Yes; S23A: Yes; S23B: Artist configurable. All four clarification questions are closed. See [final ratification](seed-of-time-ratification.md) for operative rules and remaining implementation/policy details; the earlier OPEN/pending descriptions for these four questions are superseded. Other outstanding questions remain gated.
