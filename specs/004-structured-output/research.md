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
  `mise run extract` が 1 回目で成功し、allowlist の `ollama` のモデルの応答が `TASK_SCHEMA` に合う値になった。`json_schema` が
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
- ✅ 実装時の記録（済み）: 各合格判定テストの RED（7.8）は R-2、変異の結果と生き残りの分類（7.9）は R-3、NFR の
  15 秒の実測は R-1 (b)（6 秒）に記録した。1 件あたりの実行時間（NFR）の最終の数値は R-4（タスク 8.2）に記録した（モックだけの最大 18.9 ms）。

## R-1 手動の確認（タスク 5、2026-11-29）

- 環境: HEAD `4ff78e7`。Ollama は通常の `ollama serve` と、空の `OLLAMA_MODELS` での `ollama serve` の 2 回を使った。
  前提はいずれも `pgrep -x ollama` と `curl http://localhost:11434/api/tags` で確かめた。各確認は `/tmp/t5/*.sh` の
  スクリプトで行い、前提が成り立たない側で `ABORT`（終了コード 3）になることを確かめてから本体を走らせた。
- (a) 成功（前提: `/api/tags` が allowlist の `ollama` のモデルを返す）: `mise run extract` の 1 回目で終了コード 0。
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

## R-2 RED と GREEN（タスク 8.1、2026-11-29）

各 major タスクの Implementation Notes（`tasks.md`）と `pdca/do.md` にある RED の失敗のメッセージ（7.8）と、いまの木
（HEAD `9a12a23` + このタスクの 2 ファイル）で GREEN を確かめたコマンド。GREEN の件数は 2026-11-29 に
このタスクで走らせ直した値で、当時の件数（Notes に書いたもの）とはタスクごとに増えている。

| タスク | RED の失敗のメッセージ | GREEN のコマンドと結果 |
|--------|------------------------|------------------------|
| 1 禁止 API の走査 | 禁止 API の名前を含まない fixture で `expected [] to deeply equal [ { …(3) }, { …(3) } ]`（読み込みの ENOENT ではなく、`Finding` の配列の不一致）。コメントの 3 行を足す前に `expected [ { …(3) }, { …(3) } ] to deeply equal [ …(5) ]`、行内の `/* … */` を足す前に `expected [ …(5) ] to deeply equal [ …(6) ]` | `pnpm exec vitest run tests/unit/forbidden-apis.test.ts tests/unit/chat-contract.test.ts` → 2 files、136 passed（走査 4 + 唯一の定義の走査 132） |
| 2.1 成功の経路 | 2 ファイルとも `Cannot find package '@/lib/ai/extract-task'`（0 件を収集） | `pnpm exec vitest run tests/unit/extract-task.test.ts tests/unit/extract-task-contract.test.ts` → 2 files、101 passed（現在の木の総数。2.1 の時点は 25 件） |
| 2.2 設定の拒否 | `Tests 25 failed \| 18 passed (43)`。`The instanceof assertion needs a constructor but undefined was given`（`ExtractConfigError` が未 export）と、不正な設定が通ったときの `extractTask resolved with {"task":{…},"usage":{…}}` | 上と同じコマンド（101 passed） |
| 2.3 スキーマ違反 | `Tests 26 failed \| 48 passed (74)`。`The instanceof assertion needs a constructor but undefined was given`（`ExtractFailedError` が未 export） | 上と同じコマンド（101 passed） |
| 2.4 呼び出しの失敗 | `8 failed \| 78 passed (86)`。`expected AI_RetryError: Failed after N attempts … to be an instance of CallFailedError`（N = 2、3、4）、`expected AI_APICallError: busy … to be an instance of CallFailedError`、`expected AI_APICallError: denied … to be an instance of CallFailedError`、3.5 は `expected [] to strictly equal [ [Function CallFailedError] ]` | `pnpm exec vitest run tests/unit/extract-task.test.ts tests/unit/llm-call-basics.test.ts tests/unit/llm-call-basics-contract.test.ts` → 3 files、163 passed（段 2 のテストが緑のまま） |
| 3 Ollama の設定 | `expected false to be true`（`createOllamaModel()` の `supportsStructuredOutputs` が既定の `false`）。`Tests 1 failed \| 14 passed (15)` | `pnpm exec vitest run tests/unit/extract-task-contract.test.ts tests/unit/chat-contract.test.ts tests/unit/chat-stream.test.ts tests/unit/chat-roundtrip.test.ts` → 4 files、175 passed（9.4: 段 3 のチャットのテストが緑のまま） |
| 4 スクリプトと mise タスク | `16 failed \| 70 passed (86)`。14 件が `ENOENT … scripts/extract-task.ts`、2 件が `mise.toml must define [tasks.extract]` と空の `description` | `pnpm exec vitest run tests/unit/extract-task-script.test.ts` → 1 file、86 passed |
| 5 Ollama での手動の確認 | N/A（コードもテストも変えない手動の確認）。PROVE に当たるのは、前提が成り立たない側で `ABORT`（終了コード 3）になること（R-1） | R-1 の (a)〜(d) |
| 6 解説、7.1 `AGENTS.md`・`README.md`、7.2 steering | 散文のタスクで、新しいテストを足さない。6 は仮のスタブで RED（`docs-structure.test.ts` が 2 件失敗）、解説を書いて 16/16 緑。見出しの入れ替えとテストのパスの書き換えで失敗することを確かめた（PROVE）。7.1 は古い表記の grep（更新前に該当、更新後に 0 件）、7.2 は `ls` と主張の grep で確かめた。結果は各タスクの Implementation Notes | 6: `docs-structure.test.ts` と `check:model-ids`。7.1・7.2: 完了条件の grep と `ls`。最終の確認はタスク 8.2 の R-4 |
| 8.1 非空虚（このタスク） | 下の R-3 の 1 件（fixture の 13・14 行目）: 足す前は変異 P1・P1b・P1c が生き残り、足したあとは 3 件とも `AssertionError: expected [ { …(3) }, … ] to deeply equal [ { …(3) }, … ]` で失敗する | `pnpm exec vitest run tests/unit/forbidden-apis.test.ts tests/unit/chat-contract.test.ts` → 136 passed |

段 4 の 4 ファイルの合計は 191 件（`extract-task.test.ts` 86、`extract-task-contract.test.ts` 15、
`extract-task-script.test.ts` 86、`forbidden-apis.test.ts` 4）で、いずれも変異のない木で全件 GREEN。

## R-3 非空虚（変異、タスク 8.1、2026-11-29）

### 方法

- 起点は HEAD `9a12a23`。変異は `/tmp/fleet-8-1/mutate.py`（スクラッチ。コミットしない）が 1 件ずつ行った。1 か所の文字列を
  完全一致で 1 回だけ置き換え（出現が 1 回でなければ中止）、段 4 の 4 ファイル（X11 だけは唯一の定義の走査
  `chat-contract.test.ts` も）を `vitest run` で走らせ、`finally` でファイルをバイト単位で戻して sha256 を元と比べた。
  全件で変異は適用され、全件で戻った。
