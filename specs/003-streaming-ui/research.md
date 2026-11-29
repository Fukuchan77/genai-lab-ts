# 003-streaming-ui — Discovery & Research Log

`/sdd-plan` の調査記録。版は 2026-11-28 時点の参考値で、正本は `package.json` と `pnpm-lock.yaml`（憲章 原則 9）。
同梱文書の引用元は `node_modules/ai/docs/`（`ai` 7.0.183）と `node_modules/next/dist/docs/`（`next`
16.5.0-canary.66）。実験は使い捨ての git worktree（`HEAD` = `30a0785` を detached で展開、`pnpm install
--frozen-lockfile` のあとに候補を `pnpm add`）で行い、リポジトリの作業ツリーは変えていない。実験のスクリプトは
worktree の `exp/` に置き、コミットしない。

## Discovery type

Extension（light に近い full）。段 1・段 2 の足場（ゲート、モデル注入、allowlist、テスト基盤）を拡張する。ただし
`@ai-sdk/react` と Tailwind CSS v4 は未導入の外部依存で、UI message stream と `useChat` も初めて使うため、依存と
API は full discovery の手順で確かめた。前提の分析は [gap-analysis.md](gap-analysis.md)（C1〜C10）。

## Investigations

### I-1 `@ai-sdk/react` の版（10.1、10.3）

- **Question**: `ai` 7.0.183 と組み合わせられ、公開から 24 時間以上たった `@ai-sdk/react` はどれか。
- **Findings**: `@ai-sdk/react` は `ai` を exact な版で依存に持つ。4.0.188 が `ai` 7.0.183 を依存に持ち
  （公開 2026-11-26T04:34:19Z）、24 時間の待ちを満たす。4.0.189 は `ai` 7.0.184 に依存し、公開が
  2026-11-27T23:26:46Z で、採用すると `ai` が 2 版並ぶ。peer は `react: ^18 || ~19.0.1 || ~19.1.2 || ^19.2.1` で、
  `react` 19.3.1 を満たす。依存に `swr ^2.4.1`、`throttleit 2.1.0`、`@ai-sdk/mcp 2.0.106` などを持つ。
  `@ai-sdk/mcp` は推移的な依存として入るだけで、本ラボは import しない（MCP は範囲外。憲章 原則 1）。
- **Evidence**: `pnpm view @ai-sdk/react@4.0.188 dependencies.ai` → `7.0.183`。`pnpm view @ai-sdk/react time
  --json`（4.0.188: `2026-11-26T04:34:19.833Z`）。worktree での `pnpm add @ai-sdk/react@4.0.188` は
  `✓ Lockfile passes supply-chain policies` で成功し、追加は `@ai-sdk/react`、`@ai-sdk/mcp`、`swr`、`throttleit`、
  `dequal`、`use-sync-external-store`、`pkce-challenge`、`cross-spawn` とその依存だった。

### I-2 Tailwind CSS v4 の組み込み方（10.1、C7）

- **Question**: Next.js 16.5 canary（Turbopack）に Tailwind v4 を入れる手順と、要る依存は何か。
- **Findings**: 同梱の Next.js 文書は、Turbopack では `tailwindcss` と `@tailwindcss/turbopack` を devDependencies
  に入れ、`next.config.ts` の `turbopack.rules` に `'*.css': { loaders: ['@tailwindcss/turbopack'] }` を足し、
  グローバル CSS で `@import 'tailwindcss'`、ルートレイアウトでその CSS を import する手順を示す。
  `@tailwindcss/postcss` と `postcss.config.mjs` は webpack / Rspack 用の手順で、本ラボは Turbopack なので使わない。
  `tailwindcss` と `@tailwindcss/turbopack` の最新は 4.3.5（公開 2026-11-06）。`@tailwindcss/turbopack@4.3.5` の
  依存は `tailwindcss`、`@tailwindcss/node`、`@tailwindcss/oxide`、`@alloc/quick-lru` で、`postcss` を含まない。
- **Install スクリプト**: `@tailwindcss/oxide@4.3.5` の `scripts` は `build`・`dev` などの開発用だけで、
  `install`・`postinstall` を持たない。ネイティブ部分は platform ごとの optional パッケージ
  （`@tailwindcss/oxide-darwin-arm64` など）で配られる。worktree での `pnpm add -D tailwindcss@4.3.5
  @tailwindcss/turbopack@4.3.5` は、`strictDepBuilds: true` のもとで「Ignored build scripts」を出さずに成功した。
  `allowBuilds` の追加は要らない。
- **Evidence**: `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` の「Tailwind CSS」節。
  `pnpm view @tailwindcss/turbopack@4.3.5 dependencies scripts --json`、`pnpm view @tailwindcss/oxide@4.3.5 scripts
  optionalDependencies --json`。
- **未確認**: `next dev` で実際に CSS が生成されること。worktree で `next dev` を裏で起動する実験は、この
  セッションの権限判定で拒否された。E2E（`mise run e2e`）が `next dev` を起動してページを開くので、実装時の
  最初の E2E の実行で確かめ、R 節に記録する（タスクにする）。

### I-3 `streamText` から UI message stream の応答を作る方法（1.4、1.5、10.5）

- **Question**: AI SDK 7 で `streamText` の結果を UI message stream の HTTP 応答にする書き方と、SSE の形は何か。
- **Findings**: AI SDK 7 の同梱例は `createUIMessageStreamResponse({ stream: toUIMessageStream({ stream:
  result.stream }) })` の形で、v5 の `result.toUIMessageStreamResponse()` ではない。応答は 200、
  `content-type: text/event-stream`。モックモデルで 2 つの断片を流したときの本文は次の順だった:
  `start` → `start-step` → `text-start` → `text-delta`（`Hel`）→ `text-delta`（`lo`）→ `text-end` →
  `finish-step` → `finish`（`finishReason: "stop"`）→ `[DONE]`。各行は `data: <JSON>` と空行。
- **Evidence**: `node_modules/ai/docs/04-ai-sdk-ui/02-chatbot.mdx` の `app/api/chat/route.ts` の例。実験
  `exp/e1.mjs` の出力（1）。
- **生成要求**: `instructions: "SYS"` と、`convertToModelMessages` で変換した利用者・アシスタント・利用者の 3 件を
  渡すと、モックが受け取った `prompt` は `system` → `user` → `assistant` → `user` の順で、本文も同じだった。
  `tools` は `undefined`。`abortSignal` を渡さないとモックの `abortSignal` は `undefined` だった。
  `convertToModelMessages` は AI SDK 7 では `await` が要る（同梱例のとおり）。

### I-4 アシスタントのメッセージの部品と、要求の本文（2.1、2.3、2.6、C1）

- **Question**: `useChat` がルートへ送る本文と、メッセージ・部品の項目は何か。
- **Findings（本文）**: `HttpChatTransport.sendMessages` は、`prepareSendMessagesRequest` を渡さない場合、
  本文を `{ ...body, id: chatId, messages, trigger, messageId }` として `JSON.stringify` する。`trigger` は
  送信で `"submit-message"`、再生成で `"regenerate-message"`。`messageId` は通常の送信と引数なしの `regenerate()`
  では `undefined` なので、JSON に現れない。`body` オプションを使わない限り、ほかの項目は付かない。
- **Findings（利用者のメッセージ）**: `sendMessage({ text })` は `{ id, role: "user", metadata, parts: [{ type:
  "text", text }] }` を履歴に足す。`metadata` は `undefined` なので JSON に現れない。
- **Findings（アシスタントのメッセージ）**: UI message stream から組み立てたアシスタントのメッセージは
  `{ id, role: "assistant", parts: [{ type: "step-start" }, { type: "text", text: "Hello", state: "done" }] }`
  だった。**`step-start` の部品がテキストより前に入る**ので、2 回目以降の送信（3.4）では、この部品を含む
  メッセージがルートに戻る。Stop で止めたときのテキスト部品の `state` は `"streaming"` のまま残りうる。
- **Evidence**: `node_modules/ai/dist/index.js` の `var HttpChatTransport = class`（`sendMessages` の
  `body` の組み立てと `(this.fetch ?? globalThis.fetch)(api, { method: "POST", ... signal: abortSignal })`）、
  `this.sendMessage = async` の `pushMessage`。実験 `exp/e1.mjs` の出力（1b、`readUIMessageStream`）。
- **未確認**: Ollama（`@ai-sdk/openai-compatible`）の実際の応答で、テキスト部品に `providerMetadata` が付くか。
  モックでは付かない。7.4 の手動確認で 2 ターン目まで送り、400 にならないことを確かめる（Risks の R2）。

### I-5 失敗時の UI message stream と、`streamText` の既定のログ（6.4、6.5、C2）

- **Question**: モデルの呼び出しが失敗したとき、ブラウザへ何が送られ、サーバーのログに何が出るか。
- **Findings**: `doStream` が `APICallError`（メッセージに接続先と prompt を含め、`requestBodyValues` に prompt を
  入れたもの）を投げると、UI message stream は `start` → `error`（`errorText: "An error occurred."`）→ `[DONE]`
  だった。`toUIMessageStream` の `onError` の既定は固定の文 `"An error occurred."` を返し、エラーのメッセージを
  送らない。一方、**`streamText` に `onError` を渡さないと、SDK がエラーを `console.error` に出し、その文字列に
  エラーのメッセージ（実験では接続先と prompt）が含まれた**。`streamText` に `onError` を渡すと既定の出力は
  消え、渡した関数だけが呼ばれた（実験では `error.name` の `AI_APICallError` だけを記録）。
- **Evidence**: 実験 `exp/e1.mjs` の出力（2、`onError=false` と `onError=true`）。
  `07-reference/01-ai-sdk-core/02-stream-text.mdx` の `toUIMessageStream` の `onError` の説明（既定は
  `() => "An error occurred."`）。
- **設計への帰結**: ストリーミング関数は `streamText` の `onError` を必ず渡し、失敗の種類だけを出す。種類は型から決めた固定の語にする（`error.name` は
  プロバイダーが書き換えられるデータなので読まない。wave 2 の Codex レビューで判明）。`toUIMessageStream` の `onError` も明示して、ラボが決めた固定の文を返す（ADR-5）。

### I-6 中断の伝わり方（4.4、4.5）

- **Question**: `streamText` に渡した `abortSignal` が発火すると、モデルへの要求と UI message stream はどうなるか。
- **Findings**: `AbortController` の signal を `streamText` の `abortSignal` に渡すと、モックの `doStream` が受け取る
  `abortSignal` は発火前 `aborted: false`、`abort()` のあと `aborted: true` になった。`onAbort` が呼ばれ、モデルの
  ストリームは取り消されて、それ以降の `enqueue` は `TypeError` で失敗した。UI message stream は中断のあと新しい
  部品を送らずに終わった。
- **Evidence**: 実験 `exp/e2.mjs` の出力（`before abort` に `text-delta "first"` まで、`after abort` は終端だけ）。
  `06-advanced/02-stopping-streams.mdx` の「AI SDK Core」節（`abortSignal: req.signal` を渡す例）。
- **未確認（C3）**: `next dev` のルートハンドラで、ブラウザの切断（`useChat` の `stop()`）が `request.signal` を
  発火させるか。同梱文書は「サーバーのランタイムが切断を `AbortSignal` に伝える場合に限りサーバー側も止まる」と
  注記する。`next dev` を裏で起動する実験は権限判定で拒否されたので、7.4 の手動確認で確かめて R 節に記録する。
  発火しない場合も、4.4（ルートが signal を渡す）と 4.5（関数が signal で止まる）はユニットテストで成り立つ。

### I-7 `useChat` の `stop()`・`regenerate()`・`status`（3.6、4.3、5.2、5.4）

- **Question**: Stop と再生成は履歴と `status` をどう変えるか。
- **Findings**:
  - `regenerate()`（引数なし）は最後のメッセージの位置を取り、それがアシスタントならそのメッセージを除き、
    利用者ならそのメッセージまでを残して（`slice(0, role === "assistant" ? i : i + 1)`）、`trigger:
    "regenerate-message"` で要求を送る。5.2（最後のアシスタントを除く）と 5.4（最後が利用者なら除かない）は
    `regenerate()` の既定の振る舞いで満たせる。
  - `stop()` は進行中の要求の `AbortController` を `abort()` する。中断で終わった要求のあと、`status` は
    `"ready"` に戻り、`error` は設定されない（4.3）。表示済みのアシスタントのメッセージは履歴に残る。
  - 失敗（応答が成功以外、`fetch` の失敗、ストリームの `error` の部品）では `status: "error"` と `error` が設定
    される。成功以外の状態コードでは `createUIApiCallError` が応答本文をもとにエラーを作るので、画面は `error`
    の中身を表示しない（6.1、ADR-6）。
- **Evidence**: `node_modules/ai/dist/index.js` の `this.regenerate = async`、`this.stop = async`、`makeRequest`
  の中断と失敗の分岐（`this.setStatus({ status: "ready" })` / `this.setStatus({ status: "error", error: err })`）、
  `04-ai-sdk-ui/02-chatbot.mdx` の「Status」節（`submitted` / `streaming` / `ready` / `error`）。

### I-8 E2E で SSE を少しずつ流す手段（8.3、8.4、C4）

- **Question**: Playwright で「完了前の表示」と「Stop 後に増えない」を固定時間の待ちなしに確かめられるか。
- **Findings**: Playwright 1.65.1 の `route.fulfill` の `body` は `string | Buffer` で、応答を一度に返す。
  `response` に `APIResponse` を渡す形も本文は読み終えたもの。`page.route` だけでは、ストリームを開いたまま
  断片を 1 つずつ送ることも、送らずに保留することもできない。一方、`HttpChatTransport` は要求のたびに
  `globalThis.fetch` を読む（I-4）。`page.addInitScript` でページの `fetch` を包み、`/api/chat` への POST に
  だけ、テストが `page.evaluate` で断片を押し込む `ReadableStream` の `Response` を返せば、断片の順序と保留を
  テストが握れる。`useChat` の `stop()` は `fetch` に渡した signal を発火させるので、包んだ `fetch` はその発火を
  記録でき、テストは「中断を受けた」ことと「それ以降に押し込んだ断片が届かなかった」ことを、時間でなく状態で
  確かめられる。
- **Evidence**: `node_modules/.pnpm/playwright-core@1.65.1/node_modules/playwright-core/types/types.d.ts` の
  `fulfill(options?: { body?: string|Buffer; ... response?: APIResponse; ... })`。I-4 の `globalThis.fetch`。
- **決定**: ADR-7（2 つの仕組みの併用）。

### I-9 `next.config.ts` の `cacheComponents: true` との関係（C9）

- **Question**: Cache Components が有効なとき、POST のルートハンドラと `"use client"` の部品に制約はあるか。
- **Findings**: 同梱の `route.md` が Cache Components について述べるのは、GET のキャッシュを `use cache` で行い
  `revalidate` の export を外すことだけで、POST のハンドラは要求ごとに動く。`"use client"` の部品は静的な殻の
  一部としてプリレンダーされ、`useChat` の状態はブラウザで作られる。ページは要求時のデータを読まないので、
  `Suspense` の境界は要らない。
