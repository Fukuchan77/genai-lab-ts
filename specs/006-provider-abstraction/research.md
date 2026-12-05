# 006-provider-abstraction — Discovery & Research Log

`/sdd-plan` で作成（2026-12-04）。実験はすべてリポジトリの外（scratchpad の作業用プロジェクトと、`git worktree add --detach`
で作った `HEAD`（`9946dc6`）の作業ツリー）で行い、リポジトリの作業ツリーは変えていない。版番号は確認日つきの参考値で、正本は
`package.json` と `pnpm-lock.yaml`。モデル ID は書かない（実験では `model-x` のような仮の名前を使った）。

## Discovery type

New feature（full）。新しい第三者依存（プロバイダのパッケージ 3 つ）と、新しい起動時の処理（`src/instrumentation.ts`）を
含むため。既存の拡張の面は [gap-analysis.md](gap-analysis.md) を参照する。

## Investigations

### I-1 プロバイダパッケージの版の組み合わせ

- **Question**: `ai` 7.0.188（と `@ai-sdk/openai-compatible` 3.0.98、`@ai-sdk/react` 4.0.193）と同じ `@ai-sdk/provider` /
  `@ai-sdk/provider-utils` を使う、公開から 24 時間以上たった版はどれか。
- **Findings**: `ai` 7.0.188 は `@ai-sdk/provider` 4.0.40 と `@ai-sdk/provider-utils` 5.0.87 に依存する。同じ組を持つ版は
  `@ai-sdk/openai` 4.0.127〜4.0.128、`@ai-sdk/anthropic` 4.0.113、`@ai-sdk/google` 4.0.130。それより新しい版（openai 4.0.129、
  anthropic 4.0.114、google 4.0.131〜4.0.132）は `provider-utils` 5.0.88 に上がっていて、公開から 24 時間たっていない
  （2026-12-04 13:40 UTC 時点）。採用候補は **openai 4.0.128、anthropic 4.0.113、google 4.0.130**。scratchpad で
  `ai@7.0.188` と一緒に入れると、`@ai-sdk/provider-utils` は 5.0.87 の 1 つだけに揃い、新しく入る推移的依存は無い
  （`.pnpm` の中身: `@ai-sdk/{anthropic,gateway,google,openai,openai-compatible,provider,provider-utils}`、`@standard-schema/spec`、
  `@vercel/oidc`、`@workflow/serde`、`ai`、`eventsource-parser`、`json-schema`、`zod`。`gateway` 以下は `ai` がすでに持つもの）。
  install スクリプトの承認待ちは `ai` の skills だけ（既存の `pnpm-workspace.yaml` の扱いのまま）。
- **Evidence**: `pnpm view ai@7.0.188 dependencies --json`、`pnpm view @ai-sdk/<name> time --json` と各版の `dependencies`
  （scratchpad の `pick.py`）、`pnpm install --config.minimumReleaseAge=1440`（scratchpad の `prov/`、`Done`）。実装時は
  リポジトリで `pnpm add --save-exact` し、`pnpm-workspace.yaml` の `minimumReleaseAge` の下で入ることを確かめ直す。

### I-2 モデルオブジェクトの作り方と、作るだけではネットワークに触れないこと（1.4〜1.7）

- **Question**: 各パッケージでキーを引数で渡す書き方、返るオブジェクトの `provider` と `modelId`、生成時の通信の有無。
- **Findings**: `createOpenAI({ apiKey })(id)`、`createAnthropic({ apiKey })(id)`、`createGoogleGenerativeAI({ apiKey })(id)`。
  `globalThis.fetch` と `net.Socket.prototype.connect` を投げる関数に替えた状態で 4 つ（Ollama は既存の `createOpenAICompatible`）
  を作っても例外は出ない。`specificationVersion` はすべて `"v4"`。`provider` は `openai.responses`、`anthropic.messages`、
  `google.generative-ai`、`ollama.chat` で、**最初の `.` より前がプロバイダの名前と一致する**。`modelId` は渡した ID そのまま。
  `JSON.stringify` したオブジェクトにキーの文字列は現れない（`config.headers` が関数で、呼ばれたときに読む）。
  `createOpenAI(...)(id)` の既定は Responses API（`openai.responses`）。
- **Evidence**: scratchpad の `prov/probe1.mjs` の出力。

### I-3 キーの使われ方と、パッケージ自身が読む環境変数（1.5、5.2）

- **Question**: `apiKey` を渡したとき、パッケージが環境変数のキーを読むか。キーはどのヘッダーで送られるか。
- **Findings**: `@ai-sdk/provider-utils` の `loadApiKey` は `typeof apiKey === "string"` なら環境変数を読まずにそれを返す。
  したがって `create*({ apiKey })` で渡せば、`OPENAI_API_KEY` などを読むのは `model.ts` だけになる。ただしパッケージは
  `baseURL` を渡さないとき `OPENAI_BASE_URL`・`ANTHROPIC_BASE_URL` を `loadOptionalSetting` で読む（Google は読まない）。
  `globalThis.fetch` は呼び出しのときに引かれるので、テストは `vi.stubGlobal("fetch", ...)` で要求を捕まえられる。捕まえた
  要求の origin とキーのヘッダー: OpenAI は `https://api.openai.com` と `authorization: Bearer <key>`、Anthropic は
  `https://api.anthropic.com` と `x-api-key`、Google は `https://generativelanguage.googleapis.com` と `x-goog-api-key`。
- **Evidence**: `node_modules/@ai-sdk/provider-utils/dist/index.js` の `loadApiKey`（1978〜1986 行）と `loadOptionalSetting`
  （1996〜2002 行）、各パッケージの `dist/index.js` の `environmentVariableName`（openai: `OPENAI_API_KEY`・`OPENAI_BASE_URL`、
  anthropic: `ANTHROPIC_API_KEY`・`ANTHROPIC_BASE_URL`、google: `GOOGLE_GENERATIVE_AI_API_KEY`。3 つとも `process.env` の直接の
  参照は 0 件）。scratchpad の `prov/probe2.mjs` の出力。

### I-4 Zod 4 のスキーマ 1 つで 2.1〜2.5 を表す（2.4、2.5、2.6、2.8）

- **Question**: プロバイダが不正ならモデルとキーを検証せず、モデルとキーの両方が不正なら両方を返す形を、スキーマ 1 つで書けるか。
  issue に受け取った値が入るか。
- **Findings**: `z.object({ AI_PROVIDER: z.preprocess(空→undefined, z.enum(PROVIDERS).default("ollama")), AI_MODEL: ..., 3 つのキー })`
  に `.superRefine` でモデルとキーを検査する形で、
  - `AI_PROVIDER` が不正（`"OpenAI"`、`" openai"`）なとき、`superRefine` は**走らない**（実行回数 0）。issue は `AI_PROVIDER` の 1 件。
  - モデルとキーの両方が不正なとき、issue は `AI_MODEL` と `ANTHROPIC_API_KEY` の 2 件。
  - 空の文字列と未設定は同じ結果（`{"AI_PROVIDER":"ollama"}`）。未知のキー（`PATH`）は出力から落ちる。
  - `z.enum` の issue は `code: "invalid_value"`、`values`（受け付ける 4 つ）、`path`、`message`（受け付ける値の一覧だけ）で、
    受け取った値（`zzz-secret-provider`）は issue にも `error.message` にも現れない。
  ただし設定エラーには Zod の issue も `ZodError` も持ち越さず、`path[0]` を変数の名前に写すだけにする（Zod の版が上がって
  issue に `input` が入っても漏れないように）。
- **Evidence**: scratchpad の `prov/probe3.mjs` の出力（zod 4.6.7）。

### I-5 Web サーバーの起動時の検証と終了（3.1、3.2、3.6、非機能の 30 秒）

- **Question**: Next.js 16.5 で、不正な値のときに要求を受け付けずにプロセスを終わらせる書き方。
- **Findings**（`HEAD` の作業ツリーに `src/instrumentation.ts` を足して `next dev` / `next start` を子プロセスで起動し、
  0.5 秒ごとに `GET /` を試した。scratchpad の `run-next.mjs`）:
  - `register` が投げると、`next dev` は終了コード 1 で約 1.8 秒で終わり、`GET /` は一度も応答しない。ただし Next.js が
    「An error occurred while loading instrumentation hook:」とスタックと**ソースのコードフレーム**を足して表示する。
  - `register` の中で固定の文を `console.error` して `process.exit(1)` すると、終了コード 1 で約 0.5〜0.6 秒で終わり、表示は
    その文だけ。ただし `process.exit` を `instrumentation.ts` に直接書くと、Turbopack が起動のたびに「A Node.js API is used
    (process.exit) which is not supported in the Edge Runtime」の警告を出す。
  - `if (process.env.NEXT_RUNTIME === "nodejs") { const m = await import("./lib/ai/<module>"); ... }` の形で、`process.exit` を
    動的に読む別のモジュールに置くと、警告は出ない。そのモジュールが `import "server-only"` と `ollama.ts`（`@ai-sdk/openai-compatible`）
    を読んでも動く。
  - 不正な値の `next start` は終了コード 1 で約 0.23 秒で終わる。値が無いとき `next dev` / `next start` は起動し、`GET /` は 200。
  - `next build` は `AI_PROVIDER=bad` でも終了コード 0（`register` はビルドでは呼ばれない）。
  - `.env.local` の読み込みの順序: `next/dist/server/config.js` 1351 行の `loadConfig` が、`next.config.ts` を読む前に
    `loadEnvConfig` を呼ぶ。`register` は「Running next.config.ts」のあとに呼ばれる（上の出力）。したがって `register` の時点で
    `.env.local` の値は `process.env` にある。作業ツリーに `.env.local` を書いて確かめる実験は、自動モードの判定で拒否された
    ので実施していない（手動の確認に回す。Risks）。
  - 同梱の文書 `instrumentation.md` は「`register` は新しいサーバーのインスタンスで一度だけ呼ばれ、要求を受け付ける前に
    終わらなければならない」と書き、Node.js と Edge の分け方に `process.env.NEXT_RUNTIME` を示す。
