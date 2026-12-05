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
  Ollama が `llama3.2:3b` を持つこと、ポート 3000 が空いていること。最初の実行（2026-12-05 19:25）は手順の確認のためステップ 1 で
  `ABORT` し、2 回目（19:42）を記録とする。
- **結果**: (a)〜(d) は合格、(e) は「キーなし」。最後に `.env.local` を消した（ステップ 9）。Risks の未確認の 1 点（`.env.local` の値が
  `register` に届くこと）は、ステップ 4 で閉じた。
- **結果のブロック**（`manual-check.sh` の出力をそのまま写す）:

### [2026-12-05 19:42] Manual check: Stage 6 provider abstraction in the learner's environment (task 8.1, R-1)

- Check file: `/private/tmp/claude-501/s/560955817063/scratchpad/stage6-r1.check`
- Prerequisites: 4/4 ok
- Step 1: **PASS**: (a-1) With no .env.local, run: mise run hello; echo "exit=$?"
  - Expected: One line '.env.local not found. Continuing without it.', then 'provider: ollama' and 'model: llama3.2:3b', a reply and usage, and exit=0 (same as stage 2).
- Step 2: **PASS**: (a-2) Run: mise run extract; echo "exit=$?"
  - Expected: The same not-found line, 'provider: ollama' and 'model: llama3.2:3b', then one task (title, priority, due date) and usage, and exit=0 (same as stage 4).
- Step 3: **PASS**: (a-3) Run in this terminal: mise run agent ; answer y or n to each question; then: echo "exit=$?"
  - Expected: The same not-found line, 'provider: ollama' and 'model: llama3.2:3b', a y/n question before each write, and a stop reason at the end, as in stage 5 (exit=0 when the run completed).
- Step 4: **PASS**: (b) Run: printf 'AI_PROVIDER=bogus\n' > .env.local ; then: mise run dev; echo "exit=$?"
  - Expected: Without any request or Ctrl-C, the server prints 'Invalid model settings (the values you set are not shown):', a line naming AI_PROVIDER with the accepted values, and 'See .env.example and docs/stages/6-provider-abstraction.md.', then ends with a non-zero exit. The word 'bogus' appears nowhere in the output.
- Step 5: **PASS**: (c-1) Keep the same .env.local and run: mise run hello; echo "exit=$?"
  - Expected: The same fixed sentence (no 'bogus', no provider/model lines, no model call) and exit=1.
- Step 6: **PASS**: (c-2) Keep the same .env.local and run: AI_PROVIDER=ollama mise run hello; echo "exit=$?"
  - Expected: No not-found line, 'provider: ollama' and 'model: llama3.2:3b', a reply and usage, and exit=0 (the shell value wins over .env.local).
- Step 7: **PASS**: (d) Keep the same .env.local (AI_PROVIDER=bogus) and run: mise run verify; echo "exit=$?"
  - Expected: Every step of verify passes (check, typecheck, check:model-ids, check:secrets, test, e2e) and exit=0.
- Step 8: **PASS**: (e) Optional, only if you have a cloud API key: write AI_PROVIDER=<provider> and its key variable into .env.local with an editor, run: mise run hello; echo "exit=$?" . Without a key, type PASS and the note 'no key'.
  - Expected: With a key: 'provider: <provider>', 'model: <first allowlisted id>', a reply and usage, exit=0, and the key value appears nowhere in the output. Without a key: note 'no key'. Do not write the key in the notes.
  - Observed:
    > no key
- Step 9: **PASS**: Clean up: rm .env.local ; then: ls -a | grep -c '^\.env\.local$'
  - Expected: The count is 0 (.env.local is gone).
- **Result: PASS**
