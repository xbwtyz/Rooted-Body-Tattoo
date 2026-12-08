-- D-038: synthetic financial persistence and restricted reader foundations. CI only.
BEGIN;
SET LOCAL search_path=pg_catalog,root_private;
CREATE TABLE root_private.payment_intents (
 case_id domain_id PRIMARY KEY REFERENCES reservations(case_id), intent_id domain_id NOT NULL UNIQUE,
 generation safe_revision NOT NULL CHECK(generation>0), amount minor_units NOT NULL CHECK(amount>0),
 currency text NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 hold_start instant NOT NULL, hold_end instant NOT NULL CHECK(hold_end=hold_start+interval '30 minutes'),
 current_attempt safe_revision NOT NULL CHECK(current_attempt>0),
 state text NOT NULL CHECK(state IN ('pending','failed','paid','waived','expired')),
 UNIQUE(case_id,intent_id,amount,currency),
 FOREIGN KEY(case_id,generation) REFERENCES checkout_attempts(case_id,generation)
);
CREATE TABLE root_private.payment_attempts (
 case_id domain_id REFERENCES payment_intents(case_id), attempt safe_revision CHECK(attempt>0),
 started_at instant NOT NULL, PRIMARY KEY(case_id,attempt)
);
CREATE TABLE root_private.payment_receipts (
 event_id domain_id PRIMARY KEY, case_id domain_id NOT NULL, intent_id domain_id NOT NULL,
 attempt safe_revision NOT NULL, amount minor_units NOT NULL CHECK(amount>0),
 currency text NOT NULL CHECK(currency='USD'), occurred_at instant NOT NULL, received_at instant NOT NULL CHECK(received_at>=occurred_at),
 outcome text NOT NULL CHECK(outcome IN ('failed','succeeded')), charge_id domain_id,
 disposition text NOT NULL CHECK(disposition IN ('failed','ignored-stale-failure','confirmed','reconcile-late','reconcile-delayed','reconcile-additional','reconcile-stale-attempt','duplicate-charge')),
 FOREIGN KEY(case_id,intent_id,amount,currency) REFERENCES payment_intents(case_id,intent_id,amount,currency),
 FOREIGN KEY(case_id,attempt) REFERENCES payment_attempts(case_id,attempt),
 UNIQUE(event_id,case_id,charge_id),
 CHECK((outcome='failed' AND charge_id IS NULL AND disposition IN ('failed','ignored-stale-failure'))
 OR (outcome='succeeded' AND charge_id IS NOT NULL AND disposition NOT IN ('failed','ignored-stale-failure')))
);
CREATE TABLE root_private.payment_collections (
 charge_id domain_id PRIMARY KEY, event_id domain_id NOT NULL UNIQUE, case_id domain_id NOT NULL,
 FOREIGN KEY(event_id,case_id,charge_id) REFERENCES payment_receipts(event_id,case_id,charge_id)
);
CREATE TABLE root_private.reconciliation_cases (
 charge_id domain_id PRIMARY KEY REFERENCES payment_collections(charge_id),
 reason text NOT NULL CHECK(reason IN ('reconcile-late','reconcile-delayed','reconcile-additional','reconcile-stale-attempt')),
 opened_at instant NOT NULL
);
CREATE TABLE root_private.deposit_waivers (
 case_id domain_id PRIMARY KEY REFERENCES payment_intents(case_id), account_id domain_id NOT NULL,
 role text NOT NULL DEFAULT 'management' CHECK(role='management'),
 at instant NOT NULL, reason text NOT NULL CHECK(btrim(reason)<>'' AND length(reason)<=1000),
 amount minor_units NOT NULL CHECK(amount>0),
 FOREIGN KEY(account_id,role) REFERENCES account_roles(account_id,role)
);
CREATE TABLE root_private.price_proposals (
 case_id domain_id REFERENCES reservations(case_id), proposal_id domain_id, previous minor_units NOT NULL,
 proposed minor_units NOT NULL, issued_at instant NOT NULL, PRIMARY KEY(case_id,proposal_id)
);
CREATE TABLE root_private.price_acceptances (
 case_id domain_id, proposal_id domain_id, accepted_at instant NOT NULL,
 PRIMARY KEY(case_id,proposal_id), FOREIGN KEY(case_id,proposal_id) REFERENCES price_proposals(case_id,proposal_id)
);
CREATE TRIGGER intent_identity BEFORE UPDATE ON payment_intents FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('case_id','intent_id','generation','amount','currency','hold_start','hold_end');
CREATE TRIGGER intent_no_delete BEFORE DELETE ON payment_intents FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
DO $setup$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['payment_attempts','payment_receipts','payment_collections','reconciliation_cases','deposit_waivers','price_proposals','price_acceptances'] LOOP
  EXECUTE format('CREATE TRIGGER financial_history BEFORE UPDATE OR DELETE ON root_private.%I FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation()',t);
 END LOOP;
