# 008-safety-and-next-steps — Implementation Gap Analysis

承認済み要件（[spec.md](spec.md)）と既存コードベースとのギャップ・統合制約・実装アプローチの選択肢を整理する。本資料は判断のための情報であり、最終決定は [plan.md](plan.md) で行う。作成日: 2026-12-06。

## Analysis Summary

- **対象範囲**: 入力上限・レート制限の単一定義（`src/lib/ai/limits.ts`）を新設し、`/api/chat`（`chat.ts` / `chat-request.ts`）・`extractTask`（`extract-task.ts`）・`createGuardedAgent`（`agent.ts`）・`agent-session.ts` に統合する。加えて、プロンプトインジェクションの構造的防御テスト、解説（`docs/stages/8-safety-and-next-steps.md`）、`README.md` の全 8 段ロードマップ表、統治文書同期を行う。
- **主要な統合制約（既存テスト契約との衝突ポイント 5 件）**:
  1. `src/app/api/chat/route.ts` は `tests/unit/chat-contract.test.ts:568-773` により、`handleChatRequest(request, selectModelFromEnv().model)` の 1 文のみと AST で厳格に固定されている。レート制限・サイズ上限は `handleChatRequest` 側（`src/lib/ai/chat.ts`）に置けば `route.ts` を無変更で保てる。
  2. `tests/unit/chat-request.test.ts:525` は 1 ファイル内で `handleChatRequest(post(bodyText), model)` を 60 回以上連続実行し、`tests/unit/chat-roundtrip.test.ts:279` も 13 回実行する。既定のレート制限器がプロセス共通のシングルトンのままだと、既存テストが途中で 429 を踏む。
  3. `tests/unit/extract-task-contract.test.ts:123` と `tests/unit/agent-contract.test.ts:156,345` は、許可された import 元の一覧と `AgentConfigField` のユニオン型を完全一致で検査している。`./limits.ts` の参照と `"request"` フィールドの追加に合わせて契約テストの更新が必要。
  4. `tests/unit/agent-script.test.ts:289-305` は `scripts/agent-session.ts` が実行時 import を一切持たない（`import type` のみ）ことを検査している。`MAX_APPROVAL_ROUNDS` を `src/lib/ai/limits.ts` から参照すると、この契約テストの調整（または値引き渡し設計）が必要。
  5. `tests/unit/agent-contract.test.ts:277` は `agent.ts` と `task-store.ts` に `\bDate\b`（コメント含む）を禁止し、`tests/unit/eval-contract.test.ts:185-206` は `eval-*.ts` の時計参照を禁止している。時計を使うレート制限器は `limits.ts` に閉じ込める必要がある。
- **卒業先 URL の実測結果**: `gh api repos/Fukuchan77/from-genai-to-agentic-ai/contents/docs/modules` と `docs/modules/index.md` の確認（2026-12-06）により、Phase 1〜3（RAG: `2-1`, `2-2`、ワークフロー: `2-3`, `2-4`、MCP: `3-1`、マルチエージェント: `3-4`）は個別 `.md` が実在し、Phase 4（`4-2 長時間実行ハーネス`、`4-3 Agent Evals`）は未提供で `docs/modules/index.md` に一覧のみ存在する。
- **推奨アプローチ**: **ハイブリッド型**（新設モジュール `src/lib/ai/limits.ts` に定数とインメモリレート制限器を集約し、既存の `chat.ts`・`chat-request.ts`・`extract-task.ts`・`agent.ts`・`agent-session.ts` を最小変更で接続）。新規の第三者依存は不要。

## Per-Requirement Gap Table

