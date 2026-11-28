import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import type { Node, SourceFile } from "typescript/ast";
import { SyntaxKind } from "typescript/ast";
import {
  isCallExpression,
  isElementAccessExpression,
  isExportDeclaration,
  isExternalModuleReference,
  isIdentifier,
  isImportDeclaration,
  isMetaProperty,
  isNamedImports,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isPropertyAccessExpression,
  isStringLiteral,
  isVariableStatement,
} from "typescript/ast/is";
import { API } from "typescript/sync";
import { afterAll, describe, expect, it } from "vitest";
import { expectGateSuccess, resolveTool, runCommand, taskRun } from "./helpers/sandbox";

/**
 * Contract of the Ollama connection and of the chat modules that a behavior test cannot show (spec 003,
 * 1.1, 1.7, 7.1, 7.2, 7.3): the Ollama connection is defined in one file, its model ID comes from the
 * allowlist and nowhere else, it reads no environment variable, and it carries the `server-only` mark;
 * `chat.ts` creates no provider and no model; `chat.ts` and `chat-request.ts` carry the `server-only`
 * mark. The checks read the source as text or as a syntax tree, or load a module in a child Node process.
 * Nothing here imports one of these modules into the test process or calls a model.
 *
 * It also checks the two mise tasks of stage 3, `dev` and `e2e:all`, and where they are and are not
 * reachable from (7.6, 7.7, 8.5, 8.6). The CI step that runs `e2e:all` is checked in
 * `hooks-config.test.ts`, next to the other CI checks.
 */

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const OLLAMA_PATH = "src/lib/ai/ollama.ts";
const HELLO_PATH = "scripts/hello.ts";
const SELF_PATH = "tests/unit/chat-contract.test.ts";

function readText(path: string): string {
  return readFileSync(join(REPO_ROOT, path), "utf8");
}

/** The text of `ollama.ts`. A missing file is the first thing to report, not a read error. */
function readOllama(): string {
  expect(existsSync(join(REPO_ROOT, OLLAMA_PATH)), `${OLLAMA_PATH} must exist`).toBe(true);
  return readText(OLLAMA_PATH);
}

// The syntax checks parse source text with the TypeScript compiler API that the `typescript` package already
// ships (`typescript/sync` talks to the native compiler over a pipe, so it needs neither the network nor a new
// dependency). The files are only read as text: they are never imported into this process.
let sharedApi: API | undefined;
let sourceCount = 0;

afterAll(() => {
  sharedApi?.close();
});

/** Parses `source` and hands its syntax tree to `use`. The tree is only valid while `use` runs. */
function withSourceFile<T>(source: string, use: (file: SourceFile) => T): T {
  sharedApi ??= new API({ cwd: REPO_ROOT });
  sourceCount += 1;
  using lease = sharedApi.createSourceFile(`/virtual/chat-contract-${sourceCount}.ts`, source);
  return use(lease.sourceFile);
}

function* walk(node: Node): Generator<Node> {
  yield node;
  for (const child of node.childrenIter()) yield* walk(child);
}

/** The value imports (not `import type`, not renamed) that `file` takes from `moduleName`. */
function namedImports(file: SourceFile, moduleName: string): string[] {
  const names: string[] = [];
  for (const statement of file.statements) {
    if (!isImportDeclaration(statement)) continue;
    const specifier = statement.moduleSpecifier;
    if (!isStringLiteral(specifier) || specifier.text !== moduleName) continue;
    const clause = statement.importClause;
    if (clause === undefined || clause.phaseModifier !== undefined) continue;
    const bindings = clause.namedBindings;
    if (bindings === undefined || !isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      if (!element.isTypeOnly && element.propertyName === undefined) names.push(element.name.text);
    }
  }
  return names;
}

// Where the Ollama definition lives (7.2). The two marks are what only `ollama.ts` may contain.
const SCANNED_DIRECTORIES = ["src", "scripts", "tests"] as const;
// The fixtures hold inputs for the gate self-checks, which may name anything (plan review r2 L9). This test
// file holds the marks as the strings it searches for.
const UNSCANNED_PREFIXES = ["tests/fixtures/"] as const;
const DEFINITION_MARKS = ["createOpenAICompatible(", "11434"] as const;

