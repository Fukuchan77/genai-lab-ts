HEAD: fdd5ed42f01a1d26cc7ca526c4554903fc9c4019 (target: the uncommitted working tree on top of HEAD)

# 004-structured-output — Task 2.2 fix adversarial review

Codex was not available (`ICA_OPENAI_API_KEY` missing). The fallback reviewer is Claude, the same model family as the
author, so this review may share the author's blind spots.

Scope: `git diff HEAD -- tests/unit/extract-task.test.ts specs/004-structured-output/tasks.md
specs/004-structured-output/pdca/do.md` (+20 test lines, tasks.md 2 lines changed and 1 placeholder removed, do.md +11/-1).
`src/lib/ai/extract-task.ts` is unchanged. Threat model (tasks.md 規約「脅威の範囲」): ordinary regressions only, such as
throwing SDK error text, attaching data as `cause`, or printing error objects. Deliberate evasion is out of scope.

## Gate evidence (run by the reviewer)

- `mise run verify`: every stage printed passing output, ending with the last stage, E2E `@smoke` `2 passed`:
  `Checked 65 files ... No fixes applied.`, `check:model-ids: scanned 63 files, 0 findings`, gitleaks
  `99 commits scanned ... no leaks found`, `Test Files 21 passed (21)`, `Tests 691 passed (691)` (690 + the 1 new test).
- Mutation runs: `pnpm exec vitest run tests/unit/extract-task.test.ts`. Before each mutant, the source was rewritten
  from a scratchpad copy, and it was restored from that copy afterwards. The final `git diff --exit-code -- src/` was
  clean. `git status --short` matched the starting state, apart from this report.

## Trigger resolution: `test-modified: tests/unit/extract-task.test.ts`

The trigger is **explained away**. The change is purely additive.

1. **Test integrity**: the hunk `@@ -451,5 +451,25 @@` adds lines only. No existing `expect`, helper, table, or
   `it` was changed, removed, or skipped. `expectConfigRejected` is unchanged, and the new test reuses it, so each new
   row also re-asserts `instanceof`, `field`, `name`, and zero model calls. There is no `.skip`, `.only`, or `todo`.
   The suite count rose from 43 to 44 (`Tests 44 passed (44)` when unmutated).
2. **Non-vacuous**: the reviewer ran 15 mutants of their own (table below). The test kills the `cause` mutant on all
   three fields. That covers both `Object.assign(..., { cause: config })` and `super(msg, { cause })` through the
   constructor, plus `cause: config.text`. It also kills extra-property leaks of the text when the leak is:
   - an enumerable property,
   - a non-enumerable property (`getOwnPropertyNames`),
   - an own getter (`Reflect.get` invokes it),
   - a nested plain object,
   - an array,
   - a rewritten `stack`.

   Five mutants survive: a `Map`, a nested `Error`, an array of `Error`s, a symbol key, and an `input` on the `text`
   error. The first four are outside the ordinary-regression model or nearly so (LOW). The last is inherent, because
   a valid marker-carrying text cannot be blank (LOW).
3. **MEDIUM closes**: wave 2's M1b and M1c (`cause: config` on the `referenceDate` and `text` errors) now fail with
   `cause of the <field> error: expected { … } to be undefined`. The record corrections in tasks.md and do.md are
   accurate in substance. A few phrases overstate the result (LOW findings below).

### Reviewer mutation table

| # | Mutation (on the throw for the named field) | Result |
|---|---|---|
| A | `text`: `Object.assign(err, { cause: config })` | KILLED: `cause of the text error: expected { text: ' \n\t', …(1) } to be undefined` |
| B | `referenceDate`: `{ cause: config }` | KILLED (cause) |
| C | `maxRetries`: `{ cause: config }` | KILLED (cause) |
| N | constructor `super(msg, { cause: lastConfig })` (all fields) | KILLED (cause, `text` row first) |
| Q | `text`: `{ cause: config.text }` (a blank string) | KILLED: `expected ' \n\t' to be undefined` |
| D | `referenceDate`: non-enumerable `input: config.text` via `defineProperty` | KILLED: `property input of the referenceDate error` |
| K | `maxRetries`: own getter `input` returning `config.text` | KILLED: `property input of the maxRetries error` |
| E | `maxRetries`: `{ details: { config } }` | KILLED: `property details ... '{"config":{"text":"  Send the quarter…'` |
| O | `referenceDate`: `{ inputs: [config.text] }` | KILLED: `property inputs` |
| L | `referenceDate`: `stack` replaced by a string with the text | KILLED: `property stack` |
| F | `referenceDate`: `{ details: new Map([["text", config.text]]) }` | **SURVIVED** (`JSON.stringify(Map)` is `{}`) |
| G | `referenceDate`: `{ original: new Error(config.text) }` | **SURVIVED** (`JSON.stringify(Error)` is `{}`) |
| P | `referenceDate`: `{ errors: [new Error(config.text)] }` | **SURVIVED** (same reason) |
| H | `referenceDate`: `{ [Symbol.for("input")]: config.text }` | **SURVIVED** (`getOwnPropertyNames` skips symbols) |
| J | `text`: `{ input: config.text }` | **SURVIVED** (the blank text holds no marker) |

