# 003-streaming-ui

## Project Description

spec 003（ストリーミング UI）

段 3「ストリーミング UI」。`streamText` の結果を UI message stream として返すルートハンドラと、`useChat` を使う
チャット画面を作り、応答がトークン単位で表示されること、Stop で中断できること、再送できることを、モックで
決定論的に確かめられる形で学ぶ。

- 全体計画: [specs/000-development-plan/plan.md](../000-development-plan/plan.md) の §5 段 3、§7 M2
- 原則: [.sdd/memory/constitution.md](../../.sdd/memory/constitution.md)（特にモデルの注入、境界での Zod 検証、
  `server-only`、RSC 既定、テストのモック）
- 段 3 の合格条件（plan §5）: トークン単位で表示され、Stop で中断される（E2E @smoke）
- 計画上の想定ファイル（plan §5）: `src/app/api/chat/route.ts`、`src/app/page.tsx`
- 前段: 段 2（[spec 002](../002-llm-call-basics/spec.md)）の `callModel`（`src/lib/ai/basics.ts`）と
  `scripts/hello.ts`。段 2 の振り返り（[act.md](../002-llm-call-basics/pdca/act.md) Next Actions 5）は、
  hello の `explain()` を `src/` の関数に移すことを段 3 の plan で検討するよう求めている
- 依存: `@ai-sdk/react` と UI 用のパッケージ（shadcn/ui、Tailwind CSS v4 など）は、この段の plan で宣言して
  から追加する（原則 10）

## Clarifications

<!--
Populated by /sdd-init. Each session is recorded as:
### Session YYYY-MM-DD
- Q: <question> → A: <answer>
-->

### Session 2026-11-28

- Q: 段 3 の「再送」はどの操作を指すか？
  → A: **推奨案（再生成）**。`useChat` の `regenerate()` を使い、最後のアシスタント応答を消して同じ会話でもう一度
  生成する。Stop のあと、エラーのあと、完了のあとのいずれでも押せる。AI SDK の公式例（`04-ai-sdk-ui/02-chatbot.mdx`
  の error 時の Retry）と同じ形にする。最後のユーザー入力を編集して送り直す操作は扱わない。
- Q: チャットは複数ターンの会話にするか、1 問 1 答にするか？
  → A: **推奨案（複数ターン・保存なし）**。`useChat` が持つ会話の履歴を毎回ルートへ送り、ルートは Zod（strict、
  未知のキーを拒否）で検証してからモデルへ渡す。履歴はブラウザのメモリだけに持ち、ページの再読み込みで消える
  （永続化は steering で範囲外）。
- Q: 段 3 で shadcn/ui と Tailwind CSS v4 を導入するか？
  → A: **推奨案（Tailwind だけ導入）**。Tailwind CSS v4 を入れ（plan で宣言、原則 10）、shadcn/ui は部品が増える後の段
  （段 5 の承認 UI など）に回す。段 3 の画面は入力欄・送信・Stop・再生成・メッセージ一覧だけで、学習者が `useChat` に
  集中できる形にする。
- Q: `next dev` で画面を開いたとき、ルート `/api/chat` はどのモデルを呼び、そのモデルにつながらないとき画面に何を出すか？
  → A: **推奨案（Ollama・定型エラー）**。段 2 の hello と同じ Ollama のモデル（allowlist の `ollama` のエントリ）を呼ぶ。
  接続できないときや生成の途中で失敗したときは、画面に定型の文（例:「応答を生成できませんでした」）と再生成ボタンだけを
  出し、SDK のエラー本文（接続先や要求の内容を含みうる）はブラウザへ送らない。Ollama の起動方法は解説に書く。
  モデルはルートの内側で生成するのではなく、ストリーミングの処理を担う関数へ引数で渡す（原則: モデルの注入）。
  テストはその関数にモックモデルを、E2E は `page.route` の SSE モックを使い、Ollama を必要としない。