- **Evidence**: `run-next.mjs` の出力（dev/throw: `{"exited":{"code":1,"ms":1848}}`、dev/exit: `{"code":1,"ms":487}`〜`612`、
  start/exit: `{"code":1,"ms":232}`、dev と start の既定: `{"ready":{"status":200}}`）、`node_modules/next/dist/docs/app/api-reference/file-conventions/instrumentation.md`、
  `node_modules/next/dist/server/config.js:1351`。

### I-6 同じディレクトリでの `next dev` の二重起動

- **Question**: 7.6 のテストが `next dev` を起動するとき、学習者の `mise run dev` や Playwright の Web サーバーと衝突するか。
- **Findings**: 同じディレクトリで `next dev` がすでに動いていると、2 つ目は「⨯ Another next dev server is already running.」と
  先のサーバーの URL・PID を出して終了コード 1 で終わる（約 1.3 秒）。**終了コードだけを見るテストは、この場合に空振りで合格
  する**。Playwright の Web サーバー（ポート 3100 の `next dev`）も同じ規則に当たるので、`mise run dev` を動かしたまま
  `mise run e2e` を走らせると既存の E2E も起動できない（段 6 より前からの性質）。Vitest のほかのテストと fixture は `next dev` を
  起動しない（`tests/fixtures/gate/e2e/playwright.fixture.config.ts` は webServer を持たない）。`verify` は `test` → `e2e` の順に
  直列なので、7.6 のテストと Playwright は同時に走らない。
- **Evidence**: `run-next.mjs` を 2 つ同時に起動した出力。

### I-7 E2E の Web サーバーと学習者の環境（6.1、6.2）

- **Question**: Playwright の `webServer.env` で、学習者のシェルと `.env.local` の `AI_PROVIDER` などを打ち消せるか。
- **Findings**: Playwright 1.65.2 は Web サーバーを `env: { ...DEFAULT_ENVIRONMENT_VARIABLES, ...process.env, ...this._options.env }`
  で起動する（空の文字列もそのまま渡る）。`@next/env` は起動時の環境にある変数を、空の文字列でもファイルの値で上書きしない
  （gap-analysis G-1）。したがって `webServer.env` に 5 つの変数を空の文字列で置けば、シェルと `.env.local` の両方が打ち消され、
  既定（`ollama`）で起動する。
- **Evidence**: `node_modules/.pnpm/playwright@1.65.2/node_modules/playwright/lib/runner/index.js` の `WebServerPlugin` の
  `launchProcess` の引数、gap-analysis G-1。

### I-8 手動スクリプトの `.env.local`（4.4）

- **Question**: `node` で直接動かすスクリプトに `.env.local` を読ませる方法と、シェルの値との優先順位。
- **Findings**: `node --env-file-if-exists=<path>` と `process.loadEnvFile(<path>)` は、どちらもシェルにある変数（空の文字列を含む）を
  上書きしない（gap-analysis G-2、`process.loadEnvFile` でも `{"a":"shell","b":"","c":"file"}`）。`--env-file-if-exists` はファイルが
  無いとき `<path> not found. Continuing without it.` を**標準エラー**に 1 行出して続行する。
- **Evidence**: scratchpad の `envfile/` での実行（Node v26.14.0）。固定版の Node 26.13.1（`mise exec -- node -v`）で再実行して
  同じ結果（`{"a":"shell","b":"","c":"file"}` と標準エラーの `./nope.env not found. Continuing without it.`）を得た
  （2026-12-05、plan のレビュー F5）。

### I-9 偽のキーとシークレットスキャン（5.7）

- **Question**: テストに書く `changeme` とキーの変数の名前の組を、gitleaks が拾うか。
- **Findings**: `OPENAI_API_KEY=changeme`、`ANTHROPIC_API_KEY: "changeme"`、`authorization: "Bearer changeme"`、`"x-api-key": "changeme"`、
  `"x-goog-api-key": "changeme"` を並べた入力で「no leaks found」（終了コード 0）。対照として、実行時に乱数で作った 48 文字の
  `sk-proj-...` を `OPENAI_API_KEY` に入れた 1 行は「leaks found: 1」（終了コード 1）。`gitleaks git` でなく `gitleaks stdin` で
  確かめた（一時の git リポジトリを作る操作は許可されなかった。規則は同じ既定の設定）。
- **Evidence**: `mise exec -- gitleaks stdin --redact --ignore-gitleaks-allow --verbose < scratchpad/gitleaks-probe.txt` と対照の出力。
  実装時は pre-commit の `gitleaks git --pre-commit --staged` と `mise run check:secrets` がテストのファイルを実際に検査する。

### 実装で確かめた前提（2026-12-05、タスク 8.2）

I-1〜I-9 の主張を、実装（波 1〜8、`pdca/do.md`）と並べた。版の選び直しは無く、前提が覆った主張も無い。確かめ直した値と、
実装で新しく分かったことだけを書く。

- **I-1**: タスク 1 は採用候補のとおり openai 4.0.128、anthropic 4.0.113、google 4.0.130 を `pnpm add --save-exact` で入れ、
  3 つとも `@ai-sdk/provider-utils` 5.0.87 に揃った。`pnpm install --frozen-lockfile` は worktree と統合の木の両方で終了コード 0。
- **I-3**: タスク 2.2 は `baseURL` に `PROVIDER_BASE_URLS` を渡し、子プロセスで `OPENAI_BASE_URL`・`ANTHROPIC_BASE_URL` を敵対的な値に
  した要求が公式の origin に向かうことを確かめた（`baseURL` を渡さない変異で赤）。I-3 の「渡さなければパッケージが読む」は、この
  変異の赤で実際に観測された。
- **I-5**: 不正な値の `next dev` の開始から終了までは、タスク 3.2 の子プロセスのテストで 658〜743 ms（I-5 の実験の 0.5〜0.6 秒より
  少し長い。テストが `next dev` のほかに探り役のプロセスを起動するため）。`.env.local` の値が `register` に届くことは、推論のまま
  だったが、R-1 のステップ 4 で確かめた。実装で新しく分かったこと: 負荷の下では、プロセスグループに送ったシグナルのあと
  `kill(-pgid, 0)` がグループを空と報告しても、親を失った孫プロセスが回収される前は `kill(pid, 0)` に答える（波 4 の統合、
  2ac7cba で最大 2 秒待つように直した）。
- **I-6**: タスク 3.2 の 7.6 のテストは、二重起動の文を見つけたら理由を示して失敗する（同じ worktree で 2 つ目の `next dev` を起動
  する変異で確かめた）。
- **I-8**: 不正な値の `hello` の子プロセスは 0.15〜0.20 秒で終わる（タスク 4.3）。`--env-file-if-exists` の 1 行は R-1 のステップ
  1〜3 で毎回出た。
- **I-9**: 2026-12-05 のタスク 8.2 の `mise run gate` で、`check:secrets`（`gitleaks git --redact --ignore-gitleaks-allow --verbose
  --log-opts=HEAD`）の出力は「231 commits scanned.」と「no leaks found」だった。231 は HEAD `3d68c99` から辿れるコミットのうち
  マージを除いた数（`git rev-list --count --no-merges 3d68c99` が 231、マージを含めると 301）。`changeme` を書いた段 6 のテストの
  ファイルはこの履歴に含まれる。個々のコミットの pre-commit の出力は記録していない。最終の結果はタスク 8.3 の R-4 に書く。
- **I-2、I-4**: タスク 2.1 の `model.test.ts` が同じ振る舞い（生成時に通信しない、`provider` と `modelId`、2.4・2.5 の issue の
  組み合わせ、値が漏れない）を確かめていて、実装で変わったことは無い。
