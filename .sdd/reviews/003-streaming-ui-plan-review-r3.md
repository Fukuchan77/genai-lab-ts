# 003-streaming-ui — Plan Review (adversarial, round 3 / final re-verification)

- 対象: `specs/003-streaming-ui/plan.md`、`research.md`、`.sdd/memory/constitution.md`（改訂履歴の表）、参照として
  `spec.md`（2.x、3.7、4.3、6.1〜6.6、8.4〜8.10、NFR）
- レビュアー: Claude（Codex が使えないためのクロスレビューの代替。作成者と同じモデルファミリーなので、r2 の Fix が
  入ったことをそのまま「解決」とせず、Playwright と `ai` のソースで裏を取った）
- 日付: 2026-11-28
- 前回: [003-streaming-ui-plan-review-r2.md](003-streaming-ui-plan-review-r2.md)（APPROVE_WITH_NOTES、MEDIUM 4 / LOW 13）
- 範囲外（作成者が設計として開けたまま）: L2（PATCH か MINOR か）と L11（`spec.json` の承認の記録）は利用者の判断、
  L4・L7・L12 は先送り。下の確認で MEDIUM 以上を隠していないことだけを見た（隠していない）。
- 根拠:
  - `node_modules/.pnpm/playwright-core@1.65.1/node_modules/playwright-core/lib/coreBundle.js` の
    `alwaysAllowsNameFromContent = ["button", "cell", "checkbox", "columnheader", "gridcell", "heading", "link", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "radio", "row", "rowheader", "switch", "tab", "tooltip", "treeitem"]`
    （`alert` と `status` がない）
  - 同 `types/types.d.ts:23090`「`'connectionrefused'` - A connection attempt was refused.」、`:23097`
    `abort(errorCode?: string): Promise<void>;`、`hasText?: string|RegExp;`（`:4042` ほか。locator の `filter`）
  - `node_modules/ai/dist/index.js:18582-18602`（`makeRequest` の `catch`。`TypeError` のメッセージに `fetch` を含めば
    `isDisconnect = true` にし、どちらでも `this.setStatus({ status: "error", error: err })`）
  - `tests/e2e/fixtures.ts:44-69`、`tests/fixtures/gate/e2e/playwright.fixture.config.ts:3-4`、
    `tests/fixtures/gate/e2e/external-request.fixture.ts`、`tests/unit/gate-self-check.test.ts:76-84`、
    `package.json`（`"type": "module"`）
  - `grep -rn "11434\|createOpenAICompatible(" src scripts tests docs README.md` → `scripts/hello.ts:13,22` だけ

## リスクトリガーへの回答

- **最終の再検証**: r2 の MEDIUM 4 件はすべて plan に反映され、技術的な主張はソースで成り立つ（下の表）。修正で
  MEDIUM 以上の新しい問題は入っていない。残るのは、修正の書き方の細部（自己検査の仕組みの記述、research.md 側の
  追従漏れ、判定の表の 1 行不足）で、すべて LOW。
- **同じモデルファミリー**: 作成者の主張のうち次を確かめた。(1) `alert`・`status` は内容から名前が付かない（上の
  一覧）。(2) `filter({ hasText })` は locator の API として存在する。(3) `route.abort("connectionrefused")` は
  有効な値で、Chromium の `fetch` は `TypeError: Failed to fetch` で reject し、`AbstractChat` は `status: "error"` に
  する（plan:579 の「`fetch` の失敗 → `status: "error"`」は正しい）。(4) fixture の設定に `baseURL` がない。
  (5) 7.2 の走査で、検査のテストと `tests/fixtures/` を外せば、いま `11434` を持つのは `scripts/hello.ts` だけで、
  これは C2 で `ollama.ts` の import に替わる。

## r2 resolution

