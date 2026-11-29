# 003-streaming-ui — Technical Plan

## Summary

要件（WHAT）を設計（HOW）に移す。実装のコードは含まない。根拠と実験の記録は [research.md](research.md)、既存
コードとの差分の分析は [gap-analysis.md](gap-analysis.md)、plan のレビューは
[.sdd/reviews/003-streaming-ui-plan-review.md](../../.sdd/reviews/003-streaming-ui-plan-review.md)（round 1、
`/sdd-remediate` で反映済み）。

サーバー側は、モデルを引数で受け取るストリーミング関数 `streamChat` と要求を処理する `handleChatRequest` を
`src/lib/ai/chat.ts` に、Zod の strict な要求スキーマを `src/lib/ai/chat-request.ts` に置き、
`src/app/api/chat/route.ts` は Ollama のモデル（`src/lib/ai/ollama.ts` に集約）を渡すだけの層にする。画面は RSC の
`page.tsx` と、`useChat` を使う 1 つのクライアントコンポーネント `chat.tsx` で作る。テストは、ユニットが
`MockLanguageModelV4` で関数と要求の検証を、本物の `AbstractChat` との往復でスキーマと実際のクライアントの形の
一致を確かめる。E2E は `page.route`（一括の応答）とページの `fetch` の差し替え（少しずつ流す応答。憲章 1.1.1）で
画面を確かめ、ガードが本物の `/api/chat` への到達を違反にするので、Ollama とネットワークを使わない。この形は、段 2 のモデル注入と
`server-only` の型を引き継ぎ、steering の「`app` は `lib` を呼ぶ、境界で一度だけ検証する」に沿う。

## Architecture Overview

```mermaid
flowchart LR
  subgraph Browser
    UI["chat.tsx<br/>useChat (status, stop, regenerate)"]
  end
  subgraph "src/app (Next.js)"
    PAGE["page.tsx (RSC)"]
    ROUTE["api/chat/route.ts<br/>POST"]
  end
  subgraph "src/lib/ai (server-only)"
    HANDLE["chat.ts<br/>handleChatRequest"]
    PARSE["chat-request.ts<br/>parseChatRequest (Zod strict)"]
    STREAM["chat.ts<br/>streamChat"]
    OLLAMA["ollama.ts<br/>createOllamaModel"]
    ALLOW["model-allowlist.ts"]
  end
  MODEL[("Ollama<br/>(dev only)")]
  HELLO["scripts/hello.ts"]

  PAGE --> UI
  UI -- "POST /api/chat {id, messages, trigger}" --> ROUTE
  ROUTE --> HANDLE
  ROUTE --> OLLAMA
  HANDLE --> PARSE
  HANDLE -- "400 {error: code}" --> UI
  HANDLE --> STREAM
  STREAM -- "streamText(model, instructions, messages, abortSignal)" --> MODEL
  STREAM -- "UI message stream (SSE)" --> UI
  OLLAMA --> ALLOW
  HELLO --> OLLAMA
```

- **送信**: 利用者が Send を押すと、`useChat` が履歴を `{ id, messages, trigger, messageId? }` の本文で POST する
  （research.md I-4）。ルートは `handleChatRequest(request, createOllamaModel())` を返す。
- **検証**: `handleChatRequest` は本文をテキストで読み、`parseChatRequest` で JSON の解析と Zod の strict な検証を
  一度だけ行う。失敗なら `{ error: <code> }` の 400 を返し、モデルを呼ばない（2.2〜2.8）。
- **生成**: 成功なら `streamChat(model, { messages, abortSignal: request.signal })` が `streamText` を呼び、
  `toUIMessageStream` の出力から `start-step` の部品を取り除いて（2.6、ADR-3、research.md I-11）、
  `createUIMessageStreamResponse` で SSE の応答を返す（1.4、1.5、research.md I-3）。
- **中断**: Stop は `useChat` の `stop()` で `fetch` を中断する。ルートの `request.signal` が発火すると
  `streamText` の `abortSignal` 経由でモデルへの要求も止まる（4.4、4.5、research.md I-6）。
- **失敗**: モデルの失敗は UI message stream の `error` の部品になり、その文は固定（6.4）。サーバーのログは失敗の
  種類だけ（6.5）。画面は `status === "error"` で定型のエラー文と Regenerate を出す（6.1、6.2）。
- **テスト**: ユニットは `handleChatRequest` と `streamChat` にモックモデルを渡し、`AbstractChat` との往復も
  確かめる（ADR-12）。E2E は `/api/chat` を本物のルートに届かせず、届いたらガードが落とす（8.3、ADR-7、ADR-11）。

```mermaid
sequenceDiagram
  participant U as chat.tsx (useChat)
  participant R as route.ts / handleChatRequest
  participant S as streamChat
  participant M as model (Ollama or mock)
  U->>R: POST /api/chat (history)
  R->>R: parseChatRequest (400 on failure, model not called)
  R->>S: messages, request.signal
  S->>M: streamText(instructions, messages, abortSignal)
  M-->>S: text-delta, text-delta, ...
  S-->>U: SSE start, text-start, text-delta... (start-step removed)
  Note over U: status = streaming, text grows per delta
  U->>R: stop() aborts fetch
  R->>S: request.signal fires
  S->>M: abortSignal fires, no more parts
  Note over U: status = ready, partial text kept
```

## Components

### C1 DependencyDeclaration (DES-3.1)

- **Responsibility**: 段 3 の第三者依存を宣言し、exact な版で入れ、Tailwind を Turbopack に組み込む。
- **Public interface**: 依存の宣言（下表、10.1）。`package.json` の dependencies に `@ai-sdk/react`、
  devDependencies に `tailwindcss` と `@tailwindcss/turbopack`。`next.config.ts` の `turbopack.rules` に
  `'*.css': { loaders: ['@tailwindcss/turbopack'] }`。`src/app/globals.css` は `@import "tailwindcss";` だけを持つ。

  | 依存 | 区分 | 採用版（2026-11-28） | 既存で代替できない理由 |
  |------|------|----------------------|------------------------|
  | `@ai-sdk/react` | dependencies | 4.0.188 | `useChat` は `ai` 本体にない React のフックで、`ai` 7.0.183 と exact に対応する版がこれ（research.md I-1） |
  | `tailwindcss` | devDependencies | 4.3.5 | Clarifications 2026-11-28 で導入を決めた CSS の仕組み。既存の依存に CSS の仕組みはない |
  | `@tailwindcss/turbopack` | devDependencies | 4.3.5 | 同梱の Next.js 文書が Turbopack に示す Tailwind のローダー。`postcss` を要らなくする（research.md I-2） |

- **Owns**: `package.json` と `pnpm-lock.yaml` の段 3 の差分、`next.config.ts` の `turbopack` の項目、
  `src/app/globals.css`。
- **Does NOT own**: `pnpm-workspace.yaml`（`allowBuilds` の追加は要らない。research.md I-2）、shadcn/ui
  （10.4、範囲外）、`postcss` と `@tailwindcss/postcss`（ADR-1）、`layout.tsx` の中身（C6）。
- **Requirements**: 10.1, 10.2, 10.3, 10.4

### C2 OllamaModel (DES-3.2)