function marksIn(text: string): string[] {
  return DEFINITION_MARKS.filter((mark) => text.includes(mark));
}

/** Every file under src, scripts and tests, as a repository-relative path with `/` separators. */
function scannedFiles(): string[] {
  const files: string[] = [];
  for (const directory of SCANNED_DIRECTORIES) {
    for (const entry of readdirSync(join(REPO_ROOT, directory), {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!entry.isFile()) continue;
      files.push(relative(REPO_ROOT, join(entry.parentPath, entry.name)).split(sep).join("/"));
    }
  }
  return files.filter(
    (file) => file !== SELF_PATH && !UNSCANNED_PREFIXES.some((prefix) => file.startsWith(prefix)),
  );
}

describe("the Ollama definition is in one file (7.2)", () => {
  it("keeps the address and the model factory out of every other file in src, scripts and tests", () => {
    const files = scannedFiles();
    const offenders = files
      .filter((file) => file !== OLLAMA_PATH)
      .flatMap((file) => marksIn(readText(file)).map((mark) => `${file}: ${mark}`));
    expect(offenders).toEqual([]);

    // The scan must actually reach the two files it is about, or the empty list above proves nothing.
    expect(files, "the scan must reach the Ollama file").toContain(OLLAMA_PATH);
    expect(files, "the scan must reach the hello script").toContain(HELLO_PATH);
  });

  it("finds both marks in ollama.ts, so that the scan is not looking for text that nothing has", () => {
    expect(marksIn(readOllama())).toEqual([...DEFINITION_MARKS]);
  });

  it("finds each mark in a file that has it, and none in a file that has not (control)", () => {
    expect(marksIn('createOpenAICompatible({ baseURL: "http://localhost:11434/v1" })')).toEqual([
      ...DEFINITION_MARKS,
    ]);
    expect(marksIn('const url = "http://localhost:11434/v1";')).toEqual(["11434"]);
    expect(marksIn("const model = createOpenAICompatible({});")).toEqual([
      "createOpenAICompatible(",
    ]);
    expect(marksIn("export const model = createOllamaModel();")).toEqual([]);
  });

  it("is used by the hello script, which takes the model and its ID from ollama.ts", () => {
    const names = withSourceFile(readText(HELLO_PATH), (file) =>
      namedImports(file, "../src/lib/ai/ollama.ts"),
    );
    expect(names).toEqual(expect.arrayContaining(["createOllamaModel", "OLLAMA_MODEL_ID"]));
  });
});

/** Why `source` does not define OLLAMA_MODEL_ID as exactly `MODEL_ALLOWLIST.ollama[0]` from the allowlist file. */
function modelIdProblems(source: string): string[] {
  return withSourceFile(source, (file) => {
    const declarations = file.statements
      .filter(isVariableStatement)
      .flatMap((statement) => [...statement.declarationList.declarations])
      .filter(
        (declaration) =>
          isIdentifier(declaration.name) && declaration.name.text === "OLLAMA_MODEL_ID",
      );
    if (declarations.length !== 1) return ["OLLAMA_MODEL_ID must be declared exactly once"];

    const problems: string[] = [];
    const initializer = declarations[0]?.initializer;
    const isAllowlistEntry =
      initializer !== undefined &&
      isElementAccessExpression(initializer) &&
      isNumericLiteral(initializer.argumentExpression) &&
      initializer.argumentExpression.text === "0" &&
      isPropertyAccessExpression(initializer.expression) &&
      initializer.expression.name.text === "ollama" &&
      isIdentifier(initializer.expression.expression) &&
      initializer.expression.expression.text === "MODEL_ALLOWLIST";
    if (!isAllowlistEntry) problems.push("the initializer is not MODEL_ALLOWLIST.ollama[0]");
    if (!namedImports(file, "./model-allowlist.ts").includes("MODEL_ALLOWLIST")) {
      problems.push("MODEL_ALLOWLIST is not imported from ./model-allowlist.ts");
    }
    return problems;
  });
}

describe("the model ID comes from the allowlist only (7.1, 7.2)", () => {
  it("initializes OLLAMA_MODEL_ID with MODEL_ALLOWLIST.ollama[0] and nothing else", () => {
    expect(modelIdProblems(readOllama())).toEqual([]);
  });

  const ALLOWLIST_IMPORT = 'import { MODEL_ALLOWLIST } from "./model-allowlist.ts";';
  it.each([
    [
      "a model ID typed by hand",
      `${ALLOWLIST_IMPORT}\nexport const OLLAMA_MODEL_ID = "typed-by-hand";`,
      "the initializer is not MODEL_ALLOWLIST.ollama[0]",
    ],
    [
      "an entry of another provider",
      `${ALLOWLIST_IMPORT}\nexport const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.openai[0];`,
      "the initializer is not MODEL_ALLOWLIST.ollama[0]",
    ],
    [
      "another entry of the ollama list",
      `${ALLOWLIST_IMPORT}\nexport const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.ollama[1];`,
      "the initializer is not MODEL_ALLOWLIST.ollama[0]",
    ],
    [
      "an assertion around the entry",
      `${ALLOWLIST_IMPORT}\nexport const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.ollama[0] as string;`,
      "the initializer is not MODEL_ALLOWLIST.ollama[0]",
    ],
    [
      "a fallback after the entry",
      `${ALLOWLIST_IMPORT}\nexport const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.ollama[0] ?? "x";`,
      "the initializer is not MODEL_ALLOWLIST.ollama[0]",
    ],
    [
      "a local list that shadows the allowlist",
      'const MODEL_ALLOWLIST = { ollama: ["x"] };\nexport const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.ollama[0];',
      "MODEL_ALLOWLIST is not imported from ./model-allowlist.ts",
    ],
    [
      "an allowlist imported from another file",
      'import { MODEL_ALLOWLIST } from "./other.ts";\nexport const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.ollama[0];',
      "MODEL_ALLOWLIST is not imported from ./model-allowlist.ts",
    ],
    [
      "an allowlist imported as a type only",
      'import type { MODEL_ALLOWLIST } from "./model-allowlist.ts";\nexport const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.ollama[0];',
      "MODEL_ALLOWLIST is not imported from ./model-allowlist.ts",
    ],
    [
      "an allowlist imported under another name",
      'import { MODEL_ALLOWLIST as LIST } from "./model-allowlist.ts";\nexport const OLLAMA_MODEL_ID = LIST.ollama[0];',
      "the initializer is not MODEL_ALLOWLIST.ollama[0]",
    ],
    [
      "no declaration",
      `${ALLOWLIST_IMPORT}\nexport const OTHER = MODEL_ALLOWLIST.ollama[0];`,
      "OLLAMA_MODEL_ID must be declared exactly once",
    ],
    [
      "two declarations",
      `${ALLOWLIST_IMPORT}\nconst OLLAMA_MODEL_ID = "x";\nexport { OLLAMA_MODEL_ID as ID };\nexport const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.ollama[0];`,
      "OLLAMA_MODEL_ID must be declared exactly once",
    ],
  ])("refuses %s", (_name, source, reason) => {
    expect(modelIdProblems(source)).toContain(reason);
  });

  it("accepts the declared shape, with or without a type annotation (control)", () => {
    const annotated = [
      'import { type AllowedModelId, MODEL_ALLOWLIST } from "./model-allowlist.ts";',
      'export const OLLAMA_MODEL_ID: AllowedModelId<"ollama"> = MODEL_ALLOWLIST.ollama[0];',
    ].join("\n");
    expect(modelIdProblems(annotated)).toEqual([]);
    expect(
      modelIdProblems(
        `${ALLOWLIST_IMPORT}\nexport const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.ollama[0];`,
      ),
    ).toEqual([]);
  });
});

// What reads the environment in a module: `process.env`, `import.meta.env`, and the runtimes' own handles
// (`Deno.env`, `Bun.env`). Comments do not count, because the syntax tree has no comment nodes to walk.
const ENVIRONMENT_NAMES = new Set(["process", "env", "globalThis", "Deno", "Bun"]);

function environmentReads(source: string): string[] {
  return withSourceFile(source, (file) => {
    const reads = new Set<string>();
    for (const node of walk(file)) {
      if (isMetaProperty(node)) reads.add("import.meta");
      if (isIdentifier(node) && ENVIRONMENT_NAMES.has(node.text)) reads.add(node.text);
    }
    return [...reads];
  });
}

describe("ollama.ts reads no environment variable (7.3)", () => {
  it("has no process, env, import.meta, globalThis, Deno, or Bun in its code", () => {
    expect(environmentReads(readOllama())).toEqual([]);
  });

  it.each([
    ["process.env", "const url = process.env.OLLAMA_URL;", "process"],
    ["a destructured env", "const { env } = process;", "env"],
    ["import.meta.env", "const url = import.meta.env.OLLAMA_URL;", "import.meta"],
    ["globalThis", "const url = globalThis.process;", "globalThis"],
    ["Deno.env", 'const url = Deno.env.get("OLLAMA_URL");', "Deno"],
    ["Bun.env", "const url = Bun.env.OLLAMA_URL;", "Bun"],
  ])("finds %s (control)", (_name, source, read) => {
    expect(environmentReads(source)).toContain(read);
  });

  it("finds nothing in a module that reads no environment, and ignores the words in comments (control)", () => {
    const source = [
      "// process.env is not read here.",
      "/** import.meta.env neither. */",
      'export const OLLAMA_BASE_URL = "http://example.test/v1";',
    ].join("\n");
    expect(environmentReads(source)).toEqual([]);
  });
});

describe("server-only mark of ollama.ts (1.7)", { timeout: 120_000 }, () => {
  it('has `import "server-only"` as a statement of its own', () => {
    const marked = withSourceFile(readOllama(), (file) =>
      file.statements.some(
        (statement) =>
          isImportDeclaration(statement) &&
          statement.importClause === undefined &&
          isStringLiteral(statement.moduleSpecifier) &&
          statement.moduleSpecifier.text === "server-only",
      ),
    );
    expect(marked).toBe(true);
  });

  /** Imports ollama.ts in a child Node process. The child runs Node's type stripping, as hello does. */
  function importOllama(extraArgs: readonly string[]) {
    expect(existsSync(join(REPO_ROOT, OLLAMA_PATH)), `${OLLAMA_PATH} must exist`).toBe(true);
    return runCommand(
      [
        resolveTool("node"),
        ...extraArgs,
        "--input-type=module",
        "--eval",
        `await import(${JSON.stringify(`./${OLLAMA_PATH}`)});`,
      ],
      { cwd: REPO_ROOT },
    );
  }

  it("fails to load under the default conditions, and the output names server-only", () => {
    const result = importOllama([]);

    expect(result.spawnError).toBeNull();
    expect(result.status, "default conditions: status").not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain("server-only");
  });

  it("loads under the react-server condition", () => {
    const result = importOllama(["--conditions=react-server"]);

    expect(result.spawnError).toBeNull();
    expect(result.status, `react-server: status (stderr: ${result.stderr.slice(0, 500)})`).toBe(0);
  });
});

const CHAT_PATH = "src/lib/ai/chat.ts";
const CHAT_REQUEST_PATH = "src/lib/ai/chat-request.ts";

/** The text of a source file under src. A missing file is the first thing to report, not a read error. */
function readSource(path: string): string {
  expect(existsSync(join(REPO_ROOT, path)), `${path} must exist`).toBe(true);
  return readText(path);
}

/**
 * Every module name that `file` loads or re-exports: static imports (type-only ones too), `export ... from`,
 * `import x = require(...)`, `import(...)` and `require(...)` calls whose argument is a plain string.
 */
function moduleSpecifiers(file: SourceFile): string[] {
  const names: string[] = [];
  const add = (node: Node | undefined): void => {
    if (node !== undefined && (isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node))) {
      names.push(node.text);
    }
  };
  for (const node of walk(file)) {
    if (isImportDeclaration(node) || isExportDeclaration(node)) {
      add(node.moduleSpecifier);
    } else if (isExternalModuleReference(node)) {
      add(node.expression);
    } else if (isCallExpression(node)) {
      const callee = node.expression;
      const loadsModule =
        callee.kind === SyntaxKind.ImportKeyword ||
        (isIdentifier(callee) && callee.text === "require");
      if (loadsModule) add(node.arguments[0]);
    }
  }
  return names;
}

