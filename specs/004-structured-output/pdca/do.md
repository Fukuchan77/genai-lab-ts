# 004-structured-output — PDCA Do

## Wave 1 (tasks 1, 2.1) — 2026-11-29

Each task ran in its own worktree (`sdd-fleet-worker`) and was merged with `--no-ff` (`b63c024`, `6f63a66`). Task 2.1 was the wave's E2E runner (`mise run verify`); task 1 ran the five non-E2E steps. The integration gate (`mise run verify` on `6f63a66`: 21 files, 657 unit tests, `@smoke` 2 passed) was run on the merged result.

### Task 1 — Test Evidence

- RED: with a clean fixture (no forbidden names), (a) failed `expected [] to deeply equal [ { …(3) }, { …(3) } ]` (array mismatch, not ENOENT). (b)–(d) green from the start, as the task block predicts.
- GREEN: names written on fixture lines 5 and 6; `forbidden-apis.test.ts` + `chat-contract.test.ts` 136 passed.
- PROVE: removing the `tests/fixtures/` exclusion fails (b) with `tests/fixtures/forbidden-apis/uses-forbidden-api.txt:5 generateObject` / `:6 streamObject` (5.1, 5.2); excluding `src/` fails (d) `the scan must reach src: expected [ …(31) ] to include 'src/lib/ai/basics.ts'`. Restored (`cmp`).
- 5.4: `mise run test` lists `✓ tests/unit/forbidden-apis.test.ts (4 tests) 19ms`. Slowest test 4–5 ms.
- Commit: `cabcab6`.

### Task 2.1 — Test Evidence

- RED: both new test files failed to load, `Cannot find package '@/lib/ai/extract-task'` (module not yet written); 0 tests collected.
- GREEN: `extract-task.test.ts` 12 tests, `extract-task-contract.test.ts` 13 tests; `mise run verify` exit 0 (653 tests at the branch, `@smoke` 2).
- PROVE (19 mutations, restored and diffed): free text in the system text (1.5), `new Date()` in the system text (1.7), no `Output.object` (1.4, 5.5), `?? 0` on tokens (2.2), `title.trim()` (2.1), `...config` spread (1.2), SDK usage returned (2.2, 2.3), a tool offered (1.4), no `server-only` (1.9), import of `./ollama.ts` (1.1), reordered `TASK_FIELDS`, `Task` as an interface (2.9), enum and schema field removal; type-level: required `maxRetries`, index signature, optional `text`, string model (TS2741 / TS2578 / TS2345).
- Survivor: `z.object` instead of `z.strictObject` (2.6) — classified (a) closed later: task 2.3 tests the extra-key rejection through the SDK; task 8.1 lists this mutation. `additionalProperties: false` is emitted by Zod for plain `z.object` too, so 1.4 cannot catch it.
- Timing: slowest mock-only test 17 ms; child-process tests 250 ms and 123 ms.
- Commit: `b39e65a` (one commit: the pre-commit typecheck rejects a tests-only commit; test-first is shown by the RED above).
