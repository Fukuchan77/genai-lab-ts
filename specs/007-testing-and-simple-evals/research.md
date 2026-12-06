# 007-testing-and-simple-evals — Discovery & Research Log

`/sdd-plan` で作成（2026-12-05）。調査は使い捨ての worktree（`git worktree add --detach`、HEAD `b1edd55`）で行い、main の作業木は
変えていない。数の横には、それを出したコマンドを書く（段 6 の振り返りの予防策）。

## Discovery type

Extension（既存の段 4・6 のコードとテスト基盤の延長）。ただし新しい依存（カバレッジの提供元）が 1 つ要るため、依存の部分だけ
Full discovery の手順（公式の同梱物・実インストール・実行）で確かめた。

## Investigations

### I-1 カバレッジの提供元と版（6.1、6.4、11.1）

- **Question**: Vitest 5.1.2 で分岐カバレッジを計測する提供元はどれか。exact pin と 24 時間の条件を満たすか。
- **Findings**: `@vitest/coverage-v8@5.1.2` と `@vitest/coverage-istanbul@5.1.2` がある。v8 を採る（ADR-1）。peer は
  `vitest: 5.1.2`（exact）。公開は 2026-11-25T11:50:54Z で 24 時間の条件を満たす。`pnpm add -D -E` で lockfile に足される
  推移的な依存は `@bcoe/v8-coverage@1.0.2`、`@vitest/istanbul-lib-coverage@2.1.1`、`@vitest/istanbul-lib-report@2.1.1`、
  `@babel/parser`・`@babel/types`・`@babel/helper-*@7.29.17`。pnpm は "Lockfile passes supply-chain policies" と出し、install
  スクリプトの許可は要らなかった。
- **Evidence**: `pnpm view @vitest/coverage-v8@5.1.2 version peerDependencies` → `5.1.2` / `{"vitest":"5.1.2","@vitest/browser":"5.1.2"}`。
  `pnpm view @vitest/coverage-v8@5.1.2 time --json | grep '"5.1.2"'` → `"5.1.2": "2026-11-25T11:50:54.136Z"`。
  `pnpm add -D -E @vitest/coverage-v8@5.1.2`（worktree）→ `+ @vitest/coverage-v8 5.1.2`、`git diff --stat` は `package.json` 1 行、
  `pnpm-lock.yaml` +107 / -2。

### I-2 分岐カバレッジのベースライン（6.3、6.4）

- **Question**: `src/lib/` を対象にした分岐カバレッジの実測値と、同一コミットで値が変わらないか。
- **Findings**: 2026-12-05、コミット `b1edd5591ca3127405fae3401314f9a5939db93f`、v8、`include: src/lib/**` で **分岐 93.36%（211/226）**。
  3 回とも同じ値（決定論）。ファイルごとの分岐: `agent.ts` 49/59（83.05%）、`model.ts` 39/44（88.63%）、ほか（`basics.ts` 33/33、
  `chat-request.ts` 42/42、`chat.ts` 6/6、`extract-task.ts` 29/29、`model-startup.ts` 9/9、`ollama.ts` 1/1、`task-store.ts` 3/3、
  `model-allowlist.ts` 0/0）は 100%。文 95.98%、関数 97.89%、行 96.03%。
- **Evidence**: `pnpm exec vitest run --coverage.enabled --coverage.provider=v8 --coverage.include='src/lib/**' --coverage.reportOnFailure
  --coverage.reporter=json-summary` を 3 回 → `coverage-summary.json` の `total.branches` が 3 回とも
  `{'total': 226, 'covered': 211, 'skipped': 0, 'pct': 93.36}`（このときの失敗 1 件は I-5 の `repo-policy.test.ts` で、計測には影響しない）。
- **対象の外**: `scripts/` は子プロセスか静的な読み取りでしか動かず、`src/app/` は E2E が触るので、どちらも計測に入らない（spec の前提どおり）。

### I-3 しきい値を下回ったときの表示と終了コード（6.2、6.5）

- **Question**: しきい値を下回ると、値としきい値を表示して 0 以外で終わるか。
- **Findings**: 終わる。表示は `ERROR: Coverage for branches (35.84%) does not meet global threshold (99%)`、終了コード 1。
  テストがすべて通っていても失敗になる。
