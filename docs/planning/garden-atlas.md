# The Garden Atlas — GA-01–10 / V-01 / D-068
Review-only blueprint. Qualified engines, current routes, original logo and color tokens are unchanged. New /preview/atlas is a synthetic wireframe, not production auth, access or actual booking. Studio Review required before V-02.

## GA-01 Existing interface audit
Public: /, /artists, /artists/[slug], /gallery, /booking, /information and information detail routes already provide published content shells, logo, educational placeholders and booking guard. Existing art assets limited to approved logo/portrait and abstract placeholders. Design foundation /design-preview has palette and contrast evidence. Artist /preview/artist and /preview/artist/grove combine many profile/calendar/booking/notification tasks on one page; customer journey is embedded in Grove. Management /preview/management provides authoritative fictional aggregate reports and account lifecycle. Main problems: long scrolling mixed-role prototypes, weak task hierarchy and no dedicated customer journey. Keep all routes and test fixtures for regression; future routing changes separately reviewed.

## GA-02 Proposed route and navigation hierarchy (not implemented URLs)
Public: Home / Artists / Artist profile / Gallery / Information / Booking entry.
Customer: service selection > instant candidate + intake OR consultation request > artist quote > exact offer acceptance > deposit > appointment. Optional account/verified guest recovery and scoped appointment history.
Artist: Overview / Calendar / Requests / Profile & portfolio / Finances / Settings. Resident and visiting roles same capabilities.
Management: Overview / Artist accounts / Authorized cases / Financial overview / Analytics / Studio settings. No schedule overrides, customer directory, inventory or staff notes.
Global public nav remains unchanged; internal review link is in preview footer only. No real private route, auth bypass or new public feature.

## GA-03–08 Wireframe inventory
Public six views, customer seven, artist six, management six (25 total). Each has task hierarchy, content panels, navigation, valid local transition and explicit policy boundary. Branching instant/approval path, no request-to-deposit shortcut; exact quote required; hold/retry/expiry states, no fake success. Guest recovery is illustrative only. All financial and operational fields must later derive from qualified projections. No invented real data. Original logo displayed by existing layout; neutral abstract art placeholders only; final typography/palette and approved photography deferred to V-02/V-03.

## GA-09 Layout
Responsive review frame: desktop professional sidebar and public horizontal nav; compact/mobile wraps navigation, stacks content and has 44px minimum controls. Compact selector constrains width to 390px for desktop inspection; real narrow/mobile browser witnesses remain required. Native labeled selectors, button navigation, aria-current, focusable view heading and status announcements. No full WCAG claim.

## GA-10 Review
Interactive /preview/atlas supports four roles, direct section navigation, branching local workflow steps, back history (reset on role change) and compact view. It is a navigation prototype, not an engine-connected functional booking UI. Proposed IA and visual decisions need owner review. Review the 25 views, both booking paths, guest boundary, artist/management split and narrow layout. Browser witnesses add four screenshots per desktop/mobile engine, exercise role transitions and keep existing network/no-write/overflow checks. Three added design contract tests, HTTP smoke adds route. Candidate CI pending. Existing protected preview stays pinned; separate approval for preview update. No actual integrations, hosted changes, costs, deployment, merge or production.
