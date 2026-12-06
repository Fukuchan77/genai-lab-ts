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

## 記録（タスク 8 の波）

### R-1 学習者の環境での `mise run eval`（タスク 8.1）

- **状態: 完了（`manual-check.sh` の結果のブロックは (2) が FAIL。ユーザーが貼った端末の出力で、(2) を PASS に裁定した。下の「裁定」）**
- 実行した日: 2026-12-06。コミット: `9237d0d`。チェックファイル: `manual-check.sh` のもの（スクラッチ）。
  前提は 3 回とも 4/4 ok（`.env.local` が無い、モデル用の環境変数が空、Ollama が 11434 で待ち受け、
  `<allowlist の ollama のモデル ID>` が入っている）。
- 3 回の実行の結果のブロックを、言い換えずに写す（モデル ID は書かれていない）。

```text
### [2026-12-06 14:19] ... Result: ABORTED at step 1/4   （手順に慣れるための中断）

### [2026-12-06 14:22] ... Step 1: FAIL ... Result: ABORTED at step 2/4
  Observed:
    FAIL quote-by-friday: due-date-match (expected 2026-12-11, actual 2026-12-03)
    FAIL water-plants-no-date: due-date-match (expected none, actual 2026-12-07)
    FAIL read-book-no-date: not a task (schema-mismatch: dueDate)
    FAIL backup-urgent-no-date: due-date-match (expected none, actual 2026-12-16)
    passed: 4/8 (50%)

### [2026-12-06 14:24] ...
  Step 1: PASS   (プロバイダとモデル ID の 2 行が最初に出る)
  Step 2: FAIL   (ケースごとの 1 行と合計の 3 行)
    Observed:
      FAIL quote-by-friday: due-date-match (expected 2026-12-11, actual 2026-12-03)
      PASS dentist-tomorrow
      PASS groceries-today
      PASS report-on-date
      PASS invoice-on-date
      FAIL water-plants-no-date: due-date-match (expected none, actual 2026-12-07)
      FAIL read-book-no-date: not a task (schema-mismatch: dueDate)
      FAIL backup-urgent-no-date: due-date-match (expected none, actual 2026-12-16)
      passed: 4/8 (50%)
  Step 3: PASS   (合格率にかかわらず終了コード 0)
  Step 4: PASS   (入力文と title の値が出ない)
  Result: FAIL
```

- **(1) 最初の 2 行**: 3 回目で PASS。 **(3) 終了コード 0**: PASS（合格率 4/8 = 50% で 0）。 **(4) 入力文と `title` が出ない**: PASS。
- **(2) ケースごとの 1 行と合計の 3 行**: 結果のブロックは FAIL。ユーザーの記入に残った出力が `passed:` の行までで、
  `inputTokens:` と `outputTokens:` の行が写っていなかったためである。
- **裁定**: ユーザーが貼った端末の実際の出力（同じ 3 回目の実行）は、次のとおり 8 ケースの行と合計の 3 行を持つ。記入が途中で
  切れていただけで、出力の不足ではない。(2) を PASS とする。結果のブロックの FAIL は書き換えない。

```text
FAIL quote-by-friday: due-date-match (expected 2026-12-11, actual 2026-12-03)
PASS dentist-tomorrow
PASS groceries-today
PASS report-on-date
PASS invoice-on-date
FAIL water-plants-no-date: due-date-match (expected none, actual 2026-12-07)
FAIL read-book-no-date: not a task (schema-mismatch: dueDate)
FAIL backup-urgent-no-date: due-date-match (expected none, actual 2026-12-16)
passed: 4/8 (50%)
inputTokens: 968
outputTokens: 227
```

- 結果: (1)〜(4) がすべて確かめられた。ただし、(2) の裁定の根拠は、ユーザーが貼った出力であり、`manual-check.sh` 自体の記録ではない。
- 合格率（4/8）は目安であり、合否にしない。落ちたケースは期限の読み違い（相対の日付の計算、日付なしの文への日付の付与）と、
  1 件の `dueDate` の形の不一致で、実モデルの揺れの範囲にある（解説「簡易評価の限界」）。

### R-2 RED と GREEN（タスク 8.2）

出どころ: `tasks.md` の各 major タスクの Implementation Notes と `pdca/do.md`（コマンドと数は、そこに書かれた実行の写し。この節では実行し直していない）。
GREEN の数は「ファイル / テスト」。コミットは Notes にあるものだけ書く。

