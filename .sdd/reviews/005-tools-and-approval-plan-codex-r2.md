HEAD: 9ad4d754b5544cb4764c6b15e471379acda2554f

Codex round 2 (codex-cli 0.172.0, model_reasoning_effort=high), final message only.

## Round 1 status
- 中間変数経由の余分なキーを型で拒否できない: resolved — `Exact<T, GuardedAgentOptions>` と `<T extends GuardedAgentOptions>` により、推論された変数型の余分なキーは `never` となり、正しい `model`・`store` の呼び出しは受理される設計になっている。
- 最終タスク一覧がツール引数を漏えいする: resolved — spec の 2026-11-29（plan）Clarification と 9.8 が、最後の一覧に限りストア内容を表示できる利用者判断を明記している。
- スクリプトの振る舞いを静的文字列検査だけで確認している: resolved — `runAgentSession(deps)` に振る舞いを分離し、非 TTY 拒否、往復上限、終了コード、出力を `agent-session.test.ts` で依存注入して検証する。
- 例外終了時の `steps` の意味が未定義: resolved — `steps` を「`onStepEnd` が呼ばれた、終了済みステップ数」と定義し、未完了の timeout・abort・失敗ステップを数えないことと各ケースの検証を明記した。
- TaskStore の外部状態非依存に落ちる検査がない: resolved — `agent-contract.test.ts` が `task-store.ts` の import、`process.env`、`Date`、`fetch`、`node:` import を静的に検査する。
- 非推奨の `onStepFinish` を採用している: resolved — 設計は `onStepEnd` に更新され、`onStepFinish` を使わないことが C3 と research に明記された。
- 走査テストが自分の説明文に一致する: resolved — C4 は `agent-scans.test.ts` 自身を走査対象から除外すると明記している。
- 現在日時を読まない 1.8 の検証が空振りする: resolved — 時刻を変える実行時試験をやめ、`agent.ts` と `task-store.ts` に `Date` が現れない静的検査へ置き換えた。
- `PendingApproval` 組み立て時の SDK union の絞り込みが未定義: resolved — `dynamic` と `toolName` で絞り、型アサーションなしで組み立てることが C3 に明記された。

## Critique
### [HIGH] Ollama 復旧案内に必要な pull コマンドを、分離後の契約から生成できない
**Location**: `specs/005-tools-and-approval/plan.md:150-159,352-365`
**Issue**: `runAgentSession` が 9.7 の接続失敗案内を所有する一方、注入される依存には allowlist の Ollama モデル名または `ollama pull` コマンドがなく、計画どおりの境界では必須のコマンドを表示できない。
**Evidence**: `AgentSessionDeps` は `"agent"`, `"request"`, `"listTasks"`, `"interactive"`, `"ask"`, `"out"`, `"err"` だけであり、同時に C5 は `"接続できないときの説明（failure.statusCode が undefined）"` を `agent-session.ts` が所有するとしている。
**Confidence**: high
**Proof**: `runAgentSession` の接続失敗用テストで、`statusCode: undefined` の `error` 結果に対し、allowlist 由来の `ollama pull <model>` を stderr に要求する。現在の `AgentSessionDeps` だけではその期待値を構築できない。
**Fix**: `AgentSessionDeps` に `pullCommand` または allowlist 由来の安全なモデル表示値を追加し、`task-agent.ts` が `OLLAMA_MODEL_ID` から注入する。接続失敗時の stderr に起動方法と当該コマンドが出ること、404 とその他の失敗を区別することを `agent-session.test.ts` に追加する。

### [HIGH] API キー環境変数を読まないという 9.8 を検証する計画がない
**Location**: `specs/005-tools-and-approval/plan.md:169-177,444-464`
**Issue**: 9.8 はスクリプトが API キーを表す環境変数を読まないことを要求するが、traceability は 9.8 を `agent-session.test.ts` のみへ割り当てており、`task-agent.ts` の `process.env` 読み取りを落とす検査がない。
**Evidence**: `agent-script.test.ts` は `"9.2、9.6、9.9、9.10 と配線"` の検査だけで、9.8 は `"agent-session.test.ts"` に割り当てられている。しかし `agent-session.ts` は実行時に AI・モデルを import せず、環境変数を読む経路は `task-agent.ts` 側である。
**Confidence**: high
**Proof**: 実装後に `scripts/task-agent.ts` へ `void process.env.OPENAI_API_KEY;` を加え、計画された `agent-session.test.ts` と `agent-script.test.ts` を実行する。この変更を拒否する明示的な検査がなければ 9.8 の違反を検出できない。
**Fix**: `agent-script.test.ts` に 9.8 を割り当て、`scripts/task-agent.ts` と `scripts/agent-session.ts` の両方で `process.env` および環境変数を読む代替 API を禁止する静的検査を追加する。

### [MEDIUM] 手動スクリプトがモデルの生の応答を出力しないことを、具体的な目印で検証していない
**Location**: `specs/005-tools-and-approval/plan.md:176-182`
**Issue**: `agent-session.test.ts` の漏えい検査は停止・エラー表示にツール引数の目印がないことだけを明記しており、`completed` 結果の `text` を stdout/stderr に出してしまう 9.8 違反を検出する保証がない。
**Evidence**: 計画は `"目印のツール引数が停止とエラーの表示に出ないこと"` を列挙する一方、9.8 は `"モデルの生の応答を出力せず"` と要求する。
**Confidence**: high
**Proof**: 偽エージェントが `text: "__RAW_MODEL_RESPONSE__"` を持つ `completed` 結果を返すようにし、`runAgentSession` に `out(result.text)` を加える変異を行う。計画された目印がツール引数だけなら、この変異を確実に落とせない。
**Fix**: `agent-session.test.ts` で、`completed` の `text` に一意な目印を設定し、stdout・stderr のいずれにも目印がないことを明示的に検証する。停止理由、steps、usage、最終タスク一覧だけが表示されることも確認する。

## Verdict
REQUEST_CHANGES

## Adjudication

Orchestrating session (Claude), 2026-11-29.

| Finding | Decision | Evidence |
|---------|----------|----------|
| Round 1 findings (9) | resolved | Codex round 1 status above; `Exact` also checked locally with `tsc --strict` (TypeScript 7.1 beta): extra keys in a literal and through a variable fail, valid calls pass |
| [HIGH] `pullCommand` cannot be built inside `runAgentSession` | stands (HIGH) | plan.md `AgentSessionDeps` had no model ID or pull command, while C5 gives the 9.7 message to `agent-session.ts`. Fixed: `pullCommand` added to the deps, and the three failure messages added to `agent-session.test.ts` |
| [HIGH] No check that the script reads no API key environment variable | stands (MEDIUM) | traceability mapped 9.8 to `agent-session.test.ts` only. A traceability gap, not a design flaw, so recorded at MEDIUM. Fixed: 9.8 added to `agent-script.test.ts` (no `process.env` in either script file) |
| [MEDIUM] Raw model response (`completed` text) not covered by a marker | stands (MEDIUM) | spec 9.8 forbids printing the raw response; plan did not say the answer text is not shown. Fixed: plan states the text is not printed, and the test puts a marker in it |
