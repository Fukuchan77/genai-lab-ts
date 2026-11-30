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
