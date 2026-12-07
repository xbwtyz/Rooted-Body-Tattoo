#!/usr/bin/env bash
set -euo pipefail
# Never modify tracked manifests in the real checkout outside this disposable runner.
npm install --package-lock-only --ignore-scripts --save-exact --no-audit --no-fund pg@8.23.1 @supabase/supabase-js@2.120.0
npm install --package-lock-only --ignore-scripts --save-exact --save-dev --no-audit --no-fund @types/pg@8.23.1
npm ci --ignore-scripts --no-audit --no-fund
npm audit --audit-level=high
npm run typecheck
node --experimental-strip-types tests/database/living-bridge-driver.mjs
# Export complete candidate lock with a checksum and manageable log lines;
# no repository writes or credentials. Existing Seed Checks use original lock.
node --input-type=module <<'NODE'
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
for(const path of ['package.json','package-lock.json']){
 const b=readFileSync(path);const s=b.toString('base64');
 console.log('BRIDGE_LOCK_BEGIN '+path+' '+createHash('sha256').update(b).digest('hex')+' '+s.length);
 for(let i=0;i<s.length;i+=3000)console.log('BRIDGE_LOCK_CHUNK '+path+' '+i+' '+s.slice(i,i+3000));
 console.log('BRIDGE_LOCK_END '+path);
}
NODE
# Separate PostgreSQL container with no network or port mappings. Run the
# actual node driver inside it, with a fresh CI-only CA and TLS certificate.
tmp="$(mktemp -d)"
trap 'docker rm -fv bridge-tls >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=bridge-fixture-ca -keyout "$tmp/ca.key" -out "$tmp/ca.crt" >/dev/null 2>&1
openssl req -newkey rsa:2048 -nodes -subj /CN=127.0.0.1 -keyout "$tmp/server.key" -out "$tmp/server.csr" >/dev/null 2>&1
printf 'subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' > "$tmp/ext"
openssl x509 -req -in "$tmp/server.csr" -CA "$tmp/ca.crt" -CAkey "$tmp/ca.key" -CAcreateserial -days 1 -extfile "$tmp/ext" -out "$tmp/server.crt" >/dev/null 2>&1
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=wrong-fixture-ca -keyout "$tmp/wrong.key" -out "$tmp/wrong.crt" >/dev/null 2>&1
docker run -d --name bridge-tls --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' bridge-tls)" = none
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' bridge-tls)" = 0
for i in $(seq 1 40); do if docker exec bridge-tls pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi; sleep 1; done
docker exec bridge-tls pg_isready -h 127.0.0.1 -U postgres
docker cp "$tmp/server.key" bridge-tls:/tmp/bridge-server.key
docker cp "$tmp/server.crt" bridge-tls:/tmp/bridge-server.crt
docker cp "$tmp/ca.crt" bridge-tls:/tmp/bridge-ca.crt
docker cp "$tmp/wrong.crt" bridge-tls:/tmp/bridge-wrong-ca.crt
docker exec bridge-tls chown postgres:postgres /tmp/bridge-server.key /tmp/bridge-server.crt
docker exec bridge-tls chmod 600 /tmp/bridge-server.key
docker exec bridge-tls psql -X -U postgres -v ON_ERROR_STOP=1 -c "ALTER SYSTEM SET ssl_cert_file='/tmp/bridge-server.crt'"
docker exec bridge-tls psql -X -U postgres -v ON_ERROR_STOP=1 -c "ALTER SYSTEM SET ssl_key_file='/tmp/bridge-server.key'"
docker exec bridge-tls psql -X -U postgres -v ON_ERROR_STOP=1 -c "ALTER SYSTEM SET ssl=on"
docker exec bridge-tls psql -X -U postgres -v ON_ERROR_STOP=1 -c 'SELECT pg_reload_conf()'
docker exec bridge-tls psql -X -U postgres -v ON_ERROR_STOP=1 -c "CREATE ROLE root_identity_runtime_guarded NOLOGIN NOINHERIT NOBYPASSRLS; CREATE ROLE root_identity_runtime_login LOGIN NOINHERIT NOBYPASSRLS; GRANT root_identity_runtime_guarded TO root_identity_runtime_login WITH INHERIT FALSE, SET TRUE;"
# Copy only required code and installed libraries, never the environment.
docker cp "$(command -v node)" bridge-tls:/tmp/bridge-node
docker exec bridge-tls mkdir -p /tmp/bridge/apps/web /tmp/bridge/tests/database
docker cp apps/web/src bridge-tls:/tmp/bridge/apps/web/src
docker cp tests/database/living-bridge-driver.mjs bridge-tls:/tmp/bridge/tests/database/living-bridge-driver.mjs
docker cp node_modules bridge-tls:/tmp/bridge/node_modules
docker exec -w /tmp/bridge bridge-tls /tmp/bridge-node --experimental-strip-types tests/database/living-bridge-driver.mjs --tls
