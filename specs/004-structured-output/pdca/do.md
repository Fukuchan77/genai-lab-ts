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

## Wave 3 (task 2.3) — 2026-11-29

One task, run in the main session with `/sdd-impl` (no fleet: the wave has one task). Start SHA `7833442`.

### Task 2.3 — Test Evidence

- RED: `extract-task.test.ts` `Tests 26 failed | 48 passed (74)`; failures were `The instanceof assertion needs a constructor but undefined was given` (`ExtractFailedError` not exported). The accept-side cases (`low`/`medium`/`high`, `dueDate: null`, `2028-02-29`) passed from the start and were each broken by a mutant below.
- GREEN: `ExtractFailedError` (`reason`, `violations`, no `cause`), `ExtractFailureReason`, `ExtractViolation`, `isTaskField`, `violationsOf`, `toExtractFailure`; `result.output` read inside the same `try` as `generateText` (I-2b). Other errors are rethrown unchanged until task 2.4. `extract-task.test.ts` 78 tests (34 new).
- Test gap found by PROVE: Zod emits issues in schema order with one `unrecognized_keys` issue for all extra keys, so no SDK-path reply reaches the dedupe/sort rule or the non-ZodError branch (mutant "issues mapped without dedupe or sort" survived, 74 passed). Two tests now make the mock throw a built `NoObjectGeneratedError` (a `ZodError` with out-of-order and duplicate issues; a plain `Error` cause); the SDK rethrows it unchanged.
- PROVE (12 mutants, restored, `cmp` against the backup): reversed `VIOLATION_ORDER` (3 failed); no dedupe/sort (1); `TASK_PRIORITIES` without `medium` (2); `dueDate` not nullable (2); every Feb 29 rejected (2); `cause` kept on the mismatch error (1, 3.6); `NoOutputGeneratedError` passed through (2, `length` / `content-filter`); mismatch classified as unparsable (21); `unrecognized_keys` mapped to `shape` (4); reply text in the unparsable message (2); non-ZodError branch removed (1); title rule `regex(/[^ ]/)` (1, the new tab/newline/full-width case).
- Timing: slowest new test 2 ms (`{ timeout: 1000 }`).

### Task 2.3 review — 2026-11-29

- Risk trigger `test-modified: tests/unit/extract-task.test.ts` (risk-triggers.sh): explained away — only imports and a new `describe` were added. Fallback `sdd-reviewer` (codex unavailable: `ICA_OPENAI_API_KEY` missing): `.sdd/reviews/004-structured-output-2.3.md`, APPROVE_WITH_NOTES, six LOW; four fixed, two dismissed (see its Adjudication).

### Wave 3 ship — 2026-11-29