- **Evidence**: `pnpm exec vitest run --coverage.enabled --coverage.provider=v8 --coverage.include='src/lib/**' --coverage.reporter=text-summary
  --coverage.thresholds.branches=99 tests/unit/extract-task.test.ts tests/unit/model.test.ts` → 上の 1 行、`Tests 146 passed`。
  同じ形で 1 ファイルだけ → `exit=1`。

### I-4 カバレッジと入れ子の Vitest（ゲートの自己検査）

- **Question**: `test` タスクに `--coverage` を足すと、`gate-self-check.test.ts` が `taskArgv("test")` で起こす入れ子の Vitest はどうなるか。
- **Findings**: 親と同じ `coverage/` を使おうとして失敗する。Vitest 5 は報告のディレクトリをロックし、2 つ目のプロセスを
  `Error: The coverage report directory ".../coverage" is already in use by another Vitest process (pid …)` で止める。期待の文
  （"No test files found"、"no tests were executed"）が出ないので、自己検査 (a)(b) が赤になる。入れ子の実行に別の
  `--coverage.reportsDirectory=<一時ディレクトリ>` を渡すと (a)(b) は緑に戻る。入れ子の Playwright にはこの引数を渡せない
  （渡すと未知のオプションで失敗する）ので、Vitest の入れ子だけに渡す（ADR-3）。
- **Evidence**: worktree で `mise.toml` の `test` を `pnpm exec vitest run --coverage`、`vitest.config.ts` に `coverage`（`provider: "v8"`、
  `include: ["src/lib/**/*.ts"]`、`thresholds: { branches: 90 }`）を足して `mise run test` を 2 回 → 2 回とも `Tests 3 failed | 1413 passed`
  （`gate-self-check` (a)(b) と I-5）。入れ子に別ディレクトリを渡す書き換えの後、`pnpm exec vitest run --coverage tests/unit/gate-self-check.test.ts`
  → `✓ gate self-check: Vitest (2)`。
- `coverage` は既に `.gitignore` にある（`.gitignore` の "Coverage directory used by tools like istanbul"）。CI の「追跡ファイルが
  変わったら失敗」に触れない。

### I-5 依存の一覧の検査（11.1）

- **Finding**: `tests/unit/repo-policy.test.ts` の「段 2 の依存と段 3・6 が足したものちょうど」の検査が、`@vitest/coverage-v8` を足すと
  赤になる（`+ "@vitest/coverage-v8"`）。段 7 の依存として一覧に足す必要がある。
- **Evidence**: worktree の `mise run test` → `FAIL tests/unit/repo-policy.test.ts > … declares exactly the stage 2 dependencies plus those that
  stages 3 and 6 add (10.2, 006 9.1)`、`expected [ '@biomejs/biome', …(9) ] to deeply equal [ '@biomejs/biome', …(8) ]`。

### I-6 カバレッジで増える時間（NFR）

- **Findings**: 増分は誤差の範囲。カバレッジなしの `mise run test` は 20 秒（mise の起動を含む壁時計）、v8 のカバレッジありの
  `pnpm exec vitest run …` は 18〜22 秒（Vitest の表示は `Duration 17.80s`）。実装の後、最終の確認で `mise run verify` の時間を測り直す。
- **Evidence**: `bash r007/cov.sh`（`date +%s` の差）→ `plain exit=1 secs=20`、`cov1 exit=1 secs=18`、再実行 `exit=1 secs=22`。

### I-7 E2E smoke の実測（7.2）

- **Findings**: ローカル（macOS、2026-12-05、`b1edd55`）は 3.7〜5.2 秒（壁時計）、Playwright の表示で 3.2〜4.5 秒（最初の 1 回は
  `.next` が無い冷えた状態）。CI（`verify` ジョブの `mise run verify` の中の `mise run e2e`）は直近 5 回で 4.6〜5.6 秒。全 E2E
  （`e2e:all`、22 本）は CI で 16.8〜19.8 秒。
- **Evidence**: worktree で `mise run e2e` を 3 回 → `2 passed (4.5s)` / `(3.2s)` / `(3.2s)`、壁時計 5.2 / 3.8 / 3.7 秒。
  CI は `gh run view --job <id> --log | grep -E "[0-9]+ passed \("`（run 47518690507・47518268162・47517349580・47516890958・
  47341646410、`main` と PR のブランチ）→ smoke `4.6s`・`4.7s`・`4.7s`・`5.6s`・`5.2s`、全体 `16.8s`・`17.8s`・`17.3s`・`19.8s`・`19.7s`。

