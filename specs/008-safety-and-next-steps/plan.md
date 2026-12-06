# 008-safety-and-next-steps — Technical Plan

承認済み要件（[spec.md](spec.md)）と調査記録（[research.md](research.md)・[gap-analysis.md](gap-analysis.md)）に基づき、段 8「安全性と卒業」のアーキテクチャ、コンポーネント境界、インターフェース契約、ファイル構成計画を定める。新規の第三者依存は追加しない。

## Summary

`src/lib/ai/limits.ts` をすべての安全上限（バイト数・件数・文字数・レート・エージェント反復回数）とインメモリレート制限器・バイト長制限付き本文読み取り器の唯一の置き場（Single Point of Definition）として新設する。既存の `handleChatRequest`（`src/lib/ai/chat.ts`）と `parseChatRequest`（`src/lib/ai/chat-request.ts`）に `rate limit（429）→ body size（413）→ strict schema + 件数・文字数上限（400）` の 3 段階境界防御を組み込み（`src/app/api/chat/route.ts` は無変更）、`extractTask`（段 4）・`createGuardedAgent`（段 5）・`agent-session.ts` へも `limits.ts` を接続する。加えて、プロンプトインジェクションに対する構造的防御の境界テスト、解説 `docs/stages/8-safety-and-next-steps.md`（実在確認済みの `from-genai-to-agentic-ai` リンク表つき）、`README.md` の全 8 段ロードマップ表、統治文書の同期を完了する。

## Architecture Overview

```mermaid
flowchart TD
  Client["Browser / HTTP Client"] --> Route["POST /api/chat (route.ts)"]
  Route --> Handle["handleChatRequest (chat.ts)"]
  Handle --> RL["1. Rate Limit (limits.ts)"]
  RL -->|exceeded| R429["429 + Retry-After + rate-limit-exceeded"]
  RL -->|allowed| Body["2. Bounded UTF-8 Body Reader (limits.ts)"]
  Body -->|exceeded| R413["413 + payload-too-large"]
  Body -->|within limit| Parse["3. Strict Schema + Count/Length (chat-request.ts)"]
  Parse -->|invalid| R400["400 + fixed error code"]
  Parse -->|valid| Stream["streamChat (chat.ts)"]
  Stream --> Model["Injected ModelObject"]

  Limits["src/lib/ai/limits.ts (Single Point of Definition)"] -.-> RL
  Limits -.-> Body
  Limits -.-> Parse
  Limits -.-> Extract["extractTask (extract-task.ts)"]
  Limits -.-> Agent["createGuardedAgent (agent.ts)"]
  Limits -.-> Session["runAgentSession (agent-session.ts)"]
```

- **単一の上限定義（C1）**: すべての正の整数上限、インメモリ固定ウィンドウレート制限器、バイト長制限付き本文読み取り器を `src/lib/ai/limits.ts` に集約する。
- **チャット境界防御（C2・C3）**: `src/app/api/chat/route.ts` は `handleChatRequest(request, selectModelFromEnv().model)` のまま維持し、`handleChatRequest` が 3 段階の防御（429 → 413 → 400）をモデル呼び出し前に適用する。
- **段 4・段 5 への統合（C4・C5）**: `extractTask` と `createGuardedAgent` の入力上限および既存のエージェント反復上限を `limits.ts` から参照し、既存エクスポート名との後方互換を保つ。
- **構造的防御・卒業文書・統治同期（C6〜C10）**: キーワード遮断フィルターは実装せず、直接・間接プロンプトインジェクションの境界テスト、解説・`README.md` の卒業リンク検証、E2E の 413/429 表示確認、統治文書同期を行う。

## Components

### C1: `Limits`（`src/lib/ai/limits.ts`）

