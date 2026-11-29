# Adversarial review: 004-structured-output, task 2.3

- Reviewer: Claude (fallback cross-review). codex unavailable: missing ICA_OPENAI_API_KEY
- Date: 2026-11-29
- Scope: the uncommitted diff of `src/lib/ai/extract-task.ts` and `tests/unit/extract-task.test.ts` against
  `78334423b6f98c5285f1485f236636ab653f7e12`
- Inputs: spec.md (2.4 to 2.8, 3.1 to 3.7, 7.3, 7.4, 7.8, 7.9), tasks.md task 2.3, plan.md (C3, C4, Interfaces /
  Contracts, Error Handling), research.md (I-2, I-2b, I-3, I-4, ADR-3, ADR-4, ADR-6), prior reviews
  `.sdd/reviews/004-structured-output-*.md`, the SDK bundle `node_modules/ai/dist/index.js` (ai 7.0.183)

## Risk trigger: `test-modified: tests/unit/extract-task.test.ts`

**Explained away: nothing was weakened.** The test file diff only adds lines.

- `git diff 7833442 -- tests/unit/extract-task.test.ts | grep '^-'` shows one removed line,
  `-import { APICallError } from "ai";`. It is replaced by
  `import { APICallError, NoObjectGeneratedError, TypeValidationError } from "ai";`.
- The second hunk adds three names to the import from `@/lib/ai/extract-task`: `ExtractFailedError`,
  `type ExtractFailureReason` and `type ExtractViolation`.
- The third hunk adds one new `describe` after the last existing line (old line 475). It contains 270 added lines.
- No existing `it` or `describe` was changed, deleted, skipped or loosened. The tests of tasks 2.1 and 2.2 are
  byte-identical. Grepping both files finds no `.skip`, `.only`, `.todo`, `any`, `as unknown`, or names of the
  forbidden APIs.

## Checks run

| Check | Result |
|---|---|
| `pnpm exec vitest run tests/unit/extract-task.test.ts` | 76 passed (76), 48 ms |
| `mise run check` | Biome: 65 files, no fixes |
| `mise run typecheck` | `next typegen` and `tsc --noEmit` clean |
| `mise run check:model-ids` | 63 files, 0 findings |
| `vitest run forbidden-apis / chat-contract / repo-policy` | 188 passed |
| Boundary (`git status --porcelain --untracked-files=all`) | only the two declared files |

### Mutation spot-checks (reviewer-run)

I backed the source up to the scratchpad, rewrote it in place, and restored it from the backup. A byte compare
returned `restored: True`.

| Mutant | Result |
|---|---|
| sort removed (`Array.from(found)`) | killed: dedupe/sort test |
| `cause: error` attached to the mismatch error | killed: 3.6 leak test (the `inspect` check) |
| `JSONParseError` cause classified as mismatch | killed: 5 tests (3.1 cases, 3.6) |
| `unrecognized_keys` mapped to `shape` | killed: 4 tests (2.6, 3.2/3.4, message) |
| non-Zod cause gives `[]` | killed: "not a ZodError" test |
| path-less issue dropped instead of `shape` | killed: 4 tests (array / number / string, dedupe) |
| `NoOutputGeneratedError` passed through | killed: `length`, `content-filter` |
| `z.strictObject` changed to `z.object` | killed: 3 tests. Closes the survivor in do.md:20 (prior: deferred to 2.3) |
| `.nullable()` changed to `.nullish()` | killed: 2.4 and 1.4 |
| `.regex(/\S/)` changed to `.min(1)` | killed: 2.7 "only spaces". Closes the survivor in do.md:28 (prior: deferred) |
| `z.iso.date()` changed to a shape-only regex | killed: 2026-02-30, 2026-13-01, 2027-02-29. Closes the `dueDate` survivor in the wave 2 review (prior: deferred to 2.3) |
| SDK message appended to the error message | killed: exact-message test |
| `unparsable` carries `["shape"]` | killed: 4 tests |

