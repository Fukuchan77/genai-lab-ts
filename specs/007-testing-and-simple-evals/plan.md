# 007-testing-and-simple-evals — Technical Plan

承認済みの要件（[spec.md](spec.md)）を設計に写す。根拠と実測は [research.md](research.md)、既存コードとの差分は
[gap-analysis.md](gap-analysis.md)。実装コードは書かない。

## Summary

段 7 は 2 つの部分からなる。(1) **簡易評価**: 段 4 の `extractTask` の結果を、固定の評価セットの期待値と 3 つのルールで採点する。
評価セット（`eval-cases.ts`）・採点（`eval-score.ts`、純粋）・評価の流れ（`eval-run.ts`、モデルを引数で受け取る）を `src/lib/ai/` に
新しく置き、手動の `mise run eval` がそれを実モデルで動かす。verify ではモックモデルだけで確かめる。(2) **テスト基盤の仕上げ**:
手動スクリプトの子プロセスにネットワークの遮断を効かせ（段 6 の LOW (a)）、子プロセスの片付けをグループへのシグナルだけにし
（LOW (b)）、憲章の未決事項 2 つ（分岐カバレッジのしきい値と E2E smoke の時間上限）を実測から決めてゲートに入れる。

既存の型（`Task`、`ExtractFailedError`、`CallFailedError`）、段 6 のモデル選択（`chooseModel`・`connectionHelp`）、段 5 の「依存を受け取る
対話の関数」（`agent-session.ts`）の形をそのまま使い、新しい依存は `@vitest/coverage-v8` 1 つだけにする（research ADR-1）。

## Architecture Overview

```mermaid
flowchart TD
  subgraph Manual["手動（verify・フック・CI の外）"]
    M[mise run eval] --> S[scripts/eval.ts]
    S --> SS[scripts/eval-session.ts<br/>runEvalSession]
    SS --> CM[scripts/model-choice.ts<br/>chooseModel / connectionHelp]
    CM --> SEL[src/lib/ai/model.ts<br/>selectModelFromEnv]
  end
  SS -->|evaluate(model)| RUN[src/lib/ai/eval-run.ts<br/>runEval]
  RUN -->|parseEvalSet 1 回| CASES[src/lib/ai/eval-cases.ts<br/>EVAL_CASES / EVAL_SET_SCHEMA]
  RUN -->|ケースごとに 1 回| EX[src/lib/ai/extract-task.ts<br/>extractTask（段 4、変えない）]
  RUN -->|タスクを返したケース| SC[src/lib/ai/eval-score.ts<br/>scoreTask（純粋）]
  subgraph Verify["mise run verify（オフライン）"]
    T[mise run test<br/>vitest run --coverage] --> UT[tests/unit/eval-*.test.ts<br/>MockLanguageModelV4]
    T --> COV[vitest.config.ts coverage<br/>branches しきい値]
    T --> CH[runScriptTask<br/>NODE_OPTIONS=--import child-network-guard.mjs]
    E[mise run e2e<br/>--global-timeout] --> PW[Playwright @smoke]
  end
  UT --> RUN
  CH -->|子プロセス| S
```

- **評価の流れ**: `runEval(model, cases)` は、まず評価セットを 1 回だけ検証し（不正ならモデルを呼ばずに `EvalSetError`）、ケースを順に
  `extractTask(model, { text, referenceDate })` に通す。タスクが返れば `scoreTask` で採点し、`ExtractFailedError` ならそのケースを
  「タスクでない」として記録して次へ進み、`CallFailedError` なら `EvalCallFailedError` で止まる。最後に合格数・ケース数・合格率・
  トークンの合計をまとめた `EvalReport` を返す。時計は読まない（各ケースの基準日だけを使う）。
- **評価スクリプト**: `runEvalSession` が `chooseModel` でモデルを得て（呼ぶ前にプロバイダとモデル ID を表示）、`evaluate(model)` を呼び、
  ケースごとの 1 行と合計を表示し、終了コードを返す。合格率では終了コードを変えない。
- **テスト基盤**: `mise run test` は `--coverage` で分岐カバレッジを計測し、`vitest.config.ts` のしきい値を下回ると失敗する。手動スクリプトを
  子プロセスで起こすテストは `runScriptTask` を通り、子は preload で全宛先への接続を失敗させる。`mise run e2e` は `--global-timeout` で
  時間上限を持つ。

## Components

### C1 EvalCases（`src/lib/ai/eval-cases.ts`）

- **Responsibility**: 評価セットのデータと、その形を決める Zod のスキーマを 1 か所に持ち、生のデータを検証済みの評価ケースの配列に変える。
- **Public interface**: `EVAL_CASES: unknown`（コミットされる生のデータ。型は `unknown` にして検証を飛ばせなくする）、`EVAL_SET_SCHEMA`、
  `type EvalCase`、`parseEvalSet(raw: unknown): readonly EvalCase[]`、`class EvalSetError`（`issues: readonly EvalSetIssue[]`）、
  `type EvalSetField`。
- **Owns**: 評価ケースの集合（8 件。下の「評価セットの中身」）、ケースの ID の規則、重複の拒否、エラーの語彙。
- **Does NOT own**: 採点（C2）、モデルの呼び出し（C3）、タスクのスキーマ（段 4 の `TASK_SCHEMA`。`TASK_PRIORITIES` を読むだけ）、
  ケースの件数と網羅（6〜10 件、3 つの `priority`、日付と `null`、相対日付）の強制 — これはコミットされたセットの性質としてテスト（C9）が
  確かめ、スキーマには入れない（学習者がケースを足しても壊れないように）。
- **Requirements**: 2.1、2.2、2.3、2.4、2.5、2.6、2.7

評価セットの中身（文は英語。段 4 のスクリプトと同じ。基準日は各ケースが持つ。モデル ID は書かない）:

| ID | 期待する `priority` | 期待する `dueDate` | 期日の言い方 | 優先度の言い方 |
|----|---------------------|--------------------|--------------|----------------|
| `quote-by-friday` | `high` | 日付 | 曜日（相対） | 「急ぎ」 |
| `dentist-tomorrow` | `medium` | 日付 | 「明日」（相対） | 「普通の優先度」 |
| `groceries-today` | `medium` | 日付（基準日と同じ） | 「今日」（相対） | 「普通の優先度」 |
| `report-on-date` | `high` | 日付 | 絶対の日付 | 「できるだけ早く」 |
| `invoice-on-date` | `low` | 日付 | 絶対の日付 | 「急がない」 |
| `water-plants-no-date` | `low` | `null` | なし | 「急がない」 |
| `read-book-no-date` | `low` | `null` | なし | 「時間のあるときに」 |
| `backup-urgent-no-date` | `high` | `null` | なし | 「急ぎ」 |

文・基準日・期待の語は実装で決める。表の性質（件数、語彙の網羅、日付と `null`、相対日付）はテスト（9.2）が確かめる。

### C2 EvalScore（`src/lib/ai/eval-score.ts`）

