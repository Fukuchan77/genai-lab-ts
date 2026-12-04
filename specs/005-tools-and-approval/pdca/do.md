# 005-tools-and-approval — Do log

## Wave 1 (fleet, 2026-11-30)

### Task 1.1 — 段 4 の走査を共有の補助へ移す
- Commit: e3cc578 `refactor(test): move the stage-4 repo scan into a shared helper` (merged via 6bc5cbf)
- RED: helper absent → `Cannot find module './helpers/repo-scan.ts'` on `forbidden-apis.test.ts`
- GREEN: `tests/unit/forbidden-apis.test.ts` names and expectations unchanged (4 tests)
- PROVE: `findPattern` line `index + 1` → `index + 2` → fixture findings test fails (every line off by one)
- Gate: check, typecheck, model-ids, secrets, test (821 tests) green

### Task 2 — メモリのタスクストア
- Commit: d4b75f2 `feat(ai): add an in-memory task store` (merged via 3b9d2a5)
- RED: `Cannot find package '@/lib/ai/task-store'` (module missing)
- GREEN: `src/lib/ai/task-store.ts`, 20 tests in `tests/unit/task-store.test.ts`
- PROVE: reusing the last ID after remove → 2 tests fail (2.7), restored
- Gate: `mise run verify` green (841 tests, E2E @smoke 2 passed)

### Integration (wave 1)
- Post-merge `mise run verify`: exit 0, 23 files / 841 tests, E2E @smoke 2 passed

## Wave 2 (fleet, 2026-11-30)

### Task 1.2 — 段 5 の走査テストと fixture
- Commit: f57d460 `test(ai): add agent-scan tests and fixture for stage 5 forbidden patterns` (merged via d65d80f)
- RED: fixture without pattern words → 3 fixture tests fail on array mismatch (`expected [] to deeply equal [...]`), not a read error
- GREEN: `tests/unit/agent-scans.test.ts` (10 tests), fixture `uses-forbidden-agent-code.txt` (25 lines, `.txt`)
- PROVE: dropping the `tests/fixtures/` exclusion → 6 tests fail listing fixture lines; removing each `\b` → the fixture test fails on the control line (5 variants)
- Gate: check, typecheck, model-ids, secrets, test (851 tests) green

### Task 3.1 — 生成関数の型・上限の検証・契約
- Commit: 97a7d15 `feat(ai): add guarded agent types, limits and config validation` (merged via 815e490)
- RED: `Cannot find package '@/lib/ai/agent'` in both new test files
- GREEN: `src/lib/ai/agent.ts`, `tests/unit/helpers/agent-mock.ts`, `agent-contract.test.ts` (26), `agent-stop.test.ts` (61)
- PROVE: `Exact` removed → TS2578 unused `@ts-expect-error`; second agent construction → count 2 ≠ 1; ceiling `>` → `>=` → 6 failures; 22 breaks and 3 controls, no break survived
- Gate: `mise run verify` green in the worktree
- Note for 3.4: tighten the import-set check from subset to equality with the six modules

### Integration (wave 2)
- Post-merge `mise run verify`: exit 0, 26 files / 938 tests, E2E @smoke 2 passed

### Ship (wave 2)
- Cross-family review: Codex (`.sdd/reviews/005-tools-and-approval-wave2-codex.md`), verdict APPROVE, no findings
- Gate: `mise run verify` on the merged result, 26 files / 938 tests, E2E @smoke 2 passed

## Wave 3 (fleet, 2026-11-30)

### Task 3.2 — ツール 3 つと承認の規則
- Commit: 7af065d `feat(ai): add guarded agent tools and approval rules` (merged via the 3.2 merge commit)
- RED: new file failed 20 of 33 tests against the 3.1 stub (missing system message, "not implemented", missing `onStepEnd`)
- GREEN: `src/lib/ai/agent.ts` (tools, `toolApproval`, system text, `start`, result mapping), `agent-approval.test.ts` (34 tests), helpers added to `agent-mock.ts`
- PROVE: `toolApproval` without `deleteTask` → 13 tests fail; `pending` dropping `input` → 2 tests fail; 36 extra breaks killed; 2 survived and were closed (`listTasks` schema with extra keys → test added; approved write bodies are not covered here)
- Note for 3.3: re-run the break that skips the store write in the `addTask` / `deleteTask` execute bodies (requirements 2.2-2.4 fall to 3.3). `start` still throws for `tool-without-execute`; 3.4 replaces it; `resume` is a stub until 3.3
- Gate: `mise run verify` green in the worktree (972 tests, E2E @smoke 2 passed)