I also checked the SDK path (index.js:2379). `parseCompleteOutput` runs when `finishReason === "stop"`, or when the
finish reason is not `tool-calls` and the text is non-empty. Two cases follow:

- A non-empty reply that is truncated or mismatched and finished with `length` still throws
  `NoObjectGeneratedError` from `generateText`. The `cause` split classifies it correctly.
- Only an empty reply that did not finish with `stop` reaches `result.output` as `NoOutputGeneratedError`. This
  matches I-2b and ADR-3.

## Critique

### [LOW] A test comment says something false about Zod issues
**Location**: tests/unit/extract-task.test.ts:601
**Issue**: The comment says two extra keys produce two issues. Zod 4 emits one `unrecognized_keys` issue that
lists both keys, so this real-path test never exercises de-duplication.
**Evidence**: `// The keys are written in the reverse order, and two extra keys would give two issues.` A probe with
the same schema and keys `{ b, a, dueDate, priority, title }` gives
`[{"code":"invalid_format","path":["title"]},{"code":"invalid_value","path":["priority"]},{"code":"invalid_format","path":["dueDate"]},{"code":"unrecognized_keys","path":[],"keys":["b","a"]}]`.
That is one issue for both extra keys. The issues also come in schema order, whatever the key order of the reply.
The comment on `throwingMismatch` (around line 627) is correct; it says the SDK emits at most one issue per field.
**Confidence**: high
**Fix**: Reword the comment. Two extra keys give one `unrecognized_keys` issue, and the built `ZodError` test is
what covers de-duplication and sorting.

### [LOW] The RED and PROVE evidence for task 2.3 is not yet in the stage records (7.8, 7.9)
**Location**: specs/004-structured-output/pdca/do.md, specs/004-structured-output/research.md
**Issue**: The working tree changes only the two code files. No do.md or research.md entry records the RED run of
the new tests or the mutation list and its survivors. The mutation list is reported only in the hand-off.
**Evidence**: `grep -n "2\.3" do.md research.md` returns only the earlier "(a) closed by tasks 2.3" notes
(do.md:20, do.md:28). Spec 7.9 requires 「壊した箇所と失敗のメッセージを research.md に記録する」.
**Confidence**: medium. Earlier waves wrote these records in a separate `docs(sdd): record wave` commit, so this may
simply not have happened yet.
**Fix**: Before ship, record in the stage records:
- the RED output for the new `describe`;
- the 11 mutants the implementer reported, with their failure messages;
- that the three deferred survivors from 2.1 and the wave 2 review are now closed. My spot-checks above confirm it.

### [LOW] `ExtractFailedError` can be built in states the spec does not allow
**Location**: src/lib/ai/extract-task.ts:80-88
**Issue**: The public constructor accepts `("schema-mismatch")` with no violations, which gives the message
`"...did not match the task schema: "` with nothing after the colon. It also accepts `("unparsable", ["title"])`,
whose violations the message ignores.
**Evidence**: `constructor(reason: ExtractFailureReason, violations: readonly ExtractViolation[] = [])`. Spec 3.4
says a `schema-mismatch` carries the violated items, and 3.1 together with the task text says `unparsable` has
empty violations. `violationsOf` returns `[]` only for a `ZodError` with zero issues, which Zod does not produce.
Inside `extractTask` the bad states cannot happen; only an outside caller can build them.
**Confidence**: low. The plan does not fix the constructor signature, so this is a design choice, not a deviation.
**Fix**: Optional. Use two overloads, or a union parameter
(`{ reason: "unparsable" } | { reason: "schema-mismatch"; violations: readonly [ExtractViolation, ...ExtractViolation[]] }`).
Otherwise leave it as is and note it.