- **Responsibility**: Ollama の接続先とモデルの生成を、リポジトリの中の 1 か所に置く。
- **Public interface**: `src/lib/ai/ollama.ts` の `OLLAMA_BASE_URL`、`OLLAMA_MODEL_ID`、`createOllamaModel()`
  （「Interfaces / Contracts」）。`scripts/hello.ts` は自前の接続先と `createOpenAICompatible(...)` を消し、
  `createOllamaModel()` と `OLLAMA_MODEL_ID` を使う。
- **Owns**: 接続先の文字列、allowlist からのモデルの選び方、`@ai-sdk/openai-compatible` の呼び出し。
- **Does NOT own**: モデル ID の定義（`model-allowlist.ts`）、環境変数による切り替え（段 6 の `model.ts`）、
  hello の出力と `explain()`（hello に残す。ADR-9）、チャットの処理（C4）。
- **Requirements**: 7.1, 7.2, 7.3

### C3 ChatRequestSchema (DES-3.3)

- **Responsibility**: チャットルートの本文を一度だけ厳格に検証し、検証済みの会話の履歴か、不正の種類を返す。
- **Public interface**: `src/lib/ai/chat-request.ts` の `parseChatRequest(bodyText: string): ChatRequestResult`、
  型 `ChatMessage`、`ChatRequestErrorCode`（「Interfaces / Contracts」、ADR-3、ADR-4）。
- **Owns**: Zod のスキーマ（本文・メッセージ・部品、すべて strict。`.readonly()` は使わない）、段階ごとの判定の
  手順（「Interfaces / Contracts」の 7 段階と判定の表）。
- **Does NOT own**: HTTP の応答の組み立て（C4 の `handleChatRequest`）、モデルへの変換（C4）、入力の大きさの上限と
  レート制限（段 8）。
- **Requirements**: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8

### C4 StreamChat (DES-3.4)

- **Responsibility**: 検証済みの履歴とモデルから UI message stream の応答を作り、要求の処理（検証 → 400 か生成）を
  まとめる。
- **Public interface**: `src/lib/ai/chat.ts` の `streamChat(model, options): Response`、
  `handleChatRequest(request, model): Promise<Response>`、`CHAT_SYSTEM`、`CHAT_STREAM_ERROR_TEXT`
  （「Interfaces / Contracts」、ADR-2、ADR-5）。
- **Owns**: 固定の system 文、`streamText` に渡す項目（`model`、`instructions`、`messages`、`abortSignal`、
  `onError`）、`toUIMessageStream` の `onError` の固定の文、`start-step` の部品の除去（ADR-3）、失敗時のログの
  書式、400 の応答の形。
- **Does NOT own**: モデルの生成（C2、呼び出し側が渡す）、スキーマ（C3）、ツール・停止条件 3 種（段 5）、
  再試行の設定の変更（SDK の既定のまま）、画面の文言（C6）。
- **Requirements**: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.6, 2.8, 4.4, 4.5, 6.4, 6.5

### C5 ChatRoute (DES-3.5)

- **Responsibility**: `POST /api/chat` を受け、Ollama のモデルと要求を `handleChatRequest` に渡す。
- **Public interface**: `src/app/api/chat/route.ts` の `export async function POST(request: Request):
  Promise<Response>`。本体は `return handleChatRequest(request, createOllamaModel());` の 1 文。
- **Owns**: ルートの URL（ファイルの置き場所）。
- **Does NOT own**: 検証、生成、ログ（C3、C4）。モデル ID の文字列、環境変数の読み取り（持たない。7.1、7.3）。
- **Requirements**: 2.1, 4.4, 7.1, 7.3

### C6 ChatScreen (DES-3.6)

- **Responsibility**: 会話の一覧、入力、Send、Stop、Regenerate、応答中の表示、定型のエラー文を描き、`useChat` の
  状態に合わせて操作の可否を切り替える。
- **Public interface**: `src/app/page.tsx`（RSC、`<h1>` と `<Chat />`）、`src/app/chat.tsx`（`"use client"`、
  `export function Chat()`）、`src/app/layout.tsx`（`globals.css` の import と `<html lang="en">`）。画面の要素と
  名前は「Interfaces / Contracts」の UI の表（E2E が役割と名前で探す）。
- **Owns**: 入力欄の文字列（`useState`）、表示の規則（一覧の並び、利用者とアシスタントの見分け方、操作の可否、
  エラー文の表示条件）、画面の文言。会話の履歴そのものは `useChat` が持つ（ブラウザのメモリだけ、3.9）。
- **Does NOT own**: サーバー専用モジュール（import しない）、`error.message` の表示（しない）、会話の永続化、
  入力の編集と送り直し（範囲外）。
- **入力の規則**: form の submit の処理は `status` が `ready` か `error` のときだけ `sendMessage` を呼ぶ（Enter での
  送信も同じ。3.6）。Stop と Regenerate は `type="button"` で、form を submit しない。
- **Requirements**: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 4.2, 4.3, 5.1, 5.2, 5.3, 5.4, 6.1, 6.2, 6.3, 6.6

### C7 TasksAndCI (DES-3.7)

- **Responsibility**: 開発サーバーと全 E2E を mise のタスクにし、全 E2E を CI の必須ジョブで実行する。
- **Public interface**: `mise run dev`（`pnpm exec next dev`）、`mise run e2e:all`（`pnpm exec playwright test`）。
  `.github/workflows/ci.yml` の `verify` ジョブに `- run: mise run e2e:all` を `mise run security` のあと、
  `git status --porcelain` の検査の前に足す（ADR-8、ADR-10）。
- **Owns**: 2 つのタスクの定義と説明、CI の手順の追加。
- **Does NOT own**: `verify` の 6 つの検査（変えない）、`lefthook.yml`（変えない。pre-push は `mise run e2e`
  のまま）、Node 27 のジョブ（変えない）。
- **Requirements**: 7.6, 7.7, 8.5, 8.6

### C8 AcceptanceTests (DES-3.8)

