import {
  DEMO_DEFAULT_SKILLS,
  getProfileById,
  getProfileByName,
  markStepComplete,
  markStepIncomplete,
  setAgentChat,
  setAgentPath,
  setLastPath,
  upsertProfile,
  type AgentChatBubble,
  type KnownSkill,
  type SkillLevel,
  type UpsertProfileInput,
  type UserProfile,
  isSkillLevel,
} from "./db.js";
import {
  getGoalPreset,
  isGoalType,
  resolveGoal,
  type GoalInput,
  type GoalType,
} from "./goals.js";
import {
  computeGapPath,
  diffPaths,
  getSkill,
  type PathDiff,
  type PathStep,
} from "./skills.js";

export type LearningPath = {
  steps: PathStep[];
  tree_steps: PathStep[];
  agent_adjusted: boolean;
  current: PathStep | null;
  next: PathStep | null;
  completed_skill_ids: number[];
  change: PathDiff | null;
};

/** Build the ordered path, current/next steps, and change summary for a profile. */
export function buildLearningPath(
  profile: UserProfile,
  options: { recordPath?: boolean } = {},
): LearningPath {
  const treeSteps = computeGapPath(
    profile.goal.skill_ids,
    profile.skills.map((skill) => skill.skill_id),
  );
  const steps = profile.agent_path_skill_ids.length
    ? stepsFromSkillIds(profile.agent_path_skill_ids, treeSteps)
    : treeSteps;
  const agentAdjusted = profile.agent_path_skill_ids.length > 0;

  const completed = new Set(profile.completed_skill_ids);
  const pathIds = steps.map((step) => step.id);
  const completedOnPath = pathIds.filter((id) => completed.has(id));
  const pending = steps.filter((step) => !completed.has(step.id));
  const change = describePathChange(profile.last_path_skill_ids, pathIds);

  if (options.recordPath !== false) {
    setLastPath(profile.id, pathIds);
  }

  return {
    steps,
    tree_steps: treeSteps,
    agent_adjusted: agentAdjusted,
    current: pending[0] ?? null,
    next: pending[1] ?? null,
    completed_skill_ids: completedOnPath,
    change,
  };
}

/** Persist an agent-adjusted path and append the exchange to chat history. */
export function persistAgentAdjustment(input: {
  name: string;
  prompt: string;
  reply: string;
  adjusted: boolean;
  skill_ids: number[];
}): {
  profile: UserProfile;
  path: LearningPath;
} {
  const profile = getProfileByName(input.name);
  if (!profile) throw new Error("Profile not found");

  if (input.adjusted && input.skill_ids.length > 0) {
    setAgentPath(profile.id, input.skill_ids);
    setLastPath(profile.id, input.skill_ids);
  }

  const chat: AgentChatBubble[] = [
    ...profile.agent_chat,
    { role: "user", text: input.prompt },
    {
      role: "agent",
      text: input.reply,
      ...(input.adjusted ? { success: true } : {}),
    },
  ];
  setAgentChat(profile.id, chat);

  const updated = getProfileById(profile.id);
  if (!updated) throw new Error("Profile not found");
  const path = buildLearningPath(updated, { recordPath: false });
  return { profile: updated, path };
}

/** Build PathStep objects for skill ids, reusing tree-path reasons when possible. */
function stepsFromSkillIds(ids: number[], treePath: PathStep[]): PathStep[] {
  const byId = new Map(treePath.map((step) => [step.id, step]));
  const steps: PathStep[] = [];

  for (const id of ids) {
    const existing = byId.get(id);
    if (existing) {
      steps.push(existing);
      continue;
    }
    const skill = getSkill(id);
    if (!skill) continue;
    steps.push({ ...skill, reason: "Suggested by the agent" });
  }

  return steps;
}

/** Validate a save request, persist the profile, and return the new path. */
export function saveProfileAndPath(body: unknown): {
  profile: UserProfile;
  path: LearningPath;
} {
  const input = parseUpsertBody(body);
  const previous = getProfileByName(input.name);
  const profile = upsertProfile(input);

  // Keep the previous path snapshot so a goal change can be summarized.
  if (previous) {
    profile.last_path_skill_ids = previous.last_path_skill_ids;
  }

  const path = buildLearningPath(profile);
  const refreshed = getProfileById(profile.id);
  return { profile: refreshed ?? profile, path };
}

