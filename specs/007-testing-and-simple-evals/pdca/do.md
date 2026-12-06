# 007-testing-and-simple-evals — Do log

## Wave 1 (fleet, 2026-12-06)

Base 474be1c. Tasks 1, 2.1, 3.1 in three worktrees. RED, GREEN and PROVE evidence per task is in the
Implementation Notes of tasks.md (majors 1 to 3).

- Task 1: 6002e76 `build(deps): add the Vitest v8 coverage provider` (merged via 97869a2)
- Task 2.1: 3bfce13 `feat(eval): add the committed eval set and its validation` (merged via b420143)
- Task 3.1: 1dd3dd1 `test(sandbox): block the network in manual-script child processes` (merged via 6c04f32)
- Integration: no conflicts. `mise run verify` on 6c04f32: exit 0, 37 files / 1488 tests (1416 before the wave:
  +55 eval-cases, +16 child-network-guard, +1 sandbox), E2E @smoke 2 passed
- Coverage: not measured yet (task 5.1 turns it on)

### Ship (wave 1): NO-GO

`mise run verify` was green, but the Codex ship review
(`.sdd/reviews/007-testing-and-simple-evals-ship-wave1-codex.md`) has one standing HIGH finding:

- Task 3.1: a child that tried a connection and was then killed by a signal reports no
  `CHILD_NETWORK_VIOLATION` line, so `runScriptTask` does not fail (spec 5.2). Reproduced on 6c04f32.

Task 3.1 is back to `[ ]`. Nothing was committed by the ship step; the fleet commits and merges stay on the branch.

### Ship (wave 1), second run: GO

- Fix: cc9a3e0 `fix(test): report a child's connection attempt even when it is killed`. The user chose to
  write each mark at the time of the attempt; plan C5, its two error-handling rows and task 3.1 say so now.
- RED: the new test failed with `expected [] to deeply equal [ Array(1) ]`
- PROVE: mark written at exit -> the new test is red; no leading newline -> (e) unfinished-line case red;
  no exit code 97 -> 6 tests red
- Gate: `mise run verify` exit 0, 37 files / 1489 tests, E2E @smoke 2 passed. The new test takes about 5 s
  (its child is ended by the time limit)
- Review of the fix diff: APPROVE, no findings (`.sdd/reviews/007-testing-and-simple-evals-ship-wave1-codex-r2.md`)

## Wave 2 (fleet, 2026-12-06)

Base dde2bd0. Tasks 2.2, 3.2, 3.3 in three worktrees. RED, GREEN and PROVE evidence per task is in the
Implementation Notes of tasks.md (majors 2 and 3).

- Task 2.2: 79bcddc `feat(eval): score an extracted task by three rules` (merged via 528fe77)
- Task 3.2: 2b5a8e8 `test(sandbox): start the hello child under the network guard` (merged via 20bd4e2)
- Task 3.3: ed740d8 `fix(test): stop a process group by group signals only, once` (merged via b3f130d)
- Integration: no conflicts. `mise run verify` on b3f130d: exit 0, 38 files / 1538 tests (1489 before the wave),
  E2E @smoke 2 passed

### Ship (wave 2)

- Validation: boundaries match each task's `_Boundary:_`; `mise run verify` on b3f130d: exit 0, 38 files / 1538 tests,
  E2E @smoke 2 passed; model ID grep over the spec and steering: 0 matches
- Spec drift: `stop()` also ignores `EPERM` (macOS, a group holding only unreaped processes). The user chose to
  update the spec; plan C6, its error-handling rows, research ADR-9 and task 3.3 say so now
- Cross-family review: `.sdd/reviews/007-testing-and-simple-evals-ship-wave2-codex.md`

## Wave 3 (sdd-impl, 2026-12-06)

Base 68fe6d1. Task 2.3 alone, in the main session.

- RED: `tests/unit/eval-run.test.ts` failed to load, `Cannot find package '@/lib/ai/eval-run'`
- GREEN: `pnpm exec vitest run tests/unit/eval-run.test.ts --reporter=verbose`: 13 passed, slowest 19 ms
- Gate: `mise run gate` exit 0, 39 files / 1551 tests (1538 before), E2E @smoke 2 passed
- Risk triggers (`risk-triggers.sh --base 68fe6d1`): none

