import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Contract of the model selection that a behavior test cannot show (spec 006). This part checks the
 * dependency declaration (9.1): the three cloud provider packages that plan C9 declares are in
 * `dependencies`, each pinned to an exact version. No version number is used as an expected value
 * (constitution principle 9); the numbers live in `package.json` and `pnpm-lock.yaml` only.
 *
 * The checks read `package.json` as text. Nothing here imports a provider package or calls a model.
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
