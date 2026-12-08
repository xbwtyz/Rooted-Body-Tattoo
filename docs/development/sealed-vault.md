# The Sealed Vault — D-055 / SV-01–03

Scope: synthetic payment integration boundary only. No actual provider, signatures, network, credentials, customer data, charge, refund, email or deployment.

## Contract audit
- Existing Payment Bud ledger remains authoritative for amount, currency, booking, intent, attempt, hold, verified event ordering, retry, waiver, late and duplicate charge reconciliation. Existing receipt storage and transaction tests remain.
- Checkout is a read-only discriminated projection of the accepted reservation, not a second pricing or reservation engine. Zero deposit is explicitly no-payment-required; paid, waived, expired and failed states never create a payment request. Original 30-minute hold remains unchanged.
- New fixture adapter compares exact normalized delivery and immutable trusted evidence, then the repository independently compares the full event with its original trusted seed. Existing internal fixture-only routes remain for prior tests and trusted simulations. No browser success flag, event ID or caller-selected amount establishes payment.
- Replay of the same verified event with current expected revision is a true no-op at both repository and ledger levels, including a different delivery reference. Distinct events sharing a charge go through existing ledger correlation rules. Stale revision and time checks remain.
- Private deposit receipt is an allowlisted projection of only the actually credited deposit, with booking reference, amount and receipt time. No provider IDs, raw events, waiver reasons, customer metadata or reconciliation detail. Guardian Vines checks active customer ownership, or the existing verified guest view scope; guest checkout and sensitive mutations remain gated. No management or artist receipt grant is introduced.

## Qualification and limitations
Added six deterministic Payment Bud cases and two Guardian Vines cases; no existing test removed and no shard changes. GitHub routine exact-head evidence pending. This boundary is a synchronous synthetic repository candidate, not a hosted database/webhook route, real signature verifier or provider adapter. Durable provider event storage, transactional transport binding, retry/reconciliation recovery, provider sandbox, refund rules, financial reporting and sensitive guest actions remain separately gated. Next proposed batch: SV-04–06, The Tempered Seed, only after qualification and approval.
