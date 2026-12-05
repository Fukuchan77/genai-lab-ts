# 006-provider-abstraction — Technical Plan

## Summary

要件（WHAT）を設計（HOW）に移す。実装のコードは含まない。根拠と実験の記録は [research.md](research.md)、既存コードとの差分の
分析は [gap-analysis.md](gap-analysis.md)。

新しい `src/lib/ai/model.ts` が、プロバイダとモデルの選択の唯一の置き場になる。値を読む関数を引数で受け取る `selectModel(read)` が、
Zod のスキーマ 1 つで `AI_PROVIDER`・`AI_MODEL`・選んだプロバイダの API キーを検証し、allowlist の値だけを使ってモデルオブジェクトを
作る。`process.env` を読むのは薄い入口 `selectModelFromEnv()` だけで、チャットのルートと手動スクリプト 3 本はこれだけを呼ぶ。
不正な値は `ModelConfigError`（変数の名前と受け付ける値だけを持つ）になり、Web サーバーは `src/instrumentation.ts` の `register`
から起動時に一度検証して固定の文を出して終わり、スクリプトはモデルを呼ぶ前に終了コード 1 で終わる（research.md ADR-4）。
クラウドのプロバイダは公式パッケージ 3 つ（`@ai-sdk/openai`・`@ai-sdk/anthropic`・`@ai-sdk/google`）を足し、キーを
`create*({ apiKey, baseURL })` で渡す（`baseURL` は公式の URL を明示し、環境の `*_BASE_URL` を読ませない）。Ollama は段 3 の `ollama.ts` を内側に残し、`model.ts` から検証済みの ID を渡して呼ぶ（ADR-1、ADR-6）。

## Architecture Overview

```mermaid
flowchart TD
  subgraph env["環境（サーバー側だけ）"]
    SH["シェルの環境変数"]
    EL[".env.local（あれば。シェルの値が優先）"]
  end
  subgraph web["Web サーバー（next dev / next start）"]
    I["src/instrumentation.ts<br/>register（NEXT_RUNTIME が nodejs のときだけ）"]
    ST["src/lib/ai/model-startup.ts<br/>checkModelEnvAtStartup()"]
    R["src/app/api/chat/route.ts<br/>POST"]
  end
  subgraph manual["手動（verify・フック・CI の外）"]
    S["scripts/hello.ts / extract-task.ts / task-agent.ts<br/>(mise run hello / extract / agent)<br/>node --env-file-if-exists=.env.local"]
  end
  subgraph lib["src/lib/ai/（server-only）"]
    M["model.ts<br/>selectModel(read) / selectModelFromEnv()<br/>ModelConfigError"]
    A["model-allowlist.ts<br/>PROVIDERS / MODEL_ALLOWLIST"]
    O["ollama.ts<br/>createOllamaModel(modelId)"]
    F["既存: callModel / streamChat / extractTask / createGuardedAgent<br/>（モデルを引数で受け取る。変えない）"]
  end
  P["@ai-sdk/openai・anthropic・google<br/>create*({ apiKey, baseURL })"]

  SH --> I
  EL --> I
  I --> ST --> M
  R --> M
  S --> M
  M --> A
  M --> O
  M --> P
  R --> F
  S --> F
```

起動から 1 回の呼び出しまで（Web サーバー）:

```mermaid
sequenceDiagram
  participant N as Next.js
  participant I as register
  participant ST as checkModelEnvAtStartup
  participant M as model.ts
  participant R as POST /api/chat
  N->>N: loadEnvConfig（.env.local。シェルの値が優先）
  N->>I: register()（要求を受け付ける前に一度）
  I->>ST: NEXT_RUNTIME が nodejs のときだけ動的 import
  ST->>M: selectModelFromEnv()
  alt ModelConfigError
    ST-->>N: 標準エラーに固定の文、process.exit(1)
  else 通った
    ST-->>N: 何も出さない（サーバーは要求を受け付ける）
    R->>M: 要求ごとに selectModelFromEnv().model
    R->>R: handleChatRequest(request, model)（段 3 のまま）
  end
```

手動スクリプトは、最初に `selectModelFromEnv()` を呼び、`ModelConfigError` なら同じ固定の文を出して終了コード 1 で終わる。通ったら
プロバイダとモデル ID を表示してから、段 2・4・5 の関数にモデルを渡す。

## Components

### C1 ModelSelection（`src/lib/ai/model.ts`）

- **Responsibility**: 環境変数の値を Zod のスキーマ 1 つで検証し、選んだプロバイダとモデル ID のモデルオブジェクトを作る、プロバイダ
  選択の唯一の置き場。
- **Public interface**: `selectModel(read)`、`selectModelFromEnv()`、`ModelConfigError`、`MODEL_ENV_NAMES`、`API_KEY_VARIABLES`、
  `PROVIDER_BASE_URLS`、型 `EnvReader`・`ModelEnvName`・`SelectedModel`・`CloudProvider`（Interfaces 節）。
- **Owns**: スキーマ（空の文字列を未設定とみなす前処理、`z.enum(PROVIDERS)` と既定の `ollama`、`superRefine` でのモデルとキーの
  検査）、既定のモデル（各プロバイダの allowlist の最初の要素）、issue の `path[0]` から変数の名前への写し、エラーの固定の文、
  クラウドの 3 つの分岐（`createOpenAI`・`createAnthropic`・`createGoogleGenerativeAI` に `{ apiKey, baseURL: PROVIDER_BASE_URLS[provider] }` だけを渡す）、Ollama の分岐
  （`createOllamaModel(modelId)` を呼ぶ）。**読む変数を必要なものに限ること**: `selectModel` は `read` で `AI_PROVIDER` と
  `AI_MODEL` を読み、`AI_PROVIDER` の生の値が `API_KEY_VARIABLES` の自身のキー（`openai`・`anthropic`・`google` と完全に一致）の
  ときだけ、そのプロバイダのキーの変数を 1 つ読む。未設定・`ollama`・不正な値ではキーの変数を 1 つも読まない（1.6、spec の前提）。
  この探索は読む変数を選ぶだけで、受け付けるかどうかはスキーマが決める。`selectModelFromEnv` は `(name) => process.env[name]` を
  渡すだけ。
