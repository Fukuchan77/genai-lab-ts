import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { inspect } from "node:util";
import type { SourceFile } from "typescript/ast";
import { isImportDeclaration, isStringLiteral } from "typescript/ast/is";
import { API } from "typescript/sync";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  ModelConfigError,
  type ModelEnvName,
  selectModel,
  selectModelFromEnv,
} from "@/lib/ai/model";
import { checkModelEnvAtStartup, type StartupDeps } from "@/lib/ai/model-startup";
import { isolatedEnv, resolveTool, runCommand } from "./helpers/sandbox";

// Keeps the real implementation and records the calls, so that the default `select` of the startup check can
// be seen without reading the process environment (6.3): a test replaces one call with `mockImplementationOnce`.
vi.mock("@/lib/ai/model", { spy: true });

/**
 * Acceptance tests of the check that runs when the Web server starts (spec 006, requirements 3.1, 3.2, 3.5,
 * 3.6, 5.1, 5.5 and 7.5; plan C3, ADR-4).
 *
 * The first part gives `checkModelEnvAtStartup` fake dependencies, so that it neither reads the process
 * environment nor ends the test process: the error that the fake `select` throws is the real
 * `ModelConfigError` that `selectModel` builds from a fake `read` that holds marker values (the pattern
 * leak-check-inspects-the-whole-error). The second part loads `model-startup.ts` in a child Node process to
 * see its `server-only` mark, in the form of `chat-contract.test.ts`.
 */

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const MODEL_STARTUP_PATH = "src/lib/ai/model-startup.ts";

/** Marker values that must never appear in what the check prints. The key is the obviously fake `changeme` (5.7). */
const PROVIDER_MARKER = "zzz-provider-marker";
const MODEL_MARKER = "zzz-model-marker";
const FAKE_KEY = "changeme";

/** A child process gets all five names explicitly, empty, so that the developer's shell cannot reach it (ADR-8). */
const EMPTY_MODEL_ENV = {
  AI_PROVIDER: "",
  AI_MODEL: "",
  OPENAI_API_KEY: "",
  ANTHROPIC_API_KEY: "",
  GOOGLE_GENERATIVE_AI_API_KEY: "",
} as const;

type EnvValues = Partial<Record<ModelEnvName, string>>;

/** The real ModelConfigError that `selectModel` throws for `values`, which reach it through a fake `read`. */
function configError(values: EnvValues): ModelConfigError {
  let thrown: unknown;
  try {
    selectModel((name) => values[name]);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, "selectModel must throw a ModelConfigError").toBeInstanceOf(ModelConfigError);
  if (!(thrown instanceof ModelConfigError)) throw new Error("unreachable");
  return thrown;
}

/** Fake dependencies that record every call, and the order of `err` and `exit` across them. */
function fakeDeps(select: () => unknown) {
  const order: string[] = [];
  const selectFn = vi.fn(select);
  const err = vi.fn((_text: string) => {
    order.push("err");
  });
  const exit = vi.fn((_code: number) => {
    order.push("exit");
  });
  const deps: StartupDeps = { select: selectFn, err, exit };
  return { deps, select: selectFn, err, exit, order };
}

/** What `fn` throws, told apart from a function that returns (a thrown `undefined` is still a throw). */
function outcomeOf(fn: () => void): { readonly threw: boolean; readonly value: unknown } {
  try {
    fn();
  } catch (error) {
    return { threw: true, value: error };
  }
  return { threw: false, value: undefined };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(selectModelFromEnv).mockReset();
});

const REJECTED_SETTINGS: readonly (readonly [string, EnvValues])[] = [
  ["an invalid provider", { AI_PROVIDER: PROVIDER_MARKER, AI_MODEL: MODEL_MARKER }],
  [
    "an invalid model with a key",
    { AI_PROVIDER: "openai", OPENAI_API_KEY: FAKE_KEY, AI_MODEL: MODEL_MARKER },
  ],
  ["an invalid model and a missing key", { AI_PROVIDER: "anthropic", AI_MODEL: MODEL_MARKER }],
  ["a missing key", { AI_PROVIDER: "google" }],
];