- **Evidence**: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md`（296 行目付近、
  Cache Components の注記）。実際のレンダーは E2E の実行で確かめる。

### I-10 既存の検査への影響（8.6、8.7、C5、C8）

- **Question**: 段 3 の変更で書き換えが要る既存の検査はどれか。
- **Findings**:
  - `tests/unit/gate-self-check.test.ts` の (d) が `placeholder.smoke.spec.ts` の名前と `Total: 2 tests in 2 files`
    を検査する（70〜73 行）。プレースホルダーの E2E を段 3 の `@smoke` に置き換えるので、ファイル名の期待を
    差し替える。本数（2）は 8.6 のとおり変わらない。
  - `tests/unit/repo-policy.test.ts` の `placeholder page` 節は `page.tsx` と `layout.tsx` が RSC で AI を呼ばない
    ことを検査する。段 3 でも 2 つとも RSC で AI を import しないので検査は成り立つが、節の名前と根拠の番号を
    段 3 に合わせる。
  - `tests/unit/hooks-config.test.ts` の CI の検査は `toContain` で手順を見るので、`verify` ジョブに手順を
    足しても既存の検査は壊れない。新しい手順を要求する検査を足す。
  - `tests/unit/verify-offline-contract.test.ts` は `verify` がちょうど 6 つの検査を持つことを検査する。
    `@smoke` 以外の E2E を `verify` に入れないので変わらない。
  - `tests/unit/hello-task.test.ts` は `scripts/hello.ts` を構文木で読み、`explain()` と出力が許された値
    （`MODEL_ID`、`PULL_COMMAND` など）だけでできていることを検査する。Ollama の生成を
    `src/lib/ai/ollama.ts` へ移すと、hello の定数の由来が変わるので、検査が許す値の定義を合わせる。
  - `tests/unit/docs-structure.test.ts` は `docs/stages/*.md` の 4 節の順序と、本文の `tests/` のパスの実在を
    すべての解説に対して検査する（9.1、9.6 をそのまま満たせる）。
  - `lang` を検査するテストはない（`grep -n lang tests/unit/*.ts` で該当なし）。
- **Evidence**: 各ファイルの該当行（上記）。

### I-11 `start-step` の部品を UI message stream から取り除く（2.6、plan レビュー MEDIUM-4）

- **Question**: アシスタントのメッセージに `step-start` を入れずに済むか。
- **Findings**: `toUIMessageStream` の出力を `TransformStream` に通して `type === "start-step"` の部品を捨てると、
  `readUIMessageStream` で組み立てたアシスタントのメッセージは `{ role: "assistant", parts: [{ type: "text",
  text: "Hi", state: "done" }] }` になり、`step-start` を持たなかった。SSE は（`start-step` だけを捨てたとき）
  `start` → `text-start` → `text-delta` → `text-end` → `finish-step` → `finish` → `[DONE]`。`ai` のクライアントは `start-step` を受けると部品を 1 つ足す
  だけで（`node_modules/ai/dist/index.js` の `case "start-step"`）、ほかの処理はこれに依存しない。`finish-step`
  はクライアントでは何もしない（`case "finish-step"`）。取り除くのは 2.6 に関わる `start-step` だけにし、
  `finish-step` は変換を最小にするため残す（plan レビュー r2 L6 で理由を訂正）。plan レビュー r2 のレビュアーが、
  `start-step` を捨てたストリームで本物の `AbstractChat` と `DefaultChatTransport` の 2 ターンと再生成を往復させ、
  アシスタントのメッセージに `step-start` がなく、本文が `{ id, messages, trigger }` であることを確かめた。
- **Evidence**: 実験 `exp/e3.mjs` の出力（`message without step chunks`）。plan レビュー
  [.sdd/reviews/003-streaming-ui-plan-review.md](../../.sdd/reviews/003-streaming-ui-plan-review.md) MEDIUM-4。
- **決定**: ADR-3（利用者が `/sdd-remediate` で選んだ）。

### I-12 E2E の本物のサーバーに `/api/chat` が届く経路（7.7、8.8、plan レビュー HIGH-1）

- **Question**: E2E でモックの当たらない `/api/chat` の要求はどこへ行くか。
- **Findings**: `tests/e2e/fixtures.ts` のガードは、`baseURL` と同じオリジンへの要求を `route.fallback()` で
  通す。`playwright.config.ts` の `webServer` は本物の `next dev` なので、モックの当たらない `/api/chat` は本物の
  `route.ts` に届き、Ollama が動いている機械では本物のモデルを呼ぶ。Ollama のない CI では、本物のルートも定型の
  エラー文を返すため、モックを外した 6.1・6.2 の E2E も緑のままになりうる。
- **Evidence**: `tests/e2e/fixtures.ts` の `if (allowedOrigin !== undefined && originOf(url) === allowedOrigin)
  { await route.fallback(); return; }`。
- **決定**: ADR-11（ガードが同じオリジンの `/api/chat` も違反にする）。

### I-13 `TextUIPart` の任意の項目（2.3、plan レビュー HIGH-3）

- **Question**: テキスト部品に、`state` と `providerMetadata` のほかの項目が付くことはあるか。
- **Findings**: `TextUIPart` は `text`、`state?`、`providerMetadata?`、`citations?` を持つ。`citations` は
  `text-end` の部品に `citations` があると付く（`node_modules/ai/dist/index.js` の `if (chunk.citations != null)
  textPart.citations = chunk.citations;`）。モックの応答には付かないが、プロバイダしだいで付きうる。
- **Evidence**: `node_modules/ai/dist/index-D1zb0Eh5.d.ts` の `TextUIPart`、`index.js` の text-end の処理。
- **決定**: strict なスキーマは `citations` も受け付けない（ブラウザから戻す必要がない）。本物の `AbstractChat`
  と `DefaultChatTransport` をプロセスの中で往復させるユニットテスト（ADR-12）で、SDK の版上げで項目が増えたら
  落ちるようにし、Ollama での確認は 7.4 の手動確認（R2）に含める。

## Existing patterns to reuse

| Pattern | Location | Why reuse |
|---------|----------|-----------|
| 文字列のモデル ID を型で拒否する `ModelObject` | [src/lib/ai/basics.ts:9](../../src/lib/ai/basics.ts#L9) | ストリーミング関数とルートの処理も同じ型でモデルを受け取る（1.1） |
| `server-only` と Vitest の alias | `src/lib/ai/basics.ts`、`vitest.config.ts`、`tests/unit/setup/server-only-stub.ts` | 新しいサーバー専用モジュールに同じ印を付け、ユニットテストは同じ alias で読む（1.7） |
| `server-only` の読み込み条件の検査 | `tests/unit/llm-call-basics-contract.test.ts` の `server-only mark (1.9)` | 子プロセスで既定の条件では読めず、`react-server` で読めることを確かめる形（1.7） |
| `MockLanguageModelV4` と `simulateReadableStream` | `tests/unit/llm-call-basics.test.ts`、`03-ai-sdk-core/55-testing.mdx` | 断片を決めた順に流し、`doStream` の引数（`prompt`、`tools`、`abortSignal`）を記録する（8.1） |
| E2E のネットワークガード | `tests/e2e/fixtures.ts` | 段 3 の E2E も `test` / `expect` をここから import する（8.3） |
| 「verify・security・フック・CI から届かない」検査 | `tests/unit/hello-task.test.ts` の `hello task` 節 | `dev` タスクと Ollama の接続が自動の検査から届かないことを同じ形で確かめる（7.7） |
| 解説の構造の検査 | `tests/unit/docs-structure.test.ts` | 段 3 の解説にもそのまま効く（9.1、9.6） |
| exact pin の検査 | `tests/unit/repo-policy.test.ts`（1.2） | 段 3 で足す依存にもそのまま効く（10.3） |

## External dependencies

| Dependency | Version | Purpose | Verified |
|------------|---------|---------|----------|
| `@ai-sdk/react` | 4.0.188（dependencies） | `useChat` | I-1。`ai` 7.0.183 を exact に依存、公開 2026-11-26、worktree で install 成功 |
| `tailwindcss` | 4.3.5（devDependencies） | 画面のスタイル | I-2。公開 2026-11-06、install スクリプトなし |
| `@tailwindcss/turbopack` | 4.3.5（devDependencies） | Turbopack の CSS ローダー | I-2。同梱の Next.js 文書の手順、`postcss` 不要 |

`postcss`、`@tailwindcss/postcss`、shadcn/ui とその部品は入れない（10.4、ADR-1）。

## Architecture decisions

### ADR-1: 依存は `@ai-sdk/react`、`tailwindcss`、`@tailwindcss/turbopack` の 3 つ

- **Context**: 10.1 は追加する依存を、既存で代替できない理由とともに宣言することを求める。Tailwind v4 の組み込みは
  PostCSS 経由と Turbopack ローダー経由の 2 通りがある。
- **Decision**: `@ai-sdk/react@4.0.188`（`useChat`。`ai` 本体は React のフックを持たない）を dependencies に、
  `tailwindcss@4.3.5` と `@tailwindcss/turbopack@4.3.5`（同梱の Next.js 文書が Turbopack に示す手順）を
  devDependencies に入れる。`next.config.ts` に `turbopack.rules` を足し、`src/app/globals.css` を作る。
- **Alternatives**: `@tailwindcss/postcss` + `postcss.config.mjs`（同梱文書では webpack / Rspack 用。依存が 1 つ
  多い）。Tailwind を入れず素の CSS（Clarifications 2026-11-28 で Tailwind の導入を決めたので採らない）。
  `useChat` を自作（`@ai-sdk/react` が SDK の公式の形で、段 5 の承認 UI でも使う）。
- **Consequences**: `@ai-sdk/react` は `ai` の版に exact に縛られるので、`ai` を上げるときは `@ai-sdk/react` も
  同じ週次更新で上げる（解説と AGENTS.md に書く）。推移的に `@ai-sdk/mcp` が入る。

### ADR-2: ストリーミング関数とルートの処理は `src/lib/ai/chat.ts`、要求の検証は `src/lib/ai/chat-request.ts`

- **Context**: 1.1 はモデルを引数で受け取ることを、7.1 はルートが allowlist のモデルを渡すことを、2.x はモデルを
  呼ばずに 400 を返すことを求める。ルートハンドラの中で Ollama のモデルを作ると、2.1（受け付けて UI message
  stream を返す）をユニットテストで確かめるときに Ollama へつながってしまう。
- **Decision**: `src/lib/ai/chat.ts` に、ストリーミング関数 `streamChat(model, { messages, abortSignal })` と、
  要求を処理する `handleChatRequest(request, model)` を置く。`handleChatRequest` は本文を読み、
  `chat-request.ts` の `parseChatRequest` で検証し、失敗なら 400、成功なら `streamChat` に `request.signal` を
  渡して応答を返す。`src/app/api/chat/route.ts` は `handleChatRequest(request, createOllamaModel())` を呼ぶだけの
  層にする。要求のスキーマ（Zod）は `chat-request.ts` に分け、どちらも `server-only` を持つ（憲章 原則 7）。
- **Alternatives**: 検証をルートハンドラに置く（ユニットテストがルートを import すると Ollama のモデルの生成まで
  動く）。`streamChat` と検証を 1 ファイルにまとめる（スキーマが長く、学習者が `streamText` の部分を読みにくい）。
- **Consequences**: ユニットテストは `handleChatRequest` に `Request` とモックモデルを渡し、2.1〜2.8、4.4 を
  確かめる。ルート自体は 1 行なので、静的な検査（ルートが `handleChatRequest` と `createOllamaModel` だけを使い、
  モデル ID と環境変数を書かない）で確かめる（7.1、7.3）。

### ADR-3: 要求のスキーマは `useChat` が送る形だけを受け付け、`start-step` はストリームから取り除く

- **Context**: I-4 のとおり、何もしなければアシスタントのメッセージには内容のない `step-start` の部品が入り、
  テキスト部品は `state` を持つ。2.6 は「テキスト以外の種類の部品」を 400 にすることを求めるので、このままでは
  正常な複数ターン（3.4）と再生成（5.2）が拒否される。
- **改訂（2026-11-28、`/sdd-remediate`）**: 初版は「アシスタントの `step-start` だけを受け付ける」とし、spec の
  Clarification で 2.6 の範囲を読み替えていた。plan レビュー MEDIUM-4 が、承認済みの要件を変えずに済む代替案
  （`start-step` の部品を取り除く）を示し、I-11 で成り立つことを確かめた。利用者がこの案を選んだので、下の
  Decision に改めた。
- **Decision**: `streamChat` は `toUIMessageStream` の出力から `start-step` の部品だけを `TransformStream` で
  取り除く（I-11）。本文は `{ id, messages, trigger, messageId? }`（strict）。`trigger` は `"submit-message"` と
  `"regenerate-message"` だけ。メッセージは `{ id, role, parts, metadata? }`（strict。`metadata` は省略だけを
  許す）。部品は `text` だけで、利用者のメッセージでは `{ type, text }`、アシスタントのメッセージでは
  `{ type, text, state? }`（`state` は `"streaming" | "done"`）。どの object も strict で、未知のキーは 400
  （2.3）。`step-start` を含む要求は、どちらの役割でも 2.6 のとおり 400。`providerMetadata` と `citations` は
  受け付けない（`convertToModelMessages` は `providerMetadata` をプロバイダへの指定に写すので、ブラウザから
  受け取らない。I-13）。アシスタントのメッセージは `parts: []` と空のテキストを許す（Stop が最初の断片より先に
  来たときに残るのは空のテキストで、`parts: []` は本物のクライアントは作らないが、拒否する要件もない。2.7 は
  利用者のメッセージだけを対象にする）。
- **Alternatives**: アシスタントの `step-start` を受け付け、2.6 の範囲を Clarification で読み替える（初版。
  承認済みの要件を変える）。部品を緩く受けてサーバー側で `text` だけを抜き出す（strict の原則と 2.3 に反する）。
- **Consequences**: `streamChat` に変換が 1 段増え、解説の「読む」で理由を説明する。Ollama の応答でテキスト部品に
  `providerMetadata` か `citations` が付くと 2 ターン目が 400 になるので、7.4 の手動確認で 2 ターン目と再生成まで
  送って確かめる（Risks の R2）。本物のクライアントの形とスキーマの一致は ADR-12 の往復テストで守る。

### ADR-4: 400 の応答は固定の値 `{ error: <code> }` で、種類は 7 つ

- **Context**: 2.8 は、不正の種類を表す固定の値を持ち、本文を含まないことを求める。Zod のエラーをそのまま返すと
  `received` の値などに本文が入りうる。
- **改訂（2026-11-28、`/sdd-remediate`）**: plan レビュー MEDIUM-1 のとおり、1 回の Zod の検証の issue を写すだけ
  では優先順が決まらない。段階ごとに判定する手順にし、判定の表を plan の「Interfaces / Contracts」に置いた。
- **Decision**: `parseChatRequest` は次の段階を順に行い、最初に失敗した段階の値を返す。各段階は本文全体
  （すべてのメッセージとすべての部品）について行ってから次の段階に進む。(1) `JSON.parse` → `invalid-json`。
  (2) 本文が object でなければ `invalid-shape`、キーが `id`・`messages`・`trigger`・`messageId` 以外を含めば
  `unknown-key`。(3) 各メッセージが object でなければ `invalid-shape`、キーが `id`・`role`・`parts`・`metadata`
  以外を含めば `unknown-key`、`role` が `user`・`assistant` 以外なら `invalid-role`。(4) 各部品が object でないか
  `type` が文字列でなければ `invalid-shape`、`type` が `text` 以外なら `unsupported-part`、テキスト部品のキーが
  役割の許すもの以外を含めば `unknown-key`。(5) 値の型（文字列、`trigger` と `state` の値、配列、`metadata` が
  省略であること）→ `invalid-shape`。(6) 履歴が空か最後が利用者でない → `invalid-history`。(7) 利用者の
  メッセージの部品が空か、テキストが空白だけ → `empty-text`。値の集合は次のとおり: `invalid-json`（2.2）、`unknown-key`
  （2.3）、`invalid-role`（2.4）、`invalid-history`（2.5: 空、または最後が利用者でない）、`unsupported-part`
  （2.6）、`empty-text`（2.7）。それ以外の形の誤り（型の違い、必須の項目の欠落）は `unknown-key` ではなく
  `invalid-shape` とする。応答は 400、`content-type: application/json`、本文は `{ "error": "<code>" }` だけ。
  各段階は Zod のスキーマ（段階ごとに 1 つ）で書ける。
- **Alternatives**: 種類を区別せず 1 つの値にする（2.8 は種類を表すことを求める）。Zod の `issues` を返す
  （本文が漏れうる）。
- **Consequences**: 種類は 7 つ（`invalid-shape` を含む）。テストは各種類について、状態コード、本文の値、
  本文に要求のテキストが含まれないこと、モックの `doStream` が呼ばれないことを確かめる。

### ADR-5: 固定の system 文、ログ、エラーの印はストリーミング関数が持つ

- **Context**: 1.3、6.4、6.5。I-5 のとおり、`streamText` は `onError` を渡さないとエラーの文字列をそのまま
  `console.error` に出す。
- **Decision**: `chat.ts` は固定の system 文 `CHAT_SYSTEM` を export し、`streamText` の `instructions` に渡す
  （段 2 と同じく `system` ではなく `instructions`。steering tech.md）。`streamText` の `onError` は
  `console.error` に `chat stream failed: <種類>` だけを出す（種類は型から決めた固定の語。`error.name` は読まない）。`toUIMessageStream` の `onError` は
  `CHAT_STREAM_ERROR_TEXT`（`"The response could not be generated."`）を返す。`handleChatRequest` は何もログに
  出さない。
- **Alternatives**: ログを一切出さない（開発者が失敗に気づけない。6.5 は種類を出すことを妨げない）。
  SDK の既定の `"An error occurred."` に任せる（ラボの文として固定したい。テストが値を名指しできる）。
- **Consequences**: 段 2 の `CallFailedError` は `generateText` 用のまま使わない。テストは `console` の各関数を
  記録し、メッセージの本文と system 文が出ないこと、UI message stream に SDK のエラーのメッセージと接続先が
  入らないことを確かめる。

### ADR-6: チャット画面は `src/app/chat.tsx` の 1 つのクライアントコンポーネント

- **Context**: 3.8 は `page.tsx` を RSC のままにし、`"use client"` を末端だけに置くことを求める。画面の文言は
  英語（spec「前提」、D6）。
- **Decision**: `src/app/page.tsx`（RSC）は見出しと `<Chat />` を描く。`src/app/chat.tsx` は `"use client"` で
  `useChat()`（既定の `DefaultChatTransport` が `/api/chat` を使う）を呼び、メッセージの一覧、入力欄、Send、
  Stop、Regenerate、応答中の表示（`role="status"`）、定型のエラー文（`role="alert"`、`"The response could not be
  generated."`）を描く。エラーの表示は `status === "error"` だけで決め、`error.message` を描かない。
  `src/app/layout.tsx` は `globals.css` を import し、`<html lang="en">` にする（画面の文言が英語のため。C6）。
- **Alternatives**: 部品を複数のファイルに分ける（段 3 の画面は小さく、1 ファイルのほうが `useChat` の流れを
  追いやすい）。`lang="ja"` のまま要素ごとに `lang="en"` を付ける（全体が英語なので冗長）。
- **Consequences**: `chat.tsx` は `server-only` のモジュールを import しない（`structure.md` の規則）。定型の
  エラー文はサーバー側の `CHAT_STREAM_ERROR_TEXT` と同じ文面だが、クライアントからサーバー専用モジュールを
  import できないので、`chat.tsx` が自分の定数として持つ。

### ADR-7: E2E は `page.route`（一括の応答）と、ページの `fetch` の差し替え（少しずつ流す応答）を併用する

- **Context**: I-8。8.4 は完了前の表示と Stop 後に増えないことを、NFR は固定時間の待ちなしの同期を求める。
  spec の用語集は SSE モックを「`page.route` を使う仕組み」と定義している。
- **Decision**: `tests/e2e/helpers/chat-mock.ts` に 2 つの仕組みを置く。(a) `routeChat(page, handler)`:
  `page.route("**/api/chat", …)` で要求の本文を記録し、状態コードと本文を一度に返す（複数ターン、空の入力、
  再生成、失敗の表示など 8.5 の E2E）。(b) `installStreamingChat(page)`: `page.addInitScript` でページの
  `fetch` を包み、`/api/chat` への POST にだけ、テストが `push(chunk)` で断片を押し込む `ReadableStream` の
  応答を返す。包んだ `fetch` は配信を決めるときに要求の signal を見ない。`push` は、`ReadableStream` の
  `cancel` のコールバック（消費する側、つまり `useChat` が `reader.cancel()` で起こす）が来るまで無条件に
  `enqueue` し、来たあとは `false` を返す。signal の発火は記録するだけにする（plan レビュー MEDIUM-2: 包む側が
  signal を見て捨てると、「増えない」を保証するのがアプリでなくモックになる）。
  `@smoke` の 1 本（8.4）は (b) を使う。どちらも本物のルートとモデルを呼ばない。用語集の「SSE モック」を
  「`page.route` または、ページの `fetch` を包んで `/api/chat` の応答を差し替える仕組み」と読み替え、spec の
  Clarifications に記録する。
