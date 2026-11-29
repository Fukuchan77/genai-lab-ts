HEAD: 23997129aea7b1f95ee7bc5d116d97b3d6ed3166

## Critique
### [MEDIUM] NFR の「最も遅いモックだけのテスト」が実測より小さく記録されている
**Location**: specs/004-structured-output/research.md:600
**Issue**: R-4 は最遅のモックのみテストを 18.7 ms としていますが、同じ JSON レポートにはより遅い 18.865708 ms のモックモデルテストがあります。
**Evidence**: タスク 8.2 (b) は「`4 つのテストファイル`」から「`モックだけのテストの最も遅い 1 件`」を記録するよう求めています。R-4 は ``extract-task.test.ts` の ... 18.7 ms`` としますが、提供された `vitest.json` では `extract-task-contract.test.ts` の ``accepts a call that leaves maxRetries out (1.2)`` が `18.865708` ms です。このテストは `MockLanguageModelV4` の `model()` を `extractTask` に渡しています（`tests/unit/extract-task-contract.test.ts:33-49,89-94`）。同じ誤った 18.7 ms は `tasks.md:558` と `pdca/do.md:147` にも転載されています。
**Confidence**: high
**Proof**: `mise exec -- pnpm exec vitest run tests/unit/extract-task.test.ts tests/unit/extract-task-contract.test.ts tests/unit/extract-task-script.test.ts tests/unit/forbidden-apis.test.ts --reporter=json` を実行し、JSON の assertion durations から子プロセス起動ケースを除外して最大値を比較する。
**Fix**: R-4、タスク 8.2 の Implementation Note、wave 7 記録を最遅のモックモデルケース（約 18.9 ms）とその正しいテスト名に更新し、1 秒以内という結論は維持する。

### [LOW] R-4 が要求された全コマンドの終了コードを記録していない
**Location**: specs/004-structured-output/research.md:605
**Issue**: タスク 8.2 は (a)〜(f) のコマンドごとの終了コードを要求しますが、(c) の Vitest 実行と (d) の `pnpm ls` に終了コードがありません。
**Evidence**: `tasks.md:547` は「`(a)〜(f) のコマンド、終了コード、数値、確認日`」を R-4 に残すよう定めています。一方、R-4 は ``pnpm exec vitest run ... が 184 件合格``（`research.md:605`）および ``pnpm ls ai zod @ai-sdk/openai-compatible は ...``（同:606-607）と記すのみで、いずれにも終了コードがありません。
**Confidence**: high
**Proof**: `awk 'NR>=604 && NR<=607 {print}' specs/004-structured-output/research.md` と `awk 'NR>=541 && NR<=547 {print}' specs/004-structured-output/tasks.md` を比較する。
**Fix**: (c) の Vitest コマンドおよび (d) の `pnpm ls` について、実行した終了コード（成功なら `0`）を R-4 に明記する。

### [LOW] 完了済みタスク 8.2 の Implementation Notes に生成時の空プレースホルダーが残っている (prior: stands (mechanical, deferred))
**Location**: specs/004-structured-output/tasks.md:559
**Issue**: タスク 8.2 は `[x]` で実装記録も追加済みなのに、未記入を示す生成時テンプレートコメントが残っています。
**Evidence**: `tasks.md:532` は ``- [x] 8.2``、同:558 はタスク 8.2 の記録ですが、直後に ``<!-- Empty at generation. Implementer appends 1-3 bullet learnings after completing this major task. -->`` が残っています。前回レビューも同種の未消去テンプレートを指摘しており、`pdca/do.md:140` はその LOW を「fixed」と記録しています。
**Confidence**: high
**Proof**: `rg -n 'Empty at generation' specs/004-structured-output/tasks.md` を実行する。
**Fix**: このコメントを削除するか、実際の学びの記録へ置き換える。

## Verdict
REQUEST_CHANGES

## Adjudication

| Finding | Decision | Evidence |
| --- | --- | --- |
| MEDIUM: slowest mock-only test recorded as 18.7 ms | stands, fixed | The JSON report gives 18.866 ms for `extract-task-contract.test.ts` `accepts a call that leaves maxRetries out (1.2)` (mock model, no child process). R-4, the task 8.2 note and do.md now say 18.9 ms with that test; the 1-second conclusion holds. |
| LOW: no exit codes for (c) Vitest and (d) `pnpm ls` | stands, fixed | Re-ran both: `vitest-exit=0`, `pnpm-ls-exit=0`. R-4 now states them. |
| LOW: generation placeholder left under task 8 Implementation Notes | stands, fixed | `grep -n 'Empty at generation' tasks.md` hit line 559; the comment is removed. |

Caller verdict: APPROVE after the three fixes (no CRITICAL or HIGH; every finding fixed).