| Req | 概要 | 分類 | 既存コード・テストの現状（Evidence） | ギャップと統合上の注意点 |
| --- | --- | --- | --- | --- |
| Req 1 | 入力上限と反復上限の単一の定義（`src/lib/ai/limits.ts`） | 🆕 Missing | `src/lib/ai/limits.ts` は未作成。既存上限は `src/lib/ai/agent.ts:58-69`（`DEFAULT_AGENT_LIMITS`、`AGENT_LIMIT_CEILINGS`）と `scripts/agent-session.ts:21`（`MAX_APPROVAL_ROUNDS = 5`）に分散している。`AGENTS.md:253`・`.sdd/steering/structure.md:66` が `limits.ts` を予約済み。 | `limits.ts` を新設し、チャット・抽出・エージェント全上限の正本にする。`server-only`・環境変数なし・モデル ID なし・重複定義なしを契約テストで守る。 |
| Req 2 | `/api/chat` のレート制限（429） | 🆕 Missing | `src/lib/ai/chat.ts:99-103` の `handleChatRequest` にはレート制限がない。`src/app/api/chat/route.ts:8-10` は `handleChatRequest(request, selectModelFromEnv().model)` の 1 文のみで、`tests/unit/chat-contract.test.ts:568-773` がこの形を厳格検査している。 | `limits.ts` にキー指定・時刻注入可能なインメモリレート制限器を作成し、`handleChatRequest` 先頭で既定バケットキーで判定する。既存テスト（`chat-request.test.ts` の 60+ 連打）との状態分離手段（引数注入＋既定リセット等）の設計が必要。 |
| Req 3 | `/api/chat` のリクエスト本文サイズ上限（413） | 🆕 Missing | `src/lib/ai/chat.ts:100` が `await request.text()` で無制限に全文を読み込んでいる。 | `rate limit` 通過後、`Content-Length` の妥当超過は即 413、それ以外は `request.body?.getReader()`（ストリーム未定義時はフォールバック）でチャンク単位に UTF-8 バイト長を合算し、上限超過時点で読み取りを打ち切って 413 を返す。 |
| Req 4 | `/api/chat` の件数・文字数上限と厳格スキーマ検証（400） | 🔧 Partially present | `src/lib/ai/chat-request.ts:15-58,166-191` が厳格 Zod スキーマと 7 種の固定エラーコード（`invalid-json`〜`empty-text`）を実装済み。件数・文字数の上限チェックは未実装。 | 既存の 7 段階チェックの後（または適切な段階）に `too-many-messages`・`message-too-long`・`total-text-too-long` を追加。既存の 400 テスト（`chat-request.test.ts:566-581` のコード網羅表）と衝突しないよう段階順とコード一覧を整理する。 |
| Req 5 | 段 4（`extractTask`）と段 5（`createGuardedAgent`）の入力上限・反復上限集約 | 🔧 Partially present | `src/lib/ai/extract-task.ts:144-157` は非空白のみ検証（長さ上限なし）。`src/lib/ai/agent.ts:150` の `AgentConfigField` は 4 種で `"request"` がなく、`start(request)` は依頼文の空・長さ検査をしていない。`agent.ts:58-69` と `scripts/agent-session.ts:21` に反復上限が直書きされている。 | `extract-task.ts` に最大文字数検査、`agent.ts` に空文字・最大文字数検査と `AgentConfigField` への `"request"` 追加。既存契約テスト（`extract-task-contract.test.ts:123`、`agent-contract.test.ts:156,345`、`agent-script.test.ts:289-305`）の更新方針を決める。既存テストで `agent.start("")` を呼ぶ箇所は 0 件（grep 確認済み）。 |
| Req 6 | プロンプトインジェクションに対する構造的防御と境界検証 | 🔧 Partially present | 構造的防御の土台は段 3〜5 で実装済み（`CHAT_SYSTEM` 固定、`role: "system"` 拒否、`Output.object` + `TASK_SCHEMA`、`TOOL_APPROVAL` 固定、`agent-scans.test.ts` による `eval(` / `new Function` 禁止）。ただし注入入力（直接・ツール結果経由の間接注入）を明示した境界テストはまだない。 | キーワード遮断フィルターは作らず、`/api/chat`・`extractTask`・`createGuardedAgent`（直接注入＋`listTasks` 返却タイトル経由の間接注入）に対する境界テストを新設する。 |
| Req 7 | 卒業先リンク（`from-genai-to-agentic-ai`）と README ロードマップ表 | 🔧 Partially present | `README.md:7-13` は段 1〜6 の解説リンクのみで、段 7 が未掲載かつロードマップ表・卒業先リンクがない。`docs/stages/5-tools-and-approval.md:491,495` が `3-4-hierarchical-research.md` と `3-1-aci-and-mcp.md` へのリンク形式の前例を持つ。 | `README.md` に全 8 段のロードマップ表と卒業先リンクを追加。`docs/stages/8-safety-and-next-steps.md` に 6 領域の卒業先リンク表を記載（Phase 4 未提供 2 領域は実在する `docs/modules/index.md` へリンク）。 |
| Req 8 | 合格判定テストと `verify` の独立 | 🔧 Partially present | `tests/e2e/chat.spec.ts` と `tests/e2e/helpers/chat-mock.ts` に SSE モックと `routeChat` の基盤あり。`vitest.config.ts` の分岐カバレッジ検査と `mise.toml` の `--global-timeout` あり。段 8 の単体・契約・E2E テストは未作成。 | 400 / 413 / 429・拒否順・注入防御・`limits.ts` 契約・卒業先リンク・README ロードマップ表のユニットテストと、`chat.spec.ts` への 413 / 429 モック応答 E2E テストを追加。全モック単体は `{ timeout: 1000 }`、分岐カバレッジ維持を確認。 |
| Req 9 | 解説（`docs/stages/8-safety-and-next-steps.md`） | 🆕 Missing | `docs/stages/` に段 1〜7 の 7 ファイルあり。`tests/unit/docs-structure.test.ts:88-141` がファイル名規則・4 見出し順・`tests/` 実在パス・`TASK_PRIORITIES` 許可値を全ガイドに自動適用する。 | `docs/stages/8-safety-and-next-steps.md` を新設し、4 見出し・実在テストパス・モデル ID なし・優先度許可値・6 領域の卒業先リンク表を満たす。 |
| Req 10 | 統治文書とドキュメントの同期 | 🔧 Partially present | `AGENTS.md:253`、`.sdd/steering/product.md:8`・`tech.md:239`・`structure.md:15,66` はすべて「段 8 予定」の状態。 | 段 8 完了状態に同期する。依存は追加しない見込み。 |