describe("a configuration error ends the start with one sentence (3.2, 3.5, 5.5, 7.5)", {
  timeout: 1000,
}, () => {
  it.each(REJECTED_SETTINGS)(
    "prints the sentence once and exits with 1 for %s",
    (_name, values) => {
      const error = configError(values);
      const fake = fakeDeps(() => {
        throw error;
      });

      const outcome = outcomeOf(() => checkModelEnvAtStartup(fake.deps));

      expect(outcome.threw, "a configuration error must be handled, not thrown").toBe(false);
      expect(fake.select).toHaveBeenCalledTimes(1);
      expect(fake.err.mock.calls, "err calls").toEqual([[error.message]]);
      expect(fake.exit.mock.calls, "exit calls").toEqual([[1]]);
      // The real `process.exit` never returns, so the sentence has to come out first.
      expect(fake.order, "order of the calls").toEqual(["err", "exit"]);
    },
  );

  it.each(REJECTED_SETTINGS)("names every invalid variable for %s", (_name, values) => {
    const error = configError(values);
    const fake = fakeDeps(() => {
      throw error;
    });

    checkModelEnvAtStartup(fake.deps);

    expect(error.variables.length, "the error must name a variable").toBeGreaterThan(0);
    const printed = String(fake.err.mock.calls[0]?.[0]);
    for (const name of error.variables) {
      expect(printed, `the sentence must name ${name}`).toContain(name);
    }
  });

  it.each(REJECTED_SETTINGS)("leaves out every value that was set for %s", (_name, values) => {
    const error = configError(values);
    const fake = fakeDeps(() => {
      throw error;
    });

    checkModelEnvAtStartup(fake.deps);

    // Something must have been printed, or an empty output would pass the check below for nothing.
    expect(fake.err, "err calls").toHaveBeenCalledTimes(1);
    expect(fake.exit, "exit calls").toHaveBeenCalledTimes(1);
    // inspect with hidden, symbol and getter values reaches what JSON.stringify and the message skip.
    const everything = [
      inspect([fake.err.mock.calls, fake.exit.mock.calls], {
        depth: null,
        showHidden: true,
        getters: true,
      }),
      JSON.stringify([fake.err.mock.calls, fake.exit.mock.calls]),
    ].join("\n");
    for (const marker of [PROVIDER_MARKER, MODEL_MARKER, FAKE_KEY]) {
      expect(everything, `the output must not contain ${marker}`).not.toContain(marker);
    }
  });
});

describe("any other error is thrown again as it is (3.2, ADR-4)", { timeout: 1000 }, () => {
  it.each([
    ["an Error", new Error(`failed with ${PROVIDER_MARKER}`)],
    ["a TypeError", new TypeError("not a function")],
    ["a thrown string", "not an error object"],
  ])("throws %s again and prints and exits nothing", (_name, thrown) => {
    const fake = fakeDeps(() => {
      throw thrown;
    });

    const outcome = outcomeOf(() => checkModelEnvAtStartup(fake.deps));

    expect(outcome.threw, "the error must be thrown again").toBe(true);
    expect(outcome.value, "the thrown value").toBe(thrown);
    expect(fake.err).not.toHaveBeenCalled();
    expect(fake.exit).not.toHaveBeenCalled();
  });
});

