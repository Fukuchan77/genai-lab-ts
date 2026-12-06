# 007-testing-and-simple-evals — /sdd-analyze

Date: 2026-12-06. Mode: inline (read-only), after `/sdd-tasks`. Artifacts: spec.md, plan.md, tasks.md, traceability.md,
`.sdd/memory/constitution.md`.

## Executive Summary

CRITICAL 0 · HIGH 0 · MEDIUM 1 · LOW 4. Coverage 65/65 acceptance criteria (100%), no orphan tasks. Constitution: no MUST
violation. The constitution's two TODOs (BRANCH_COVERAGE, E2E_BUDGET) are open by design until task 7.1 amends it to 1.2.0.

Task-graph sanity review (`/sdd-tasks` Step 4.5, independent): round 1 `NEEDS_FIXES` (3 MEDIUM, 9 LOW: mutations that would not
turn their test red, scan scope, `env` semantics), round 2 `PASS` with 3 LOW, all fixed. Records:
`007-testing-and-simple-evals-tasks-sanity.md`, `-tasks-sanity-r2.md`.

## Findings

| ID | Severity | Pass | Artifact | Finding | Fix |
|----|----------|------|----------|---------|-----|
| G-1 | MEDIUM | G | plan.md C9 `eval-contract.test.ts`, plan.md Interfaces `eval-run.ts` | tasks.md 2.4 matches `Date` as a whole word, allows `dueDate`/`referenceDate`, and limits the single `extractTask` call to the three eval files; plan still says "no `Date`" and "`extractTask` is called in one place" without scope, which the current tree (`scripts/extract-task.ts`) and the field names contradict | Sync plan C9 and the `eval-run.ts` contract line to the task wording |
| G-2 | LOW | G | plan.md Interfaces (子プロセスの遮断) | tasks.md 3.1 fixes `runGuardedNode`'s `env` as a replacement (callers pass `{ ...isolatedEnv(), ... }`); plan only said "default `isolatedEnv()`" | Sync plan (cheap; applied with G-1) |
| D-1 | LOW | D | tasks.md 2.4, 5.3 | The two scan tests start green against code written in earlier tasks (principle 4); their RED is the per-claim mutations | None (same as stages 4–6; recorded in the tasks' RED text) |
| F-1 | LOW | F | spec 5.1 vs plan C5 | spec requires blocking non-loopback destinations and the Ollama port; plan blocks every destination, loopback included | None (a superset of the spec; children that need loopback, `next dev`, get no preload) |
| C-1 | LOW | C | tasks.md 3.3 | The grandchild test's `finally` → `running.stop()` change has no mutation of its own (`onTestFinished` also calls the memoised `stop()`) | None (covered by the group-signal claims and ADR-9; reason recorded in 3.3) |

## Coverage

Requirements covered 65/65 (100%; `python3 -I validate_tasks.py tasks.md plan.md`). Unmapped: none. Orphan tasks: none.
traceability.md rows match the tasks' `_Traces:_`.

## Remediation (round 1, threshold medium)

| ID | Severity | File changed | How verified | After |
|----|----------|--------------|--------------|-------|
| G-1 | MEDIUM | plan.md (C9 `eval-contract.test.ts`, `eval-run.ts` contract line) | grep: plan.md and tasks.md both carry "評価の 3 つのファイルの中で" and the `dueDate`・`referenceDate` allowance | resolved |
| G-2 | LOW | plan.md (子プロセスの遮断) | grep: plan.md and tasks.md both carry `{ ...isolatedEnv(), ... }` | resolved |

Re-run of the analysis after the fix: CRITICAL 0 · HIGH 0 · MEDIUM 0 · LOW 3 (D-1, F-1, C-1, below the threshold).