## Integration Challenges

1. **`src/app/api/chat/route.ts` の AST 契約（高優先）**:
   - `tests/unit/chat-contract.test.ts:698-773` は `route.ts` の本文が `return handleChatRequest(request, selectModelFromEnv().model);` の 1 文だけであることを検査する。
   - したがって、レート制限とサイズ上限の適用は `handleChatRequest`（`src/lib/ai/chat.ts`）に組み込む必要がある。
2. **既存テスト（`chat-request.test.ts` / `chat-roundtrip.test.ts`）と既定レート制限の干渉（高優先）**:
   - `chat-request.test.ts` は 1 ファイル内で 60 回以上 `handleChatRequest(post(...), model)` を呼ぶ。
   - 既定レート制限の上限が 60 未満（例: 20 回/分）の場合、テスト間で状態をリセットするか、`handleChatRequest` の第 3 引数（省略可）でテスト用レート制限器を注入しない限り既存テストが 429 で失敗する。
3. **`scripts/agent-session.ts` の「実行時 import 禁止」テストとの整合（中優先）**:
   - `tests/unit/agent-script.test.ts:289-305` は `agent-session.ts` が `import type` のみを持つことを検査している（目的: AI SDK やモデルをロードせず偽の依存で単体テストできること）。
   - `agent-session.ts` が `src/lib/ai/limits.ts` から `MAX_APPROVAL_ROUNDS` を読み込むと、このテストは「`../src/lib/ai/limits.ts` のみ実行時 import 許可（AI SDK・モデル・agent は引き続き禁止）」へ更新する必要がある。加えて、`limits.ts` は `server-only` を持つため、`scripts/task-agent.ts`（`--conditions=react-server`）および Vitest（`server-only-stub.ts`）の両方で問題なく読み込めるが、素の Node での実行には注意が必要（`node-run-imports.test.ts` の `.ts` 拡張子規約も適用される）。
4. **`extract-task-contract.test.ts` / `agent-contract.test.ts` / `chat-request.test.ts` の既存アサーション更新（中優先）**:
   - `extract-task-contract.test.ts:123`: 許可 import に `"./limits.ts"` を追加。
   - `agent-contract.test.ts:156`: 許可 import に `"./limits.ts"` を追加。
   - `agent-contract.test.ts:345`: `AgentConfigField` の型アサーションに `"request"` を追加。
   - `chat-request.test.ts:566-581`: 既存 7 コードの網羅テストは `TABLE_ROWS` / `STAGE_ROWS` / `ODD_ROWS` に対して検査しているため、段 8 の新コード 3 種（`too-many-messages` / `message-too-long` / `total-text-too-long`）は新設テストファイル（または明示的拡張）で検証すれば既存テストの意図を壊さない。