| # | r2 の指摘 | 状態 | 根拠（現在の行） |
|---|-----------|------|------------------|
| M1 | 名前つきの `getByRole("alert"/"status")` が否定の検査で空振りする | 解決 | plan:216-221「`getByRole("alert").filter({ hasText: "The response could not be generated." })` と `getByRole("status").filter({ hasText: "Generating…" })` で探す。…`{ name }` で探すと否定の検査（4.3、6.3 の `toHaveCount(0)`）が空振りする」「非空虚の確認では、エラー文を常に描くように壊したときに 4.3・6.3 の検査が落ちることを記録する」。肯定と否定が同じ locator を使う。UI の表（plan:458-459）も「役割と名前」でなく「テキスト」と書く。spec の NFR「E2E は役割と名前で要素を探す」は入力欄・送信・Stop・再生成が対象で、応答中の表示とエラー文は「3.7・6.6 に従う」（spec:412-414）ので矛盾しない |
| M2 | 自己検査が `baseURL` のない設定では新しい規則を通らない | 解決（仕組みの記述に N1・N2・N3） | plan:226-230「fixture は自分で `node:http` の小さなサーバーをループバックに立て、その URL を `test.use({ baseURL })` で渡す。自己検査は (a) … teardown が落ち、出力が `/api/chat` の違反を名指しすること、(b) そのサーバーが `/api/chat` の要求を 1 件も受けないこと、(c) 同じオリジンの別のパス（`/`）は通り、サーバーが受けること」。片側だけの検査ではなくなった |
| M3 | 7 段階が配列でない値・`role` の欠落・段階の中の順序を決めていない | 一部解決（N4） | plan:344-346「段階の中では、表のセルに書いた検査を左から順に、メッセージと部品は配列の順に行い、最初の失敗を返す。どの入力でも例外を投げず、500 にならない」。段階 3「`messages` が配列か / … / `role` が文字列か / `role` が `user`・`assistant` か」、段階 4「各メッセージの `parts` が配列か / 各部品が object で `type` が文字列か」。判定の表に「`messages: "x"`、`parts: {}` → `invalid-shape`」「`role` がない、または `role: 1` → `invalid-shape`」。r2 が求めた「2 つの不正が別々のメッセージにある」行は入っていない |
| M4 | 6.1 の接続の失敗のテストがない | 解決 | plan:213「6.1（成功以外の状態コードと、`{ abort: "connectionrefused" }` による接続の失敗の 2 通り）… `routeChat`（一括の応答か接続の失敗）」。plan:474-476「`| { status: number; body: string } | { abort: "connectionrefused" }`」。plan:579「成功以外の状態コード・`fetch` の失敗 → `status: "error"`」。ソースで成り立つ（上の (3)） |
| L1 | 既定の相対の `api` で `new Request` が失敗する | 一部解決（N6） | plan:193-194「`DefaultChatTransport({ api: "http://localhost/api/chat", fetch: … })`（`new Request` は相対の URL を受けないので `api` は絶対の URL。r2 L1）」。research.md:421 の ADR-12 は `api` なしのまま |
| L3 | 改訂履歴の表の順 | 解決 | constitution:301-303 が 1.0.0 → 1.1.0 → 1.1.1 の昇順 |
| L5 | アシスタントの `parts: []` の理由が誤り | 一部解決（N7） | plan:310「アシスタントは空も許す（本物のクライアントは作らない。r2 L5）」、plan:379「アシスタントのテキスト `""`（`text-start` の直後の Stop で残る）」、plan:380「アシスタントの `parts: []` | 受け付ける（本物のクライアントは作らないが、拒否する要件がない）」。research.md:286-287（ADR-3）は「Stop が最初の断片より先に来たときに残るのは空のテキスト」のままで、`text-start` より前の Stop（何も残らない）と区別していない |
| L6 | `finish-step` の役割の誤り | 解決 | research.md:185-187「`finish-step` はクライアントでは何もしない（`case "finish-step"`）。…`finish-step` は変換を最小にするため残す（plan レビュー r2 L6 で理由を訂正）」 |
| L8 | Stop のあとの `push` の戻り値がタイミングしだい | 解決 | plan:501-503「8.4 (2) は戻り値でなく、`wasAborted()` が true になったあとの `push` のあとでテキストが変わらないことで判定し、戻り値は記録だけする（r2 L8）」 |
| L9 | 7.2 の走査が検査のテスト自身に当たる | 解決 | plan:200「探す文字列を持つ検査のテスト自身と `tests/fixtures/` は走査から外す（r2 L9）」。いまの該当は `scripts/hello.ts` だけ（上の grep） |
| L10 | `role="status"` を条件つきで描くと読み上げられない | 一部解決（N8） | plan:458「要素は常に描き、`status` が `submitted` か `streaming` のときだけテキストを入れる」。設計は直ったが、r2 の Fix の後半「E2E は、応答の前に要素があり（空）、応答中に文が入ることを確かめる」は C8 にない |
| L13 | E2E のモックの SSE の形 | 解決（research 側に N5） | plan:504-505「`start` → `text-start` → `text-delta` … → `text-end` → `finish-step` → `finish` → `[DONE]`、`start-step` なし。research.md I-3、I-11」。I-3 の実測（research.md:56-58）から `start-step` を除いた並びと一致する |

## Critique