- **Alternatives**: E3（別ポートのストリーミングサーバーへ転送）は転送の途中で本文がまとめられるかが不確かで、
  プロセスとポートの管理が増える。`page.route` で一括の応答だけを使うと 8.4 を確かめられない。
- **Consequences**: (b) はアプリが `globalThis.fetch` を要求のたびに読むこと（I-4）に依存する。依存が崩れると
  `@smoke` が「要求が包んだ `fetch` を通らなかった」で落ちるように、テストは包んだ `fetch` が要求を受けたことを
  最初に確かめる。

### ADR-8: `@smoke` 以外の E2E は `mise run e2e:all` で、CI の `verify` ジョブの手順として実行する

- **Context**: 8.5、8.6、C5。`verify` は 6 つの検査だけを持つ（`verify-offline-contract.test.ts`）。
- **Decision**: `mise.toml` に `e2e:all`（`pnpm exec playwright test`、タグで絞らない）を足し、`ci.yml` の
  `verify` ジョブで `mise run verify` と `mise run security` のあとに `mise run e2e:all` を実行する。`verify`、
  pre-push、Node 27 のジョブには入れない。新しい CI ジョブではなく既存の必須ジョブの手順の追加で、原則 10 に
  従い plan に宣言する。
- **Alternatives**: `verify` に入れる（6 つの検査の契約と pre-push の予算 D5 を崩す）。別の CI ジョブを作る
  （ruleset の必須チェックの名前が増え、`protect-main` の設定変更が要る）。
- **Consequences**: CI の `verify` ジョブは `@smoke` を 2 回（`verify` と `e2e:all`）実行する。合計の時間は
  `@smoke` 2 本分だけ増える。`hooks-config.test.ts` に手順の検査を足す。

### ADR-9: Ollama の接続先と生成は `src/lib/ai/ollama.ts` に集約し、段 6 の `model.ts` はこれを使う

- **Context**: 7.2、C8、C10。`scripts/hello.ts` が接続先と生成を直書きしている。
- **Decision**: `src/lib/ai/ollama.ts` に `OLLAMA_BASE_URL`、`OLLAMA_MODEL_ID`（allowlist の `ollama[0]`）、
  `createOllamaModel(): ModelObject` を置く。消せる構文だけを使い、相対 import は `.ts` 拡張子つきで、`server-only`
  を持つ（hello は `--conditions=react-server` で動くので読める）。hello とルートの両方がこれを使い、
  リポジトリ走査のテストで `createOpenAICompatible(` と Ollama の接続先の文字列がこのファイルの外にないことを
  確かめる。段 6 の `model.ts` は `AI_PROVIDER` が `ollama` のときにこのファイルを呼ぶ。
- **Alternatives**: 段 3 で `model.ts` を作る（段 6 の範囲の環境変数の切り替えを先取りしやすく、名前と中身が
  ずれる）。
- **Consequences**: `hello-task.test.ts` の許す値の定義を `OLLAMA_MODEL_ID` の import に合わせて更新する。段 2 の
  `explain()` を `src/` に移す件（act.md Next Actions 5）は段 3 では行わない。7.2 が求めるのは生成の集約だけで、
  `explain()` は hello の出力の責務のため（spec の Out of Scope が plan の判断に委ねた）。

### ADR-10: 開発サーバーは `mise run dev`

- **Context**: 7.6。`package.json` の `dev` スクリプトはあるが、コマンドは mise を先にする規則。
- **Decision**: `mise.toml` に `dev`（`pnpm exec next dev`）を足す。`verify`・`security`・フック・CI から届かない
  ことを、`hello` と同じ形の検査で確かめる（7.7）。
- **Consequences**: 学習者は `http://localhost:3000` を開く。E2E は従来どおり専用のポート 3100 で自前の
  サーバーを起動する（`playwright.config.ts`）。

### ADR-11: E2E のガードは、同じオリジンの `/api/chat` も違反にする

- **Context**: I-12。7.7 と 8.8 は、E2E が Ollama に接続せず、環境によって合否が変わらないことを求める。
- **Decision**: `tests/e2e/fixtures.ts` のガードは、context のルートに届いた同じオリジンの `/api/chat`（パスの
  前方一致）を、他のオリジンと同じく abort して記録し、teardown でテストを落とす。`page.route` は context の
  ルートより先に応答するので、モック済みの要求はガードに届かない。`fetch` を包む仕組みはそもそもネットワークに
  出ない。gate の自己検査に、モックなしで `/api/chat` を呼ぶ fixture が teardown で落ちることを足す。各 E2E は、
  自分のモックが要求を受けたこと（`routeChat` の記録件数、`waitForRequest`）を assert する。
- **Alternatives**: `webServer` の環境でルートを無効にする（アプリにテスト用の分岐が入る）。
- **Consequences**: 本物のルートは E2E から一切呼ばれない。ルートの振る舞いはユニットテスト（ADR-2、ADR-12）で
  確かめる。

### ADR-12: 本物の `AbstractChat` と `DefaultChatTransport` をプロセスの中で往復させるユニットテスト

- **Context**: plan レビュー HIGH-3。受け付けのテストの本文を観察から手で書くと、期待値が実装の出力の写しに
  なり、SDK の版上げでメッセージの項目が増えて 2 ターン目と再生成が 400 になっても、ゲートが緑のまま。
- **Decision**: `tests/unit/chat-roundtrip.test.ts` で、`ai` の `AbstractChat`（最小の `ChatState` の実装を
  テストに置く）に `DefaultChatTransport({ api: "http://localhost/api/chat", fetch: (url, init) =>
  handleChatRequest(new Request(url, init), mockModel) })` を渡し（`new Request` は相対の URL を受けない）、プロセスの中だけで、送信 → 完了 → 2 回目の送信 → 最初の断片の前の Stop → 2 回目の
  送信 → 途中の Stop → 再生成 → ストリームの error → 再生成 をたどる。どの要求も 200 で、モックが受け取った
  生成要求の履歴が画面の履歴と一致することを確かめる。`@ai-sdk/react` の `useChat` はこの `AbstractChat` の上に
  あるので、送る本文の形は同じになる。
- **Consequences**: スキーマと本物のクライアントの形の一致を、ネットワークなしで、版上げのたびに検査できる。

## Risks & open questions

- ⚠️ **R1 `request.signal` が `next dev` で発火しない可能性（C3）** — 対策: 4.4・4.5 はユニットテストで保証し、
  7.4 の手動確認で Stop のあとに Ollama の生成が止まるか（Ollama のログか `ollama ps`）を確かめて R 節に記録する。
  止まらない場合は解説に書き、要件の変更が要るかを `/sdd-ship` の前に判断する。
- ⚠️ **R2 Ollama の応答のテキスト部品に `providerMetadata` か `citations` が付く可能性（ADR-3、I-13）** — 対策:
  7.4 の手動確認で 2 ターン目と再生成まで送る。付く場合は、受け付けて変換の前に捨てるかを決め、Clarifications に
  記録する。
- ⚠️ **R3 Tailwind の CSS が `next dev` で生成されない可能性（I-2 の未確認）** — 対策: 最初の E2E の実行で
  スタイルの当たった要素を確かめる（タスクにする）。
- ⚠️ **R4 `@smoke` の 10 秒の目安** — 対策: 初回の実行で計測し、R 節に記録する（NFR）。
- ⚠️ **R5 6.4 の接続の失敗の経路と再試行の待ち** — `streamChat` は再試行を SDK の既定（2 回）のまま使うので、
  再試行できるエラーのテストは数秒かかる。対策: 6.4・6.5 の内容の検査は再試行できないエラー
  （`isRetryable: false`）で行う（NFR の 1 件 1 秒以内）。再試行のあとの失敗がログに `AI_RetryError` の名前だけを
  出すことは、`vi.useFakeTimers` で待ちを進めて 1 件確かめる。
- ✅ **用語集と 2.6（ADR-3、ADR-7）** — `/sdd-remediate`（2026-11-28）で利用者が選んだ: 2.6 は `start-step` を
  取り除いて文字どおり守り、SSE モックは憲章 1.1.1 の PATCH 改正で手段を広げた。spec の Clarifications に記録した。

## 実装時の記録

タスク 1.1 が書く節（R-1、R-7）。R-2〜R-6 は tasks.md の「記録の置き場」のとおり、後のタスクが足す。上の
「Risks & open questions」の R1〜R5 とは別の番号である。

### R-1 版と security（タスク 1.1、10.1〜10.3）

確認日: 2026-11-28（UTC。`date -u` は 10:01 ごろ）。Node 26.13.1、pnpm 12.22.0。

| 依存 | 区分 | 採用版 | 公開日時（`pnpm view <pkg> time --json`） | 公開からの経過（確認時） |
|------|------|--------|------------------------------------------|--------------------------|
| `@ai-sdk/react` | dependencies | 4.0.188 | 2026-11-26T04:34:19.833Z | 約 54 時間 |
| `tailwindcss` | devDependencies | 4.3.5 | 2026-11-06T15:16:02.164Z | 約 22 日 |
| `@tailwindcss/turbopack` | devDependencies | 4.3.5 | 2026-11-06T15:16:40.212Z | 約 22 日 |

- **版の選び方**: `pnpm view @ai-sdk/react@4.0.188 dependencies.ai` は `7.0.183` で、`package.json` の `ai` と同じ。
  より新しい 4.0.189 は `ai` 7.0.184 に依存し（公開 2026-11-27T23:26:46.493Z、24 時間未満）、採用すると `ai` が
  2 版並ぶので選ばない。`dist-tags.latest` は `tailwindcss` が 4.3.5。`ai` の版は上げていない。
- **導入**: `pnpm add -E @ai-sdk/react@4.0.188`、`pnpm add -E -D tailwindcss@4.3.5 @tailwindcss/turbopack@4.3.5`。
  どちらも `✓ Lockfile passes supply-chain policies` で成功し、`minimumReleaseAge: 1440` を満たした。
  `pnpm-workspace.yaml` は変えていない。「Ignored build scripts」と「Agent skills awaiting approval」は出なかった
  （`pnpm install --frozen-lockfile` の出力を `ignored|skills|awaiting|warn` で検索して該当なし）。
- **lockfile の差分**: 追加は `@ai-sdk/react` 4.0.188（`@ai-sdk/mcp`、`swr`、`throttleit` などを含む）と
  `tailwindcss`・`@tailwindcss/turbopack` 4.3.5（`@tailwindcss/node`、`@tailwindcss/oxide` とその platform 別の
  optional パッケージ、`jiti` などを含む）。`vite` 8.3.8 と `vitest` 5.1.2 の版は変わらず、キーに peer の `jiti`
  が付いただけ（`vite@8.3.8(@types/node@26.6.11)(jiti@2.7.0)`）。`postcss` と `@tailwindcss/postcss` は
  `package.json` に入っていない（ADR-1）。