- **Responsibility**: 1 件のタスクと 1 件の評価ケースから、3 つのルールの結果とケースの合否を決める純粋な関数を持つ。
- **Public interface**: `scoreTask(task: Task, evalCase: EvalCase): ScoredCase`、`RULE_NAMES`（`["priority-match", "due-date-match", "title-words"]`）、
  型 `RuleName`・`RuleResult`・`ScoredCase`。
- **Owns**: 3 つのルールの判定（research ADR-7）、結果に入れてよい値の選択（`title` の値・語・入力文を入れない）。
- **Does NOT own**: モデル・時計・ネットワーク・ファイル（触れない。`import` は `extract-task.ts` と `eval-cases.ts` の型だけ）、
  評価セットの検証（C1）、集計（C3）。
- **Requirements**: 1.1〜1.9

### C3 EvalRun（`src/lib/ai/eval-run.ts`）

- **Responsibility**: 評価セットのすべてのケースを、引数で受け取ったモデルで `extractTask` に通して採点し、結果をまとめる。
- **Public interface**: `runEval(model: ModelObject, cases?: unknown): Promise<EvalReport>`（`cases` の既定は `EVAL_CASES`）、
  `class EvalCallFailedError`、型 `EvalReport`・`CaseResult`・`EvalUsage`。
- **Owns**: ケースの順序（評価セットの順、1 件ずつ、並列にしない）、失敗の分類（research ADR-10）、合格率とトークンの合計。
  `server-only` を import する（AI を呼ぶモジュール）。
- **Does NOT own**: モデルの選択（段 6 の `model.ts`）、表示と終了コード（C4）、`extractTask` とその設定（段 4。`maxRetries` は渡さず
  既定を使う）、時計（読まない）。
- **Requirements**: 2.6、3.1〜3.7

### C4 EvalScript（`scripts/eval-session.ts`、`scripts/eval.ts`、`mise.toml` の `eval`）

- **Responsibility**: 学習者が選んだ実モデルで評価を動かし、ケースごとの結果と合格率を表示して、設定の誤りと呼び出しの失敗のときだけ
  終了コード 1 を返す。
- **Public interface**: `runEvalSession(deps: EvalSessionDeps): Promise<number>`（`scripts/eval-session.ts`）。`scripts/eval.ts` は
  `process.exitCode = await runEvalSession({ select: selectModelFromEnv, evaluate: (model) => runEval(model), out: console.log, err: console.error })`
  だけを持つ。mise タスク `eval` は `node --env-file-if-exists=.env.local --conditions=react-server scripts/eval.ts`。
- **Owns**: 表示の形（下の Interfaces）、終了コード、失敗の案内の選び方（`connectionHelp` か一般の文）。
- **Does NOT own**: モデル選択の検証（段 6）、採点（C2）、評価の流れ（C3）、環境変数の読み取り（読まない。`model.ts` だけが読む）。
- **Requirements**: 4.1〜4.7

### C5 ChildNetworkGuard（`tests/unit/helpers/child-network-guard.mjs`、`tests/unit/helpers/sandbox.ts`）

- **Responsibility**: 単体テストが起こす手動スクリプトの子プロセスで、すべての宛先への接続を失敗させ、違反を親のテストの失敗にする。
- **Public interface**: preload `child-network-guard.mjs`（副作用だけ。`net.Socket.prototype.connect` と `globalThis.fetch` を置き換え、
  接続を塞いだ時点で印 `CHILD_NETWORK_VIOLATION <kind>:<target>` を標準エラーに 1 行ずつ出し、自分で終わる子は `exit` で終了コードを 97 にする。後でシグナルで終わる子にも印が残る）。`sandbox.ts` に
  `SCRIPT_TASKS`（`["hello", "extract", "agent", "eval"]`）、`runGuardedNode(argv, options): GuardedResult`（印を数えるだけ）、
  `runScriptTask(name, options): GuardedResult`（`taskArgv(name)` を `runGuardedNode` で起動し、違反があれば `expect` で失敗させる）、
  `CHILD_NETWORK_VIOLATION_EXIT_CODE`（97）。
- **Owns**: 子に preload を届ける方法（`NODE_OPTIONS` に `--import=<絶対パス>` だけを入れる。親の `NODE_OPTIONS` は引き継がない）、
  印の形と解析、違反の報告（宛先の `host:port` か origin だけ。パス・クエリ・本文・ヘッダは書かない）。
- **Does NOT own**: Vitest の中の遮断（段 1 の `network-guard.ts`、変えない）、E2E の遮断（`tests/e2e/fixtures.ts`、変えない）、
  `next dev` などループバックを使う子（`model-startup.test.ts`。preload を付けない）。
- **Requirements**: 5.1、5.2、5.3、8.1

### C6 ProcessCleanup（`tests/unit/helpers/sandbox.ts` の `startCommand`、`tests/unit/model-startup.test.ts`）

- **Responsibility**: 起動したプロセスとその子を、プロセスグループへのシグナルだけで止め、止めるべきものがもう無くても失敗しない。
- **Public interface**: `RunningCommand.stop()` の契約を変える（research ADR-9）: SIGTERM（グループ）→ リーダーの終わりを猶予まで待つ →
  SIGKILL（グループ、1 回、無条件、`ESRCH` と `EPERM` は無視。下の注）→ 出力の完了を待つ → グループが空になるのを期限つきで観測する。最初の呼び出しの
  Promise を覚え、2 回目以降は同じ Promise を返す。注: macOS では、終了して未回収のプロセスだけが残るグループへの `kill(-pgid)` は
  `ESRCH` ではなく `EPERM` になる（実装時に実測）。送る相手がないので失敗にしないが、グループはまだ空ではないので、観測では
  「空でない」と数える。
- **Owns**: 停止の手順、`model-startup.test.ts` の孫のテストの `finally`（裸の PID への `kill` をやめ、`running.stop()` を呼ぶ）。
- **Does NOT own**: 探り役の準備の合図（段 6 の wave 4 の MEDIUM。spec の範囲外）、`model-startup.test.ts` のほかのテストの中身。
- **Requirements**: 5.4、5.5

### C7 CoverageGate（`vitest.config.ts`、`mise.toml` の `test`、`package.json`、`pnpm-lock.yaml`）

- **Responsibility**: verify の単体テストの実行の中で `src/lib/` の分岐カバレッジを計測し、しきい値を下回れば失敗させる。
- **Public interface**: `vitest.config.ts` の `test.coverage`（`provider: "v8"`、`include: ["src/lib/**/*.ts"]`、`reporter: ["text-summary"]`、
  `thresholds: { branches: 90 }`。`enabled` は書かない）。`mise.toml` の `test` は `pnpm exec vitest run --coverage`。devDependency
  `@vitest/coverage-v8`（exact 5.1.2）。
- **しきい値 90 の根拠**: ベースライン 93.36%（211/226、2026-12-05、`b1edd55`、3 回一致。research I-2）。値は同一コミットで変わらない
  （research I-2）ので、余裕は揺れのためではなく、学習者が `src/lib/` に小さな分岐を足したときにすぐ赤にならないための幅（分岐 226 個に
  対して約 7 個分）。段 7 で足すコード（C1〜C3）はすべてのルールと失敗の分岐をテストするので、値は下がらない見込みで、実装の後に
  実測を記録する。