### I-8 Playwright の時間上限（7.1、7.3）

- **Findings**: `playwright test --global-timeout <ms>` は「スイート全体の上限」で、`webServer`（`next dev`）の起動を含めて数える。
  超えると `Timed out waiting <n>s for the test suite to run`（起動の途中なら `… for the plugin setup to run`）を出し、終了コード 1。
  起動の途中で切れたときは、E2E の 0 件のレポーターも `no tests were executed` を出す（どちらでも失敗）。設定ファイルの
  `globalTimeout` は `e2e:all` にも掛かるので、`e2e` タスクの引数に置く（ADR-4）。
- **Evidence**: `pnpm exec playwright test --help | grep -A1 global-timeout` → `--global-timeout <timeout>  Maximum time this test suite can run in
  milliseconds (default: unlimited)`。`pnpm exec playwright test --grep @smoke --global-timeout=1500` → `Timed out waiting 1.5s for the plugin setup to run`、
  `no tests were executed`、`exit=1`。`--global-timeout=3500` → `1 passed`、`1 did not run`、`Timed out waiting 3.5s for the test suite to run`、`exit=1`
  （Playwright は終了コードを `${PIPESTATUS[0]}` で取れなかったので、出力を捨てた 2 回目で `echo $?` → 1）。

### I-9 子プロセスのネットワークの遮断（5.1〜5.3）

- **Question**: 手動スクリプトの子プロセスに、Vitest の外で遮断を効かせられるか。`--env-file-if-exists` と `--conditions=react-server` と共存するか。
- **Findings**: 効く。`NODE_OPTIONS="--import=<絶対パス>.mjs"` で、`net.Socket.prototype.connect` と `globalThis.fetch` を置き換える
  preload を読ませると、`fetch` と `http.get` の両方が相手に届かずに失敗する。違反を記録し、`process.on("exit")` で標準エラーに
  印の 1 行を出して終了コードを 97 にすると、スクリプトが例外を握りつぶしても親のテストが気づける。preload が無ければ同じ子は
  ループバックのサーバーに届く（遮断の非空虚の作り方）。`http.get` の経路では `connect` が配列の形の引数（`[options, cb]`）で
  呼ばれるので、宛先の取り出しはユニットの遮断（`socketTarget`）と同じく引数の正規化に対応させる。
- **Evidence**: `bash r007/pre/run.sh`（Node v26.14.0、`127.0.0.1:43219` に HTTP サーバー）→ preload なし: `server got /x`、`fetch reached`、
  `server got /`、`http reached`、`exit=0`。`NODE_OPTIONS="--import=…/guard.mjs"`: `fetch failed`、`CHILD_NETWORK_VIOLATION fetch:http://127.0.0.1:43219,socket:undefined:undefined`、
  サーバーの受信なし、`exit=97`。どちらも `.env.local not found. Continuing without it.` を出しており、`--env-file-if-exists` と共存する。

### I-10 `MockLanguageModelV4` でケースごとに違う応答（9.3）

- **Findings**: `doGenerate` は関数・結果 1 つ・結果の配列を受け付ける。配列は呼び出しごとに順に返し、尽きたら最後を返す。
  評価の流れのテストは、呼び出しの順に依らないよう、関数の形で受け取ったプロンプト（ユーザーのメッセージ）からケースを引いて
  応答を返す（ADR-6）。
- **Evidence**: `node_modules/ai/dist/test/index.d.ts:145` → `doGenerate?: LanguageModelV4['doGenerate'] | LanguageModelV4GenerateResult | LanguageModelV4GenerateResult[];`。
  `node_modules/ai/docs/03-ai-sdk-core/55-testing.mdx:17` → `mockValues: Iterates over an array of values with each call. Returns the last value when the array is exhausted.`

### I-11 既存のコードとの接点（Extension surface）

