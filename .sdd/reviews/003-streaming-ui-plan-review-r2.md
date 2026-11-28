# 003-streaming-ui — Plan Review (adversarial, round 2)

- 対象: `specs/003-streaming-ui/plan.md`、`research.md`、`spec.md`（Clarifications、用語集、8.3）、`spec.json`、
  憲章 1.1.1 の改正（`.sdd/memory/constitution.md` の未コミットの差分）、`.sdd/steering/tech.md`、
  `specs/000-development-plan/plan.md` §5
- レビュアー: Claude（Codex が使えない `ICA_OPENAI_API_KEY` なし ため、クロスレビューの代替。作成者と同じモデル
  ファミリーなので、round 1 の Fix がそのまま入ったことを「解決」とみなさず、コードで裏を取った）
- 日付: 2026-11-28
- 前回: [003-streaming-ui-plan-review.md](003-streaming-ui-plan-review.md)（round 1、CRITICAL 0 / HIGH 3 / MEDIUM 5 / LOW 8）
- 根拠: `node_modules/ai/dist/index.js` と `index-D1zb0Eh5.d.ts`（`ai` 7.0.183）、
  `node_modules/.pnpm/playwright-core@1.65.1/.../lib/coreBundle.js`、`tests/e2e/fixtures.ts`、
  `tests/fixtures/gate/e2e/playwright.fixture.config.ts`、`tests/unit/gate-self-check.test.ts`、
  スクラッチパッドで行った実験 1 件（`AbstractChat` の往復と `start-step` の除去。下記）

## リスクトリガーへの回答

- **`/sdd-remediate` のあとの再検証**: round 1 の HIGH 3 件は、どれも設計として解決した（下の表）。ただし、修正で
  入った部分に新しい問題が 2 つある。1 つは、LOW-7 の修正（否定の検査を名前つきの `alert` に限る）が、Playwright の
  名前の計算では空振りしうること（M1）。もう 1 つは、HIGH-1 の修正の自己検査が、`baseURL` のない fixture の設定では
  新しい規則を確かめないこと（M2）。
- **同じモデルファミリー**: 作成者の主張のうち 5 つは、コードか実行で確かめた（下の「確認できた主張」）。2 つは
  誤りだった（L5 `parts: []` が残る理由、L6 `finish-step` の役割）。

### 実験（スクラッチパッド、リポジトリの外）

`AbstractChat` の部分クラスと最小の `ChatState`（`status`、`error`、`messages`、`pushMessage`、`popMessage`、
`replaceMessage`、`snapshot`）、`DefaultChatTransport({ fetch: (url, init) => handle(new Request(url, init), mock) })`、
`streamText` → `toUIMessageStream` → `start-step` を捨てる `TransformStream` → `createUIMessageStreamResponse`
をつないで実行した。結果:

```
relative api status: error TypeError Failed to parse URL from /api/chat
status: ready undefined
messages: [{"parts":[{"type":"text","text":"hi"}],"id":"…","role":"user"},{"id":"…","role":"assistant","parts":[{"type":"text","text":"Hello","state":"done"}]}, …]
last body: {"id":"…","messages":[…],"trigger":"regenerate-message"}
```

- `start-step` を除くと、アシスタントのメッセージは `step-start` を持たない（ADR-3 は成り立つ）。
- 送られる本文は `{ id, messages, trigger }`。メッセージは `{ parts, id, role }` で、`metadata` は JSON に現れない
  （Data Model と一致）。
- `api` を省略すると、既定の `/api/chat` が相対の URL なので、Node の `new Request` が失敗する（L1）。

## 確認できた主張（強み）

- **`start-step` を除いても組み立ては壊れない**: `processUIMessageStream` の `case "start-step"` は
  `state.message.parts.push({ type: "step-start" })` するだけで `write()` しない（`index.js:3653-3655`）。
  `step-start` を読むのは、ツール呼び出しの段を探す `getCurrentStepParts`（`index.js:3186-3190`）、`reset-step`
  （`index.js:3657`）、`convertToModelMessages` の段の区切り（`index.js:7848`）、ツール用の
  `lastAssistantMessageIsComplete…`（`index.js:18702`、`18721`）だけ。`reset-step` はこのバンドルのどこからも送られず
  （`grep -n reset-step` はスキーマと受け手の 2 か所だけ）、段 3 はツールを使わない。回帰はない。