- **Responsibility**: ラボ全体の入力上限・レート制限・エージェント反復上限の定数、インメモリレート制限器（時計注入可能）、および UTF-8 バイト長制限付きリクエスト本文読み取り器を提供する。
- **Public interface**:
  - 上限定数（すべて正の有限整数、`Object.freeze` 適用）:
    - `CHAT_MAX_BODY_BYTES = 65_536`
    - `CHAT_MAX_MESSAGES = 40`
    - `CHAT_MAX_MESSAGE_CHARS = 4_000`
    - `CHAT_MAX_TOTAL_CHARS = 20_000`
    - `CHAT_RATE_LIMIT = Object.freeze({ maxRequests: 20, windowMs: 60_000 })`
    - `CHAT_RATE_LIMIT_KEY = "chat"`
    - `EXTRACT_MAX_TEXT_CHARS = 2_000`
    - `AGENT_MAX_REQUEST_CHARS = 2_000`
    - `DEFAULT_AGENT_LIMITS: Readonly<Required<AgentLimits>>`（`{ maxSteps: 8, maxTotalTokens: 20_000, timeoutMs: 120_000 }`）
    - `AGENT_LIMIT_CEILINGS: Readonly<Required<AgentLimits>>`（`{ maxSteps: 20, maxTotalTokens: 100_000, timeoutMs: 300_000 }`）
    - `MAX_APPROVAL_ROUNDS = 5`
  - 型・エラー:
    - `AgentLimits`、`LimitConfigField = "maxRequests" | "windowMs" | "maxBytes"`、`LimitConfigError`（値を含めない）
    - `RateLimiterConfig = { readonly maxRequests: number; readonly windowMs: number; readonly now?: () => number }`
    - `RateLimitDecision = { readonly allowed: true } | { readonly allowed: false; readonly retryAfterSeconds: number }`
    - `RateLimiter = { check(key: string): RateLimitDecision }`
    - `ReadBodyResult = { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: "payload-too-large" | "invalid-body" }`
  - 関数:
    - `createRateLimiter(config: RateLimiterConfig): RateLimiter`
    - `readBodyWithinLimit(request: Request, maxBytes: number): Promise<ReadBodyResult>`
- **Owns**: すべての上限数値、挿入順 `Map` の先頭削除（償却 O(1)）による期限切れエントリ掃除を含むインメモリ固定ウィンドウ状態管理、`Content-Length` 早期拒否・ストリーム打ち切り・上限前読み取り失敗の安全変換（`"invalid-body"`）を含む UTF-8 バイト長制限読み取り。
- **Does NOT own**: HTTP レスポンス生成（C2）、JSON 解析・スキーマ検証（C3）、モデル呼び出し、環境変数読み取り、プロンプトインジェクションのキーワード遮断。
- **Requirements**: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4

### C2: `ChatHandler`（`src/lib/ai/chat.ts`）

- **Responsibility**: `handleChatRequest` 内で `rate limit → body size → strict schema` の 3 段階検査をモデル呼び出し前に実行し、429 / 413 / 400 の固定エラー応答または 200 ストリーム応答を返す。
- **Public interface**:
  - `HandleChatRequestOptions = { readonly rateLimiter?: RateLimiter }`
  - `handleChatRequest(request: Request, model: ModelObject, options?: HandleChatRequestOptions): Promise<Response>`
  - 既存の `CHAT_SYSTEM`、`CHAT_STREAM_ERROR_TEXT`、`StreamChatOptions`、`streamChat` は変更なし（テスト専用のリセット関数は公開しない）。
- **Owns**: 既定バケット用レート制限器インスタンス（`CHAT_RATE_LIMIT`）、3 段階の実行順、429（`Retry-After` 付き）・413・400（`"invalid-body"` 含む）の JSON レスポンス生成とログ非出力。
- **Does NOT own**: `src/app/api/chat/route.ts` の変更（無変更）、プロキシヘッダからの IP 抽出（未検証ヘッダは一切読まない）、上限数値の定義（C1）、JSON スキーマ・件数・文字数検査の内部実装（C3）。
- **Requirements**: 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 4.6, 4.7, 6.1, 6.2

### C3: `ChatRequestValidator`（`src/lib/ai/chat-request.ts`）

- **Responsibility**: 既存の 7 段階厳格スキーマ検証に加え、`limits.ts` の件数・1 メッセージ文字数・合計文字数の 3 上限をステージ 8〜10 として検証する。
- **Public interface**:
  - `ChatRequestErrorCode`（既存 7 コード＋`"too-many-messages" | "message-too-long" | "total-text-too-long"`）
  - `parseChatRequest(bodyText: string): ChatRequestResult`（既存シグネチャ維持）
- **Owns**: ステージ 1〜10 の決定論的検査順と固定エラーコード返却。
- **Does NOT own**: レート制限（C1/C2）、バイトサイズ制限（C1/C2）、上限数値の定義（C1）、キーワード遮断（6.6）。
- **Requirements**: 1.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 6.2, 6.6

### C4: `ExtractTaskLimits`（`src/lib/ai/extract-task.ts`）

