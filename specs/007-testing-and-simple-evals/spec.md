# 007-testing-and-simple-evals

<!-- status: complete -->

## Project Description

spec 007（テストと簡易評価）

段 7「テストと簡易評価」。段 2〜6 で使ってきたテストの書き方（`ai/test` の `MockLanguageModelV4` によるモックモデル、
E2E の UI message stream（SSE）のモック、未モックの通信を失敗させるネットワークの遮断）を、学習者が自分で使える形で
学ぶ。あわせて、LLM の出力をルールベースで採点する簡易評価を加える。すべてを API キーなしで決定論的に確かめられる形にする。

- 全体計画: [specs/000-development-plan/plan.md](../000-development-plan/plan.md) の §5 段 7、§7 M4
- 原則: [.sdd/memory/constitution.md](../../.sdd/memory/constitution.md)（特に原則 1 の「本格的な Agent Evals を実装しない」、
  原則 3 のオフラインで決定論的な verify と未モックの通信の失敗・0 件の失敗・非空虚、原則 4 のテスト先行、原則 5 の
  モックモデルの注入、原則 8 の生のプロンプトを出力しないこと、原則 10 の依存を plan に宣言してから足すこと、
  Additional Constraints の「テストのモック」と「品質目標」）
- 段 7 の合格条件（plan §5）: gate がネットワークなしで通る。未モックの通信はテスト失敗
- 計画上の想定ファイル（plan §5）: `tests/unit/*`、`tests/e2e/*`
- 学ぶこと（plan §5）: `MockLanguageModelV4`、SSE モック（Playwright `page.route`、または `/api/chat` だけの `fetch` の
  差し替え。憲章 1.1.1）、出力の採点（ルールベース）
- 範囲の上限（[product.md](../../.sdd/steering/product.md) Out of Scope）: 本格的な Agent Evals は扱わず、段 7 のルールベース
  採点までに留める
- 前段: 段 1（[spec 001](../001-dev-environment-and-gates/spec.md)）の Vitest / Playwright のネットワークの遮断
  （`tests/unit/setup/network-guard.ts`、`tests/e2e/fixtures.ts`）と 0 件の失敗、ゲートの自己検査。段 3
  （[spec 003](../003-streaming-ui/spec.md)）の `tests/e2e/helpers/chat-mock.ts`（`routeChat`、`installStreamingChat`）。
  段 4（[spec 004](../004-structured-output/spec.md)）の `extractTask` と `TASK_SCHEMA`、手動スクリプト `mise run extract`。
  段 6（[spec 006](../006-provider-abstraction/spec.md)）の `selectModelFromEnv` と `scripts/model-choice.ts`（`chooseModel`、
  `connectionHelp`）。段 2〜6 のモックモデルを使うユニットテストと `tests/unit/helpers/agent-mock.ts`
- 憲章の未決事項: TODO(BRANCH_COVERAGE)（分岐カバレッジのしきい値）、TODO(E2E_BUDGET)（pre-push の E2E smoke の時間上限）
- 段 6 の振り返り（[act.md](../006-provider-abstraction/pdca/act.md) Next Actions 4・7）: 開いた LOW 3 件（(a) `hello` の
  子プロセスのテストにネットワークの遮断が無い、(b) 孫プロセスの片付けが「確かめてから止める」の順、(c) 記録だけ）と、
  段 6 の予防策（波ごとのゲートの外の grep、規則をいまの木に当てる、`removed by`、OS のプロセスを失敗の形に、遅延の変異、
  記録の数の横のコマンド）を入力にする

## Clarifications

<!--
Populated by /sdd-init. Each session is recorded as:
### Session YYYY-MM-DD
- Q: <question> → A: <answer>
-->

### Session 2026-12-05

- Q: 段 7 の簡易評価（ルールベース採点）では、どの LLM 出力を採点するか？
  → A: **推奨案（`extractTask` の結果）**。段 4 の構造化出力（`title`・`priority`・`dueDate`）を、固定の評価ケースの期待値と
  ルール（完全一致、語を含む、`null`）で採点する。型があるので採点が決定論的で読みやすい。自由文の返答（段 2 の `callModel`）と
  エージェントの実行（段 5）は採点しない。
