HEAD: 68fe6d1e137be73f0921d76e9815ba551766454d

## Critique
### [MEDIUM] `null` のカスタム評価セットが検証を回避してモデル呼び出しへ進む
**Location**: src/lib/ai/eval-run.ts:98  
**Issue**: `cases` に明示的に `null` を渡すと、不正な評価セットとして拒否されず既定の `EVAL_CASES` に置き換わるため、モデルを一度も呼ばずに失敗するという要件 2.6 に反します。  
**Evidence**: 実装は `const checked = parseEvalSet(cases ?? EVAL_CASES);` であり、`null` を省略と同じ扱いにしています。一方、`parseEvalSet(null)` は既存の評価セット試験で不正なセットとして拒否され、spec.md:173-177 は評価セットを一度 Zod で検証し、不正ならモデル呼び出し前に失敗するよう求めています。外部入力を境界で Zod 検証する規則にも反します（AGENTS.md:275-277）。  
**Confidence**: high  
**Proof**: `tests/unit/eval-run.test.ts` に、`const model = modelFor(parseEvalSet(EVAL_CASES)); await expect(runEval(model, null)).rejects.toBeInstanceOf(EvalSetError); expect(model.doGenerateCalls).toHaveLength(0);` を追加して `pnpm exec vitest run tests/unit/eval-run.test.ts` を実行してください。現状は既定セットでモデル呼び出しを開始するため、この期待は失敗します。  
**Fix**: 既定セットを使うのは引数が省略された場合だけにし、`parseEvalSet(cases === undefined ? EVAL_CASES : cases)` に変更してください。併せて上記の `null` 回帰試験を追加し、plan.md の `cases ?? EVAL_CASES` という C3 手順も spec に整合する表現へ更新してください。  

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| MEDIUM: an explicit `null` set falls back to the committed set | stands, escalated to the user as a follow-up | A temporary test of `runEval(model, null)` failed: expected `EvalSetError` and 0 calls, got `EvalCallFailedError` and 1 call. The code follows plan.md C3 (`parseEvalSet(cases ?? EVAL_CASES)`) literally, so a fix changes the plan text too. Not fixed in this wave. |

Caller's verdict: APPROVE_WITH_NOTES (no CRITICAL or HIGH finding stands).
