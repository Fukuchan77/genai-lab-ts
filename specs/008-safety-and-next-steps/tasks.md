# 008-safety-and-next-steps — Implementation Tasks

`/sdd-tasks` が生成した。規則は `~/.claude/sdd/rules/tasks-generation.md` と `tasks-parallel-analysis.md`。要件は [spec.md](spec.md)、設計は [plan.md](plan.md)、根拠と実装時の記録は [research.md](research.md)、既存コードとの差分は [gap-analysis.md](gap-analysis.md)、要件との対応表は [traceability.md](traceability.md)。

## 規約

- `- [ ]` 未着手、`- [x]` 完了、`- [ ]*` 後回し可の任意テスト（本 spec にはない。合格判定テストはすべて必須）。
- `(P)` は、依存がなく、`_Boundary:_` が同じ波のどのタスクとも重ならないタスクだけに付ける。
- すべてのタスク（major と sub）が `_Boundary:_`・`_Depends:_`・`_Requirements:_`・`_Traces:_` を持つ。`_Requirements:_` は受け入れ基準の番号だけをカンマ区切りで並べる。
- `_Traces:_` の ID: `REQ-001`〜`REQ-010` は `spec.md` の Requirement 1〜10。`DES-1`〜`DES-10` は `plan.md`「Components」の C1〜C10（`DES-1` = C1 Limits、`DES-2` = C2 ChatHandler、`DES-3` = C3 ChatRequestValidator、`DES-4` = C4 ExtractTaskLimits、`DES-5` = C5 AgentLimitsIntegration、`DES-6` = C6 LimitsAndChatTests、`DES-7` = C7 PromptInjectionTests、`DES-8` = C8 ChatE2ELimitsTests、`DES-9` = C9 Stage8GuideAndGraduation、`DES-10` = C10 GovernanceSync）。
- **タスクごとに RED → GREEN**（憲章 原則 4）: 各タスクは先に失敗するテストを書いて RED を確認してから実装し、ゲートが緑の状態で終わる。既存の仕組みで最初から通る境界テスト（タスク 3.2 等）は、対象を 1 か所わざと壊して赤になることを確認してから戻す。
- **変異は波ごと（`_Prove:_` と M-1〜M-8）**: 各リーフタスクの `_Prove:_` は `_Done when:_` の主張 1 つにつき変異 1 つを持つ。ワーカーはその波の中で変異を入れて赤を確認して戻し、結果を作業報告へ残す。タスク 5.2 が全波の変異証拠（M-1〜M-8）と最終ゲート結果を `research.md` へ集約する。
- **境界の例外（段 7 振り返り）**: `_Boundary:_` は `plan.md`「File Structure Plan」のファイルのみとする。SDD の記録ファイル（`specs/008-safety-and-next-steps/traceability.md`・`pdca/`・本ファイルの `### Implementation Notes`・`.sdd/reviews/` のレビュー記録）は SDD パイプライン管理対象として境界の例外とする。`.sdd/reviews/*.md` は `tests/unit/review-size.test.ts` の 400 行上限を守る（一時ファイル `.codex-*` はコミットせず削除する）。
- **テストの時間**: モックのみを使う `describe` は `{ timeout: 1000 }`、子プロセスを起動する `describe`（`server-only` の Node 起動検証）は `{ timeout: 120_000 }` とする。レート制限テストは注入時計のみを使い、実時間待機を一切置かない。
- **モデル ID と禁止 API**: どのファイルにも `src/lib/ai/model-allowlist.ts` のモデル ID を直書きしない（各波の `/sdd-ship` で `specs/008-safety-and-next-steps/` と `.sdd/steering/` を grep して 0 件を確認）。`eval(`・`new Function`・`generateObject`・`streamObject` を書かない。
- **Node 直接実行コード**: `src/lib/ai/limits.ts`・`chat.ts`・`chat-request.ts`・`extract-task.ts`・`agent.ts`・`scripts/agent-session.ts` は erasable syntax のみ、`import type`、相対 import は `.ts` 拡張子つき（`tests/unit/node-run-imports.test.ts`）。

## 波と並列化

