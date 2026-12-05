# 006-provider-abstraction

## Project Description

spec 006（プロバイダ抽象化）

段 6「プロバイダ抽象化」。OpenAI / Anthropic / Google / Ollama を環境変数 `AI_PROVIDER` で切り替え、使うモデルを
`AI_MODEL` でモデル allowlist（`src/lib/ai/model-allowlist.ts`）の中から選ぶ。コードを変えずに環境変数だけでプロバイダと
モデルが切り替わり、不正な値は起動時に Zod で拒否されることを学ぶ。すべてを API キーなしで決定論的に確かめられる形にする。

- 全体計画: [specs/000-development-plan/plan.md](../000-development-plan/plan.md) の §5 段 6、§7 M3、§3 の
  「`AI_MODEL` を環境変数で自由入力 → `model-allowlist.ts` を唯一の定義にし、環境変数は allowlist 内から選ぶ」
- 原則: [.sdd/memory/constitution.md](../../.sdd/memory/constitution.md)（特に原則 5 のモデルの注入と、モデル ID を
  allowlist だけに書くこと、`AI_PROVIDER` / `AI_MODEL` を allowlist 内の値だけ受け付け不正値を起動時に Zod で拒否すること。
  原則 7 の環境変数の Zod 検証と `server-only`。原則 8 の API キーを環境変数からのみ・サーバー側でのみ参照し、`.env.example`
  は変数名だけを置くこと。原則 10 の依存を plan に宣言してから足すこと、API キーを要する機能にキーがない場合のモック経路か
  スキップを持たせること）
- 段 6 の合格条件（plan §5）: 環境変数だけで切り替わる。不正値は起動時に Zod で拒否
- 計画上の想定ファイル（plan §5）: `src/lib/ai/model.ts`、`src/lib/ai/model-allowlist.ts`
- 学ぶこと（plan §5）: OpenAI / Anthropic / Google / Ollama を `AI_PROVIDER` で切替、モデル allowlist
- 唯一の定義（`AGENTS.md` の表）: プロバイダとモデルの選択（`AI_PROVIDER`、`AI_MODEL`）は `src/lib/ai/model.ts` だけが持ち、
  起動時の Zod 検証が守る（段 6 で導入予定）
- 前段: 段 1（[spec 001](../001-dev-environment-and-gates/spec.md)）の `model-allowlist.ts`（`PROVIDERS`、`MODEL_ALLOWLIST`）と
  `check:model-ids`、既存の `.env.example`（変数名だけ）。段 3（[spec 003](../003-streaming-ui/spec.md)）の `src/lib/ai/ollama.ts`
  （Ollama の接続先とモデルの唯一の定義、`OLLAMA_BASE_URL` は環境変数から読まない 7.3）。段 2・4・5 の手動スクリプト
  （`mise run hello` / `extract` / `agent`）とチャットのルートが、いまは `createOllamaModel()` を直接使っている
- 段 5 の振り返り（[act.md](../005-tools-and-approval/pdca/act.md) Next Actions 7）: 段 5 の予防策を入力にする。
  ウェーブごとの変異（PROVE をタスクの境界の中だけで終えない）、依存を注入する関数は plan の Error Handling に依存ごとの
  失敗の形を書き偽物に再現させる、`offline-verify-with-sandbox-exec` による最終の確認、Codex のレビューは `codex exec -o` で
  最後のメッセージだけを保存する（`tests/unit/review-size.test.ts` が 400 行を超えるファイルを拒否する）
- 依存: プロバイダごとの AI SDK パッケージ（`@ai-sdk/openai` など）を足すかどうかは plan で決め、足すなら plan に宣言する
  （原則 10）

## Clarifications

<!--
Populated by /sdd-init. Each session is recorded as:
### Session YYYY-MM-DD
- Q: <question> → A: <answer>
-->

### Session 2026-12-04

- Q: `AI_PROVIDER` と `AI_MODEL` がどちらも設定されていないとき、アプリと手動スクリプトはどう動くか？
  → A: **推奨案（Ollama を既定にする）**。`AI_PROVIDER` が未設定なら `ollama`、`AI_MODEL` が未設定なら、選んだプロバイダの
  allowlist の最初のモデルを使う。`.env.local` がなくても段 2〜5 の入口（`mise run hello` / `extract` / `agent`、チャットの
  ルート）がいまと同じに動き、既定では API キーを一度も必要としない。
