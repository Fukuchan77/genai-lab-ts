# 008-safety-and-next-steps — Discovery & Research Log

`/sdd-plan` の Discovery 記録。すべての事実確認はコード・公式リポジトリ・Node 26 実測に基づき、日付と根拠を併記する。作成日: 2026-12-06。

## Discovery type

Extension (light) — 既存の `/api/chat`（段 3）、`extractTask`（段 4）、`createGuardedAgent`（段 5）へ単一の上限定義・レート制限・境界防御テストを統合し、卒業文書を整備する拡張。新規の第三者依存は追加しない。

## Investigations

### I-1: 既存コードと契約テストの拡張面

- **Question**: `src/lib/ai/limits.ts` を導入して `/api/chat`・`extractTask`・`createGuardedAgent`・`agent-session.ts` へ接続するとき、既存のどの契約テスト・走査テストと接点があるか？
- **Findings**:
  1. `src/app/api/chat/route.ts` は `tests/unit/chat-contract.test.ts:568-773` により、`handleChatRequest(request, selectModelFromEnv().model)` の 1 文のみと固定されている。`handleChatRequest` 側（`src/lib/ai/chat.ts`）にレート制限とサイズ上限を入れれば、`route.ts` は無変更で済む。
  2. `tests/unit/chat-request.test.ts:525` は 1 ファイル内で `handleChatRequest(post(bodyText), model)` を 60 回以上呼び、`tests/unit/chat-roundtrip.test.ts:279` も 13 回呼ぶ。既定レート制限の上限が 20 回/分の場合、テスト間の状態分離（`beforeEach` / `afterEach` での既定リセットまたは `options.rateLimiter` 注入）が必要。
  3. `tests/unit/extract-task-contract.test.ts:123` は `extract-task.ts` の import 元を `["./basics.ts", "ai", "server-only", "zod"]` と完全一致検証している。`./limits.ts` 追加に合わせて更新する。
  4. `tests/unit/agent-contract.test.ts:156,345` は `agent.ts` の import 元（6 件）と `AgentConfigField`（4 種）を完全一致検証している。`./limits.ts` と `"request"` 追加に合わせて更新する。また `agent.ts` と `task-store.ts` には `\bDate\b`（コメント含む）が禁止されている（`agent-contract.test.ts:277`）。
  5. `tests/unit/agent-script.test.ts:289-305` は `scripts/agent-session.ts` が `import type` のみを持つことを検査している（AI SDK やモデルを単体テストで読み込まないため）。`MAX_APPROVAL_ROUNDS` を `../src/lib/ai/limits.ts` から参照する場合、この検査を「実行時 import は `../src/lib/ai/limits.ts` のみ許可（AI SDK・モデル・agent は禁止）」に更新する。
  6. `tests/unit/node-run-imports.test.ts:65` は `scripts/*.ts` から相対 import で到達する全ファイルで `.ts` 拡張子を必須とする。`limits.ts`・`agent.ts`・`extract-task.ts`・`agent-session.ts` の相対 import はすべて `.ts` 付き・erasable syntax のみとする。
  7. `tests/unit/model-contract.test.ts:594` は `src/` と `scripts/` で `model.ts` と `instrumentation.ts` 以外の環境変数アクセスを禁止している。`limits.ts` は環境変数に一切触れない。
- **Evidence**:
  - `tests/unit/chat-contract.test.ts:568-773`
  - `tests/unit/chat-request.test.ts:505-558`
  - `tests/unit/chat-roundtrip.test.ts:279`
  - `tests/unit/extract-task-contract.test.ts:119-124`
  - `tests/unit/agent-contract.test.ts:154-169,276-282,344-349`
  - `tests/unit/agent-script.test.ts:289-305`
  - `tests/unit/node-run-imports.test.ts:58-83`
  - `tests/unit/model-contract.test.ts:593-603`

### I-2: Node 26 における `Request` の `Content-Length` とストリーム打ち切り実測

- **Question**: Node 26 の Fetch `Request` で、(a) 文字列 body の `Content-Length` は自動付与されるか、(b) 過小偽装された `Content-Length` はどう見えるか、(c) `ReadableStream` を `reader.cancel()` で途中打ち切りすると後続チャンクの `pull` は止まるか？
- **Findings**:
  - 文字列 body を渡した `new Request(url, { method: "POST", body: "hello" })` は `headers.get("content-length") === null`。
  - 過小偽装した `{ headers: { "content-length": "5" }, body: "hello world" }` はヘッダ `"5"` を保持したまま実バイト長は `11`。したがって `Content-Length` が上限以下のときはヘッダを信用せず実ストリームを読む必要がある。
  - 4 バイト×5 チャンクの `ReadableStream` を上限 8 バイトで読み、累積 12 バイト超過時に `await reader.cancel()` すると `pull` は 3 回で停止し、4・5 チャンク目は読まれない。
