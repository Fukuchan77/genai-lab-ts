// Stage 3: the shape of a validated chat request. Task 4.2 adds the Zod schema and `parseChatRequest`.
// Only erasable syntax: the Node-run checks load this module through Node's type stripping, and
// tsconfig.json (`erasableSyntaxOnly`, `verbatimModuleSyntax`) makes `mise run typecheck` enforce it.
import "server-only";

/**
 * A text part of a message. `state` is set by the client on the assistant's text while it is streamed
 * (`streaming`) and once it is complete (`done`); the user's text never has it.
 */
export interface ChatTextPart {
  type: "text";
  text: string;
  state?: "streaming" | "done";
}

/**
 * A message of a validated history. It can be assigned to the SDK's `UIMessage` and passed to
 * `convertToModelMessages` without a type assertion. The arrays are not `readonly` on purpose:
 * `convertToModelMessages` takes a mutable array, so a `readonly` one would not be accepted.
 */
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: ChatTextPart[];
}