END $setup$;
-- Existing active checkout allocations must never be discarded when converting to confirmed.
-- The trusted engine supplies projections, the DB independently checks structural bindings.
CREATE FUNCTION root_private.sync_intent(p_record jsonb) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,root_private AS $fn$
DECLARE i jsonb:=p_record->'intent'; bid domain_id:=p_record->>'id'; n bigint; started timestamptz; j bigint:=0; previous_attempt bigint;
BEGIN
 IF i IS NULL OR i='null'::jsonb THEN
  IF EXISTS(SELECT 1 FROM root_private.payment_intents WHERE case_id=bid) THEN RAISE EXCEPTION 'Intent removed' USING ERRCODE='23514'; END IF;
  RETURN;
 END IF;
 IF i->>'bookingId' IS DISTINCT FROM bid::text OR i->'amount'->>'currency' IS DISTINCT FROM 'USD'
 OR jsonb_typeof(i->'attemptStarts') IS DISTINCT FROM 'array'
 OR jsonb_array_length(i->'attemptStarts')<>(i->>'attempt')::bigint
 OR NOT EXISTS(SELECT 1 FROM root_private.reservations r JOIN root_private.checkout_attempts h ON h.case_id=r.case_id
  WHERE r.case_id=bid AND h.generation=1 AND h.held_at=(i->>'holdStart')::timestamptz AND h.expires_at=(i->>'holdEnd')::timestamptz
  AND r.deposit_due=(i->'amount'->>'minor')::bigint)
 THEN RAISE EXCEPTION 'Intent binding mismatch' USING ERRCODE='23514'; END IF;
 SELECT current_attempt INTO previous_attempt FROM root_private.payment_intents WHERE case_id=bid FOR UPDATE;
 n:=(i->>'attempt')::bigint;
 IF previous_attempt IS NULL THEN
  IF n<>1 THEN RAISE EXCEPTION 'Invalid initial attempt' USING ERRCODE='23514'; END IF;
  INSERT INTO root_private.payment_intents VALUES(bid,i->>'id',1,(i->'amount'->>'minor')::bigint,'USD',(i->>'holdStart')::timestamptz,(i->>'holdEnd')::timestamptz,n,i->>'state');
 ELSE
  IF n<previous_attempt OR n>previous_attempt+1 OR NOT EXISTS(SELECT 1 FROM root_private.payment_intents
   WHERE case_id=bid AND intent_id=i->>'id' AND amount=(i->'amount'->>'minor')::bigint AND hold_start=(i->>'holdStart')::timestamptz AND hold_end=(i->>'holdEnd')::timestamptz)
  THEN RAISE EXCEPTION 'Intent history mismatch' USING ERRCODE='23514'; END IF;
  UPDATE root_private.payment_intents SET current_attempt=n,state=i->>'state' WHERE case_id=bid;
 END IF;
 FOR started IN SELECT value::timestamptz FROM jsonb_array_elements_text(i->'attemptStarts') LOOP
  j:=j+1;
  IF started<(i->>'holdStart')::timestamptz OR started>=(i->>'holdEnd')::timestamptz
  OR (j=1 AND started<>(i->>'holdStart')::timestamptz)
  OR (j>1 AND started<(SELECT started_at FROM root_private.payment_attempts WHERE case_id=bid AND attempt=j-1))
  THEN RAISE EXCEPTION 'Invalid attempt time' USING ERRCODE='23514'; END IF;
  INSERT INTO root_private.payment_attempts VALUES(bid,j,started) ON CONFLICT DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM root_private.payment_attempts WHERE case_id=bid AND attempt=j AND started_at=started) THEN
   RAISE EXCEPTION 'Attempt history mismatch' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF started IS DISTINCT FROM (i->>'attemptStartedAt')::timestamptz THEN
  -- The loop variable may be null after exhaustion; compare the durable row instead.
  IF NOT EXISTS(SELECT 1 FROM root_private.payment_attempts WHERE case_id=bid AND attempt=n AND started_at=(i->>'attemptStartedAt')::timestamptz)
  THEN RAISE EXCEPTION 'Current attempt time mismatch' USING ERRCODE='23514'; END IF;
 END IF;