- **Responsibility**: `extractTask` の事前検証（`validate`）で `EXTRACT_MAX_TEXT_CHARS` を適用し、超過時にモデルを呼ばず入力非漏えいの `ExtractConfigError` を投げる。
- **Public interface**: 既存エクスポート（`extractTask`、`ExtractConfigError`、`TASK_SCHEMA` 等）を変更しない。
- **Owns**: `config.text.length > EXTRACT_MAX_TEXT_CHARS` の判定と `ExtractConfigError("text", ...)` 送出。
- **Does NOT own**: `EXTRACT_MAX_TEXT_CHARS` の数値定義（C1）、スキーマ定義の変更、キーワード遮断。
- **Requirements**: 1.5, 5.1, 5.2, 6.3, 6.6

### C5: `AgentLimitsIntegration`（`src/lib/ai/agent.ts`・`scripts/agent-session.ts`）

- **Responsibility**: `agent.ts` と `agent-session.ts` の反復上限を `limits.ts` からの参照・再エクスポートへ統一し、`agent.start(request)` 先頭で非空白および `AGENT_MAX_REQUEST_CHARS` を検証する。
- **Public interface**:
  - `agent.ts`: `AgentConfigField` に `"request"` を追加。`DEFAULT_AGENT_LIMITS`・`AGENT_LIMIT_CEILINGS`・`AgentLimits` を `./limits.ts` から再エクスポート。
  - `agent-session.ts`: `MAX_APPROVAL_ROUNDS` を `../src/lib/ai/limits.ts` から再エクスポート。
- **Owns**: `start(request)` における `AgentConfigError("request", ...)` の送出と後方互換の再エクスポート。
- **Does NOT own**: 反復上限・文字数上限の数値定義（C1）、時計読み取り（`agent.ts` は `\bDate\b` 禁止を維持）、承認規則の変更。
- **Requirements**: 1.5, 5.3, 5.4, 5.5, 6.4, 6.5, 6.6

### C6: `LimitsAndChatTests`（`tests/unit/limits.test.ts`・`tests/unit/chat-limits.test.ts`・`tests/unit/limits-contract.test.ts`・既存テスト調整）

- **Responsibility**: `limits.ts` 単体、`/api/chat` の 429 / 413 / 400 と拒否順・非漏えい、`extractTask` / `createGuardedAgent` の入力上限、および `limits.ts` の単一定義・`server-only`・環境変数禁止をオフライン・決定論的に検証する。
- **Public interface**: Vitest テストスイート（モックのみ 1 件 `{ timeout: 1000 }`）。
- **Owns**: 8.1〜8.5・8.7（契約部分）・8.10 の自動検証と、既存契約・振る舞いテスト 6 ファイル（`chat-request.test.ts`・`chat-roundtrip.test.ts`・`extract-task-contract.test.ts`・`agent-contract.test.ts`・`agent-script.test.ts`・`agent-approval.test.ts`）の整合更新。
- **Does NOT own**: 実 LLM 呼び出し、ネットワーク通信、実時計スリープ。
- **Requirements**: 1.1〜1.5, 2.1〜2.9, 3.1〜3.5, 4.1〜4.7, 5.1〜5.5, 8.1, 8.2, 8.3, 8.4, 8.5, 8.7, 8.9, 8.10

### C7: `PromptInjectionTests`（`tests/unit/prompt-injection.test.ts`）

- **Responsibility**: 直接プロンプトインジェクションとツール結果経由の間接プロンプトインジェクションに対し、`/api/chat`・`extractTask`・`createGuardedAgent` の構造的防御が保たれ、キーワード遮断フィルターが存在しないことを検証する。
- **Public interface**: Vitest テストスイート（`MockLanguageModelV4` のみ、`{ timeout: 1000 }`）。
- **Owns**: 6.1〜6.6・8.6 の境界検証。
- **Does NOT own**: 検出フィルターの実装。
- **Requirements**: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 8.6, 8.10

### C8: `ChatE2ELimitsTests`（`tests/e2e/chat.spec.ts`）

- **Responsibility**: `/api/chat` が `413` または `429`（`Retry-After` 付き）を返したときにチャット画面が既存の固定エラー表示を出し、レスポンス詳細を漏らさず再送信できることをモック応答で検証する。
- **Public interface**: Playwright テストケース（`routeChat` モック使用。憲章 Additional Constraints D5 と要件 8.9 に従い、`@smoke` は既存の 2 本を維持して `mise run verify` の時間上限を守り、本ケースは CI 必須ジョブ `verify` が実行する `mise run e2e:all` で検証する）。
- **Owns**: 8.8 の画面エラー表示・非漏えい・回復の検証。
- **Does NOT own**: `src/app/chat.tsx` の UI 変更、実 API 呼び出し。
- **Requirements**: 8.8, 8.9

