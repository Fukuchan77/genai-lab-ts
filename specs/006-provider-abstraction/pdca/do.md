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
