HEAD: 537a1730441e09802cf89738f638e8777fb3a807

## Critique

確認済み（finding ではない）: `TaskStore.add()` の参照を切る変更自体に、現在の実行コードの互換性リスクは見当たりません。唯一の実行時呼び出しは `src/lib/ai/agent.ts:225` の `{ added: store.add(task) }` であり、返却値の同一性に依存していません。手動スクリプトも `store.list()` だけを使います（`scripts/task-agent.ts:36`）。

### [HIGH] 過去のレビュー記録を上書きしている
**Location**: `.sdd/reviews/005-tools-and-approval-wave2-codex.md:12`, `.sdd/reviews/005-tools-and-approval-wave3-codex.md:12`
**Issue**: 既存の wave 2・3 レビューを最終メッセージだけに置換しており、レビュー記録をラウンドごとに不変に保持する統治規則に反します。
**Evidence**: 現在のファイル自身が「`最後のメッセージだけに置き換えた`」と記録し、差分は wave 2 を 16,172 行から 13 行、wave 3 を 22,771 行から 13 行へ削減しています。これは「過去のラウンドを上書きしない」という憲章の規則に反します（`.sdd/memory/constitution.md:237-239`）。
**Confidence**: high
**Proof**: `git diff --numstat 653ef55..HEAD -- .sdd/reviews/005-tools-and-approval-wave2-codex.md .sdd/reviews/005-tools-and-approval-wave3-codex.md`
**Fix**: 元の review ファイルを復元し、最終メッセージの簡約版が必要なら別の要約記録として追加してください。既存記録の置換を許可したい場合は、先に憲章の amendment procedure に従って規則を改正してください。

### [MEDIUM] Node 直接実行コードの import 走査はコメント入りの有効な構文を見逃す
**Location**: `tests/unit/node-run-imports.test.ts:17`
**Issue**: 正規表現ベースの抽出は、コメントが module specifier の前にある有効な相対 import を検出しないため、「すべての相対 import」を検査する新しい規則を迂回できます。
**Evidence**: `RELATIVE_SPECIFIER` は `from\s*` の直後に引用符を要求しますが、`import type { Task } from /* explanation */ "../src/lib/ai/extract-task";` では `from` の後が `/` なので一致しません。この構文は type-only import であり、拡張子なしでも Node 実行前に消え、typecheck も見逃す対象です。ところが AGENTS は type-only import を含む相対 import の `.ts` を全到達ファイルで検査すると規定しています（`AGENTS.md:231-235`）。spec の振り返りも同じ全数検査を約束しています（`specs/005-tools-and-approval/spec.md:108-110`）。
**Confidence**: high
**Proof**: 一時的に `scripts/agent-session.ts` の type-only import を `from /* comment */ "../src/lib/ai/agent"` の形にして `.ts` を外し、`pnpm exec vitest run tests/unit/node-run-imports.test.ts` と `mise run typecheck` を実行してください。現行の走査は検出せず、typecheck も通ります。
**Fix**: TypeScript の parser/AST で `ImportDeclaration`、`ExportDeclaration`、dynamic `import()` を抽出し、文字列リテラルの相対 specifier を検査してください。少なくともコメント入り static/dynamic import、通常の複数行 import、コメント中の擬似 import を control ケースに追加してください。

### [LOW] A106 の記録は test-first / RED 要件を満たしたものとして扱えない
**Location**: `specs/005-tools-and-approval/pdca/do.md:190`
**Issue**: 新しい A106 テストは実装がすでに配列をコピーしている状態で初回から成功しており、失敗テストが先行するという要件の証拠になっていません。
**Evidence**: 記録は「`new test ... passed at once (the code already copied)`」と明記しています。さらに比較対象 `653ef55` の時点で `AgentConfigError` は既に `this.approvalIds = [...approvalIds]` でした。一方、憲章は実装より前の失敗テストを必須とし（`.sdd/memory/constitution.md:119-121`）、spec 10.11 も各合格判定テストについて実装前の追加と RED 記録を要求します（`specs/005-tools-and-approval/spec.md:490`）。
**Confidence**: high
**Proof**: `git show 653ef55:src/lib/ai/agent.ts | rg -n -A 4 'constructor\\(field: AgentConfigField'` を実行すると、基準コミット時点でコピーが実装済みだったことを確認できます。
**Fix**: このテストを「後追いの契約化／回帰テスト」と明示し、10.11 の test-first 証拠ではないことを PDCA と research で区別してください。test-first 要件の例外として扱うなら、人の承認を伴う明示的な記録を残してください。