### [LOW] N1 自己検査の fixture で、乱数のポートのサーバーの URL を `test.use({ baseURL })` で渡す、という書き方は実装の形を決めきれていない
**Location**: specs/003-streaming-ui/plan.md:226-228
**Issue**: `test.use` はファイルの評価時に値が決まる静的な指定なので、`listen(0)` で決まるポートはそのままでは渡せず、実装者は「固定のポート」（衝突して非決定的になる）か「最上位の `await`」（サーバーを閉じる場所がない）か「`baseURL` の fixture の上書き」のどれかを選ぶことになる。
**Evidence**: plan「fixture は自分で `node:http` の小さなサーバーをループバックに立て、その URL を `test.use({ baseURL })` で渡す」。既存の `external-request.fixture.ts` はテストの本体で `server.listen(0, "127.0.0.1", …)` し、`finally` で閉じる（ポートは本体の中でしか分からない）。`networkGuard` は `baseURL` に依存する auto の fixture（`fixtures.ts:42-44`）。
**Confidence**: medium（`package.json` が `"type": "module"` なので最上位の `await` は動きうる。ただしサーバーの後始末が残る）
**Proof**: `test.use({ baseURL })` の前にポートを決める方法を、`listen(0)` と組み合わせて書こうとすると、モジュールの最上位でサーバーを立てるしかない。
**Fix**: 「fixture のファイルで `test.extend({ baseURL: async ({}, use) => { サーバーを listen(0) で立てる; await use(url); サーバーを閉じる } })` として `baseURL` を上書きする（`networkGuard` はこの `baseURL` を読む）」のように、乱数のポートと後始末を両立する形を 1 文で決める。固定のポートは使わないと書く。

### [LOW] N2 ガードの失敗の文に `/api/chat` を入れる変更が、ADR-11 と File Structure Plan に書かれていない
**Location**: specs/003-streaming-ui/plan.md:228-229、plan.md:541、research.md:404-411（ADR-11）、tests/e2e/fixtures.ts:63-69
**Issue**: 自己検査 (a) は「出力が `/api/chat` の違反を名指しする」ことを求めるが、いまの teardown の文は「Origins only」で、同じオリジンの違反では `baseURL` のオリジンしか出ない。文の変更（固定のパスだけを出し、要求の URL のパスやクエリは出さない）がどこにも決まっていない。
**Evidence**: `fixtures.ts`「// Origins only: a URL's path and query can carry tokens or personal data.」「`the test requested ${violations.length} external origin(s) without a mock: ${origins.join(", ")}`」。File Structure Plan「`tests/e2e/fixtures.ts` | Modify | ガードが同じオリジンの `/api/chat` を違反にし、補助ファイルのために `Page` 型を再 export する」。ADR-11 は文に触れない。
**Confidence**: high（記述の不足）。low（害。自己検査 (a) があるので、実装は文を変えないと通らない）
**Proof**: いまのガードのまま同じオリジンの `/api/chat` を abort すると、出力は「external origin(s) without a mock: http://127.0.0.1:<port>」になり、`/api/chat` も「同じオリジン」も含まない。
**Fix**: ADR-11 に「同じオリジンの `/api/chat` の違反は、固定の文字列 `/api/chat` で名指しする（要求の URL のパスとクエリは出さない。既存の『Origins only』の方針を保つ）」と書き、File Structure Plan の `fixtures.ts` の行に「失敗の文」を足す。既存の自己検査 (e) の正規表現（`external origin\(s\) without a mock: http:\/\/127\.0\.0\.1:\d+\.`）が変わらないことも確かめる対象にする。

### [LOW] N3 自己検査の (b)(c) は、もともと落ちる fixture の本体の検査なので、外側の検査がその結果をどう読むかが決まっていない
**Location**: specs/003-streaming-ui/plan.md:228-230
**Issue**: (a) で teardown が落ちることを期待する fixture の本体に (b)(c) の `expect` を置くと、(b)(c) が失敗しても終了コードは同じ「失敗」なので、外側の `gate-self-check.test.ts` が出力の中身まで見ないと (b)(c) の回帰を区別できない。
**Evidence**: plan「自己検査は (a) … teardown が落ち、… (b) そのサーバーが `/api/chat` の要求を 1 件も受けないこと、(c) 同じオリジンの別のパス（`/`）は通り、サーバーが受けることを確かめる」。既存 (e) は、落ちる fixture（`external-request`）と通る fixture（`no-external-request`）の 2 つを走らせ、出力の正規表現と終了コードで見る（`gate-self-check.test.ts:76-84`）。
**Confidence**: medium（ガードがすべてを通す回帰なら (a) の文が出ないので捕まる。捕まらないのは、文の出し方と (c) の回帰が重なる狭い場合）
**Proof**: (c) だけを壊した（同じオリジンをすべて止める）ガードで、`page.goto("/")` が失敗しても teardown の文が `/` の違反として出ると、(a) の正規表現の書き方しだいで外側の検査は緑になる。
**Fix**: (e) と同じく、落ちる fixture（`/api/chat` だけを呼ぶ）と通る fixture（`/` だけを読み、サーバーが 1 件受ける）に分け、外側は前者が (a) の文で落ち、後者が通ることを確かめる、と書く。あるいは外側の検査が「本体の `expect` の失敗が出力にない」ことも確かめると書く。