- **Owns**: 計測の範囲（`src/lib/` の `.ts`）、しきい値の唯一の置き場（`vitest.config.ts`）。
- **Does NOT own**: 1 ファイルだけの実行（計測しない。ADR-2）、`scripts/` と `src/app/`（計測の外）、E2E。
- **Requirements**: 6.1〜6.4、11.1

### C8 E2EBudget（`mise.toml` の `e2e`）

- **Responsibility**: `mise run e2e`（`@smoke`）の実行時間に上限を持たせ、超えたら失敗させる。
- **Public interface**: `mise.toml` の `e2e` の `run` を `pnpm exec playwright test --grep @smoke --global-timeout=60000` にする。値はここにだけ書く。
- **60000 ミリ秒の根拠**: 実測はローカル 3.2〜4.5 秒、CI 4.6〜5.6 秒（直近 5 回。research I-7）。上限は Web サーバーの起動も含む（research I-8）。
  最大の約 10 倍で、冷えた初回のコンパイル・遅い CI・Node 27 alpha でも同一コミットの合否が変わらない（research ADR-4）。全体計画 §4 の目安と同じ。
- **Owns**: 上限の値と置き場。
- **Does NOT own**: `e2e:all`（上限を掛けない）、`playwright.config.ts`（変えない）、E2E の中身。
- **Requirements**: 7.1、7.2

### C9 AcceptanceTests（`tests/unit/` の新しいテストと既存のテストの修正）

- **Responsibility**: 各要件の合否を、対象を壊すと落ちるテストで判定する。
- **1 秒の上限（8.3）**: 段 7 のモックだけのテストファイル（`eval-score`・`eval-cases`・`eval-run`・`eval-contract`・`eval-session`、
  `gate-values` の `.test.ts`）は、どれも各 `describe` を `{ timeout: 1000 }` にする。子プロセスを起こす部分（`eval-script.test.ts` の子、
  `child-network-guard.test.ts`、`gate-self-check.test.ts` の入れ子）は、既存の子プロセスのテストと同じく長い上限を使う。`runEval` は `maxRetries` を
  渡さず SDK の既定の再試行（待ち時間つき）が効くので、呼び出しの失敗のモックは再試行されない失敗（`APICallError` の `isRetryable: false`、
  たとえば 401）にする。再試行の尽きる経路（`retries-exhausted`）は段 2・4 のテストが持つので、段 7 では作らない。
- **Public interface**（新しいファイル）:
  - `tests/unit/eval-score.test.ts`: 3 つのルールのそれぞれの合格と不合格、大文字・小文字、`null` と日付の取り違え、ケースの合否、決定論、
    結果に `title` の値と入力文が無いこと（1.1〜1.9、9.1、9.5）。
  - `tests/unit/eval-cases.test.ts`: コミットされた評価セットの性質（件数、3 つの `priority`、日付と `null`、相対日付の文、ID の重複なし、実在する
    基準日）と、`parseEvalSet` が不正なセットを拒否し、エラーがケースの ID とフィールドの名前だけを持つこと（2.1〜2.6、9.2、9.5）。
  - `tests/unit/eval-run.test.ts`: モックモデル 4 種（全件合格、1 件の 1 フィールドだけ違う、タスクでない応答、呼び出しの失敗）と、不正な
    評価セットでモデルを呼ばないこと、順序、基準日、合計、エラー全体の `toEqual`（2.6、3.1〜3.7、8.2、9.3、9.5）。
  - `tests/unit/eval-contract.test.ts`: `eval-run.ts` が `server-only` を持ち、`eval-score.ts` と `eval-cases.ts` が時計・環境・ファイル・ネットワークの
    モジュールを import しないこと、3 つのファイルが時計を読まないこと（コメントを除いた本文に `Date`・`performance`・`process.hrtime`・
    `node:perf_hooks`・`process.uptime`・`Temporal` が無いこと。後の 2 つは段 7 のマージ後に足した（act.md の Next Actions 3）。`Date` と `performance` は単語の全体で照合し、3 つのファイルが持つ `dueDate`・`referenceDate` は時計の
    読み取りとみなさない。各パターンを検出できることと、`dueDate` を許すことを文字列の対照で確かめる）、評価の 3 つのファイルの中で
    `extractTask` を呼ぶ所が `eval-run.ts` の 1 か所だけであること（段 4 の `scripts/extract-task.ts` の呼び出しは対象の外）（1.8、3.6。
    2.7 は `check:model-ids`）。
  - `tests/unit/eval-session.test.ts`: 偽の依存で表示と終了コード（4.1〜4.6、9.4、9.5）。
  - `tests/unit/gate-values.test.ts`: しきい値と時間上限が 1 か所にだけあること（6.3、7.2）。数値は写さず、置き場の数だけを確かめる:
    `taskArgv("test")` は `--coverage` を 1 つ持ち `--coverage.` で始まる引数（しきい値の上書き）を持たない、`vitest.config.ts` の設定オブジェクト
    （import して読む）の `test.coverage.thresholds` は `branches` の 1 キーだけで正の数、`enabled` を持たない。`taskArgv("e2e")` は `--global-timeout`
    を 1 つだけ持ち値は正の整数、`taskArgv("e2e:all")` は `--global-timeout` を持たず、`playwright.config.ts` の本文（コメントを除く）に `globalTimeout` が無い（Vitest の中で
    `@playwright/test` を読み込まないよう、Playwright の設定は文字列として読む）。
  - `tests/unit/eval-script.test.ts`: `eval` タスクの形と、verify・フック・CI から呼ばれないこと（4.7）。`scripts/eval.ts` の静的な読み取り。
    不正な `AI_PROVIDER` で `runScriptTask("eval", …)` が終了コード 1 と固定の文で終わり、違反が無いこと（4.4、9.4）。
  - `tests/unit/child-network-guard.test.ts`: preload が子の `fetch` と `http` の接続を塞いで印を出すこと、preload が無ければ同じ子がループバックの
    サーバーに届くこと（非空虚）、Ollama のポート（`ollama.ts` の `OLLAMA_BASE_URL` から取る）への接続も違反になること、`runScriptTask` が違反で
    失敗すること、走査（`taskArgv("<スクリプトのタスク>")` を `sandbox.ts` の外で子の起動に使わない。research I-12）（5.1〜5.3）。