- **I-7**: タスク 5.1 の `repo-policy.test.ts` は `webServer.env` の書き方（5 つの名前が空の文字列）を確かめる。学習者の値が実際に
  打ち消されること（Playwright と `@next/env` の振る舞い）は、`.env.local` の側を R-1 のステップ 7（`AI_PROVIDER=bogus` のまま
  `mise run verify` が緑）で確かめた。シェルの側は、タスク 8.3 の (b) と、その `_Prove:_`（`(from 5.1)`）で確かめる。

## Existing patterns to reuse

| Pattern | Location | Why reuse |
|---------|----------|-----------|
| 設定エラー（名前だけを持ち値を持たない） | `CallConfigError`（`src/lib/ai/basics.ts`）、`ExtractConfigError`、`AgentConfigError` | 2.6・2.7 の形が同じ |
| エラー全体での漏えいの検査 | [.sdd/patterns/leak-check-inspects-the-whole-error.md](../../.sdd/patterns/leak-check-inspects-the-whole-error.md) | 7.5 が名指しで求める |
| `server-only` の検査（子プロセスで既定の条件と `react-server` の条件を比べる） | `tests/unit/chat-contract.test.ts` 327〜364 行 | 5.1 |
| 環境の読み取りの構文木の走査（`environmentReads`） | `tests/unit/chat-contract.test.ts` 286〜299 行 | 5.2 |
| 走査の補助（一覧・除外・行番号つきの検出） | `tests/unit/helpers/repo-scan.ts` | 5.3 |
| 子プロセスを制御した環境で走らせる | `tests/unit/helpers/sandbox.ts` の `runCommand`・`resolveTool` | 7.6・7.7 |
| スクリプトの失敗の説明（`explain`）と、注入で動かす往復 | `scripts/hello.ts`、`scripts/extract-task.ts`、`scripts/agent-session.ts` | 4.5〜4.7 |
| 解説の 4 節とパスの実在の検査 | `tests/unit/docs-structure.test.ts` | 8.1、8.5 |

## External dependencies

| Dependency | Version | Purpose | Verified |
|------------|---------|---------|----------|
| `@ai-sdk/openai` | 4.0.128 | OpenAI のモデルオブジェクト（`createOpenAI({ apiKey })`） | I-1〜I-3（scratchpad で install と実行） |
| `@ai-sdk/anthropic` | 4.0.113 | Anthropic のモデルオブジェクト（`createAnthropic({ apiKey })`） | I-1〜I-3 |
| `@ai-sdk/google` | 4.0.130 | Google のモデルオブジェクト（`createGoogleGenerativeAI({ apiKey })`） | I-1〜I-3 |

3 つとも Apache-2.0（AI SDK の各パッケージと同じ）。`ai` を上げるときは、この 3 つも同じ `@ai-sdk/provider-utils` を持つ版へ
同じ更新で上げる（段 3 の ADR-1 と同じ理由。`pnpm view @ai-sdk/<name>@<version> dependencies` で組を確かめる）。

## Architecture decisions

### ADR-1: クラウドのプロバイダは公式パッケージ 3 つを足し、キーは引数で渡す

- **Context**: パッケージは入っていない（gap-analysis C1）。`@ai-sdk/openai-compatible` で代替すると、段 3 の唯一の定義の走査
  （`createOpenAICompatible(` は `ollama.ts` だけ）が壊れ、Anthropic と Google の機能の対応も公式と違いうる。
- **Decision**: `@ai-sdk/openai` 4.0.128、`@ai-sdk/anthropic` 4.0.113、`@ai-sdk/google` 4.0.130 を exact で足す。`model.ts` は
  `create*({ apiKey, baseURL })` だけを使い、既定のインスタンス（`openai`、`anthropic`、`google`。キーを自分で環境変数から読む）は使わない。
  `baseURL` には公式の URL を明示して渡す（`PROVIDER_BASE_URLS`。値はパッケージの既定と同じ: OpenAI `https://api.openai.com/v1`、
  Anthropic `https://api.anthropic.com/v1`、Google `https://generativelanguage.googleapis.com/v1beta`。`openai` 4.0.128 と
  `anthropic` 4.0.113 の `create*` は `loadOptionalSetting({ settingValue: options.baseURL, environmentVariableName: "*_BASE_URL" }) ?? <既定>`、
  `google` 4.0.130 は定数 `DEFAULT_BASE_URL` で環境変数を読まない）。渡せば `loadOptionalSetting` は環境変数を読まないので、
  学習者の環境の `OPENAI_BASE_URL`・`ANTHROPIC_BASE_URL` がキーの送り先を変えられない（plan のレビュー F4、2026-12-05）。
- **Alternatives**: (b) `@ai-sdk/openai-compatible` で 3 つとも作る — 依存は増えないが、5.4 が壊れ、教える書き方が公式と違う。
  (c) 既定のインスタンスを使う — 短いが、キーを読む場所が `model.ts` の外（パッケージ）になり、5.2 の「キーを読むのは `model.ts`
  だけ」と、選ばなかったプロバイダのキーを読まない前提を、コードで示せない。
- **Consequences**: 依存が 3 つ増える。週次の更新で `ai` と組で上げる手間が増える。パッケージの既定の URL が変わったら
  `PROVIDER_BASE_URLS` を合わせる（週次の更新で差分を見る）。

### ADR-2: `model.ts` は純粋な選択関数と、`process.env` を読む薄い入口の 2 層

- **Context**: 1.1・6.3 はテストが値を引数で渡すことを求め、5.2 は環境変数を読む場所を 1 つに限ることを求める。
- **Decision**: `selectModel(read: EnvReader): SelectedModel`（検証と生成。値は `read` で名前ごとに得る）と
  `selectModelFromEnv(): SelectedModel`（`(name) => process.env[name]` を渡すだけ）を `model.ts` に置く。`selectModel` は
  `AI_PROVIDER` と `AI_MODEL` を読み、`AI_PROVIDER` の生の値が `openai`・`anthropic`・`google` のどれかと完全に一致するときだけ、
  そのキーの変数を 1 つ読む。`ollama`・未設定・不正な値ではキーの変数を 1 つも読まない（1.6 と spec の前提。plan のレビュー F1）。
  値の入れ物（5 つの名前のオブジェクト）を渡す形は、`process.env` から全部を写す時点でキーを読んでしまうので採らない。
  `SelectedModel` は `provider`・`modelId`・`model` を持ち、キーを持たない。入口はすべて `selectModelFromEnv` を呼ぶ。
- **Alternatives**: 選択関数が `process.env` を直接読む — テストがプロセスの環境を書き換える必要があり、6.3 に反する。
  検証を別ファイルに分ける（gap-analysis 方針 C） — `next.config.ts` で検証しない（ADR-4）ので利点が無い。
- **Consequences**: `selectModelFromEnv` 自体はテストから呼ばない（子プロセスのテスト 7.6・7.7 が通る）。テストは読んだ名前を
  記録する `read` の偽物で、プロバイダごとに読まれた名前の集合を確かめる。

### ADR-3: 検証は Zod の `z.object` 1 つと `superRefine`、エラーには変数の名前と allowlist の値だけを写す

- **Context**: 2.4・2.5・2.6・2.8、I-4。
- **Decision**: I-4 の形のスキーマ 1 つ。失敗したら issue の `path[0]` を変数の名前（`AI_PROVIDER`、`AI_MODEL`、3 つのキーの名前の
  閉じた集合）に写し、`ModelConfigError` を 1 つ投げる。エラーは `variables`（不正だった変数の名前、`AI_PROVIDER` → `AI_MODEL` →
  キーの順）と `accepted`（`AI_PROVIDER` なら `PROVIDERS`、`AI_MODEL` なら選んだプロバイダの allowlist）を持ち、`cause` を持たない。
  メッセージはこの 2 つだけから組む。通った値は allowlist からの探索で `AllowedModelId<P>` の型に絞る（型アサーションを使わない）。
- **Alternatives**: 判別共用体（プロバイダごとのスキーマ） — 2.5 の 2 件同時の報告と既定のモデルの扱いが複雑になる。2 段の検査 —
  2.8 の「スキーマ 1 つ」に反する。
- **Consequences**: キーの値の形式は検査しない（spec の前提）。空白だけのキーは「空でない」として通る。

### ADR-4: 起動時の検証は `src/instrumentation.ts` の `register` から、Node.js のときだけ動的に読むモジュールで行い、固定の文を出して `process.exit(1)` する

- **Context**: 3.1・3.2、I-5。
- **Decision**: `src/instrumentation.ts` の `register` は `process.env.NEXT_RUNTIME === "nodejs"` のときだけ
  `src/lib/ai/model-startup.ts` を動的に import し、`checkModelEnvAtStartup()` を呼ぶ。この関数は `selectModelFromEnv()` を呼び、
  `ModelConfigError` なら `error.message`（変数の名前と受け付ける値だけから組んだ固定の文）を標準エラーに出して `process.exit(1)` する（依存は引数で
  差し替えられ、単体テストは偽物を渡す）。ほかの例外はそのまま投げる。