- **`pnpm install --frozen-lockfile`**: 終了コード 0。`Lockfile is up to date, resolution step is skipped`。
- **`mise run security`**（2026-11-28、終了コード 0）:
  - `security:osv`（`osv-scanner scan source --lockfile=pnpm-lock.yaml`）: `found 231 packages` / `No issues found`。
  - `security:audit`（`pnpm audit --audit-level=high`）: `No known vulnerabilities found`。
  - advisory は出なかったので、`main` にもあるものと段 3 の依存で新しく出たものを分ける作業は要らず、除外の設定も
    加えていない。
- **テスト**: `tests/unit/repo-policy.test.ts` の「versions and supply chain」に 2 件を足した。依存の名前の集合が
  「段 2 までの既存の依存 + 3 つ」と一致すること（10.2）と、shadcn/ui とその部品の名前（`shadcn`、`@radix-ui/`、
  `class-variance-authority`、`tailwind-merge`、`clsx`、`lucide-react`）がないこと（10.4）。exact pin（10.3）は
  既存の検査が 3 つにも効く。

### R-7 採用版での API の確認（タスク 1.1、10.5）

確認日: 2026-11-28。採用版は `ai` 7.0.183、`@ai-sdk/react` 4.0.188（`pnpm why ai` は `Found 1 version of ai`）、
`next` 16.5.0-canary.66。同梱文書は `node_modules/ai/docs/` と `node_modules/next/dist/docs/`、実装は
`node_modules/ai/dist/index.js` と `node_modules/@ai-sdk/react/dist/`。実行の確認は、リポジトリの外
（スクラッチのディレクトリ）に置いたスクリプトを、インストール済みの `ai` に向けて Node で実行した（モックモデルだけ。
ネットワークなし、コミットしない）。**research.md の I-3〜I-7、I-11、I-13 の主張はすべて採用版で成り立った。
変わった主張はなく、plan.md の直しは要らない。**

| 主張（research.md） | 同梱文書 | 型定義・実装・実行の結果 |
|---------------------|----------|--------------------------|
| I-3: UI message stream の応答は `createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) })`。`await convertToModelMessages(messages)` | `04-ai-sdk-ui/02-chatbot.mdx` の `app/api/chat/route.ts`（`streamText({ instructions, messages: await convertToModelMessages(messages) })`） | `convertToModelMessages` は `Promise<ModelMessage[]>`（`index-D1zb0Eh5.d.ts:6848`）。実行で応答は 200、`content-type: text/event-stream` |
| I-3: SSE の並び | 同梱文書に並びの記述はない | 実行（モック、断片 `Hel`・`lo`）: `start` → `start-step` → `text-start` → `text-delta` ×2 → `text-end` → `finish-step` → `finish`（`finishReason: "stop"`）→ `[DONE]`。各行は `data: <JSON>` |
| I-3: 生成要求（`instructions`・履歴の順序・`tools`・`abortSignal`） | `07-reference/01-ai-sdk-core/02-stream-text.mdx`（`instructions`） | 実行: モックが受け取った `prompt` は `system` → `user` → `assistant` → `user`、`tools` は `undefined`、`abortSignal` を渡さなければ `undefined` |
| I-3: モックで断片を流す | `03-ai-sdk-core/55-testing.mdx`（`MockLanguageModelV4` と `simulateReadableStream`、`text-delta` の例） | `ai/test` の export に `MockLanguageModelV4`、`ai` の export に `simulateReadableStream`（`ai/package.json` の `exports["./test"]`） |
| I-4: `useChat` の既定は `DefaultChatTransport` で、`/api/chat` を使う | `07-reference/02-ai-sdk-ui/01-use-chat.mdx`（`api` の既定は `/api/chat`） | `@ai-sdk/react/dist/index.js:308`（`transport ?? new DefaultChatTransport()`）、`ai/dist/index.js:17903`（`api = "/api/chat"`）。`useChat` は `status`・`sendMessage`・`stop`・`regenerate` を返す（`@ai-sdk/react/dist/index.d.ts:112` の `Pick<AbstractChat, 'sendMessage' \| 'regenerate' \| 'stop' \| 'status' \| …>`） |
| I-4: 本文は `{ id, messages, trigger, messageId? }` | `01-use-chat.mdx`（`trigger` は `'submit-message' \| 'regenerate-message'`、`messageId`） | `ai/dist/index.js:17936`（`prepareSendMessagesRequest` なしなら `{ ...body, id, messages, trigger, messageId }` を `JSON.stringify`）。実行（本物の `AbstractChat` + `DefaultChatTransport`、プロセスの中）: 本文のキーは `id,messages,trigger`（`messageId` は `undefined` で JSON に現れない）、`trigger` は `submit-message`。利用者のメッセージは `{ parts: [{ type: "text", text }], id, role: "user" }` |
| I-4: アシスタントのメッセージに `step-start` が入り、2 ターン目で戻る | 記述なし | 実行: アシスタントの部品は `[{ type: "step-start" }, { type: "text", text: "Hello", state: "done" }]`。2 回目の送信の本文に戻るアシスタントの部品の型は `["step-start", "text"]`。`ai/dist/index.js:3653`（`case "start-step"` が `step-start` を足す） |
| I-5: `toUIMessageStream` の `onError` の既定は `"An error occurred."` | `02-stream-text.mdx` の `toUIMessageStream` の `onError`（「Defaults to () => "An error occurred."」） | `ai/dist/index.js:3831`、`:4187`。実行: `onError` に固定の文を渡すと、`error` の部品の `errorText` はその文で、本文に SDK のエラーのメッセージ（`boom SECRET-PROMPT`）は入らなかった |
| I-5: `streamText` に `onError` を渡さないと SDK が `console.error` に出す | `02-stream-text.mdx` の `onError`（「Callback that is called when an error occurs during streaming」） | 実行: `onError` なしでは `console.error` が 1 回呼ばれ、文字列に `AI_APICallError: boom SECRET-PROMPT`（エラーのメッセージと prompt）を含んだ。`streamText` に `onError` を渡すと、渡した関数だけが `error.name`（`AI_APICallError`）つきで呼ばれた |
| I-6: 中断は `abortSignal` で伝わる | `06-advanced/02-stopping-streams.mdx`（`abortSignal: req.signal`。「サーバーのランタイムが切断を `AbortSignal` に伝える場合に限りサーバー側も止まる」） | 実行: `streamText` の `abortSignal` を発火させると、モックの `doStream` が受け取った `abortSignal` は `aborted: false` → `true`、`onAbort` が呼ばれ、以後の `enqueue` は `TypeError`、遅れて押し込んだ断片はクライアントに届かなかった。`next dev` での切断の伝わり方は未確認のまま（Risks R1。タスク 7 で確かめる） |
| I-7: `status` の値 | `04-ai-sdk-ui/02-chatbot.mdx` の「Status」節（`submitted` / `streaming` / `ready` / `error`） | `index-D1zb0Eh5.d.ts:7028` の `ChatStatus`。実行の遷移: `submitted → streaming → ready` |
| I-7: `stop()` のあと `ready` に戻り、`error` は設定されない | `02-stopping-streams.mdx`（`stop()` は進行中の要求を中断する） | `ai/dist/index.js:18269`（`stop`）と `:18278`（`activeResponse?.abortController.abort()`）、`:18566` 以降（中断の分岐で `setStatus({ status: "ready" })`）。実行: 応答の途中で `stop()` → `status` は `ready`、`error` は `undefined`、遷移は `submitted → streaming → ready` |
| I-7: `regenerate()`（引数なし）は最後のアシスタントを除き、`trigger: "regenerate-message"` で送る | `01-use-chat.mdx`（`trigger` の型）。`02-chatbot.mdx:712` の `regenerate-assistant-message` は `prepareSendMessagesRequest` の独自の振り分けの例の綴りで、SDK が送る値ではない | `ai/dist/index.js:18156`（`trigger: "regenerate-message"`）、`:18154`（`slice(0, role === "assistant" ? messageIndex : messageIndex + 1)`）。実行: 4 件の履歴から `regenerate()` すると本文は `trigger: "regenerate-message"`、`messageId` なし、`messages` は 3 件 |
| I-7: 成功以外の応答・失敗は `status: "error"` と `error` | `02-chatbot.mdx` の「Status」節（`error`） | `ai/dist/index.js:17955`（`sendMessages` で `!response.ok` なら `createUIApiCallError` を投げる）、`:18600`（`setStatus({ status: "error", error })`）。実行は 6.1 のタスクの範囲 |
| I-11: `start-step` を取り除くと `step-start` が入らない | 記述なし | 実行（`toUIMessageStream` の出力を `type !== "start-step"` で `TransformStream` に通し、`readUIMessageStream` で組み立て）: 部品は `[{ type: "text", text: "Hi", state: "done" }]`。`finish-step` はクライアントで何もしない（`ai/dist/index.js:3656` の `case "finish-step": break;`） |
| I-13: `TextUIPart` の項目 | 記述なし | `index-D1zb0Eh5.d.ts:2164`: `type`・`citations?`・`text`・`state?: 'streaming' \| 'done'`・`providerMetadata?`。`ai/dist/index.js:3351`（`text-end` の `citations` を部品に付ける）、`:3352`（`providerMetadata`） |
| I-2: Turbopack では `tailwindcss` と `@tailwindcss/turbopack` を devDependencies に入れ、`turbopack.rules` に `'*.css': { loaders: ['@tailwindcss/turbopack'] }` を足す | `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` の「Tailwind CSS」節 | `@tailwindcss/turbopack@4.3.5` の依存は `tailwindcss`、`@alloc/quick-lru`、`@tailwindcss/node`、`@tailwindcss/oxide` で `postcss` を含まない（`pnpm view`）。`package.json` に `postcss` はなく、install も警告なし |

- **文書の綴りの違い（変更なし）**: `04-ai-sdk-ui/02-chatbot.mdx` の「トリガーによる振り分け」の例だけが
  `regenerate-assistant-message` と綴る。SDK が実際に送る値は `regenerate-message`（実装と型定義と
  `01-use-chat.mdx`）で、I-4・I-7 の主張どおり。plan と spec は `regenerate-message` を使っているので直しは要らない。
- **`ai` の版**: `pnpm why ai` は `ai@7.0.183` を 1 版だけ示し、`@ai-sdk/react@4.0.188` が依存として `ai` を参照する。
  `@ai-sdk/react` の `dependencies.ai` は `7.0.183`。
- **まだ確かめていないこと（後のタスクの範囲）**: `next dev` のルートハンドラで `request.signal` が切断で発火するか
  （R1、タスク 7）、Ollama の実際の応答のテキスト部品に `providerMetadata` か `citations` が付くか（R2、タスク 7）、
  Tailwind の CSS が `next dev` で生成されるか（R3、タスク 1.2 の R-6）。

### R-6 Tailwind の CSS の生成（タスク 1.2、10.1、Risks の R3）

確認日: 2026-11-28（UTC 10:40 ごろ）。Node 26.13.1、pnpm 12.22.0、`next` 16.5.0-canary.66（Turbopack）、
`tailwindcss`・`@tailwindcss/turbopack` 4.3.5。手順は同梱の `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md`
の「Tailwind CSS」節のとおり: `next.config.ts` の `turbopack.rules` に `'*.css': { loaders: ['@tailwindcss/turbopack'] }`、
`src/app/globals.css` は `@import "tailwindcss";` の 1 行、`src/app/layout.tsx` が `./globals.css` を import して
`<html lang="en">` にし、確認用に `<body>` へユーティリティクラス `min-h-screen` を 1 つ付けた。

- **確かめた方法**: リポジトリの外（スクラッチ）に置いたスクリプト（コミットしない）が、`next dev` を空いているポート
  （61801〜61803。3000 と E2E の 3100 は使わない）で起動し、`/` を取得して `<link rel="stylesheet">` の `href` を
  すべて取り、開発サーバーからその CSS を取得して、ユーティリティクラスの規則を `grep` する。終わりにサーバーを止め、
  ポートが解放されたことを確かめた。
- **(1) `next dev` がローダーつきでエラーなく起動する**: 起動の出力は `Ready in 211ms`、`Running next.config.ts took 76ms`、
  `Cache Components enabled`、`GET / 200`。エラーも警告もない（`⨯ agentUpgrade` は `experimental.agentUpgrade: false`
  を示す既存の表示）。既存の `@smoke`（`mise run e2e`）は、このタスクの担当ではないため、`/sdd-fleet` の統合 gate
  （`tasks.md`「波と並列化」の E2E の担当の規則）で確かめる。
- **(2) 開発サーバーが返す CSS にユーティリティクラスの規則がある**: `/` の HTML の `<body class="min-h-screen">` と、
  `<link>` が指す `/_next/static/chunks/src_app_globals_<hash>.css`。その CSS に `.min-h-screen { min-height: 100vh; }`
  の規則があった。`next dev` の起動は拒否されなかったので、`next build` での代替は使っていない。
- **RED（ローダーと CSS の import の前）**: `layout.tsx` にクラスだけを付け、`globals.css` の import も
  `turbopack.rules` もない状態で同じ確認を実行した。`<link rel="stylesheet">` が 1 つもなく、規則は見つからなかった
  （終了コード 1）。
- **PROVE**: `next.config.ts` から `turbopack` の項目だけを外し（`layout.tsx` と `globals.css` はそのまま）、同じ確認を
  実行した。stylesheet は 1 つ返るが 117 バイトで、本文は先頭のコメント（`/* [project]/src/app/globals.css
  [app-client] (css) */`）と sourceMappingURL だけ。`@import "tailwindcss"` は展開されず、`.min-h-screen` の規則は
  CSS から消えた（終了コード 1）。`turbopack.rules` を戻すと CSS は再び 1 万バイト台になり、`.min-h-screen` の規則が出た（最終の状態で 10050
  バイト）。戻したあとの `next.config.ts` は、外す前に取っておいた写しと `cmp` で一致した。
- **見つけたこと（自動の取り込み）**: Tailwind v4 は、設定なしでリポジトリのテキストファイルを走査してクラス名を探す。
  `layout.tsx` から外したクラス名を、この R-6 の本文にいったん書いたところ、`layout.tsx` が使っていなくても
  その規則が CSS に残り（10419 バイト）、本文から消すと消えた（10050 バイト）。後のタスクで文書にクラス名を
  書くと、その規則が CSS に入る（害はないが、CSS の確認で「このクラスの規則がある」ことを根拠にするときは、
  文書にそのクラス名がないことを確かめる）。
- **R3 の結論**: Tailwind の CSS は `next dev`（Turbopack）で生成される。R-7 の末尾の「Tailwind の CSS が `next dev` で
  生成されるか」はここで確かめ済み。

### R-5 開発サーバーと Ollama での手動確認（タスク 7）

確認日: 2026-11-28（JST 22:10〜22:25）。`mise run dev`（`http://localhost:3000`）、Ollama は allowlist の `ollama`
のエントリ（`ollama list` に表示。ID の文字列はここに書かない）、ブラウザは Chrome（DevTools の自動操作）。
7.5 の「Ollama を止める・起動する」操作は利用者が行い、画面の文言を利用者が報告した。

