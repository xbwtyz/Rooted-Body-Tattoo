-- RN-03: booking case ownership, requests, immutable offer/acceptance terms, reservation records.
-- Occupancy, transaction authority and payment lifecycle are later batches.
BEGIN;
SET LOCAL search_path = pg_catalog,root_private;
CREATE TABLE root_private.booking_cases (
 id domain_id PRIMARY KEY, artist_id domain_id NOT NULL REFERENCES artist_profiles(id),
 customer_id domain_id NOT NULL REFERENCES customers(id),
 mode text NOT NULL CHECK(mode IN ('instant','approval')),
 created_at instant NOT NULL,
 UNIQUE(id,artist_id,customer_id,mode), UNIQUE(id,artist_id,customer_id), UNIQUE(id,artist_id)
);
CREATE TABLE root_private.appointment_requests (
 case_id domain_id PRIMARY KEY, artist_id domain_id NOT NULL, customer_id domain_id NOT NULL,
 mode text NOT NULL DEFAULT 'approval' CHECK(mode='approval'),
 revision safe_revision NOT NULL, status text NOT NULL CHECK(status IN ('requested','under_review','approved_offer','declined','expired')),
 offering_id domain_id NOT NULL, offering_revision domain_id NOT NULL,
 settings_revision domain_id NOT NULL, calendar_revision domain_id NOT NULL, calendar_sealed boolean NOT NULL DEFAULT true CHECK(calendar_sealed),
 intake_revision domain_id NOT NULL,
 duration_minutes minute_count NOT NULL CHECK(duration_minutes>0),
 preferred occupied_range, created_at instant NOT NULL, updated_at instant NOT NULL CHECK(updated_at>=created_at),
 UNIQUE(case_id,artist_id,customer_id),
 FOREIGN KEY(case_id,artist_id,customer_id,mode) REFERENCES booking_cases(id,artist_id,customer_id,mode),
 FOREIGN KEY(artist_id,offering_id,offering_revision) REFERENCES offering_versions(artist_id,offering_id,revision),
 FOREIGN KEY(artist_id,settings_revision) REFERENCES artist_settings(artist_id,revision),
 FOREIGN KEY(artist_id,calendar_revision,calendar_sealed) REFERENCES calendar_revisions(artist_id,revision,sealed),
 FOREIGN KEY(artist_id,intake_revision) REFERENCES intake_versions(artist_id,revision)
);
CREATE TABLE root_private.request_offers (
 case_id domain_id, offer_id domain_id, artist_id domain_id NOT NULL, customer_id domain_id NOT NULL,
 request_revision safe_revision NOT NULL,
 offering_id domain_id NOT NULL, offering_revision domain_id NOT NULL,
 settings_revision domain_id NOT NULL, calendar_revision domain_id NOT NULL, calendar_sealed boolean NOT NULL DEFAULT true CHECK(calendar_sealed),
 session occupied_range NOT NULL, occupied occupied_range NOT NULL CHECK(occupied @> session),
 duration_minutes minute_count NOT NULL CHECK(duration_minutes>0),
 price_minor minor_units NOT NULL, currency text NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 issued_at instant NOT NULL, expires_at instant NOT NULL CHECK(expires_at>issued_at),
 PRIMARY KEY(case_id,offer_id),
 UNIQUE(case_id,offer_id,artist_id,customer_id,issued_at,expires_at),
 UNIQUE(case_id,offer_id,artist_id,customer_id,request_revision),
 FOREIGN KEY(case_id,artist_id,customer_id) REFERENCES appointment_requests(case_id,artist_id,customer_id),
 FOREIGN KEY(artist_id,offering_id,offering_revision) REFERENCES offering_versions(artist_id,offering_id,revision),
 FOREIGN KEY(artist_id,settings_revision) REFERENCES artist_settings(artist_id,revision),
 FOREIGN KEY(artist_id,calendar_revision,calendar_sealed) REFERENCES calendar_revisions(artist_id,revision,sealed),
 CHECK(extract(epoch FROM upper(session)-lower(session))=duration_minutes*60::numeric)
);
CREATE TABLE root_private.offer_acceptances (
 case_id domain_id, offer_id domain_id, artist_id domain_id NOT NULL, customer_id domain_id NOT NULL,
 issued_at instant NOT NULL, expires_at instant NOT NULL, accepted_at instant NOT NULL,
 PRIMARY KEY(case_id,offer_id), UNIQUE(case_id,offer_id,artist_id,customer_id),
 FOREIGN KEY(case_id,offer_id,artist_id,customer_id,issued_at,expires_at) REFERENCES request_offers(case_id,offer_id,artist_id,customer_id,issued_at,expires_at),
 CHECK(accepted_at>=issued_at AND accepted_at<expires_at)
);
CREATE TABLE root_private.intake_answers (
 case_id domain_id, artist_id domain_id NOT NULL, intake_revision domain_id, field_id domain_id,
 text_value text, money_value minor_units,
 PRIMARY KEY(case_id,intake_revision,field_id),
 FOREIGN KEY(case_id,artist_id) REFERENCES booking_cases(id,artist_id),
 FOREIGN KEY(artist_id,intake_revision) REFERENCES intake_versions(artist_id,revision),
 CHECK((text_value IS NOT NULL AND money_value IS NULL) OR (text_value IS NULL AND money_value IS NOT NULL))
);
CREATE TABLE root_private.reference_assets (
 id domain_id PRIMARY KEY, case_id domain_id NOT NULL, artist_id domain_id NOT NULL,
 storage_key text NOT NULL UNIQUE, content_type text NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp')),
 bytes bigint NOT NULL CHECK(bytes BETWEEN 1 AND 9007199254740991),
 FOREIGN KEY(case_id,artist_id) REFERENCES booking_cases(id,artist_id),
 CHECK(storage_key='references/'||case_id||'/'||id)
);
CREATE TABLE root_private.accepted_terms (
 case_id domain_id, revision domain_id, artist_id domain_id NOT NULL, customer_id domain_id NOT NULL,
 offering_id domain_id NOT NULL, offering_revision domain_id NOT NULL,
 settings_revision domain_id NOT NULL, calendar_revision domain_id NOT NULL, calendar_sealed boolean NOT NULL DEFAULT true CHECK(calendar_sealed),
 studio_policy_revision domain_id NOT NULL, artist_policy_revision domain_id NOT NULL, intake_revision domain_id NOT NULL,
 duration_minutes minute_count NOT NULL CHECK(duration_minutes>0), price_minor minor_units NOT NULL,
 currency text NOT NULL DEFAULT 'USD' CHECK(currency='USD'), accepted_at instant NOT NULL,
 PRIMARY KEY(case_id,revision), UNIQUE(case_id,revision,artist_id,customer_id),
 FOREIGN KEY(case_id,artist_id,customer_id) REFERENCES booking_cases(id,artist_id,customer_id),
 FOREIGN KEY(artist_id,offering_id,offering_revision) REFERENCES offering_versions(artist_id,offering_id,revision),
 FOREIGN KEY(artist_id,settings_revision) REFERENCES artist_settings(artist_id,revision),
 FOREIGN KEY(artist_id,calendar_revision,calendar_sealed) REFERENCES calendar_revisions(artist_id,revision,sealed),
 FOREIGN KEY(artist_id,artist_policy_revision,studio_policy_revision) REFERENCES artist_policy_versions(artist_id,revision,studio_revision),
 FOREIGN KEY(artist_id,intake_revision) REFERENCES intake_versions(artist_id,revision)
);
CREATE TABLE root_private.reservations (
 case_id domain_id PRIMARY KEY, artist_id domain_id NOT NULL, customer_id domain_id NOT NULL, mode text NOT NULL CHECK(mode IN ('instant','approval')),
 revision safe_revision NOT NULL, terms_revision domain_id NOT NULL,
 offer_id domain_id, request_revision safe_revision,
 status text NOT NULL CHECK(status IN ('awaiting_deposit','confirmed','expired','canceled','completed')),
 session occupied_range NOT NULL, occupied occupied_range NOT NULL CHECK(occupied @> session),
 deposit_due minor_units NOT NULL, credited_deposit minor_units NOT NULL, final_price minor_units NOT NULL,
 created_at instant NOT NULL, updated_at instant NOT NULL CHECK(updated_at>=created_at),
 UNIQUE(case_id,artist_id,customer_id),
 FOREIGN KEY(case_id,artist_id,customer_id,mode) REFERENCES booking_cases(id,artist_id,customer_id,mode),
 FOREIGN KEY(case_id,terms_revision,artist_id,customer_id) REFERENCES accepted_terms(case_id,revision,artist_id,customer_id),
 FOREIGN KEY(case_id,offer_id,artist_id,customer_id) REFERENCES offer_acceptances(case_id,offer_id,artist_id,customer_id),
 FOREIGN KEY(case_id,offer_id,artist_id,customer_id,request_revision) REFERENCES request_offers(case_id,offer_id,artist_id,customer_id,request_revision),
 CHECK((mode='instant' AND offer_id IS NULL AND request_revision IS NULL) OR (mode='approval' AND offer_id IS NOT NULL AND request_revision IS NOT NULL))
);
CREATE TABLE root_private.checkout_attempts (
 case_id domain_id REFERENCES reservations(case_id), generation safe_revision CHECK(generation>0),
 held_at instant NOT NULL, expires_at instant NOT NULL CHECK(expires_at=held_at+interval '30 minutes'),
 state text NOT NULL CHECK(state IN ('active','expired','released','converted')),
 PRIMARY KEY(case_id,generation)
);
CREATE UNIQUE INDEX one_active_checkout ON checkout_attempts(case_id) WHERE state='active';
CREATE INDEX booking_cases_artist_idx ON booking_cases(artist_id);
CREATE INDEX booking_cases_customer_idx ON booking_cases(customer_id);
CREATE INDEX reservations_artist_idx ON reservations(artist_id);
CREATE INDEX calendar_blocks_artist_idx ON calendar_blocks(artist_id);
CREATE TRIGGER case_immutable BEFORE UPDATE OR DELETE ON booking_cases FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
CREATE TRIGGER request_identity BEFORE UPDATE ON appointment_requests FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('case_id','artist_id','customer_id','mode','created_at');
CREATE TRIGGER reservation_identity BEFORE UPDATE ON reservations FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('case_id','artist_id','customer_id','mode','created_at');
CREATE TRIGGER checkout_identity BEFORE UPDATE ON checkout_attempts FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('case_id','generation','held_at','expires_at');
DO $setup$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['request_offers','offer_acceptances','accepted_terms','intake_answers','reference_assets'] LOOP
  EXECUTE format('CREATE TRIGGER immutable_record BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation()',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['booking_cases','appointment_requests','request_offers','offer_acceptances','intake_answers','reference_assets','accepted_terms','reservations','checkout_attempts'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 END LOOP;
END $setup$;
REVOKE ALL ON ALL TABLES IN SCHEMA root_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA root_private FROM PUBLIC;
COMMIT;