- **Does NOT own**: Ollama の接続先と `createOpenAICompatible` の設定（C2）、モデル ID の定義（`model-allowlist.ts`）、起動時の終了
  （C3）、表示と終了コード（C3・C5）、モデルの呼び出し（段 2〜5 の関数）。キーの値をエラー・戻り値・ログに入れない。
  クラウドの分岐は `baseURL` に公式の URL（`PROVIDER_BASE_URLS`。パッケージの既定と同じ値）を明示して渡し、パッケージが
  `OPENAI_BASE_URL`・`ANTHROPIC_BASE_URL` を読まないようにする（research.md ADR-1、I-3）。
- **Requirements**: 1.1〜1.8、2.1〜2.8、3.5（文の中身）、5.1、5.5

### C2 OllamaFactory（`src/lib/ai/ollama.ts`、変更）

- **Responsibility**: Ollama の接続先と、allowlist の ID からの Ollama のモデルオブジェクトの生成（段 3 の唯一の定義のまま）。
- **Public interface**: `createOllamaModel(modelId: AllowedModelId<"ollama"> = OLLAMA_MODEL_ID): ModelObject`、`OLLAMA_BASE_URL`、
  `OLLAMA_MODEL_ID`（ollama の既定のモデル）。
- **Owns**: `createOpenAICompatible` の呼び出しと `supportsStructuredOutputs: true`、`11434`。
- **Does NOT own**: 環境変数（読まない。段 3 の 7.3 の検査を保つ）、プロバイダの選択（C1）。入口から直接呼ばれない（4.3）。
- **Requirements**: 1.6、4.3、5.4

### C3 StartupCheck（`src/instrumentation.ts`、`src/lib/ai/model-startup.ts`）

- **Responsibility**: Web サーバーが要求を受け付ける前に C1 と同じ検証を一度だけ行い、不正なら固定の文を出してプロセスを終える。
- **Public interface**: `register(): Promise<void>`（Next.js の規約。`process.env.NEXT_RUNTIME === "nodejs"` のときだけ
  `./lib/ai/model-startup` を動的に import する）、`checkModelEnvAtStartup(deps?: StartupDeps): void`。
- **Owns**: `ModelConfigError` を標準エラーの固定の文と `exit(1)` に変えること。`StartupDeps`（`select`・`err`・`exit`）の既定値
  （`selectModelFromEnv`・`console.error`・`process.exit`）。
- **Does NOT own**: 検証の中身（C1）。`ModelConfigError` 以外の例外（そのまま投げる）。`instrumentation.ts` が読む環境変数は
  `NEXT_RUNTIME` だけで、5 つの名前を読まない。`process.exit` は `instrumentation.ts` に書かない（Edge の警告、research.md I-5）。
- **Requirements**: 3.1、3.2、3.5、3.6

### C4 ChatRoute（`src/app/api/chat/route.ts`、変更）

- **Responsibility**: `POST /api/chat` で、C1 が返すモデルを段 3 の `handleChatRequest` に渡すだけ。
- **Public interface**: `export async function POST(request: Request): Promise<Response>`。本体は
  `return handleChatRequest(request, selectModelFromEnv().model);` の 1 文。
- **Owns**: なし（受け渡しだけ）。
- **Does NOT own**: 本文の検証（段 3 の `parseChatRequest`。本文からプロバイダやモデルを受け取らない 4.8）、環境変数の読み取り
  （C1）、起動時の検証（C3）。要求ごとに `selectModelFromEnv()` を呼び、記憶しない（research.md ADR-5）。
- **Requirements**: 4.1、4.8

### C5 ManualScripts（`scripts/hello.ts`・`extract-task.ts`・`task-agent.ts`・`agent-session.ts`・新しい `model-choice.ts`、`mise.toml`）

- **Responsibility**: 3 本のスクリプトが、モデルを呼ぶ前に C1 からモデルを得て、使うプロバイダとモデル ID を表示し、失敗の案内を
  プロバイダに合わせて出すこと。
- **Public interface**: `scripts/model-choice.ts` の `chooseModel(deps: ChooseModelDeps): SelectedModel | null` と
  `connectionHelp(selected: SelectedModel, statusCode: number | undefined): readonly string[]`。`runAgentSession` の依存
  `pullCommand: string` を `connectionHelp: (statusCode: number | undefined) => readonly string[]` に置き換える。mise の
  `hello`・`extract`・`agent` は `node --env-file-if-exists=.env.local --conditions=react-server scripts/<name>.ts`。
- **Owns**: `chooseModel`: `select()` を呼び、`ModelConfigError` なら `err(error.message)` して `null`、通ったら
  `out("provider: <p>")` と `out("model: <id>")` を出して返す（4.5）。ほかの例外は投げる。`connectionHelp`: Ollama なら段 2〜5 と
  同じ案内（接続できない → 起動と `ollama pull <id>`、404 → `ollama pull <id>`）、クラウドなら接続できない → 「Could not connect to
  <provider>.」、401・403 → 「<provider> refused the API key. Check <キーの変数の名前> in .env.local.」、それ以外は空（4.6、4.7）。
  `null` のとき各スクリプトは `process.exitCode = 1` にしてモデルを呼ばずに終わる（3.3、3.4）。
