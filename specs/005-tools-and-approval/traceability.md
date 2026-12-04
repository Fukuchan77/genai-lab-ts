# 005-tools-and-approval — Traceability

`/sdd-tasks` が骨格を生成し、`/sdd-ship` がテストとコミットの列を埋める。1 つの要件に 1 行。Task 列が空の行は網羅の欠落である。

ID の規約（`~/.claude/sdd/rules/analysis.md`）: `REQ-###` は spec.md の Requirement 番号、`T-#.#` は tasks.md のタスク番号（サブタスクを
持たない major タスクは `T-2` のように番号だけ）。`DES-3.n` は plan.md「Components」の C`n`（DES-3.1 = C1 TaskStore、DES-3.2 = C2
AgentTools、DES-3.3 = C3 GuardedAgent、DES-3.4 = C4 RepoScans、DES-3.5 = C5 AgentScript、DES-3.6 = C6 AcceptanceTests、DES-3.7 = C7
StageGuide、DES-3.8 = C8 GovernanceSync）。

**Design 列の正本は tasks.md の `_Traces:_`**（spec 001〜004 と同じ決定）: その要件を持つタスクが触れる設計の和集合を本表が再掲する。
受け入れ基準（1.1 など）ごとの対応は tasks.md の `_Requirements:_`、検証方法は plan.md の「Requirements Traceability」にある。