| 接点 | 根拠 | 段 7 での使い方 |
|------|------|-----------------|
| `extractTask(model, { text, referenceDate, maxRetries })` | `src/lib/ai/extract-task.ts:172` | 評価の流れがケースごとに 1 回呼ぶ。変えない |
| `TASK_PRIORITIES`、`Task` | `extract-task.ts:23, 47` | 評価ケースの `priority` の語彙と採点の入力 |
| `ExtractFailedError`（`reason`・`violations`、`cause` なし） | `extract-task.ts:81-96` | 「タスクでない」ケースの理由に写す |
| `CallFailedError`（`reason`・`attempts`、`cause` に SDK のエラー） | `src/lib/ai/basics.ts:61-74` | 評価の失敗に写す。`cause` は持ち越さず、`APICallError` なら `statusCode` だけ取る（`agent.ts:316` と同じ形） |
| `chooseModel`・`connectionHelp` | `scripts/model-choice.ts` | 評価スクリプトのモデル選択と失敗の案内 |
| `MANUAL_MODEL_TASKS = ["hello", "extract", "agent"]` | `tests/unit/model-contract.test.ts:995` | `eval` を足す（入口の import の検査が評価スクリプトに届く） |
| 子プロセスで `hello` を起こすテスト | `tests/unit/model-choice.test.ts:318-323` | 子プロセスの遮断を通す形に直す（段 6 の LOW (a)） |
| 孫プロセスの片付け | `tests/unit/model-startup.test.ts:433-435`、`tests/unit/helpers/sandbox.ts` の `stop` | check-then-kill をやめる（段 6 の LOW (b)） |
| 走査 `\beval\s*\(` | `tests/unit/agent-scans.test.ts:74` | `src/`・`scripts/`・`tests/` で `eval` の直後に `(` を書かない（タスク名 `eval` の文でも当たる。Risks） |
| 解説の検査 | `tests/unit/docs-structure.test.ts:16`（4 つの見出し、存在するパス） | 段 7 の解説もこの検査に入る |
| `check:model-ids` の範囲 | `scripts/check-model-ids.mjs:25`（`src/`・`scripts/`・`tests/`・`docs/`・`.github/`） | 評価セット・解説が対象に入る。`specs/` は入らないので波ごとに grep する |

### I-12 走査の規則をいまの木に当てた結果（段 6 の予防策）

- 「`tests/unit/` で、手動スクリプトのタスク（`hello`・`extract`・`agent`・`eval`）を `taskArgv("<名前>")` の文字列で取り出すのは、
  `sandbox.ts` の外では `.slice(` が続く静的な読み取りだけ」: いまの木で 2 件。`tests/unit/model-choice.test.ts:320`
  （`const argv = taskArgv("hello");`、子を起こす。段 7 で `runScriptTask` に置き換える。**removed by** 実装タスク）と
  `:327`（`taskArgv("hello").slice(1)`、許される形）。`tests/unit/model-contract.test.ts:1004` の `taskArgv(name)` は文字列でないので当たらない。
  確かめたコマンド: `grep -rn 'taskArgv("\(hello\|extract\|agent\|eval\)")' tests/unit`。
- 「`src/`・`scripts/`・`tests/` に `eval` の直後の `(` を書かない」（既存の走査）: いまの木で 0 件（`mise run test` の `agent-scans.test.ts` が緑）。

## Existing patterns to reuse

| Pattern | Location | Why reuse |
|---------|----------|-----------|
| 依存を引数で受け取る対話の関数（偽の依存でテスト） | `scripts/agent-session.ts`（`runAgentSession`）、`tests/unit/agent-session.test.ts` | 評価スクリプトの表示と終了コードを、モデルも子プロセスも無しで確かめる |
| 漏えいの検査はエラー全体を `toEqual` で | tech.md Testing、`.sdd/patterns/leak-check-inspects-the-whole-error.md` | 評価のエラーと結果に入力文・`title` が無いこと（3.7、9.5） |
| 失敗の型は閉じた語彙で、`cause` を持たない | `ExtractFailedError`、`AgentStopped.failure`（`agent.ts:103-108`） | `EvalCallFailedError`・`EvalSetError` |
| ゲートの値を壊して落ちることを確かめる | `.sdd/patterns/prove-gates-by-breaking-their-value.md`、`gate-self-check.test.ts` | しきい値と時間上限の非空虚（6.5、7.3）を入れ子の実行で確かめる |
| 子プロセスのテストは状態を観測する | `.sdd/patterns/process-tests-observe-state-not-assume-it.md` | 片付けの変更（5.4、5.5）で、止めた後の状態は期限つきで観測する |
| 手動スクリプトの mise タスクの形 | `mise.toml` の `hello`・`extract`・`agent` | `eval` も同じ起動の形（4.7） |
| オフラインの最終確認 | `.sdd/patterns/offline-verify-with-sandbox-exec.md` | 8.1 の確認 |