- Q: 段 6 で `AI_PROVIDER` / `AI_MODEL` に従う入口はどれか？
  → A: **推奨案（チャットのルートと手動スクリプト 3 本のすべて）**。`/api/chat` と `mise run hello` / `extract` / `agent` は、
  どれも `src/lib/ai/model.ts` の 1 つの関数からモデルを受け取る。`createOllamaModel` はその関数の中の Ollama の分岐として残り、
  ほかのファイルからは直接呼ばない。切り替えの手段は 1 つだけにする。
- Q: `AI_PROVIDER` がクラウドのプロバイダ（`openai` / `anthropic` / `google`）で、その API キーの変数が空のとき、起動時に
  拒否するか、最初のモデル呼び出しで失敗させるか？
  → A: **推奨案（起動時に拒否する）**。`AI_PROVIDER` / `AI_MODEL` を検証する同じ Zod の検査が、選んだプロバイダの API キー
  （例: `ANTHROPIC_API_KEY`）が空でないことも求める。エラーは変数の名前だけを示し、値を出さない。Ollama はキーを要しない。
- Q: Web アプリで環境変数の値が不正なとき、「起動時に拒否する」とは、Next.js のサーバーが起動しないことか、起動したうえで
  チャットの要求に固定のエラーを返すことか？
  → A: **推奨案（サーバーが起動しない）**。サーバーの起動時に一度だけ検証し、不正な値なら `mise run dev` は変数の名前を示す
  固定のメッセージで止まる。憲章 原則 5 の「起動時に Zod で拒否する」を文字どおりに満たす。手動スクリプトも、モデルを呼ぶ前に
  0 でない終了コードで止まる。
- Q: `.env.example` にある `OLLAMA_BASE_URL` を、段 3 の決定（spec 003 7.3、環境変数から読まない）どおり固定のままにして
  行を消すか、環境変数から読むようにするか？
  → A: **推奨案（固定のまま、行を消す）**。Ollama の接続先は段 3 のとおり `src/lib/ai/ollama.ts` の固定値のままにする。
  `.env.example` には、アプリが実際に読む変数だけを置く。

### Session 2026-12-04（plan）

plan の調査（[research.md](research.md)）で確かめた事実に合わせた読み方。design の承認で確かめる。

- 前提「起動時」の「実行中に環境変数が変わっても読み直さない」→ **Web サーバーは起動時に一度だけ検証して不正なら終わる。
  チャットのルートは要求ごとに同じモデル選択関数でモデルを得て、記憶しない**（research.md ADR-5）。`next dev` は `.env.local` の
  変更を読み直し、`instrumentation.ts` とルートは別のバンドルで記憶を共有できないため。実行中に不正な値に変わったら、その要求は
  500 になり、値は出ない。解説は「変えたらサーバーを再起動する」と書く。手動スクリプトは 1 回の実行で 1 回だけ選ぶ。
- 3.1・3.2 の実現 → `src/instrumentation.ts` の `register` から、Node.js のランタイムのときだけ動的に読むモジュールで検証し、固定の
  文を出して `process.exit(1)` する（research.md I-5、ADR-4）。`next build` は環境変数に左右されない。
- 4.4 の `.env.local` → mise のタスクで `node --env-file-if-exists=.env.local` を使う。`.env.local` が無いとき Node が標準エラーに
  1 行の通知を出す（research.md I-8、ADR-7）。

## Scope

- In scope:
  - `src/lib/ai/model.ts`: プロバイダとモデルの選択の唯一の置き場。環境変数（`AI_PROVIDER`、`AI_MODEL`、選んだクラウドの
    プロバイダの API キー）を Zod で一度だけ検証し、選んだプロバイダのモデルオブジェクトを返す関数
  - 未設定のときの既定（`ollama` と、プロバイダの allowlist の最初のモデル）
  - 不正な値の起動時の拒否: 未知のプロバイダ、選んだプロバイダの allowlist にないモデル、クラウドのプロバイダで空の API キー。
    エラーは変数の名前と受け付ける値（allowlist の値）だけを示し、渡された値を出さない
  - Web サーバー（`mise run dev`）が不正な値で起動しないこと。手動スクリプト 3 本がモデルを呼ぶ前に止まること
  - 入口 4 つ（`/api/chat`、`mise run hello` / `extract` / `agent`）を `model.ts` 経由に切り替えること
  - OpenAI / Anthropic / Google のプロバイダのパッケージ（足すなら plan で宣言する）と、Ollama の既存の経路（`ollama.ts`）
  - `.env.example` の更新（`OLLAMA_BASE_URL` の行を消し、`AI_MODEL` の説明を allowlist に合わせる）
  - ユニットテスト（環境変数を引数で渡し、ネットワークに接続しない）、唯一の定義の走査テスト
  - `docs/stages/6-provider-abstraction.md`
