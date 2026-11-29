df2d17d6af02b8cf06f16735371849940d6aa04c

# 004-structured-output — Wave 1 adversarial review (tasks 1, 2.1)

codex unavailable: ICA_OPENAI_API_KEY missing. Fallback reviewer: Claude (same family as the authors, so blind spots may be shared).

Scope: `git diff 375ea8a..HEAD` (commits `cabcab6`, `b39e65a`, merges `b63c024`, `6f63a66`, docs `df2d17d`).
Threat model: leak checks guard against ordinary regressions only (spec 前提). Config validation, error
classification, and the `z.object` survivor are out of scope for 2.1 (tasks 2.2 to 2.4), as the task brief says.

## Gate evidence (run by the reviewer)

- `mise run check`: `Checked 65 files ... No fixes applied.`
- `mise run typecheck`: clean.
- `pnpm exec vitest run tests/unit/forbidden-apis.test.ts tests/unit/extract-task.test.ts tests/unit/extract-task-contract.test.ts`: 3 files, 29 passed.
- `mise run verify`: `Test Files 21 passed (21)`, `Tests 657 passed (657)`, E2E `@smoke` `2 passed`.
- After all mutations: `git diff --exit-code` clean, `git status --short` empty.

## Trigger resolution

The only trigger was the ship gate's cross-family review, and Codex was not available. This review is the
fallback. The specific items:

1. **Boundary**: CONFIRMED CLEAN. `cabcab6` touches only `tests/unit/forbidden-apis.test.ts` and
   `tests/fixtures/forbidden-apis/uses-forbidden-api.txt`. `b39e65a` touches only `src/lib/ai/extract-task.ts`,
   `tests/unit/extract-task.test.ts`, and `tests/unit/extract-task-contract.test.ts`. The orchestrator commit
   `df2d17d` touches `specs/004-structured-output/tasks.md` (Implementation Notes, which the 規約 assign to the
   orchestrator) and `specs/004-structured-output/pdca/do.md`. `pdca/do.md` is not in the File Structure Plan, but
   the tdd-workflow Phase 3.5 step 4 requires it, so I treat it as a workflow artifact and not a violation.
2. **Dependencies**: none added. `package.json` and `pnpm-lock.yaml` are not in the diff. The new imports are `server-only`, `ai`, `zod`, and `./basics.ts`, all of which are already installed.
3. **Test integrity**: no existing test was modified, deleted, or skipped. All three test files are new (`git diff --stat`).
4. **Non-vacuous**: I ran 11 mutations of my own (results below). The main killers hold: clock read in the system text, `.trim()` on the user text, an extra `temperature`, a dropped field meaning in the system text, and an index signature on `ExtractConfig` (TS2578 x5 on the `@ts-expect-error` lines). The surviving mutants are listed in the findings: the comment-skip scan, `regex`/`iso.date` removal, `maxRetries ?? 0`, and `task: result.output`. Expected values come from the requirement text: 2028-02-29 for a leap day (2.8), `undefined` and not 0 for missing counts (2.2), whitespace kept (1.5, 2.1), and fixture lines fixed from the fixture text (5.3).
5. **Requirement fidelity**: 1.1 to 1.7, 1.9, 2.1 to 2.3, 2.9, and 5.5 are implemented as written. One gap is in 5.1/前提 (comments): see the MEDIUM finding.

### Reviewer mutation table

| # | Mutation | File | Result |
|---|----------|------|--------|
| A | `task: result.output` | extract-task.ts | SURVIVED (equivalent under strictObject) |
| B | `z.string().regex(/\S/)` → `z.string()` | extract-task.ts | SURVIVED (2.7 belongs to task 2.3) |
| C | `z.iso.date().nullable()` → `z.string().nullable()` | extract-task.ts | SURVIVED (2.8 belongs to task 2.3) |
| D | append `Today is ${new Date()...}` to system text | extract-task.ts | KILLED (1.7 clock test) |
| E | `prompt: config.text.trim()` | extract-task.ts | KILLED (1.5) |
| H | `config.maxRetries ?? 0` | extract-task.ts | SURVIVED (1.8 belongs to task 2.4) |
| I | add `temperature: 0` to `generateText` | extract-task.ts | KILLED (1.2 widened-keys test) |
| J | drop the `priority` meaning line from system text | extract-task.ts | KILLED (1.6) |
| T | `readonly [key: string]: unknown` on `ExtractConfig` | extract-task.ts | KILLED by `tsc` (TS2578 at contract lines 58–66) |
| M | scan skips lines starting with `//`, `*`, `/*` | forbidden-apis.test.ts | **SURVIVED** |
| N | scan strips `//...` before matching | forbidden-apis.test.ts | **SURVIVED** |