- **Public interface**（既存のファイルの修正）:
  - `tests/unit/model-choice.test.ts`: `hello` の子を `runScriptTask("hello", …)` で起こす（5.1、段 6 の LOW (a)）。
  - `tests/unit/model-startup.test.ts`: 孫のテストの `finally` を `running.stop()` にする。足すテスト: 動いているプロセスに `await` の前に
    `stop()` を 2 回呼ぶと 2 つが同じ Promise（`toBe`）で、片付けの後のもう 1 回も同じ Promise を返して失敗しないこと、SIGTERM を無視する孫も
    猶予の後に止まること（止めた後は期限つきの観測）（5.4、5.5）。
  - `tests/unit/sandbox.test.ts`: `editArgv` の `coverageDir`・`globalTimeout`、`SCRIPT_TASKS` 以外を `runScriptTask` が拒否すること。
  - `tests/unit/gate-self-check.test.ts`: 入れ子の Vitest に `coverageDir` を渡す（ADR-3）。新しい自己検査 2 つ: (g) 本物の `test` の argv で
    既存の小さな 1 ファイル（`tests/unit/task-store.test.ts`。段 7 のファイルに依らない）だけを走らせるとしきい値で落ち、表示に計測した値としきい値があること（6.2、6.5）、(h) 本物の `e2e` の argv の上限だけを小さく
    置き換えると落ち、"Timed out waiting" を表示すること（7.1、7.3）。
  - `tests/unit/repo-policy.test.ts`: devDependencies の一覧に段 7 の `@vitest/coverage-v8` を足す（11.1）。
  - `tests/unit/model-contract.test.ts`: `MANUAL_MODEL_TASKS` に `eval` を足す（評価スクリプトが `selectModelFromEnv` を `model.ts` から得て
    `ollama.ts` を読まないことが、入口の検査に入る）。
  - `tests/unit/verify-offline-contract.test.ts`: `test` と `e2e` の葉のコマンドが変わっても、ネットワークを要するものを含まないことを保つ
    （必要なら期待の文を合わせる）。
- **Owns**: 非空虚の記録（research.md の Results、9.6）。
- **Does NOT own**: E2E の新しいテスト（段 7 は E2E を足さない。解説が既存の `tests/e2e/` を案内する）。
- **Requirements**: 5.1〜5.5、6.2、6.3、6.5、7.1、7.2、7.3、8.1〜8.4、9.1〜9.6

### C10 StageGuide（`docs/stages/7-testing-and-simple-evals.md`）

- **Responsibility**: 段 2〜6 で使ってきたテストの道具と、ルールベース採点を、学習者が自分で使えるように説明する。
- **Public interface**: 見出し「読む」「動かす」「改造する」「テストで合格を確かめる」（この順。`docs-structure.test.ts` が確かめる）。
  - 読む: `MockLanguageModelV4`（`tests/unit/extract-task.test.ts`、`tests/unit/eval-run.test.ts`）、E2E の SSE モックの 2 つの手段
    （`tests/e2e/helpers/chat-mock.ts` の `routeChat` と `installStreamingChat`、使い分け）、ネットワークの遮断の 3 層（ユニット
    `tests/unit/setup/network-guard.ts`、E2E `tests/e2e/fixtures.ts`、子プロセス `tests/unit/helpers/child-network-guard.mjs`）、ルールベース採点
    （`src/lib/ai/eval-score.ts`）、分岐カバレッジと E2E の時間上限（置き場だけ。値は書かない）、限界（実モデルの揺れ、`title` の完全一致を
    求めない理由、合格率を合否にしない理由）と卒業先（`from-genai-to-agentic-ai` へのリンク）。
  - 動かす: `mise run eval`（既定は Ollama）と、`mise run test` だけで評価の流れを確かめる手順。
  - 改造する: 評価ケースを 1 件足す、ルールを壊してテストが落ちるのを見る、モックモデルのテストを 1 本書く。
  - テストで合格を確かめる: 合格条件ごとのテストのパスとコマンド。
- **Does NOT own**: モデル ID（書かない）、兄弟リポジトリの本文やコード（リンクだけ）、しきい値と時間上限の数値（置き場を書く）。
- **Requirements**: 10.1〜10.7

### C11 GovernanceSync（`.sdd/memory/constitution.md`、`AGENTS.md`、`README.md`、`.sdd/steering/`）

- **Responsibility**: 決めた 2 つの値と段 7 のファイルを、統治文書と案内に写す。
- **Public interface**:
  - 憲章 1.1.1 → **1.2.0**（MINOR。分岐カバレッジのしきい値の決定は未決事項で MINOR と予告済み、E2E は PATCH で、まとめて MINOR）。
    Additional Constraints の「テストのモック」の「時間上限は TODO(E2E_BUDGET)」と「品質目標」の TODO(BRANCH_COVERAGE) を、置き場
    （`mise.toml` の `e2e` の `--global-timeout`、`vitest.config.ts` の `coverage.thresholds.branches`）と根拠（本 spec の research I-2・I-7）への
    参照で置き換える。数値は憲章に書かない（6.3、7.2 の「1 か所」）。Sync Impact Report・改訂履歴・未決事項の節を更新する。
  - `AGENTS.md`: コマンドの表に `mise run eval`、`test` と `e2e` の説明にカバレッジと時間上限、Architecture に段 7 のファイル、Code rules に
    子プロセスの遮断（`runScriptTask`）。Current state は `/sdd-reflect` の PR で更新する（AGENTS.md の Process）。
  - `.sdd/steering/tech.md`（Testing・Conventions・Constraints の未決の 2 件）、`.sdd/steering/structure.md`（Directory Map・Where Things Go）。
  - `README.md`: コマンドの一覧に `mise run eval`。
- **Requirements**: 11.2〜11.5

## Data Model

```mermaid
erDiagram
  EVAL_SET ||--|{ EVAL_CASE : "6〜10 件（テストで確かめる）"
  EVAL_CASE ||--|| EXPECTED : has
  EVAL_REPORT ||--|{ CASE_RESULT : "評価セットの順"
  CASE_RESULT ||--o{ RULE_RESULT : "scored のときだけ 3 件"
```

| Entity | Field | Type | Notes |
|--------|-------|------|-------|
| EvalCase | `id` | `string` | `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`（kebab-case）。セットの中で重複しない（スキーマの `superRefine` で拒否） |
| EvalCase | `text` | `string` | `/\S/`（空白だけを拒否）。モデルに渡す入力文。結果・エラー・表示に出さない |
| EvalCase | `referenceDate` | `string` | `z.iso.date()`（実在する `YYYY-MM-DD`）。`extractTask` の `referenceDate` にそのまま渡す |
| EvalCase | `expected` | `Expected` | `z.strictObject` |
| Expected | `priority` | `"low" \| "medium" \| "high"` | `z.enum(TASK_PRIORITIES)` |
| Expected | `dueDate` | `string \| null` | `z.iso.date().nullable()` |
| Expected | `titleWords` | `readonly string[]` | 1 個以上。各語は `/^\S+$/`（空白を含まない 1 語） |
| RuleResult | `rule` | `"priority-match"` | `passed: boolean`、`expected: Priority`、`actual: Priority` |
| RuleResult | `rule` | `"due-date-match"` | `passed: boolean`、`expected: string \| null`、`actual: string \| null` |
| RuleResult | `rule` | `"title-words"` | `passed: boolean`、`missingWords: number`（含まれなかった語の数。語と `title` は持たない） |
| CaseResult | `kind: "scored"` | — | `caseId`、`passed`（3 ルールすべて合格のときだけ `true`）、`rules`（上の 3 件、この順）、`usage: CallUsage` |
| CaseResult | `kind: "not-a-task"` | — | `caseId`、`passed: false`、`reason: ExtractFailureReason`、`violations: readonly ExtractViolation[]` |
| EvalReport | `results` | `readonly CaseResult[]` | 評価セットの順 |
| EvalReport | `passedCount` / `caseCount` | `number` | `caseCount` は評価セットのケースの数 |
| EvalReport | `passRate` | `number` | `passedCount / caseCount`（0〜1）。表示は百分率に丸める |
| EvalReport | `usage` | `{ inputTokens: number; outputTokens: number }` | `scored` のケースの `usage` の和。報告されない値は 0 と数える（research ADR-10） |
| EvalSetIssue | `caseLabel` | `string` | 正しい形の `id` があればその値、無ければ `#<0 から数えた位置>`。セット全体の形の誤りは `set` |
| EvalSetIssue | `field` | `EvalSetField` | `"id" \| "text" \| "referenceDate" \| "expected.priority" \| "expected.dueDate" \| "expected.titleWords" \| "extra-field" \| "shape"`。未知のキーの名前は持たない |
| EvalCallFailedError | `caseId`・`reason`・`attempts`・`statusCode` | `string`・`CallFailureReason`・`number`・`number \| undefined` | `cause` を持たない |

