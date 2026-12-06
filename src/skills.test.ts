import assert from "node:assert/strict";
import { computeGapPath, diffPaths, expandWithParents } from "./skills.js";

/** Assert Backend gap math and path-diff behavior still match the expected tree path. */
function runSkillsTests(): void {
  // PHP home stack vs Backend role: Node, Express, PostgreSQL, Docker, REST API
  const knownSkillIds = [1, 4, 5]; // PHP, Laravel, MySQL
  const backendSkillIds = [33, 49, 14, 13, 377];

  const expanded = expandWithParents(backendSkillIds);
  assert.ok(expanded.has(7), "JavaScript parent of Node.js");
  assert.ok(expanded.has(92), "SQL parent of PostgreSQL");
  assert.ok(expanded.has(221), "API parent of REST API");
  assert.ok(expanded.has(33));
  assert.ok(expanded.has(49));

  const path = computeGapPath(backendSkillIds, knownSkillIds);
  const names = path.map((step) => step.name);

  assert.deepEqual(names, [
    "JavaScript",
    "Node.js",
    "Express.js",
    "SQL",
    "PostgreSQL",
    "Docker",
    "API",
    "REST API",
  ]);

  assert.equal(path[0]?.reason, "Parent of Node.js");
  assert.equal(path[1]?.reason, "Required for goal");

  const changed = diffPaths(
    path.map((step) => step.id),
    computeGapPath([9, 26], knownSkillIds).map((step) => step.id),
  );
  assert.ok(changed.removed.includes("Node.js"));
  assert.ok(changed.added.includes("React.js") || changed.added.includes("TypeScript"));

  console.log("skills.test.ts: ok");
  console.log("Backend gap path:", names.join(" → "));
}

runSkillsTests();