| タスク | RED の失敗 | GREEN のコマンドと結果 |
|---|---|---|
| 1 | `repo-policy.test.ts` 1 failed / 53 passed（`-   "@vitest/coverage-v8",`） | `mise run verify` 35 / 1416、E2E 2 件、`mise run security` 緑（6002e76） |
| 2.1 | モジュールなしで読み込み失敗、スタブで 48 failed / 6 passed | `mise run test` 36 / 1471（`eval-cases.test.ts` 55 件）（3bfce13） |
| 2.2 | モジュールなしで読み込み失敗、誤ったスタブで 31 failed | `mise run test` 38 / 1520（新規 31 件）（79bcddc） |
| 2.3 | `Cannot find package '@/lib/ai/eval-run'` | `pnpm exec vitest run tests/unit/eval-run.test.ts` 13 件、`mise run gate` 39 / 1551、E2E @smoke 2 件（1359878） |
| 2.4 | 走査は最初から緑。`eval-cases.ts` に一時的な `Date.now()` を入れて `reads of a clock: expected [ 'line 7: Date' ] to deeply equal []` | `mise run test` 40 / 1589（新規 37 件）（b1ab0e7） |
| 3.1 | `runGuardedNode is not a function`、遮断なしのスタブで 13 failed / 15 passed。ship の修正の RED は `expected [] to deeply equal [ Array(1) ]` | `mise run test` 36 / 1433、並列の繰り返し 20 回で失敗 0（1dd3dd1、修正 cc9a3e0） |
| 3.2 | 走査が `tests/unit/model-choice.test.ts:320 taskArgv("hello")` を名指し | `mise run test` 37 / 1501（新規 12 件）（2b5a8e8） |
| 3.3 | 2 回目の `stop()` の `toBe`（1 failed / 4 passed） | `mise run verify` 37 / 1495、E2E 2 件（ed740d8） |
| 4.1 | モジュールなしで読み込み失敗、何も出さず 0 を返すスタブで 30 failed | `mise run verify` 40 / 1582（新規 30 件）、E2E @smoke 2 件（fb585b1） |
| 4.2 | `mise task "eval" does not exist`（3 failed / 86 passed / 10 skipped） | `mise run gate` 42 / 1630、E2E @smoke 2 件（d6712ec） |
| 5.1 | (g) `status should be non-zero: expected +0 not to be +0`、`coverageDir` の 2 件（`expected [] to deeply equal [ '/tmp/report' ]`、`expected [ 'old' ] to deeply equal [ 'new' ]`） | `mise run gate` 42 / 1634、E2E @smoke 2 件、分岐カバレッジ 94.11%（256/272）（ffc2ff0） |
| 5.2 | (h) 同じ `status should be non-zero` と、`globalTimeout` の `expected [ '60000' ] to deeply equal [ '1' ]` | `mise run gate` 42 / 1636、E2E @smoke 2 件、94.11%（6f7a5ec） |
| 5.3 | 最初から緑（5.1・5.2 が値を持つ）。RED の代わりに 8 件の変異で赤を確かめた（R-3） | `mise run gate` 43 / 1640、E2E @smoke 2 件、94.11%（6e5e2b3） |
| 6 | `missing section ...: expected [ +0, -1, -1, -1 ] to not include -1`、`names no tests/ path for its pass conditions: expected 0 to be greater than 0` | 本文のあと 22 件が緑、`mise run gate` 43 / 1642（57bc1ce） |
| 7.1〜7.3 | 文書のタスク（`_Prove:_ none`）。RED なし | `mise run gate` 43 / 1642、E2E @smoke 2 件、94.11%（a0e6a93、e2c1f32、b458c84） |

### R-3 非空虚（変異）（タスク 8.2）

出どころは R-2 と同じ。変異はすべて、各タスクの波の中で 1 つずつ入れ、赤を確かめて戻した。数の横のコマンドは、その数を出した grep。