### C9: `Stage8GuideAndGraduation`（`docs/stages/8-safety-and-next-steps.md`・`README.md`・`tests/unit/graduation-links.test.ts`）

- **Responsibility**: 段 8 の解説（4 見出し・構造的防御・限界・6 領域の検証済み卒業先リンク表）、`README.md` の全 8 段ロードマップ表、およびこれらをオフラインで検査する自動テストを提供する。
- **Public interface**: ドキュメント 2 件と Vitest テスト 1 件。
- **Owns**: 7.1〜7.4、8.7（卒業先・README 部分）、9.1〜9.6。
- **Does NOT own**: 兄弟リポジトリ本文の複製、卒業先リポジトリ側の逆リンク PR、外部 HTTP 通信を伴うリンクチェック。
- **Requirements**: 7.1, 7.2, 7.3, 7.4, 8.7, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6

### C10: `GovernanceSync`（`AGENTS.md`・`.sdd/steering/product.md`・`tech.md`・`structure.md`）

- **Responsibility**: 段 8 完了状態、`src/lib/ai/limits.ts` の単一定義、`/api/chat` の拒否順、構造的防御の規約を統治文書へ同期する。
- **Public interface**: 統治マークダウン文書 4 件。
- **Owns**: 10.1, 10.2（10.3 は新規依存なしのため追加なしを確認）。
- **Does NOT own**: ソースコードや憲章の改正（憲章 1.2.0 はすでに段 8 の要件を含んでおり改正不要）。
- **Requirements**: 10.1, 10.2, 10.3

## Data Model

```mermaid
erDiagram
  LIMITS_MODULE ||--o{ RATE_WINDOW : manages
  RATE_WINDOW {
    string key
    number count
    number resetAt
  }
  CHAT_LIMITS {
    number CHAT_MAX_BODY_BYTES
    number CHAT_MAX_MESSAGES
    number CHAT_MAX_MESSAGE_CHARS
    number CHAT_MAX_TOTAL_CHARS
    number maxRequests
    number windowMs
  }
  AGENT_AND_EXTRACT_LIMITS {
    number EXTRACT_MAX_TEXT_CHARS
    number AGENT_MAX_REQUEST_CHARS
    number maxSteps
    number maxTotalTokens
    number timeoutMs
    number MAX_APPROVAL_ROUNDS
  }
```

| Entity / Constant | Value / Fields | Type | Notes |
| --- | --- | --- | --- |
| `CHAT_MAX_BODY_BYTES` | `65_536` | `number` | UTF-8 実バイト長上限（64 KiB） |
| `CHAT_MAX_MESSAGES` | `40` | `number` | 1 リクエスト内の最大メッセージ件数 |
| `CHAT_MAX_MESSAGE_CHARS` | `4_000` | `number` | 1 メッセージ内テキストパーツ文字数合計の上限 |
| `CHAT_MAX_TOTAL_CHARS` | `20_000` | `number` | 全メッセージのテキスト文字数合計の上限 |
| `CHAT_RATE_LIMIT` | `{ maxRequests: 20, windowMs: 60_000 }` | `Readonly<{ maxRequests: number; windowMs: number }>` | `Object.freeze`。既定バケットキーは `CHAT_RATE_LIMIT_KEY = "chat"` |
| `EXTRACT_MAX_TEXT_CHARS` | `2_000` | `number` | `extractTask` の `config.text.length` 上限 |
| `AGENT_MAX_REQUEST_CHARS` | `2_000` | `number` | `createGuardedAgent` の `start(request)` 文字数上限 |
| `DEFAULT_AGENT_LIMITS` | `{ maxSteps: 8, maxTotalTokens: 20_000, timeoutMs: 120_000 }` | `Readonly<Required<AgentLimits>>` | `Object.freeze`、`agent.ts` から再エクスポート |
| `AGENT_LIMIT_CEILINGS` | `{ maxSteps: 20, maxTotalTokens: 100_000, timeoutMs: 300_000 }` | `Readonly<Required<AgentLimits>>` | `Object.freeze`、`agent.ts` から再エクスポート |
| `MAX_APPROVAL_ROUNDS` | `5` | `number` | `scripts/agent-session.ts` から再エクスポート |
| `LimitConfigError` | `field: "maxRequests" \| "windowMs" \| "maxBytes"` | `class extends Error` | 入力値・`cause` を含めない |

## Interfaces / Contracts

### `/api/chat` 境界防御の拒否順と応答契約