| 項目 | 結果 | 手順と証拠 |
|------|------|------------|
| 7.4 少しずつ表示 | 合格 | 「300 語の物語」を送信し、250 ms ごとに会話欄の文字数を 12 秒測った。39 通りの長さ、38 回の増加。応答中は Stop が有効で、終わると無効になった |
| R2 2 ターン目 | 合格 | 同じ会話で 2 回目を送信。`POST /api/chat` は 200 |
| R2 Regenerate | 合格 | Regenerate を押すと `POST /api/chat` が 200。会話は You 2・Assistant 2 のままで、最後のアシスタントが置き換わった。エラー表示なし |
| R1 Stop | 合格（クライアントと Ollama のログ） | 送信の 2.5 秒後に Stop。直後から 4 秒間、会話欄の文字数は 2170 のまま増えない。Ollama のログの該当リクエストは `200 \| 2.47s`。同じ種類の完走した応答は 8.8〜9.5 秒かかっているので、Stop で Ollama 側の生成も打ち切られた。`request.signal` は `next dev` で発火する |
| R3 Tailwind | 合格 | `rounded bg-neutral-900 px-4 py-2` の送信ボタンの計算値は padding `8px 16px`、角丸 4px。stylesheet は 200 で 44 規則 |
| 7.5 Ollama を止めて送信 | 合格 | 利用者の報告: 送信でも Regenerate でも `The response could not be generated.` が出た。この文は `src/lib/ai/chat.ts` の `CHAT_STREAM_ERROR_TEXT` と `src/app/chat.tsx` の `ERROR_TEXT` に一致する。Ollama を起動し直すと応答が戻った |
| `hello`（Ollama 起動中） | 段 2 と同じ | `model:` 行、`reply: Hello.`、`inputTokens: 38`、`outputTokens: 3`。タスク 3 の前後で同じ |
| `hello`（Ollama 停止中） | 段 2 と同じ失敗 | `lsof -nP -iTCP:11434 -sTCP:LISTEN` と `pgrep -fl -i ollama` が空であることを確かめてから実行。終了コード 1、出力は `Could not connect to Ollama.` と起動・取得の手順、`[hello] ERROR task failed`。最初の試行では `ollama serve` が残っていて終了コード 0 になったので、その結果は採用していない（アプリを終了しても `serve` が残ることがある） |

- **ついでに見つけたこと**: `/favicon.ico` が 404。段 3 の範囲外で、機能に影響しない。
- **結論**: R1、R2、R3 はすべて成り立った。要件の変更は要らず、Clarifications への追記もない。

### R-2 RED と GREEN の記録（タスク 10.1、8.9）

確認日: 2026-11-29（JST）。一次の出典は tasks.md の各 major タスクの Implementation Notes。そこに失敗のメッセージか GREEN のコマンドが
ないタスクは、`pdca/do.md` とコミットのメッセージで補い、行ごとに出典を書いた。波 6 のタスク 8、9.1、9.2 はこのタスクと同じ波で
並行して進んでいるので含めない（タスク 10.2 が足す）。タスク 7 は手動確認でテストを持たず、記録は R-5 にある。GREEN の「統合 gate」は
`/sdd-fleet` がマージ後に行った `mise run verify`（件数は do.md）。

| タスク | RED（先に失敗を確かめたテストと失敗のメッセージ） | GREEN（コマンドと結果） | コミット |
|--------|---------------------------------------------------|--------------------------|----------|
| 1.1 | `repo-policy.test.ts` の 10.2: `expected [ '@ai-sdk/openai-compatible', …(6) ] to deeply equal [ …(7) ]` | `pnpm exec vitest run tests/unit/repo-policy.test.ts`（50 件緑）。統合 gate は 426 件、`@smoke` 2 件（do.md） | `a50b39d` |
| 1.2 | テストなし。R-6 の RED: `layout.tsx` にクラスだけを付けた状態で、`<link rel="stylesheet">` が 1 つもなく、規則が見つからない（終了コード 1） | R-6: `next dev` の CSS に `.min-h-screen { min-height: 100vh; }`。統合 gate は波 2 の `mise run verify` 469 件、`@smoke` 2 件（do.md） | `3e53ed1` |
| 2 | (f-1) `status should be non-zero: expected +0 not to be +0`、(f-2) `expected [ '/', '/api/chat' ] to not include '/api/chat'` | `pnpm exec vitest run tests/unit/gate-self-check.test.ts`（9 件）。`mise run verify` は 391 件、`@smoke` 2 件（do.md） | `8737713`、`76f9468` |
| 3 | `src/lib/ai/ollama.ts must exist: expected false to be true`、7.2 の走査 `expected [ 'src/app/layout.tsx', …(28) ] to include 'src/lib/ai/ollama.ts'` | `pnpm exec vitest run tests/unit/chat-contract.test.ts tests/unit/hello-task.test.ts`（105 件緑） | `a6caf5c` |
| 4.1 | `chat-contract.test.ts` と `chat-stream.test.ts` が `chat.ts must exist` で失敗。レビュー修正の RED: `logs a fixed kind, never the name the provider put on a plain Error / a TypeError`（`failureKind` が `error.name` を返したため。do.md） | `mise run verify`（469 件、`@smoke` 2 件。do.md） | `7e26398`、`41cef59` |
| 4.2 | `chat-request.test.ts` の 63 件中 62 件が失敗（`handleChatRequest is not a function`、`parseChatRequest is not a function`）、`chat-roundtrip.test.ts` の 3 件すべてが失敗（do.md） | 統合 gate: `mise run verify` 546 件、`@smoke` 2 件、`mise run e2e:all` 11 件（do.md） | `821c0f3` |
| 5.1 | 追加した検査 10 件中 9 件が失敗（`mise task "dev" does not exist`、`the verify job needs a mise run e2e:all step`。do.md） | 統合 gate は波 3 と同じ（546 件、`e2e:all` 11 件） | `d243693` |
| 5.2 | 追加した検査 5 件が失敗（`src/app/api/chat/route.ts must exist`。do.md）。ワーカーの gate は `test` 625 件 | 統合 gate: `mise run verify` 625 件、`@smoke` 2 件、`mise run e2e:all` 22 件（do.md） | `4da1f5e` |
| 6.1 | tasks.md・do.md・コミットのどこにも失敗のメッセージの記録がなかったので、このタスクで再現した（下の注）: `chat-streaming.smoke.spec.ts` が `locator.fill: Test timeout of 30000ms exceeded. Call log: - waiting for getByRole('textbox', { name: 'Message', exact: true })`、`repo-policy.test.ts` の「chat page (stage 3)」が `expected '// Placeholder for stage 1. It is a R…' to contain '<Chat />'` | `mise run e2e` が `@smoke` をちょうど 2 本実行して緑。統合 gate は 469 件、`@smoke` 2 件（do.md の波 2） | `dfd1128` |
| 6.2 | `chat.spec.ts` の 9 件中 3 件が失敗（3.1 入力が空にならない、3.5 空白が送られる、3.6 応答中も Send が有効。do.md）。コミットの説明は 3.5 と 3.6 を RED としている | 統合 gate: `mise run verify` 546 件、`@smoke` 2 件、`mise run e2e:all` 11 件（do.md）。後続の修正 `f4c715d`（ハイドレーションの待ち）はリファクタで失敗するテストがなく、`preventDefault()` を外すと待ちが時間切れになることを PROVE で確かめた（do.md） | `8bf70f3`、`f4c715d` |
| 6.3 | `chat.spec.ts` の 20 件中 12 件が失敗（Regenerate が見つからない、alert の数 0。do.md、コミット） | `mise run e2e:all` 22 件緑、`mise run verify` 625 件、`@smoke` 2 件（do.md） | `802d3a3` |

- **6.1 の RED の再現**: 6.1 のコミット（`dfd1128`）の親（`d53554c`）の木に、`dfd1128` のテストのファイル
  （`chat-streaming.smoke.spec.ts`、`chat-mock.ts`、`gate-self-check.test.ts`、`repo-policy.test.ts`）だけを重ね、`placeholder.smoke.spec.ts` を
  消し、`src/` は変えずに（画面がない状態）、リポジトリの外のスクラッチで `pnpm install --frozen-lockfile`（終了コード 0）のあとに
  `pnpm exec playwright test --grep @smoke` を走らせた。`network-guard.smoke.spec.ts` は通り、`chat-streaming.smoke.spec.ts` が上のメッセージで
  失敗した。スクラッチには `.git` がなく、同じ実行で失敗した他の検査（`.gitignore` の検査、入れ子の Playwright を使う自己検査）は、この再現の
  証拠に使わない。
- **GREEN のコマンドが tasks.md にないタスク**（4.1、4.2、5.1、5.2、6.2、6.3）は、各タスクの完了条件にある `mise run verify` と、do.md の
  統合 gate の件数で示した。
- 1.1 の PROVE（do.md）: 未宣言の `left-pad` で 10.2 が失敗、`@radix-ui/react-slot` で 10.2 と 10.4 が失敗、`@ai-sdk/react` を `^4.0.188` にすると
  既存の exact pin の検査が失敗、`tailwindcss` を外すと 10.2 が失敗。`package.json` は 10.1 の境界の外なので、10.1 では再実行していない。

#### 最初から通ったテスト（理由と、非空虚を確かめた R-3 の行）

| タスク | 最初から通ったテスト | 通った理由 | R-3 の行 |
|--------|----------------------|------------|----------|
| 1.1 | `repo-policy.test.ts` の 10.4（shadcn/ui とその部品の依存がない） | 追加した 3 つの依存に該当する名前がないので、実装の前から成り立つ | 範囲外（`package.json` は境界外）。1.1 の PROVE（上）で `@radix-ui/react-slot` を足すと失敗 |
| 2 | (f-3)（同じオリジンの別のパス `/` は通る） | 変更前のガードも同じオリジンを通す。許す側の正の制御 | F6（同じオリジンをすべて遮断すると (f-3) が失敗） |
| 2 | (f-4)（`page.route` でモックした `/api/chat` は違反にならない） | Codex のレビューの指摘で、許す側の正の制御として後から足した（変更前から成り立つ） | F7（モックも違反に数えると (f-4) が失敗） |
| 3 | `hello-task.test.ts` | 規則の変更と同時の変更で、独立の RED が取れない。tasks.md の記録は、規則を戻すと `constant not safe: MODEL_ID` になることで確かめている | HE1、HE2（7.2 の走査）。HE3 は緑のまま（`check:model-ids` が捕まえる: HE3b） |
| 4.2 | `every refusal code is covered` の `has at least one row for each of the seven codes` | 表の行の集合を見る検査で、実装を呼ばない | P1〜P7b: 7 つのコードのそれぞれが、少なくとも 1 つの壊し方で検出された |
| 5.1 | Node 27 のジョブが `e2e:all` を実行しない（否定の検査） | `e2e:all` は元々どのジョブにもない | Y3（Node 27 のジョブに足すと失敗） |
| 5.2 | `"use client"` を持つファイルが `chat.tsx` のほかにない（3.8） | `route.ts` は元々付けていない | R5（`route.ts` に足すと `chat-contract.test.ts` と `repo-policy.test.ts` が失敗） |
| 6.2 | 3.3、3.4、3.7、3.9、4.1、4.3（9 件のうち、RED で失敗した 3.1・3.5・3.6 を除く 6 件。6.2 のテストの一覧から導いた） | 6.1 の画面が既に満たす | 3.3 → T14、3.4 → T16、3.7 → T10a・T10b、3.9 → T17、4.1 → T8、4.3 → T1・T2 |
| 6.3 | 6.2 までの検査 8 件（do.md は 12 件が失敗、8 件が緑。6.2 の 9 件のうち、6.3 で Regenerate の検査を足した 4.3 を除く 8 件と読める） | 6.2 の実装が既に満たす | 3.1 → T6、3.3 → T14、3.4 → T16、3.5 → T5、3.6 → T3a・T3b・T3c・T15、3.7 → T10a・T10b、3.9 → T17、4.1 → T8 |

6.2 の PROVE（do.md）では、submit の処理のガード（`if (!canSend) return;`）が生き残り、Enter が `disabled` の Send で止まるため
テストが差を見ていなかった。`requestSubmit()` の手順で閉じられ、R-3 の T3b がそれをもう一度確かめた（失敗する）。

#### 波 6 のタスク 8、9.1、9.2（タスク 10.2 で追加）

追記日: 2026-11-29（JST）。出典は tasks.md の Implementation Notes と do.md の「Wave 6」。3 つとも文書のタスクで、新しいテストを
足さない（既存の検査が受け持つ）。統合 gate は do.md の波 6: `mise run verify` 627 件、`@smoke` 2 件、`mise run e2e:all` 22 件。

| タスク | RED | PROVE（壊した箇所と失敗のメッセージ） | GREEN | コミット |
|--------|-----|----------------------------------------|-------|----------|
| 8 | 4 節の見出しだけの `docs/stages/3-streaming-ui.md` で `docs-structure.test.ts` が `3-streaming-ui.md: names no tests/ path for its pass conditions` | テストのパスの 1 つを `chat-streem.test.ts` に変えると `names tests/ paths that do not exist`。`cmp` で元に戻ったことを確認。「改造する」の主張は統合後に実行して確かめた: `Stop` → `Cancel` で `@smoke` が終了コード 1、`Generating…` の変更では `@smoke` は緑で `chat.spec.ts` の 5 件が失敗 | `pnpm exec vitest run tests/unit/docs-structure.test.ts` 緑、統合 gate | `6c17fde`（統合 `983095f`） |
| 9.1 | N/A（文書。新しいテストなし。`repo-policy.test.ts` と `docs-structure.test.ts` が緑のままであることを確かめる） | `AGENTS.md` から `node_modules/next/dist/docs/` の記述を消すと `repo-policy.test.ts` の「keeps the guidance of the removed block」が失敗。元に戻した | 統合 gate | `23a2d0a`（統合 `b1bd981`） |
| 9.2 | N/A | N/A（steering を読む自動テストはない。`package.json`、`next.config.ts`、`src/` と照合し、波 6 のレビューで実物と突き合わせた） | 統合 gate | `288a7a3`（統合 `b415239`） |

### R-3 非空虚の確認（タスク 10.1、8.10）

確認日: 2026-11-29（JST）。Node 26.13.1、pnpm 12.22.0、`ai` 7.0.183。手順は `.sdd/patterns/prove-gates-by-breaking-their-value.md`
のとおり。コミット済みの状態から始め、**1 回に 1 か所だけ**値を変えて壊し、対象のテストを走らせ、`git checkout -- <file>` で戻し、
`git diff --quiet -- <file>` と `git status --porcelain`（空）で戻ったことを確かめてから、次の壊し方に進んだ。壊す編集は、リポジトリの外
（スクラッチ）のスクリプトが「置換元の文字列がちょうど 1 回現れる」ことを確かめて行い、`git diff` が空でなければ（編集が効いていれば）
テストを走らせた。手で行うと見落としやすい「壊す編集が効いていないのに緑を読む」誤りを避けるため。

- **壊した回数**: 104 回（同じ箇所の別の壊し方、強め直した壊し方、(f-5) を足したあとの F3c の再実行を含む）。**96 回は対象のテストが失敗した**。**8 回は緑のまま**
  （F3、F3b、F8、F8b、H5、HE3、P2b、P2c）。緑のままだった壊し方の扱いは「見つけたこと」に分けて書いた。F3・F3b は (f-5) を足したあとに F3c で検出されるようになった（上の解消の注記）。**対照は 13 回で、すべて緑のまま**。
  すべての壊し方の後で、壊した 1 ファイルは `git diff` が空に戻り、作業ツリーは clean だった。
- **走らせたテスト**: `chat.ts`・`chat-request.ts`・`route.ts`・`ollama.ts`・`hello.ts`・`mise.toml`・`ci.yml` は、段 3 のユニットの
  8 ファイル（`chat-stream`、`chat-request`、`chat-roundtrip`、`chat-contract`、`hello-task`、`hooks-config`、`verify-offline-contract`、
  `repo-policy`。緑のとき 404 件、約 8 秒）。`fixtures.ts` は `gate-self-check.test.ts`（10 件。(f-5) を足す前は 9 件）。`chat.tsx` は
  `pnpm exec playwright test`（全 E2E 22 件。`mise run e2e:all` と同じ）。失敗した件数は、そのまとまりの中で失敗したテストの数で、
  壊した箇所の影響の広さを表す（1 件だけが理想とは限らない。たとえば 400 の状態コードを変える H2 は、400 を期待する 50 件が落ちる）。