END $fn$;
CREATE FUNCTION root_private.persist_receipt(p_receipt jsonb,p_at timestamptz) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,root_private AS $fn$
DECLARE e jsonb:=p_receipt->'event'; d text:=p_receipt->>'disposition'; bid domain_id:=e->>'bookingId'; charge domain_id:=e->>'chargeId';
BEGIN
 IF (p_receipt->>'receivedAt')::timestamptz IS DISTINCT FROM p_at OR NOT EXISTS(
 SELECT 1 FROM root_private.repository_state s CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.seed->'verifiedEvents','[]'::jsonb)) v
 WHERE v=e) OR NOT EXISTS(SELECT 1 FROM root_private.payment_attempts WHERE case_id=bid AND attempt=(e->>'attempt')::bigint AND started_at<=(e->>'occurredAt')::timestamptz)
 THEN RAISE EXCEPTION 'Unverified synthetic receipt' USING ERRCODE='23514'; END IF;
 INSERT INTO root_private.payment_receipts VALUES(e->>'id',bid,e->>'intentId',(e->>'attempt')::bigint,(e->'amount'->>'minor')::bigint,e->'amount'->>'currency',
 (e->>'occurredAt')::timestamptz,p_at,e->>'outcome',charge,d);
 IF charge IS NOT NULL THEN
  IF d='duplicate-charge' THEN
   IF NOT EXISTS(SELECT 1 FROM root_private.payment_collections c JOIN root_private.payment_receipts r ON r.event_id=c.event_id
    WHERE c.charge_id=charge AND r.case_id=bid AND r.intent_id=e->>'intentId' AND r.attempt=(e->>'attempt')::bigint
    AND r.amount=(e->'amount'->>'minor')::bigint AND r.occurred_at=(e->>'occurredAt')::timestamptz)
   THEN RAISE EXCEPTION 'Charge collision' USING ERRCODE='23514'; END IF;
  ELSE
   INSERT INTO root_private.payment_collections VALUES(charge,e->>'id',bid);
   IF d LIKE 'reconcile-%' THEN INSERT INTO root_private.reconciliation_cases VALUES(charge,d,p_at); END IF;
  END IF;
 END IF;