## External dependencies

| Dependency | Version | Purpose | Verified |
|------------|---------|---------|----------|
| `@vitest/coverage-v8`（devDependency、新規） | 5.1.2（exact。`vitest` 5.1.2 と同じ版に縛られる） | 分岐カバレッジの計測としきい値（6.1〜6.5） | I-1〜I-4（実インストール・3 回の計測・しきい値の失敗・入れ子の衝突） |
| `vitest` | 5.1.2（既存） | `coverage.thresholds`（"Sets exit code to 1 when thresholds not reached"、`node_modules/vitest/dist/node.d.ts`） | I-3 |
| `@playwright/test` | 1.65.2（既存） | `--global-timeout` | I-8 |
| Node.js | 26.14.0（既存、`mise which node`） | `NODE_OPTIONS` の `--import` preload | I-9 |

## Architecture decisions

### ADR-1: カバレッジの提供元は `@vitest/coverage-v8`

- **Context**: 6.1 は分岐カバレッジの計測、11.1 は依存の宣言を求める。Vitest の提供元は v8 と istanbul の 2 つ。
- **Decision**: v8 を採る。exact pin 5.1.2。
- **Alternatives**: istanbul — 計測のためにコードを書き換える（instrument）ので、TypeScript 7 の型の除去や `server-only` の alias と重なる
  変換が 1 段増える。v8 は Node 自身の計測を使い、変換が要らない。どちらも決定論的な値を出すが、v8 で 3 回一致を確かめた（I-2）。
- **Consequences**: `vitest` を上げるときは同じ更新で `@vitest/coverage-v8` も上げる（peer が exact）。Node 27 alpha のレーンで v8 の計測が
  動くかは未確認（Risks）。

### ADR-2: カバレッジは `test` タスクの `--coverage` で有効にし、設定は `vitest.config.ts` の 1 か所に置く

- **Context**: 6.1 は verify の中で計測、6.3 はしきい値を 1 か所に、と求める。設定ファイルで `enabled: true` にすると、AGENTS.md が案内する
  1 ファイルだけの実行（`pnpm exec vitest run tests/unit/<subject>.test.ts`）がしきい値で落ちる。
- **Decision**: `vitest.config.ts` に `coverage`（`provider: "v8"`、`include: ["src/lib/**/*.ts"]`、`reporter: ["text-summary"]`、
  `thresholds: { branches: <値> }`）を置き、`enabled` は書かない（既定の `false`）。`mise.toml` の `test` タスクだけが `--coverage` を付ける。
  しきい値の値は `vitest.config.ts` にだけ書き、憲章・steering・AGENTS.md・解説・テストは置き場（ファイルとキー）だけを書く。
- **Alternatives**: `test:coverage` という別のタスクを verify に足す — 単体テストを 2 回走らせることになり、verify が倍遅くなる。
- **Consequences**: verify・pre-push・CI はどれも `mise run test` を通るので、3 か所とも同じしきい値で落ちる。1 ファイルだけの実行は計測しない。

### ADR-3: 入れ子の Vitest には自分の報告のディレクトリを渡す

- **Context**: I-4。`gate-self-check.test.ts` は本物の `test` タスクの argv で入れ子の Vitest を起こすので、`--coverage` も引き継ぎ、
  親と同じ `coverage/` を取り合って失敗する。
- **Decision**: `tests/unit/helpers/sandbox.ts` の `editArgv` に `coverageDir`（`--coverage.reportsDirectory` を置き換えるか足す）を足し、
  自己検査の入れ子の Vitest には、テストの終わりに消える一時ディレクトリを渡す。Playwright の入れ子には渡さない。
- **Alternatives**: 入れ子の argv から `--coverage` を外す — 自己検査が本物のタスクの argv と違うものを試すことになる（自己検査の意味が減る）。
  入れ子を直列にする — 親が走っている限り衝突は消えない。
- **Consequences**: 自己検査はしきい値も含めた本物の argv を試せる。これを使って、しきい値の非空虚（6.5）を入れ子の実行で確かめる（C6）。

### ADR-4: E2E の時間上限は `e2e` タスクの `--global-timeout` に置き、値は 60000 ミリ秒

