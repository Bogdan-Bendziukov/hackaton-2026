import { getSkill, type PathStep } from "./skills.js";

export type AgentAdjustInput = {
  prompt: string;
  tree_path: PathStep[];
  known_skill_ids: number[];
};

export type AgentAdjustResult = {
  adjusted: boolean;
  status: string;
  reply: string;
  skill_ids: number[];
  steps: PathStep[];
};

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

type ChatCompletionResponse = {
  choices?: Array<{ message?: { content?: string } }>;
};

/** Suggest skills to add or drop from the tree path, or leave it unchanged on failure. */
export async function adjustLearningPath(
  input: AgentAdjustInput,
): Promise<AgentAdjustResult> {
  const treeIds = input.tree_path.map((step) => step.id);
  const unchanged = (status: string, reply: string): AgentAdjustResult => ({
    adjusted: false,
    status,
    reply,
    skill_ids: treeIds,
    steps: input.tree_path,
  });

  const apiKey = process.env.LLM_API_KEY?.trim();
  if (!apiKey) {
    return unchanged(
      "LLM_API_KEY is missing. The tree path is unchanged.",
      "I cannot rewrite the path without an API key. Copy .env.example to .env, set LLM_API_KEY, and try again.",
    );
  }

  const baseUrl = (process.env.LLM_BASE_URL?.trim() || "https://api.openai.com/v1").replace(
    /\/$/,
    "",
  );
  const model = process.env.LLM_MODEL?.trim() || "gpt-4o-mini";

  const pathLines = input.tree_path
    .map((step, index) => `${index + 1}. ${step.name} (id=${step.id}) — ${step.reason}`)
    .join("\n");
  const knownNames = input.known_skill_ids
    .map((id) => getSkill(id)?.name ?? String(id))
    .join(", ");

  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "You help developers trim or extend a learning path. Reply with JSON only: " +
        '{"reply":"short explanation","skill_ids":[...numbers...]}. ' +
        "skill_ids must be a subset or mild extension of the given path skill ids. " +
        "Only use numeric skill ids from the provided path unless the user clearly needs a path skill id already listed.",
    },
    {
      role: "user",
      content:
        `Known skills: ${knownNames || "(none)"}\n\n` +
        `Current tree path:\n${pathLines}\n\n` +
        `Request: ${input.prompt}\n\n` +
        "Return JSON with reply and skill_ids for the adjusted path (parent-first order).",
    },
  ];

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages,
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      return unchanged(
        "The LLM call failed. The tree path is unchanged.",
        `The model request failed (${response.status}). ${truncate(detail, 180)}`,
      );
    }

    const payload = (await response.json()) as ChatCompletionResponse;
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      return unchanged(
        "The LLM call failed. The tree path is unchanged.",
        "The model returned an empty reply.",
      );
    }

    const parsed = parseAgentJson(content, treeIds);
    if (!parsed) {
      return unchanged(
        "The LLM call failed. The tree path is unchanged.",
        "I could not parse the model reply into a skill list.",
      );
    }

    const steps = stepsFromIds(parsed.skill_ids, input.tree_path);
    return {
      adjusted: true,
      status: "Adjusted by the agent",
      reply: parsed.reply,
      skill_ids: steps.map((step) => step.id),
      steps,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return unchanged(
      "The LLM call failed. The tree path is unchanged.",
      `Request error: ${message}`,
    );
  }
}

/** Build PathStep objects for ids, reusing reasons from the tree path when possible. */
function stepsFromIds(ids: number[], treePath: PathStep[]): PathStep[] {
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

/** Parse model JSON into a reply + skill id list. */
function parseAgentJson(
  content: string,
  fallbackIds: number[],
): { reply: string; skill_ids: number[] } | null {
  try {
    const data = JSON.parse(content) as {
      reply?: unknown;
      skill_ids?: unknown;
    };
    const reply =
      typeof data.reply === "string" && data.reply.trim()
        ? data.reply.trim()
        : "Here is an adjusted path.";

    if (!Array.isArray(data.skill_ids)) return null;

    const skillIds = data.skill_ids
      .map((value) => Number(value))
      .filter((id) => Number.isInteger(id) && getSkill(id));

    if (skillIds.length === 0) {
      return { reply, skill_ids: fallbackIds };
    }

    return { reply, skill_ids: skillIds };
  } catch {
    return null;
  }
}

function truncate(text: string, max: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1)}…`;
}