- Out of scope:
  - クラウドのプロバイダへの実際の呼び出しを合格条件にすること（キーを持つ学習者が手動で試すだけ）
  - チャット画面にプロバイダやモデルを表示・選択する UI、要求ごとのプロバイダの切り替え
  - Ollama の接続先を環境変数で変えること（段 3 の 7.3 のまま）
  - allowlist のモデル ID の追加・変更（段 1 の R-5 の手順で別に行う）
  - プロバイダのフォールバック（1 つが失敗したら別のプロバイダへ）、コストの比較、プロバイダ固有の機能（推論の設定など）
  - 入力の上限とレート制限（段 8）

### 前提（spec 作成時に置いた仮定。plan で覆す場合は Clarifications に記録する）

- **起動時**: 検証は、Web サーバーと手動スクリプトのプロセスが始まるときに一度だけ行う。実行中に環境変数が変わっても
  読み直さない。Next.js canary で「不正な値ならサーバーが要求を受け付ける前に終わる」を実現する書き方は plan の research で
  確かめる。実現できない場合は、代わりの形を Clarifications に記録してユーザーに上げる。
- **値の読み方**: 空の文字列は未設定と同じに扱う（`.env.example` をそのまま写した `AI_PROVIDER=` で動くように）。それ以外の
  値は前後の空白を取り除かず、大文字・小文字も区別して、allowlist の値と完全に一致するものだけを受け付ける。
- **API キーの検査**: 空でないことだけを確かめる。形式（接頭辞や長さ）は検査しない。キーが正しいかは、モデルを呼んだときに
  段 2 の `CallFailedError` として分かる。選ばなかったプロバイダのキーは読まず、検証もしない。
- **値の優先順位**: シェルの環境変数と `.env.local` の両方に書かれていたら、シェルの値を使う（Next.js の既定と同じ）。手動
  スクリプトにも同じ規則を当てる。
- **既定のプロバイダの理由**: `ollama` はキーを要しないので、既定のまま動かすかぎり API キーを一度も読まない（憲章 原則 10 の
  「キーがない場合の経路」）。
- **モデルオブジェクトの生成**: プロバイダのモデルオブジェクトを作るだけではネットワークに接続しない（AI SDK のプロバイダの
  性質。plan の research で確かめる）。合格判定テストは、偽のキー（`changeme` のように明らかに偽の値）でモデルオブジェクトを
  作り、そのプロバイダとモデル ID を確かめるところまでとする。
- **段 2〜5 の関数**: `callModel`、`streamChat`、`extractTask`、`createGuardedAgent` はモデルを引数で受け取るので変えない。
  プロバイダごとの構造化出力やツール呼び出しの対応の違いは、解説で触れるだけにする。
- **漏えい防止の脅威モデル**: 段 2〜5 と同じく、通常の実装の回帰（エラーにキーや渡された値をそのまま入れる変更など）を防ぐ
  ためのもので、テストを意図的にすり抜ける書き換えまでは対象にしない。

## Glossary