## Interfaces / Contracts

### `src/lib/ai/eval-cases.ts`

```ts
export type EvalSetField =
  | "id" | "text" | "referenceDate"
  | "expected.priority" | "expected.dueDate" | "expected.titleWords"
  | "extra-field" | "shape";
export interface EvalSetIssue { readonly caseLabel: string; readonly field: EvalSetField }
export class EvalSetError extends Error {           // name "EvalSetError", no cause
  readonly issues: readonly EvalSetIssue[];          // message: "The eval set is invalid: <label>:<field>, ..."
}
export const EVAL_SET_SCHEMA: z.ZodType<readonly EvalCase[]>; // array of strict objects + duplicate-id check
export type EvalCase = { readonly id: string; readonly text: string; readonly referenceDate: string;
  readonly expected: { readonly priority: (typeof TASK_PRIORITIES)[number];
                       readonly dueDate: string | null; readonly titleWords: readonly string[] } };
export const EVAL_CASES: unknown;                   // the committed raw data (8 cases)
export function parseEvalSet(raw: unknown): readonly EvalCase[]; // throws EvalSetError
```

- `parseEvalSet` は `EVAL_SET_SCHEMA.safeParse` を 1 回呼び、Zod の issue の `path` と `code` だけからエラーを組む（`message` と入力の値は読まない。
  段 4 の `violationsOf` と同じ線）。重複した ID は、2 件目以降のケースの `id` として報告する。issue の順は評価セットの順、同じケースの中は
  `EvalSetField` の上の順。
- import は `zod` と `./extract-task.ts` の `TASK_PRIORITIES` だけ。`server-only` は持たない（AI を呼ばない）が、`extract-task.ts` を経て
  読み込まれる。Node が直接読むので、消せる構文・`.ts` 拡張子・`import type` を守る。

### `src/lib/ai/eval-score.ts`

```ts
export const RULE_NAMES = ["priority-match", "due-date-match", "title-words"] as const;
export type RuleName = (typeof RULE_NAMES)[number];
export type RuleResult =
  | { readonly rule: "priority-match"; readonly passed: boolean; readonly expected: Priority; readonly actual: Priority }
  | { readonly rule: "due-date-match"; readonly passed: boolean; readonly expected: string | null; readonly actual: string | null }
  | { readonly rule: "title-words"; readonly passed: boolean; readonly missingWords: number };
export interface ScoredCase {
  readonly caseId: string;
  readonly passed: boolean;                       // every rule passed
  readonly rules: readonly [RuleResult, RuleResult, RuleResult]; // in RULE_NAMES order
}
export function scoreTask(task: Task, evalCase: EvalCase): ScoredCase;
```

- import は型だけ（`import type { Task }`、`import type { EvalCase }`）。同じ入力に同じ結果を返し、入力を変えない。

### `src/lib/ai/eval-run.ts`

```ts
import "server-only";
export interface EvalUsage { readonly inputTokens: number; readonly outputTokens: number }
export type CaseResult =
  | (ScoredCase & { readonly kind: "scored"; readonly usage: CallUsage })
  | { readonly kind: "not-a-task"; readonly caseId: string; readonly passed: false;
      readonly reason: ExtractFailureReason; readonly violations: readonly ExtractViolation[] };
export interface EvalReport {
  readonly results: readonly CaseResult[];
  readonly passedCount: number; readonly caseCount: number; readonly passRate: number;
  readonly usage: EvalUsage;
}
export class EvalCallFailedError extends Error {  // name "EvalCallFailedError", no cause
  readonly caseId: string; readonly reason: CallFailureReason;
  readonly attempts: number; readonly statusCode: number | undefined;
}
export function runEval(model: ModelObject, cases?: unknown): Promise<EvalReport>;
```

- 手順: `parseEvalSet(cases)`（`cases` の既定値は引数を省いたときだけ使う。`null` は不正なセット） → ケースごとに `extractTask(model, { text, referenceDate })` を `await`（直列）→ 結果を `scoreTask` か
  `not-a-task` にする → 合計。`EvalCallFailedError` のメッセージは `The model call failed at case <caseId> after <n> attempt(s): <why>`。
- 評価の 3 つのファイルの中で `extractTask` を呼ぶのはこのファイルの 1 か所だけ（`eval-contract.test.ts`。段 4 の `scripts/extract-task.ts` は対象の外）。

### `scripts/eval-session.ts`

```ts
export interface EvalSessionDeps {
  readonly select: () => SelectedModel;                       // selectModelFromEnv
  readonly evaluate: (model: ModelObject) => Promise<EvalReport>; // (model) => runEval(model)
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}
export function runEvalSession(deps: EvalSessionDeps): Promise<number>; // the exit code: 0 or 1
```

表示（標準出力。`chooseModel` の 2 行の後）:

```
PASS quote-by-friday
FAIL dentist-tomorrow: due-date-match (expected 2026-12-11, actual 2026-12-12)
FAIL report-on-date: priority-match (expected high, actual medium), title-words
FAIL water-plants-no-date: not a task (schema-mismatch: dueDate)
passed: 6/8 (75%)
inputTokens: 1234
outputTokens: 456
```

- 不合格の行は、不合格のルールを `RULE_NAMES` の順に `, ` でつなぐ。`priority-match` と `due-date-match` は期待値と実際の値（`null` は `none`）を
  括弧で添え、`title-words` は名前だけ。「タスクでない」は `not a task (<reason>[: <violations>])`。
- 合格率の百分率は `Math.round(passRate * 100)`。合格率にかかわらず 0 を返す（4.3）。
- 失敗（標準エラー、1 を返す）: 設定の誤り — `chooseModel` が固定の文を出して `null` を返す（4.4、`evaluate` を呼ばない）。`EvalSetError` — その
  メッセージ（ケースの ID とフィールドの名前だけ）。`EvalCallFailedError` — `connectionHelp(selected, error.statusCode)` の行があればそれ、無ければ
  `The call failed at case <caseId>: <reason> after <attempts> attempt(s)`（4.5）。そのほか — `Unexpected error: <name>`（エラーの `name` か `typeof`）。