- **`AbstractChat` は export されていて、テストで作れる**: `index.js:19322` の export 一覧に `AbstractChat` と
  `DefaultChatTransport` がある。d.ts の `abstract class AbstractChat` に abstract のメンバーはなく、コンストラクタは
  `Omit<ChatInit, 'messages'> & { state: ChatState }`（`index-D1zb0Eh5.d.ts:7152-7154`）。`ChatState` の必須項目は
  7 つ（`:7029-7043`）。実験のとおり動く。
- **`page.route` の優先とガード**: `fixtures.ts` のガードは `context.route`。`page.route` が先に応答し、包んだ
  `fetch` はネットワークに出ず、`/api/chat` 以外は元の `fetch` に渡す。この 3 つの経路はぶつからない。
- **Stop の止め方はアプリの側にある**: `consumeStream` の `cancelOnAbort` が `reader.cancel()` を呼び
  （`index.js:4206-4211`）、`write` は `if (response.abortController.signal.aborted) return;`
  （`index.js:18538`）。MEDIUM-2 の契約（包んだ `fetch` は signal を見ない）にすれば、「増えない」を保証するのは
  アプリになる。
- **憲章の改正の Sync Impact Report**: 版の変化（1.1.0 → 1.1.1）、変更した節（Additional Constraints「テストの
  モック」）、Templates Status（tech.md、spec 000、spec 003 は済み、AGENTS.md は保留）、末尾の版と改正日
  （1.1.1、2026-11-28）は互いに合っている。
- **要件の追跡**: spec の受け入れ基準 72 件（1.1〜10.8）と、Traceability の行 72 件は 1 対 1 で一致した
  （`grep` で両方を抜き出して `diff`。差分なし）。どの行にも Component と Verification がある。

## Round-1 resolution

| # | Round-1 の指摘 | 状態 | 根拠 |
|---|----------------|------|------|
| HIGH-1 | E2E のサーバー側にガードがない | 解決（自己検査に新しい問題 M2） | ADR-11「同じオリジンの `/api/chat`（パスの前方一致）を、他のオリジンと同じく abort して記録し、teardown でテストを落とす」。plan C8「`tests/e2e/fixtures.ts` のガードは同じオリジンの `/api/chat` を違反にする」。Traceability 7.7・8.8 がガードを名指ししている |
| HIGH-2 | SSE モックの読み替えが憲章とぶつかる | 解決（版の増分に L2、履歴の順に L3） | 憲章 1.1.1「モックの手段は、Playwright の `page.route`（応答を一度に返す）か、ページの `fetch` を包んで `/api/chat` の応答だけを少しずつ流す仕組み」。tech.md の Testing と spec 000 §5 段 7 も同じ変更で更新した。Compliance 表に「Additional Constraints『テストのモック』」の行がある |
| HIGH-3 | 本物のクライアントの形とスキーマを突き合わせるテストがない | 解決（スニペットに L1） | ADR-12、plan C8 `chat-roundtrip.test.ts`「どの要求も 200 で、生成要求の履歴が `AbstractChat` の履歴と一致する」。I-13 と R2 に `citations` がある |
| MEDIUM-1 | エラーコードの優先順を Zod の issue から決められない | 一部解決（M3） | plan「判定は 7 段階を順に行い、最初に失敗した段階の値を返す」と、判定の表 16 行。ただし配列でない値、`role` の欠落、同じ段階の中の順序が決まっていない |
| MEDIUM-2 | 「Stop のあと増えない」をモックが保証してしまう | 解決（L8） | plan「包んだ `fetch` は、配信を決めるときに要求の signal を見ない。`push` は `ReadableStream` の `cancel` のコールバック … が来るまで無条件に `enqueue`」。smoke の手順と、Stop を空にしたときの非空虚の確認がある |
| MEDIUM-3 | 応答中の状態の E2E が一括の応答に割り当てられている | 解決 | plan C8 の表「3.6（Send と Enter の拒否）、3.7、4.1、4.3、5.1（応答中は無効）、5.2、5.3 … | `installStreamingChat`」 |
| MEDIUM-4 | plan 時の Clarification が承認済みの要件を変える。2.6 を守る代替案がない | 解決（2.6）、一部解決（承認の記録。L11） | spec Clarifications「**2.6 を文字どおり守る**。ストリーミング関数が UI message stream から `start-step` の部品を取り除く」。ADR-3 の Alternatives に初版の案がある。8.3 と用語集の変更は「利用者が選び、design の承認と合わせて確定する」だが、`spec.json` の requirements の承認はそのまま |
| MEDIUM-5 | 再試行の待ちが 1 秒の NFR にぶつかる | 解決 | plan C8「6.4・6.5 の内容の検査は再試行できないエラー（`isRetryable: false`）を使う。再試行のあとの失敗のログは `vi.useFakeTimers` で待ちを進めて 1 件確かめる」。R5 |
| LOW-1 | Traceability に検証の欄がない | 解決（細部に L12） | Traceability に Verification の列がある。9.2〜9.5・9.8 は「`/sdd-validate-impl` と `/sdd-ship` のレビューで本文を照合」 |
| LOW-2 | `readonly` の配列が `convertToModelMessages` に渡せない | 解決 | Data Model「`ChatMessage[]` と部品の配列は `readonly` にせず、Zod の `.readonly()` も使わない」。`StreamChatOptions.messages: ChatMessage[]` |
| LOW-3 | README のコマンドの表が古くなる | 解決 | File Structure Plan「`README.md` | Modify | コマンドの表に `mise run dev` と `mise run e2e:all` を足す」 |
| LOW-4 | 唯一の置き場の表と steering に `ollama.ts` がない | 解決（走査の範囲に L9） | C10「『Defined only in』の表への `src/lib/ai/ollama.ts`」「`structure.md` の Single Points of Definition と Import の規則への `ollama.ts`」。C8「`src/`・`scripts/`・`tests/` を走査」 |
| LOW-5 | 応答中の Enter とボタンの `type` | 解決 | C6「form の submit の処理は `status` が `ready` か `error` のときだけ `sendMessage` を呼ぶ」「Stop と Regenerate は `type="button"`」 |
| LOW-6 | hello の `MODEL_ID` の由来の検査が弱くなる | 解決 | C8「`ollama.ts` の `OLLAMA_MODEL_ID` の初期化子が `MODEL_ALLOWLIST.ollama[0]` だけでできていることを構文で確かめる」 |
| LOW-7 | 名前のない `getByRole("alert")` がルートアナウンサーに当たる | 解決したが回帰（M1） | C8「否定の検査 … は `getByRole("alert", { name: "The response could not be generated." })` に限る」 |
| LOW-8 | 空のアシスタントの部品と利用者の `parts: []` | 解決（理由の誤りに L5） | 判定の表「利用者の `parts: []` | `empty-text`」「アシスタントの `parts: []`、テキスト `""` を含む正しい履歴 | 受け付ける」 |

