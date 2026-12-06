# 007-testing-and-simple-evals — Task-graph sanity review (round 1)

Mode: independent (fresh `sdd-reviewer` subagent, given file paths only). HEAD: b1edd55. Date: 2026-12-06.

## Reviewer's findings (summary of the final message)

1. MEDIUM — 3.3: removing `running.stop()` from the grandchild test's `finally` cannot fail (`onTestFinished` also calls the memoised `stop()`).
2. MEDIUM — 2.3: the `passRate` mutation was proven on (b), where every case is scored, so the value does not change.
3. MEDIUM — 5.1: the `passWithNoTests` mutation is masked (the zero-test reporter and the coverage threshold still fail the nested run).
4. LOW — 3.2: the new scan would flag its own file's contrast string.
5. LOW — 3.1/3.2/4.2: unclear whether `env` merges with `isolatedEnv()` or replaces it.
6. LOW — 2.1: plan rejection rules tested in RED but without claims/mutations (non-array/empty set, missing key, whitespace word, `#<位置>` label, duplicate on the 2nd case, issue order).
7. LOW — 2.2 → 2.4: four claim words (model, clock, network, file) shared one mutation.
8. LOW — 2.4: a plain `Date` substring scan collides with `dueDate`/`referenceDate`.
9. LOW — 2.3: the `statusCode` mutation broke neither `caseId` nor `reason`.
10. LOW — 4.1: `none`, `EvalSetError` path and `Unexpected error: <name>` tested but unclaimed; "表示しない" shared one mutation.
11. LOW — 5.1: the report-directory mutation only shows under `mise run test` (ADR-2).
12. LOW — 5.2: the `sandbox.test.ts` instruction changes nothing (it reads only `--grep`/`--config`).

Verdict: NEEDS_FIXES

## Adjudication

All 12 stand and were fixed in tasks.md in place (one fix round). F3 verified: `tests/fixtures/gate/vitest.fixture.config.ts` spreads `...base.test`, so it inherits `reporters`, and (b) expects `no tests were executed`. Structural check after the fixes: `python3 -I validate_tasks.py tasks.md plan.md` → 20 tasks, 65/65 criteria, no structural errors.
