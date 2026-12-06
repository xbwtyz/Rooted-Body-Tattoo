# 🌱 The Underground Network — Root Network and Walled Garden

Approved bounded scope: 2026-12-05 Pacific, D-013. No external provisioning, live database migrations, merge or deployment.

## Root Network

Conceptual record/value contracts, not SQL or finalized schema: artists and account status, portfolios, availability blocks, customers with optional accounts, predefined and estimated session offerings, booking record shape, 30-minute checkout hold, private reference asset namespace. USD integer minor units and basis-point percentages are representational choices, not prices or deposit policy. Canonical UTC timestamps and positive ranges; studio time zone conversion remains future design. Defined vs estimated sessions are distinct. No automatic price/deposit computation, scheduling algorithm, state transition engine, capacity allocation or actual settlement data. The status shape rejects impossible combinations without implementing a lifecycle. Zero amounts and null settings represent values, not permission to waive or skip a deposit.

Public artist/portfolio projections use explicit fields, active published artist and publication checks; hidden prices, account identifiers and private fields are omitted (hidden price represented as null). The eventual storage adapter must separately enforce actual image rights and access policies. Customer reference assets are not public portfolio assets.

## Walled Garden — intent-only matrix

| Capability | Public | Artist | Management | Customer | Verified guest grant |
|---|---|---|---|---|---|
| Read public projection | Published only | Published only | Published only | Published only | Published only |
| Edit profile, pricing, deposit setting, booking mode | Deny | Own active artist | Deny | Deny | Deny |
| Publish/edit portfolio | Deny | Own active artist | Deny | Deny | Deny |
| Edit availability | Deny | Own active artist, not imported blocks | Deny | Deny | Deny |
| Invite/deactivate artist | Deny | Deny | Intent allowed | Deny | Deny |
| Review approval request | Deny | Assigned active artist, pending request | Deny | Deny | Deny |
| Read booking capability | Deny | Assigned active artist | Pending | Own | Matching booking, unexpired/revocable |
| Request booking change | Deny | Deny | Deny | Own confirmed booking | Matching confirmed booking |
| Own customer history/profile | Deny | Deny | Profile pending; history denied | Own authenticated account | Deny |
| Studio dashboard/finance | Deny | Deny | Intent allowed | Deny | Deny |
| Waive/refund | Deny | Deny pending explicit authority | Policy pending; owner permits role in principle | Deny | Deny |
| Studio content/resource configuration | Deny | Deny | Policy pending | Deny | Deny |
| Raw private references, payment/booking confirmation | Deny | Deny | Deny | Deny | Deny |

Guest artists share the artist role and rules. Guest booking grants are distinct from guest artists. A grant is assumed already verified by a future server; this code does not authenticate, generate tokens, store grants or check revocation against a real service. Input principal, resource ownership, linked accounts, status and time must be server-derived, never accepted from client claims. A public-read permission permits ONLY the explicit projection, never the raw object. Intent permission is not operational authorization. Unknown actions and invalid shapes deny. Pending permissions cannot execute. No integration with web routes yet.

## Deliberately unresolved

R01–R11 remain as applicable: exact session routing/duration/buffers, price basis, deposit exceptions/waiver scope, checkout start and late-payment recovery, cancellation/refund policy, private settlements, detailed field-level role/lifecycle rules, consent/intake/retention, calendar conflicts, templates and launch support scope. Deactivation does not decide existing booking disposition; guest-link duration and revocation implementation are not selected. No management scheduling override. No real payment or confirmation authority modeled for clients or staff. No inferred access to private images or full customer records. No business policy changes.

## Qualification

Node 22 native TypeScript stripping, strict application typecheck, synthetic fixtures only. Contract and authorization test suites join existing Seed Checks, Garden Guard and Chromium/Firefox witnesses; no added dependencies or disabled checks. These test pure contract behavior, not actual DB or web authorization. Future server/RLS tests must independently prove enforcement. No production readiness claim.
