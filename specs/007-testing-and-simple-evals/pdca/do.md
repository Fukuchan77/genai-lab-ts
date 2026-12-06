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

## Wave 5 (task 4.2)

Base 09598bd. `/sdd-impl`, one task in the main session.

- RED: `mise task "eval" does not exist` (3 failed, 86 passed, 10 skipped in `eval-script.test.ts` and
  `model-contract.test.ts`)
- GREEN: `scripts/eval.ts` and `[tasks.eval]`; `mise run gate`, 42 files / 1630 tests, E2E @smoke 2 passed
- PROVE, each run with `pnpm exec vitest run tests/unit/eval-script.test.ts tests/unit/model-contract.test.ts` and
  restored afterwards:

| Mutation | Observed failure |
|----------|------------------|
| drop `--env-file-if-exists=.env.local` from the task | argv check: `expected [ '--conditions=react-server', …(1) ] to deeply equal [ …(3) ]` |
| add `{ task = "eval" }` to `verify` (scanned only, not run) | `expected [ 'eval', 'check', 'typecheck', …(4) ] to not include 'eval'` |
| import `createOllamaModel` in `scripts/eval.ts` | the import check and the entry check of `model-contract.test.ts` (2 failed) |
| append `process.exitCode = 0` | child check: `status: +0` instead of 1 |
| swallowed `fetch("http://example.invalid/")` before the session | `mise run eval tried to connect: CHILD_NETWORK_VIOLATION fetch:http://example.invalid` |

- Risk trigger: `test-modified: tests/unit/model-contract.test.ts` (the `eval` entry added, counts 4 to 5)
- Slowest new test: 182 ms (child process), 2 ms or less (static), from
  `pnpm exec vitest run tests/unit/eval-script.test.ts --reporter=verbose`

### Fix after the wave 5 review

- Reproduced: with a probe `.github/workflows/zz-probe.yml` that runs `mise run eval`, `eval-script.test.ts` passed
  (11 passed), because the workflow names were hard-coded
- Fix: the test lists every `.yml` / `.yaml` file of `.github/workflows/`, with a control that the list is not empty
- RED with the probe: `is not started by .github/workflows/zz-probe.yml` (1 failed, 12 passed); probe removed,
  12 passed

### Ship (wave 5)

- Commit: d6712ec `feat(eval): add the mise run eval entry and task`
- Validation: GO. `mise run gate` after the fix; task 4.2's four files only, plus the SDD records
- Cross-family review: `.sdd/reviews/007-testing-and-simple-evals-ship-wave5-codex.md` and `-ship-wave5-fix-codex.md`.
  APPROVE_WITH_NOTES: one MEDIUM fixed, one MEDIUM dismissed, one LOW fixed

## Wave 6 (task 5.1)

Base 37a362b. `/sdd-impl`, one task in the main session.

- RED: (g) `status should be non-zero: expected +0 not to be +0`; the two `coverageDir` tests (`expected [] to deeply
  equal [ '/tmp/report' ]`, `expected [ 'old' ] to deeply equal [ 'new' ]`)
- GREEN: `coverage` in `vitest.config.ts`, `--coverage` on the `test` task, `editArgv({ coverageDir })`, and a report
  directory per nested Vitest. `mise run gate`, 42 files / 1634 tests, E2E @smoke 2 passed. Branches 94.11% (256/272)
- PROVE, each restored afterwards:

| Mutation | Observed failure |
|----------|------------------|
| drop `--coverage` from the `test` task | (g): the nested run exits 0 |
| `thresholds: { branches: 0 }` | (g): the nested run exits 0 |
| `thresholds: { lines: 90 }` | (g): output has `Coverage for lines (4.03%)`, not the branches line |
| (a) uses `taskArgv("test")` without `coverageDir` (run with `mise run test`) | (a): `The coverage report directory ... is already in use by another Vitest process` |
| `coverageDir` appends beside the existing flag | `expected [ 'old', 'new' ] to deeply equal [ 'new' ]` |
| drop `require-executed-tests.ts` from `reporters` | (b) fails: `Tests 1 todo (1)` without the reporter's sentence |

