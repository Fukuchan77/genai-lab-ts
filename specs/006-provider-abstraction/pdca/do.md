# 006-provider-abstraction — Do log

## Wave 1 (fleet, 2026-12-05)

### Task 1 — クラウドのプロバイダのパッケージ 3 つ
- Commit: 0665e05 `build(deps): add the three cloud provider packages for stage 6` (merged via 8b06e8b)
- Versions: `@ai-sdk/openai` 4.0.128 (published 2026-12-02), `@ai-sdk/anthropic` 4.0.113 and `@ai-sdk/google` 4.0.130 (2026-12-01); all three depend on `@ai-sdk/provider-utils` 5.0.87, the version `ai` 7.0.188 uses
- RED: `tests/unit/model-contract.test.ts` 2 failed: "provider packages missing from dependencies: expected [ '@ai-sdk/openai', …(2) ] to deeply equal []" and the exact-version check on the same three
- GREEN: `pnpm add --save-exact`; `model-contract.test.ts` 2 passed (slowest 1 ms, `{ timeout: 1000 }`); `pnpm install --frozen-lockfile` exit 0 ("Lockfile is up to date, resolution step is skipped") in the worker and again on the integration tree, with `package.json` and `pnpm-lock.yaml` unchanged
- PROVE: `@ai-sdk/google` line removed → both declaration checks red; `^4.0.113` on `@ai-sdk/anthropic` → exact check and `repo-policy.test.ts` (1.2) red; `pnpm-lock.yaml` from HEAD → `pnpm install --frozen-lockfile` exit 1 ("3 dependencies were added")
- Gate (worker): check, typecheck, model-ids, secrets green; `mise run security` green (osv: no issues, audit: no known vulnerabilities); `mise run test` 1 failed / 1134 passed — the stage 3 dependency-set test (10.2), outside the task boundary (see Integration)

### Task 5.1 — E2E の Web サーバーの環境
- Commit: 1455982 `test(e2e): start the E2E web server without the learner's provider variables` (merged via e0e7194)
- RED: "webServer.env must set these names to an empty string: expected [ 'AI_PROVIDER', 'AI_MODEL', …(3) ] to deeply equal []"
- GREEN: `playwright.config.ts` `webServer.env` holds the five names as `""`; 2 tests (0 ms, `{ timeout: 1000 }`)
- PROVE: `GOOGLE_GENERATIVE_AI_API_KEY` line removed → "expected [ 'GOOGLE_GENERATIVE_AI_API_KEY' ] to deeply equal []"; `NEXT_TELEMETRY_DISABLED` removed → telemetry test red. "Starts with defaults despite a bad learner environment" deferred to 8.3
- Gate (worker, E2E owner): `mise run verify` exit 0, 31 files / 1135 tests, E2E @smoke 2 passed

### Integration (wave 1)
- Conflict resolved in the integration tree: `repo-policy.test.ts` "declares exactly the stage 2 dependencies plus …" (10.2) failed after task 1 ("expected [ '@ai-sdk/anthropic', …(10) ] to deeply equal [ '@ai-sdk/openai-compatible', …(7) ]"). The expected set now adds the three packages of plan C9 (c1ee2b0); still an exact equality. PROVE: `@ai-sdk/google` removed from `package.json` → the test is red again, restored
- Post-merge `mise run verify`: exit 0, 32 files / 1137 tests, E2E @smoke 2 passed

## Wave 2 (`/sdd-impl`, 2026-12-05)

