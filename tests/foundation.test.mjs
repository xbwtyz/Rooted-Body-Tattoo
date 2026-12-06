import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const required = [
  'README.md','AGENTS.md','docs/contributing/development-rules.md',
  'docs/contributing/security-privacy.md','docs/planning/roadmap.md',
  'docs/planning/architecture.md','docs/brand/direction.md',
  'docs/flows/booking.md','docs/flows/payments-and-email.md',
  'docs/operations/decisions.md','docs/development/checkpoints/current.md',
  'apps/web/README.md','apps/admin/README.md','apps/booking/README.md',
  'packages/ui/README.md','packages/config/README.md','packages/types/README.md',
  'packages/utils/README.md','supabase/README.md','supabase/migrations/README.md',
  'supabase/functions/README.md','supabase/seed.sql','public/README.md',
  '.gitignore','.env.example','package.json'
];
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
test('foundation files exist and are nonempty', () => {
  for (const path of required) assert.ok(read(path).trim(), path);
});
test('package is private and version is initial development version', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.private, true);
  assert.match(pkg.version, /^0\.1\.0-dev$/);
});
test('secret-file exclusions and empty environment example', () => {
  const rules = read('.gitignore').split(/\r?\n/);
  for (const rule of ['.env','.env.*','!.env.example','*.pem','*.key']) assert.ok(rules.includes(rule), rule);
  for (const line of read('.env.example').split(/\r?\n/)) assert.ok(!line.trim() || line.trim().startsWith('#'));
  assert.ok(!existsSync(new URL('../.env', import.meta.url)), 'Do not run scaffold CI with a real .env file');
});
test('database seed is comments only', () => {
  for (const line of read('supabase/seed.sql').split(/\r?\n/)) assert.ok(!line.trim() || line.trim().startsWith('--'));
});