- Q: 簡易評価をどこで、どの合否で動かすか？
  → A: **推奨案（テストと手動の表示だけ）**。verify では、採点関数と評価の流れをモックモデルの出力で検査する。実モデルでの評価は
  手動のタスク（`mise run eval`。verify・フック・CI の外）で、ケースごとの結果と合格率を表示する。終了コードは、設定の誤りと
  モデルの呼び出しの失敗のときだけ 0 以外にし、合格率では変えない。
- Q: 憲章の未決事項 2 件（TODO(BRANCH_COVERAGE)、TODO(E2E_BUDGET)）を段 7 で決めるか？
  → A: **推奨案（両方決める）**。実測のベースラインを取り、分岐カバレッジのしきい値と pre-push の E2E smoke の時間上限を決めて
  ゲートに入れ、憲章を改正する。カバレッジの計測の依存を足すなら plan で宣言する（原則 10）。
- Q: 段 6 の振り返りで開いた LOW 2 件（`hello` の子プロセスのテストにネットワークの遮断が無い、孫プロセスの片付けの順序）を
  段 7 で直すか？
  → A: **推奨案（両方直す）**。(a) は段 7 の合格条件「未モックの通信はテスト失敗」そのもの、(b) は同じ種類のテストの片付けなので
  一緒に直す。

## Scope

- In scope:
  - 採点関数: `extractTask` の結果（タスク）を、評価ケースの期待値とルールで採点し、ルールごとの合否とケースの合否を返す、
    モデルを呼ばない純粋な関数
  - 評価セット: 入力文・基準日・期待値を持つ評価ケースの固定の集合（6〜10 件）。読み込むときに Zod で検証する
  - 評価の流れ: 評価セットの各ケースを、注入されたモデルで `extractTask` に通して採点し、ケースごとの結果と合格率をまとめる関数
  - 手動の評価スクリプトと mise タスク `eval`（`AI_PROVIDER` / `AI_MODEL` が選ぶモデル、既定は Ollama。verify・フック・CI の外）
  - 採点と評価の流れの、モックモデルによる決定論的なユニットテスト
  - 単体テストが起動する手動スクリプトの子プロセスへのネットワークの遮断（段 6 の LOW (a)）と、子プロセスのテストの片付けの
    修正（段 6 の LOW (b)）
  - 分岐カバレッジの計測としきい値（TODO(BRANCH_COVERAGE)）、pre-push の E2E smoke の時間上限（TODO(E2E_BUDGET)）と、
    それを決める憲章の改正
  - `docs/stages/7-testing-and-simple-evals.md`（モックモデル・SSE モック・ネットワークの遮断・ルールベース採点の解説）
- Out of scope:
  - 本格的な Agent Evals（LLM による採点、統計的な比較、評価結果の保存と推移の追跡、データセットの管理）。卒業先の
    `from-genai-to-agentic-ai` の該当モジュールへリンクする（憲章 原則 1）
  - 自由文の返答（段 2 の `callModel`、段 3 のチャット）とエージェントの実行（段 5）の採点
  - 合格率をゲートにすること（手動の評価の合格率で終了コードを変えない。verify・CI で実モデルを呼ばない）
  - `extractTask` と `TASK_SCHEMA` の変更（段 4 のまま使う）
  - 既存のテスト基盤（ネットワークの遮断、0 件の失敗、`chat-mock.ts`）の作り直し。段 7 は解説で使い方を示し、足りない
    遮断（子プロセス）だけを足す
  - 入力の上限とレート制限（段 8）

### 前提（spec 作成時に置いた仮定。plan で覆す場合は Clarifications に記録する）

- **採点のルール**: `priority` は期待値との完全一致。`dueDate` は期待値（`YYYY-MM-DD` か `null`）との完全一致。`title` は、
  ケースが挙げる語をすべて含むこと（大文字・小文字を区別しない）。モデルが書く `title` の文は毎回変わるので、完全一致を
  求めない。ルールの名前と判定の細部（空白の扱いなど）は plan で決める。