| 波 | タスク | 前提 | 境界が重ならない根拠 |
| --- | --- | --- | --- |
| 1 | `1` | なし | 単一タスク（基盤モジュール `limits.ts`） |
| 2 | `2.1 (P)`, `2.2 (P)` | `1` | `2.1` はチャット系 5 ファイル（`chat.ts`, `chat-request.ts`, `chat-limits.test.ts`, `chat-request.test.ts`, `chat-roundtrip.test.ts`）、`2.2` は段 4・段 5 系 7 ファイル（`extract-task.ts`, `agent.ts`, `agent-session.ts`, `limits.test.ts`, 契約テスト 3 本）で完全非重複 |
| 3 | `3.1 (P)`, `3.2 (P)`, `3.3 (P)` | `2.1`, `2.2`（`3.3` は `2.1`） | `3.1` は `limits-contract.test.ts`、`3.2` は `prompt-injection.test.ts`、`3.3` は `tests/e2e/chat.spec.ts` で完全非重複 |
| 4 | `4` | `3.1`, `3.2`, `3.3` | 単一タスク（解説・README・卒業リンクテスト。`docs-structure.test.ts` のため Wave 3 の全テストファイル実在後に実行） |
| 5 | `5.1` | `4` | 単一タスク（統治文書 4 ファイル同期） |
| 6 | `5.2` | `5.1` | 単一タスク（全成果物揃い後の変異証拠・最終ゲート記録） |

---

## 1. 上限定義とインメモリレート制限・本文読み取り器の構築

- [x] 1 `src/lib/ai/limits.ts` と単体テスト `tests/unit/limits.test.ts` を TDD で実装する。`import "server-only";` を先頭に置き、環境変数・モデル ID・ネットワーク・ファイルシステムに触れず、以下の 10 個の数値／凍結オブジェクト上限定数（すべての数値は 1 以上の有限整数、オブジェクトは `Object.freeze`）と 1 個の文字列バケットキー定数（計 11 定数）を定義する: `CHAT_MAX_BODY_BYTES = 65_536`、`CHAT_MAX_MESSAGES = 40`、`CHAT_MAX_MESSAGE_CHARS = 4_000`、`CHAT_MAX_TOTAL_CHARS = 20_000`、`CHAT_RATE_LIMIT = Object.freeze({ maxRequests: 20, windowMs: 60_000 })`、`EXTRACT_MAX_TEXT_CHARS = 2_000`、`AGENT_MAX_REQUEST_CHARS = 2_000`、`DEFAULT_AGENT_LIMITS = Object.freeze({ maxSteps: 8, maxTotalTokens: 20_000, timeoutMs: 120_000 })`、`AGENT_LIMIT_CEILINGS = Object.freeze({ maxSteps: 20, maxTotalTokens: 100_000, timeoutMs: 300_000 })`、`MAX_APPROVAL_ROUNDS = 5`、および文字列定数 `CHAT_RATE_LIMIT_KEY = "chat"`。`LimitConfigError`（`field: "maxRequests" | "windowMs" | "maxBytes"`、入力値・`cause` なし）、キー指定・時計注入可能で挿入順 `Map` 先頭削除による償却 O(1) 期限切れ掃除を行う `createRateLimiter`（`reset()` なし、非有限時計で `RangeError`、上限超過で 1 以上の整数秒 `retryAfterSeconds`、枠消費なし）、および `readBodyWithinLimit(request, maxBytes)`（妥当超過 `Content-Length` の早期 413 拒否、省略・不正・過小偽装 `Content-Length` に対するストリーム実 UTF-8 バイト計測と超過時 `reader.cancel()` 打ち切り、マルチバイト UTF-8 チャンク跨ぎ復元、上限前 `reader.read()` 失敗の `{ ok: false, error: "invalid-body" }` 変換、`null` body の空文字返却、`finally` での `reader.releaseLock()`）を実装し、`tests/unit/limits.test.ts`（`{ timeout: 1000 }`）で全分岐を検証する。
  _Boundary:_ `src/lib/ai/limits.ts`, `tests/unit/limits.test.ts`
  _Depends:_ none
  _Requirements:_ 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 8.1, 8.2, 8.10
  _Traces:_ REQ-001, REQ-002, REQ-003, REQ-008, DES-1, DES-6
  _Done when:_ `limits.ts` が 10 個の上限定数（全数値が 1 以上の有限整数）と文字列キー `CHAT_RATE_LIMIT_KEY` を公開し、`createRateLimiter` が不正設定を `LimitConfigError` で拒否し・キー別に独立カウントし・上限到達で拒否し・1 以上の整数秒 `retryAfterSeconds` を返し・注入時計のウィンドウ経過後に回復し・期限切れエントリを解放し、`readBodyWithinLimit` が上限ちょうどのマルチバイト UTF-8 本文を通過させ・超過 `Content-Length` を読まずに拒否し・省略／偽装 `Content-Length` でも実バイト超過時に `reader.cancel()` で読み取りを打ち切って `"payload-too-large"` を返し・上限前ストリーム例外を `"invalid-body"` に変換して `pnpm exec vitest run tests/unit/limits.test.ts` が緑になる
  _Prove:_ 10 個の上限定数と文字列キー `CHAT_RATE_LIMIT_KEY` の公開 → `CHAT_MAX_BODY_BYTES` または `CHAT_RATE_LIMIT_KEY` の値を変えて `limits.test.ts` が赤; 不正設定を `LimitConfigError` で拒否 → `maxRequests <= 0` 検証を外して赤; キー別独立カウント → `check(key)` で `key` を固定文字列に無視してキー分離テストが赤; 上限到達で拒否 → `entry.count >= maxRequests` を `>` にして赤; 1 以上の整数秒 `retryAfterSeconds` → `Math.ceil` を `Math.floor` にして残り 1 秒未満テストが赤; 注入時計経過後の回復 → `now >= entry.resetAt` のリセット分岐を外して赤; 期限切れエントリの解放 → 先頭削除ループを外して期限切れ残存テストが赤; 上限ちょうどマルチバイト UTF-8 通過 → `totalBytes > maxBytes` を `>=` にして赤（M-2）; 超過 `Content-Length` の未読拒否 → ヘッダ早期拒否を外して `pull` 回数検証が赤; 省略／偽装時の `reader.cancel()` 打ち切り → `reader.cancel()` を省いて後続チャンク `pull` 検証が赤（M-2）; 上限前ストリーム例外の `"invalid-body"` 変換 → `catch` を外して例外送出にし `limits.test.ts` が赤; `limits.ts` の `server-only`・環境変数非参照・モデル ID なし・重複定義禁止 → deferred to 3.1