- **Alternatives**: `register` で投げる — 終わるが、Next.js がスタックとソースのコードフレームを足す（I-5）。`next.config.ts` で
  検証する — `next build` も止まり、設定ファイルが `server-only` とプロバイダのパッケージを読むことになる。mise の `dev` タスクで
  事前に検証する — `pnpm exec next dev`（Playwright を含む）では効かず、3.1 を満たさない。
- **Consequences**: `next build` は環境変数に左右されない（I-5）。`next dev` の起動の表示（「Ready」）のあとに文が出る。

### ADR-5: チャットのルートは要求ごとに `selectModelFromEnv()` を呼ぶ（記憶しない）

- **Context**: spec の前提「実行中に環境変数が変わっても読み直さない」。ただし `next dev` は `.env.local` の変更を `process.env` に
  読み直す（`next-server.js` の `loadEnvConfig({ forceReload })`）。`instrumentation.ts` とルートは別のバンドルなので、モジュールの
  変数で記憶しても共有されない。
- **Decision**: ルートは `handleChatRequest(request, selectModelFromEnv().model)` の 1 文にする。起動時の検証は ADR-4 が一度だけ行い、
  ルートは要求ごとに同じ関数でモデルを得る。実行中に `.env.local` が不正な値に変わったら、その要求は Next.js の 500 になり
  （エラーのメッセージは変数の名前だけ）、値は出ない。解説は「変えたらサーバーを再起動する」と書く。spec の前提の読み替えとして
  Clarifications に記録する。
- **Alternatives**: モジュールの変数で記憶する — 記憶の振る舞いを確かめるテストにプロセスの環境の書き換えが要り（6.3 に反する）、
  バンドルが別なので「一度だけ」も保証できない。
- **Consequences**: 要求ごとに 5 つの変数を読み、検証する（数マイクロ秒。ネットワークなし、I-2）。

### ADR-6: `createOllamaModel` は allowlist の ID を引数で受け取る

- **Context**: gap-analysis C4。
- **Decision**: `createOllamaModel(modelId: AllowedModelId<"ollama"> = OLLAMA_MODEL_ID)`。`model.ts` は検証した ID を渡す。
  `OLLAMA_MODEL_ID` は「`ollama` の既定のモデル」として残す（段 3 の 7.2 の検査を保つ）。
- **Consequences**: allowlist に 2 件目が足されても `AI_MODEL` が効く。

### ADR-7: 手動スクリプトは mise のタスクの `--env-file-if-exists=.env.local` で `.env.local` を読む

- **Context**: 4.4、I-8。
- **Decision**: 3 つのタスクを `node --env-file-if-exists=.env.local --conditions=react-server scripts/<name>.ts` にする。
  スクリプトは環境変数を読まない（読むのは `model.ts` だけ）。ファイルが無いときの 1 行（標準エラー）は解説で説明する。
- **Alternatives**: スクリプトが `process.loadEnvFile` を呼ぶ — 表示は静かになるが、3 本のスクリプトにファイルの読み込みが入り、
  5.2 の走査の例外が増える。
- **Consequences**: `.env.local` が無い学習者には、毎回その 1 行が出る。

### ADR-8: E2E の Web サーバーは 5 つの変数を空の文字列にして起動する

- **Context**: 6.1・6.2、I-7。
- **Decision**: `playwright.config.ts` の `webServer.env` に `AI_PROVIDER`・`AI_MODEL`・3 つのキーの名前を `""` で置く。
  7.6・7.7 の子プロセスも `runCommand` の制御された環境で、5 つを明示する。
- **Consequences**: E2E は常に既定の Ollama の設定で起動する（モデルは呼ばない。`/api/chat` はモックのまま）。

### ADR-9: 7.6 のテストは、終了コードに加えて固定の文と「二重起動でない」ことを確かめる

- **Context**: I-6。終了コードだけでは、学習者の `next dev` が動いているときに空振りで合格する。
- **Decision**: `tests/unit/model-startup.test.ts` が `next dev` を専用のポートで、`AI_PROVIDER` だけを不正にした制御された環境で
  起動し、(a) 0 でない終了コード、(b) 出力に固定の文と `AI_PROVIDER` の名前、(c) 渡した値が出力に無いこと、(d) 出力に
  「Another next dev server is already running」が無いこと（あれば原因を名指しして失敗させる）、(e) 30 秒以内に終わること、
  (f) 終わるまで `127.0.0.1:<port>` の `GET /` に一度も成功の応答が無いこと、を確かめる。(f) は別の子プロセス
  （`tests/unit/helpers/loopback-probe.mjs`）が 0.25 秒ごとに試し、結果を JSON で返す。テストのプロセスはネットワークガードを
  外さず、自分では接続しない。`next dev` は `sandbox.ts` に足す非同期の補助で起動し、テストの終わりに必ず止める（plan のレビュー F2）。
- **Consequences**: `mise run dev` を動かしたまま `mise run test` を走らせると、このテストは理由を示して失敗する（既存の E2E と同じ
  前提。Risks）。

## Risks & open questions

- ✅ `.env.local` の値が `register` に届くことは、Next.js のコード（I-5）からの推論で、実際の起動では確かめていない（作業ツリーに
  `.env.local` を書く実験は自動モードの判定で拒否された）— mitigation: 実装の最後の手動の確認（`manual-check.sh` のチェック
  ファイル）で、`.env.local` に不正な値を書いて `mise run dev` が止まることを学習者の手順として確かめる。2026-12-05 に R-1 の
  ステップ 4 で確かめて閉じた。
- ⚠️ 学習者が `mise run dev` を動かしたまま `verify` を走らせると、7.6 のテストと既存の E2E がどちらも起動できない（I-6）—
  mitigation: ADR-9 で空振りを防ぎ、失敗の文と解説で「dev サーバーを止めてから」と案内する。
- ⚠️ `--env-file-if-exists` の 1 行が既定の手順で毎回出る（I-8）— mitigation: 解説で説明する。気になるなら `.env.local` を
  `.env.example` から写せば消える。
- ✅ パッケージが `OPENAI_BASE_URL`・`ANTHROPIC_BASE_URL` を読む（I-3）件は、`baseURL` を明示して閉じた（ADR-1）。テストは
  `fetch` の偽物が捕まえた要求の URL で確かめる。
- ❓ クラウドのプロバイダへの実際の呼び出し（キーを持つ人の手動の確認）は合格条件に含めない（spec の範囲外）— to resolve in: 実装の
  最後に、キーを持つ場合だけの任意の手動確認として記録する。2026-12-05 の R-1 ステップ 8 は「キーなし」で、未実施のまま残る。

## Results

### R-1 学習者の環境での手動の確認（タスク 8.1）

- **方法**: チェックファイル（scratchpad の `stage6-r1.check`）を `~/.agents/scripts/manual-check.sh --preflight` で先に確かめ
  （前提 4/4 ok）、ユーザーが `--out` つきで実行した。前提は `.env.local` が無いこと、シェルに `AI_PROVIDER`・`AI_MODEL` が無いこと、
  Ollama が `<allowlist の ollama のモデル ID>` を持つこと、ポート 3000 が空いていること。最初の実行（2026-12-05 19:25）は手順の確認のためステップ 1 で
  `ABORT` し、2 回目（19:42）を記録とする。
- **結果**: (a)〜(d) は合格、(e) は「キーなし」。最後に `.env.local` を消した（ステップ 9）。Risks の未確認の 1 点（`.env.local` の値が
  `register` に届くこと）は、ステップ 4 で閉じた。
- **結果のブロック**（`manual-check.sh` の出力をそのまま写す。ただしモデル ID は、9.3 と `check:model-ids` の規則に合わせて
  `<allowlist の ollama のモデル ID>` に伏せた。段 6 の振り返り（2026-12-05）で直した）:

### [2026-12-05 19:42] Manual check: Stage 6 provider abstraction in the learner's environment (task 8.1, R-1)

- Check file: `/private/tmp/claude-501/s/560955817063/scratchpad/stage6-r1.check`
- Prerequisites: 4/4 ok
- Step 1: **PASS**: (a-1) With no .env.local, run: mise run hello; echo "exit=$?"
  - Expected: One line '.env.local not found. Continuing without it.', then 'provider: ollama' and 'model: <allowlist の ollama のモデル ID>', a reply and usage, and exit=0 (same as stage 2).
- Step 2: **PASS**: (a-2) Run: mise run extract; echo "exit=$?"
  - Expected: The same not-found line, 'provider: ollama' and 'model: <allowlist の ollama のモデル ID>', then one task (title, priority, due date) and usage, and exit=0 (same as stage 4).
- Step 3: **PASS**: (a-3) Run in this terminal: mise run agent ; answer y or n to each question; then: echo "exit=$?"
  - Expected: The same not-found line, 'provider: ollama' and 'model: <allowlist の ollama のモデル ID>', a y/n question before each write, and a stop reason at the end, as in stage 5 (exit=0 when the run completed).
