# 003-streaming-ui — Plan Review (adversarial, round 1)

- 対象: `specs/003-streaming-ui/plan.md`（research.md、gap-analysis.md、spec.md の Clarifications を含む）
- レビュアー: Claude（Codex が使えないため、クロスレビューの代替。作成者と同じモデルファミリーである点に注意）
- 日付: 2026-11-28
- 根拠: 同梱の `node_modules/ai/dist/index.js`、`index-D1zb0Eh5.d.ts`（`ai` 7.0.183）、`node_modules/ai/docs/`、
  `node_modules/next/dist/docs/`、リポジトリの既存のテストと設定。`@ai-sdk/react` は未インストールなので、`ai` の
  `AbstractChat` / `HttpChatTransport` から推論した
- 前回までのレビュー: 003 のレビューはこれが初回（`.sdd/reviews/` に 003 のファイルはない）

## リスクトリガーへの回答

- **新しい依存（`@ai-sdk/react`、`tailwindcss`、`@tailwindcss/turbopack`）**: 確認済み。C1 の表で理由つきで宣言されて
  おり、Tailwind の手順は `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md:28-94` と一致する。
  `next/types/global.d.ts:45` に `declare module '*.css' {}` があるので、`layout.tsx` の CSS の import が typecheck で
  落ちることもない。依存についての指摘はない（`@ai-sdk/mcp` が推移的に入ることは記録済み）。
- **新しい HTTP の境界（`POST /api/chat`）**: 指摘あり。HIGH-3（本物のクライアントが送る形とスキーマを突き合わせる
  テストがない）、MEDIUM-1（エラーコードの優先順を Zod で実装できない／自己矛盾）、HIGH-1（E2E のサーバー側に
  ガードがない）。
- **plan 時の 2 つの Clarifications**: 指摘あり。HIGH-2（憲章の Additional Constraints とぶつかる）、MEDIUM-4
  （承認済みの要件を design の承認で変えている。2.6 を文字どおり守る代替案が見落とされている）。

## 確認できた主張（強み）

- `createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) })`:
  `04-ai-sdk-ui/02-chatbot.mdx` の route の例と一致する。
- `convertToModelMessages` は非同期: `index-D1zb0Eh5.d.ts:6848` の戻り値は `Promise<ModelMessage[]>`。
- `streamText` は `onError` がないと `console.error(error)` する: `index.js:5355-5357`。`onError` を渡すと既定の出力は
  使われない（`onErrorArg ?? ...`）。
- `regenerate()` の切り詰め方: `index.js:18146-18160`（`slice(0, role === "assistant" ? i : i + 1)`、
  `trigger: "regenerate-message"`、`messageId` は undefined）。
- `stop()` → `status: "ready"`、error なし: `index.js:18269-18284` と `makeRequestImpl` の `isAbort` の分岐。
  `experimental_queue = false` が既定（`index.js:18032`）なので、stop が立てる `isQueuePaused` は送信を妨げない。
- `HttpChatTransport` は要求のたびに `(this.fetch ?? globalThis.fetch)` を読む: `index.js:17944`。本文は
  `{ ...body, id, messages, trigger, messageId }`（`index.js:17935-17942`）。
- `useChat` の中断は、本文の reader を cancel する: `consumeStream` の `cancelOnAbort`（`index.js:4207-4211`）。
- `providerMetadata` を拒否するのは妥当: `convertToModelMessages` はテキスト部品の `providerMetadata` を
  `providerOptions` に写す。ブラウザがプロバイダへの指定を注入できる経路になる。

## Critique