- **基準日**: 各評価ケースが自分の基準日を持つ。評価は時計を読まない。相対的な日付（「金曜まで」）の期待値は、その基準日から
  決まる。
- **表示してよいもの**: ケースの ID、ルールの名前と合否、`priority`・`dueDate` の期待値と実際の値（閉じた語彙と日付）、合格数と
  合格率、トークンの使用量。入力文、`title` の値、モデルの生の応答、エラーオブジェクトは表示しない（憲章 原則 8 の「生の
  プロンプトをログに出さない」。段 4 のスクリプトと同じ線）。
- **返答がタスクでないとき**: `extractTask` が `ExtractFailedError` を返したケースは、評価の結果として不合格とし、理由
  （`unparsable` / `schema-mismatch` と、合わなかったフィールドの名前）を示す。評価は次のケースへ進む。呼び出しの失敗
  （`CallFailedError`）は評価の結果ではなく、評価そのものの失敗とする。
- **実モデルの結果の揺れ**: 同じケースでも実モデルの結果は実行ごとに変わりうる。手動の評価の合格率は、比べるための目安であり
  合否ではない（解説で説明する）。
- **カバレッジの対象**: しきい値を掛ける対象は、ユニットテストが直接読み込む `src/lib/` のコードとする（子プロセスで動く
  `scripts/` と、E2E が触る `src/app/` は計測に入らない）。対象の正確な範囲、計測の道具、しきい値の値は plan の research で実測して
  決める。
- **時間上限の余裕**: E2E smoke の時間上限は、実測した時間に余裕を持たせて決め、遅い環境（CI）でも同一コミットの合否が
  変わらないようにする（憲章 原則 3）。
- **漏えい防止の脅威モデル**: 段 2〜6 と同じく、通常の実装の回帰を防ぐためのもので、テストを意図的にすり抜ける書き換えまでは
  対象にしない。

## Glossary

| Term | Definition |
|------|------------|
| 評価ケース | 評価の 1 件。ID、入力文、基準日、期待値（`priority`、`dueDate`、`title` が含むべき語）を持つ |
| 評価セット | 評価ケースの固定の集合。リポジトリにコミットされ、評価の流れと評価スクリプトが使う |
| ルール | 1 つのフィールドの合否を決める判定（`priority` の一致、`dueDate` の一致、`title` の語の包含） |
| 採点関数 | 1 件のタスクと 1 件の評価ケースから、ルールごとの合否とケースの合否を返す関数。モデルを呼ばない |
| 採点結果 | 1 件の評価ケースの結果。ケースの ID、ルールごとの合否、ケースの合否（すべてのルールが合格のときだけ合格）、または返答がタスクでなかった理由 |
| 評価の流れ | 評価セットの各ケースを、注入されたモデルで `extractTask` に通し、採点結果を集める関数 |
| 合格率 | 合格したケースの数 ÷ 評価セットのケースの数 |
| 評価スクリプト | `mise run eval` が動かす手動のスクリプト。実モデルで評価の流れを動かし、結果を表示する |
| 子プロセスのネットワークの遮断 | 単体テストが起動するスクリプトの子プロセスの中で、未モックの通信をテストの失敗にする仕組み |
| 分岐カバレッジ | ユニットテストが通った条件分岐の割合。しきい値を下回ると verify が失敗する |
| E2E の時間上限 | pre-push と verify が動かす E2E smoke（`mise run e2e`）の実行時間の上限 |
| 解説 | `docs/stages/7-testing-and-simple-evals.md` |
| research.md | `specs/007-testing-and-simple-evals/research.md`。公式ドキュメントと実測による根拠の記録 |
| 非空虚 | 対象のロジックを壊すと、そのテストが失敗することを確認済みであること |

## Requirements

### Requirement 1: 採点関数