### Implementation Notes

- Implemented `src/lib/ai/limits.ts` with all 10 limit constants + `CHAT_RATE_LIMIT_KEY`, `LimitConfigError`, `createRateLimiter` (amortized O(1) Map head pruning + non-monotonic clock fallback), and `readBodyWithinLimit` (early oversized `Content-Length` rejection, incremental `TextDecoder({ stream: true })`, cancel-on-overflow, and pre-limit exception conversion to `"invalid-body"`).
- Verified M-2 mutations (`>` → `>=`: 6 failures; removing `reader.cancel()`: 5 failures) and full `mise run test` (44 files, 1696 tests, 94.7% branch coverage).

---

## 2. 既存 AI 境界への上限統合

_Boundary:_ `src/lib/ai/chat.ts`, `src/lib/ai/chat-request.ts`, `src/lib/ai/extract-task.ts`, `src/lib/ai/agent.ts`, `scripts/agent-session.ts`, `tests/unit/chat-limits.test.ts`, `tests/unit/chat-request.test.ts`, `tests/unit/chat-roundtrip.test.ts`, `tests/unit/limits.test.ts`, `tests/unit/extract-task-contract.test.ts`, `tests/unit/agent-contract.test.ts`, `tests/unit/agent-script.test.ts`, `tests/unit/agent-approval.test.ts`
_Depends:_ 1
_Requirements:_ 1.2, 1.5, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.1, 5.2, 5.3, 5.4, 5.5, 6.1, 6.2, 6.3, 6.6, 8.1, 8.2, 8.3, 8.4, 8.5, 8.10
_Traces:_ REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-008, DES-2, DES-3, DES-4, DES-5, DES-6

