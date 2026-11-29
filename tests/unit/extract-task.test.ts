import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { type ExtractConfig, extractTask } from "@/lib/ai/extract-task";

/**
 * Acceptance tests of `extractTask` (spec 004). Only `MockLanguageModelV4` is used: no real model, no
 * Ollama, no network. Requests are counted and read with `doGenerateCalls` / `doStreamCalls`. Every
 * `describe` has a 1000 ms timeout per test (non-functional requirement, plan ADR-10).
 */

type GenerateResult = Awaited<ReturnType<MockLanguageModelV4["doGenerate"]>>;

const PER_TEST_TIMEOUT = { timeout: 1000 } as const;
const REFERENCE_DATE = "2026-12-04";
const OTHER_REFERENCE_DATE = "2027-03-09";
const TEXT_MARKER = "TEXT-BODY-MARKER-77d1";
/** Surrounding whitespace must reach the model as it is (1.5). */
const FREE_TEXT = `  Send the quarterly report to Ayumi by next Friday. ${TEXT_MARKER}  `;
const CONFIG: ExtractConfig = { text: FREE_TEXT, referenceDate: REFERENCE_DATE };

/** Token counts of one generation. `undefined` models a provider that does not report the count. */
interface Tokens {
  readonly input: number | undefined;
  readonly output: number | undefined;
}

/**
 * A successful generation whose text is `reply`. The counts are an object, not default parameters: a
 * default would replace an explicit `undefined` with a number and hide the case this helper exists to
 * build.
 */
function success(reply: string, tokens: Tokens = { input: 3, output: 5 }): GenerateResult {
  const { input, output } = tokens;
  return {
    content: [{ type: "text", text: reply }],
    finishReason: { unified: "stop", raw: "stop" },
    usage: {
      inputTokens: { total: input, noCache: input, cacheRead: undefined, cacheWrite: undefined },
      outputTokens: { total: output, text: output, reasoning: undefined },
    },
    warnings: [],
  };
}

/** The JSON text of a valid task reply. `overrides` replaces single fields. */
function taskReply(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    title: "Send the quarterly report",
    priority: "high",
    dueDate: "2026-12-04",
    ...overrides,
  });
}

function replying(result: GenerateResult = success(taskReply())): MockLanguageModelV4 {
  return new MockLanguageModelV4({ doGenerate: result });
}

/** The text of the system message of the first request the model received. */
function systemTextOf(model: MockLanguageModelV4): string {
  const system = model.doGenerateCalls[0]?.prompt[0];
  if (system?.role !== "system") {
    throw new Error(`the first message is not a system message: ${JSON.stringify(system)}`);
  }
  return system.content;
}

/** The parts of the JSON schema that 1.4 checks. A shape mismatch fails the parse with its path. */
const SCHEMA_VIEW = z.object({
  properties: z.record(z.string(), z.unknown()),
  required: z.array(z.string()),
  additionalProperties: z.literal(false),
});
const ENUM_VIEW = z.object({ enum: z.array(z.string()) });

afterEach(() => {
  // `vi.setSystemTime` mocks Date even without fake timers; restore it for the next test.
  vi.useRealTimers();
});

describe("a successful extraction (2.1, 2.2, 2.3)", PER_TEST_TIMEOUT, () => {
  it("returns title, priority and dueDate as the model gave them, spaces included (2.1)", async () => {
    const model = replying(
      success(taskReply({ title: "  Send the report  ", priority: "low", dueDate: "2028-02-29" })),
    );

    const result = await extractTask(model, CONFIG);

    expect(result.task).toStrictEqual({
      title: "  Send the report  ",
      priority: "low",
      dueDate: "2028-02-29",
    });
  });

  it("returns dueDate null as null (2.1)", async () => {
    const model = replying(success(taskReply({ dueDate: null })));

    const result = await extractTask(model, CONFIG);

    expect(result.task.dueDate).toBeNull();
    expect(result.task).toStrictEqual({
      title: "Send the quarterly report",
      priority: "high",
      dueDate: null,
    });
  });

  it("returns the reported token counts as they are (2.2)", async () => {
    const model = replying(success(taskReply(), { input: 17, output: 29 }));

    const result = await extractTask(model, CONFIG);

    expect(result.usage).toStrictEqual({ inputTokens: 17, outputTokens: 29 });
  });

  it("returns undefined, not 0, for a count the model did not report (2.2)", async () => {
    const neither = await extractTask(
      replying(success(taskReply(), { input: undefined, output: undefined })),
      CONFIG,
    );
    const onlyOutput = await extractTask(
      replying(success(taskReply(), { input: undefined, output: 4 })),
      CONFIG,
    );

    expect(neither.usage.inputTokens).toBeUndefined();
    expect(neither.usage.outputTokens).toBeUndefined();
    expect(onlyOutput.usage.inputTokens).toBeUndefined();
    expect(onlyOutput.usage.outputTokens).toBe(4);
  });

  it("returns a fresh plain result with exactly task and usage (2.3)", async () => {
    const result = await extractTask(replying(), CONFIG);

    expect(Object.keys(result).sort()).toEqual(["task", "usage"]);
    expect(Object.keys(result.task).sort()).toEqual(["dueDate", "priority", "title"]);
    expect(Object.keys(result.usage).sort()).toEqual(["inputTokens", "outputTokens"]);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(result.task)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(result.usage)).toBe(Object.prototype);
  });
});