/** Load a saved profile with its current path without rewriting last_path. */
export function loadProfilePath(name: string): {
  profile: UserProfile;
  path: LearningPath;
} | null {
  const profile = getProfileByName(name);
  if (!profile) return null;

  const path = buildLearningPath(profile, { recordPath: false });
  return { profile, path };
}

/** Mark a skill done on a named profile and return the updated path. */
export function completeStep(name: string, skillId: number): {
  profile: UserProfile;
  path: LearningPath;
} {
  const profile = getProfileByName(name);
  if (!profile) throw new Error("Profile not found");
  if (!getSkill(skillId)) throw new Error(`Unknown skill id: ${skillId}`);

  const updated = markStepComplete(profile.id, skillId);
  const path = buildLearningPath(updated, { recordPath: false });
  return { profile: updated, path };
}

/** Clear a completed mark on a named profile and return the updated path. */
export function incompleteStep(name: string, skillId: number): {
  profile: UserProfile;
  path: LearningPath;
} {
  const profile = getProfileByName(name);
  if (!profile) throw new Error("Profile not found");

  const updated = markStepIncomplete(profile.id, skillId);
  const path = buildLearningPath(updated, { recordPath: false });
  return { profile: updated, path };
}

/** Compare previous and next path ids into a UI-facing change object. */
function describePathChange(previousIds: number[], pathIds: number[]): PathDiff | null {
  if (previousIds.length > 0) {
    return diffPaths(previousIds, pathIds);
  }

  if (pathIds.length === 0) return null;

  const added = pathIds.map((id) => getSkill(id)?.name ?? String(id));
  return {
    added,
    removed: [],
    summary: `Path change: added ${added.join(", ")}.`,
  };
}

/** Parse and validate a POST /api/profiles body. */
function parseUpsertBody(body: unknown): UpsertProfileInput {
  if (!body || typeof body !== "object") {
    throw new Error("Request body must be a JSON object");
  }

  const record = body as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (!name) throw new Error("name is required");

  return {
    name,
    skills: parseSkills(record.skills),
    goal: parseGoal(record.goal),
  };
}

/** Parse known skills, falling back to the PHP demo stack when omitted. */
function parseSkills(value: unknown): KnownSkill[] {
  if (value === undefined || value === null) {
    return [...DEMO_DEFAULT_SKILLS];
  }
  if (!Array.isArray(value)) {
    throw new Error("skills must be an array");
  }

  return value.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw new Error(`skills[${index}] must be an object`);
    }

    const row = item as Record<string, unknown>;
    const skillId = Number(row.skill_id);
    if (!Number.isInteger(skillId) || !getSkill(skillId)) {
      throw new Error(`skills[${index}].skill_id is invalid`);
    }
    if (!isSkillLevel(row.level)) {
      throw new Error(`skills[${index}].level must be learning, comfortable, or strong`);
    }

    const years = Number(row.years ?? 0);
    if (!Number.isFinite(years) || years < 0) {
      throw new Error(`skills[${index}].years must be a non-negative number`);
    }

    return { skill_id: skillId, level: row.level as SkillLevel, years };
  });
}

/** Parse a goal object or fall back to the Backend preset. */
function parseGoal(value: unknown): UpsertProfileInput["goal"] {
  if (!value || typeof value !== "object") {
    const preset = getGoalPreset("backend");
    if (!preset) throw new Error("Default Backend preset is missing from goals.json");

    return {
      type: preset.type,
      name: preset.name,
      preset_id: preset.id,
      skill_ids: [...preset.skill_ids],
    };
  }

  const row = value as Record<string, unknown>;
  const goalInput: GoalInput = {
    type: (row.type as GoalType) ?? "role",
    name: typeof row.name === "string" ? row.name : null,
    skill_ids: Array.isArray(row.skill_ids)
      ? row.skill_ids.map((id) => Number(id))
      : [],
    preset_id: typeof row.preset_id === "string" ? row.preset_id : null,
  };

  if (!goalInput.preset_id && !isGoalType(goalInput.type)) {
    throw new Error("goal.type must be role, project, or new_stack");
  }

  const resolved = resolveGoal(goalInput);
  for (const id of resolved.skill_ids) {
    if (!getSkill(id)) throw new Error(`Unknown goal skill id: ${id}`);
  }

  return {
    type: resolved.type,
    name: resolved.name ?? null,
    preset_id: resolved.preset_id ?? null,
    skill_ids: resolved.skill_ids,
  };
}