- 入力文・`title` の値・モデルの生の応答・API キー・エラーオブジェクトは出さない（4.6）。

### mise タスク（`mise.toml`）

| Task | `run` | 変更 |
|------|-------|------|
| `test` | `pnpm exec vitest run --coverage` | `--coverage` を足す（C7） |
| `e2e` | `pnpm exec playwright test --grep @smoke --global-timeout=60000` | 上限を足す（C8） |
| `eval`（新規） | `node --env-file-if-exists=.env.local --conditions=react-server scripts/eval.ts` | description は「AI_PROVIDER / AI_MODEL が選ぶモデル（既定は Ollama）で評価セットを採点し、合格率を表示する。verify の外」。`hello`・`extract`・`agent` の注記と同じ形のコメント。`verify`・`security`・フック・CI から参照しない（4.7） |

### 子プロセスの遮断（`tests/unit/helpers/child-network-guard.mjs`、`sandbox.ts`）

```ts
export const SCRIPT_TASKS = ["hello", "extract", "agent", "eval"] as const;
export const CHILD_NETWORK_VIOLATION_EXIT_CODE = 97;
export interface GuardedResult extends CommandResult { readonly networkViolations: readonly string[] }
export function runGuardedNode(argv: readonly string[], options?: { env?: Record<string, string>; timeoutMs?: number; guard?: boolean }): GuardedResult;
export function runScriptTask(name: (typeof SCRIPT_TASKS)[number], options?: { env?: Record<string, string>; timeoutMs?: number }): GuardedResult;
```

- `runGuardedNode` は `env`（既定 `isolatedEnv()`。渡すときは `runCommand` と同じく置き換えで、呼び出す側が `{ ...isolatedEnv(), ... }` を渡す）に `NODE_OPTIONS=--import=<child-network-guard.mjs の絶対パス>` を入れて（`guard: false` の
  ときだけ入れない。非空虚の対照のため）`runCommand` で起動し、標準エラーの `CHILD_NETWORK_VIOLATION ` で始まる行を `networkViolations` に集める。
- `runScriptTask` は `SCRIPT_TASKS` 以外の名前を投げて拒否し、`taskArgv(name)` を `runGuardedNode` で起動し、`networkViolations` が空でなければ
  `expect(…).toEqual([])` で失敗させる（5.2）。
- 走査の規則（`child-network-guard.test.ts`）: `tests/unit/` の `sandbox.ts` の外で、`taskArgv("hello" | "extract" | "agent" | "eval")` の
  文字列の呼び出しは `.slice(` が続く形だけ。いまの木での件数は research I-12（置き換える 1 件と、許される 1 件）。

### `editArgv` の追加（`sandbox.ts`）

- `coverageDir?: string` — `--coverage.reportsDirectory` を 1 つにして置く（無ければ足す）。
- `globalTimeout?: string` — `--global-timeout` の値を置き換える（無ければ足さない。`grep` と同じ扱い）。`--global-timeout=<値>` と
  `--global-timeout <値>` の両方の形を扱う（`setFlag` と同じ）。

### しきい値と時間上限の自己検査（`gate-self-check.test.ts`）

- (g) `[...editArgv(taskArgv("test"), { coverageDir: <一時> }), "--maxWorkers=1", "tests/unit/task-store.test.ts"]` を入れ子で起動 → 0 以外、
  出力に `does not meet global threshold` と、`Branches` の計測値。テストはしきい値の数値を書かない（正規表現で `\(\d+(\.\d+)?%\)` を見る）。
- (h) `editArgv(taskArgv("e2e"), { config: FIXTURE_CONFIG, globalTimeout: "1" })` に一件の fixture を付けて入れ子で起動 → 0 以外、出力に
  `Timed out waiting`。対照は既存の (c) の「1 件が通る」実行（同じ fixture、本物の上限）。

## File Structure Plan

| File | Create/Modify | Responsibility |
|------|---------------|----------------|
| `src/lib/ai/eval-cases.ts` | Create | 評価セットの生のデータ、Zod のスキーマ、`parseEvalSet` と `EvalSetError` を持つ（C1） |
| `src/lib/ai/eval-score.ts` | Create | 1 件のタスクと評価ケースを 3 つのルールで採点する純粋な関数を持つ（C2） |
| `src/lib/ai/eval-run.ts` | Create | 評価セットのケースを注入されたモデルで `extractTask` に通して採点し、`EvalReport` にまとめる（C3） |
| `scripts/eval-session.ts` | Create | 依存を受け取り、モデルの選択・評価・表示・終了コードを行う `runEvalSession` を持つ（C4） |
| `scripts/eval.ts` | Create | 本物の依存を `runEvalSession` に渡して終了コードを設定する、`mise run eval` の入口（C4） |
| `mise.toml` | Modify | `eval` タスクを足し、`test` に `--coverage`、`e2e` に `--global-timeout=60000` を足す（C4、C7、C8） |
| `vitest.config.ts` | Modify | `coverage`（v8、`src/lib/**/*.ts`、`text-summary`、分岐のしきい値）を置く唯一の場所（C7） |
| `package.json` | Modify | devDependency `@vitest/coverage-v8` を exact 5.1.2 で足す（C7） |
| `pnpm-lock.yaml` | Modify | `pnpm add -D -E @vitest/coverage-v8@5.1.2` の結果（C7） |
| `tests/unit/helpers/child-network-guard.mjs` | Create | 子プロセスのすべての接続を塞ぎ、違反を印と終了コード 97 で知らせる preload（C5） |
| `tests/unit/helpers/sandbox.ts` | Modify | `runGuardedNode`・`runScriptTask`・`SCRIPT_TASKS` を足し、`editArgv` に `coverageDir`・`globalTimeout` を足し、`startCommand.stop()` をグループへのシグナルだけの 1 回きりの手順にする（C5、C6）。タスク 8.3 で `readProcessState`（`ps` を起動できないときは状態でなく「使えない」と返す）を足す（C6） |
| `tests/unit/eval-cases.test.ts` | Create | 評価セットの性質と `parseEvalSet` の拒否・エラーの形を確かめる（C9） |
| `tests/unit/eval-score.test.ts` | Create | 採点の 3 つのルールとケースの合否、結果に出さない値を確かめる（C9） |
| `tests/unit/eval-run.test.ts` | Create | 評価の流れをモックモデル 4 種と不正なセットで確かめる（C9） |
| `tests/unit/eval-contract.test.ts` | Create | 評価のモジュールの import・`server-only`・時計を読まないこと・`extractTask` の呼び出しが 1 か所であることを確かめる（C9） |
| `tests/unit/eval-session.test.ts` | Create | 評価スクリプトの表示と終了コードを偽の依存で確かめる（C9） |
| `tests/unit/eval-script.test.ts` | Create | `eval` タスクの形、verify・フック・CI からの不参照、遮断つきの子プロセスでの設定の誤りを確かめる（C9） |
| `tests/unit/gate-values.test.ts` | Create | しきい値と時間上限の置き場がそれぞれ 1 か所であることを、数値を写さずに確かめる（C9） |
| `tests/unit/child-network-guard.test.ts` | Create | 子プロセスの遮断の効き目・非空虚・`runScriptTask` の失敗・起動の走査を確かめる（C9） |
| `tests/unit/model-choice.test.ts` | Modify | `hello` の子を `runScriptTask` で起動する（C9） |
| `tests/unit/model-startup.test.ts` | Modify | 孫のテストの片付けを `running.stop()` にし、片付けの新しい契約のテストを足す（C6、C9）。タスク 8.3 で、`ps` を起動できない環境（`sandbox-exec`）では「終わったが回収されていない」テストを理由つきで skip する（C6、C9） |
| `tests/unit/sandbox.test.ts` | Modify | `editArgv` の新しい 2 つの項目と `runScriptTask` の名前の拒否を確かめる（C9） |
| `tests/unit/gate-self-check.test.ts` | Modify | 入れ子の Vitest に報告のディレクトリを渡し、しきい値 (g) と時間上限 (h) の自己検査を足す（C9） |
| `tests/unit/repo-policy.test.ts` | Modify | 依存の一覧に段 7 の `@vitest/coverage-v8` を足す（C9） |
| `tests/unit/model-contract.test.ts` | Modify | `MANUAL_MODEL_TASKS` に `eval` を足す（C9） |
| `tests/unit/verify-offline-contract.test.ts` | Modify | `test` と `e2e` の新しい引数のもとで、verify がオフラインの道具だけを使うことを保つ（変更が要る場合だけ。C9） |
| `docs/stages/7-testing-and-simple-evals.md` | Create | 段 7 の解説（C10） |
| `.sdd/memory/constitution.md` | Modify | 1.2.0 の改正（2 つの TODO の解消、Sync Impact Report、改訂履歴）（C11） |
| `AGENTS.md` | Modify | コマンドの表・ゲートの説明・Architecture・Code rules を段 7 に合わせる（C11） |
| `.sdd/steering/tech.md` | Modify | Testing・Conventions・Constraints を段 7 に合わせる（C11） |
| `.sdd/steering/structure.md` | Modify | Directory Map・Where Things Go を段 7 に合わせる（C11） |
| `README.md` | Modify | コマンドの一覧に `mise run eval` を足す（C11） |
| `specs/007-testing-and-simple-evals/research.md` | Modify | 非空虚の記録（9.6）、実装後のカバレッジと verify の時間、Node 27 のレーンの結果、オフラインの確認（C9） |