- **Does NOT own**: 検証（C1）、環境変数の読み取り（スクリプトは `process.env` を読まない。`.env.local` は Node のフラグが読む、
  research.md ADR-7）、段 2・4・5 の関数の中身。キーの値と渡された値を表示しない（5.5）。
- **Requirements**: 3.3、3.4、3.5、4.2、4.4〜4.7、5.5

### C6 EnvIsolation（`playwright.config.ts`、`.env.example`）

- **Responsibility**: 学習者の環境変数と `.env.local` を E2E の Web サーバーに届かせないことと、`.env.example` を実物に合わせること。
- **Public interface**: `webServer.env` に `AI_PROVIDER`・`AI_MODEL`・`OPENAI_API_KEY`・`ANTHROPIC_API_KEY`・
  `GOOGLE_GENERATIVE_AI_API_KEY` を `""` で置く（research.md ADR-8）。`.env.example` は 5 つの名前と説明だけを持ち、`OLLAMA_BASE_URL`
  の行を持たない。`AI_MODEL` の説明は「選んだプロバイダの allowlist（`src/lib/ai/model-allowlist.ts`）の値。空なら既定」、
  `AI_PROVIDER` の説明は「空なら `ollama`」。
- **Does NOT own**: E2E のモック（段 3 のまま）。
- **Requirements**: 5.6、6.1、6.2

### C7 AcceptanceTests（`tests/unit/`、`tests/fixtures/model-scans/`）

- **Responsibility**: 段 6 の合格判定と、段 3〜5 のテストの形を段 6 の入口に合わせること。
- **Public interface**: 新しいテスト 4 ファイルと fixture 1 つ、既存のテスト 7 ファイルの更新（File Structure Plan）。
  - `model.test.ts`: `selectModel` に値を引数で渡す（1.1〜1.8、2.1〜2.7、7.2〜7.5）。プロバイダは `provider` の最初の `.` の前、
    モデルは `modelId` で確かめる（research.md I-2）。キーの使用（1.5）は `vi.stubGlobal("fetch", ...)` で要求のヘッダーを捕まえる
    （I-3。偽の応答で終え、通信しない）。漏えいはエラー全体を調べる（7.5）。
  - `model-contract.test.ts`: `model.ts` の `server-only`（5.1。`model-startup.ts` の分は `model-startup.test.ts`）、環境の読み取りの走査（5.2）、プロバイダの生成の走査（5.3）、入口の import の形
    （4.1〜4.3）、`model.ts` にモデル ID の文字列が無いこと（1.8）、スキーマが 1 つであること（2.8）、`package.json` の 3 つの依存。
  - `model-startup.test.ts`: `checkModelEnvAtStartup` を偽の依存で（3.2 の分岐）、`next dev` を非同期の子プロセスで起動し、
    終わるまで loopback の `GET /` を 0.25 秒ごとに試して成功の応答が一度も無いことを確かめる（7.6、research.md ADR-9）。
    `GET /` は別の子プロセス（`tests/unit/helpers/loopback-probe.mjs`、`127.0.0.1` の指定のポートだけに接続し、結果を JSON で
    標準出力に出す）が行い、テストのプロセス自身は接続しない（ネットワークガードを外さない。宛先は loopback だけ）。
  - `model-choice.test.ts`: `chooseModel`・`connectionHelp` を偽の依存で（4.5〜4.7）、`hello.ts` を子プロセスで不正な値のまま
    起動する（7.7）。
- **Owns**: 偽のキーは `changeme`（5.7、research.md I-9）。子プロセスの環境は 5 つの名前をすべて明示する（`""` を含む）。
  1.6 と「選ばなかったキーは読まない」は、読んだ名前を記録する `read` の偽物で確かめる。`baseURL` の固定は、子プロセス
  （`tests/unit/helpers/base-url-probe.ts` を `node --conditions=react-server` で実行）の環境に `OPENAI_BASE_URL` と
  `ANTHROPIC_BASE_URL` を `http://127.0.0.1:9/hostile` に置き、子の中で `fetch` を偽物に替えて OpenAI と Anthropic のモデルを 1 回呼び、
  捕まえた URL が `PROVIDER_BASE_URLS` で始まることで確かめる（`baseURL` を渡さない実装では環境の URL になるので空振りしない。
  テストのプロセスは環境を読み書きしない、6.3）。
- **Does NOT own**: 実際のプロバイダへの呼び出し（範囲外）。プロセスの環境変数の読み書き（6.3。子プロセスへ渡すだけ）。
- **Requirements**: 5.2、5.3、5.4、5.7、6.3、7.1〜7.11

### C8 StageGuide（`docs/stages/6-provider-abstraction.md`、既存の解説の修正）

- **Responsibility**: 段 6 の解説を 4 節で書き、既存の解説の段 6 への言及を決定に合わせること。
- **Public interface**: 4 節（読む・動かす・改造する・テストで合格を確かめる）。「テストで合格を確かめる」は合格条件ごとにテストの
  パスを示す。段 2 の解説（`2-llm-call-basics.md`）のプロバイダの表を `create*({ apiKey, baseURL })` と段 6 への案内に、段 2・3 の
  「`OLLAMA_BASE_URL` を含む切り替えは段 6」を「接続先は固定のまま（段 3 の 7.3）」に直す。段 3〜5 の解説の「スクリプトは
  `createOllamaModel` を使う」を「`model.ts` からモデルを得る（段 6）」に直す。
