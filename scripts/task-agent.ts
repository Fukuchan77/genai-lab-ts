// Stage 5: the manual agent run. The local Ollama model works on an in-memory task list and asks y/n before each
// write. Run it with `mise run agent`. Ollama must be running. It is not part of `mise run verify`.
//
// This file only wires the pieces together: the request and the first tasks, the model, the store, the agent,
// the terminal and the console. The approval loop and what it prints are in `agent-session.ts`, which the unit
// tests cover with fakes (spec 005, 9.1 to 9.9, ADR-10).
// Only erasable syntax and `import type`, because Node runs this file with its type stripping.
import { createInterface } from "node:readline/promises";
import { createGuardedAgent } from "../src/lib/ai/agent.ts";
import type { Task } from "../src/lib/ai/extract-task.ts";
import { createOllamaModel, OLLAMA_MODEL_ID } from "../src/lib/ai/ollama.ts";
import { createTaskStore } from "../src/lib/ai/task-store.ts";
import { runAgentSession } from "./agent-session.ts";

// The request. It is fixed in this file: the script takes no command-line argument.
const REQUEST =
  "Add a high-priority task titled 'Write the report' with no due date, then delete the task that is already done.";

// The tasks the store starts with. One of them is already done, so the request can ask for its removal.
const INITIAL_TASKS: readonly Task[] = [
  { title: "Pay the electricity bill (done)", priority: "medium", dueDate: null },
];

const store = createTaskStore(INITIAL_TASKS);

// The model comes from ollama.ts, which owns the connection and the model ID.
const agent = createGuardedAgent({ model: createOllamaModel(), store });

// Only a person at a terminal can answer. When standard input is not a terminal, runAgentSession denies every
// pending call without asking (9.4).
const terminal = createInterface({ input: process.stdin, output: process.stdout });
try {
  process.exitCode = await runAgentSession({
    agent,
    request: REQUEST,
    listTasks: () => store.list(),
    interactive: process.stdin.isTTY === true,
    ask: (question) => terminal.question(question),
    out: (line) => console.log(line),
    err: (line) => console.error(line),
    pullCommand: `ollama pull ${OLLAMA_MODEL_ID}`,
  });
} finally {
  terminal.close();
}