変えないファイル: `src/lib/ai/extract-task.ts`（spec の Out of scope）、`tests/unit/setup/network-guard.ts`、`tests/e2e/`、`playwright.config.ts`、
`lefthook.yml`・`.github/workflows/`（`mise run test` と `mise run e2e` を呼ぶだけなので、タスクの変更がそのまま届く）。

## Error Handling & Edge Cases

| 条件 | 振る舞い | 要件 |
|------|----------|------|
| 評価セットが配列でない、空、ケースのキーが欠ける・余る、ID の重複、空白だけの文、実在しない日付、未知の `priority`、`titleWords` が空か空白を含む語 | `parseEvalSet` が `EvalSetError`（ケースのラベルとフィールドの名前だけ）。モデルを 1 度も呼ばない | 2.5、2.6 |
| ID が不正な形（空、大文字、空白） | ラベルは `#<位置>`（その ID の文字列はラベルに使わない） | 2.6 |
| タスクの `dueDate` が `null`、期待が日付（またはその逆） | `due-date-match` が不合格。`null` は表示で `none` | 1.3、1.4 |
| `title` が語を大文字で含む | 合格（両方を `toLowerCase()`） | 1.5 |
| `title` が語の 1 つを含まない | `title-words` が不合格、`missingWords` はその数 | 1.6 |
| モデルの応答が JSON でない / スキーマに合わない | そのケースは `not-a-task`（`reason`、`violations`）。次のケースへ進む | 3.4 |
| 呼び出しの失敗（接続できない、401、再試行の尽き） | `EvalCallFailedError`（`caseId`・`reason`・`attempts`・`statusCode`）。残りのケースは呼ばない。スクリプトは案内か一般の文で 1 | 3.5、4.5 |
| `extractTask` がほかのエラーを投げる（`ExtractConfigError` など。検証済みのセットでは起きない） | 包まずに投げ直す。スクリプトは `Unexpected error: <name>` で 1 | 3.7 |
| モデルが usage を報告しない | その値を 0 と数える | 3.3 |
| 全ケースが不合格 | 合格率 0%、終了コード 0 | 4.3 |
| モデルの設定が不正 | `chooseModel` の固定の文、`evaluate` を呼ばずに 1 | 4.4 |
| 子プロセスが接続を試み、例外を握りつぶす | preload が接続の時点で印を出し、`exit` で終了コードを 97 にする。`runScriptTask` は印で失敗（後でシグナルで終わる子も同じ） | 5.2 |
| 子プロセスが `process.exit()` で即座に終わる | 印は接続の時点で同期で書くので残る。`process.exit` でも `exit` イベントは発火し、終了コードは 97 になる | 5.2 |
| 片付けの時点でプロセスがもう終わっている | グループへの SIGTERM / SIGKILL は `ESRCH` と `EPERM`（未回収のプロセスだけが残る。macOS）を無視。2 回目の `stop()` は同じ Promise を返す | 5.4、5.5 |
| 孫が SIGTERM を無視する | 猶予の後のグループへの SIGKILL で止まる | 5.5 |
| カバレッジがしきい値を下回る | `ERROR: Coverage for branches (<値>%) does not meet global threshold (<しきい値>%)`、終了コード 1 | 6.2 |
| 入れ子の Vitest が親と同じ報告のディレクトリを使う | Vitest が `already in use by another Vitest process` で拒否する → 自己検査は `coverageDir` で別のディレクトリを渡す | 6.1、8.4 |
| E2E smoke が上限を超える（起動の途中を含む） | `Timed out waiting …`、終了コード 1。起動の途中なら `no tests were executed` も出る | 7.1 |
| `src/`・`scripts/`・`tests/` に `eval` の直後の `(` を書く | 既存の走査（`agent-scans.test.ts`）が赤。識別子と文で避ける | — |

依存ごとの失敗の形（偽物はこの形を再現する。段 5・6 の予防策）:

| 依存 | 失敗の形 | テストの偽物 |
|------|----------|--------------|
| `extractTask`（段 4） | `ExtractFailedError`（`reason`・`violations`）か `CallFailedError`（`cause` が `APICallError` なら `statusCode`）を reject | `MockLanguageModelV4` に JSON でない文・スキーマに合わない JSON を返させる / `APICallError` を投げさせる（段 4 のテストと同じ作り方） |
| Zod の `safeParse` | `success: false` と `issues`（`path`・`code`） | 不正な生のセットをそのまま渡す |
| Node の子プロセス | 終了コード、シグナル、`ESRCH`、`EPERM`、孫の回収の遅れ（launchd） | 本物の子を起こし、止めた後は期限つきで観測する（段 6 の Pattern） |
| Vitest のカバレッジ | しきい値の失敗（終了コード 1）、報告のディレクトリのロック | 入れ子の本物の Vitest |
| Playwright の `--global-timeout` | `Timed out waiting`、終了コード 1 | 入れ子の本物の Playwright と fixture |
| 時計 | 評価は読まない | 読まないことを `eval-contract.test.ts` が走査で確かめる |

