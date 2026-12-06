import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { forbiddenPath, secretKinds } from "./secret-rules.mjs";

const tracked = execFileSync("git", ["ls-files", "-z"], { maxBuffer: 16 * 1024 * 1024 }).toString("utf8").split("\0").filter(Boolean);
let failures = 0;
for (const path of tracked) {
  if (forbiddenPath(path)) {
    console.error("Forbidden tracked secret path: " + JSON.stringify(path));
    failures++;
    continue;
  }
  const bytes = readFileSync(path);
  // Binary assets are not scanned as text. Secret patterns are heuristic.
  if (bytes.includes(0)) continue;
  for (const kind of secretKinds(bytes.toString("utf8"))) {
    console.error("Potential credential (" + kind + ") in " + JSON.stringify(path));
    failures++;
  }
}
if (failures) process.exitCode = 1;
else console.log("Tracked-file credential heuristic passed (" + tracked.length + " paths; no secret values printed)");