学習者は、LLM の構造化出力を「期待値とルール」で機械的に採点する最小の形を学ぶ。採点は決定論的で、モデルを呼ばない。

**Acceptance Criteria**

1.1 THE 採点関数 SHALL 1 件のタスクと 1 件の評価ケースを受け取り、`priority`・`dueDate`・`title` の 3 つのルールそれぞれの合否と、
ケースの合否を返す。

1.2 WHEN タスクの `priority` が評価ケースの期待値と一致するとき, THE 採点関数 SHALL `priority` のルールを合格とする。

1.3 WHEN タスクの `dueDate` が評価ケースの期待値（`YYYY-MM-DD` の日付か `null`）と一致するとき, THE 採点関数 SHALL `dueDate` のルールを
合格とする。

1.4 IF 評価ケースが期待する `dueDate` が `null` で、タスクの `dueDate` が日付であるとき（またはその逆のとき）, THEN THE 採点関数 SHALL
`dueDate` のルールを不合格とする。

1.5 WHEN タスクの `title` が、評価ケースの挙げる語を大文字・小文字を区別せずにすべて含むとき, THE 採点関数 SHALL `title` のルールを
合格とする。

1.6 IF タスクの `title` が評価ケースの挙げる語の 1 つでも含まないとき, THEN THE 採点関数 SHALL `title` のルールを不合格とする。

1.7 THE 採点関数 SHALL 3 つのルールがすべて合格のときだけケースを合格とする。

1.8 THE 採点関数 SHALL 同じ入力に対して常に同じ結果を返し、モデル・時計・ネットワーク・ファイルに触れない。

1.9 THE 採点関数 SHALL 結果に `title` の値と入力文を含めない。

### Requirement 2: 評価セット

評価のケースは固定でコミットされ、学習者がケースを足して試せる。壊れたケースはモデルを呼ぶ前に分かる。

**Acceptance Criteria**

2.1 THE 評価セット SHALL 6 件以上 10 件以下の評価ケースを持つ。

2.2 THE 評価セット SHALL 3 つの `priority`（`low`・`medium`・`high`）のそれぞれを期待値とするケースを少なくとも 1 件ずつ持つ。

2.3 THE 評価セット SHALL `dueDate` に日付を期待するケースと `null` を期待するケースを少なくとも 1 件ずつ持ち、日付を期待するケースの
少なくとも 1 件は、入力文が相対的な日付（例: 曜日や「明日」）で期日を述べるケースとする。

2.4 THE 評価セット SHALL 各ケースに、ほかと重ならない ID と、自分の基準日（`YYYY-MM-DD` の実在する日付）を持たせる。

2.5 WHEN 評価セットが読み込まれるとき, THE 評価セット SHALL 一度だけ Zod で検証される（ID の重複、空の入力文、実在しない日付、
未知の `priority`、`title` の語が 0 個、未知のキーを拒否する）。

2.6 IF 評価セットに不正なケースがあるとき, THEN THE 評価の流れ SHALL モデルを一度も呼ばずに失敗し、エラーは不正なケースの ID と
フィールドの名前だけを示し、入力文を含めない。

2.7 THE 評価セット SHALL モデル ID を書かない（`check:model-ids` が通る）。

### Requirement 3: 評価の流れ

評価セットのすべてのケースを 1 つのモデルに通し、採点結果をまとめる。モデルは引数で受け取る（憲章 原則 5）。

**Acceptance Criteria**

3.1 THE 評価の流れ SHALL モデルを引数で受け取り、評価セットの各ケースを、そのケースの入力文と基準日で `extractTask` に 1 回ずつ通す。

3.2 THE 評価の流れ SHALL ケースを評価セットの順に 1 件ずつ処理し、結果を同じ順で返す。

3.3 WHEN すべてのケースの処理が終わるとき, THE 評価の流れ SHALL ケースごとの採点結果、合格数、ケースの数、合格率、トークンの使用量の
合計を返す。