- Time: `pnpm exec vitest run` 21.9 s and 20.2 s; with `--coverage` 21.1 s and 21.0 s
- Risk triggers: `test-modified` on `gate-self-check.test.ts`, `helpers/sandbox.ts`, `sandbox.test.ts` (all inside the
  task's boundary); passed to the ship review

### Ship (wave 6)

- Commit: ffc2ff0 `feat(gate): measure branch coverage of src/lib in the test task`
- Validation: GO. `mise run gate` exit 0, 42 files / 1634 tests, E2E @smoke 2 passed, Branches 94.11% (256/272); model ID
  grep over the spec and steering (7 allowlist values): 0 matches; boundary: the five product files of task 5.1 only
- Cross-family review: `.sdd/reviews/007-testing-and-simple-evals-ship-wave6-codex.md`. APPROVE: one MEDIUM (records
  outside the boundary) dismissed as in waves 1 to 5

## Wave 7 (task 5.2)

Base 28fa3c1. `/sdd-impl`, one task in the main session.

- RED: (h) `status should be non-zero: expected +0 not to be +0`; the `globalTimeout` test `expected [ '60000' ] to deeply
  equal [ '1' ]`
- GREEN: `--global-timeout=60000` on the `e2e` task, `editArgv({ globalTimeout })` (replaces both forms, never adds), and
  self-check (h). `mise run gate` exit 0, 42 files / 1636 tests, E2E @smoke 2 passed. Branches 94.11% (256/272)
- PROVE, each restored afterwards:

| Mutation | Observed failure |
|----------|------------------|
| drop `--global-timeout=60000` from the `e2e` task | (h): `status should be non-zero: expected +0 not to be +0` (editArgv adds nothing, so the nested run passes) |
| `--global-timeout=60000` becomes `--timeout=60000` (per test) | (h): the same message |
| `setFlag` no longer skips the value token | `sandbox.test.ts` `--global-timeout` test fails (1 failed) |
| `globalTimeout` appends when absent (`append: true`) | the same test fails (1 failed) |

- Not in this task: `e2e:all` carries no limit (deferred to 5.3, `gate-values.test.ts`)
- Time: `mise run e2e` 3.8 s wall (Playwright 3.3 and 3.5 s)
- Risk triggers: `test-modified` on `gate-self-check.test.ts`, `helpers/sandbox.ts`, `sandbox.test.ts` (additions only, inside
  the task's boundary)

### Ship (wave 7)

- Commit: 6f7a5ec
- Validation: GO. `mise run gate` exit 0; model ID grep over the spec and steering (7 allowlist values): 0 matches;
  boundary: the four product files of task 5.2 only (`verify-offline-contract.test.ts` needed no change)
- Cross-family review: `.sdd/reviews/007-testing-and-simple-evals-ship-wave7-codex.md`. One MEDIUM (task 5.2 records
  missing) was raised because the review ran before the records; the records above and in tasks.md resolve it

## Wave 8 (task 5.3)

Base 578ba83. `/sdd-impl`, one task in the main session.

- Test: `tests/unit/gate-values.test.ts` (4 tests, `{ timeout: 1000 }`, argv read once in `beforeAll`). It passed on the first run
  (tasks 5.1 and 5.2 already hold the values), so each claim was proved by a mutation (the convention for a test that starts green)
- GREEN: `mise run gate` exit 0, 43 files / 1640 tests, E2E @smoke 2 passed, Branches 94.11% (256/272)
- PROVE, each restored afterwards (`git status` showed only the new test file):

| Mutation | Observed failure |
|----------|------------------|
| a second `--coverage` on the `test` task | `expected [ '--coverage', '--coverage' ] to have a length of 1 but got 2` |
| `--coverage.thresholds.branches=80` on the `test` task | `expected [ '--coverage.thresholds.branches=80' ] to deeply equal []` |
| `lines: 80` in `thresholds` | `expected [ 'branches', 'lines' ] to deeply equal [ 'branches' ]` |
| `enabled: true` in `coverage` | `expected [ 'provider', 'enabled', ... ] to not include 'enabled'` |
| a second `--global-timeout` on `e2e` | `expected [ '60000', '30000' ] to have a length of 1 but got 2` |
| `--global-timeout=60s` | `expected '60s' to match /^[1-9]\d*$/` |
| `globalTimeout: 60_000,` in `playwright.config.ts` | `expected '...' not to contain 'globalTimeout'` |
| `--global-timeout=60000` on `e2e:all` | `expected [ '60000' ] to deeply equal []` |

- Time: the slowest test of the new `describe` is under 4 ms; `beforeAll` (three `mise tasks ls` reads, default hook limit) takes about 0.4 s
- Risk triggers: none expected (one new file inside the boundary); to be confirmed by `risk-triggers.sh` at ship

### Ship (wave 8)

- Commit: 6e5e2b3 `test(gate): check that the coverage threshold and the e2e time limit each have one place`
- Validation: GO. `mise run gate` exit 0, 43 files / 1640 tests, E2E @smoke 2 passed, Branches 94.11% (256/272); model ID grep
  over the spec and steering: see the commit; boundary: `tests/unit/gate-values.test.ts` only
- Cross-family review: `.sdd/reviews/007-testing-and-simple-evals-ship-wave8-codex.md`. One MEDIUM (explicit 120 s hook limit)
  stands and was fixed by dropping it; no re-review of a one-token fix

## Wave 9 (direct, 2026-12-06)

Base 93c9fff. Tasks 6, 7.1, 7.2 and 7.3 are documents inside four disjoint boundaries, so they were written one after another
in the main tree (a worktree has no `node_modules`, and the only gate of a document is `docs-structure.test.ts` and
`check:model-ids`). One commit per task.

- Task 6: 57bc1ce `docs(stages): add the stage 7 guide on tests and simple evals`
- Task 7.1: a0e6a93 `docs(constitution): amend to 1.2.0 and settle the coverage and e2e time limit TODOs`
- Task 7.2: e2c1f32 `docs(agents): align AGENTS.md and README with the stage 7 gate and eval task`
- Task 7.3: b458c84 `docs(steering): align tech and structure with the stage 7 files and test rules`
- RED (task 6): a guide with the heading `## 読む` only made `docs-structure.test.ts` fail twice (`missing section ... expected [ +0, -1, -1, -1 ]
  to not include -1`, `names no tests/ path for its pass conditions: expected 0 to be greater than 0`)
- GREEN: `mise run gate` exit 0, 43 files / 1642 tests (1640 before the wave: the two new guide checks of `docs-structure.test.ts`),
  E2E @smoke 2 passed, Branches 94.11% (256/272)
- PROVE (task 6), each restored afterwards:

| Mutation | Observed failure |
|----------|------------------|
| swap "動かす" and "改造する" | `sections are out of order: expected [ +0, 2, 1, 3 ] to deeply equal [ +0, 1, 2, 3 ]` |
| a path `tests/unit/eval-missing.test.ts` in the guide | `names tests/ paths that do not exist: expected [ 'tests/unit/eval-missing.test.ts' ] to deeply equal []` |
| an allowlist model ID in the guide | `check:model-ids: 1 model ID(s) written outside src/lib/ai/model-allowlist.ts` |

- Tasks 7.1 to 7.3 have `_Prove:_ none`. Evidence: `grep -n TODO .sdd/memory/constitution.md` leaves only the report, history and
  deferred-section lines that name the two TODOs; the seven allowlist IDs found 0 times by `grep -rlF` in `AGENTS.md`, `README.md`,
  `.sdd/steering`, the constitution, the guide and `specs/007-testing-and-simple-evals`

### Ship (wave 9)

- Validation: GO. `mise run gate` exit 0, 43 files / 1642 tests, E2E @smoke 2 passed, Branches 94.11% (256/272). Boundaries: each
  commit touched only the files of its task
- Cross-family review: `.sdd/reviews/007-testing-and-simple-evals-ship-wave9-codex.md`. One HIGH (a priority that the schema does not
  allow, in the guide) and five MEDIUM / LOW findings stood and were fixed in one `docs` commit (the guide, `AGENTS.md`, `structure.md`).
  Gate re-run after the fix is green. No finding stands

## Wave 10 (tasks 8.1 to 8.3, direct, 2026-12-06)

Base 9237d0d. Records only (research.md R-1 to R-4), plus one test fix.

- 8.1: `manual-check.sh` on the learner's machine (default Ollama). Step 2 was marked FAIL because the note was cut off; the
  pasted terminal output had all lines, so R-1 records the adjudication and keeps the block as it was
- 8.2: R-2 and R-3 from the Implementation Notes and this file. Survivors: 2 closed by a test, 0 equivalent, 1 for the user
  (task 5.1 `passWithNoTests`, no contract sentence found)
- 8.3 (a), first run: `sandbox-exec` verify exit 1, `model-startup.test.ts` "has ended and is not reaped yet" red, because
  `/bin/ps` cannot start under `sandbox-exec` (EPERM). The user chose to fix the test
- Fix c63f174 `fix(test): skip the zombie observation where ps cannot start`
  - RED: 4 new `readProcessState` tests, `TypeError: readProcessState is not a function`
  - GREEN: `mise run gate` exit 0, 43 files / 1646 tests, E2E @smoke 2 passed, Branches 94.11% (256/272)
  - PROVE: the unavailable branch removed, 2 tests red (`expected { available: true, state: '' } to deeply equal { available: false, …(1) }`);
    the guard in `model-startup.test.ts` disabled and run under `sandbox-exec`, red (`TypeError: Cannot read properties of undefined`)
  - Offline re-run: `sandbox-exec` verify exit 0, 1643 passed / 3 skipped; online verify exit 0, 1646 passed
- Risk triggers: an existing test was modified (`model-startup.test.ts`), and files outside task 8.3's `_Boundary:_`