- **Responsibility**: 段 3 の到達を、Ollama・API キー・ネットワークなしに、同じ結果になるテストで判定する。
- **Public interface**: 次のテストファイル（「File Structure Plan」）。
  - `tests/unit/chat-stream.test.ts`: `streamChat` に `MockLanguageModelV4` を渡し、生成要求（1.2、1.3、1.6）、
    完了前の断片の送出（1.4。モックのストリームをテストが 1 つずつ進め、`text-delta` が完了前に読めることを確かめる）、
    完了の印（1.5）、`start-step` を送らないこと（2.6、ADR-3）、中断（4.5）、失敗時の SSE とログ（6.4、6.5）を
    確かめる。1.4 のモックは `simulateReadableStream` ではなく、テストが `enqueue` する `ReadableStream` を
    `doStream` で返し、1 つ目の `text-delta` を読めたことを確かめてから残りを `enqueue` する（完了の部品より前に
    断片が読めることを順序で示す）。6.4・6.5 の内容の検査は再試行できないエラー（`isRetryable: false`）を使う。
    再試行のあとの失敗のログは `vi.useFakeTimers` で待ちを進めて 1 件確かめる（research.md R5）。
  - `tests/unit/chat-request.test.ts`: `handleChatRequest` に `Request` とモックモデルを渡し、受け付け（2.1）、
    7 種類の 400（2.2〜2.8。期待値は「Interfaces / Contracts」の判定の表から取る）、モデルが呼ばれないこと、
    `request.signal` がモデルに届くこと（4.4）を確かめる。
  - `tests/unit/chat-roundtrip.test.ts`: `ai` の `AbstractChat`（最小の `ChatState` をテストに置く）に
    `DefaultChatTransport({ api: "http://localhost/api/chat", fetch: (url, init) => handleChatRequest(new Request(url,
    init), mockModel) })` を渡し（`new Request` は相対の URL を受けないので `api` は絶対の URL。r2 L1）、送信 → 完了 →
    2 回目の送信 → 最初の断片の前の Stop → 送信 → 途中の Stop → 再生成 → ストリームの error → 再生成 を
    プロセスの中でたどる。どの要求も 200 で、生成要求の履歴が `AbstractChat` の履歴と一致することを
    確かめる（2.1、3.4、5.2、5.4。ADR-12）。
  - `tests/unit/chat-contract.test.ts`: `server-only` の印（1.7。段 2 と同じく子プロセスで既定の条件では読めず
    `react-server` で読めること）、ルートの形（7.1、7.3）、Ollama の定義が 1 か所（7.2。`src/`・`scripts/`・
    `tests/` を走査し、`createOpenAICompatible(` と `11434` が `ollama.ts` の外にないこと。探す文字列を持つ検査のテスト自身と `tests/fixtures/` は走査から外す（r2 L9）。`ollama.ts` の
    `OLLAMA_MODEL_ID` の初期化子が `MODEL_ALLOWLIST.ollama[0]` だけでできていることを構文で確かめる）、`dev` と `e2e:all` の
    タスク（7.6、8.5）、`dev` と Ollama が `verify`・`security`・フック・CI から届かないこと（7.7）、CI の
    `verify` ジョブが `mise run e2e:all` を実行すること（8.5）、`"use client"` が `chat.tsx` だけにあること（3.8）。
  - `tests/e2e/chat-streaming.smoke.spec.ts`（`@smoke`、1 本）: 8.4 の (1)(2)。手順は、断片 1 を push → 表示を
    待つ → 断片 2 を push → 表示を待つ（ここまでで完了の部品は送っていない。(1)）→ Stop を押す → 正の状態
    （Stop が無効、Send が有効）を待つ → `wasAborted()` が true → 断片 3 を push（戻り値を記録）→ テキストが
    断片 1 と 2 の連結とちょうど同じことを assert（(2)）。非空虚の確認では、`chat.tsx` の Stop を空の処理にした
    ときにこのテストが落ちることも記録する。
  - `tests/e2e/chat.spec.ts`（`@smoke` なし）: 下表の仕組みで確かめる。

    | 要件 | 仕組み |
    |------|--------|
    | 3.1、3.3、3.4（2 回目の本文に履歴）、3.5、3.9、5.4、6.1（成功以外の状態コードと、`{ abort: "connectionrefused" }` による接続の失敗の 2 通り）、6.3 | `routeChat`（一括の応答か接続の失敗。要求の本文を記録） |
    | 3.6（Send と Enter の拒否）、3.7、4.1、4.3、5.1（応答中は無効）、5.2、5.3（取り除いた位置に少しずつ表示）、6.2、6.6 | `installStreamingChat`（応答を保留・少しずつ流す） |

    定型のエラー文と応答中の表示は、`getByRole("alert").filter({ hasText: "The response could not be generated." })`
    と `getByRole("status").filter({ hasText: "Generating…" })` で探す。Playwright は `alert` と `status` に内容から
    名前を付けないので、`{ name }` で探すと否定の検査（4.3、6.3 の `toHaveCount(0)`）が空振りする（plan レビュー
    r2 M1）。`filter({ hasText })` は開発時のルートアナウンサーとも区別できる。非空虚の確認では、エラー文を常に
    描くように壊したときに 4.3・6.3 の検査が落ちることを記録する。各テストは自分のモックが要求を受けたことを
    assert する。
  - `tests/e2e/helpers/chat-mock.ts`: E2E の 2 つのモックの仕組み（ADR-7、「Interfaces / Contracts」）。
  - 既存の更新: `tests/e2e/placeholder.smoke.spec.ts` を削除（8.7）。`tests/unit/gate-self-check.test.ts` (d) の
    ファイル名の期待を `chat-streaming.smoke.spec.ts` に替え、本数 2 を保つ（8.6）。同じファイルに、モックなしで
    `/api/chat` を呼ぶ fixture（`tests/fixtures/gate/e2e/unmocked-chat.fixture.ts`）の自己検査を足す（ADR-11、
    7.7、8.8）。fixture の設定（`playwright.fixture.config.ts`）は `baseURL` を持たず、既存のガードがすべてを
    遮断してしまうので、fixture は自分で `node:http` の小さなサーバーをループバックに立て、その URL を
    `test.use({ baseURL })` で渡す。自己検査は (a) モックなしの `/api/chat` の要求で teardown が落ち、出力が
    `/api/chat` の違反を名指しすること、(b) そのサーバーが `/api/chat` の要求を 1 件も受けないこと、(c) 同じ
    オリジンの別のパス（`/`）は通り、サーバーが受けることを確かめる（plan レビュー r2 M2）。`tests/e2e/fixtures.ts` のガードは同じ
    オリジンの `/api/chat` を違反にする（ADR-11）。`tests/unit/repo-policy.test.ts`
    の `placeholder page` 節を段 3 のページの節に改め、宣言した依存の集合の検査（10.2、10.4）を足す。
    `tests/unit/hello-task.test.ts` の許す値を `OLLAMA_MODEL_ID` に合わせ、その由来の構文の検査は
    `chat-contract.test.ts` が `ollama.ts` について行う（C2）。`tests/e2e/fixtures.ts` は
    `Page` 型を再 export する（補助ファイルが `@playwright/test` を import できないため）。
- **Owns**: 合格判定テスト、E2E のモック、E2E のガードの `/api/chat` の扱い、RED と非空虚の記録（research.md の
  R 節）。8.8 は、E2E のガード（ADR-11）、既存のユニットのネットワークガード、`verify` をネットワークを切って
  実行した記録（research.md の R 節。段 2 の R-4 と同じ手順）で確かめる。
- **Does NOT own**: 本物のチャットルートとモデルを E2E で呼ぶこと（しない）、Ollama の手動確認（C9 の手順と
  research.md の R 節、7.4、7.5）。
- **Requirements**: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10

### C9 StageGuide (DES-3.9)

- **Responsibility**: 段 3 を「読む → 動かす → 改造する → テストで合格を確かめる」で進める解説を書く。
- **Public interface**: `docs/stages/3-streaming-ui.md` の 4 節（9.1）。「読む」は 6 つの話題とその置き場（9.2）、
  `generateText` と `streamText` の違い（9.3）。「動かす」は Ollama の起動とモデルの取得（`ollama pull` の対象は
  allowlist の `ollama` のエントリとして示す）、`mise run dev`、`http://localhost:3000`、送信・Stop・再生成で見える
  内容、Ollama が止まっているときの内容（9.4、7.5）。「改造する」は `CHAT_SYSTEM` の書き換えと、表示の書き換えの
  2 課題（9.5）。「テストで合格を確かめる」は合格条件ごとのテストのパス（9.6）。範囲外の話題のリンク（9.8）。
- **Owns**: 解説の本文。
- **Does NOT own**: モデル ID の文字列（書かない、9.7）、兄弟リポジトリの本文（リンクだけ、9.8）。
- **Requirements**: 7.4, 7.5, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8

### C10 GovernanceSync (DES-3.10)

