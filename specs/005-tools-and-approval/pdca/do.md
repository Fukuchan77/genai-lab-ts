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