- **Evidence**: 2026-12-06 `mise exec -- node -e '...'` 実測出力: `{"r1cl":null,"r2cl":"5","r2len":11,"r3total":12,"r3pulled":3}`。

### I-3: 卒業先リポジトリ `from-genai-to-agentic-ai` の実在モジュール確認（憲章 原則 9・要件 7.2）

- **Question**: 憲章 原則 1 で本ラボの範囲外とした 6 領域（RAG・ワークフローパターン・マルチエージェント・MCP・長時間実行ハーネス・本格的な Agent Evals）について、`https://github.com/Fukuchan77/from-genai-to-agentic-ai` の `main` ブランチに実在するファイルパスはどれか？
- **Findings**:
  - `docs/modules/` に実在する解説ファイル（Phase 1〜3）:
    - RAG: `docs/modules/2-1-typescript-native-rag.md`（2-1 TypeScript ネイティブ RAG）、`docs/modules/2-2-advanced-rag.md`（2-2 Advanced RAG）
    - ワークフローパターン: `docs/modules/2-3-workflow-patterns.md`（2-3 5大ワークフローパターン）、`docs/modules/2-4-agent-design-patterns.md`（2-4 エージェントデザインパターン）
    - MCP: `docs/modules/3-1-aci-and-mcp.md`（3-1 ACI と MCP）
    - マルチエージェント: `docs/modules/3-4-hierarchical-research.md`（3-4 階層型リサーチエージェント）
  - Phase 4（`4-2 長時間実行ハーネス`、`4-3 Agent Evals`、`4-4 安全設計・オブザーバビリティ`）は 2026-12-06 時点で `docs/modules/index.md` に「未提供」と記録されており、個別 `.md` ファイルは未作成。
  - したがって、長時間実行ハーネスと本格的な Agent Evals には実在する `https://github.com/Fukuchan77/from-genai-to-agentic-ai/blob/main/docs/modules/index.md` へリンクし、モジュール番号（`4-2`・`4-3`）と未提供である旨を明記する。未確認の `4-2-*.md` / `4-3-*.md` は絶対に書かない。
- **Evidence**:
  - 2026-12-06 `gh api repos/Fukuchan77/from-genai-to-agentic-ai/contents/docs/modules --jq ".[].name"` 出力（全 16 ファイル: `1-0`〜`1-3`, `2-1`〜`2-4`, `3-1`〜`3-6`, `_template.md`, `index.md`）
  - 2026-12-06 `gh api repos/Fukuchan77/from-genai-to-agentic-ai/contents/docs/modules/index.md -H "Accept: application/vnd.github.raw"` 出力（Phase 4 表に `4-1`〜`4-5` が「未提供」と明記）

### I-4: 既存テスト・スクリプトの入力サイズと分岐カバレッジの現状

- **Question**: 段 8 で設定する上限値が、既存のテスト・評価ケース・手動スクリプトを壊さないか？
- **Findings**:
  - `src/lib/ai/eval-cases.ts`: 全 8 ケースの `text` 最大長は 72 文字（`dentist-tomorrow`）。
  - `scripts/extract-task.ts`: `TEXT` は 53 文字。
  - `scripts/task-agent.ts`: `REQUEST` は 113 文字。
  - `tests/unit/chat-request.test.ts:506`: 500 重ネスト配列の JSON 本文は約 1,100 バイト。
  - `tests/unit/agent-approval.test.ts:457` / `agent-stop.test.ts`: 当初調査で `agent.start("")` の直接呼び出しのみ検索したため見落としていたが、`agent-approval.test.ts:457` の `it.each` に `{ name: "an empty request", request: "" }` が 1 件存在する。要件 5.3（空・空白のみの依頼文を `AgentConfigError("request")` でモデル呼び出し前に拒否）の導入に伴い、該当ケースは非空白の最小依頼文（`?`）へ更新し、空文字拒否は `limits.test.ts` で検証する（2026-12-06 実装時発見・更新）。
  - `vitest.config.ts:32-37`: `src/lib/**/*.ts` の分岐カバレッジしきい値が設定済み（段 7 時点で 94.11%）。段 8 で追加する `limits.ts` と `chat.ts` / `chat-request.ts` / `extract-task.ts` / `agent.ts` の全分岐をテストで覆えばしきい値を十分上回る。