- [x] 2.1 (P) `/api/chat`（`src/lib/ai/chat.ts`・`src/lib/ai/chat-request.ts`）に 3 段階境界防御を組み込み、`tests/unit/chat-limits.test.ts` と既存チャットテスト（`chat-request.test.ts`・`chat-roundtrip.test.ts`）を更新する。`handleChatRequest(request, model, options?)`（`options?: { readonly rateLimiter?: RateLimiter }`、テスト専用リセット関数は公開しない、`src/app/api/chat/route.ts` は無変更）の先頭で (1) 既定バケットキー `CHAT_RATE_LIMIT_KEY`（未検証の `X-Forwarded-For`・`X-Real-IP` を無視）によるレート制限 → 超過時 `429` + `Retry-After` ヘッダ + `{"error":"rate-limit-exceeded"}`、(2) `readBodyWithinLimit(request, CHAT_MAX_BODY_BYTES)` → `"payload-too-large"` で `413 {"error":"payload-too-large"}`、`"invalid-body"` で `400 {"error":"invalid-body"}`、(3) `parseChatRequest` → 既存 7 段階の直後にステージ 8 `messages.length > CHAT_MAX_MESSAGES`（`"too-many-messages"`）・ステージ 9 各メッセージのテキスト合計 `> CHAT_MAX_MESSAGE_CHARS`（`"message-too-long"`）・ステージ 10 全メッセージ合計 `> CHAT_MAX_TOTAL_CHARS`（`"total-text-too-long"`）を `400` 固定コードで拒否し、拒否時はすべてモデル 0 回・ログ 0 件・入力非漏えいとする。既存 2 テストは呼び出しごとに `createRateLimiter(CHAT_RATE_LIMIT)` を注入して分離する。
  _Boundary:_ `src/lib/ai/chat.ts`, `src/lib/ai/chat-request.ts`, `tests/unit/chat-limits.test.ts`, `tests/unit/chat-request.test.ts`, `tests/unit/chat-roundtrip.test.ts`
  _Depends:_ 1
  _Requirements:_ 1.5, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 6.1, 6.2, 6.6, 8.1, 8.2, 8.3, 8.4, 8.10
  _Traces:_ REQ-001, REQ-002, REQ-003, REQ-004, REQ-006, REQ-008, DES-2, DES-3, DES-6
  _Done when:_ `handleChatRequest` が `429（Retry-After 付き）→ 413 / 400 invalid-body → 400（既存 7 段階 → too-many-messages → message-too-long → total-text-too-long）` の順で拒否し・異なる `X-Forwarded-For` / `X-Real-IP` でも同一既定バケットで 429 になり・上限ちょうどの正常リクエストは 200 ストリームを返し・すべての拒否応答とログに入力マーカーと例外詳細が一切含まれず・`chat-limits.test.ts` / `chat-request.test.ts` / `chat-roundtrip.test.ts` / `chat-contract.test.ts` がすべて 1 秒以内（モック単体）で緑になる
  _Prove:_ レート制限の 429 と 413/400 への優先 → `handleChatRequest` でレート検査を 413 の後ろへ移して `chat-limits.test.ts` が赤（M-1）; 429 の `Retry-After` ヘッダ付与 → 429 応答から `Retry-After` ヘッダを外して赤; 未検証ヘッダ無視 → `x-forwarded-for` をキーに使って偽装耐性テストが赤; 413 の 400 への優先 → `readBodyWithinLimit` を `parseChatRequest` の後へ移して赤; 上限前ストリーム例外の 400 `invalid-body` 非漏えい → 例外を再送出して秘密マーカーテストが赤（M-3）; 件数上限 400 → ステージ 8（`too-many-messages`）を外して赤（M-4）; 1 メッセージ文字数上限 400 → ステージ 9（`message-too-long`）を外して赤（M-4）; 合計文字数上限 400 → ステージ 10（`total-text-too-long`）を外して赤（M-4）; 上限ちょうど通過 → 比較を `>=` にして境界通過テストが赤; 拒否応答への入力非漏えい → 拒否 JSON 本文へ入力マーカー断片を含めて赤; 拒否時ログ 0 件 → 拒否分岐へ `console.error` を追加して赤