- 走査は 3 回。1 回目は 107 件で、生き残りは Q5d・V1c・P1。P1（単語の境界）の生き残りを調べて P1b・P1c（片側だけの
  境界）を足すと、これも生き残った（下の「閉じた生き残り」）。fixture に 2 行足して全体を走査し直し、その後に V5d・V5e・
  V5f・X14 を足して最後の走査をした。**下の表は最後の走査（114 件、足したテストに対するもの）で、110 件が失敗、4 件が
  生き残り**。生き残りの 4 件はすべて (b)（等価・二重の防御）で、(c) は 0 件。
- 戻したあとの確認: `git diff --exit-code -- src scripts mise.toml tests/unit/extract-task.test.ts
  tests/unit/extract-task-contract.test.ts tests/unit/extract-task-script.test.ts` が 0（終了コード 0）。
  `git hash-object src/lib/ai/extract-task.ts` は HEAD の blob `f95c65d` と同じ。変わったのは、(a) で足した
  `tests/unit/forbidden-apis.test.ts` と `tests/fixtures/forbidden-apis/uses-forbidden-api.txt` だけ。
- 「結果」の列の件数は、その変異で失敗した段 4 のテストの数。「最初に落ちたテスト」と「メッセージ」は、レポーターが
  最初に報告した 1 件で、スタックは省いた。メッセージは 2 行以内に縮めてある。

### タスクの一覧との対応

| `tasks.md` の変異 | ID |
|-------------------|----|
| スキーマ: `z.strictObject` → `z.object`、`regex(/\S/)` を外す、`z.iso.date()` を形だけの正規表現に、`.nullable()` → `.nullish()`、`z.enum` → `z.string()` | S1、S2、S3・S3b・S3c、S4、S5 |
| 分類: 理由の入れ替え、`toCallFailedError` を先にする、重複の除去・並びの固定を外す、`NoOutputGeneratedError` の判定を外す・`result.output` を `try` の外で読む | C1・C1b・C1c、C2、C3b・C3a・C3c、C4、C5 |
| 漏えい: メッセージに `text`・issue の `message` を入れる、`cause` に SDK のエラーを持たせる | L1・L4・L5、L2、L3a・L3b |
| 生成要求: 自由文を system 文に、基準日を外す・`new Date()`、`config` の展開、既定の `maxRetries` を 0、SDK の結果をそのまま返す・usage を 0 で埋める | Q1、Q2a・Q2b、Q3、Q4・Q4b、Q5a〜Q5e |
| 設定: 3 項目の検証を 1 つずつ外す、メッセージに値を入れる、設定エラーの `cause`（タスク 2.2 の修正が加えた項目） | V1・V2・V3、V4a〜V4c、V5a〜V5f |
| 契約: `import "server-only"` を外す、`supportsStructuredOutputs` を外す、`TASK_FIELDS` から項目を外す | K1、K2・K2b、K3・K3b |
| スクリプトと設定: `process.env`、`error.message`、`toISOString`、`verify` の依存に `extract` | X1、X2、X3、T1 |
| 走査: 単語の境界、`src` を外す、接頭辞を `tests/` に広げる、fixture を消す | P1・P1b・P1c、P2a、P3、P4 |

上の対応にない変異は、同じ要件の別の壊し方（分岐・並び・値の組み合わせ）を足したもの。

### 変異の結果（最後の走査、114 件）

### スキーマ（2.4〜2.8）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| S1 | `z.strictObject` -> `z.object` | 2.6 | 失敗 3 件（extract-task） | `rejects a reply with a key besides the three, whatever its value (2.6)` | `Error: extractTask resolved with {"task":{"title":"Send the quarterly report","priority":"high","dueDate":"2026-12-04"},"usage":{"inputTokens":3,"out…` |
| S2 | remove `.regex(/\S/)` from title | 2.7 | 失敗 4 件（extract-task） | `rejects a title that is only spaces (2.7)` | `Error: extractTask resolved with {"task":{"title":"   ","priority":"high","dueDate":"2026-12-04"},"usage":{"inputTokens":3,"outputTokens":5}}` |
| S3 | dueDate checked by a shape-only regex (shared date rule kept for referenceDate) | 2.8 | 失敗 4 件（extract-task） | `rejects the dueDate 2026-02-30 (2.8)` | `Error: extractTask resolved with {"task":{"title":"Send the quarterly report","priority":"high","dueDate":"2026-02-30"},"usage":{"inputTokens":3,"out…` |
| S3b | `CALENDAR_DATE` = shape-only regex (dueDate and referenceDate) | 2.8, 4.2 | 失敗 12 件（extract-task） | `rejects referenceDate with a day that does not exist in the month (4.2)` | `Error: extractTask resolved with {"task":{"title":"Send the quarterly report","priority":"high","dueDate":"2026-12-04"},"usage":{"inputTokens":3,"out…` |
| S3c | `CALENDAR_DATE` = `z.string()` (the 2.1 survivor) | 2.8 | 失敗 20 件（extract-task） | `rejects referenceDate with a month and day without zero padding (4.2)` | `Error: extractTask resolved with {"task":{"title":"Send the quarterly report","priority":"high","dueDate":"2026-12-04"},"usage":{"inputTokens":3,"out…` |
| S4 | `.nullable()` -> `.nullish()` | 2.4 | 失敗 2 件（extract-task） | `asks for JSON that follows the task schema (1.4)` | `AssertionError: expected [ 'priority', 'title' ] to deeply equal [ 'dueDate', 'priority', 'title' ]` |
| S5 | `z.enum(TASK_PRIORITIES)` -> `z.string()` | 2.5 | 失敗 10 件（extract-task） | `asks for JSON that follows the task schema (1.4)` | `ZodError: Invalid input: expected array, received undefined (path: enum)` |
| S5b | `TASK_PRIORITIES` without `medium` | 2.5 | 失敗 3 件（contract+extract-task） | `lists the fields in TASK_FIELDS in the order of the schema` | `AssertionError: expected [ 'low', 'high' ] to deeply equal [ 'low', 'medium', 'high' ]` |
| S6 | dueDate not nullable | 2.4 | 失敗 3 件（contract+extract-task） | `accepts a call that leaves maxRetries out (1.2)` | `ExtractFailedError: The model's reply did not match the task schema: dueDate` |

