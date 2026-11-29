HEAD: fdd5ed42f01a1d26cc7ca526c4554903fc9c4019

# 004-structured-output — Wave 2 adversarial review (tasks 2.2, 3)

Codex was not available (`ICA_OPENAI_API_KEY` missing). The fallback reviewer is Claude, the same model family as the
authors, so this review may share their blind spots.

Scope: `git diff 2b7f82b..HEAD` (commits `0098897` task 2.2, `765f08f` task 3, merges `867fe57` and `1f92c7c`,
tracking commit `fdd5ed4`). Threat model (tasks.md 規約「脅威の範囲」): the leak checks guard against ordinary regressions
(throwing SDK error text, attaching an error or data as `cause`, printing error objects). They do not guard against
deliberate rewrites that slip past the tests. Tasks 2.3 (violation classification) and 2.4 (call-failure
normalisation) are out of scope.

## Gate evidence (run by the reviewer)

- `mise run verify`: exit 0. `Checked 65 files ... No fixes applied.`, typecheck clean,
  `check:model-ids: scanned 63 files, 0 findings`, gitleaks `99 commits scanned. no leaks found`,
  `Test Files 21 passed (21)`, `Tests 690 passed (690)`, E2E `@smoke` `2 passed`.
- The mutation runs used `pnpm exec vitest run <file>`. The file was restored from a backup after each run, and the
  runs ended with `git diff --exit-code` clean.
- The working tree was clean before the review. The only file the review adds is this report.

## Trigger resolution

The trigger was the `/sdd-ship` cross-family review, run here by the fallback reviewer.

1. **Boundary**: confirmed clean.
   - `0098897` touches only `src/lib/ai/extract-task.ts` and `tests/unit/extract-task.test.ts`, which is the task 2.2
     boundary.
   - `765f08f` touches only `src/lib/ai/ollama.ts` and `tests/unit/extract-task-contract.test.ts`, which is the task 3
     boundary.
   - `fdd5ed4` touches `specs/004-structured-output/tasks.md` (checkboxes and Implementation Notes) and
     `pdca/do.md`. Both are workflow artifacts written by the orchestrator.
2. **Dependencies**: none added. The diff has zero lines in `package.json` or `pnpm-lock.yaml`. The new test imports
   are `APICallError` from `ai`, `CallConfigError` from `@/lib/ai/basics`, and `createOllamaModel` from
   `@/lib/ai/ollama`, all of which already exist in the repository.
3. **Test integrity**: no existing test was modified, deleted, or skipped. The only removed test line is the widened
   import in `extract-task.test.ts` (`import { type ExtractConfig, extractTask }`). Moving `dueDate` to the shared
   `CALENDAR_DATE` constant changes no behaviour. I copied the `2b7f82b` versions of `extract-task.ts` and
   `basics.ts` to the scratchpad, ran the old and new `extractTask` against the same mock, and compared:
   - The `responseFormat` sent to the model is **IDENTICAL**. It is
     `"dueDate":{"anyOf":[{"type":"string","format":"date","pattern":"^(?:...)$"},{"type":"null"}]}`, with all
     three fields required and `additionalProperties:false`. No `$ref` or `$defs` appears, because `CALENDAR_DATE`
     is used only once inside the schema tree.
   - `TASK_SCHEMA.safeParse` gives the same verdict on both versions for `2028-02-29`, `2027-02-29`, `2026-02-30`,
     `2026-2-3`, `null`, `"2026-12-04\n"`, and `" 2026-12-04"`.
4. **Non-vacuous**: I ran 15 mutations of my own (table below). Twelve were killed. The ones that matter and survived
   are M1b and M1c, a `cause: config` leak (MEDIUM finding). M6 (`.trim() === ""`) is an equivalent mutant: in JS,
   `String.prototype.trim` and `\s` use the same WhiteSpace and LineTerminator set. M10 is a prior, deferred
   survivor. The expected values trace to the requirement text:
   - Bad dates: the four from tasks.md, plus `2026-13-01` and `2027-02-29` from the glossary "実在する日付".
   - Leap days: `2028-02-29` (2.8), plus `2000-02-29` and `2100-02-29` for the century rule.
   - `maxRetries`: `0` is accepted, and with 0 retries one request is made, which shows that the value reaches the
     SDK (4.3).
   - Order: `text`, then `referenceDate`, then `maxRetries` (ADR-5).
   - Message format: `<field> must be <requirement>` (plan Interfaces).

   None of the new tests matched a Phase 3.5 false-green pattern:
   - The `rejection()` helper fails the test when the call resolves.
   - The `Set` size check has a non-empty input.
   - The `it.each` tables have 7, 11, 5, 3, and 2 rows.
   - The `in`-narrowing helper has a control case.