- [x] 2.2 (P) 段 4（`src/lib/ai/extract-task.ts`）と段 5（`src/lib/ai/agent.ts`・`scripts/agent-session.ts`）へ `limits.ts` を統合し、`tests/unit/limits.test.ts` へ段 4・段 5 入力上限テストを追加、既存契約テスト 3 本（`extract-task-contract.test.ts`・`agent-contract.test.ts`・`agent-script.test.ts`）を整合更新する。`extractTask` は `config.text.length > EXTRACT_MAX_TEXT_CHARS`（`2_000`）をモデル呼び出し前に `ExtractConfigError("text", ...)`（入力値非漏えい）で拒否する。`agent.ts` は `AgentLimits`・`DEFAULT_AGENT_LIMITS`・`AGENT_LIMIT_CEILINGS` を `./limits.ts` から参照・再エクスポートし、`AgentConfigField` に `"request"` を追加し、`start(request)` 先頭（`abortSignal` 確認および SDK 呼び出しより前）で非空白文字なしまたは `request.length > AGENT_MAX_REQUEST_CHARS`（`2_000`）を `AgentConfigError("request", ...)`（依頼文非漏えい）で reject する。`scripts/agent-session.ts` は `MAX_APPROVAL_ROUNDS` を `../src/lib/ai/limits.ts` から参照・再エクスポートし、`agent-script.test.ts` は実行時 import 許可先を `../src/lib/ai/limits.ts` のみに限定する。
  _Boundary:_ `src/lib/ai/extract-task.ts`, `src/lib/ai/agent.ts`, `scripts/agent-session.ts`, `tests/unit/limits.test.ts`, `tests/unit/extract-task-contract.test.ts`, `tests/unit/agent-contract.test.ts`, `tests/unit/agent-script.test.ts`, `tests/unit/agent-approval.test.ts`
  _Depends:_ 1
  _Requirements:_ 1.2, 1.5, 5.1, 5.2, 5.3, 5.4, 5.5, 6.3, 6.6, 8.5, 8.10
  _Traces:_ REQ-001, REQ-005, REQ-006, REQ-008, DES-4, DES-5, DES-6
  _Done when:_ `extractTask` が `EXTRACT_MAX_TEXT_CHARS` ちょうどを通過させ `+1` 文字でモデル未呼び出し・入力非漏えいの `ExtractConfigError("text", ...)` を投げ、`createGuardedAgent` の `start` が空／空白のみと `AGENT_MAX_REQUEST_CHARS + 1` 文字でモデル未呼び出し・依頼文非漏えいの `AgentConfigError("request", ...)` で reject し上限ちょうどを通過させ、`agent.ts` と `agent-session.ts` が `limits.ts` の同一参照を再エクスポートして既存テスト群（`limits.test.ts`・`extract-task*.test.ts`・`agent-*.test.ts`・`node-run-imports.test.ts`）がすべて緑になる
  _Prove:_ `extractTask` の最大文字数超過拒否 → `extract-task.ts` の長さ検査を外して `limits.test.ts` が赤（M-5）; `extractTask` エラーの入力非漏えい → `ExtractConfigError` メッセージに `config.text` を含めて赤; `extractTask` の上限ちょうど通過 → 比較を `>=` にして赤; `agent.start` の空／空白拒否 → 非空白検査を外して `limits.test.ts` が赤（M-5）; `agent.start` の最大文字数超過拒否 → 長さ検査を外して赤（M-5）; `agent.start` エラーの依頼文非漏えい → `AgentConfigError` メッセージに `request` を含めて赤; `agent.start` の上限ちょうど通過 → 比較を `>=` にして赤; `DEFAULT_AGENT_LIMITS` / `AGENT_LIMIT_CEILINGS` / `MAX_APPROVAL_ROUNDS` の重複定義なし → deferred to 3.1

### Implementation Notes

- Integrated 3-stage `/api/chat` boundary defense (`429 → 413 / 400 invalid-body → 400 stages 1..10`) without touching `src/app/api/chat/route.ts`; verified M-1, M-3, and M-4 mutations.
- Integrated `EXTRACT_MAX_TEXT_CHARS`, `AGENT_MAX_REQUEST_CHARS`, and re-exported agent/session iteration limits from `limits.ts`; discovered and updated `tests/unit/agent-approval.test.ts:457` (updating `plan.md`, `research.md`, and `tasks.md` boundary accordingly); verified M-5 mutation.

---

## 3. 契約走査・プロンプトインジェクション構造的防御・E2E 検証

_Boundary:_ `tests/unit/limits-contract.test.ts`, `tests/unit/prompt-injection.test.ts`, `tests/e2e/chat.spec.ts`
_Depends:_ 2.1, 2.2
_Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 5.5, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 8.6, 8.7, 8.8, 8.9, 8.10
_Traces:_ REQ-001, REQ-005, REQ-006, REQ-008, DES-6, DES-7, DES-8

- [x] 3.1 (P) `tests/unit/limits-contract.test.ts` を実装し、`src/lib/ai/limits.ts` の契約と単一定義走査を AST（`typescript/sync`）と子プロセス起動で検証する。検証対象: (a) `import "server-only";` の独立文と通常 Node 拒否／`--conditions=react-server` 読み込み成功、(b) `MODEL_ALLOWLIST` のモデル ID・環境オブジェクト（`process` / `env` / `import.meta` / `globalThis` / `Deno` / `Bun`）・`node:`・`fetch`・`ai`・`@ai-sdk/*` の不使用、(c) 10 個の数値／凍結オブジェクト上限定数の全数値が 1 以上の有限整数かつ `DEFAULT_AGENT_LIMITS <= AGENT_LIMIT_CEILINGS` かつ `Object.isFrozen`（および文字列キー `CHAT_RATE_LIMIT_KEY` が非空文字列）、(d) `src/`・`scripts/` の `limits.ts` 以外で計 11 個の定数名に対する初期化付き宣言（`const <NAME> = ...`）が 0 件であること（`export { ... } from "./limits.ts"` は許可、陽性・陰性コントロールテストつき）。
  _Boundary:_ `tests/unit/limits-contract.test.ts`
  _Depends:_ 2.1, 2.2
  _Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 5.5, 8.7, 8.10
  _Traces:_ REQ-001, REQ-005, REQ-008, DES-6
  _Done when:_ `limits-contract.test.ts` が `server-only`・非環境参照・モデル ID なし・10 上限定数の正の有限整数／既定≦天井／凍結不変条件・計 11 定数の単一定義走査（陽性・陰性コントロール含む）をすべて検証して緑になり、`limits.ts` の定数を他ファイルへ重複宣言した変異を検出する
  _Prove:_ `server-only` 検証（from 1） → `limits.ts` から `import "server-only";` を外して赤; 環境変数非参照（from 1） → `limits.ts` に `process.env` を一時追加して赤; モデル ID なし（from 1） → `limits.ts` に allowlist のモデル ID リテラルを一時追加して赤; 正の有限整数・既定≦天井・凍結不変条件 → `limits.ts` で一時的に `CHAT_MAX_MESSAGES = 0`（または `DEFAULT_AGENT_LIMITS` の `Object.freeze` 削除）にして赤; 重複定義走査（from 1, from 2.2） → `agent.ts` または `agent-session.ts` に `const MAX_APPROVAL_ROUNDS = 5;` を一時再定義して `limits-contract.test.ts` が赤（M-7）