### 分類（3.1〜3.5、3.7、ADR-3）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| C1 | swap `unparsable` and `schema-mismatch` | 3.1, 3.2 | 失敗 26 件（extract-task） | `accepts dueDate null and rejects a reply without the dueDate key (2.4)` | `AssertionError: expected ExtractFailedError: The model's reply cou… { …(2) } to match object { name: 'ExtractFailedError', …(1) } // (1 matching prop…` |
| C1b | every `NoObjectGeneratedError` is `unparsable` | 3.2 | 失敗 23 件（extract-task） | `accepts dueDate null and rejects a reply without the dueDate key (2.4)` | `AssertionError: expected ExtractFailedError: The model's reply cou… { …(2) } to match object { name: 'ExtractFailedError', …(1) } // (1 matching prop…` |
| C1c | every `NoObjectGeneratedError` is `schema-mismatch` (`shape`) | 3.1 | 失敗 22 件（extract-task） | `accepts dueDate null and rejects a reply without the dueDate key (2.4)` | `AssertionError: expected [ 'shape' ] to strictly equal [ 'dueDate' ]` |
| C2 | `toCallFailedError` before the `NoObjectGeneratedError` check | ADR-3, 3.3 | 失敗 31 件（extract-task） | `accepts dueDate null and rejects a reply without the dueDate key (2.4)` | `AssertionError: expected CallFailedError: The model call failed af… { …(2) } to be an instance of ExtractFailedError` |
| C3a | violations in issue order (fixed order removed) | 3.4 | 失敗 1 件（extract-task） | `removes duplicate violations and sorts them whatever order the issues come in (3.4)` | `AssertionError: expected [ 'shape', 'extra-field', …(3) ] to strictly equal [ Array(5) ]` |
| C3b | violations not de-duplicated (order kept) | 3.4 | 失敗 1 件（extract-task） | `removes duplicate violations and sorts them whatever order the issues come in (3.4)` | `AssertionError: expected [ Array(8) ] to strictly equal [ Array(5) ]` |
| C3c | `VIOLATION_ORDER` reversed | 3.4 | 失敗 3 件（extract-task） | `lists several violations once each, in the order title, priority, dueDate, extra-field (3.2, 3.4)` | `AssertionError: expected [ 'extra-field', 'title', …(2) ] to strictly equal [ Array(4) ]` |
| C3d | `unrecognized_keys` mapped to `shape` | 3.4 | 失敗 4 件（extract-task） | `rejects a reply with a key besides the three, whatever its value (2.6)` | `AssertionError: expected [ 'shape' ] to strictly equal [ 'extra-field' ]` |
| C3e | non-ZodError cause gives `[]` instead of `["shape"]` | 3.4 | 失敗 1 件（extract-task） | `calls a validation cause that is not a ZodError a mismatch of the shape (3.4)` | `AssertionError: expected [] to strictly equal [ 'shape' ]` |
| C4 | remove the `NoOutputGeneratedError` check | 3.1, I-2b | 失敗 2 件（extract-task） | `calls an empty reply that finished with length unparsable, after one request (3.1)` | `AssertionError: expected CallFailedError: The model call failed af… { …(2) } to be an instance of ExtractFailedError` |
| C5 | read `result.output` outside the `try` | 3.1, I-2b | 失敗 2 件（extract-task） | `calls an empty reply that finished with length unparsable, after one request (3.1)` | `AssertionError: expected AI_NoOutputGeneratedError: No output gene… to be an instance of ExtractFailedError` |
| C6 | a second request after a violation (a repair retry) | 3.3, 7.4 | 失敗 27 件（extract-task） | `accepts dueDate null and rejects a reply without the dueDate key (2.4)` | `AssertionError: expected [ { …(16) }, { …(16) } ] to have a length of 1 but got 2` |
| C7 | `ExtractConfigError extends ExtractFailedError` | 3.5 | 失敗 2 件（extract-task） | `writes the message as '<field> must be <requirement>' and leaves the value and the text out (4.4)` | `AssertionError: expected 'The model\'s reply did not match the …' to match /^text must be [A-Za-z0-9][^\r\n\t]*$/` |
| C8 | `toCallFailedError` ignores the SDK reason (swapped) | 3.7 | 失敗 4 件（extract-task） | `stops after maxRetries + 1 requests of 503 with retries-exhausted, maxRetries 1 (3.7, 7.5)` | `AssertionError: expected CallFailedError: The model call failed af… { …(2) } to match object { name: 'CallFailedError', …(2) }` |

### 漏えい（3.6、ADR-4）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| L1 | message of `unparsable` carries `NoObjectGeneratedError.text` | 3.6, ADR-4 | 失敗 2 件（extract-task） | `keeps the text, the reply, the extra key, the values and the system text out of the error (3.6)` | `AssertionError: the unparsable error: expected 'unparsable: VALUE-MARKER-91ab {"title…' not to contain 'EXTRA-FIELD-MARKER-5c2e'` |
| L2 | violations carry the issue `message` (names the extra key) | 3.6, ADR-4 | 失敗 22 件（extract-task） | `accepts dueDate null and rejects a reply without the dueDate key (2.4)` | `AssertionError: expected [ 'dueDate', …(1) ] to strictly equal [ 'dueDate' ]` |
| L3a | `cause` = the SDK error on `schema-mismatch` | 3.6, ADR-4 | 失敗 1 件（extract-task） | `keeps the text, the reply, the extra key, the values and the system text out of the error (3.6)` | `AssertionError: cause of the schema-mismatch error: expected AI_NoObjectGeneratedError: No object gene… { …(4) } to be undefined` |
| L3b | `cause` = the SDK error on `unparsable` | 3.6, ADR-4 | 失敗 1 件（extract-task） | `keeps the text, the reply, the extra key, the values and the system text out of the error (3.6)` | `AssertionError: cause of the unparsable error: expected AI_NoObjectGeneratedError: No object gene… { …(4) } to be undefined` |
| L4 | message of `schema-mismatch` carries `TypeValidationError.value` | 3.6 | 失敗 2 件（extract-task） | `keeps the text, the reply, the extra key, the values and the system text out of the error (3.6)` | `AssertionError: the schema-mismatch error: expected 'mismatch: {"title":"Send the quarterl…' not to contain 'EXTRA-FIELD-MARKER-5c2e'` |
| L5 | message of `schema-mismatch` carries the SDK error message | 3.6 | 失敗 2 件（extract-task） | `keeps the text, the reply, the extra key, the values and the system text out of the error (3.6)` | `AssertionError: the schema-mismatch error: expected 'mismatch: [\n  {\n    "code": "invali…' not to contain 'EXTRA-FIELD-MARKER-5c2e'` |

