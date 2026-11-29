# 004-structured-output — Discovery & Research Log

`/sdd-plan` の調査記録。版は 2026-11-29 時点の参考値で、正本は `package.json` と `pnpm-lock.yaml`（憲章 原則 9）。
同梱文書の引用元は `node_modules/ai/docs/`（`ai` 7.0.183）。実験は scratchpad に置いた使い捨ての `.mjs`
スクリプトで行った。スクリプトは `createRequire` でリポジトリの `node_modules` から `ai`・`ai/test`・`zod`・
`@ai-sdk/openai-compatible` を読み込み、`MockLanguageModelV4` か偽の `fetch` だけを使う（ネットワークなし）。
リポジトリの作業ツリーは変えていない。前提の分析は [gap-analysis.md](gap-analysis.md)（C1〜C7）。

## Discovery type

Extension（light）。段 2 のモデル注入・失敗の正規化・`server-only`、段 3 の `ollama.ts` と走査の形を拡張する。
新しい外部依存は無い（`ai` 7.0.183、`zod` 4.6.7、`@ai-sdk/openai-compatible` 3.0.96 は導入済み）。

## Investigations

### I-1 `Output.object` の書き方と生成要求に入るもの（9.2、1.4〜1.6）

- **Question**: `generateText` に `Output.object({ schema })` を渡すと、モデルへの生成要求に何が入るか。
- **Findings**: `generateText({ model, instructions, prompt, output: Output.object({ schema }), maxRetries })` で、
  モックが記録した生成要求は次のとおり。
  - `responseFormat`: `{ type: "json", schema: <JSON スキーマ> }`。JSON スキーマの `$schema` は draft-07
    （`z.toJSONSchema` を直接呼んだときの既定 2020-12 とは違う）。`z.strictObject` は `additionalProperties: false`、
    3 項目はすべて `required`。
  - `prompt`: `[{ role: "system", content: <instructions> }, { role: "user", content: [{ type: "text", text: <prompt> }] }]`
    の順。user のテキストは前後の空白も含めて変わらない（`"  keep  me  "` がそのまま入る）。
  - `tools`: `undefined`、`toolChoice`: `undefined`。
- **Evidence**: 同梱文書 `07-reference/01-ai-sdk-core/28-output.mdx`（`Output.object()` の節）、
  `03-ai-sdk-core/10-generating-structured-data.mdx`（156 行目付近）。実験 `probe.mjs` と `rf.mjs` の出力
  （`responseFormat: {"type":"json","schema":{"$schema":"http://json-schema.org/draft-07/schema#",...,"additionalProperties":false}}`）。

### I-2 読めない応答とスキーマに合わない応答で SDK が投げるもの（9.2、3.1、3.2）

- **Question**: 2 つの理由を、メッセージの文面に頼らずに見分けられるか。
- **Findings**: どちらも `NoObjectGeneratedError` を投げる（`NoObjectGeneratedError.isInstance(error)` が `true`）。
  `cause` で見分けられる。

  | モックの応答テキスト | `cause` | `cause.cause` |
  |----------------------|---------|---------------|
  | `""`（空） | `JSONParseError` | — |
  | `{"title":"Send`（途中で切れた） | `JSONParseError` | — |
  | ```` ```json\n{...}\n``` ````（コードフェンス付き） | `JSONParseError` | — |
  | `dueDate` のキーがない | `TypeValidationError` | `ZodError`、`path: ["dueDate"]`、`invalid_type` |
  | `priority: "High"` | `TypeValidationError` | `ZodError`、`path: ["priority"]`、`invalid_value` |
  | 余分な項目 `secretKey` | `TypeValidationError` | `ZodError`、`path: []`、`unrecognized_keys`、`keys: ["secretKey"]` |
  | `title: "  "` | `TypeValidationError` | `ZodError`、`path: ["title"]` |
  | `dueDate: "2026-02-30"` | `TypeValidationError` | `ZodError`、`path: ["dueDate"]` |
  | `[1]`（配列） | `TypeValidationError` | `ZodError`、`path: []`、`invalid_type` |

  `message` は固定の文（`"No object generated: could not parse the response."` /
  `"No object generated: response did not match schema."`）。ただし `NoObjectGeneratedError` は `text`（生の応答）、
  `usage`、`response`、`finishReason` を持ち、`TypeValidationError` は `value`（パースした値。余分な項目を含む）を
  持つ（I-4）。`cause.cause` は `zod` の `ZodError` のインスタンスで、`instanceof z.ZodError` で型を絞れる。