- **Responsibility**: 統治文書と根拠の記録を、段 3 の実物に合わせる。
- **Public interface**: `AGENTS.md` の "Current state"、コマンド表（`mise run dev`、`mise run e2e:all`）、
  Architecture の `src/` の記述と「Defined only in」の表への `src/lib/ai/ollama.ts`（7.2 の走査で守らせる）の行、
  E2E のモックの記述（憲章 1.1.1）（10.7）。`.sdd/steering/tech.md` と `structure.md` の状態注記、`tech.md` の
  Stack の AI と UI の行、`structure.md` の Single Points of Definition と Import の規則への `ollama.ts`（段 6 の
  `model.ts` はこれを呼ぶ）（10.8）。`README.md` のコマンドの表に `mise run dev` と `mise run e2e:all` を足す。
  憲章 1.1.1、`tech.md` の Testing、spec 000 §5 段 7 の行は `/sdd-remediate`（2026-11-28）で更新済み。`specs/003-streaming-ui/research.md` の実装時の記録（10.5、7.4、7.5、8.9、8.10）。
- **Owns**: 上記の文書の段 3 に関わる記述。
- **Does NOT own**: 憲章と spec 000 のそれ以上の変更（1.1.1 の改正だけ）。
- **Requirements**: 10.5, 10.6, 10.7, 10.8

### spec と憲章への追記（plan 時、2026-11-28、`/sdd-remediate` で利用者が選択）

1. **2.6**: 要件は変えない。`streamChat` が `start-step` の部品を取り除くので、アシスタントのメッセージは
   `step-start` を持たない（ADR-3、research.md I-11）。初版の「アシスタントの `step-start` を受け付ける」読み替えは
   取り下げた。
2. **SSE モック（用語集、8.3）**: 憲章を 1.1.1 に PATCH 改正し、E2E の SSE のモックに、ページの `fetch` を包んで
   `/api/chat` の応答だけを少しずつ流す仕組みを加えた。spec の用語集と 8.3、steering の tech.md、spec 000 §5 を
   同じ変更で更新した（憲章 Governance、ADR-7、research.md I-8）。要件の変更なので、design の承認と合わせて利用者が
   確定する。

## Data Model

永続化するデータはない。要求の本文と、検証後に内部で使う型だけを定める（ADR-3）。

```mermaid
erDiagram
  CHAT_REQUEST ||--|{ CHAT_MESSAGE : messages
  CHAT_MESSAGE ||--|{ MESSAGE_PART : parts
  CHAT_REQUEST {
    string id
    string trigger "submit-message | regenerate-message"
    string messageId "optional"
  }
  CHAT_MESSAGE {
    string id
    string role "user | assistant"
  }
  MESSAGE_PART {
    string type "text only"
    string text
    string state "assistant only: streaming | done, optional"
  }
```

| Entity | Field | Type | Notes |
|--------|-------|------|-------|
| 本文 | `id` | `string` | `useChat` の会話の識別子。使わないが受け付ける |
| 本文 | `messages` | `ChatMessage[]` | 1 件以上、最後は `role: "user"`（2.5） |
| 本文 | `trigger` | `"submit-message" \| "regenerate-message"` | ほかの値は `invalid-shape` |
| 本文 | `messageId` | `string`（省略可） | 引数なしの `regenerate()` と通常の送信では現れない（research.md I-4） |
| メッセージ | `id` | `string` | |
| メッセージ | `role` | `"user" \| "assistant"` | ほかの値（`system` を含む）は `invalid-role`（2.4） |
| メッセージ | `parts` | `text` の部品の配列 | ほかの種類（`step-start` を含む）は `unsupported-part`（2.6）。利用者は 1 件以上、アシスタントは空も許す（本物のクライアントは作らない。r2 L5） |
| メッセージ | `metadata` | 省略のみ | `useChat` は `undefined` を入れ、JSON では現れない。値があれば `invalid-shape` |
| 部品 `text` | `text` | `string` | 利用者のテキストは空白以外の文字を含む（2.7）。アシスタントは空も許す |
| 部品 `text` | `state` | `"streaming" \| "done"`（省略可） | アシスタントだけ。利用者の部品に付けば `unknown-key` |
| 部品 `text` | `providerMetadata`、`citations` | — | 受け付けない（`unknown-key`。ADR-3、research.md I-13） |

検証後の型 `ChatMessage` は AI SDK の `UIMessage` に代入でき、`convertToModelMessages` に渡せる形にする
（型アサーションなし）。`convertToModelMessages` の引数は書き換えられる配列（`Array<…>`）なので、`ChatMessage[]`
と部品の配列は `readonly` にせず、Zod の `.readonly()` も使わない（plan レビュー LOW）。

## Interfaces / Contracts

### `src/lib/ai/chat-request.ts`（型と契約）

```ts
import "server-only";

/** The kinds of invalid request. Fixed values; the response never echoes the request (2.8). */
export type ChatRequestErrorCode =
  | "invalid-json"      // 2.2
  | "unknown-key"       // 2.3
  | "invalid-shape"     // a wrong type or a missing field
  | "invalid-role"      // 2.4
  | "unsupported-part"  // 2.6
  | "invalid-history"   // 2.5: empty, or the last message is not from the user
  | "empty-text";       // 2.7

export type ChatRequestResult =
  | { readonly ok: true; readonly messages: ChatMessage[] }
  | { readonly ok: false; readonly error: ChatRequestErrorCode };

export function parseChatRequest(bodyText: string): ChatRequestResult;
```

- 判定は 7 段階を順に行い、最初に失敗した段階の値を返す。各段階は本文全体（すべてのメッセージと部品）について
  行ってから次に進む（ADR-4、plan レビュー MEDIUM-1）。段階の中では、表のセルに書いた検査を左から順に、
  メッセージと部品は配列の順に行い、最初の失敗を返す。どの入力でも例外を投げず、500 にならない（r2 M3）。

  | 段階 | 調べること | 失敗の値 |
  |------|------------|----------|
  | 1 | `JSON.parse` | `invalid-json` |
  | 2 | 本文が object か / キーが `id`・`messages`・`trigger`・`messageId` だけか | `invalid-shape` / `unknown-key` |
  | 3 | `messages` が配列か / 各メッセージが object か / キーが `id`・`role`・`parts`・`metadata` だけか / `role` が文字列か / `role` が `user`・`assistant` か | `invalid-shape` / `invalid-shape` / `unknown-key` / `invalid-shape` / `invalid-role` |
  | 4 | 各メッセージの `parts` が配列か / 各部品が object で `type` が文字列か / `type` が `text` か / キーが役割の許すものだけか（利用者 `type`・`text`、アシスタント `type`・`text`・`state`） | `invalid-shape` / `invalid-shape` / `unsupported-part` / `unknown-key` |
  | 5 | 値の型（`id`・`text` が文字列、`trigger`・`state` の値、`messages`・`parts` が配列、`metadata` が省略） | `invalid-shape` |
  | 6 | `messages` が 1 件以上で、最後が利用者 | `invalid-history` |
  | 7 | 利用者のメッセージの部品が 1 件以上で、どのテキストも空白以外の文字を含む | `empty-text` |