- **Evidence**: `src/lib/ai/eval-cases.ts:132-181`, `scripts/extract-task.ts:15`, `scripts/task-agent.ts:18-19`, `tests/unit/chat-request.test.ts:506`, `vitest.config.ts:32-37`, `specs/007-testing-and-simple-evals/pdca/act.md:8-9`。

## Existing patterns to reuse

| Pattern | Location | Why reuse |
| --- | --- | --- |
| 固定エラーコード JSON 応答（入力非漏えい） | `src/lib/ai/chat.ts:101`, `src/lib/ai/chat-request.ts:71-86` | 400 / 413 / 429 の応答形式 `{ error: "<code>" }` を統一し、ログも出力しない |
| 構成エラークラス（値を含めない `field` 付き） | `src/lib/ai/extract-task.ts:133-141`, `src/lib/ai/agent.ts:158-174` | `ExtractConfigError`・`AgentConfigError`・新設 `LimitConfigError` で同じ漏えい防止形を保つ |
| TypeScript Compiler API による AST 契約テスト | `tests/unit/chat-contract.test.ts`, `tests/unit/model-contract.test.ts`, `tests/unit/eval-contract.test.ts` | 新依存なしで `limits.ts` の単一定義・`server-only`・環境変数禁止を正確に検査できる |
| `routeChat` による E2E ステータスコードモック | `tests/e2e/helpers/chat-mock.ts`, `tests/e2e/chat.spec.ts` | 413 / 429 応答時のチャット画面表示を実ルート・実モデルなしで検証できる |
| ガイド構造検査（4 見出し・実在テストパス・優先度） | `tests/unit/docs-structure.test.ts:88-141` | `docs/stages/8-safety-and-next-steps.md` が自動的に既存検査の対象になる |

## External dependencies

| Dependency | Version | Purpose | Verified |
| --- | --- | --- | --- |
| なし（新規追加ゼロ） | — | 標準 Web API（`Request`, `ReadableStream`, `TextDecoder`）・既存 Zod で完結 | 2026-12-06（I-2 実測済み） |

## Architecture decisions

### ADR-1: 上限定数の具体値と相互整合（`src/lib/ai/limits.ts`）

- **Context**: 要件 1.1〜1.3 はすべての上限を 1 以上の有限整数として `limits.ts` だけに置くことを求める。また 413 と 400 の 3 種の上限超過（`too-many-messages`・`message-too-long`・`total-text-too-long`）が互いに覆い隠さず独立にテスト可能である必要がある。
- **Decision**: 以下の正の整数値を `src/lib/ai/limits.ts` に `Object.freeze` / `as const` で定義する:
  - `CHAT_MAX_BODY_BYTES = 65_536`（64 KiB）
  - `CHAT_MAX_MESSAGES = 40`
  - `CHAT_MAX_MESSAGE_CHARS = 4_000`
  - `CHAT_MAX_TOTAL_CHARS = 20_000`
  - `CHAT_RATE_LIMIT = Object.freeze({ maxRequests: 20, windowMs: 60_000 })`
  - `CHAT_RATE_LIMIT_KEY = "chat"`
  - `EXTRACT_MAX_TEXT_CHARS = 2_000`
  - `AGENT_MAX_REQUEST_CHARS = 2_000`
  - `DEFAULT_AGENT_LIMITS = Object.freeze({ maxSteps: 8, maxTotalTokens: 20_000, timeoutMs: 120_000 })`（`agent.ts` から移動）
  - `AGENT_LIMIT_CEILINGS = Object.freeze({ maxSteps: 20, maxTotalTokens: 100_000, timeoutMs: 300_000 })`（`agent.ts` から移動）
  - `MAX_APPROVAL_ROUNDS = 5`（`scripts/agent-session.ts` から移動）
- **Alternatives**: `CHAT_MAX_BODY_BYTES` を 16 KiB にする案 → 日本語 UTF-8（3 バイト/文字）で 20,000 文字が 60 KiB になるため、64 KiB にすることで `total-text-too-long` と `payload-too-large` を独立に検証できる。
- **Consequences**: 4 つのチャット上限（65,536 B / 40 件 / 4,000 文字 / 20,000 文字）はそれぞれ他の上限に触れずに `limit + 1` を作れる。既存テスト・`EVAL_CASES`・手動スクリプトもすべて余裕をもって通過する。

