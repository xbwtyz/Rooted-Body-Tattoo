# The Offering Grove — OG-01–OG-10 (D-024)

Owner explicitly approved pure provider-independent offering contracts, booking link resolution, Calendar Roots adapter and deterministic tests. Baseline bd7f4d9c8daaccc7c4664b856cd854163bfe3431 qualified via 47613045372, five jobs, 104/104 Node. No real services, pricing, booking routes, UI changes, payment execution, provider integrations, deployment or production changes.

| Phase | Implementation |
|---|---|
| OG-01 | Validated artist-owned catalog records and offering definitions, revisions, ownership, publication and enablement. |
| OG-02 | Defined duration and fixed USD minor-unit price, exact duration validation. |
| OG-03 | Customer-selected duration, using the existing Calendar Roots artist min/max/increment rule as sole source. |
| OG-04 | Fixed total or exact hourly estimate; fractional cent explicitly pending, overflow rejected. No deposit calculation, rounding or final price policy. |
| OG-05 | Artist default mode inherited unless offering explicitly overrides; instant/approval/both supported for either model. |
| OG-06 | Explicit public projection excludes hidden prices, account/deposit/internal IDs, calendar settings and revisions; internal prepared price is not public data or accepted quote. |
| OG-07 | Canonical local /book/{artist-slug} path and pure lookup, no real Next.js route activated. |
| OG-08 | /book/{artist-slug}/{offering-slug} lookup resolves only that artist's offering. |
| OG-09 | Explicit former artist aliases resolve to same active published artist; current/alias collisions rejected. Published disabled offerings get generic unavailable result; drafts/unknown/inactive fail closed. |
| OG-10 | Calendar availability adapter, public session-only slot projection, stale selection and candidate revalidation; new regression tests. |

Engineering choices and open decisions:
- Slugs: proposed canonical lowercase ASCII hyphenated segments (max 80), local path only; no URL parsing or external redirect. Current and former artist slug entries unique across all supplied artists, including inactive; offer slugs unique within artist, stable IDs unique globally. Catalog validation is not a transactional uniqueness constraint. Historical slug retention/reuse/retirement, offering rename aliases, redirect HTTP semantics and rename authorization persistence remain open; no automatic alias creation or reclaim. Actual route shape remains proposed. S04 former artist redirects and S05 disabled offering fallback preserved. Hidden offerings return not-found, not a title or private record. Public links grant no private access.
- Custom duration configuration lives in CalendarConfig; multiple custom offerings use the same artist duration rule in this batch. Per-offer custom duration/buffer overrides, if desired, require further design before live implementation. Fixed offering duration independent of custom rule. Calendar time limits and DST semantics unchanged.
- Booking mode override replaces default rather than restricting it; matches S01 artist default with explicit offering choice. No actual offering settings inferred for Sara. Public price visibility is artist-level, actual price must be disclosed/accepted separately before charge. Zero prices representable; no payment hold execution here.
- Exact integer price arithmetic uses BigInt internally, returns JSON-safe number minor units or explicit pending fraction with decimal numerator string. No fractional-cent rounding choice: availability can be browsed, final selection revalidation returns PRICE_ROUNDING_PENDING until approved policy is available. Price acceptance/versioning, estimate/final balance changes, deposit rounding/waiver and taxes if applicable are deferred. No payment or refund authorization.
- Future server must obtain authoritative catalog, schedule, occupancy and authenticated principal; public projection only may be delivered to clients. Revalidation compares current offering/artist/calendar revisions and selected price/mode/duration plus calendar candidate. It is advisory, not atomic or a guarantee of availability. Persisted revisions, complete snapshots, access controls, rate limits and transaction locks remain required. Own-artist intent only for edits; management does not gain override. No actual account or write operation.
- Browser link navigation and mobile/desktop offering UI witnesses deferred because public booking routes are not activated. Existing full browser regression preserved. No dependencies changed.

Qualification target: 26 new deterministic Node tests, 130 total; retained 78 page witnesses. Exact-head qualification pending.