3.4 IF あるケースで `extractTask` が `ExtractFailedError` を投げるとき, THEN THE 評価の流れ SHALL そのケースを不合格とし、理由
（`unparsable` / `schema-mismatch` と合わなかったフィールドの名前）を採点結果に記録して、次のケースへ進む。

3.5 IF あるケースで `extractTask` が `CallFailedError` を投げるとき, THEN THE 評価の流れ SHALL 残りのケースでモデルを呼ばずに、
失敗したケースの ID と段 2 の失敗の種類を持つエラーで終わる。

3.6 THE 評価の流れ SHALL 時計を読まず、各ケースの基準日だけを `extractTask` に渡す。

3.7 THE 評価の流れ SHALL 結果とエラーに、入力文・`title` の値・モデルの生の応答・SDK のエラーオブジェクトを含めない。

### Requirement 4: 評価スクリプト（`mise run eval`）

学習者は、`AI_PROVIDER` / `AI_MODEL` で選んだ実モデルで評価を動かし、ケースごとの結果と合格率を見る。合格率は目安で、合否ではない。

**Acceptance Criteria**

4.1 WHEN 学習者が `mise run eval` を実行するとき, THE 評価スクリプト SHALL 段 6 のモデル選択（`selectModelFromEnv` と `chooseModel`）で
モデルを得て、どの呼び出しよりも前にプロバイダとモデル ID を表示する。

4.2 WHEN 評価の流れが終わるとき, THE 評価スクリプト SHALL ケースごとに ID・合否・不合格のルールの名前（または返答がタスクで
なかった理由）を 1 行ずつ表示し、最後に合格数・ケースの数・合格率とトークンの使用量を表示する。

4.3 WHEN 評価の流れが最後のケースまで終わるとき, THE 評価スクリプト SHALL 合格率にかかわらず終了コード 0 で終わる。

4.4 IF モデルの設定が不正なとき, THEN THE 評価スクリプト SHALL 段 6 の固定の文を表示し、モデルを呼ばずに終了コード 1 で終わる。

4.5 IF 評価の流れが呼び出しの失敗（3.5）で終わるとき, THEN THE 評価スクリプト SHALL 選んだプロバイダ向けの案内（段 6 の
`connectionHelp`）か一般の文を表示し、終了コード 1 で終わる。

4.6 THE 評価スクリプト SHALL 入力文・`title` の値・モデルの生の応答・API キー・エラーオブジェクトを表示しない。

4.7 THE mise タスク `eval` SHALL 段 2〜5 の手動スクリプトと同じ形で起動し（`.env.local` があれば読み、シェルの値が優先する）、
`mise run verify`・git のフック・CI のどれからも呼ばれない。

### Requirement 5: 子プロセスのネットワークの遮断と片付け

単体テストが手動スクリプトを子プロセスとして起動するときも、未モックの通信はテストの失敗になる（段 7 の合格条件。段 6 の LOW (a)）。
子プロセスのテストの片付けは、すでに終わったプロセスで失敗しない（段 6 の LOW (b)）。

**Acceptance Criteria**

5.1 WHEN 単体テストが手動スクリプト（`scripts/` の `hello`・`extract-task`・`task-agent`・評価スクリプト）を子プロセスとして起動するとき,
THE 単体テスト SHALL その子プロセスの中で、ループバック以外の宛先への通信と Ollama のポートへの通信を失敗させる遮断を有効にする。

5.2 IF 遮断を有効にした子プロセスが未モックの通信を試みるとき, THEN THE 単体テスト SHALL 失敗する。

5.3 THE 単体テスト SHALL 5.1 の遮断が効いていることを、遮断が無ければ通信に届く入力で確かめる（遮断の非空虚）。

5.4 IF 子プロセスのテストの片付けの時点で、止めるべきプロセスがすでに終わっているとき, THEN THE 単体テスト SHALL 片付けを理由に
失敗しない。

5.5 THE 単体テスト SHALL 片付けで、生存を確かめた PID へ後から別にシグナルを送る手順を使わず、起動したプロセスのグループを止める
1 つの手順で止める。

