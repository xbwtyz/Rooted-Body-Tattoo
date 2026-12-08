-- RN-01: private foundational relations; no hosted execution authorized.
BEGIN;
CREATE SCHEMA root_private;
REVOKE ALL ON SCHEMA root_private FROM PUBLIC;
SET LOCAL search_path = pg_catalog, root_private;
CREATE DOMAIN root_private.domain_id AS text CHECK (VALUE ~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$');
CREATE DOMAIN root_private.minor_units AS bigint CHECK (VALUE BETWEEN 0 AND 9007199254740991);
CREATE DOMAIN root_private.safe_revision AS bigint CHECK (VALUE BETWEEN 0 AND 9007199254740991);
CREATE DOMAIN root_private.minute_count AS bigint CHECK (VALUE BETWEEN 0 AND 9007199254740991);
CREATE DOMAIN root_private.slug AS text CHECK (length(VALUE)<=80 AND VALUE ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
CREATE DOMAIN root_private.instant AS timestamptz CHECK (isfinite(VALUE) AND VALUE = date_trunc('milliseconds',VALUE));
CREATE DOMAIN root_private.occupied_range AS tstzrange CHECK (
 NOT isempty(VALUE) AND NOT lower_inf(VALUE) AND NOT upper_inf(VALUE) AND
 isfinite(lower(VALUE)) AND isfinite(upper(VALUE)) AND lower_inc(VALUE) AND NOT upper_inc(VALUE)
 AND lower(VALUE)=date_trunc('milliseconds',lower(VALUE)) AND upper(VALUE)=date_trunc('milliseconds',upper(VALUE)));
CREATE TABLE root_private.accounts (
 id domain_id PRIMARY KEY, auth_subject uuid UNIQUE,
 status text NOT NULL CHECK(status IN ('invited','active','deactivated'))
);
CREATE TABLE root_private.account_roles (
 account_id domain_id REFERENCES accounts(id), role text CHECK(role IN ('management','artist','customer')),
 PRIMARY KEY(account_id,role)
);
CREATE TABLE root_private.artist_profiles (
 id domain_id PRIMARY KEY, account_id domain_id NOT NULL UNIQUE,
 role text NOT NULL DEFAULT 'artist' CHECK(role='artist'),
 engagement text NOT NULL CHECK(engagement IN ('resident','guest')),
 display_name text NOT NULL CHECK(btrim(display_name)<>''), biography text NOT NULL,
 published boolean NOT NULL,
 FOREIGN KEY(account_id,role) REFERENCES account_roles(account_id,role)
);
CREATE TABLE root_private.customers (
 id domain_id PRIMARY KEY, account_id domain_id UNIQUE,
 role text NOT NULL DEFAULT 'customer' CHECK(role='customer'),
 name text NOT NULL CHECK(btrim(name)<>''), email text NOT NULL CHECK(email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
 phone text,
 FOREIGN KEY(account_id,role) REFERENCES account_roles(account_id,role)
);
-- No automatic email-to-account linking. Invitations and provider auth are later work.
CREATE FUNCTION root_private.reject_history_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 RAISE EXCEPTION 'Immutable historical record' USING ERRCODE='23514';
END $fn$;
CREATE FUNCTION root_private.reject_identity_change() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE col text;
BEGIN
 FOREACH col IN ARRAY TG_ARGV LOOP
  IF to_jsonb(OLD)->col IS DISTINCT FROM to_jsonb(NEW)->col THEN
   RAISE EXCEPTION 'Immutable identity column: %', col USING ERRCODE='23514';
  END IF;
 END LOOP;
 RETURN NEW;
END $fn$;
CREATE TRIGGER account_identity BEFORE UPDATE ON accounts FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('id');
CREATE TRIGGER artist_identity BEFORE UPDATE ON artist_profiles FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('id','account_id');
CREATE TRIGGER customer_identity BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('id');
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE artist_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA root_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA root_private FROM PUBLIC;
COMMIT;
