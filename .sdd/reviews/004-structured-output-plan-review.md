HEAD: 747856cde2098e66fa5d122a63c41f64e2ed920f

codex unavailable: ICA_OPENAI_API_KEY missing; fallback reviewer (Claude, fresh context)

# 004-structured-output — Plan review (round 1)

Scope: `specs/004-structured-output/plan.md`, checked against `spec.md` (including Clarifications
"Session 2026-11-29（plan）"), `research.md`, `gap-analysis.md`, the constitution, the steering files, `AGENTS.md`, the
existing code the plan extends, and the bundled AI SDK and Zod at `ai` 7.0.183 / `zod` 4.6.7 /
`@ai-sdk/openai-compatible` 3.0.96.

Risk trigger: plan review before tasks (`/sdd-validate-plan` Step 3.5), cross-family reviewer unavailable. Addressed:
every API claim the plan relies on was re-run with read-only Node probes (scratchpad, `MockLanguageModelV4`, no
network). The probes also found one SDK error path the plan does not cover (H1).

## Claim verification (task item 2)

| Claim | Result | Evidence |
|-------|--------|----------|
| (a) `NoObjectGeneratedError.cause` is `JSONParseError` for unreadable output and `TypeValidationError` for schema mismatch | Confirmed, but only for the cases where the SDK reaches parsing. See H1 for the case where it does not | probe: `empty ... cause AI_JSONParseError`, `missingDue ... cause AI_TypeValidationError` |
| (b) The SDK does not retry schema violations | Confirmed | `extra+bad ... calls 1` with `maxRetries: 2`; `busy-then-mismatch ... NoObj true Retry false ... calls 2` |
| (c) `TypeValidationError.cause` is a `z.ZodError` with `issues[].path` | Confirmed; `instanceof z.ZodError` is true (one zod copy: `ai@7.0.183_zod@4.6.7`) | `ZodErr true ZodError issues [{"code":"invalid_format","path":["title"]},...,{"code":"unrecognized_keys","path":[],"keys":["SECRETKEY"]}]` |
| (d) `z.iso.date()` rejects non-existent dates | Confirmed (`2026-02-30`, `2026-13-01`, `2027-02-29`, `2100-02-29`, `2026-04-31`, `2026-00-10`, `2026-12-00`, ` 2026-12-04`, `2026-12-04\n` are rejected; `2028-02-29`, `2000-02-29` are accepted). `.validate()` exists and works as a guard | probe output; note L8 on `0000-01-01` |
| (e) `supportsStructuredOutputs: true` makes `createOpenAICompatible` send `json_schema` | Confirmed from source; the model exposes `readonly supportsStructuredOutputs: boolean`, so the C2 contract test can check it without a fetch | `node_modules/@ai-sdk/openai-compatible/dist/index.js:449,519-526`, `dist/index.d.ts:123` |
| research I-1: `toolChoice: undefined` | **Not confirmed**: the recorded call has `toolChoice: { type: 'auto' }` | probe3: `tools undefined toolChoice { type: 'auto' }` (L2) |
| research I-9: `ai` exports both forbidden names | Confirmed; no other export contains them (`NoObjectGeneratedError`, `generateObject`, `streamObject` are the only `/object/i` names) | probe |
| No forbidden name exists today under `src/`, `scripts/`, `tests/` | Confirmed (grep exit 1) | `grep -rnE "\b(generateObject|streamObject)\b" src scripts tests` |

## Critique