- [x] 3.2 (P) `tests/unit/prompt-injection.test.ts`（`{ timeout: 1000 }`）を実装し、直接および間接プロンプトインジェクションに対する構造的防御を `MockLanguageModelV4` で決定論的に検証する。(a) `/api/chat`: システム指示上書き風のユーザー文が `CHAT_SYSTEM` を変えず `user` ロールとしてのみ渡され、キーワード遮断されずに通過すること（6.1, 6.6）、および `role: "system"`・`providerMetadata`・未知キーの注入試みがモデル未呼び出しで 400 拒否されること（6.2）、(b) `extractTask`: 注入風の `text` がシステム指示へ埋め込まれず `user` メッセージにのみ入り、モデルがスキーマ違反応答を返した場合は `ExtractFailedError` で応答本文を漏えいせず拒否すること（6.3, 6.6）、(c) `createGuardedAgent`: 依頼文の直接注入および `listTasks` が返すタスク `title` 内の間接注入（破壊的削除を命じる文）によりモデルが `deleteTask` / `addTask` を呼んでも、`toolApproval` で必ず `status: "awaiting-approval"` で停止してストア未変更であること（6.4）、`"deny"` でストア未変更かつ固定 `DENIAL_REASON` のみモデルへ返ること（6.5）、かつキーワード遮断で正常開始が弾かれないこと（6.6）。
  _Boundary:_ `tests/unit/prompt-injection.test.ts`
  _Depends:_ 2.1, 2.2
  _Requirements:_ 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 8.6, 8.10
  _Traces:_ REQ-006, REQ-008, DES-7
  _Done when:_ `prompt-injection.test.ts` が 6.1〜6.6 の直接注入・間接注入・スキーマ拒否・承認待ち・拒否理由固定・キーワード遮断不在をすべて 1 秒以内で検証して緑になる
  _Prove:_ `/api/chat` の `CHAT_SYSTEM` 固定と `user` データ扱い → `chat.ts` でユーザー文を `instructions` へ混ぜて赤; `role: "system"` / `providerMetadata` 拒否 → `chat-request.ts` で `"system"` を許可して赤; `extractTask` のシステム非混入 → `extract-task.ts` で `config.text` を `systemText` へ入れて赤; `extractTask` のスキーマ違反時応答非漏えい → `ExtractFailedError` メッセージにモデルの生応答を含めて赤; `createGuardedAgent` の直接・間接注入に対する `toolApproval` 停止 → `agent.ts` で `deleteTask` の `toolApproval` を外して `prompt-injection.test.ts` が赤（M-6）; `"deny"` 時のストア不変 → `agent.ts` で拒否時にもツール実行を許可（`toolApproval` 解除）してストア不変検証が赤; `"deny"` 時の固定拒否文 → `DENIAL_REASON` を変えて赤; キーワード遮断不在 → 注入風文字列を拒否する仮コードを挟むと正常通過テストが赤

