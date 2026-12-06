// Stage 3: one streamed model call, returned as a UI message stream response.
// Only erasable syntax, `import type` for types, and `.ts` extensions in relative imports, as in basics.ts.
// The model is an argument: this file never builds a provider or a model (spec 003, 1.1).
import "server-only";
import {
  AISDKError,
  APICallError,
  convertToModelMessages,
  createUIMessageStreamResponse,
  RetryError,
  streamText,
  toUIMessageStream,
} from "ai";
import type { ModelObject } from "./basics.ts";
import type { ChatMessage } from "./chat-request.ts";
import { parseChatRequest } from "./chat-request.ts";
import {
  CHAT_MAX_BODY_BYTES,
  CHAT_RATE_LIMIT,
  CHAT_RATE_LIMIT_KEY,
  createRateLimiter,
  type RateLimiter,
  readBodyWithinLimit,
} from "./limits.ts";

/** The system message. The browser cannot send one (2.4). Learners edit it in the guide's "modify" step. */
export const CHAT_SYSTEM =
  "You are a friendly assistant in a small learning lab. Answer briefly and clearly. " +
  "Reply in the language of the user's latest message.";

/** The only text an error part carries (6.4). It says nothing about the cause. */
export const CHAT_STREAM_ERROR_TEXT = "The response could not be generated.";

export interface StreamChatOptions {
  /** The validated history. The last message is from the user. */
  messages: ChatMessage[];
  /** When it fires, the model call stops and no more text is sent (4.5). */
  abortSignal?: AbortSignal;
}

/**
 * The kinds that the log may name, most specific first. A kind is decided by what the error is
 * (`instanceof`, or the SDK's own marker), never by its `name`, `message`, or `cause`: those are data from
 * outside and can hold the prompt, the system text, or the provider's address (6.5).
 */
const FAILURE_KINDS: ReadonlyArray<readonly [isKind: (error: unknown) => boolean, kind: string]> = [
  [(error) => APICallError.isInstance(error), "AI_APICallError"],
  [(error) => RetryError.isInstance(error), "AI_RetryError"],
  [(error) => AISDKError.isInstance(error), "AI_SDKError"],
  [(error) => error instanceof TypeError, "TypeError"],
  [(error) => error instanceof RangeError, "RangeError"],
  [(error) => error instanceof SyntaxError, "SyntaxError"],
  [(error) => error instanceof Error, "Error"],
];

/** A fixed word for the log: one of `FAILURE_KINDS`, or the `typeof` of anything that is not an Error. */
function failureKind(error: unknown): string {
  return FAILURE_KINDS.find(([isKind]) => isKind(error))?.[1] ?? typeof error;
}

/**
 * Calls `model` once with the fixed system message and the history, and returns the answer as a UI message
 * stream response (1.1 to 1.6, 4.5, 6.4, 6.5).
 *
 * Only these settings reach the SDK, one by one. No tools, temperature, output limit, or retry count is
 * set (1.6): the SDK's own defaults apply. `start-step` is dropped from the stream so that the client does
 * not add a content-free `step-start` part to the assistant message, which the request check would then
 * refuse on the next turn (2.6, ADR-3). `finish-step` stays: the client ignores it.
 */
export async function streamChat(
  model: ModelObject,
  options: StreamChatOptions,
): Promise<Response> {
  const result = streamText({
    model,
    instructions: CHAT_SYSTEM,
    messages: await convertToModelMessages(options.messages),
    abortSignal: options.abortSignal,
    // Without this, the SDK prints the whole error, which can hold the prompt (research.md I-5).
    onError: ({ error }) => {
      console.error(`chat stream failed: ${failureKind(error)}`);
    },
  });

  const chunks = toUIMessageStream({
    stream: result.stream,
    // Without this, the SDK sends its own text; ours is fixed so that a test can name it (6.4).
    onError: () => CHAT_STREAM_ERROR_TEXT,
  });
  const withoutStartStep = chunks.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        if (chunk.type !== "start-step") controller.enqueue(chunk);
      },
    }),
  );
  return createUIMessageStreamResponse({ stream: withoutStartStep });
}

export interface HandleChatRequestOptions {
  /** Overrides the module default bucket, e.g. for isolated unit tests. */
  readonly rateLimiter?: RateLimiter;
}

const defaultChatRateLimiter = createRateLimiter(CHAT_RATE_LIMIT);

/**
 * Enforces the three-stage boundary defense before calling the model (spec 008; constitution principle 7):
 * 1. Rate limit on the single default bucket (429 + Retry-After, ignoring untrusted proxy headers);
 * 2. Bounded UTF-8 body read (413 for oversized body, 400 invalid-body on stream failure);
 * 3. Strict schema plus message count and character limits (400 with fixed code).
 *
 * Nothing is logged on rejection and no request content or header value is echoed.
 */
export async function handleChatRequest(
  request: Request,
  model: ModelObject,
  options?: HandleChatRequestOptions,
): Promise<Response> {
  const rateLimiter = options?.rateLimiter ?? defaultChatRateLimiter;
  const decision = rateLimiter.check(CHAT_RATE_LIMIT_KEY);
  if (!decision.allowed) {
    return Response.json(
      { error: "rate-limit-exceeded" },
      {
        status: 429,
        headers: { "Retry-After": String(decision.retryAfterSeconds) },
      },
    );
  }

  const body = await readBodyWithinLimit(request, CHAT_MAX_BODY_BYTES);
  if (!body.ok) {
    const status = body.error === "payload-too-large" ? 413 : 400;
    return Response.json({ error: body.error }, { status });
  }

  const parsed = parseChatRequest(body.text);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  return streamChat(model, { messages: parsed.messages, abortSignal: request.signal });
}