### [HIGH] Empty output with a non-`stop` finish reason is not `unparsable`: the SDK throws `NoOutputGeneratedError`, which the plan sends to `toCallFailedError`
**Location**: plan.md "Architecture Overview" (the `extractTask` flowchart: `n -->|no| cf["toCallFailedError(...)"]`), "Error Handling & Edge Cases"; research.md ADR-3; spec 3.1, 3.5
**Issue**: If the model returns empty text with `finishReason` `length` or `content-filter` (or only a tool call), `generateText` resolves and reading `result.output` throws `AI_NoOutputGeneratedError`. That error is not a `NoObjectGeneratedError`, so the plan's classifier turns it into `CallFailedError("not-retryable", 1)`. That contradicts 3.1 ("空のテキスト ... THEN ... 理由 `unparsable`"). After earlier 503 retries, `attempts` is also wrong. If `result.output` is read outside the `try`, the raw SDK error escapes, and 3.5 breaks too.
**Evidence**: probe2 output:
```
cf-empty THROWS on .output AI_NoOutputGeneratedError NoOutput true NoObj false msg "No output generated." keys [ 'name', 'cause' ]
length-empty THROWS on .output AI_NoOutputGeneratedError NoOutput true NoObj false ...
toolcalls THROWS on .output AI_NoOutputGeneratedError ...
stop-empty-content THROWS from generateText AI_NoObjectGeneratedError true AI_JSONParseError
```
ADR-3: "(1) `NoObjectGeneratedError.isInstance` → ... (2) それ以外 → `toCallFailedError(error, maxRetries)`". A small local model hitting `maxOutputTokens`/`num_ctx` with an empty reply is a realistic way to get `length` + empty text.
**Confidence**: high
**Proof**: `MockLanguageModelV4({ doGenerate: { content: [{ type: "text", text: "" }], finishReason: { unified: "length", raw: "length" }, ... } })`, then call `extractTask` and expect `ExtractFailedError` with reason `unparsable`. Under the plan as written this rejects with `CallFailedError`.
**Fix**: Add `NoOutputGeneratedError.isInstance(error)` → `unparsable` to ADR-3 and the flowchart. State that `result.output` is read inside the same `try`. Add Error Handling rows and tests for `length`/`content-filter` with empty text, plus a tool-call-only reply. Record the SDK behaviour as research I-2b.

### [MEDIUM] 3.3 still says "exactly once regardless of maxRetries", but the planned test asserts 2 requests
**Location**: spec.md 3.3, 7.4; plan.md "spec への追記"; research.md ADR-6
**Issue**: ADR-6's reading ("requests = failed attempts + 1; nothing is added after the violating reply") is sound and the least change that keeps 3.7. But it lives only in Clarifications. The acceptance criterion text is unchanged, so the busy-then-mismatch test (2 calls) contradicts the requirement it traces to.
**Evidence**: spec 3.3: "モデルへの生成要求をちょうど 1 回だけ行い、`maxRetries` の値によらず"; plan: "503 ... のあとに違反 → 要求 2 回、`ExtractFailedError`（ADR-6）". `spec.json` shows `design.approved: true` with `updated_at 05:35:03Z`, before this validation round, so the flag alone does not show that a human confirmed this specific reinterpretation (AGENTS.md: "no bulk auto-approval").
**Confidence**: high
**Proof**: Traceability will map the 2-call test to 3.3, whose text says 1. A later reviewer reading 3.3 alone will flag the test as a deviation.
**Fix**: Amend the wording of 3.3 (and the 3.3 reference in 7.4) to the ADR-6 formula. Get explicit user confirmation of ADR-6 and ADR-4 in this validation step rather than relying on the approval flag.

### [MEDIUM] The forbidden-API scan can pass vacuously: nothing asserts that the main scan reached any file
**Location**: plan.md C5; research.md ADR-8; spec 5.1, 5.3
**Issue**: `findForbiddenApis(root, directories, excludedPaths, excludedPrefixes)` is called with one set of arguments for the real scan and another for the fixture control. A wrong exclusion (for example `"tests/"` instead of `"tests/fixtures/"`) or a wrong root/directory list would make the real scan return `[]` and pass. The control would still pass, because it points the function at the fixture directory with different arguments. The stage 3 scan guards against this ("the scan must reach the Ollama file"); the plan does not carry that guard over.
**Evidence**: `tests/unit/chat-contract.test.ts:146-148`: `expect(files, "the scan must reach the Ollama file").toContain(OLLAMA_PATH)`. C5 lists only the fixture control ("fixture を使った対照").
**Confidence**: medium
**Proof**: Mutation: change the excluded prefix to `"tests/"` and add a forbidden name to `src/lib/ai/extract-task.ts`. Under the plan's tests as described, does the suite still pass? (Expected: yes.)
**Fix**: In C5, require the real scan to report its file list and to assert that the list contains `src/lib/ai/extract-task.ts`, `scripts/extract-task.ts`, and `tests/unit/extract-task.test.ts`. Also require it to exclude only `SELF_PATH` and paths under `tests/fixtures/`. Add the exclusion mutation to the 7.9 mutation list.