END $fn$;
-- All new writes are reached only by the trusted CI adapter. No public RPC.
CREATE FUNCTION root_private.commit_financial_batch(p_expected bigint,p_at timestamptz,p_commands jsonb,p_add jsonb,p_expire jsonb,p_updates jsonb,p_receipts jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,root_private AS $fn$
DECLARE r jsonb; receipt jsonb; p jsonb; w jsonb; cmd jsonb; k text; bid domain_id; prev reservations%ROWTYPE;
 next_status text; alloc jsonb; item jsonb; new_credit bigint; new_price bigint; prior_intent payment_intents%ROWTYPE; n bigint; is_base boolean;
 collateral jsonb; collateral_id domain_id; collateral_status text; target_updates jsonb; target_expire jsonb;
BEGIN
 IF jsonb_typeof(p_commands) IS DISTINCT FROM 'array' OR jsonb_array_length(p_commands)=0 OR
 jsonb_typeof(p_add) IS DISTINCT FROM 'array' OR jsonb_typeof(p_expire) IS DISTINCT FROM 'array' OR
 jsonb_typeof(p_updates) IS DISTINCT FROM 'array' OR jsonb_typeof(p_receipts) IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'Invalid financial batch' USING ERRCODE='23514'; END IF;
 is_base:=NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_commands) x WHERE x->>'kind' IS NULL OR x->>'kind' NOT IN ('instant','approval','expire'));
 IF is_base THEN
  IF jsonb_array_length(p_receipts)<>0 OR jsonb_array_length(p_updates)<>jsonb_array_length(p_expire)
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_updates) u WHERE u->>'status' IS DISTINCT FROM 'expired' OR NOT (p_expire ? (u->>'id')))
  THEN RAISE EXCEPTION 'Unexpected finance delta' USING ERRCODE='23514'; END IF;
  IF NOT root_private.commit_booking_batch(p_expected,p_at,p_commands,p_add,p_expire) THEN RETURN false; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_add) UNION ALL SELECT value FROM jsonb_array_elements(p_updates) LOOP
   PERFORM root_private.sync_intent(r);
  END LOOP;
  RETURN true;
 END IF;
 cmd:=p_commands->0;k:=cmd->>'kind';
 IF jsonb_array_length(p_commands)<>1 OR k IS NULL OR k NOT IN ('verified-event','retry','waive','propose-price','accept-price')
 OR jsonb_array_length(p_add)<>0 OR jsonb_array_length(p_receipts)>1
 OR (k<>'verified-event' AND jsonb_array_length(p_receipts)<>0)
 THEN RAISE EXCEPTION 'Unsupported financial transaction' USING ERRCODE='23514'; END IF;
 UPDATE root_private.repository_state SET revision=revision+1,clock=p_at WHERE singleton AND revision=p_expected AND clock<=p_at;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM id FROM root_private.resources ORDER BY id::text FOR UPDATE;
 IF k='verified-event' THEN
  IF jsonb_array_length(p_receipts)=1 THEN
   receipt:=p_receipts->0;
   IF receipt->'event'->>'id' IS DISTINCT FROM cmd->>'eventId' THEN RAISE EXCEPTION 'Event command mismatch' USING ERRCODE='23514'; END IF;
   bid:=receipt->'event'->>'bookingId';
   PERFORM root_private.persist_receipt(receipt,p_at);
  ELSE
   SELECT case_id INTO STRICT bid FROM root_private.payment_receipts WHERE event_id=cmd->>'eventId';
   IF jsonb_array_length(p_updates)<>0 OR jsonb_array_length(p_expire)<>0 THEN RAISE EXCEPTION 'Replay cannot change booking' USING ERRCODE='23514'; END IF;
  END IF;
 ELSE bid:=cmd->>'bookingId';
 END IF;
 -- A financial transition may also expire unrelated overdue holds via the qualified engine.
 -- Validate every collateral delta, then release its allocation and intent in this same CAS.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_updates) u GROUP BY u->>'id' HAVING count(*)>1)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_expire) e GROUP BY e HAVING count(*)>1)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_expire) e WHERE NOT EXISTS(
  SELECT 1 FROM jsonb_array_elements(p_updates) u WHERE u->>'id'=e AND u->>'status'='expired'))
 THEN RAISE EXCEPTION 'Invalid financial expiry set' USING ERRCODE='23514'; END IF;
 FOR collateral IN SELECT value FROM jsonb_array_elements(p_updates) WHERE value->>'id' IS DISTINCT FROM bid::text LOOP
  collateral_id:=collateral->>'id';
  SELECT status INTO STRICT collateral_status FROM root_private.reservations WHERE case_id=collateral_id FOR UPDATE;
  IF collateral_status<>'awaiting_deposit' OR collateral->>'status' IS DISTINCT FROM 'expired'
   OR NOT (p_expire ? collateral_id::text)
   OR NOT EXISTS(SELECT 1 FROM root_private.checkout_attempts WHERE case_id=collateral_id AND state='active' AND expires_at<=p_at)
   OR NOT EXISTS(SELECT 1 FROM root_private.reservations WHERE case_id=collateral_id
    AND artist_id=collateral->>'artistId' AND customer_id=collateral->>'customerId'
    AND deposit_due=(collateral->'depositDue'->>'minor')::bigint AND credited_deposit=(collateral->'creditedDeposit'->>'minor')::bigint
    AND final_price=(collateral->'finalPrice'->>'minor')::bigint)
   OR collateral->'intent'->>'state' IS DISTINCT FROM 'expired'
   OR (collateral->>'updatedAt')::timestamptz IS DISTINCT FROM p_at
  THEN RAISE EXCEPTION 'Invalid collateral expiry' USING ERRCODE='23514'; END IF;
  DELETE FROM root_private.resource_allocations WHERE case_id=collateral_id;
  UPDATE root_private.checkout_attempts SET state='expired' WHERE case_id=collateral_id AND state='active';
  UPDATE root_private.reservations SET status='expired',updated_at=p_at,revision=revision+1 WHERE case_id=collateral_id;
  PERFORM root_private.sync_intent(collateral);
 END LOOP;
 SELECT coalesce(jsonb_agg(value),'[]'::jsonb) INTO target_updates FROM jsonb_array_elements(p_updates) WHERE value->>'id'=bid::text;
 SELECT coalesce(jsonb_agg(value),'[]'::jsonb) INTO target_expire FROM jsonb_array_elements(p_expire) WHERE value #>> '{}' = bid::text;
 p_updates:=target_updates;p_expire:=target_expire;
 IF k<>'verified-event' AND jsonb_array_length(p_updates)<>1 THEN RAISE EXCEPTION 'Missing target delta' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT prev FROM root_private.reservations WHERE case_id=bid FOR UPDATE;
 SELECT * INTO prior_intent FROM root_private.payment_intents WHERE case_id=bid FOR UPDATE;
 IF jsonb_array_length(p_updates)=1 THEN
  r:=p_updates->0;next_status:=r->>'status';new_credit:=(r->'creditedDeposit'->>'minor')::bigint;new_price:=(r->'finalPrice'->>'minor')::bigint;
  IF r->>'id' IS DISTINCT FROM bid::text OR r->>'artistId' IS DISTINCT FROM prev.artist_id::text OR r->>'customerId' IS DISTINCT FROM prev.customer_id::text
  OR next_status IS NULL OR (next_status<>prev.status AND NOT(prev.status='awaiting_deposit' AND next_status IN ('expired','confirmed')))
  OR (r->'depositDue'->>'minor')::bigint IS DISTINCT FROM prev.deposit_due::bigint
  OR r->'creditedDeposit'->>'currency' IS DISTINCT FROM 'USD' OR r->'finalPrice'->>'currency' IS DISTINCT FROM 'USD'
  OR (r->>'updatedAt')::timestamptz>p_at
  THEN RAISE EXCEPTION 'Financial projection mismatch' USING ERRCODE='23514'; END IF;
  IF next_status='expired' AND prev.status<>'expired' THEN
   IF k<>'verified-event' OR p_at<prior_intent.hold_end OR NOT (p_expire ? bid::text) THEN RAISE EXCEPTION 'Invalid financial expiry' USING ERRCODE='23514'; END IF;
  ELSIF jsonb_array_length(p_expire)<>0 THEN RAISE EXCEPTION 'Unexpected expiry' USING ERRCODE='23514';
  END IF;
  IF k='retry' THEN
   IF prev.status<>'awaiting_deposit' OR prior_intent.state<>'failed' OR p_at>=prior_intent.hold_end OR
    (r->'intent'->>'attempt')::bigint<>prior_intent.current_attempt+1 OR r->'intent'->>'state' IS DISTINCT FROM 'pending'
    OR EXISTS(SELECT 1 FROM root_private.payment_collections WHERE case_id=bid)
   THEN RAISE EXCEPTION 'Retry not allowed' USING ERRCODE='23514'; END IF;
  END IF;
  IF next_status='confirmed' AND prev.status='awaiting_deposit' THEN
   IF p_at>=prior_intent.hold_end OR p_at>=lower(prev.session) THEN RAISE EXCEPTION 'Inactive hold' USING ERRCODE='23514'; END IF;
   IF k='waive' THEN
    w:=r->'waiver';
    IF w->>'bookingId' IS DISTINCT FROM bid::text OR w->>'accountId' IS DISTINCT FROM cmd->'principal'->>'accountId'
     OR (w->>'at')::timestamptz IS DISTINCT FROM p_at OR w->>'reason' IS DISTINCT FROM cmd->>'reason'
     OR (w->'waivedAmount'->>'minor')::bigint IS DISTINCT FROM prev.deposit_due::bigint
     OR new_credit<>0 OR EXISTS(SELECT 1 FROM root_private.payment_collections WHERE case_id=bid)
     OR NOT EXISTS(SELECT 1 FROM root_private.accounts a JOIN root_private.account_roles ar ON ar.account_id=a.id WHERE a.id=w->>'accountId' AND a.status='active' AND ar.role='management')
    THEN RAISE EXCEPTION 'Waiver not allowed' USING ERRCODE='23514'; END IF;
    INSERT INTO root_private.deposit_waivers(case_id,account_id,at,reason,amount) VALUES(bid,w->>'accountId',p_at,w->>'reason',prev.deposit_due);
   ELSIF k='verified-event' THEN
    IF receipt->>'disposition' IS DISTINCT FROM 'confirmed' OR new_credit<>prior_intent.amount
     OR (receipt->'event'->>'attempt')::bigint<>prior_intent.current_attempt OR prior_intent.state<>'pending'
     OR (receipt->'event'->>'occurredAt')::timestamptz>=prior_intent.hold_end
     OR (SELECT count(*) FROM root_private.payment_collections WHERE case_id=bid)<>1
    THEN RAISE EXCEPTION 'Confirmation evidence missing' USING ERRCODE='23514'; END IF;
   ELSE RAISE EXCEPTION 'Confirmation not authorized' USING ERRCODE='23514';
   END IF;
  ELSIF new_credit IS DISTINCT FROM prev.credited_deposit::bigint THEN RAISE EXCEPTION 'Unexpected deposit credit' USING ERRCODE='23514';
  END IF;
  IF k IN ('propose-price','accept-price') AND prev.status<>'confirmed' THEN RAISE EXCEPTION 'Price change not allowed' USING ERRCODE='23514'; END IF;
  FOR p IN SELECT value FROM jsonb_array_elements(r->'priceProposals') LOOP
   INSERT INTO root_private.price_proposals VALUES(bid,p->>'id',(p->'previous'->>'minor')::bigint,(p->'proposed'->>'minor')::bigint,(p->>'issuedAt')::timestamptz) ON CONFLICT DO NOTHING;
   IF NOT EXISTS(SELECT 1 FROM root_private.price_proposals WHERE case_id=bid AND proposal_id=p->>'id' AND previous=(p->'previous'->>'minor')::bigint AND proposed=(p->'proposed'->>'minor')::bigint AND issued_at=(p->>'issuedAt')::timestamptz)
   THEN RAISE EXCEPTION 'Price history mismatch' USING ERRCODE='23514'; END IF;
   IF p->>'acceptedAt' IS NOT NULL THEN
    INSERT INTO root_private.price_acceptances VALUES(bid,p->>'id',(p->>'acceptedAt')::timestamptz) ON CONFLICT DO NOTHING;
    IF NOT EXISTS(SELECT 1 FROM root_private.price_acceptances WHERE case_id=bid AND proposal_id=p->>'id' AND accepted_at=(p->>'acceptedAt')::timestamptz)
    THEN RAISE EXCEPTION 'Price acceptance mismatch' USING ERRCODE='23514'; END IF;
   END IF;
  END LOOP;
  IF new_price IS DISTINCT FROM prev.final_price::bigint AND (k<>'accept-price' OR NOT EXISTS(
   SELECT 1 FROM root_private.price_proposals p JOIN root_private.price_acceptances a USING(case_id,proposal_id)
   WHERE p.case_id=bid AND p.proposal_id=cmd->'acceptance'->>'id' AND p.previous=prev.final_price AND p.proposed=new_price AND a.accepted_at=p_at))
  THEN RAISE EXCEPTION 'Accepted price evidence missing' USING ERRCODE='23514'; END IF;
  IF next_status<>prev.status THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('resource',resource_id,'units',units) ORDER BY resource_id),'[]'::jsonb)
   INTO alloc FROM root_private.resource_allocations WHERE case_id=bid;
   DELETE FROM root_private.resource_allocations WHERE case_id=bid;
   UPDATE root_private.checkout_attempts SET state=CASE next_status WHEN 'confirmed' THEN 'converted' ELSE 'expired' END WHERE case_id=bid AND state='active';
  END IF;
  UPDATE root_private.reservations SET status=next_status,credited_deposit=new_credit,final_price=new_price,updated_at=(r->>'updatedAt')::timestamptz,revision=revision+1 WHERE case_id=bid;
  IF next_status='confirmed' AND prev.status='awaiting_deposit' THEN
   FOR item IN SELECT value FROM jsonb_array_elements(alloc) LOOP
    INSERT INTO root_private.resource_allocations VALUES(bid,item->>'resource',(item->>'units')::bigint,prev.occupied,'confirmed');
   END LOOP;
  END IF;
  PERFORM root_private.sync_intent(r);
 ELSE
  IF jsonb_array_length(p_expire)<>0 THEN RAISE EXCEPTION 'Unexpected expiry' USING ERRCODE='23514'; END IF;
  IF receipt->>'disposition' IN ('confirmed','failed') THEN RAISE EXCEPTION 'Missing state delta' USING ERRCODE='23514'; END IF;
 END IF;
 INSERT INTO root_private.repository_batches VALUES(p_expected+1,p_at,p_commands);
 RETURN true;