| 順序 | 検査 | ステータス | 追加ヘッダ | レスポンス JSON 本文 | モデル呼び出し | ログ出力 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | レート制限（既定キー `"chat"`） | `429` | `Retry-After: <1以上の整数秒>` | `{"error":"rate-limit-exceeded"}` | 0 回 | なし |
| 2a | 本文 UTF-8 バイト長（`> 65_536`） | `413` | なし | `{"error":"payload-too-large"}` | 0 回 | なし |
| 2b | 上限到達前の本文ストリーム読み取り失敗 | `400` | なし | `{"error":"invalid-body"}` | 0 回 | なし |
| 3a | 既存 7 段階厳格スキーマ（段 3） | `400` | なし | `{"error":"<既存7コード>"}` | 0 回 | なし |
| 3b | メッセージ件数（`> 40`） | `400` | なし | `{"error":"too-many-messages"}` | 0 回 | なし |
| 3c | 1 メッセージ文字数（`> 4_000`） | `400` | なし | `{"error":"message-too-long"}` | 0 回 | なし |
| 3d | 合計文字数（`> 20_000`） | `400` | なし | `{"error":"total-text-too-long"}` | 0 回 | なし |

### 卒業先リンク対応表（2026-12-06 `gh api` 実測済み・`research.md` I-3）

ベース URL: `https://github.com/Fukuchan77/from-genai-to-agentic-ai/blob/main/`

| 本ラボの範囲外領域（憲章 原則 1） | 卒業先モジュール | 実在確認済み相対パス | 状態（2026-12-06） |
| --- | --- | --- | --- |
| RAG | 2-1 TypeScript ネイティブ RAG / 2-2 Advanced RAG | `docs/modules/2-1-typescript-native-rag.md`, `docs/modules/2-2-advanced-rag.md` | 提供済み |
| ワークフローパターン | 2-3 5大ワークフローパターン / 2-4 エージェントデザインパターン | `docs/modules/2-3-workflow-patterns.md`, `docs/modules/2-4-agent-design-patterns.md` | 提供済み |
| マルチエージェント | 3-4 階層型リサーチエージェント | `docs/modules/3-4-hierarchical-research.md` | 提供済み |
| MCP | 3-1 ACI と MCP | `docs/modules/3-1-aci-and-mcp.md` | 提供済み |
| 長時間実行ハーネス | 4-2 長時間実行ハーネス（モジュール一覧の Phase 4） | `docs/modules/index.md` | 未提供（一覧へリンク） |
| 本格的な Agent Evals | 4-3 Agent Evals（モジュール一覧の Phase 4） | `docs/modules/index.md` | 未提供（一覧へリンク） |

## File Structure Plan

