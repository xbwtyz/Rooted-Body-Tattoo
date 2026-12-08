export function forbiddenPath(path) {
  const base = path.split("/").at(-1);
  return (base === ".env" || (base.startsWith(".env.") && base !== ".env.example") || /\.(?:pem|key|p12|pfx)$/i.test(base));
}

export function secretKinds(content) {
  const patterns = [
    ["private-key", /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
    ["stripe-secret", /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/],
    ["stripe-webhook", /\bwhsec_[A-Za-z0-9]{16,}\b/],
    ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/],
    ["resend-key", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{12,}\b/],
    ["supabase-secret", /\bsb_secret_[A-Za-z0-9_-]{20,}\b/],
    ["google-api-key", /\bAIza[0-9A-Za-z_-]{35}\b/],
    ["aws-access-key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ];
  return patterns.filter(([, pattern]) => pattern.test(content)).map(([kind]) => kind);
}