I also confirmed from the source (`node_modules/vitest/dist/chunks/index.D5jWOaqm.js:6680-6697`) that
`vi.setSystemTime` without `useFakeTimers` installs a fake clock for `Date` and `Temporal`, and that
`vi.useRealTimers()` uninstalls it. The 1.7 test is therefore real, and the afterEach restores the clock correctly.

## Critique

### [MEDIUM] The forbidden-API control never exercises a name inside a comment, so "comments included" is unproven
**Location**: tests/fixtures/forbidden-apis/uses-forbidden-api.txt:5-6; tests/unit/forbidden-apis.test.ts:738-741, 752
**Issue**: The spec requires that a forbidden name inside a code comment also fails the scan. The test title claims this ("comments included"), but the fixture holds only code-form uses, so a plausible regression that skips comment lines (to "reduce false positives") keeps every test green.
**Evidence**: spec 前提 "コード中のコメントに名前を書いても走査は失敗する". ADR-8: "5.1 はコメントも含めて名前の出現を拒否する". Test name: `"finds none in src, scripts and tests, comments included"`. Reviewer mutations M (`if (/^\s*(\/\/|\*|\/\*)/.test(text)) return;`) and N (`text.replace(/\/\/.*$/, "")`): both SURVIVED, 4/4 green.
**Confidence**: high
**Fix**: Add fixture lines with the names in a `//` line comment, a trailing `// ...` comment after code, and a JSDoc/`/* */` block line. Extend `FIXTURE_FINDINGS` with their fixed path, line, and name, and update the line numbers in the 5.2 message test.

### [LOW] Survivor list in do.md / tasks.md is incomplete for task 2.1
**Location**: specs/004-structured-output/pdca/do.md (Task 2.1 "Survivor"); specs/004-structured-output/tasks.md:276
**Issue**: The record names `z.object` as the only survivor. Removing `.regex(/\S/)` (2.7), replacing `z.iso.date()` with `z.string()` (2.8), and `maxRetries ?? 0` (1.8) also survive the wave-1 suite. They are expected to be closed by tasks 2.3 and 2.4, but they are not recorded or classified.
**Evidence**: Reviewer mutations B, C, and H: SURVIVED. do.md: "Survivor: `z.object` instead of `z.strictObject` (2.6) — classified (a) closed later". Spec 7.9 requires every surviving mutant to be classified.
**Confidence**: medium
**Fix**: Add B, C, and H to the survivor list as class (a) (closed by 2.3 and 2.4), and put them on the task 8.1 mutation list so that their closure is shown.

### [LOW] PROVE evidence for task 2.1 lists mutations without the observed failure messages
**Location**: specs/004-structured-output/pdca/do.md (Task 2.1 "PROVE (19 mutations ...)")
**Issue**: Phase 3.5 step 4 requires "the stub applied and the failure message observed". The 2.1 record names the 19 mutations but gives a failure message only for the type-level ones (TS codes). Task 1 does record messages. The RED for 2.1 is a module-not-found collection failure ("0 tests collected"), so these PROVE messages are the only per-assertion evidence.
**Evidence**: do.md: "RED: both new test files failed to load, `Cannot find package '@/lib/ai/extract-task'` ... 0 tests collected."
**Confidence**: medium
**Fix**: For each runtime mutation, record the failing test name and its assertion line, or defer this explicitly to research.md R-3 (task 8.1) and say so in do.md.

