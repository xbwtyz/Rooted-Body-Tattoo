-- RN-04–06. Disposable CI only. No hosted application authority.
BEGIN;
SET LOCAL search_path=pg_catalog,root_private;
CREATE EXTENSION btree_gist WITH SCHEMA root_private;
-- Stable active-state exclusion, not a clock-dependent index. Expiry precedes acquisition.
ALTER TABLE root_private.reservations ADD CONSTRAINT exclusive_artist_occupation
 EXCLUDE USING gist ((artist_id::text) WITH =,(occupied::tstzrange) WITH &&)
 WHERE (status IN ('awaiting_deposit','confirmed'));
ALTER TABLE root_private.reservations ADD UNIQUE(case_id,occupied,status);
CREATE TABLE root_private.resources (
 id domain_id PRIMARY KEY, capacity safe_revision NOT NULL CHECK(capacity>0),
 guard_revision safe_revision NOT NULL DEFAULT 0
);
CREATE TABLE root_private.offering_resource_needs (
 offering_id domain_id REFERENCES offerings(id), resource_id domain_id REFERENCES resources(id),
 units safe_revision NOT NULL CHECK(units>0), PRIMARY KEY(offering_id,resource_id)
);
CREATE TABLE root_private.resource_allocations (
 case_id domain_id, resource_id domain_id REFERENCES resources(id),
 units safe_revision NOT NULL CHECK(units>0), occupied occupied_range NOT NULL,
 status text NOT NULL CHECK(status IN ('awaiting_deposit','confirmed')),
 PRIMARY KEY(case_id,resource_id),
 FOREIGN KEY(case_id,occupied,status) REFERENCES reservations(case_id,occupied,status)
);
CREATE INDEX resource_allocations_resource_idx ON resource_allocations(resource_id);
CREATE FUNCTION root_private.resource_capacity_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,root_private AS $fn$
DECLARE cap bigint; peak numeric;
BEGIN
 -- Updating the guard serializes competing writes, including at stronger isolation
 -- (where a serialization failure is safe). No unlocked read/then-write.
 UPDATE root_private.resources SET guard_revision=guard_revision+1
 WHERE id=NEW.resource_id RETURNING capacity INTO STRICT cap;
 SELECT coalesce(max(total),0) INTO peak FROM (
  SELECT sum(delta) OVER (ORDER BY at) AS total FROM (
   SELECT at,sum(delta) AS delta FROM (
    SELECT lower(occupied) AS at,units::numeric AS delta FROM root_private.resource_allocations WHERE resource_id=NEW.resource_id
    UNION ALL SELECT upper(occupied),-units::numeric FROM root_private.resource_allocations WHERE resource_id=NEW.resource_id
    UNION ALL SELECT lower(NEW.occupied),NEW.units::numeric
    UNION ALL SELECT upper(NEW.occupied),-NEW.units::numeric
   ) points GROUP BY at
  ) net
 ) totals;
 IF peak>cap THEN RAISE EXCEPTION 'RESOURCE_UNAVAILABLE' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER capacity_insert BEFORE INSERT ON resource_allocations FOR EACH ROW EXECUTE FUNCTION root_private.resource_capacity_guard();