### [HIGH] E2E のサーバー側にガードがなく、モックが外れた `/api/chat` は本物のルートと Ollama に届く（7.7、8.3、8.8）
**Location**: plan.md C8 / ADR-7 / ADR-8、`tests/e2e/fixtures.ts`、`playwright.config.ts` の `webServer`
**Issue**: E2E のサーバーは本物の `next dev` で、`/api/chat` は本物の `route.ts`（`createOllamaModel()`）につながっているが、ネットワークガードは同じオリジンへの要求を素通しする。そのため、モックの当たらない要求は 1 件でも Ollama を呼べてしまい、どのテストもそれを検出しない。
**Evidence**: `tests/e2e/fixtures.ts`: `if (allowedOrigin !== undefined && originOf(url) === allowedOrigin) { await route.fallback(); return; }`。spec 7.7「THE verify タスク、security タスク、lefthook のフック、CI SHALL Ollama に接続しない」。8.8「接続できる状態と同じ合否を返す」。plan C8 の 7.7 の検査は「`dev` と Ollama が `verify`・`security`・フック・CI から届かない」を静的に見るだけで、CI の `e2e:all`（と `verify` の `e2e`）が起動する `next dev` の中の本物のルートは見ない。
**Confidence**: high
**Proof**: 段 3 の実装のあと、`chat.spec.ts` の 6.1 / 6.2 のテストから `routeChat(...)` の行を消す。CI（Ollama なし）では、本物のルートが同じ定型のエラー文（`CHAT_STREAM_ERROR_TEXT`）を返すので、テストは緑のまま。`ollama serve` が動いている開発機で `mise run e2e` を実行すると、同じテストが本物のモデルを呼ぶ（合否が環境に左右される。8.8 違反）。
**Fix**: `tests/e2e/fixtures.ts` のガードで、context のルートに届いた同じオリジンの `/api/chat`（パスの前方一致）を違反として abort し、記録する。`page.route` が先に応答するので、モック済みの要求はガードに届かず、fetch を包む方式はそもそもネットワークに出ない。これを確かめる gate の自己検査 fixture（モックなしで `/api/chat` を叩くと teardown で落ちる）を `gate-self-check.test.ts` に足す。あわせて、各 E2E は自分のモックが要求を受けたこと（`routeChat` の記録件数、`waitForRequest`）を必ず assert する。8.8 と 7.7 の検証の欄に、このガードを名指しで書く。

### [HIGH] 「SSE モック」の読み替えが憲章の Additional Constraints と steering にぶつかるのに、憲章の側の扱いを決めていない
**Location**: spec.md Clarifications「Session 2026-11-28（plan 時）」の 2 問目、plan.md ADR-7、Constitution Compliance 表
**Issue**: plan は、ページの `fetch` を包む方式を spec の Clarification（用語集の読み替え）だけで認めている。しかし憲章と tech.md は、E2E のモックを `page.route` と定めており、憲章の Governance は、spec と憲章が食い違うときにどちらを改めるかを明示して両方を同じ変更で更新することを求めている。
**Evidence**: 憲章 Additional Constraints「**テストのモック**: … E2E は Playwright `page.route` による UI message stream（SSE）のモックを使う」。`.sdd/steering/tech.md` Conventions「E2E は Playwright `page.route` で UI message stream（SSE）をモックする」。憲章 Governance「spec と本憲章が矛盾する場合は、spec を改訂するか本憲章を改正するかを明示的に決め、両者を同じ変更で更新する」。plan の Compliance 表は原則 3 を ✅ にしているだけで、この節に触れていない。
**Confidence**: high（文言が食い違うこと）。medium（これを MUST の違反とみなすか。この節は MUST の形では書かれていない）
**Proof**: `grep -n "page.route" .sdd/memory/constitution.md .sdd/steering/tech.md specs/000-development-plan/plan.md`
**Fix**: (a) 憲章の改正（PATCH か MINOR。Sync Impact Report と改訂履歴を付ける）と tech.md の Testing の規約の更新を、この段の成果物に加えて File Structure Plan と C10 に載せるか、(b) `page.route` だけで 8.4 を確かめる手段がないことを示したうえで、人間の判断として明示的に承認を受ける。Compliance 表に Additional Constraints の行を足す。