| File | Create/Modify | Responsibility |
| --- | --- | --- |
| `src/lib/ai/limits.ts` | Create | Defines all input, rate, and agent-iteration limit constants, the injectable-clock in-memory rate limiter, and the bounded UTF-8 body reader. |
| `src/lib/ai/chat.ts` | Modify | Applies rate limit (429), bounded body read (413 / 400 `invalid-body`), and strict schema (400) in order inside `handleChatRequest` with an optional injected `RateLimiter`. |
| `src/lib/ai/chat-request.ts` | Modify | Adds message count, per-message length, and total length checks (stages 8–10) using constants from `limits.ts`. |
| `src/lib/ai/extract-task.ts` | Modify | Enforces `EXTRACT_MAX_TEXT_CHARS` from `limits.ts` before calling the model, throwing non-leaking `ExtractConfigError`. |
| `src/lib/ai/agent.ts` | Modify | Imports and re-exports agent limits from `limits.ts`, adds `"request"` to `AgentConfigField`, and rejects blank or over-limit requests before calling the model. |
| `scripts/agent-session.ts` | Modify | Imports and re-exports `MAX_APPROVAL_ROUNDS` from `../src/lib/ai/limits.ts` so the numeric literal lives in one place. |
| `tests/unit/limits.test.ts` | Create | Tests `limits.ts` constants, `createRateLimiter`, `readBodyWithinLimit`, and `extractTask` / `createGuardedAgent` input limits. |
| `tests/unit/chat-limits.test.ts` | Create | Tests `/api/chat` 429 / 413 / 400 limits, rejection precedence order, header-spoofing resistance, and error/log non-leakage. |
| `tests/unit/limits-contract.test.ts` | Create | Enforces `limits.ts` `server-only`, zero env/model-ID/network/file access, positive integer invariants, and single-point-of-definition scans. |
| `tests/unit/prompt-injection.test.ts` | Create | Verifies structural prompt-injection defenses across `/api/chat`, `extractTask`, and `createGuardedAgent` (direct and tool-result indirect injection). |
| `tests/unit/graduation-links.test.ts` | Create | Verifies Stage 8 guide graduation links for all 6 out-of-scope domains and `README.md`'s 8-stage roadmap table links. |
| `tests/unit/chat-request.test.ts` | Modify | Injects a fresh `RateLimiter` per test via `HandleChatRequestOptions` so existing request validation tests stay isolated. |
| `tests/unit/chat-roundtrip.test.ts` | Modify | Injects a fresh `RateLimiter` per test via `HandleChatRequestOptions` so existing multi-turn roundtrip tests stay isolated. |
| `tests/unit/extract-task-contract.test.ts` | Modify | Adds `"./limits.ts"` to the allowed import list of `src/lib/ai/extract-task.ts`. |
| `tests/unit/agent-contract.test.ts` | Modify | Adds `"./limits.ts"` to allowed imports of `agent.ts` and `"request"` to the `AgentConfigField` type check. |
| `tests/unit/agent-script.test.ts` | Modify | Allows `../src/lib/ai/limits.ts` as the sole runtime import of `scripts/agent-session.ts` while continuing to forbid AI SDK, model, and agent imports. |
| `tests/unit/agent-approval.test.ts` | Modify | Replaces the Stage 5 empty-request row (`request: ""`) with a non-blank minimal request (`"?"`) so Stage 8 Req 5.3's blank-request rejection does not conflict with the approval-rule test. |
| `tests/e2e/chat.spec.ts` | Modify | Adds mocked `413` and `429` response tests confirming fixed error display, non-leakage, and recovery on next send. |
| `docs/stages/8-safety-and-next-steps.md` | Create | Stage 8 guide with 4 mandatory sections, limits/rate-limiting and structural prompt-injection explanations, verified graduation links, exercises, and test paths. |
| `README.md` | Modify | Adds the 8-stage roadmap table linking to all 8 stage guides and `from-genai-to-agentic-ai`. |
| `AGENTS.md` | Modify | Updates Current state, Architecture, and Single Points of Definition table for Stage 8 completion. |
| `.sdd/steering/product.md` | Modify | Updates product status to Stage 8 complete. |
| `.sdd/steering/tech.md` | Modify | Documents `limits.ts`, `/api/chat` rejection order, and structural prompt-injection conventions. |
| `.sdd/steering/structure.md` | Modify | Updates status, directory map, Single Points of Definition (`limits.ts`), and import rules for Stage 8. |
| `specs/008-safety-and-next-steps/research.md` | Modify | Records empirical non-vacuous mutation evidence (Req 8.10) mapping each Stage 8 mutation to its failing test and command. |

## Mutation Verification Plan (Req 8.10)

実装の各波で以下の変異を一時的に適用して対象テストが赤になることを確かめ（非空虚）、結果を `specs/008-safety-and-next-steps/research.md` の Mutation Evidence 表に記録する:

| Mutation ID | 対象と壊し方 | 失敗するべきテスト | 実行コマンド |
| --- | --- | --- | --- |
| M-1 | `handleChatRequest` でレート制限検査を飛ばす（または 413 の後ろへ移す） | `tests/unit/chat-limits.test.ts`（429・拒否順） | `pnpm exec vitest run tests/unit/chat-limits.test.ts` |
| M-2 | `readBodyWithinLimit` で `totalBytes > maxBytes` を `>=` に変える、または `reader.cancel()` を省く | `tests/unit/limits.test.ts`（境界ちょうど・ストリーム打ち切り） | `pnpm exec vitest run tests/unit/limits.test.ts` |
| M-3 | `readBodyWithinLimit` で `reader.read()` 例外をそのまま再送出する | `tests/unit/chat-limits.test.ts`（400 `invalid-body` 非漏えい） | `pnpm exec vitest run tests/unit/chat-limits.test.ts` |
| M-4 | `parseChatRequest` で `too-many-messages` / `message-too-long` / `total-text-too-long` のいずれかを外す | `tests/unit/chat-limits.test.ts`（400 件数・文字数上限） | `pnpm exec vitest run tests/unit/chat-limits.test.ts` |
| M-5 | `extract-task.ts` の `EXTRACT_MAX_TEXT_CHARS` 検査、または `agent.ts` の `request` 検査を外す | `tests/unit/limits.test.ts`（段 4/5 入力上限） | `pnpm exec vitest run tests/unit/limits.test.ts` |
| M-6 | `agent.ts` で `deleteTask` の `toolApproval` を外す | `tests/unit/prompt-injection.test.ts`（間接注入承認待ち） | `pnpm exec vitest run tests/unit/prompt-injection.test.ts` |
| M-7 | `limits.ts` の定数を別ファイルに重複定義する | `tests/unit/limits-contract.test.ts`（単一定義走査） | `pnpm exec vitest run tests/unit/limits-contract.test.ts` |
| M-8 | `docs/stages/8-safety-and-next-steps.md` から 6 領域のリンク 1 件、または `README.md` から段 8 リンクを消す | `tests/unit/graduation-links.test.ts` | `pnpm exec vitest run tests/unit/graduation-links.test.ts` |