describe("the request the model receives (1.2, 1.4, 1.5, 1.6, 1.7)", PER_TEST_TIMEOUT, () => {
  it("sends one generate request, no stream request, and no tools (1.4)", async () => {
    const model = replying();

    await extractTask(model, CONFIG);

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(model.doStreamCalls).toHaveLength(0);
    // toolChoice is not checked: the SDK fills in { type: "auto" } by itself (research I-2b).
    expect(model.doGenerateCalls[0]?.tools).toBeUndefined();
  });

  it("asks for JSON that follows the task schema (1.4)", async () => {
    const model = replying();

    await extractTask(model, CONFIG);

    const format = model.doGenerateCalls[0]?.responseFormat;
    expect(format?.type).toBe("json");
    const schema = SCHEMA_VIEW.parse(format?.type === "json" ? format.schema : undefined);
    expect(Object.keys(schema.properties).sort()).toEqual(["dueDate", "priority", "title"]);
    expect([...schema.required].sort()).toEqual(["dueDate", "priority", "title"]);
    expect(ENUM_VIEW.parse(schema.properties.priority).enum).toEqual(["low", "medium", "high"]);
  });

  it("sends a system message, then the free text unchanged as the only user message (1.5)", async () => {
    const model = replying();

    await extractTask(model, CONFIG);

    const prompt = model.doGenerateCalls[0]?.prompt ?? [];
    expect(prompt.map((message) => message.role)).toEqual(["system", "user"]);
    expect(prompt[1]).toEqual({ role: "user", content: [{ type: "text", text: FREE_TEXT }] });
  });

  it("puts the reference date and the three field names in the system message, not the free text (1.5, 1.6)", async () => {
    const model = replying();

    await extractTask(model, CONFIG);

    const system = systemTextOf(model);
    expect(system).toContain(REFERENCE_DATE);
    for (const field of ["title", "priority", "dueDate"]) {
      expect(system, `system text must name ${field}`).toContain(field);
    }
    expect(system).not.toContain(TEXT_MARKER);
  });

  it("sends the same request whatever the clock says (1.7)", async () => {
    vi.setSystemTime(new Date("2020-01-01T00:00:00Z"));
    const early = replying();
    await extractTask(early, CONFIG);

    vi.setSystemTime(new Date("2031-07-15T12:00:00Z"));
    const late = replying();
    await extractTask(late, CONFIG);

    expect(late.doGenerateCalls).toHaveLength(1);
    expect(late.doGenerateCalls[0]).toEqual(early.doGenerateCalls[0]);
  });

  it("changes only the date in the system text when only the reference date changes (1.7)", async () => {
    const first = replying();
    const second = replying();

    await extractTask(first, { ...CONFIG, referenceDate: REFERENCE_DATE });
    await extractTask(second, { ...CONFIG, referenceDate: OTHER_REFERENCE_DATE });

    const before = systemTextOf(first);
    const after = systemTextOf(second);
    expect(after).not.toBe(before);
    expect(after).toContain(OTHER_REFERENCE_DATE);
    expect(after).not.toContain(REFERENCE_DATE);
    expect(before.replaceAll(REFERENCE_DATE, OTHER_REFERENCE_DATE)).toBe(after);
    // Everything but the system message is the same request.
    expect(second.doGenerateCalls[0]?.prompt.slice(1)).toEqual(
      first.doGenerateCalls[0]?.prompt.slice(1),
    );
    expect(second.doGenerateCalls[0]?.responseFormat).toEqual(
      first.doGenerateCalls[0]?.responseFormat,
    );
  });

  it("does not forward keys that are not settings, even when the type is widened (1.2)", async () => {
    const plain = replying();
    const widened = replying();
    const extras: ExtractConfig & Record<string, unknown> = {
      ...CONFIG,
      temperature: 0.9,
      maxOutputTokens: 7,
      topP: 0.5,
      instructions: "SNEAKED-INSTRUCTIONS",
      system: "SNEAKED-SYSTEM",
    };

    await extractTask(plain, CONFIG);
    await extractTask(widened, extras);

    expect(widened.doGenerateCalls[0]?.temperature).toBeUndefined();
    expect(widened.doGenerateCalls[0]?.maxOutputTokens).toBeUndefined();
    expect(widened.doGenerateCalls[0]?.topP).toBeUndefined();
    expect(JSON.stringify(widened.doGenerateCalls[0]?.prompt)).not.toContain("SNEAKED");
    expect(widened.doGenerateCalls[0]).toEqual(plain.doGenerateCalls[0]);
  });
});
