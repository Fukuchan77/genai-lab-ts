# 004-structured-output — PDCA Do

## Wave 1 (tasks 1, 2.1) — 2026-11-29

Each task ran in its own worktree (`sdd-fleet-worker`) and was merged with `--no-ff` (`b63c024`, `6f63a66`). Task 2.1 was the wave's E2E runner (`mise run verify`); task 1 ran the five non-E2E steps. The integration gate (`mise run verify` on `6f63a66`: 21 files, 657 unit tests, `@smoke` 2 passed) was run on the merged result.

### Task 1 — Test Evidence

- RED: with a clean fixture (no forbidden names), (a) failed `expected [] to deeply equal [ { …(3) }, { …(3) } ]` (array mismatch, not ENOENT). (b)–(d) green from the start, as the task block predicts.
- GREEN: names written on fixture lines 5 and 6; `forbidden-apis.test.ts` + `chat-contract.test.ts` 136 passed.
- PROVE: removing the `tests/fixtures/` exclusion fails (b) with `tests/fixtures/forbidden-apis/uses-forbidden-api.txt:5 generateObject` / `:6 streamObject` (5.1, 5.2); excluding `src/` fails (d) `the scan must reach src: expected [ …(31) ] to include 'src/lib/ai/basics.ts'`. Restored (`cmp`).
- 5.4: `mise run test` lists `✓ tests/unit/forbidden-apis.test.ts (4 tests) 19ms`. Slowest test 4–5 ms.
- Commit: `cabcab6`.

### Task 2.1 — Test Evidence

- RED: both new test files failed to load, `Cannot find package '@/lib/ai/extract-task'` (module not yet written); 0 tests collected.
- GREEN: `extract-task.test.ts` 12 tests, `extract-task-contract.test.ts` 13 tests; `mise run verify` exit 0 (653 tests at the branch, `@smoke` 2).
- PROVE (19 mutations, restored and diffed): free text in the system text (1.5), `new Date()` in the system text (1.7), no `Output.object` (1.4, 5.5), `?? 0` on tokens (2.2), `title.trim()` (2.1), `...config` spread (1.2), SDK usage returned (2.2, 2.3), a tool offered (1.4), no `server-only` (1.9), import of `./ollama.ts` (1.1), reordered `TASK_FIELDS`, `Task` as an interface (2.9), enum and schema field removal; type-level: required `maxRetries`, index signature, optional `text`, string model (TS2741 / TS2578 / TS2345).
- Survivor: `z.object` instead of `z.strictObject` (2.6) — classified (a) closed later: task 2.3 tests the extra-key rejection through the SDK; task 8.1 lists this mutation. `additionalProperties: false` is emitted by Zod for plain `z.object` too, so 1.4 cannot catch it.
- Timing: slowest mock-only test 17 ms; child-process tests 250 ms and 123 ms.
- Commit: `b39e65a` (one commit: the pre-commit typecheck rejects a tests-only commit; test-first is shown by the RED above).

### Wave 1 ship review — 2026-11-29

