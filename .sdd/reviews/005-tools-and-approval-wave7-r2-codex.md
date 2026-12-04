HEAD: a0ba412ec4c6a4981481d138c94e21879d91313a (plus working-tree tracking edits)

## Critique

前回 Adjudication で **stands** とされた内容の解消状況:  
- **解消済み**: resume 例の自動承認、A82c、R10/R18、9.9/9.10 の環境変数変異による誤証明、課題 1 の一律な失敗説明、steering の停止分類。  
- **解消済み／判断として記録済み**: A95b・R7/R7b・W12 は新テストで閉じ、A44/A42c は通常履歴についての等価理由に訂正され、T8・S28・A106 は未決契約として `(d)` に隔離、C-0 は任意提案として必要件数から除外。  
- **解消済み**: 承認ガードの保証範囲、走査範囲、`Exact` の階層、非 TTY の拒否、往復上限、型検査と Vitest の区別、履歴・出力の例外、MCP 参照、署名の対象、再開中のストア共有に関する文書修正。  
- **未解消の前回 finding**: なし。

### [LOW] 新規 C-3 変異キラーが 1 秒のタイムアウト規約に従っていない
**Location**: tests/unit/task-store.test.ts:70,112,137  
**Issue**: T6/T7b を閉じるために追加した 2 テストは、親 `describe` にも各 `it` にも 1 秒の timeout がありません。  
**Evidence**: plan は「`すべての describe は 1 件 1 秒の timeout`」と定めていますが、追加ケースは `describe("createTaskStore: add", () => {` の配下にあり、`it("takes the ID ...")` と `it("gives the initial tasks ...")` に timeout 設定がありません。 citeturn?  
**Confidence**: high  
**Proof**: `rg -n 'describe\\("createTaskStore: add"|takes the ID from its own counter|gives the initial tasks the same treatment' tests/unit/task-store.test.ts` と `nl -ba specs/005-tools-and-approval/plan.md | sed -n '185p'` を実行すると、追加テストに timeout がなく、規約が 1 秒を要求していることを確認できます。  
**Fix**: `tests/unit/task-store.test.ts:70` の `describe` に `{ timeout: 1000 }` を指定するか、追加した各 `it` に `{ timeout: 1000 }` を指定してください。

## Verdict
REQUEST_CHANGES

## Adjudication

| Finding | Decision | Evidence |
| --- | --- | --- |
| Previous round's standing findings | resolved (Codex: none unresolved) | Codex's resolution list above; integration `mise run verify` exit 0, 1123 tests, E2E 2 passed |
| LOW task-store tests lack the 1 s timeout | **stands, pre-existing** — not a blocker for this diff | The four `describe`s of `tests/unit/task-store.test.ts` have had no `{ timeout: 1000 }` since d4b75f2 (task 2, wave 1: `git show 23f1d17:tests/unit/task-store.test.ts`). 9.2 added its two tests inside the existing `createTaskStore: add` block. plan.md:185 is breached by the file, not by this diff. The fix edits test code, so `/sdd-ship` does not auto-fix it; it is left as a one-line follow-up for the user |

Orchestrator verdict for the fix diff: **APPROVE_WITH_NOTES** (no CRITICAL/HIGH/MEDIUM; one pre-existing LOW carried forward).
