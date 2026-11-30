// Stage 5: the guarded agent. `createGuardedAgent` is the one place that builds the SDK agent: the lab fixes the
// tools, the approval rules and the system text inside this module, and the caller gives only a model, a task
// store and optional limits. The limits are checked before anything is built, and the model is never called
// while they are checked.
// Only erasable syntax: scripts run this file through Node's type stripping, and tsconfig.json
// (`erasableSyntaxOnly`, `verbatimModuleSyntax`) makes `mise run typecheck` enforce it.
// The only imports are `server-only`, `ai`, `zod`, `./basics.ts`, `./extract-task.ts` and `./task-store.ts`
// (spec 005, 1.1, 1.7).
import "server-only";
import { isStepCount, type ModelMessage, ToolLoopAgent, tool } from "ai";
import { z } from "zod";
import type { CallFailureReason, ModelObject } from "./basics.ts";
import { TASK_SCHEMA, type Task } from "./extract-task.ts";
import type { TaskStore } from "./task-store.ts";

/**
 * Why a run ended. The set is closed: the constitution (principle 6) fixes it, and changing it needs an
 * amendment, so no code outside this list may invent a reason.
 */
export const STOP_REASONS = [
  "completed",
  "step-limit",
  "token-budget",
  "timeout",
  "aborted",
  "error",
] as const;
export type StopReason = (typeof STOP_REASONS)[number];

/**
 * The three limits of a run. Each one is an integer of 1 or more and at most its ceiling. A limit can be
 * left out (the default is used) but never switched off: there is no key that means "no limit" (6.6).
 */
export interface AgentLimits {
  /** The most steps (generation requests) of one run. */
  readonly maxSteps?: number;
  /** The most input plus output tokens of one run, summed over its steps. */
  readonly maxTotalTokens?: number;
  /** The most time of one run, in milliseconds. */
  readonly timeoutMs?: number;
}

/** What a run gets for a limit that the caller leaves out (6.1). Estimates: spec 005 ADR-8. */
export const DEFAULT_AGENT_LIMITS: Readonly<Required<AgentLimits>> = Object.freeze({
  maxSteps: 8,
  maxTotalTokens: 20_000,
  timeoutMs: 120_000,
});

/** The largest value a limit may have (6.4). Every default is at or below its ceiling (6.7). */
export const AGENT_LIMIT_CEILINGS: Readonly<Required<AgentLimits>> = Object.freeze({
  maxSteps: 20,
  maxTotalTokens: 100_000,
  timeoutMs: 300_000,
});

/** What the caller decides: the model, the store the tools work on, and the limits. Nothing else. */
export interface GuardedAgentOptions {
  readonly model: ModelObject;
  readonly store: TaskStore;
  readonly limits?: AgentLimits;
}

/** A write that waits for a decision. `toolName` tells the two apart, and `input` is already validated. */
export type PendingApproval =
  | { readonly approvalId: string; readonly toolName: "addTask"; readonly input: Task }
  | {
      readonly approvalId: string;
      readonly toolName: "deleteTask";
      readonly input: { readonly id: string };
    };

/** The run is paused until the caller decides on every pending call. It has no stop reason (3.5). */
export interface AwaitingApproval {
  readonly status: "awaiting-approval";
  readonly pending: readonly PendingApproval[];
  /** The conversation so far, to hand back to `resume`. */
  readonly history: readonly ModelMessage[];
}

/** Tokens of a run. A token count that the model did not report counts as 0. */
export interface AgentUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/**
 * Why a model call failed, and nothing else: the SDK error holds the request and the prompt, so it is not
 * kept. `statusCode` is `undefined` when no response came back (for example, the server was not running).
 */
export interface AgentFailure {
  readonly reason: CallFailureReason;
  readonly attempts: number;
  readonly statusCode: number | undefined;
}

interface StoppedBase {
  readonly status: "stopped";
  /** How many steps ended during this run. */
  readonly steps: number;
  readonly usage: AgentUsage;
}

/** The run ended. `text` only exists for `completed`, and `failure` only for `error`. */
export type AgentStopped =
  | (StoppedBase & { readonly stopReason: "completed"; readonly text: string })
  | (StoppedBase & { readonly stopReason: "error"; readonly failure: AgentFailure })
  | (StoppedBase & { readonly stopReason: "step-limit" | "token-budget" | "timeout" | "aborted" });

export type AgentResult = AwaitingApproval | AgentStopped;

/** The decision of the caller on one pending call. */
export type ApprovalDecision = "approve" | "deny";

export interface RunOptions {
  readonly abortSignal?: AbortSignal;
}

