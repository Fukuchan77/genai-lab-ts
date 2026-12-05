HEAD: bb7eb6f7056e6231b65ffb3129d4af642578c738

## Critique
### [MEDIUM] `selected === null` のときエージェントを作らないことをテストが証明していない
**Location**: tests/unit/agent-script.test.ts:187
**Issue**: この静的検査は `createGuardedAgent`・`runAgentSession`・`createInterface` が `else` ブロックの**中**にあることを確認せず、設定エラー後にもそれらが実行される回帰を緑にできます。
**Evidence**: テストは `else {` の開始位置より後に各呼び出し名が存在することしか確認していません（`const after = text.slice(...)` と `expect(after).toContain(call)`、tests/unit/agent-script.test.ts:193-198）。したがって、`else {}` を空にして各呼び出しをその直後へ移しても通ります。これは「`null` なら `process.exitCode = 1` にしてエージェントを作らずに終わる」という task 4.4 の決定および Done 条件（specs/006-provider-abstraction/tasks.md:444-445,458-460）と、全手動スクリプトが設定エラー時にモデルを一度も呼ばないという要件 3.4（specs/006-provider-abstraction/spec.md:222-223）の根拠になりません。
**Confidence**: high
**Proof**: `if (selected === null) { process.exitCode = 1; } else {}` の直後へ現行の agent/terminal/session 作成コードを移す変異を入れ、`pnpm exec vitest run tests/unit/agent-script.test.ts` を実行する。この検査は緑のままになるはずです。
**Fix**: 無効な `AI_PROVIDER` を与えて実際の `mise run agent` コマンドを子プロセスで実行し、終了コード 1、固定の設定エラーだけ、モデル呼び出し由来の出力・スタックトレースなしを確認してください。少なくとも AST で `else` ブロックの本体に3つの呼び出しが含まれることを検査してください。

### [MEDIUM] 選択済みプロバイダの `connectionHelp` を実際のセッションへ渡すことを静的検査が結び付けていない
**Location**: tests/unit/agent-script.test.ts:244
**Issue**: テストはファイル内のどこかに正しい `connectionHelp(selected, statusCode)` の行があることしか見ず、`runAgentSession` に渡す依存が固定の選択や空の関数へ差し替わっても緑にできます。
**Evidence**: `runAgentSession({ ... })` の抽出は `request` と `listTasks` だけを検査しています（tests/unit/agent-script.test.ts:232-241）が、`connectionHelp` の検査はファイル全体への正規表現です（tests/unit/agent-script.test.ts:250-252）。そのため、未使用のオブジェクトに `connectionHelp: (statusCode) => connectionHelp(selected, statusCode)` を残し、実際の `runAgentSession` 呼び出しのプロパティを別の値に変えても検査を満たします。task 4.4 は実際に `connectionHelp: (statusCode) => connectionHelp(selected, statusCode)` を渡すことを要求し（specs/006-provider-abstraction/tasks.md:445-446,458-460）、要件 4.6・4.7 はプロバイダごとの案内を要求します（specs/006-provider-abstraction/spec.md:250-254）。
**Confidence**: high
**Proof**: 正しい `connectionHelp` プロパティを未使用の定数オブジェクトへ移し、`runAgentSession` の実際の引数を `connectionHelp: () => []` に変える変異後に、`pnpm exec vitest run tests/unit/agent-script.test.ts tests/unit/agent-session.test.ts` を実行する。この静的検査は緑のままになり、Ollama 接続失敗時の stage 5 §9.7 の案内は失われます。
**Fix**: `runAgentSession` のオブジェクトリテラルを AST で特定し、その `connectionHelp` プロパティが `selected` を第1引数として `connectionHelp` を呼ぶことを検査してください。代替として、モデル選択とセッション依存の組み立てを副作用なしの関数に抽出し、選択済み Ollama／クラウドの両方で渡された関数の出力を動的に検査してください。

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| [MEDIUM] The null-branch check does not prove the calls are inside the `else` block | stands, fixed | The check looked only at text after `else {`. It now matches the `else` block brace by brace (`blockFrom`) and requires the three calls inside it and nowhere outside. Codex's mutation (an empty `else {}` with the calls moved after it) fails with "createGuardedAgent( in the block for a model: expected '{\n}' to contain 'createGuardedAgent('" |
| [MEDIUM] The connectionHelp check is not tied to the object passed to runAgentSession | stands, fixed | The property is now checked inside the `runAgentSession({ ... })` object, and `connectionHelp(` must be called exactly once. Codex's mutation (the right property in an unused object, `() => []` passed to the session) fails with "expected '{\n      agent,\n      request: REQUE…' to match /^\s*connectionHelp:…/m" |

Caller verdict: both findings are fixed. The re-review of the fix (`006-provider-abstraction-4.4-fix-codex.md`) is APPROVE with no findings.
