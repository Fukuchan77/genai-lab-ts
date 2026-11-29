# 003-streaming-ui — PDCA Do

## Wave 1 (tasks 1.1, 2, 3) — 2026-11-28

Each task ran in its own worktree (`sdd-fleet-worker`) and was merged with `--no-ff` in dependency order. The integration gate (`mise run verify`, 426 tests, `@smoke` 2) was run on the merged result.

### Task 1.1 — Test Evidence

- RED: `tests/unit/repo-policy.test.ts::declares exactly the stage 2 dependencies plus the three that stage 3 adds (10.2)` failed: `expected [ '@ai-sdk/openai-compatible', …(6) ] to deeply equal [ …(7) ]`.
- PROVE: added an undeclared `left-pad` (10.2 fails), `@radix-ui/react-slot` (10.2 and 10.4 fail), `@ai-sdk/react` as `^4.0.188` (existing exact-pin test fails), removed `tailwindcss` (10.2 fails). `package.json` restored byte-identical.
- Verification: `pnpm exec vitest run tests/unit/repo-policy.test.ts` → 50 passed; `mise run security` → osv-scanner and `pnpm audit --audit-level=high` clean (research.md R-1).

### Task 2 — Test Evidence

- RED: (f-1) `status should be non-zero: expected +0 not to be +0`; (f-2) `expected [ '/', '/api/chat' ] to not include '/api/chat'`.
- PROVE: removing the `/api/chat` allow exception, appending `&& false`, and leaking the query in the teardown each fail the matching self-check. Restored (sha256 matched).
- PROVE (f-4, after Codex MEDIUM finding): a `context.on("request")` listener that also counts routed requests fails (f-4) and (f-1); allowing mocked requests through to the server fails (f-4). Restored.
- Verification: `mise run verify` → 391 tests (task 2 commit point), `@smoke` 2 passed.

### Task 3 — Test Evidence

- RED: `src/lib/ai/ollama.ts must exist: expected false to be true`; 7.2 scan `expected [ 'src/app/layout.tsx', …(28) ] to include 'src/lib/ai/ollama.ts'`.
- PROVE: hand-typed model ID fails the constant-initializer test; removed `server-only` fails two tests; `process.env` read fails the env test; a second `11434` copy in hello.ts fails the 7.2 scan. Restored.
- Verification: `pnpm exec vitest run tests/unit/chat-contract.test.ts tests/unit/hello-task.test.ts` → 105 passed.

### Codex cross-review (wave 1)

- `.sdd/reviews/003-streaming-ui-wave1-codex.md`: REQUEST_CHANGES, one MEDIUM finding (no positive control for a mocked `/api/chat`). Adjudicated as stands; fixed by (f-4). Reproduced: the (f-1)–(f-3) set had no pass-side check.

## Wave 2 follow-up (task 4.1) — 2026-11-28

The Codex review of wave 2 (`.sdd/reviews/003-streaming-ui-wave2-codex.md`) returned REQUEST_CHANGES with three findings, all adjudicated as standing. They were fixed with `/sdd-impl 003-streaming-ui 4.1`, tests first.

- RED: `logs a fixed kind, never the name the provider put on a plain Error / a TypeError` failed because `failureKind` returned `error.name`.
- GREEN: `failureKind` now maps by `instanceof` and the SDK's `isInstance` markers to a fixed set of words (`FAILURE_KINDS`); it never reads `name`, `message`, or `cause` (6.5).
- Test fixes: `tryPush`/`tryClose` rethrow unless the SDK actually cancelled the stream (`wasCancelled`); a new test aborts before the model produces anything and checks that no `text-start`, `text-delta`, or `text-end` part is sent (4.5).
- PROVE: logging `error.name` again fails 3 tests; dropping `abortSignal` fails 3 tests; closing the stream before `tryPush` makes the helper rethrow `Invalid state: Controller is already closed`; removing the abort from the new test fails with `the SDK must cancel the model's stream`; injecting a `text-end` fails the stream-shape test. All files restored byte-identical.
- Second Codex review (`.sdd/reviews/003-streaming-ui-4.1-fix-codex.md`): one LOW (`text-end` leak not asserted), fixed the same way.
- Gate: `mise run verify` → 469 unit tests passed, `@smoke` 2 passed.

### Ship record (wave 2: tasks 1.2, 4.1, 6.1)

- Validation: GO after the follow-up above. Boundaries respected; PROVE evidence exists for each task (1.2: removing `turbopack.rules` shrinks the CSS and drops `.min-h-screen`; 4.1: 16 breaks; 6.1: Stop and `"use client"` breaks).
- Design sync (judgment, decided by the user: "recommended"): the log kind is a fixed word chosen from the error's type, not `error.name`. `plan.md` (2 places), `tasks.md` (2 places) and `research.md` (2 places) now say so. The earlier experiment record in research.md (I-5) is kept as observed.
- Gate: `mise run verify` → 469 unit tests, `@smoke` 2 passed.

