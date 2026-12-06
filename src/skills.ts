import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type Skill = {
  id: number;
  name: string;
  parent_id: number | null;
};

export type PathStep = Skill & {
  reason: string;
};

export type PathDiff = {
  added: string[];
  removed: string[];
  summary: string;
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

let skillsById: Map<number, Skill> | null = null;

/** Load skills.json into a cached id → skill map. */
export function loadSkills(skillsPath = join(ROOT, "skills.json")): Map<number, Skill> {
  if (skillsById) return skillsById;

  const raw = JSON.parse(readFileSync(skillsPath, "utf8")) as Skill[];
  skillsById = new Map(raw.map((skill) => [skill.id, skill]));
  return skillsById;
}

/** Return one skill by id, or undefined if missing. */
export function getSkill(id: number): Skill | undefined {
  return loadSkills().get(id);
}

/** Return every skill sorted by name for search UIs. */
export function listSkills(): Skill[] {
  return [...loadSkills().values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Walk parent_id links from a skill up to the root (skill first, root last). */
export function ancestorsIncludingSelf(skillId: number, tree = loadSkills()): Skill[] {
  const chain: Skill[] = [];
  let current: number | null = skillId;
  const seen = new Set<number>();

  while (current != null) {
    if (seen.has(current)) break;
    seen.add(current);

    const skill = tree.get(current);
    if (!skill) break;

    chain.push(skill);
    current = skill.parent_id;
  }

  return chain;
}

/** Expand goal skill ids with every ancestor on the tree. */
export function expandWithParents(requiredIds: number[], tree = loadSkills()): Set<number> {
  const expanded = new Set<number>();
  for (const id of requiredIds) {
    for (const skill of ancestorsIncludingSelf(id, tree)) {
      expanded.add(skill.id);
    }
  }
  return expanded;
}

/**
 * Compute the learning gap: required skills (+ parents) minus known skills,
 * ordered parent-first along the goal skill list.
 */
export function computeGapPath(
  requiredIds: number[],
  knownIds: Iterable<number>,
  tree = loadSkills(),
): PathStep[] {
  const gap = expandWithParents(requiredIds, tree);
  for (const id of knownIds) {
    gap.delete(id);
  }

  const requiredSet = new Set(requiredIds);
  const steps: PathStep[] = [];
  const emitted = new Set<number>();

  /** Emit a skill and its missing parents once, parent-first. */
  const emitChain = (skillId: number) => {
    const chain = ancestorsIncludingSelf(skillId, tree)
      .filter((skill) => gap.has(skill.id))
      .reverse();

    for (const skill of chain) {
      if (emitted.has(skill.id)) continue;
      emitted.add(skill.id);

      if (requiredSet.has(skill.id)) {
        steps.push({ ...skill, reason: "Required for goal" });
        continue;
      }

      const child = findDirectChildInGap(skill.id, gap, tree);
      const reason = child ? `Parent of ${child.name}` : "Prerequisite from skill tree";
      steps.push({ ...skill, reason });
    }
  };

  for (const id of requiredIds) {
    emitChain(id);
  }

  for (const id of gap) {
    if (!emitted.has(id)) emitChain(id);
  }

  return steps;
}

/** Find a gap skill whose direct parent is parentId (for step reason text). */
function findDirectChildInGap(
  parentId: number,
  gap: Set<number>,
  tree: Map<number, Skill>,
): Skill | undefined {
  for (const id of gap) {
    const skill = tree.get(id);
    if (skill?.parent_id === parentId) return skill;
  }
  return undefined;
}

/** Summarize which skill names were added or removed between two paths. */
export function diffPaths(previousIds: number[], nextIds: number[], tree = loadSkills()): PathDiff {
  const previousIdSet = new Set(previousIds);
  const nextIdSet = new Set(nextIds);

  const added = nextIds
    .filter((id) => !previousIdSet.has(id))
    .map((id) => tree.get(id)?.name ?? String(id));
  const removed = previousIds
    .filter((id) => !nextIdSet.has(id))
    .map((id) => tree.get(id)?.name ?? String(id));

  if (added.length === 0 && removed.length === 0) {
    return { added, removed, summary: "Path unchanged." };
  }

  const parts: string[] = [];
  if (added.length > 0) parts.push(`added ${added.join(", ")}`);
  if (removed.length > 0) parts.push(`removed ${removed.join(", ")}`);

  return { added, removed, summary: `Path change: ${parts.join("; ")}.` };
}
