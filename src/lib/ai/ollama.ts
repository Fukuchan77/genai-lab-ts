// The one place in the repository that defines the Ollama connection and its model (spec 003, 7.1 to 7.3).
// The hello script and the chat route both take the model from here. Only erasable syntax: scripts/hello.ts
// runs this file through Node's type stripping, so relative imports carry their `.ts` extension.
import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { ModelObject } from "./basics.ts";
import { type AllowedModelId, MODEL_ALLOWLIST } from "./model-allowlist.ts";

/** Ollama's OpenAI-compatible API on this machine. Not read from the environment (7.3). */
export const OLLAMA_BASE_URL = "http://localhost:11434/v1";

/** The first `ollama` entry of the allowlist. The model ID is never typed here (7.1, 7.2). */
export const OLLAMA_MODEL_ID: AllowedModelId<"ollama"> = MODEL_ALLOWLIST.ollama[0];

/** A new model object that calls OLLAMA_MODEL_ID at OLLAMA_BASE_URL. */
export function createOllamaModel(): ModelObject {
  return createOpenAICompatible({ name: "ollama", baseURL: OLLAMA_BASE_URL })(OLLAMA_MODEL_ID);
}
