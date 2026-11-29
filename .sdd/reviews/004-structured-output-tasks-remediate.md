# 004-structured-output — /sdd-remediate (tasks segment, threshold medium)

- Date: 2026-11-29
- Trigger: the tasks-segment `/sdd-analyze` first ran without reading `004-structured-output-plan-review.md`
  (round 1, GO on condition). That report's HIGH and four of its MEDIUM findings were still open in plan.md and
  carried into tasks.md. Analyze result corrected to HIGH 1 / MEDIUM 4 and remediated here.

| ID | Sev | Class | Files changed | How verified |
|----|-----|-------|---------------|--------------|
| H1 empty non-`stop` reply → `NoOutputGeneratedError` sent to `toCallFailedError` | HIGH | Apply (spec 3.1) | plan.md (flowchart, C4, Error Handling), research.md (I-2b, ADR-3), tasks.md 2.3, 2.4, 8.1 | Re-probed with `MockLanguageModelV4` (`length`/`content-filter` empty → `NoOutputGeneratedError` on `result.output`) |
| M1 3.3 wording contradicts the ADR-6 test (2 requests) | MEDIUM | Apply (ADR-6 approved with design) | spec.md 3.3, 7.4; plan.md note | grep: no remaining "regardless, exactly once" wording outside Clarifications |
| M2 forbidden-API scan can pass vacuously | MEDIUM | Apply | plan.md C5; tasks.md 1 (d), 8.1 | Reach check names files that exist on `main` at wave 1 |
| M4 `README.md` missing from File Structure Plan | MEDIUM | Apply (stage 2/3 precedent) | plan.md C9, FSP; tasks.md 7, 7.1, wave table | Boundary check: every path in FSP |
| M5 `TASK_FIELDS` duplicates the schema keys | MEDIUM | Apply | plan.md C3; tasks.md 2.1, 8.1 | Contract test against `Object.keys(TASK_SCHEMA.shape)` |
| M3 1.7 vacuous check | MEDIUM | already fixed in plan.md before this run (two system times) | — | tasks.md 2.1 uses `vi.setSystemTime` with two dates |

Also applied (LOW, cheap): `toolChoice` note (research I-2b, task 2.1), `override readonly name = ...` and `isTaskField`
guard (plan Interfaces, tasks 2.2, 2.3), chat round trip after the ADR-7 change (task 5 (d)).

## Re-verification

- Structure check: 66/66 criteria mapped, every boundary path in the File Structure Plan, no forward dependency.
- `/sdd-analyze` (inline, re-run, this time including the plan review): CRITICAL 0 / HIGH 0 / MEDIUM 0.

## Below threshold (left for the user)

- `__proto__` as an extra key is `unparsable` (SDK secure JSON parse), not `schema-mismatch`: not recorded yet.
- `shape` violation value is not in a Clarification.
- The scan reads gitignored files (`readdirSync`), unlike `check:model-ids` (git ls-files).
- `docs-structure.test.ts` does not check one test path per pass condition (8.5): review item.
- Whether Ollama accepts the date `pattern` in the JSON schema: checked by task 5 (a).
- `z.iso.date()` accepts year `0000`.
- Analyze L1 (8.2 needs the user to disconnect the network), L2 (how `maxRetries: 0` is observed), L3 (task 1 scan green by nature).
