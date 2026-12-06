# The First Sprout — integrated foundation audit

D-015 owner-authorized bounded audit, corrections, regression expansion, manual QA and proposed next cultivation. Baseline a308e2ce22b902531830f21927b6fa3b0669dc42, run 47597596907: 47/47 Node, 48 route/viewport witnesses, five successful jobs, 99s. Source review of constitution, follow-up, authority, route shells, demo model/controls, contracts, workflow, browser harness and credential guard. No production claims.

| Finding | Correction / witness |
|---|---|
| Published portfolio UI claimed visibility even when artist profile was hidden; public projection correctly denies it | Use existing publicPortfolio projection in UI, preserve item publication intent, test hide/restore |
| Permission status coerced arbitrary objects via String(), potentially throwing instead of denying | Strict primitive status checks; malformed inputs regression |
| Demo profile name and availability commands could throw/coerce malformed runtime input | Reject invalid commands without state mutation; tests |
| Account invitation while filtered to active hides newly invited account; removed/disabled action controls lose keyboard focus | Reveal all accounts after invite; focus existing status on invite, cancel and deactivation; keyboard witness |
| Reload witness reset state before checking it | Check changed state resets on actual reload before any reset button; separately witness reset, management reload and empty browser storage |
| Browser witness checked external requests but not same-origin mutation requests or required screenshot inventory | Assert read-only network methods and eight expected screenshots per engine |
| PR checks used GitHub synthetic merge checkout without explicitly verifying its parents | Fetch depth 2 and verify exact head/base parents in every source-bearing job; preserve merge-candidate check, no actual merge |
| Documentation described earlier milestones as pending or six routes | Current checkpoint and README reconcile scope, link QA and next plan |

Four additional Node regressions (51 planned total); all existing tests retained. Existing browser profiles/route witnesses preserved (48); stronger interaction/focus/isolation witnesses. No package changes, new production features or provider calls. Garden Guard remains a heuristic scan and dependency audit, not full security assurance. No visual inspection of screenshots or manual device/screen-reader QA claimed. No local run claimed. Current CI must independently verify.

## Constitutional compliance

Artist autonomy and guest parity: self-scoped intent, no management schedule controls. Artist-controlled visibility, dual booking modes and deposit preference shown only as samples. No website builder, style filters, private staff notes, inventory, forced accounts or restricted guest-only role. Financial and booking operations absent; pending permissions cannot execute. Logo/content still unapproved; botanical color direction retained. No live customer data, secrets, payment, auth, DB, uploads or external services.

## Remaining boundaries

The demo is intentionally publicly reachable and noindex is not authentication. No actual database persistence, role enforcement, transactional scheduling, booking state machine, payment verification, emails, consent, calendar sync, legal compliance, accessibility certification, production deployment or branch protection verification. R01–R11 remain open as applicable. Do not conflate foundation readiness with launch readiness. The next cultivation proposal requires separate scope approval. No external provisioning, merge or deployment.