- **Evidence**: 同梱文書 `07-reference/05-ai-sdk-errors/ai-no-object-generated-error.mdx`、
  `03-ai-sdk-core/10-generating-structured-data.mdx` の「Error Handling」（432 行目付近）。実験 `probe.mjs` の出力。

### I-2b 空の応答で `finishReason` が `stop` 以外のとき（3.1、plan レビュー round 1 の H1）

- **Question**: 上の表の空の応答は `finishReason: "stop"` の場合である。`length`・`content-filter` でも同じか。
- **Findings**: 違う。`generateText` は reject せずに解決し、`result.output` を読んだときに `NoOutputGeneratedError`
  （`NoObjectGeneratedError.isInstance` は `false`）を投げる。`stop` の空の応答だけが `generateText` から
  `NoObjectGeneratedError`（`cause` は `JSONParseError`）を投げる。したがって (1) `result.output` を `generateText` と
  同じ `try` の中で読み、(2) `NoOutputGeneratedError` も `unparsable` に分ける（ADR-3）。小さなモデルが出力の上限に
  達して空の応答を返すと `length` になるので、実際に起こりうる。
- **Evidence**: 2026-11-29、`ai` 7.0.183 の `MockLanguageModelV4` で確かめた（リポジトリの根で
  `node --input-type=module -e` の一時的な実験）: `length-empty resolved; output: THROWS AI_NoOutputGeneratedError
  NoOutput=true NoObj=false`、`cf-empty resolved; output: THROWS AI_NoOutputGeneratedError NoOutput=true NoObj=false`、
  `stop-empty generateText throws AI_NoObjectGeneratedError NoObj=true`。plan レビュー round 1 の probe2（ツール呼び出し
  だけの応答も `NoOutputGeneratedError`）と一致する。
- **補足（同じレビューの LOW）**: I-1 の記録した呼び出しでは `toolChoice` が `{ type: "auto" }` で、`undefined` では
  ない。1.4 の「ツールを含まない」は `tools` が `undefined` であることで確かめ、`toolChoice` を検査しない。

### I-3 スキーマ違反で SDK は再試行するか（9.2、3.3、3.7）

- **Question**: `maxRetries` が 1 以上のとき、スキーマ違反で生成要求が増えるか。呼び出しの失敗のあとの違反はどうなるか。
- **Findings**:
  - 違反だけのとき: `maxRetries: 2` でも `doGenerateCalls.length` は 1。SDK はスキーマ違反を再試行しない。
  - 503（再試行できる、`retry-after-ms: "0"`）のあとに違反の応答: 生成要求は 2 回で、投げるのは
    `NoObjectGeneratedError`（`RetryError` に包まれない）。再試行は呼び出しの失敗にだけ効き、検証は成功した 1 回の応答に
    対して行われる。
  - 503 が 3 回: `RetryError`（`reason` あり、`errors.length` 3）。段 2 と同じ。
  - したがって、3.3 の「ちょうど 1 回」は呼び出しの失敗が起きなかった場合の回数として読む必要がある（ADR-6）。
- **Evidence**: 実験 `retry.mjs` の出力（`busy-then-mismatch AI_NoObjectGeneratedError Retry? false NoObj? true calls 2`、
  `busy-busy-busy AI_RetryError Retry? true ... calls 3`）。

### I-4 漏えいの経路（3.4、3.6）

- **Question**: SDK のエラーのどこに、自由文・system 文・生の応答・余分な項目の名前が入るか。
- **Findings**: `NoObjectGeneratedError.text` に生の応答の全文、`TypeValidationError.value` にパースした値、
  `ZodError.issues[].keys` と `ZodError.message` に余分な項目の名前が入る。`NoObjectGeneratedError` を `cause` に持つと、
  `cause` を辿って 3.6 で禁じた情報に届く。段 2 の `CallFailedError.cause`（`APICallError`）は要求の本文
  （`requestBodyValues`: 自由文と system 文）を持つ（spec 002 research）。