- **Does NOT own**: モデル ID の文字列（書かない。8.6）、兄弟リポジトリの本文（リンクだけ。8.7）。
- **Requirements**: 8.1〜8.7

### C9 GovernanceSync（`package.json`、`pnpm-lock.yaml`、`AGENTS.md`、`README.md`、steering）

- **Responsibility**: 依存の追加と、文書を段 6 の完了後の状態に合わせること。
- **Public interface**: `@ai-sdk/openai` 4.0.128・`@ai-sdk/anthropic` 4.0.113・`@ai-sdk/google` 4.0.130 を exact で（版は採用時点の
  値。実装時に 24 時間ルールの下で入ることを確かめ直す）。`AGENTS.md` の Current state・Architecture・唯一の定義の表（プロバイダ
  選択の行を in place、検査を `model-contract.test.ts` と `model-startup.test.ts` に）・コマンド表、README のコマンド表、
  `tech.md`（状態注記、Stack の AI、Providers の書き方）、`structure.md`（状態注記、Directory Map、Single Points of Definition、
  Import / Dependency Rules）。
- **Does NOT own**: `ai` と `@ai-sdk/react` の版（変えない）。CI ジョブ（足さない）。
- **Requirements**: 9.1〜9.5

## Data Model

```mermaid
erDiagram
  MODEL_ENV ||--|| SELECTED_MODEL : "selectModel（通ったとき）"
  MODEL_ENV ||--|| MODEL_CONFIG_ERROR : "selectModel（不正なとき）"
  SELECTED_MODEL }o--|| MODEL_ALLOWLIST : "modelId は allowlist の値"
```

| Entity | Field | Type | Notes |
|--------|-------|------|-------|
| EnvReader | （関数） | `(name: ModelEnvName) => string \| undefined` | 返す空の文字列は未設定と同じ。`selectModel` は必要な名前だけを渡して呼ぶ |
| SelectedModel | `provider` | `Provider` | 判別子 |
| | `modelId` | `AllowedModelId<provider>` | allowlist の値だけ |
| | `model` | `ModelObject`（段 2） | キーは中に閉じ、列挙できるプロパティに現れない（research.md I-2） |
| ModelConfigError | `name` | `"ModelConfigError"` | `instanceof` で区別する（2.7） |
| | `variables` | `readonly ModelEnvName[]` | 不正だった変数の名前。順は `AI_PROVIDER` → `AI_MODEL` → キー。空にならない |
| | `accepted` | `{ AI_PROVIDER?: readonly Provider[]; AI_MODEL?: readonly string[] }` | 受け付ける値（`PROVIDERS`、選んだプロバイダの allowlist） |
| | `message` | `string` | `variables` と `accepted` だけから組む固定の文と、`.env.example` と解説の案内（3.5） |
| | `cause` | なし | Zod の issue も `ZodError` も持たない（2.6、research.md ADR-3） |

## Interfaces / Contracts

### `src/lib/ai/model.ts`

```ts
import "server-only";

export const MODEL_ENV_NAMES = [
  "AI_PROVIDER", "AI_MODEL", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY",
] as const;
export type ModelEnvName = (typeof MODEL_ENV_NAMES)[number];
export type EnvReader = (name: ModelEnvName) => string | undefined;

export type CloudProvider = Exclude<Provider, "ollama">;
export const API_KEY_VARIABLES: { readonly [P in CloudProvider]: ModelEnvName };
// openai → OPENAI_API_KEY, anthropic → ANTHROPIC_API_KEY, google → GOOGLE_GENERATIVE_AI_API_KEY

export const PROVIDER_BASE_URLS: { readonly [P in CloudProvider]: string };
// the packages' own defaults (research.md I-3), passed explicitly so that *_BASE_URL in the environment is never read

export type SelectedModel = {
  [P in Provider]: { readonly provider: P; readonly modelId: AllowedModelId<P>; readonly model: ModelObject };
}[Provider];

export class ModelConfigError extends Error {
  override readonly name: "ModelConfigError";
  readonly variables: readonly ModelEnvName[];
  readonly accepted: Readonly<{ AI_PROVIDER?: readonly Provider[]; AI_MODEL?: readonly string[] }>;
}

/**
 * Reads AI_PROVIDER and AI_MODEL through `read`, and the key variable of the chosen cloud provider only.
 * Validates with one Zod schema and builds the model object. Throws ModelConfigError. No network.
 */
export function selectModel(read: EnvReader): SelectedModel;

/** selectModel((name) => process.env[name]). The only place that reads these variables from the environment. */
export function selectModelFromEnv(): SelectedModel;
```

エラーの文（英語、D6。値は入らない）の形:

```text
Invalid model settings (the values you set are not shown):
- AI_PROVIDER: must be one of openai, anthropic, google, ollama
- AI_MODEL: must be one of <この provider の allowlist の値>
- ANTHROPIC_API_KEY: must not be empty
See .env.example and docs/stages/6-provider-abstraction.md.
```

`variables` にある行だけが出る。最初の行と最後の行は常に同じ。

### `src/lib/ai/model-startup.ts`

```ts
import "server-only";

export interface StartupDeps {
  readonly select: () => unknown;          // default: selectModelFromEnv
  readonly err: (text: string) => void;    // default: console.error
  readonly exit: (code: number) => void;   // default: process.exit
}

/** ModelConfigError → err(error.message), exit(1). Any other error is rethrown. Success prints nothing. */
export function checkModelEnvAtStartup(deps?: Partial<StartupDeps>): void;
```

### `src/instrumentation.ts`

```ts
export async function register(): Promise<void>;
// if process.env.NEXT_RUNTIME === "nodejs": (await import("./lib/ai/model-startup")).checkModelEnvAtStartup()
```

