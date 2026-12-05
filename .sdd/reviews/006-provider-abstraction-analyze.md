# 006-provider-abstraction — /sdd-analyze

Date: 2026-12-05. Mode: inline (read-only), after `/sdd-tasks`. Artifacts: spec.md, plan.md, tasks.md, traceability.md,
`.sdd/memory/constitution.md`.

## Executive Summary

CRITICAL 0 · HIGH 0 · MEDIUM 1 · LOW 4. Coverage 63/63 acceptance criteria (100%), no orphan tasks. Constitution: no MUST
violation; principle 4 (test first) was tightened during the `/sdd-tasks` task-graph review (the `model.ts` contract checks
moved into task 2.1's RED, the `model-startup.ts` `server-only` check into task 3.1's RED).

Task-graph sanity review (`/sdd-tasks` Step 4.5): the independent reviewer did not report within an hour and was stopped; the
review ran inline. Round 1 `NEEDS_FIXES` (R-1 free-port method undefined, R-2 contract checks written after their code), round 2
`PASS`.

## Findings

| ID | Severity | Pass | Artifact | Finding | Fix |
|----|----------|------|----------|---------|-----|
| A-1 | MEDIUM | G | plan.md:163, plan.md:467 | plan puts the 5.1 check for C3 (`model-startup.ts`) in `model-contract.test.ts`; tasks.md 3.1 puts it in `model-startup.test.ts` (so that it is written before the code, constitution 4) | Sync plan C7 and the 5.1 traceability row to the task placement |
| A-2 | LOW | D | tasks.md 2.3, 5.2 | The repository-wide scans (2.3 (4)–(6), 5.2 (8)–(9)) start green against the repository; their RED is the fixture and the mutations | None (guards, as in stages 4 and 5; recorded in the tasks' RED text) |
| A-3 | LOW | F | tasks.md 2.1, 2.2 | Wave 2's commit builds cloud models with `{ apiKey }` only; the fixed `baseURL` lands in wave 3 | None (one PR; no release between waves) |
| A-4 | LOW | A | tasks.md 5.2 (9) | The cross-entry import check overlaps the per-entry shape checks in 4.1, 4.3, 4.4 | None (plan C7 names it; it catches a fifth entry) |
| A-5 | LOW | C | plan.md ADR-5 | No test asserts that the Next.js 500 for a runtime `.env.local` change carries no value; it relies on 2.6 (the message holds names only) | None (out of the verify scope; the guide says to restart) |

## Coverage

Requirements covered 63/63 (100%). Unmapped: none. Orphan tasks: none. traceability.md rows match the tasks' `_Traces:_`.

## Next actions

`/sdd-remediate 006-provider-abstraction --threshold medium` for A-1.

## Remediation (round 1)

| ID | Severity | File changed | How verified | After |
|----|----------|--------------|--------------|-------|
| A-1 | MEDIUM | plan.md (C7, Requirements Traceability 5.1) | grep: plan and tasks.md 3.1 both name `model-startup.test.ts` for the `model-startup.ts` check | resolved |

Re-run of the analysis after the fix: CRITICAL 0 · HIGH 0 · MEDIUM 0 · LOW 4 (A-2 to A-5, below the threshold).