### Requirement 6: 分岐カバレッジのしきい値（TODO(BRANCH_COVERAGE)）

憲章の未決事項を、実測のベースラインから決めてゲートに入れる。

**Acceptance Criteria**

6.1 THE `mise run verify` SHALL ユニットテストの実行の中で、対象（前提「カバレッジの対象」）の分岐カバレッジを計測する。

6.2 IF 計測した分岐カバレッジがしきい値を下回るとき, THEN THE `mise run verify` SHALL 0 以外の終了コードで失敗し、計測した値と
しきい値を表示する。

6.3 THE しきい値 SHALL plan の research で取った実測のベースライン（計測した日、コミット、値）を根拠に決まり、その値は 1 か所の
設定にだけ書かれる。

6.4 THE 分岐カバレッジの計測 SHALL ネットワークを使わず、同一コミットで常に同じ値を出す。

6.5 THE `mise run verify` SHALL しきい値を下回る変更（たとえば、対象の分岐を通るテストを外した変更）で失敗することを確かめた
記録を持つ（非空虚）。

### Requirement 7: E2E smoke の時間上限（TODO(E2E_BUDGET)）

pre-push の E2E smoke が遅くなったことを、合否で気づけるようにする。

**Acceptance Criteria**

7.1 IF `mise run e2e`（`@smoke`）の実行時間が時間上限を超えるとき, THEN THE `mise run e2e` SHALL 0 以外の終了コードで失敗し、時間上限を
超えたことを表示する。

7.2 THE 時間上限 SHALL plan の research で取った実測（ローカルと CI の両方。計測した日とコミット）を根拠に、遅い環境でも同一コミット
の合否が変わらない余裕を持って決まり、その値は 1 か所の設定にだけ書かれる。

7.3 THE `mise run e2e` SHALL 時間上限を下回る短い上限に変えたときに失敗することを確かめた記録を持つ（非空虚）。

### Requirement 8: verify の独立

段 7 の合格条件「gate がネットワークなしで通る。未モックの通信はテスト失敗」を満たす。

**Acceptance Criteria**

8.1 THE `mise run verify` SHALL API キーと `.env.local` が無く、ネットワークを遮断した環境で、段 7 で足したテストを含めて通る。

8.2 THE 段 7 のユニットテスト SHALL 実モデルを呼ばず、`ai/test` のモックモデルだけを使う。

8.3 THE 段 7 のモックだけのユニットテスト SHALL それぞれ 1 秒以内に終わる。

8.4 THE `mise run verify` SHALL 実行したテストが 0 件のときに失敗する、既存の振る舞いを保つ。

### Requirement 9: 合格判定テスト

各要件の合否を、対象を壊すと落ちるテストで判定する。

**Acceptance Criteria**

9.1 THE 合格判定テスト SHALL 採点関数の 3 つのルールのそれぞれについて、合格する入力と不合格になる入力を持つ。

9.2 THE 合格判定テスト SHALL 評価セットそのもの（2.1〜2.5 の性質）を、モデルを呼ばずに検査する。

9.3 THE 合格判定テスト SHALL 評価の流れを、期待値どおりに答えるモックモデル（全件合格）、1 つのケースで 1 つのフィールドを違えて
答えるモックモデル（そのケースだけ不合格で、不合格のルールの名前が分かる）、タスクでない応答を返すモックモデル、呼び出しに失敗する
モックモデルで検査する。

9.4 THE 合格判定テスト SHALL 評価スクリプトの出力と終了コード（4.2〜4.6）を、ネットワークの遮断を有効にした子プロセスか偽の依存で
検査する。

9.5 THE 合格判定テスト SHALL 結果・エラー・表示に、入力文・`title` の値・モデルの生の応答が含まれないことを検査する。

9.6 THE 合格判定テスト SHALL それぞれ、対象のロジックを壊した変更で失敗することを確かめた記録を持つ（非空虚。記録は research.md）。

### Requirement 10: 解説（`docs/stages/7-testing-and-simple-evals.md`）

