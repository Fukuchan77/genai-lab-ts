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
