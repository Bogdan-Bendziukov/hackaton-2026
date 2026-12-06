import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type GoalType = "role" | "project" | "new_stack";

export type GoalPreset = {
  id: string;
  name: string;
  type: GoalType;
  skill_ids: number[];
};

export type GoalInput = {
  type: GoalType;
  name?: string | null;
  skill_ids: number[];
  preset_id?: string | null;
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GOAL_TYPES = ["role", "project", "new_stack"] as const;

let presets: GoalPreset[] | null = null;

/** Load goals.json presets into memory (re-read so edits show up without a full restart). */
export function loadGoals(goalsPath = join(ROOT, "goals.json")): GoalPreset[] {
  presets = JSON.parse(readFileSync(goalsPath, "utf8")) as GoalPreset[];
  return presets;
}

/** Look up one goal preset by id. */
export function getGoalPreset(id: string): GoalPreset | undefined {
  return loadGoals().find((goal) => goal.id === id);
}

/** Resolve a preset_id or a custom skill list into a concrete goal. */
export function resolveGoal(input: GoalInput): GoalInput {
  if (input.preset_id) {
    const preset = getGoalPreset(input.preset_id);
    if (!preset) {
      throw new Error(`Unknown goal preset: ${input.preset_id}`);
    }

    return {
      type: preset.type,
      name: preset.name,
      skill_ids: [...preset.skill_ids],
      preset_id: preset.id,
    };
  }

  if (!Array.isArray(input.skill_ids) || input.skill_ids.length === 0) {
    throw new Error("Goal must include at least one skill_id (or a preset_id)");
  }

  return {
    type: input.type,
    name: input.name ?? null,
    skill_ids: [...input.skill_ids],
    preset_id: null,
  };
}

/** Return true when value is a supported goal type. */
export function isGoalType(value: unknown): value is GoalType {
  return typeof value === "string" && (GOAL_TYPES as readonly string[]).includes(value);
}