- **Evidence**: 実験 `retry.mjs` の出力（`keys: name,cause,text,response,usage,finishReason`、`text` と `cause.value` に
  余分な項目 `leak` を含む値）。

### I-5 Zod 4.6 で 2.4〜2.8 を書く（2.4〜2.8、C4）

- **Question**: 実在する日付と空白だけの `title` を、独自の `refine` なしで書けるか。JSON スキーマに出るか。
- **Findings**:
  - `z.iso.date()` は `2026-12-04`・`2028-02-29`・`2000-02-29` を受け入れ、`2026-02-30`・`2026-13-01`・`2027-02-29`・
    `2100-02-29`・`2026-04-31`・`2026-2-3`・`" 2026-12-04"` を拒否する。JSON スキーマには `format: "date"` と、うるう年を
    含む `pattern` が出る（モデルに渡る規則と SDK の検証の規則が同じになる）。
  - `z.string().regex(/\S/)` は空白だけを拒否し、値を変えない。JSON スキーマに `pattern: "\\S"` が出る。
    `z.string().trim().min(1)` は値を変える（`"  a "` → `"a"`）ので 2.1 に反する。
  - `refine` は JSON スキーマに出ない（モデルには伝わらず、SDK の検証だけに効く）。
  - `.nullable()` はキーの欠落を拒否する（2.4）。`z.enum(["low","medium","high"])` は `"High"` を拒否する（2.5）。
- **Evidence**: 実験 `zoddate.mjs` と `rf.mjs` の出力。

### I-6 plan §5 の「Zod 4.6 の `.validate()`」（9.2）

- **Question**: plan §5 の「Zod 4.6 の `.validate()`」はどの API か。
- **Findings**: Zod 4.6 のスキーマは `validate(data, params?): data is core.input<this>` と `validateAsync` を持つ
  （`node_modules/zod/v4/classic/schemas.d.ts` 31〜32 行目）。真偽を返す型ガードで、issue を返さない。AI SDK の
  `Output.object` はこれを使わず、スキーマを検証して `TypeValidationError`（`cause` に `ZodError`）を投げる（I-2）。
  抽出関数は検証を SDK に任せ（モデルの出力の境界で一度だけ。憲章 原則 7）、自分では `.validate()` を呼ばない。
  `referenceDate` の検証（4.2）は、issue が要らないので `.validate()` で書ける（ADR-5）。
- **Evidence**: `zod` 4.6.7 の型定義。実験 `zoddate.mjs`（`validate guard: true false`）。

### I-7 モックで JSON の応答を返す方法（9.2、7.1）

- **Question**: `MockLanguageModelV4` で構造化出力の応答をどう作るか。
- **Findings**: 段 2 と同じ `doGenerate` の結果（`content: [{ type: "text", text }]`、`finishReason`、`usage`、
  `warnings`）で、`text` に JSON の文字列を入れるだけでよい。usage の `inputTokens.total` を `undefined` にすると、
  結果の `usage.inputTokens` も `undefined`（2.2 の「不明」を作れる）。
- **Evidence**: 同梱文書 `03-ai-sdk-core/55-testing.mdx` の「generateText with Output」（102 行目付近）。実験 `rf.mjs`
  （`usage` に `inputTokens` が無い）。

### I-8 Ollama にスキーマが届くか（6.1、C1）

- **Question**: `createOllamaModel()` のモデルで `Output.object` を使うと、Ollama への要求本文に JSON スキーマが入るか。
- **Findings**: 偽の `fetch` を渡した `createOpenAICompatible` で本文を取り出した。
  - 既定（`supportsStructuredOutputs` を渡さない）: `response_format: {"type":"json_object"}` だけで、スキーマは捨てられる。
    結果の `warnings` に `{"type":"unsupported","feature":"responseFormat","details":"JSON response format schema is only
    supported with structuredOutputs"}` が入り、SDK がコンソールに警告を出す。
  - `supportsStructuredOutputs: true`: `response_format: {"type":"json_schema","json_schema":{"schema":...}}` が送られ、
    警告は無い。
  - この設定はプロバイダの生成時の引数（`createOpenAICompatible` の options）で、`output` を使わない `streamText`
    （段 3 のチャット）の要求本文には `response_format` が入らない。