### [LOW] The 2.7 rejection cases leave out the empty title and whitespace other than spaces
**Location**: tests/unit/extract-task.test.ts (the `it.each` "rejects a title that is $label (2.7)")
**Issue**: Spec 2.7 rejects any `title` with no non-whitespace character. The tests cover only a number and
`"   "`; `""`, `"\t\n"` and a full-width space are not covered.
**Evidence**: `{ label: "a number", title: 42 }, { label: "only spaces", title: "   " }`. Task 2.3 lists only these
two, so the test matches the task. A mutant such as `.regex(/[^ ]/)` would survive. I did not run it; it is a
stretch mutant.
**Confidence**: low
**Fix**: Optional. Add `""` and `"\t\n　"` to the table. Task 2.2's 4.1 test already uses a similar set of
blank inputs.

### [LOW] Until task 2.4, a failed call still rejects with the raw SDK error
**Location**: src/lib/ai/extract-task.ts:107-115
**Issue**: `toExtractFailure` returns every other error unchanged. Until task 2.4 lands, a 503 or 401 therefore
rejects with `APICallError` or `RetryError`, and their `requestBodyValues` hold the free text and the system text.
Spec 3.7 is not met at this checkpoint.
**Evidence**: `/** ... Other errors are returned unchanged. */` and `return error;`. Task 2.3's GREEN step says
「この 2 つでないエラーは、この時点ではそのまま reject する（タスク 2.4 で正規化する）」.
**Confidence**: low. The tasks plan this interim state, and the stage ships as one PR.
**Fix**: None for 2.3. Make sure wave 4 (task 2.4) lands before `/sdd-ship` for the stage, and that it fills in
ADR-3 step (3).

### [LOW] `expectAccepted` uses a partial match, and the `high` case does not change the reply
**Location**: tests/unit/extract-task.test.ts:517-521, 536-538
**Issue**: `expectAccepted` only checks `toMatchObject(overrides)`. The `it.each` "accepts the priority high"
case sends exactly the default reply, because `taskReply` already uses `priority: "high"`.
**Evidence**: `expect(result.task).toMatchObject(overrides);` and `priority: "high"` in `taskReply` (line 61). Both
are harmless, since the 2.1 tests pin the whole task with `toStrictEqual`, and `low` and `medium` do vary the
reply.
**Confidence**: low
**Fix**: Optional. Use `toStrictEqual({ ...defaults, ...overrides })`, or give the `high` case a different base
priority.

## Checked and found sound (no finding)

- **Boundary**: only `src/lib/ai/extract-task.ts` and `tests/unit/extract-task.test.ts` changed. Nothing is
  untracked.
- **Dependencies**: no new dependency. The new imports `NoObjectGeneratedError`, `NoOutputGeneratedError` and
  `TypeValidationError` come from `ai`, which is already a dependency. The module still imports only `server-only`,
  `ai`, `zod` and `./basics.ts` (C4).
- **Contract (plan, Interfaces / Contracts)**:
  - `ExtractFailedError` has `override readonly name = "ExtractFailedError"` (initialised), `readonly reason`,
    `readonly violations`, and no `cause`.
  - `ExtractFailureReason` and `ExtractViolation` are exported exactly as declared.
  - The message wording matches the plan's examples exactly.
- **ADR-3 order**: `NoObjectGeneratedError` comes first and is split on whether `cause` is a
  `TypeValidationError`; `NoOutputGeneratedError` comes next. Only `isInstance` checks are used, never the message
  text.
- **`result.output` is read inside the same `try`** (I-2b). The killed `NoOutputGeneratedError` mutants confirm it
  matters.
- **Mapping rule (plan)**:
  - `unrecognized_keys` → `extra-field`;
  - `path[0]` that is a task field → that field, narrowed by `isTaskField` without a type assertion (C3);
  - any other issue → `shape`.
  - The result is de-duplicated with a `Set` and sorted through `VIOLATION_ORDER`, so the work is O(issues).
  - A cause that is not a `ZodError` gives `["shape"]`.
  - Only `code` and `path[0]` are read.