### 生成要求と結果（1.2、1.4〜1.8、2.1〜2.3）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| Q1 | free text appended to the system text | 1.5 | 失敗 2 件（contract+extract-task） | `passes Output.object({ schema: TASK_SCHEMA }) as the output of generateText` | `AssertionError: expected '// Stage 4: structured output. One ge…' to match /\bgenerateText\(\s*\{[^}]*?\boutput:…/s` |
| Q2a | reference date removed from the system text | 1.6 | 失敗 5 件（extract-task） | `puts the reference date and the three field names in the system message, not the free text (1.5, 1.…` | `AssertionError: expected 'Extract exactly one task from the use…' to contain '2026-12-04'` |
| Q2b | `new Date()` instead of the reference date | 1.7 | 失敗 6 件（extract-task） | `puts the reference date and the three field names in the system message, not the free text (1.5, 1.…` | `AssertionError: expected 'Extract exactly one task from the use…' to contain '2026-12-04'` |
| Q2c | system text without the `dueDate` field name | 1.5 | 失敗 1 件（extract-task） | `puts the reference date and the three field names in the system message, not the free text (1.5, 1.…` | `AssertionError: system text must name dueDate: expected 'Extract exactly one task from the use…' to contain 'dueDate'` |
| Q3 | `...config` spread into `generateText` | 1.2 | 失敗 1 件（extract-task） | `does not forward keys that are not settings, even when the type is widened (1.2)` | `AssertionError: expected 0.9 to be undefined` |
| Q4 | default `maxRetries` 0 | 1.8 | 失敗 2 件（extract-task） | `reports a schema mismatch that follows a retried 503, after two requests (3.3, ADR-6)` | `AssertionError: expected CallFailedError: The model call failed af… { …(2) } to be an instance of ExtractFailedError` |
| Q4b | `maxRetries` ignored (always the default) | 1.2 | 失敗 5 件（extract-task） | `accepts maxRetries 0 and hands it to the SDK: 1 request(s) when every call fails (4.3)` | `AssertionError: expected [ { …(16) }, { …(16) }, { …(16) } ] to have a length of 1 but got 3` |
| Q5a | return the SDK result as it is | 2.3 | 失敗 10 件（contract+extract-task） | `accepts a call that leaves maxRetries out (1.2)` | `TypeError: Cannot read properties of undefined (reading 'priority')` |
| Q5b | return the SDK `usage` object | 2.3 | 失敗 2 件（extract-task） | `returns the reported token counts as they are (2.2)` | `AssertionError: expected { inputTokens: 17, …(4) } to strictly equal { inputTokens: 17, outputTokens: 29 }` |
| Q5c | usage filled with 0 when not reported | 2.2 | 失敗 1 件（extract-task） | `returns undefined, not 0, for a count the model did not report (2.2)` | `AssertionError: expected +0 to be undefined` |
| Q5d | `task` = the SDK `output` object (not rebuilt) | 2.3 | **生き残り** | （なし。191 件が緑） | |
| Q6 | `title.trim()` in the result | 2.1 | 失敗 1 件（extract-task） | `returns title, priority and dueDate as the model gave them, spaces included (2.1)` | `AssertionError: expected { title: 'Send the report', …(2) } to strictly equal { title: '  Send the report  ', …(2) }` |
| Q7 | tools offered in the request | 1.4 | 失敗 2 件（contract+extract-task） | `passes Output.object({ schema: TASK_SCHEMA }) as the output of generateText` | `AssertionError: expected '// Stage 4: structured output. One ge…' to match /\bgenerateText\(\s*\{[^}]*?\boutput:…/s` |
| Q8 | no `output` (no `Output.object`) | 1.4, 5.5 | 失敗 36 件（contract+extract-task） | `accepts a call that leaves maxRetries out (1.2)` | `AssertionError: expected undefined to be 'low' // Object.is equality` |
| Q9 | free text sent as a second user message | 1.5 | 失敗 2 件（contract+extract-task） | `passes Output.object({ schema: TASK_SCHEMA }) as the output of generateText` | `AssertionError: expected '// Stage 4: structured output. One ge…' to match /\bgenerateText\(\s*\{[^}]*?\boutput:…/s` |
| Q5e | `task` = the SDK `output`, with a schema transform that gives it a non-plain prototype | 2.3 | 失敗 2 件（contract+extract-task） | `lists the fields in TASK_FIELDS in the order of the schema` | `TypeError: Cannot convert undefined or null to object` |