## Critique

### [MEDIUM] M1 名前つきの `getByRole("alert" / "status")` は内容からは名前が付かないため、4.3・6.3 の否定の検査が空振りしうる（LOW-7 の修正による回帰）
**Location**: specs/003-streaming-ui/plan.md:215-216、plan.md:445-446（UI の表の「役割と名前」）
**Issue**: Playwright は ARIA の規則どおり、`alert` と `status` には内容から名前を付けない。そのため、`aria-label` のない `<p role="alert">The response could not be generated.</p>` は `getByRole("alert", { name: … })` に一致せず、「エラー文が出ない」（4.3）と「消える」（6.3）の `toHaveCount(0)` は、表示されていても通る。
**Evidence**: `playwright-core@1.65.1/lib/coreBundle.js` の `allowsNameFromContent`: `const alwaysAllowsNameFromContent = ["button", "cell", "checkbox", "columnheader", "gridcell", "heading", "link", "menuitem", … "treeitem"].includes(role)`。`alert` と `status` はこの一覧にない。plan「否定の検査（エラー文が出ない・消える）は `getByRole("alert", { name: "The response could not be generated." })` に限る」。UI の表「`alert`、`"The response could not be generated."`」「`status`（`aria-live="polite"`）、`"Generating…"`」は、名前の出どころ（`aria-label` か内容か）を決めていない。
**Confidence**: high（Playwright の規則）。medium（実装がこの形になるか。肯定の検査も同じ locator を使えば先に落ちて気づく）
**Proof**: E2E のページで `<p role="alert">The response could not be generated.</p>` を描き、`await expect(page.getByRole("alert", { name: "The response could not be generated." })).toHaveCount(0)` が通ることを確かめる。
**Fix**: UI の表で、`alert` と `status` の名前は `aria-label`（見える文と同じ文）で付けると決める。あるいは locator を `getByRole("alert").filter({ hasText: "The response could not be generated." })` にする。どちらにしても、否定の検査と肯定の検査は同じ locator を使い、非空虚の記録（8.10）に「エラー文を常に描くと 4.3 のテストが落ちる」を加える。

