# 004-structured-output — Traceability

`/sdd-tasks` が骨格を生成し、`/sdd-ship` がテストとコミットの列を埋める。1 つの要件に 1 行。
Task 列が空の行は網羅の欠落である。

ID の規約（`~/.claude/sdd/rules/analysis.md`）: `REQ-###` は spec.md の Requirement 番号、`T-#.#` は
tasks.md のタスク番号（サブタスクを持たない major タスクは `T-1` のように番号だけ）。`DES-#.#` は plan.md の
「Components」の見出しの順に振る。

- `DES-3.n` — plan.md「Components」の C`n`（DES-3.1 = C1 BasicsReuse、DES-3.2 = C2 OllamaStructuredOutputs、
  DES-3.3 = C3 TaskSchema、DES-3.4 = C4 ExtractTask、DES-3.5 = C5 ForbiddenApiScan、DES-3.6 = C6 ExtractScript、
  DES-3.7 = C7 AcceptanceTests、DES-3.8 = C8 StageGuide、DES-3.9 = C9 GovernanceSync）

**Design 列の正本は tasks.md の `_Traces:_`**（spec 001〜003 と同じ決定）: その要件を持つタスクが触れる設計の
和集合を本表が再掲する。plan.md の各 C 節の `Requirements:` は「設計上の所有者」という別の観点で、本表とは
一致しない。DES ID で影響範囲を引くときは、tasks.md の `_Traces:_` を使う。

受け入れ基準（1.1 など）ごとの対応は tasks.md の `_Requirements:_`、検証方法は plan.md の
「Requirements Traceability」にある。

| Requirement | Design | Task | Test | Commit |
|-------------|--------|------|------|--------|
| REQ-001 | DES-3.1, DES-3.3, DES-3.4, DES-3.7 | T-2.1, T-2.2, T-2.4 | extract-task.test.ts（1.2・1.4〜1.8）、extract-task-contract.test.ts（1.1・1.3・1.9） | b39e65a, 0098897, 98bd110 |
| REQ-002 | DES-3.3, DES-3.4, DES-3.7 | T-2.1, T-2.3 | extract-task.test.ts（2.1〜2.3、2.4〜2.8 の受け入れと拒否）、extract-task-contract.test.ts（2.9） | b39e65a, dd38b3e |
| REQ-003 | DES-3.1, DES-3.3, DES-3.4, DES-3.7 | T-2.3, T-2.4 | extract-task.test.ts（3.1〜3.7） | dd38b3e, 98bd110 |
| REQ-004 | DES-3.4, DES-3.7 | T-2.2 | extract-task.test.ts（4.1〜4.4。4.4 は `cause` とエラーの `inspect` も確かめる） | 0098897, a0f78e6 |
| REQ-005 | DES-3.3, DES-3.4, DES-3.5, DES-3.7 | T-1, T-2.1 | forbidden-apis.test.ts（5.1〜5.3）、extract-task-contract.test.ts（5.5 の `Output.object`） | cabcab6, c11ff91, b39e65a |
| REQ-006 | DES-3.2, DES-3.6, DES-3.7, DES-3.9 | T-3, T-4, T-5 | extract-task-contract.test.ts（6.1 の `supportsStructuredOutputs`）、extract-task-script.test.ts（6.2〜6.9）、手動の確認（6.1・6.4・6.5・6.6。research.md R-1） | 765f08f, 5be3ceb, 039ac7d |
| REQ-007 | DES-3.1, DES-3.2, DES-3.3, DES-3.4, DES-3.5, DES-3.6, DES-3.7, DES-3.9 | T-1, T-2.1, T-2.2, T-2.3, T-2.4, T-3, T-4, T-8.1, T-8.2 | forbidden-apis.test.ts、extract-task.test.ts（7.5 の設定の拒否を含む）、extract-task-contract.test.ts（7.1・7.2・7.6・7.8 の一部。残りは波 4 以降）、extract-task.test.ts（7.3〜7.5）、extract-task-script.test.ts（7.10）、`mise run verify` のオフラインと接続（7.7。research.md R-4） | cabcab6, c11ff91, b39e65a, 0098897, 765f08f, dd38b3e, 98bd110, 5be3ceb, ae376bd, 7e8752c |
| REQ-008 | DES-3.8 | T-6 | docs-structure.test.ts（8.1・8.5。8.2〜8.4・8.6 の散文はレビューで確かめる） | a5bbfca |
| REQ-009 | DES-3.2, DES-3.6, DES-3.7, DES-3.9 | T-3, T-5, T-7.1, T-7.2, T-8.2 | extract-task-contract.test.ts と chat-contract.test.ts・chat-stream.test.ts・chat-roundtrip.test.ts（9.4。残りは後のタスク）、手動の確認（9.2 の I-8。research.md R-1）、repo-policy.test.ts と `check:model-ids`・版の照合（9.1〜9.4。research.md R-4） | 765f08f, 039ac7d, b86235c, a800c01, 7e8752c |

## Gaps

- 進捗（2026-11-29）: 波 1（タスク 1、2.1）、波 2（タスク 2.2、3）、波 3（タスク 2.3、dd38b3e）、波 4（タスク 2.4、4）、波 5（タスク 5）、波 6（タスク 6、7.1、7.2、8.1）、波 7（タスク 8.2、7e8752c）で、すべてのタスクの Test と Commit を埋めた。波 2 の ship で足した 4.4 のテストのコミットは、REQ-004 の行の a0f78e6 である。未着手のタスクは無い。
- None（受け入れ基準 66 件がすべて 1 つ以上のタスクの `_Requirements:_` にある。どの要件にも結びつかないタスクはない）。
- 注記: 8.2〜8.4・8.6（解説の散文）と 9.5・9.6（統治文書）は自動テストを持たず、レビューで確かめる（plan.md
  「Requirements Traceability」）。6.1・6.4・6.5 は手動の確認（タスク 5、research.md R-1）で確かめる。