### [LOW] N4 段階の中の順序の文が 2 通りに読め、r2 が求めた判定の表の行がない。段階 5 に `messageId` がない
**Location**: specs/003-streaming-ui/plan.md:344-346、plan.md:352-354、plan.md:360-380
**Issue**: 「表のセルに書いた検査を左から順に、メッセージと部品は配列の順に行い」は、検査ごとに全メッセージを見る（検査が外側）とも、メッセージごとに検査を左から当てる（メッセージが外側）とも読め、メッセージ 1 が `role: "system"`、メッセージ 2 に余分なキーがある本文では、前者なら `unknown-key`、後者なら `invalid-role` になる。この形の行が判定の表にないので、テストの期待値で決めることもできない。
**Evidence**: plan:345-346 の文。r2 M3 の Fix「判定の表に上の 3 行と、2 つの不正が別々のメッセージにある 1 行を足し」。判定の表（plan:360-380）は単一のメッセージの行だけ。段階 5「値の型（`id`・`text` が文字列、`trigger`・`state` の値、`messages`・`parts` が配列、`metadata` が省略）」に `messageId` がない（Data Model plan:307 は `string`（省略可））。段階 5 の「`messages`・`parts` が配列」は段階 3・4 で先に判定されるので、ここには届かない。
**Confidence**: medium
**Proof**: `{"id":"c","trigger":"submit-message","messages":[{"id":"a","role":"system","parts":[{"type":"text","text":"x"}]},{"id":"b","role":"user","parts":[{"type":"text","text":"y"}],"extra":1}]}` を、上の 2 つの読み方で段階 3 に当てる。
**Fix**: 文を「段階の中では、セルの検査を左から 1 つずつ取り、その検査をすべてのメッセージ（部品）に配列の順で当ててから次の検査に進む」のように一方に決め、上の本文の行（期待 `unknown-key`、または決めた方）を判定の表に足す。段階 5 に `messageId` が文字列であることを足し、段階 3・4 で判定済みの「配列か」を段階 5 から消す。

### [LOW] N5 research.md I-11 の SSE の並びが `finish-step` を含まず、「`finish-step` は残す」という同じ節の決定と plan:504-505 に合わない（L13 の残り）
**Location**: specs/003-streaming-ui/research.md:182-187、plan.md:504-505
**Issue**: I-11 は、`start-step` を除いたあとの SSE を「`start` → `text-start` → `text-delta` → `text-end` → `finish` → `[DONE]`」と実測の結果として書きつつ、同じ節で「`finish-step` は変換を最小にするため残す」とし、plan は I-11 を根拠に `finish-step` を含む並びをモックに課している。
**Evidence**: research.md:183-184「SSE は `start` → `text-start` → `text-delta` → `text-end` → `finish` → `[DONE]`」。research.md:186-187「`finish-step` は変換を最小にするため残す」。plan:504-505「`text-end` → `finish-step` → `finish` → `[DONE]`、`start-step` なし。research.md I-3、I-11」。
**Confidence**: high（文の不一致）。low（害。クライアントは `finish-step` で何もしないので E2E の合否には響かない）
**Proof**: `sed -n 180,190p specs/003-streaming-ui/research.md`
**Fix**: I-11 の実験 `exp/e3.mjs` が何を捨てたかを確かめ、並びを `… → text-end → finish-step → finish → [DONE]` に直すか、実験が両方を捨てていたなら、その旨と、plan の変換（`start-step` だけ）での並びは I-3 から導いたものだと書く（原則 9）。