- **確認（タスク 5 (a)、R-1）**: Ollama の OpenAI 互換 API は `json_schema` の要求を拒否しなかった（HTTP 400 なし）。
  `mise run extract` が 1 回目で成功し、`llama3.2:3b` の応答が `TASK_SCHEMA` に合う値になった。`json_schema` が
  モデルの出力を制約したかどうかは、この 1 回の結果だけでは断定しない（ADR-7 は戻さない）。
- **Evidence**: 実験 `body.mjs` の出力。`@ai-sdk/openai-compatible` 3.0.96 `dist/index.js` 34 行目
  （`supportsStructuredOutputs: false` の既定）、495〜527 行目（警告と `response_format` の組み立て）。

### I-9 `ai` 7 は禁止 API をまだ公開している（5.1、8.2）

- **Question**: `generateObject` / `streamObject` は `ai` 7.0.183 にまだあるか（走査が要る理由）。
- **Findings**: `import("ai")` の名前空間に `generateObject` と `streamObject` がある。型検査では防げないので、走査が要る。
- **Evidence**: `node --input-type=module -e 'const ai = await import("ai"); console.log("generateObject" in ai, "streamObject" in ai)'`
  → `true true`。

## Existing patterns to reuse

| Pattern | Location | Why reuse |
|---------|----------|-----------|
| モデル注入と `ModelObject` | `src/lib/ai/basics.ts:9` | 文字列のモデル ID を型で拒否する（1.1） |
| 失敗の正規化 `toCallFailedError` | `src/lib/ai/basics.ts:103-112` | 3.7 は段 2 と同じ規則。公開して再利用する（ADR-3） |
| 設定を固定の順で検証し、項目名だけを持つエラー | `src/lib/ai/basics.ts:46-97` | 4.1〜4.4 の形 |
| `@ts-expect-error` で余分なキーを型で拒否 | `tests/unit/llm-call-basics-contract.test.ts:31-54` | 1.3 |
| 子プロセスで `server-only` を確かめる | `tests/unit/llm-call-basics-contract.test.ts:93-122` | 1.9 |
| 再試行のモック（`retry-after-ms: "0"`） | `tests/unit/llm-call-basics.test.ts:51-73` | 3.7 を待たずに検証する |
| `src`・`scripts`・`tests` の再帰の走査と除外 | `tests/unit/chat-contract.test.ts:112-137` | 5.1 |
| mise タスクがフック・CI から届かない検査 | `tests/unit/hello-task.test.ts:537-576` | 6.9 |
| 手動スクリプトの `explain()` | `scripts/hello.ts:23-50` | 6.4〜6.6 |
| 解説の 4 節とテストのパスの実在 | `tests/unit/docs-structure.test.ts:87-117` | 8.1、8.5（段 4 の解説にもそのまま効く） |

## External dependencies

| Dependency | Version | Purpose | Verified |
|------------|---------|---------|----------|
| `ai` | 7.0.183（導入済み） | `generateText`、`Output.object`、`NoObjectGeneratedError`、`JSONParseError`、`TypeValidationError` | I-1〜I-3、I-9 |
| `zod` | 4.6.7（導入済み） | `z.strictObject`、`z.iso.date()`、`z.enum`、`.nullable()`、`.validate()`、`z.ZodError` | I-5、I-6 |
| `@ai-sdk/openai-compatible` | 3.0.96（導入済み） | `supportsStructuredOutputs` | I-8 |

新しい第三者依存は無い（9.1）。

## Architecture decisions

### ADR-1: 新しいモジュール `extract-task.ts` と、段 2 の部品の再利用（gap-analysis の方針 H）

- **Context**: 段 2 の `callModel` は設定 5 項目と結果の形を契約にしている。段 4 は設定 3 項目と別の結果の形を持つ。
- **Decision**: `src/lib/ai/extract-task.ts` を新しく作り、`ModelObject`・`CallUsage`・`DEFAULT_MAX_RETRIES`・
  `CallFailedError` と、公開した `toCallFailedError` を `basics.ts` から使う。
- **Alternatives**: `callModel` に `output` を足す（段 2 の 1.2・1.3 の契約を壊す）。すべて新しく書く（再試行の規則が
  2 か所に分かれる）。
