# Development and communication policy

Status: proposed foundation policy; owner approval pending.

## Work cycle

1. Read AGENTS.md, checkpoint, current branch and open PRs; independently verify exact head and scope.
2. Describe outcome, options, tradeoffs, complexity, risk and acceptance criteria for new work. Ask for bounded owner approval before new implementation.
3. Batch related changes where safe; do not create unnecessary CI runs. Use a focused branch, small coherent commits and a reviewable draft PR.
4. Establish a baseline before modifying behavior; add meaningful regression coverage, use deterministic synthetic fixtures, and preserve existing guarantees.
5. Run the smallest sufficient qualification tier. GitHub Actions is authoritative; local reasoning is not evidence of a passing run. Link exact-head CI; do not wait/poll for results by default.
6. Report before/after, verified evidence, unresolved risks and next step. Do not claim qualification while checks are pending, absent, skipped or on a different SHA.
7. Separate approval for merge, release and live deployment. Verify environment boundaries and rollback plan before production work.
8. Maintain the current checkpoint with scope, branch, PR, last verified evidence, blockers and next proposed action. One active writer per branch.

## Qualification ladder

| Tier | Purpose | Trigger |
|---|---|---|
| Seed Checks | Fast deterministic repository/build/unit checks as applicable | Routine PR |
| Garden Guard | Dependency, secret, authentication, access-control and integration security checks | Routine once implemented |
| Canopy Witness | Mobile and desktop browser workflows, accessibility and critical end-to-end paths | Risk-based, mandatory before release |
| Root Audit | Deeper adversarial, concurrency, fault recovery, payment replay and load tests | Explicit owner authorization |
| Studio Review | Owner review of evidence, policies, UX and release readiness | Explicit gate |

Seed Checks now includes application build, types, design and HTTP checks. The Emerging Garden adds initial Garden Guard (tracked-file heuristic, dependency audits and baseline headers tested by HTTP smoke) and Canopy Witness Chromium/Firefox viewport coverage plus same-run aggregate. Root Audit and full authorization/integration/security coverage remain future work; exact-head success must be verified. Start small and expand with real risk, not Mappo's runner count. Never silently change thresholds or test scope to pass.

## Reports

Use adaptive formatting: status, outcome, before/after, check counts and timing when observed, exact-head links and next decision. No fabricated metrics or green status. Prefer diagrams/charts for meaningful performance or funnel evidence. Keep botanical names internal and ordinary customer-facing wording clear.

Green = verified pass for scoped gate; red = confirmed failure; pending = unresolved. If the owner says green/red/fire, inspect the exact run before promotion or diagnosis.

For PR qualification the tested checkout is GitHub's synthetic merge candidate; explicitly verify its first and second parents match the event base and head. For main push verify the checkout SHA. Never claim the PR has actually merged. Require screenshot inventory in browser witnesses. See docs/development/first-sprout.md.

### D-041 qualification reform
See [Nursery Reform](../development/nursery-reform.md). Routine Seed Checks includes complete sharded Node suite and conditional Nursery correctness witnesses; manual Storm Trial and Evergreen Tournament are distinct exact-head gates. Routine green does not imply manual qualification. Root Audit still needs explicit permission. Never accept a missing required witness as a pass.