| タスク | `_Prove:_` の主張と変異（赤になったテスト） | 結果 |
|---|---|---|
| 1 | 行の削除 → `repo-policy.test.ts` の名前の集合、`^` の付与 → exact pin、ロックファイルを HEAD に戻す → `ERR_PNPM_OUTDATED_LOCKFILE` | 3/3 赤 |
| 2.1 | 件数・`priority`・`null`・相対日付の網羅、ID の重複、基準日、重複の拒否、空白だけの文、実在しない日付、未知の `priority`、空の `titleWords`、未知のキー、位置で並べ替えない | すべて赤。「位置で並べ替えない」は最初に生き残り、テストを 1 件足して閉じた |
| 2.2 | 比較を常に `true`、`null` の取り違え 2 方向、`toLowerCase` 無し、`every`→`some`、`missingWords` 固定、`some` で合否、モジュールの数え上げ、入力の書き換え | すべて赤、生き残りなし（モデル・時計・ネットワークとファイルは 2.4 へ） |
| 2.3 | R-2 の 2.3 の表（`pdca/do.md` の波 3 の PROVE の表の 15 行。`slice(0, -1)`、逆順、`Promise.all`、`passRate`、`?? 0`、`violations`、`ExtractFailedError` の投げ直し、`CallFailedError` を握る、`caseId`、`reason`、`parseEvalSet` の位置、固定の基準日、`cause`、`text`、`createOllamaModel`） | すべて赤、生き残りなし（時計は 2.4 へ） |
| 2.4 | `server-only`、許されない import 3 種、時計の 4 パターンの検出、単語の境界、2 つ目の `extractTask`、`eval-score.ts` のモデル・時計・`node:http`、`eval-run.ts` の `performance.now()` | すべて赤、生き残りなし（2.2・2.3 の deferred を含む） |
| 3.1 | 12 件と追加 6 件（`fetch`、`connect`、宛先の取り出し、ループバック、Ollama のポート、終了コード 97、接続の時点の印、URL 全体、`guard: false`、`NODE_OPTIONS` の継承、`expect` の削除、`SCRIPT_TASKS`） | すべて赤。3 秒の遅延の変異でも空振りしない |
| 3.2 | `runHello` を戻す、正規表現から `hello` を外す、`.slice(` の除外を外す、自分のファイルを外す、追加の変異、遅延 3 種 | すべて赤、生き残りなし |
| 3.3 | Promise を覚えない、`ESRCH` を無視しない、check-then-kill、リーダーの PID に送る、`EPERM` の分岐を消す、SIGKILL の後にグループを観測しない | すべて赤。「SIGKILL の後にグループを観測しない」は最初に生き残り、テストを 1 件足して閉じた |
| 4.1 | `_Prove:_` の 13 件と追加の 6 件（`chooseModel` の位置、括弧、`violations`、`none`、`Math.floor`、`passRate === 1 ? 0 : 1` ほか） | すべて赤、生き残りなし |
| 4.2 | `--env-file-if-exists` を消す、`verify` に `eval` を足す、`createOllamaModel` を import、`process.exitCode = 0`、握りつぶした `fetch` | 5/5 赤 |
| 5.1 | `--coverage` を消す、`branches: 0`、`lines: 90`、`coverageDir` を外す、既存の引数に足す、`require-executed-tests.ts` を外す | 6/6 赤。`passWithNoTests` の変異は (a) を赤にしなかった（下の「生き残った変異」） |
| 5.2 | `--global-timeout` を消す、`--timeout` に替える、`setFlag` が値を飛ばさない、`append: true` | 4/4 赤 |
| 5.3 | `--coverage` の重複、`--coverage.thresholds.branches=80`、`lines: 80`、`enabled: true`、`--global-timeout` の重複、`60s`、`playwright.config.ts` の `globalTimeout`、`e2e:all` の上限 | 8/8 赤 |
| 6 | 「動かす」と「改造する」の入れ替え、存在しないパス、allowlist の値 | 3/3 赤 |
| 7.1〜7.3 | `_Prove:_ none`。文書。`grep` と `check:model-ids`（108 ファイルで 0 件）と、波 9 の ship の敵対的レビューで確かめた | 変異なし |

**6.5・7.3・9.6 の非空虚の記録**

- 6.5（しきい値を下回る変更で `verify` が落ちる）: 自己検査 (g)（タスク 5.1）の変異。`--coverage` を消す、`thresholds.branches` を 0 にする、`branches` を `lines` に替える。3 件とも (g) が赤。
- 7.3（短い上限で落ちる）: 自己検査 (h)（タスク 5.2）の変異。`--global-timeout=60000` を消す、1 件ごとの `--timeout` に替える。2 件とも (h) が赤（`status should be non-zero: expected +0 not to be +0`）。
- 9.6（合格判定テストが壊した変更で失敗する）: 上の表のとおり、タスク 1〜6 のすべてのリーフタスクに、変異と赤の記録がある。