### [HIGH] 本物の `useChat` / `AbstractChat` が送る要求を strict なスキーマに通すテストがなく、2 ターン目と再生成が 400 になってもゲートは緑のまま
**Location**: plan.md C8（`chat-request.test.ts`）、ADR-3、Risks R2
**Issue**: strict なスキーマは、SDK が組み立てるメッセージの形を正確に写したものだが、受け付けのテスト（2.1、3.4、5.2）は I-4 の観察から手で書いた本文を使う予定で、E2E の `routeChat` はサーバーのスキーマを通らない。SDK がアシスタントのメッセージに項目を足したとき（Ollama からの `providerMetadata` や `citations`、パッチ版で増える項目）に会話が壊れても、どのテストも落ちない。
**Evidence**: `index-D1zb0Eh5.d.ts:2164-2180` の `TextUIPart` は `citations?`、`state?`、`providerMetadata?` を持つ。`index.js:3351`「`if (chunk.citations != null) textPart.citations = chunk.citations;`」（text-end の処理）。plan の Risks は `providerMetadata` しか挙げていない（R2）。adversarial-review の Zero-Tolerance「Tautological tests: expected values copied from the implementation's observed output」。
**Confidence**: high
**Proof**: `chat-request.test.ts` の受け付けの本文は、I-4 の実測の出力を写したものになる。SDK の `processUIMessageStream` の text-start でテキスト部品に新しい項目を足す変更（週次の `build(deps):` で起こりうる）をしても、ユニットも E2E も緑のままになる。
**Fix**: 往復のユニットテストを足す。`ai` の `AbstractChat`（`index.js:18028`、最小の `ChatState` の実装を添える）に `DefaultChatTransport({ fetch: (url, init) => handleChatRequest(new Request(url, init), mockModel) })` を渡し、プロセスの中だけで、送信 → 完了 → 2 回目の送信 → ストリームの途中の Stop → 再生成 → ストリームの error → 再生成をたどる。どの要求も 200 になることを assert する。Risks に `citations`（とテキスト部品の項目全般）を足し、7.4 の手動確認の対象にする。

### [MEDIUM] ADR-4 のエラーコードの優先順は、Zod の issue を写すだけでは実装できず、plan 自身の Error Handling とも食い違う
**Location**: plan.md「Interfaces / Contracts」の `chat-request.ts` の注記、ADR-4、「Error Handling & Edge Cases」
**Issue**: 優先順では `unknown-key` が `unsupported-part` より前、`invalid-shape` が `invalid-role` と `invalid-history` より前に来る。この順で決めると、ファイルの部品（`{type:"file", mediaType, url}`）には text 部品のスキーマにないキーがあるので `unknown-key` になるが、Error Handling は `unsupported-part` としている。
**Evidence**: plan「`invalid-json` → `unknown-key` → `invalid-shape` → `invalid-role` → `unsupported-part` → `invalid-history` → `empty-text` の順で最初の 1 つ」。Error Handling「`file`・`tool-*`・`reasoning` などの部品 … → 400 `unsupported-part`」「`messages` が空 … → 400 `invalid-history`」。Zod で `z.array(...).min(1)` にすると `too_small`（形の誤り）になり、`role` で判別する union は判別子が合わないとキーを検査しない。そのため、`{role:"system", content:"x"}` の判定は実装の書き方しだいで `invalid-role` にも `unknown-key` にもなる。
**Confidence**: high
**Proof**: 入力 `{"id":"c","trigger":"submit-message","messages":[{"id":"m","role":"user","parts":[{"type":"file","mediaType":"image/png","url":"data:,"}]}]}` について、規則を順に当てはめると、ADR-4 では `unknown-key`、Error Handling では `unsupported-part` になる。
**Fix**: 段階ごとの判定の手順を書く（JSON → 本文のキー → 各メッセージの `role` → 各部品の `type`（`role` と組み合わせて）→ 部品のキー → 型 → 履歴 → テキスト）。そのうえで、要件から導いた入力と期待するコードの表（10 行以上。上のファイルの部品、system と余分なキー、`messages: []`、`parts: []`、`metadata: null`、利用者の `step-start` を含める）を plan に載せ、テストの期待値の根拠にする。