export interface GuardedAgent {
  /** Starts a run on a request. The request reaches the model unchanged, as the user message. */
  start(request: string, options?: RunOptions): Promise<AgentResult>;
  /** Continues a paused run. `decisions` needs exactly one entry per pending approval ID. */
  resume(
    previous: AwaitingApproval,
    decisions: Readonly<Record<string, ApprovalDecision>>,
    options?: RunOptions,
  ): Promise<AgentResult>;
}

export type AgentConfigField = "maxSteps" | "maxTotalTokens" | "timeoutMs" | "decisions";

/**
 * A setting was invalid: a limit, or the decisions given to `resume`. The model was not called. The message is
 * `<field> must be <requirement>` and never holds the value. It is its own class, so that a caller can tell it
 * from a stopped run (a result, not an error) and from `CallFailedError` (the model call failed) by
 * `instanceof`.
 */
export class AgentConfigError extends Error {
  override readonly name = "AgentConfigError";
  readonly field: AgentConfigField;
  /** The approval IDs that `decisions` is missing or does not know. Empty unless `field` is `decisions`. */
  readonly approvalIds: readonly string[];

  constructor(field: AgentConfigField, requirement: string, approvalIds: readonly string[] = []) {
    super(`${field} must be ${requirement}`);
    this.field = field;
    this.approvalIds = [...approvalIds];
  }
}

/**
 * Keys of `T` that `Shape` does not have are typed `never`. An object literal with an extra key is already an
 * error, but an object held in a variable is not; this makes the variable fail too (1.3). The keys of
 * `limits` are one level down and are not covered: the run time reads the three items only.
 */
type Exact<T, Shape> = T & Record<Exclude<keyof T, keyof Shape>, never>;

/**
 * Returns `given`, or the default when it is left out, after checking that it is an integer from 1 to the
 * ceiling. The message names the ceiling (a constant of the lab) and never the value that was refused.
 */
function checkedLimit(field: keyof AgentLimits, given: number | undefined): number {
  const value = given === undefined ? DEFAULT_AGENT_LIMITS[field] : given;
  const ceiling = AGENT_LIMIT_CEILINGS[field];
  if (!Number.isInteger(value) || value < 1 || value > ceiling) {
    throw new AgentConfigError(field, `an integer from 1 to ${ceiling}`);
  }
  return value;
}

/**
 * The three tools, working on `store`. The two writes are placeholders until the approval rules arrive: they
 * have no `execute`, so a call to either stops the run before anything is written.
 */
function createTools(store: TaskStore) {
  return {
    listTasks: tool({
      description: "List every task in the task list.",
      inputSchema: z.strictObject({}),
      execute: async () => ({ tasks: store.list() }),
    }),
    addTask: tool({
      description: "Add a task to the task list.",
      inputSchema: TASK_SCHEMA,
    }),
    deleteTask: tool({
      description: "Delete the task with this ID from the task list.",
      inputSchema: z.strictObject({ id: z.string() }),
    }),
  };
}

/**
 * Creates a guarded agent. Throws `AgentConfigError` for the first limit that is not an integer from 1 to its
 * ceiling, checking `maxSteps`, then `maxTotalTokens`, then `timeoutMs`. The model is not called.
 */
export function createGuardedAgent<T extends GuardedAgentOptions>(
  options: Exact<T, GuardedAgentOptions>,
): GuardedAgent {
  // Only the three options are read, one by one: a key that the types did not stop cannot reach the SDK.
  const { model, store, limits } = options;
  const maxSteps = checkedLimit("maxSteps", limits?.maxSteps);
  checkedLimit("maxTotalTokens", limits?.maxTotalTokens);
  const timeoutMs = checkedLimit("timeoutMs", limits?.timeoutMs);

  const agent = new ToolLoopAgent({
    model,
    tools: createTools(store),
    stopWhen: isStepCount(maxSteps),
  });

  return {
    // The conversion of the SDK result into the result types is a placeholder: it covers the two endings that
    // the limit tests drive, and the approval and failure endings arrive with the next tasks.
    async start(request) {
      const result = await agent.generate({ prompt: request, timeout: { totalMs: timeoutMs } });
      const stopped = {
        status: "stopped",
        steps: result.steps.length,
        usage: {
          inputTokens: result.usage.inputTokens ?? 0,
          outputTokens: result.usage.outputTokens ?? 0,
        },
      } as const;
      if (result.stoppedBy === "model") {
        return { ...stopped, stopReason: "completed", text: result.text };
      }
      if (result.stoppedBy === "stop-condition") {
        return { ...stopped, stopReason: "step-limit" };
      }
      throw new Error("not implemented: the approval ending of a run");
    },
    async resume() {
      throw new Error("not implemented: resume");
    },
  };
}