5. **Requirement fidelity**: 4.1, 4.2, 4.3, 7.5, 6.1 (as far as the flag goes; the live check is task 5), and 9.4
   are implemented as written. 4.4 is met in the message but is tested only through the message (MEDIUM finding).
   The code rules hold:
   - No `any` and no type assertions in the diff. The only `as const` is the pre-existing `PER_TEST_TIMEOUT`.
   - The forbidden names `generateObject` and `streamObject` appear nowhere in the diff (grep is empty, and the
     forbidden-API scan is green).
   - `createOpenAICompatible(` and `11434` appear only in `ollama.ts` (the `chat-contract.test.ts` scan is green).
   - The validation is plain code at a function boundary, not an HTTP, environment, tool, or LLM boundary. It has
     the same shape as stage 2's `validate`.
6. **verify**: exit 0, with 690 tests (21 files) and 2 `@smoke` E2E tests. This matches the integration gate
   recorded in do.md.

### Reviewer mutation table

| # | Mutation | File | Result |
|---|----------|------|--------|
| M1b | `throw Object.assign(new ExtractConfigError("referenceDate", ...), { cause: config })` | extract-task.ts | **SURVIVED** (43/43) |
| M1c | the same for the `text` error | extract-task.ts | **SURVIVED** (43/43) |
| M2 | shared `CALENDAR_DATE = z.string()` | extract-task.ts | KILLED (13 failed, 4.2) |
| M3 | `Number.isNaN(Date.parse(referenceDate))` | extract-task.ts | KILLED (10 failed: unpadded, Feb 30, Apr 31, common-year Feb 29 ...) |
| M4 | `maxRetries < 0` only | extract-task.ts | KILLED (1.5, NaN, Infinity, 4.4) |
| M5 | `Number.isFinite` instead of `Number.isInteger` | extract-task.ts | KILLED (1.5, 4.4) |
| M6 | `config.text.trim() === ""` | extract-task.ts | SURVIVED: equivalent mutant |
| M7 | `config.text.length === 0` | extract-task.ts | KILLED (8 failed) |
| M8 | ASCII-only whitespace class `/[^ \t\n\r]/` | extract-task.ts | KILLED (full-width space, no-break space, mixed) |
| M9 | `supportsStructuredOutputs: false` | ollama.ts | KILLED (`has supportsStructuredOutputs set to true ...`) |
| M10 | `dueDate: z.string().nullable()` (`dueDate` side only) | extract-task.ts | SURVIVED (prior: closed by task 2.3) |
| M11 | `if (config.maxRetries !== 0) validate(config)` | extract-task.ts | SURVIVED (contrived; no bad-text case uses `maxRetries: 0`) |
| M12 | extra enumerable property on the error with a constant value | extract-task.ts | SURVIVED (not a leak; harmless) |
| M15 | `validate(config)` removed | extract-task.ts | KILLED (25 failed) |
| M1 | `cause` from an always-undefined global | extract-task.ts | SURVIVED (no-op; replaced by M1b and M1c) |

## Critique

### [MEDIUM] The config-error leak check reads only `message`, so a `cause: config` regression carries the text body unnoticed
**Location**: tests/unit/extract-task.test.ts:335-350 (`expectConfigRejected`) and :409-452 (the 4.4 test); src/lib/ai/extract-task.ts:53-60
**Issue**: Spec 4.4 requires the setting error itself to not contain the `text` body. The tests check only `error.message`. Attaching the config (or the text) as `cause` is exactly the "ordinary regression" the 規約 threat model names ("`cause` に SDK のエラーを持たせる"), and it stays green.
**Evidence**: spec 4.4: "THE 4.1〜4.3 の設定エラー SHALL ... `text` の本文を含まない". tasks.md 規約: "`cause` に SDK のエラーを持たせる ... などの変更を防ぐ". In reviewer mutations M1b and M1c, `throw Object.assign(new ExtractConfigError("referenceDate", ...), { cause: config })` leaves `Tests 43 passed (43)`, while `error.cause.text` contains `TEXT-BODY-MARKER-77d1`. Task 2.2's RED list asks only about the message, so the gap starts in tasks.md, not in the worker.
**Confidence**: high
**Fix**: Who must change: the tests (the spec stands). In `expectConfigRejected`, add `expect(error.cause).toBeUndefined()`, plus a check that no own property value of the error contains `TEXT_MARKER`. Mirror the `error.cause === undefined` check that task 2.3 plans for `ExtractFailedError` (ADR-4). Re-run M1b and M1c to show that they are killed.