- **Context**: 7.1〜7.3。上限は `@smoke`（`mise run e2e`）だけに掛け、`e2e:all` には掛けない。I-7 の実測は最大 5.6 秒（CI）。
  全体計画 §4 の目安は 60 秒。
- **Decision**: `mise.toml` の `e2e` の `run` に `--global-timeout=60000` を足す。値はここにだけ書く。60 秒は実測の最大（5.6 秒）の約 10 倍で、
  冷えた `.next` の初回のコンパイル、遅い CI の機械、Node 27 alpha のレーンでも同一コミットの合否が変わらない余裕として選ぶ。
  smoke が遅くなった（たとえば smoke の本数が増えた）ことには、上限に近づく前に気づけない代わりに、揺れで落ちることもない。
- **Alternatives**: `playwright.config.ts` の `globalTimeout` — `e2e:all` にも掛かる。上限を実測の 2〜3 倍（15 秒）にする — CI の
  遅い日や Node 27 で揺れる恐れがあり、憲章 原則 3（同一コミットで同じ合否）を優先した。
- **Consequences**: `gate-self-check.test.ts` の入れ子の Playwright も本物の argv を通して上限を引き継ぐ（fixture は数秒で終わる）。
  非空虚（7.3）は、入れ子の実行で上限だけを小さい値に置き換えて落ちることで確かめる（C6）。`editArgv` に `globalTimeout` を足す。

### ADR-5: 子プロセスの遮断は `NODE_OPTIONS` の `--import` で読む preload と、それを必ず付ける起動の補助

- **Context**: 5.1〜5.3、段 6 の LOW (a)。ユニットの遮断（`tests/unit/setup/network-guard.ts`）は Vitest の `afterEach` に頼るので子には効かない。
  子の argv は `mise.toml` のタスクの文字列そのもの（学習者が起動するもの）で、変えたくない。
- **Decision**: `tests/unit/helpers/child-network-guard.mjs` を新しく置く。`net.Socket.prototype.connect` と `globalThis.fetch` を置き換えて
  **すべての宛先**（ループバックを含む）への接続を失敗させ、違反を記録し、`exit` で標準エラーに印の 1 行（宛先の host:port か origin だけ）を
  出して終了コードを 97 にする。`sandbox.ts` に `runScriptTask(name, env)` を足し、手動スクリプトのタスク 4 つ（`hello`・`extract`・`agent`・
  `eval`）だけを受け付け、`NODE_OPTIONS` に preload を入れて起動し、印があれば `expect` で失敗させる（5.2）。印を数えるだけで失敗させない
  下位の `runGuardedNode` も置き、遮断そのものの非空虚（5.3）に使う。
- **Alternatives**: ループバック以外と Ollama のポートだけを塞ぐ（5.1 の文面どおり）— Ollama のポートの値は `ollama.ts` にしか書けない
  （`11434` の走査）ので preload が `ollama.ts` を読む必要があり、`server-only` と `@ai-sdk/openai-compatible` の読み込みを preload に持ち込む。
  手動スクリプトはテストの中でどこにも接続しないので、全部を塞いでも 5.1 の 2 つ（ループバック以外・Ollama のポート）を含む。
  `isolatedEnv()` に既定で入れる — `next dev`（`model-startup.test.ts`）や入れ子の Vitest・Playwright もループバックを使うので壊れる。
- **Consequences**: 5.1 より強い遮断になる（ループバックの他のポートも塞ぐ）。違反の印は宛先だけを書き、パス・クエリ・本文を書かない
  （ユニットの遮断と同じ線）。`.mjs` なので型の除去が要らず、Biome の対象（`loopback-probe.mjs` と同じ）。

### ADR-6: 評価は 3 つのファイル（評価セット・採点・評価の流れ）に分け、評価セットは TypeScript のデータで持ち、実行のたびに検証する

- **Context**: R1〜R3。AGENTS.md は `src/lib/ai/` に 1 概念 1 ファイルを求める。2.5 は読み込むときに一度だけ Zod で検証、2.6 は不正なら
  モデルを呼ばずに失敗を求める。
