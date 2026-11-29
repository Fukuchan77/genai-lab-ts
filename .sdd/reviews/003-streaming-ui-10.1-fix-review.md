HEAD: 3b4298ef091e3a50ab731b170a861db9ed3993ad
Reviewer: sdd-reviewer (fallback; codex unavailable)

Scope: uncommitted working-tree diff (3 files): `tests/fixtures/gate/e2e/unmocked-chat.fixture.ts`, `tests/unit/gate-self-check.test.ts`, `specs/003-streaming-ui/research.md`. Follow-up to wave 6 finding F3 (prior: escalated to the user; the user then ran `/sdd-impl 003-streaming-ui 10.1`).

## Trigger resolution

1. **Boundary** (`boundary:` on the fixture and `gate-self-check.test.ts`): explained, not a violation.
   - Task 10.1's `_Boundary:_` (tasks.md:632) does not list these two files. The wave 6 review (`.sdd/reviews/003-streaming-ui-wave6-review.md`, F3 row) and research.md R-3 item 4 both name `tests/fixtures/gate/e2e/` and `gate-self-check.test.ts` as the place for the fix, and the user ran the command after that.
   - `git status --short` shows exactly the 3 files. `git diff --stat -- tests/e2e/fixtures.ts` is empty (0 lines). The guard is unchanged.
   - The approval exists only in the user's command and the research.md note. See finding 4 (no tasks.md/plan record).
2. **test-modified**: no assertion weakened. (f-1)..(f-4) are textually unchanged. The helper changed only by adding `label` with the old default. (f-1) now also scans the second test's output for `not-a-secret`, which is stricter, not weaker. No test deleted or skipped.

## Verification performed

- Real repo, read-only commands: `mise run test` (full unit suite) gave 18 files, 628 tests, all passed. The `gate-self-check` file alone gave 10 of 10. `mise run check` and `mise run typecheck` were clean. `git status` after all runs lists only the 3 files.
- A direct nested `playwright test` run in the real repo was denied by the auto-mode classifier. I did not work around it. Everything else ran through `vitest`, which spawns the nested Playwright itself.
- Mutations ran on a scratch copy at `/tmp/rv-10-1` (tracked files copied, `node_modules` symlinked, mise trusted there). Mutation script: `/tmp/rv-10-1-scripts/mutate.py`. The real repo's `tests/e2e/fixtures.ts` was never touched.

Mutation results against the scratch `tests/e2e/fixtures.ts` (self-check = 10 tests; the unbroken baseline is 10 of 10 green):

| Mutant | Result | Failing test and message |
|---|---|---|
| M1 `startsWith` changed to `=== "/api/chat"` (F3c) | 1 failed | only (f-5): `expected [ Array(1) ] to have a length of 2 but got 1`. Reproduced exactly as the implementer claims. |
| M2 one-level match only (`^/api/chat(/[^/]+)?$`) | 0 failed | survives |
| M3 segment-boundary match (`=== p \|\| startsWith(p + "/")`, so `/api/chat-x` passes) | 0 failed | survives |
| M4 records the sub-path request but does not abort it (fallback) | 2 failed | (f-5): `expected [ '/', '/api/chat/below' ] to not include '/api/chat/below'`. (e) fails too because my mutant let `not-a-secret` into the output. |
| M4b same as M4, applied only to the same origin | 1 failed | only (f-5): same message |
| M5 aborts the sub-path but does not record it | 1 failed | (f-5): `to have a length of 2 but got 1` |
| M6 prefix changed to `"/api/chat/"` | 3 failed | (f-1), (f-2) and (f-5) |

Conclusion: (f-5) is non-vacuous for the claimed mutation (M1/F3c). It also covers "recorded but not aborted" (M4, M4b) through the `received` assertion, and "aborted but not counted" (M5) through the count assertion.

Specific checks from the brief:

- **Helper**: `new RegExp(`^${label}: (\\[.*\\])$`, "m")`. With the default label it equals the old literal regex. For `server-received-paths-below`, the first regex needs `: ` right after `server-received-paths`, so the `-below:` line cannot match it, and the `-below` regex cannot match the plain line. (f-4) (mocked fixture) still uses the default and passed.
- **Side effects**: `loopback` is a test-scoped fixture, so each test has its own server and its own `receivedPaths` array. The first test prints its own line, and the second test's paths cannot leak into it. Both tests use the single-worker default and print distinct labels. (f-2) and (f-3) read the first line only. (f-1) still matches the same teardown sentence. The guard output now names 2 violations; (f-1)'s assertions (regex match, no `not-a-secret`, no `external origin(s)`) still hold.
- **toHaveLength(2)**: a single failing test cannot reach 2, because the list reporter prints each failure once. M1 and M5 both gave exactly 1. It cannot pass because test 1 fails for another reason either, since the regex requires the `1 time(s) on the app origin` sentence. See finding 3 for the coupling.

## Critique

### [LOW] Stale counts and headings in research.md R-3 after adding F3c
**Location**: specs/003-streaming-ui/research.md:634 (breaks count), :639 ("gate-self-check.test.ts（9 件）"), :770 (heading "自己検査 (f-1)〜(f-4)")
**Issue**: The diff adds a row (F3c) and a test (f-5) but leaves the totals "壊した回数: 103 回 / 95 回は失敗" untouched, the self-check size at 9, and the section heading at (f-1)〜(f-4).
**Evidence**: line 639 says `fixtures.ts` は `gate-self-check.test.ts`（9 件）, but the file now has 10 tests (vitest run: `10 passed`). Line 634 gives `103 回` and `95 回は…失敗` and `8 回は緑のまま（F3、F3b、…）`, yet a new break row F3c (1 failed) was added, so the totals disagree with the table. The sentence added to line 634 explains the F3/F3b relationship but does not update the arithmetic. Lines 588 and 825 ("9 件") are historical pre-fix records and are correctly left as they are.
**Confidence**: high
**Proof**: `grep -n "9 件" specs/003-streaming-ui/research.md`; `pnpm exec vitest run tests/unit/gate-self-check.test.ts` (10 tests)
**Fix**: Make the totals consistent with F3c. Either 104 breaks and 96 failures, with the "8 回は緑のまま" list annotated as superseded for F3/F3b, or state that F3c is a re-run recorded outside the 103. Change 639 to 10 and the heading to (f-1)〜(f-5). Keep rows F3/F3b as the pre-fix record; that is honest and consistent with the note under finding 4.

### [LOW] (f-5) does not pin the "prefix" semantics beyond one extra level
**Location**: tests/fixtures/gate/e2e/unmocked-chat.fixture.ts:72-79, tests/unit/gate-self-check.test.ts (f-5)
**Issue**: Only `/api/chat/below` is requested, so mutants that match one level only (M2) or only at a segment boundary (M3, `/api/chat-x` passes) survive (f-5).
**Evidence**: M2 and M3 both left 10 of 10 green. ADR-11 says "パスの前方一致" (plain prefix); `/api/chat-x` is flagged by the current guard but not held by any test.
**Confidence**: high (reproduced)
**Proof**: scratch runs M2 and M3 above
**Fix**: Optional. The ADR/fixtures.ts comment says "this path or below", so the requested sub-path case is what the wave 6 review asked for, and no requirement names sub-paths (8.3, 7.7 only need `/api/chat`). If the prefix semantics should be pinned, add `/api/chat-x` or a two-level path in a third fixture test. Otherwise record M2/M3 as accepted survivors in R-3. Do not claim "ADR-11 is bound by a test" more strongly than "one sub-path is bound".

### [LOW] (f-5) count assertion is coupled to the list reporter's output format
**Location**: tests/unit/gate-self-check.test.ts:145-147
**Issue**: `toHaveLength(2)` relies on the nested run printing the teardown error exactly once per failing test. A reporter or Playwright change that prints it in both the progress line and the final summary would give 4 and fail for the wrong reason (a false RED, not a false green).
**Evidence**: M1 and M5 both produced 1 (not 2 as in a double-print), which confirms once-per-failure today. The fixture config pins `reporter: [["list"], …]`, so the risk is low but real across Playwright upgrades.
**Confidence**: medium
**Proof**: scratch runs M1 and M5 (`to have a length of 2 but got 1`)
**Fix**: Optional. The `received` assertion already catches pass-through; the count only catches "not recorded". If kept, the comment could state the reporter assumption.