- Q: Stop を押したとき、表示済みの途中までの応答とサーバー側の生成をどう扱うか？
  → A: **推奨案（途中を残し、サーバーも止める）**。画面は途中までの応答を残し、それ以降の文字を足さない。ルートは
  要求の中断（`request.signal`）を `streamText` の `abortSignal` へ渡し、モデルの生成も止める。ユニットテストで
  「中断のあとにモックが続きを流さない」を、E2E（@smoke）で「Stop のあと画面の文字が増えない」を確かめる。
  段 2 が段 5 に回した `abortSignal` のうち、利用者の中断だけをこの段で扱い、実行時間などの停止条件（段 5）は扱わない。

### Session 2026-11-28（plan 時。`/sdd-remediate` で利用者が選択）

- Q: アシスタントのメッセージに入る内容のない `step-start` の部品を、2.6 でどう扱うか？
  → A: **2.6 を文字どおり守る**。ストリーミング関数が UI message stream から `start-step` の部品を取り除くので、
  アシスタントのメッセージは `step-start` を持たず、ルートへ戻る履歴はテキストの部品だけになる。`step-start` を
  含む要求は 2.6 のとおり 400（[research.md](research.md) I-4、I-11、plan ADR-3）。要件は変えない。
- Q: 8.4 の「完了前の表示」と「Stop 後に増えない」を、`page.route` だけの SSE モックで確かめられないとき、
  どうするか？
  → A: **憲章を PATCH 改正し（1.1.1）、SSE モックの手段を広げる**。Playwright の `route.fulfill` は応答を一度に
  しか返せない（[research.md](research.md) I-8）。用語集の「SSE モック」と 8.3 を、`page.route` に加えて、ページの
  `fetch` を包んで `/api/chat` の応答だけを少しずつ流す仕組みも含む形に改めた。どちらも本物のチャットルートと
  モデルを呼ばない要求は変えない。憲章の Additional Constraints、steering の tech.md、spec 000 §5 を同じ変更で
  更新した（憲章 Governance）。要件の変更として利用者が選び、design の承認と合わせて確定する。

## Scope

- In scope（Clarifications 2026-11-28 で確定）:
  - `src/app/api/chat/route.ts`: 会話の履歴を Zod（strict）で検証し、`streamText` の結果を UI message stream として返す
    ルートハンドラ。ストリーミングの処理はモデルを引数で受け取る関数（`src/lib/ai/` の 1 ファイル）に置き、ルートは
    Ollama のモデルを渡す薄い層にする
  - `src/app/page.tsx` と対話用のクライアントコンポーネント: `useChat` による複数ターンの会話（保存なし）、
    トークン単位の表示、Stop（途中の応答を残し、サーバー側の生成も止める）、再生成（`regenerate()`）
  - 失敗時の定型エラー表示（SDK のエラー本文をブラウザへ送らない）と再生成ボタン
  - `@ai-sdk/react` と Tailwind CSS v4 の plan への宣言と導入（原則 10）
  - ユニットテスト（`ai/test` のモックモデル）と E2E（SSE モック、@smoke で表示と Stop）
  - `docs/stages/3-streaming-ui.md`（Ollama の起動方法を含む）
- Out of scope（Clarifications 2026-11-28 で確定）: shadcn/ui（後の段）、会話の永続化、ユーザー入力の編集と送り直し、
  `Output.object`（段 4）、ツールと承認・停止条件 3 種（段 5）、`AI_PROVIDER` による切り替え（段 6）、
  入力の上限とレート制限（段 8）、SSE の再接続（resumable stream）

### 前提（spec 作成時に置いた仮定。plan で覆す場合は Clarifications に記録する）

- **system 文**: モデルへ渡す system 文はサーバー側の固定の文 1 つで、ブラウザから送られた system 役割のメッセージは
  受け付けない（2.4）。学習者は解説の「改造する」節でこの文を書き換える。
  - 根拠: system 文をクライアントから受け取ると、利用者がサーバーの指示を書き換えられる。段 8（プロンプト
    インジェクションの基本）の前に、境界の内側と外側を分ける形を先に示す。
- **E2E の置き場所**: pre-push で走る `@smoke` は 1〜2 本に限る（憲章、D5）。段 1 の `@smoke` は 2 本（ネットワーク
  ガードとプレースホルダーのページ）で、プレースホルダーのページの検査はこの段で画面が変わるため置き換える。段 3 の
  合格条件（トークン単位の表示と Stop）を 1 本の `@smoke` にまとめ、それ以外の E2E は `@smoke` を付けずに CI の必須
  ジョブで実行する（8.4・8.5）。現在の CI は `@smoke` だけを実行するため、`@smoke` 以外を実行する経路を plan で決める。