### [MEDIUM] 8.4 (2) の「Stop のあと増えない」を、モックの振る舞いでなくアプリの振る舞いとして確かめる設計になっていない
**Location**: plan.md ADR-7 (b)、「Interfaces / Contracts」の `StreamingChatControl`
**Issue**: ADR-7 では、包んだ `fetch` が「発火のあとに押し込まれて捨てた断片の数を記録する」。これでは、包んだ側が signal を見て自分で捨てているとも読めるので、その場合「画面が増えない」を保証するのはモックで、アプリではない。否定の assert をどの時点で行うか（同期点）も決まっていない。
**Evidence**: spec 8.4「(2) Stop を押したあと、SSE モックがさらに断片を送れる状態でも画面のテキストが増えない」。NFR「固定時間の待ち … で同期せず」。`useChat` 側の止める仕組みは `consumeStream` の `reader.cancel()`（`index.js:4207-4211`）と、`write` の `if (response.abortController.signal.aborted) return`。
**Confidence**: medium
**Proof**: 包んだ `fetch` が `init.signal.aborted` を見て `push` を捨てる実装にしてから、`chat.tsx` の Stop で `stop()` を呼んだあとも描画を続けるように壊す（たとえば `messages` でなく、自前で持つ累積の文字列を描くようにする）。それでも smoke は緑のまま。
**Fix**: 契約として書く。包んだ `fetch` は配信を決めるときに signal を見てはならず、`push` は `ReadableStream` の `cancel` のコールバック（消費する側が起こす）が来るまで無条件に enqueue する。テストの順序は、断片 1 を push → 表示を待つ → Stop を押す → 正の状態（Stop が無効、Send が有効）を待つ → `wasAborted()` が true → 断片 2 を push（戻り値を記録）→ テキストが断片 1 とちょうど同じことを assert、とする。非空虚の確認では、Stop を空の処理にしたときにテストが落ちることも記録する。

### [MEDIUM] 「応答中」の状態を確かめる E2E（3.6、3.7、4.1、5.1、5.3）が、一度に応答する `routeChat` に割り当てられている
**Location**: plan.md C8（`chat.spec.ts`）、ADR-7 (a)
**Issue**: `route.fulfill` は本文を一度に返すので、`submitted` / `streaming` は一瞬で終わる。そのため「応答中は Send が無効」「`Generating…` が見える」「Stop が有効」「Regenerate が無効」は、assert が間に合うかどうかが毎回変わる。5.3 の「3.2 と同じくテキストの断片が届いた分から表示する」は、一括の応答では原理的に示せない。
**Evidence**: ADR-7「(a) `routeChat` … 8.5 の E2E」「`@smoke` の 1 本（8.4）は (b) を使う」。research.md I-8「`page.route` だけでは、ストリームを開いたまま断片を 1 つずつ送ることも、送らずに保留することもできない」。spec 5.3。
**Confidence**: high
**Proof**: `routeChat` で 3.6 を書くと、送信のすぐあとの `expect(send).toBeDisabled()` が、応答が先に終わったときに失敗するか、assert の前にすでに `ready` に戻っている。
**Fix**: 応答中の状態と 5.3 を確かめるテストは `installStreamingChat`（または、テストが握る deferred を待ってから fulfill する route の handler）を使うと plan に書き、要件ごとに使う仕組みを C8 の表に書く。