## Constitution Compliance

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. 入門ラボの範囲を守る | ✅ | 評価は 1 つの構造化出力のルールベース採点だけ。LLM による採点・統計・推移の保存はしない（卒業先へのリンク。C10） |
| 2. 1 段は 4 点で完成 | ✅ | spec・解説（C10）・実装（C1〜C8）・合格テスト（C9）が互いに参照する |
| 3. 品質ゲートは 1 つで決定論的、空振りしない | ✅ | カバレッジは `mise run test` の中（verify・pre-push・CI が同じタスク）。同一コミットで同じ値（research I-2）。時間上限は 10 倍の余裕（ADR-4）。子プロセスにも未モック通信の失敗を広げる（C5）。しきい値・時間上限・遮断の非空虚を自己検査と対照で確かめる（C9 (g)(h)、`child-network-guard.test.ts`） |
| 4. テストを先に書く | ✅ | tasks で各コンポーネントに RED → GREEN を置く。既存テストの修正（片付け・`hello` の子）も先に失敗する形を書く |
| 5. モデルの注入、モデル ID は allowlist | ✅ | `runEval(model, …)`。評価セット・解説・テストにモデル ID を書かない（`check:model-ids`、ship の波ごとの grep）。`generateObject` / `streamObject` は使わない（`extractTask` 経由） |
| 6. エージェントは止まり、承認を待つ | ✅（該当なし） | 段 7 はエージェントを足さない |
| 7. 型と境界 | ✅ | 評価セットは読み込むときに 1 回だけ strict な Zod で検証し、内部では検証済みの型を信頼する（ADR-6）。`any` を使わない。`server-only` は AI を呼ぶ `eval-run.ts` に置く |
| 8. 秘密情報とサプライチェーン | ✅ | 結果・エラー・表示・子プロセスの印に、入力文・`title`・生の応答・キー・エラーオブジェクトを出さない。新しい依存は exact pin で、24 時間を過ぎた版（2026-11-25 公開。research I-1） |
| 9. 事実は実測で確定 | ✅ | しきい値・時間上限・依存の振る舞いは実インストールと実行で確かめた（research I-1〜I-10）。数の横にコマンド |
| 10. 依存は plan に宣言してから | ✅ | 宣言する依存: `@vitest/coverage-v8`（devDependency、exact 5.1.2）。理由: Vitest の分岐カバレッジには提供元のパッケージが要り、標準ライブラリや既存の依存では代わりにならない（Vitest 本体は計測しない）。CI ジョブ・外部サービスは足さない |
| 11. 段階ゲートを飛ばさない | ✅ | 段 6 は PR #21 でマージ済み。要件は人が承認済み。実装の各フェーズの後に Codex のレビュー |
| Additional Constraints「テストのモック」「品質目標」 | ✅（改正） | TODO(E2E_BUDGET)・TODO(BRANCH_COVERAGE) を置き場と根拠への参照で解消する（憲章 1.2.0、C11） |

## Requirements Traceability

| Requirement ID | Component(s) |
|----------------|--------------|
| 1.1 | C2、C9（`eval-score.test.ts`） |
| 1.2 | C2、C9 |
| 1.3 | C2、C9 |
| 1.4 | C2、C9 |
| 1.5 | C2、C9 |
| 1.6 | C2、C9 |
| 1.7 | C2、C9 |
| 1.8 | C2、C9（`eval-score.test.ts`、`eval-contract.test.ts`） |
| 1.9 | C2、C9 |
| 2.1 | C1、C9（`eval-cases.test.ts`） |
| 2.2 | C1、C9 |
| 2.3 | C1、C9 |
| 2.4 | C1、C9 |
| 2.5 | C1、C9 |
| 2.6 | C1、C3、C9（`eval-cases.test.ts`、`eval-run.test.ts`） |
| 2.7 | C1（`check:model-ids`） |
| 3.1 | C3、C9（`eval-run.test.ts`） |
| 3.2 | C3、C9 |
| 3.3 | C3、C9 |
| 3.4 | C3、C9 |
| 3.5 | C3、C9 |
| 3.6 | C3、C9（`eval-run.test.ts`、`eval-contract.test.ts`） |
| 3.7 | C3、C9 |
| 4.1 | C4、C9（`eval-session.test.ts`、`model-contract.test.ts`） |
| 4.2 | C4、C9（`eval-session.test.ts`） |
| 4.3 | C4、C9 |
| 4.4 | C4、C9（`eval-session.test.ts`、`eval-script.test.ts` の子プロセス） |
| 4.5 | C4、C9 |
| 4.6 | C4、C9 |
| 4.7 | C4、C9（`eval-script.test.ts`） |
| 5.1 | C5、C9（`child-network-guard.test.ts`、`model-choice.test.ts`、`eval-script.test.ts`） |
| 5.2 | C5、C9 |
| 5.3 | C5、C9 |
| 5.4 | C6、C9（`model-startup.test.ts`） |
| 5.5 | C6、C9 |
| 6.1 | C7 |
| 6.2 | C7、C9（`gate-self-check.test.ts` (g)） |
| 6.3 | C7（research I-2）、C9（`gate-values.test.ts`） |
| 6.4 | C7（research I-2） |
| 6.5 | C9（`gate-self-check.test.ts` (g)、research の記録） |
| 7.1 | C8、C9（`gate-self-check.test.ts` (h)） |
| 7.2 | C8（research I-7）、C9（`gate-values.test.ts`） |
| 7.3 | C9（`gate-self-check.test.ts` (h)、research の記録） |
| 8.1 | C5、C9（research のオフラインの確認） |
| 8.2 | C9 |
| 8.3 | C9（モックだけの 6 ファイルの `{ timeout: 1000 }`、再試行されない失敗のモック） |
| 8.4 | C9（既存の 0 件のレポーター、`gate-self-check.test.ts` (a)(b) をカバレッジのもとで保つ） |
| 9.1 | C9（`eval-score.test.ts`） |
| 9.2 | C9（`eval-cases.test.ts`） |
| 9.3 | C9（`eval-run.test.ts`） |
| 9.4 | C9（`eval-session.test.ts`、`eval-script.test.ts`） |
| 9.5 | C9 |
| 9.6 | C9（research の非空虚の記録） |
| 10.1〜10.7 | C10（`docs-structure.test.ts`、`check:model-ids`） |
| 11.1 | C7、本 plan の Constitution Compliance の原則 10 |
| 11.2 | C11 |
| 11.3 | C11 |
| 11.4 | C11 |
| 11.5 | C11 |