- **Consequences**: `basics.ts` の公開面が 1 つ増える。段 2 の契約テスト（import は `server-only` と `ai` だけ）は
  影響を受けない。

### ADR-2: 抽出スキーマは `z.strictObject` + `regex(/\S/)` + `z.enum` + `z.iso.date().nullable()`

- **Context**: 2.4〜2.8 と、モデルに渡る形式と検証の規則を一致させたい（8.2 の 2 つの役目）。
- **Decision**: I-5 の組み合わせ。`refine` と `.trim()` は使わない。型は `z.infer` で導く（2.9）。
- **Alternatives**: `refine` で実在日を検証する（JSON スキーマに出ず、2 つの役目の説明がずれる）。`.trim().min(1)`
  （値を変える）。
- **Consequences**: 規則がすべて JSON スキーマに出るので、解説で「モデルへの指示」と「受け取りの検証」を同じスキーマで
  示せる。

### ADR-3: 失敗の判定は `NoObjectGeneratedError` が先、その次が段 2 の正規化

- **Context**: `NoObjectGeneratedError` は `RetryError` に包まれない（I-3）。段 2 の `toCallFailedError` に先に渡すと、
  スキーマ違反が `not-retryable` の呼び出し失敗になる。
- **Decision**: `catch` で (1) `NoObjectGeneratedError.isInstance` → `cause` が `TypeValidationError` なら
  `schema-mismatch`、それ以外なら `unparsable`、(2) `NoOutputGeneratedError.isInstance` → `unparsable`（I-2b。
  `result.output` は同じ `try` の中で読む）、(3) それ以外 → `toCallFailedError(error, maxRetries)`。
  判定は SDK の `isInstance` と型だけを使い、メッセージの文面を読まない。
- **Consequences**: 3.1・3.2・3.7 の境界がテストで固定できる（busy-then-mismatch のケース）。

### ADR-4: 抽出失敗エラーは SDK のエラーを `cause` に持たない

- **Context**: `NoObjectGeneratedError.text`・`TypeValidationError.value`・`ZodError` の issue は、生の応答、モデルが出した
  値、余分な項目の名前を持つ（I-4）。3.6 はこれらを含めないことを求める。spec の前提は `cause` の扱いを plan に委ねた。
- **Decision**: `ExtractFailedError` は `cause` を持たず、`reason` と `violations`（閉じた語彙）だけを持つ。メッセージは
  この 2 つだけで組み立てる。
- **Alternatives**: 段 2 と同じく `cause` に持ち、型の説明と解説で「表示しない」と書く（呼び出し側の規律に頼り、
  3.6 の「含まない」を満たさない）。
- **Consequences**: 学習者は生の応答を見てデバッグできない。解説の「改造する」で、調べたいときはテストのモックで
  応答を作る方法を示す。呼び出し失敗エラー（`CallFailedError`）は段 2 のまま `cause` を持つ（3.7 は段 2 の規則を引き継ぐ）。

### ADR-5: 設定エラーは新しい `ExtractConfigError`

- **Context**: 段 2 の `CallConfigError.field` は `prompt` / `temperature` / `maxOutputTokens` / `maxRetries` で、
  `text` と `referenceDate` を持たない。
- **Decision**: `ExtractConfigError`（`field: "text" | "referenceDate" | "maxRetries"`）を `extract-task.ts` に置く。
  検証は `text` → `referenceDate` → `maxRetries` の順で、最初の不正で投げる。`referenceDate` は抽出スキーマと同じ
  `z.iso.date()` の `.validate()` で検証する（I-6）。メッセージは項目名と要件の文だけで、値を含まない（4.4）。
- **Alternatives**: `CallConfigField` を広げる（段 2 の型とテストを変える）。
- **Consequences**: 3 種のエラー（`ExtractFailedError`、`CallFailedError`、`ExtractConfigError`）は別のクラスで、
  `instanceof` で区別できる（3.5）。

### ADR-6: 3.3 の「ちょうど 1 回」の読み方

- **Context**: 呼び出しの失敗のあとに違反の応答が来ると、生成要求は 2 回になる（I-3）。3.3 を文字どおりに読むと、
  3.7 の再試行と両立しない。