### [LOW] PDCA の完了状態とゲート件数が内部で矛盾している
**Location**: `specs/005-tools-and-approval/pdca/act.md:8-10`
**Issue**: Act は R-3 の 3 件と LOW を閉じた最終 Outcome を記述しながら、追加後の最終ゲートではない 1,123 テストの数を成功根拠として載せています。
**Evidence**: `act.md:20` は「`(d) 3 件と LOW 1 件は振り返りで閉じた`」とする一方、反映後の `pdca/do.md:192` は「`Gate after the fix: 30 files / 1129 tests`」と記録しています。事実が判明した記述は実測で置き換えるべきです（`.sdd/memory/constitution.md:203-215`）。
**Confidence**: high
**Proof**: `rg -n '1123|1129|\\(d\\) 3 件|LOW 1 件' specs/005-tools-and-approval/pdca/{act,check,do}.md`
**Fix**: Act と Check の 1,123 件を、最終 follow-up 後の 1,129 件へ更新するか、follow-up 前の歴史的測定値であることと最終再検証値を併記してください。

### [LOW] Directory Map の段 5 テスト数が現在の構成と一致しない
**Location**: `.sdd/steering/structure.md:36`
**Issue**: Directory Map は段 5 のテストを「7 ファイル」と数えつつ、同じ文で 8 個目の `node-run-imports.test.ts` を追加したと記述しています。
**Evidence**: 同行は「`段 5 のテストは 7 ファイル`」とした後に、7 ファイルの列挙に加えて「`node-run-imports.test.ts` を足した」と書いています。段 5 追加ファイルに合わせて Directory Map を同期することが要件です（`specs/005-tools-and-approval/spec.md:547-548`）。
**Confidence**: high
**Proof**: `find tests/unit -maxdepth 1 -name '*.test.ts' -print | sort | rg 'task-store|agent-|node-run-imports'`
**Fix**: 「段 5 のテストは 8 ファイル」に訂正し、`node-run-imports.test.ts` を同じ列挙に含めてください。

## Verdict
REQUEST_CHANGES
## Adjudication

Saved with `codex exec -o` (final message only). Scope: `git diff 653ef55..537a173`.

| Finding | Decision | Evidence |
|---------|----------|----------|
| HIGH: wave 2/3 review files overwritten | stands → escalated, user chose to restore | `.sdd/memory/constitution.md:239` 「過去のラウンドを上書きしない」. Commit `2e06f66` reverted; the full transcripts are back (16,172 and 22,771 lines). act.md Next Actions 1 and the mistake record now say so; stage 4's wave 6 file on `main` is left to Next Actions 6 |
| MEDIUM: specifier regex misses comment-separated imports | stands, fixed | New control in `node-run-imports.test.ts` failed with 3 of 4 specifiers missing; after allowing comments in the gap, 5 passed. PROVE: `from /* c */ "../src/lib/ai/task-store"` in `scripts/agent-session.ts` now fails the check (restored) |
| LOW: A106 is not a test-first RED | stands, fixed in records | `git show 653ef55:src/lib/ai/agent.ts` already copies. do.md now calls it a contract pin with mutation RED, as tasks 9.1/9.2 did (R-3 「9.4 の更新」) |
| LOW: act/check quote 1123 after the follow-ups | stands, fixed | act.md and check.md now give 1123 at task 8.2 and 30 files / 1130 after the follow-ups and this review's control test |
| LOW: structure.md counts 7 stage-5 test files | stands, fixed | Now 「8 ファイル」 with `node-run-imports.test.ts` in the list |

Orchestrator verdict: no CRITICAL or HIGH stands after the fixes (the HIGH is resolved by the user's decision to restore). **APPROVE_WITH_NOTES** → GO.
