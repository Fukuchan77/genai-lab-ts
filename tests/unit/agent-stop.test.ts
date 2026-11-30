import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import {
  AGENT_LIMIT_CEILINGS,
  AgentConfigError,
  type AgentConfigField,
  type AgentLimits,
  createGuardedAgent,
  DEFAULT_AGENT_LIMITS,
} from "@/lib/ai/agent";
import { createTaskStore } from "@/lib/ai/task-store";
import { listTasksEveryStep, scriptedModel, textReply } from "./helpers/agent-mock";

/**
 * Limits of the guarded agent (spec 005, Requirement 6; plan C3, ADR-8). This file covers what task 3.1 builds:
 * the defaults, the validation of the three limits, and how many generation requests `maxSteps` allows. The
 * cumulative-token and time behavior of `maxTotalTokens` and `timeoutMs` is task 3.4. The defaults and the
 * ceilings are read from the constants: the numbers are estimates (ADR-8) and are not written here.
 */

const LIMIT_FIELDS = ["maxSteps", "maxTotalTokens", "timeoutMs"] as const;
type LimitField = (typeof LIMIT_FIELDS)[number];

const REQUEST = "Please tidy my tasks.";

/** The error that `createGuardedAgent` throws for `limits`, or a failure of the test when it does not throw. */
function configErrorFor(limits: AgentLimits): AgentConfigError {
  const model = scriptedModel([textReply("never asked")]);
  try {
    createGuardedAgent({ model, store: createTaskStore(), limits });
  } catch (error) {
    if (error instanceof AgentConfigError) {
      expect(model.doGenerateCalls, "the model must not be called").toHaveLength(0);
      return error;
    }
    throw error;
  }
  throw new Error(`createGuardedAgent accepted ${inspect(limits)}`);
}

/** A `limits` object with one invalid item, and the other two items left out. */
function onlyOne(field: LimitField, value: number): AgentLimits {
  return { [field]: value };
}

/** How many generation requests a run makes when the model calls `listTasks` at every step. */
async function requestsMade(limits: AgentLimits | undefined): Promise<number> {
  const model = listTasksEveryStep();
  const agent = createGuardedAgent({ model, store: createTaskStore(), limits });
  await agent.start(REQUEST);
  return model.doGenerateCalls.length;
}

describe("defaults and ceilings (6.6, 6.7)", { timeout: 1000 }, () => {
  it.each(LIMIT_FIELDS)(
    "has a default of %s that is a positive integer not above its ceiling (6.7)",
    (field) => {
      const value = DEFAULT_AGENT_LIMITS[field];

      expect(Number.isInteger(value), `default ${field}`).toBe(true);
      expect(value, `default ${field}`).toBeGreaterThanOrEqual(1);
      expect(value, `default ${field} against its ceiling`).toBeLessThanOrEqual(
        AGENT_LIMIT_CEILINGS[field],
      );
    },
  );

  it("has defaults and ceilings for the same three items, and no item that switches a limit off (6.6)", () => {
    expect(Object.keys(DEFAULT_AGENT_LIMITS).sort()).toEqual([...LIMIT_FIELDS].sort());
    expect(Object.keys(AGENT_LIMIT_CEILINGS).sort()).toEqual([...LIMIT_FIELDS].sort());
  });

  it("accepts the defaults and the ceilings themselves as limits (they are valid values)", () => {
    const model = scriptedModel([]);

    expect(() =>
      createGuardedAgent({ model, store: createTaskStore(), limits: DEFAULT_AGENT_LIMITS }),
    ).not.toThrow();
    expect(() =>
      createGuardedAgent({ model, store: createTaskStore(), limits: AGENT_LIMIT_CEILINGS }),
    ).not.toThrow();
  });

  it("cannot be changed by a caller that ignores the types (6.6)", () => {
    // Under the types the constants are readonly. A caller that ignores them must still not be able to
    // raise a ceiling or a default, which would be a way to switch a limit off.
    expect(Object.isFrozen(DEFAULT_AGENT_LIMITS)).toBe(true);
    expect(Object.isFrozen(AGENT_LIMIT_CEILINGS)).toBe(true);
  });
});

