HEAD: 9a9a0d3f816289c703a6281194329e8311f53196

## Critique

### [HIGH] Stage 8 E2E acceptance tests are excluded from the required gate
**Location**: `specs/008-safety-and-next-steps/plan.md:127`
**Issue**: The plan deliberately tags the new 413/429 E2E tests as non-smoke, so `mise run verify` does not run the tests required by Requirement 8.8 despite Requirement 8.9 requiring every Stage 8 test to be included.
**Evidence**: Plan: “`非 @smoke で mise run e2e:all 対象`”; Requirement 8.9: “`mise run verify SHALL ... 段 8 のすべてのテストを含めて通り`” (`specs/008-safety-and-next-steps/spec.md:238`). `verify` invokes only `e2e`, while `e2e` runs `--grep @smoke` (`mise.toml:37-42`, `mise.toml:69-80`). This also conflicts with the existing 1–2-smoke E2E policy unless the specification/governance conflict is explicitly resolved (`.sdd/memory/constitution.md:283-288`).
**Confidence**: high
**Proof**: Add the planned non-`@smoke` 413 test, then run `mise run verify` and `mise run e2e:all`; only the latter will execute it.
**Fix**: Resolve the requirement/policy conflict in the plan before tasks: either make the required Stage 8 E2E coverage part of the smoke set while preserving the 1–2-test policy through consolidation, or amend/clarify Requirement 8.9 and explicitly state that CI’s `e2e:all` is the acceptance lane for 8.8.

### [MEDIUM] A body-stream read failure has no defined safe HTTP outcome
**Location**: `specs/008-safety-and-next-steps/plan.md:257`
**Issue**: The plan names `reader.read()` failures but defines neither a `ReadBodyResult` variant nor a fixed, non-leaking handler response for them.
**Evidence**: C1 exposes only `{ ok: true, text } | { ok: false, error: "payload-too-large" }` (`plan.md:60`), while the edge-case section says only that `reader.read()`/cancellation errors release the lock and that cancellation failure must not break 413 (`plan.md:257`). Thus a read rejection before a size breach is unspecified and can escape `handleChatRequest`, undermining deterministic boundary behavior required by `spec.md:274` and the Stage 7 failure-mode rule in `specs/007-testing-and-simple-evals/pdca/act.md:77-81`.
**Confidence**: high
**Proof**: Create a `ReadableStream` whose `pull()` throws an `Error` containing a marker; call `handleChatRequest` and assert a fixed response plus no marker in response or captured console output.
**Fix**: Define one explicit outcome for a pre-limit stream-read failure, including status/body/logging behavior; represent it in `ReadBodyResult`, handle it in C2 before JSON parsing, and add a marker-based non-leakage test.

### [MEDIUM] The required non-vacuous-test record is not planned as an artifact
**Location**: `specs/008-safety-and-next-steps/plan.md:216-242`
**Issue**: The file plan omits a modification to `research.md` and gives no concrete mutation-to-test record, although Requirement 8.10 requires that record there.
**Evidence**: Requirement 8.10 requires a `research.md` record proving that broken target logic fails tests (`specs/008-safety-and-next-steps/spec.md:240`), and the constitution says tests without this non-vacuous proof do not count as acceptance evidence (`.sdd/memory/constitution.md:121-125`). C6 only states it “owns” 8.10 (`plan.md:112-114`); the File Structure Plan does not list `specs/008-safety-and-next-steps/research.md` as modified (`plan.md:216-242`).
**Confidence**: high
**Proof**: Review the implementation diff against the File Structure Plan: it can satisfy every listed file change without adding the mandated mutation evidence to `research.md`.
**Fix**: Add `research.md` as a modified file and specify a compact evidence table mapping each mutation—e.g., bypass rate check, change `>` to `>=` for body limits, skip `reader.cancel()`, remove the agent/extract length guard—to the exact failing test and command.