### [MEDIUM] M2 ADR-11 の自己検査は、`baseURL` のない fixture の設定では新しい「同じオリジンの `/api/chat`」の規則を通らない
**Location**: specs/003-streaming-ui/plan.md:219-222、research.md:401-408（ADR-11）、tests/fixtures/gate/e2e/playwright.fixture.config.ts:3-4、tests/e2e/fixtures.ts:46-55
**Issue**: gate の自己検査が使う入れ子の Playwright の設定には `baseURL` がない。そのため、ガードはどの要求も「外部のオリジン」として止める。`unmocked-chat.fixture.ts` がこの設定のまま `/api/chat` を呼ぶと、ADR-11 の変更がなくても teardown で落ちるので、自己検査は新しい規則の回帰を検出できない。
**Evidence**: `playwright.fixture.config.ts`「It has no webServer and no baseURL」。`fixtures.ts`「Without a `baseURL` there is no allowed origin and everything is blocked.」「`if (allowedOrigin !== undefined && originOf(url) === allowedOrigin) { await route.fallback(); return; }`」。teardown の文は「Origins only」で、パスを含めない（`fixtures.ts:63-69`）。plan は「名前に `/api/chat` を含むことを確かめる」とするが、何の名前か（失敗の文か）と、その文がどの分岐から出るかを決めていない。
**Confidence**: high（設定に `baseURL` がないこと）。medium（実装が空振りの形になるか。8.9 の RED の確認で気づく可能性はある）
**Proof**: ADR-11 の変更を入れる前に、`FIXTURE_CONFIG` で `page.evaluate(() => fetch("http://127.0.0.1:<port>/api/chat", { method: "POST" }))` をする fixture を走らせる。いまのガードのままで teardown が落ち、gate-self-check (e) と同じ正規表現にも一致する。
**Fix**: fixture の中で `test.use({ baseURL: "http://127.0.0.1:<port>" })` とし、そのポートで応答するローカルのサーバーを立てる（`external-request.fixture.ts` と同じ形）。そのうえで、(1) 同じオリジンの `/api/chat` は止まり、サーバーに届かない（`hits === 0`）、(2) 同じオリジンの別のパス（`/x`）は通る（片側だけの検査にしない）、の 2 つを確かめる。失敗の文は、同じオリジンの `/api/chat` のときだけ固定のパス `/api/chat` を含むと決め（パスは固定の文字列で、トークンを含まない）、自己検査はその文を名指しする。

### [MEDIUM] M3 7 段階の判定は、配列でない値、`role` の欠落・型の違い、同じ段階の中の順序を決めていない
**Location**: specs/003-streaming-ui/plan.md:335-346、plan.md:545-546（Error Handling）
**Issue**: 段階 3 と 4 は「各メッセージ」「各部品」を調べるが、`messages` や `parts` が配列でないときの扱いは段階 5 にしかない。`role` がないときや数値のときは、段階 3 の「`role` が `user`・`assistant` か」（`invalid-role`）とも、Error Handling の「必須の項目の欠落 → `invalid-shape`」とも読める。そのため、実装しだいで 500（配列でない値を反復して `TypeError`）になるか、テストの期待値が割れる。
**Evidence**: 段階 3「各メッセージが object か / キーが `id`・`role`・`parts`・`metadata` だけか / `role` が `user`・`assistant` か」。段階 5「値の型（… `messages`・`parts` が配列 …）」。Error Handling「型の違い・必須の項目の欠落・`trigger` の未知の値 → 400 `invalid-shape`」「`role` が `user` / `assistant` 以外（`system` を含む）→ 400 `invalid-role`」。「各段階は本文全体 … について行ってから次に進む」とあるが、段階の中の 3 つの検査を、メッセージごとに順に当てるのか、検査ごとに全メッセージへ当てるのかは書かれていない（メッセージ 1 が `role: "system"`、メッセージ 2 に余分なキーがある場合、前者なら `invalid-role`、後者なら `unknown-key`）。
**Confidence**: medium
**Proof**: 判定の表に `{"id":"c","trigger":"submit-message","messages":"x"}`、`{"messages":[{"id":"m","parts":[]}]}`（`role` がない）、`{"messages":[{"id":"m","role":1,"parts":[]}]}` を当てはめると、表からも本文からも期待値が 1 つに決まらない。
**Fix**: 段階 3・4 は「配列でなければ反復せず、段階 5 に任せる」と書く。`role` は「文字列でない・欠落 → `invalid-shape`（段階 5）、文字列で `user`・`assistant` 以外 → `invalid-role`（段階 3）」のように決める。段階の中の順序（メッセージごとか検査ごとか）を 1 文で決める。判定の表に上の 3 行と、2 つの不正が別々のメッセージにある 1 行を足し、`parseChatRequest` が例外を投げずに 7 つの値のどれかを返すこと（500 にならないこと）をテストの対象にする。