- **Decision**: 3.3 は「違反した応答のあとに要求を足さない」ことを求めるものとして読む。呼び出しの失敗が無いときは
  ちょうど 1 回、あるときは「失敗した試行の数 + 1」。この読み方を spec の Clarifications（plan 時、2026-11-29）に記録する。
  テストは両方のケースを固定する。
- **Alternatives**: 違反のときに 1 回にするため、再試行を `maxRetries: 0` に固定する（3.7 と 1.8 に反する）。
- **Consequences**: 要件の解釈の変更を含むので、design の承認で利用者が確かめる。

### ADR-7: `ollama.ts` に `supportsStructuredOutputs: true` を足す

- **Context**: 既定ではスキーマが Ollama に届かず、警告が出る（I-8）。解説の「スキーマはモデルへの指示にもなる」が
  実モデルで成り立たない。
- **Decision**: `createOllamaModel()` の `createOpenAICompatible` に `supportsStructuredOutputs: true` を足す。チャットの
  要求本文は変わらない（I-8）。生成したモデルがこの設定を持つことをユニットテストで確かめる（モデルを作るだけで、
  ネットワークに出ない）。
- **Alternatives**: `ollama.ts` を変えず、system 文で JSON の形を指示する（小さなモデルがコードフェンスを付けると
  `unparsable` になる。I-2）。
- **Consequences**: 段 3 のファイルを 1 行変える。Ollama が `json_schema` を拒否した場合は、実装時に Risks の手順で
  戻す。

### ADR-8: 禁止 API の走査は新しいテストファイルと、拡張子に依らない fixture

- **Context**: 5.1 はコメントも含めて名前の出現を拒否する。5.3 は fixture で検出を確かめる。fixture を `.ts` にすると
  Biome と `tsc` の対象になり、`ai` の禁止 API を import する本物のコードになる。
- **Decision**: `tests/unit/forbidden-apis.test.ts` に走査を置く。`src`・`scripts`・`tests` のすべてのファイル（拡張子を
  問わない）を読み、自身と `tests/fixtures/` を除き、`\b(generateObject|streamObject)\b` に一致する行を `path:line` で
  報告する。fixture は `tests/fixtures/forbidden-apis/uses-forbidden-api.txt`（Biome と `tsc` の対象外の拡張子）に置き、
  同じ走査関数をその fixture のディレクトリに向けて、パスと行番号つきで見つかることを確かめる（5.3）。禁止 API の
  名前は走査テストの中にだけ書く。
- **Consequences**: 他のテストやコードのコメントに名前を書けない（解説・spec には書ける）。段 5 の
  `new ToolLoopAgent` の走査も同じ関数に足せる形にする（段 5 の plan で決める）。

### ADR-9: 抽出スクリプト `scripts/extract-task.ts` と mise タスク `extract`

- **Context**: 段 2 の `hello` と同じ形（6.8、6.9）。
- **Decision**: `scripts/extract-task.ts` を `node --conditions=react-server scripts/extract-task.ts` で動かす mise タスク
  `extract` を足す。自由文は英語の定数（例: `"Send the quote to the client by Friday. It's urgent."`）。基準日は実行環境の
  ローカルの日付（`getFullYear` / `getMonth` / `getDate` から `YYYY-MM-DD`）。`toISOString()` は UTC で、日本時間の
  0〜9 時に前日になるので使わない（gap-analysis C7）。`explain()` は hello と同じ判定（`APICallError.statusCode` が
  `undefined` なら接続できない、404 なら未取得）に、`ExtractFailedError`（理由と違反した項目）と `ExtractConfigError`
  （項目名）を足す。hello と共有しない（スクリプトは上から読む教材。段 3 ADR-9 と同じ）。`maxRetries: 2` を明示する。
- **Consequences**: 抽出スクリプトの検査は、hello と同じく本文をテキストとして読む静的な検査だけにする（7.10）。
  6.1・6.4・6.5 と NFR の 15 秒は実装時に手動で確かめ、ここに記録する。

### ADR-10: 1 秒の NFR は `timeout` で強制する（段 3 act.md Next Actions 5）

