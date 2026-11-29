// Stage 4 extract: ask the local Ollama model for one task in a sentence and print the task and the usage.
// Run it with `mise run extract`. Ollama must be running. It is not part of `mise run verify`.
//
// The script is read top to bottom: constants, the model, the call, then what to print.
// Only erasable syntax and `import type`, because Node runs this file with its type stripping.
import { APICallError } from "ai";
import { CallFailedError } from "../src/lib/ai/basics.ts";
import { ExtractConfigError, ExtractFailedError, extractTask } from "../src/lib/ai/extract-task.ts";
import { createOllamaModel, OLLAMA_MODEL_ID } from "../src/lib/ai/ollama.ts";

// The sentence to read. Change it to try the model on another one.
const TEXT = "Send the quote to the client by Friday. It's urgent.";

// To use another provider, replace this line and its import.
const model = createOllamaModel();

/** The model ID is allowlisted, so it is safe to print in the command below. */
const PULL_COMMAND = `ollama pull ${OLLAMA_MODEL_ID}`;

/**
 * Today's date on this machine as YYYY-MM-DD. The model needs it to turn "by Friday" into a date.
 * `toISOString()` is not used: it gives the UTC date, which is the day before in Japan from 0:00 to 9:00.
 */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Describes a failure for a person. It never prints the sentence, the reply, or an error object. */
function explain(error: unknown): string {
  if (error instanceof CallFailedError && error.cause instanceof APICallError) {
    const { statusCode } = error.cause;
    if (statusCode === undefined) {
      return [
        "Could not connect to Ollama.",
        "Start it (open the Ollama app, or run `ollama serve`), then pull the model:",
        `  ${PULL_COMMAND}`,
      ].join("\n");
    }
    if (statusCode === 404) {
      return [
        "Ollama is running, but the model is not pulled yet. Pull it:",
        `  ${PULL_COMMAND}`,
      ].join("\n");
    }
  }
  if (error instanceof ExtractFailedError) {
    // The violations name the fields that did not match. The reply itself is never printed.
    if (error.reason === "schema-mismatch") {
      return `The reply was not a task: ${error.reason} (${error.violations.join(", ")})`;
    }
    return `The reply was not a task: ${error.reason}`;
  }
  if (error instanceof ExtractConfigError) {
    return `A setting is invalid: ${error.field}`;
  }
  return `Unexpected error: ${error instanceof Error ? error.name : typeof error}`;
}

try {
  const result = await extractTask(model, {
    text: TEXT,
    referenceDate: today(),
    // The default, written out so that it can be changed here. Retrying a refused connection takes
    // about 6 seconds before the message above appears.
    maxRetries: 2,
  });
  console.log(`model: ${OLLAMA_MODEL_ID}`);
  console.log(`title: ${result.task.title}`);
  console.log(`priority: ${result.task.priority}`);
  console.log(`dueDate: ${result.task.dueDate ?? "none"}`);
  console.log(`inputTokens: ${result.usage.inputTokens ?? "unknown"}`);
  console.log(`outputTokens: ${result.usage.outputTokens ?? "unknown"}`);
} catch (error) {
  console.error(explain(error));
  process.exitCode = 1;
}
