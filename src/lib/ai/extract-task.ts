// Stage 4: structured output. One generateText call that asks the model for a task, and a schema that
// is used twice: it tells the model the shape of the reply, and the SDK checks the reply against it.
// Only erasable syntax: the extract script runs this file through Node's type stripping, and
// tsconfig.json (`erasableSyntaxOnly`, `verbatimModuleSyntax`) makes `mise run typecheck` enforce it.
// The only imports are `server-only`, `ai`, `zod` and `./basics.ts` (spec 004, 1.1, 1.9).
import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { type CallUsage, DEFAULT_MAX_RETRIES, type ModelObject } from "./basics.ts";

export const TASK_PRIORITIES = ["low", "medium", "high"] as const;

/** The fields of a task, in the order of the schema. A test checks that this list matches the schema. */
export const TASK_FIELDS = ["title", "priority", "dueDate"] as const;
export type TaskField = (typeof TASK_FIELDS)[number];

/**
 * The shape of one task. The rules reach the model as a JSON schema and the SDK enforces them on the reply:
 * no keys besides these three, a `title` with a character that is not whitespace (its value is kept as the
 * model wrote it), one of the three priorities, and a real calendar date or `null`.
 */
export const TASK_SCHEMA = z.strictObject({
  title: z.string().regex(/\S/),
  priority: z.enum(TASK_PRIORITIES),
  dueDate: z.iso.date().nullable(),
});
export type Task = z.infer<typeof TASK_SCHEMA>;

export interface ExtractConfig {
  /** The sentence to read. It is sent as the user message, unchanged. */
  readonly text: string;
  /** Today's date as `YYYY-MM-DD`. The caller supplies it, so the function never reads the clock. */
  readonly referenceDate: string;
  /** How many times a failed call is tried again. Omitted: DEFAULT_MAX_RETRIES. */
  readonly maxRetries?: number;
}

export interface ExtractResult {
  readonly task: Task;
  readonly usage: CallUsage;
}

/** The fixed system text. Only the reference date is filled in: the sentence to read never goes here. */
function systemText(referenceDate: string): string {
  return [
    "Extract exactly one task from the user's sentence.",
    "Reply with a JSON object that has these three fields:",
    '- "title": a short summary of the task.',
    '- "priority": one of "low", "medium" or "high".',
    '- "dueDate": the due date as YYYY-MM-DD, or null when the sentence names no due date.',
    `The reference date is ${referenceDate}. Count relative dates such as "tomorrow" or "next Friday" from it.`,
  ].join("\n");
}

/** Asks `model` once for the task in `config.text` and returns it with the token usage. */
export async function extractTask(
  model: ModelObject,
  config: ExtractConfig,
): Promise<ExtractResult> {
  // Only these settings are passed, one by one: nothing else in `config` can reach the SDK.
  const result = await generateText({
    model,
    instructions: systemText(config.referenceDate),
    prompt: config.text,
    output: Output.object({ schema: TASK_SCHEMA }),
    maxRetries: config.maxRetries ?? DEFAULT_MAX_RETRIES,
  });
  const { title, priority, dueDate } = result.output;
  return {
    task: { title, priority, dueDate },
    usage: {
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
    },
  };
}
