# 007-testing-and-simple-evals — Traceability

`/sdd-tasks` が骨格を生成し、`/sdd-ship` がテストとコミットの列を埋める。1 つの要件に 1 行。Task 列が空の行は網羅の欠落である。

ID の規約（`~/.claude/sdd/rules/analysis.md`）: `REQ-###` は spec.md の Requirement 番号、`T-#.#` は tasks.md のタスク番号（サブタスクを
持たない major タスクは `T-1` のように番号だけ）。`DES-3.n` は plan.md「Components」の C`n`（DES-3.1 = C1 EvalCases、DES-3.2 = C2
EvalScore、DES-3.3 = C3 EvalRun、DES-3.4 = C4 EvalScript、DES-3.5 = C5 ChildNetworkGuard、DES-3.6 = C6 ProcessCleanup、DES-3.7 = C7
CoverageGate、DES-3.8 = C8 E2EBudget、DES-3.9 = C9 AcceptanceTests、DES-3.10 = C10 StageGuide、DES-3.11 = C11 GovernanceSync）。

**Design 列の正本は tasks.md の `_Traces:_`**（spec 001〜006 と同じ決定）: その要件を持つタスクが触れる設計の和集合を本表が再掲する。
受け入れ基準（1.1 など）ごとの対応は tasks.md の `_Requirements:_`、検証方法は plan.md の「Requirements Traceability」にある。

| Requirement | Design | Task | Test | Commit |
|-------------|--------|------|------|--------|
| REQ-001 | DES-3.2, DES-3.3, DES-3.9 | T-2.2, T-2.4 | `eval-score.test.ts` (T-2.2), `eval-contract.test.ts` (T-2.4) | 79bcddc (T-2.2), b1ab0e7 (T-2.4) |
| REQ-002 | DES-3.1, DES-3.3, DES-3.9 | T-2.1, T-2.3 | `eval-cases.test.ts` (T-2.1), `eval-run.test.ts` (T-2.3) | 3bfce13 (T-2.1), 1359878 (T-2.3) |
| REQ-003 | DES-3.2, DES-3.3, DES-3.9 | T-2.3, T-2.4 | `eval-run.test.ts` (T-2.3), `eval-contract.test.ts` (T-2.4) | 1359878 (T-2.3), b1ab0e7 (T-2.4) |
| REQ-004 | DES-3.4, DES-3.5, DES-3.9, DES-3.10 | T-4.1, T-4.2, T-8.1 | `eval-session.test.ts` (T-4.1), `eval-script.test.ts`, `model-contract.test.ts` (T-4.2), research.md R-1 (T-8.1, 手動の確認) | fb585b1 (T-4.1), d6712ec (T-4.2) |
| REQ-005 | DES-3.4, DES-3.5, DES-3.6, DES-3.9 | T-3.1, T-3.2, T-3.3, T-4.2 | `child-network-guard.test.ts`, `sandbox.test.ts` (T-3.1), `model-choice.test.ts`, `child-network-guard.test.ts` (T-3.2), `model-startup.test.ts` (T-3.3), `eval-script.test.ts` (T-4.2), `sandbox.test.ts` (T-8.3, `readProcessState`) | 1dd3dd1, cc9a3e0 (T-3.1), 2b5a8e8 (T-3.2), ed740d8 (T-3.3), d6712ec (T-4.2), c63f174 (T-8.3) |
| REQ-006 | DES-3.7, DES-3.8, DES-3.9 | T-5.1, T-5.3, T-8.2, T-8.3 | `gate-self-check.test.ts`, `sandbox.test.ts` (T-5.1), `gate-values.test.ts` (T-5.3), research.md R-3, R-4 (T-8.2, T-8.3) | ffc2ff0 (T-5.1), 6e5e2b3 (T-5.3), c63f174 (T-8.3) |
| REQ-007 | DES-3.7, DES-3.8, DES-3.9 | T-5.2, T-5.3, T-8.2 | `gate-self-check.test.ts`, `sandbox.test.ts` (T-5.2), `gate-values.test.ts` (T-5.3), research.md R-3 (T-8.2) | 6f7a5ec (T-5.2), 6e5e2b3 (T-5.3) |
| REQ-008 | DES-3.1, DES-3.2, DES-3.3, DES-3.4, DES-3.5, DES-3.7, DES-3.8, DES-3.9 | T-2.1, T-2.2, T-2.3, T-2.4, T-3.1, T-4.1, T-5.1, T-5.3, T-8.3 | `eval-cases.test.ts` (T-2.1), `eval-score.test.ts` (T-2.2), `eval-run.test.ts` (T-2.3), `child-network-guard.test.ts` (T-3.1), `eval-contract.test.ts` (T-2.4), `eval-session.test.ts` (T-4.1), `gate-values.test.ts` (T-5.3), research.md R-4 (T-8.3) | 3bfce13, 79bcddc, 1dd3dd1, cc9a3e0, 1359878 (T-2.3), b1ab0e7 (T-2.4), fb585b1 (T-4.1), 6e5e2b3 (T-5.3) |
| REQ-009 | DES-3.1, DES-3.2, DES-3.3, DES-3.4, DES-3.5, DES-3.9 | T-2.1, T-2.2, T-2.3, T-4.1, T-4.2, T-8.2 | `eval-cases.test.ts` (T-2.1), `eval-score.test.ts` (T-2.2), `eval-run.test.ts` (T-2.3), `eval-session.test.ts` (T-4.1), `eval-script.test.ts` (T-4.2), research.md R-3 (T-8.2) | 3bfce13 (T-2.1), 79bcddc (T-2.2), 1359878 (T-2.3), fb585b1 (T-4.1), d6712ec (T-4.2) |
| REQ-010 | DES-3.4, DES-3.10 | T-6, T-8.1 | `docs-structure.test.ts` (T-6), research.md R-1 (T-8.1, 手動の確認) | 57bc1ce (T-6) |
| REQ-011 | DES-3.7, DES-3.9, DES-3.11 | T-1, T-7.1, T-7.2, T-7.3 | `repo-policy.test.ts` (T-1), `docs-structure.test.ts` (T-7.2), `check:model-ids` (T-7.1 to T-7.3) | 6002e76 (T-1), a0e6a93 (T-7.1), e2c1f32 (T-7.2), b458c84 (T-7.3) |

## Gaps

- None. 65 の受け入れ基準のすべてが、少なくとも 1 つのリーフタスクの `_Requirements:_` にある（2026-12-05 の `/sdd-tasks`、
  `python3 -I validate_tasks.py tasks.md plan.md` → `requirements: 65 total, covered by leaf tasks 65`）。要件を持たないタスクは無い。
- 文の質を確かめる受け入れ基準（10.2〜10.5・10.7 の解説の中身、11.2〜11.5 の統治文書）は、テストではなく `/sdd-ship` の敵対的
  レビューで確かめる（tasks.md のタスク 6・7.x の `_Prove:_ none` の理由）。
- 記録だけのタスク（8.1〜8.3）のコミットは、research.md・tasks.md・traceability.md・pdca/do.md の `docs(spec)` のコミット（波 10 の ship）。
  8.3 の取り直しで見つかった `ps` の問題の修正は `c63f174`（テストの変更）。