CREATE TRIGGER allocation_no_update BEFORE UPDATE ON resource_allocations FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
CREATE TRIGGER resource_identity BEFORE UPDATE ON resources FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('id','capacity');
CREATE TRIGGER resource_rules_immutable BEFORE UPDATE OR DELETE ON offering_resource_needs FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
-- One coarse aggregate guard initially; no unsafe concurrent writes or global application singleton.
-- Only trusted synthetic bootstrap may insert the single state. No public grants.
CREATE TABLE root_private.repository_state (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), revision safe_revision NOT NULL DEFAULT 0,
 clock instant NOT NULL, seed jsonb NOT NULL CHECK(jsonb_typeof(seed)='object')
);
CREATE TABLE root_private.repository_batches (
 revision safe_revision PRIMARY KEY CHECK(revision>0), at instant NOT NULL,
 commands jsonb NOT NULL CHECK(jsonb_typeof(commands)='array' AND jsonb_array_length(commands)>0)
);
CREATE TRIGGER repository_identity BEFORE UPDATE ON repository_state FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('singleton','seed');
CREATE TRIGGER repository_batch_immutable BEFORE UPDATE OR DELETE ON repository_batches FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
CREATE FUNCTION root_private.commit_booking_batch(p_expected bigint,p_at timestamptz,p_commands jsonb,p_add jsonb,p_expire jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,root_private AS $fn$
DECLARE r jsonb; s jsonb; cand jsonb; pol jsonb; item jsonb; k text; new_status text; old_status text;
 ar domain_id; cid domain_id; bid domain_id; terms domain_id; offer domain_id; reqrev bigint;
 session_range tstzrange; occupied_range_v tstzrange; resource_ids text[]; actual_needs jsonb; expected_needs jsonb;
BEGIN
 IF jsonb_typeof(p_commands) IS DISTINCT FROM 'array' OR jsonb_array_length(p_commands)=0
 OR jsonb_typeof(p_add) IS DISTINCT FROM 'array' OR jsonb_typeof(p_expire) IS DISTINCT FROM 'array'
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_commands) x WHERE x->>'kind' IS NULL OR x->>'kind' NOT IN ('instant','approval','expire'))
 THEN RAISE EXCEPTION 'Unsupported transaction' USING ERRCODE='23514'; END IF;
 UPDATE root_private.repository_state SET revision=revision+1,clock=p_at
 WHERE singleton AND revision=p_expected AND clock<=p_at;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Lock affected resources in deterministic order before mutation; global revision guard also
 -- serializes every adapter command. Resource config changes remain disabled.
 SELECT array_agg(id::text ORDER BY id::text) INTO resource_ids FROM root_private.resources;
 PERFORM id FROM root_private.resources WHERE id::text=ANY(resource_ids) ORDER BY id::text FOR UPDATE;
 FOR k IN SELECT jsonb_array_elements_text(p_expire) LOOP
  SELECT status INTO STRICT old_status FROM root_private.reservations WHERE case_id=k FOR UPDATE;
  IF old_status<>'awaiting_deposit' OR NOT EXISTS(
    SELECT 1 FROM root_private.checkout_attempts WHERE case_id=k AND state='active' AND expires_at<=p_at)
  THEN RAISE EXCEPTION 'Invalid expiry' USING ERRCODE='23514'; END IF;
  DELETE FROM root_private.resource_allocations WHERE case_id=k;
  UPDATE root_private.checkout_attempts SET state='expired' WHERE case_id=k AND state='active';
  UPDATE root_private.reservations SET status='expired',updated_at=p_at,revision=revision+1 WHERE case_id=k;
 END LOOP;
 FOR r IN SELECT value FROM jsonb_array_elements(p_add) LOOP
  s:=r->'selection'; cand:=r->'candidate'; pol:=r->'policy';
  bid:=r->>'id'; ar:=r->>'artistId'; cid:=r->>'customerId'; terms:='initial';
  new_status:=r->>'status';
  session_range:=tstzrange((cand->'session'->>'start')::timestamptz,(cand->'session'->>'end')::timestamptz,'[)');
  occupied_range_v:=tstzrange((cand->'occupied'->>'start')::timestamptz,(cand->'occupied'->>'end')::timestamptz,'[)');
  IF new_status NOT IN ('awaiting_deposit','confirmed') OR (r->>'createdAt')::timestamptz<>p_at
   OR (r->'depositDue'->>'minor')::bigint>(r->'acceptedPrice'->>'minor')::bigint
   OR (r->'creditedDeposit'->>'minor')::bigint<>0
   OR (r->'finalPrice'->>'minor')::bigint<>(r->'acceptedPrice'->>'minor')::bigint
   OR (new_status='confirmed') IS DISTINCT FROM ((r->'depositDue'->>'minor')::bigint=0)
   OR extract(epoch FROM upper(session_range)-lower(session_range))<>(s->'duration'->>'minutes')::numeric*60
  THEN RAISE EXCEPTION 'Invalid reservation projection' USING ERRCODE='23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM root_private.artist_profiles a JOIN root_private.accounts ac ON ac.id=a.account_id
   JOIN root_private.artist_current cur ON cur.artist_id=a.id JOIN root_private.offering_current oc ON oc.artist_id=a.id
   JOIN root_private.offering_versions ov ON ov.artist_id=oc.artist_id AND ov.offering_id=oc.offering_id AND ov.revision=oc.revision
   WHERE a.id=ar AND ac.status='active' AND a.published AND ov.enabled AND ov.published AND cur.settings_revision=s->>'artistRevision'
   AND cur.calendar_revision=s->>'calendarRevision' AND oc.offering_id=s->>'offeringId' AND oc.revision=s->>'offeringRevision')
  THEN RAISE EXCEPTION 'STALE_OFFERING' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM root_private.calendar_blocks WHERE artist_id=ar AND occupied && occupied_range_v)
  THEN RAISE EXCEPTION 'Calendar blocked' USING ERRCODE='23514'; END IF;
  IF r->>'mode'='instant' THEN
   INSERT INTO root_private.booking_cases VALUES(bid,ar,cid,'instant',p_at);
   offer:=NULL;reqrev:=NULL;
  ELSE
   offer:=r->'source'->>'offerId'; reqrev:=(r->'source'->>'requestRevision')::bigint;
   IF NOT EXISTS(SELECT 1 FROM root_private.request_offers o JOIN root_private.offer_acceptances a
    ON a.case_id=o.case_id AND a.offer_id=o.offer_id JOIN root_private.appointment_requests q ON q.case_id=o.case_id
    WHERE o.case_id=bid AND o.offer_id=offer AND o.artist_id=ar AND o.customer_id=cid AND o.request_revision=reqrev
    AND q.revision=reqrev AND q.status='approved_offer' AND p_at<o.expires_at AND a.accepted_at<=p_at
    AND o.session=session_range AND o.occupied=occupied_range_v AND o.price_minor=(r->'acceptedPrice'->>'minor')::bigint
    AND o.offering_id=s->>'offeringId' AND o.offering_revision=s->>'offeringRevision')
   THEN RAISE EXCEPTION 'Offer not accepted or stale' USING ERRCODE='23514'; END IF;
  END IF;
  INSERT INTO root_private.accepted_terms(case_id,revision,artist_id,customer_id,offering_id,offering_revision,settings_revision,calendar_revision,studio_policy_revision,artist_policy_revision,intake_revision,duration_minutes,price_minor,accepted_at)
  VALUES(bid,terms,ar,cid,s->>'offeringId',s->>'offeringRevision',s->>'artistRevision',s->>'calendarRevision',pol->>'studioRevision',pol->>'artistRevision',r->'intake'->>'revision',(s->'duration'->>'minutes')::bigint,(r->'acceptedPrice'->>'minor')::bigint,p_at);
  INSERT INTO root_private.reservations(case_id,artist_id,customer_id,mode,revision,terms_revision,offer_id,request_revision,status,session,occupied,deposit_due,credited_deposit,final_price,created_at,updated_at)
  VALUES(bid,ar,cid,r->>'mode',1,terms,offer,reqrev,new_status,session_range,occupied_range_v,(r->'depositDue'->>'minor')::bigint,0,(r->'finalPrice'->>'minor')::bigint,p_at,p_at);
  IF new_status='awaiting_deposit' THEN
   IF (r->'hold'->'range'->>'start')::timestamptz IS DISTINCT FROM p_at THEN RAISE EXCEPTION 'Invalid hold start' USING ERRCODE='23514'; END IF;
   INSERT INTO root_private.checkout_attempts VALUES(bid,1,p_at,(r->'hold'->'range'->>'end')::timestamptz,'active');
  END IF;
  -- Compare engine snapshot against authoritative relational needs, not client input.
  SELECT coalesce(jsonb_agg(jsonb_build_object('resourceId',resource_id,'units',units) ORDER BY resource_id),'[]'::jsonb)
   INTO expected_needs FROM root_private.offering_resource_needs WHERE offering_id=s->>'offeringId';
  SELECT coalesce(jsonb_agg(value ORDER BY value->>'resourceId'),'[]'::jsonb)
   INTO actual_needs FROM jsonb_array_elements(r->'resourceNeeds');
  IF expected_needs IS DISTINCT FROM actual_needs THEN RAISE EXCEPTION 'Resource configuration mismatch' USING ERRCODE='23514'; END IF;
  INSERT INTO root_private.resource_allocations(case_id,resource_id,units,occupied,status)
   SELECT bid,resource_id,units,occupied_range_v,new_status FROM root_private.offering_resource_needs WHERE offering_id=s->>'offeringId' ORDER BY resource_id;
  IF r->>'mode'='instant' THEN
   FOR item IN SELECT value FROM jsonb_array_elements(r->'intake'->'answers') LOOP
    INSERT INTO root_private.intake_answers VALUES(bid,ar,r->'intake'->>'revision',item->>'fieldId',
      CASE WHEN jsonb_typeof(item->'value')='string' THEN item->>'value' END,
      CASE WHEN jsonb_typeof(item->'value')='object' THEN (item->'value'->>'minor')::bigint END);
   END LOOP;
   FOR item IN SELECT value FROM jsonb_array_elements(r->'intake'->'references') LOOP
    INSERT INTO root_private.reference_assets VALUES(item->>'id',bid,ar,item->>'storageKey',item->>'contentType',(item->>'bytes')::bigint);
   END LOOP;
  END IF;
 END LOOP;
 INSERT INTO root_private.repository_batches VALUES(p_expected+1,p_at,p_commands);
 RETURN true;
END $fn$;
DO $setup$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['resources','offering_resource_needs','resource_allocations','repository_state','repository_batches'] LOOP
 EXECUTE format('ALTER TABLE root_private.%I ENABLE ROW LEVEL SECURITY',t);
 END LOOP;
END $setup$;
REVOKE ALL ON ALL TABLES IN SCHEMA root_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA root_private FROM PUBLIC;
COMMIT;