PROVE (one mutation at a time in `eval-run.ts`, each restored; failed tests out of 13):

| Claim | Mutation | Observed |
|-------|----------|----------|
| each case once | loop over `checked.slice(0, -1)` | 7 failed |
| order of the set | loop over the reversed set | 6 failed |
| one at a time | `Promise.all` | 3 failed, the call-count check of the failed call among them |
| totals | `passRate` over scored cases only | 1 failed (pass rate with not-a-task cases) |
| unreported count is 0 | drop `?? 0` (input, then output) | 1 failed each |
| reason and fields | `violations: []` | 1 failed |
| goes on after not-a-task | rethrow `ExtractFailedError` | 3 failed |
| no call after a failed call | turn the failed call into a not-a-task result | 3 failed |
| case ID | fix `caseId` to the first case | 1 failed |
| failure kind | fix `reason` to `retries-exhausted` | 1 failed |
| unusable set, no call | call the first case before `parseEvalSet` | `rejects with EvalSetError before the model is called`: expected length 0, got 1 |
| reference date | pass a fixed date | 1 failed |
| no SDK error object | add `cause` to `EvalCallFailedError` | 1 failed |
| no sentence in results | add `text` to the not-a-task result | 2 failed |
| mock models only | pass `createOllamaModel()` in a test | 1 failed, `UnmockedNetworkError` (fetch to the Ollama address) |
| never reads the clock | deferred to 2.4 | — |

### Ship (wave 3)

- Commit: 1359878 `feat(eval): run every case of the eval set and total the scores`
- Validation: GO. 2.6 and 3.1-3.7 traced in `eval-run.ts`; boundary matches task 2.3; model ID grep over the spec and
  steering (7 allowlist values): 0 matches
- Cross-family review: `.sdd/reviews/007-testing-and-simple-evals-ship-wave3-codex.md`. One MEDIUM stands:
  `runEval(model, null)` runs the committed set instead of rejecting (plan C3 said to fall back with `??`). The user
  chose to fix it: see "Fix after wave 3"

### Fix after wave 3: `null` is an unusable set

- RED: `rejects null instead of running the committed set` failed (1 failed / 13 passed): `runEval(model, null)`
  resolved with a report of the committed set
- GREEN: `cases: unknown = EVAL_CASES` replaces the `??` fallback; plan C3 and task 2.3 say so now
- Verified: `mise run gate` exit 0, 39 files / 1552 tests (the new test among the 14 of `eval-run.test.ts`),
  E2E @smoke 2 passed
- Re-review of the fix diff: `.sdd/reviews/007-testing-and-simple-evals-ship-wave3-fix-codex.md`

## Wave 4 (tasks 2.4, 4.1)

Base da699ba. `/sdd-fleet`, one worktree per task.

- 2.4 (b1ab0e7): RED by a temporary `Date.now()` in `eval-cases.ts` (`reads of a clock: expected [ 'line 7: Date' ] to
  deeply equal []`); 37 new tests; the five offline gate tasks green, 40 files / 1589 tests
- 2.4 PROVE, each red: drop `server-only`; add `node:fs`, `node:http`, or `ai` imports; drop each clock pattern; drop
  the word boundaries; a second `extractTask` call; `new Date()` in `eval-score.ts`; `performance.now()` in `eval-run.ts`
- 4.1 (fb585b1): RED module not found, then 30/30 failed against a silent stub; 30 new tests; `mise run verify` exit 0,
  40 files / 1582 tests, E2E @smoke 2 passed
- 4.1 PROVE: the 13 mutations of `_Prove:_` and 6 extra ones, each red, none survived
- Integration (merges 990c029, 9dd4093): `mise run gate`, 41 files / 1619 tests, E2E @smoke 2 passed

### Ship (wave 4)

- Validation: GO. `mise run gate` exit 0, 41 files / 1619 tests, E2E @smoke 2 passed; model ID grep over the spec and
  steering (7 model IDs): 0 matches
- Cross-family review: `.sdd/reviews/007-testing-and-simple-evals-ship-wave4-codex.md`. APPROVE_WITH_NOTES: one MEDIUM
  escalated (the clock scan knows only the four listed names), one MEDIUM dismissed, one LOW stands
