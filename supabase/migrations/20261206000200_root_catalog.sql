-- RN-02: versioned artist catalog, schedules and policy records.
BEGIN;
SET LOCAL search_path = pg_catalog, root_private;
CREATE TABLE root_private.artist_slugs (
 slug slug PRIMARY KEY, artist_id domain_id NOT NULL REFERENCES artist_profiles(id),
 UNIQUE(artist_id,slug)
);
CREATE TABLE root_private.artist_settings (
 artist_id domain_id REFERENCES artist_profiles(id), revision domain_id,
 booking_mode text NOT NULL CHECK(booking_mode IN ('instant','approval','both')),
 public_pricing boolean NOT NULL, starting_price minor_units,
 deposit_kind text, deposit_amount minor_units, deposit_basis_points integer,
 current_slug slug NOT NULL,
 PRIMARY KEY(artist_id,revision),
 FOREIGN KEY(artist_id,current_slug) REFERENCES artist_slugs(artist_id,slug),
 CHECK ((deposit_kind IS NULL AND deposit_amount IS NULL AND deposit_basis_points IS NULL)
 OR (deposit_kind IS NOT DISTINCT FROM 'amount' AND deposit_amount IS NOT NULL AND deposit_basis_points IS NULL)
 OR (deposit_kind IS NOT DISTINCT FROM 'percentage' AND deposit_amount IS NULL AND deposit_basis_points IS NOT NULL AND deposit_basis_points BETWEEN 0 AND 10000))
);
CREATE TABLE root_private.calendar_revisions (
 artist_id domain_id REFERENCES artist_profiles(id), revision domain_id,
 time_zone text NOT NULL CHECK(btrim(time_zone)<>''), custom_min minute_count, custom_max minute_count, custom_increment minute_count,
 start_increment integer NOT NULL CHECK(start_increment BETWEEN 1 AND 1440),
 buffer_before minute_count NOT NULL, buffer_after minute_count NOT NULL,
 minimum_notice minute_count NOT NULL, booking_horizon minute_count NOT NULL,
 sealed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(artist_id,revision),
 UNIQUE(artist_id,revision,sealed),
 CHECK(minimum_notice<=booking_horizon),
 CHECK ((custom_min IS NULL AND custom_max IS NULL AND custom_increment IS NULL) OR
 (custom_min IS NOT NULL AND custom_max IS NOT NULL AND custom_increment IS NOT NULL AND custom_min>0 AND custom_max>=custom_min AND custom_increment>0))
);
CREATE TABLE root_private.weekly_windows (
 artist_id domain_id, revision domain_id, weekday integer CHECK(weekday BETWEEN 0 AND 6),
 start_minute integer CHECK(start_minute BETWEEN 0 AND 1439), end_minute integer NOT NULL CHECK(end_minute BETWEEN 1 AND 1440),
 PRIMARY KEY(artist_id,revision,weekday,start_minute), FOREIGN KEY(artist_id,revision) REFERENCES calendar_revisions(artist_id,revision),
 CHECK(start_minute<end_minute)
);
CREATE TABLE root_private.date_exceptions (
 artist_id domain_id, revision domain_id, local_date date CHECK(isfinite(local_date)),
 PRIMARY KEY(artist_id,revision,local_date), FOREIGN KEY(artist_id,revision) REFERENCES calendar_revisions(artist_id,revision)
);
CREATE TABLE root_private.exception_windows (
 artist_id domain_id, revision domain_id, local_date date,
 start_minute integer CHECK(start_minute BETWEEN 0 AND 1439), end_minute integer NOT NULL CHECK(end_minute BETWEEN 1 AND 1440),
 PRIMARY KEY(artist_id,revision,local_date,start_minute),
 FOREIGN KEY(artist_id,revision,local_date) REFERENCES date_exceptions(artist_id,revision,local_date), CHECK(start_minute<end_minute)
);
CREATE TABLE root_private.calendar_blocks (
 id domain_id PRIMARY KEY, artist_id domain_id NOT NULL REFERENCES artist_profiles(id),
 kind text NOT NULL CHECK(kind IN ('personal','external-busy')), occupied occupied_range NOT NULL,
 source_id domain_id, UNIQUE(artist_id,source_id),
 CHECK(kind='external-busy' OR source_id IS NULL)
);
CREATE TABLE root_private.artist_current (
 artist_id domain_id PRIMARY KEY REFERENCES artist_profiles(id), settings_revision domain_id NOT NULL, calendar_revision domain_id NOT NULL,
 calendar_sealed boolean NOT NULL DEFAULT true CHECK(calendar_sealed),
 FOREIGN KEY(artist_id,settings_revision) REFERENCES artist_settings(artist_id,revision),
 FOREIGN KEY(artist_id,calendar_revision,calendar_sealed) REFERENCES calendar_revisions(artist_id,revision,sealed)
);
CREATE TABLE root_private.offerings (
 id domain_id PRIMARY KEY, artist_id domain_id NOT NULL REFERENCES artist_profiles(id), UNIQUE(artist_id,id)
);
CREATE TABLE root_private.offering_slugs (
 artist_id domain_id, slug slug, offering_id domain_id NOT NULL,
 PRIMARY KEY(artist_id,slug), UNIQUE(artist_id,offering_id,slug),
 FOREIGN KEY(artist_id,offering_id) REFERENCES offerings(artist_id,id)
);
CREATE TABLE root_private.offering_versions (
 artist_id domain_id, offering_id domain_id, revision domain_id,
 current_slug slug NOT NULL, name text NOT NULL CHECK(btrim(name)<>''), description text NOT NULL,
 published boolean NOT NULL, enabled boolean NOT NULL,
 booking_mode text CHECK(booking_mode IN ('instant','approval','both')),
 kind text NOT NULL CHECK(kind IN ('defined','custom')),
 duration_minutes minute_count, fixed_price minor_units, hourly_rate minor_units,
 PRIMARY KEY(artist_id,offering_id,revision),
 FOREIGN KEY(artist_id,offering_id,current_slug) REFERENCES offering_slugs(artist_id,offering_id,slug),
 CHECK((kind='defined' AND duration_minutes IS NOT NULL AND duration_minutes>0 AND fixed_price IS NOT NULL AND hourly_rate IS NULL)
 OR (kind='custom' AND duration_minutes IS NULL AND fixed_price IS NULL AND hourly_rate IS NOT NULL))
);
CREATE TABLE root_private.offering_current (
 artist_id domain_id, offering_id domain_id, revision domain_id NOT NULL,
 PRIMARY KEY(artist_id,offering_id), FOREIGN KEY(artist_id,offering_id,revision) REFERENCES offering_versions(artist_id,offering_id,revision)
);
CREATE TABLE root_private.studio_policy_versions (
 revision domain_id PRIMARY KEY, cancellation_notice minute_count NOT NULL, reschedule_notice minute_count NOT NULL,
 policy_document jsonb NOT NULL CHECK(jsonb_typeof(policy_document)='object'),
 created_at instant NOT NULL
);
CREATE TABLE root_private.artist_policy_versions (
 artist_id domain_id REFERENCES artist_profiles(id), revision domain_id, studio_revision domain_id NOT NULL REFERENCES studio_policy_versions(revision),
 cancellation_mode text NOT NULL CHECK(cancellation_mode IN ('disabled','review','automatic')),
 reschedule_mode text NOT NULL CHECK(reschedule_mode IN ('disabled','review','automatic')),
 policy_document jsonb NOT NULL CHECK(jsonb_typeof(policy_document)='object'),
 PRIMARY KEY(artist_id,revision), UNIQUE(artist_id,revision,studio_revision)
);
CREATE TABLE root_private.intake_versions (
 artist_id domain_id REFERENCES artist_profiles(id), revision domain_id,
 definition jsonb NOT NULL CHECK(jsonb_typeof(definition)='object'),
 PRIMARY KEY(artist_id,revision)
);
-- Versioned intake payload is validated by the existing intake engine before trusted adapter writes.
-- Policy floor/required-field semantics are not inferred by SQL; later command layer must validate.
-- Schedule children can only be inserted into an unsealed revision. The same parent lock serializes sealing.
CREATE FUNCTION root_private.calendar_child_insert() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,root_private AS $fn$
DECLARE locked boolean;
BEGIN
 SELECT sealed INTO STRICT locked FROM root_private.calendar_revisions
 WHERE artist_id=NEW.artist_id AND revision=NEW.revision FOR UPDATE;
 IF locked THEN RAISE EXCEPTION 'Calendar revision sealed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $fn$;
