# Migrations — isolated CI only
D-036 authorizes RN-01–RN-03 schema files and execution exclusively in disposable GitHub CI PostgreSQL. Ordered versioned SQL files are explicitly enumerated in Seed Checks; no Supabase CLI push, hosted target, secrets or real records. Do not run these files against any hosted database without separate owner approval, reviewed provider compatibility, target guards and complete security/transaction qualification. Private root_private schema, no public grants, default deny RLS. Each file is a transaction; on failure discard the container, correct the candidate and replay from empty. No destructive rollback script or hosted migration history is authorized. See ../../docs/development/root-network-foundation.md.

D-037 adds migration 4 (transactions) after the original foundation witness; disposable CI only. No hosted execution or new runtime grants.

D-038 adds migration 5 in a separate disposable CI database after earlier witnesses. Hosted execution remains prohibited.

D-040 adds migration 6 for private current-state checkpoints, executed only in separate disposable CI databases; hosted execution prohibited.

D-080 amends the never-hosted migration 6 candidate before first application: explicit private schema/table/sequence/routine revocation for existing Supabase API roles and fail-closed effective privilege/RLS checks. First five migration files remain unchanged. Routine Evergreen witness creates provider-shaped NOLOGIN roles only in disposable CI and proves removal of deliberately injected direct grants, including the bypass-RLS role. No application API roles receive private privileges, no auth mapping, no runtime writer or hosted execution. Review exact six-file ordered proposal in ../../docs/development/establishing-roots.md; all hosted execution separately gated.

D-081: first five files applied to authorized hosted DEV and immutable. Sixth failed and rolled back; amend only unapplied sixth before first success. See ../../docs/development/unbroken-roots.md. Exact provider-shaped disposable tests mandatory. Zero API access to schema/relations/application routines; only non-callable residual provider-managed btree_gist object ACLs permitted under strict metadata checks.

All six migrations have now been applied to authorized hosted DEV; never modify or reapply them. D-082 exact candidate SQL bodies live in ../proposals, not the migration sequence; disposable qualification only. Separate authorization and formal migration version required before hosted schema or helper changes.

D-083 applied seventh migration recorded by Supabase as 20261207054408 awakened_identity, exact body ../proposals/awakened-identity.sql. D-087 applied eighth migration recorded as 20261207174029 guardian_takes_root, exact body ../proposals/guardian-takes-root.sql blob 1aff85080ca6327464e285c925d75d3b9fb61f9c. Preserve all eight applied bodies immutably; do not reapply. The older guardian-roots.sql proposal is superseded, never hosted. Existing disposable CI layout remains unchanged. See ../../docs/development/guardian-takes-root.md for evidence.

D-090 applied ninth migration 20261207183238 secret_garden, exact body ../proposals/secret-garden.sql blob 9435ea4cbbc2750dc09e6d7f872cc0c68513a8a3. All nine applied bodies immutable. No reapplication. See ../../docs/development/secret-garden.md.