### [LOW] System text hard-codes the field names and priorities as a third copy with no consistency check
**Location**: src/lib/ai/extract-task.ts:130-139
**Issue**: `"low", "medium" or "high"` and the three field names are written into the system text by hand. If the 8.4 exercise changes `TASK_PRIORITIES` or adds a field, the instruction to the model silently goes stale. `TASK_FIELDS` has a contract test against the schema; this copy has none.
**Evidence**: `'- "priority": one of "low", "medium" or "high".',` while `TASK_PRIORITIES` is declared at line 97. plan C3 adds a check for exactly this kind of duplicate (`TASK_FIELDS`).
**Confidence**: medium
**Fix**: Build the priority list from `TASK_PRIORITIES` (for example `TASK_PRIORITIES.map((p) => `"${p}"`).join(", ")`), or add a test that every entry of `TASK_FIELDS` and `TASK_PRIORITIES` appears in the recorded system text. The doc's 8.4 exercise could also mention it.

### [LOW] Orchestrator edit left a duplicated HTML comment in tasks.md
**Location**: specs/004-structured-output/tasks.md:278
**Issue**: The Implementation Notes edit for task 2 produced two copies of the placeholder comment on one line. The duplicate is not in `375ea8a`.
**Evidence**: `<!-- Empty at generation. ... --><!-- Empty at generation. ... -->` (grep line 278. `git show 375ea8a:... | grep -c` gives 0).
**Confidence**: high
**Fix**: Delete one copy.

### [LOW] The scan reads gitignored files (prior: below threshold, left for the user)
**Location**: tests/unit/forbidden-apis.test.ts:684-696
**Issue**: `readdirSync(recursive)` reads ignored local files under `src/`, `scripts/`, and `tests/`, so the verdict can depend on the machine and not only on the commit. `check:model-ids` uses git's file list instead.
**Evidence**: tasks-remediate "Below threshold": "The scan reads gitignored files (`readdirSync`), unlike `check:model-ids` (git ls-files)." No ignored files exist there today (`git status --ignored -- src scripts tests` is empty).
**Confidence**: medium
**Fix**: Unchanged from the prior review: use `git ls-files --cached --others --exclude-standard`, or record why `readdirSync` is kept.

### [LOW] "fresh plain result" is not distinguishable from returning the SDK's `output` object
**Location**: tests/unit/extract-task.test.ts:525-534
**Issue**: The test title and plan C4 ("結果の詰め替え") imply that `task` is rebuilt, but `task: result.output` passes. Under `z.strictObject` this mutant is equivalent, because the parsed output is a plain object with exactly the three keys, so 2.3 is not actually violated.
**Evidence**: Reviewer mutation A: SURVIVED.
**Confidence**: low
**Fix**: Either record A as an equivalent mutant (class b) in R-3, or drop "fresh" from the test title.

### [LOW] Runtime halves of the 1.3/1.1 type tests are always-true assertions
**Location**: tests/unit/extract-task-contract.test.ts:250, 264, 281
**Issue**: `expect(rejects).toHaveLength(5)` and `expect(typeof rejects).toBe("function")` cannot fail. The real check is `tsc` on the `@ts-expect-error` lines. Vitest alone therefore reports these tests green even when the contract is broken; the safeguard is that `verify` runs `typecheck` first.
**Evidence**: Reviewer mutation T: vitest would stay green, while `tsc` reports `TS2578: Unused '@ts-expect-error' directive` at lines 58, 60, 62, 64, 66. The file header documents the design, which follows the stage 2 pattern.
**Confidence**: low (documented, intentional, and proven by typecheck)
**Fix**: None required. Optionally use `expectTypeOf(extractTask).parameter(1)` so that vitest's own typecheck mode also carries the check.

### [LOW] Root-level code files are outside the forbidden-API scan
**Location**: tests/unit/forbidden-apis.test.ts:668
**Issue**: `next.config.ts`, `vitest.config.ts`, and `playwright.config.ts` are typechecked code (`tsconfig` `*.config.ts`) but are not scanned. This matches spec 5.1's `src/`/`scripts/`/`tests/` scope, so it is not a deviation.
**Evidence**: `const SCANNED_DIRECTORIES = ["src", "scripts", "tests"] as const;`. tsconfig `"include": [..., "*.config.ts", ...]`.
**Confidence**: low
**Fix**: Who must change: undecided (spec). Either accept the scope as is, or extend 5.1 to root `*.config.*` files.

## Checked and found sound (no finding)