- Step 4: **PASS**: (b) Run: printf 'AI_PROVIDER=bogus\n' > .env.local ; then: mise run dev; echo "exit=$?"
  - Expected: Without any request or Ctrl-C, the server prints 'Invalid model settings (the values you set are not shown):', a line naming AI_PROVIDER with the accepted values, and 'See .env.example and docs/stages/6-provider-abstraction.md.', then ends with a non-zero exit. The word 'bogus' appears nowhere in the output.
- Step 5: **PASS**: (c-1) Keep the same .env.local and run: mise run hello; echo "exit=$?"
  - Expected: The same fixed sentence (no 'bogus', no provider/model lines, no model call) and exit=1.
- Step 6: **PASS**: (c-2) Keep the same .env.local and run: AI_PROVIDER=ollama mise run hello; echo "exit=$?"
  - Expected: No not-found line, 'provider: ollama' and 'model: <allowlist の ollama のモデル ID>', a reply and usage, and exit=0 (the shell value wins over .env.local).
- Step 7: **PASS**: (d) Keep the same .env.local (AI_PROVIDER=bogus) and run: mise run verify; echo "exit=$?"
  - Expected: Every step of verify passes (check, typecheck, check:model-ids, check:secrets, test, e2e) and exit=0.
- Step 8: **PASS**: (e) Optional, only if you have a cloud API key: write AI_PROVIDER=<provider> and its key variable into .env.local with an editor, run: mise run hello; echo "exit=$?" . Without a key, type PASS and the note 'no key'.
  - Expected: With a key: 'provider: <provider>', 'model: <first allowlisted id>', a reply and usage, exit=0, and the key value appears nowhere in the output. Without a key: note 'no key'. Do not write the key in the notes.
  - Observed:
    > no key
- Step 9: **PASS**: Clean up: rm .env.local ; then: ls -a | grep -c '^\.env\.local$'
  - Expected: The count is 0 (.env.local is gone).
- **Result: PASS**

### R-2 RED と GREEN（タスク 8.2、2026-12-05）

各タスクの RED の失敗のメッセージ（7.10）は、`pdca/do.md` と tasks.md の Implementation Notes から写した（1 行に縮めた）。
GREEN のコマンドの件数は、2026-12-05 に HEAD `3d68c99` で `pnpm exec vitest run` を走らせ直した値（35 files、1416 passed、
0 failed）。後のタスクが同じファイルへ足した分だけ、当時の件数より多いことがある（括弧に当時の件数）。

| タスク | RED の失敗のメッセージ | GREEN のコマンドと結果（いまの木） |
|--------|------------------------|------------------------------------|
| 1 パッケージ 3 つ | `model-contract.test.ts` 2 件: "provider packages missing from dependencies: expected [ '@ai-sdk/openai', …(2) ] to deeply equal []" と exact の検査 | `pnpm exec vitest run tests/unit/model-contract.test.ts tests/unit/repo-policy.test.ts` → 2 files、142 passed（88 + 54。当時 2 件）と `pnpm install --frozen-lockfile` 終了コード 0 |
| 2.1 検証・設定エラー・生成 | export だけの `model.ts` に対して 56 件が assertion で失敗（"selectModel must throw a ModelConfigError"、"default conditions: status: expected +0 not to be +0"、"expected +0 to be 1"）。import の失敗は無い | `pnpm exec vitest run tests/unit/model.test.ts tests/unit/model-contract.test.ts tests/unit/chat-contract.test.ts tests/unit/extract-task-contract.test.ts` → 4 files、313 passed（60 + 88 + 150 + 15。当時 209） |
| 2.2 公式の URL に固定 | 2 件: "the URL of the request (http://127.0.0.1:9/hostile/responses) must start with https://api.openai.com/v1/" と Anthropic の同じ形。(a) は RED の時点で緑で、変異 M1 で非空虚を示した | `pnpm exec vitest run tests/unit/model.test.ts` → 1 file、60 passed |
| 2.3 環境の読み取りと生成の走査 | 対照の形を持たない fixture と仮の `scanSource` で "expected [] to deeply equal [ { …(3) } × 11 ]"（A）、"× 8"（B）、"× 7"（C） | `pnpm exec vitest run tests/unit/model-contract.test.ts` → 1 file、88 passed（当時 59。波 3 の ship が 2 件、5.2 が 27 件足した） |
| 3.1 `checkModelEnvAtStartup` | export だけの骨組みで 22 件中 20 件が assertion で失敗（"err calls: expected \"vi.fn()\" to be called 1 times, but got 0 times"、"the error must be thrown again: expected false to be true"）。漏れの検査は空の出力で通ったので、呼び出し回数の前提を足して締めた | `pnpm exec vitest run tests/unit/model-startup.test.ts` → 1 file、32 passed（当時 22） |
| 3.2 `register` から検査 | `src/instrumentation.ts` が無い状態で 1 件が soft assertion で失敗: (a) "exit code of next dev: expected +0 not to be +0"、(e) "next dev must end within 30000 ms (it was still running)"、(f) "GET / must never succeed before the end (statuses {\"200\":118}, 120 attempts)" | 同じ（32 passed。当時 31、波 4 の follow-up が 1 件足した）と `mise run e2e`（@smoke 2 passed） |
| 4.1 チャットのルート | `chat-contract.test.ts` 149 件中 3 件: imports "[createOllamaModel …; handleChatRequest …] instead of [handleChatRequest …; selectModelFromEnv …]"、"expected [ '@/lib/ai/ollama' ] to deeply equal []"、本文 1 文の検査 | `pnpm exec vitest run tests/unit/chat-contract.test.ts tests/unit/chat-request.test.ts` → 2 files、213 passed（150 + 63。当時 149 + 63） |
| 4.2 `chooseModel`・`connectionHelp` | export だけの仮の実装で 45 件中 27 件が assertion で失敗（"the standard output lines, in order: expected [] to deeply equal ['provider: …', …(1)]"、"expected [] to deeply equal ['Could not connect to openai.']"） | `pnpm exec vitest run tests/unit/model-choice.test.ts` → 1 file、49 passed（当時 45） |
| 4.3 `hello`・`extract` | 4 ファイルで 25 件（chat-contract "does not import selectModelFromEnv from model.ts (and nothing from ollama.ts)"、task のコマンド "received 'node --conditions=react-server scripts/hello.ts'"、extract "chooseModel( must appear once"）。5 秒の検査は古いスクリプトでも 0.13 秒で終わるので RED にならず、6 秒待つ変異で非空虚を示した | `pnpm exec vitest run tests/unit/hello-task.test.ts tests/unit/extract-task-script.test.ts tests/unit/model-choice.test.ts tests/unit/chat-contract.test.ts` → 4 files、394 passed（93 + 102 + 49 + 150。当時と同じ） |
| 4.4 `agent` | 9 件が assertion で失敗（"connectionHelp gets the status of the failure: expected [] to deeply equal [ undefined ]"、"one const selected = chooseModel({ … }): Target cannot be null or undefined."、task のコマンドの不一致） | `pnpm exec vitest run tests/unit/agent-session.test.ts tests/unit/agent-script.test.ts tests/unit/node-run-imports.test.ts` → 3 files、76 passed（54 + 17 + 5。当時と同じ） |
| 5.1 E2E の Web サーバーの環境 | "webServer.env must set these names to an empty string: expected [ 'AI_PROVIDER', 'AI_MODEL', …(3) ] to deeply equal []" | `pnpm exec vitest run tests/unit/repo-policy.test.ts` → 1 file、54 passed と `mise run e2e`（@smoke 2 passed） |
| 5.2 `.env.example` と入口の走査 | 古い `.env.example` に対して新しい検査が 3 つの問題で失敗（"names: expected exactly AI_MODEL, AI_PROVIDER, …, found … OLLAMA_BASE_URL …"、"OLLAMA_BASE_URL: the Ollama address is fixed in ollama.ts …"、"AI_MODEL: the description must point to src/lib/ai/model-allowlist.ts"）。走査 D と入口の import の検査は、前のタスクが仕事を済ませていたので最初から緑で、R-3 の M4〜M7 で非空虚を示した | `pnpm exec vitest run tests/unit/model-contract.test.ts` → 1 file、88 passed |
| 6 段 6 の解説 | 見出しだけの `docs/stages/6-provider-abstraction.md` で `docs-structure.test.ts` 1 件: "6-provider-abstraction.md: names no tests/ path for its pass conditions: expected 0 to be greater than 0" | `pnpm exec vitest run tests/unit/docs-structure.test.ts` → 1 file、20 passed と `mise run check:model-ids`（0 findings） |
| 7.1 `AGENTS.md`・`README.md` | 散文のタスクで、新しいテストを足さない。直す前の `grep` で `AGENTS.md` の 8 行が段 6 と食い違っていた（`createOllamaModel`、"planned (stage 6)"） | `mise run check:model-ids`（93 files、0 findings）と、`AGENTS.md` への allowlist の 7 つの値の `grep -F`（0 件、対照つき） |
| 7.2 steering | 散文のタスクで、新しいテストを足さない。直す前の `grep` で `structure.md` の 13、35、36、60、83〜87 行と `tech.md` の 29、185 行が段 6 を予定のまま書いていた | allowlist の 7 つの値の `grep -F` で 2 つのファイルに 0 件（対照の `model-allowlist.ts` で 7 件） |
| 8.1 手動の確認 | N/A（コードもテストも変えない）。前提の行（R-1 の Prerequisites 4/4）と、1 回目の実行の `ABORT` が、手順が前提を確かめることを示す | R-1 の結果のブロック（Result: PASS） |