### [MEDIUM] 1.7 ("does not read the current date") has a vacuous planned verification
**Location**: plan.md Requirements Traceability row 1.7
**Issue**: "時計を固定しなくても結果が同じ" (the result is the same without fixing the clock) proves nothing. The mock's reply does not depend on the date, so an implementation that adds `new Date()` to the system text still passes. "異なる基準日で system 文が変わる" (the system text changes with the reference date) proves that `referenceDate` is used, not that the clock is unused.
**Evidence**: plan.md: "1.7 | C4 | `extract-task.test.ts`（異なる基準日で system 文が変わる、時計を固定しなくても結果が同じ）"
**Confidence**: high
**Proof**: Mutation: append ``Today is ${new Date().toISOString().slice(0,10)}`` to the system text. Both planned checks still pass.
**Fix**: Use `vi.useFakeTimers(); vi.setSystemTime(<a distinctive date, e.g. 1999-12-31>)` and assert that the recorded system message contains the `referenceDate` and does not contain `1999-12-31`. Optionally add a syntax-tree scan of `extract-task.ts` for `Date`, `Temporal`, and `performance`.

### [MEDIUM] `README.md` is missing from the File Structure Plan
**Location**: plan.md "File Structure Plan", C9
**Issue**: Stages 2 and 3 both updated `README.md`: the stage guide link (lines 7-10) and the command table (`mise run hello` at line 67, `mise run dev` at line 68). Stage 4 adds a guide and the `mise run extract` task, but the plan lists only `AGENTS.md` and steering.
**Evidence**: `git log -- README.md`: `96ab935 docs: link the stage 3 guide from the README ...`, `23a2d0a docs: sync AGENTS.md and README with stage 3`, `bcfe49d docs(governance): sync AGENTS.md, README and steering with stage 2`.
**Confidence**: high
**Proof**: `grep -n "4-structured-output\|mise run extract" README.md` returns nothing once the stage is done.
**Fix**: Add `README.md | Modify | link docs/stages/4-structured-output.md and add the mise run extract row` to the File Structure Plan and to C9.

### [MEDIUM] `TASK_FIELDS` duplicates the schema's keys, so the 8.4 exercise misreports violations
**Location**: plan.md C3 (`TASK_FIELDS（["title", "priority", "dueDate"] as const）`), "`violations` の変換"; spec 2.9, 8.4
**Issue**: The field list is written a second time next to `TASK_SCHEMA`. A learner doing the planned exercise "add `tags` to `TASK_SCHEMA`" without also editing `TASK_FIELDS` gets `violations: ["shape"]` for a bad `tags` instead of a field name. That is exactly the drift 2.9 tries to prevent for the type.
**Evidence**: C8: "課題 1 は `TASK_SCHEMA` に項目を足す（例: `tags`）"; violation mapping: "`path[0]` が `TASK_FIELDS` の 1 つ → その項目名、それ以外 → `shape`".
**Confidence**: medium
**Proof**: Add `tags: z.array(z.string())` to the schema only, and give the mock `"tags": 1`. The result is `violations` `["shape"]`.
**Fix**: Derive the field list from the schema (`TASK_SCHEMA.keyof().options` or `Object.keys(TASK_SCHEMA.shape)` with a type guard), or add a contract test that `TASK_FIELDS` equals the schema's keys.