**生き残った変異（3 つに分けて数える）**

数を出したコマンド: `grep -n "生き残" specs/007-testing-and-simple-evals/tasks.md specs/007-testing-and-simple-evals/pdca/do.md`（タスクの Notes の「最初に生き残った」「最初に生き残り」の 2 行と、5.1 の `_Prove:_` の `passWithNoTests` の注）。

| 分け方 | 数 | 内容 |
|---|---|---|
| テストで閉じたもの | 2 | 2.1「位置で並べ替えない」（テストを 1 件足した）、3.3「SIGKILL の後にグループを観測しない」（テストを 1 件足した） |
| 契約の文を添えた等価または二重の防御 | 0 | 該当なし。5.1 の `passWithNoTests` は、spec・plan・research に等価と言える契約の文が見つからなかった（`grep -n passWithNoTests specs/007-testing-and-simple-evals/{research,plan,spec}.md` が 0 件）ので、ここに入れない |
| ユーザーに上げたもの | 1 | 5.1 の `passWithNoTests`。Vitest はファイル 0 件でも、レポーターとカバレッジのしきい値を走らせて 0 以外で終わるため、(a) は赤にならない。実害は `AGENTS.md`「Zero executed tests is a failure: never enable `passWithNoTests`」が別に禁じている。二重の防御と見なしてよいか、ユーザーの判断を求める |

**マージ後の対応（2026-12-06、`test/stage7-open-findings`）**

段 7 のマージ後に、act.md の Next Actions 2・3 をテストで閉じた。上の表の数は、マージ時点の記録として残す。

- 5.1 の `passWithNoTests`（ユーザーに上げた 1 件）: `tests/unit/repo-policy.test.ts` の「test runner settings」が、`vitest.config.ts` の
  `passWithNoTests` と `allowOnly` が `false` であることを値で確かめ、`mise.toml`・`mise.node27.toml`・`package.json`・`lefthook.yml`・
  `.github/workflows/` のどの行も 2 つのフラグ（キャメルとケバブの両方）を持たないことを走査する。変異 4 件（`passWithNoTests: true`、
  `allowOnly: true`、`test` タスクに `--passWithNoTests`、`--pass-with-no-tests`）がすべて赤。「ユーザーに上げたもの」は 0 になり、
  「テストで閉じたもの」は 3 になる。
- 時計の走査（wave 4 の MEDIUM）: `CLOCK_PATTERNS` に `process.uptime` と `Temporal` を足した。対照の見本 2 件は足す前に赤
  （`expected [] to deeply equal [ 'line 1: process.uptime' ]`、同 `Temporal`）、足した後に緑。`eval-score.ts` に `process.uptime()`、
  `eval-run.ts` に `Temporal` を入れる変異が、それぞれ赤。`globalThis.process["uptime"]` のような添字のアクセスは、引き続き見ない。
- 実行したコマンド: `pnpm exec vitest run tests/unit/eval-contract.test.ts`、変異は `-t "test runner settings"` と `-t "read no clock"` で
  絞って 1 件ずつ実行し、毎回 `git show HEAD:<file>` で戻した。

### R-4 verify・オフライン・カバレッジ・時間・Node 27（タスク 8.3）

- **状態: 完了（1 回目の (a) は失敗。原因のテストを直して取り直し、2 回目は同じ結果）**
- 実行: 2026-12-06。1 回目は HEAD `9237d0d`、取り直しは修正のコミット `c63f174`（作業木はこの記録の `research.md`・`tasks.md` だけ変更）。
  `.env.local` 無し。Node は `mise run runtime` の出力で `v26.14.0`。API キーの 3 変数と `AI_PROVIDER`・`AI_MODEL` は、両方の実行で
  `env -u` で外した（値は出していない）。スクリプトとログは、スクラッチの `r83/` に残してある。

**(a) ネットワークあり と `sandbox-exec` の `verify`**

1 回目（`9237d0d`、タスク 3.3 のテストが `ps` を使う）は、結果が同じにならなかった。