### R-3 非空虚（変異、タスク 8.2、2026-12-05）

#### 方法

- 変異は各タスクの波の中で、ワーカー（または `/sdd-impl`）が 1 件ずつ入れ、テストが赤になることを確かめて戻した（tasks.md
  「変異は波ごと」）。この節は、その報告（`pdca/do.md`、tasks.md の Implementation Notes、`.sdd/reviews/006-provider-abstraction-*`）を
  まとめたもので、8.2 では変異を入れ直していない。
- 境界の外に入れた変異（走査の対象のソースなど）は、各タスクの報告で `git status` が境界の中だけであることを確かめている。
- 下の表は、タスクの `_Prove:_` の主張ごとに 1 行。同じタスクの「足した変異」（`_Prove:_` に無いもの）は件数と代表だけを書き、
  全件は `pdca/do.md` の各タスクの PROVE の行にある。

#### 変異の結果

| タスク | 主張 | 壊した箇所 | 赤になったテストと失敗のメッセージ |
|--------|------|------------|------------------------------------|
| 1 | 3 つを宣言する | `package.json` から `@ai-sdk/google` を外す | `model-contract.test.ts` の宣言の検査 2 件 |
| 1 | exact の版 | `@ai-sdk/anthropic` を `^4.0.113` に | exact の検査と `repo-policy.test.ts`（1.2） |
| 1 | ロックファイルと一致 | `pnpm-lock.yaml` を HEAD に戻す | `pnpm install --frozen-lockfile` 終了コード 1（"3 dependencies were added"） |
| 1（統合） | 段 2 の依存の集合に 3 つを足しただけ | 統合の木で `@ai-sdk/google` を外す | `repo-policy.test.ts`（10.2）の完全一致の検査 |
| 2.1 | 既定のプロバイダとモデル | 既定を `openai`、既定のモデルを最後の ID に | 既定の検査、anthropic の既定の検査 |
| 2.1 | 空の文字列は未設定と同じ | `preprocess` を外す | `""` の検査 |
| 2.1 | 2.1〜2.5 の判定 | trim と小文字化、allowlist の和、キーの検査を外す、プロバイダが不正でもモデルを検査、最初の issue だけ | 2.1、2.2、2.3、2.4、2.5 の各検査 |
| 2.1 | キーを引数で渡す | `apiKey` を固定の値に | "expected [ 'fixed-key' ] to deeply equal [ 'changeme' ]" |
| 2.1 | 選んだプロバイダのキーだけを読む | 3 つのキーを読む、5 つの名前を先に読む | 読んだ名前の検査 |
| 2.1 | 構造化出力の設定 | `supportsStructuredOutputs` を外す | JSON schema の本文の検査 |
| 2.1 | 生成で通信しない | `selectModel` で `fetch` | `UnmockedNetworkError` |
| 2.1 | 値を漏らさない | メッセージに値、`cause`、列挙できないプロパティに値 | 漏れの検査 |
| 2.1 | `CallFailedError` と別の型 | `ModelConfigError extends CallFailedError` | 2.7 の検査 |
| 2.1 | `server-only`、モデル ID の文字列、スキーマ 1 つ | `import "server-only"` を外す、ID の文字列を書く、2 つ目の `z.object` | 契約の (1)、(2)、(3) |
| 2.1（レビュー） | Ollama に検証した ID を渡す | `model.ts` で `createOllamaModel()`（引数なし） | `vi.mock("@/lib/ai/ollama", { spy: true })` の検査（初回は生き残り。下の (1)） |
| 2.2 | 送り先は公式の URL | google に `PROVIDER_BASE_URLS.openai` | (a) |
| 2.2 | `*_BASE_URL` を読まない | openai、anthropic で `baseURL` を渡さない | (b) の OpenAI、Anthropic |
| 2.2（足した変異） | 公式の origin | 定数の google のホストを変える | 公式の origin の検査 |
| 2.3 | 生成の走査 | `route.ts` に `createOpenAI(` | (4) が `route.ts:11` で赤 |
| 2.3 | 環境の走査 | `scripts/hello.ts` に `process.env.HOME` | (5) |
| 2.3 | 5 つの名前は `model.ts` だけ | `model.test.ts` に `const { AI_MODEL } = process.env` | (6) |
| 2.3 | 分割代入を数える、オブジェクトのキーを数えない | 分割代入を外す、オブジェクトのキーを数える | fixture の検査 7 件、B の fixture の検査 |
| 2.3 | `instrumentation.ts` は `NEXT_RUNTIME` だけ | deferred to 5.2 | 5.2 の M6 で赤（下の「タスクをまたぐ主張」） |
| 2.3（足した変異） | 35 件、すべて赤 | 例: パーサーを常に `ts`、`.tsx` を `.ts`、fixture も走査、並べ替えを外す | 4 件は初回に生き残り、テストを締めて閉じた（下の (1)） |
| 2.3（波 3 の ship） | `vi.mock()`・`vi.doMock()` の specifier も数える | `loadedModule` から `doMock` を外す、`model.test.ts` に `vi.mock("@ai-sdk/openai")` を足す | doMock の対照、リポジトリの走査が `tests/unit/model.test.ts:462 "@ai-sdk/openai"` で赤 |
| 3.1 | 失敗を `err` に出す | `err` を呼ばない | "err calls: expected \"vi.fn()\" to be called 1 times, but got 0 times" |
| 3.1 | 終了コード 1 | `exit(0)` | 終了コードの検査 |
| 3.1 | ほかのエラーは投げ直す | ほかのエラーを飲み込む | "the error must be thrown again: expected false to be true" |
| 3.1 | 成功では何も出さない | 成功で `err("ok")` | 成功の検査 |
| 3.1 | `server-only` | `import "server-only"` を外す | 契約の検査 |
| 3.1（足した変異） | 6 件、すべて赤 | `err` の前に `exit`、既定の `console.log`、既定の `select` を飛ばす、2 回選ぶ、スタックをメッセージに、`model.ts` の値の漏れ（一時） | それぞれの検査 |
| 3.2 | 不正な値で終わる | `exit: () => {}` | (a)(e)(f) |
| 3.2 | 固定の文を出す | `err: () => {}` | (b) |
| 3.2 | 値を出さない | `err` に値 | (c) "not to contain 'zzz-provider-marker'" |
| 3.2 | 二重起動を空振りにしない | 同じ worktree で 2 つ目の `next dev` | 二重起動の検査が名前を出して失敗 |
| 3.2 | 30 秒以内 | 35 秒待つ | (e) |
| 3.2 | 要求を受けない | `register` の 5 秒後に検査 | (f) だけ "{\"200\":22}, 23 attempts" |
| 3.2 | Node.js のときだけ | `=== "edge"` | (a)(b)(e)(f) |
| 3.2 | E2E が既定で起動する | 既定の `select` が常に投げる | `mise run e2e` "Process from config.webServer was not able to start" |
| 3.2 | `NEXT_RUNTIME` だけ | deferred to 5.2 | 5.2 の M6 で赤 |
| 3.2（補助） | 孫まで止める、探り役 | リーダーだけにシグナル、成功を `>= 600`、間隔 2 秒 | "the grandchild must be gone after stop"、探り役の検査 |
| 3.2（波 4 の ship） | 探り役が先に動いている | 探り役が 3 秒遅れて始まる、`probing` の行を最初の試行の前に書く | (f) "statuses {\"200\":5}, 11 attempts"、"no probing line while the first attempt is open"（初回は生き残り。下の (1)） |
| 4.1 | 本文は 1 文 | 渡す前に変数に入れる | 本文の検査 |
| 4.1 | `ollama.ts` を読まない | `createOllamaModel` を import | import の検査 |
| 4.1 | Ollama の定義は 1 か所 | ルートに Ollama のポートか `createOpenAICompatible(` | 唯一の定義の走査 |
| 4.1 | 環境を読まない | `process.env` を引数に | 7.3 の検査 |
| 4.1（足した変異） | strict | `chatRequestSchema` から strict を外す | 63/63 緑（生き残り。下の (2)）。構造の検査も外すと "expected 200 to be 400" |
| 4.2 | 行の順 | 順を入れ替える | "the standard output lines, in order: …" |
| 4.2 | 失敗を `err` に | `err` を呼ばない | 対応の検査 |
| 4.2 | 設定エラーだけ `null` | すべてのエラーを `null` | 投げ直しの検査 |
| 4.2 | 404 の案内 | pull の行を外す | 404 の行 |
| 4.2 | クラウドに Ollama の案内を出さない | クラウドに Ollama の案内 | クラウドの行 |
| 4.2 | キーの変数の名前 | `OPENAI_API_KEY` に固定 | 401/403 の行 |
| 4.2 | 値を出さない | `JSON.stringify(selected)` を足す | 漏れの検査（初回は表の行だけで赤。下の (1)） |
| 4.2（足した変異） | 3 件、すべて赤 | `instanceof` の代わりに名前、403 に案内なし、`provider:` を外す | それぞれの検査。`MODEL_ALLOWLIST.ollama[0]` の固定は生き残り（下の (2)） |
| 4.3 | 2 つのタスクに `--env-file-if-exists` | `hello`・`extract` から外す | task のコマンドの検査 |
| 4.3 | `chooseModel` から得る | どちらかで `createOllamaModel()`、`chooseModel` を呼び出しの後に | import と順の検査 |
| 4.3 | 案内は `connectionHelp` | 固定の Ollama の案内に戻す | 案内の検査 |
| 4.3 | 不正な値で終了コード 1 | `exitCode` を付けない、`err: () => {}` | 子プロセスの検査 |
| 4.3 | 値を出さない | `model.ts` のメッセージに値（一時） | 漏れの検査 |
| 4.3 | `null` でモデルを呼ばない | `null` でも呼ぶ | 子プロセスの検査 |
| 4.3 | 5 秒以内 | 6 秒待つ | 時間の検査だけ |
| 4.3 | 段 2〜5 の形を受けない（4.1 から移した） | `stage2to5` の分岐を戻す | 2 つの新しい対照 |
| 4.4 | 7 つの `_Prove:_` | 案内を捨てる、空のとき何も出さない、`createOllamaModel` を import、`createOllamaModel()` でエージェント、固定の Ollama の選択を `connectionHelp` に、`null` でもエージェントを作る、終了コードなし、task の `--env-file-if-exists` なし | すべて赤（例: "the stop reason, then the lines of connectionHelp: expected [ 'Stopped: error', …(1) ] to deeply equal [ 'Stopped: error', …(2) ]"） |
| 4.4（レビュー） | 検査がブロックに結び付く | Codex の 2 つの変異（`null` の分岐、`connectionHelp` の位置） | 括弧の対応で締めたあと赤（初回は生き残り。下の (1)） |
| 5.1 | 5 つの名前を空の文字列 | `GOOGLE_GENERATIVE_AI_API_KEY` の行を外す | "expected [ 'GOOGLE_GENERATIVE_AI_API_KEY' ] to deeply equal []" |
| 5.1 | テレメトリを止めたまま | `NEXT_TELEMETRY_DISABLED` を外す | テレメトリの検査 |
| 5.1 | 学習者の悪い値でも既定で起動 | deferred to 8.3 | 8.3 の `_Prove:_` で確かめる（下の「タスクをまたぐ主張」） |
| 5.2 | `.env.example` の 5 つの名前 | M1 `OLLAMA_BASE_URL=` を戻す、M2 `AI_PROVIDER=ollama`、M3 パスを外す | (7) "names: … OLLAMA_BASE_URL …"、"AI_PROVIDER: has a value"、"AI_MODEL: the description must point to …" |
| 5.2 | 入口は `model.ts` から得る | M4 `scripts/hello.ts` に `createOllamaModel();`、M5 ルートが `@/lib/ai/ollama` を import、M5b `extract-task.ts` が `ollama.ts` を import | 走査 D が 61 行目、"ollamaLoads: [\"@/lib/ai/ollama\"]" |
| 5.2 | `instrumentation.ts` は `NEXT_RUNTIME` だけ（from 2.3, from 3.2） | M6 `instrumentation.ts` に `process.env.AI_PROVIDER` | 走査 A・B と `instrumentation.ts` の対照 |
| 5.2 | 走査 D は引数つきの呼び出しも数える | M7 引数なしの呼び出しだけ | fixture の検査と `model.ts` の対照 |
| 5.2（レビュー） | 既定の書き方、名前だけの行 | M8〜M11（名前だけの `AI_PROVIDER`、"Empty means ollama" なし、"chosen provider" なし、"Empty means the default" なし） | それぞれの問題の行（初回は生き残り。下の (1)） |
| 6 | 4 節の順 | 動かす / 改造する を入れ替える | "sections are out of order: expected [ +0, 2, 1, 3 ] to deeply equal [ +0, 1, 2, 3 ]" |
| 6 | 合格条件のテストのパスが実在 | `model-startup.test.ts` を `.tx` に | "names tests/ paths that do not exist: expected [ 'tests/unit/model-startup.test.tx' ] to deeply equal []" |
| 6 | モデル ID を書かない | 本文に `MODEL_ALLOWLIST.google` の値を 1 つ | `check:model-ids` "docs/stages/6-provider-abstraction.md:159:8: … (allowlist)" |
| 6（足した変異） | 改造する の記述が正しい | `model.ts` の `AI_MODEL` の allowlist の検査の前に `false &&` | `model.test.ts` 8 件 |
| 7.1 | `README.md` にモデル ID を書かない | `MODEL_ALLOWLIST.openai` の値を 1 つ足す | `check:model-ids` "README.md:131:14: … (allowlist)" |
| 7.1 | `AGENTS.md` にモデル ID を書かない | none（`check:model-ids` は `AGENTS.md` を読まない） | 7 つの値の `grep -nF -f` で 0 件、対照つき |
| 7.2 | 2 つの steering にモデル ID を書かない | none（`check:model-ids` は `.sdd/` を読まない） | 7 つの値の `grep -F` で 0 件、対照の `model-allowlist.ts` で 7 件 |
| 6、7.1、7.2 | 散文が実物と一致 | none（散文） | 波 7 の ship のレビュー（`.sdd/reviews/006-provider-abstraction-ship-wave7-codex.md`）で 4 MEDIUM・3 LOW を直し、修正のレビューは APPROVE |
| 8.1 | 手動の確認 | none | R-1 |