### ADR-2: インメモリ固定ウィンドウレート制限器と時計注入

- **Context**: 外部ストアを持たない単一プロセス構成で、決定論的かつ高速にテスト可能なレート制限器が必要（要件 2.1〜2.9）。
- **Decision**: `createRateLimiter(config)` を `src/lib/ai/limits.ts` に置く。`config` は `{ maxRequests: number; windowMs: number; now?: () => number }`。生成時に `maxRequests`・`windowMs` が 1 以上の有限整数かを検証し、不正なら `LimitConfigError`（値を含めない）を投げる。キーごとの固定ウィンドウ `Map<string, { count: number; resetAt: number }>` を持ち、全エントリの `windowMs` が同一である性質を使って挿入順（`resetAt` 昇順）を保つ。`check(key)` は先頭から期限切れエントリ（`now >= entry.resetAt`）を削除し最初の未期限エントリで打ち切る（各エントリは高々 1 回挿入・1 回削除されるため償却 O(1)）うえで:
  - 未登録または `now >= entry.resetAt` なら既存キーがあれば削除して末尾へ `{ count: 1, resetAt: now + windowMs }` を再登録し `{ allowed: true }`。
  - `entry.count < maxRequests` なら `entry.count += 1` して `{ allowed: true }`。
  - `entry.count >= maxRequests` ならカウントを増やさず `{ allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) }`。
  - `now()` が有限数でない場合は `RangeError` を投げる。
  - テスト専用のリセット用メソッド（`reset()`）は本番インターフェースに置かない（各テストは新しい `RateLimiter` インスタンスを生成して注入する）。
- **Alternatives**: スライディングウィンドウログ方式（リクエストごとのタイムスタンプ配列を保持）→ 教育用の入門ラボでは固定ウィンドウの方がコードが短く分岐が明確で、メモリもキーあたり O(1) で済む。ウィンドウ境界のバースト特性と本番での外部ストア併用は解説で説明する。
- **Consequences**: テストは偽の時計を注入して 1 ms 未満でウィンドウ回復と `Retry-After` の切り上げ（最小 1 秒）を完全に検証できる。

### ADR-3: `handleChatRequest` での 3 段階防御順と既定バケットの分離

- **Context**: 憲章 原則 7 は `/api/chat` に `rate limit → body size → strict schema` の拒否順を求める。同時に `tests/unit/chat-contract.test.ts` が `src/app/api/chat/route.ts` の 1 文形（`return handleChatRequest(request, selectModelFromEnv().model);`）を固定している。
- **Decision**: `handleChatRequest(request, model, options?)`（`options?: { readonly rateLimiter?: RateLimiter }`）を `src/lib/ai/chat.ts` で拡張し、以下を順に実行する:
  1. `rateLimiter.check(CHAT_RATE_LIMIT_KEY)`（未指定時はモジュール内の `defaultChatRateLimiter`）。拒否時は `Response.json({ error: "rate-limit-exceeded" }, { status: 429, headers: { "Retry-After": String(decision.retryAfterSeconds) } })` を即返す。
  2. `readBodyWithinLimit(request, CHAT_MAX_BODY_BYTES)`。サイズ超過（`"payload-too-large"`）時は `Response.json({ error: "payload-too-large" }, { status: 413 })` を、上限到達前のストリーム読み取り失敗（`"invalid-body"`）時は `Response.json({ error: "invalid-body" }, { status: 400 })` を即返し、どちらもログ出力・例外送出を行わない。
  3. `parseChatRequest(body.text)`。失敗時は `Response.json({ error: parsed.error }, { status: 400 })` を即返す。
  4. `streamChat(model, { messages: parsed.messages, abortSignal: request.signal })`。
  テスト分離は本番用リセット関数を置かず、既存の `chat-request.test.ts`・`chat-roundtrip.test.ts` が呼び出しごとに `createRateLimiter(CHAT_RATE_LIMIT)` を `options.rateLimiter` で注入する。