### [LOW] The task 2.2 evidence says "30 mutants, no survivors", but survivors exist
**Location**: specs/004-structured-output/pdca/do.md ("Task 2.2 — Test Evidence", PROVE line); specs/004-structured-output/tasks.md:277
**Issue**: The record claims that every mutant was detected. The `cause` leak mutant (M1b) survives, and the `.trim()` mutant (M6) is equivalent but unrecorded. Spec 7.9 requires every surviving mutant to be classified.
**Evidence**: do.md: "PROVE (30 mutants, restored and diffed, no survivors)". tasks.md:277: "変異 30 件をすべて検出（生き残りなし）". Reviewer M1b, M1c, and M6: SURVIVED.
**Confidence**: high
**Fix**: Record M1b and M1c as class (a), closed by the MEDIUM fix, and M6 as class (b), equivalent. Carry both into task 8.1's R-3 list.

### [LOW] The task 3 test checks a provider instance property as a proxy for "the schema reaches Ollama"
**Location**: tests/unit/extract-task-contract.test.ts:209-229
**Issue**: The test asserts `supportsStructuredOutputs === true` on the model object, not the effect ADR-7 wants (`response_format.type === "json_schema"` in the request body). The proxy is valid only while `@ai-sdk/openai-compatible` keys the request on that instance property.
**Evidence**: I confirmed that the proxy holds for 3.0.96. In `node_modules/@ai-sdk/openai-compatible/dist/index.js`, `this.supportsStructuredOutputs` is set at line 449 and is the only switch for the warning (line 495) and for `response_format: { type: "json_schema", json_schema: { schema, strict, name } }` (lines 519-527). The `.d.ts` declares it as `readonly supportsStructuredOutputs: boolean` (line 123). `createOllamaModel()` takes no `fetch`, so a body-level offline test would need a signature change outside the plan.
**Confidence**: low
**Fix**: None required now. Optionally add a note to research.md R-3 that the property is the provider's switch at the pinned version, so that a future `@ai-sdk/openai-compatible` bump re-checks it (the test fails loudly if the property disappears).

### [LOW] Ollama acceptance of `json_schema` with `strict: true` is still unverified (prior: deferred to task 5)
**Location**: src/lib/ai/ollama.ts:21-27
**Issue**: With the flag on, every structured-output request now sends `json_schema` with `strict: true` (the provider default) and `name: "response"`. Whether Ollama's OpenAI-compatible endpoint honours or rejects this is still open.
**Evidence**: dist line 490: `const strictJsonSchema = compatibleOptions?.strictJsonSchema ?? true;`. research.md I-8 "未確認". tasks.md task 3: "Ollama でスキーマが受け付けられるかはタスク 5 で確かめる". The chat route is unaffected: `response_format` is built only when `responseFormat?.type === "json"`, and the flag changes nothing else in the provider (grep shows 4 uses, all for structured output).
**Confidence**: medium
**Fix**: None in this wave. Task 5 must exercise `mise run extract` against a live Ollama and roll back ADR-7 if the request is rejected.

### [LOW] `maxRetries` has no upper bound
**Location**: src/lib/ai/extract-task.ts:71-76
**Issue**: Any non-negative integer, for example `1e9`, is accepted and handed to the SDK. This makes an effectively unbounded retry loop possible against a failing endpoint.
**Evidence**: `!(Number.isInteger(config.maxRetries) && config.maxRetries >= 0)`. `Number.isInteger(1e9)` is true. Spec 4.3 asks only for "0 以上の整数", and stage 2's `validate` (basics.ts) has the same rule, so this is not a deviation.
**Confidence**: low
**Fix**: Who must change: undecided (spec). Accept the current rule as it stands, or leave a cap to stage 8 (limits).

### [LOW] Placeholder HTML comments left in filled Implementation Notes
**Location**: specs/004-structured-output/tasks.md:277, :304
**Issue**: The "Empty at generation" placeholder is still there after the notes were filled. At line 277 it is glued to the end of the 2.2 bullet, and at line 304 it sits under the task 3 note.
**Evidence**: tasks.md:277 ends with `...（統合 `867fe57`）。<!-- Empty at generation. Implementer appends 1-3 bullet learnings after completing this major task. -->`.
**Confidence**: high
**Fix**: Delete both placeholders.

