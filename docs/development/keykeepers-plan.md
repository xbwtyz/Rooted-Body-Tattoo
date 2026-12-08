# The Keykeeper's Plan — KP-01–10 / D-099
Owner green approved read-only inventory and disposable preflight engineering. Exact baseline 3642f56d23e317b6dd61145cf6dd73ee3c2de994; Seed Checks 47919941323 and Living Bridge 47919941313 passed. DEV healthy Ohio, eleven migrations, 55 RLS tables, zero users/sessions, one restricted login and one membership. Vercel project SSO enabled for all previews; latest deployment remains frozen V-10 dpl_HH7H6uGkfK2WYoyXxbDPepQCb48E. Environment metadata list (decrypt=false) returned no visible entries; hidden production variables not inspected. No secret values accessed. No exact shared pooler hostname in available Supabase project metadata.
## Owner setup guide — preparation only, not authorization
1. Open https://supabase.com/dashboard/project/dotiwyybrvdvwdkmwylu and choose Connect > Session pooler. Record hostname only, port 5432, project ref. Never paste the full URL, password or connection string into chat. Exact dashboard hostname must be separately verified before use; do not infer shard from Ohio region.
2. Once separately authorized, set a unique high-entropy password for root_identity_runtime_login only, using a trusted local PostgreSQL client with interactive password entry (psql backslash password command). Do not reset the project postgres password, paste secrets into SQL editor history, Git or chat. Operator uses separately authenticated admin connection; no credential changes in this batch.
3. Obtain the appropriate trusted CA chain for the actual session-pooler hostname from official provider guidance; verify validity, exact hostname and TLS. Do not assume direct endpoint CA works for pooler. Download only public CA certificates, never a private key.
4. Once a new protected deployment and its immutable origin are approved, configure preview-only branch-scoped server environment in https://vercel.com/xbwtyzs-projects/rooted-body-tattoo/settings/environment-variables (confirm project identity). Never production or NEXT_PUBLIC. No actual changes yet.
## Configuration inventory
| Name | Proposed value or source |
|---|---|
| ROOTED_AUTH_MODE | dev-approved |
| ROOTED_PREFLIGHT_MODE | approved-dev-probe only during separately authorized operator probe |
| ROOTED_AUTH_ACTIVATION | absent until separately approved activation |
| ROOTED_PROJECT_REF / ROOTED_AUTH_URL | designated DEV ref / its HTTPS auth origin |
| ROOTED_SITE_ORIGIN / ROOTED_AUTH_APPROVED_ORIGIN | identical exact new protected preview HTTPS origin |
| ROOTED_DB_MODE | session-pooler |
| ROOTED_DB_HOST / ROOTED_DB_APPROVED_POOLER_HOST | identical dashboard-confirmed session host |
| ROOTED_DB_PORT / ROOTED_DB_NAME | 5432 / postgres |
| ROOTED_DB_USER | root_identity_runtime_login.dotiwyybrvdvwdkmwylu |
| ROOTED_DB_PASSWORD | owner-controlled restricted-role password, sensitive |
| ROOTED_DB_CA | verified pooler CA PEM bundle, preserve exact bytes |
| ROOTED_AUTH_PUBLISHABLE | DEV publishable key, not service role or secret key |
| ROOTED_VAULT_ACTIVE_KEY / ROOTED_VAULT_KEYS | owner-chosen key ID and JSON map of distinct 32-byte base64url keys, sensitive |
| ROOTED_LOGIN_GUARD_KEY | independent 32-byte base64url key, sensitive |
| ROOTED_VAULT_RETENTION_MS | proposed 3600000, not yet ratified |
Generate independent keys locally using a cryptographically secure password manager or local Node crypto.randomBytes(32).toString("base64url"); do not paste them here or log them. Keep active vault key in keyring, rotate with overlap; guard rotation can reset effective per-email quotas, plan separately. No secret-bearing CI on draft PR. Keep deployment protection enabled; no bypass secret in URLs.
## Disposable preflight
Server-only explicit function, no HTTP route, no automatic connection. Requires preview, explicit probe mode, absent activation and session-pooler config, actual valid CA bundle, independent canonical vault/HMAC keys and positive retention. Existing runtime configuration and limits unchanged. On injected driver, use existing affinity adapter, read-only transaction, bound constant, rollback and close; only fixed success/stage output. No data writes, provider calls, account creation or raw diagnostics. Actual local TLS witness tests eleven invalid configurations before connection, wrong CA, sanitized exception and real read-only probe. No actual Supavisor handshake or password login proven. All prior witnesses preserved.
## Next gated steps
Obtain hostname only from dashboard (owner action needed). Separately approve exact protected inactive preview deployment and configuration scope; owner handles secret entry directly, no secrets in chat. Separately approve operator-only hosted connection probe using reviewed code and credentials, never expose probe endpoint. Verify role/reset/affinity and provider CA, then separately approve real test account, callback and activation. If provider connectivity fails stop, no paid upgrades or privilege relaxation. No hosted writes, credentials, messages, accounts, charges, deployment, Root Audit, merge or production in D-099. Eleven applied bodies immutable. CI pending; do not poll.

## D-100 hostname resolution
Owner confirmed the exact DEV dashboard session hostname: aws-0-us-east-2.pooler.supabase.com. It is now pinned in code; see [The Pinned Passage](pinned-passage.md). Actual connection, CA chain and credentials remain unverified and separately gated.
