# Gap Analysis: 003-streaming-ui

## 分析の要約

- **範囲**: 新規が中心（ストリーミング関数、チャットルート、チャット画面、解説）。既存の拡張は Ollama の生成の集約
  （hello から移す）、E2E と CI の経路、段 1・段 2 の検査の更新、依存と統治文書。
- **最大の課題は E2E の SSE モック（C4）**: Playwright の `route.fulfill` は応答を一度に返すので、`page.route`
  だけでは 8.4 の「完了前の表示」と「Stop 後に増えない」を確かめられない。plan で手段を決め、Clarifications に残す。
- **strict スキーマの範囲（C1）**: 複数ターンの履歴に `step-start` などテキスト以外の部品が戻ってくる可能性があり、
  2.6 の読み方しだいで正常な会話を拒否する。実測してから許す部品を決める。
- **漏えい（C2）**: `streamText` の既定のエラー出力と `APICallError` の要求本文の扱いを確かめ、`onError` を明示する。
- **推奨の候補**: 方針 C（新しいストリーミングのモジュール + Ollama の生成の集約）と、E2E は E2（`page.route` と
  ブラウザ内の `fetch` 差し替えの併用）。どちらも決めるのは plan。

## 要件ごとの分類

凡例: ✅ 既存で満たす / 🔧 既存を拡張 / 🆕 新規。根拠は 2026-11-28 時点の `main`（`30a0785`）。