END $fn$;
-- Restricted read-only SQL role foundation. No live identity mapping, no user-controlled JWT claims.
CREATE ROLE root_booking_reader NOLOGIN NOINHERIT NOBYPASSRLS;
ALTER TABLE root_private.artist_profiles ADD UNIQUE(id,account_id);
ALTER TABLE root_private.customers ADD UNIQUE(id,account_id);
CREATE TABLE root_private.reader_bindings (
 db_role name PRIMARY KEY, account_id domain_id NOT NULL, role text NOT NULL CHECK(role IN ('artist','customer')),
 artist_id domain_id, customer_id domain_id,
 FOREIGN KEY(account_id,role) REFERENCES account_roles(account_id,role),
 FOREIGN KEY(artist_id,account_id) REFERENCES artist_profiles(id,account_id),
 FOREIGN KEY(customer_id,account_id) REFERENCES customers(id,account_id),
 CHECK((role='artist' AND artist_id IS NOT NULL AND customer_id IS NULL) OR (role='customer' AND customer_id IS NOT NULL AND artist_id IS NULL))
);
DO $setup$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['payment_intents','payment_attempts','payment_receipts','payment_collections','reconciliation_cases','deposit_waivers','price_proposals','price_acceptances','reader_bindings'] LOOP
 EXECUTE format('ALTER TABLE root_private.%I ENABLE ROW LEVEL SECURITY',t);
 END LOOP;
