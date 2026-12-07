#!/usr/bin/env bash
set -euo pipefail
# Run after all existing bridge and Open Gate witnesses. No network or host port.
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' bridge-tls)" = none
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' bridge-tls)" = 0
q(){ docker exec -i bridge-tls psql -X -v ON_ERROR_STOP=1 -U postgres -d bridge_identity; }
printf '%s\n' 'DROP ROLE root_identity_runtime_login;' | q
q < supabase/proposals/first-light-runtime.sql
cat <<'SQL' | q
SET ROLE supabase_auth_admin;
INSERT INTO auth.sessions VALUES('20000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001',date_trunc('second',now())-interval '10 seconds',now()+interval '1 hour');
RESET ROLE;
SQL
# Previous browser tests may share the anchored limiter window. Isolate this
# fixture's counters after their persistent evidence has already been checked.
printf '%s\n' 'TRUNCATE root_login_guard.buckets;' | q
# Real unmodified tracked application build; no activation environment at build time.
NEXT_TELEMETRY_DISABLED=1 npm run build
docker cp package.json bridge-tls:/tmp/bridge/package.json
docker cp apps/web/next.config.ts bridge-tls:/tmp/bridge/apps/web/next.config.ts
docker cp apps/web/tsconfig.json bridge-tls:/tmp/bridge/apps/web/tsconfig.json
# Preserve Next's relative external dependency links in their original layout.
# Docker cp rejects links escaping the copied .next subtree even though the
# pinned node_modules tree is already installed at the correct destination.
# Stream only this build directory; verify every link stays inside the
# repository and resolves to an existing target both before and after transfer.
node --input-type=module <<'JS'
import { readdirSync,lstatSync,realpathSync } from "node:fs";
import { resolve,sep } from "node:path";
const root=realpathSync(".");
function visit(dir){
 for(const name of readdirSync(dir)){
  const p=resolve(dir,name),s=lstatSync(p);
  if(s.isSymbolicLink()){
   const target=realpathSync(p);
   if(!target.startsWith(root+sep))throw Error("BUILD_LINK_OUTSIDE_REPO");
  }else if(s.isDirectory())visit(p);
 }
}
visit("apps/web/.next");
JS
tar -C apps/web -cf - .next | docker exec -i bridge-tls tar -C /tmp/bridge/apps/web -xf -
docker exec bridge-tls /tmp/bridge-node --input-type=module -e '
import { readdirSync,lstatSync,realpathSync } from "node:fs";
import { resolve,sep } from "node:path";
const root=realpathSync("/tmp/bridge");let links=0;
function visit(dir){
 for(const name of readdirSync(dir)){
  const p=resolve(dir,name),s=lstatSync(p);
  if(s.isSymbolicLink()){
   if(!realpathSync(p).startsWith(root+sep))throw Error("BUILD_LINK_OUTSIDE_FIXTURE");
   links++;
  }else if(s.isDirectory())visit(p);
 }
}
visit("/tmp/bridge/apps/web/.next");
console.log("FIRST_LIGHT_BUILD_TRANSFER_OK",JSON.stringify({links}));
'
if test -d apps/web/public; then docker cp apps/web/public bridge-tls:/tmp/bridge/apps/web/public; fi
docker cp tests/database/first-light-preload.cjs bridge-tls:/tmp/bridge/tests/database/first-light-preload.cjs
docker cp tests/database/first-light-next.mjs bridge-tls:/tmp/bridge/tests/database/first-light-next.mjs
docker exec bridge-tls sh -c 'printf "\n127.0.0.1 first-light.vercel.app\n" >> /etc/hosts'
docker exec -d -w /tmp/bridge bridge-tls sh -c '
 export NEXT_TELEMETRY_DISABLED=1 VERCEL_ENV=preview ROOTED_AUTH_MODE=dev-approved ROOTED_AUTH_ACTIVATION=approved-dev-preview ROOTED_AUTH_APPROVED_ORIGIN=https://first-light.vercel.app ROOTED_SITE_ORIGIN=https://first-light.vercel.app ROOTED_PROJECT_REF=dotiwyybrvdvwdkmwylu ROOTED_AUTH_URL=https://dotiwyybrvdvwdkmwylu.supabase.co ROOTED_DB_HOST=db.dotiwyybrvdvwdkmwylu.supabase.co ROOTED_DB_USER=root_identity_runtime_login ROOTED_DB_NAME=postgres ROOTED_DB_PORT=5432 ROOTED_DB_PASSWORD="fixture only" ROOTED_AUTH_PUBLISHABLE=sb_publishable_fixture ROOTED_VAULT_RETENTION_MS=3600000 ROOTED_VAULT_ACTIVE_KEY=fixture
 export ROOTED_DB_CA="$(cat /tmp/bridge-ca.crt)"
 export ROOTED_VAULT_KEYS="$(/tmp/bridge-node -p "JSON.stringify({fixture:Buffer.alloc(32,5).toString(\"base64url\")})")"
 export ROOTED_LOGIN_GUARD_KEY="$(/tmp/bridge-node -p "Buffer.alloc(32,9).toString(\"base64url\")")"
 exec /tmp/bridge-node --experimental-strip-types --require /tmp/bridge/tests/database/first-light-preload.cjs node_modules/next/dist/bin/next start apps/web -H first-light.vercel.app -p 443 >/tmp/first-light-next.log 2>&1
'
# No raw request URLs, cookies, or credential values printed in witness.
docker exec -w /tmp/bridge bridge-tls /tmp/bridge-node tests/database/first-light-next.mjs
docker exec bridge-tls psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d bridge_identity -c "SELECT count(*) FROM root_private.identity_session_denials WHERE session_id='20000000-0000-4000-8000-000000000004'" | grep -x 1
echo FIRST_LIGHT_PERSISTENT_OK