### [LOW] The expiry-cleanup algorithm is unspecified and risks either quadratic work or stale-key retention
**Location**: `specs/008-safety-and-next-steps/plan.md:64`
**Issue**: The plan requires cleanup of expired limiter entries but does not define an algorithm that avoids both scanning all keys on every request and retaining keys that are never revisited.
**Evidence**: C1 owns “期限切れエントリの掃除” (`plan.md:64`), while the edge-case rule merely says cleanup happens during `check(key)` (`plan.md:251`). A full-map sweep per check becomes O(n²) across n distinct keys; current-key-only cleanup leaves expired distinct keys indefinitely. The adversarial-review rule explicitly rejects O(n²) where a better approach is available and requires edge cases around resource growth (`/Users/k-fukuda/.agents/skills/adversarial-review/SKILL.md:19-20`).
**Confidence**: medium
**Proof**: Add a clock-injected test that creates many distinct keys, advances past expiry, and asserts the intended retained-entry bound and operation behavior; neither property is presently contractible from the plan.
**Fix**: Specify the retention strategy and its complexity. For the generic keyed limiter, use a key map plus an expiry queue/min-heap or an explicit bounded-key policy; test expiry cleanup independently from normal per-key counting.

### [LOW] Test isolation introduces an unnecessary production reset capability
**Location**: `specs/008-safety-and-next-steps/plan.md:74`
**Issue**: Exporting `resetDefaultChatRateLimiter()` adds a production-callable side effect solely for tests, although the already planned injected limiter can provide isolated state.
**Evidence**: The public interface adds “`resetDefaultChatRateLimiter(): void`（テスト間の既定バケット初期化用）” (`plan.md:72-75`), but Requirements 2.1–2.9 require checking, keys, clock injection, and responses—not a reset operation (`specs/008-safety-and-next-steps/spec.md:114-130`). This is unrequested observable behavior under the adversarial-review zero-tolerance rule (`/Users/k-fukuda/.agents/skills/adversarial-review/SKILL.md:25-26`).
**Confidence**: medium
**Proof**: Update existing direct-handler tests to pass a fresh injected `RateLimiter`; they no longer need to call a module-global reset while retaining deterministic assertions.
**Fix**: Prefer per-test injected limiters through `HandleChatRequestOptions`; remove the exported reset unless the specification explicitly adopts it as required application behavior.

## Verdict
REQUEST_CHANGES

## Adjudication

| Finding | Severity | Decision | Evidence & Action |
| --- | --- | --- | --- |
| F1: Stage 8 E2E tests excluded from `verify` | HIGH | stands | Reproduced at `plan.md:127` vs `spec.md:238` and `constitution.md:286-288` (D5: 1–2 `@smoke` E2E in `verify`, full suite in `e2e:all` / CI `verify`). Clarify Req 8.9 in `spec.md` and `plan.md` to match D5 (`verify` runs all Stage 8 unit/contract/injection/graduation tests + `@smoke`; `e2e:all` runs full E2E including 8.8). |
| F2: Stream read failure has no defined HTTP outcome | MEDIUM | stands | Reproduced at `plan.md:60,257`. Add `"invalid-body"` variant to `ReadBodyResult`, return HTTP `400` (`{"error":"invalid-body"}`, no log, no model call) in C2, and test with a throwing `ReadableStream` carrying a secret marker. |
| F3: Non-vacuous mutation record missing from File Structure Plan | MEDIUM | stands | Reproduced at `plan.md:216-242` vs `spec.md:240` (Req 8.10). Add `specs/008-safety-and-next-steps/research.md` (`Modify`) to File Structure Plan and specify the concrete Mutation Verification Plan table in `plan.md`. |
| F4: Expiry cleanup algorithm unspecified | LOW | stands | Reproduced at `plan.md:64,251`. Specify insertion-order `Map` head-eviction (`delete`+re-`set` on window reset, stop at first `now < entry.resetAt`), achieving amortized O(1) cleanup for fixed `windowMs`, plus dedicated expiry-retention test. |
| F5: Unnecessary production `resetDefaultChatRateLimiter` export | LOW | stands | Reproduced at `plan.md:74`. Remove `resetDefaultChatRateLimiter` from `chat.ts` and `RateLimiter.reset()` from production exports; existing `chat-request.test.ts` and `chat-roundtrip.test.ts` inject a fresh `createRateLimiter(CHAT_RATE_LIMIT)` via `HandleChatRequestOptions`. |

**Adjudicated Verdict**: `REQUEST_CHANGES` (1 HIGH, 2 MEDIUM, 2 LOW stand; remediating all 5 before Round 2 re-verification).