### [LOW] N6 research.md ADR-12 の `DefaultChatTransport` の例に `api` がない（L1 の残り）
**Location**: specs/003-streaming-ui/research.md:421-422
**Issue**: plan の契約は絶対の `api` を渡すように直ったが、ADR-12 の Decision は r2 で失敗を確かめた形のまま。
**Evidence**: research.md:421「`DefaultChatTransport({ fetch: (url, init) => handleChatRequest(new Request(url, init), mockModel) })`」。plan:193「`DefaultChatTransport({ api: "http://localhost/api/chat", fetch: … })`」。r2 の実験「`relative api status: error TypeError Failed to parse URL from /api/chat`」。
**Confidence**: high
**Proof**: `grep -n "DefaultChatTransport({" specs/003-streaming-ui/research.md specs/003-streaming-ui/plan.md`
**Fix**: ADR-12 の例を plan と同じ形にする。

### [LOW] N7 ADR-3 の「最初の断片より先の Stop で空のテキストが残る」と、往復テストの「最初の断片の前の Stop」が、`text-start` の前と後を区別していない（L5 の残り）
**Location**: specs/003-streaming-ui/research.md:286-287、research.md:422、plan.md:195、plan.md:570
**Issue**: `text-start` より前の Stop ではアシスタントのメッセージ自体ができず、空のテキストが残るのは `text-start` と最初の `text-delta` のあいだの Stop だけなので、往復テストの Stop の位置を決めないと、plan:570 の「アシスタントの空のテキスト → 受け付ける（往復テストで確かめる）」が往復テストで通らないことがある。
**Evidence**: research.md:286-287「Stop が最初の断片より先に来たときに残るのは空のテキストで」。plan:195「最初の断片の前の Stop → 送信」。plan:570「アシスタントの空のテキスト（`text-start` の直後の Stop で残る）→ 受け付ける（2.1。往復テストで確かめる）」。r2 L5 の根拠（`index.js` の `start` は `messageId` がなければ `write()` しない、`text-start` は部品を push してから `write()` する）。
**Confidence**: medium
**Proof**: 往復テストで、モックの `doStream` が何も `enqueue` しないうちに `stop()` すると、`chat.messages` の最後は利用者のメッセージで、空のテキストの部品は現れない。
**Fix**: 往復テストの手順を「`text-start` のあと最初の `text-delta` の前の Stop → 送信（空のテキストのアシスタントを含む履歴が 200）」と「`text-start` の前の Stop → 送信（利用者のメッセージが 2 件続く履歴が 200）」の 2 つに分けるか、少なくとも前者に位置を固定する。ADR-3 の文を plan:379 と同じ言い方にそろえる。

### [LOW] N8 応答中の表示を常に描く設計を守る E2E がない（L10 の残り）
**Location**: specs/003-streaming-ui/plan.md:458、plan.md:213-221
**Issue**: `role="status"` の要素を常に描く理由は読み上げ（3.7）だが、C8 の E2E は `filter({ hasText: "Generating…" })` の有無だけを見るので、要素を条件つきで描く形に戻しても緑のまま。
**Evidence**: plan:458「要素は常に描き、`status` が `submitted` か `streaming` のときだけテキストを入れる」。r2 L10 の Fix「E2E は、応答の前に要素があり（空）、応答中に文が入ることを確かめる」。C8 の `chat.spec.ts` の記述（plan:209-221）にこの検査がない。
**Confidence**: medium
**Proof**: `chat.tsx` で `{busy && <p role="status">Generating…</p>}` に書き換えても、C8 に書かれた 3.7 の検査は通る。
**Fix**: 3.7 の E2E に「送信の前に `getByRole("status")` が 1 件あり、テキストを持たない」ことを足し、非空虚の記録に「要素を条件つきで描くと落ちる」を加える。

## Verdict
APPROVE_WITH_NOTES

r2 の MEDIUM 4 件は、M3 の細部を除いて解決した。主張はソースで確かめてある（Playwright の名前の規則、`filter({ hasText })`、
`route.abort("connectionrefused")`、`AbstractChat` の切断の分岐、fixture の設定に `baseURL` がないこと）。修正で
MEDIUM 以上の新しい問題は入っていない。Data Model、7 段階の表、判定の表、Error Handling は互いに合っていて
（`state` を持つ利用者の部品 → `unknown-key`、`metadata: null` → `invalid-shape`、利用者の `parts: []` → `empty-text`、
アシスタントの `parts: []` → 受け付ける）、spec の 2.x・6.1〜6.6・8.4・NFR ともぶつからない。残る LOW 8 件は、
`/sdd-tasks` の受け入れ条件に入れるか、tasks の前に plan と research.md を数行直せば片づく。

件数: CRITICAL 0 / HIGH 0 / MEDIUM 0 / LOW 8

この round ではゲートを実行していない（文書だけのレビューで、コードの変更がないため）。

## Hallucination Signal
forced: false