describe("maxSteps default (6.1)", { timeout: 1000 }, () => {
  it("uses the default when no limits are given", async () => {
    expect(await requestsMade(undefined)).toBe(DEFAULT_AGENT_LIMITS.maxSteps);
  });

  it("uses the default when limits is empty", async () => {
    expect(await requestsMade({})).toBe(DEFAULT_AGENT_LIMITS.maxSteps);
  });

  it("uses the default when only other items are given", async () => {
    expect(await requestsMade({ timeoutMs: DEFAULT_AGENT_LIMITS.timeoutMs })).toBe(
      DEFAULT_AGENT_LIMITS.maxSteps,
    );
    expect(await requestsMade({ maxTotalTokens: DEFAULT_AGENT_LIMITS.maxTotalTokens })).toBe(
      DEFAULT_AGENT_LIMITS.maxSteps,
    );
  });

  it("uses the default when maxSteps is written out as undefined, not an unlimited loop", async () => {
    expect(await requestsMade({ maxSteps: undefined })).toBe(DEFAULT_AGENT_LIMITS.maxSteps);
  });

  it("ignores keys of limits that it does not know, so none of them can lift the default (6.6)", async () => {
    // The nested keys of `limits` are not checked by the types (plan, "Interfaces / Contracts"); the run
    // time reads the three items only. A value that looks like "no limit" must change nothing.
    const widened: AgentLimits & Record<string, unknown> = {
      unlimited: true,
      noLimit: true,
      stopWhen: [],
      maxStepCount: Number.POSITIVE_INFINITY,
    };

    expect(await requestsMade(widened)).toBe(DEFAULT_AGENT_LIMITS.maxSteps);
  });
});

describe("maxSteps given (6.2)", { timeout: 1000 }, () => {
  // The smallest value, one above the default, and the ceiling itself: a limit that is only clamped to the
  // default, or that is off by one at either end, would give a different number of requests.
  const GIVEN = [1, 2, DEFAULT_AGENT_LIMITS.maxSteps + 1, AGENT_LIMIT_CEILINGS.maxSteps];

  it.each(GIVEN)(
    "makes exactly %i generation requests when the model never finishes",
    async (steps) => {
      expect(await requestsMade({ maxSteps: steps })).toBe(steps);
    },
  );

  it("keeps the given values inside the ceiling, so the table above is valid", () => {
    expect(DEFAULT_AGENT_LIMITS.maxSteps + 1).toBeLessThanOrEqual(AGENT_LIMIT_CEILINGS.maxSteps);
  });

  it("takes maxSteps from the limits, with the other two items given at the same time", async () => {
    expect(
      await requestsMade({
        maxSteps: 3,
        maxTotalTokens: DEFAULT_AGENT_LIMITS.maxTotalTokens,
        timeoutMs: DEFAULT_AGENT_LIMITS.timeoutMs,
      }),
    ).toBe(3);
  });

  it("stops after one request when the model answers in text before the limit", async () => {
    // The limit is an upper bound: a model that finishes sooner is not asked again.
    const model = scriptedModel([textReply("done")]);
    const agent = createGuardedAgent({
      model,
      store: createTaskStore(),
      limits: { maxSteps: AGENT_LIMIT_CEILINGS.maxSteps },
    });

    await agent.start(REQUEST);

    expect(model.doGenerateCalls).toHaveLength(1);
  });
});