### 設定（4.1〜4.4、7.5）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| V1 | remove the `text` check | 4.1 | 失敗 11 件（extract-task） | `rejects text that is an empty string (4.1)` | `Error: extractTask resolved with {"task":{"title":"Send the quarterly report","priority":"high","dueDate":"2026-12-04"},"usage":{"inputTokens":3,"out…` |
| V1b | `text` rejected only when `""` | 4.1 | 失敗 10 件（extract-task） | `rejects text that is one space (4.1)` | `Error: extractTask resolved with {"task":{"title":"Send the quarterly report","priority":"high","dueDate":"2026-12-04"},"usage":{"inputTokens":3,"out…` |
| V1c | `text` check as `.trim() === ""` (expected equivalent) | 4.1 | **生き残り** | （なし。191 件が緑） | |
| V2 | remove the `referenceDate` check | 4.2 | 失敗 14 件（extract-task） | `rejects referenceDate with a month and day without zero padding (4.2)` | `Error: extractTask resolved with {"task":{"title":"Send the quarterly report","priority":"high","dueDate":"2026-12-04"},"usage":{"inputTokens":3,"out…` |
| V2b | `referenceDate` checked by a shape-only regex | 4.2 | 失敗 8 件（extract-task） | `rejects referenceDate with a day that does not exist in the month (4.2)` | `Error: extractTask resolved with {"task":{"title":"Send the quarterly report","priority":"high","dueDate":"2026-12-04"},"usage":{"inputTokens":3,"out…` |
| V3 | remove the `maxRetries` check | 4.3 | 失敗 8 件（extract-task） | `rejects maxRetries -1 (4.3)` | `AssertionError: expected CallFailedError: The model call failed af… { …(2) } to be an instance of ExtractConfigError` |
| V3b | `maxRetries` without the integer check | 4.3 | 失敗 3 件（extract-task） | `rejects maxRetries 1.5 (4.3)` | `AssertionError: expected CallFailedError: The model call failed af… { …(2) } to be an instance of ExtractConfigError` |
| V3c | `maxRetries` `>= 0` -> `> 0` (0 rejected) | 4.3 | 失敗 3 件（extract-task） | `accepts maxRetries 0 and hands it to the SDK: 1 request(s) when every call fails (4.3)` | `AssertionError: expected [] to have a length of 1 but got +0` |
| V3d | `maxRetries` `>= 0` -> `>= -1` | 4.3 | 失敗 4 件（extract-task） | `rejects maxRetries -1 (4.3)` | `AssertionError: expected CallFailedError: The model call failed af… { …(2) } to be an instance of ExtractConfigError` |
| V4a | message of the `text` error carries the text | 4.4 | 失敗 1 件（extract-task） | `writes the message as '<field> must be <requirement>' and leaves the value and the text out (4.4)` | `AssertionError: messages of text: ["text must be a string with a character that is not whitespace, not \"\"","text must be a string with a character …` |
| V4b | message of the `referenceDate` error carries the value | 4.4 | 失敗 1 件（extract-task） | `writes the message as '<field> must be <requirement>' and leaves the value and the text out (4.4)` | `AssertionError: messages of referenceDate: ["referenceDate must be a real calendar date written as YYYY-MM-DD, not 2026-2-3","referenceDate must be a…` |
| V4c | message of the `maxRetries` error carries the value | 4.4 | 失敗 1 件（extract-task） | `writes the message as '<field> must be <requirement>' and leaves the value and the text out (4.4)` | `AssertionError: messages of maxRetries: ["maxRetries must be an integer of 0 or more, not -1","maxRetries must be an integer of 0 or more, not 1.5","…` |
| V5a | `cause: config` on the `text` error | 4.4 | 失敗 1 件（extract-task） | `keeps the text out of the error's properties, not only the message, and has no cause (4.4)` | `AssertionError: cause of the text error: expected { text: ' \n\t', …(1) } to be undefined` |
| V5b | `cause: config` on the `referenceDate` error | 4.4 | 失敗 1 件（extract-task） | `keeps the text out of the error's properties, not only the message, and has no cause (4.4)` | `AssertionError: cause of the referenceDate error: expected { …(2) } to be undefined` |
| V5c | `cause: config` on the `maxRetries` error | 4.4 | 失敗 1 件（extract-task） | `keeps the text out of the error's properties, not only the message, and has no cause (4.4)` | `AssertionError: cause of the maxRetries error: expected { …(3) } to be undefined` |
| V6 | wrong `field` on the `referenceDate` error | 4.2 | 失敗 14 件（extract-task） | `rejects referenceDate with a month and day without zero padding (4.2)` | `AssertionError: expected ExtractConfigError: text must be a real c… { field: '…' } to match object { name: 'ExtractConfigError', …(1) }` |
| V7 | order of checks: `referenceDate` before `text` | 4.1-4.3 | 失敗 1 件（extract-task） | `names the first invalid setting in the order text, referenceDate, maxRetries (4.1 to 4.3)` | `AssertionError: expected ExtractConfigError: referenceDate must be… { field: '…' } to match object { name: 'ExtractConfigError', …(1) }` |
| V8 | validation after the model call (config checked too late) | 7.5 | 失敗 27 件（extract-task） | `rejects text that is an empty string (4.1)` | `AssertionError: expected CallFailedError: The model call failed af… { …(2) } to be an instance of ExtractConfigError` |
| V5d | the text copied onto the `referenceDate` error as a property (not `cause`) | 4.4 | 失敗 1 件（extract-task） | `keeps the text out of the error's properties, not only the message, and has no cause (4.4)` | `AssertionError: the inspected referenceDate error: expected 'ExtractConfigError: referenceDate mus…' not to contain 'TEXT-BODY-MARKER-77d1'` |
| V5e | the text copied into a `Map` on the `maxRetries` error | 4.4 | 失敗 1 件（extract-task） | `keeps the text out of the error's properties, not only the message, and has no cause (4.4)` | `AssertionError: the inspected maxRetries error: expected 'ExtractConfigError: maxRetries must b…' not to contain 'TEXT-BODY-MARKER-77d1'` |
| V5f | the (blank) text copied onto the `text` error as a property (limit noted in task 2.2) | 4.4 | **生き残り** | （なし。191 件が緑） | |

### 契約（1.1、1.9、2.9、6.1、plan C3）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| K1 | remove `import "server-only"` | 1.9 | 失敗 2 件（contract） | `imports only server-only, ai, zod and ./basics.ts` | `AssertionError: expected [ './basics.ts', 'ai', 'zod' ] to deeply equal [ './basics.ts', 'ai', …(2) ]` |
| K2 | remove `supportsStructuredOutputs: true` | 6.1 | 失敗 1 件（contract） | `has supportsStructuredOutputs set to true, so that responseFormat reaches Ollama with its schema` | `AssertionError: expected false to be true // Object.is equality` |
| K2b | `supportsStructuredOutputs: false` | 6.1 | 失敗 1 件（contract） | `has supportsStructuredOutputs set to true, so that responseFormat reaches Ollama with its schema` | `AssertionError: expected false to be true // Object.is equality` |
| K3 | drop `dueDate` from `TASK_FIELDS` | C3 | 失敗 9 件（contract+extract-task） | `lists the fields in TASK_FIELDS in the order of the schema` | `AssertionError: expected [ 'title', 'priority' ] to deeply equal [ 'title', 'priority', 'dueDate' ]` |
| K3b | reorder `TASK_FIELDS` | C3 | 失敗 3 件（contract+extract-task） | `lists the fields in TASK_FIELDS in the order of the schema` | `AssertionError: expected [ 'priority', 'title', 'dueDate' ] to deeply equal [ 'title', 'priority', 'dueDate' ]` |
| K4 | `Task` as a separate interface | 2.9 | 失敗 1 件（contract） | `declares Task only as z.infer of TASK_SCHEMA, with no interface or field list of its own` | `AssertionError: extract-task.ts must declare 'export type Task = ...;': expected null not to be null` |
| K5 | import `./ollama.ts` in `extract-task.ts` | 1.1 | 失敗 2 件（contract） | `imports only server-only, ai, zod and ./basics.ts` | `AssertionError: expected [ './basics.ts', './ollama.ts', …(3) ] to deeply equal [ './basics.ts', 'ai', …(2) ]` |
| K6 | import the provider package in `extract-task.ts` | 1.1 | 失敗 2 件（contract） | `imports only server-only, ai, zod and ./basics.ts` | `AssertionError: expected [ './basics.ts', …(4) ] to deeply equal [ './basics.ts', 'ai', …(2) ]` |

