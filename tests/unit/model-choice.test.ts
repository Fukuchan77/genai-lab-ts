import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { type ModelEnvName, type SelectedModel, selectModel } from "@/lib/ai/model";
import { MODEL_ALLOWLIST, PROVIDERS, type Provider } from "@/lib/ai/model-allowlist";
import { chooseModel, connectionHelp } from "../../scripts/model-choice.ts";

/**
 * Behavior of `scripts/model-choice.ts` (spec 006, 3.4, 3.5, 4.5, 4.6, 4.7, 5.5, 7.5): what the three manual
 * scripts share. `chooseModel` and `connectionHelp` take everything they touch as an argument, so a fake
 * `select` and two fake output lines are enough: no model call, no Ollama, no cloud provider, no network.
 *
 * Every value reaches `selectModel` through a fake `read` built from an object literal: the test process never
 * reads or writes its own environment (6.3). The API key is the obviously fake `changeme` (5.7). Model IDs come
 * from MODEL_ALLOWLIST, never typed here (9.3). The expected lines are written out from the requirements and
 * from the stage 2 to 5 guidance, not computed from the implementation.
 *
 * Threat scope (tasks.md, "Scope of the threat"): the leak checks stop an ordinary change from printing a value
 * that was set or a key in a display. They do not try to stop a rewrite written to evade them.
 */

const FAKE_KEY = "changeme";
// Markers that no other value contains: each one travels through a value that must not be printed.
const PROVIDER_MARKER = "PROVIDER_MARKER_3b7e";
const MODEL_MARKER = "MODEL_MARKER_8d21";

type CloudProvider = Exclude<Provider, "ollama">;
type EnvValues = Partial<Record<ModelEnvName, string>>;

/** The key variable of each cloud provider, written out here so that the expected lines do not use the source. */
const KEY_VARIABLE = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
} as const satisfies Record<CloudProvider, ModelEnvName>;

/** A fake `read` over `values`. */
function readerOf(values: EnvValues): (name: ModelEnvName) => string | undefined {
  return (name) => values[name];
}

/** The values for `provider` with its key set, so that only the provider and the model decide the result. */
function withKey(provider: Provider, rest: EnvValues = {}): EnvValues {
  if (provider === "ollama") return { AI_PROVIDER: provider, ...rest };
  return { AI_PROVIDER: provider, [KEY_VARIABLE[provider]]: FAKE_KEY, ...rest };
}

function selectedFor(provider: Provider, rest: EnvValues = {}): SelectedModel {
  return selectModel(readerOf(withKey(provider, rest)));
}

/**
 * A selection whose model object carries the key as an enumerable value. `SelectedModel` never does that (the
 * key stays closed inside the model object), so this stand-in makes the leak check meaningful: a help line
 * built from the values of `selected` would show the key.
 */
function selectedCarryingKey(provider: Provider): SelectedModel {
  const selected = selectedFor(provider);
  return { ...selected, model: Object.assign(selected.model, { apiKey: FAKE_KEY }) };
}

/** The two output lines as arrays, in call order, and the deps that fill them. */
function fakeDeps(select: () => SelectedModel) {
  const out: string[] = [];
  const err: string[] = [];
  const deps = {
    select,
    out: (line: string) => {
      out.push(line);
    },
    err: (line: string) => {
      err.push(line);
    },
  };
  return { deps, out, err };
}

/** Hidden, symbol and getter values included: what `JSON.stringify` and a plain `includes` skip. */
function everythingIn(value: unknown): string {
  return inspect(value, { depth: null, showHidden: true, getters: true });
}

function firstAndLast(provider: Provider): string[] {
  const ids: readonly string[] = MODEL_ALLOWLIST[provider];
  return [...new Set([ids[0] ?? "", ids[ids.length - 1] ?? ""])];
}

describe("chooseModel when the settings are valid (4.5, 5.5)", { timeout: 1000 }, () => {
  it.each(
    PROVIDERS.flatMap((provider) =>
      firstAndLast(provider).map((modelId) => ({ provider, modelId })),
    ),
  )(
    "prints the provider, then the model ID, and returns the model ($provider, $modelId)",
    ({ provider, modelId }) => {
      const selected = selectedFor(provider, { AI_MODEL: modelId });
      const { deps, out, err } = fakeDeps(() => selected);

      const result = chooseModel(deps);

      expect(out, "the standard output lines, in order").toEqual([
        `provider: ${provider}`,
        `model: ${modelId}`,
      ]);
      expect(err, "the standard error lines").toEqual([]);
      expect(result, "the returned model choice").toBe(selected);
      expect(everythingIn({ out, err }), "the displayed lines").not.toContain(FAKE_KEY);
    },
  );
});