## Critique

### [LOW] A nested `Error` (or a `Map`) under a non-`cause` property escapes the serialisation in the new check
**Location**: tests/unit/extract-task.test.ts:467-470
**Issue**: The check turns every property value into text with `JSON.stringify`. That function drops an `Error`'s non-enumerable `message` and serialises a `Map` as `{}`. As a result, a text body that sits inside such a value under a key other than `cause` is not seen.
**Evidence**: `const text = typeof value === "string" ? value : (JSON.stringify(value) ?? String(value));`. Mutants G (`{ original: new Error(config.text) }`), P (`{ errors: [new Error(config.text)] }`), and F (`Map`) leave `Tests 44 passed (44)`. Against the threat model: "wrap the upstream error" is the ordinary regression it names, and that regression goes to `cause`, which is checked strictly. Config validation also has no upstream error to wrap, so only a contrived `new Error(config.text)` reaches this gap.
**Confidence**: medium
**Fix**: Optional. Use `util.inspect(value, { depth: null, showHidden: true })` instead of `JSON.stringify`. It renders nested `Error` messages, `Map` and `Set` entries, and symbol keys, and it is the same rendering that "printing the error object" (the 規約's third example) would produce. Alternatively, run `util.inspect(error, …)` once on the whole error. If the test is not changed, record F, G, and P as (b) outside the threat model in task 8.1's R-3.

### [LOW] Symbol-keyed properties are not enumerated
**Location**: tests/unit/extract-task.test.ts:466
**Issue**: `Object.getOwnPropertyNames(error)` returns string keys only, so a symbol-keyed copy of the text is never inspected.
**Evidence**: Mutant H, `{ [Symbol.for("input")]: config.text }`, leaves `Tests 44 passed (44)`. Symbol keys are not an ordinary way to attach diagnostic data in this codebase (grep finds none in `src/`), so this is outside the threat model.
**Confidence**: medium
**Fix**: Optional. Use `Reflect.ownKeys(error)` (or the `util.inspect` change above, which covers this too). Otherwise, record H as (b) in R-3.

### [LOW] The `text` row checks only `cause`: its property loop cannot detect a copy of the text
**Location**: tests/unit/extract-task.test.ts:456-459, 466-471
**Issue**: The row uses `text: " \n\t"`, so the marker is absent from the very config whose text is under test. A copy of the text (or of the config) on the `text` error, under any name except `cause`, therefore passes. The comment "The text carries the marker" is not true for this row.
**Evidence**: `// The text carries the marker, so a setting that is copied onto the error ... shows up here`; `{ config: { ...CONFIG, text: " \n\t" }, field: "text" }`. Mutant J, `{ input: config.text }` on the text throw, leaves `Tests 44 passed (44)`. The gap is inherent: a text that carries the marker is not blank, so it would not be rejected under 4.1. What leaks is only whitespace, so no real data is exposed. do.md records this honestly: its 5 PROVE mutants list `input: config.text` only for `referenceDate` and `maxRetries`.
**Confidence**: high
**Fix**: Reword the comment so that it covers what each row can prove. For example: "For referenceDate and maxRetries the text carries the marker; a blank text cannot, so the text row relies on the cause check." Record J as (b), inherent and harmless, in R-3.

### [LOW] The record says the fix checks "the whole error", which overstates what was proven
**Location**: specs/004-structured-output/tasks.md:277 ("修正でエラー全体の確認を足して閉じた"); test name at tests/unit/extract-task.test.ts:455 ("keeps the text out of the whole error"); specs/004-structured-output/pdca/do.md:46 ("a config copied onto the error as `cause` or another property survived")
**Issue**: The wording overstates two things:
- The wave 2 review showed only `cause` survivors. M12, its extra-property mutant, held a constant and was not a leak. "or another property" / "ほかのプロパティ" is therefore an inference, not a recorded survivor.
- "the whole error" overstates coverage, given survivors F, G, H, P, and J.

**Evidence**: wave2 review table: "M1b ... SURVIVED", "M12 | extra enumerable property on the error with a constant value | SURVIVED (not a leak; harmless)".
**Confidence**: medium
**Fix**: In do.md and tasks.md, say that the review's survivors were the `cause` mutants (M1b, M1c), and that the fix also covers string-keyed own properties, but not symbol keys or values that `JSON.stringify` drops. Optionally narrow the test name, for example "own properties".

### [LOW] Wave 2's record LOW is only partly carried out: M6 is missing from do.md, and nothing was added to task 8.1's R-3
**Location**: specs/004-structured-output/pdca/do.md:46; specs/004-structured-output/tasks.md:493-512 (task 8.1)
**Issue**: The wave 2 LOW asked for three things:
- record M1b and M1c as (a),
- record M6 (`.trim() === ""`) as (b), equivalent,
- carry both into task 8.1's R-3 list.

tasks.md:277 notes M6 as 等価. do.md's corrected PROVE line does not mention it, and neither classification letter appears. Task 8.1's 漏えい bullet still lists only the `ExtractFailedError` leaks (3.6, ADR-4), not the config-error `cause` leak (4.4).
**Evidence**: do.md:46 mentions only the `cause`/property survivors. tasks.md 8.1: "漏えい: メッセージに `NoObjectGeneratedError.text` か issue の `message` を入れる、`cause` に SDK のエラーを持たせる（3.6、ADR-4）"; "設定: ... メッセージに値を入れる（4.4）" with no `cause` mutant.
**Confidence**: medium
**Fix**: Add "(a) M1b/M1c closed by the 2.2 fix; (b) M6 `.trim()` equivalent" to do.md. Add "`ExtractConfigError` に `cause` で設定を持たせる（4.4）" to the 設定 bullet of task 8.1. Task 8.1 says survivors are classified when it runs, so this can also be deferred there, but the record should say so.

### [LOW] `error.cause` must be `undefined`, which is stricter than spec 4.4's wording
**Location**: tests/unit/extract-task.test.ts:464
**Issue**: Spec 4.4 forbids only that the error contain the text body. The test bans any `cause`, so a future harmless cause, such as an inner error without data, would fail it.
**Evidence**: spec 4.4: "`text` の本文を含まない". The plan data model lists `cause: 持たない（ADR-4）` for `ExtractFailedError` only. For `ExtractConfigError` it lists just `field`, and the class has no `cause`, so the stricter assertion is consistent with the declared shape. The wave 2 review recommended it.
**Confidence**: low
**Fix**: None required. The plan's field table for `ExtractConfigError` declares no `cause`, which justifies the assertion. Optionally, add "`cause` — 持たない" to that plan row so that the test traces to a written design.

## Checked and found sound (no finding)

- **Additive only**: no assertion was weakened, and `expectConfigRejected` still pins the field, the class, `name`, and
  zero `doGenerateCalls` and `doStreamCalls` (7.5) for the three new rows.
- **No fake pass**: the loop runs over three fixed rows. `getOwnPropertyNames` on a V8 `Error` subclass always returns
  at least `stack`, `message`, `name`, and `field`, so the inner loop is never empty. `rejection()` fails when the call
  resolves.
- **Expected values trace to the requirement**: `TEXT_MARKER` is the spec's text body marker (4.4), not copied from
  the implementation's output.
- **`Reflect.get` and `unknown`**: there is no `any` and no type assertion, and Biome and typecheck are green.
- **tasks.md**: removing the two "Empty at generation" placeholders closes the wave 2 hygiene LOW. The 2.2-fix bullet
  (5 mutants, all failed, 4 ms) matches the reviewer's reproduction of the same mutants (A–C, D/O/K for the
  `input` variants) and the timings seen (2–4 ms).
- **do.md**: the RED is recorded honestly as N/A ("green from the start ... closes a test gap, not a behaviour gap").
  For a test that closes a mutant gap on correct code, the mutant runs are the right evidence.
- **Boundary**: the only test file touched is `tests/unit/extract-task.test.ts`, which is inside task 2.2's
  `_Boundary:_`. The spec files are orchestrator records.

## Verdict

APPROVE_WITH_NOTES

The wave 2 MEDIUM is closed. Every ordinary-regression form of a `cause` leak (all three fields, through `Object.assign`
or the constructor) is now killed, and so are string-keyed own-property copies of the text, including non-enumerable
ones, getters, nested objects, arrays, and `stack`. The remaining survivors are a `Map`, a nested `Error`, or a symbol
key holding the text, plus the inherent blank-text row. They sit at or beyond the edge of the threat model and are
LOW. The record overstates coverage slightly and leaves M6 and the 8.1 carry-over incomplete.

## Hallucination Signal

forced: false