- **失敗のメッセージ**は、Vitest と Playwright が出した最初の行で、長いものは 120 字で切った（全文はスクラッチに保存した）。
  テスト名は、ファイル名と最後の見出しだけにした。モデル ID は書かない（`<モデル ID>`）。

#### `chat.ts`（`streamChat` と `handleChatRequest`）

| ID | 壊した箇所と変え方 | 失敗した件数 | 失敗したテスト（代表） | 失敗のメッセージ（代表） |
|----|----|----|----|----|
| S1 | `chat.ts` `streamChat`: `start-step` を捨てる条件を外し、全部の部品を通す | 4 | chat-stream.test.ts: goes start, text-start, text-delta, text-end, finish-step, finish, [DONE], with no start-step | AssertionError: expected [ 'start', 'start-step', …(7) ] to deeply equal [ 'start', 'text-start', …(6) ] |
| S2 | `chat.ts` `streamChat`: `streamText` に `abortSignal` を渡さない | 5 | chat-stream.test.ts: hands the model a signal that fires when the one passed in fires | AssertionError: the model must receive an abort signal: expected undefined to be defined |
| S3 | `chat.ts` `streamChat`: `instructions: CHAT_SYSTEM` を渡さない | 4 | chat-stream.test.ts: passes the history of user, assistant, user in the same order, roles, and text, after the fixed system message | AssertionError: expected [ [ 'user', 'First question' ], …(2) ] to deeply equal [ [ 'system', …(1) ], …(3) ] |
| S4 | `chat.ts` `streamChat`: `toUIMessageStream` の `onError` が `error.message` を返す | 3 | chat-stream.test.ts: answers with the fixed error text and nothing of the error, the address, or the prompt | AssertionError: expected [ { type: 'error', …(1) } ] to deeply equal [ { type: 'error', …(1) } ] |
| S5a | `chat.ts` `streamChat`: ログに `error.message` を足す | 8 | chat-stream.test.ts: logs the kind of the failure and nothing else | AssertionError: expected [ [ 'error', …(1) ] ] to deeply equal [ [ 'error', …(1) ] ] |
| S5b | `chat.ts` `failureKind`: ログの種類を `error.name` から取る | 3 | chat-stream.test.ts: logs a fixed kind, never the name the provider put on a plain Error | AssertionError: expected [ [ 'error', …(1) ] ] to deeply equal [ [ 'error', …(1) ] ] |
| S5c | `chat.ts` `streamChat`: `streamText` の `onError` を外す（SDK 既定のログが出る） | 8 | chat-stream.test.ts: logs the kind of the failure and nothing else | AssertionError: expected [ [ 'error', [ …(1) ] ] ] to deeply equal [ [ 'error', …(1) ] ] |
| S6 | `chat.ts` `streamChat`: 履歴を逆順にして `convertToModelMessages` に渡す | 6 | chat-stream.test.ts: passes the history of user, assistant, user in the same order, roles, and text, after the fixed system message | AssertionError: expected [ [ 'system', …(1) ], …(3) ] to deeply equal [ [ 'system', …(1) ], …(3) ] |
| S7 | `chat.ts` `streamChat`: `temperature: 0.7` を足す | 1 | chat-stream.test.ts: sets no temperature and no output limit, so the SDK's defaults stay (1.6) | AssertionError: expected 0.7 to be undefined |
| S8 | `chat.ts` `streamChat`: 応答を最後までためてから返す（断片を流さない） | 9 | chat-stream.test.ts: can read the first fragment before the model has finished | TestTimeoutError: Test timed out in 1000ms. |
| S9 | `chat.ts`: `import "server-only"` を外す | 2 | chat-contract.test.ts: has `import "server-only"` as a statement of its own | AssertionError: expected false to be true // Object.is equality |
| S10 | `chat.ts`: `./ollama.ts` を import する | 1 | chat-contract.test.ts: imports no provider package and not ollama.ts | AssertionError: expected [ './ollama.ts' ] to deeply equal [] |
| S11 | `chat.ts` `streamChat`: 応答の状態コードを 201 にする | 13 | chat-stream.test.ts: is a 200 event stream | AssertionError: expected 201 to be 200 // Object.is equality |
| S12 | `chat.ts` `streamChat`: 応答の `content-type` を `text/plain` にする | 9 | chat-stream.test.ts: is a 200 event stream | AssertionError: expected 'text/plain' to contain 'text/event-stream' |
| S13 | `chat.ts` `streamChat`: `maxOutputTokens: 256` を足す | 1 | chat-stream.test.ts: sets no temperature and no output limit, so the SDK's defaults stay (1.6) | AssertionError: expected 256 to be undefined |
| S14 | `chat.ts` `streamChat`: `maxRetries: 0` を足す（SDK の既定の再試行を切る） | 1 | chat-stream.test.ts: logs the name of the retry error once, after the SDK's default retries (research.md R5) | AssertionError: expected [ { …(17) } ] to have a length of 3 but got 1 |
| S15 | `chat.ts` `streamChat`: `tools: {}`（空）を足す | 1 | chat-stream.test.ts: sends no text part when the signal fires before the model produced anything | AssertionError: the SDK must cancel the model's stream: expected false to be true // Object.is equality |
| S16 | `chat.ts` `streamChat`: 実際の tool（`echo`）を 1 つ `tools` に足す | 2 | chat-stream.test.ts: sends the model no tools (1.6) | AssertionError: expected [ { type: 'function', …(3) } ] to be undefined |

| ID | 壊した箇所と変え方 | 失敗した件数 | 失敗したテスト（代表） | 失敗のメッセージ（代表） |
|----|----|----|----|----|
| H1 | `chat.ts` `handleChatRequest`: `request.signal` を `streamChat` に渡さない | 2 | chat-request.test.ts: fires the signal that the model received when the request is aborted | AssertionError: the model must receive an abort signal: expected undefined to be defined |
| H2 | `chat.ts` `handleChatRequest`: 拒否の状態コードを 400 から 500 にする | 50 | chat-request.test.ts: a lone brace (2.2) | AssertionError: expected 500 to be 400 // Object.is equality |
| H3 | `chat.ts` `handleChatRequest`: 400 の本文に要求のテキストを入れる | 50 | chat-request.test.ts: a lone brace (2.2) | AssertionError: expected '{"error":"invalid-json","received":"{…' to be '{"error":"invalid-json"}' // Object.is equality |
| H4 | `chat.ts` `handleChatRequest`: 拒否した要求を `console.error` に出す | 50 | chat-request.test.ts: a lone brace (2.2) | AssertionError: handleChatRequest logs nothing: expected [ [ 'error', …(1) ] ] to deeply equal [] |
| H5 | `chat.ts` `handleChatRequest`: 拒否した要求で `streamChat` を呼ぶが、返った Response を読まない（効かない壊し方） | 0 | （全部緑）| 壊したのに緑（下の「見つけたこと」） |
| H5b | `chat.ts` `handleChatRequest`: 拒否した要求でもモデルを呼び、ストリームを読む | 50 | chat-request.test.ts: a lone brace (2.2) | AssertionError: the model must not be called: expected [ { …(17) } ] to have a length of +0 but got 1 |

#### `chat-request.ts`（`parseChatRequest` の 7 段階）

| ID | 壊した箇所と変え方 | 失敗した件数 | 失敗したテスト（代表） | 失敗のメッセージ（代表） |
|----|----|----|----|----|
| P1 | `chat-request.ts` 段階 1: 不正な JSON のコードを `invalid-json` から `invalid-shape` に替える | 4 | chat-request.test.ts: a lone brace (2.2) | AssertionError: expected '{"error":"invalid-shape"}' to be '{"error":"invalid-json"}' // Object.is equality |
| P2a | `chat-request.ts` 段階 2: 本文のキーの検査（`unknown-key`）を外す | 4 | chat-request.test.ts: a body with a `system` key (2.3) | AssertionError: expected '{"error":"invalid-shape"}' to be '{"error":"unknown-key"}' // Object.is equality |
| P2b | `chat-request.ts` 段階 5: 本文のスキーマを strict でなくす（段階 2〜4 のキー検査は残す） | 0 | （全部緑）| 壊したのに緑（下の「見つけたこと」） |
| P2c | `chat-request.ts` 段階 5: 5 つの `z.strictObject` をすべて `z.object` にする（段階 2〜4 のキー検査は残す） | 0 | （全部緑）| 壊したのに緑（下の「見つけたこと」） |
| P2d | `chat-request.ts` 段階 2〜5: 段階 2・3・4 のキー検査 3 つを外し、5 つの `z.strictObject` も `z.object` にする | 8 | chat-request.test.ts: a body with a `system` key (2.3) | AssertionError: expected 200 to be 400 // Object.is equality |
| P3 | `chat-request.ts` 段階 3: `system` の役割を通す | 2 | chat-request.test.ts: a system message in the right shape (2.4) | AssertionError: expected '{"error":"invalid-shape"}' to be '{"error":"invalid-role"}' // Object.is equality |
| P4a | `chat-request.ts` 段階 4: `step-start` の部品を通す | 1 | chat-request.test.ts: an assistant step-start part (2.6) | AssertionError: expected '{"error":"invalid-shape"}' to be '{"error":"unsupported-part"}' // Object.is equality |
| P4b | `chat-request.ts` 段階 4: 部品の種類の検査（`unsupported-part`）を外す | 3 | chat-request.test.ts: a user file part (kind comes before keys, 2.6) | AssertionError: expected '{"error":"unknown-key"}' to be '{"error":"unsupported-part"}' // Object.is equality |
| P5a | `chat-request.ts` 段階 5: `trigger` を任意の文字列にする | 1 | chat-request.test.ts: `trigger: resume-stream` | AssertionError: expected 200 to be 400 // Object.is equality |
| P5b | `chat-request.ts` 段階 5: アシスタントの `state` を任意の文字列にする | 1 | chat-request.test.ts: an assistant `state` outside streaming and done | AssertionError: expected 200 to be 400 // Object.is equality |
| P5c | `chat-request.ts` 段階 5: `metadata` に値を許す | 2 | chat-request.test.ts: `metadata: null` | AssertionError: expected 200 to be 400 // Object.is equality |
| P5d | `chat-request.ts` 段階 5: 利用者のテキスト部品に `state` を許す | 1 | chat-request.test.ts: a user text part with `state` (2.3) | AssertionError: expected 200 to be 400 // Object.is equality |
| P5e | `chat-request.ts` 段階 5: アシスタントのテキスト部品に `providerMetadata` を許す | 1 | chat-request.test.ts: an assistant text part with `providerMetadata` (2.3) | AssertionError: expected 200 to be 400 // Object.is equality |
| P5f | `chat-request.ts` 段階 5: アシスタントのテキスト部品に `citations` を許す | 1 | chat-request.test.ts: an assistant text part with `citations` (2.3) | AssertionError: expected 200 to be 400 // Object.is equality |
| P6a | `chat-request.ts` 段階 6: 最後がアシスタントの履歴を通す（空だけ拒否） | 2 | chat-request.test.ts: a history that ends with the assistant (2.5) | AssertionError: expected 200 to be 400 // Object.is equality |
| P6b | `chat-request.ts` 段階 6: 履歴の検査を実質なくす（`system` のときだけ拒否） | 3 | chat-request.test.ts: an empty history (2.5) | AssertionError: expected 200 to be 400 // Object.is equality |
| P7a | `chat-request.ts` 段階 7: 空白だけのテキストを通す（`trim()` を外す） | 3 | chat-request.test.ts: a user text of only white space (2.7) | AssertionError: expected 200 to be 400 // Object.is equality |
| P7b | `chat-request.ts` 段階 7: `parts` が空の利用者メッセージを通す | 2 | chat-request.test.ts: a user message without parts (2.7) | AssertionError: expected 200 to be 400 // Object.is equality |
| P-O1 | `chat-request.ts` 順序: 段階 7 を段階 6 の前に行う | 1 | chat-request.test.ts: a history that ends with the assistant beats an empty user text (stage 6 before 7) | AssertionError: expected '{"error":"empty-text"}' to be '{"error":"invalid-history"}' // Object.is equality |
| P-O2 | `chat-request.ts` 順序: 段階 4 の中で、部品のキーの検査を種類の検査の前に行う | 2 | chat-request.test.ts: a user file part (kind comes before keys, 2.6) | AssertionError: expected '{"error":"unknown-key"}' to be '{"error":"unsupported-part"}' // Object.is equality |
| P-O3 | `chat-request.ts` 順序: 段階 2 のキーの検査を段階 3 のあとに行う | 3 | chat-request.test.ts: an unknown top-level key beats a bad message (stage 2 before 3) | AssertionError: expected '{"error":"invalid-role"}' to be '{"error":"unknown-key"}' // Object.is equality |
| P-O4 | `chat-request.ts` 順序: 段階 3 の中で、role の検査をキーの検査の前に行う | 1 | chat-request.test.ts: a system message that has `content` and no `parts` (keys come first, 2.3) | AssertionError: expected '{"error":"invalid-role"}' to be '{"error":"unknown-key"}' // Object.is equality |
| P-X1 | `chat-request.ts` `isRecord`: 配列を JSON の object として通す | 2 | chat-request.test.ts: `messages` that holds an array | AssertionError: expected '{"error":"unknown-key"}' to be '{"error":"invalid-shape"}' // Object.is equality |
| P-I1 | `chat-request.ts`: `import "server-only"` を外す | 2 | chat-contract.test.ts: has `import "server-only"` as a statement of its own | AssertionError: expected false to be true // Object.is equality |

7 つのコード（`invalid-json`・`unknown-key`・`invalid-shape`・`invalid-role`・`unsupported-part`・`invalid-history`・`empty-text`）は、
それぞれ少なくとも 1 つの壊し方で検出された（P1、P2a、P5a〜P5c、P3、P4a・P4b、P6a・P6b、P7a・P7b）。段階の順序は、段階 2 と 3（P-O3）、
段階 3 の中（P-O4）、段階 4 の中（P-O2）、段階 6 と 7（P-O1）を入れ替えて確かめた。

#### `route.ts`・`ollama.ts`・`hello.ts`