- **Decision**: `src/lib/ai/eval-cases.ts`（評価セットの生のデータ `EVAL_CASES` とスキーマ `EVAL_SET_SCHEMA`、`parseEvalSet`、`EvalSetError`）、
  `src/lib/ai/eval-score.ts`（採点関数 `scoreTask`。モデル・時計・ファイルに触れない純粋な関数）、`src/lib/ai/eval-run.ts`（評価の流れ `runEval`、
  `EvalCallFailedError`。`server-only`）。`runEval(model, cases = EVAL_CASES)` が最初に `parseEvalSet(cases)` を 1 回呼び、その後は検証済みの型を
  信頼する。評価セットはデータなので `unknown` として受け取る（学習者が足すケースの誤りを型でなく検証で見つけるため。テストは不正なセットを
  そのまま渡せる）。日付は Zod 標準の `z.iso.date()` を使い、`extract-task.ts` の非公開の定数は公開しない（段 4 のファイルを変えない）。
  `priority` の語彙は `TASK_PRIORITIES` を使う。
- **Alternatives**: JSON のファイル — Node が直接読むには `import … with { type: "json" }` が要り、型の推論も効かない。1 ファイルにまとめる —
  採点（純粋）と評価の流れ（AI を呼ぶ、`server-only`）は依存が違う。
- **Consequences**: 評価のテストは、モックモデルがユーザーのメッセージからケースを引く関数の形で書ける（I-10）。

### ADR-7: 採点のルールは 3 つで、名前は `priority-match`・`due-date-match`・`title-words`

- **Context**: R1、spec の前提「採点のルール」。名前と判定の細部は plan で決める。
- **Decision**:
  - `priority-match`: `task.priority === expected.priority`。
  - `due-date-match`: `task.dueDate === expected.dueDate`（どちらも `YYYY-MM-DD` の文字列か `null`。`null` と日付は一致しない）。
  - `title-words`: 期待の語のそれぞれについて、`task.title.toLowerCase().includes(word.toLowerCase())`。すべて含めば合格。語は空白を
    含まない 1 語（スキーマが `/^\S+$/` で強制）なので、空白の扱いは決めずに済む。部分一致（`quote` は `quotes` にも当たる）を許すのは、
    モデルが語形を変えるため。
  - 結果に持つ値: `priority-match` と `due-date-match` は期待値と実際の値（閉じた語彙と日付。表示してよいもの）。`title-words` は合否と
    含まれなかった語の数だけで、`title` の値も語も持たない（1.9）。
- **Alternatives**: `title` の完全一致 — 実モデルは言い回しを毎回変える（spec の前提）。語の境界での一致 — 語形の変化で不合格が増え、
  入門の評価として読みにくい。
- **Consequences**: 部分一致の限界（短い語が別の語の中に当たる）は解説の「限界」で述べる。

### ADR-8: 評価スクリプトは、依存を受け取る `runEvalSession` と、それを呼ぶだけの入口に分ける

- **Context**: R4、9.4（子プロセスか偽の依存で検査）。段 5 の `agent-session.ts` の形。
- **Decision**: `scripts/eval-session.ts` の `runEvalSession({ select, evaluate, out, err })` が、`chooseModel` → `evaluate(model)` → 表示 → 終了コード
  （0 か 1）を返す。`scripts/eval.ts` は `selectModelFromEnv`・`runEval`・`console` を渡して `process.exitCode` に入れるだけ。依存の名前は
  `evaluate`（走査 `\beval\s*\(` に当たらない名前）。
- **Consequences**: 表示と終了コード（4.2〜4.6）は偽の依存で 1 秒以内に確かめ、設定の誤り（4.4）だけを子プロセスで、遮断つきで確かめる。

### ADR-9: `startCommand.stop()` はプロセスグループへのシグナルだけで止め、2 回目以降の呼び出しは同じ結果を返す

- **Context**: 5.4、5.5、段 6 の LOW (b)。いまの `stop()` は「グループの生存を確かめてから SIGKILL」をループの後に行い、`model-startup.test.ts` の
  `finally` は孫の PID の生存を確かめてから `process.kill(pid, "SIGKILL")` を送る（`ESRCH` で `finally` が投げうる）。
- **Decision**: `stop()` は (1) グループに SIGTERM、(2) リーダーの終わりを猶予（`STOP_GRACE_MS`）まで待つ、(3) グループに SIGKILL を 1 回、無条件に
  送る（`ESRCH` は「もう空」として無視。`EPERM` も無視。下の Consequences）、(4) 出力の完了を待つ、(5) グループが空になるのを期限つきで**観測だけ**する（シグナルは送らない）。
  最初の呼び出しの Promise を覚え、2 回目以降（テストの `finally`、`onTestFinished`）は同じ Promise を返して新しいシグナルを送らない。
  `model-startup.test.ts` の `finally` は裸の PID への `kill` をやめ、`running.stop()` を呼ぶ。孫が消えたことの確認は、これまでどおり
  期限つきの観測（`isAlive` のポーリング）で行う。
