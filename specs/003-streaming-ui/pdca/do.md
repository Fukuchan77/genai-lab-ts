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