| Requirement | Design | Task | Test | Commit |
|-------------|--------|------|------|--------|
| REQ-001 | DES-3.2, DES-3.3, DES-3.4, DES-3.6 | T-3.1, T-3.2, T-3.4, T-9.1 | T-3.1: tests/unit/agent-contract.test.ts, tests/unit/agent-stop.test.ts; T-3.2: tests/unit/agent-approval.test.ts; T-3.4: tests/unit/agent-stop.test.ts, tests/unit/agent-contract.test.ts; T-9.1: tests/unit/agent-approval.test.ts, tests/unit/agent-stop.test.ts | T-3.1: 97a7d15; T-3.2: 7af065d; T-3.4: 1bc7b5a; T-9.1: 1d2bd1c |
| REQ-002 | DES-3.1, DES-3.2, DES-3.3, DES-3.4, DES-3.6 | T-2, T-3.1, T-3.2, T-9.2 | T-2: tests/unit/task-store.test.ts; T-3.1: tests/unit/agent-contract.test.ts, tests/unit/agent-stop.test.ts; T-3.2: tests/unit/agent-approval.test.ts; T-9.2: tests/unit/task-store.test.ts, tests/unit/agent-script.test.ts, tests/unit/agent-session.test.ts, tests/unit/agent-scans.test.ts | T-2: d4b75f2; T-3.1: 97a7d15; T-3.2: 7af065d; T-9.2: 64598b6 |
| REQ-003 | DES-3.2, DES-3.3, DES-3.6 | T-3.2, T-3.3, T-9.1 | T-3.2: tests/unit/agent-approval.test.ts; T-3.3: tests/unit/agent-approval.test.ts; T-9.1: tests/unit/agent-approval.test.ts, tests/unit/agent-stop.test.ts | T-3.2: 7af065d; T-3.3: 9ed79c8; T-9.1: 1d2bd1c |
| REQ-004 | DES-3.3, DES-3.6 | T-3.3, T-9.1 | T-3.3: tests/unit/agent-approval.test.ts; T-9.1: tests/unit/agent-approval.test.ts, tests/unit/agent-stop.test.ts | T-3.3: 9ed79c8; T-9.1: 1d2bd1c |
| REQ-005 | DES-3.2, DES-3.3, DES-3.6 | T-3.2, T-3.4, T-9.1 | T-3.2: tests/unit/agent-approval.test.ts; T-3.4: tests/unit/agent-stop.test.ts; T-9.1: tests/unit/agent-approval.test.ts, tests/unit/agent-stop.test.ts | T-3.2: 7af065d; T-3.4: 1bc7b5a; T-9.1: 1d2bd1c |
| REQ-006 | DES-3.3, DES-3.4, DES-3.6 | T-3.1, T-3.4, T-9.1 | T-3.1: tests/unit/agent-contract.test.ts, tests/unit/agent-stop.test.ts; T-3.4: tests/unit/agent-stop.test.ts; T-9.1: tests/unit/agent-approval.test.ts, tests/unit/agent-stop.test.ts | T-3.1: 97a7d15; T-3.4: 1bc7b5a; T-9.1: 1d2bd1c |
| REQ-007 | DES-3.2, DES-3.3, DES-3.4, DES-3.6 | T-1.2, T-3.2 | T-1.2: tests/unit/agent-scans.test.ts; T-3.2: tests/unit/agent-approval.test.ts | T-1.2: f57d460; T-3.2: 7af065d |
| REQ-008 | DES-3.3, DES-3.4, DES-3.6 | T-1.1, T-1.2, T-3.1, T-9.2 | T-1.1: tests/unit/forbidden-apis.test.ts; T-1.2: tests/unit/agent-scans.test.ts; T-3.1: tests/unit/agent-contract.test.ts, tests/unit/agent-stop.test.ts; T-9.2: tests/unit/task-store.test.ts, tests/unit/agent-script.test.ts, tests/unit/agent-session.test.ts, tests/unit/agent-scans.test.ts | T-1.1: e3cc578; T-1.2: f57d460; T-3.1: 97a7d15; T-9.2: 64598b6 |
| REQ-009 | DES-3.5, DES-3.6, DES-3.8 | T-4.1, T-4.2, T-4.3, T-5, T-9.2 | T-4.1: tests/unit/agent-session.test.ts; T-4.2: tests/unit/agent-script.test.ts; T-4.3: tests/unit/agent-session.test.ts; T-5: manual (research.md R-1); T-9.2: tests/unit/task-store.test.ts, tests/unit/agent-script.test.ts, tests/unit/agent-session.test.ts, tests/unit/agent-scans.test.ts | T-4.1: cb9f814; T-4.2: 0dda1a4; T-4.3: 43f16c4; T-5: 2b6bcf0; T-9.2: 64598b6 |
| REQ-010 | DES-3.1, DES-3.2, DES-3.3, DES-3.4, DES-3.5, DES-3.6, DES-3.8 | T-1.2, T-2, T-3.1, T-3.2, T-3.3, T-3.4, T-4.1, T-4.2, T-8.1, T-8.2, T-9.1, T-9.2, T-9.4 | T-1.2: tests/unit/agent-scans.test.ts; T-2: tests/unit/task-store.test.ts; T-3.1: tests/unit/agent-contract.test.ts, tests/unit/agent-stop.test.ts; T-3.2: tests/unit/agent-approval.test.ts; T-3.3: tests/unit/agent-approval.test.ts; T-3.4: tests/unit/agent-stop.test.ts; T-4.1: tests/unit/agent-session.test.ts; T-4.2: tests/unit/agent-script.test.ts; T-8.1: research.md R-2, R-3 (mutation); T-9.1: tests/unit/agent-approval.test.ts, tests/unit/agent-stop.test.ts; T-9.2: tests/unit/task-store.test.ts, tests/unit/agent-script.test.ts, tests/unit/agent-session.test.ts, tests/unit/agent-scans.test.ts; T-8.2: research.md R-4 (offline verify); T-9.4: research.md R-2, R-3 | T-1.2: f57d460; T-2: d4b75f2; T-3.1: 97a7d15; T-3.2: 7af065d; T-3.3: 9ed79c8; T-3.4: 1bc7b5a; T-4.1: cb9f814; T-4.2: 0dda1a4; T-8.1: 8056eca; T-8.2: 8b28dab; T-9.1: 1d2bd1c; T-9.2: 64598b6; T-9.4: a0ba412 |
| REQ-011 | DES-3.7 | T-6, T-9.3 | T-6: tests/unit/docs-structure.test.ts; T-9.3: tests/unit/docs-structure.test.ts | T-6: 928e232; T-9.3: 9b2da83 |
| REQ-012 | DES-3.3, DES-3.4, DES-3.5, DES-3.6, DES-3.8 | T-3.1, T-5, T-7.1, T-7.2, T-8.2, T-9.3 | T-3.1: tests/unit/agent-contract.test.ts, tests/unit/agent-stop.test.ts; T-5: manual (research.md R-1); T-7.1: N/A (prose; check:model-ids); T-7.2: N/A (prose); T-8.2: research.md R-4 (deps, check:model-ids, chat-contract); T-9.3: tests/unit/docs-structure.test.ts | T-3.1: 97a7d15; T-5: 2b6bcf0; T-7.1: ecfbb35; T-7.2: 6e2b425; T-8.2: 8b28dab; T-9.3: 9b2da83 |

## Gaps

- 要件のないタスク: なし（すべてのタスクが `_Requirements:_` を持つ）。
- タスクのない要件: なし（受け入れ基準 93 件すべてがいずれかのタスクの `_Requirements:_` に現れる）。
- Test と Commit が未記入の行: なし。T-8.2 は最終の確認なので Test は research.md R-4。T-7.1・T-7.2 は散文なので Test は N/A。T-9.1〜T-9.4 はウェーブ 7 の出荷の NO-GO を受けて
  ユーザーの判断で足した Convergence のタスク（2026-12-04）。T-5 は手動の確認なので Test は
  research.md R-1、Commit は R-1 を記録したコミット。T-4.3 はタスク 5 の R-1 で見つけた 9.3 との不一致を、ユーザーの判断で足したタスク。