- 1.1: the import set is exactly `./basics.ts, ai, server-only, zod` (regex extraction covers `import`/`export from`/bare/dynamic/`require`). `ModelObject = Exclude<LanguageModel, string>` rejects a string model at compile time.
- 1.2/1.3: excess keys (`temperature`, `instructions`, `system`, `topP`, `abortSignal`) each get their own `@ts-expect-error` line. The line without a directive (269) proves the base call compiles. The widened runtime test proves the extra keys do not reach the request.
- 1.4: one `doGenerate` call, zero `doStream` calls, `tools` undefined, `responseFormat.type === "json"`, three `properties`, three `required`, `additionalProperties: false`, and the priority `enum` in order. Not checking `toolChoice` is justified by research I-2b.
- 1.5/1.6: the roles are exactly `["system","user"]`, the user content equals the whitespace-padded text, and the system text contains the reference date and all three field names but not the text marker.
- 1.7: a real fake clock for `Date`/`Temporal` (verified in vitest source). Mutation D is killed. The reference-date swap test shows that only the date differs.
- 1.9: the source check for the module's own `import "server-only"`, plus child-process checks under the default (fails, names server-only) and react-server (loads) conditions.
- 2.1/2.2/2.3: values come back unchanged (leading and trailing spaces, the leap day, null). Counts are `undefined` and not 0, including the case where only one is reported. The key sets are exact and the prototypes are `Object.prototype`.
- 2.9: `expectTypeOf` equality plus a source check of the `export type Task` declaration, and `TASK_FIELDS` equals `Object.keys(TASK_SCHEMA.shape)`.
- 5.1–5.4: the fixture control expects exact path, line, and name. The reach test pins one known file per directory and allows only `SELF_PATH` and `tests/fixtures/` to be skipped. The message format test is present. The test runs under `mise run test` (`vitest.config.ts` includes `tests/unit/**/*.test.ts`, and `verify` lists `forbidden-apis.test.ts`). The forbidden names appear nowhere else under `src`, `scripts`, or `tests` (the scan is green).
- 5.5: the contract regex requires `output: Output.object({ schema: TASK_SCHEMA })` inside the `generateText({...})` call.
- Zero-tolerance list: no TODO/FIXME, no catch-all (2.1 has no try, as intended), no O(n²) work, no `any`, no type assertions, no unrequested behavior, and no new dependency. The inline `type` import modifiers follow the existing convention (`ollama.ts:7`).
- Timeouts: mock-using describes have `{ timeout: 1000 }` and child-process describes `{ timeout: 120_000 }`. The file-read-only describes in the contract test have no timeout, which the 規約 rule (mock-only describes) does not require.

## Verdict

APPROVE_WITH_NOTES

The MEDIUM finding (comment-form control) is a gap in test fidelity, not broken behavior. The scan does catch names in comments today, because it is a plain text match, but no test pins that, so a regression would pass unnoticed. It should be closed before ship, preferably in task 8.1 or a small follow-up within task 1's boundary. All other findings are LOW record or hygiene items.

## Hallucination Signal

forced: false

## Adjudication (orchestrating session, 2026-11-29)

| Finding | Decision | Evidence |
|---------|----------|----------|
| MEDIUM: fixture has no forbidden name inside a comment | stands | `tests/fixtures/forbidden-apis/uses-forbidden-api.txt:5-6` are code lines only; spec 前提「コード中のコメントに名前を書いても走査は失敗する」 and the test title "comments included" have no fixture case. The fix edits test code → `/sdd-ship` judgment class → wave 1 NO-GO |
| LOW: survivor list for 2.1 incomplete (`.regex(/\S/)`, `z.iso.date()`, `maxRetries ?? 0`) | stands (LOW) | To be recorded with the fix; closed by tasks 2.3 / 2.4 and listed in task 8.1 |
| LOW: PROVE record lacks failure messages | stands (LOW) | The worker's report carries them; copy into do.md with the fix |
| LOW: system text repeats field names and priorities by hand | stands (LOW) | Below threshold; candidate for the 8.4 exercise note |
| Other LOWs (duplicated HTML comment, gitignored files, equivalent mutant, `@ts-expect-error` runtime halves, root config files) | noted | Below threshold |

Caller verdict: REQUEST_CHANGES for task 1 (one MEDIUM stands); task 2.1 APPROVE_WITH_NOTES.
