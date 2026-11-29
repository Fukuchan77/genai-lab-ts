# 004-structured-output — Task-graph sanity review (round 1)

- Date: 2026-11-29
- Mode: independent (fresh `sdd-reviewer` subagent, given file paths only)
- Verdict: NEEDS_FIXES

| ID | Severity | Task | Finding | Resolution |
|----|----------|------|---------|------------|
| S1 | HIGH | 4 | 6.3 asked the script test to assert the absence of the two stage-3 marks; writing them in a test breaks `chat-contract.test.ts:116` | Dropped; the chat-contract scan covers `scripts/`. Convention now names where the marks may appear |
| S2 | MEDIUM | 4 | "no child processes, 1000 ms" contradicted the copied `hello-task.test.ts:537` pattern (mise, git) | Split describes: text checks 1000 ms; mise/git (6.8, 6.9) and AST (6.7) 120_000 ms |
| S3 | LOW | 2.1 | Larger than 1-3 h and not in the large-task list | Added to the list (seam already written) |
| S4 | LOW | 1 | RED would fail on ENOENT, not on an assertion | Start from a clean fixture file; RED is the array mismatch |
| S5 | LOW | 4, 2.4 | Script import list missed `CallFailedError`; 401 case did not count requests (7.5) | `arrayContaining` with the basics import; `doGenerateCalls.length` for 503 and 401 |
| S6 | LOW | 8.1 | Tests added to close survivors could need a new file outside the boundary | (a) tests go into the four existing files |