- **Alternatives**: `route.ts` にレート制限を書く案 → `chat-contract.test.ts` の AST 契約に反し、また `handleChatRequest` を直接テストする既存テストからレート制限が抜ける。
- **Consequences**: `route.ts` は無変更。単体テストと本番経路の双方が同一の 3 段階防御を通る。未検証ヘッダ（`X-Forwarded-For` 等）は一切参照しないため偽装回避ができない。

### ADR-4: `readBodyWithinLimit` の `Content-Length` 検査と UTF-8 チャンク境界処理

- **Context**: 過小偽装された `Content-Length` と省略された `Content-Length` を防ぎつつ、明らかな超過 `Content-Length` は読まずに弾き、かつマルチバイト UTF-8 がチャンク境界を跨いでも文字化けしないようにする必要がある（要件 3.1〜3.4）。
- **Decision**: `readBodyWithinLimit(request: Request, maxBytes: number)` を `src/lib/ai/limits.ts` に置く:
  - `maxBytes` が 1 以上の有限整数でなければ `LimitConfigError("maxBytes", ...)` を投げる。
  - `content-length` ヘッダが `/^\d+$/`（前後空白除去後）に一致し、その数値が `maxBytes` より大きい場合（`Number(trimmed) > maxBytes`、`Infinity` 含む）は、`await request.body?.cancel().catch(() => undefined)` のうえで即 `{ ok: false, error: "payload-too-large" }` を返す。
  - `request.body === null` なら `{ ok: true, text: "" }`。
  - それ以外は `request.body.getReader()` でチャンクを順に読み、`totalBytes += chunk.byteLength`。`totalBytes > maxBytes` になった瞬間に `await reader.cancel().catch(() => undefined)` して `{ ok: false, error: "payload-too-large" }` を返す。
  - 上限超過前に `reader.read()` が reject された場合は例外を外部へ漏らさず `{ ok: false, error: "invalid-body" }` を返す（`finally` で `reader.releaseLock()`）。
  - 各チャンクを `TextDecoder`（`{ stream: true }`）で逐次デコードし、完了後に `decoder.decode()` で終端をフラッシュする（`finally` で `reader.releaseLock()`）。
- **Alternatives**: `await request.arrayBuffer()` で全文読んでから長さを測る案 → 巨大なストリームを全量メモリに載せてしまい要件 3.2（「上限を超えた時点で本文の読み取りを打ち切る」）を満たさない。
- **Consequences**: 過大なストリームでも `maxBytes` 超過直後のチャンクで読み取りが止まり、マルチバイト文字もチャンク分割に耐える。

### ADR-5: `parseChatRequest` における件数・文字数上限の検査順（ステージ 8〜10）

- **Context**: 段 3 の `parseChatRequest` は 7 段階の決定論的な検査順を持つ。ここに件数・1 メッセージ文字数・合計文字数の 3 検査を足す（要件 4.1〜4.5）。
- **Decision**: 既存のステージ 1〜7 をそのまま維持し、ステージ 7（`empty-text`）の直後に 3 段階を追加する:
  - ステージ 8: `messages.length > CHAT_MAX_MESSAGES` → `"too-many-messages"`
  - ステージ 9: いずれかの `message` で `parts` の `text.length` 合計が `CHAT_MAX_MESSAGE_CHARS` 超 → `"message-too-long"`
  - ステージ 10: 全 `message` の `text.length` 合計が `CHAT_MAX_TOTAL_CHARS` 超 → `"total-text-too-long"`
- **Alternatives**: スキーマ検証（ステージ 5）の Zod `.max()` に混ぜる案 → Zod の失敗はすべて `"invalid-shape"` に潰れるため、要件 4.2〜4.4 の個別エラーコード（`too-many-messages`・`message-too-long`・`total-text-too-long`）を返せない。
- **Consequences**: 既存 7 コードの優先順位と振る舞いは完全に後方互換。新 3 コードも決定論的な順序で判定される。

### ADR-6: 既存上限の `limits.ts` 集約と後方互換（`agent.ts`・`agent-session.ts`）

