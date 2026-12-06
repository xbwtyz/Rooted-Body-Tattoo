-- Disposable CI only. Synthetic rows are rolled back. No hosted targets.
BEGIN;
SET LOCAL search_path=pg_catalog,root_private;
INSERT INTO accounts VALUES ('artist-account',NULL,'active'),('other-account',NULL,'active'),('customer-account',NULL,'active');
INSERT INTO account_roles VALUES ('artist-account','artist'),('other-account','artist'),('customer-account','customer');
INSERT INTO artist_profiles(id,account_id,engagement,display_name,biography,published) VALUES
 ('artist-a','artist-account','resident','Synthetic A','',true),('artist-b','other-account','guest','Synthetic B','',true);
INSERT INTO customers(id,account_id,name,email) VALUES ('customer-a','customer-account','Synthetic customer','a@example.invalid'),('customer-b',NULL,'Synthetic guest','b@example.invalid');
INSERT INTO artist_slugs VALUES ('artist-a','artist-a'),('artist-b','artist-b'),('former-a','artist-a');
INSERT INTO artist_settings VALUES ('artist-a','settings-1','both',true,10000,'percentage',NULL,2000,'artist-a');
INSERT INTO calendar_revisions(artist_id,revision,time_zone,start_increment,buffer_before,buffer_after,minimum_notice,booking_horizon)
 VALUES ('artist-a','cal-1','America/Los_Angeles',15,10,15,60,10080);
INSERT INTO weekly_windows VALUES ('artist-a','cal-1',1,600,1080);
INSERT INTO date_exceptions VALUES ('artist-a','cal-1','2026-01-01');
UPDATE calendar_revisions SET sealed=true WHERE artist_id='artist-a' AND revision='cal-1';
INSERT INTO artist_current(artist_id,settings_revision,calendar_revision) VALUES ('artist-a','settings-1','cal-1');
INSERT INTO offerings VALUES ('offering-a','artist-a');
INSERT INTO offering_slugs VALUES ('artist-a','consult','offering-a');
INSERT INTO offering_versions VALUES ('artist-a','offering-a','off-1','consult','Synthetic offering','',true,true,NULL,'defined',60,10000,NULL);
INSERT INTO offering_current VALUES ('artist-a','offering-a','off-1');
INSERT INTO studio_policy_versions VALUES ('studio-1',2880,2880,'{}','2026-01-01 00:00+00');
INSERT INTO artist_policy_versions VALUES ('artist-a','policy-1','studio-1','review','disabled','{}');
INSERT INTO intake_versions VALUES ('artist-a','intake-1','{}');
INSERT INTO booking_cases VALUES ('case-a','artist-a','customer-a','approval','2026-01-01 00:00+00'),('case-b','artist-a','customer-b','instant','2026-01-01 00:00+00');
INSERT INTO appointment_requests(case_id,artist_id,customer_id,revision,status,offering_id,offering_revision,settings_revision,calendar_revision,intake_revision,duration_minutes,created_at,updated_at)
 VALUES ('case-a','artist-a','customer-a',1,'approved_offer','offering-a','off-1','settings-1','cal-1','intake-1',60,'2026-01-01 00:00+00','2026-01-01 00:00+00');
INSERT INTO request_offers(case_id,offer_id,artist_id,customer_id,request_revision,offering_id,offering_revision,settings_revision,calendar_revision,session,occupied,duration_minutes,price_minor,issued_at,expires_at)
 VALUES ('case-a','offer-a','artist-a','customer-a',1,'offering-a','off-1','settings-1','cal-1','[2026-01-02 10:00+00,2026-01-02 11:00+00)','[2026-01-02 09:50+00,2026-01-02 11:15+00)',60,10000,'2026-01-01 00:00+00','2026-01-03 00:00+00');
INSERT INTO offer_acceptances VALUES ('case-a','offer-a','artist-a','customer-a','2026-01-01 00:00+00','2026-01-03 00:00+00','2026-01-01 01:00+00');
INSERT INTO accepted_terms(case_id,revision,artist_id,customer_id,offering_id,offering_revision,settings_revision,calendar_revision,studio_policy_revision,artist_policy_revision,intake_revision,duration_minutes,price_minor,accepted_at)
 VALUES ('case-a','terms-1','artist-a','customer-a','offering-a','off-1','settings-1','cal-1','studio-1','policy-1','intake-1',60,10000,'2026-01-01 01:00+00'),
 ('case-b','terms-1','artist-a','customer-b','offering-a','off-1','settings-1','cal-1','studio-1','policy-1','intake-1',60,10000,'2026-01-01 01:00+00');
INSERT INTO reservations(case_id,artist_id,customer_id,mode,revision,terms_revision,offer_id,request_revision,status,session,occupied,deposit_due,credited_deposit,final_price,created_at,updated_at)
 VALUES ('case-a','artist-a','customer-a','approval',1,'terms-1','offer-a',1,'awaiting_deposit','[2026-01-02 10:00+00,2026-01-02 11:00+00)','[2026-01-02 09:50+00,2026-01-02 11:15+00)',2000,0,10000,'2026-01-01 01:00+00','2026-01-01 01:00+00');