### `scripts/model-choice.ts`

```ts
export interface ChooseModelDeps {
  readonly select: () => SelectedModel;   // the scripts pass selectModelFromEnv
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}
/** Prints `provider: <p>` and `model: <id>`, or the ModelConfigError message; null on that error. */
export function chooseModel(deps: ChooseModelDeps): SelectedModel | null;

/** Lines that help after a failed call. Ollama: start / pull hints. Cloud: no Ollama hint; key variable name on 401/403. */
export function connectionHelp(selected: SelectedModel, statusCode: number | undefined): readonly string[];
```

`scripts/agent-session.ts` の `AgentSessionDeps` は `pullCommand: string` の代わりに
`connectionHelp: (statusCode: number | undefined) => readonly string[]` を持つ。`explainFailure` は返った行を出し、空なら既存の
「The model call failed: <reason> after <n> attempt(s).」を出す。

### mise タスク（`mise.toml`）

| Task | run |
|------|-----|
| `hello` | `node --env-file-if-exists=.env.local --conditions=react-server scripts/hello.ts` |
| `extract` | `node --env-file-if-exists=.env.local --conditions=react-server scripts/extract-task.ts` |
| `agent` | `node --env-file-if-exists=.env.local --conditions=react-server scripts/task-agent.ts` |

説明（`description`）は「the model chosen by AI_PROVIDER / AI_MODEL (Ollama by default)」の趣旨に変える。`dev` の `run` は変えない（Next.js が
`.env.local` を読む）。`dev` の説明は、チャットのルートが `AI_PROVIDER` / `AI_MODEL` の選んだモデルを呼ぶこと（既定はローカルの Ollama）と、設定が
不正なら起動時に止まることに合わせる（2026-12-05、ユーザーの判断。タスク 8.3 で反映）。

### 走査の規則（`tests/unit/model-contract.test.ts`）

- **環境の読み取り（5.2）**: 2 つの検査を組み合わせる。どちらも構文木で見て、コメントと文字列の中の語は数えない。
  - **(A) 環境のオブジェクトへの到達**: 名前が `env` のプロパティへのアクセス（`process.env`、`import.meta.env`、`Deno.env`、
    `Bun.env`、`globalThis.process.env`、`x["env"]`）と、分割代入で `env` を取り出すこと。`src/` と `scripts/` では
    `src/lib/ai/model.ts` と `src/instrumentation.ts` だけが持ってよく、`instrumentation.ts` の読み取りは `process.env.NEXT_RUNTIME`
    だけ。別名（`const e = process.env`）も `Object.entries(process.env)` も、出発点の `.env` でここに掛かる。`tests/` には当てない
    （`tests/unit/helpers/sandbox.ts` は子プロセスへ環境を丸ごと渡すために `process.env` を写す。これは読み取りではなく受け渡し）。
  - **(B) 5 つの名前の読み取り**: `src/`・`scripts/`・`tests/` の全ファイルで、5 つの名前を (a) プロパティアクセスの名前
    （`x.AI_PROVIDER`）、(b) 文字列リテラルの添字（`x["AI_MODEL"]`）、(c) 分割代入のパターンの名前（`const { OPENAI_API_KEY } = x`）
    として使うことを、`model.ts` のほかでは拒否する。オブジェクトリテラルのキー（`{ AI_PROVIDER: "x" }`、値を渡す形）と、ほかの
    位置の文字列リテラル（名前の一覧、期待する文）は許す。読む元が `process.env` でも、その別名でも、`Object.fromEntries(...)` の
    結果でも、名前で読めばここに掛かる。テストは `ModelConfigError` の `accepted` と `variables` をオブジェクト全体で検査し、
    `accepted.AI_PROVIDER` のようには読まない。
  - 届かない形: 変数に入れた名前での添字（`x[name]`）。脅威モデルは通常の実装の回帰で、意図的なすり抜けではない（spec の前提）。
  - fixture の対照: (A) と (B) で拒否する `process.env.AI_PROVIDER`、`const { AI_MODEL } = process.env`、
    `const e = process.env; void e.OPENAI_API_KEY`、`Object.fromEntries(Object.entries(process.env)).ANTHROPIC_API_KEY`、
    `import.meta.env.AI_PROVIDER` と、許す `spawn(cmd, { env: { ...Object.fromEntries(Object.entries(process.env)), AI_PROVIDER: "" } })`
    （(A) は `tests/` 相当の扱いで許し、(B) はキーなので許す）、`process.exit(1)`、`process.exitCode = 1`。
- **プロバイダの生成（5.3）**: `createOpenAI(`、`createAnthropic(`、`createGoogleGenerativeAI(` と、モジュール指定子
  `"@ai-sdk/openai"`・`"@ai-sdk/anthropic"`・`"@ai-sdk/google"`（`openai-compatible` は別の文字列）は、`src/`・`scripts/`・`tests/` で
  `model.ts` だけに現れる（`tests/fixtures/` は除く。spec 5.3 の例外と同じで、走査テスト自身も対象にする）。構文木で見る: 数えるのは 3 つの関数の呼び出し
  （`sdk.createOpenAI(` の形を含む）と、モジュールを読み込む位置の指定子（import・export-from・import-equals・`import()`・
  `require()`・テストの `vi.mock()`・`vi.doMock()`。サブパスを含む）で、依存の一覧の文字列やコメントの中の語は数えない
  （`tests/unit/repo-policy.test.ts` は宣言の検査のためにパッケージ名を文字列で書く。2026-12-05、波 3 の ship で決定）。`createOllamaModel(` の呼び出しは、`src/` と `scripts/` で
  `model.ts`（と定義の `ollama.ts`）だけに現れる（4.3）。