| Term | Definition |
|------|------------|
| プロバイダ | モデルを提供する相手。段 6 では `openai`、`anthropic`、`google`、`ollama` の 4 つ（`model-allowlist.ts` の `PROVIDERS`） |
| クラウドのプロバイダ | API キーを要するプロバイダ。`openai`、`anthropic`、`google` の 3 つ |
| allowlist | `src/lib/ai/model-allowlist.ts` の `MODEL_ALLOWLIST`。プロバイダごとに使ってよいモデル ID を並べた、モデル ID の唯一の定義 |
| 既定のモデル | あるプロバイダの allowlist の最初のモデル ID |
| モデル設定 | 検証を通った、プロバイダとモデル ID の組（と、クラウドのプロバイダならその API キー） |
| モデル選択関数 | `src/lib/ai/model.ts` が公開する、環境変数の値からモデル設定を作り、そのプロバイダのモデルオブジェクトを返す関数。名前と形は plan で決める |
| モデルオブジェクト | AI SDK の言語モデル。段 2〜5 の関数が引数で受け取るもの |
| API キーの変数 | クラウドのプロバイダごとに 1 つの環境変数。`OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GOOGLE_GENERATIVE_AI_API_KEY`（`.env.example` の既存の名前） |
| 設定エラー | 環境変数の値が不正なときのエラー。不正だった変数の名前を持ち、渡された値を持たない |
| 入口 | 実際のモデルを呼ぶ 4 つのコード: チャットのルート（`/api/chat`）と、手動スクリプト `scripts/hello.ts`・`scripts/extract-task.ts`・`scripts/task-agent.ts` |
| Web サーバー | `mise run dev`（`next dev`）で起動する Next.js のサーバー。本番の起動（`next start`）も含む |
| 解説 | `docs/stages/6-provider-abstraction.md` |
| research.md | `specs/006-provider-abstraction/research.md`。公式ドキュメントと実測による根拠の記録 |
| 非空虚 | 対象のロジックを壊すと、そのテストが失敗することを確認済みであること |

## Requirements

<!--
Generated by /sdd-spec in EARS format. Each requirement heading carries a
leading NUMERIC id only (e.g. "Requirement 1"). Acceptance criteria are
numbered hierarchically (1.1, 1.2). Keywords WHEN / WHILE / IF / THEN /
WHERE / THE / SHALL are kept in English; the rest is Japanese.
-->

### Requirement 1: 環境変数からのモデル設定と既定値

学習者として、コードを変えずに環境変数だけでプロバイダとモデルを選び、何も書かなければいまと同じ Ollama で動かしたい
（plan §5 段 6、憲章 原則 5、Clarifications 2026-12-04 の 1 問目）。

**Acceptance Criteria**

1.1 THE モデル選択関数 SHALL `AI_PROVIDER`、`AI_MODEL`、API キーの変数の値を引数で受け取れ、テストがプロセスの環境変数を
書き換えずに任意の値を渡せる。

1.2 WHEN `AI_PROVIDER` が未設定か空の文字列のとき、THE モデル選択関数 SHALL プロバイダを `ollama` とする。

1.3 WHEN `AI_MODEL` が未設定か空の文字列のとき、THE モデル選択関数 SHALL 選んだプロバイダの既定のモデルを使う。

1.4 WHEN `AI_PROVIDER` が `PROVIDERS` の 1 つで、`AI_MODEL` がそのプロバイダの allowlist の 1 つのとき、THE モデル選択関数
SHALL そのプロバイダとモデル ID のモデルオブジェクトを返す。

1.5 WHEN `AI_PROVIDER` がクラウドのプロバイダで、その API キーの変数が空でないとき、THE モデル選択関数 SHALL そのキーを
使うモデルオブジェクトを返す。

1.6 WHILE プロバイダが `ollama` のとき、THE モデル選択関数 SHALL API キーの変数を 1 つも読まず、段 3 の `src/lib/ai/ollama.ts`
の接続先と設定（構造化出力の JSON スキーマを届ける設定を含む）のモデルオブジェクトを返す。

1.7 WHEN 4 つのプロバイダのどれかのモデルオブジェクトを返すとき、THE モデル選択関数 SHALL ネットワークに接続しない。

1.8 THE モデル選択関数 SHALL モデル ID の文字列を自分で書かず、allowlist の値だけを使う。

### Requirement 2: 不正な値の拒否

学習者として、綴りの誤りや allowlist にないモデル、キーの書き忘れを、モデルを呼ぶ前に、何を直せばよいか分かる形で
知りたい（憲章 原則 5・7、Clarifications 2026-12-04 の 3 問目）。

**Acceptance Criteria**

