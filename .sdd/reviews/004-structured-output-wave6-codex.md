HEAD: 0b4709fc03471030a83ccdf89421307e8cb0a497

## Critique
### [MEDIUM] `research.md` に allowlist 外のモデル ID がハードコードされている
**Location**: specs/004-structured-output/research.md:139
**Issue**: 段 4 で変更された `research.md` がモデル ID を直接記載しており、要件 9.3 の「allowlist 以外にモデル ID を含まない」に反しています。  
**Evidence**: spec.md:383 は「`段 4 で追加・変更するファイル SHALL allowlist 以外にモデル ID を含まず`」と定めていますが、research.md:139 には `` `llama3.2:3b` の応答``、同:300 には ``allowlist の `llama3.2:3b` `` があります。  
**Confidence**: high  
**Proof**: `rg -n 'llama3\.2:3b' specs/004-structured-output/research.md`  
**Fix**: spec は維持し、research.md の両箇所を「allowlist の `ollama` エントリ」などの ID を含まない表現に置き換える。`check:model-ids` は `specs/` を走査しないため、修正後もそのゲートだけに依存しない。  

### [LOW] 完了済みの wave 6 / 8.1 タスクが未完了テンプレートのまま残っている (prior: stands (mechanical, deferred))
**Location**: specs/004-structured-output/tasks.md:401
**Issue**: 実装・記録が HEAD にマージ済みなのに、タスク 6、7.1、7.2、8.1 は `[ ]` のままで Implementation Notes もテンプレートのままです。  
**Evidence**: tasks.md:401、446、466、493 はそれぞれ `- [ ]` であり、同:435、482、552 には `<!-- Empty at generation... -->` が残っています。一方、research.md:338 は「報告はオーケストレーターが各タスクの Implementation Notes に写す」と将来形で記録していますが、対象の docs、AGENTS.md、README.md、steering、R-2/R-3 はこの HEAD に存在します。  
**Confidence**: high  
**Proof**: `grep -nE '^- \\[ \\] (6 |7\\.1|7\\.2|8\\.1)|Empty at generation' specs/004-structured-output/tasks.md` と `git diff --name-status 9a12a23...HEAD` を比較する。  
**Fix**: タスク 6、7.1、7.2、8.1 を `[x]` に更新し、各 Implementation Notes を実際に行った PROVE、GREEN、照合結果の簡潔な記録へ置換する。R-2 の「未記録」記述も最終マージ後の事実に更新する。  

### [LOW] コード拡張子だけでコメントを除去する退行は、禁止 API 走査テストをすり抜ける (prior: unresolved LOW from 1-fix review)
**Location**: tests/fixtures/forbidden-apis/uses-forbidden-api.txt:2
**Issue**: コメント内の禁止 API 名を持つ唯一の対照入力が `.txt` なので、`.ts` 等のコード拡張子にだけコメント除去を適用する変更を検出できません。  
**Evidence**: fixture:2 は ``Its .txt extension keeps Biome and tsc away from it`` と明記し、実際のコメント対照は同ファイルの 7、8、10、12 行目です。`findForbiddenApis` は全拡張子を読む現在の実装では正しいものの、コードファイルだけを language-aware に処理する退行では fixture 側に処理が適用されず、期待配列との完全一致が維持されます。  
**Confidence**: medium  
**Proof**: `findForbiddenApis` に「`.ts` / `.tsx` / `.js` の場合だけコメントを除去する」変異を入れ、`pnpm exec vitest run tests/unit/forbidden-apis.test.ts` が緑のままになることを確認する。  
**Fix**: Biome と TypeScript の対象外になる実コード拡張子の fixture を設計して追加するか、拡張子に依存しない生テキスト走査を不変条件として静的に検査する対照を追加する。  

## Verdict
REQUEST_CHANGES

## Adjudication

| Finding | Decision | Evidence |
| --- | --- | --- |
| MEDIUM: `research.md` hard-codes the model ID twice (spec 9.3) | stands, fixed | Both places now say "the allowlist's `ollama` model". `check:model-ids` does not scan `specs/`, so the gate did not catch it. A third place in `gap-analysis.md` was found by the reflection and fixed in PR #14. |
| LOW: tasks 6, 7.1, 7.2, 8.1 still `[ ]` with template Implementation Notes; R-2 says "not recorded" | stands, fixed | Checkboxes set, Implementation Notes written, R-2 updated before the wave 6 ship. |
| LOW: the comment-stripping control lives only in a `.txt` fixture, so a mutation that strips comments only for code extensions survives | stands, left for the user | Already open from `.sdd/reviews/004-structured-output-1-fix-review.md` (LOW 2). Closing it needs a new fixture design (a test change, ADR-8), so it was not auto-fixed. |

Caller verdict: APPROVE_WITH_NOTES after the two fixes (no CRITICAL or HIGH; one LOW left for the user).

Note: this file held the full `codex exec` transcript (14,601 lines) until it was trimmed to Codex's final message on
2026-11-29. The transcript is in git history at commit `916969c`. The adjudication above was recorded in
`specs/004-structured-output/pdca/do.md` (wave 6) and is copied here.