## Error Handling & Edge Cases

段 7 の振り返り（[act.md](../007-testing-and-simple-evals/pdca/act.md)）の予防策に従い、制限・検出する側自身の異常入力・境界条件も含めて列挙する:

- `createRateLimiter` に `0`・負数・小数・`NaN`・`Infinity` の `maxRequests` または `windowMs` → 生成時に `LimitConfigError` を投げる（値を含めない）（Req 2.2）。
- 注入時計 `now()` が `NaN`・`Infinity`・`-Infinity` を返す → `RangeError` を投げる（不正時刻で無制限許可にならない）。
- レート制限の残り時間が 1 ミリ秒〜999 ミリ秒、または時計の微小な巻き戻し → `Math.max(1, Math.ceil((resetAt - now) / 1000))` により `Retry-After` は常に 1 以上の整数秒になる（Req 2.4, 2.9）。
- 期限切れキーの蓄積 → 固定 `windowMs` では全エントリが `resetAt` 昇順で `Map` に挿入されるため、`check(key)` の先頭で `for (const [k, entry] of windows) { if (now < entry.resetAt) break; windows.delete(k); }` を実行し、ウィンドウ更新時は既存キーを `delete` してから末尾へ再 `set` する。これにより各エントリの挿入・削除は高々 1 回（償却 O(1)）となり、再訪されない期限切れキーも確実に解放される。時計が大きく進んだ後に期限切れエントリが残らないことを独立テストで検証する。
- `readBodyWithinLimit` に `0`・負数・小数・`NaN` の `maxBytes` → `LimitConfigError("maxBytes", ...)` を投げる（Req 1.3）。
- `Content-Length` が妥当な正の整数で `> maxBytes`（例: `"999999999999"`）→ 本文を読まずキャンセルして即 `413`（Req 3.3）。
- `Content-Length` が省略・非数値（`"abc"`, `"-1"`, `"1.5"`）・実際より小さい偽装値 → ヘッダを信用せずストリームから実 UTF-8 バイト長を計測し、超過したチャンクで即 `reader.cancel()` して `413`（Req 3.2）。
- マルチバイト UTF-8 文字（日本語 3 バイト・絵文字 4 バイト）がチャンク境界を跨ぐ・ちょうど `maxBytes` バイトに収まる → `TextDecoder` `{ stream: true }` で破損せずデコードし、境界ちょうどは通過、`+1` バイトは `413`（Req 3.4）。
- `request.body === null` → 0 バイトとして通過し、後段の `parseChatRequest("")` が `400 invalid-json` を返す。
- ストリーム読み取り中の `reader.read()` エラーやキャンセルエラー → 上限超過時の `reader.cancel()` 失敗は握りつぶして `413` 応答を壊さず、上限到達前に `reader.read()` が reject された場合は例外や内部メッセージを漏らさず `{ ok: false, error: "invalid-body" }` を返し、`handleChatRequest` が HTTP `400`（`{"error":"invalid-body"}`、ログなし、モデル未呼び出し）で終了する（秘密マーカーを含む `pull()` 例外テストで検証）。`finally` で `reader.releaseLock()` を確実に呼ぶ。
- 複数違反が同時に起きるリクエスト → 常に `429 > 413 > 400（既存 7 段階 > too-many-messages > message-too-long > total-text-too-long）` の順で判定し、モデルを呼ばずログも出さない（Req 3.5, 4.6, 4.7）。
- `agent.start(request)` に空文字・空白のみ・`AGENT_MAX_REQUEST_CHARS + 1` 文字（たとえ `abortSignal` が発火済みでも）→ SDK を呼ばずに `AgentConfigError("request", ...)` で reject し、依頼文を漏らさない（Req 5.3）。
- `extractTask` に `EXTRACT_MAX_TEXT_CHARS + 1` 文字 → モデルを呼ばずに `ExtractConfigError("text", ...)` を投げ、入力文を漏らさない（Req 5.1）。

## Constitution Compliance