### [MEDIUM] plan 時の Clarifications は承認済みの要件を変えているのに「design の承認で確定」としており、2.6 を文字どおり守る代替案も見落とされている
**Location**: spec.md「Session 2026-11-28（plan 時。design の承認で確定）」、plan.md「spec への追記」、ADR-3 の Alternatives
**Issue**: `spec.json` は `requirements.approved: true` なのに、plan が 2.6 の範囲と 8.3 / 用語集の意味を変え、それを design の承認で確定させるとしている。2.6 の `step-start` については、UI message stream から `start-step` の chunk を取り除けば、2.6 を文字どおり守れる。
**Evidence**: 憲章 原則 11「受け入れ基準の事後緩和を禁ずる」「要件・設計・タスクの各フェーズは人間が承認する」。spec 2.6「テキスト以外の種類の部品（ファイル、ツールなど）がある場合 … 400」（`step-start` はテキストではない部品）。`index.js:3653-3655` の `case "start-step": state.message.parts.push({ type: "step-start" }); break;` は部品を足すだけで、ほかの処理はこれに依存しない。ADR-3 が代替案を退けた理由は「`start-step` を消す設定は見当たらない」だけで、`TransformStream` での除去は検討していない。
**Confidence**: medium（chunk を除いた場合の副作用は実測していない）
**Proof**: `toUIMessageStream({ stream: result.stream }).pipeThrough(new TransformStream({ transform(c, ctl) { if (c.type !== "start-step") ctl.enqueue(c); } }))` を `readUIMessageStream` で読み、組み立てられたアシスタントのメッセージに `step-start` がないことを確かめる。
**Fix**: 2 つの Clarification を要件の変更として扱い、人間に明示的に要件の再承認を求める（`spec.json` の requirements の承認を戻すか、承認の記録を別に残す）。ADR-3 の Alternatives に chunk の除去を足して比べ、採らないならその理由（学習者の読みやすさなど）を書く。

### [MEDIUM] 6.4 の接続の失敗のユニットテストが、SDK の既定の再試行（数秒の待ち）にかかり、NFR の「1 件 1 秒以内」と衝突する
**Location**: plan.md C4 の Does NOT own「再試行の設定の変更（SDK の既定のまま）」、C8 `chat-stream.test.ts`（6.4、6.5）
**Issue**: `streamChat` は `maxRetries` を渡さない（既定は 2）。そのため、モックが再試行できる `APICallError`（接続の失敗を表す典型の形）を投げると、`streamText` は指数的な待ちのあとで再試行し、テストが数秒かかるか、偽のタイマーが要る。plan はどちらとも決めていない。
**Evidence**: `scripts/hello.ts`「Retrying a refused connection takes about 6 seconds before the message below appears.」。spec NFR「モックだけを使う段 3 のユニットテストは 1 件あたり 1 秒以内」。
**Confidence**: medium
**Proof**: `doStream` が `new APICallError({ ..., isRetryable: true })` を投げる `MockLanguageModelV4` を `streamChat` に渡し、`await response.text()` にかかる時間を測る。
**Fix**: 6.4 と 6.5 の内容の検査には再試行できないエラーを使うと plan に書く。再試行できるエラーの経路も確かめるなら、`vi.useFakeTimers` で進める方法と、再試行のあとのエラー名（`AI_RetryError`）がログに出る形を決める。

### [LOW] Requirements Traceability に「どう検証するか」の欄がなく、いくつかの要件は確かめ方が曖昧
**Location**: plan.md「Requirements Traceability」
**Issue**: 表は要件を部品に結びつけるだけで、テストのパスや手動確認の記録先がない。8.8 は C8 に置かれているが、名指しされた検査がない（HIGH-1 のとおり、既存のガードではサーバー側を覆えない）。9.2〜9.5、9.8、10.7、10.8 は `docs-structure.test.ts`（9.1、9.6 だけを見る）の外にあり、誰がいつ確かめるかが書かれていない。
**Evidence**: `tests/unit/docs-structure.test.ts` が見るのは見出しの順序と `tests/` のパスの実在だけ。
**Confidence**: high
**Proof**: `grep -n "8.8\|9.2\|9.5\|10.7" specs/003-streaming-ui/plan.md` を実行すると、どれもテストの名前を伴わない。
**Fix**: 表に Verification の列を足す（テストのパス、`research.md` の R 節、`/sdd-validate-impl` での目視のいずれか）。