/** What the model-injection rule refuses: a provider package, or the module that builds the Ollama model. */
function modelCreationImports(source: string): string[] {
  return withSourceFile(source, (file) =>
    moduleSpecifiers(file).filter(
      (name) => name.startsWith("@ai-sdk/") || /(^|\/)ollama(\.ts)?$/.test(name),
    ),
  );
}

describe("chat.ts does not create the model (1.1)", () => {
  it("imports no provider package and not ollama.ts", () => {
    expect(modelCreationImports(readSource(CHAT_PATH))).toEqual([]);
  });

  it("does import something, so that the check above is not reading an empty module list (control)", () => {
    const names = withSourceFile(readSource(CHAT_PATH), moduleSpecifiers);
    expect(names).toEqual(expect.arrayContaining(["ai", "server-only"]));
  });

  it.each([
    [
      "a static import of a provider",
      'import { createOpenAICompatible } from "@ai-sdk/openai-compatible";',
    ],
    ["a type import of a provider", 'import type { X } from "@ai-sdk/provider";'],
    ["a re-export from a provider", 'export * from "@ai-sdk/openai-compatible";'],
    ["a dynamic import of a provider", 'const mod = await import("@ai-sdk/openai-compatible");'],
    ["a require of a provider", 'const mod = require("@ai-sdk/openai-compatible");'],
    ["an import of ollama.ts", 'import { createOllamaModel } from "./ollama.ts";'],
    ["an import of ollama without the extension", 'import { createOllamaModel } from "./ollama";'],
    [
      "an import of ollama by its alias path",
      'import { createOllamaModel } from "@/lib/ai/ollama";',
    ],
  ])("finds %s (control)", (_name, source) => {
    expect(modelCreationImports(source)).not.toEqual([]);
  });

  it("accepts the modules that chat.ts is meant to use (control)", () => {
    const source = [
      'import "server-only";',
      'import { streamText } from "ai";',
      'import type { ModelObject } from "./basics.ts";',
      'import type { ChatMessage } from "./chat-request.ts";',
    ].join("\n");
    expect(modelCreationImports(source)).toEqual([]);
  });
});

