import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { GoalType } from "./goals.js";

export type SkillLevel = "learning" | "comfortable" | "strong";

export type KnownSkill = {
  skill_id: number;
  level: SkillLevel;
  years: number;
};

export type AgentChatBubble = {
  role: "user" | "agent";
  text: string;
  success?: boolean;
};

export type UserRow = {
  id: number;
  name: string;
  goal_type: GoalType;
  goal_name: string | null;
  goal_preset_id: string | null;
  last_path_json: string | null;
  agent_path_json: string | null;
  agent_chat_json: string | null;
  created_at: string;
  updated_at: string;
};

export type UserProfile = {
  id: number;
  name: string;
  skills: KnownSkill[];
  goal: {
    type: GoalType;
    name: string | null;
    preset_id: string | null;
    skill_ids: number[];
  };
  completed_skill_ids: number[];
  last_path_skill_ids: number[];
  agent_path_skill_ids: number[];
  agent_chat: AgentChatBubble[];
  created_at: string;
  updated_at: string;
};

export type UpsertProfileInput = {
  name: string;
  skills: KnownSkill[];
  goal: {
    type: GoalType;
    name?: string | null;
    preset_id?: string | null;
    skill_ids: number[];
  };
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_DB_PATH = join(ROOT, "data", "app.db");
const SKILL_LEVELS = ["learning", "comfortable", "strong"] as const;

/** Demo defaults: PHP home stack so a Backend goal shows a clear gap. */
export const DEMO_DEFAULT_SKILLS: KnownSkill[] = [
  { skill_id: 1, level: "strong", years: 5 },
  { skill_id: 4, level: "comfortable", years: 3 },
  { skill_id: 5, level: "comfortable", years: 4 },
];

let db: Database.Database | null = null;

/** Open (or create) the SQLite database and ensure tables exist. */
export function getDb(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH): Database.Database {
  if (db) return db;

  mkdirSync(dirname(dbPath), { recursive: true });
  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

/** Create the users / skills / progress tables if they are missing. */
function migrate(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      goal_type TEXT NOT NULL CHECK (goal_type IN ('role', 'project', 'new_stack')),
      goal_name TEXT,
      goal_preset_id TEXT,
      last_path_json TEXT,
      agent_path_json TEXT,
      agent_chat_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_skills (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      skill_id INTEGER NOT NULL,
      level TEXT NOT NULL CHECK (level IN ('learning', 'comfortable', 'strong')),
      years REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS user_goal_skills (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      skill_id INTEGER NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS completed_steps (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      skill_id INTEGER NOT NULL,
      completed_at TEXT NOT NULL,
      PRIMARY KEY (user_id, skill_id)
    );
  `);

  ensureColumn(database, "users", "agent_path_json", "TEXT");
  ensureColumn(database, "users", "agent_chat_json", "TEXT");
}

/** Add a column to an existing table when an older DB is missing it. */
function ensureColumn(
  database: Database.Database,
  table: string,
  column: string,
  definition: string,
): void {
  const columns = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (columns.some((row) => row.name === column)) return;
  database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

/** Close the open database connection. */
export function closeDb(): void {
  if (!db) return;
  db.close();
  db = null;
}

/** Return true when value is a supported skill level. */
export function isSkillLevel(value: unknown): value is SkillLevel {
  return typeof value === "string" && (SKILL_LEVELS as readonly string[]).includes(value);
}

/**
 * Create or update a user profile by name, replacing skills and goal skills.
 * Name is the user key: the same name updates that user and keeps mark-as-done
 * progress; a second/different name starts another user with empty progress.
 */
export function upsertProfile(input: UpsertProfileInput): UserProfile {
  const database = getDb();
  const now = new Date().toISOString();
  const name = input.name.trim();
  if (!name) throw new Error("Name is required");

  const run = database.transaction(() => {
    const existing = database
      .prepare("SELECT id FROM users WHERE name = ? COLLATE NOCASE")
      .get(name) as { id: number } | undefined;

    if (existing) {
      database
        .prepare(
          `UPDATE users
           SET name = ?, goal_type = ?, goal_name = ?, goal_preset_id = ?,
               agent_path_json = NULL, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          name,
          input.goal.type,
          input.goal.name ?? null,
          input.goal.preset_id ?? null,
          now,
          existing.id,
        );
      database.prepare("DELETE FROM user_skills WHERE user_id = ?").run(existing.id);
      database.prepare("DELETE FROM user_goal_skills WHERE user_id = ?").run(existing.id);
      // Do not clear completed_steps: same name keeps mark-as-done across new
      // stacks/roles. Only a different name creates another user (insert below).
      replaceUserSkills(database, existing.id, input);
      return existing.id;
    }

    // New name → new user; completed_steps start empty.
    const result = database
      .prepare(
        `INSERT INTO users (name, goal_type, goal_name, goal_preset_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        name,
        input.goal.type,
        input.goal.name ?? null,
        input.goal.preset_id ?? null,
        now,
        now,
      );
    const userId = Number(result.lastInsertRowid);
    replaceUserSkills(database, userId, input);
    return userId;
  });

  const profile = getProfileById(run());
  if (!profile) throw new Error("Failed to load saved profile");
  return profile;
}

/** Insert known skills and ordered goal skills for a user. */
function replaceUserSkills(
  database: Database.Database,
  userId: number,
  input: UpsertProfileInput,
): void {
  const insertSkill = database.prepare(
    `INSERT INTO user_skills (user_id, skill_id, level, years) VALUES (?, ?, ?, ?)`,
  );
  for (const skill of input.skills) {
    insertSkill.run(userId, skill.skill_id, skill.level, skill.years);
  }

  const insertGoalSkill = database.prepare(
    `INSERT INTO user_goal_skills (user_id, skill_id, position) VALUES (?, ?, ?)`,
  );
  input.goal.skill_ids.forEach((skillId, index) => {
    insertGoalSkill.run(userId, skillId, index);
  });
}

/** Load a full profile by name, or null if none exists. */
export function getProfileByName(name: string): UserProfile | null {
  const row = getDb()
    .prepare("SELECT id FROM users WHERE name = ? COLLATE NOCASE")
    .get(name.trim()) as { id: number } | undefined;
  if (!row) return null;
  return getProfileById(row.id);
}

/** Load a full profile (skills, goal, progress, last path) by id. */
export function getProfileById(id: number): UserProfile | null {
  const database = getDb();
  const user = database.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  if (!user) return null;

  const skills = database
    .prepare(
      `SELECT skill_id, level, years FROM user_skills WHERE user_id = ? ORDER BY skill_id`,
    )
    .all(id) as KnownSkill[];

  const goalSkills = database
    .prepare(
      `SELECT skill_id FROM user_goal_skills WHERE user_id = ? ORDER BY position, skill_id`,
    )
    .all(id) as { skill_id: number }[];

  const completed = database
    .prepare(`SELECT skill_id FROM completed_steps WHERE user_id = ? ORDER BY completed_at`)
    .all(id) as { skill_id: number }[];

  return {
    id: user.id,
    name: user.name,
    skills,
    goal: {
      type: user.goal_type,
      name: user.goal_name,
      preset_id: user.goal_preset_id,
      skill_ids: goalSkills.map((row) => row.skill_id),
    },
    completed_skill_ids: completed.map((row) => row.skill_id),
    last_path_skill_ids: parseIdList(user.last_path_json),
    agent_path_skill_ids: parseIdList(user.agent_path_json),
    agent_chat: parseAgentChat(user.agent_chat_json),
    created_at: user.created_at,
    updated_at: user.updated_at,
  };
}

/** Parse stored JSON into a list of skill ids. */
function parseIdList(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((value) => Number(value)).filter((id) => Number.isInteger(id));
  } catch {
    return [];
  }
}

/** Parse stored agent chat JSON into bubble objects. */
function parseAgentChat(raw: string | null): AgentChatBubble[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      if (row.role !== "user" && row.role !== "agent") return [];
      if (typeof row.text !== "string") return [];
      const bubble: AgentChatBubble = { role: row.role, text: row.text };
      if (row.success === true) bubble.success = true;
      return [bubble];
    });
  } catch {
    return [];
  }
}

/** Persist the latest computed path skill ids for change detection. */
export function setLastPath(userId: number, skillIds: number[]): void {
  getDb()
    .prepare(`UPDATE users SET last_path_json = ?, updated_at = ? WHERE id = ?`)
    .run(JSON.stringify(skillIds), new Date().toISOString(), userId);
}

/** Persist or clear the agent-adjusted path skill ids. */
export function setAgentPath(userId: number, skillIds: number[] | null): void {
  getDb()
    .prepare(`UPDATE users SET agent_path_json = ?, updated_at = ? WHERE id = ?`)
    .run(
      skillIds && skillIds.length > 0 ? JSON.stringify(skillIds) : null,
      new Date().toISOString(),
      userId,
    );
}

/** Replace the saved agent chat history for a user. */
export function setAgentChat(userId: number, bubbles: AgentChatBubble[]): void {
  getDb()
    .prepare(`UPDATE users SET agent_chat_json = ?, updated_at = ? WHERE id = ?`)
    .run(JSON.stringify(bubbles), new Date().toISOString(), userId);
}

/** Mark a path skill as completed and return the updated profile. */
export function markStepComplete(userId: number, skillId: number): UserProfile {
  getDb()
    .prepare(
      `INSERT INTO completed_steps (user_id, skill_id, completed_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id, skill_id) DO NOTHING`,
    )
    .run(userId, skillId, new Date().toISOString());

  const profile = getProfileById(userId);
  if (!profile) throw new Error("User not found");
  return profile;
}

/** Clear a completed mark for a path skill and return the updated profile. */
export function markStepIncomplete(userId: number, skillId: number): UserProfile {
  getDb()
    .prepare(`DELETE FROM completed_steps WHERE user_id = ? AND skill_id = ?`)
    .run(userId, skillId);

  const profile = getProfileById(userId);
  if (!profile) throw new Error("User not found");
  return profile;
}
