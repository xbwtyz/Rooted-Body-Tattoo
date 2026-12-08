-- D-040: revision-bound private current-state cache. Audit journal remains immutable.
BEGIN;
SET LOCAL search_path=pg_catalog,root_private;
CREATE TABLE root_private.checkpoint_header (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), revision safe_revision NOT NULL,
 metadata jsonb NOT NULL CHECK(jsonb_typeof(metadata)='object'),
 digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$')
);
CREATE TABLE root_private.checkpoint_reservations (
 case_id domain_id PRIMARY KEY REFERENCES reservations(case_id), ordinal bigint NOT NULL CHECK(ordinal>0),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND payload->>'id'=case_id::text)
);
CREATE TABLE root_private.checkpoint_receipts (
 event_id domain_id PRIMARY KEY REFERENCES payment_receipts(event_id), ordinal bigint NOT NULL CHECK(ordinal>0),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND payload->'event'->>'id'=event_id::text)
);
ALTER TABLE root_private.checkpoint_header ENABLE ROW LEVEL SECURITY;
ALTER TABLE root_private.checkpoint_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE root_private.checkpoint_receipts ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION root_private.checkpoint_digest(p_seed jsonb,p_snapshot jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $fn$
 SELECT encode(sha256(convert_to(jsonb_build_array(p_seed,p_snapshot)::text,'UTF8')),'hex')
$fn$;
-- One statement snapshot of header, seed, and ordered rows. No journal scan on fast path.
-- Digest detects accidental corruption, not malicious privileged modification.
CREATE FUNCTION root_private.load_verified_checkpoint() RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,root_private AS $fn$
DECLARE h root_private.checkpoint_header%ROWTYPE; s root_private.repository_state%ROWTYPE;
 bookings jsonb; receipts jsonb; full_state jsonb;
BEGIN
 SELECT * INTO s FROM root_private.repository_state WHERE singleton;
 SELECT * INTO h FROM root_private.checkpoint_header WHERE singleton;
 IF h.revision IS NULL OR h.revision IS DISTINCT FROM s.revision
 OR h.metadata->>'revision' IS DISTINCT FROM s.revision::text
 OR (h.metadata->>'now')::timestamptz IS DISTINCT FROM s.clock
 OR h.metadata->'access' IS DISTINCT FROM s.seed->'access'
 THEN RETURN NULL; END IF;
 SELECT coalesce(jsonb_agg(payload ORDER BY ordinal,case_id),'[]'::jsonb) INTO bookings FROM root_private.checkpoint_reservations;
 SELECT coalesce(jsonb_agg(payload ORDER BY ordinal,event_id),'[]'::jsonb) INTO receipts FROM root_private.checkpoint_receipts;
 full_state:=jsonb_set(jsonb_set(h.metadata,'{ledger,reservations}',bookings),'{ledger,receipts}',receipts);
 IF root_private.checkpoint_digest(s.seed,full_state) IS DISTINCT FROM h.digest THEN RETURN NULL; END IF;
 -- Cross-check durable normalized ownership, accepted amounts, buffered ranges and status.
 IF (SELECT count(*) FROM root_private.reservations)<>jsonb_array_length(bookings)
 OR (SELECT count(*) FROM root_private.payment_receipts)<>jsonb_array_length(receipts)
 OR EXISTS(SELECT 1 FROM root_private.checkpoint_reservations c JOIN root_private.reservations r USING(case_id)
 WHERE c.payload->>'artistId' IS DISTINCT FROM r.artist_id::text
 OR c.payload->>'customerId' IS DISTINCT FROM r.customer_id::text
 OR c.payload->>'mode' IS DISTINCT FROM r.mode OR c.payload->>'status' IS DISTINCT FROM r.status
 OR (c.payload->'candidate'->'session'->>'start')::timestamptz IS DISTINCT FROM lower(r.session)
 OR (c.payload->'candidate'->'session'->>'end')::timestamptz IS DISTINCT FROM upper(r.session)
 OR (c.payload->'candidate'->'occupied'->>'start')::timestamptz IS DISTINCT FROM lower(r.occupied)
 OR (c.payload->'candidate'->'occupied'->>'end')::timestamptz IS DISTINCT FROM upper(r.occupied)
 OR (c.payload->'depositDue'->>'minor')::bigint IS DISTINCT FROM r.deposit_due::bigint
 OR (c.payload->'creditedDeposit'->>'minor')::bigint IS DISTINCT FROM r.credited_deposit::bigint
 OR (c.payload->'finalPrice'->>'minor')::bigint IS DISTINCT FROM r.final_price::bigint)
 OR EXISTS(SELECT 1 FROM root_private.checkpoint_receipts c JOIN root_private.payment_receipts r USING(event_id)
 WHERE c.payload->>'disposition' IS DISTINCT FROM r.disposition
 OR c.payload->'event'->>'bookingId' IS DISTINCT FROM r.case_id::text
 OR c.payload->'event'->>'intentId' IS DISTINCT FROM r.intent_id::text
 OR (c.payload->'event'->>'attempt')::bigint IS DISTINCT FROM r.attempt::bigint
 OR (c.payload->'event'->'amount'->>'minor')::bigint IS DISTINCT FROM r.amount::bigint
 OR c.payload->'event'->>'chargeId' IS DISTINCT FROM r.charge_id::text
 OR c.payload->'event'->>'outcome' IS DISTINCT FROM r.outcome
 OR (c.payload->'event'->>'occurredAt')::timestamptz IS DISTINCT FROM r.occurred_at
 OR (c.payload->>'receivedAt')::timestamptz IS DISTINCT FROM r.received_at)
 THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('seed',s.seed,'revision',s.revision,'snapshot',full_state);
EXCEPTION WHEN invalid_text_representation OR datetime_field_overflow OR invalid_datetime_format OR numeric_value_out_of_range OR data_exception THEN
 RETURN NULL;
END $fn$;

-- Trusted projection writer only. Existing finance transaction, revision CAS and
-- all constraints run first. Cache is written within the SAME SQL transaction.
CREATE FUNCTION root_private.commit_checkpoint_batch(p_expected bigint,p_at timestamptz,p_commands jsonb,p_add jsonb,p_expire jsonb,p_updates jsonb,p_receipts jsonb,p_snapshot jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,root_private AS $fn$
DECLARE seed_v jsonb; meta jsonb; recovered jsonb;
BEGIN
 IF jsonb_typeof(p_snapshot) IS DISTINCT FROM 'object'
 OR jsonb_typeof(p_snapshot->'ledger'->'reservations') IS DISTINCT FROM 'array'
 OR jsonb_typeof(p_snapshot->'ledger'->'receipts') IS DISTINCT FROM 'array'
 OR (p_snapshot->>'revision')::bigint IS DISTINCT FROM p_expected+1
 OR (p_snapshot->>'now')::timestamptz IS DISTINCT FROM p_at
 THEN RAISE EXCEPTION 'Invalid checkpoint projection' USING ERRCODE='23514'; END IF;
 IF NOT root_private.commit_financial_batch(p_expected,p_at,p_commands,p_add,p_expire,p_updates,p_receipts) THEN RETURN false; END IF;
 SELECT seed INTO STRICT seed_v FROM root_private.repository_state WHERE singleton;
 IF p_snapshot->'access' IS DISTINCT FROM seed_v->'access' THEN RAISE EXCEPTION 'Checkpoint authority mismatch' USING ERRCODE='23514'; END IF;
 -- Rebuild/repair invalid cache on successful commit. Ordinary writes change only
 -- rows with different payload or ordinal; unchanged rows are not rewritten.
 INSERT INTO root_private.checkpoint_reservations(case_id,ordinal,payload)
 SELECT value->>'id',ordinality,value FROM jsonb_array_elements(p_snapshot->'ledger'->'reservations') WITH ORDINALITY
 ON CONFLICT(case_id) DO UPDATE SET ordinal=excluded.ordinal,payload=excluded.payload
 WHERE checkpoint_reservations.ordinal IS DISTINCT FROM excluded.ordinal OR checkpoint_reservations.payload IS DISTINCT FROM excluded.payload;
 INSERT INTO root_private.checkpoint_receipts(event_id,ordinal,payload)
 SELECT value->'event'->>'id',ordinality,value FROM jsonb_array_elements(p_snapshot->'ledger'->'receipts') WITH ORDINALITY
 ON CONFLICT(event_id) DO UPDATE SET ordinal=excluded.ordinal,payload=excluded.payload
 WHERE checkpoint_receipts.ordinal IS DISTINCT FROM excluded.ordinal OR checkpoint_receipts.payload IS DISTINCT FROM excluded.payload;
 DELETE FROM root_private.checkpoint_reservations c WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_snapshot->'ledger'->'reservations') r WHERE r->>'id'=c.case_id::text);
 DELETE FROM root_private.checkpoint_receipts c WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_snapshot->'ledger'->'receipts') r WHERE r->'event'->>'id'=c.event_id::text);
 meta:=jsonb_set(jsonb_set(p_snapshot,'{ledger,reservations}','[]'::jsonb),'{ledger,receipts}','[]'::jsonb);
 INSERT INTO root_private.checkpoint_header VALUES(true,p_expected+1,meta,root_private.checkpoint_digest(seed_v,p_snapshot))
 ON CONFLICT(singleton) DO UPDATE SET revision=excluded.revision,metadata=excluded.metadata,digest=excluded.digest;
 -- Volatile enclosing function must see its own writes. The stable reader is
 -- invoked as a separate PL/pgSQL statement after all mutations.
 SELECT root_private.load_verified_checkpoint() INTO recovered;
 IF recovered IS NULL OR recovered->'snapshot' IS DISTINCT FROM p_snapshot THEN RAISE EXCEPTION 'Checkpoint verification failed' USING ERRCODE='23514'; END IF;
 RETURN true;