2.1 IF `AI_PROVIDER` が空でなく `PROVIDERS` のどれとも完全に一致しない（大文字・小文字の違い、前後の空白を含む）場合、
THEN THE モデル選択関数 SHALL 変数の名前 `AI_PROVIDER` と、受け付ける 4 つの値を持つ設定エラーを投げる。

2.2 IF `AI_MODEL` が空でなく、選んだプロバイダの allowlist のどれとも完全に一致しない（ほかのプロバイダの allowlist にある
ID を含む）場合、THEN THE モデル選択関数 SHALL 変数の名前 `AI_MODEL` と、そのプロバイダの allowlist の値を持つ設定エラーを
投げる。

2.3 IF `AI_PROVIDER` がクラウドのプロバイダで、その API キーの変数が未設定か空の文字列の場合、THEN THE モデル選択関数 SHALL
その API キーの変数の名前を持つ設定エラーを投げる。

2.4 IF 2.1 と 2.2 の両方に当たる場合、THEN THE モデル選択関数 SHALL `AI_PROVIDER` の設定エラーを投げる（プロバイダが
決まらないとモデルを検証できないため）。

2.5 IF 2.2 と 2.3 の両方に当たる場合、THEN THE モデル選択関数 SHALL 不正な変数をすべて名前で示す設定エラーを 1 つ投げる
（学習者が 1 回で直せるように）。

2.6 THE 設定エラー SHALL メッセージ、原因、列挙できるすべてのプロパティのどこにも、渡された `AI_PROVIDER`・`AI_MODEL` の値と
API キーの値を含めない。

2.7 THE 設定エラー SHALL 呼び出し側が `instanceof` でほかのエラー（段 2 の `CallFailedError` など）と区別できる型を持つ。

2.8 THE モデル選択関数 SHALL 環境変数の値を Zod のスキーマ 1 つで検証し、検証を通った値だけを使う。

### Requirement 3: 起動時の拒否

学習者として、環境変数の誤りを、最初のチャットやモデル呼び出しを待たずに、起動した瞬間に知りたい（憲章 原則 5 の
「起動時に Zod で拒否する」、Clarifications 2026-12-04 の 4 問目）。

**Acceptance Criteria**

3.1 WHEN Web サーバーが起動するとき、THE Web サーバー SHALL 要求を受け付ける前に、モデル選択関数と同じ検証を一度だけ行う。

3.2 IF 3.1 の検証が設定エラーになった場合、THEN THE Web サーバー SHALL 要求を受け付けずに終了し、不正な変数の名前を示す
固定のメッセージを表示する。

3.3 WHEN 手動スクリプト（`mise run hello` / `extract` / `agent`）が始まるとき、THE 手動スクリプト SHALL モデルを呼ぶ前に
モデル選択関数でモデルを得る。

3.4 IF 3.3 で設定エラーになった場合、THEN THE 手動スクリプト SHALL モデルを一度も呼ばずに、不正な変数の名前を示す固定の
メッセージを表示し、0 でない終了コードで終わる。

3.5 THE 3.2 と 3.4 のメッセージ SHALL 渡された値と API キーの値を含めず、`.env.example` か解説を案内する。

3.6 WHILE 環境変数が未設定のとき、THE Web サーバー SHALL 段 3 と同じに起動し、要求を受け付ける（1.2・1.3 の既定）。

### Requirement 4: 入口の切り替え

学習者として、チャットの画面でも端末のスクリプトでも、同じ環境変数で同じプロバイダとモデルが使われてほしい
（Clarifications 2026-12-04 の 2 問目）。

**Acceptance Criteria**

4.1 THE チャットのルート（`/api/chat`） SHALL モデル選択関数が返すモデルオブジェクトを段 3 の処理に渡し、ほかの方法で
モデルを作らない。

4.2 THE 手動スクリプト 3 本 SHALL モデル選択関数が返すモデルオブジェクトを段 2・4・5 の関数に渡し、ほかの方法でモデルを
作らない。

4.3 THE `src/lib/ai/ollama.ts` の Ollama のモデルの生成 SHALL モデル選択関数からだけ呼ばれ、入口から直接呼ばれない。

4.4 WHEN 手動スクリプトを mise のタスクで実行したとき、THE 手動スクリプト SHALL シェルの環境変数と、リポジトリのルートの
`.env.local`（あれば）の値を読み、両方にある変数はシェルの値を使う。