### [LOW] An extra key named `__proto__` is classified `unparsable`, not `schema-mismatch`
**Location**: plan.md ADR-3 / Error Handling; spec 3.2, 2.6
**Issue**: The SDK's secure JSON parse rejects `__proto__`, so valid JSON with that extra key yields `JSONParseError`. Per 3.2 it should be "JSON として読めるが ... 合わない" (readable as JSON but not matching the schema).
**Evidence**: probe: `__proto__ AI_NoObjectGeneratedError ... cause AI_JSONParseError`.
**Confidence**: high (behaviour), low (importance)
**Proof**: The mock reply `{"title":"a","priority":"low","dueDate":null,"__proto__":{"x":1}}` gives reason `unparsable`.
**Fix**: Accept it and record it in research.md as a known SDK-defined boundary (and optionally in the guide). No code change is needed.

### [LOW] research.md I-1 is wrong about `toolChoice`
**Location**: research.md I-1 ("`tools`: `undefined`、`toolChoice`: `undefined`")
**Issue**: The recorded call has `toolChoice: { type: "auto" }`. A 1.4 test that asserts `toolChoice` is undefined would fail, or tempt someone to loosen the assertion.
**Evidence**: probe3: `tools undefined toolChoice { type: 'auto' } streams 0`.
**Confidence**: high
**Fix**: Correct I-1, and base 1.4's "no tools" check on `tools === undefined` only, plus `doStreamCalls.length === 0` for "not streaming".

### [LOW] The `shape` violation is outside spec 3.4's vocabulary
**Location**: plan.md Data Model `ExtractViolation`
**Issue**: 3.4 names the field names and an "extra field" mark. `shape` is a new closed-vocabulary value that no requirement asks for. It is reasonable, and gap-analysis C3 left it to the plan, but it is not recorded in Clarifications.
**Evidence**: gap-analysis C3: "根（`path: []`）の型違反（配列など）は別の印が要るかを plan で決める" (whether a type error at the root, such as an array, needs a separate mark is left to the plan).
**Confidence**: medium
**Fix**: Add a one-line Clarification (plan session) for `shape`.

### [LOW] The scan reads gitignored files, unlike `check:model-ids`
**Location**: plan.md C5 ("すべてのファイル（拡張子を問わない）" (every file, whatever its extension), via the stage 3 `readdirSync` pattern)
**Issue**: `readdirSync(recursive)` also reads ignored local files under `src/`, `scripts/`, `tests/` (`.gitignore` ignores `.cache`, `dist`, `out`, `logs`, `*.log`, `.DS_Store`-like files). The verdict could then depend on the machine, not the commit. `check:model-ids` deliberately lists files through git (its ADR-6).
**Evidence**: `scripts/check-model-ids.mjs:8-9`: "Candidates are the files git lists (tracked, plus untracked that are not ignored), so a local .env.local that git ignores is never read (ADR-6)".
**Confidence**: medium
**Fix**: Build the file list with `git ls-files --cached --others --exclude-standard -- src scripts tests`, or record why the stage 3 pattern is kept.

### [LOW] The 8.5 verification is weaker than the requirement
**Location**: plan.md Traceability row 8.1, 8.5 → `docs-structure.test.ts`
**Issue**: `docs-structure.test.ts` checks only that at least one `tests/` path is named and that the named paths exist. It does not check that each pass condition (schema violation, forbidden-API scan) has its own path.
**Evidence**: `tests/unit/docs-structure.test.ts:107-115`.
**Confidence**: high
**Fix**: Mark the per-condition mapping as a review item in Traceability, or add a stage-4-specific assertion that both `tests/unit/extract-task.test.ts` and `tests/unit/forbidden-apis.test.ts` appear under the "テストで合格を確かめる" section.