INSERT INTO checkout_attempts VALUES ('case-a',1,'2026-01-01 01:00+00','2026-01-01 01:30+00','active');
INSERT INTO intake_answers VALUES ('case-a','artist-a','intake-1','concept','Synthetic concept',NULL);
INSERT INTO reference_assets VALUES ('asset-a','case-a','artist-a','references/case-a/asset-a','image/png',100);
-- Each expected failure is a subtransaction, never a swallowed unexpected success.
CREATE TEMP TABLE nursery_test_namespace_anchor (unused boolean) ON COMMIT DROP;
CREATE FUNCTION pg_temp.expect_failure(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN
  EXECUTE statement;
 EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE=expected THEN RETURN; END IF;
  RAISE;
 END;
 RAISE EXCEPTION 'Expected % but statement succeeded: %',expected,statement;
END $$;
SELECT pg_temp.expect_failure($q$INSERT INTO accounts VALUES ('bad id',NULL,'active')$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO artist_profiles(id,account_id,engagement,display_name,biography,published) VALUES ('bad-artist','customer-account','resident','X','',true)$q$,'23503');
SELECT pg_temp.expect_failure($q$INSERT INTO artist_slugs VALUES ('former-a','artist-b')$q$,'23505');
SELECT pg_temp.expect_failure($q$UPDATE artist_slugs SET artist_id='artist-b' WHERE slug='former-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$DELETE FROM artist_slugs WHERE slug='former-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO artist_settings VALUES ('artist-a','bad','both',true,0,'percentage',NULL,NULL,'artist-a')$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO artist_settings VALUES ('artist-a','bad','both',true,-1,NULL,NULL,NULL,'artist-a')$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO artist_settings VALUES ('artist-a','bad','both',true,9007199254740992,NULL,NULL,NULL,'artist-a')$q$,'23514');
SELECT pg_temp.expect_failure($q$UPDATE artist_settings SET booking_mode='instant' WHERE artist_id='artist-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO weekly_windows VALUES ('artist-a','cal-1',2,600,660)$q$,'23514');
SELECT pg_temp.expect_failure($q$UPDATE calendar_revisions SET sealed=false WHERE artist_id='artist-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO offering_slugs VALUES ('artist-b','stolen','offering-a')$q$,'23503');
SELECT pg_temp.expect_failure($q$UPDATE offering_versions SET fixed_price=1 WHERE offering_id='offering-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$UPDATE booking_cases SET customer_id='customer-b' WHERE id='case-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$UPDATE appointment_requests SET customer_id='customer-b' WHERE case_id='case-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO appointment_requests(case_id,artist_id,customer_id,revision,status,offering_id,offering_revision,settings_revision,calendar_revision,intake_revision,duration_minutes,created_at,updated_at) VALUES ('case-b','artist-a','customer-b',1,'requested','offering-a','off-1','settings-1','cal-1','intake-1',60,'2026-01-01','2026-01-01')$q$,'23503');
SELECT pg_temp.expect_failure($q$INSERT INTO offer_acceptances VALUES ('case-a','offer-a','artist-a','customer-a','2026-01-01','2026-01-03','2026-01-03')$q$,'23514');
SELECT pg_temp.expect_failure($q$UPDATE accepted_terms SET price_minor=1 WHERE case_id='case-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO checkout_attempts VALUES ('case-a',2,'2026-01-01 01:00+00','2026-01-01 01:31+00','active')$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO checkout_attempts VALUES ('case-a',2,'2026-01-01 01:00+00','2026-01-01 01:30+00','active')$q$,'23505');
SELECT pg_temp.expect_failure($q$UPDATE checkout_attempts SET expires_at=expires_at+interval '1 minute' WHERE case_id='case-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$INSERT INTO reference_assets VALUES ('bad','case-a','artist-b','references/case-a/bad','image/png',1)$q$,'23503');
SELECT pg_temp.expect_failure($q$INSERT INTO reference_assets VALUES ('bad','case-a','artist-a','references/case-b/bad','image/png',1)$q$,'23514');
SELECT pg_temp.expect_failure($q$UPDATE reservations SET occupied='[2026-01-02 10:15+00,2026-01-02 11:15+00)' WHERE case_id='case-a'$q$,'23514');
SELECT pg_temp.expect_failure($q$UPDATE reservations SET credited_deposit=-1 WHERE case_id='case-a'$q$,'23514');
-- Positive: separate restart generation, original deadline retained.
UPDATE checkout_attempts SET state='expired' WHERE case_id='case-a' AND generation=1;
INSERT INTO checkout_attempts VALUES ('case-a',2,'2026-01-01 02:00+00','2026-01-01 02:30+00','active');
DO $verify$
BEGIN
 IF (SELECT count(*) FROM checkout_attempts WHERE case_id='case-a')<>2 THEN RAISE EXCEPTION 'Lost checkout history'; END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r')<>28 THEN RAISE EXCEPTION 'Unexpected foundational table count'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r' AND NOT c.relrowsecurity) THEN RAISE EXCEPTION 'Missing RLS'; END IF;
 IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='root_private') THEN RAISE EXCEPTION 'Unexpected access policy'; END IF;
END $verify$;
CREATE ROLE nursery_untrusted NOLOGIN;
SET LOCAL ROLE nursery_untrusted;
-- Assert actual non-owner identity and denial of the target table read.
DO $denial$
BEGIN
 IF current_user <> 'nursery_untrusted' THEN RAISE EXCEPTION 'Wrong test role'; END IF;
 BEGIN
  PERFORM 1 FROM root_private.customers LIMIT 1;
 EXCEPTION WHEN insufficient_privilege THEN
  RETURN;
 END;
 RAISE EXCEPTION 'Untrusted table read unexpectedly succeeded';
END $denial$;
RESET ROLE;
SELECT 'ROOT_NETWORK_BATCH_1_OK' AS result;
ROLLBACK;