- テストの期待値の根拠にする判定の表（要件から導いたもの）:

  | 入力（要点） | 期待 |
  |--------------|------|
  | 本文 `{` | `invalid-json`（2.2） |
  | 本文 `[]` | `invalid-shape` |
  | 本文に `system: "x"` のキー | `unknown-key`（2.3） |
  | メッセージ `{ id, role: "system", content: "x" }` | `unknown-key`（段階 3 でキーが先） |
  | メッセージ `{ id, role: "system", parts: [テキスト] }` | `invalid-role`（2.4） |
  | 利用者の部品 `{ type: "file", mediaType, url }` | `unsupported-part`（2.6。段階 4 で種類がキーより先） |
  | アシスタントの部品 `{ type: "step-start" }` | `unsupported-part`（2.6） |
  | 利用者のテキスト部品に `state: "done"` | `unknown-key`（2.3） |
  | アシスタントのテキスト部品に `providerMetadata` | `unknown-key`（2.3） |
  | `metadata: null` | `invalid-shape` |
  | `messages: "x"`、`parts: {}` | `invalid-shape` |
  | `role` がない、または `role: 1` | `invalid-shape` |
  | `trigger: "resume-stream"` | `invalid-shape` |
  | `messages: []` | `invalid-history`（2.5） |
  | 最後がアシスタント | `invalid-history`（2.5） |
  | 利用者の `parts: []` | `empty-text`（2.7） |
  | 利用者のテキスト `"  \n "` | `empty-text`（2.7） |
  | アシスタントのテキスト `""`（`text-start` の直後の Stop で残る）を含む正しい履歴 | 受け付ける（2.1） |
  | アシスタントの `parts: []` | 受け付ける（本物のクライアントは作らないが、拒否する要件がない） |

- スキーマは `zod` から import し、本文・メッセージ・部品のすべての object を strict にする。

### `src/lib/ai/chat.ts`（型と契約）

```ts
import "server-only";
import type { ModelObject } from "./basics.ts";
import type { ChatMessage } from "./chat-request.ts";

/** The system message. The browser cannot send one (2.4). Learners edit it in the guide's "modify" step. */
export const CHAT_SYSTEM: string;
/** The only text an error part carries (6.4). */
export const CHAT_STREAM_ERROR_TEXT = "The response could not be generated.";

export interface StreamChatOptions {
  readonly messages: ChatMessage[];
  readonly abortSignal?: AbortSignal;
}

/** One streamText call, returned as a UI message stream response (1.1–1.6, 4.5, 6.4, 6.5). */
export function streamChat(model: ModelObject, options: StreamChatOptions): Promise<Response>;

/** Reads and validates the body, then answers 400 or streams (2.1–2.8, 4.4). */
export function handleChatRequest(request: Request, model: ModelObject): Promise<Response>;
```

`streamChat` は `convertToModelMessages` が非同期のため `Promise<Response>` を返す（research.md I-3）。

### `streamText` と `toUIMessageStream` へ渡すもの（1.2〜1.6、4.5、6.4、6.5、ADR-5）

| 渡し先 | 項目 | 値 |
|--------|------|-----|
| `streamText` | `model` | 引数の `model` |
| `streamText` | `instructions` | `CHAT_SYSTEM` |
| `streamText` | `messages` | `await convertToModelMessages(options.messages)` |
| `streamText` | `abortSignal` | `options.abortSignal` |
| `streamText` | `onError` | `console.error` に `chat stream failed: <種類>`（種類は `error` の型から決めた固定の語で、`error.name`・`message`・`cause` は読まない。`Error` でなければ `typeof`）だけ |
| `toUIMessageStream` | `stream` | `result.stream` |
| `toUIMessageStream` | `onError` | `() => CHAT_STREAM_ERROR_TEXT` |
| 変換 | — | `toUIMessageStream` の出力を `TransformStream` に通し、`type === "start-step"` の部品だけを捨てる（ADR-3） |
| 応答 | — | `createUIMessageStreamResponse({ stream })`（`stream` は変換のあと） |

`tools`、`temperature`、`maxOutputTokens`、`maxRetries` などほかの項目は渡さない（1.6。再試行は SDK の既定）。

### `handleChatRequest` の応答

| 条件 | 状態コード | 本文 |
|------|------------|------|
| `parseChatRequest` が失敗 | 400 | `{"error":"<ChatRequestErrorCode>"}`（`content-type: application/json`）。モデルを呼ばない |
| 成功 | 200 | UI message stream（`content-type: text/event-stream`）。`streamChat(model, { messages, abortSignal: request.signal })` |

### `src/lib/ai/ollama.ts`（型と契約、ADR-9）

```ts
import "server-only";
import type { ModelObject } from "./basics.ts";

/** Ollama's OpenAI-compatible API on this machine. Not read from the environment (7.3). */
export const OLLAMA_BASE_URL = "http://localhost:11434/v1";
/** The first `ollama` entry of the allowlist. */
export const OLLAMA_MODEL_ID: AllowedModelId<"ollama">;
export function createOllamaModel(): ModelObject;
```

消せる構文だけを使い、相対 import は `.ts` 拡張子つき（Node の型の除去で hello から読まれるため）。

### チャット画面の要素（E2E は役割と名前で探す。NFR アクセシビリティ）

| 要素 | 役割と名前 | 有効・表示の条件 |
|------|------------|------------------|
| 見出し | `heading` level 1、`"genai-lab-ts"` | 常に |
| 一覧 | `list`、`"Conversation"` | 常に。各項目は `listitem` で、先頭に `"You"` か `"Assistant"` のラベル（3.3） |
| 入力欄 | `textbox`、`"Message"` | 常に入力できる。送信は Enter か Send。応答中の Enter は送らない（submit の処理が `status` を見る。3.6） |
| Send | `button`、`"Send"` | `status` が `ready` か `error` のときだけ有効（3.6、6.1）。空白だけの入力では送らない（3.5） |
| Stop | `button`、`"Stop"` | `status` が `submitted` か `streaming` のときだけ有効（4.1） |
| Regenerate | `button`、`"Regenerate"` | `status` が `ready` か `error` で、履歴に利用者のメッセージが 1 件以上あるときだけ有効（5.1） |
| 応答中の表示 | `status`（`aria-live="polite"`）、テキスト `"Generating…"` | 要素は常に描き、`status` が `submitted` か `streaming` のときだけテキストを入れる（あとから足した live region は読み上げられないことがあるため。3.7） |
| 定型のエラー文 | `alert`、テキスト `"The response could not be generated."` | `status === "error"` のとき（6.1、6.2、6.6）。新しい要求で `status` が変わると消える（6.3） |

Send と Regenerate は `useChat` の `sendMessage({ text })` と `regenerate()` を呼ぶ。Stop は `stop()` を呼ぶ。
Stop と Regenerate は `type="button"`。

### E2E のモック（`tests/e2e/helpers/chat-mock.ts`、ADR-7）

```ts
import type { Page } from "../fixtures";

export interface RecordedChatRequest { readonly body: unknown }

/** page.route: answers each POST /api/chat at once, and records the request bodies. */
export function routeChat(
  page: Page,
  respond: (request: RecordedChatRequest, index: number) =>
    | { status: number; body: string }
    | { abort: "connectionrefused" },
): Promise<readonly RecordedChatRequest[]>;

/** Wraps window.fetch before the page loads: POST /api/chat gets a stream the test feeds. */
export function installStreamingChat(page: Page): Promise<StreamingChatControl>;

export interface StreamingChatControl {
  /** Resolves once the page has sent the n-th request (from 1) through the wrapped fetch. */
  waitForRequest(n?: number): Promise<RecordedChatRequest>;
  /** Enqueues one UI message stream part as an SSE event. False only after the reader cancelled the stream. */
  push(part: object): Promise<boolean>;
  /** Ends the current response with finish and [DONE]. */
  finish(): Promise<void>;
  /** True once the request's signal fired (the page called stop()). Recorded only. */
  wasAborted(): Promise<boolean>;
}

/** SSE text for a complete reply made of the given text deltas (start … finish, [DONE]). */
export function sseReply(deltas: readonly string[]): string;
```