- 対照の入力は `tests/fixtures/model-scans/uses-provider-and-env.txt`（`.txt` なので Biome と `tsc` の対象外）。

## File Structure Plan

| File | Create/Modify | Responsibility |
|------|---------------|----------------|
| `src/lib/ai/model.ts` | Create | 環境変数の値の検証とモデルオブジェクトの生成、5 つの変数を環境から読む唯一の場所（必要な名前だけを読む） |
| `src/lib/ai/model-startup.ts` | Create | `ModelConfigError` を固定の文と `exit(1)` に変える起動時の検査（依存は差し替え可能） |
| `src/instrumentation.ts` | Create | Node.js のランタイムのときだけ起動時の検査を動的に読む `register` |
| `src/lib/ai/ollama.ts` | Modify | `createOllamaModel` が allowlist の ID を引数で受け取る（既定は `OLLAMA_MODEL_ID`） |
| `src/app/api/chat/route.ts` | Modify | モデルを `selectModelFromEnv().model` から得る 1 文に変える |
| `scripts/model-choice.ts` | Create | スクリプト共通の、モデルの選択と表示（`chooseModel`）とプロバイダに合わせた失敗の案内（`connectionHelp`） |
| `scripts/hello.ts` | Modify | `chooseModel` でモデルを得て表示し、失敗の案内を `connectionHelp` に任せる |
| `scripts/extract-task.ts` | Modify | 同上 |
| `scripts/task-agent.ts` | Modify | 同上。`runAgentSession` に `connectionHelp` を渡す |
| `scripts/agent-session.ts` | Modify | 依存 `pullCommand` を `connectionHelp` に置き換える |
| `mise.toml` | Modify | `hello`・`extract`・`agent` に `--env-file-if-exists=.env.local` を足し、説明を変える |
| `playwright.config.ts` | Modify | `webServer.env` で 5 つの変数を空の文字列にする |
| `.env.example` | Modify | 5 つの名前と説明だけにし、`OLLAMA_BASE_URL` の行を消す |
| `package.json` | Modify | `@ai-sdk/openai`・`@ai-sdk/anthropic`・`@ai-sdk/google` を exact で足す |
| `pnpm-lock.yaml` | Modify | 上の 3 つの解決結果 |
| `tests/unit/model.test.ts` | Create | `selectModel` の既定・切り替え・拒否・漏えい・キーの使用の合格判定 |
| `tests/unit/model-contract.test.ts` | Create | `server-only`、環境の読み取りとプロバイダの生成の走査、入口の import の形、スキーマ 1 つ、依存の宣言 |
| `tests/unit/model-startup.test.ts` | Create | `checkModelEnvAtStartup` の分岐と、`next dev` が不正な値で要求を受け付けずに終わること |
| `tests/unit/model-choice.test.ts` | Create | `chooseModel`・`connectionHelp` と、`hello.ts` が不正な値でモデルを呼ばずに終わること |
| `tests/fixtures/model-scans/uses-provider-and-env.txt` | Create | 走査の空振りを防ぐ対照の入力（拒否する形と許す形の両方） |
| `tests/unit/helpers/base-url-probe.ts` | Create | 子プロセスで `selectModel` のクラウドのモデルを偽の `fetch` で 1 回呼び、要求の URL を JSON で出す（環境の `*_BASE_URL` を無視することの検査） |
| `tests/unit/helpers/loopback-probe.mjs` | Create | `127.0.0.1:<port>` の `GET /` を締め切りまで試し、応答の有無を JSON で出す子プロセス（7.6） |
| `tests/unit/helpers/sandbox.ts` | Modify | 子プロセスを非同期に起動し、出力を集め、テストの終わりに必ず止める補助（`startCommand`）を足す（7.6 の並行の `GET /`） |
| `tests/unit/chat-contract.test.ts` | Modify | ルートの形を `selectModelFromEnv().model` に、hello が `ollama.ts` を使う検査を `model.ts` に変える（Ollama の唯一の定義と 7.3 の検査は残す） |
| `tests/unit/hello-task.test.ts` | Modify | タスクのコマンドとスクリプトの import・案内の検査を段 6 の形に変える |
| `tests/unit/extract-task-script.test.ts` | Modify | 同上（`extract`） |
| `tests/unit/agent-script.test.ts` | Modify | 同上（`agent`、`connectionHelp` の受け渡し） |
| `tests/unit/agent-session.test.ts` | Modify | `pullCommand` を `connectionHelp` の偽物に置き換え、空の案内のときの既存の文を確かめる |
| `tests/unit/repo-policy.test.ts` | Modify | `playwright.config.ts` の `webServer.env` が 5 つを空の文字列で持つこと（6.2） |
| `tests/unit/docs-structure.test.ts` | Modify | 段 6 の解説のテストのパスの実在（既存の形が全段を見ていれば変更なし） |
| `docs/stages/6-provider-abstraction.md` | Create | 段 6 の解説 |
| `docs/stages/2-llm-call-basics.md` | Modify | プロバイダの表を `create*({ apiKey, baseURL })` と段 6 に合わせ、`OLLAMA_BASE_URL` の記述を直す |
| `docs/stages/3-streaming-ui.md` | Modify | `OLLAMA_BASE_URL` を段 6 に送る記述と、ルートのモデルの得方を直す |
| `docs/stages/4-structured-output.md` | Modify | スクリプトのモデルの得方を段 6 に合わせる |
| `docs/stages/5-tools-and-approval.md` | Modify | 同上 |
| `README.md` | Modify | コマンド表の `hello`・`extract`・`agent` の説明（Ollama 以外も選べる） |
| `AGENTS.md` | Modify | Current state、Architecture、唯一の定義の表、コマンド表 |
| `.sdd/steering/tech.md` | Modify | 状態注記、Stack の AI、プロバイダの選択の書き方 |
| `.sdd/steering/structure.md` | Modify | 状態注記、Directory Map、Single Points of Definition、Import / Dependency Rules |
| `specs/006-provider-abstraction/research.md` | Modify | 実装時の記録（RED、変異、起動の時間、手動の確認） |
| `specs/006-provider-abstraction/spec.md` | Modify | Clarifications「Session 2026-12-04（plan）」 |