| ID | 壊した箇所と変え方 | 失敗した件数 | 失敗したテスト（代表） | 失敗のメッセージ（代表） |
|----|----|----|----|----|
| R1 | `route.ts`: モデル ID の文字列（allowlist の `ollama` のエントリ）を書く | 2 | chat-contract.test.ts: has no model ID in a string (7.1) | AssertionError: expected [ '<モデル ID>' ] to deeply equal [] |
| R1b | `route.ts`: R1 と同じ壊し方を `mise run check:model-ids` で見る | - | `check:model-ids`（終了コード 1）| `src/app/api/chat/route.ts:7:16: <モデル ID> (allowlist)` / 同じ 1 行の要約 |
| R2 | `route.ts`: `process.env` を読む | 2 | chat-contract.test.ts: reads no environment variable (7.3) | AssertionError: expected [ 'process', 'env' ] to deeply equal [] |
| R3 | `route.ts`: `GET` も export する | 2 | chat-contract.test.ts: exports POST and nothing else | AssertionError: expected [ 'GET', 'POST' ] to deeply equal [ 'POST' ] |
| R4 | `route.ts`: 本体を 2 文にする | 1 | chat-contract.test.ts: is `export async function POST(request: Request): Promise<Response>` with the one-statement body | AssertionError: expected [ Array(1) ] to deeply equal [] |
| R5 | `route.ts`: 先頭に `"use client"` を足す | 3 | chat-contract.test.ts: has no file under src/ with the directive except src/app/chat.tsx | AssertionError: expected [ 'src/app/api/chat/route.ts' ] to deeply equal [] |
| R6 | `route.ts`: プロバイダのパッケージ（`@ai-sdk/openai-compatible`）を import する | 1 | chat-contract.test.ts: imports handleChatRequest from chat.ts and createOllamaModel from ollama.ts, and nothing else | AssertionError: expected [ Array(1) ] to deeply equal [] |
| O1 | `ollama.ts`: `OLLAMA_MODEL_ID` の初期化子を allowlist の参照でなく文字列にする | 1 | chat-contract.test.ts: initializes OLLAMA_MODEL_ID with MODEL_ALLOWLIST.ollama[0] and nothing else | AssertionError: expected [ Array(1) ] to deeply equal [] |
| O2 | `ollama.ts`: 接続先を `process.env.OLLAMA_BASE_URL` から読む | 1 | chat-contract.test.ts: has no process, env, import.meta, globalThis, Deno, or Bun in its code | AssertionError: expected [ 'process', 'env' ] to deeply equal [] |
| O3 | `ollama.ts`: `import "server-only"` を外す | 2 | chat-contract.test.ts: has `import "server-only"` as a statement of its own | AssertionError: expected false to be true // Object.is equality |
| O4 | `ollama.ts`: `OLLAMA_MODEL_ID` の初期化子に `?? OLLAMA_BASE_URL` を足す | 1 | chat-contract.test.ts: initializes OLLAMA_MODEL_ID with MODEL_ALLOWLIST.ollama[0] and nothing else | AssertionError: expected [ Array(1) ] to deeply equal [] |
| HE1 | `scripts/hello.ts`: 接続先 `http://localhost:11434/v1` を hello に戻す | 1 | chat-contract.test.ts: keeps the address and the model factory out of every other file in src, scripts and tests | AssertionError: expected [ 'scripts/hello.ts: 11434' ] to deeply equal [] |
| HE2 | `scripts/hello.ts`: hello が `createOpenAICompatible(` で自前のモデルを作る | 1 | chat-contract.test.ts: keeps the address and the model factory out of every other file in src, scripts and tests | AssertionError: expected [ Array(1) ] to deeply equal [] |
| HE3 | `scripts/hello.ts`: `MODEL_ID` を allowlist のエントリの文字列にする | 0 | （全部緑）| 壊したのに緑（下の「見つけたこと」） |
| HE3b | `scripts/hello.ts`: HE3 と同じ壊し方を `mise run check:model-ids` で見る | - | `check:model-ids`（終了コード 1）| `scripts/hello.ts:11:19: <モデル ID> (allowlist)` / `check:model-ids: 1 model ID(s) written outside src/lib/ai/model-allowlist.ts. Import from the allowlist instead.` |

#### `mise.toml`・`ci.yml`

| ID | 壊した箇所と変え方 | 失敗した件数 | 失敗したテスト（代表） | 失敗のメッセージ（代表） |
|----|----|----|----|----|
| M1 | `mise.toml`: `verify` から `dev` を呼ぶ | 3 | chat-contract.test.ts: does not reach dev or e2e:all from the verify task (7.7, 8.6) | AssertionError: expected [ 'check', 'typecheck', …(5) ] to not include 'dev' |
| M2 | `mise.toml`: `verify` から `e2e:all` を呼ぶ | 3 | chat-contract.test.ts: does not reach dev or e2e:all from the verify task (7.7, 8.6) | AssertionError: expected [ 'check', 'typecheck', …(5) ] to not include 'e2e:all' |
| M3 | `mise.toml`: `e2e:all` に `--grep @smoke` を付ける | 2 | chat-contract.test.ts: runs every E2E spec with one command and no tag filter, `pnpm exec playwright test` (8.5) | AssertionError: expected [ Array(1) ] to deeply equal [ 'pnpm exec playwright test' ] |
| M4 | `mise.toml`: `dev` の `run` を `pnpm exec next start` にする | 1 | chat-contract.test.ts: starts the development server with one command, `pnpm exec next dev` (7.6) | AssertionError: expected [ 'pnpm exec next start' ] to deeply equal [ 'pnpm exec next dev' ] |
| M5 | `mise.toml`: `security` から `dev` を呼ぶ | 2 | chat-contract.test.ts: does not reach dev or e2e:all from the security task (7.7, 8.6) | AssertionError: expected [ 'security:osv', …(2) ] to not include 'dev' |
| Y1 | `ci.yml`: `mise run e2e:all` の手順を消す | 1 | hooks-config.test.ts: runs e2e:all once in the verify job, after security and before the git status check (8.5) | AssertionError: the verify job needs a `mise run e2e:all` step: expected -1 to be greater than -1 |
| Y2 | `ci.yml`: `mise run e2e:all` を `mise run security` の前に移す | 1 | hooks-config.test.ts: runs e2e:all once in the verify job, after security and before the git status check (8.5) | AssertionError: e2e:all comes after security: expected 4 to be greater than 5 |
| Y3 | `ci.yml`: Node 27 のジョブにも `mise run e2e:all` を足す | 1 | hooks-config.test.ts: does not run e2e:all in the Node 27 job, which keeps running verify only (8.5, ADR-8) | AssertionError: expected [ …(5) ] to not include 'mise run e2e:all' |
| Y4 | `ci.yml`: `verify` ジョブに `mise run dev` を足す | 1 | chat-contract.test.ts: is not started by any workflow: CI never runs the development server (7.7) | AssertionError: ci.yml must not run the dev task: expected '# CI for spec 001 (requirement 10). B…' not to match /mise r… |

#### `chat.tsx`（E2E の `@smoke` と `chat.spec.ts`）

| ID | 壊した箇所と変え方 | 失敗した件数 | 失敗したテスト（代表） | 失敗のメッセージ（代表） |
|----|----|----|----|----|
| T1 | `chat.tsx`: Stop の `onClick` を空の処理にする（`stop()` を呼ばない） | 3 | chat-streaming.smoke.spec.ts: streams the reply piece by piece and adds no text after Stop @smoke | Error: expect(locator).toBeDisabled() failed |
| T2 | `chat.tsx`: 定型のエラー文（`alert`）を常に描く | 5 | chat.spec.ts: after a failed first request Regenerate resends the same history, keeping the user message, and the error text goes (5.4, 6.3) | Error: expect(locator).toHaveCount(expected) failed |
| T3a | `chat.tsx`: Send の `disabled` を常に `false` にする | 1 | chat.spec.ts: while responding, Send is disabled and Enter sends nothing (3.6) | Error: expect(locator).toBeDisabled() failed |
| T3b | `chat.tsx`: submit の処理の `if (!canSend) return;` を消す | 1 | chat.spec.ts: while responding, Send is disabled and Enter sends nothing (3.6) | Error: expect(received).toBe(expected) // Object.is equality |
| T3c | `chat.tsx`: Send を常に有効にし、submit の処理の `canSend` の検査も消す | 1 | chat.spec.ts: while responding, Send is disabled and Enter sends nothing (3.6) | Error: expect(locator).toBeDisabled() failed |
| T4 | `chat.tsx`: Regenerate が `regenerate()` でなく `sendMessage()`（最後のアシスタントを残したまま送る）を呼ぶ | 5 | chat.spec.ts: Regenerate removes the last assistant message and the next request omits it, when the reply completes (5.2) | Error: expect(locator).toHaveText(expected) failed |
| T5 | `chat.tsx`: 空白だけの入力の検査（`input.trim() === ""`）を消す | 20 | chat.spec.ts: an empty or whitespace-only input sends no request and leaves the list alone (3.5) | Error: expect(locator).toHaveText(expected) failed |
| T6 | `chat.tsx`: 送信後に入力欄を空にする `setInput("")` を消す | 1 | chat.spec.ts: sending adds the text as a user message, empties the input, and posts the request (3.1) | Error: expect(locator).toHaveValue(expected) failed |
| T7 | `chat.tsx`: Regenerate の `disabled` を常に `false` にする | 1 | chat.spec.ts: Regenerate is off with no user message and while responding, and on otherwise (5.1) | Error: expect(locator).toBeDisabled() failed |
| T8 | `chat.tsx`: Stop の `disabled` を常に `false` にする | 4 | chat.spec.ts: Stop is operable only while a response is in progress (4.1) | Error: expect(locator).toBeDisabled() failed |
| T9 | `chat.tsx`: エラー文から `role="alert"` を外す | 7 | chat.spec.ts: an error part keeps the text shown so far and shows the fixed error text and Regenerate (6.2, 6.6) | Error: expect(locator).toHaveCount(expected) failed |
| T10a | `chat.tsx`: 応答中の表示を常に `Generating…` にする | 16 | chat.spec.ts: a live region is there before the reply and says Generating… only while it lasts (3.7) | Error: expect(locator).toHaveCount(expected) failed |
| T10b | `chat.tsx`: 応答中の表示を常に空にする | 5 | chat.spec.ts: a live region is there before the reply and says Generating… only while it lasts (3.7) | Error: expect(locator).toHaveCount(expected) failed |
| T11 | `chat.tsx`: `canSend` から `error` を外す（失敗のあと送れない） | 7 | chat.spec.ts: a non-success status shows the fixed error text and Regenerate, and Send stays usable (6.1) | Error: expect(locator).toBeEnabled() failed |
| T12 | `chat.tsx`: エラー文に `error.message` も描く | 3 | chat.spec.ts: a non-success status shows the fixed error text and Regenerate, and Send stays usable (6.1) | Error: expect(locator).toHaveText(expected) failed |
| T13 | `chat.tsx`: Regenerate が利用者のメッセージの有無を見ない | 1 | chat.spec.ts: Regenerate is off with no user message and while responding, and on otherwise (5.1) | Error: expect(locator).toBeDisabled() failed |
| T14 | `chat.tsx`: どのメッセージのラベルも `You` にする | 13 | chat.spec.ts: messages are in the order they were sent and received, told apart by label (3.3) | Error: expect(locator).toHaveText(expected) failed |
| T15 | `chat.tsx`: `canSend` に `streaming` を足す（応答中も送れる） | 2 | chat.spec.ts: while responding, Send is disabled and Enter sends nothing (3.6) | Error: expect(locator).toBeDisabled() failed |
| T16 | `chat.tsx`: 送信の前に `setMessages([])` で履歴を消す | 7 | chat.spec.ts: the second request carries every earlier user and assistant message (3.4) | Error: expect(locator).toHaveCount(expected) failed |
| T17 | `chat.tsx`: 会話を `sessionStorage` に保存し、再読み込みで戻す | 1 | chat.spec.ts: a reload starts with an empty conversation (3.9) | Error: expect(locator).toHaveCount(expected) failed |
| T18 | `chat.tsx`: テキスト部品を `state === "done"` になってから描く（届いた分は出さない） | 15 | chat-streaming.smoke.spec.ts: streams the reply piece by piece and adds no text after Stop @smoke | Error: expect(locator).toHaveText(expected) failed |

#### `tests/e2e/fixtures.ts`（ガード。自己検査 (f-1)〜(f-5)）

| ID | 壊した箇所と変え方 | 失敗した件数 | 失敗したテスト（代表） | 失敗のメッセージ（代表） |
|----|----|----|----|----|
| F1 | `fixtures.ts`: 同じオリジンの `/api/chat` をガードが通す（`!isChatPath(url)` を外す） | 2 | gate-self-check.test.ts: (f-1) fails the test in teardown and names the /api/chat violation, never the query or the body | AssertionError: …: status should be non-zero: expected +0 not to be +0（ネストした Playwright が 0 で終了した） |
| F2 | `fixtures.ts`: `/api/chat` を記録するが abort せずサーバーへ通す | 1 | gate-self-check.test.ts: (f-2) aborts the request before it leaves the browser: the server receives no /api/chat | AssertionError: expected [ '/', '/api/chat' ] to not include '/api/chat' |
| F3 | `fixtures.ts`: 前方一致を完全一致（`pathname === "/api/chat"`）にする | 0 | （全部緑）| 壊したのに緑（下の「見つけたこと」） |
| F3b | `fixtures.ts`: F3 を、自己検査と全 E2E で見る | 0 | （全部緑）| 壊したのに緑（下の「見つけたこと」） |
| F3c | `fixtures.ts`: F3 と同じ壊し方（前方一致を完全一致にする）を、(f-5) を足したあとに見る（2026-11-29 の再実行） | 1 | gate-self-check.test.ts: (f-5) aborts a request to a path below /api/chat too: the guard matches by path prefix (ADR-11) | AssertionError: expected [ Array(1) ] to have a length of 2 but got 1（配下のパスの要求が違反として数えられず、違反の文が 1 回しか出なかった） |
| F4 | `fixtures.ts`: 違反の文に URL（クエリ込み）を出す | 1 | gate-self-check.test.ts: (f-1) fails the test in teardown and names the /api/chat violation, never the query or the body | AssertionError: output: expected … to match /the test requested \/api\/chat 1 time\(s\) on the app origin without a mock… |
| F5 | `fixtures.ts`: 違反の文から `/api/chat` の項目を消す | 1 | gate-self-check.test.ts: (f-1) fails the test in teardown and names the /api/chat violation, never the query or the body | AssertionError: output: expected … to match /the test requested \/api\/chat 1 time\(s\) on the app origin without a mock… |
| F6 | `fixtures.ts`: 同じオリジンの要求をすべて遮断する（`/` も） | 3 | gate-self-check.test.ts: (f-3) lets another path of the same origin through: the server receives / | AssertionError: the fixture printed no server-received-paths line: |
| F7 | `fixtures.ts`: `page.route` でモックした `/api/chat` も違反に数える | 2 | gate-self-check.test.ts: (f-4) passes when page.route answers /api/chat, and the server receives no /api/chat | AssertionError: …: status …: expected 1 to be +0 // Object.is equality（モックした要求が違反になり、ネストした Playwright が 1 で終了した） |
| F8 | `fixtures.ts`: `data:` と `blob:` の除外を外す | 0 | （全部緑）| 壊したのに緑（下の「見つけたこと」） |
| F8b | `fixtures.ts`: F8 を、自己検査と全 E2E で見る | 0 | （全部緑）| 壊したのに緑（下の「見つけたこと」） |

#### 対照（通るべき正当な変更で、緑のままであること）

| ID | 変えた箇所 | 結果 |
|----|----|----|
| K1 | `chat.ts`: `CHAT_SYSTEM` の文面を変える | 緑のまま |
| K3 | `chat.ts`: ローカルの `failureKind` を `kindOf` に改名する（2 か所） | 緑のまま |
| K5 | `chat-request.ts`: ローカルの `refused` を `reject` に改名する（7 か所） | 緑のまま |
| K6 | `ollama.ts`: コメントに `process.env` という語を書く | 緑のまま |
| K7 | `route.ts`: コメントに `process.env` という語を書く | 緑のまま |
| K8 | `mise.toml`: `dev` の説明文を言い換える | 緑のまま |
| K9 | `ci.yml`: `e2e:all` の手順の上のコメントを言い換える | 緑のまま |
| K11 | `scripts/hello.ts`: hello の `PROMPT` の文を変える | 緑のまま |
| KT1 | `chat.tsx`: Tailwind のクラスを変える（一覧の項目と入力欄） | 緑のまま |
| KT2 | `chat.tsx`: ローカルの `isResponding` を `busy` に改名する（3 か所） | 緑のまま |
| KT3 | `chat.tsx`: 定数 `ERROR_TEXT` を `FAILURE_TEXT` に改名する | 緑のまま |
| KT4 | `chat.tsx`: 役割ラベルの Tailwind のクラスを変える | 緑のまま |
| KF1 | `fixtures.ts`: 定数 `CHAT_PATH_PREFIX` を `APP_CHAT_PATH` に改名する（3 か所） | 緑のまま |