5. **Web `Request` のストリーム読み取りと `Content-Length` 偽装・省略（中優先）**:
   - Node 26 / Undici の `Request` では、`new Request(url, { method: "POST", body: "..." })` の場合 `Content-Length` ヘッダが自動設定されない（`request.headers.get("content-length")` は `null`）。また `ReadableStream` を body に渡した場合や、偽の小さい `Content-Length` を付けた場合の挙動を `research.md` で実測確認する必要がある。
   - `body` が `null` のリクエスト（空本文）と `request.body.getReader()` が複数チャンクに分かれる場合の UTF-8 デコード（マルチバイト文字がチャンク境界を跨ぐケース: `TextDecoder` に `{ stream: true }` が必要）と、上限超過時の `reader.cancel()` による打ち切りを設計に織り込む。

## Approach Options

| Approach | 構成 | コスト | リスク | 評価 |
| --- | --- | --- | --- | --- |
| **Option A: ハイブリッド（推奨候補）** | `src/lib/ai/limits.ts` を新設（全上限定数＋インメモリレート制限器＋バイト長制限付き本文読み取り補助）し、既存の `chat.ts`・`chat-request.ts`・`extract-task.ts`・`agent.ts`・`agent-session.ts` がこれを参照する。`route.ts` は無変更。 | 中 | 低（既存契約テスト 4 箇所の意図的な更新で整合し、責務が単一ファイルに集約される） | 憲章 原則 7 と `structure.md` の Single Points of Definition に完全一致。 |
| **Option B: 既存拡張のみ（`limits.ts` を定数だけに留める）** | `limits.ts` には定数だけを置き、レート制限器は `chat.ts` 内、本文サイズ制限は `chat.ts` 内、入力長チェックは各モジュールに書く。 | 低 | 中（`chat.ts` が肥大化し、レート制限単体のユニットテストが HTTP 層と密結合になる） | レート制限器と上限の責務が分離しにくい。 |
| **Option C: 新設ミドルウェア / Proxy 層** | Next.js `proxy.ts`（旧 middleware）や新規ラッパーにレート制限とサイズ制限を移す。 | 高 | 高（Next.js canary の `proxy.ts` 制約、Edge/Node ランタイム分離、`route.ts` 単体テストの複雑化） | 入門ラボに対して過剰で、`handleChatRequest` 単体での決定論的検証がしにくくなる。 |

## Areas Flagged for Plan Research

1. **具体的な上限値の根拠設計**: チャット（本文最大バイト数、最大メッセージ件数、1 メッセージ最大文字数、合計最大文字数、レート制限回数・ウィンドウ長）、`extractTask` 最大文字数、`createGuardedAgent` 依頼文最大文字数の整合性（例: `最大件数 × 1メッセージ文字数` と `合計文字数` と `最大バイト数` の関係、日本語 UTF-8 最大 3〜4 バイト/文字を考慮した関係、`EVAL_CASES` 全件との余裕、`chat-request.test.ts` の既存ネスト配列テスト 506 行目のサイズ確認）。
2. **Node 26 の `Request` / `ReadableStream` と `Content-Length` の実測**: 過小 `Content-Length` 偽装、チャンク分割されたマルチバイト UTF-8 本文、超過時の `reader.cancel()` で残りチャンクが読まれないことの確認。
3. **`chat-request.ts` での既存 7 段階と段 8 件数・文字数検査の優先順**: 不正スキーマ・空文字と上限超過が同時に起きたときの決定論的な順序（特に `too-many-messages` と `invalid-history` / `empty-text` の関係、また `message-too-long` と `total-text-too-long` の関係）。
4. **`from-genai-to-agentic-ai` の検証済み URL 一覧の記録**: 2026-12-06 の `gh api` 確認結果を `research.md` の Evidence に固定し、6 領域（RAG・ワークフロー・マルチエージェント・MCP・長時間実行ハーネス・Agent Evals）それぞれのリンク先を確定する。
5. **時計走査テスト（段 7 振り返り）と `limits.ts` の時計注入**: レート制限器の既定時計（`Date.now`）が既存のどの走査テストにも干渉しないこと、および `limits.ts` 内の純粋部分と既定時計の分離設計の確認。
6. **段 7 振り返りの予防策の織り込み**: 失敗の形の表に「検出する側・制限する側が止められる／境界をまたぐ行」を含め、解説の例をコード定数と突き合わせる設計。