4.5 WHEN 手動スクリプトがモデルを呼ぶ前、THE 手動スクリプト SHALL 使うプロバイダとモデル ID（allowlist の値）を表示し、
API キーの値は表示しない。

4.6 IF 手動スクリプトのモデル呼び出しが失敗し、プロバイダが `ollama` でない場合、THEN THE 手動スクリプト SHALL Ollama の
起動やモデルの取得（`ollama pull`）の案内を表示しない。

4.7 WHILE プロバイダが `ollama` のとき、THE 手動スクリプト SHALL 段 2・4・5 と同じ案内（Ollama の起動、モデルの取得）を
表示する。

4.8 WHEN チャットの要求を処理するとき、THE チャットのルート SHALL 要求の本文からプロバイダやモデルを受け取らない（選択は
サーバーの環境変数だけで決まる）。

### Requirement 5: 秘密情報と唯一の定義

ラボの保守者として、API キーがサーバーの外へ出ず、プロバイダの選択が 1 か所だけにあることを、テストで守らせたい
（憲章 原則 5・7・8、`AGENTS.md` の唯一の定義の表）。

**Acceptance Criteria**

5.1 THE モデル選択関数を含むモジュール SHALL サーバー専用の印（`server-only`）を持つ。

5.2 THE `src/`・`scripts/`・`tests/` のファイル SHALL `AI_PROVIDER`、`AI_MODEL`、API キーの変数を、モデル選択関数を含む
モジュールと 3.1 の起動時の検証の置き場のほかで環境変数から読まない（テストとテスト fixture が値を渡すことは除く）。走査
テストがこれを検査する。

5.3 THE `src/`・`scripts/`・`tests/` のファイル SHALL OpenAI・Anthropic・Google のプロバイダのモデルオブジェクトの生成を、
モデル選択関数を含むモジュールのほかに書かない（テスト fixture は除く）。走査テストがこれを検査する。

5.4 THE 段 3 の唯一の定義の走査（`tests/unit/chat-contract.test.ts`：Ollama の接続先とプロバイダの生成は `ollama.ts` だけ）
SHALL 段 6 のあとも成功する。

5.5 THE Web サーバー、手動スクリプト、モデル選択関数 SHALL API キーの値をログ、エラー、画面、クライアントへの応答に出さない。

5.6 THE `.env.example` SHALL 変数の名前と説明だけを持ち、値を持たない。`OLLAMA_BASE_URL` の行を持たず、`AI_MODEL` の説明は
「選んだプロバイダの allowlist（`src/lib/ai/model-allowlist.ts`）の値」とし、未設定のときの既定（1.2・1.3）を書く。

5.7 THE テストが使う API キーの値 SHALL 明らかに偽の値（`changeme` など）とし、シークレットスキャン（`mise run check:secrets`
と pre-commit の gitleaks）が検出しない。

### Requirement 6: verify の独立

ラボの保守者として、学習者が `.env.local` やシェルにどんなプロバイダを設定していても、`mise run verify` が同じ合否を返して
ほしい（憲章 原則 3）。

**Acceptance Criteria**

6.1 THE verify タスク SHALL シェルの `AI_PROVIDER`・`AI_MODEL`・API キーの変数の有無と値、`.env.local` の有無と中身に
かかわらず、同一コミットで同じ合否を返す。

6.2 THE E2E テストが起動する Web サーバー SHALL 学習者の `AI_PROVIDER`・`AI_MODEL`・API キーの変数に左右されず、3.6 の既定の
状態で起動する。

6.3 THE 合格判定テスト SHALL プロセスの環境変数を読まずに、値を引数で渡してモデル選択関数を検証する（1.1）。

### Requirement 7: 合格判定テスト

学習者とラボの保守者として、段 6 の到達をネットワークも API キーもない環境で、同じ結果になるテストで判定したい
（plan §5 段 6 の合格条件「環境変数だけで切り替わる。不正値は起動時に Zod で拒否」、憲章 原則 3・4・5）。

**Acceptance Criteria**

7.1 THE 合格判定テスト SHALL `tests/unit/` に置き、実 LLM、Ollama、クラウドのプロバイダ、ネットワークに接続しない。