END $setup$;
REVOKE ALL ON SCHEMA root_private FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA root_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA root_private FROM PUBLIC;
GRANT USAGE ON SCHEMA root_private TO root_booking_reader;
GRANT SELECT(db_role,account_id,role,artist_id,customer_id) ON root_private.reader_bindings TO root_booking_reader;
GRANT SELECT(id,status) ON root_private.accounts TO root_booking_reader;
GRANT SELECT(case_id,artist_id,customer_id,status,session,deposit_due,credited_deposit,final_price) ON root_private.reservations TO root_booking_reader;
CREATE POLICY reader_binding_self ON root_private.reader_bindings FOR SELECT TO root_booking_reader USING(db_role=current_user);
CREATE POLICY reader_account_self ON root_private.accounts FOR SELECT TO root_booking_reader USING(EXISTS(SELECT 1 FROM root_private.reader_bindings b WHERE b.account_id=accounts.id AND b.db_role=current_user));
CREATE POLICY reservation_owner_read ON root_private.reservations FOR SELECT TO root_booking_reader USING(
 EXISTS(SELECT 1 FROM root_private.reader_bindings b JOIN root_private.accounts a ON a.id=b.account_id
 WHERE b.db_role=current_user AND a.status='active' AND
 ((b.role='artist' AND b.artist_id=reservations.artist_id) OR (b.role='customer' AND b.customer_id=reservations.customer_id)))
);
-- No management broad direct reads, no financial/event journal or intake grants, no writes.
-- Hosted auth.uid mapping, audited operational access and least-privilege writer remain gated.
COMMIT;
