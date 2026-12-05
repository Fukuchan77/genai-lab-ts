import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Node, SourceFile } from "typescript/ast";
import {
  isCallExpression,
  isIdentifier,
  isImportDeclaration,
  isNoSubstitutionTemplateLiteral,
  isPropertyAccessExpression,
  isStringLiteral,
} from "typescript/ast/is";
import { API } from "typescript/sync";
import { afterAll, describe, expect, it } from "vitest";
import { MODEL_ALLOWLIST, PROVIDERS } from "@/lib/ai/model-allowlist";
import { resolveTool, runCommand } from "./helpers/sandbox";

/**
 * Contract of the model selection that a behavior test cannot show (spec 006). This part checks the
 * dependency declaration (9.1): the three cloud provider packages that plan C9 declares are in
 * `dependencies`, each pinned to an exact version. No version number is used as an expected value
 * (constitution principle 9); the numbers live in `package.json` and `pnpm-lock.yaml` only.
 *
 * The checks read `package.json` as text. Nothing here imports a provider package or calls a model.
 *
 * The second part checks `src/lib/ai/model.ts` as a syntax tree (5.1, 1.8, 2.8): it carries the
 * `server-only` mark and loads only under the `react-server` condition, it writes no model ID of its
 * own, and it holds exactly one Zod object schema. The file is parsed as text, or imported in a child
 * Node process; it is never imported into this process here.
 */

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");

/** The packages plan C9 declares, one per cloud provider. */
const PROVIDER_PACKAGES = ["@ai-sdk/openai", "@ai-sdk/anthropic", "@ai-sdk/google"] as const;

/**
 * An exact stable version such as `1.2.3`. A range (`^1.2.3`, `~1.2.3`, `>=1`, `*`), a dist-tag
 * (`latest`, `canary`, `beta`), or a pre-release does not match (AGENTS.md "Scope and dependencies").
 */
const EXACT_VERSION = /^\d+\.\d+\.\d+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The `dependencies` field of `package.json`, as a name-to-spec map. */
function readDependencies(): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
  if (!isRecord(parsed)) throw new Error("package.json: expected a JSON object");
  const dependencies = parsed.dependencies;
  if (!isRecord(dependencies)) throw new Error('package.json: "dependencies" is missing');
  return dependencies;
}

describe("provider package declarations (spec 006, 9.1)", { timeout: 1000 }, () => {
  it("declares the three cloud provider packages in dependencies", () => {
    const declared = Object.keys(readDependencies());
    const missing = PROVIDER_PACKAGES.filter((name) => !declared.includes(name));
    expect(missing, "provider packages missing from dependencies").toEqual([]);
  });

  it("pins each cloud provider package to an exact version", () => {
    const dependencies = readDependencies();
    const notExact = PROVIDER_PACKAGES.filter((name) => {
      const spec = dependencies[name];
      return typeof spec !== "string" || !EXACT_VERSION.test(spec);
    });
    expect(notExact, "provider packages without an exact version").toEqual([]);
  });
});

const MODEL_PATH = "src/lib/ai/model.ts";

/** The text of `model.ts`. A missing file is the first thing to report, not a read error. */
function readModel(): string {
  expect(existsSync(join(REPO_ROOT, MODEL_PATH)), `${MODEL_PATH} must exist`).toBe(true);
  return readFileSync(join(REPO_ROOT, MODEL_PATH), "utf8");
}

// The syntax checks use the TypeScript compiler API that the `typescript` package ships (`typescript/sync`
// talks to the native compiler over a pipe), the same way as chat-contract.test.ts. No new dependency.
let sharedApi: API | undefined;
let sourceCount = 0;

afterAll(() => {
  sharedApi?.close();
});

/** Parses `source` and hands its syntax tree to `use`. The tree is only valid while `use` runs. */
function withSourceFile<T>(source: string, use: (file: SourceFile) => T): T {
  sharedApi ??= new API({ cwd: REPO_ROOT });
  sourceCount += 1;
  using lease = sharedApi.createSourceFile(`/virtual/model-contract-${sourceCount}.ts`, source);
  return use(lease.sourceFile);
}

function* walk(node: Node): Generator<Node> {
  yield node;
  for (const child of node.childrenIter()) yield* walk(child);
}

/** Whether `source` has `import "server-only";` as a statement of its own. */
function hasServerOnlyMark(source: string): boolean {
  return withSourceFile(source, (file) =>
    file.statements.some(
      (statement) =>
        isImportDeclaration(statement) &&
        statement.importClause === undefined &&
        isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === "server-only",
    ),
  );
}

/** The allowlisted model IDs written as string literals in `source`. Comments do not count. */
function modelIdLiterals(source: string): string[] {
  const ids = new Set<string>(PROVIDERS.flatMap((provider) => [...MODEL_ALLOWLIST[provider]]));
  return withSourceFile(source, (file) => {
    const found: string[] = [];
    for (const node of walk(file)) {
      if ((isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node)) && ids.has(node.text)) {
        found.push(node.text);
      }
    }
    return found;
  });
}

/** How many calls of the form `z.object(...)` `source` holds. Comments and strings do not count. */
function zodObjectCalls(source: string): number {
  return withSourceFile(source, (file) => {
    let count = 0;
    for (const node of walk(file)) {
      if (
        isCallExpression(node) &&
        isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "object" &&
        isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "z"
      ) {
        count += 1;
      }
    }
    return count;
  });
}

describe("server-only mark of model.ts (5.1)", { timeout: 120_000 }, () => {
  it('has `import "server-only"` as a statement of its own', () => {
    expect(hasServerOnlyMark(readModel())).toBe(true);
  });

  /** Imports model.ts in a child Node process, with the type stripping the scripts use. */
  function importModel(extraArgs: readonly string[]) {
    readModel();
    return runCommand(
      [
        resolveTool("node"),
        ...extraArgs,
        "--input-type=module",
        "--eval",
        `await import(${JSON.stringify(`./${MODEL_PATH}`)});`,
      ],
      { cwd: REPO_ROOT },
    );
  }

  it("fails to load under the default conditions, and the output names server-only", () => {
    const result = importModel([]);

    expect(result.spawnError).toBeNull();
    expect(result.status, "default conditions: status").not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain("server-only");
  });

  it("loads under the react-server condition", () => {
    const result = importModel(["--conditions=react-server"]);

    expect(result.spawnError).toBeNull();
    expect(result.status, `react-server: status (stderr: ${result.stderr.slice(0, 500)})`).toBe(0);
  });

  it("finds no mark in a file without one (control)", () => {
    expect(hasServerOnlyMark('import { z } from "zod";\nexport const a = 1;')).toBe(false);
  });
});

describe("model.ts writes no model ID and has one schema (1.8, 2.8)", { timeout: 1000 }, () => {
  it("has no allowlisted model ID as a string literal", () => {
    expect(modelIdLiterals(readModel())).toEqual([]);
  });

  it("holds exactly one z.object schema", () => {
    expect(zodObjectCalls(readModel())).toBe(1);
  });

  it("finds a typed model ID and counts each schema (control)", () => {
    const id = MODEL_ALLOWLIST.anthropic[0];
    const source = [
      `// ${MODEL_ALLOWLIST.openai[0]} in a comment and z.object( in a comment do not count`,
      `const a = ${JSON.stringify(id)};`,
      "const b = z.object({});",
      "const c = z.object({ d: z.string() });",
      'const e = other.object({}); const f = "z.object(";',
    ].join("\n");
    expect({ ids: modelIdLiterals(source), schemas: zodObjectCalls(source) }).toEqual({
      ids: [id],
      schemas: 2,
    });
  });
});