7.2 THE 合格判定テスト SHALL 4 つのプロバイダのそれぞれについて、環境変数の値だけを変えてモデル選択関数を呼び、返った
モデルオブジェクトのプロバイダとモデル ID が選んだものになることを検証する（1.4・1.5・1.6）。

7.3 THE 合格判定テスト SHALL 既定（1.2・1.3）を、未設定と空の文字列の両方で検証する。

7.4 THE 合格判定テスト SHALL 2.1〜2.5 の拒否を、それぞれ少なくとも 1 つの値で検証し、2.1 には大文字・小文字の違いと前後の
空白、2.2 にはほかのプロバイダの allowlist にある ID を含める。

7.5 THE 合格判定テスト SHALL 2.6 と 3.5 の「含めない」を、エラーの全体（メッセージ、原因、列挙できるすべてのプロパティ）を
調べる形で検証する（[leak-check-inspects-the-whole-error](../../.sdd/patterns/leak-check-inspects-the-whole-error.md)）。

7.6 THE 合格判定テスト SHALL 3.2（不正な値で Web サーバーが要求を受け付けずに終わる）を、少なくとも 1 つの不正な値で、
実際にサーバーのプロセスを起動して検証する。そのテストはネットワークの外へ接続しない。

7.7 THE 合格判定テスト SHALL 3.4（手動スクリプトがモデルを呼ばずに 0 でない終了コードで終わる）を、少なくとも 1 本の
スクリプトで検証する。

7.8 THE 合格判定テスト SHALL 5.1（サーバー専用の印）、5.2・5.3（走査）を、`mise run verify` の中で検査する。

7.9 WHEN 開発者が `mise run verify` を実行したとき、THE verify タスク SHALL 段 6 の合格判定テストと走査テストを実行し、
API キーを表す環境変数が 1 つもなくネットワークに接続できない状態でも、接続できる状態と同じ合否を返す。

7.10 THE 段 6 の各合格判定テスト SHALL 実装より先に追加して失敗を確認し、その記録を残す。

7.11 THE 段 6 の各合格判定テスト SHALL 非空虚であることを実装時に確認し、壊した箇所と失敗のメッセージを research.md に
記録する。変異はコードのウェーブごとに入れ、生き残った変異は、テストで閉じる・等価または二重の防御として契約の文を添えて
記録する・ユーザーに上げる、のいずれかに分ける（段 5 の振り返り）。

### Requirement 8: 解説（`docs/stages/6-provider-abstraction.md`）

学習者として、段 6 を「読む → 動かす → 改造する → テストで合格を確かめる」で進め、プロバイダを切り替えるときに何が
変わり何が変わらないかを知りたい（憲章 原則 1・2）。

**Acceptance Criteria**

8.1 THE 解説 SHALL 「読む」「動かす」「改造する」「テストで合格を確かめる」の 4 節をこの順で持つ。

8.2 THE 解説の「読む」節 SHALL モデルを引数で注入しているので段 2〜5 の関数を変えずにプロバイダを替えられること、
allowlist で選べるモデルを限る理由、境界で一度だけ Zod で検証する理由、API キーをサーバー側だけで読む理由を説明し、それぞれが
`model.ts` のどこに当たるかを示す。

8.3 THE 解説の「動かす」節 SHALL 既定（何も書かずに Ollama）で動かす手順と、`.env.local` に `AI_PROVIDER`・`AI_MODEL`・
API キーを書いてクラウドのプロバイダに切り替える手順を示し、後者は API キーを持つ学習者だけの任意の手順であることを書く。

8.4 THE 解説の「改造する」節 SHALL わざと不正な値（未知のプロバイダ、ほかのプロバイダのモデル、空のキー）を書いて、起動時の
拒否のメッセージを確かめる課題を 1 つ以上持つ。

8.5 THE 解説の「テストで合格を確かめる」節 SHALL 段 6 の合格条件（環境変数だけで切り替わる、不正値は起動時に Zod で拒否）
ごとに、合格を判定するテストのパスを示し、そのパスはリポジトリに実在する。

8.6 THE 解説 SHALL モデル ID の文字列を書かず、allowlist を参照する形でモデルを示す。

8.7 THE 解説 SHALL プロバイダごとに構造化出力やツール呼び出しの対応が違いうることに触れ、AI SDK の文書へのリンクを示し、
兄弟リポジトリの本文を写さない。