### [LOW] Boundary approval has no record in tasks.md or plan, and 10.1's completion condition no longer reads literally
**Location**: specs/003-streaming-ui/tasks.md:629-632 (10.1 condition and `_Boundary:_`), specs/003-streaming-ui/research.md:829
**Issue**: The two test files are outside 10.1's `_Boundary:_`, and the only record of the scope extension is a sentence in research.md. tasks.md is unchanged, and the "git status に research.md の差分だけ" completion condition is now false by design.
**Evidence**: tasks.md `_Boundary:_ specs/003-streaming-ui/research.md, src/..., tests/e2e/fixtures.ts`. The zero-tolerance list requires boundary changes to be backed by an explicit plan update. The user's `/sdd-impl … 10.1` invocation after the wave 6 escalation is the approval, but it is not written down where the next reader (or the 10.2 task) will look.
**Confidence**: medium
**Proof**: `git diff --stat` shows no tasks.md change
**Fix**: The orchestrator adds a one-line Implementation Note under task 10.1 (and, if wanted, extends `_Boundary:_`) citing the user's instruction and wave 6 F3. This is not a code change. (prior: wave 6 review MEDIUM/LOW "escalated"; the escalation is now resolved by the user's decision, but is undocumented in tasks.md.)

### [LOW] Fixture header comment and helper label handling are slightly stale or unescaped
**Location**: tests/fixtures/gate/e2e/unmocked-chat.fixture.ts:5-16, tests/unit/gate-self-check.test.ts:100
**Issue**: The header still describes a single printed `server-received-paths: [...]` line and a POST to `/api/chat`, though the file now has a second test that prints `server-received-paths-below`. The helper interpolates `label` into a regex unescaped.
**Evidence**: header: `as one \`server-received-paths: [...]\` line`; helper: `new RegExp(\`^${label}: …\`)`. The current labels contain only letters and hyphens, so there is no bug today.
**Confidence**: high
**Proof**: read of both files
**Fix**: Optional. Mention the second test and label in the header, and escape the label (or accept only the two known labels) if the helper ever gains a third caller.

## Hallucination check on the author's claims

- "breaking the guard's prefix match to `===` makes only (f-5) fail with `expected [ Array(1) ] to have a length of 2 but got 1`": confirmed (M1).
- "restoring leaves 10 self-check tests green": confirmed (baseline and pristine reruns).
- The F3c row's parenthetical ("違反の文が 1 回しか出なかった") matches the observed count of 1.
- The claim that F3/F3b were run from a committed state and restored by `git checkout` cannot be re-verified. My reproduction used a scratch copy, as required.

## Verdict
APPROVE_WITH_NOTES

No CRITICAL or HIGH findings. The new test is non-vacuous for the mutation it targets and for two weaker mutations, there is no weakened assertion, the guard file is unchanged, and the full unit suite, lint and typecheck are green. Open items are record accuracy (LOW 1, 4), an acknowledged semantic gap (LOW 2) and nits.

## Hallucination Signal
forced: false

## Adjudication

Adjudicated by the orchestrating session on 2026-11-29. No CRITICAL or HIGH finding, so the verdict stays APPROVE_WITH_NOTES.

| Finding | Decision | Evidence |
|---------|----------|----------|
| [LOW] Stale counts in research.md (103/95, "9 件", heading "(f-1)〜(f-4)") | stands, fixed | Counts now 104/96 and 10 件; the F3 row text keeps "9 件（当時）" as the pre-fix record; heading reads (f-1)〜(f-5) |
| [LOW] (f-5) pins only `/api/chat/below`; one-level-only and segment-boundary mutants survive | dismissed (recorded) | No requirement names sub-paths (spec 7.7, 8.3, 8.8). ADR-11 says "パスの前方一致", and `===` and `/api/chat/` mutants are caught |
| [LOW] Boundary extension of 10.1 not recorded in tasks.md; "git status に research.md の差分だけ" now false | stands, fixed | tasks.md 10.1 has a dated note naming the two files |
| [LOW] Stale fixture header comment; unescaped label in the regex; count assertion relies on the list reporter | header comment fixed; the other two dismissed | The label is a fixed literal at both call sites; the list reporter is the one the nested config sets |