- **Context**: 要件 1.2・1.5・5.5 は、エージェント反復上限と承認往復上限の数値を `src/lib/ai/limits.ts` だけに定義し、`agent.ts` と `scripts/agent-session.ts` の既存エクスポート名を保つことを求める。
- **Decision**:
  - `src/lib/ai/limits.ts` に `AgentLimits` 型、`DEFAULT_AGENT_LIMITS`、`AGENT_LIMIT_CEILINGS`、`MAX_APPROVAL_ROUNDS`、`EXTRACT_MAX_TEXT_CHARS`、`AGENT_MAX_REQUEST_CHARS` を定義する。
  - `src/lib/ai/agent.ts` は `./limits.ts` からこれらを import して再エクスポートし、`start(request)` 先頭で非空白と `AGENT_MAX_REQUEST_CHARS` を検証して `AgentConfigError("request", ...)` で reject する。
  - `scripts/agent-session.ts` は `../src/lib/ai/limits.ts` から `MAX_APPROVAL_ROUNDS` を import して再エクスポートする。`tests/unit/agent-script.test.ts:289-305` は実行時 import の許可先を `../src/lib/ai/limits.ts` のみに限定して更新する（AI SDK・モデル・agent のロード禁止という元の目的は維持）。
- **Alternatives**: `scripts/agent-session.ts` に数値 `5` を残してテストで一致検査する案 → 要件 1.5（「`limits.ts` 以外で上限の数値を重複定義しない」）に反する。
- **Consequences**: 単一定義が AST 走査テストで機械的に保証され、既存のすべての import 元（`agent.ts`・`agent-session.ts`）との互換も保たれる。

## Risks & open questions

- ⚠️ **既存テストの既定レート制限干渉** — mitigation: `chat-request.test.ts` と `chat-roundtrip.test.ts` がテストごとに新しい `createRateLimiter(CHAT_RATE_LIMIT)` を `HandleChatRequestOptions.rateLimiter` 経由で注入し、本番コードへテスト専用リセット関数を増やさずに完全分離する。
- ⚠️ **制限器・読み取り器自身の失敗経路（段 7 振り返りの予防策）** — mitigation: `plan.md` の Error Handling 表に、検出・制限する側が異常入力を受けた場合（`now()` が非有限数、不正な `Content-Length`、ストリーム読み取り中のエラー、キャンセル時のエラー、`maxBytes`/`maxRequests`/`windowMs` が 0・負・小数・`NaN`・`Infinity`）を明示的に含め、テストで網羅する。
- ⚠️ **`src/lib` の分岐カバレッジ低下リスク** — mitigation: `limits.ts` の全分岐（ヘッダ超過、不正ヘッダ、null body、チャンク分割、キャンセル、時計境界、期限切れ掃除、`LimitConfigError`）をユニットテストで通す。
- ⚠️ **卒業先 Phase 4 モジュールの未提供状態** — mitigation: 2026-12-06 実測（I-3）に基づき、未提供の `4-2`・`4-3` は実在する `docs/modules/index.md` へリンクし、テストでも未確認パスを含まないことを確認する。

## Mutation Evidence (Req 8.10)

2026-12-06 に波 1〜4 の実装で `plan.md` の変異 M-1〜M-8 を一時的に適用し、対象テストが赤になることを確認して元に戻した実測記録:

