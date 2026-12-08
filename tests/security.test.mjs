import { test } from "node:test";
import assert from "node:assert/strict";
import { forbiddenPath, secretKinds } from "../scripts/secret-rules.mjs";

test("secret path guard rejects nested environment and key files", () => {
  for (const path of [".env", "apps/web/.env.local", "private/identity.pem", "secrets/key.p12"]) assert.ok(forbiddenPath(path));
  assert.equal(forbiddenPath(".env.example"), false);
  assert.equal(forbiddenPath("apps/web/src/app/page.tsx"), false);
});
test("credential heuristic identifies synthetic secret shapes", () => {
  const samples = [
    ["stripe-secret", "sk_" + "test_" + "x".repeat(24)],
    ["stripe-webhook", "wh" + "sec_" + "x".repeat(24)],
    ["github-token", "gh" + "p_" + "x".repeat(36)],
    ["private-key", "-----BEGIN " + "PRIVATE KEY-----"],
    ["supabase-secret", "sb_" + "secret_" + "x".repeat(24)],
    ["resend-key", "re_" + "x".repeat(8) + "_" + "x".repeat(20)],
    ["google-api-key", "AI" + "za" + "x".repeat(35)],
    ["aws-access-key", "AK" + "IA" + "X".repeat(16)],
  ];
  for (const [kind, value] of samples) assert.ok(secretKinds(value).includes(kind), kind);
  assert.deepEqual(secretKinds("ordinary text and public configuration placeholders"), []);
});