- **ADR-4 / 3.6**: the leak test covers both reasons. It checks `error.cause === undefined`, and it runs `inspect`
  with `showHidden` and `getters`, which reaches non-enumerable and getter state. A planted `cause` is caught (the
  mutant was killed).
- **3.3 / ADR-6 / 7.4**: `maxRetries` 1 and 2 each give exactly 1 request. A 503 followed by a mismatch gives 2
  requests and `ExtractFailedError`. Each assertion uses `doGenerateCalls`, and the streaming call count is
  asserted to be 0.
- **7.3, both sides**: every schema rule has an accepting and a rejecting case. The accepting cases are
  `dueDate: null`, the three priorities, `2028-02-29`, and the 2.1 tests (three keys exactly, padded title).
- **Expected values come from the requirements, not from the output**:
  - The violation names and the fixed order come from plan C4.
  - The dates come from the examples in spec 2.8.
  - The priorities come from spec 2.5 and the task text.
  - The messages come from the plan's examples, not from what the implementation printed.
- **Phase 3.5 false-green patterns**: none found.
  - No body is empty or skipped.
  - `expectFailed` asserts the class, `name`, `reason`, the exact `violations` (`toStrictEqual`) and the request
    count.
  - `rejection` fails when the call resolves.
  - Every `it.each` table is non-empty.
  - The target is imported from `@/lib/ai/extract-task`.
- **The built-error path** (`throwingMismatch`) is justified: the SDK cannot produce issues out of order or
  duplicated. The error is thrown on the first attempt, so it reaches `toExtractFailure` unwrapped, and the test
  asserts 1 request.
- **Project rules**:
  - no `any` and no type assertions in the diff (`as const` appears only on the finish-reason table);
  - erasable syntax only, with no parameter properties;
  - no TODO or FIXME;
  - no `eval`;
  - the forbidden API names appear nowhere.
- **Timeouts**: the new `describe` uses `PER_TEST_TIMEOUT` (1000 ms). The whole file ran in 48 ms.
- **Prior reviews**: the wave 2 MEDIUM (the leak check on the config error) was fixed in `a0f78e6` and is out of
  this scope. The three deferred survivors (`z.object`, `.regex` removed, `dueDate` as `z.string()`) are now
  killed (see the mutation table).

## Verdict

APPROVE_WITH_NOTES

Task 2.3 implements ADR-3, ADR-4 and the plan's mapping rule as written, and every reviewer mutant was killed. The
test-modified trigger is append-only, so no existing test was weakened. All findings are LOW. The two to act on are
the false comment at line 601 and recording the 2.3 RED and PROVE evidence in the stage records before ship.

## Hallucination Signal

forced: false

## Adjudication (orchestrating session, 2026-11-29)

| Finding | Decision | Evidence |
| --- | --- | --- |
| LOW: comment claims two extra keys give two issues | stands → fixed | Comment rewritten: Zod reports both keys in one issue; the built-error test covers dedupe (mutant "no dedupe/no sort" killed only by it) |
| LOW: RED/PROVE evidence not in stage records | stands → fixed | `specs/004-structured-output/pdca/do.md` "Wave 3" section added before ship |
| LOW: public constructor accepts inconsistent states | dismissed (design note) | Interface is the one declared in plan.md "Interfaces / Contracts"; `extractTask` never builds those states |
| LOW: 2.7 cases miss empty / tab-newline-full-width titles | stands → fixed | Two cases added; mutant `regex(/[^ ]/)` → `1 failed | 77 passed (78)` |
| LOW: raw SDK errors pass through until 2.4 | dismissed | Planned in tasks.md 2.3 GREEN ("この時点ではそのまま reject する") |
| LOW: `expectAccepted` partial match | stands → fixed | Now `toStrictEqual(JSON.parse(taskReply(overrides)))` |

Caller verdict: APPROVE_WITH_NOTES (no CRITICAL/HIGH stands).