### スクリプト（6.2〜6.7）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| X1 | script reads `process.env` | 6.7 | 失敗 2 件（script） | `reads no environment variable (6.7)` | `AssertionError: expected [ Array(1) ] to not include 'process used other than process.exitC…'` |
| X2 | script prints `error.message` | 6.7 | 失敗 3 件（script） | `names the setting of an ExtractConfigError, and only the name of any other error (6.4, 6.5)` | `AssertionError: expected 'return 'Unexpected error: ${error ins…' to match /\berror\.name\b/` |
| X3 | `toISOString` for the reference date | 6.2 | 失敗 1 件（script） | `builds the reference date from the local date parts, not from toISOString (6.2)` | `AssertionError: expected '\n\n\n\n\nimport { APICallError } fro…' to match /\.getFullYear\(\)/` |
| X4 | script prints the error object | 6.7 | 失敗 2 件（script） | `prints a failure to standard error only through explain(error), and exits with 1 (6.4, 6.5, 6.6)` | `AssertionError: expected '{\n  console.error(error);\n  process…' to match /console\.error\(explain\(error\)\);/` |
| X4b | script prints `error.cause` | 6.7 | 失敗 3 件（script） | `names the setting of an ExtractConfigError, and only the name of any other error (6.4, 6.5)` | `AssertionError: expected 'return 'Unexpected error: ${error ins…' not to match /\.(message¦cause¦stack)\b/` |
| X5 | script reads `process.argv` for the sentence | 6.2 | 失敗 3 件（script） | `holds the sentence as one string constant and reads no command-line argument (6.2)` | `AssertionError: one const TEXT = '...': Target cannot be null or undefined.` |
| X6 | remove `maxRetries: 2` | 6.2 | 失敗 1 件（script） | `calls extractTask once, with the sentence, a reference date, and maxRetries: 2 (6.2)` | `AssertionError: expected '(model, {\n    text: TEXT,\n    refer…' to match /\bmaxRetries:\s*2\b/` |
| X7a | 404 branch removed | 6.5 | 失敗 2 件（script） | `tells how to pull the model when Ollama answers 404 (6.5)` | `AssertionError: the statusCode === 404 branch must be found: expected undefined to be defined` |
| X7b | connection-failure branch removed | 6.4 | 失敗 2 件（script） | `tells how to start Ollama and pull the model when the connection fails (6.4)` | `AssertionError: the statusCode === undefined branch must be found: expected undefined to be defined` |
| X8 | violations not printed | 6.6 | 失敗 1 件（script） | `shows the reason, and for schema-mismatch the violations, of an ExtractFailedError (6.6)` | `AssertionError: expected '{\n    \n    if (error.reason === "sc…' to match /\berror\.violations\b/` |
| X9 | `ExtractConfigError` prints the message, not the field | 6.4 | 失敗 3 件（script） | `names the setting of an ExtractConfigError, and only the name of any other error (6.4, 6.5)` | `AssertionError: expected '{\n    return 'A setting is invalid: …' to match /\berror\.field\b/` |
| X10 | no reason printed for `schema-mismatch` (branch removed) | 6.6 | 失敗 2 件（script） | `shows the reason, and for schema-mismatch the violations, of an ExtractFailedError (6.6)` | `AssertionError: expected '{\n    \n    if (false) {\n      retu…' to contain '"schema-mismatch"'` |
| X11 | script builds the provider itself | 6.3 | 失敗 2 件（chat-contract+script） | `keeps the address and the model factory out of every other file in src, scripts and tests` | `AssertionError: expected [ …(2) ] to deeply equal []` |
| X12 | `dueDate` line not printed | plan C6 | 失敗 1 件（script） | `prints the six lines of a success, in order, and does not set an exit code (plan C6)` | `AssertionError: expected [ 'model', 'title', 'priority', …(2) ] to deeply equal [ 'model', 'title', 'priority', …(3) ]` |
| X13 | script drops `OLLAMA_MODEL_ID` from the pull command (literal id) | 6.3 | 失敗 1 件（script） | `tells how to start Ollama and pull the model when the connection fails (6.4)` | `AssertionError: expected '\n\n\n\n\nimport { APICallError } fro…' to match /const PULL_COMMAND = 'ollama pull \$\…/` |
| X14 | an unrelated extra string constant is added to the script (earlier survivor of task 4) | 6.2 | **生き残り** | （なし。191 件が緑） | |

### mise.toml（6.8、6.9）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| T1 | `verify` depends on `extract` | 6.9 | 失敗 1 件（script） | `is not reached from the verify task (6.9)` | `AssertionError: expected [ 'check', 'typecheck', …(5) ] to not include 'extract'` |
| T2 | `security` depends on `extract` | 6.9 | 失敗 1 件（script） | `is not reached from the security task (6.9)` | `AssertionError: expected [ 'security:osv', …(2) ] to not include 'extract'` |
| T3 | `extract` run without `--conditions=react-server` | 6.8 | 失敗 1 件（script） | `runs one command, 'node --conditions=react-server scripts/extract-task.ts' (6.8)` | `AssertionError: expected [ 'node scripts/extract-task.ts' ] to deeply equal [ Array(1) ]` |
| T4 | `extract` has an empty description | 6.8 | 失敗 1 件（script） | `has a description (6.8)` | `AssertionError: expected '' not to be '' // Object.is equality` |