### [MEDIUM] M4 6.1 の「チャットルートに接続できなかった場合」を確かめるテストがない
**Location**: specs/003-streaming-ui/plan.md:212、plan.md:459-462（`routeChat` の型）、plan.md:626（Traceability 6.1）
**Issue**: 6.1 の失敗の条件は「成功以外の状態コード」と「接続できなかった」の 2 つだが、6.1 に割り当てた `routeChat` の `respond` は `{ status, body }` しか返せない。そのため、`fetch` が reject する経路（`route.abort()`）は E2E でも往復のユニットテストでも通らない。
**Evidence**: spec 6.1「IF チャットルートが成功以外の状態コードを返した場合、またはチャットルートに接続できなかった場合」。8.5「失敗時の表示（6.1〜6.3）を確かめ」。plan「`respond: (request: RecordedChatRequest, index: number) => { status: number; body: string }`」。`makeRequestImpl` の `catch` は `TypeError` を `isDisconnect` として扱い、別の分岐を通る（`index.js:18592-18596`）。
**Confidence**: medium
**Proof**: `grep -n "route.abort\|接続できな" specs/003-streaming-ui/plan.md` の結果は 0 件。
**Fix**: `routeChat` の `respond` が `"abort"`（`route.abort("connectionrefused")` を呼ぶ）も返せるようにし、`chat.spec.ts` の 6.1 で 2 つの経路を両方確かめる。ガードの記録には残らない（page の route で応答するため）ことも書く。

### [LOW] L1 往復テストの契約のとおりに書くと、既定の相対の `api` で `new Request` が失敗する
**Location**: specs/003-streaming-ui/plan.md:192-196、research.md:417-419（ADR-12）
**Issue**: `DefaultChatTransport` の `api` の既定は `"/api/chat"` で、`fetch` にはその相対の文字列が渡る。Node の `new Request("/api/chat", init)` は URL を解析できない。
**Evidence**: `index.js:17903`「`constructor({ api = "/api/chat", …`」。実験の出力「`relative api status: error TypeError Failed to parse URL from /api/chat`」。
**Confidence**: high
**Proof**: 上の実験（`api` を省略した `TestChat` が `status: "error"` になる）。
**Fix**: 契約を `new DefaultChatTransport({ api: "http://localhost/api/chat", fetch: … })`（または `new Request(new URL(url, "http://localhost"), init)`）と書く。

### [LOW] L2 1.1.1 を PATCH とした判断は、憲章自身の版の方針では MINOR に当たりうる（利用者の判断を要する）
**Location**: .sdd/memory/constitution.md:3-12、:287-289、:302
**Issue**: 改正は、E2E のモックに 2 つ目の手段を「加える」もので、「明確化・表現修正」（PATCH）より「実質的な拡張」（MINOR）の定義に近い。
**Evidence**: 版の方針「MINOR: 原則・節の追加、または実質的な拡張。」「PATCH: 明確化・表現修正。」。Sync Impact Report「E2E の SSE のモックの手段に、ページの `fetch` を包んで `/api/chat` の応答だけを差し替える仕組みを加える。… どちらの手段も本物のルートとモデルを呼ばない、という要求は変えない（明確化）」。
**Confidence**: medium（「要求は変えない」を理由に PATCH と読む余地はある）
**Proof**: 版の方針の 3 行と Sync Impact Report の「加える」を並べて読む。
**Fix**: 利用者の判断として扱う（remediation で PATCH を選んだ。prior: user decision）。PATCH のままにするなら、Sync Impact Report に「目的（本物のルートとモデルを呼ばない）は変えず、手段の列挙を広げただけなので PATCH」と、理由を 1 文書く。