- **開発サーバーの起動**: 学習者は mise のタスク 1 つで開発サーバーを起動する（7.6）。`package.json` の `dev`
  スクリプトを素のまま呼ぶ手順は書かない（コマンドは mise を先にする規則）。
- **画面の文言の言語**: 画面の文言（ボタンの名前、定型のエラー文）は、段 1 のプレースホルダーのページと同じく英語にする
  （コードの言語の規則 D6）。Clarifications の「応答を生成できませんでした」は意味の例で、文面は plan で決める。
- **漏えい防止の脅威モデル**: 6.4・6.5 の「ブラウザへ送らない」「ログに出さない」は、通常の実装の回帰（SDK の
  エラー本文をそのまま返す変更など）を防ぐための要件で、テストを意図的にすり抜ける書き換えまでは対象にしない。
  plan の該当節にこの範囲を書き、レビューの依頼文にも渡す（段 2 の振り返り、
  [act.md](../002-llm-call-basics/pdca/act.md) の Mistake Record）。

## Glossary

| Term | Definition |
|------|------------|
| ストリーミング関数 | `src/lib/ai/` の 1 ファイルが公開する、AI SDK の `streamText` を包み、結果を UI message stream として返す関数。言語モデルを引数で受け取る。名前と引数の形は plan で決める |
| チャットルート | `src/app/api/chat/route.ts` の POST ハンドラ。要求の本文を検証し、Ollama のモデルをストリーミング関数へ渡して応答を返す |
| チャット画面 | `src/app/page.tsx` と、そこから使う対話用のクライアントコンポーネント。`useChat` で会話を持つ |
| 会話の履歴 | チャット画面が持つ、利用者とアシスタントのメッセージの並び。毎回の要求でチャットルートへ送る。ブラウザのメモリにだけあり、再読み込みで消える |
| UI message stream | AI SDK が定める、チャット画面へ応答を少しずつ送る形式（Server-Sent Events）。テキストの断片、開始・完了の印、エラーの印などの部品からなる |
| テキストの断片 | モデルが生成の途中で出す、応答テキストの一部。UI message stream のテキストの部品として送られる |
| 応答中 | チャット画面が要求を送ってから、応答が完了・中断・失敗のいずれかで終わるまでの状態（`useChat` の `status` が `submitted` または `streaming`） |
| Stop | 応答中に利用者が押す中断の操作（`useChat` の `stop()`） |
| 再生成 | 最後のアシスタントの応答を取り除き、同じ会話の履歴で応答をもう一度生成させる操作（`useChat` の `regenerate()`） |
| 定型のエラー文 | 失敗の理由によらず同じ、チャット画面に出す固定の文。SDK のエラー本文、接続先、要求の内容を含まない |
| モックモデル | `ai/test` が提供するモックの言語モデル。テキストの断片を決めた順に流し、生成要求の内容を記録できる |
| SSE モック | E2E で `/api/chat` への要求に UI message stream の応答を返す仕組み。応答を一度に返す Playwright の `page.route` と、ページの `fetch` を包んで `/api/chat` の応答だけを少しずつ流す仕組みの 2 つがある（Clarifications 2026-11-28（plan 時）、憲章 1.1.1）。どちらも本物のチャットルートとモデルを呼ばない |
| allowlist | `src/lib/ai/model-allowlist.ts`。モデル ID の唯一の定義 |
| 解説 | `docs/stages/3-streaming-ui.md` |
| research.md | `specs/003-streaming-ui/research.md`。公式ドキュメントと実測による根拠の記録 |
| 非空虚 | 対象のロジックを壊すと、そのテストが失敗することを確認済みであること |

## Requirements

<!--
Generated by /sdd-spec in EARS format. Each requirement heading carries a
leading NUMERIC id only (e.g. "Requirement 1"). Acceptance criteria are
numbered hierarchically (1.1, 1.2). Keywords WHEN / WHILE / IF / THEN /
WHERE / THE / SHALL are kept in English; the rest is Japanese.
-->

