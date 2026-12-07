import express from "express";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { adjustLearningPath } from "./agent.js";
import { getDb } from "./db.js";
import { loadGoals } from "./goals.js";
import {
  completeStep,
  incompleteStep,
  loadProfilePath,
  persistAgentAdjustment,
  saveProfileAndPath,
} from "./path.js";
import { listSkills, loadSkills } from "./skills.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 3000;

/** Load KEY=VALUE pairs from .env into process.env when the file exists. */
function loadEnvFile(envPath = join(ROOT, ".env")): void {
  if (!existsSync(envPath)) return;
  const text = readFileSync(envPath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile();

getDb();
loadSkills();
loadGoals();

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(join(ROOT, "public")));

/** Turn unknown thrown values into a safe error string for JSON responses. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/skills", (_req, res) => {
  res.json({ skills: listSkills() });
});

app.get("/api/goals", (_req, res) => {
  res.json({ goals: loadGoals() });
});

app.post("/api/profiles", (req, res) => {
  try {
    const result = saveProfileAndPath(req.body);
    res.status(201).json(result);
  } catch (error) {
    res.status(400).json({ error: errorMessage(error) });
  }
});

app.get("/api/profiles/:name", (req, res) => {
  const result = loadProfilePath(req.params.name);
  if (!result) {
    res.status(404).json({ error: "Profile not found" });
    return;
  }
  res.json(result);
});

app.get("/api/profiles/:name/path", (req, res) => {
  const result = loadProfilePath(req.params.name);
  if (!result) {
    res.status(404).json({ error: "Profile not found" });
    return;
  }
  res.json({ path: result.path });
});

app.post("/api/profiles/:name/complete", (req, res) => {
  try {
    const skillId = Number(req.body?.skill_id);
    if (!Number.isInteger(skillId)) {
      res.status(400).json({ error: "skill_id is required" });
      return;
    }

    const result = completeStep(req.params.name, skillId);
    res.json(result);
  } catch (error) {
    const message = errorMessage(error);
    const status = message === "Profile not found" ? 404 : 400;
    res.status(status).json({ error: message });
  }
});

app.delete("/api/profiles/:name/complete/:skillId", (req, res) => {
  try {
    const skillId = Number(req.params.skillId);
    if (!Number.isInteger(skillId)) {
      res.status(400).json({ error: "skillId must be an integer" });
      return;
    }

    const result = incompleteStep(req.params.name, skillId);
    res.json(result);
  } catch (error) {
    const message = errorMessage(error);
    const status = message === "Profile not found" ? 404 : 400;
    res.status(status).json({ error: message });
  }
});

app.post("/api/agent", async (req, res) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const prompt =
      typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
    if (!name) {
      res.status(400).json({ error: "name is required" });
      return;
    }
    if (!prompt) {
      res.status(400).json({ error: "prompt is required" });
      return;
    }

    const loaded = loadProfilePath(name);
    if (!loaded) {
      res.status(404).json({ error: "Profile not found" });
      return;
    }

    const treePath = loaded.path.tree_steps.length
      ? loaded.path.tree_steps
      : loaded.path.steps;

    const result = await adjustLearningPath({
      prompt,
      tree_path: treePath,
      known_skill_ids: loaded.profile.skills.map((skill) => skill.skill_id),
    });

    const saved = persistAgentAdjustment({
      name,
      prompt,
      reply: result.reply,
      adjusted: result.adjusted,
      skill_ids: result.skill_ids,
    });

    res.json({
      ...result,
      steps: saved.path.steps,
      skill_ids: saved.path.steps.map((step) => step.id),
      path: saved.path,
      profile: saved.profile,
    });
  } catch (error) {
    res.status(500).json({ error: errorMessage(error) });
  }
});

app.listen(PORT, () => {
  console.log(`Learning path server at http://localhost:${PORT}`);
});
