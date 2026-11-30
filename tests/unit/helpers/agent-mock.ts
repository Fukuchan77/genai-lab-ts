import { MockLanguageModelV4 } from "ai/test";

/**
 * Mock models for the agent tests (spec 005, plan C6). The agent talks to the model once per step, so a mock
 * is a list of replies: one per generation request, in order. A reply is either text (the model is done) or a
 * list of tool calls (the model wants the loop to go on). Nothing here reaches the network.
 */

/** One reply of the mock model: what `doGenerate` returns for one generation request. */
export type MockReply = Awaited<ReturnType<MockLanguageModelV4["doGenerate"]>>;

/** Token counts of one reply. A field that is left out is "not reported", as with a model that gives no usage. */
export interface MockUsage {
  readonly input?: number;
  readonly output?: number;
}

/** One reply of 1 input and 1 output token, for tests that do not care about tokens. */
export const DEFAULT_USAGE: MockUsage = { input: 1, output: 1 };

/** A reply that reports no token counts at all. */
export const UNREPORTED_USAGE: MockUsage = {};

function usageOf(usage: MockUsage): MockReply["usage"] {
  return {
    inputTokens: {
      total: usage.input,
      noCache: usage.input,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: usage.output, text: usage.output, reasoning: undefined },
  };
}

/** One tool call of a reply. `input` is turned into the JSON string that a provider would send. */
export interface MockToolCall {
  readonly toolCallId: string;
  readonly toolName: string;
  readonly input: unknown;
}

export function toolCall(toolCallId: string, toolName: string, input: unknown = {}): MockToolCall {
  return { toolCallId, toolName, input };
}

/** The model answers in text and does not call a tool: the loop ends. */
export function textReply(text: string, usage: MockUsage = DEFAULT_USAGE): MockReply {
  return {
    content: [{ type: "text", text }],
    finishReason: { unified: "stop", raw: "stop" },
    usage: usageOf(usage),
    warnings: [],
  };
}

/** The model calls these tools (in this order) and waits for their results: the loop goes on. */
export function toolCallsReply(
  calls: readonly MockToolCall[],
  usage: MockUsage = DEFAULT_USAGE,
): MockReply {
  return {
    content: calls.map((call) => ({
      type: "tool-call",
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      input: JSON.stringify(call.input),
    })),
    finishReason: { unified: "tool-calls", raw: "tool_calls" },
    usage: usageOf(usage),
    warnings: [],
  };
}

/**
 * A model that gives these replies in order, one per generation request. A request after the last reply fails
 * with a message that names it, so a loop that runs longer than the test expects is visible.
 */
export function scriptedModel(replies: readonly MockReply[]): MockLanguageModelV4 {
  let requests = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const reply = replies[requests];
      requests += 1;
      if (reply === undefined) {
        throw new Error(`the mock model has no reply for request ${requests}`);
      }
      return reply;
    },
  });
}

/** A model that answers every request with `reply(n)`, `n` being the 1-based number of the request. */
export function repeatingModel(reply: (requestNumber: number) => MockReply): MockLanguageModelV4 {
  let requests = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      requests += 1;
      return reply(requests);
    },
  });
}

/**
 * A model that calls `listTasks` at every step and never answers in text. Only a limit ends the loop, so the
 * number of generation requests (`doGenerateCalls.length`) is the number of steps that the limit allowed.
 */
export function listTasksEveryStep(usage: MockUsage = DEFAULT_USAGE): MockLanguageModelV4 {
  return repeatingModel((requestNumber) =>
    toolCallsReply([toolCall(`call-${requestNumber}`, "listTasks")], usage),
  );
}