### Task 4.1 — 承認の往復
- Commit: cb9f814 `feat(scripts): add the approval session loop` (merged via the 4.1 merge commit)
- RED: `Cannot find module '../../scripts/agent-session.ts'`; with a no-behavior stub 33 of 48 tests failed on their own assertions
- GREEN: `scripts/agent-session.ts` (145 lines, no runtime imports), `tests/unit/agent-session.test.ts` (48 tests)
- PROVE: non-interactive branch returns `approve` → 2 tests fail; `out(result.text)` on `completed` → 2 tests fail; 19 single-point breaks, all killed, run twice
- Note for 4.2: display format chosen here (`stopReason:`, `steps:`, token lines, task lines on stdout; `Stopped: <reason>` and guidance on stderr)
- Gate: `test` 986 tests, check, typecheck, model-ids, secrets green in the worktree (E2E not run, as assigned)

### Integration (wave 3)
- Post-merge `mise run verify`: exit 0, 28 files / 1020 tests, E2E @smoke 2 passed

### Ship (wave 3)
- Cross-family review: Codex (`.sdd/reviews/005-tools-and-approval-wave3-codex.md`), verdict APPROVE, no findings
- Gate: `mise run verify` on the merged result, 28 files / 1020 tests, E2E @smoke 2 passed
- Boundary: 3.2 touched only `agent.ts`, `agent-mock.ts`, `agent-approval.test.ts`; 4.1 touched only `scripts/agent-session.ts`, `agent-session.test.ts`

## Wave 4 (fleet, 2026-12-01)

### Task 3.3 — resume の事前検査と再開
- Commit: 9ed79c8 `feat(ai): resume a paused agent run with approval decisions` (merged via the 3.3 merge commit)
- RED: 7 new resume tests failed first (`not implemented: resume` or the `AgentConfigError` checks); the 2.2–2.4 store-write tests passed on first run because the tools already existed from 3.2, so the breaks below carry their weight
- GREEN: `src/lib/ai/agent.ts` (`resume`, missing-decision pre-check, `DENIAL_REASON` not exported per plan C2), `agent-approval.test.ts` (44 tests, 10 added). Scenario (f) (second approval round) passed on the first GREEN: the installed `ai` accepts the ADR-6 history `[...previous.history, { role: "tool", content }]`, so no design stop was needed (research.md I-2 now has evidence)
- PROVE: store write skipped in `addTask` / `deleteTask` → 5 tests fail (incl. 2.2, 2.3); `DENIAL_REASON` → `""` → 3 tests fail (incl. 4.2/4.7); missing-decision pre-check removed → 4.4 fails (approved delete ran before refusal); 2.4 `notFound` branch extra break → 2.4 fails
- Scope note: `abortSignal` is in `RunOptions` but not forwarded by `resume`, same as `start`; task 3.4 owns it
- Gate: `mise run gate` green in the worktree (28 files / 1030 tests, E2E @smoke 2 passed)

### Task 4.2 — スクリプト本体と mise タスク `agent`
- Commit: 0dda1a4 `feat(scripts): add the agent script and its mise task` (merged via the 4.2 merge commit)
- RED: `agent-script.test.ts` written first; 9 of 14 failed before the script existed (ENOENT for `scripts/task-agent.ts`, no `agent` task in `mise.toml`); the 5 that passed are negative guards that already held
- GREEN: `scripts/task-agent.ts` (wiring only: `createOllamaModel()`, `createTaskStore`, `createGuardedAgent`, `readline/promises`, `process.stdin.isTTY`, `process.exitCode = await runAgentSession(...)`), `mise.toml` gains the `agent` task
- Deviation: the first gate run failed in `chat-contract.test.ts` (7.2) because the 9.6 check listed port 11434 as a literal under `tests/`; the literal was removed from the worker's list, and 7.2 still covers it in `scripts/` and `tests/`, so no coverage was lost
- PROVE: `process.env.OPENAI_API_KEY` read added to `task-agent.ts` → only `reads no environment variable (9.8)` fails; restored and `cmp`-identical
- Note for 5: `mise run agent` not run (needs Ollama)
- Gate: `mise run gate` green in the worktree (29 files / 1034 tests, E2E @smoke 2 passed)

