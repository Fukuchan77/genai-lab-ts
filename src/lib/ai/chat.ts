// Stage 3: one streamed model call, returned as a UI message stream response.
// Only erasable syntax, `import type` for types, and `.ts` extensions in relative imports, as in basics.ts.
// The model is an argument: this file never builds a provider or a model (spec 003, 1.1).
import "server-only";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from "ai";
import type { ModelObject } from "./basics.ts";
import type { ChatMessage } from "./chat-request.ts";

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
 * The kind of a failure for the log: an Error's name, or the `typeof` of anything else. The message, the
 * cause, and the request are never read, because they can hold the prompt and the provider's address (6.5).
 */
function failureKind(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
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