#### タスクをまたぐ主張

| 主張 | 先のタスク | 確かめたタスク | 結果 |
|------|------------|----------------|------|
| `instrumentation.ts` は `NEXT_RUNTIME` だけを読む | 2.3（deferred to 5.2）、3.2（deferred to 5.2） | 5.2 の M6 | 赤（走査 A・B と `instrumentation.ts` の対照） |
| 段 2〜5 の `hello` の形を受けない（`stage2to5` の分岐を外す） | 4.1（波 3 の ship のユーザーの判断で 4.3 に移した） | 4.3 | 赤（分岐を戻すと 2 つの新しい対照が赤） |
| 学習者の悪い値でも E2E の Web サーバーが既定で起動する | 5.1（deferred to 8.3） | 8.3 の `_Prove:_`（`(from 5.1)`） | 赤（2026-12-05、8.3。`webServer.env` を `NEXT_TELEMETRY_DISABLED` だけにすると、`AI_PROVIDER=bogus` で `mise run e2e` が "Process from config.webServer was not able to start" で終了コード 1。R-4 (b)） |

#### 生き残った変異の分類

- **(1) テストで閉じた: 16 件**
  - 2.1: `model.ts` の `createOllamaModel()`（引数なし）。Codex の LOW。`vi.mock(..., { spy: true })` の検査で赤
  - 2.3: パーサーを常に `ts`、`.tsx` を `.ts`、fixture も走査、並べ替えを外す（4 件）。検査を締めて赤
  - 2.3（波 3 の ship）: `vi.mock("@ai-sdk/openai")` と `vi.doMock("@ai-sdk/google", …)` が数えられない（2 件）。ユーザーの判断で plan の
    「走査の規則」を直し、2 つの対照を足して赤
  - 4.2: `JSON.stringify(selected)` は、表の行（列挙できるプロパティにキーが無い。plan Data Model）でだけ赤だった。キーを列挙できる
    プロパティに持つ選択で、漏れの検査そのものを赤にした
  - 3.2（波 4 の ship）: 探り役が 3 秒遅れて始まる（Codex の MEDIUM）、`probing` の行を最初の試行の前に書く（修正のレビューの MEDIUM）
    （2 件）。912b7a4・d8c20f3 で赤
  - 4.4: Codex の 2 つの変異（`null` の分岐、`connectionHelp` の位置）（2 件）。括弧の対応で赤
  - 5.2: M8〜M11（4 件）。Codex の LOW 2 つ。それぞれの問題の行で赤
