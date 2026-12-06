# Security, privacy and operational boundaries

- Public repository: no private studio/customer/artist information, photographs without approved rights, API keys, consent records, real appointment exports, or financial terms not cleared for publication. Synthetic fixtures only.
- Separate development, staging and production credentials/databases. Never connect or mutate production without explicit authorization. No secret values in browser bundles, logs or screenshots; only explicitly public configuration may reach the browser.
- Require server-side authorization and database row-level controls; deny by default. Document staff roles and access matrix before implementing them. Use private storage and time-limited access for approved uploads; define retention and deletion.
- Validate input, rate-limit public forms and protect against abuse, CSRF where relevant and unsafe redirects. Do not store card details; use hosted payment collection with server-verified, signed, idempotent webhook events.
- Appointment changes must use transactional conflict prevention, explicit state transitions, audit trails and timezone-aware timestamps. Test simultaneous requests and stale availability.
- Limit transactional email contents; use approved templates and test recipients only until live sending is separately approved.
- Obtain owner and appropriate professional review of privacy notices, eligibility, consent, retention, deposits, cancellation and refund terms before collecting data. No claim of legal or regulatory compliance based on scaffold.
- Incident response: restrict affected access, preserve sanitized evidence, notify owner, fix and test root cause. No silent data repair, destructive migrations or production rollbacks without authorization.

## Initial implementation boundary

Garden Guard is a partial security foundation: tracked-file secret heuristics, locked dependency audits, baseline response headers and same-run qualification. It does not inspect Git history, binary assets, all credential types, authentication, RLS, actual integrations or production settings. Full script CSP, transport policy and protected deployment are separately reviewed. Never claim production security from these checks alone.

## Provider-independent authorization contracts

The Underground Network adds an intent-only decision function, explicit public projections and synthetic regression tests. Never accept its principal or resource records from untrusted clients; future server adapters must derive them from authenticated sessions, verified guest grants and authoritative storage. `policy-pending` is not permission. No real authentication, token generation, RLS, SQL, payment or booking mutations are implemented. Deny unspecified actions and preserve artist schedule autonomy. See docs/development/underground-network.md.