- **Alternatives**: `finally` で `ESRCH` を握りつぶすだけ — 5.5 の「生存を確かめた PID へ後から別にシグナルを送る手順を使わない」を満たさない。
- **Consequences**: グループの ID は、そのグループに 1 つでもプロセスが残る間は再利用されない（POSIX）ので、(3) は残ったものだけに届く。
  `stop()` を使う `model-startup.test.ts` と `sandbox.test.ts` の既存のテストが回帰の基準になる。PROVE では SIGTERM を無視する孫で
  遅延の変異を入れる（段 6 の Pattern）。実装時の追記（2026-12-06、ユーザーが仕様の更新を選んだ）: macOS では、終了して未回収の
  プロセスだけが残るグループへの `kill(-pgid)` は `EPERM` を返す（detached の子が終わった直後、イベントループを塞いだまま
  `process.kill(-pid, "SIGKILL")` を呼んで再現）。`ESRCH` だけを無視すると片付けが失敗しうる（5.4）ので、`EPERM` も無視し、
  (5) の観測では「まだ空でない」と数える。

### ADR-10: 評価の流れは呼び出しの失敗で止まり、エラーはケースの ID と段 2 の失敗の種類だけを持つ

- **Context**: 3.4、3.5、3.7、4.5。
- **Decision**: `ExtractFailedError` はそのケースの結果（`kind: "not-a-task"`、`reason`、`violations`）にして次へ進む。`CallFailedError` は
  `EvalCallFailedError`（`caseId`、`reason`、`attempts`、`statusCode`）にして投げ、残りのケースは呼ばない。`statusCode` は `cause` が
  `APICallError` のときだけその値を写し、`cause` そのものは持たない（`agent.ts:316` の形）。スクリプトはこの `statusCode` で `connectionHelp` を引く。
  それ以外の例外（`ExtractConfigError` など。検証済みのセットでは起きない）は包まずに投げ直し、スクリプトは `Unexpected error: <name>` を出す。
- **Consequences**: トークンの合計は、タスクを返したケースの `usage` だけを足す（`ExtractFailedError` は usage を持たない）。モデルが報告しない
  値は 0 と数える（段 5 の `agent.ts` と同じ扱い）。

## Risks & open questions

- ⚠️ **走査 `\beval\s*\(` とタスク名 `eval`**: `src/`・`scripts/`・`tests/` で `eval (` や `eval(` と書くと（コメントや文字列の
  「`mise run eval (…)`」でも）既存の走査が赤になる。— mitigation: 識別子は `runEval`・`evaluate`・`EvalReport` のように `eval` の後に
  `(` が来ない形にし、`mise run eval` の後に括弧を続けない。tasks の各タスクの完了条件で `mise run test` の `agent-scans.test.ts` を見る。
- ⚠️ **Node 27 alpha と v8 の計測**: 未確認。— mitigation: 実装の最終の確認で `MISE_ENV=node27 mise run verify` を 1 回走らせ、結果を
  research に記録する（レーンは `continue-on-error` なので合否は変えない）。
- ⚠️ **片付けの変更による揺れ**: 段 6 では並列の負荷で 14/160 回の揺れが出た。— mitigation: PROVE で並列の繰り返し（`--repeat` か
  複数回の実行）と遅延の変異を入れ、回数を記録する。
- ⚠️ **ゲートの外のモデル ID**: 段 4・6 で `specs/` に入った。— mitigation: 評価セット・解説・spec でモデル ID を書かない。ship の各波で
  `specs/007-testing-and-simple-evals/` と `.sdd/steering/` を allowlist の値で grep する（`grep -rnF -f <値の一覧>`）。
- ⚠️ **実モデルの結果の揺れ**: 評価の合格率は実行ごとに変わる。— mitigation: 合否にしない（Clarifications）。解説で説明する。
- ❓ **評価セットの文の言語**: 英語にする（段 4 のスクリプトと同じ。既定の小さなモデルでの読みやすさ）。plan で確定（C1）。