### Task 2.1 — 検証・設定エラー・4 つのプロバイダの生成
- Start SHA: 1a9050c. Files: `src/lib/ai/model.ts` (new), `src/lib/ai/ollama.ts` (`createOllamaModel(modelId = OLLAMA_MODEL_ID)`), `tests/unit/model.test.ts` (new), `tests/unit/model-contract.test.ts` (checks (1)-(3) appended)
- RED: against an export-only `model.ts`, 56 failed: `model.test.ts` with "not implemented" and assertion mismatches (e.g. "selectModel must throw a ModelConfigError", read-names `toEqual`); `model-contract.test.ts` "expected false to be true" (server-only statement), "default conditions: status: expected +0 not to be +0", "expected +0 to be 1" (one schema). No import failure
- GREEN: `pnpm exec vitest run tests/unit/model.test.ts tests/unit/model-contract.test.ts tests/unit/chat-contract.test.ts tests/unit/extract-task-contract.test.ts` → 4 files, 209 passed (before the review fix); after the fix `model.test.ts` 54 passed. Slowest: 20.7 ms (mock describe, key header), 272.5 ms (child-process describe, server-only)
- PROVE (24 mutations, one at a time, restored; script output in the session scratchpad): killed — default provider `openai` (defaults red), default model = last (anthropic default red), preprocess removed (`""` tests red), anthropic ignores `AI_MODEL` (last-ID test red), google via `createOpenAI` (provider red), fixed `apiKey` ("expected [ 'fixed-key' ] to deeply equal [ 'changeme' ]"), cloud reads 3 keys / read 5 names first (read-names red), `supportsStructuredOutputs` removed (JSON schema body red), `fetch` in `selectModel` (UnmockedNetworkError), trim+lowercase (2.1 and read-names red), union of allowlists (2.2 red), key check removed (2.3 red), model checked with invalid provider (2.4 red), first issue only (2.5 red), last line changed (text red), value in message / `cause` / non-enumerable property (leak red), `ModelConfigError extends CallFailedError` (2.7 red), `server-only` removed ((1) red), model ID literal ((2) red), second `z.object` ((3) red). Survived — `ollama.ts` ignores its argument: equivalent, `AllowedModelId<"ollama">` admits only `OLLAMA_MODEL_ID` (ADR-6)
- Review (trigger `test-modified: tests/unit/model-contract.test.ts`): Codex REQUEST_CHANGES with one LOW (the Ollama branch's argument was not proven). Reproduced, fixed with a `vi.mock("@/lib/ai/ollama", { spy: true })` test; the `createOllamaModel()` mutation in `model.ts` now fails. Fix re-review: APPROVE
- Gate: `mise run gate` exit 0 — check, typecheck, model-ids (85 files, 0 findings), secrets (no leaks), unit 33 files / 1198 tests passed, E2E @smoke 2 passed
- Learning: `vi.mock(path, { spy: true })` keeps the real module and records calls; it also catches the relative `./ollama.ts` import because Vitest matches the resolved file
- Commit: 9d5cd5e `feat(ai): choose the provider and model from validated settings in model.ts`
- Ship (wave 2): GO. Validation — task 2.1 `[x]`; boundary clean (risk triggers: only `test-modified: tests/unit/model-contract.test.ts`, the planned append); count delta 1137 → 1198 (+61 = `model.test.ts` 54 + `model-contract.test.ts` 7 new); coverage N/A (no coverage provider is declared in the project; the 24-mutation record stands in). Codex ship review (`.sdd/reviews/006-provider-abstraction-ship-wave2-codex.md`): two LOW findings on traceability wording (4.3 and 7.8 claimed too early), both fixed in the record. Final `mise run gate` exit 0: 33 files / 1198 tests, `model.test.ts` 54 and `model-contract.test.ts` 9 listed, E2E @smoke 2 passed

## Wave 3 (fleet, 2026-12-05)

Base 0405d10; five worktrees, `--max-parallel 3` (batch A 2.2, 2.3, 4.1; batch B 3.1, 4.2 as slots freed). Task 4.1 was the E2E owner; the others ran `check`, `typecheck`, `check:model-ids`, `check:secrets`, `test`.

### Task 2.2 — クラウドの送り先を公式の URL に固定
- Commit: 9709bf4 `feat(ai): pin cloud requests to the official base URLs and ignore *_BASE_URL` (merged via 8316a1b)
- RED: with `PROVIDER_BASE_URLS` declared but not passed, 2 failed: "the URL of the request (http://127.0.0.1:9/hostile/responses) must start with https://api.openai.com/v1/" and the same for `/hostile/messages` and Anthropic. (a) was green at RED (no `*_BASE_URL` in the test process; package default equals the constant), made non-vacuous by M1
- GREEN: `model.test.ts` 60 passed; slowest mock test 1 ms, child probe 374–468 ms (OpenAI), 182 ms (Anthropic)
- PROVE: google gets `PROVIDER_BASE_URLS.openai` → (a) red; openai without `baseURL` → (b) OpenAI red; anthropic without `baseURL` → (b) Anthropic red; extra M4 (google host changed in the constant) → official-origin test red. No survivors
- Gate (worker): five steps green, unit 33 files / 1204 tests

### Task 2.3 — 環境の読み取りとプロバイダの生成の走査
- Commit: 50f92e9 `test(ai): scan provider creation and environment reads outside model.ts` (merged via 823b73b)
- RED: fixture without the contrast forms and a stub `scanSource`: "expected [] to deeply equal [ { …(3) } × 11 ]" (A), "× 8" (B), "× 7" (C); expected arrays written from the fixture text
- GREEN: `model-contract.test.ts` 9 → 59 tests; slowest repository scan 89 ms (`{ timeout: 5000 }`, parses about 76 files like `agent-scans`), fixture checks 1.6 ms
- PROVE: 35 mutations, all red — `_Prove:_` items: `createOpenAI(` in `route.ts` → (4) red at `route.ts:11`; `process.env.HOME` in `scripts/hello.ts` → (5) red; `const { AI_MODEL } = process.env` in `model.test.ts` → (6) red; destructuring dropped → 7 red; object-literal keys counted → B fixture red; `instrumentation.ts` item deferred to 5.2 (10 synthetic controls on the `NEXT_RUNTIME` rule meanwhile). Four extra mutations first survived (parser always `ts`, `.tsx` as `.ts`, fixtures scanned, sort removed) and were closed with sharper tests
- Deviation (for ship review): scan (4) is syntactic (factory calls and specifiers in import / export-from / `import()` / `require` / import-equals), not textual, because `tests/unit/repo-policy.test.ts:143` (c1ee2b0) writes the three package names as dependency-list strings. A `vi.mock("@ai-sdk/openai")` call is not counted
- Gate (worker): five steps green, unit 33 files / 1248 tests

### Task 3.1 — 起動時の検査 `checkModelEnvAtStartup`
- Commit: 2a70018 `feat(ai): check the model settings once at startup in model-startup.ts` (merged via 0da6ad9)
- RED: exports-only skeleton, 20 of 22 failed by assertion ("err calls: expected \"vi.fn()\" to be called 1 times, but got 0 times", "the error must be thrown again: expected false to be true", "default conditions: status: expected +0 not to be +0"); the leak test first passed on empty output and was tightened with a call-count precondition
- GREEN: `model-startup.test.ts` 22 passed; slowest mock 3 ms, child process 308 ms
- PROVE: 11 mutations, all red — the five `_Prove:_` items (no `err`; `exit(0)`; swallow other errors; `err("ok")` on success; `import "server-only"` removed) plus exit-before-err, default `console.log`, default select bypassed, select twice, stack in the message, and a value leak in `model.ts` (temporary)
- Gate (worker): five steps green, unit 34 files / 1220 tests

### Task 4.1 — チャットのルートが `model.ts` からモデルを得る
- Commit: 406247f `feat(chat): take the chat route's model from selectModelFromEnv` (merged via 4c2c8c8)
- RED: 3 of 149 in `chat-contract.test.ts` failed: imports "[createOllamaModel …; handleChatRequest …] instead of [handleChatRequest …; selectModelFromEnv …]", "expected [ '@/lib/ai/ollama' ] to deeply equal []", and the one-statement body check
- GREEN: `chat-contract` 149 + `chat-request` 63 passed
- PROVE: variable before passing → body red; `createOllamaModel` import → import checks red; Ollama port / `createOpenAICompatible(` in the route → single-definition scan red; `process.env` argument → 7.3 red. Survivor: `chatRequestSchema` without `strict` (63/63 green) — double defense: `structureError` refuses unknown keys first (`chat-request.ts` comment "2 to 4. the structure (`structureError`); 5. the values, by the strict schema"); removing that check is red (M3b), both together give "expected 200 to be 400" (M3c)
- Deviation / follow-up: the hello check accepts both the stage 2–5 form (`ollama.ts`) and the stage 6 form (`model.ts`), because `scripts/hello.ts` changes in 4.3 and 4.3's boundary does not include `chat-contract.test.ts`. The `stage2to5` branch of `helloModelProblems` must be removed after 4.3; it needs an owner
- Gate (worker, E2E owner): `mise run verify` exit 0, 33 files / 1215 tests, E2E @smoke 2 passed

### Task 4.2 — `chooseModel` と `connectionHelp`
- Commit: ad56db6 `feat(scripts): add chooseModel and connectionHelp for the manual scripts` (merged via 27996c4)
- RED: exports-only stub, 27 of 45 failed by assertion ("the standard output lines, in order: expected [] to deeply equal ['provider: …', …(1)]", "expected [] to deeply equal ['Could not connect to openai.']")
- GREEN: `model-choice.test.ts` 45 passed; slowest 2 ms (`{ timeout: 1000 }`)
- PROVE: 11 mutations, all red (line order, no `err`, all errors to `null`, 404 pull line dropped, cloud gets Ollama help, key name fixed to `OPENAI_API_KEY`, `JSON.stringify(selected)` appended, plus name-instead-of-instanceof, 403 without help, `provider:` dropped). The leak mutation first survived only through the table rows (double defense, plan Data Model: the key does not appear in enumerable properties); the leak test was then made non-vacuous with a selection carrying the key in an enumerable property. Equivalent: hard-coded `MODEL_ALLOWLIST.ollama[0]` (one Ollama ID, ADR-6)
- Gate (worker): five steps green, unit 34 files / 1243 tests

### Integration (wave 3)
- Five `--no-ff` merges in dependency order, no conflicts
- Post-merge `mise run verify`: exit 0 — check 92 files, model-ids 90 files / 0 findings, no leaks, unit 35 files / 1338 tests, E2E @smoke 2 passed

### Ship (wave 3)
- First run: NO-GO on two judgment findings (spec drift), escalated to the user: (1) task 2.3's provider scan is syntactic, while plan 「走査の規則」 said the specifiers must not appear as text outside `model.ts` (`repo-policy.test.ts:143` writes them as a dependency list); (2) task 4.1's hello check accepts the stage 2–5 form until 4.3, and no task owned removing it
- User decision (2026-12-05): both as recommended. (1) plan.md 「走査の規則」 now says the scan is syntactic and counts `vi.mock()` / `vi.doMock()` specifiers too; `model-contract.test.ts` gained two controls — RED "expected [] to not deeply equal []" for `vi.mock("@ai-sdk/openai")` and `vi.doMock("@ai-sdk/google", …)`, GREEN 61 passed; PROVE: `doMock` dropped from `loadedModule` → the doMock control red; `vi.mock("@ai-sdk/openai")` appended to `model.test.ts` → repository scan red at `tests/unit/model.test.ts:462 "@ai-sdk/openai"`. (2) tasks.md 4.3 adds `tests/unit/chat-contract.test.ts` to its boundary, the removal of the `stage2to5` branch to RED / _Done when_ / _Prove_, and the file to the serialisation list (4.1 → 4.3); wave 4 stays disjoint (3.2 does not touch it)

- Ship (wave 3): GO after the decisions. Validation — tasks 2.2, 2.3, 3.1, 4.1, 4.2 `[x]`; every changed file inside its task's boundary (the PROVE mutations outside were reverted); count delta 1198 → 1340 (+142: `model.test.ts` +6, `model-contract.test.ts` +52, `model-startup.test.ts` 22, `model-choice.test.ts` 45, `chat-contract.test.ts` +17); coverage N/A (no coverage provider declared; mutation records stand in). Codex ship review (`.sdd/reviews/006-provider-abstraction-ship-wave3-codex.md`): APPROVE_WITH_NOTES, two LOW — the self-scan of the 5.3 scan dismissed (spec 5.3 excepts only fixtures; plan and tasks 2.3 wording aligned), the stale `helloModelProblems` comment fixed. Final `mise run gate` exit 0: 35 files / 1340 tests, E2E @smoke 2 passed

### Task 3.2 — `register` から起動時の検査を呼ぶ
- Commit: 0907448 `feat(startup): check the model settings in register so an invalid next dev takes no request` (merged via 5df2e73)
- RED: without `src/instrumentation.ts`, 1 of 31 failed with soft assertions (a) "exit code of next dev: expected +0 not to be +0", (b) "the fixed sentence in the output … to contain 'Invalid model settings …'" and "… to contain 'AI_PROVIDER'", (e) "next dev must end within 30000 ms (it was still running)", (f) "GET / must never succeed before the end (statuses {\"200\":118}, 120 attempts)"; (c) passed on empty output and is covered by (b)
- GREEN: `model-startup.test.ts` 22 → 31 (4 `startCommand`, 4 `loopback-probe.mjs`, 1 `next dev` scenario); invalid-value `next dev` start-to-exit 658–743 ms (NFR 30 s)
- PROVE: all non-deferred `_Prove:_` items red — `exit: () => {}` → (a)(e)(f); `err: () => {}` → (b); value in `err` → (c) "not to contain 'zzz-provider-marker'"; second `next dev` in the same worktree → the double-start check names it; 35 s wait → (e); check 5 s after `register` → only (f) "{\"200\":22}, 23 attempts"; `=== "edge"` → (a)(b)(e)(f); default `select` always throwing → `mise run e2e` "Process from config.webServer was not able to start". Helper mutations: leader-only signal → "the grandchild must be gone after stop"; probe success `>= 600` and 2 s interval → red. `NEXT_RUNTIME` only → deferred to 5.2
- Gate (worker, E2E owner): `mise run verify` exit 0, 35 files / 1349 tests, E2E @smoke 2 passed

### Task 4.3 — `hello` と `extract` を `chooseModel` に切り替える
- Commit: d9221d7 `feat(scripts): take the model of hello and extract from chooseModel` (merged via 9ed7dea; trailer names Sonnet 5.5, the worker's model)
- RED: 25 failures in 4 files, e.g. chat-contract "does not import selectModelFromEnv from model.ts (and nothing from ollama.ts)", task commands "received 'node --conditions=react-server scripts/hello.ts'", extract "chooseModel( must appear once"; with only `mise.toml` fixed, the child test got "The call failed (not-retryable after 1 attempt(s)): TypeError" instead of the fixed sentence. The 5 s test cannot go red on the old script under the model block (it exits in 0.13 s); shown by the 6 s mutation
- GREEN: the four changed test files 357 → 394 (+37); invalid-value `hello` child exits in 0.15–0.20 s (NFR 5 s)
- PROVE: 15 `_Prove:_` and extra mutations, all red (flag dropped from `hello` / `extract`, `createOllamaModel()` in either script, `chooseModel` after the call, fixed Ollama help back, no `exitCode`, `err: () => {}`, value in the `model.ts` message (temporary), model called on `null`, 6 s wait → only the time test, `stage2to5` branch back → the two new controls). RED and PROVE ran behind a scratchpad `NODE_OPTIONS=--import` preload that blocks `fetch` and port 11434, because a local Ollama was running
- Gate (worker): five steps without `e2e` green, 35 files / 1377 tests

### Integration (wave 4)
- Two `--no-ff` merges (5df2e73, 9ed7dea), no conflicts
- First post-merge `mise run verify`: exit 1 — `model-startup.test.ts` "ends the process and the processes it started, when stop is called": "the grandchild must be gone after stop: expected true to be false". Root cause reproduced in the scratchpad (8 parallel probes, 14/160 runs): under load `kill(-pgid, 0)` reports the group empty while the killed grandchild, reparented to launchd and not yet reaped, still answers `kill(pid, 0)`; `ps` shows it gone a moment later
- Fix 2ac7cba `test(startup): wait for the grandchild pid to be reaped after stop`: poll up to 2 s instead of one check. PROVE: leader-only signal still red ("expected false to be true"); 8/8 runs green under parallel load
- Second post-merge `mise run verify`: exit 0 — check 94 files, model-ids 92 files / 0 findings, no leaks, unit 35 files / 1386 tests, E2E @smoke 2 passed

### Ship (wave 4)
- GO. Validation: tasks 3.2 and 4.3 are `[x]`. Every changed file is inside its task's boundary (the integration fix 2ac7cba is in 3.2's `model-startup.test.ts`; PROVE mutations outside the boundary were reverted). Every boundary file was touched, and dependencies 3.1 and 4.2 are `[x]`. Test count 1340 → 1386 (+46: `model-startup.test.ts` 22 → 31, plus +37 in `hello-task`, `extract-task-script`, `model-choice` and `chat-contract`). Coverage is N/A (no coverage provider declared; the mutation records stand in). traceability.md now has T-3.2 and T-4.3 in REQ-003, REQ-004 and REQ-007
- Codex ship review (`.sdd/reviews/006-provider-abstraction-ship-wave4-codex.md`): Codex said REQUEST_CHANGES; the caller verdict is APPROVE_WITH_NOTES because no CRITICAL or HIGH finding stands. Follow-ups that stand: MEDIUM, the probe has no ready handshake before `next dev` starts; LOW, the `hello` child test has no network block; LOW, 5.5 / REQ-005 are missing from task 4.3's records; LOW, check-then-kill in the grandchild cleanup
- Final `mise run gate`: exit 0. check 94 files, model-ids 92 files / 0 findings, no leaks, unit 35 files / 1386 tests (`model-startup` 31, `chat-contract` 150, `hello-task` 93, `extract-task-script` 102, `model-choice` 49), E2E @smoke 2 passed

### Follow-up of the wave 4 ship (user decisions, 2026-12-05)
- MEDIUM, the probe start race, fixed now. 912b7a4: after its first attempt has ended, `loopback-probe.mjs` writes `probing` on standard error, and the 7.6 scenario waits for that line before it starts `next dev`. RED: "timed out after 10000 ms: the probing line" and "… the prober to be probing". PROVE (Codex's proof: the probe starts 3 s late, and `register` runs the check 1.5 s later): with the wait, (f) is red, "statuses {\"200\":5}, 11 attempts"; without the wait, it is green. So the old test missed this case
- Re-review round 1 (`.sdd/reviews/006-provider-abstraction-ship-wave4-fix-codex.md`): MEDIUM, the helper test did not check that the line comes after the first attempt. Fixed in d8c20f3: a child server holds the first request for 1.5 s, and writing the line before the attempt is now red ("no probing line while the first attempt is open"). Round 2 (`…-fix2-codex.md`): APPROVE, no findings
- LOW, 5.5 / REQ-005: added to task 4.3's `_Requirements:_` and `_Traces:_` and to the REQ-005 row of traceability.md (plan C5 lists 5.5)
- The other two LOW findings (the `hello` child has no network block; check-then-kill in the cleanup) stay open as follow-ups
- Gate after the fixes: `mise run gate` exit 0, 35 files / 1387 tests, E2E @smoke 2 passed

### Task 4.4 — `agent` を `chooseModel` に切り替え、`pullCommand` を `connectionHelp` に置き換える (wave 5, `/sdd-impl`)
- Commit: 9ef3930 `feat(scripts): take the agent's model from chooseModel and its help from connectionHelp`
- RED: 9 failures by assertion, e.g. "connectionHelp gets the status of the failure: expected [] to deeply equal [ undefined ]" (four rows), "one const selected = chooseModel({ … }): Target cannot be null or undefined.", "if (selected === null) { process.exitCode = 1; } else {: expected null not to be null", "expected undefined to deeply equal ArrayContaining [\"selectModelFromEnv\"]", the `connectionHelp:` wiring regex, and the task command "expected [ Array(1) ] to deeply equal [ Array(1) ]"
- GREEN: `agent-session` 54 + `agent-script` 17 + `node-run-imports` pass (76); the stage 5 Ollama lines left `agent-session.ts` and are covered by `model-choice.test.ts`. `agent-session.test.ts`: 6 tests replaced by 5; `agent-script.test.ts`: 2 replaced by 3 (unit total unchanged at 1387)
- PROVE: all 7 `_Prove:_` items red, plus one extra — help lines discarded → "the stop reason, then the lines of connectionHelp: expected [ 'Stopped: error', …(1) ] to deeply equal [ 'Stopped: error', …(2) ]"; nothing when empty → "expected [ 'Stopped: error' ] to deeply equal [ 'Stopped: error', …(1) ]"; `createOllamaModel` import → "no word of Ollama in the code" and "ollama.ts is not imported"; agent built with `createOllamaModel()` → "the agent gets the chosen model"; a fixed Ollama selection given to `connectionHelp` → the wiring regex is red; agent built for `null` as well → "createGuardedAgent( before the branch for no model"; no exit code → the branch regex is red; task without `--env-file-if-exists` → the command check is red
- VDD review (trigger: existing tests modified): Codex `.sdd/reviews/006-provider-abstraction-4.4-codex.md`, REQUEST_CHANGES with 2 MEDIUM findings (the null-branch check and the `connectionHelp` check were not tied to their blocks). Both stand and are fixed with a brace matcher. Codex's two mutations are now red ("createGuardedAgent( in the block for a model: expected '{\n}'…" and "expected '{\n      agent,…' to match /^\s*connectionHelp:…/m"). Re-review `…-4.4-fix-codex.md`: APPROVE
- Gate: `mise run gate` exit 0, 35 files / 1387 tests, E2E @smoke 2 passed

### Ship (wave 5)
- GO. Validation: task 4.4 is `[x]`, every changed file is inside its boundary and every boundary file was touched; dependency 4.3 is `[x]`. Test count 1387 → 1387 (the replaced tests are listed above). Coverage is N/A (no coverage provider declared; the mutation records stand in). traceability.md now has T-4.4 in REQ-003 and REQ-004
- Codex ship review (`.sdd/reviews/006-provider-abstraction-ship-wave5-codex.md`): APPROVE, no findings
- Gate: `mise run gate` exit 0 on the tree committed as 9ef3930: check 94 files, model-ids 92 files / 0 findings, no leaks, unit 35 files / 1387 tests, E2E @smoke 2 passed

### Task 5.2 — `.env.example` を実物に合わせ、入口と起動時の検査の唯一の定義を走査で閉じる (wave 6, `/sdd-impl`)
- Commit: 7b95e8c `feat(ai): list only the five model variables in .env.example and scan the entries`
- RED: the new `.env.example` check failed on the old file with three problems: "names: expected exactly AI_MODEL, AI_PROVIDER, ANTHROPIC_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY, OPENAI_API_KEY, found … OLLAMA_BASE_URL …", "OLLAMA_BASE_URL: the Ollama address is fixed in ollama.ts …", "AI_MODEL: the description must point to src/lib/ai/model-allowlist.ts". (8) scan D, (9) the entry imports and the `instrumentation.ts` control passed from the start (tasks 2.3, 3.2, 4.1–4.4 already did the work); their non-vacuity is shown by the mutations below
- GREEN: `.env.example` rewritten to the five names with no value and English descriptions of the defaults; `model-contract.test.ts` 61 → 88 tests; fixture lines 40–45 added (lines 1–39 unchanged, so the fixed line numbers of scans A–C hold)
- PROVE: M1 `OLLAMA_BASE_URL=` back → (7) "names: … OLLAMA_BASE_URL …"; M2 `AI_PROVIDER=ollama` → "AI_PROVIDER: has a value"; M3 path removed → "AI_MODEL: the description must point to …"; M4 `createOllamaModel();` in `scripts/hello.ts` → scan D reports line 61; M5 route import `@/lib/ai/ollama` → "ollamaLoads: [\"@/lib/ai/ollama\"]", M5b `extract-task.ts` import `ollama.ts` → same check red; M6 `process.env.AI_PROVIDER` in `instrumentation.ts` → scans A and B and the new `instrumentation.ts` control red (closes the `(from 2.3, from 3.2)` claim); M7 scan D only for calls without arguments → the fixture check and the `model.ts` control red; M8–M11 (after the review fix) bare `AI_PROVIDER`, no "Empty means ollama", no "chosen provider", no "Empty means the default" → each red with its own problem line. Every file restored; `git status` showed only the three boundary files
- VDD review (trigger: existing test files modified): Codex `.sdd/reviews/006-provider-abstraction-5.2-codex.md`, REQUEST_CHANGES with 2 LOW findings (default wording not checked; a bare name passed). Both stand and are fixed (M8–M11). Re-review of the fix `…-5.2-fix-codex.md`: APPROVE. The trigger itself is explained: the only change to existing tests is the comment above the `instrumentation.ts` cases; no assertion was removed or weakened
- First gate after the review fix: exit 1, `agent-script.test.ts` "model-contract.test.ts starts the agent script": the entry list named the agent script, which spec 005 10.13 forbids in other unit tests. Root cause: the literal path, not a run. Fix: the three script paths come from the `run` lines of the `hello`, `extract` and `agent` tasks through `taskArgv` (read only); M5 and M5b re-proved red
- Gate: `mise run gate` exit 0 — model-ids 92 files / 0 findings, no leaks, unit 35 files / 1414 tests, E2E @smoke 2 passed

### Ship (wave 6)
- Validation: task 5.2 is `[x]`; the changed code and test files (`.env.example`, `tests/unit/model-contract.test.ts`, `tests/fixtures/model-scans/uses-provider-and-env.txt`) are exactly its boundary, and every boundary file was touched; dependencies 2.3, 3.2, 4.1 and 4.4 are `[x]`. Test count 1387 → 1414 (+27, all in `model-contract.test.ts`, 61 → 88). Coverage is N/A (no coverage provider declared; the mutation records stand in). traceability.md now has T-5.2 in REQ-004, REQ-005 and REQ-007
- Codex ship review (`.sdd/reviews/006-provider-abstraction-ship-wave6-codex.md`): APPROVE, no findings; it confirms that deriving the three scripts from the task `run` lines keeps (9) non-vacuous and respects spec 005 10.13
- Gate: `mise run gate` exit 0 on the tree committed as 7b95e8c: check 94 files, model-ids 92 files / 0 findings, no leaks, unit 35 files / 1414 tests, E2E @smoke 2 passed

### Task 6 — 段 6 の解説を 4 節で書き、段 2〜5 の解説の段 6 への言及とモデルの得方を直す (wave 7, `/sdd-fleet`)
- Commit: 17ccc6e `docs(stages): write the stage 6 guide and point stages 2 to 5 at model.ts` (merged via 63e7631; trailer names Sonnet 5.5, the worker's model)
- RED: headings-only `docs/stages/6-provider-abstraction.md` → `docs-structure.test.ts` 1 failed: "6-provider-abstraction.md: names no tests/ path for its pass conditions: expected 0 to be greater than 0". `docs-structure.test.ts` unchanged
- GREEN: four sections in order; stage 2–5 docs no longer give `createOllamaModel()` as an entry's way to get the model, and `OLLAMA_BASE_URL` appears in no `docs/stages/*.md`. Unit 1414 → 1416 (+2: the per-stage doc checks for the new file)
- PROVE: 動かす/改造する swapped → "sections are out of order: expected [ +0, 2, 1, 3 ] to deeply equal [ +0, 1, 2, 3 ]"; `model-startup.test.ts` path → `.tx` → "names tests/ paths that do not exist: expected [ 'tests/unit/model-startup.test.tx' ] to deeply equal []"; one `MODEL_ALLOWLIST.google` value in the body → `check:model-ids` "docs/stages/6-provider-abstraction.md:159:8: … (allowlist)". Extra (doc accuracy of 改造する): `false &&` before the `AI_MODEL` allowlist check in `model.ts` → 8 failures in `model.test.ts`; reverted. Prose claims (8.2–8.4, 8.7, stage 2–5 consistency) → ship review
- Gate (worker): `mise run verify` exit 0, 35 files / 1416 tests, E2E @smoke 2 passed

### Task 7.1 — `AGENTS.md` と `README.md` を段 6 の実物に合わせる (wave 7, `/sdd-fleet`)
- Commit: bc374d2 `docs: bring AGENTS.md and README.md up to the stage 6 provider abstraction` (merged via c051a5e)
- Pre-edit grep (`createOllamaModel\|planned (stage 6)\|Ollama model`): 8 lines in AGENTS.md (32, 50, 112–114, 167, 184, 186), none in README.md. Post-edit: 3 lines, none contradicting stage 6 (the stage 3 history annotated; the stage 4 `supportsStructuredOutputs` sentence; the Ollama single-definition row); "planned (stage 6)" is gone
- PROVE: the one `MODEL_ALLOWLIST.openai` value appended to README.md → `check:model-ids` "README.md:131:14: … (allowlist)"; reverted. AGENTS.md (not scanned): `grep -nF -f <7 allowlist values>` → no match, with a positive control on the pattern file
- Gate (worker): `mise run verify` exit 0, 35 files / 1414 tests, E2E @smoke 2 passed

### Task 7.2 — steering を段 6 の実物に合わせる (wave 7, `/sdd-fleet`)
- Commit: f9ba90f `docs(steering): match tech and structure steering to the stage 6 provider abstraction` (merged via b29a8a9)
- Pre-edit grep: structure.md 13, 35, 36, 60, 83–87 and tech.md 29, 185 still described stage 6 as planned or stopped at stage 5
- Model-ID check: `grep -F` of the 7 allowlist values over both files → 0 hits; control over `model-allowlist.ts` → 7 hits. `_Prove:_` is none (the scan does not read `.sdd/`)
- Gate (worker): `mise run verify` exit 0, 35 files / 1414 tests, E2E @smoke 2 passed

### Integration (wave 7)
- Three `--no-ff` merges (63e7631, c051a5e, b29a8a9), no conflicts. The first merge commit was refused by the commit-msg hook for a `merge:` subject; redone with git's own `Merge ` form, as in earlier waves
- Post-merge `mise run verify`: exit 0 — check 94 files, model-ids 93 files / 0 findings, no leaks, unit 35 files / 1416 tests, E2E @smoke 2 passed

### Ship (wave 7)
- Validation: tasks 6, 7.1 and 7.2 are `[x]`. Every changed file is inside its task's boundary; `docs-structure.test.ts` was in task 6's boundary and stayed unchanged. Dependencies 2.2, 5.1 and 5.2 are `[x]`. Test count 1414 → 1416 (+2, the per-stage doc checks for the new guide). Coverage is N/A (prose tasks; the mutation records stand in). traceability.md now has T-6 in REQ-008 and REQ-009, and T-7.1 and T-7.2 in REQ-009
- Mechanical fix: README.md lists the stage 6 guide. Task 7.1 ran on a base without it, so the worker could not link it
- Codex ship review (`.sdd/reviews/006-provider-abstraction-ship-wave7-codex.md`): Codex said REQUEST_CHANGES; the caller verdict is APPROVE_WITH_NOTES, because no CRITICAL or HIGH finding stands.
  - Fixed in 26e6562 (four MEDIUM, three LOW; prose only): stage 2's "only `hello.ts`" is now scoped to the stage; the repo-policy row describes a config read; structure.md names the chosen provider; the guide says `chooseModel` calls its `select` dependency; the Ollama ID is described as a default; the entry check is described as an import check.
  - Fixed in this records commit: traceability names the saved review and the commit SHA (one MEDIUM, one LOW).
  - Dismissed: the `.env.local` reload, under ADR-5.
  - Re-review of the fix diff (`…-ship-wave7-fix-codex.md`): APPROVE, no findings
- Follow-up outside every wave 7 boundary: `mise.toml` `[tasks.dev]` still says "The chat route needs a local Ollama", but the route now uses the provider that `AI_PROVIDER` chooses. This is left for the user to decide
- Gate: `mise run verify` exit 0 on the tree committed as 26e6562. Check 94 files; model-ids 93 files / 0 findings; no leaks; unit 35 files / 1416 tests; E2E @smoke 2 passed

### Task 8.1 — 学習者の環境での手動の確認 (wave 8, `/sdd-impl`)
- Check file: scratchpad `stage6-r1.check` (9 steps). `manual-check.sh --preflight`: prerequisites 4/4 ok (no `.env.local`, no `AI_PROVIDER`/`AI_MODEL` in the shell, Ollama has `<allowlist の ollama のモデル ID>`, port 3000 free)
- The user's first run (19:25) was ABORTed at step 1 while learning the step flow; the second run (19:42) is the record: **Result: PASS**, (a)–(d) pass, (e) "no key", `.env.local` removed
- research.md: R-1 holds the result block verbatim; the Risks item on `.env.local` reaching `register` is closed by step 4; the cloud-call item stays open ("no key")
- `_Prove:_` is none (manual check); no source or test changed

### Ship (wave 8)
- Validation: task 8.1 is `[x]`; it depends on 6 (`[x]`). Only `research.md` (its boundary) and the tracking files changed; no source or test changed, so the test count stays 1416. traceability.md now has T-8.1 evidence in REQ-003, REQ-004 and REQ-006
- Codex ship review (`.sdd/reviews/006-provider-abstraction-ship-wave8-codex.md`): APPROVE_WITH_NOTES with one LOW (R-1 was cited for 4.7, whose failure help no step exercises). Fixed: traceability cites R-1 for 4.4/4.5 only. Left: task 8.1's `_Requirements:_` still lists 4.7
- Commits: 95d4df0 (R-1 and the task check), then this records commit
- Follow-up kept for the last wave (8.3), as the user asked: `mise.toml` `[tasks.dev]` description

### Task 8.2 — RED と変異の記録を R-2・R-3 にまとめる (wave 9, `/sdd-impl`)
- Start SHA: 3d68c99. Only `research.md` (its boundary) and the tracking files changed; no source or test changed
- R-2: one row per leaf task (1 to 8.1). GREEN counts re-run on HEAD 3d68c99: `pnpm exec vitest run` exit 0, 35 files / 1416 passed / 0 failed
- R-3: one row per `_Prove:_` claim plus the review and ship mutations, compiled from this log, the Implementation Notes and `.sdd/reviews/006-provider-abstraction-*`; no mutation was re-run in 8.2 (its `_Prove:_` is none)
- Survivors: (1) closed by tests 16, (2) equivalent or double defense 3 (two quote ADR-6 and spec 2.2, one quotes the stage 3 plan judgment table and its research P2b/P2c), (3) to the user 0
- Cross-task claims: 2.3 → 5.2 and 3.2 → 5.2 red at 5.2 M6; 4.1 → 4.3 red; 5.1 → 8.3 is still open and is part of 8.3's `_Prove:_`
- I section: dated addendum; no version was re-chosen and no I-claim was overturned

### Ship (wave 9)
- Validation: task 8.2 is `[x]`; it depends on 8.1, 7.1 and 7.2 (`[x]`). Only `research.md` (its boundary) and the tracking files changed; no source or test changed, so the test count stays 1416. Risk triggers from 3d68c99: none. traceability.md now has T-8.2 evidence in REQ-007 and REQ-009
- Codex ship review (`.sdd/reviews/006-provider-abstraction-ship-wave9-codex.md`): REQUEST_CHANGES with one MEDIUM (the I-9 addendum claimed every commit passed the pre-commit gitleaks without a record). Stands, fixed: the sentence cites the gate's `check:secrets` output instead. Fix re-review (`…-ship-wave9-fix-codex.md`): one MEDIUM (231 did not match the 301 commits of the graph); stands in part — 231 is gitleaks' non-merge count (`git rev-list --count --no-merges 3d68c99`), now stated with both numbers. Second round on the same finding, so no third review (AGENTS.md). Caller verdict: APPROVE_WITH_NOTES
- Gate: `mise run gate` exit 0 on the tree committed as 829111d. check 94 files; model-ids 93 files / 0 findings; secrets 231 commits scanned, no leaks; unit 35 files / 1416 tests; E2E @smoke 2 passed
- Commits: 829111d (R-2, R-3, the I addendum and the task check), then this records commit
- Left for 8.3: the `(from 5.1)` claim, the I-7 shell side, and the `mise.toml` `[tasks.dev]` description follow-up

### Task 8.3 — オフライン・学習者の環境で verify が同じ合否になることと時間を R-4 に記録する (wave 10, `/sdd-impl`)
- Start SHA: ba2f800. Script and logs in the scratchpad (`run.sh`, not committed); 7 key-like and model variable names removed from every run with `env -u`, names and values never printed
- (a) Probe: outside `ONLINE 200`, inside `sandbox-exec` `BLOCKED EPERM`. `mise run verify` online exit 0 (26 s) and outbound-denied exit 0 (24 s); both: model-ids 93 files / 0 findings, gitleaks 234 commits / no leaks, Vitest 35 files / 1416 passed, @smoke 2 passed
- (b) `AI_PROVIDER=bogus AI_MODEL=bogus` and three keys `changeme`: `mise run verify` exit 0 (25 s), same counts
- PROVE (from 5.1): `webServer.env` cut to `{ NEXT_TELEMETRY_DISABLED: "1" }` with the (b) values → `mise run e2e` exit 1, "[WebServer] - AI_PROVIDER: must be one of openai, anthropic, google, ollama", "Process from config.webServer was not able to start". Run as `e2e` alone because `repo-policy.test.ts` turns `verify` red at `test` first. Restored from a backup; `git status --short` empty
- (c) `check:model-ids` 93 files / 0 findings; `check:secrets` 234 commits (non-merge; 304 with merges) / no leaks found, with the (b) values in the shell
- (d) 7.6 test 3098.9 ms (whole test, probe start included; task 3.2 reported 658–743 ms start-to-exit); 7.7 `ends within 5 seconds` 340.1 ms (describe 340.1–591.2 ms); slowest `{ timeout: 1000 }` test 42.7 ms (`connectionHelp`, anthropic 500)
- Follow-up done here as the user asked at wave 8: `mise.toml` `[tasks.dev]` description now says the chat route calls the model that `AI_PROVIDER` / `AI_MODEL` choose (a local Ollama by default) and that the server ends at start on invalid settings. Outside 8.3's boundary (`research.md`); prose only, `_Prove:_` none

### Ship (wave 10)
- Validation: task 8.3 is `[x]`; it depends on 8.2 (`[x]`). All tasks of stage 6 are now `[x]`. No source or test changed, so the test count stays 1416. Risk triggers from ba2f800: `boundary: mise.toml` (user-directed follow-up) plus the tracking files. traceability.md now has T-8.3 evidence in REQ-005, REQ-006, REQ-007 and REQ-009
- Task review (`.sdd/reviews/006-provider-abstraction-8.3-codex.md`): one MEDIUM (`mise.toml` outside the boundary, against plan "`dev` は変えない"). The plan part dismissed (that sentence is about `run`, which is unchanged); the boundary part stands as LOW, fixed by recording the user direction in the 8.3 Implementation Note
- Codex ship review (`.sdd/reviews/006-provider-abstraction-ship-wave10-codex.md`): REQUEST_CHANGES with one MEDIUM and one LOW. MEDIUM stands, fixed: R-4 recorded the shell's bare `node` (v26.14.0), while the `mise run` tasks use v26.13.1 (`mise run runtime`). LOW (the Implementation Note is not a plan update) escalated to the user at the wave 10 checkpoint: keep the description change and amend plan.md, or revert it. Second round on the same finding, so no third review (AGENTS.md). Caller verdict: APPROVE_WITH_NOTES
- Commits: 702bd63 (R-4, the R-3 cross-task row, the task check and this log's 8.3 entry), 004cf64 (`mise.toml` `[tasks.dev]` description), then this records commit
- Noticed, not acted on: the pre-commit Biome prints "The configuration schema version does not match the CLI version 2.6.10" (`biome.json` names the 2.6.9 schema); informational, the hook passes

### After wave 10 (before the PR)
- User decision on the escalated LOW: keep the `mise.toml` `[tasks.dev]` description and amend plan.md (e41fc4b)
- `biome.json` schema aligned with Biome 2.6.10 (a992266; Dependabot b0ffa29 had left it at 2.6.9)
- Dependency refresh, as the user asked: `ai` 7.1.0 with `@ai-sdk/react` 4.0.195 and the four provider packages (6616239), pnpm 12.26.0 (2adc282), Node 26.14.0 (b1a998e), lefthook 2.2.4 (ed1730b). Every version published more than 24 hours earlier. `mise run security` before and after: osv-scanner No issues found (236 → 237 packages), `pnpm audit` No known vulnerabilities found. `mise run outdated` afterwards: no pnpm candidates, no mise tool candidate in this repository