- 包んだ `fetch` は、配信を決めるときに要求の signal を見ない。`push` は `ReadableStream` の `cancel` のコール
  バック（`useChat` の `reader.cancel()` が起こす）が来るまで無条件に `enqueue` し、来たあとは `false` を返す。
  signal の発火は `wasAborted()` のために記録するだけ（ADR-7、plan レビュー MEDIUM-2）。
- `installStreamingChat` は `/api/chat` 以外の `fetch` をそのまま元の `fetch` に渡す。
- Stop のあとの `push` の戻り値はタイミングによって `true` にも `false` にもなりうるので、8.4 (2) は戻り値でなく、
  `wasAborted()` が true になったあとの `push` のあとでテキストが変わらないことで判定し、戻り値は記録だけする
  （r2 L8）。
- `sseReply` と `push` に渡す部品の並びは、本物の `streamChat` の出力（`start` → `text-start` → `text-delta` … →
  `text-end` → `finish-step` → `finish` → `[DONE]`、`start-step` なし。research.md I-3、I-11）に合わせる（r2 L13）。

### mise タスク（`mise.toml`、ADR-8、ADR-10）

| タスク | `run` | 説明 |
|--------|-------|------|
| `dev` | `pnpm exec next dev` | 開発サーバー（`http://localhost:3000`）。Ollama を使う。`verify` に入れない |
| `e2e:all` | `pnpm exec playwright test` | `@smoke` を含む全 E2E。CI の `verify` ジョブで実行。`verify` と pre-push には入れない |

## File Structure Plan

| File | Create/Modify | Responsibility |
|------|---------------|----------------|
| `package.json` | Modify | `@ai-sdk/react`（dependencies）と `tailwindcss`・`@tailwindcss/turbopack`（devDependencies）を exact な版で足す（C1） |
| `pnpm-lock.yaml` | Modify | 上の 3 つの依存の lock を `pnpm add` で更新する（C1） |
| `next.config.ts` | Modify | `turbopack.rules` に Tailwind のローダーを足す（C1） |
| `src/app/globals.css` | Create | `@import "tailwindcss";` だけを持つグローバル CSS（C1） |
| `src/lib/ai/ollama.ts` | Create | Ollama の接続先、allowlist のモデル ID、モデルの生成を 1 か所で定義する（C2） |
| `scripts/hello.ts` | Modify | 接続先とモデルの生成を `ollama.ts` の import に替える（C2） |
| `src/lib/ai/chat-request.ts` | Create | 本文の strict な Zod スキーマと、不正の種類への写し方を持つ（C3） |
| `src/lib/ai/chat.ts` | Create | `streamChat`、`handleChatRequest`、固定の system 文とエラー文を持つ（C4） |
| `src/app/api/chat/route.ts` | Create | `handleChatRequest(request, createOllamaModel())` を返す POST ハンドラ（C5） |
| `src/app/page.tsx` | Modify | プレースホルダーの本文を見出しと `<Chat />` に替える RSC（C6） |
| `src/app/chat.tsx` | Create | `useChat` を使う唯一のクライアントコンポーネント（C6） |
| `src/app/layout.tsx` | Modify | `globals.css` を import し、`lang` を `en` にする（C6） |
| `mise.toml` | Modify | `dev` と `e2e:all` のタスクを足す（C7） |
| `.github/workflows/ci.yml` | Modify | `verify` ジョブに `mise run e2e:all` の手順を足す（C7） |
| `tests/unit/chat-stream.test.ts` | Create | `streamChat` の生成要求・断片・完了・中断・失敗の合格判定テスト（C8） |
| `tests/unit/chat-request.test.ts` | Create | `handleChatRequest` の受け付け・7 種類の 400・中断の伝達の合格判定テスト（C8） |
| `tests/unit/chat-roundtrip.test.ts` | Create | 本物の `AbstractChat` と `DefaultChatTransport` を `handleChatRequest` とプロセスの中で往復させ、送信・Stop・再生成・失敗のあとの要求がすべて受け付けられることを確かめる（C8、ADR-12） |
| `tests/unit/chat-contract.test.ts` | Create | `server-only`、ルートの形、Ollama の 1 か所定義、タスクと CI、`"use client"` の置き場の静的な検査（C8） |
| `tests/unit/gate-self-check.test.ts` | Modify | `@smoke` の一覧の期待を段 3 のファイル名に替えて 2 本を保ち、モックなしの `/api/chat` がガードで落ちる自己検査を足す（C8、ADR-11） |
| `tests/fixtures/gate/e2e/unmocked-chat.fixture.ts` | Create | モックなしで `/api/chat` を呼ぶ自己検査用の fixture（C8、ADR-11） |
| `tests/unit/repo-policy.test.ts` | Modify | ページの節を段 3 に合わせ、宣言した依存の集合と shadcn/ui の不在を検査する（C8） |
| `tests/unit/hello-task.test.ts` | Modify | hello の許す値の定義を `OLLAMA_MODEL_ID` の import に合わせる（C8） |
| `tests/unit/hooks-config.test.ts` | Modify | CI の `verify` ジョブが `mise run e2e:all` を実行することを検査する（C8） |
| `tests/e2e/fixtures.ts` | Modify | ガードが同じオリジンの `/api/chat` を違反にし、補助ファイルのために `Page` 型を再 export する（C8、ADR-11） |
| `tests/e2e/helpers/chat-mock.ts` | Create | `page.route` の一括の応答と、`fetch` の差し替えによる少しずつの応答の 2 つのモック（C8） |
| `tests/e2e/chat-streaming.smoke.spec.ts` | Create | 完了前の表示と Stop 後に増えないことを確かめる `@smoke` の 1 本（C8） |
| `tests/e2e/chat.spec.ts` | Create | 複数ターン・空の入力・応答中の送信・再生成・失敗の表示などの E2E（`@smoke` なし）（C8） |
| `tests/e2e/placeholder.smoke.spec.ts` | Delete | 段 1 のプレースホルダーの検査を段 3 の `@smoke` に置き換える（C8、8.7） |
| `docs/stages/3-streaming-ui.md` | Create | 段 3 の解説（C9） |
| `specs/003-streaming-ui/research.md` | Modify | 実装時の記録（採用版、RED と GREEN、非空虚、手動確認、E2E の時間）を足す（C10） |
| `specs/003-streaming-ui/spec.md` | Modify | plan 時の Clarifications 2 件を記録する（C10、「spec への追記」） |
| `AGENTS.md` | Modify | Current state、コマンド表、Architecture（`ollama.ts` の唯一の置き場の行、E2E のモック）を段 3 の後の状態にする（C10） |
| `README.md` | Modify | コマンドの表に `mise run dev` と `mise run e2e:all` を足す（C10） |
| `.sdd/steering/tech.md` | Modify | 状態注記と Stack の AI・UI の行を段 3 に合わせる（C10。Testing の規約は `/sdd-remediate` で更新済み） |
| `.sdd/steering/structure.md` | Modify | 状態注記、`src/` の記述、Single Points of Definition と Import の規則の `ollama.ts` を段 3 に合わせる（C10） |
| `.sdd/memory/constitution.md` | Modify | 1.1.1 の PATCH 改正（Additional Constraints「テストのモック」）。`/sdd-remediate`（2026-11-28）で更新済み（C10） |
| `specs/000-development-plan/plan.md` | Modify | §5 段 7 の SSE モックの記述を憲章 1.1.1 に合わせる。`/sdd-remediate` で更新済み（C10） |