### [LOW] The `dueDate`-only `z.string()` survivor remains open (prior: stands, closed by task 2.3)
**Location**: src/lib/ai/extract-task.ts:28
**Issue**: Replacing only the `dueDate` rule with `z.string().nullable()` still passes all 58 tests across both files. Sharing `CALENDAR_DATE` closes only the shared-constant variant.
**Evidence**: Reviewer M10: `Tests 58 passed (58)`. tasks.md:277 already says this ("`dueDate` 側だけの置き換えは引き続きタスク 2.3 で閉じる").
**Confidence**: high
**Fix**: Covered by task 2.3's 2.8 cases. Keep it on the task 8.1 list.

## Checked and found sound (no finding)

- **4.1**:
  - Seven blank inputs are rejected: empty, a space, several spaces, `\n\t`, a full-width space, a no-break space,
    and mixed whitespace.
  - Two inputs that are not blank are accepted: `"x"`, and text padded with whitespace.
  - `/\S/` matches JS whitespace exactly like stage 2's `.trim()`.
- **4.2**:
  - `z.iso.date().validate` is a real Zod 4.6 type guard (research I-6), and it rejects a trailing newline (JS `$`
    has no multiline match).
  - The accepted dates are also written into the system text.
- **4.3**:
  - `-1`, `1.5`, `NaN`, `±Infinity` are rejected.
  - `0` gives 1 request and `1` gives 2 requests when every call fails with a 503 that has `retry-after-ms: "0"`.
    The value therefore reaches the SDK.
  - `undefined` skips the check (the `CONFIG` constant omits `maxRetries`).
- **4.4**:
  - The message is `<field> must be <requirement>` and is constant for each field (`Set` size 1).
  - Neither the value nor `TEXT_MARKER` appears in the message.
  - The field name is held in `field`.
  - The error is not an instance of `CallConfigError` (ADR-5).
  - `name` is `"ExtractConfigError"`.
- **Order**: the five combinations in the order test pin `text`, then `referenceDate`, then `maxRetries`.
- **7.5**: every rejection asserts `doGenerateCalls` and `doStreamCalls` of length 0.
- **Rejection, not a synchronous throw**: `validate` runs inside the `async` function, so the caller always gets a
  rejected promise.
- **6.1 / ADR-7**: the flag is passed at provider creation, and the public name and signature of `createOllamaModel`
  are unchanged.
- **9.4**: `chat-contract.test.ts` stays green inside verify. The new test names neither marker.
- **Timeouts**: both new `describe`s use `{ timeout: 1000 }`. The slowest new tests were 2 ms and 4 ms (do.md).
- **Zero-tolerance list**: no TODO or FIXME, no catch-all, no O(n²) work, no unrequested behaviour, and no new
  dependency.

## Verdict

APPROVE_WITH_NOTES

The behaviour of tasks 2.2 and 3 matches the spec, and the shared `CALENDAR_DATE` changes nothing about the schema sent
to the model. The MEDIUM finding is a gap in test fidelity on 4.4, which the threat model covers explicitly: a `cause`
leak of the text body passes every test. It should be closed, within task 2.2's boundary or in task 2.3 alongside the
matching `ExtractFailedError.cause` check, before ship. The remaining findings are LOW record, hygiene, or deferred
items.

## Hallucination Signal

forced: false

## Adjudication (orchestrator, /sdd-ship)

| Finding | Decision | Evidence |
|---|---|---|
| MEDIUM: config-error leak check reads only `error.message` (`tests/unit/extract-task.test.ts:335-350`) | stands | Mutant `throw Object.assign(new ExtractConfigError("text", …), { cause: config })` at `extract-task.ts:66` → `pnpm exec vitest run tests/unit/extract-task.test.ts`: `Tests 43 passed (43)`. Spec 4.4: the error 「`text` の本文を含まない」. Restored, `git diff --exit-code` clean. |
| LOW: do.md / tasks.md say "30 mutants, no survivors" but the `cause` mutants survive and the `.trim()` mutant is unrecorded | stands (mechanical, deferred) | Not fixed: a judgment finding is present, so `/sdd-ship` Step 3.5 applies no mechanical fixes. Correct the record together with the fix. |
| LOW: task 3 reads the model property, not the request body | stands, no change | Valid at the pinned provider; the test fails loudly if the property disappears. |
| LOW: Ollama `json_schema` + `strict` unverified | deferred | Task 5. |
| LOW: no upper bound on `maxRetries` | escalated (below threshold) | Same as stage 2; a spec decision, not a fix. |
| LOW: leftover "Empty at generation" comments in tasks.md | stands (mechanical, deferred) | Same reason as above. |
| LOW: `dueDate`-only `z.string()` survivor | deferred | Task 2.3. |

Ship verdict: **NO-GO** — the MEDIUM finding stands, and its fix edits test code (judgment class). Nothing was committed by `/sdd-ship`; the wave checkpoint is not opened.