学習者は、段 2〜6 で使ってきたテストの道具と、ルールベース採点を、自分で使えるように学ぶ。

**Acceptance Criteria**

10.1 THE 解説 SHALL 「読む」「動かす」「改造する」「テストで合格を確かめる」の 4 つの見出しをこの順で持つ。

10.2 THE 解説 SHALL 「読む」で、`MockLanguageModelV4` によるモックモデル、E2E の SSE モックの 2 つの手段（`routeChat` と
`installStreamingChat`）と使い分け、ネットワークの遮断（ユニット・E2E・子プロセス）、ルールベース採点を、リポジトリの実在する
テストやファイルへのリンクつきで説明する。

10.3 THE 解説 SHALL ルールベース採点の限界（実モデルの結果の揺れ、`title` の完全一致を求めない理由、合格率を合否にしない理由）と、
本格的な評価は卒業先で学ぶこと（`from-genai-to-agentic-ai` へのリンク）を述べる。

10.4 THE 解説 SHALL 「動かす」で、`mise run eval` を既定（Ollama）で動かす手順と、API キーなしで `mise run test` だけで評価の流れを
確かめる手順を示す。

10.5 THE 解説 SHALL 「改造する」で、少なくとも次の課題を持つ: 評価ケースを 1 件足す、ルールを壊してテストが落ちることを見る、
モックモデルを使うテストを 1 本書く。

10.6 THE 解説 SHALL 「テストで合格を確かめる」で、各合格条件に対応するテストのパスと、それを動かすコマンドを示す。

10.7 THE 解説 SHALL モデル ID を書かず、兄弟リポジトリの本文やコードを写さない。

### Requirement 11: 依存と統治文書の同期

**Acceptance Criteria**

11.1 IF 分岐カバレッジの計測に新しい依存が要るとき, THEN THE plan SHALL その依存を理由とともに宣言し、依存は exact pin で、公開から
24 時間以上たった版とする（憲章 原則 8・10）。

11.2 THE 憲章 SHALL TODO(BRANCH_COVERAGE) と TODO(E2E_BUDGET) を、決めた値の置き場と根拠への参照で置き換える改正を、Sync Impact
Report と改訂履歴つきで記録する。

11.3 THE `AGENTS.md` SHALL コマンドの表に `mise run eval` を、Architecture に段 7 で足したファイルを、ゲートの説明にカバレッジと時間
上限を反映する。

11.4 THE steering（`tech.md`、`structure.md`）SHALL 段 7 で足したファイル、テストの規約、決めた 2 つの値の置き場を反映する。

11.5 THE README SHALL コマンドの一覧に `mise run eval` を持つ。

## Non-Functional Requirements

- 決定論: 段 7 のユニットテストと verify は、同一コミットで常に同じ合否を返す（憲章 原則 3）。時間上限には遅い環境で合否が変わらない
  余裕を持たせる。
- 速度: モックだけのユニットテストは 1 件 1 秒以内（`{ timeout: 1000 }`）。カバレッジの計測で増えた verify の時間を research.md に
  記録する。
- オフライン: verify はネットワーク・API キー・`.env.local` なしで通る。評価スクリプトだけが実モデルを呼び、手動でだけ動く。
- 秘密情報: 評価の結果・エラー・表示に、入力文・`title` の値・モデルの生の応答・API キーを含めない（憲章 原則 8）。
- 依存: 新しい依存は plan の宣言のあとに、exact pin で足す（憲章 原則 10）。

## Out of Scope / Future Work

- LLM を採点者にする評価、統計的な比較、評価結果の保存と推移の追跡: `from-genai-to-agentic-ai` の評価のモジュール
- 自由文の返答・チャット・エージェントの実行の採点
- 合格率を CI のゲートにすること
- 入力の上限とレート制限、プロンプトインジェクションの基本（段 8）
- 段 6 の wave 4 の MEDIUM（探り役の起動と `next dev` の順序の保証）と、LOW (c)（記録だけ）: 段 7 の範囲に入れない

---

_Initialized: 2026-12-05T12:26:08Z_