### Integration (wave 4)
- Post-merge `mise run gate`: exit 0, 29 files / 1044 tests, E2E @smoke 2 passed
- Boundary: 3.3 touched only `agent.ts`, `agent-approval.test.ts`; 4.2 touched only `mise.toml`, `scripts/task-agent.ts`, `agent-script.test.ts`

### Ship (wave 4)
- Cross-family review: Codex (`.sdd/reviews/005-tools-and-approval-wave4-codex.md`), verdict APPROVE, no findings
- Gate: `mise run gate` on the merged result, 29 files / 1044 tests, E2E @smoke 2 passed
- Traceability: REQ-003, REQ-004, REQ-009, REQ-010 Test and Commit cells filled for 3.3 and 4.2

## Wave 5 (/sdd-impl, 2026-12-03)

### Task 3.4 — 6 つの停止理由と優先順位、例外で終わった実行の記録
- RED: `agent-stop.test.ts` gained the stop-reason tests (28 failed first, 29 with the contract test: token budget never stopped the loop, so 8 requests; `TimeoutError`, `AI_APICallError` and `AI_RetryError` escaped `start`; a pre-fired signal still made 1 request; mid-run abort hung to the 1 s test timeout). `agent-contract.test.ts`: the import set is now exactly the six modules, and `toCallFailedError` must be imported from `./basics.ts` (failed: type-only import). Two tests first failed for a test bug (tool call IDs used as approval IDs) and were fixed to read `paused.pending`
- GREEN: `src/lib/ai/agent.ts` — one `run()` for `start` and `resume`: pre-start abort check, `stopWhen: [isStepCount(maxSteps), tokenBudgetReached]`, `timeout.totalMs`, `abortSignal`, `maxRetries: DEFAULT_MAX_RETRIES`; result sorting by `stoppedBy` (`stop-condition` → `token-budget` when the recorded tokens reach the budget, else `step-limit`; `tool-without-execute` → `error`); thrown sorting in `stoppedByThrow` (caller signal → `aborted`, `DOMException` `TimeoutError` → `timeout`, `InvalidToolApprovalError` → `AgentConfigError`, else `toCallFailedError` → `failure: { reason, attempts, statusCode }`). `tests/unit/helpers/agent-mock.ts` gained `hangingModel` and `failingModel`
- PROVE (each mutation restored, `cmp`-identical): token-budget/step-limit swapped → 10 fail (incl. 5.3, 5.8); pre-start abort check removed → 2 fail (5.6, "expected length 0 but got 1" / resume "1 but got 2"); `cause` added to `failure` → 3 fail (incl. 5.10, 5.11); token stop condition removed → 5 fail; timeout checked before the caller's signal → 5.8 (both) fails; `cause` only on `retries-exhausted` (Codex's proof) → 1 fails after the fix below
- Ship validation PROVE (second batch, each restored): limit checked before a pending approval → 2 fail (approval and limits); limit checked before the model's answer → 1 fails (priority); thrown stop with a fresh record → 3 fail (steps before timeout / abort / error); `abortSignal` not passed to the SDK → 4 fail. A fixed `timeout: { totalMs: 50 }` first survived: the default-time-limit test's mock ignored its signal, and the SDK waits for the request. The mock now rejects on abort as a provider does, and the mutation fails it ("1 failed | 105 passed"); Codex re-review raised real-time use (MEDIUM), dismissed with evidence in the review file
- Timing: slowest added test 109 ms (default time limit with a 100 ms model); the time-limit tests 52–53 ms; all mock `describe`s keep `{ timeout: 1000 }`
- Review: risk trigger `test-modified` (agent-contract, agent-stop, agent-mock; all inside the boundary). Codex (`.sdd/reviews/005-tools-and-approval-wave5-codex.md`): REQUEST_CHANGES with 1 MEDIUM (retries-exhausted result not leak-checked) and 1 LOW (pre-abort vs. invalid decisions). MEDIUM fixed (whole-result `toEqual` + markers), re-review APPROVE; LOW dismissed (plan.md sequence fixes the order)
- Gate: `mise run verify` exit 0, 29 files / 1090 tests (+46 from 1044), E2E @smoke 2 passed

