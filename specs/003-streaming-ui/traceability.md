# 003-streaming-ui — Traceability

`/sdd-tasks` が骨格を生成し、`/sdd-ship` がテストとコミットの列を埋める。1 つの要件に 1 行。
Task 列が空の行は網羅の欠落である。

ID の規約（`~/.claude/sdd/rules/analysis.md`）: `REQ-###` は spec.md の Requirement 番号、`T-#.#` は
tasks.md のタスク番号（サブタスクを持たない major タスクは `T-2` のように番号だけ）。`DES-#.#` は plan.md の
見出しに ID として書いてある。

- `DES-3.n` — plan.md「Components」の C`n`（DES-3.1 = C1 DependencyDeclaration、DES-3.2 = C2 OllamaModel、
  DES-3.3 = C3 ChatRequestSchema、DES-3.4 = C4 StreamChat、DES-3.5 = C5 ChatRoute、DES-3.6 = C6 ChatScreen、
  DES-3.7 = C7 TasksAndCI、DES-3.8 = C8 AcceptanceTests、DES-3.9 = C9 StageGuide、DES-3.10 = C10 GovernanceSync）

**Design 列の正本は tasks.md の `_Traces:_`**（spec 001・002 と同じ決定）: その要件を持つタスクが触れる設計の
和集合を本表が再掲する。plan.md の各 C 節の `Requirements:` は「設計上の所有者」という別の観点で、本表とは
一致しない。DES ID で影響範囲を引くときは、tasks.md の `_Traces:_` を使う。

受け入れ基準（1.1 など）ごとの対応は tasks.md の `_Requirements:_`、検証方法は plan.md の
「Requirements Traceability」にある。

| Requirement | Design | Task | Test | Commit |
|-------------|--------|------|------|--------|
| REQ-001 | DES-3.2, DES-3.3, DES-3.4, DES-3.8 | T-3, T-4.1 | chat-contract.test.ts（7.2・7.1 の構文検査）、chat-stream.test.ts | a6caf5c, 7e26398 |
| REQ-002 | DES-3.3, DES-3.4, DES-3.5, DES-3.6, DES-3.8, DES-3.9, DES-3.10 | T-4.1, T-4.2, T-5.2, T-7 | chat-stream.test.ts、chat-contract.test.ts（ルートの形 7.1・7.3） | 7e26398, 4da1f5e |
| REQ-003 | DES-3.3, DES-3.4, DES-3.5, DES-3.6, DES-3.8 | T-4.2, T-5.2, T-6.1, T-6.2 | chat-contract.test.ts（ルートの形、`"use client"` の走査 3.8）、chat-streaming.smoke.spec.ts | dfd1128, 4da1f5e |
| REQ-004 | DES-3.3, DES-3.4, DES-3.5, DES-3.6, DES-3.8, DES-3.9, DES-3.10 | T-4.1, T-4.2, T-5.2, T-6.1, T-6.2, T-6.3, T-7 | chat-stream.test.ts、chat-streaming.smoke.spec.ts、chat-contract.test.ts、chat.spec.ts（4.3） | 7e26398, dfd1128, 4da1f5e, 802d3a3 |
| REQ-005 | DES-3.3, DES-3.4, DES-3.6, DES-3.8 | T-4.2, T-6.3 | chat.spec.ts（5.1〜5.4） | 802d3a3 |
| REQ-006 | DES-3.3, DES-3.4, DES-3.6, DES-3.8 | T-4.1, T-6.3 | chat-stream.test.ts、chat.spec.ts（6.1〜6.3・6.6） | 7e26398, 802d3a3 |
| REQ-007 | DES-3.2, DES-3.5, DES-3.6, DES-3.7, DES-3.8, DES-3.9, DES-3.10 | T-2, T-3, T-5.1, T-5.2, T-7, T-8, T-10.2 | gate-self-check (f-1)〜(f-4)、chat-contract.test.ts、repo-policy.test.ts、chat-streaming.smoke.spec.ts、docs-structure.test.ts（9.6）、research.md R-4（7.7: Ollama なしで verify と `e2e:all` が緑） | 8737713, 76f9468, a6caf5c, dfd1128, 4da1f5e, 6c17fde, b2c54ea |
| REQ-008 | DES-3.2, DES-3.3, DES-3.4, DES-3.6, DES-3.7, DES-3.8, DES-3.10 | T-2, T-3, T-4.1, T-4.2, T-5.1, T-6.1, T-6.2, T-6.3, T-10.1, T-10.2 | gate-self-check (f-1)〜(f-5)、chat-contract.test.ts、chat-stream.test.ts、chat-streaming.smoke.spec.ts、chat.spec.ts、research.md R-2・R-3（非空虚の記録）、R-4（接続時と切断時の verify、`e2e:all`、作業ツリー） | 8737713, 76f9468, a6caf5c, 7e26398, dfd1128, 4da1f5e, 802d3a3, fc70826, b2c54ea |
| REQ-009 | DES-3.9 | T-8 | docs-structure.test.ts（9.1・9.6・9.7）。9.2〜9.5・9.8 は `/sdd-ship` のレビューで照合（.sdd/reviews/003-streaming-ui-wave6-review.md） | 6c17fde |
| REQ-010 | DES-3.1, DES-3.6, DES-3.8, DES-3.10 | T-1.1, T-1.2, T-9.1, T-9.2, T-10.2 | repo-policy.test.ts（10.2・10.3・10.4・AGENTS.md の検査）、docs-structure.test.ts（README の setup）、research.md R-6（Tailwind の CSS 生成の実行記録）、R-4（10.6: `check:model-ids` 0 件）。10.7・10.8 は `/sdd-ship` のレビューで照合 | a50b39d, 3e53ed1, 23a2d0a, 288a7a3, b2c54ea |

## Gaps

- None. 要件 10 件・受け入れ基準 72 件のすべてが 1 つ以上のタスクを持ち、要件を持たないタスクはない。
- 注記: 8.9（テストを先に書き RED を記録する）は全タスクの規約（tasks.md「規約」）で守り、記録のまとめを T-10.1 が
  持つ。9.2〜9.5・9.8 と 10.5・10.7・10.8 は自動テストでなく `/sdd-ship` のレビューで照合する（plan.md
  「Requirements Traceability」）。