| 要件 | 分類 | 根拠と不足 |
|------|------|------------|
| 1 ストリーミング関数（1.1〜1.7） | 🆕 | `src/lib/ai/` には `basics.ts`（`generateText`）と `model-allowlist.ts` だけ。流用できるのは `basics.ts` の型 `ModelObject`（[basics.ts:9](../../src/lib/ai/basics.ts#L9)、文字列のモデル ID を型で拒否）と `server-only` の付け方、モデル注入の形。AI SDK 7 の同梱例は `createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) })` の形で（`node_modules/ai/docs/04-ai-sdk-ui/02-chatbot.mdx`）、v5 の `result.toUIMessageStreamResponse()` とは違う。system 文は `instructions` で渡す（steering tech.md、spec 002 ADR-2） |
| 2 要求の検証（2.1〜2.8） | 🆕 | `zod` 4.6.7 は入っているが、コードはまだ import していない（steering tech.md）。`DefaultChatTransport` が送る本文の項目（`id`、`messages`、`trigger`、`messageId` など）と、メッセージ・部品の項目（`id`、`role`、`parts`、`metadata`、テキスト部品の `state`・`providerMetadata` など）を実測で確定しないと、strict なスキーマが正しい要求まで拒否する。課題 C1 を参照 |
| 3 表示と複数ターン（3.1〜3.9） | 🆕 | `src/app/page.tsx` は段 1 のプレースホルダー（RSC、AI なし）。`@ai-sdk/react` は未導入（`package.json`）。`layout.tsx` は `<html lang="ja">` で、画面の文言は英語にする前提（spec「前提」）。課題 C6 を参照 |
| 4 Stop（4.1〜4.5） | 🆕 | 同梱文書 `06-advanced/02-stopping-streams.mdx` は `abortSignal: req.signal` を示し、「サーバーのランタイムが切断を `AbortSignal` に伝える場合に限りサーバー側も止まる」と注記する。Next.js 16.5 canary の `next dev` でルートの `request.signal` が切断で発火するかは未確認（課題 C3） |
| 5 再生成（5.1〜5.4） | 🆕 | `regenerate()` が最後のメッセージが利用者のとき（5.4）や、Stop・エラーで終わったアシスタントのメッセージ（5.2）をどう扱うかは、同梱の `useChat` の参照と実行で確かめる必要がある |
| 6 失敗時（6.1〜6.6） | 🆕 | `toUIMessageStream` の `onError` は既定で `"An error occurred."` を返す（`07-reference/01-ai-sdk-core/02-stream-text.mdx` の `onError` の説明）。固定の文はこれか明示の関数で決める。6.5 のログは課題 C2 を参照。段 2 の `CallFailedError` は `generateText` 用で、ストリームの途中の失敗には使えない |
| 7 Ollama（7.1〜7.7） | 🔧 | Ollama の接続先と生成は `scripts/hello.ts` の中に直書き（`OLLAMA_BASE_URL` と `createOpenAICompatible(...)(MODEL_ID)`、[hello.ts:13-22](../../scripts/hello.ts#L13-L22)）。7.2 は 1 か所への集約を求めるので、`src/lib/ai/` の 1 ファイルへ移し、hello とルートの両方から使う。7.6 の開発サーバーのタスクは `mise.toml` に無い（`package.json` の `dev` スクリプトだけ）。7.7 は `hello-task.test.ts` の「verify・security・フック・CI から届かない」検査の形を流用できる |
| 8 合格判定テスト（8.1〜8.10） | 🔧 | 基盤はある: Vitest のネットワークガード、`server-only` の alias（`vitest.config.ts`）、E2E の `fixtures.ts`（他オリジンを遮断）、実行 0 件で落ちるレポーター。不足: (a) 8.4 の「完了前の表示」と「Stop 後に増えない」を `page.route` で作れない（課題 C4）、(b) `@smoke` 以外の E2E を実行する経路が無い（`mise run e2e` は `--grep @smoke` 固定、CI は `mise run verify` だけ。課題 C5）、(c) 段 1 の検査が `placeholder.smoke.spec.ts` と `Total: 2 tests in 2 files` を直書き（[gate-self-check.test.ts:70-73](../../tests/unit/gate-self-check.test.ts#L70-L73)）、`repo-policy.test.ts` の `placeholder page` 節が `page.tsx` を対象にしている |
| 9 解説（9.1〜9.8） | 🆕 | `docs/stages/` は段 1・段 2 の 2 本。`docs-structure.test.ts` が命名（`<n>-<slug>.md`）を検査済みなので、新しい解説はそれに合わせるだけでよい。9.6 の「パスが実在する」検査は段 2 の解説の検査の形を確認して流用する |
| 10 依存と統治文書（10.1〜10.8） | 🔧 | exact pin は `repo-policy.test.ts` の検査がそのまま効く。24 時間の待ちは `pnpm-workspace.yaml` の `minimumReleaseAge: 1440`。`strictDepBuilds: true` なので、Tailwind v4 の依存（`@tailwindcss/oxide`、`lightningcss` など）が install スクリプトを持つ場合は `allowBuilds` に理由つきで書かないと install が落ちる（課題 C7）。10.4（shadcn/ui を含まない）と 10.2（宣言外の依存を含まない）を守らせる検査はまだ無い。AGENTS.md と steering の状態注記は段 2 の時点のまま |

## 統合上の課題

- **C1 strict スキーマと `useChat` が送る実際の形（2.3・2.6 と 3.4・5.2 の衝突のおそれ）**: `streamText` が出す
  UI message stream は、アシスタントのメッセージに `step-start` の部品を入れることがある。2 回目以降の送信（3.4）では
  そのメッセージが履歴として戻ってくるので、2.6 を「`text` 以外の部品はすべて 400」と読むと、正常な複数ターンが
  拒否される。Stop のあとのテキスト部品は `state: "streaming"` のまま残る可能性もある。plan で (a) 実際に送られる
  部品と項目を実測し、(b) 許す部品（`text` と、内容を持たない `step-start` など）を列挙し、(c) その解釈を 2.6 の
  範囲として Clarifications に記録する必要がある。逆に、ストリームの側で `step-start` を送らない設定があるなら
  それも選択肢になる。
- **C2 `streamText` の既定のエラー出力（6.5）**: `streamText` は `onError` を渡さないと、エラーをそのままコンソールに
  出す実装がありうる。`APICallError` は要求の本文（`requestBodyValues`: メッセージと system 文）を持つので、既定の
  ままだと 6.5 に反する。`onError` を明示して、失敗の種類（エラーの `name` など）だけを出す必要がある。実際の既定の
  動きは実行して research.md に記録する。
- **C3 中断の伝わり方（4.4・4.5）**: ユニットテストでは `AbortController` を渡して確かめられるが、`next dev` の
  ルートで `request.signal` がブラウザの切断で発火するかは、Next.js の canary で手動確認が要る（7.4 と同じ手動確認の
  枠で記録できる）。発火しない場合、4.4 はルートが signal を渡すことまでを保証し、実際に止まるかは環境しだいになる。
- **C4 E2E の SSE モックで「途中」を作れない（8.3・8.4）**: Playwright 1.65.1 の `route.fulfill` の `body` は
  `string | Buffer` で（`playwright-core/types/types.d.ts`）、応答を一度に返す。ストリームを開いたまま断片を少しずつ
  送ることも、「さらに送れる状態」で保留することもできない。`page.route` だけでは 8.4 の (1)「完了前の表示」と
  (2)「Stop 後に増えない」を確かめられない。spec の用語集は SSE モックを `page.route` の仕組みと定義しているので、
  plan で手段を決め、`page.route` 以外を使うなら Clarifications に記録する。選択肢は「実装方針の選択肢」の E1〜E3。
- **C5 `@smoke` 以外の E2E の実行経路（8.5）**: `verify` は 6 つの検査だけを持つことを
  `verify-offline-contract.test.ts` が検査している。`@smoke` 以外の E2E を `verify` に入れるとこの契約と pre-push の
  予算（D5）を崩す。CI の `verify` ジョブに別のステップ（新しい mise タスク）を足すのが自然だが、
  `hooks-config.test.ts` が `ci.yml` の手順を検査しているので、その検査も合わせて更新する。CI ジョブの追加ではなく
  既存ジョブのステップ追加なので、原則 10 の「新しい CI ジョブ」には当たらないと読めるが、plan に明記する。
- **C6 画面の言語と `lang`**: `layout.tsx` は `<html lang="ja">`、画面の文言は英語（spec「前提」）。スクリーン
  リーダーが英語の文言を日本語の読みで読む。`lang` を `en` にするか、チャット画面の要素に `lang="en"` を付けるかを
  plan で決める（NFR アクセシビリティ）。段 1 の検査が `lang` を固定していないかも確認する。
- **C7 Tailwind v4 の install スクリプト**: `strictDepBuilds: true` と `allowBuilds` の運用（段 1）では、install
  スクリプトを持つ依存は明示の許可か拒否が要る。Tailwind v4 のネイティブ部分（`@tailwindcss/oxide`、`lightningcss`）
  は optional の platform パッケージで配る形なので不要かもしれないが、実インストールで確かめる。`postcss.config.mjs`
  の追加と、Biome・`tsconfig.json` の `include` への影響も見る。
- **C8 hello の Ollama 生成を移すときの段 2 の検査**: `hello-task.test.ts` は `scripts/hello.ts` を構文木で読み、
  `MODEL_ID` や `PULL_COMMAND` の定義、`explain()` の出力が許された値だけでできていることを検査する
  （「検査対象が見つからないソースを拒否する」ケースもある）。生成を `src/lib/ai/` へ移すと、hello に残す定数と
  検査の期待を合わせて見直す必要がある。移す先のモジュールは Node の型除去で読まれるので、消せる構文だけ、
  相対 import は `.ts` 拡張子つき、`@/` の alias は使えない。
- **C9 `cacheComponents: true`**: `next.config.ts` で有効。ルートハンドラの POST は動的で影響しないはずだが、
  ページが `"use client"` の部品を含むときのプリレンダーの扱いを同梱文書（`node_modules/next/dist/docs/`）で確認する。
- **C10 将来の段との置き場の関係**: steering は「プロバイダ生成は `model.ts` に集約（段 6）」と書く。段 3 で
  Ollama の生成を 1 か所にまとめる置き場（7.2）を `model.ts` にするか、`ollama.ts` などにして段 6 で `model.ts`
  に吸収するかで、段 6 の差分の大きさが変わる。

## 実装方針の選択肢

### 全体の置き方

| 方針 | 内容 | 費用 | リスク |
|------|------|------|--------|
| A 既存を拡張 | `basics.ts` に `streamText` の関数を足し、hello はそのまま | 低 | 1 ファイル 1 概念（AGENTS.md）に反する。段 2 の import 検査（`basics.ts` は `server-only` と `ai` だけ）を壊す |
| B 新規だけ | `src/lib/ai/` に新しいストリーミングのモジュールを作り、ルートの中で Ollama を生成する | 中 | 7.2（Ollama の生成を 1 か所）を満たせず、hello と重複する |
| C 混合（推奨の候補） | 新しいストリーミングのモジュール（例: `chat.ts`）と、Ollama の接続先と生成を持つモジュール（例: `ollama.ts`）を作り、hello をそれに切り替える。要求のスキーマはルートの境界の近く（ストリーミングのモジュールか、専用のファイル）に置く | 中 | hello の段 2 の検査の更新（C8）。置き場の名前が段 6 の `model.ts` と関係する（C10） |

### E2E で「途中」と「保留」を作る手段（C4）

| 手段 | 内容 | 長所 | 短所 |
|------|------|------|------|
| E1 ブラウザ内の `fetch` 差し替え | `page.addInitScript` で `/api/chat` への `fetch` だけを差し替え、テストが `page.evaluate` で断片を 1 つずつ流す `ReadableStream` を返す | 断片の順序と保留をテストが完全に握れる。固定時間の待ちが要らない。ネットワークガードに触れない | 用語集の「`page.route` の仕組み」と違う。アプリの `fetch` の呼び方（`DefaultChatTransport` が `globalThis.fetch` を使うか）に依存する |
| E2 `page.route` と E1 の併用 | 一度に返してよい場合（400・500、完了まで一括、複数ターンの要求の記録）は `page.route`、途中と保留が要る `@smoke` だけ E1 | 用語集の定義を大部分で守れる | モックの仕組みが 2 つになる |
| E3 テスト用のストリーミングサーバー | 別ポートの小さな HTTP サーバーが断片を少しずつ送り、`page.route` で転送する | ブラウザの `fetch` に手を入れない | 転送が本当にストリームのまま届くかが不確か。プロセス管理とポートの衝突、ネットワークガードの許可先が増える |

`page.route` で全体を一度に返すだけでは 8.4 を満たせないので、どの手段でも spec の用語集か 8.3 の解釈を
Clarifications に残す必要がある。

## plan で調べること

research.md の Evidence に、同梱文書の確認と実インストール・実行の結果で残す（10.5）。

1. `@ai-sdk/react` の版のうち、`ai` 7.0.183 と組み合わせられ、公開から 24 時間以上たったもの。peer の範囲。
2. `DefaultChatTransport` が送る要求の本文と、メッセージ・部品の全項目（送信・再生成・Stop 後・エラー後）（C1）。
3. `streamText` → `toUIMessageStream` → `createUIMessageStreamResponse` の SSE の形（部品の種類、`start-step` の
   有無、完了とエラーの印）と、`onError` で固定の文を入れる方法、`streamText` 自体の既定のエラー出力（C2）。
4. `ai/test` の `MockLanguageModelV4` と `simulateReadableStream` で断片を流し、途中で中断を受ける書き方。中断後に
   続きを送らないことの確かめ方（4.5）。
5. `regenerate()` の振る舞い（最後が利用者のとき、Stop・エラーで終わったとき）と、`status` の遷移（3.6・4.3・5.4）。
6. `next dev`（Next.js 16.5 canary）のルートハンドラで `request.signal` が切断で発火するか（C3）。
7. E2E の手段 E1〜E3 の実現性（C4）。とくに E1 で `DefaultChatTransport` の `fetch` を差し替えられるか。
8. Tailwind CSS v4 を Next.js 16.5 canary（Turbopack）に組み込む手順と依存（`tailwindcss`、`@tailwindcss/postcss`
   など）、install スクリプトの有無（C7）。`node_modules/next/dist/docs/01-app/01-getting-started/11-css.md`。
9. `cacheComponents: true` のもとでの `"use client"` の部品とルートハンドラの扱い（C9）。