describe("valid settings print nothing and do not exit (3.6)", { timeout: 1000 }, () => {
  it("calls select once and calls neither err nor exit", () => {
    const fake = fakeDeps(() => ({ provider: "ollama" }));

    const outcome = outcomeOf(() => checkModelEnvAtStartup(fake.deps));

    expect(outcome.threw, "valid settings must not throw").toBe(false);
    expect(fake.select).toHaveBeenCalledTimes(1);
    expect(fake.err).not.toHaveBeenCalled();
    expect(fake.exit).not.toHaveBeenCalled();
  });

  it("writes nothing to the console with the default dependencies", () => {
    const writes = (["error", "warn", "info", "log"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    checkModelEnvAtStartup({ select: () => ({ provider: "ollama" }) });

    expect(
      writes.map((spy) => spy.mock.calls),
      "console calls",
    ).toEqual([[], [], [], []]);
    expect(exit).not.toHaveBeenCalled();
  });
});

describe("the default dependencies (ADR-4)", { timeout: 1000 }, () => {
  it("print with console.error and end with process.exit", () => {
    const error = configError({ AI_PROVIDER: PROVIDER_MARKER });
    const print = vi.spyOn(console, "error").mockImplementation(() => {});
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

    checkModelEnvAtStartup({
      select: () => {
        throw error;
      },
    });

    expect(print.mock.calls, "console.error calls").toEqual([[error.message]]);
    expect(exit.mock.calls, "process.exit calls").toEqual([[1]]);
  });

  it("choose the model with selectModelFromEnv", () => {
    const error = configError({ AI_PROVIDER: PROVIDER_MARKER });
    vi.mocked(selectModelFromEnv).mockImplementationOnce(() => {
      throw error;
    });
    const fake = fakeDeps(() => undefined);

    checkModelEnvAtStartup({ err: fake.err, exit: fake.exit });

    expect(vi.mocked(selectModelFromEnv)).toHaveBeenCalledTimes(1);
    expect(fake.select, "the fake select is not given, so it is not called").not.toHaveBeenCalled();
    expect(fake.err.mock.calls, "err calls").toEqual([[error.message]]);
    expect(fake.exit.mock.calls, "exit calls").toEqual([[1]]);
  });
});

// ---------------------------------------------------------------------------------------------
// The server-only mark (5.1). plan "Requirements Traceability" puts this check in `model-contract.test.ts`;
// the task that writes it runs in the same wave as the one that owns that file, so it lives here (tasks.md 3.1).
// ---------------------------------------------------------------------------------------------

// The syntax check parses the source text with the TypeScript compiler API that the `typescript` package
// already ships (`typescript/sync` talks to the native compiler over a pipe: no network, no new dependency).
// The file is only read as text here; the child process below is what loads it.
let sharedApi: API | undefined;

afterAll(() => {
  sharedApi?.close();
});

/** Parses `source` and hands its syntax tree to `use`. The tree is only valid while `use` runs. */
function withSourceFile<T>(source: string, use: (file: SourceFile) => T): T {
  sharedApi ??= new API({ cwd: REPO_ROOT });
  using lease = sharedApi.createSourceFile("/virtual/model-startup.ts", source);
  return use(lease.sourceFile);
}

describe("server-only mark of model-startup.ts (5.1)", { timeout: 120_000 }, () => {
  // The module imports `model.ts`, which has its own mark, so the child process alone cannot tell whether
  // `model-startup.ts` holds one: the syntax check does (a mark in a comment or a string is not a statement).
  it('has `import "server-only"` as a statement of its own', () => {
    expect(
      existsSync(join(REPO_ROOT, MODEL_STARTUP_PATH)),
      `${MODEL_STARTUP_PATH} must exist`,
    ).toBe(true);
    const marked = withSourceFile(
      readFileSync(join(REPO_ROOT, MODEL_STARTUP_PATH), "utf8"),
      (file) =>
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

  /** Imports the module in a child Node process. The child runs Node's type stripping, as the scripts do. */
  function importModule(extraArgs: readonly string[]) {
    expect(
      existsSync(join(REPO_ROOT, MODEL_STARTUP_PATH)),
      `${MODEL_STARTUP_PATH} must exist`,
    ).toBe(true);
    return runCommand(
      [
        resolveTool("node"),
        ...extraArgs,
        "--input-type=module",
        "--eval",
        `await import(${JSON.stringify(`./${MODEL_STARTUP_PATH}`)});`,
      ],
      { cwd: REPO_ROOT, env: { ...isolatedEnv(), ...EMPTY_MODEL_ENV } },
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
