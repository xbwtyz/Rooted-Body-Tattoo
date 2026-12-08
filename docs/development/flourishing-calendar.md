# The Flourishing Calendar — LC-10/FC-01–FC-10 (D-050)
Baseline 0793c6bbb57802c4aa1e60372b853efc523f963a, Seed Checks 47697536556 all 22 passed, 371 Node tests. Owner approved final bounded synthetic qualification, not a Root Audit.
## FC-01 — constitutional review (scoped)
| Requirement | Synthetic evidence | Remaining boundary |
|---|---|---|
| D05/D10/D12/D13/F10/RC12 profile, portfolio and self-publication | Grove versioned own editing, public projections, pricing visibility | Actual login, uploads/media rights and public integration |
| D23–27/F13/RC29 artist schedule and parity | Time Garden current schedule, busy/exception flags, historical occupied intervals | Live calendar import/export and durable transaction authority |
| D19/D26/F01–04 consultation/booking | Verified artist review, customer exact acceptance, current schedule/capacity checks | Actual customer reservation handoff and payment ordering |
| RC11/F11 shared capacity | Management capacity, own service needs, immutable accepted uses | Durable capacity allocation and transaction integration |
| RC08/RC16 privacy; P05 pricing | Own minimal projections, explicit price changes | Actual contact/reference storage and full private statements |
| RC10/F09 offboarding | Directory deactivation, outstanding resolution flags, guarded CAS | Persistent authority and real session revocation |
| RC22 personal links | Current/former artist aliases validated | Offering slug rename/retirement design and live routes |
| RC07/RC24 | Narrow synthetic management view, no real data | Durable management audit, authorization and provider integration |
No claim of full constitutional, legal, accessibility or production qualification. Other RC policies remain in their respective operations and gates.
## FC-02–07 and FC-09
Added cross-workspace ownership, profile/schedule propagation, accepted interval preservation, quote expiry (accepted and unaccepted), capacity seed integrity, allocation preservation, customer/management projection limits, offboarding and reentrant CAS evidence.
Corrected logical expiry in Tending workspace views: expired offers no longer actionable, history preserved, offboarding excludes expired offers; no expiry or checkout policy changed. Corrected resource seed aggregate capacity validation using the same existing capacity sweep; no accepted use altered. Added trusted synchronous optional directory precommit guard so reentrant Tending mutation cannot lead to stale offboarding commit; directory CAS rechecked after guard. No live multi-process claim.
UI correction: refresh consultation projection immediately after schedule commit, display conflict count, label availability preview calendar-only (shared resources checked in quote/acceptance); polite status announcements without altering old status role; require explicit cancel/confirm for simulated deactivation. Existing browser assertions preserved; additionally inspect labels, section targets, live-region attributes, keyboard focus, deactivation isolation and responsive bounds at all three viewports in both engines. This is targeted automated accessibility evidence, not WCAG conformance.
## FC-08 timing
Node routine tests emit FLOURISHING_ENGINE: five samples per profile/schedule/workspace/availability/denied read (one warmup), three fresh-fixture quote operations, min/median/max, no new performance threshold. Existing browser journey emits FLOURISHING_BROWSER per browser/viewport: navigation, session selection, schedule review/commit, availability, quote and acceptance wall times including Playwright action/assertion overhead. Results pending GitHub CI. No network/provider performance claim.
## FC-10
11 new deterministic tests assigned existing Scout shard 4, all 371 prior preserved. Browser and HTTP witness structure unchanged, expanded assertions within existing jobs, no limit changes. Roadmap ../planning/visitor-path.md is proposal only. No actual credential, email, payment, data, hosted change, charges, Root Audit, deployment, merge or production. Candidate routine CI pending; no polling. Retrieve timing lines on owner signal.