## Wave 3 (tasks 4.2, 5.1, 6.2) — 2026-11-28

Run with `/sdd-fleet` (3 workers, merged `--no-ff` in order 4.2, 5.1, 6.2; no conflicts).

### Task 4.2 — Test Evidence

- RED: `chat-request.test.ts` 62 of 63 failed (`handleChatRequest is not a function`, `parseChatRequest is not a function`); `chat-roundtrip.test.ts` 3 of 3 failed.
- PROVE: 14 breaks on `chat-request.test.ts` (stage order, stage 7 scope, `.trim()`, user `state`, dropped `abortSignal`, echoed request text, model called on 400, status 422, `invalid-json` mapping, history check, assistant `parts`, `messageId`, `metadata: null`, role-before-key) each fail a test. Round trip: 4 breaks fail. One survivor (assistant text must be non-empty) was closed by a new Stop-after-`text-start` test.
- Note: a Stop right after `text-start` leaves an assistant text part with `text: ""` and `state: "streaming"`; it is accepted (2.1) and pinned by the round-trip test.
- Commit `821c0f3`, merge `c608eb9`.

### Task 5.1 — Test Evidence

- RED: 9 of 10 new checks failed (`mise task "dev" does not exist`; `the verify job needs a mise run e2e:all step`); the Node 27 negative guard passed before the change.
- PROVE: M1–M9 (`e2e:all` in `verify`, `dev` in `security`, `dev -p 3100`, `--grep @smoke`, empty description, CI step removed, step after `git status`, `dev` in CI, `e2e:all` in the Node 27 job) each fail the matching check. The three `lefthook.yml` regexes were checked in memory because that file is outside the boundary.
- Commit `d243693`, merge `f9147f3`.

### Task 6.2 — Test Evidence

- RED: `chat.spec.ts` 3 failed (3.1 input not cleared, 3.5 blank sends, 3.6 Send enabled while responding), 6 already passed on 6.1.
- PROVE: 13 breaks in `chat.tsx`. One survivor (the submit-handler guard; the browser drops Enter while Send is disabled) was closed by a `requestSubmit()` step in the 3.6 test.
- Added `requestCount()` to `StreamingChatControl`, which plan.md's interface table does not list (plan sync). `waitForHydration` relies on React's `__reactProps$` marker. AI SDK 7 starts a new request on `sendMessage` during a response, so the handler guard is required.
- Commit `8bf70f3`, merge `c3eb13d`.

### Integration gate (wave 3)

- `mise run verify` → exit 0, 546 unit tests, `@smoke` 2 passed. `mise run e2e:all` → 11 passed.
- Port 3100 collided between concurrent workers; each retried without killing any process.

## Wave 3 follow-up (task 6.2) — 2026-11-28

The Codex review of wave 3 (`.sdd/reviews/003-streaming-ui-wave3-codex.md`) returned APPROVE_WITH_NOTES with one LOW finding, adjudicated as standing: the E2E hydration wait read React's private `__reactProps$` key. Fixed with `/sdd-impl 003-streaming-ui 6.2`.

- RED: not applicable as a failing-first test. This is a refactor of a test helper, and the old wait already passed. The behavioral check is the PROVE below.
- GREEN: `waitForHydration` dispatches a cancelable `submit` event on the form and waits until `defaultPrevented` is true. After hydration `handleSubmit` calls `preventDefault()` first and returns on blank input, so the probe sends nothing; before hydration nothing handles the event, and a synthetic event never submits the form natively.
- PROVE: removing `event.preventDefault()` from `handleSubmit` makes the wait time out (`page.waitForFunction: Test timeout of 8000ms exceeded`) in the reload test. `chat.tsx` was restored byte-identical (`cmp`).
- Stability: `chat.spec.ts --repeat-each=5` → 45 passed.
- Second Codex review (`.sdd/reviews/003-streaming-ui-6.2-fix-codex.md`): APPROVE, no findings.
- Gate: `mise run verify` → exit 0, 546 unit tests, `@smoke` 2 passed. `mise run e2e:all` → 11 passed.

## Wave 4 (tasks 5.2, 6.3) — 2026-11-28

### Task 5.2 — Test Evidence