`tests/unit/extract-task-contract.test.ts` は `createOllamaModel()` をテストの中で呼ぶだけで、既定の引数のまま動くので変えない。

## Error Handling & Edge Cases

依存ごとの失敗の形（段 5 の振り返り。偽物はこの形を再現する）:

| 依存 | 失敗の形 | 扱い |
|------|----------|------|
| Zod のスキーマ | `safeParse` が `success: false` と issue の配列 | `path[0]` を名前に写して `ModelConfigError`。issue と値は持ち越さない |
| プロバイダの `create*` | 生成では投げない（research.md I-2） | 生成で投げた場合はそのまま伝える（`ModelConfigError` にしない） |
| `fetch`（モデルの呼び出し時、段 2〜5） | `APICallError`（接続できない → `statusCode` なし、401・403・404 など） | 段 2 の `CallFailedError` のまま。スクリプトは `connectionHelp` で案内を選ぶ |
| `next dev` の二重起動 | 「Another next dev server is already running.」で終了コード 1 | 7.6 のテストはこの文を見つけたら理由を示して失敗する（空振りにしない） |
| Node の `--env-file-if-exists` | ファイルが無いと標準エラーに 1 行出して続行 | 何もしない。解説で説明する |

- `AI_PROVIDER` が未設定・空 → `ollama`（1.2）。`AI_MODEL` が未設定・空 → そのプロバイダの allowlist の最初の値（1.3）。
- `AI_PROVIDER` が大文字・小文字の違い・前後の空白・未知の値 → `variables: ["AI_PROVIDER"]`、`accepted.AI_PROVIDER: PROVIDERS`。
  モデルとキーは検査しない（2.1、2.4）。
- `AI_MODEL` が選んだプロバイダの allowlist に無い（ほかのプロバイダの ID を含む）→ `AI_MODEL` と、そのプロバイダの allowlist（2.2）。
- クラウドのプロバイダでキーが未設定・空 → そのキーの名前（2.3）。モデルも不正なら 1 つのエラーに 2 つの名前（2.5）。
- 選ばなかったプロバイダのキー → 読まず、検証もしない（spec の前提）。`ollama` ではキーを 1 つも読まない（1.6）。
- キーが空白だけ → 空でないので通る（spec の前提。モデルを呼んだときに 401 として分かる）。
- Web サーバーの起動時に不正 → 固定の文を標準エラーに出して `exit(1)`、要求は受け付けない（3.2）。`next build` は止まらない。
- 実行中に `next dev` が `.env.local` を読み直して不正になった → その要求は Next.js の 500（エラーの文は名前だけ）。解説で
  「変えたら再起動する」（research.md ADR-5）。
- スクリプトで不正 → 固定の文を標準エラーに出し、終了コード 1、モデルを呼ばない（3.4）。
- スクリプトのモデル呼び出しが失敗 → Ollama なら段 2〜5 の案内、クラウドなら Ollama の案内を出さず、401・403 はキーの変数の名前を
  示す（4.6、4.7）。キーの値は出さない（5.5）。
- 要求の本文にプロバイダやモデルのキー → 段 3 の strict のスキーマが 400 で拒否する（4.8）。

## Constitution Compliance

| Principle | Status | Notes |
|-----------|--------|-------|
| 1 入門ラボの範囲 | ✅ | 切り替えは環境変数だけ。フォールバック・AI Gateway・UI の選択は扱わない（spec の範囲外） |
| 2 spec・解説・実装・合格テスト | ✅ | C8 の解説が C7 のテストのパスを示し、`docs-structure.test.ts` が実在を検査する |
| 3 単一・決定論・非空虚のゲート | ✅ | `verify` の構成は変えない。新しいテストはすべて `test` の中で、ネットワークもキーも要らない。学習者の環境は E2E の Web サーバー（ADR-8）と子プロセス（5 つを明示）に届かない。7.6 は二重起動の空振りを拒否し、終わるまで `GET /` に一度も応答しないことを確かめる（ADR-9）。モックだけのテストは `{ timeout: 1000 }` |
| 4 テストを先に書く | ✅ | tasks で各合格判定テストを実装より先に置き、RED と変異を research.md に記録する（7.10、7.11） |
| 5 モデルの注入と allowlist | ✅ | 段 2〜5 の関数はモデルを引数で受け取ったまま。`model.ts` は allowlist の値だけを使い（1.8）、`AI_PROVIDER`・`AI_MODEL` を allowlist の中だけ受け付け、不正値は起動時に Zod で拒否する（3.1、3.2、2.8） |
| 6 エージェントの停止と承認 | ✅ | `createGuardedAgent` は変えない。スクリプトがモデルの得方を変えるだけ |
| 7 型と境界 | ✅ | 環境変数は境界で Zod 1 回。`SelectedModel` は判別できる合併型で、ID は allowlist からの探索で絞る（型アサーションを使わない）。`model.ts`・`model-startup.ts` は `server-only`（5.1） |
| 8 秘密情報とサプライチェーン | ✅ | キーは環境変数からだけ、`model.ts` だけが読み、`create*({ apiKey, baseURL })` に渡す（`baseURL` は公式の URL で、環境の `*_BASE_URL` に送り先を変えさせない）。エラー・表示・ログにキーと渡された値を出さない（2.6、3.5、5.5）。`.env.example` は名前だけ（5.6）。テストの偽のキーは `changeme`（I-9）。3 つの依存は exact で、24 時間ルールの下で入れる |
| 9 実測で確定 | ✅ | 主張は同梱文書と実行で確かめた（research.md I-1〜I-9）。未確認の 1 点（`.env.local` が `register` に届くこと）は Risks に置き、手動の確認で確かめる |
| 10 依存は plan に宣言してから | ✅ | 3 つをこの plan で宣言する（research.md External dependencies、ADR-1。既存の `@ai-sdk/openai-compatible` で代替しない理由つき）。キーの無い場合の経路は既定の Ollama（spec の前提）。CI ジョブは足さない |
| 11 段階ゲート | ✅ | 段 5 は `main` にマージ済み（`70be09c`）。plan の読み替え（ADR-5）は Clarifications に記録し、design の承認で確かめる |