- GO. Cross-family step: codex unavailable (`ICA_OPENAI_API_KEY` missing); the `/sdd-impl` Step 4.5 fallback review `.sdd/reviews/004-structured-output-2.3.md` (APPROVE_WITH_NOTES, all LOW, adjudicated) stands for this diff.
- Gate on the shipped tree: `mise run gate` (= `verify`) exit 0 — `Test Files 21 passed (21)`, `Tests 725 passed (725)` (691 before wave 3; +34 in `extract-task.test.ts` under "rejecting a reply that is not a task"), `@smoke` 2 passed.
- Commit: `dd38b3e` (2.3).
- Left below the threshold: the public `ExtractFailedError` constructor accepts states `extractTask` never builds (plan's declared interface); raw SDK call errors pass through until task 2.4.

## Wave 4 (tasks 2.4 and 4) — 2026-11-29

`/sdd-fleet` with two workers, one worktree each. Start SHA `4ba948b`. Task 2.4 owned E2E; task 4 ran the five non-E2E gate steps. The task 4 worker stopped on a rate limit and was resumed from its uncommitted worktree.

### Task 2.4 — Test Evidence

- RED: `extract-task.test.ts` `8 failed | 78 passed (86)`. Failures: `expected AI_APICallError: busy … to be an instance of CallFailedError` (503, `maxRetries` 0), `expected AI_RetryError: Failed after N attempts … to be an instance of CallFailedError` (N = 2, 3, 4; and 3 for 1.8), `expected AI_APICallError: denied … to be an instance of CallFailedError` (401), and `expected [] to strictly equal [ [Function CallFailedError] ]` (3.5).
- GREEN: `export` added to `toCallFailedError`; `extractTask` throws `toCallFailedError(error, maxRetries)` after the two SDK-error checks. Worker gate: `mise run verify` exit 0, `Tests 733 passed (733)`, `@smoke` 2.
- PROVE (13 mutants, restored, `diff` against backup, 0 survivors): `maxRetries ?? 0` (2 failed, the 2.1 survivor, now closed), `?? 1` (1), call failures rethrown raw (8), `DEFAULT_MAX_RETRIES` for the classification (1), stage 2 rule before the NoObject check (29), every failure `retries-exhausted` (3), `attempts` 2 for an unwrapped error (13), message appends `JSON.stringify(cause)` (8), `cause` dropped (15), `wouldRetry = false` (3), `ExtractConfigError extends ExtractFailedError` (2), `Symbol.hasInstance` matching any Error (1), system text in the message (7).
- Timing: slowest new test 4 ms (`{ timeout: 1000 }`).

### Task 4 — Test Evidence

- RED: `extract-task-script.test.ts` `16 failed | 70 passed (86)`: 14 × `ENOENT … scripts/extract-task.ts`, 2 × the missing `[tasks.extract]` and its empty description.
- GREEN: `scripts/extract-task.ts` and `[tasks.extract]`. Worker gate (five non-E2E steps): `check`, `typecheck` (script included), `check:model-ids`, `check:secrets`, `test` — `Tests 811 passed (811)`.
- PROVE (56 mutants across the script, `mise.toml`, `lefthook.yml` and both workflow files; hashes re-checked): 55 failed; 1 survived (an unrelated extra `const TEXT2 = 'x';`) — benign, because 6.2 is pinned by the `text: TEXT` call-shape test and concatenation is caught.
- Timing: slowest new test 1.5 ms (text-only describe), 459 ms (child-process describe, `mise tasks ls --json`).

### Wave 4 integration and review — 2026-11-29

- Merges: `659401c` (2.4), `64c3b3c` (4). Integration gate on the merged tree: `mise run gate` exit 0 — `Test Files 22 passed (22)`, `Tests 819 passed (819)`, `@smoke` 2 passed.
- Cross-family review: Codex (available this wave) → `.sdd/reviews/004-structured-output-wave4-codex.md`, `REQUEST_CHANGES` from one MEDIUM (no RED/PROVE record in do.md) and one LOW (Implementation Notes and checkboxes pending). Both are the tracking records of this ship step and are now written; the risk trigger (`extract-task.test.ts` modified) is explained away: only a `describe` and a helper were added, and the `src` change is an `export` plus a rename inside the module.


## Wave 5 (task 5, manual check with Ollama) — 2026-11-29

- Task 5 changes only `specs/004-structured-output/research.md` (R-1, I-8, Risks) and the task's own tracking; no code or test changed. RED/GREEN and mutants are N/A. PROVE for the manual checks: each script was run on its failing-precondition side first — the (b) script with Ollama running printed `ABORT: ollama process still running` (exit 3), the (a) script against an empty model list printed `ABORT: allowlist model not served` (exit 3) — and the body did not run.
- Results: (a) `mise run extract` exit 0, six lines, first run; (b) Ollama stopped, exit 1, 6 s (limit 15 s), start and `ollama pull` hint; (c) empty `OLLAMA_MODELS`, exit 1, `ollama pull` hint; (d) one chat round trip through `POST /api/chat` returned `Hello!` and `finishReason: stop`.
- Gate: `mise run verify` exit 0 — `Test Files 22 passed (22)`, `Tests 819 passed (819)` (unchanged from the wave 4 integration), `@smoke` 2 passed.
- Cross-family review: skipped. The diff is documentation in `specs/` only, and the wave 4 Codex review (`.sdd/reviews/004-structured-output-wave4-codex.md`) covers the code at `64c3b3c`, which is unchanged.


## Wave 6 (tasks 6, 7.1, 7.2, 8.1) — 2026-11-29

`/sdd-fleet` with four workers, one worktree each (cap 3: tasks 6, 7.1 and 7.2 first, task 8.1 after they returned, so only one worker ran E2E at a time). Start SHA `9a12a23`. Merges: `06c514a` (6), `0369a30` (7.1), `d02f23b` (7.2), `0b4709f` (8.1). No conflicts.

- Task 6 (`a5bbfca`): RED needed a stub guide, because `docs-structure.test.ts` only scans guides that exist (2 failures with the stub, 16/16 after). PROVE: swapped two headings (`sections are out of order`) and renamed a test path (`names tests/ paths that do not exist`); both restored with `cmp`.
- Tasks 7.1 (`b86235c`) and 7.2 (`a800c01`): prose only, no new test. RED/PROVE are stale-text greps and `ls`/claim checks against the code; no test reads these files. Worker gate: five non-E2E steps, `Tests 819 passed (819)`.
- Task 8.1 (`ae376bd`): 114 mutations, 110 killed, 4 survivors all class (b); the class (a) gap (word boundary of the scan, P1, P1b, P1c) is closed with two fixture lines and no new `it`. Results are in `research.md` R-2 and R-3.
- Integration gate on the merged tree: `mise run verify` exit 0 — `Test Files 22 passed (22)`, `Tests 821 passed (821)`, `@smoke` 2 passed. The two added tests are in `docs-structure.test.ts` (14 → 16, one per new-guide check).
- Cross-family review: Codex → `.sdd/reviews/004-structured-output-wave6-codex.md`, `REQUEST_CHANGES` from one MEDIUM and two LOW. MEDIUM (spec 9.3: `research.md` held the model ID twice) stands, fixed: both places now say "the allowlist's `ollama` model". LOW (checkboxes and Implementation Notes of 6, 7.1, 7.2, 8.1; the R-2 row saying "not recorded") stands, fixed. LOW (the comment-stripping control is a `.txt` fixture, so a mutation that strips comments only for code extensions would survive) was already open from the task 1 fix review; it needs a new fixture design, which is a test change, so it is left for the user's judgment and not auto-fixed.


## Wave 7 (task 8.2, final verify, offline, timing, dependencies) — 2026-11-29

- Task 8.2 changes only `specs/004-structured-output/research.md` (R-4, Risks) and the task's own tracking; no code or test changed. RED/GREEN and mutants are N/A.
- PROVE for (a): the precondition script, run while connected, printed `ABORT: ping 1.1.1.1 succeeded (online)` (exit 3) and did not run verify. The first offline attempt was lost because the network came back before the script ran (also `ABORT`); the script was then changed to write its result to a file, and the user ran it while disconnected.
- Results: offline `mise run verify` exit 0 in 15 s, connected exit 0 in 21 s, both `Tests 821 passed (821)` and `@smoke` 2 passed. Slowest mock-only stage 4 test 18.9 ms (`accepts a call that leaves maxRetries out (1.2)` in `extract-task-contract.test.ts`) (the child-process tests are listed apart, max 271 ms). `git diff main -- package.json pnpm-lock.yaml` empty; `ai@7.0.183`, `zod@4.6.7`, `@ai-sdk/openai-compatible@3.0.96` match research.md. `check:model-ids` 0 findings; `security` exit 0 (no advisories); `e2e:all` 22 passed.
- Ship: `mise run gate` exit 0 — `Test Files 22 passed (22)`, `Tests 821 passed (821)`, `@smoke` 2 passed (unchanged; no test changed). Risk triggers: none.
- Cross-family review: Codex → `.sdd/reviews/004-structured-output-wave7-codex.md`, `REQUEST_CHANGES` from one MEDIUM and two LOW, all standing and fixed before the task commit `7e8752c`: the slowest mock-only test is 18.9 ms in `extract-task-contract.test.ts`, not 18.7 ms (the first pass had dropped that file as child-process only); exit codes added for (c) and (d); the generation placeholder under task 8's notes removed. Caller verdict after the fixes: APPROVE.
