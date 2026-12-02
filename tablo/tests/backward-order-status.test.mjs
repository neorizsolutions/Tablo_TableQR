import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const dashboardPath = path.resolve("src/routes/dashboard.tsx");
const apiPath = path.resolve("src/services/api.ts");
const hooksPath = path.resolve("src/hooks/use-orders.ts");

const dashboardSource = fs.readFileSync(dashboardPath, "utf8");
const apiSource = fs.readFileSync(apiPath, "utf8");
const hooksSource = fs.readFileSync(hooksPath, "utf8");

test("dashboard OrderCard defines allowed backward transitions only for preparing, ready, and served", () => {
  assert.match(dashboardSource, /preparing:\s*\["accepted"\]/);
  assert.match(dashboardSource, /ready:\s*\["preparing",\s*"accepted"\]/);
  assert.match(dashboardSource, /served:\s*\["ready",\s*"preparing",\s*"accepted"\]/);
  assert.doesNotMatch(dashboardSource, /accepted:\s*\["placed"\]/);
});

test("dashboard OrderCard renders Change status menu, clear Move back to labels, forward button, and cursor-pointer", () => {
  assert.match(dashboardSource, /Change status/);
  assert.match(dashboardSource, /Move back to \{labels\[target\]\}/);
  assert.match(dashboardSource, /Mark as \{labels\[next\]\}/);
  assert.match(dashboardSource, /cursor-pointer/);
});

test("api and order hooks send concurrency fields and refresh connected screens immediately", () => {
  assert.match(apiSource, /expectedCurrentStatus/);
  assert.match(apiSource, /expectedUpdatedAtUtc/);
  assert.match(hooksSource, /queryClient\.invalidateQueries\(\{\s*queryKey:\s*\["service-desk"\]\s*\}\)/);
  assert.match(hooksSource, /queryClient\.invalidateQueries\(\{\s*queryKey:\s*\["tables"\]\s*\}\)/);
});