### Requirement 1: モデルを注入するストリーミング関数

学習者として、`streamText` の結果を UI message stream に変える最小の形を、モデルを差し替えられる 1 つの関数で
学びたい（plan §5 段 3、憲章のモデルの注入）。

**Acceptance Criteria**

1.1 THE ストリーミング関数 SHALL 言語モデルを引数で受け取り、関数の内部でプロバイダやモデルを生成しない。

1.2 WHEN 検証済みの会話の履歴を渡して呼び出したとき、THE ストリーミング関数 SHALL 履歴の各メッセージを、同じ順序、
同じ役割（利用者 / アシスタント）、同じ本文でモデルへの生成要求に含める。

1.3 THE ストリーミング関数 SHALL サーバー側で定めた固定の system 文を、system 役割のメッセージとしてモデルへの
生成要求に含める。

1.4 WHEN モデルがテキストの断片を出したとき、THE ストリーミング関数 SHALL その断片を、生成の完了を待たずに、
モデルが出した順で UI message stream のテキストの部品として送る。

1.5 WHEN モデルの生成が完了したとき、THE ストリーミング関数 SHALL UI message stream を完了の印で終える。

1.6 THE ストリーミング関数 SHALL モデルへの生成要求にツールを含めない。

1.7 THE ストリーミング関数を含むモジュール SHALL サーバー専用の印（`server-only`）を持つ。

### Requirement 2: 要求の検証（チャットルートの境界）

ラボの保守者として、チャットルートが受け取る要求を境界で一度だけ厳格に検証し、不正な要求ではモデルを呼ばずに
拒否したい（憲章の境界での Zod 検証）。

**Acceptance Criteria**

2.1 WHEN チャット画面が送る形の要求（会話の履歴と、`useChat` が付ける識別子などの項目。項目の一覧は plan で定める）を
受け取ったとき、THE チャットルート SHALL 要求を受け付け、UI message stream の応答を返す。

2.2 IF 要求の本文が JSON として読めない場合、THEN THE チャットルート SHALL 状態コード 400 を返し、モデルを呼ばない。

2.3 IF 要求の本文、またはその中のメッセージや部品に、2.1 で定めた項目以外のキーがある場合、THEN THE チャットルート
SHALL 状態コード 400 を返し、モデルを呼ばない。

2.4 IF 会話の履歴に利用者・アシスタント以外の役割（system を含む）のメッセージがある場合、THEN THE チャットルート
SHALL 状態コード 400 を返し、モデルを呼ばない。

2.5 IF 会話の履歴が空、または最後のメッセージが利用者のメッセージでない場合、THEN THE チャットルート SHALL 状態
コード 400 を返し、モデルを呼ばない。

2.6 IF メッセージにテキスト以外の種類の部品（ファイル、ツールなど）がある場合、THEN THE チャットルート SHALL 状態
コード 400 を返し、モデルを呼ばない。

2.7 IF 利用者のメッセージのテキストが空、または空白文字だけの場合、THEN THE チャットルート SHALL 状態コード 400 を
返し、モデルを呼ばない。

2.8 THE 2.2〜2.7 の 400 の応答 SHALL 不正の種類を表す固定の値を持ち、要求に含まれていたメッセージの本文を含まない。

### Requirement 3: トークン単位の表示と複数ターンの会話

学習者として、送ったメッセージへの応答が届いた分から少しずつ表示され、前のやりとりを踏まえて会話を続けられる
ことを確かめたい（段 3 の合格条件、Clarifications 2026-11-28 の会話の形）。

**Acceptance Criteria**

3.1 WHEN 利用者が入力欄にテキストを入れて送信したとき、THE チャット画面 SHALL そのテキストを利用者のメッセージとして
一覧に加え、入力欄を空にし、チャットルートへ要求を送る。

3.2 WHILE 応答中、WHEN テキストの断片が届いたとき、THE チャット画面 SHALL 応答の完了を待たずに、その断片をアシスタントの
メッセージの末尾に加えて表示する。

