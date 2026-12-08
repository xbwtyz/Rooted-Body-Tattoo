-- Read-only capability checks. Run only on the disposable Nursery Witness database.
-- No application DDL, migrations, hosted credentials or fixtures.
BEGIN READ ONLY;
DO $nursery$
BEGIN
  IF current_setting('transaction_read_only') <> 'on' THEN
    RAISE EXCEPTION 'Nursery must run read-only';
  END IF;
  IF current_setting('server_version_num')::integer / 10000 <> 17 THEN
    RAISE EXCEPTION 'Unexpected PostgreSQL major version';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'btree_gist') THEN
    RAISE EXCEPTION 'btree_gist is unavailable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pgcrypto') THEN
    RAISE EXCEPTION 'pgcrypto is unavailable';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_tables WHERE schemaname = 'public') THEN
    RAISE EXCEPTION 'Disposable database is not empty';
  END IF;
  IF tstzrange('2026-01-01 10:00:00+00','2026-01-01 11:00:00+00','[)') &&
     tstzrange('2026-01-01 11:00:00+00','2026-01-01 12:00:00+00','[)') THEN
    RAISE EXCEPTION 'Half-open adjacency must not overlap';
  END IF;
  IF NOT (tstzrange('2026-01-01 10:00:00+00','2026-01-01 11:00:00+00','[)') &&
          tstzrange('2026-01-01 10:30:00+00','2026-01-01 12:00:00+00','[)')) THEN
    RAISE EXCEPTION 'Overlapping intervals must intersect';
  END IF;
  IF ('2026-01-15 12:00:00'::timestamp AT TIME ZONE 'America/Los_Angeles') <>
     '2026-01-15 20:00:00+00'::timestamptz OR
     ('2026-07-15 12:00:00'::timestamp AT TIME ZONE 'America/Los_Angeles') <>
     '2026-07-15 19:00:00+00'::timestamptz THEN
    RAISE EXCEPTION 'Pacific winter/summer timezone conversion mismatch';
  END IF;
END
$nursery$;
SELECT 'NURSERY_CAPABILITIES_OK' AS result, current_setting('server_version') AS version;
ROLLBACK;