- **Context**: 段 2 は `describe` ごとに `{ timeout: 1000 }` を付けた。段 3 はこの規約を段 4 の plan で決めるよう求めた。
- **Decision**: モックだけを使う段 4 の合格判定テストの `describe` に `{ timeout: 1000 }` を付ける。子プロセスと `mise` を
  呼ぶテストは 120 秒のまま。E2E を持つタスクは段 4 に無いので、E2E の並列数は「該当なし」とする。
- **Consequences**: 再試行のテストは `retry-after-ms: "0"` で待たない（段 2 ADR-6）。SDK がこのヘッダーを読まなくなると、
  遅く通るのではなく時間切れで落ちる。

## Risks & open questions

- ✅ Ollama の OpenAI 互換 API が `response_format: json_schema` を受け付けない可能性（I-8、ADR-7） — 解消: 実装時に
  `mise run extract` を実行し、拒否（HTTP 400 など）は起きなかった（R-1 (a)）。ADR-7 は戻さない。
- ⚠️ 実モデルが違反の応答を返す（コードフェンス、`priority` の大文字） — mitigation: 6.6 の表示で止まることを
  確かめ、解説の「改造する」で例として扱う。合否はモックで判定するので、テストには影響しない。
- ❓ `TypeValidationError.cause` が `ZodError` でない場合（SDK が Standard Schema の issue を直接渡す変更） — to resolve in:
  impl。`violations` の変換は `instanceof z.ZodError` で絞る。絞れないときは `schema-mismatch` のまま `violations` を
  `["shape"]`（応答の全体が合わない）にして、空にしない（plan の Error Handling）。
- ❓ 実装時の記録: 各合格判定テストの RED（7.8）、変異の結果と生き残りの分類（7.9）、1 件あたりの実行時間（NFR）、
  NFR の 15 秒の実測（Ollama が止まっていることを確かめる行を含むスクリプトで）。

## R-1 手動の確認（タスク 5、2026-11-29）

- 環境: HEAD `4ff78e7`。Ollama は通常の `ollama serve` と、空の `OLLAMA_MODELS` での `ollama serve` の 2 回を使った。
  前提はいずれも `pgrep -x ollama` と `curl http://localhost:11434/api/tags` で確かめた。各確認は `/tmp/t5/*.sh` の
  スクリプトで行い、前提が成り立たない側で `ABORT`（終了コード 3）になることを確かめてから本体を走らせた。
- (a) 成功（前提: `/api/tags` が allowlist の `llama3.2:3b` を返す）: `mise run extract` の 1 回目で終了コード 0。
  出力は 6 行だった（`model:` の行は allowlist のモデル ID）。
  ```
  model: <allowlist のモデル ID>
  title: Send quote to client by Friday
  priority: high
  dueDate: 2026-11-26
  inputTokens: 138
  outputTokens: 35
  ```
  `json_schema` の拒否（HTTP 400）は無く、ADR-7 は戻さない（I-8）。残り 2 回は走らせていない。
- (b) 停止時の失敗（前提: `pgrep -x ollama` が空、11434 に接続できない）: `mise run extract` が終了コード 1。
  経過 6 秒（NFR の 15 秒以内）。出力は `Could not connect to Ollama.`、起動方法、`ollama pull <allowlist のモデル>`。
  前提が成り立つとき（Ollama 起動中）は `ABORT: ollama process still running` で終了コード 3 になり、本体は走らない。
- (c) モデルなし（前提: 空の `OLLAMA_MODELS` で起動した Ollama の `/api/tags` のモデル一覧が空）: 終了コード 1。
  出力は `Ollama is running, but the model is not pulled yet. Pull it:` と `ollama pull <allowlist のモデル>`。
  前提が成り立たないとき（モデルがある状態）は `ABORT: model list not empty` 相当で止まる設計。
- (d) チャット（ADR-7 で `ollama.ts` を変えた後の確認）: `mise run dev` を起動し、`POST /api/chat` に 1 通送った。
  ストリームが `start` → `text-delta`（`Hello`、`!`）→ `finish`（`finishReason: stop`）→ `[DONE]` で終わった。
  ブラウザの画面は開いていない。確認後に dev サーバーを止めた。
- 日付: 2026-11-29。ログは `/tmp/t5/` にある（スクラッチ）。