- RED: 5 of the new checks failed (`src/app/api/chat/route.ts must exist`); the `"use client"` scan passed from the start, as the task expects.
- PROVE: 7 breaks in `route.ts` (`"use client"`, a model ID string, `process.env`, a second export `GET`, an extra import, an extra statement, `request.clone()`) each fail the matching check; `route.ts` was restored identical.
- Worker gate: `check`, `typecheck`, `check:model-ids`, `check:secrets` exit 0; `test` 625 passed.
- Commit `4da1f5e`, merge `9337e8e`.

### Task 6.3 — Test Evidence

- RED: `chat.spec.ts` 12 failed, 8 passed against the old `chat.tsx` (Regenerate not found; alert count 0).
- PROVE: 8 breaks in `chat.tsx` (no-op `regenerate()`, no user-message rule, enabled while responding, `ready` only, alert always shown, no `role`, renders `error.message`, never shown) each fail 1 to 7 tests; `chat.tsx` was restored identical.
- Commit `802d3a3`, merge `fb2cfc3`.

### Integration gate (wave 4)

- `mise run verify` → exit 0, 625 unit tests, `@smoke` 2 passed. `mise run e2e:all` → 22 passed.

## Wave 6 (tasks 8, 9.1, 9.2, 10.1) — 2026-11-29

### Task 8 — Test Evidence

- RED: the headings-only guide failed `docs-structure.test.ts` with `3-streaming-ui.md: names no tests/ path for its pass conditions`.
- PROVE: renaming one test path to `chat-streem.test.ts` failed it with `names tests/ paths that do not exist`; the guide was restored identical (`cmp`).
- The guide's two E2E claims were checked after integration: renaming `Stop` to `Cancel` fails `@smoke` (exit 1); renaming `Generating…` keeps `@smoke` green and fails 5 tests in `chat.spec.ts`.
- Commit `6c17fde`, merge `983095f`.

### Task 9.1 — Test Evidence

- RED: N/A (documentation; no new test).
- PROVE: removing `node_modules/next/dist/docs/` from AGENTS.md fails `repo-policy.test.ts` ("keeps the guidance of the removed block"); restored identical.
- README rows were added in Japanese to match the existing README; AGENTS.md is English.
- Commit `23a2d0a`, merge `b1bd981`.

### Task 9.2 — Test Evidence

- RED and PROVE: N/A (no automated test reads steering; checked against `package.json`, `next.config.ts`, and `src/`).
- Also corrected the tech.md Zod note, which said no code imports `zod`; `chat-request.ts` does since stage 3.
- Commit `288a7a3`, merge `b415239`.

### Task 10.1 — Test Evidence

- 103 single-place breaks: 95 failed their target test, 8 stayed green at 5 places, recorded in research.md R-3 ("見つけたこと"): the redundant `strict` layer (P2b, P2c), the hello model ID (caught by `check:model-ids`, HE3b), the guard's prefix match (F3, F3b), the `data:`/`blob:` exemption from stage 1 (F8, F8b), and one ineffective break (H5, replaced by H5b, which fails 50 tests).
- 13 controls stayed green. Every required target in the task text failed its test.
- Three E2E timeouts under load average 8–21 passed on re-run at lower load.
- Commit `fc70826`, merge `fdf773c`.

### Integration gate (wave 6)

- `mise run verify` → exit 0, 627 unit tests, `@smoke` 2 passed; `git status --porcelain` empty afterwards. `mise run e2e:all` → 22 passed.

## Wave 7 (task 10.2) — 2026-11-29

### Task 10.2 — Test Evidence

- RED and PROVE: N/A (verification and recording only; no new test, no code change).
- Online `mise run verify` (API key variables unset, Ollama not listening on 11434) → exit 0, 628 unit tests, `@smoke` 2 passed; `git status --porcelain` empty afterwards. `mise run e2e:all` → 22 passed.
- Offline `mise run verify` (user cut Wi-Fi; `ping 1.1.1.1` → `No route to host`, DNS timed out) → exit 0, same counts. Recorded in research.md R-4.
- Trial and error: the first offline request ran with the network still up (ping replied) and under zsh, where `PIPESTATUS` is undefined. Root cause: the script assumed bash and did not check the cut. Fix: the script now captures the exit code without `PIPESTATUS` and refuses to run verify while ping succeeds.
- Timing: no task report carried a number; this run measured `@smoke` (stage 3) at 790 ms and the slowest stage 3 unit test at 285 ms.

### Ship record (wave 7: task 10.2)

- Review: Codex unavailable (missing `ICA_OPENAI_API_KEY`); fallback `sdd-reviewer` → APPROVE_WITH_NOTES (`.sdd/reviews/003-streaming-ui-10.2.md`). Two MEDIUM and four LOW findings fixed in R-4; adjudication appended to the report.
- Gate after the fixes: `mise run gate` → exit 0, 628 unit tests, `@smoke` 2 passed, `check:model-ids` 0 findings.