### [LOW] L3 改訂履歴の表で、1.1.1 の行が 1.0.0 と 1.1.0 のあいだにある
**Location**: .sdd/memory/constitution.md:299-303
**Issue**: 表の行が 1.0.0 → 1.1.1 → 1.1.0 の順になり、昇順でも降順でもない。
**Evidence**: `| 1.0.0 | 2026-11-22 | 初版 |` の次が `| 1.1.1 | 2026-11-28 | PATCH |`、その次が `| 1.1.0 | 2026-11-25 | MINOR |`。
**Confidence**: high
**Proof**: `sed -n 299,303p .sdd/memory/constitution.md`
**Fix**: 1.1.1 の行を 1.1.0 の行の下に移す（昇順にそろえる）。

### [LOW] L4 `fetch` を包む仕組みを、`page.route` で確かめられる要件にも割り当てている（憲章 1.1.1 の括弧書きとのずれ）
**Location**: specs/003-streaming-ui/plan.md:213、.sdd/memory/constitution.md:267-269
**Issue**: 憲章は、`fetch` を包む仕組みを「`page.route` では作れない『完了前』と『保留』を確かめるとき」の手段としている。しかし C8 の表は、一括の応答で確かめられる 6.2（途中の断片のあとの `error`）と 6.6（エラー文の役割）も `installStreamingChat` に割り当てている。
**Evidence**: 憲章「ページの `fetch` を包んで `/api/chat` の応答だけを少しずつ流す仕組み（`page.route` では作れない「完了前」と「保留」を確かめるとき）」。plan「… 6.2、6.6 | `installStreamingChat`」。
**Confidence**: low（6.2 で「エラーの前に表示された」を順序で示したいなら、少しずつ流す理由になる）
**Proof**: 6.2 の SSE（`start`、`text-start`、`text-delta`、`error`）は `route.fulfill` の 1 つの本文で返せる。
**Fix**: 6.2・6.6 を `installStreamingChat` で確かめる理由（たとえば「エラーより前に途中のテキストが表示されていたこと」を状態で示す）を表に書くか、`routeChat` に移す。

### [LOW] L5 アシスタントの `parts: []` が「最初の断片の前の Stop で残る」という理由は誤り
**Location**: specs/003-streaming-ui/plan.md:301、plan.md:550、research.md:284-285（ADR-3）
**Issue**: アシスタントのメッセージが履歴に入るのは最初の `write()`、つまり `text-start` のとき（`text: ""` の部品つき）か、`start` が `messageId` を持つときだけ。この plan の `toUIMessageStream` は `messageId` を送らないので、`text-start` の前の Stop ではアシスタントのメッセージ自体ができず、`parts: []` は本物のクライアントからは届かない。
**Evidence**: `index.js:3668-3677` の `start` は `if (shouldReset || chunk.messageId != null || chunk.messageMetadata != null) write(…)`。`index.js:4011-4014` は `…responseMessageId != null ? { messageId: responseMessageId } : {}` で、`responseMessageId` は `generateMessageId` を渡したときだけ決まる（`index.js:4097-4100`）。`text-start` は部品を push してから `write()` する（`index.js:3319-3329`）。
**Confidence**: high
**Proof**: 往復テストで `text-start` の前に `stop()` し、`chat.messages` の最後が利用者のメッセージであることを確かめる。
**Fix**: 理由を「`text-start` と最初の `text-delta` のあいだの Stop で `text: ""` が残る。`text-start` より前の Stop ではアシスタントのメッセージはできず、履歴は利用者のメッセージで終わる」に直す。`parts: []` を受け付ける理由が残らないなら拒否する（どのクライアントも送らない形は受け付けない）か、受け付ける理由を書く。往復テストの「最初の断片の前の Stop → 送信」は、利用者のメッセージが 2 件続く履歴を受け付けることの検査として残す。

### [LOW] L6 I-11 の「`finish-step` は進行中のテキスト部品の後始末に使われる」は誤り
**Location**: specs/003-streaming-ui/research.md:185-187
**Issue**: クライアントの `processUIMessageStream` で、`finish-step` は何もしない。
**Evidence**: `index.js:3656`「`case "finish-step": break;`」。進行中の部品を消すのは `reset-step`（`index.js:3657-3660`）で、これはどこからも送られない。
**Confidence**: high
**Proof**: `sed -n 3653,3660p node_modules/ai/dist/index.js`
**Fix**: 理由を「`start-step` だけを除けば 2.6 に足りる。`finish-step` はクライアントの組み立てに影響しない（`index.js:3656`）ので、変換を最小にするために残す」に直す（原則 9: 実測で確定）。