| 実行 | プローブ | `mise run verify` | 件数 |
|---|---|---|---|
| ネットワークあり | 外: `BLOCKED UNABLE_TO_GET_ISSUER_CERT_LOCALLY`（TLS の段階まで届いた。この環境の証明書の問題で、接続はできている） | exit=0、26 秒 | 43 files / 1642 tests、E2E `2 passed (3.5s)`、Branches 94.11%（256/272） |
| `sandbox-exec`（外向きを拒否） | 中: `BLOCKED EPERM` | exit=1、25 秒 | 1 failed file、1641 passed / 1 failed |

- 失敗した 1 件: `tests/unit/model-startup.test.ts` の `... > does not fail for a process that has ended and is not reaped yet`（タスク 3.3）。
  `the process had ended and was not reaped when stop was called: expected '' to match /^Z/`。
- 原因: ネットワークの遮断ではなく、`sandbox-exec` の中では `/bin/ps` を起動できないこと。`sandbox-exec -f deny-net.sb /bin/ps -o stat= -p 1` →
  `execvp() of '/bin/ps' failed: Operation not permitted`（外では `Ss`）。`sandbox-exec -f deny-net.sb node -e 'spawnSync("/bin/ps", …)'` →
  `{"status":null,"err":"EPERM"}`（外では `status 0`）。`runCommand` は起動の失敗を空の標準出力にするので、テストは `''` を見た。
- 直し（ユーザーが「テストを直す」を選んだ。`c63f174`）: `tests/unit/helpers/sandbox.ts` に `readProcessState(pid, psPath?)` を足し、`ps` を起動できない
  ときは `{ available: false, spawnError }` を返す（空の状態にしない）。`model-startup.test.ts` のそのテストは、`ps` が使えないとき、
  `running.stop()` で片付けてから、理由つきで `context.skip` する。`sandbox.test.ts` に `readProcessState` の 4 件を足した（`ps` が要る 2 件は、
  `ps` が使えなければ理由つきで skip）。
- RED: 4 件とも `TypeError: readProcessState is not a function`（`pnpm exec vitest run tests/unit/sandbox.test.ts -t readProcessState`）。
- PROVE（各回、戻したあと `git status` は意図した 3 ファイルだけ）:
  - 起動の失敗を返す 1 行を消す → `expected { available: true, state: '' } to deeply equal { available: false, …(1) }` と
    `expected { available: true, state: '' } to not have property "state"` の 2 件が赤。
  - `model-startup.test.ts` の `if (!first.available)` を `if (false as boolean)` にして `sandbox-exec` の中で走らせる → 1 件が赤
    （`TypeError: Cannot read properties of undefined (reading 'startsWith')`）。元の失敗の文ではなく型の失敗で赤になる。ガードを外すと
    サンドボックスの中で失敗に戻る、という確かめとしてはこれで足りる。
- 取り直し（`c63f174`、`ps` を使うテストの直後の 2 回目。1 回目の取り直しは、新しい 2 件が `ps` を要求して赤になり、skip を足した）:

| 実行 | プローブ | `mise run verify` | 件数 |
|---|---|---|---|
| `sandbox-exec`（外向きを拒否） | 中: `BLOCKED EPERM` | exit=0、27 秒 | 43 files、1643 passed / 3 skipped（1646）、E2E `2 passed (3.5s)`、Branches 94.11%（256/272） |
| ネットワークあり | — | exit=0、27 秒 | 43 files、1646 passed、E2E `2 passed (3.5s)`、Branches 94.11%（256/272） |

- 違い（読む人が知っておく点）: ファイル数・総テスト数（1646）・`@smoke` の件数（2）・カバレッジ・終了コードは同じ。`sandbox-exec` の中だけ、`ps` を
  起動できない 3 件（`model-startup.test.ts` の 1 件と `sandbox.test.ts` の 2 件）が理由つきで skip になる。「同じ件数」は、実行したテストの数ではなく、
  テストの総数で同じである。 skip の 3 件は、`model-startup.test.ts` の「has ended and is not reaped yet」と、`sandbox.test.ts` の `readProcessState` の `ps` が要る 2 件（「reports the state letters of a process that exists」「reports an empty state, still available, for a pid that no longer exists」）。ユーザーが許容した（Codex の HIGH を「skip を許容する」で裁定。`.sdd/reviews/007-testing-and-simple-evals-ship-wave10-codex.md`）。