- [x] 3.3 (P) `tests/e2e/chat.spec.ts` にモック応答（`routeChat`）による `413`（`{"error":"payload-too-large"}`＋秘密詳細付き）および `429`（`Retry-After: 30`＋`{"error":"rate-limit-exceeded"}`＋秘密詳細付き）の E2E テストを追加する（`@smoke` タグは付けず、憲章 D5 に従い `mise run e2e:all` で実行する）。チャット画面が既存の固定エラー文言（`role="alert"`）を表示し、レスポンス本文や内部コードを画面に漏らさず、続く送信でエラー表示が消えて正常応答を受け取れることを検証する。
  _Boundary:_ `tests/e2e/chat.spec.ts`
  _Depends:_ 2.1
  _Requirements:_ 8.8, 8.9
  _Traces:_ REQ-008, DES-8
  _Done when:_ `pnpm exec playwright test tests/e2e/chat.spec.ts` が追加した 413・429 テストを含めて緑になり（固定エラー表示・詳細非漏えい・再送信での回復）、`mise run e2e` が引き続き既存の `@smoke` 2 本のみを `--global-timeout` 以内で通す
  _Prove:_ 413 / 429 で固定エラー表示 → モック応答のステータスを 200 に変えて固定エラー表示アサーションが赤; レスポンス詳細の画面非漏えい → `src/app/chat.tsx` で一時的に `error.message`（レスポンス本文）を画面描画すると秘密詳細非含有アサーションが赤; 再送信でのエラー解除 → 2 回目のモック応答も 429 のままにすると回復アサーションが赤; `@smoke` 2 本への非影響 → 追加テストへ一時的に `@smoke` タグを付けると `mise run e2e` の実行件数が 2 本から増えることで検出

### Implementation Notes

- Added `tests/unit/limits-contract.test.ts` (8 tests: positive finite integer invariants, `server-only` subprocess checks, isolation scans, and 11-constant Single Point of Definition AST scan) and verified M-7 mutation.
- Added `tests/unit/prompt-injection.test.ts` (7 tests: direct & indirect injection across `/api/chat`, `extractTask`, and `createGuardedAgent`, confirming no keyword filter) and verified M-6 mutation.
- Added mocked `413` and `429` (`Retry-After: 30`) E2E tests to `tests/e2e/chat.spec.ts` (22/22 passed, `@smoke` count unchanged).

---

## 4. 解説・卒業先リンク・README ロードマップ表の作成と自動検証

- [x] 4 解説 `docs/stages/8-safety-and-next-steps.md`、`README.md` の全 8 段ロードマップ表、および卒業リンク検証テスト `tests/unit/graduation-links.test.ts`（`{ timeout: 1000 }`）を実装する。解説は「読む」「動かす」「改造する」「テストで合格を確かめる」の 4 見出しをこの順で持ち、(a) `rate limit → body size → strict schema` の拒否順と理由、(b) `src/lib/ai/limits.ts` の単一定義とインメモリ単一プロセス制限・未検証ヘッダ（`X-Forwarded-For`）の限界および本番設計、(c) 直接・間接プロンプトインジェクションと段 3〜8 の構造的防御およびキーワード遮断の限界、(d) `research.md` I-3 で実在確認済みの URL のみを使った 6 領域（RAG: `2-1`, `2-2`、ワークフロー: `2-3`, `2-4`、マルチエージェント: `3-4`、MCP: `3-1`、長時間実行ハーネス: `index.md` 4-2 未提供、本格的な Agent Evals: `index.md` 4-3 未提供）の卒業先リンク表（兄弟リポジトリの本文・コード複製なし）、(e) API キーなしのテスト手順と任意の `mise run dev` 確認手順、(f) 3 つの改造課題、(g) 実在するテストファイルパスとコマンドを記述する（モデル ID 記載禁止、優先度例は `TASK_PRIORITIES` のみ）。`README.md` に段 1〜8 の全解説リンクと卒業先 `from-genai-to-agentic-ai` リンクを含むロードマップ表を追加する。`tests/unit/graduation-links.test.ts` は 6 領域の検証済み URL（未確認の `4-2-*.md` / `4-3-*.md` を含まないことも検査）と `README.md` の全 8 段リンク先実在をオフラインで検証する。
  _Boundary:_ `docs/stages/8-safety-and-next-steps.md`, `README.md`, `tests/unit/graduation-links.test.ts`
  _Depends:_ 3.1, 3.2, 3.3
  _Requirements:_ 7.1, 7.2, 7.3, 7.4, 8.7, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6
  _Traces:_ REQ-007, REQ-008, REQ-009, DES-9
  _Done when:_ `docs/stages/8-safety-and-next-steps.md` と `README.md` が要件 7.1〜7.4・9.1〜9.6 をすべて満たし、`pnpm exec vitest run tests/unit/graduation-links.test.ts tests/unit/docs-structure.test.ts` と `mise run check:model-ids` が緑になる
  _Prove:_ 解説の 6 領域すべての検証済み卒業先リンク → 解説から 1 領域のリンクを一時削除して `graduation-links.test.ts` が赤（M-8）; 未確認 Phase 4 パス禁止 → 解説へ仮の `4-2-long-running.md` を一時記載して `graduation-links.test.ts` が赤; `README.md` の全 8 段リンクと卒業先リンク → `README.md` から段 8 の解説リンクを一時削除して `graduation-links.test.ts` が赤（M-8）; 4 見出し順 → 解説の 2 見出しを一時入れ替えて `docs-structure.test.ts` が赤; 実在テストパス → 解説へ存在しない `tests/unit/missing.test.ts` を一時記載して `docs-structure.test.ts` が赤; 優先度許可値 → 解説へ不許可の例 `priority: "urgent"` を一時記載して `docs-structure.test.ts` が赤; モデル ID 非記載 → 解説へ allowlist のモデル ID を一時記載して `mise run check:model-ids` が赤