### [LOW] 書かれたとおりの `convertToModelMessages(options.messages)` は typecheck を通らない（`readonly` の配列）
**Location**: plan.md「`streamText` と `toUIMessageStream` へ渡すもの」の表、`StreamChatOptions.messages: readonly ChatMessage[]`、`ChatRequestResult`
**Issue**: `convertToModelMessages` の引数は変更できる `Array<Omit<UI_MESSAGE, 'id'>>` で、`readonly ChatMessage[]` は代入できない。このまま実装すると typecheck が落ちるので、型アサーションに頼る誘惑が生まれる。
**Evidence**: `index-D1zb0Eh5.d.ts:6848`「`convertToModelMessages<UI_MESSAGE extends UIMessage>(messages: Array<Omit<UI_MESSAGE, 'id'>>, ...)`」。plan「`ChatMessage` は AI SDK の `UIMessage` に代入でき … （型アサーションなし）」。
**Confidence**: high
**Proof**: `src/` に `declare const m: readonly { id: string; role: "user"; parts: { type: "text"; text: string }[] }[]; await convertToModelMessages(m);` を書いて `mise run typecheck` を実行すると TS2345 になる。
**Fix**: 契約に `await convertToModelMessages([...options.messages])` と書くか、`ChatMessage[]` を返すと決める。Zod のスキーマで `.readonly()` を使わないことも書く。

### [LOW] README のコマンドの表が、新しい `mise run dev` と `mise run e2e:all` を載せないまま古くなる
**Location**: plan.md File Structure Plan の注記「`README.md` は … 触れない」
**Issue**: README には、学習者が使うコマンドの表（`mise run hello` まで）がある。plan は AGENTS.md だけを更新し、README は更新しないので、学習者が最初に読む文書から開発サーバーのタスクが抜ける。
**Evidence**: `README.md:51-65` の「## コマンド」の表。憲章の Sync Impact Report は README のコマンドの一覧を、同期する文書として扱っている。
**Confidence**: high
**Proof**: `grep -n "mise run" README.md`
**Fix**: File Structure Plan に `README.md`（Modify: コマンドの表に 2 行を足す）を加える。

### [LOW] 「唯一の置き場」の表と steering の import の規則に、新しい `ollama.ts` が反映されない
**Location**: plan.md C10、ADR-9
**Issue**: structure.md は、プロバイダを作る処理を `model.ts` に集めるとしている。AGENTS.md の「Defined only in」の表には、Ollama の接続先と生成の行がない。plan が更新するのは状態の注記だけ。7.2 の走査テストは、文書（`specs/002-llm-call-basics/research.md:52` などに `localhost:11434` がある）を対象から外す範囲も決めていない。
**Evidence**: `.sdd/steering/structure.md`「モジュール内でプロバイダを直接生成しない（生成は `model.ts` に集約）」。AGENTS.md の Architecture の表。
**Confidence**: medium
**Proof**: `grep -rn "11434" --include=*.md .`
**Fix**: C10 に、structure.md の Single Points of Definition と Import の規則、AGENTS.md の表に `src/lib/ai/ollama.ts`（7.2 の走査で守らせる）を足すことを加える。走査の範囲を `src/`、`scripts/`、`tests/` に限ると書く。

### [LOW] 応答中の Enter キーでの送信と、ボタンの `type` が設計されていない（3.6）
**Location**: plan.md「チャット画面の要素」の表
**Issue**: 表は「送信は Enter か Send」とし、Send の無効化だけを条件にしている。form の submit の処理が `status` を見なかったり、Stop や Regenerate が既定の `type="submit"` だったりすると、応答中の Enter で `sendMessage` が呼ばれるか、Stop が押されたことになる。
**Evidence**: spec 3.6「WHILE 応答中、THE チャット画面 SHALL 新しいメッセージの送信を受け付けない」。`sendMessage` は、キューが無効なら応答中でも新しい要求を始める（`index.js` の `sendMessage` → `makeRequest`）。
**Confidence**: medium
**Proof**: 実装のあと、応答中（`installStreamingChat` で保留中）に入力欄で Enter を押し、包んだ `fetch` が 2 件目の要求を受けるかを数える。
**Fix**: submit の処理で `status` を見て止めること、Stop と Regenerate は `type="button"` にすることを書く。3.6 の E2E は Enter での送信も確かめる。