README の setup 手順の節は変えない（`docs-structure.test.ts` が検査する）。
`lefthook.yml`、`pnpm-workspace.yaml`、`playwright.config.ts`、`vitest.config.ts`、`tsconfig.json`、`biome.json`
は変えない。

## Error Handling & Edge Cases

- 本文が JSON でない → 400 `invalid-json`、モデルを呼ばない（2.2）
- 本文・メッセージ・部品に未知のキー（`system` のキー、`providerMetadata`、利用者のテキスト部品の `state` を含む）
  → 400 `unknown-key`（2.3）
- 型の違い・必須の項目の欠落・`trigger` の未知の値 → 400 `invalid-shape`（2.1 の形に合わない）
- `role` が `user` / `assistant` 以外（`system` を含む）→ 400 `invalid-role`（2.4）
- `file`・`tool-*`・`reasoning`・`step-start` などの部品（どちらの役割でも）→ 400 `unsupported-part`（2.6）
- `messages` が空、または最後が利用者でない → 400 `invalid-history`（2.5）
- 利用者のテキストが空か空白だけ、または利用者の `parts: []`（どの利用者のメッセージでも）→ 400 `empty-text`（2.7）
- アシスタントの空のテキスト（`text-start` の直後の Stop で残る）→ 受け付ける（2.1。往復テストで確かめる）。
  アシスタントの `parts: []` も受け付ける（本物のクライアントは作らない）
- 判定の段階と優先順 → 「Interfaces / Contracts」の 7 段階の表（ADR-4）
- E2E でモックの当たらない `/api/chat` → ガードが abort し、teardown でテストを落とす（7.7、8.8、ADR-11）
- 400 の本文は `{ error }` だけで、要求のテキストを含まない（2.8）
- モデルへの接続の失敗・生成の途中の失敗 → UI message stream の `error` の部品（`errorText` は
  `CHAT_STREAM_ERROR_TEXT`）。ログは `chat stream failed: <種類>` だけ。種類は型から決めた固定の語で、プロバイダーが書き換えられる `error.name` は出さない（6.4、6.5、research.md I-5）
- 生成の途中の中断（`request.signal` の発火）→ `streamText` の `abortSignal` が発火し、以降の部品を送らない。
  ログは出さない（4.4、4.5、research.md I-6）
- 画面: 成功以外の状態コード・`fetch` の失敗 → `status: "error"` で定型のエラー文と Regenerate、Send も有効（6.1）
- 画面: ストリームの `error` の部品 → 表示済みのテキストを残し、定型のエラー文と Regenerate（6.2）
- 画面: Stop → 途中のテキストを残し、エラー文を出さず、`status: "ready"`（4.2、4.3、research.md I-7）
- 画面: 最後が利用者のメッセージで応答がない（最初の要求が失敗）→ Regenerate は利用者のメッセージを残して
  送り直す（5.4、`regenerate()` の既定、research.md I-7）
- 画面: 空白だけの入力で Send → 何もしない（3.5）。応答中の Send は無効で、Enter でも送らない（3.6）
- 画面: 再読み込み → 空の会話（3.9。履歴は `useChat` のメモリだけ）
- 画面: `error.message` は描かない（SDK のエラーは応答本文を含みうる。research.md I-7）
- 脅威モデル: 2.8・6.4・6.5 の検査は、通常の実装の回帰（SDK のエラー本文をそのまま返す・ログに出す変更）を防ぐ
  ためのもので、テストを意図的にすり抜ける書き換えまでは対象にしない（spec「前提」）。レビューの依頼文にもこの範囲を
  書く。

## Constitution Compliance

| Principle | Status | Notes |
|-----------|--------|-------|
| 1 入門ラボの範囲 | ✅ | 永続化・再接続・ツール・MCP を扱わない。`@ai-sdk/mcp` は `@ai-sdk/react` の推移的な依存として入るだけで import しない（research.md I-1）。範囲外の話題は解説でリンクする（9.8） |
| 2 spec・解説・実装・合格テスト | ✅ | C9 の解説が C8 のテストのパスを示し、`docs-structure.test.ts` が実在を検査する |
| 3 単一・決定論・非空虚のゲート | ✅ | `verify` の 6 つの検査は変えない。全 E2E は CI の必須ジョブの手順（ADR-8）。E2E は固定時間の待ちを使わず、モックの状態で同期する（ADR-7）。`@smoke` は 2 本のまま（8.6） |
| 4 テストを先に書く | ✅ | tasks で各合格判定テストを実装より先に置き、RED を research.md に記録する（8.9） |
| 5 モデルの注入と allowlist | ✅ | `streamChat` と `handleChatRequest` はモデルを引数で受け取る（1.1）。ルートは `createOllamaModel()` を渡すだけで、モデル ID は `ollama.ts` が allowlist から取る（7.1）。テストは `MockLanguageModelV4` |
| 6 エージェントの停止と承認 | ✅（該当なし） | 段 3 はエージェントとツールを作らない（1.6）。利用者の Stop だけを扱う |
| 7 型と境界 | ✅ | 本文は `chat-request.ts` の strict な Zod スキーマで一度だけ検証する（C3）。`any` と型アサーションを使わない。`page.tsx` は RSC、`"use client"` は `chat.tsx` だけ（3.8）。Zod スキーマと AI 呼び出しのモジュールは `server-only`（1.7）。段 8 の上限はまだ設けない（原則は段 8 以降に求める） |
| 8 秘密情報とサプライチェーン | ✅ | 依存は exact pin、24 時間の待ちを満たす版（research.md I-1、I-2）。install スクリプトを持つ新しい依存はない。ルートは環境変数を読まない（7.3）。ログにメッセージの本文と system 文を出さない（6.5） |
| 9 実測で確定 | ✅ | API の主張は同梱文書と worktree での実行で確かめた（research.md I-1〜I-10）。未確認の 3 点（`request.signal` の発火、`providerMetadata`、Tailwind の生成）は Risks に置き、実装時に確かめる |
| 10 依存は plan に宣言してから | ✅ | C1 の表で 3 つを理由とともに宣言する。CI は新しいジョブでなく既存の必須ジョブへの手順の追加で、ADR-8 に宣言する |
| Additional Constraints「テストのモック」 | ✅ | 1.1.1 の PATCH 改正（`/sdd-remediate` で利用者が選択）で、ページの `fetch` を包む仕組みを E2E の SSE モックに加えた。spec の用語集・8.3、tech.md、spec 000 を同じ変更で更新した（Governance） |
| 11 段階ゲート | ✅ | 段 2 は `main` にマージ済み（`30a0785`）。2.6 は文字どおり守り、受け入れ基準を緩めない。用語集と 8.3 の変更は要件の変更として利用者が選び、design の承認と合わせて確定する |

CRITICAL な違反はない。

## Requirements Traceability