### 走査（5.1〜5.3）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| P0a | a forbidden name in a comment of `src/` | 5.1, 5.2 | 失敗 1 件（forbidden-apis） | `finds none in src, scripts and tests, comments included` | `AssertionError: Forbidden API found (use Output.object instead): // src/lib/ai/extract-task.ts:1 generateObject: expected [ { …(3) } ] to deeply equa…` |
| P0b | a forbidden name in a comment of `scripts/` | 5.1 | 失敗 1 件（forbidden-apis） | `finds none in src, scripts and tests, comments included` | `AssertionError: Forbidden API found (use Output.object instead): // scripts/extract-task.ts:1 streamObject: expected [ { …(3) } ] to deeply equal []` |
| P0c | a forbidden name in a comment of `tests/` | 5.1 | 失敗 1 件（forbidden-apis） | `finds none in src, scripts and tests, comments included` | `AssertionError: Forbidden API found (use Output.object instead): // tests/unit/extract-task-contract.test.ts:52 generateObject: expected [ { …(3) } ]…` |
| P1 | word boundaries removed from the pattern（fixture の 13・14 行目を足す前は生き残り） | 5.1 | 失敗 1 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [ { …(3) }, { …(3) }, { …(3) }, …(7) ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |
| P2a | `src` removed from the scanned directories | 5.1 | 失敗 1 件（forbidden-apis） | `reads a known file in each of src, scripts and tests, and skips only itself and the fixtures` | `AssertionError: the scan must reach src: expected [ …(35) ] to include 'src/lib/ai/basics.ts'` |
| P2b | `scripts` removed from the scanned directories | 5.1 | 失敗 1 件（forbidden-apis） | `reads a known file in each of src, scripts and tests, and skips only itself and the fixtures` | `AssertionError: the scan must reach scripts: expected [ 'src/app/api/chat/route.ts', …(41) ] to include 'scripts/hello.ts'` |
| P2c | `tests` removed from the scanned directories | 5.1 | 失敗 1 件（forbidden-apis） | `reads a known file in each of src, scripts and tests, and skips only itself and the fixtures` | `AssertionError: the scan must reach tests: expected [ …(15) ] to include 'tests/unit/llm-call-basics.test.ts'` |
| P3 | excluded prefix widened from `tests/fixtures/` to `tests/` | 5.1 | 失敗 1 件（forbidden-apis） | `reads a known file in each of src, scripts and tests, and skips only itself and the fixtures` | `AssertionError: the scan must reach tests: expected [ …(15) ] to include 'tests/unit/llm-call-basics.test.ts'` |
| P3b | no excluded prefix (fixtures scanned) | 5.1 | 失敗 2 件（forbidden-apis） | `finds none in src, scripts and tests, comments included` | `AssertionError: Forbidden API found (use Output.object instead): // tests/fixtures/forbidden-apis/uses-forbidden-api.txt:5 generateObject` |
| P3c | the scan test itself is not excluded | 5.1 | 失敗 2 件（forbidden-apis） | `finds none in src, scripts and tests, comments included` | `AssertionError: Forbidden API found (use Output.object instead): // tests/unit/forbidden-apis.test.ts:28 generateObject` |
| P4 | fixture file deleted | 5.3 | 失敗 2 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |
| P5 | comment-only lines skipped by the scan | 5.1 | 失敗 1 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [ { …(3) }, { …(3) }, { …(3) }, …(2) ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |
| P6 | scan reads only `.ts` files | 5.1 | 失敗 2 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |
| P7 | failure message without the line number | 5.2 | 失敗 1 件（forbidden-apis） | `words the failure as one 'path:line name' per finding` | `AssertionError: expected 'Forbidden API found (use Output.objec…' to be 'Forbidden API found (use Output.objec…' // Object.is equality` |
| P8a | `streamObject` removed from the pattern | 5.1 | 失敗 1 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [ { …(3) }, { …(3) }, { …(3) } ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |
| P8b | `generateObject` removed from the pattern | 5.1 | 失敗 1 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [ { …(3) }, { …(3) }, { …(3) } ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |
| P9 | the scan records no finding | 5.3 | 失敗 1 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |
| P10 | 0-based line numbers | 5.2 | 失敗 1 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [ { …(3) }, { …(3) }, { …(3) }, …(3) ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |
| P1b | leading word boundary removed from the pattern（fixture の 13・14 行目を足す前は生き残り） | 5.1 | 失敗 1 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [ { …(3) }, { …(3) }, { …(3) }, …(5) ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |
| P1c | trailing word boundary removed from the pattern（fixture の 13・14 行目を足す前は生き残り） | 5.1 | 失敗 1 件（forbidden-apis） | `reports the path, the line and the name of each use in the fixture, in code and in comments` | `AssertionError: expected [ { …(3) }, { …(3) }, { …(3) }, …(5) ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]` |

### 生き残りの分類（7.9）

走査ごとの生き残りと、分類（a) テストで閉じる、(b) 等価・二重の防御として理由を記録、(c) ユーザーに上げる）。**(c) は 0 件**。

#### (a) テストで閉じた（P1、P1b、P1c）

- 変異: 禁止 API の走査の正規表現 `\b(generateObject|streamObject)\b` から、両側の単語の境界（P1）、先頭の境界（P1b）、
  末尾の境界（P1c）を外す。5.1 の「単語の境界つき」の規則が走査テストで固定されているかを見る変異。
- 見つけた時点: 1 回目の走査。P1 は 191 件が緑のまま生き残り、P1b・P1c も同じだった。理由: fixture の名前はすべて単語
  として独立しており、`regenerateObject` や `generateObjectively` のような長い語の一部としての出現が、fixture にも
  リポジトリのコードにも無かった。境界を外しても、見つかる件数が変わらなかった。
- 閉じ方: `tests/fixtures/forbidden-apis/uses-forbidden-api.txt` に 2 行（13 行目 `regenerateObject(upstreamObject)`、
  14 行目 `generateObjectively + streamObjectLater`）を足し、ヘッダーの文に「13・14 行目は何も報告しない」を足した。
  `tests/unit/forbidden-apis.test.ts` は `FIXTURE_FINDINGS` を変えず（6 件のまま）、コメントに 13・14 行目の意味を書いた。
  新しいテストファイルは作っていない。
- GREEN: 変異のない木で `pnpm exec vitest run tests/unit/forbidden-apis.test.ts tests/unit/chat-contract.test.ts` →
  2 files、136 passed。足した 2 行は本物の走査に何も報告されない（走査の対象は fixture ではなく、`tests/fixtures/` は除外）。
- RED（変異を戻す前に失敗すること）: 足したあとに 3 件の変異を適用し直した。いずれも
  「the scan finds a forbidden API where one is written (5.3) reports the path, the line and the name of each use in the fixture, in code and in comments」が失敗する。
  - P1（両側の境界なし）: `AssertionError: expected [ { …(3) }, { …(3) }, { …(3) }, …(7) ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(3) ]`（10 件対 6 件）
  - P1b（先頭の境界なし）: `expected [ …, …(5) ] to deeply equal [ …, …(3) ]`（8 件対 6 件。`regenerateObject` と `upstreamObject` が一致する）
  - P1c（末尾の境界なし）: 同じく 8 件対 6 件（`generateObjectively` と `streamObjectLater` が一致する）
- 時間: 足した行は、最も遅い走査テストの `describe`（fixture の 1 件）が 1.85 ms、リポジトリ全体の走査が 12.05 ms
  （`{ timeout: 1000 }` の中）。

#### (b) 等価・二重の防御（4 件）

| ID | 変異 | 分類の理由 |
|----|------|------------|
| Q5d | `task: { title, priority, dueDate }` → `task: result.output`（再構築しない） | 観測できる違いが無い。`Output.object` の `result.output` は `TASK_SCHEMA` が通した素のオブジェクトで、キーは `title`・`priority`・`dueDate` の 3 つだけ、プロトタイプは `Object.prototype`（2026-11-29、`ai` 7.0.183 の `MockLanguageModelV4` で、キーを入れ替えた応答 `{"dueDate":null,"priority":"low","title":"x"}` を `generateText` に通して確かめた: `KEYS ["title","priority","dueDate"]`、`PROTO_OBJECT true`、`SAME_REF_ON_REREAD true`）。`TASK_SCHEMA` は `z.strictObject` なので、余分な項目も落ちる（S1 が証拠）。2.3 が禁じるのは「AI SDK の結果オブジェクトや SDK が定義する型の値」で、この `output` は SDK の型の値ではなく、スキーマが作った値。再構築は SDK の将来の変更への防御で、`result.output` が素でなくなると 2.3 のテストが落ちる（Q5a・Q5b・Q5e が証拠。Q5e は `output` にプロトタイプを持たせる変換を足すと `expected { marker: true } to be { …(12) } // Object.is equality`）。いまの SDK では再構築と返すだけの違いは参照の同一性だけで、契約に含まれない |
| V1c | `text` の検査 `!/\S/.test(config.text)` → `config.text.trim() === ""` | 等価な変異。ECMAScript の `\s` と `String.prototype.trim` は同じ文字の集合（WhiteSpace と LineTerminator）を使う。0 から 0xFFFF までのすべてのコード単位と、0x10000 から 0x10FFFF までのすべてのコードポイントについて、`(s.trim() === "") !== (!/\S/.test(s))` が 0 件であることを確かめた（2026-11-29、Node 26.13.1）。2.2 の Notes が `.trim() === ""` を等価と記録したのと同じ結論 |
| X14 | スクリプトに無関係な文字列定数 `const TEXT2 = 'x'`（と `void TEXT2`）を足す | 振る舞いを変えない追加。6.2 が求めるのは「`extractTask` に渡す文が 1 つの文字列の定数で、`process.argv` を読まない」こと。渡す文は `text: TEXT` の呼び出しの形のテストが固定し（X5 の変異は落ちる）、別の定数を足しても渡る値は変わらない。タスク 4 の Notes が同じ生き残り（`TEXT2`）を無害と記録した。テストで閉じようとすると、定数の個数を数えることになり、課題 2（自由文を変えて試す）のための書き換えを不必要に縛る |
| V5f | `text` の設定エラーに、不正だった `text` を `input` の項目として載せる | `text` の不正は「空白だけ」なので、載せても空白しか漏れない。空白以外の文字を 1 つでも持つ `text` は有効で、この分岐に来ない。したがって 4.4 の目的（自由文の中身を出さない）は破られず、目印の文字列で検出する形のテストでは原理的に見えない。タスク 2.2 の Notes がこの限界を (b) として記録している。`referenceDate`・`maxRetries` への同じ写し（V5d・V5e）と、`cause` への写し（V5a・V5b・V5c）は失敗する（V5a〜V5e が証拠）。`tasks.md`「脅威の範囲」のとおり、これらの検査は通常の実装の回帰を防ぐもので、意図的に書き換えて通す変更までは対象にしない |

### 限界と注意

- 変異は 114 件、人が選んだ。網羅ではなく、`tasks.md` の 8.1 の一覧（上の対応表）と、各タスクの Notes に残った生き残り・
  限界（2.1 の `.regex(/\S/)`・`z.iso.date()`・`maxRetries ?? 0`、2.2 の設定エラーの `cause`）を全部含む。
- 2.1 の生き残りだった 3 つは、このタスクで次のとおり失敗することを確かめた: `.regex(/\S/)` を外す（S2: `rejects a title that is only spaces (2.7)`）、
  `z.iso.date()` を `z.string()` にする（S3c: `rejects referenceDate with a month and day without zero padding (4.2)`。`dueDate` 側だけの形だけの正規表現 S3 は
  `rejects the dueDate 2026-02-30 (2.8)`）、`maxRetries ?? 0`（Q4: `reports a schema mismatch that follows a retried 503, after two requests (3.3, ADR-6)`）。
  `z.strictObject` → `z.object`（S1）も、タスク 2.3 のテスト `rejects a reply with a key besides the three, whatever its value (2.6)` で失敗する。
- 「結果」の列の「失敗 N 件」には、同じ原因の連鎖（たとえば 1 つの変異で `it.each` の全行が落ちる）が入る。「最初に落ちたテスト」は
  レポーターの順で最初の 1 件。
- 型の検査（`@ts-expect-error`、`expectTypeOf`）は Vitest ではなく `mise run typecheck` が受け持つので、この走査の対象外。
  型の変異（必須の `maxRetries`、添字シグネチャなど）は、タスク 2.1 の PROVE（`tsc` の TS2741・TS2578・TS2345）で確かめた。
- X11 だけは、段 3 の唯一の定義の走査 `tests/unit/chat-contract.test.ts` も走らせた（目印の文字列を段 4 のテストに書かない
  規約により、この検査は段 3 のテストが受け持つ）。他の変異は段 4 の 4 ファイルだけを走らせた。
- スクラッチ: `/tmp/fleet-8-1/`（`mutate.py`、各変異の JSON、走査のログ）。コミットしない。

## R-4 最終の確認（タスク 8.2、2026-11-29）

- 環境: HEAD `2399712`。確認日 2026-11-29。スクリプトとログはスクラッチ（コミットしない）。
- (a) 7.7 のオフライン: 前提を確かめるスクリプト（「タスク 5」の形）で行った。前提は `ping -c 1 -t 2 1.1.1.1` と
  `host example.com` がどちらも失敗すること、`env` の名前に `_API_KEY` を含むものが無いこと（値は表示しない）。
  - PROVE: 接続した状態で走らせると `ABORT: ping 1.1.1.1 succeeded (online)`（終了コード 3）で止まり、本体は走らない。
  - 切断した状態（切断はユーザーが行った、2026-11-29T11:21:05Z）: 前提の 3 つが成り立ち、`mise run verify` が終了コード 0、
    15 秒。`Test Files 22 passed (22)`、`Tests 821 passed (821)`、`@smoke` 2 passed。
  - 接続した状態の `mise run verify`: 終了コード 0、21 秒、同じ件数。オフラインと接続で合否は同じ。
- (b) NFR の実行時間: `pnpm exec vitest run tests/unit/extract-task.test.ts tests/unit/extract-task-contract.test.ts
  tests/unit/extract-task-script.test.ts tests/unit/forbidden-apis.test.ts --reporter=json`（終了コード 0、191 件合格）。
  - モックだけのテストで最も遅い 1 件: 18.9 ms（`extract-task-contract.test.ts` の `accepts a call that leaves maxRetries
    out (1.2)`）。ファイルごとの最大は `extract-task.test.ts` 18.7 ms（`returns title, priority and dueDate as the model gave
    them, spaces included (2.1)`）、`forbidden-apis.test.ts` 8.2 ms。いずれも 1 秒以内。
  - 子プロセスのテストは対象外として分ける: `extract-task-contract.test.ts` の 1.9（`node` を起こす）が最大 271 ms、
    `extract-task-script.test.ts`（`mise tasks ls --json` を起こす）が最大 142 ms。子プロセスを含めても全件が 1 秒以内。
- (c) 9.1: `git diff --quiet main -- package.json pnpm-lock.yaml` が終了コード 0（差分なし）。
  `pnpm exec vitest run tests/unit/chat-contract.test.ts tests/unit/repo-policy.test.ts` が終了コード 0、184 件合格（依存の
  検査を含む）。
- (d) 9.2: I-1〜I-9 と R-1 がある。`pnpm ls ai zod @ai-sdk/openai-compatible`（終了コード 0）は `ai@7.0.183`、`zod@4.6.7`、
  `@ai-sdk/openai-compatible@3.0.96` で、「External dependencies」の版と同じ。確かめ直しは要らない。
- (e) 9.3・9.4: `mise run check:model-ids` が `scanned 66 files, 0 findings`（終了コード 0）。`chat-contract.test.ts` は (c) で緑。
- (f) CI と同じ確認（接続した状態）: `mise run security` が終了コード 0（osv-scanner `No issues found`、231 packages。
  `pnpm audit --audit-level=high` `No known vulnerabilities found`）。advisory は 0 件で、`main` との仕分けは要らない。
  `mise run e2e:all` が終了コード 0、22 passed（13.1 秒）。