### Requirement 9: 依存と統治文書の同期

ラボの保守者として、段 6 で足す依存を plan で宣言してから入れ、文書と実物を一致させたい（憲章 原則 9・10）。

**Acceptance Criteria**

9.1 THE `package.json` SHALL 段 6 で、plan が宣言した第三者依存だけを、既存の依存で代替できない理由とともに追加し、版を
exact に pin する（原則 9・10）。

9.2 THE research.md SHALL 段 6 が依拠する主張（各プロバイダのモデルオブジェクトの作り方と API キーの渡し方、モデルオブジェクトの
生成がネットワークに接続しないこと、テストでプロバイダとモデル ID を確かめる方法、Next.js canary で起動時に検証して不正な値で
終了させる書き方、手動スクリプトが `.env.local` を読む方法）を、同梱の文書（`node_modules/ai/docs/`、
`node_modules/next/dist/docs/`）の確認と実行の結果で記録する。

9.3 THE 段 6 で追加・変更するファイル SHALL allowlist 以外にモデル ID を含まず、`mise run check:model-ids` が成功する。

9.4 THE `AGENTS.md` SHALL "Current state"、Architecture の `src/` の記述、唯一の定義の表（プロバイダ選択の行を「in place」にし、
守らせる検査を実物に合わせる）、コマンド表の手動スクリプトの説明（Ollama 以外も選べること）を段 6 完了後の状態に更新する。

9.5 THE steering（`tech.md` の Stack・状態注記、`structure.md` の状態注記、Directory Map、Single Points of Definition、
Import / Dependency Rules）SHALL 段 6 で足したファイルと依存に合わせて更新される。

## Non-Functional Requirements

- **オフライン・決定論**: 段 6 の合格判定テストと走査テストは API キーとネットワークを必要とせず、同一コミットで同じ合否を
  返す（6.1、7.1、7.9）。クラウドのプロバイダと Ollama への接続は、入口の手動実行に限る。
- **テストの実行時間**: モックだけのテストは `{ timeout: 1000 }` で 1 件 1 秒以内を強制する（tech.md の Testing）。子プロセスを
  起動するテスト（7.6・7.7）は既存の慣例（120 秒のタイムアウト）に従い、実装時に計測した数値をタスクの記録に残す。
- **起動時の拒否の速さ**: 不正な値のとき、Web サーバーは起動の開始から 30 秒以内に、手動スクリプトは 5 秒以内に、3.2・3.4 の
  メッセージを表示して終わる（既定レーンの開発機）。初回実装時に実測し、research.md に記録する。
- **セキュリティ**: API キーは環境変数からだけ、サーバー側でだけ読む。キーと渡された値はエラー・ログ・画面・クライアントへの
  応答に出ない（2.6、3.5、5.5）。モデル選択関数のモジュールはクライアントバンドルに入らない（5.1）。プロバイダの選択は
  サーバーの環境変数だけで決まり、要求の本文では変わらない（4.8）。
- **版の扱い**: テストと文書は版番号を合否の条件にしない。文書に書く版番号は確認日つきの参考値とする（憲章 原則 9）。
- **言語**: spec、解説、steering の散文は日本語。コード、識別子、コメント、パス、コミットメッセージ、`AGENTS.md` は英語。
  設定エラーと手動スクリプトの表示の文面は英語にする（D6）。

## Out of Scope / Future Work

- クラウドのプロバイダへの実際の呼び出しを、verify・フック・CI で確かめること（キーを要し、決定論的でない）。
- チャット画面でのプロバイダ・モデルの表示と選択、要求ごとの切り替え。
- Ollama の接続先の環境変数化（段 3 の 7.3 のまま）。
- allowlist のモデル ID の追加・変更。段 1 の R-5 と同じ手順（公式ドキュメントでの確認）で別の作業として行う。
- プロバイダのフォールバック、コストやトークン単価の比較、プロバイダ固有の設定（推論の強さ、キャッシュなど）。
- AI Gateway のような、複数のプロバイダを 1 つの窓口にまとめる外部サービス（原則 10 の外部サービスの追加に当たる）。
- 入力の上限とレート制限（段 8）。

---

_Initialized: 2026-12-04T13:26:51Z_ | _Requirements generated: 2026-12-04_