### [LOW] ADR-7: whether Ollama accepts the date pattern is still open, and the fallback weakens 8.2
**Location**: research.md ADR-7, Risks
**Issue**: The JSON schema sent to Ollama carries `format: "date"` and a long leap-year `pattern` (probe output). Whether Ollama's grammar conversion accepts it is unverified. The fallback (revert ADR-7) would make the guide's "the schema is also the instruction to the model" untrue for the real model. After the change, the manual stage 3 check (spec 003, 7.4: chat works) is not re-run.
**Evidence**: `z.toJSONSchema` output: `"pattern":"^(?:(?:\\d\\d[2468][048]|...)-02-29|\\d{4}-(?:...))$"`.
**Confidence**: low
**Fix**: In the impl tasks, make the manual check record (1) whether `mise run extract` succeeds with `json_schema` and (2) one chat round trip under `mise run dev`. If Ollama rejects it, decide in the plan what 8.2 says.

### [LOW] Interface sketch: `readonly name` without an initializer, and `includes` narrowing
**Location**: plan.md "Interfaces / Contracts" (`readonly name: "ExtractFailedError";`); "`violations` の変換"
**Issue**: With `target: es2026`, class fields use define semantics, so a field declared without an initializer sets the own property `name` to `undefined`. Separately, `TASK_FIELDS.includes(issue.path[0])` does not type-check under `strict` (the argument is a `PropertyKey`), which invites an `as TaskField` assertion that the constitution forbids.
**Evidence**: `tsconfig.json`: `"target": "es2026"`; constitution principle 7: "根拠のない型アサーションを導入してはならない" (no type assertion without a stated reason).
**Confidence**: medium
**Fix**: Write `override readonly name = "ExtractFailedError";` (as in `basics.ts:47`), and specify a type-guard function such as `isTaskField(key: PropertyKey): key is TaskField`.

### [LOW] `z.iso.date()` accepts the year `0000`
**Location**: plan.md C3 `dueDate`; spec glossary "実在する日付" (a date that exists)
**Issue**: `0000-01-01` is accepted. Year 0 exists in proleptic ISO 8601, but the glossary's "グレゴリオ暦に存在する年月日" (a date that exists in the Gregorian calendar) is ambiguous about it.
**Evidence**: probe: `"0000-01-01" true true`.
**Confidence**: low
**Fix**: Accept it and note the boundary in research I-5.

### [LOW] Two prose statements become stale once the new script exists
**Location**: `AGENTS.md:131` ("`scripts/hello.ts` and the chat route ... are the only code that calls a real model"); `.sdd/steering/structure.md:79`
**Issue**: C9 lists the sections to update but not these two sentences, which become false when `scripts/extract-task.ts` is added.
**Confidence**: high
**Fix**: Name both lines in the C9 file list.

## Interpretation decisions (task item 3)

- **ADR-6 (3.3 reading)**: Sound, and the only reading consistent with 3.7 and 1.8 (probe confirmed 2 calls on busy-then-mismatch). It weakens nothing that matters: the intent "no re-request after a violating reply" is kept, and tests pin both cases. It needs explicit user sign-off and an edit to the wording of 3.3 (MEDIUM above).
- **ADR-4 (no `cause`)**: Sound. `NoObjectGeneratedError.text`, `TypeValidationError.value`, and the `TypeValidationError.message` (which embeds the value) all carry content that 3.6 forbids. The spec's assumption explicitly delegated this choice to the plan. The cost (less debuggability) is stated. No further sign-off is needed beyond the recorded Clarification.
- **ADR-7 (stage 3 `ollama.ts` change)**: Sound. No spec 003 requirement pins the options of `createOpenAICompatible`. The chat-contract mark `createOpenAICompatible(` stays only in `ollama.ts`, and `streamText` without `output` sends no `response_format` (source line 519). The remaining risk is runtime acceptance by Ollama (LOW above).
- **ADR-8 (`.txt` fixture)**: Sound. Biome includes only `ts|tsx|js|mjs|cjs|mts|cts|json|jsonc`, `tsconfig` includes only `*.ts`, and `check:model-ids` excludes `tests/fixtures/`. The fixture is excluded from the real scan by prefix, so the control must call the function with different exclusions. That is fine, but it is the reason the reach assertion (MEDIUM above) is needed.