### Ship (wave 5)
- Commit: 1bc7b5a `feat(ai): classify the six stop reasons of a guarded agent run`
- Cross-family review: Codex (`.sdd/reviews/005-tools-and-approval-wave5-codex.md`), final orchestrator verdict APPROVE (1 MEDIUM fixed and re-reviewed, 1 LOW and 1 MEDIUM dismissed with evidence)
- Gate: `mise run verify` exit 0 on the final tree, 29 files / 1090 tests, E2E @smoke 2 passed
- Traceability: REQ-001, REQ-005, REQ-006, REQ-010 Test and Commit cells filled for 3.4

### Stash note
- Three `guard-git: before checkout` stash entries exist and were left in place for the user to review (none dropped). `stash@{0}` is the 3.3 worker's PROVE break (`notFound` → `deleted` in `agent.ts`), restored from the worker's report. `stash@{1}` is gate-self-check fixture work (`tests/fixtures/gate/e2e/unmocked-chat.fixture.ts`, `tests/unit/gate-self-check.test.ts`). `stash@{2}` is stage 002 work (`specs/002-llm-call-basics/`, `tests/unit/hello-task.test.ts`), not this feature

## Wave 6 (/sdd-impl, 2026-12-03)

### Task 5 — `mise run agent` on the local Ollama (manual, recorded in research.md R-1)
- (a) Interactive round trip through a Python pty driver that answers only on `[y/N]`: 4 runs, `y` → task added, `n` → not added, `n`→`y` on `deleteTask` with a guessed ID → `notFound`; all `completed`, exit 0, 3.3–3.7 s
- (b) `< /dev/null`: all pending calls denied without asking, `completed`, exit 0, 2–3 s; (e) piped stdin also does not hang
- (c) Ollama quit by the user (AppleScript `quit` was refused with -128); precondition `pgrep -x ollama` empty and curl exit 7; run took 7 s, exit 1, "Could not connect to Ollama." plus start and pull lines; Ollama restarted with `open -a Ollama`
- (d) Max observed 2 steps / 616 tokens / 3.7 s; ADR-8 defaults unchanged
- Finding (outside the task boundary): Ctrl-D at the prompt rejects `question()` with `AbortError` and the script crashes with a stack trace and exit 1 instead of denying (spec 9.3). First attempt via `script` showed the same root cause as `ERR_USE_AFTER_CLOSE`. Raised to the user, who chose to add task 4.3 and fix it
- PROVE: N/A (manual record); the precondition lines are the evidence that Ollama was stopped

### Task 4.3 — deny the call when the input ends at the question (added by the user's decision)
- RED: `agent-session.test.ts` gained 3 tests in "input that ends at the question": `ABORT_ERR` then `ERR_USE_AFTER_CLOSE` → both denied, one error line without the tool input, exit 0; an answered call followed by `ABORT_ERR` → `approve` then `deny`; `EIO` → the session rejects and nothing is resumed. The first two failed ("2 failed | 49 passed"); the third passed already (guard against over-catching, proven below)
- GREEN: `scripts/agent-session.ts` — `askOrDeny` wraps `deps.ask`; the two readline `code`s become an empty answer (deny) plus `The input ended at the question: the call is denied.` on `err`; any other rejection is rethrown. `task-agent.ts` unchanged
- PROVE (each restored, `cmp`-identical): drop `ABORT_ERR` → 2 fail; drop `ERR_USE_AFTER_CLOSE` → 1 fails; catch every rejection → the `EIO` test fails
- Manual: pty run sending Ctrl-D twice against the local Ollama → the error line, `completed`, exit 0 (6.2 s / 3.5 s)
- Codex wave 6 review: Ctrl-D finding escalated and fixed here; pull-line redaction note and ceilings comparison added to R-1 (mechanical); boundary and tool-argument findings dismissed with evidence

## Wave 7 (/sdd-fleet, 2026-12-03)

### Task 6 — stage 5 guide `docs/stages/5-tools-and-approval.md`
- RED: headings plus a link to `tests/unit/this-test-does-not-exist.test.ts` → `docs-structure.test.ts` "links only test paths that exist" failed (1 failed | 17 passed)
- GREEN: 451-line guide (read → run → modify → pass the tests), concepts cited by name in `agent.ts`; run section from R-1; no model ID
- PROVE (restored, `cmp`-identical): `## 改造する` renamed → four-sections test fails; `task-store.test.ts` link renamed → path test fails. Both modify exercises run in a scratch copy (6 `describe`s of `agent-approval.test.ts` fail without the `deleteTask` approval; `maxSteps: 2` → `step-limit`, exit 1)
- Commit: 928e232 `docs(stages): add the stage 5 tools and approval guide`