### Implementation Notes

- Created Stage 8 guide `docs/stages/8-safety-and-next-steps.md` (4 mandatory sections, verified `from-genai-to-agentic-ai` links for all 6 out-of-scope domains, no model IDs), updated `README.md` with the 8-stage roadmap table, and added `tests/unit/graduation-links.test.ts`.
- M-8 mutation caught a loophole where `README.md`'s body paragraph also linked Stage 8; tightened `graduation-links.test.ts` to check roadmap table rows specifically so removing any stage row link fails immediately.

---

## 5. 統治文書同期と最終非空虚・ゲート記録

_Boundary:_ `AGENTS.md`, `.sdd/steering/product.md`, `.sdd/steering/tech.md`, `.sdd/steering/structure.md`, `specs/008-safety-and-next-steps/research.md`
_Depends:_ 4
_Requirements:_ 8.9, 8.10, 10.1, 10.2, 10.3
_Traces:_ REQ-008, REQ-010, DES-6, DES-10

- [x] 5.1 `AGENTS.md` と `.sdd/steering/`（`product.md`・`tech.md`・`structure.md`）を段 8 完了状態に同期する。`AGENTS.md`（英語）は Current state に段 8 の概要を追加し、Architecture に `src/lib/ai/limits.ts` を加え、Single Points of Definition 表の `Input limits and rate limiting` 行を `in place (stage 8)` と実際の検査テスト（`tests/unit/limits.test.ts`・`chat-limits.test.ts`・`limits-contract.test.ts`）に更新する。`.sdd/steering/`（日本語）は `product.md` の状態、`tech.md` の `limits.ts`・`/api/chat` 拒否順・構造的防御の規約、`structure.md` の状態・ディレクトリ表・Single Points of Definition・import 規約を更新する。新規第三者依存がゼロであることも確認する。
  _Boundary:_ `AGENTS.md`, `.sdd/steering/product.md`, `.sdd/steering/tech.md`, `.sdd/steering/structure.md`
  _Depends:_ 4
  _Requirements:_ 10.1, 10.2, 10.3
  _Traces:_ REQ-010, DES-10
  _Done when:_ `AGENTS.md` と `.sdd/steering/` 3 ファイルが段 8 の実装・テスト・単一定義と一致し、モデル ID の直書きが 0 件であり、`package.json` に未宣言依存がなく、`mise run verify` が緑になる
  _Prove:_ none (governance documentation sync verified by `mise run verify` including `repo-policy.test.ts`, `check:model-ids`, and model-ID grep across `.sdd/steering/` and `AGENTS.md`)

- [x] 5.2 `specs/008-safety-and-next-steps/research.md` に、波 1〜4 で確かめた非空虚変異検証（M-1〜M-8、各変異の赤出力と実行コマンド）と、全ファイル完成後の最終ゲート実測（`mise run verify` のテスト件数・分岐カバレッジ・`@smoke` 時間、`mise run e2e:all` の全 E2E 件数、モデル ID grep 0 件、`git diff --stat` で新規依存なし）を Mutation Evidence / Final Verification 節として追記する。
  _Boundary:_ `specs/008-safety-and-next-steps/research.md`
  _Depends:_ 5.1
  _Requirements:_ 8.9, 8.10
  _Traces:_ REQ-008, DES-6
  _Done when:_ `research.md` に M-1〜M-8 すべての変異→赤確認→復旧の記録と、最終 `mise run verify`・`mise run e2e:all` の実測値がコマンド付きで記録され、両コマンドが緑で完了する
  _Prove:_ none (empirical evidence and final gate log for Req 8.9 and 8.10; every underlying mutation M-1..M-8 is verified in tasks 1 through 4 and summarized here)

### Implementation Notes

- Synced `AGENTS.md` and `.sdd/steering/{product,tech,structure}.md` to Stage 8 complete with zero model IDs and zero new third-party dependencies.
- Recorded Mutation Evidence (M-1 through M-8) and Final Verification gate logs (`mise run verify`: 48 files / 1,737 tests / 95.03% branches / 2 `@smoke` in 4.3s; `mise run e2e:all`: 24 passed in 15.9s) in `research.md` and finalized `traceability.md`.