### [LOW] hello の `MODEL_ID` の由来の検査が、構文の検査から import と型に移り、弱くなる
**Location**: plan.md C8「`tests/unit/hello-task.test.ts` の許す値を `OLLAMA_MODEL_ID` に合わせる」、ADR-9
**Issue**: いまの検査は、hello の中で `MODEL_ID` が `MODEL_ALLOWLIST` だけからできていることを構文木で確かめている（`SAFE_CONSTANTS`）。許す値を `OLLAMA_MODEL_ID` に替えると、その値の由来は `ollama.ts` 側にしか残らず、構文での検査がなくなる。
**Evidence**: `tests/unit/hello-task.test.ts:433-436`「`PULL_COMMAND: ["MODEL_ID"], MODEL_ID: ["MODEL_ALLOWLIST"]`」。
**Confidence**: medium（`AllowedModelId<"ollama">` の型が大部分を補う）
**Proof**: 書き換えのあと、`ollama.ts` で `OLLAMA_MODEL_ID` を、型を満たしたまま別の式から作るようにしても、hello-task は落ちない。
**Fix**: `chat-contract.test.ts` で、`ollama.ts` の `OLLAMA_MODEL_ID` の初期化子が `MODEL_ALLOWLIST.ollama[0]` だけでできていることを構文で確かめるか、hello の `MODEL_ID` を `MODEL_ALLOWLIST` から作る形のまま残す。

### [LOW] 名前を付けない `getByRole("alert")` は、Next.js の開発時のルートアナウンサーに当たりうる（4.3、6.3）
**Location**: plan.md「チャット画面の要素」（定型のエラー文が `alert`）
**Issue**: 「エラー文を出さない」（4.3）や「消える」（6.3）を `getByRole("alert")` の件数で確かめると、`next dev` が置くルートアナウンサー（`role="alert"` を持つ要素を shadow DOM に置く）と区別できない。
**Evidence**: plan の表は名前を示しているが、否定の検査の書き方は決めていない。
**Confidence**: low（この canary 版でアナウンサーの DOM を実測していない）
**Proof**: E2E のページで `page.getByRole("alert").count()` を測る。
**Fix**: 否定の検査も `getByRole("alert", { name: "The response could not be generated." })` に限ると書く。

### [LOW] 欠けている境界の場合: テキストが空のアシスタントの部品と、`parts: []`
**Location**: plan.md の Data Model と Error Handling
**Issue**: text-start と最初の text-delta のあいだで Stop すると、アシスタントのメッセージに `text: ""` の部品が残る。スキーマはこれを受け付ける（2.7 は利用者のメッセージだけ）が、そのあとの送信と再生成で何が起こるかの検査が予定されていない。利用者のメッセージが `parts: []` のときに返すコード（`empty-text` か `invalid-shape` か）も決まっていない。
**Evidence**: `index.js:3319-3330` の text-start は `text: ""` の部品を push して `write()` する。plan の Error Handling には両方の場合がない。
**Confidence**: medium
**Proof**: HIGH-3 の往復テストで、text-start のすぐあとに Stop して 2 回目の送信をする。
**Fix**: 両方の場合を MEDIUM-1 のコードの表と往復テストに加える。

## Verdict
REQUEST_CHANGES

CRITICAL はない（plan-review の判定は GO の条件つき）。ただし tasks を作る前に、HIGH の 3 件を plan で直す。HIGH-1 と HIGH-3 はテストの設計を変える。HIGH-2 は憲章に関わる判断で、人間に渡す必要がある。

件数: CRITICAL 0 / HIGH 3 / MEDIUM 5 / LOW 8

## Hallucination Signal
forced: false
