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

### Stash note
- Three `guard-git: before checkout` stash entries exist and were left in place for the user to review (none dropped). `stash@{0}` is the 3.3 worker's PROVE break (`notFound` → `deleted` in `agent.ts`), restored from the worker's report. `stash@{1}` is gate-self-check fixture work (`tests/fixtures/gate/e2e/unmocked-chat.fixture.ts`, `tests/unit/gate-self-check.test.ts`). `stash@{2}` is stage 002 work (`specs/002-llm-call-basics/`, `tests/unit/hello-task.test.ts`), not this feature