3.3 THE チャット画面 SHALL 一覧のメッセージを送受信の順に並べ、利用者のメッセージとアシスタントのメッセージを見分けられる
形で表示する。

3.4 WHEN 2 回目以降の送信をしたとき、THE チャット画面 SHALL それまでの利用者とアシスタントのメッセージをすべて含む会話の
履歴をチャットルートへ送る。

3.5 IF 入力欄が空、または空白文字だけの状態で送信の操作をした場合、THEN THE チャット画面 SHALL 要求を送らず、一覧を
変えない。

3.6 WHILE 応答中、THE チャット画面 SHALL 新しいメッセージの送信を受け付けない。

3.7 WHILE 応答中、THE チャット画面 SHALL 応答中であることを、支援技術（スクリーンリーダー）にも伝わる形で示す。

3.8 THE `src/app/page.tsx` SHALL React Server Component のままで、`"use client"` は対話を受け持つ末端のコンポーネント
だけが持つ。

3.9 WHEN ページを再読み込みしたとき、THE チャット画面 SHALL 空の会話の履歴で始まる。

### Requirement 4: 中断（Stop）

学習者として、応答中に Stop を押すと表示が止まり、サーバー側のモデルの生成も止まることを確かめたい（段 3 の
合格条件、Clarifications 2026-11-28 の Stop の扱い）。

**Acceptance Criteria**

4.1 WHILE 応答中、THE チャット画面 SHALL Stop を操作できる状態で示し、応答中でないときは Stop を操作できない状態にする。

4.2 WHEN 利用者が応答中に Stop を押したとき、THE チャット画面 SHALL 表示済みの途中までの応答を一覧に残し、それ以降の
テキストを加えない。

4.3 WHEN Stop によって応答が止まったとき、THE チャット画面 SHALL 定型のエラー文を出さず、新しいメッセージの送信と再生成を
受け付ける状態に戻る。

4.4 WHEN チャットルートへの要求が利用者によって中断されたとき、THE チャットルート SHALL その中断をストリーミング関数へ
伝える。

4.5 WHEN 受け取った中断の信号が発火したとき、THE ストリーミング関数 SHALL 中断をモデルへの生成要求に伝え、それ以降の
テキストの部品を UI message stream に送らない。

### Requirement 5: 再生成

学習者として、最後の応答に満足できないとき、または途中で止めたり失敗したりしたときに、同じ会話の続きとして応答を
作り直せることを確かめたい（Clarifications 2026-11-28 の再送の意味）。

**Acceptance Criteria**

5.1 WHILE 応答中でなく、会話の履歴に利用者のメッセージが 1 件以上ある間、THE チャット画面 SHALL 再生成を操作できる
状態で示す。それ以外のときは再生成を操作できない状態にする。

5.2 WHEN 利用者が再生成を押したとき、THE チャット画面 SHALL 最後のアシスタントのメッセージ（完了・中断・失敗のいずれで
終わったものも含む）を一覧から取り除き、取り除いたメッセージを含まない会話の履歴でチャットルートへ要求を送る。

5.3 WHEN 再生成の応答が届いたとき、THE チャット画面 SHALL 取り除いたメッセージがあった位置に、新しいアシスタントの
メッセージを 3.2 と同じくテキストの断片が届いた分から表示する。

5.4 WHEN 最後のメッセージが利用者のメッセージで、アシスタントの応答がまだないとき（最初の要求が届く前に失敗した場合など）
に再生成を押したとき、THE チャット画面 SHALL 利用者のメッセージを取り除かずに、同じ会話の履歴で要求を送る。

### Requirement 6: 失敗時の表示と情報の扱い

学習者として、モデルにつながらないときや生成の途中で失敗したときに、何が起きたかと次にできる操作が画面で分かり、
サーバーの内部の情報はブラウザへ渡らないことを確かめたい（Clarifications 2026-11-28 の定型エラーの決定、憲章の
ログの規則）。

**Acceptance Criteria**

6.1 IF チャットルートが成功以外の状態コードを返した場合、またはチャットルートに接続できなかった場合、THEN THE チャット
画面 SHALL 定型のエラー文と再生成を表示し、新しいメッセージの送信も受け付ける。