**(b) 分岐カバレッジの値（`mise run test` を同一コミット `c63f174` で 3 回、6.4）** — 3 回とも同じ

`grep -E "Branches" r_test{1,2,3}.log` → `Branches : 94.11% ( 256/272 )` が 3 回。3 回とも 43 files / 1646 tests、exit 0。
（`9237d0d` の 3 回も同じ 94.11%、1642 tests だった。）

**(c) 時間**

- `mise run test`（カバレッジあり）: 21・20・23 秒（壁時計。Vitest の `Duration` は 19.82・20.32・22.51 秒）。research I-6 の
  カバレッジなし 20 秒、カバレッジあり 18〜22 秒と、誤差の範囲（増分は 0〜2 秒程度）。
- `mise run e2e`: exit 0、5 秒（壁時計）、Playwright の表示 `2 passed (3.7s)`。上限 `--global-timeout` の 60 秒の 1/10 以下。
- 段 7 のモックだけのテスト 6 ファイル（plan C9 の `eval-cases`・`eval-score`・`eval-run`・`eval-contract`・`eval-session`・`gate-values`）: 171 件が緑
  （`pnpm exec vitest run tests/unit/eval-cases.test.ts tests/unit/eval-score.test.ts tests/unit/eval-run.test.ts tests/unit/eval-contract.test.ts
  tests/unit/eval-session.test.ts tests/unit/gate-values.test.ts --reporter=verbose`）。件ごとの最長は 26 ms、1 秒の上限の中。

**(d) 実行したテストが 0 件のときの失敗** — `pnpm exec vitest run tests/unit/gate-self-check.test.ts`: 1 file / 12 tests 緑（(a)・(b) を含む）。

**(e) Node 27 のレーン**（`9237d0d`） — `MISE_ENV=node27 mise run verify`: exit 1。`test` は 43 files / 1642 tests 緑で、Branches 94.11%（256/272）。
v8 の計測は Node 27 alpha でも同じ値が出た。失敗は `e2e` の段で、`[WebServer] TypeError: rawHeaders.hasOwnProperty is not a function` のあと
`[e2e] ERROR task failed`。これは [docs/node27/2026-11-23-initial-lane.md](../../docs/node27/2026-11-23-initial-lane.md) に記録済みの、
Node 27 alpha の E2E の失敗と同じ種類（レーンは `continue-on-error`。合否は変えない）。修正のあとに取り直していない（テストの追加は
`test` の段に限られ、失敗の段は変わらない）。

**(f) モデル ID の grep**（`9237d0d`） — allowlist の 7 件の値（`grep -oE` で allowlist から取り出した一覧、`wc -l` が 7）を
`grep -rnF -f <一覧> specs/007-testing-and-simple-evals .sdd/steering | wc -l` に掛けて 0 件。

**実行したコマンド（秘密の値を含まない。スクリプトは `r83/run.sh`・`r83/rerun.sh`、スクラッチの絶対パスは
`/private/tmp/claude-501/s/212303440389/scratchpad/r83/`）**

- (a): `sandbox-exec -f deny-net.sb node -e "<fetch('https://1.1.1.1') のプローブ>"`（`BLOCKED EPERM` を前提の行にする）、
  `sandbox-exec -f deny-net.sb env -u AI_PROVIDER -u AI_MODEL -u OPENAI_API_KEY -u ANTHROPIC_API_KEY -u GOOGLE_GENERATIVE_AI_API_KEY mise run verify`、
  `env -u AI_PROVIDER -u AI_MODEL -u OPENAI_API_KEY -u ANTHROPIC_API_KEY -u GOOGLE_GENERATIVE_AI_API_KEY mise run verify`。`.env.local` は無い。
  `deny-net.sb` は `(allow default)(deny network-outbound)` に `localhost:*` と Unix ソケットだけを許す
  （`.sdd/patterns/offline-verify-with-sandbox-exec.md`）。
- (b)(c): `mise run test`（3 回）、`mise run e2e`、上の 6 ファイルの `pnpm exec vitest run … --reporter=verbose`。
- (d): `pnpm exec vitest run tests/unit/gate-self-check.test.ts`。
- (e): `MISE_ENV=node27 mise install`、`MISE_ENV=node27 mise run verify`。
- (f): `grep -rnF -f <allowlist の値の一覧> specs/007-testing-and-simple-evals .sdd/steering | wc -l`。