CRITICAL な違反はない。

## Requirements Traceability

| Requirement ID | Component(s) | Verification |
|----------------|--------------|--------------|
| 1.1 | C1 | `model.test.ts`（値を引数で渡す。プロセスの環境に触れない） |
| 1.2, 1.3 | C1 | `model.test.ts`（未設定と空の文字列の両方） |
| 1.4, 1.5 | C1 | `model.test.ts`（4 つのプロバイダの `provider` と `modelId`、`fetch` の偽物で捕まえたキーのヘッダーと、URL が `PROVIDER_BASE_URLS` で始まること。クラウドでは選んだプロバイダのキーの変数だけが読まれること） |
| 1.6 | C1, C2 | `model.test.ts`（読んだ名前を記録する `read` の偽物で、キーの変数が 1 つも読まれないこと。Ollama の生成要求に JSON スキーマが届く設定） |
| 1.7 | C1 | `model.test.ts`（ネットワークガードの下で 4 つを生成） |
| 1.8 | C1 | `model-contract.test.ts`（`model.ts` にモデル ID の文字列が無い）、`mise run check:model-ids` |
| 2.1〜2.5 | C1 | `model.test.ts` |
| 2.6 | C1 | `model.test.ts`（エラー全体の検査） |
| 2.7 | C1 | `model.test.ts`（`instanceof`、`CallFailedError` と別） |
| 2.8 | C1 | `model-contract.test.ts`（`model.ts` の Zod のスキーマが 1 つ） |
| 3.1, 3.2 | C3 | `model-startup.test.ts`（偽の依存と、`GET /` を試し続けながら起動する `next dev`） |
| 3.3, 3.4 | C5 | `model-choice.test.ts`（偽の依存と `hello.ts` の子プロセス） |
| 3.5 | C1, C3, C5 | `model.test.ts`（文の中身）、`model-startup.test.ts`・`model-choice.test.ts`（出力に値が無い） |
| 3.6 | C3 | E2E smoke（Playwright の Web サーバーが既定で起動する）、`model-startup.test.ts`（偽の依存で成功時に何も出さない） |
| 4.1 | C4 | `chat-contract.test.ts`（ルートの形） |
| 4.2, 4.3 | C5, C2 | `model-contract.test.ts`（入口の import と `createOllamaModel(` の走査）、`hello-task`・`extract-task-script`・`agent-script` の各テスト |
| 4.4 | C5 | `hello-task`・`extract-task-script`・`agent-script` の各テスト（タスクのコマンド）、research.md I-8、手動の確認 |
| 4.5〜4.7 | C5 | `model-choice.test.ts`、`agent-session.test.ts` |
| 4.8 | C4 | 段 3 の `chat-request.test.ts`（未知のキーで 400。変えない） |
| 5.1 | C1, C3 | `model-contract.test.ts`（`model.ts`、子プロセス）、`model-startup.test.ts`（`model-startup.ts`、子プロセス。tasks.md 3.1） |
| 5.2, 5.3 | C7 | `model-contract.test.ts`（走査と fixture の対照） |
| 5.4 | C2 | `chat-contract.test.ts`（変えない検査） |
| 5.5 | C1, C3, C5 | `model.test.ts`、`model-startup.test.ts`、`model-choice.test.ts` |
| 5.6 | C6 | `model-contract.test.ts`（`.env.example` の名前の集合と値の無いこと、`OLLAMA_BASE_URL` が無いこと） |
| 5.7 | C7 | pre-commit の gitleaks と `mise run check:secrets` |
| 6.1, 6.2 | C6 | `repo-policy.test.ts`（`webServer.env`）、E2E smoke |
| 6.3 | C7 | `model-contract.test.ts`（`tests/` の環境の読み取りの走査） |
| 7.1〜7.9 | C7 | 各テストファイル |
| 7.10, 7.11 | C7 | research.md の RED と変異の記録（ウェーブごと） |
| 8.1, 8.5 | C8 | `docs-structure.test.ts` |
| 8.2〜8.4, 8.7 | C8 | レビュー（散文） |
| 8.6, 9.3 | C8, C9 | `mise run check:model-ids` |
| 9.1 | C9 | `repo-policy.test.ts`（exact pin）、`model-contract.test.ts`（3 つの宣言） |
| 9.2 | C9 | research.md I-1〜I-9 |
| 9.4, 9.5 | C9 | レビュー（散文） |
