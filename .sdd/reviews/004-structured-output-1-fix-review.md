HEAD: df2d17d6af02b8cf06f16735371849940d6aa04c (review of the uncommitted working-tree change)

# 004-structured-output — Task 1 fix adversarial re-review

codex unavailable: ICA_OPENAI_API_KEY missing. Fallback reviewer: Claude (same family as the author, so blind spots may be shared).

Scope: `git diff -- tests/unit/forbidden-apis.test.ts tests/fixtures/forbidden-apis/uses-forbidden-api.txt` on top of `df2d17d`.
Prior review: `.sdd/reviews/004-structured-output-wave1-review.md` (MEDIUM: the fixture names a forbidden API only in code lines).

## Gate evidence (run by the reviewer)

- Baseline `pnpm exec vitest run tests/unit/forbidden-apis.test.ts`: `Tests 4 passed (4)`.
- `mise run check`: `Checked 65 files in 72ms. No fixes applied.`
- `mise run test`: `Test Files 21 passed (21)`, `Tests 657 passed (657)`.
- `shasum tests/unit/forbidden-apis.test.ts` before and after the mutation run: `f306fa361480ae2779ea1ff86b79374e41e7b27c` both times (restored byte-identically from a scratchpad copy). The fixture was not mutated (`1040c4e2e8a2a6158db2df97a64596dbdec0e169`).
- `git diff --stat` after the run lists the two task files, plus `specs/004-structured-output/pdca/do.md` and `specs/004-structured-output/tasks.md`. Both spec files have mtime 15:26, before this review's mutation run (15:27). Their content is the orchestrator's record of the wave 1 review and the task 1 fix (Implementation Notes and Test Evidence), not something this review changed. They are outside the task boundary but are records that the orchestrator owns (see the note at the end).

## Trigger resolution

1. **test-modified: tests/unit/forbidden-apis.test.ts**: CONFIRMED STRONGER. The diff only adds entries. `FIXTURE_FINDINGS` keeps lines 5 and 6 and adds lines 7, 8, and 10. The 5.2 message test keeps its two old lines and adds three. No assertion, exclusion, or timeout is removed or loosened. The 5.3 test title gains "in code and in comments", which matches what it now checks. The expected values come from the fixture text and the spec clause (前提「コード中のコメントに名前を書いても走査は失敗する」), not from the scan's output: each line number and name can be read directly off the fixture.
2. **test-modified: tests/fixtures/forbidden-apis/uses-forbidden-api.txt**: CONFIRMED STRONGER. Lines 1–3 and 5–6 are unchanged. Line 4's prose now lists 5, 6, 7, 8, and 10, which is accurate. Line 7 is a `//` line comment, line 8 is a trailing `//` comment after code, and lines 9–11 are a JSDoc block with the name on line 10. No other line names a forbidden API (lines 1–4, 9, and 11 contain neither word), so the exact `toEqual` control has no hidden extra match.
3. **boundary: .sdd/reviews/004-structured-output-wave1-review.md**: EXPLAINED. It is the untracked prior-review record, the input this fix answers. It is not a task file.
4. **Does the fix close the MEDIUM?** YES. Re-running the prior review's own mutations M and N now kills them (table below). Both survived before the fix.

### Reviewer mutation table (scan body in `findForbiddenApis`, tests/unit/forbidden-apis.test.ts:74-75)

| # | Mutation | Result |
|---|----------|--------|
| M | skip lines matching `/^\s*(\/\/\|\*\|\/\*)/` (prior review: SURVIVED) | KILLED (5.3 fixture test) |
| N | strip `//.*$` before matching (prior review: SURVIVED) | KILLED (5.3 fixture test) |
| G | skip lines starting with `//` only | KILLED |
| R | skip lines starting with `*` only (JSDoc body) | KILLED |
| O | track `/* ... */` block state and skip block lines | KILLED |
| P | strip single-line `/* ... */` spans (`/\/\*.*?\*\//g`) | **SURVIVED** |
| X | strip `//` and `*` comments only in files ending in `.ts/.tsx/.mts/.js/.mjs` | **SURVIVED** |

