# 007-testing-and-simple-evals — Task-graph sanity review (round 2)

Mode: independent (same subagent, re-review of the round 1 fixes only). Date: 2026-12-06.

## Reviewer's final message (summary)

F1–F12: all RESOLVED. New findings introduced by the fixes:

- N1 LOW — 2.1: "treat a non-array as `[]`" likely yields the same `set:shape` issue; use "wrap as a one-element array" with `{}` input.
- N2 LOW — 2.1: the issue-order mutation needs a field pair whose `EvalSetField` order differs from alphabetical (e.g. `text` + `referenceDate`).
- N3 LOW — 4.1: "show the `EvalSetError` message" vs "show no error message" read as contradictory; scope the latter to the `Unexpected error` path.

Verdict: PASS

## Adjudication

N1–N3 stand (LOW) and were fixed in tasks.md (2.1 Prove and RED (b), 4.1 Done when). No further review round (the rule allows one re-review).