### [LOW] L7 ADR-7、spec の最初の Clarifications、AGENTS.md に「`page.route` だけ」の記述が残っている
**Location**: specs/003-streaming-ui/research.md:349、research.md:358-360、spec.md:49、AGENTS.md:121-122
**Issue**: ADR-7 は、いまも用語集を「`page.route` を使う仕組み」と定義されたものとして扱い、「読み替え」と書いている。しかし用語集と 8.3 は改正済みで、憲章も 1.1.1 になった。
**Evidence**: ADR-7「spec の用語集は SSE モックを「`page.route` を使う仕組み」と定義している。」「用語集の「SSE モック」を … と読み替え、spec の Clarifications に記録する。」。spec の最初の Clarifications「E2E は `page.route` の SSE モックを使い」。AGENTS.md「E2E tests mock `/api/chat` as a UI message stream via `page.route`.」（Sync Impact Report では ⏳）。
**Confidence**: high
**Proof**: `grep -n "page\.route" specs/003-streaming-ui/research.md specs/003-streaming-ui/spec.md AGENTS.md`
**Fix**: ADR-7 の Context と Decision の末尾を、憲章 1.1.1 と用語集の改正を指す文に直す。spec の最初の Clarifications の該当文に「（plan 時の Clarifications で 2 つの仕組みに改めた）」を添える。AGENTS.md は C10 のとおり段 3 で直す（保留のままでよいが、tasks で 1 つのタスクにする）。

### [LOW] L8 Stop のあとの `push` の戻り値はタイミングしだいで、8.4 (2)「さらに断片を送れる状態」を毎回満たすとは限らない
**Location**: specs/003-streaming-ui/plan.md:203-207、plan.md:470-471
**Issue**: `reader.cancel()` は `pipeThrough` の段を非同期にさかのぼって元の `ReadableStream` の `cancel` に届く。そのため、断片 3 の `push` は `true` のことも `false` のこともある。`false` のとき、モックは「送れる状態」ではない。
**Evidence**: spec 8.4「(2) Stop を押したあと、SSE モックがさらに断片を送れる状態でも画面のテキストが増えない」。plan「断片 3 を push（戻り値を記録）」。`push` の契約「False only after the reader cancelled the stream.」。
**Confidence**: medium
**Proof**: smoke を何回か実行して、断片 3 の `push` の戻り値を記録する。
**Fix**: どちらの戻り値でも 8.4 (2) を満たす理由（取り消しを起こすのはアプリの `reader.cancel()` で、モックは自分では止まらない）を plan に書き、research.md の R 節に実測の値を残す。合否の判定は、いまのとおりテキストの一致だけにする。

### [LOW] L9 7.2 の走査は `tests/` を含むので、検査のテスト自身が探す文字列に当たる
**Location**: specs/003-streaming-ui/plan.md:198-200
**Issue**: `chat-contract.test.ts` は `createOpenAICompatible(` と `11434` を探す文字列として持つので、`tests/` を走査すると自分自身に当たる。
**Evidence**: plan「`src/`・`scripts/`・`tests/` を走査し、`createOpenAICompatible(` と `11434` が `ollama.ts` の外にないこと」。
**Confidence**: high
**Proof**: 実装のあと、検査が `tests/unit/chat-contract.test.ts` を違反として挙げる。
**Fix**: 走査から検査のテストファイル自身を外すと plan に書く（文字列を分割して隠す回避はしない）。

### [LOW] L10 応答中の表示（`role="status"`）を条件つきで描くと、読み上げられないことがある（3.7）
**Location**: specs/003-streaming-ui/plan.md:445
**Issue**: live region は、内容が変わる前から DOM にある必要がある。「`status` が `submitted` か `streaming` のとき」だけ要素ごと描くと、多くのスクリーンリーダーは読み上げない。E2E は役割しか見ないので、この違いを検出できない。
**Evidence**: UI の表「応答中の表示 | `status`（`aria-live="polite"`）、`"Generating…"` | `status` が `submitted` か `streaming` のとき（3.7）」。spec 3.7「支援技術（スクリーンリーダー）にも伝わる形で示す」。
**Confidence**: medium
**Proof**: なし（支援技術での実測が要る）。
**Fix**: `role="status"` の要素は常に描き、応答中だけ文を入れると書く。E2E は、応答の前に要素があり（空）、応答中に文が入ることを確かめる。