describe("chooseModel when the settings are invalid (3.4, 3.5, 7.5)", { timeout: 1000 }, () => {
  const INVALID: readonly {
    readonly name: string;
    readonly values: EnvValues;
    /** The variable that the message must name. */
    readonly named: ModelEnvName;
  }[] = [
    {
      name: "an unknown provider",
      values: { AI_PROVIDER: PROVIDER_MARKER, AI_MODEL: MODEL_MARKER, OPENAI_API_KEY: FAKE_KEY },
      named: "AI_PROVIDER",
    },
    {
      name: "a model that is not allowlisted",
      values: { AI_PROVIDER: "ollama", AI_MODEL: MODEL_MARKER },
      named: "AI_MODEL",
    },
    {
      name: "a model that is not allowlisted, with a key set",
      values: { AI_PROVIDER: "anthropic", AI_MODEL: MODEL_MARKER, ANTHROPIC_API_KEY: FAKE_KEY },
      named: "AI_MODEL",
    },
    { name: "a missing key", values: { AI_PROVIDER: "openai" }, named: "OPENAI_API_KEY" },
  ];

  it.each(INVALID)(
    "prints the message once, prints no choice and returns null: $name",
    ({ values, named }) => {
      const select = () => selectModel(readerOf(values));
      // The message that `selectModel` gives for these values; chooseModel must show exactly that.
      let expectedMessage = "";
      try {
        select();
      } catch (error) {
        expectedMessage = error instanceof Error ? error.message : "";
      }
      expect(expectedMessage, "the message of the settings error").not.toBe("");
      const { deps, out, err } = fakeDeps(select);

      const result = chooseModel(deps);

      expect(result, "the returned model choice").toBeNull();
      expect(err, "the standard error lines").toEqual([expectedMessage]);
      expect(out, "the standard output lines").toEqual([]);
      expect(err.join("\n"), "the displayed message").toContain(named);
    },
  );

  it.each(INVALID)("shows no value that was set and no key: $name", ({ values }) => {
    const { deps, out, err } = fakeDeps(() => selectModel(readerOf(values)));

    chooseModel(deps);

    const shown = everythingIn({ out, err });
    expect(shown, "the displayed lines").not.toContain(PROVIDER_MARKER);
    expect(shown, "the displayed lines").not.toContain(MODEL_MARKER);
    expect(shown, "the displayed lines").not.toContain(FAKE_KEY);
  });
});

describe("chooseModel when the selection fails for another reason", { timeout: 1000 }, () => {
  const lookalike = Object.assign(new Error("a lookalike"), { name: "ModelConfigError" });
  it.each([
    { name: "an Error", thrown: new Error("select failed") as unknown },
    { name: "a TypeError", thrown: new TypeError("not a settings problem") as unknown },
    { name: "an Error that only has the name ModelConfigError", thrown: lookalike as unknown },
    { name: "a thrown string", thrown: "select failed" as unknown },
  ])("throws it again, unchanged, and prints nothing: $name", ({ thrown }) => {
    const { deps, out, err } = fakeDeps(() => {
      throw thrown;
    });

    let caught: unknown = "nothing was thrown";
    try {
      chooseModel(deps);
    } catch (error) {
      caught = error;
    }

    expect(caught, "what chooseModel threw").toBe(thrown);
    expect({ out, err }, "the displayed lines").toEqual({ out: [], err: [] });
  });
});

/** The statuses that a failed call can carry, with `undefined` for "could not connect". */
const STATUSES: readonly (number | undefined)[] = [undefined, 400, 401, 403, 404, 429, 500, 503];

const OLLAMA_START = "Start it (open the Ollama app, or run `ollama serve`), then pull the model:";
const OLLAMA_MODEL_ID = MODEL_ALLOWLIST.ollama[0];
const PULL_LINE = `  ollama pull ${OLLAMA_MODEL_ID}`;

/** Five rows for a cloud provider: the lines for no status, 401, 403, 404 and 500. */
function cloudRows(provider: CloudProvider) {
  const refused = [
    `${provider} refused the API key. Check ${KEY_VARIABLE[provider]} in .env.local.`,
  ];
  return [
    { provider, status: undefined, lines: [`Could not connect to ${provider}.`] },
    { provider, status: 401, lines: refused },
    { provider, status: 403, lines: refused },
    { provider, status: 404, lines: [] },
    { provider, status: 500, lines: [] },
  ];
}

const HELP_ROWS: readonly {
  readonly provider: Provider;
  readonly status: number | undefined;
  readonly lines: readonly string[];
}[] = [
  {
    provider: "ollama",
    status: undefined,
    lines: ["Could not connect to Ollama.", OLLAMA_START, PULL_LINE],
  },
  { provider: "ollama", status: 401, lines: [] },
  { provider: "ollama", status: 403, lines: [] },
  {
    provider: "ollama",
    status: 404,
    lines: ["Ollama is running, but the model is not pulled yet. Pull it:", PULL_LINE],
  },
  { provider: "ollama", status: 500, lines: [] },
  ...cloudRows("openai"),
  ...cloudRows("anthropic"),
  ...cloudRows("google"),
];

describe("connectionHelp (4.6, 4.7)", { timeout: 1000 }, () => {
  it("covers all four providers (the table is not empty)", () => {
    expect([...new Set(HELP_ROWS.map((row) => row.provider))].sort()).toEqual(
      [...PROVIDERS].sort(),
    );
  });

  it.each(HELP_ROWS)(
    "gives the lines for $provider with status $status",
    ({ provider, status, lines }) => {
      expect(connectionHelp(selectedFor(provider), status)).toEqual(lines);
    },
  );

  it.each(PROVIDERS.filter((provider) => provider !== "ollama"))(
    "never mentions Ollama for %s, whatever the status (4.6)",
    (provider) => {
      const selected = selectedFor(provider);

      const lines = STATUSES.flatMap((status) => connectionHelp(selected, status));

      // The check is not vacuous: the cloud provider does give lines for some statuses.
      expect(lines.length, "the lines for all statuses").toBeGreaterThan(0);
      expect(lines.join("\n")).not.toMatch(/ollama/i);
    },
  );

  it.each(PROVIDERS)("shows no key value for %s, whatever the status (5.5)", (provider) => {
    const selected = selectedCarryingKey(provider);
    // Control: the key can be reached through the values of `selected`, so the check below can fail.
    expect(JSON.stringify(selected), "the stand-in selection").toContain(FAKE_KEY);

    const lines = STATUSES.map((status) => connectionHelp(selected, status));

    expect(everythingIn(lines), "the help lines").not.toContain(FAKE_KEY);
  });
});