describe.each([
  ["chat.ts", CHAT_PATH],
  ["chat-request.ts", CHAT_REQUEST_PATH],
])("server-only mark of %s (1.7)", { timeout: 120_000 }, (_name, path) => {
  it('has `import "server-only"` as a statement of its own', () => {
    const marked = withSourceFile(readSource(path), (file) =>
      file.statements.some(
        (statement) =>
          isImportDeclaration(statement) &&
          statement.importClause === undefined &&
          isStringLiteral(statement.moduleSpecifier) &&
          statement.moduleSpecifier.text === "server-only",
      ),
    );
    expect(marked).toBe(true);
  });

  /** Imports the module in a child Node process. The child runs Node's type stripping, as hello does. */
  function importModule(extraArgs: readonly string[]) {
    expect(existsSync(join(REPO_ROOT, path)), `${path} must exist`).toBe(true);
    return runCommand(
      [
        resolveTool("node"),
        ...extraArgs,
        "--input-type=module",
        "--eval",
        `await import(${JSON.stringify(`./${path}`)});`,
      ],
      { cwd: REPO_ROOT },
    );
  }

  it("fails to load under the default conditions, and the output names server-only", () => {
    const result = importModule([]);

    expect(result.spawnError).toBeNull();
    expect(result.status, "default conditions: status").not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain("server-only");
  });

  it("loads under the react-server condition", () => {
    const result = importModule(["--conditions=react-server"]);

    expect(result.spawnError).toBeNull();
    expect(result.status, `react-server: status (stderr: ${result.stderr.slice(0, 500)})`).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
// The two stage-3 mise tasks (requirements 7.6, 7.7, 8.5, 8.6). `dev` starts the development server
// for a learner (ADR-10). `e2e:all` runs every E2E spec, `@smoke` included, and CI runs it as one step of
// the verify job (ADR-8; that step is checked in hooks-config.test.ts). Neither task joins `verify` or
// `security`, and no git hook calls either; CI never starts `dev`.
// ---------------------------------------------------------------------------------------------

const WORKFLOW_DIRECTORY = join(REPO_ROOT, ".github", "workflows");

/** The description of a mise task. Throws when the task does not exist. */
function descriptionOf(name: string): string {
  const result = runCommand([resolveTool("mise"), "tasks", "ls", "--json"]);
  expectGateSuccess(result);
  const tasks: unknown = JSON.parse(result.stdout);
  if (!Array.isArray(tasks)) throw new Error("mise tasks ls --json: expected an array");
  const task = tasks.find(
    (candidate): candidate is { name: string; description?: unknown } =>
      typeof candidate === "object" &&
      candidate !== null &&
      "name" in candidate &&
      candidate.name === name,
  );
  if (task === undefined) throw new Error(`mise task "${name}" does not exist`);
  return typeof task.description === "string" ? task.description : "";
}

/** Every task that `name` reaches through `{ task }` entries or `mise run` lines, and the leaf commands on the way. */
function reachedFrom(
  name: string,
  tasks = new Set<string>(),
  commands: string[] = [],
): { tasks: Set<string>; commands: string[] } {
  for (const entry of taskRun(name)) {
    const reference =
      typeof entry === "string" ? /^mise run (\S+)$/.exec(entry.trim())?.[1] : entry.task;
    if (reference !== undefined) {
      if (!tasks.has(reference)) {
        tasks.add(reference);
        reachedFrom(reference, tasks, commands);
      }
    } else if (typeof entry === "string") {
      commands.push(entry);
    }
  }
  return { tasks, commands };
}

// Child processes run mise (spec 001 convention).
describe("dev and e2e:all tasks (7.6, 7.7, 8.5, 8.6)", { timeout: 120_000 }, () => {
  it("starts the development server with one command, `pnpm exec next dev` (7.6)", () => {
    expect(taskRun("dev")).toEqual(["pnpm exec next dev"]);
  });

  it("runs every E2E spec with one command and no tag filter, `pnpm exec playwright test` (8.5)", () => {
    expect(taskRun("e2e:all")).toEqual(["pnpm exec playwright test"]);
  });

  it.each(["dev", "e2e:all"])("gives %s a description (7.6, 8.5)", (name) => {
    expect(descriptionOf(name).trim()).not.toBe("");
  });

  it.each(["verify", "security"])(
    "does not reach dev or e2e:all from the %s task (7.7, 8.6)",
    (name) => {
      // Both tasks must exist first: a missing task is also unreachable, which would pass for the wrong reason.
      const devCommand = taskRun("dev")[0];
      const e2eAllCommand = taskRun("e2e:all")[0];
      const { tasks, commands } = reachedFrom(name);

      expect(tasks.size, `${name} must reach real tasks`).toBeGreaterThan(0);
      expect([...tasks]).not.toContain("dev");
      expect([...tasks]).not.toContain("e2e:all");
      expect(commands).not.toContain(devCommand);
      expect(commands).not.toContain(e2eAllCommand);
    },
  );

  it("is not called from lefthook.yml, so no git hook starts the server or the full E2E run (7.7, 8.6)", () => {
    taskRun("dev");
    taskRun("e2e:all");
    const text = readText("lefthook.yml");
    expect(text).not.toMatch(/mise run dev\b/);
    expect(text).not.toMatch(/next dev\b/);
    expect(text).not.toContain("e2e:all");
  });

  it("is not started by any workflow: CI never runs the development server (7.7)", () => {
    taskRun("dev");
    const files = readdirSync(WORKFLOW_DIRECTORY).filter((name) => /\.ya?ml$/.test(name));
    expect(files, "the workflows must be found").toContain("ci.yml");
    for (const file of files) {
      const text = readText(join(".github", "workflows", file));
      expect(text, `${file} must not run the dev task`).not.toMatch(/mise run dev\b/);
      expect(text, `${file} must not run next dev`).not.toMatch(/next dev\b/);
    }
  });
});
