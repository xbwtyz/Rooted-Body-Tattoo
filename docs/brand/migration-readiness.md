# Wayfinding Vines — migration readiness

Based on the existing Herbarium inventory, not a fresh exhaustive crawl. The exact source paths, provisional destinations and blockers are recorded in apps/web/src/content/migration-plan.ts. No redirect is active. Existing Wix website stays authoritative until separately approved cutover.

| Readiness item | State |
|---|---|
| Original logo and owner/lead artist portrait | Received, checksummed and approved for website |
| Artist biography and tattoo photographs | Awaiting approved content |
| Contact/address/accommodations and guidance | Awaiting verification/approval |
| Booking and intake migration | Blocked: real transactions and private data architecture not implemented |
| Old event/blog pages, canonical host and full redirects | Inventory incomplete |
| DNS, domain, canonical URLs, sitemap/indexing | Deferred to launch approval |
| Migration rollback | Plan before launch, preserve current Wix and DNS until explicit cutover |

Do not redirect the sensitive intake route to a public page. Do not redirect booking traffic to placeholders. Preserve noindex header and metadata on every preview. At future cutover verify destination equivalence, full URL inventory, link integrity, privacy review, backups, domain and SSL, and rollback; obtain explicit approval before enabling redirects. No customer records imported.