- `.sdd/reviews/004-structured-output-wave1-review.md` (fallback `sdd-reviewer`; codex unavailable: `ICA_OPENAI_API_KEY` missing): APPROVE_WITH_NOTES, one MEDIUM. Adjudicated as stands → `/sdd-ship` NO-GO (judgment: the fix edits test code).
- 2.1 PROVE failure messages (from the worker's report): free text in the system text → "puts the reference date and the three field names in the system message, not the free text (1.5, 1.6)"; `new Date()` → "sends the same request whatever the clock says (1.7)"; `?? 0` → "returns undefined, not 0, for a count the model did not report (2.2)"; `title.trim()` → "returns title, priority and dueDate as the model gave them, spaces included (2.1)"; `...config` → "does not forward keys that are not settings, even when the type is widened (1.2)"; no `server-only` → the import-set test and "imports server-only itself, not only through ./basics.ts" (1.9); type-level: TS2741, TS2578 (×5 for the index signature), TS2345.
- 2.1 survivors added by the review: `.regex(/\S/)` removed (2.7), `z.iso.date()` → `z.string()` (2.8), `maxRetries ?? 0` (1.8) — (a) closed by tasks 2.3 and 2.4.

### Task 1 fix (`/sdd-impl 004-structured-output 1`) — Test Evidence

- RED: `FIXTURE_FINDINGS` extended to lines 7 (line comment), 8 (trailing comment), 10 (doc comment) before the fixture changed: `expected [ { …(3) }, { …(3) } ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(2) ]`.
- GREEN: fixture lines 7–11 added; `pnpm exec vitest run tests/unit/forbidden-apis.test.ts tests/unit/chat-contract.test.ts` → 2 files, 136 passed.
- PROVE: the scan made to drop `//…` and lines starting with `/**` or `*` fails the fixture test, missing lines 7, 8 and 10 (the same mutation was green before the fix). Restored (`cmp`).
- Re-review `.sdd/reviews/004-structured-output-1-fix-review.md`: APPROVE_WITH_NOTES; MEDIUM closed (comment-skipping mutations M, N and three variants now killed). Its LOW 1 (inline `/* … */` not in the control) was closed in the same fix: RED `expected [ …(5) ] to deeply equal [ …(6) ]` → fixture line 12 → GREEN; PROVE: stripping `/\/\*.*?\*\//g` before matching fails the fixture test (line 12 missing). Its LOW 2 (comment cases live only in a `.txt` file, so an extension-specific comment filter passes) is left below threshold: the `.txt` extension is ADR-8's choice.
- Wave 1 ship: GO (fallback reviewer; verify exit 0, 21 files, 657 tests, @smoke 2). Commits: cabcab6, b39e65a, c11ff91 (task 1 comment cases); merges b63c024, 6f63a66.

## Wave 2 (tasks 2.2, 3) — 2026-11-29

Each task ran in its own worktree (`sdd-fleet-worker`) and was merged with `--no-ff` in dependency order (`867fe57`, `1f92c7c`). Task 2.2 was the wave's E2E runner (`mise run verify`); task 3 ran the five non-E2E steps. Integration gate: `mise run verify` on `1f92c7c` — biome 65 files clean, typecheck clean, model-ids 0 findings, gitleaks 98 commits no leaks, `Test Files 21 passed (21)`, `Tests 690 passed (690)`, `@smoke` 2 passed.

### Task 2.2 — Test Evidence

- RED: `extract-task.test.ts` `Tests 25 failed | 18 passed (43)`; failures were `The instanceof assertion needs a constructor but undefined was given` (`ExtractConfigError` not exported) and `extractTask resolved with {"task":{…},"usage":{…}}` (an invalid setting reached the model). The 7 accept-side cases passed from the start and were each broken by a mutant below.
- GREEN: `extract-task.test.ts` 43 tests, `extract-task-contract.test.ts` 13; `mise run verify` exit 0 at the branch (688 tests, `@smoke` 2).
- PROVE (30 mutants, restored and diffed; the worker found no survivors, but the ship review found that a config copied onto the error as `cause` survived; `.trim() === ""` is an equivalent mutant — see "Task 2.2 fix" below): drop each of the three checks (9 / 13 / 7 failed); text check only `""` or only ASCII spaces; date checked by shape regex only (`2026-02-30`, `2027-02-29`, `2100-02-29` caught) or trimmed first; `>= 0` → `> 0` (`accepts maxRetries 0`) or `>= -1`; no `Number.isInteger`; three check-order swaps (order test); validation moved after the model call (`expected [ {...} ] to have a length of +0 but got 1`); synchronous throw; message leaking the text, the bad date or the `maxRetries` value (4.4); wrong `field`; wrong `name`; changed message format; `ExtractConfigError extends CallConfigError` (`expected ... to not be an instance of CallConfigError`); `maxRetries` ignored; every Feb 29 rejected.
- `referenceDate` and `TASK_SCHEMA.dueDate` now share `CALENDAR_DATE = z.iso.date()` (ADR-5: same rule as the schema).
- Timing: slowest new test 2 ms (`{ timeout: 1000 }`).
- Commit: `0098897`.

### Task 3 — Test Evidence

- RED: `expected false to be true` on `supportsStructuredOutputs` read from `createOllamaModel()` (narrowed with `in`, no assertion); `Tests 1 failed | 14 passed (15)`.
- GREEN: `pnpm exec vitest run tests/unit/extract-task-contract.test.ts tests/unit/chat-contract.test.ts tests/unit/chat-stream.test.ts tests/unit/chat-roundtrip.test.ts` → 175 passed (9.4: the stage 3 chat tests stay green).
- PROVE: flag set to `false`, and flag line removed — both fail with `expected false to be true`. Restored (`diff`).
- Timing: slowest new test 4 ms.
- Commit: `765f08f`.

### Wave 2 ship review — 2026-11-29

- `.sdd/reviews/004-structured-output-wave2-review.md` (fallback `sdd-reviewer`; codex unavailable: `ICA_OPENAI_API_KEY` missing): APPROVE_WITH_NOTES, one MEDIUM. Adjudicated as stands (mutant `Object.assign(new ExtractConfigError("text", …), { cause: config })` left `Tests 43 passed (43)`) → `/sdd-ship` NO-GO (judgment: the fix edits test code).

### Task 2.2 fix (`/sdd-impl 004-structured-output 2.2`) — Test Evidence

- New test "keeps the text out of the error's properties, not only the message, and has no cause (4.4)": for one bad value of each field, `error.cause` is `undefined` and `util.inspect(error, { depth: null, showHidden: true, getters: true })` does not contain the marker. The text row has a blank text, so only its `cause` check can catch a copy (limit, class (b)).
- RED: N/A as a first run — the current implementation already satisfies 4.4, so the test is green from the start (`Tests 1 passed | 43 skipped (44)`); this closes a test gap, not a behaviour gap.
- PROVE (10 mutants, restored, `git diff --stat -- src/` empty): `{ cause: config }` on the `text` / `referenceDate` / `maxRetries` error → `cause of the <field> error: expected { … } to be undefined`; on the `referenceDate` error, the text copied as a property, inside a `Map`, a nested `Error`, an array of `Error`s, a symbol key, a non-enumerable property, and a getter → each `the inspected referenceDate error: expected 'ExtractConfigError: referenceDate mus…' not to contain …`. The first version (own property names + `JSON.stringify`) missed the Map, nested-Error and symbol cases (re-review `.sdd/reviews/004-structured-output-2.2-fix-review.md`, APPROVE_WITH_NOTES); this version closes them. Task 8.1's R-3 list gains the config-error `cause` mutant.
- Timing: slowest run 4 ms.

### Wave 2 ship — 2026-11-29

- GO (fallback reviewer for the cross-family step; codex unavailable: `ICA_OPENAI_API_KEY` missing). Reviews: `.sdd/reviews/004-structured-output-wave2-review.md` (APPROVE_WITH_NOTES, the MEDIUM closed by the fix) and `.sdd/reviews/004-structured-output-2.2-fix-review.md` (APPROVE_WITH_NOTES, its LOW 1–3 closed or recorded).
- Gate on the shipped tree: `mise run verify` exit 0 — `Test Files 21 passed (21)`, `Tests 691 passed (691)` (690 before the 4.4 test), `@smoke` 2 passed.
- Commits: `0098897` (2.2), `765f08f` (3), `a0f78e6` (4.4 whole-error check); merges `867fe57`, `1f92c7c`.
- Left below the threshold: no upper bound on `maxRetries` (spec decision, same as stage 2); the text row of the 4.4 test cannot detect a copy other than `cause` (class (b), task 8.1 R-3); Ollama `json_schema` acceptance is task 5.