6.2 IF 応答中に UI message stream がエラーの印を送った場合、THEN THE チャット画面 SHALL 表示済みの途中までの応答を残し、
定型のエラー文と再生成を表示する。

6.3 WHEN 定型のエラー文を表示しているときに、利用者が新しいメッセージを送信するか再生成を押したとき、THE チャット画面
SHALL 定型のエラー文を消す。

6.4 IF モデルへの生成要求が失敗した場合（接続の失敗、生成の途中の失敗を含む）、THEN THE ストリーミング関数 SHALL UI
message stream のエラーの印に固定の文だけを入れ、SDK のエラーのメッセージ、原因、接続先、要求の内容を UI message stream
に含めない。

6.5 IF 6.4 の失敗が起きた場合、THEN THE チャットルートとストリーミング関数 SHALL メッセージの本文と system 文をログに
出さない（失敗の種類を出すことは妨げない）。

6.6 THE 定型のエラー文 SHALL 支援技術（スクリーンリーダー）に、表示された時点で伝わる形で示される。

### Requirement 7: Ollama で動かすチャットルート

学習者として、API キーも課金もなしに、手元の Ollama につないだチャット画面で本物のモデルのストリーミングを見たい
（Clarifications 2026-11-28 の実物のモデルの決定）。

**Acceptance Criteria**

7.1 THE チャットルート SHALL ストリーミング関数へ、allowlist の `ollama` のエントリのモデルを渡し、モデル ID の文字列を
自身に書かない。

7.2 THE Ollama の接続先と、Ollama のモデルを作る処理 SHALL リポジトリの中で 1 か所だけに定義され、hello スクリプト
（`scripts/hello.ts`）とチャットルートの両方がそれを使う。

7.3 THE チャットルート SHALL 環境変数（API キー、接続先を含む）を読まない。

7.4 WHEN 開発者が Ollama を起動し allowlist の `ollama` のモデルを取得済みの環境で、開発サーバーのチャット画面から
メッセージを送ったとき、THE チャット画面 SHALL Ollama の応答をテキストの断片が届いた分から表示する。初回実装時に手動で
確かめ、確認の手順と結果を research.md に記録する。

7.5 IF Ollama が起動していない状態で開発サーバーのチャット画面からメッセージを送った場合、THEN THE チャット画面 SHALL 6.1
または 6.2 の定型のエラー文と再生成を表示する。初回実装時に手動で確かめ、research.md に記録する。

7.6 THE `mise.toml` SHALL 開発サーバーを 1 つのコマンドで起動するタスクを持つ。

7.7 THE verify タスク、security タスク、lefthook のフック、CI SHALL Ollama に接続しない。

### Requirement 8: 合格判定テスト

学習者とラボの保守者として、段 3 の到達をネットワークも API キーも Ollama もない環境で、同じ結果になるテストで
判定したい（plan §5 段 3 の合格条件、憲章の決定論とテストのモック）。

**Acceptance Criteria**

8.1 THE 段 3 のユニットテスト SHALL `tests/unit/` に置き、モックモデルだけを使ってストリーミング関数とチャットルートの
要求の検証を確かめ、実 LLM、Ollama、ネットワークに接続しない。

8.2 THE 段 3 のユニットテスト SHALL 会話の履歴の受け渡し（1.2・1.3）、断片を完了前に送ること（1.4・1.5）、要求の検証
（2.1〜2.8）、中断の伝達（4.4・4.5）、失敗時の情報の扱い（6.4・6.5）を検証する。

8.3 THE 段 3 の E2E SHALL `tests/e2e/` に置き、`tests/e2e/fixtures.ts` の `test` と `expect` を使い、`/api/chat` を SSE
モック（用語集の 2 つの仕組みのどちらか）で置き換えて、本物のチャットルートとモデルを呼ばない。

8.4 THE 段 3 の `@smoke` の E2E SHALL 1 本で、(1) 応答の完了より前に途中までのテキストが画面に表示されること（3.2）と、
(2) Stop を押したあと、SSE モックがさらに断片を送れる状態でも画面のテキストが増えないこと（4.2）を確かめる。

