HEAD: 1a9050cf43273ac7771a8320afadcac918025bcd

## Critique
### [LOW] Ollama factory argument is not independently proven
**Location**: `src/lib/ai/model.ts:162`, `tests/unit/model.test.ts:116-124`
**Issue**: `createOllamaModel` が渡された `modelId` を無視しても、Ollama の allowlist が現在 1 件だけであるため、タスク 2.1 が要求する「渡された ID を使う」契約をテストが検出できません。  
**Evidence**: 実装は `createOllamaModel(modelId)` を呼びますが、テストは `MODEL_ALLOWLIST.ollama` の first/last を使うだけで、現在は両者が同じです。`MODEL_ALLOWLIST.ollama` は 1 件です。`tasks.md:200-201` は「`createOllamaModel` は渡された ID を使う」と明記し、同ファイル `tasks.md:213-214` はこの変異が生き残ると記録しています。一方、ADR-6 は「allowlist に 2 件目が足されても `AI_MODEL` が効く」ことを決定しています（`research.md:229-234`）。これは、壊した対象ロジックで落ちることを求める憲章原則 3（`.sdd/memory/constitution.md:107-108`）および変異が生き残る場合はテストで閉じるか引用可能な等価性を示すタスク規約（`tasks.md:22-26`）を満たす根拠として不十分です。なお、レビュー・トリガーだった既存の `model-contract.test.ts` の provider-package 宣言・exact pin 検査は、`git diff HEAD` 上で元のアサーションを維持したまま先頭の import と後続の契約検査を追加しており、削除・緩和されていません。  
**Confidence**: high  
**Proof**: `src/lib/ai/model.ts` の `createOllamaModel(modelId)` を `createOllamaModel()` に一時変更して `pnpm exec vitest run tests/unit/model.test.ts tests/unit/model-contract.test.ts` を実行すると、報告どおり現状のテストは緑のままです。`model.ts` の factory 呼び出しを mock または AST で検査し、検証済みの `modelId` が唯一の引数として渡されることを期待すれば、この変異は赤になります。  
**Fix**: `tests/unit/model.test.ts` で Ollama factory を mock して、`AI_MODEL` から検証済みの ID が factory に渡されることを検査するか、`model-contract.test.ts` に `createOllamaModel(modelId)` の引数を検査する requirement-derived AST 契約テストを追加してください。その変異を再実行して RED を記録してください。

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| [LOW] Ollama factory argument is not independently proven | stands, fixed | Reproduced: `createOllamaModel(modelId)` → `createOllamaModel()` in `model.ts` left `model.test.ts` green (54/54 before the fix). Fix: `vi.mock("@/lib/ai/ollama", { spy: true })` and the test "calls createOllamaModel with the chosen ID as its one argument". The same mutation now fails: `AssertionError: expected [ [] ] to deeply equal [ [ 'llama3.2:3b' ] ]`. The `ollama.ts`-side mutation (ignore the argument, use `OLLAMA_MODEL_ID`) stays equivalent: the parameter type `AllowedModelId<"ollama">` admits exactly one value today, which is `OLLAMA_MODEL_ID` (plan C2, ADR-6 "allowlist に 2 件目が足されても `AI_MODEL` が効く"). |

The review trigger (`test-modified: tests/unit/model-contract.test.ts`) is explained: the task-1 declaration checks are unchanged; task 2.1 appends checks (1)-(3), as tasks.md 2.1 RED plans. Caller verdict after adjudication: APPROVE_WITH_NOTES (no CRITICAL/HIGH; the one LOW is fixed), pending the fix re-review below.