In every killed case, the failing test was "reports the path, the line and the name of each use in the fixture, in code and in comments", with 1 failed and 3 passed.

## Critique

### [LOW] An inline `/* ... */` comment on one line is not in the control
**Location**: tests/fixtures/forbidden-apis/uses-forbidden-api.txt:7-11
**Issue**: The fixture covers `//` line comments, trailing `//` comments, and JSDoc body lines, but not a name inside an inline block comment such as `foo(/* generateObject */)`. A scan that strips `/* ... */` spans therefore keeps every test green.
**Evidence**: Reviewer mutation P (`raw.replace(/\/\*.*?\*\//g, "")`): `Tests 4 passed (4)`. The prior review's fix text asked for "a JSDoc/`/* */` block line". JSDoc was added, but the single-line form was not.
**Confidence**: medium (an uncommon regression shape; the spec says only "コメント", without listing comment syntaxes)
**Fix**: Add one fixture line such as `run(/* streamObject */ input);` and extend `FIXTURE_FINDINGS` and the 5.2 message test with its line.

### [LOW] The control is a `.txt` file, so a comment filter keyed on the file extension passes it
**Location**: tests/fixtures/forbidden-apis/uses-forbidden-api.txt (file extension); tests/unit/forbidden-apis.test.ts:105
**Issue**: The only file with comment-form names has a `.txt` extension. A plausible "language-aware" refactor that strips comments only from code extensions (for example, through a TS scanner for `.ts` files) passes the control while it lets comments in `src/**/*.ts` through. This is the same gap the MEDIUM described, one level up.
**Evidence**: Reviewer mutation X (`/\.(ts|tsx|mts|js|mjs)$/.test(path) ? raw.replace(/\/\/.*$/, "").replace(/^\s*\*.*$/, "") : raw`): `Tests 4 passed (4)`. Fixture line 2: "Its .txt extension keeps Biome and tsc away from it". This is a deliberate design choice, and it is the reason for the gap.
**Confidence**: medium (the threat model in spec 前提 is ordinary regressions, and an extension-gated filter is an ordinary-looking change, but nothing in the code asks for one today)
**Fix**: Either add a second fixture with a code extension that Biome and tsc ignore (for example `tests/fixtures/forbidden-apis/comment-only.ts.txt` does not help; a real `.ts` under `tests/fixtures/` would need Biome/tsconfig excludes, so this needs a plan decision), or add a comment in the test saying that the scan is a plain text match on purpose and must stay extension-agnostic, so that the control covers every extension. Who must change: undecided (test design).

## Prior findings not re-raised

The LOW items from the wave 1 review (survivor list, PROVE messages, the hand-written system text, the duplicated HTML comment, gitignored files, the equivalent mutant, the `@ts-expect-error` runtime halves, and root config files) are outside this fix and are not re-raised. Observations: the orchestrator's working-tree edit to `tasks.md` removes task 1's placeholder comment and leaves one copy (not two) in task 2's Implementation Notes, and `do.md` now records the 2.1 survivors and PROVE messages. These edits are outside this review's scope.

## Checked and found sound (no finding)

- The scan function, exclusions, and reach test are unchanged by the diff. The fix touches only the expected data and one test title.
- No new false-green pattern: the assertions are still exact `toEqual`/`toBe` on literal arrays and strings, ordered by line. No `.skip`, no conditional, no assertion on a mock. The fixture still ends with a newline, so the `split("\n")` line numbers match the fixture as it is displayed.
- Lines 5 and 6 still pin code-form detection, so a scan that matched only comments would also fail.
- The do.md PROVE record of the fix ("drop `//…` and lines starting with `/**` or `*` … missing lines 7, 8 and 10") matches reviewer mutation M.

## Verdict

APPROVE_WITH_NOTES

The MEDIUM is closed. The prior review's surviving mutations M and N are now killed, and the edited test is strictly stronger. The two remaining survivors (inline `/* */`, an extension-gated filter) are LOW refinements of the same control.

## Hallucination Signal

forced: false