8.5 THE 段 3 の `@smoke` 以外の E2E SHALL 複数ターンの履歴の送信（3.4）、空の入力（3.5）、応答中の送信の拒否（3.6）、
再生成（5.1〜5.4）、失敗時の表示（6.1〜6.3）を確かめ、CI の必須ジョブで実行される。

8.6 THE pre-push と `mise run verify` で実行される `@smoke` の E2E SHALL 段 1 のネットワークガードの検査と合わせて 2 本
以下である。

8.7 THE 段 1 のプレースホルダーのページの E2E SHALL 段 3 のチャット画面に合わせて置き換えられ、ページの見出しが存在しない
ことを理由に失敗する検査を残さない。

8.8 WHEN 開発者が `mise run verify` を実行したとき、THE verify タスク SHALL 段 3 のユニットテストと `@smoke` の E2E を実行し、
API キーを表す環境変数が 1 つもなくネットワークに接続できない状態でも、接続できる状態と同じ合否を返す。

8.9 THE 段 3 の各合格判定テスト SHALL 実装より先に追加して失敗を確認し、その記録を残す。

8.10 THE 段 3 の各合格判定テスト SHALL 非空虚であることを実装時に確認し、壊した箇所と失敗のメッセージを research.md に
記録する。

### Requirement 9: 解説（`docs/stages/3-streaming-ui.md`）

学習者として、段 3 を「読む → 動かす → 改造する → テストで合格を確かめる」で進めたい（憲章 原則 2）。

**Acceptance Criteria**

9.1 THE 解説 SHALL 「読む」「動かす」「改造する」「テストで合格を確かめる」の 4 節をこの順で持つ。

9.2 THE 解説の「読む」節 SHALL `streamText`、UI message stream、`useChat`（`status` を含む）、Stop と中断の伝わり方、
再生成、定型のエラー文にする理由の 6 つを説明し、それぞれがストリーミング関数・チャットルート・チャット画面のどこに
当たるかを示す。

9.3 THE 解説の「読む」節 SHALL 段 2 の `generateText`（応答の完成を待って返す）と段 3 の `streamText`（届いた分から返す）
の違いを示す。

9.4 THE 解説の「動かす」節 SHALL Ollama の起動と allowlist の `ollama` のモデルの取得、開発サーバーを起動する mise
タスク、ブラウザで開くアドレス、送信・Stop・再生成で見える内容、Ollama が起動していないときに見える内容の順に手順を示す。

9.5 THE 解説の「改造する」節 SHALL 固定の system 文、または表示の仕方を書き換えて、画面やテストの結果の違いを確かめる
課題を 1 つ以上持つ。

9.6 THE 解説の「テストで合格を確かめる」節 SHALL 段 3 の合格条件（トークン単位の表示、Stop での中断）ごとに、合格を判定
するテストのパスを示し、そのパスはリポジトリに実在する。

9.7 THE 解説 SHALL モデル ID の文字列を書かず、allowlist を参照する形でモデルを示す。

9.8 THE 解説 SHALL 段 3 で扱わない話題（会話の永続化、ストリームの再接続、入力の上限とレート制限、ツール）について、
扱う段（段 5・段 8）または `from-genai-to-agentic-ai` へのリンクを示し、兄弟リポジトリの本文を写さない。

### Requirement 10: 依存の宣言と統治文書の同期

ラボの保守者として、段 3 で入る UI の依存を規律どおりに追加し、文書と実物を一致させたい（憲章 原則 8・9・10）。

**Acceptance Criteria**

10.1 THE 段 3 の plan SHALL 追加する第三者依存（`@ai-sdk/react`、Tailwind CSS v4 とその Next.js への組み込みに要る
パッケージ、ほかに必要になるもの）を、既存の依存で代替できない理由とともに宣言する。

10.2 THE `package.json` SHALL 10.1 で宣言していない第三者依存を含まない。

10.3 THE `package.json` SHALL 段 3 で追加する依存を exact な版番号で指定し、範囲指定と dist-tag を含まず、採用時点で
公開から 24 時間以上たった版に限る。

10.4 THE `package.json` SHALL shadcn/ui とその部品のための依存を含まない。

