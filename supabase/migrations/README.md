# Migrations — isolated CI only
D-036 authorizes RN-01–RN-03 schema files and execution exclusively in disposable GitHub CI PostgreSQL. Ordered versioned SQL files are explicitly enumerated in Seed Checks; no Supabase CLI push, hosted target, secrets or real records. Do not run these files against any hosted database without separate owner approval, reviewed provider compatibility, target guards and complete security/transaction qualification. Private root_private schema, no public grants, default deny RLS. Each file is a transaction; on failure discard the container, correct the candidate and replay from empty. No destructive rollback script or hosted migration history is authorized. See ../../docs/development/root-network-foundation.md.

D-037 adds migration 4 (transactions) after the original foundation witness; disposable CI only. No hosted execution or new runtime grants.

D-038 adds migration 5 in a separate disposable CI database after earlier witnesses. Hosted execution remains prohibited.

D-040 adds migration 6 for private current-state checkpoints, executed only in separate disposable CI databases; hosted execution prohibited.