describe("invalid limits are refused before the model is called (6.3, 6.4, 6.5)", () => {
  const timeout = { timeout: 1000 } as const;

  // Not a positive integer (6.3). `-0` is zero. The strings and `null` are what a caller that ignores the types
  // can pass; none of them is a positive integer.
  const NOT_POSITIVE_INTEGERS: ReadonlyArray<readonly [string, number]> = [
    ["0", 0],
    ["-0", -0],
    ["a negative integer", -1],
    ["a fraction", 1.5],
    ["a fraction between 0 and 1", 0.5],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["-Infinity", Number.NEGATIVE_INFINITY],
  ];

  describe.each(LIMIT_FIELDS)("%s", (field) => {
    it.each(NOT_POSITIVE_INTEGERS)("refuses %s (6.3)", { timeout: 1000 }, (_label, value) => {
      const error = configErrorFor(onlyOne(field, value));

      expect(error.field).toBe(field);
    });

    it("refuses a value one above the ceiling (6.4)", timeout, () => {
      const error = configErrorFor(onlyOne(field, AGENT_LIMIT_CEILINGS[field] + 1));

      expect(error.field).toBe(field);
    });

    it("refuses a value far above the ceiling (6.4)", timeout, () => {
      expect(configErrorFor(onlyOne(field, Number.MAX_SAFE_INTEGER)).field).toBe(field);
      expect(configErrorFor(onlyOne(field, 1e21)).field).toBe(field);
    });

    it("accepts the ceiling itself and the value 1 (the boundaries of the range)", timeout, () => {
      const model = scriptedModel([]);
      const store = createTaskStore();

      expect(() => createGuardedAgent({ model, store, limits: onlyOne(field, 1) })).not.toThrow();
      expect(() =>
        createGuardedAgent({ model, store, limits: onlyOne(field, AGENT_LIMIT_CEILINGS[field]) }),
      ).not.toThrow();
    });
  });

  it(
    "refuses values of the wrong type that a caller can pass when the types are ignored (6.3)",
    timeout,
    () => {
      // JSON.parse returns `any`, which is how a value that is not a number reaches a typed parameter without
      // a type assertion: the shape of an object read from outside the program.
      const fromOutside: ReadonlyArray<readonly [LimitField, string]> = [
        ["maxSteps", '{ "maxSteps": "5" }'],
        ["maxSteps", '{ "maxSteps": null }'],
        ["maxTotalTokens", '{ "maxTotalTokens": true }'],
        ["timeoutMs", '{ "timeoutMs": [1000] }'],
      ];

      for (const [field, json] of fromOutside) {
        const limits: AgentLimits = JSON.parse(json);

        expect(configErrorFor(limits).field, json).toBe(field);
      }
    },
  );

  it(
    "reports the first invalid item in the order maxSteps, maxTotalTokens, timeoutMs (6.5)",
    timeout,
    () => {
      const bad = 0;

      expect(configErrorFor({ maxSteps: bad, maxTotalTokens: bad, timeoutMs: bad }).field).toBe(
        "maxSteps",
      );
      expect(configErrorFor({ maxTotalTokens: bad, timeoutMs: bad }).field).toBe("maxTotalTokens");
      expect(configErrorFor({ timeoutMs: bad }).field).toBe("timeoutMs");
      // A valid item in front does not hide an invalid one behind it.
      expect(configErrorFor({ maxSteps: 1, maxTotalTokens: bad, timeoutMs: bad }).field).toBe(
        "maxTotalTokens",
      );
      expect(configErrorFor({ maxSteps: 1, maxTotalTokens: 1, timeoutMs: bad }).field).toBe(
        "timeoutMs",
      );
    },
  );

  it("reports in that order whatever the order of the keys in the object", timeout, () => {
    expect(configErrorFor({ timeoutMs: 0, maxTotalTokens: 0, maxSteps: 0 }).field).toBe("maxSteps");
    expect(configErrorFor({ timeoutMs: 0, maxTotalTokens: 0 }).field).toBe("maxTotalTokens");
  });

  it(
    "does not call the model when the limits are valid either: creating an agent asks nothing",
    timeout,
    () => {
      const model = scriptedModel([textReply("never asked")]);

      createGuardedAgent({ model, store: createTaskStore(), limits: { maxSteps: 2 } });

      expect(model.doGenerateCalls).toHaveLength(0);
    },
  );

  it("makes no generation request after a refusal, and start is not reachable", timeout, () => {
    const model = listTasksEveryStep();

    expect(() =>
      createGuardedAgent({ model, store: createTaskStore(), limits: { maxSteps: 0 } }),
    ).toThrow(AgentConfigError);
    expect(model.doGenerateCalls).toHaveLength(0);
  });
});

describe("the message of a limit error (6.5)", { timeout: 1000 }, () => {
  // A marker for each field: a value that cannot appear in the message by chance. The value is above the
  // ceiling of every field, so each one is refused for being too large.
  const MARKERS: Readonly<Record<LimitField, number>> = {
    maxSteps: 987_654_321,
    maxTotalTokens: 876_543_219,
    timeoutMs: 765_432_198,
  };

  it.each(LIMIT_FIELDS)("names %s and says what is required, without the value", (field) => {
    const error = configErrorFor(onlyOne(field, MARKERS[field]));

    expect(error.message).toContain(field);
    expect(error.message).toMatch(/must be .+/);
    expect(error.message).not.toContain(String(MARKERS[field]));
    expect(error.cause, "cause").toBeUndefined();
    expect(error.approvalIds, "approvalIds of a limit error").toEqual([]);
    // The whole error, with hidden values, symbols and getters: a value copied into any property would show.
    expect(inspect(error, { depth: null, showHidden: true, getters: true })).not.toContain(
      String(MARKERS[field]),
    );
  });

  it("does not put the value of a fraction in the message either", () => {
    const fraction = 4.3217;
    const error = configErrorFor({ maxSteps: fraction });

    expect(error.message).not.toContain(String(fraction));
    expect(inspect(error, { depth: null, showHidden: true, getters: true })).not.toContain(
      String(fraction),
    );
  });

  it("is an AgentConfigError whose field is one of the limit items, not decisions", () => {
    const fields: AgentConfigField[] = LIMIT_FIELDS.map((field) =>
      configErrorFor(onlyOne(field, 0)),
    ).map((error) => error.field);

    expect(fields).toEqual([...LIMIT_FIELDS]);
  });
});