K6 と K7 は、検査が「コメントの語」でなく「コードの読み取り」を見ていることの対照で、`process.env` と書いたコメントを足しても
7.3 の検査は緑のままだった。KT4 は、最初の 2 回の実行が環境の負荷で失敗した（下の「負荷のときの E2E」）。3 回目の実行は緑だった。

#### 見つけたこと

**壊したのに緑だった壊し方は 5 か所（8 回）。いずれも、段 3 の合格判定テストが「空虚」なのではなく、その壊し方を観測できる
テストが段 3 にない（または二重の防御の片方）という種類だった。テストは 10.1 の境界外なので直していない。**

1. **P2b・P2c（`parseChatRequest` のスキーマの strict を外す）**。`chatRequestSchema` だけ、または 5 つの `z.strictObject` のすべてを
   `z.object` にしても、404 件が緑のまま。段階 2〜4 が、スキーマの `shape` から取ったキーの一覧（`REQUEST_KEYS`、`MESSAGE_KEYS`、
   `USER_PART_KEYS`、`ASSISTANT_PART_KEYS`）で未知のキーを先に `unknown-key` で拒否するので、段階 5 の strict に届く入力で、strict の有無が
   結果を変えるものがない（同値の変異）。P2d（段階 2・3・4 のキー検査も外す）では 8 件が失敗し、未知のキーが 200 になる。つまり、
   未知のキーの拒否は検査されているが、strict は二重の防御であり、単独では観測できない。コード中の「Every object is strict, so a key that
   is not listed here is refused (2.3)」は、実際には段階 2〜4 が拒否すると書き直せる。strict を残すか外すかは設計の判断なので、ここでは変えない。
2. **H5（拒否した要求でモデルを呼ぶ）の最初の壊し方**。`streamChat` を呼んでも、返った Response の本文を読まなければ、`streamText` は
   モデルを呼ばない（応答は読まれたときに流れる）ので、「モデルが呼ばれない」検査には差が出ない。壊し方が効いていなかった（PROVE の
   Caveats の型）。Response の本文を読む壊し方（H5b）に替えると、400 を期待する 50 件が失敗した。テストは非空虚。
3. **HE3（hello の `MODEL_ID` に allowlist のエントリの文字列を書く）**。404 件が緑のまま。`hello-task.test.ts` の安全な定数の規則は
   文字列リテラルを許し（`CONSTANT_KINDS` が `StringLiteral` を含む。リテラルは prompt を写せないため）、`chat-contract.test.ts` の 7.2 の走査は接続先と `createOpenAICompatible(` を探すだけで、モデル ID の文字列は探さない
   （モデル ID の一元化はタスク 3 の `OLLAMA_MODEL_ID` の構文検査が `ollama.ts` について守る）。この壊し方は別のゲート
   `mise run check:model-ids` が捕まえる（HE3b、R1b。終了コード 1）。`verify` はそのゲートを含むので、段 3 の `verify` 全体では検出される。
4. **F3・F3b（ガードの前方一致を完全一致にする）**。`gate-self-check.test.ts` の 9 件（当時）も全 E2E の 22 件も緑のまま（F3b は両方を同じ実行で
   確かめた）。fixture が叩くパスは `/api/chat` ちょうどだけで、`/api/chat/x` や `/api/chat-x` のような配下の要求がない。ADR-11 の
   「パスの前方一致」は、いまのテストでは縛られていない。ルートは `/api/chat` だけなので、現在の害はない。直すなら、自己検査 (f) に配下の
   パスの要求を 1 件足す（`tests/fixtures/gate/e2e/` と `gate-self-check.test.ts` が境界）。
   **解消（2026-11-29、`/sdd-impl 003-streaming-ui 10.1` の再実行）**: `unmocked-chat.fixture.ts` に `/api/chat/below` への要求を 1 件足し、`gate-self-check.test.ts` に (f-5) を足した。(f-5) は変更前のガードで最初から通る（ガードは元々前方一致）ので、非空虚は F3c で確かめた: 前方一致を完全一致にすると (f-5) だけが失敗し、戻すと自己検査 10 件が緑。この 2 ファイルは 10.1 の `_Boundary:_` の外にあるので、`risk-triggers.sh` が `boundary:` と `test-modified:` を報告した（レビューの対象にする）。F8・F8b は段 1 の振る舞いで、記録だけのまま。
5. **F8・F8b（ガードの `data:` と `blob:` の除外を外す）**。同じく緑のまま。これらの URL を使うテストがない。段 1（spec 001）由来の
   ガードの挙動で、段 3 の合格判定テストの範囲外。記録だけにする。

**そのほかに分かったこと**

- **T5（空白の入力を送る）で 20 件が失敗する**のは、E2E の `waitForHydration` が、空の入力に対して submit を発火させ「`handleSubmit` が
  `preventDefault()` して何も送らない」ことをハイドレーションの合図にしているため。空白の検査を外すと、その合図が空のメッセージを送り、
  ほぼすべてのテストがハイドレーションの待ちで失敗する。3.5 のテスト自身（`an empty or whitespace-only input sends no request…`）も
  失敗しており、検出はできているが、T5 だけでは 3.5 を単独に切り出せない。
- **T3b は同値ではない**。submit の処理の `if (!canSend) return;` を消しても、Send の `disabled` だけで Enter は止まりそうだが、3.6 の
  テスト（`requestSubmit()` で submit を直接発火させる手順を含む）が失敗した。ガードは必要で、テストはそれを縛っている。
- **S15（空の `tools: {}` を足す）は、対象の検査（`sends the model no tools (1.6)`）が緑のまま**で、別のテスト（中断前に 4.5）が
  失敗した。モデルが受け取る `tools` は `undefined` のままで、1.6 のテストが見るのはモデルが受け取った値だけ。実際の tool を足す S16 では、
  そのテストが `expected [ { type: 'function', …(3) } ] to be undefined` で失敗する。S15 で別のテストが落ちる理由は調べていない。
- **S8（応答をためてから返す）**は、Vitest のテストの時間切れ（1 件 1 秒）で失敗する。1.4 のテストは「完了の部品より前に 1 つ目の断片が
  読めること」を、完了を送らずに読む手順で確かめるので、ためてから返す実装では読み取りが終わらない（`Test timed out in 1000ms`）。

#### 負荷のときの E2E（環境の注記）

対照 KT4 の最初の実行は `Timed out waiting 60000ms from config.webServer`（テスト 0 件）、2 回目は 22 件中 1 件
（`while responding, Send is disabled and Enter sends nothing (3.6)`）が `page.evaluate: Test timeout of 30000ms exceeded`、F3b の
最初の実行は 22 件中 1 件（`Regenerate removes the last assistant message… when the reply completes (5.2)`）が
`locator.click: Test timeout of 30000ms exceeded` で失敗した。いずれも、変えた箇所（Tailwind のクラス、ガードのパスの比較）とは無関係な
待ちの時間切れで、そのとき機械の負荷平均が 8〜21（8 コア）だった（自分以外の処理も動いていたとみられるが、原因のプロセスは特定していない）。
負荷平均が 10 以下に下がってからの KT4 は 14.5 秒で緑、F3b は自己検査と全 E2E が 20.8 秒で緑、何も変えていない作業ツリーの `--repeat-each=3`（66 件）は
17.2 秒で全部緑だった。`retries: 0` のため、負荷の高い機械では E2E が時間切れで落ちうる。本タスクの結論（壊し方がテストを落とす）には
影響しない（失敗した壊し方の実行は、いずれも期待したテストが期待した理由で失敗している）。時間切れの再発に備える方針（ワーカーの数を
絞るなど）は、10.2 と波の運用で決める。

### R-4 `mise run verify`、全 E2E、作業ツリー（タスク 10.2、7.7、8.5、8.6、8.8、10.6）

確認日: 2026-11-29（JST）。HEAD は `d8a1fa7`（波 6 のチェックポイントの承認を記録したコミット）。作業ツリーは実行前に空
（`git status --porcelain` の出力なし）。API キーを表す環境変数（`OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GOOGLE_GENERATIVE_AI_API_KEY`）と
`OLLAMA_*` は、もともとシェルに設定されていない（`env` を grep して 0 件）。そのうえで 3 つを `env -u` で外して実行した。

#### ネットワークに接続した状態の `mise run verify`（8.8）

- コマンド: `env -u OPENAI_API_KEY -u ANTHROPIC_API_KEY -u GOOGLE_GENERATIVE_AI_API_KEY mise run verify`。開始 12:53:21、**終了コード 0**、
  所要 15.5 秒（壁時計）。
- 6 つの検査がこの順にすべて成功: `check`（Biome、`Checked 60 files`）、`typecheck`（`next typegen` → `tsc --noEmit`）、
  `check:model-ids`（`scanned 59 files, 0 findings`。10.6）、`check:secrets`（gitleaks、`82 commits scanned`、`no leaks found`）、
  `test`（18 ファイル、**628 件**緑）、`e2e`（`Running 2 tests` → `2 passed (2.7s)`）。
- 段 3 のユニットテストが実行された: `chat-contract.test.ts`（132 件）、`chat-request.test.ts`（63 件）、`chat-stream.test.ts`（24 件）、
  `chat-roundtrip.test.ts`（4 件）。合計 223 件。
- 件数の推移: 段 2 の終わり 323 件、波 6 の統合 gate 627 件、この実行 628 件（10.1 の F3 の修正で `gate-self-check.test.ts` に (f-5) が 1 件増えた）。

#### `@smoke` がちょうど 2 本（8.6）

`mise run e2e`（verify の最後の段）は `Running 2 tests using 2 workers` で、実行されたのは次の 2 本だけ:
`tests/e2e/network-guard.smoke.spec.ts`（段 1 のガード）と `tests/e2e/chat-streaming.smoke.spec.ts`（段 3）。

#### 全 E2E（8.5）

`mise run e2e:all` は**終了コード 0**、`Running 22 tests using 3 workers` → `22 passed (13.0s)`。内訳は `@smoke` の 2 本と
`tests/e2e/chat.spec.ts` の 20 本。

#### Ollama に接続しないこと（7.7）

- ローカルの 11434 番ポートで待ち受けるプロセスはなかった（`lsof -nP -iTCP:11434 -sTCP:LISTEN` の出力なし）。verify の直後の確認は
  ログに残しておらず、13:07:59 に取り直してスクラッチのログに保存した（`lsof exit=1`、出力なし。API キーと `OLLAMA_*` の環境変数は 0 件、
  負荷平均 2.40）。その状態で verify も `e2e:all` も緑なので、どちらも Ollama を必要としない。
- 接続を試みた場合に落とす仕組みは、ユニットの通信ガード（`tests/unit/setup/network-guard.ts`）と、E2E のガード
  （`tests/e2e/fixtures.ts`。モックなしの `/api/chat` も違反にする。タスク 2、自己検査 (f-1)〜(f-5)）。`chat-contract.test.ts` は、`dev` と
  `e2e:all` が `verify` と `security` のタスクからも lefthook からも呼ばれないこと、どのワークフローも `dev`（`next dev`）を実行しない
  ことを検査する（7.7、8.6）。`e2e:all` は CI の `verify` ジョブが実行する（8.5）ので、ワークフローの検査の対象は `dev` だけ。
  どちらもこの実行で緑。

#### 実行時間（NFR）

| 対象 | 目安 | 各タスクの報告の値 | この実行の値 |
|------|------|--------------------|--------------|
| `@smoke` の段 3 の 1 本（`chat-streaming.smoke.spec.ts`） | 10 秒以内（plan の Risks R4） | 数値の記録なし（tasks.md・do.md・レビューに値がない。6.1 の報告は「2 本が緑」だけ） | verify の中で 790 ms、`e2e:all` の中で 1.0 秒、ネットワークを切った verify の中で 740 ms |
| 段 3 のユニットテスト 1 件 | 1 秒以内 | 数値の記録なし（4.1、4.2 の完了条件は「1 秒以内」だが値は書かれていない。`chat-stream.test.ts`・`chat-request.test.ts`・`chat-roundtrip.test.ts` は各テストに `timeout: 1000` を付けており、超えれば失敗する: R-3 の S8。`chat-contract.test.ts` は子プロセスを使う 3 つのグループが `timeout: 120_000` で、1 秒は時間切れでは強制されない。値は上のとおり 1 秒を下回る） verify の中の `chat-contract.test.ts` の最遅は 414 ms（接続時、`fails to load under the default conditions, and the output names server-only`）と 391 ms（切断時）。4 ファイルだけの別の実行（223 件）の最大: `chat-contract.test.ts` 285.2 ms、`chat-roundtrip.test.ts` 53.3 ms、`chat-request.test.ts` 31.5 ms、`chat-stream.test.ts` 27.0 ms |

計測: verify の値は Vitest の既定の出力（遅いテストだけ時間が出る）、4 ファイルの値は `pnpm exec vitest run <4 ファイル> --reporter=json` の各テストの `duration`。その直後の `uptime` の負荷平均は 5.11（8 コア。ログには残していない）。

#### 負荷のときの E2E（R-3 の申し送り）

R-3 で負荷平均 8〜21 のときに E2E が 3 回時間切れになった件は、負荷平均 5 前後のこの実行では再現しなかった（verify の 2 本、`e2e:all` の
22 本がすべて 1 回目で緑）。`retries: 0` とワーカーの数は変えない。再試行を入れると、壊れたテストが 2 回目で通ってしまい、合否が決定的で
なくなるため。負荷の高い機械で落ちたときは、負荷を下げて再実行し、同じテストが同じ理由で落ちるかを見て判断する。

#### 作業ツリー

`mise run verify` のあと、`mise run e2e:all` のあと、ユニットの計測のあとの `git status --porcelain` はいずれも空（CI の最後の検査と
同じ条件）。これは R-4 を書く前の、コミット済みの状態（`d8a1fa7`）での確認で、端末の出力で確かめたがファイルには残していない。
ファイルに残った証拠は切断時の実行（下）の ` M specs/003-streaming-ui/research.md` だけで、これは R-4 の書きかけそのもの。
`research.md` を読む gate はない（Biome の対象外、`check:model-ids` は `specs/` を走査しない）ので、この差分は verify の合否に影響しない。

#### ネットワークを切った状態の `mise run verify`（8.8）

ユーザーがネットワークを切り（Wi-Fi を切断）、スクリプトで実行した（13:01:01、HEAD `d8a1fa7`）。下の抜粋は、スクリプトの要約ログと
verify の生の出力（`@smoke` の行）を合わせて、色の制御文字を取り、行を縮めたもの。値は変えていない。スクリプトは、`ping 1.1.1.1` が成功する
ときは verify を走らせずに止まる。段 2 の R-4 の注意（貼られた出力に切断の証拠の行がない）を受けて、切断の証拠と終了コードを同じ記録に残した。

```
== API key vars present: 0
ping: recvmsg: No route to host
1 packets transmitted, 0 packets received, 100.0% packet loss
ping exit=2
;; connection timed out; no servers could be reached      (host github.com)
host exit=1
check:model-ids: scanned 59 files, 0 findings
82 commits scanned.  no leaks found
 Test Files  18 passed (18)
      Tests  628 passed (628)
Running 2 tests using 2 workers
  ✓ tests/e2e/network-guard.smoke.spec.ts … @smoke (558ms)
  ✓ tests/e2e/chat-streaming.smoke.spec.ts … @smoke (740ms)
  2 passed (2.4s)
verify exit=0
```

接続した状態の結果と同じ合否だった（6 つの検査がすべて成功、628 件、`@smoke` 2 本、終了コード 0）。実行後の
`git status --porcelain` は ` M specs/003-streaming-ui/research.md` だけで、これはこの R-4 の書きかけ（意図した変更）。
最初の依頼の実行（12:58）は `ping` が応答し DNS も引けており、ネットワークが切れていなかったので、証拠に使わない。