### [LOW] L11 要件の変更（用語集と 8.3）の承認が `spec.json` に記録されていない（prior: MEDIUM-4、一部解決）
**Location**: specs/003-streaming-ui/spec.json:8-11、spec.md:62-68
**Issue**: spec は、8.3 と用語集の変更を「design の承認と合わせて確定する」としているが、`spec.json` の requirements の承認は `true` のままで、変更の記録も日時の更新もない（`updated_at` は 07:04:54Z、spec.md の更新はそのあと）。
**Evidence**: `"requirements": { "generated": true, "approved": true }`。spec「要件の変更として利用者が選び、design の承認と合わせて確定する」。憲章 原則 11「各 spec の要件・設計・タスクの各フェーズは**人間が承認**する」。
**Confidence**: medium（利用者が remediation で選んだので、人間の判断はある。足りないのは記録）
**Proof**: `cat specs/003-streaming-ui/spec.json`
**Fix**: design の承認のとき、要件の変更も承認したことを `spec.json`（またはそれを置き換える記録）に残す。

### [LOW] L12 Traceability の Verification のうち 2 行が、C8 にない検査や段 3 を見ない検査を挙げている
**Location**: specs/003-streaming-ui/plan.md:593、plan.md:663、plan.md:197-202
**Issue**: 1.1 の「`chat-contract.test.ts`（プロバイダの import がない）」は C8 の `chat-contract.test.ts` の検査の一覧にない。10.7 の「`repo-policy.test.ts`（AGENTS.md の既存の検査）」は Next.js の管理ブロックの不在などを見る検査で、段 3 の更新（Current state、コマンド表）は確かめない。
**Evidence**: Traceability「1.1 | C4 | … `tests/unit/chat-contract.test.ts`（プロバイダの import がない）」。C8 の `chat-contract.test.ts` は `server-only`、ルートの形、Ollama の 1 か所定義、タスク、7.7、CI、`"use client"` だけを挙げる。`repo-policy.test.ts:370-380` は「stops next dev from rewriting AGENTS.md」「keeps no managed Next.js block in AGENTS.md」。
**Confidence**: medium
**Proof**: `sed -n 197,202p specs/003-streaming-ui/plan.md`、`sed -n 370,385p tests/unit/repo-policy.test.ts`
**Fix**: C8 の `chat-contract.test.ts` に「`chat.ts`・`chat-request.ts` がプロバイダのパッケージを import しない（1.1）」を足す。10.7 の Verification は「`/sdd-ship` での照合」だけにする。

### [LOW] L13 E2E のモックが流す SSE の形を、本物の `streamChat` の出力に合わせると決めていない
**Location**: specs/003-streaming-ui/plan.md:478-479（`sseReply`）、plan.md:470-471（`push`）
**Issue**: `sseReply` と `push` に渡す部品の並びが決まっていない。`start-step` を含めると、画面の履歴が本物と違う形（`step-start` つき）になり、E2E は本物では起こらない状態で緑になる。
**Evidence**: plan「`sseReply` … SSE text for a complete reply made of the given text deltas (start … finish, [DONE])」。ADR-3 は本物の出力から `start-step` を除く。
**Confidence**: low（E2E はサーバーのスキーマを通らないので、合否には響きにくい）
**Proof**: なし。
**Fix**: `sseReply` の部品の並びを、I-11 の実測（`start` → `text-start` → `text-delta`… → `text-end` → `finish` → `[DONE]`）と同じにすると書く。

## Verdict
APPROVE_WITH_NOTES

plan-review の判定は **GO**。CRITICAL と HIGH はない。round 1 の HIGH 3 件は設計として解決し、`start-step` の除去と
`AbstractChat` の往復は、コードと実験で成り立つことを確かめた。`/sdd-tasks` の前か、tasks の受け入れ条件として、
MEDIUM の 4 件を plan に反映する。M1 と M2 は、round 1 の修正が新しく持ち込んだテストの空振りのおそれ。M3 と M4 は、
期待値と要件の経路の抜け。L2（PATCH か MINOR か）は利用者の判断を要する。

件数: CRITICAL 0 / HIGH 0 / MEDIUM 4 / LOW 13

## Hallucination Signal
forced: false