CREATE FUNCTION root_private.calendar_seal_only() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,root_private AS $fn$
BEGIN
 IF OLD.sealed OR NOT NEW.sealed OR (to_jsonb(OLD)-'sealed') IS DISTINCT FROM (to_jsonb(NEW)-'sealed') THEN
  RAISE EXCEPTION 'Calendar revisions may only be sealed' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=NEW.time_zone) THEN
  RAISE EXCEPTION 'Unknown calendar timezone' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER calendar_seal BEFORE UPDATE ON calendar_revisions FOR EACH ROW EXECUTE FUNCTION root_private.calendar_seal_only();
CREATE TRIGGER calendar_no_delete BEFORE DELETE ON calendar_revisions FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
CREATE FUNCTION root_private.calendar_initial_draft() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 IF NEW.sealed THEN RAISE EXCEPTION 'Calendar must begin as draft' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER calendar_initial BEFORE INSERT ON calendar_revisions FOR EACH ROW EXECUTE FUNCTION root_private.calendar_initial_draft();
DO $setup$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['weekly_windows','date_exceptions','exception_windows'] LOOP
  EXECUTE format('CREATE TRIGGER child_insert BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION root_private.calendar_child_insert()',t);
  EXECUTE format('CREATE TRIGGER immutable_child BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation()',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['artist_slugs','artist_settings','offering_slugs','offering_versions','studio_policy_versions','artist_policy_versions','intake_versions'] LOOP
  EXECUTE format('CREATE TRIGGER immutable_version BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation()',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['artist_slugs','artist_settings','calendar_revisions','weekly_windows','date_exceptions','exception_windows','calendar_blocks','artist_current','offerings','offering_slugs','offering_versions','offering_current','studio_policy_versions','artist_policy_versions','intake_versions'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 END LOOP;
END $setup$;
CREATE TRIGGER offering_identity BEFORE UPDATE ON offerings FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('id','artist_id');
CREATE TRIGGER block_identity BEFORE UPDATE ON calendar_blocks FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('id','artist_id');
CREATE TRIGGER artist_pointer_identity BEFORE UPDATE ON artist_current FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('artist_id');
CREATE TRIGGER offering_pointer_identity BEFORE UPDATE ON offering_current FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('artist_id','offering_id');
REVOKE ALL ON ALL TABLES IN SCHEMA root_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA root_private FROM PUBLIC;
COMMIT;