| Principle | Status | Notes |
| --- | --- | --- |
| 1. 入門ラボの範囲を守る | ✅ | RAG・ワークフロー・マルチエージェント・MCP・長時間実行・本格 Evals は実装せず、検証済み URL で `from-genai-to-agentic-ai` へリンクするのみ。複製なし。 |
| 2. 1 段は 4 点で完成 | ✅ | `specs/008-safety-and-next-steps/`、`docs/stages/8-safety-and-next-steps.md`、`src/lib/ai/limits.ts` ほか、`tests/unit/*` + `tests/e2e/chat.spec.ts` の 4 点を揃える。 |
| 3. 品質ゲートは 1 つ・決定論的・空振りしない | ✅ | 全テストはオフライン・モック・注入時計で決定論的。外部リンク確認は `research.md` で済ませ、自動テストはオフライン検査のみ。非空虚変異を `research.md` に記録する。 |
| 4. テストを先に書く | ✅ | 実装タスクは RED → GREEN → REFACTOR を厳守する。 |
| 5. モデル注入・allowlist のみ | ✅ | モデル ID を一切直書きしない。`extractTask`・`streamChat`・`createGuardedAgent` のモデル注入契約を維持。 |
| 6. 停止条件・承認・不信データ | ✅ | `toolApproval`・停止条件 3 種・`eval(` / `new Function` 禁止を維持し、直接・間接注入に対する境界テストを追加。 |
| 7. 型と境界を固定 | ✅ | TS `strict`、`any` 禁止、`server-only`、`/api/chat` の `rate limit → body size → strict schema` 順と 5 種上限（件数・文字数・バイト数・レート・反復回数）を `limits.ts` に明示。 |
| 8. 秘密情報とサプライチェーン | ✅ | 400/413/429 と構成エラー・ログに入力や秘密情報を出さない。環境変数は読まない。新規依存なし。 |
| 9. 事実は実測で確定 | ✅ | Node 26 の `Request` 挙動と `from-genai-to-agentic-ai` の実在モジュール URL を 2026-12-06 に実測し `research.md` に記録済み。版番号ハードコードなし。 |
| 10. 依存は plan に宣言 | ✅ | 新規依存ゼロを明示宣言。 |
| 11. 段階ゲートを飛ばさない | ✅ | 段 7 マージ後に段 8 を着手。各フェーズは人間承認＋異モデルファミリーの敵対的レビューを実施。 |

## Requirements Traceability

| Requirement ID | Component(s) |
| --- | --- |
| 1.1 | C1, C6 |
| 1.2 | C1, C5, C6 |
| 1.3 | C1, C6 |
| 1.4 | C1, C6 |
| 1.5 | C1, C3, C4, C5, C6 |
| 2.1 | C1, C6 |
| 2.2 | C1, C6 |
| 2.3 | C1, C6 |
| 2.4 | C1, C6 |
| 2.5 | C1, C6 |
| 2.6 | C1, C6 |
| 2.7 | C2, C6 |
| 2.8 | C2, C6 |
| 2.9 | C2, C6 |
| 3.1 | C1, C2, C6 |
| 3.2 | C1, C2, C6 |
| 3.3 | C1, C2, C6 |
| 3.4 | C1, C2, C6 |
| 3.5 | C2, C6 |
| 4.1 | C3, C6 |
| 4.2 | C3, C6 |
| 4.3 | C3, C6 |
| 4.4 | C3, C6 |
| 4.5 | C2, C3, C6 |
| 4.6 | C2, C6 |
| 4.7 | C2, C3, C6 |
| 5.1 | C4, C6 |
| 5.2 | C4, C6 |
| 5.3 | C5, C6 |
| 5.4 | C5, C6 |
| 5.5 | C1, C5, C6 |
| 6.1 | C2, C7 |
| 6.2 | C2, C3, C7 |
| 6.3 | C4, C7 |
| 6.4 | C5, C7 |
| 6.5 | C5, C7 |
| 6.6 | C3, C4, C5, C7 |
| 7.1 | C9 |
| 7.2 | C9 |
| 7.3 | C9 |
| 7.4 | C9 |
| 8.1 | C6 |
| 8.2 | C6 |
| 8.3 | C6 |
| 8.4 | C6 |
| 8.5 | C6 |
| 8.6 | C7 |
| 8.7 | C6, C9 |
| 8.8 | C8 |
| 8.9 | C6, C8 |
| 8.10 | C6, C7 |
| 9.1 | C9 |
| 9.2 | C9 |
| 9.3 | C9 |
| 9.4 | C9 |
| 9.5 | C9 |
| 9.6 | C9 |
| 10.1 | C10 |
| 10.2 | C10 |
| 10.3 | C10 |