- **(2) 等価・二重の防御: 3 件**
  - 2.1: `ollama.ts` が引数を無視する（いつも `OLLAMA_MODEL_ID`）。等価。ADR-6「`createOllamaModel(modelId: AllowedModelId<"ollama"> =
    OLLAMA_MODEL_ID)`。`model.ts` は検証した ID を渡す」。`AllowedModelId<"ollama">` は Ollama の allowlist の値の型で、いまの allowlist は
    Ollama の ID を 1 つだけ持つので、引数はいつも `OLLAMA_MODEL_ID` に等しい。ADR-6 の Consequences「allowlist に 2 件目が足されても
    `AI_MODEL` が効く」のとおり、2 件目を足すときはこの変異が観測できるようになるので、そのとき検査を足す
  - 4.2: `connectionHelp` の pull の行の ID を `MODEL_ALLOWLIST.ollama[0]` に固定する。等価。spec 2.2「`AI_MODEL` が空でなく、選んだ
    プロバイダの allowlist のどれとも完全に一致しない場合、THEN THE モデル選択関数 SHALL … 設定エラーを投げる」により、選ばれた
    Ollama の ID は allowlist の値で、いまの allowlist では 1 つだけ。2.1 の変異と同じく、Ollama の ID が 2 つ以上になると観測できる
  - 4.1: `chatRequestSchema` から strict を外す。二重の防御。段 3 の plan「Interfaces / Contracts」の判定の表の段階 2〜4「キーが `id`・
    `messages`・`trigger`・`messageId` だけか」… 「`unknown-key`」が、段階 5 のスキーマより先に未知のキーを拒否する。段 3 の
    research.md P2b・P2c が同じ変異を「strict は二重の防御であり、単独では観測できない」と記録し、P2d（構造の検査も外す）は
    "expected 200 to be 400" で赤。4.1 でも、構造の検査を外す M3b と、両方を外す M3c は赤
- **(3) ユーザーに上げる: 0 件**

RED の時点で空虚だった検査（変異の生き残りではない）: 2.2 の (a)（変異 M1 で赤）、3.1 の漏れの検査（呼び出し回数の前提を足した）、
3.2 の (c)（(b) が同じ出力を見る）、4.3 の 5 秒の検査（6 秒の変異で赤）、5.2 の走査 D と入口の検査（M4〜M7 で赤）。

変異ではない follow-up で、開いたまま残るもの（波 4 の ship）: `hello` の子プロセスのテストにネットワークの遮断が無い（LOW）、孫プロセスの
片付けが「確かめてから止める」の順（LOW）。どちらも主張の非空虚には関わらない。

## R-4 最終の確認（タスク 8.3、2026-12-05）

- 環境: HEAD `ba2f800`（`ba2f800b4c17b3111371551ac9c0aaf7476ed891`）、macOS 27.2.1。`mise run` のタスクが使う Node は v26.13.1（`mise run runtime` の `node -v`。`mise.toml` の
  `node = "26.13.1"`）。遮断のプローブ（`node -e`）だけは mise の外のシェルの `node`（v26.14.0）で走らせた。`.env.local` は無い。
  スクリプト（`run.sh`）とログはスクラッチに置き、コミットしない。手順は
  [offline-verify-with-sandbox-exec](../../.sdd/patterns/offline-verify-with-sandbox-exec.md) のとおり。
- すべての実行から、API キーに見える名前の変数（`_API_KEY`・`API_KEY`・`_TOKEN`・`_SECRET` で終わるもの）と 5 つの変数の名前を
  `env -u` で外した（合わせて 7 個。名前も値も表示していない）。

### (a) オフラインで同じ合否と件数（7.9）

- 遮断の確認（先に行う）: `fetch('https://1.1.1.1')` は、サンドボックスの外では `ONLINE 200`、`sandbox-exec -f deny-net.sb` の中では
  `BLOCKED EPERM`。プロファイルは `(allow default)`、`(deny network-outbound)`、`localhost:*` と Unix ソケットだけを許可。
- 2 つの実行（コマンドはどちらも `mise run verify`）:

  | 実行 | 終了コード | 時間 | `check:model-ids` | `check:secrets` | Vitest | `@smoke` |
  |------|-----------|------|-------------------|-----------------|--------|----------|
  | 接続した状態（`env -u … mise run verify`） | 0 | 26 秒 | 93 files、0 findings | 234 commits scanned、no leaks found | 35 files、1416 passed | 2 passed |
  | 外向きを拒否（`sandbox-exec -f deny-net.sb env -u … mise run verify`） | 0 | 24 秒 | 93 files、0 findings | 234 commits scanned、no leaks found | 35 files、1416 passed | 2 passed |

- 合否も件数も同じ。限界は pattern のとおり（止めるのはプロセスが開く外向きの接続で、DNS は `mDNSResponder` 経由で引ける）。

### (b) 学習者の不正な値とキーがあっても同じ合否（6.1、6.2）

- コマンド: `env -u … AI_PROVIDER=bogus AI_MODEL=bogus OPENAI_API_KEY=changeme ANTHROPIC_API_KEY=changeme
  GOOGLE_GENERATIVE_AI_API_KEY=changeme mise run verify`（サンドボックスの外。学習者のシェルに近い形）。
- 結果: 終了コード 0、25 秒。`check:model-ids` 93 files・0 findings、`check:secrets` 234 commits・no leaks found、Vitest 35 files・
  1416 passed、`@smoke` 2 passed。(a) と同じ合否と件数。
- `_Prove:_`（from 5.1）: `playwright.config.ts` の `webServer.env` を一時的に `{ NEXT_TELEMETRY_DISABLED: "1" }` だけにして、同じ値で
  `mise run e2e` を走らせた。`verify` 全体ではなく `e2e` だけにしたのは、`repo-policy.test.ts`（5.1 の検査）が `test` の段で先に赤に
  なり、`e2e` まで届かないため。結果は終了コード 1。出力は `[WebServer] Invalid model settings (the values you set are not shown):`、
  `[WebServer] - AI_PROVIDER: must be one of openai, anthropic, google, ollama`、`Error: Process from config.webServer was not able to
  start. Exit code: 1`。学習者の値が E2E の Web サーバーに届けば起動時の検査で止まり、5 つの空の文字列がそれを防いでいることが分かる。
  ファイルはバックアップから戻し、`git status --short` が空であることを確かめた。

### (c) モデル ID と秘密情報の検査（9.3、5.7）

- (b) と同じ値をシェルに置いたまま、単独で走らせた。`mise run check:model-ids` は終了コード 0、`scanned 93 files, 0 findings`。
  `mise run check:secrets`（`gitleaks git --redact --ignore-gitleaks-allow --verbose --log-opts=HEAD`）は終了コード 0、
  `234 commits scanned`、`no leaks found`。234 は gitleaks の数え方で、マージを除いた数（`git rev-list --count --no-merges HEAD` →
  234、`git rev-list --count HEAD` → 304。I-9 と同じ数え方）。`changeme` を書いたテストと `.env.example` を含む履歴で、検出は 0 件。

### (d) NFR の時間

- コマンド: `env -u … pnpm exec vitest run --reporter=json --outputFile=timing.json`。終了コード 0、19 秒、1416 件すべて合格。
  時間は `testResults[].assertionResults[].duration` から取った。
- 7.6（`model-startup.test.ts` の `an invalid AI_PROVIDER ends next dev before it takes a request`）: テスト 1 件の全体で 3098.9 ms。
  探り役の起動を待つ時間を含むので、`next dev` の起動から終了までの時間はこれより短い。タスク 3.2 の報告は起動から終了まで
  658〜743 ms。どちらも NFR の 30 秒より十分に短い。
- 7.7（`model-choice.test.ts` の `scripts/hello.ts with an invalid AI_PROVIDER, run as a child process`）: `ends within 5 seconds (NFR)` が
  340.1 ms。同じ `describe` の 4 件は 340.1〜591.2 ms（最も遅いのは `.env.local` を先に読む task のコマンドで起こす 1 件）。タスク 4.3 の
  報告は 0.15〜0.20 秒。NFR の 5 秒より十分に短い。
- モックだけの `describe`（`{ timeout: 1000 }`）の最も遅い 1 件: 42.7 ms。`model-choice.test.ts` の `connectionHelp (4.6, 4.7)` の
  `gives the lines for anthropic with status 500`。段 6 の 4 ファイルで `{ timeout: 1000 }` の `describe` の最大値は、`model.test.ts`
  27.3 ms、`model-choice.test.ts` 42.7 ms、`model-startup.test.ts` 3.3 ms、`model-contract.test.ts` 4.9 ms。どれも 1 秒より短い。
- 子プロセスやソースの走査を含む `describe` は、別の `timeout`（5000〜120_000）を持つので分けて数えた。最も遅いのは
  `model-startup.test.ts` の 7.6 の 3098.9 ms と、`loopback-probe.mjs` の 2911.9 ms（最初の試行を 1.5 秒止めるサーバーを含む）。

### 結論

(a)〜(d) はすべて合格。8.3 の Done when（ネットワークの有無で同じ合否と件数、学習者の値とキーがあっても同じ合否、モデル ID と秘密情報の
検査が緑、時間が NFR の範囲）を満たす。R-3 の「タスクをまたぐ主張」の 5.1 → 8.3 の行は、(b) の `_Prove:_` で赤になった。