10.5 THE research.md SHALL 段 3 が依拠する API の主張（`streamText` から UI message stream の応答を作る方法、`useChat` が
送る要求の形と `status` の値、`stop()` と `regenerate()` の振る舞い、中断の信号の渡し方、エラーの印に入る文の決め方、
モックモデルでテキストの断片を流す方法、UI message stream の SSE の形）を、公式ドキュメント（同梱の
`node_modules/ai/docs/` と `node_modules/next/dist/docs/`）の確認と、実インストール・実行の結果で記録する。

10.6 THE 段 3 で追加・変更するファイル SHALL allowlist 以外にモデル ID を含まず、`mise run check:model-ids` が成功する。

10.7 THE `AGENTS.md` SHALL "Current state"、コマンド表（開発サーバーのタスク、`@smoke` 以外の E2E の実行方法）、
Architecture の `src/` の記述を段 3 完了後の状態に更新する。

10.8 THE steering（`tech.md` と `structure.md` の状態注記）SHALL 段 3 で導入した依存とファイルに合わせて更新される。

## Non-Functional Requirements

- **オフライン・決定論**: 段 3 の合格判定テストは API キー、ネットワーク、Ollama を必要とせず、同一コミットで同じ合否を
  返す（8.1、8.3、8.8）。Ollama への接続は開発者の手動の確認に限る（7.4、7.5、7.7）。E2E は再試行なし（`retries: 0`）
  のまま通る。
- **E2E の時間の待ち**: E2E は固定時間の待ち（`waitForTimeout` など）で同期せず、SSE モックが断片を送る順序と画面の状態で
  同期する。`@smoke` の 1 本は既定レーンの開発機で 10 秒以内に終わる（憲章の TODO(E2E_BUDGET) の目安 60 秒の内側）。初回
  実装時に実測して research.md に記録する。
- **ユニットテストの実行時間**: モックだけを使う段 3 のユニットテストは 1 件あたり 1 秒以内に終わる（既定レーンの開発機）。
- **アクセシビリティ**: 入力欄、送信、Stop、再生成はキーボードだけで操作でき、それぞれ支援技術が読み上げる名前を持つ（E2E
  は役割と名前で要素を探す）。応答中の表示と定型のエラー文は 3.7・6.6 に従う。
- **セキュリティ**: チャットルートとストリーミング関数は、メッセージの本文、system 文、SDK のエラー本文をブラウザへの
  エラーやログに出さない（2.8、6.4、6.5）。範囲は「前提」の脅威モデルに従う。ストリーミング関数のモジュールはクライアント
  バンドルに入らない（1.7）。入力の大きさの上限とレート制限は段 8 で扱い、段 3 では設けない。
- **版の扱い**: テストと文書は版番号を合否の条件にしない。文書に書く版番号は確認日つきの参考値とする（憲章 原則 9）。
- **言語**: spec、解説、steering の散文は日本語。コード、識別子、コメント、パス、コミットメッセージ、画面の文言（定型の
  エラー文を含む）、`AGENTS.md` は英語。

## Out of Scope / Future Work

- shadcn/ui の導入（部品が増える段 5 以降）。
- 会話の永続化（steering で範囲外）とストリームの再接続（resumable stream）。
- 利用者の入力の編集と送り直し。
- 構造化出力 `Output.object`（段 4）。
- ツール、ツール承認、停止条件 3 種（ステップ・トークン・実行時間）と停止理由（段 5）。段 3 の中断は利用者の Stop だけを扱う。
- `AI_PROVIDER` / `AI_MODEL` と `OLLAMA_BASE_URL` などの環境変数による切り替え（段 6）。
- 入力の件数・文字数・バイト数の上限とレート制限（400 / 413 / 429。段 8）。
- usage（トークン数）の画面表示と、`finishReason` などの結果の追加項目。
- 段 2 の hello スクリプトの `explain()` を `src/` の関数に移すこと（[act.md](../002-llm-call-basics/pdca/act.md) Next
  Actions 5）は、7.2 で hello スクリプトに触れる範囲で plan が判断する。要件としては求めない。

---

_Initialized: 2026-11-28T06:36:51Z_ | _Requirements generated: 2026-11-28_
