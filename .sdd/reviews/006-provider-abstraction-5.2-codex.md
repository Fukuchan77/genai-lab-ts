HEAD: 6c25bf1811a8d0acd00022403c7e72fd757796e6

## Critique
### [LOW] `.env.example` の既定値説明が契約テストで検証されていない
**Location**: `tests/unit/model-contract.test.ts:835`
**Issue**: 新しい `.env.example` 検査は `AI_MODEL` の説明に allowlist のパスがあることしか確認せず、選択したプロバイダであることと未設定時の既定値、ならびに `AI_PROVIDER` の空時 Ollama 既定を検証していません。
**Evidence**: `if (model !== undefined && !model.description.includes(ALLOWLIST_PATH))` はパスだけを要求しています。一方、plan C6 は「`AI_MODEL` の説明は『選んだプロバイダの allowlist … の値。空なら既定』、`AI_PROVIDER` の説明は『空なら ollama』」と定めています（`specs/006-provider-abstraction/plan.md:150-152`）。spec 5.6 も `AI_MODEL` の説明に選択プロバイダの allowlist と未設定時の既定を書くことを要求します（`specs/006-provider-abstraction/spec.md:280-281`）。既存アサーションは削除・緩和されておらず、`git diff HEAD` で既存部はコメント更新と control 追加だけなので、test-modified トリガー自体は説明できます。ただし、追加された契約テストはこの要件の一部を false-green にします。`AGENTS.md:118-121` は verify を決定論的かつ非空虚に保つことを要求し、憲章は対象ロジックを壊しても落ちないテストを合格根拠に数えないとしています（`.sdd/memory/constitution.md:107-108`）。
**Confidence**: high
**Proof**: `.env.example` の `AI_PROVIDER` コメントを `# Provider.` に、`AI_MODEL` コメントを `# See src/lib/ai/model-allowlist.ts.` に置き換え、`pnpm exec vitest run tests/unit/model-contract.test.ts` を実行します。現行の `envExampleProblems` は空配列を返すため、この仕様違反を検出しません。
**Fix**: `envExampleProblems` に、`AI_PROVIDER` の説明が空時に `ollama` を既定にすること、`AI_MODEL` の説明が chosen/selected provider の allowlist と空時の default を説明することをそれぞれ検証する述語を追加し、各文言を消す変異 control を追加してください。

### [LOW] 値なしの環境変数行として `=` のない行を許容している
**Location**: `tests/unit/model-contract.test.ts:810-812`
**Issue**: `.env.example` の解析器は `AI_PROVIDER` のように `=` を持たない行を値なしの有効なエントリとして扱うため、task 5.2 が要求する代入行の形式を保証しません。
**Evidence**: `const name = equals === -1 ? line : ...` と `const value = equals === -1 ? "" : ...` により、`AI_PROVIDER` は `AI_PROVIDER=` と同じく通過します。task 5.2 は「`.env.example` の**代入の行**」について「どの行も `=` の右が空」と規定しています（`specs/006-provider-abstraction/tasks.md:502-503`）。実ファイルは正しく `AI_PROVIDER=` を使っています（`.env.example:5`）が、検査はその形式を守らせません。
**Confidence**: high
**Proof**: `valid` の `"AI_PROVIDER="` を `"AI_PROVIDER"` に置き換えた control input に対して `envExampleProblems(...).not.toEqual([])` を期待するテストを追加すると、現実装は `[]` を返してその新テストが赤になります。
**Fix**: `envExampleEntries` で `=` のない非コメント・非空行を形式エラーとして記録するか、`EnvExampleEntry` に代入記号の有無を持たせ、全 5 エントリで `=` が存在し右辺が空であることを検証してください。

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
| --- | --- | --- |
| LOW: default wording of `.env.example` not checked | stands, fixed | Reproduced: the check required the allowlist path only. `envExampleProblems` now also requires "Empty means ollama" (AI_PROVIDER), "chosen provider" and "Empty means the default" (AI_MODEL); mutations M9–M11 of `.env.example` each turn the real-file test red. |
| LOW: a bare name with no `=` passes | stands, fixed | Reproduced from the parser code. `EnvExampleEntry.assigns` now marks it; mutation M8 (`AI_PROVIDER`) turns the real-file test red. (`tests/unit/repo-policy.test.ts` 13.5 already rejected it, so this was a second guard.) |

Re-review of the fix diff only: `.sdd/reviews/006-provider-abstraction-5.2-fix-codex.md`, APPROVE, both findings resolved. Caller's verdict: APPROVE.
