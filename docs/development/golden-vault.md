# The Golden Vault — D-058 / SV-10 / GV-01–10
Baseline: b26cce55eafc4dd06a930e2bb1b1f194575cafc4, run 47708670025 passed all 22 routine jobs.

Constitutional audit: P01–05, RC06–08/20/23 and artist autonomy retained. Existing verified delivery, CAS, private receipt, waiver and review-intent tests remain. No provider, live credentials, actual financial action or hosted change. A verified guest view stays read-only for sensitive actions. Price proposals require explicit acceptance. Recovery/restart, refund eligibility, durable reconciliation and settlement remain gated.

GV-02–05: integrated approval failure, retry, private receipt and actor isolation; instant expiry/restart. Preview now calls the same reservation engine for fixed failure and success fixtures and guarded retries, with current-input read-only restart checks. Block known unresolved collection before simulation. Artist view displays credited deposit, balance and overpayment; management financial review remains engine-only and case-scoped, not a broad UI permission. Existing browser journey extended with failure/retry before successful confirmation and expired restart advisory. No card fields or network writes.

GV-06/07: retain RETURNING_ENGINE and RETURNING_BROWSER baselines; new GOLDEN_ENGINE three independent samples (checkout, failure, retry, deposit, receipt, restart advisory); GOLDEN_BROWSER failure/retry/deposit/restart advisory per viewport/browser. Timings include fixture and browser harness overhead as applicable. Atomic checkout performs multiple authoritative availability calculations; no optimization claimed or invariants weakened without measured evidence. Review exact-head results before proposing performance changes.

GV-08/09: scoped synthetic payment controls, readable state and receipt, existing live region and focus checks, responsive browser evidence. See [manual QA](../planning/protected-preview-qa.md). Management refund/reconciliation UI, real auth, payment provider, and actual guest sensitive actions remain gated. Protected preview remains unmodified; separate authorization and verification required.

GV-10: see [Messenger Vines](../planning/messenger-vines.md). Three added deterministic tests plus expanded routine browser assertions; all prior tests retained. Exact-head routine CI pending; no Root Audit. Qualification and timing claims require CI evidence.