## Leak paths (task item 4)

- The `ExtractFailedError` message and `violations` are built from the closed vocabulary only. Issue `keys`, `message`, and `input` are not read. Extra key names cannot reach `violations`, because `unrecognized_keys` maps to `extra-field` and path segments outside `TASK_FIELDS` map to `shape`. No remaining path found.
- `CallFailedError.cause` (APICallError with `requestBodyValues`, which holds the system text and the free text) is kept, as in stage 2. Only the message is constrained by 3.7. The script prints `cause.name` and `statusCode` only (the hello pattern). OK.
- H1 is the only new leak-adjacent path: if `result.output` is read outside the `try`, an uncaught SDK error escapes to Node's default handler. `NoOutputGeneratedError` carries no text, so nothing leaks today, but the error type is wrong.
- The script prints the extracted `title`/`priority`/`dueDate` on success. 6.1 requires this, and 6.7 does not forbid it.

## Gate integrity (task item 5)

- No existing file under `src/`, `scripts/`, `tests/` contains the forbidden names (grep exit 1), so adding the scan breaks nothing.
- `\b(generateObject|streamObject)\b` covers aliased imports and namespace access (`ai.generateObject`). `ai` has no `experimental_`-prefixed variant, which `\b` would miss.
- Vacuity risk: MEDIUM finding above. Ignored files: LOW finding above.
- 1-second `timeout` (ADR-10): no conflict. Stage 2 uses the same convention (`llm-call-basics.test.ts:24`), the retry mocks use `retry-after-ms: "0"`, and child-process describes keep 120 s.
- The `extract` task name collides with nothing in the `verify`/`security` leaf commands, so the hello-style "not reached" check (`hello-task.test.ts:555-561`) can be copied. `verify-offline-contract.test.ts:118-130` requires a description for every task, and the plan gives one.

## Constitution / AGENTS.md (task item 6)

- Erasable syntax: `extract-task.ts` imports `zod` as a value (allowed) and `./basics.ts` with an extension. Types must use `import type` (`CallUsage`, `ModelObject`). Nothing in the sketch is non-erasable. `override` is erasable, and `basics.ts` already uses it under `mise run hello`.
- `server-only`: planned (1.9), with a child-process check. No `any`. Assertions: see the LOW finding on narrowing. No new dependency: confirmed (all imports are already installed). Biome is the only linter. Tests are under `tests/unit/`. No conflict found.

## File Structure Plan completeness (task item 7)

- Missing: `README.md` (MEDIUM). Should be itemised: `AGENTS.md:131`, `structure.md:79` (LOW).
- `basics.ts` gains an `export`. `llm-call-basics-contract.test.ts:78-90` checks only import specifiers, and its regex (`(?:import|export)\s[^;]*?from\s+["']`) does not match `export function toCallFailedError(...)`. No existing test pins the exports of `basics.ts`. No change is needed.
- `ollama.ts` edit: `chat-contract.test.ts` checks the two marks, the environment reads, `server-only`, and the `OLLAMA_MODEL_ID` initializer. None of these breaks when an option is added, as long as the call still contains the text `createOpenAICompatible(`.
- `repo-policy.test.ts` dependency pin: unaffected (no new dependency).

## Verdict

REQUEST_CHANGES

**GO / NO-GO: GO, on condition.** There is no CRITICAL finding: every requirement maps to a component, the API approach works against the installed SDK, and no MUST is violated. Before `/sdd-tasks`, fold H1 (classify `NoOutputGeneratedError` as `unparsable`, read `.output` inside the `try`) and the two vacuity fixes (scan reach assertion, fake-clock check for 1.7) into plan.md. Amend the wording of 3.3 and get explicit user confirmation of ADR-6. The remaining items can be handled as task notes.

## Hallucination Signal

forced: false