| Requirement ID | Component(s) | Verification |
|----------------|--------------|--------------|
| 1.1 | C4 | `tests/unit/chat-stream.test.ts`（モックの注入）、`tests/unit/chat-contract.test.ts`（プロバイダの import がない） |
| 1.2 | C4 | `tests/unit/chat-stream.test.ts` |
| 1.3 | C4 | `tests/unit/chat-stream.test.ts` |
| 1.4 | C4 | `tests/unit/chat-stream.test.ts` |
| 1.5 | C4 | `tests/unit/chat-stream.test.ts` |
| 1.6 | C4 | `tests/unit/chat-stream.test.ts` |
| 1.7 | C4, C3, C2 | `tests/unit/chat-contract.test.ts`（読み込み条件） |
| 2.1 | C3, C4, C5 | `tests/unit/chat-request.test.ts`、`tests/unit/chat-roundtrip.test.ts` |
| 2.2 | C3 | `tests/unit/chat-request.test.ts` |
| 2.3 | C3 | `tests/unit/chat-request.test.ts` |
| 2.4 | C3 | `tests/unit/chat-request.test.ts` |
| 2.5 | C3 | `tests/unit/chat-request.test.ts` |
| 2.6 | C3, C4 | `tests/unit/chat-request.test.ts`、`tests/unit/chat-stream.test.ts`（`start-step` を送らない） |
| 2.7 | C3 | `tests/unit/chat-request.test.ts` |
| 2.8 | C3, C4 | `tests/unit/chat-request.test.ts` |
| 3.1 | C6 | `tests/e2e/chat.spec.ts`（`routeChat`） |
| 3.2 | C6 | `tests/e2e/chat-streaming.smoke.spec.ts` |
| 3.3 | C6 | `tests/e2e/chat.spec.ts`（`routeChat`） |
| 3.4 | C6 | `tests/e2e/chat.spec.ts`（`routeChat`）、`tests/unit/chat-roundtrip.test.ts` |
| 3.5 | C6 | `tests/e2e/chat.spec.ts`（`routeChat`） |
| 3.6 | C6 | `tests/e2e/chat.spec.ts`（`installStreamingChat`） |
| 3.7 | C6 | `tests/e2e/chat.spec.ts`（`installStreamingChat`） |
| 3.8 | C6 | `tests/unit/chat-contract.test.ts`、`tests/unit/repo-policy.test.ts` |
| 3.9 | C6 | `tests/e2e/chat.spec.ts`（`routeChat`） |
| 4.1 | C6 | `tests/e2e/chat.spec.ts`（`installStreamingChat`） |
| 4.2 | C6 | `tests/e2e/chat-streaming.smoke.spec.ts` |
| 4.3 | C6 | `tests/e2e/chat.spec.ts`（`installStreamingChat`） |
| 4.4 | C4, C5 | `tests/unit/chat-request.test.ts`（`request.signal` がモデルに届く）。`next dev` での発火は 7.4 の手動確認（research.md R1） |
| 4.5 | C4 | `tests/unit/chat-stream.test.ts` |
| 5.1 | C6 | `tests/e2e/chat.spec.ts`（`installStreamingChat`） |
| 5.2 | C6 | `tests/e2e/chat.spec.ts`（`installStreamingChat`）、`tests/unit/chat-roundtrip.test.ts` |
| 5.3 | C6 | `tests/e2e/chat.spec.ts`（`installStreamingChat`） |
| 5.4 | C6 | `tests/e2e/chat.spec.ts`（`routeChat`） |
| 6.1 | C6 | `tests/e2e/chat.spec.ts`（`routeChat`） |
| 6.2 | C6 | `tests/e2e/chat.spec.ts`（`installStreamingChat`） |
| 6.3 | C6 | `tests/e2e/chat.spec.ts`（`routeChat`） |
| 6.4 | C4 | `tests/unit/chat-stream.test.ts` |
| 6.5 | C4 | `tests/unit/chat-stream.test.ts` |
| 6.6 | C6 | `tests/e2e/chat.spec.ts`（`installStreamingChat`） |
| 7.1 | C2, C5 | `tests/unit/chat-contract.test.ts`（ルートの形）、`mise run check:model-ids` |
| 7.2 | C2 | `tests/unit/chat-contract.test.ts`（走査と初期化子の構文） |
| 7.3 | C2, C5 | `tests/unit/chat-contract.test.ts` |
| 7.4 | C9, C10 | 手動確認を research.md の R 節に記録（2 ターン目・再生成・Stop 後の停止を含む） |
| 7.5 | C9, C10 | 手動確認を research.md の R 節に記録 |
| 7.6 | C7 | `tests/unit/chat-contract.test.ts` |
| 7.7 | C7 | `tests/unit/chat-contract.test.ts`（タスクとフック・CI）、E2E のガード（`tests/unit/gate-self-check.test.ts`） |
| 8.1 | C8 | `tests/unit/` の段 3 のファイルがモックだけを使う（既存のネットワークガード） |
| 8.2 | C8 | 8.1 の各ファイル（上の行の対応） |
| 8.3 | C8 | `tests/e2e/fixtures.ts` の import の制限（Biome）と ADR-11 のガード |
| 8.4 | C8 | `tests/e2e/chat-streaming.smoke.spec.ts` |
| 8.5 | C7, C8 | `tests/e2e/chat.spec.ts`、`tests/unit/hooks-config.test.ts`（CI の手順） |
| 8.6 | C7, C8 | `tests/unit/gate-self-check.test.ts` (d) |
| 8.7 | C8 | `tests/unit/gate-self-check.test.ts` (d)（プレースホルダーの spec がない） |
| 8.8 | C8 | E2E のガード（ADR-11、`tests/unit/gate-self-check.test.ts`）、ネットワークを切った `verify` の記録（research.md の R 節） |
| 8.9 | C8, C10 | RED の記録（research.md の R 節） |
| 8.10 | C8, C10 | 非空虚の記録（research.md の R 節） |
| 9.1 | C9 | `tests/unit/docs-structure.test.ts` |
| 9.2 | C9 | `/sdd-validate-impl` と `/sdd-ship` のレビューで本文を照合 |
| 9.3 | C9 | `/sdd-validate-impl` と `/sdd-ship` のレビューで本文を照合 |
| 9.4 | C9 | `/sdd-validate-impl` と `/sdd-ship` のレビューで本文を照合 |
| 9.5 | C9 | `/sdd-validate-impl` と `/sdd-ship` のレビューで本文を照合 |
| 9.6 | C9 | `tests/unit/docs-structure.test.ts` |
| 9.7 | C9 | `mise run check:model-ids` |
| 9.8 | C9 | `/sdd-validate-impl` と `/sdd-ship` のレビューで本文を照合 |
| 10.1 | C1 | plan C1 の表と `/sdd-analyze` の照合 |
| 10.2 | C1, C8 | `tests/unit/repo-policy.test.ts`（宣言した依存の集合） |
| 10.3 | C1 | `tests/unit/repo-policy.test.ts`（exact pin）、install 時の `minimumReleaseAge` |
| 10.4 | C1, C8 | `tests/unit/repo-policy.test.ts` |
| 10.5 | C10 | research.md の I 節と R 節（`/sdd-ship` で照合） |
| 10.6 | C10 | `mise run check:model-ids` |
| 10.7 | C10 | `/sdd-ship` での照合、`tests/unit/repo-policy.test.ts`（AGENTS.md の既存の検査） |
| 10.8 | C10 | `/sdd-ship` での照合 |