END $fn$;
-- D-080: before any first hosted application, explicitly close the private
-- schema to Supabase API roles, including the RLS-bypassing service role.
-- Optional names permit the same candidate on plain disposable PostgreSQL.
-- No public-schema/default-global changes, no provider identity or runtime grants.
REVOKE ALL ON SCHEMA root_private FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA root_private FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA root_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA root_private FROM PUBLIC;
DO $private_boundary$
DECLARE api_role record; reader_oid oid; nsp oid; relation record; routine record;
BEGIN
 SELECT oid INTO STRICT nsp FROM pg_namespace WHERE nspname='root_private';
 SELECT oid INTO STRICT reader_oid FROM pg_roles WHERE rolname='root_booking_reader' AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper;
 IF EXISTS(SELECT 1 FROM pg_class WHERE relnamespace=nsp AND relkind='r' AND NOT relrowsecurity) THEN
  RAISE EXCEPTION 'Private relation missing RLS' USING ERRCODE='23514';
 END IF;
 FOR api_role IN SELECT oid,rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
  IF pg_has_role(api_role.oid,reader_oid,'MEMBER') THEN
   RAISE EXCEPTION 'Unexpected API role membership in private reader' USING ERRCODE='23514';
  END IF;
  EXECUTE format('REVOKE ALL ON SCHEMA root_private FROM %I',api_role.rolname);
  EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA root_private FROM %I',api_role.rolname);
  EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA root_private FROM %I',api_role.rolname);
  EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA root_private FROM %I',api_role.rolname);
  -- Inherited grants or unexpected column ACLs are not silently accepted.
  IF has_schema_privilege(api_role.oid,nsp,'USAGE,CREATE') THEN
   RAISE EXCEPTION 'Unexpected API role private schema privileges' USING ERRCODE='23514';
  END IF;
  FOR relation IN SELECT oid,relkind FROM pg_class WHERE relnamespace=nsp AND relkind IN ('r','p','v','m','f','S') LOOP
   IF relation.relkind='S' THEN
    IF has_sequence_privilege(api_role.oid,relation.oid,'USAGE,SELECT,UPDATE') THEN
     RAISE EXCEPTION 'Unexpected API role private sequence privileges' USING ERRCODE='23514';
    END IF;
   ELSE
    IF has_table_privilege(api_role.oid,relation.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       OR has_any_column_privilege(api_role.oid,relation.oid,'SELECT,INSERT,UPDATE,REFERENCES') THEN
     RAISE EXCEPTION 'Unexpected API role private relation privileges' USING ERRCODE='23514';
    END IF;
   END IF;
  END LOOP;
  FOR routine IN
   SELECT p.oid,p.prosecdef,p.proowner,
    EXISTS(SELECT 1 FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid
      WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.objsubid=0
      AND d.refclassid='pg_extension'::regclass AND d.deptype='e'
      AND e.extname='btree_gist' AND e.extnamespace=nsp
      AND e.extowner=p.proowner AND pg_get_userbyid(e.extowner)='supabase_admin') AS provider_gist
   FROM pg_proc p WHERE p.pronamespace=nsp
  LOOP
   IF has_function_privilege(api_role.oid,routine.oid,'EXECUTE') THEN
    -- Supabase-managed btree_gist routines may retain PUBLIC EXECUTE because
    -- postgres is not their owner. Only real, invoker-security members of
    -- that exact provider-owned extension may retain this object-level ACL,
    -- and only while schema lookup/creation and owner-role access are denied.
    IF NOT routine.provider_gist OR routine.prosecdef
      OR pg_has_role(api_role.oid,routine.proowner,'MEMBER')
      OR has_schema_privilege(api_role.oid,nsp,'USAGE,CREATE')
      OR pg_has_role(current_user,routine.proowner,'USAGE') THEN
     RAISE EXCEPTION 'Unexpected API role private routine privileges' USING ERRCODE='23514';
    END IF;
   END IF;
  END LOOP;
 END LOOP;
END $private_boundary$;
-- D-081: extension-owned object ACLs are not application privileges. Never
-- grant schema USAGE to an API role to make an extension callable. Review
-- any future exposure or extension upgrade separately; no owner reassignment.
-- Future object migrations must repeat explicit revocation and privilege audit
-- in the creating transaction. Schema-local default ACL revocation cannot
-- cancel a global default PUBLIC EXECUTE grant; do not change unrelated defaults.
COMMIT;
