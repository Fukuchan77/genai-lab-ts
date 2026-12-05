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