### Task 7.1 — AGENTS.md and README.md
- Stage 5 paragraph (PR not yet open), `mise run agent` rows, `agent.ts` / `task-store.ts` / `scripts/task-agent.ts` in the lists, "Agent construction" in place (enforced by `agent-scans.test.ts` and `agent-contract.test.ts`); stale counts grepped
- PROVE: N/A (prose); `check:model-ids` 0 findings
- Commit: ecfbb35 `docs: bring AGENTS.md and README.md up to stage 5`

### Task 7.2 — steering `tech.md` and `structure.md`
- State notes, Directory Map, Single Points of Definition, Agents / Tool approval write-up from the code; Organization Pattern names fixed (`/sdd-analyze` F-2)
- Note: task 4.3's handling lives in `askOrDeny` (called by `decide`), not in `decide` itself; behaviour as specified
- PROVE: N/A (prose)
- Commit: 6e2b425 `docs(steering): sync tech and structure with the completed stage 5`

### Task 8.1 — RED/GREEN summary and mutation check (research.md R-2, R-3)
- 279 single-point mutants + 5 controls over `agent.ts`, `task-store.ts`, `agent-session.ts`, `task-agent.ts`, `repo-scan.ts`: 220 killed by unit tests, 11 by `tsc`, 48 survived (33 equivalent / double defense / by design; 15 need a test, proposals C-1..C-8 in R-3, C-1 high: a `resume` decision other than `"approve"` must deny)
- Every mutated file restored byte for byte (sha256); `git diff --stat e9efc95 HEAD -- src scripts tests mise.toml` empty
- Escalated: whether to add a Convergence task for C-1..C-8 (test files are outside 8.1's boundary)
- Commit: 8056eca `docs(spec): record the RED and GREEN summary and the mutation results for stage 5`

### Integration
- Merges: f181225 (6), e3ffc73 (7.1), be30b24 (7.2), e9ec8aa (8.1), no conflicts, each branch inside its boundary
- Gate: `mise run verify` on the merged result, 29 files / 1095 tests (+2 from the new guide's `docs-structure` cases), E2E @smoke 2 passed

### Wave 7 ship (first run) — NO-GO
- Codex (`.sdd/reviews/005-tools-and-approval-wave7-codex.md`): REQUEST_CHANGES, 1 HIGH (guide's resume example approves every call), 5 MEDIUM, 18 LOW; adjudicated, nothing dismissed outright
- Judgment: task 8.1 escalated 15 surviving mutants that need tests (C-1..C-8). Nothing committed beyond the tracking files; the user chose to add convergence tasks 9.1-9.4 (2026-12-04, C-0 not adopted)

### Tasks 9.1-9.4 — convergence (/sdd-fleet + one sequential task)
- 9.1 (1d2bd1c): C-1, C-2, C-4, C-5 (+A95b), A82c; RED by re-applying A95, A95c, A20b, A55, A55b, A98, A95b, A82c (and extra A82d) → each fails a new test; 17 tests, slowest 1.4 ms
- 9.2 (64598b6): C-3, C-6 (+W12), C-7, C-8, R10, R18 (+R7, R7b); RED by re-applying the R-3 mutants plus extras T7c, T7d, W24, S14e-404, S22b-resume, R13b, S23b; 9.9/9.10 `mise.toml` mutants M1-M9 killed by existing tests; 11 tests, slowest 3.7 ms
- 9.3 (9b2da83): guide, tech.md, AGENTS.md, README.md per the Adjudication; PROVE: docs-structure broken link → fails, restored; exercise-1 mutation not re-run (auto-mode classifier refusal), wording from the tests
- 9.4 (a0ba412): R-2 / R-3 updated: 279 mutants → unit 242, tsc 11, survived 26 ((b) 23, (c) 0, (d) 3: T8, S28, A106 left for the user)
- Merges: 9.1, 9.2, 9.3 into e683fed without conflicts; `mise run verify` exit 0, 29 files / 1123 tests, E2E @smoke 2 passed
- Ship fix (mechanical): README.md stage guide list gains the stage 5 link
- Codex re-review of the fix diff (`.sdd/reviews/005-tools-and-approval-wave7-r2-codex.md`): every earlier standing finding resolved; one LOW (task-store tests lack the 1 s `describe` timeout) is pre-existing since d4b75f2 and left as a follow-up; orchestrator verdict APPROVE_WITH_NOTES → GO
- 8.2 (R-4): outbound network denied via `sandbox-exec` (probe: `EPERM` inside, TLS reached outside), API-key-like vars unset → `mise run verify` exit 0, 29 files / 1123 tests, @smoke 2 passed, same as online; slowest mock-only test 102.8 ms; deps unchanged vs main; `check:model-ids` 0 findings; `e2e:all` 22 passed. `mise run security` exit 1: cross-spawn@7.0.6 (GHSA-ghv9-86vm-4v8m critical, GHSA-m6qr-m48x-3xhh high) via @ai-sdk/react > @ai-sdk/mcp; lockfile identical to main, so not stage 5's change; bump is out of 8.2's boundary and left to the user

## Reflection follow-up (2026-12-04)

### `task-store.test.ts` timeout (wave 7 r2 LOW, user's decision to include in PR #17)
- Change: the 4 `describe` blocks in `tests/unit/task-store.test.ts` gain `{ timeout: 1000 }` (ADR-10 of stage 4, spec NFR)
- RED: on the base file, a temporary test that waits 1.1 s in `createTaskStore: listing` passed (`✓ PROVE slow 1105ms`, default timeout)
- GREEN: 22 tests pass; Biome clean
- PROVE (restored, `cmp`-identical): the same 1.1 s test in each of the 4 `describe`s → 4 fail with `Test timed out in 1000ms`

### R-3 (d) notes T8, S28, A106 (user's instruction: take the recommended contracts, in PR #17)
- T8 — `add` returns a copy: RED `returns a copy: changing the returned task does not change the store` failed against `return stored` ("1 failed | 50 passed"); GREEN `return { ...stored }` and the `TaskStore.add` doc comment; `task-store`, `agent-contract`, `agent-approval` 106 passed
- A106 — `AgentConfigError` copies `approvalIds`: new test in `agent-contract.test.ts` passed at once (the code already copied since 97a7d15). This is a contract pin for existing behavior, not a test-first RED under spec 10.11: as with tasks 9.1 and 9.2 (R-3 "9.4 の更新"), the RED comes from the mutation below; PROVE `this.approvalIds = approvalIds` → only the new test fails ("1 failed | 194 passed"), restored `cmp`-identical
- S28 — new `tests/unit/node-run-imports.test.ts` (4 tests: the check, a non-empty reach list, two controls for the specifier finder); PROVE: dropping `.ts` from the type-only import in `scripts/agent-session.ts`, then in `src/lib/ai/task-store.ts` → only the check fails, naming the specifier, while `tsc --noEmit` exits 0 (the gap the test closes); both restored `cmp`-identical
- Deviation: the first gate failed `agent-script.test.ts` (10.13, "no other unit test starts the script"): the reach list named the agent script's path. The path was dropped; `src/lib/ai/agent.ts` is reachable only through that script, so the list still shows it was walked. Gate after the fix: 30 files / 1129 tests, `@smoke` 2 passed, `check:model-ids` 81 files 0 findings
- Docs: spec.md Clarifications "Session 2026-12-04（振り返り）", research.md R-3 (d), AGENTS.md (Current state names PR #17; the code rule names the new test), steering `tech.md` and `structure.md`

### Codex review of the reflection follow-ups (`.sdd/reviews/005-tools-and-approval-reflection-codex.md`)
- MEDIUM (stands, fixed): the specifier regex missed a comment or a line comment between `from` / `import(` and the specifier. RED: a new control (`from /* why */ "./a"`, `from // ...` + newline, `import(/* lazy */ "./c")`, `export * from` + newline) failed with 3 of 4 missing; GREEN after allowing comments in the gap (5 passed). PROVE on `scripts/agent-session.ts`: both `"../src/lib/ai/task-store"` and `/* c */ "../src/lib/ai/task-store"` fail only the check, restored
- LOW x3 (stand, fixed in records): the A106 line above now says contract pin with mutation RED; act.md and check.md give the 1129 count after the follow-ups; `structure.md` counts 8 stage-5 test files
- HIGH (stands, escalated): the user chose to restore the wave 2/3 transcripts (revert of `2e06f66`, constitution 11)
- Gate after the review fixes: `mise run gate` 30 files / 1130 tests, `@smoke` 2 passed, `check:model-ids` 81 files 0 findings