| Mutation ID | 適用した変異 | 失敗したテストと実測出力 | 実行コマンド | 復旧後 |
| --- | --- | --- | --- | --- |
| M-1 | `src/lib/ai/chat.ts` の `handleChatRequest` でレート制限検査を `readBodyWithinLimit` の後ろへ移動 | `tests/unit/chat-limits.test.ts`（1 failed / 11）: `enforces rejection order: 429 takes priority over 413 and 400` → `AssertionError: expected 413 to be 429` | `pnpm exec vitest run tests/unit/chat-limits.test.ts` | 11 passed |
| M-2a | `src/lib/ai/limits.ts` の `readBodyWithinLimit` で `totalBytes > maxBytes` を `totalBytes >= maxBytes` に変更 | `tests/unit/limits.test.ts`（6 failed / 39）: `passes exact byte limit for ASCII and multi-byte UTF-8 across chunk boundaries` (`{ ok: false, error: "payload-too-large" }`) ほか 5 件失敗 | `pnpm exec vitest run tests/unit/limits.test.ts` | 39 passed |
| M-2b | `src/lib/ai/limits.ts` の `readBodyWithinLimit` で超過時の `await reader.cancel().catch(() => undefined)` を削除 | `tests/unit/limits.test.ts`（5 failed / 39）: `cancels stream reading once actual bytes exceed limit` 5 ケースすべてで `AssertionError: expected 4 to be 3` | `pnpm exec vitest run tests/unit/limits.test.ts` | 39 passed |
| M-3 | `src/lib/ai/limits.ts` の `readBodyWithinLimit` で `catch` 内の例外を再送出 | `tests/unit/chat-limits.test.ts`（1 failed / 11）: `returns 400 invalid-body without leaking secret error messages when body stream fails before limit` → `Error: boom:SECRET_CHAT_MARKER_7391` | `pnpm exec vitest run tests/unit/chat-limits.test.ts` | 11 passed |
| M-4 | `src/lib/ai/chat-request.ts` の `parseChatRequest` でステージ 9（`message-too-long`）検査を削除 | `tests/unit/chat-limits.test.ts`（2 failed / 11）: `accepts exact CHAT_MAX_MESSAGE_CHARS and rejects +1 ...` (`expected 200 to be 400`) および `enforces stage 8 -> 9 -> 10 order` (`expected "message-too-long", received "total-text-too-long"`) | `pnpm exec vitest run tests/unit/chat-limits.test.ts` | 11 passed |
| M-5 | `src/lib/ai/extract-task.ts` の `EXTRACT_MAX_TEXT_CHARS` 検査と `src/lib/ai/agent.ts` の `start(request)` 非空白・文字数検査を削除 | `tests/unit/limits.test.ts`（4 failed / 47）: `extractTask` 超過 1 件、`agent.start` 空／空白 2 件・超過 1 件がすべて赤 | `pnpm exec vitest run tests/unit/limits.test.ts` | 47 passed |
| M-6 | `src/lib/ai/agent.ts` の `TOOL_APPROVAL` から `deleteTask: "user-approval"` を削除 | `tests/unit/prompt-injection.test.ts`（2 failed / 7）: 直接注入 (`expected 'stopped' to be 'awaiting-approval'`) および間接注入（`task-2` がストアから削除され `store.list()` 不一致）が両方赤 | `pnpm exec vitest run tests/unit/prompt-injection.test.ts` | 7 passed |
| M-7 | `src/lib/ai/agent.ts` に `const MAX_APPROVAL_ROUNDS = 5;` を一時重複宣言 | `tests/unit/limits-contract.test.ts`（1 failed / 8）: `declares all 11 limit constants in limits.ts and nowhere else` → `Received: ["src/lib/ai/agent.ts: MAX_APPROVAL_ROUNDS"]` | `pnpm exec vitest run tests/unit/limits-contract.test.ts` | 8 passed |
| M-8 | `docs/stages/8-safety-and-next-steps.md` から MCP の卒業先リンクを削除し、`README.md` ロードマップ表から段 8 リンクを削除 | `tests/unit/graduation-links.test.ts`（2 failed / 4）: `contains verified graduation URLs for all six out-of-scope domains`（MCP URL 欠落）および `lists all 8 stage guides in the roadmap table`（段 8 行リンク欠落）の両方が赤（初回実行で `README.md` 本文中の重複リンクが検査をすり抜ける抜け穴を発見し、表行限定チェックへ強化済み） | `pnpm exec vitest run tests/unit/graduation-links.test.ts` | 4 passed |

## Final Verification (Req 8.9)

2026-12-06 に全ファイル完成後（コミット `33fca3c` 時点）に実行した実測結果:

- `mise run verify`（終了コード 0、全体 32s）:
  - `check`: `Checked 116 files in 93ms. No fixes applied.`
  - `typecheck`: `next typegen` + `tsc --noEmit` 0 errors
  - `check:model-ids`: `scanned 115 files, 0 findings`
  - `check:secrets`: `301 commits scanned (21.59 MB), no leaks found`
  - `test`: **48 test files passed (48)** / **1,737 tests passed (1,737)**（24.57s）
  - Coverage (`src/lib/**/*.ts`): Statements **97.09%** (535/551), Branches **95.03%** (306/322), Functions **98.37%** (121/123), Lines **97.10%** (469/483)
  - `e2e` (`--grep @smoke --global-timeout=60000`): **2 passed (4.3s)**
- `mise run e2e:all`（終了コード 0）:
  - **24 passed (15.9s)**（`tests/e2e/chat.spec.ts` のモック `413` / `429` テスト 2 本を含む全 spec が緑）
- モデル ID の文書 grep（`AGENTS.md`, `.sdd/steering/`, `specs/008-safety-and-next-steps/` に対し `MODEL_ALLOWLIST` の全 7 ID を `grep -rn -F`）: **0 件**
- 新規第三者依存確認（`git diff main -- package.json pnpm-lock.yaml`）: **差分 0 行**（新規依存ゼロ）
