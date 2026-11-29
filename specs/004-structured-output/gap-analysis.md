# Gap Analysis: 004-structured-output

## 分析の要約

- **範囲**: 新規が中心（抽出関数とスキーマ、抽出失敗エラー、禁止 API の走査、抽出スクリプト、解説）。既存の拡張は
  段 2 の失敗の正規化（`basics.ts` の非公開関数 `toCallFailedError`）の再利用、`ollama.ts` の構造化出力の設定、
  mise のタスク、統治文書。新しい第三者依存は要らない（`ai` 7.0.183 と `zod` 4.6.7 で足りることを実行で確認済み）。
- **SDK の振る舞いは要件とよく合う（実測 G-1）**: `generateText` + `Output.object` は、読めない応答とスキーマに合わない
  応答のどちらでも `NoObjectGeneratedError` を投げ、`cause` が `JSONParseError` か `TypeValidationError` かで 2 つの
  理由を分けられる。`maxRetries: 2` でもモックへの生成要求は 1 回だけで、スキーマ違反は SDK が再試行しない（3.3）。
- **最大の課題は Ollama にスキーマが届かないこと（C1）**: `@ai-sdk/openai-compatible` の既定
  （`supportsStructuredOutputs: false`）では、JSON スキーマを捨てて `response_format: {"type":"json_object"}` だけを送り、
  警告を出す。6.1 の実モデルでの成功には、`ollama.ts` の設定を変えるかどうかを plan で決める必要がある。
- **漏えいの経路が 2 つある（C3）**: `NoObjectGeneratedError.text` はモデルの生の応答を持ち、Zod の
  `unrecognized_keys` の issue は余分な項目の名前（`keys`）を持つ。3.6 は両方を禁じるので、SDK のエラーを `cause` に
  持つかどうかと、issue から項目名だけを取り出す変換を plan で決める。
- **推奨の候補**: 方針 H（新しい `extract-task.ts` + `basics.ts` から失敗の正規化を公開して再利用）。決めるのは plan。

## 要件ごとの分類

凡例: ✅ 既存で満たす / 🔧 既存を拡張 / 🆕 新規。根拠は 2026-11-29 時点の `main`（`747856c`）と、
scratchpad での実行（`ai` 7.0.183、`zod` 4.6.7、`MockLanguageModelV4`、ネットワークなし）。

| 要件 | 分類 | 根拠と不足 |
|------|------|------------|
| 1 抽出関数（1.1〜1.9） | 🆕 | `src/lib/ai/extract-task.ts` は無い。流用できるのは `ModelObject`（[basics.ts:9](../../src/lib/ai/basics.ts#L9)）、`DEFAULT_MAX_RETRIES`（[basics.ts:43](../../src/lib/ai/basics.ts#L43)）、`server-only` の付け方、`instructions` で system 文を渡す形（[basics.ts:118](../../src/lib/ai/basics.ts#L118)）。実測: `instructions` と `prompt` を渡すと、生成要求の `prompt` は `[{role:"system"},{role:"user",content:[{type:"text",text}]}]` の順になり、`tools` は `undefined`、`responseFormat` は `{type:"json", schema:{...}}`（1.4〜1.6 をモックの記録で検証できる）。1.3 は段 2 の `@ts-expect-error` の形（[llm-call-basics-contract.test.ts:31-54](../../tests/unit/llm-call-basics-contract.test.ts#L31-L54)）を流用できる |
| 2 スキーマと結果（2.1〜2.9） | 🆕 | `zod` はまだ `src/lib/ai/chat-request.ts` でしか使っていない。実測: `z.strictObject` は余分な項目を `unrecognized_keys` で拒否し、JSON スキーマに `additionalProperties: false` が入る。`z.iso.date()` は `2026-02-30`・`2026-13-01`・`2027-02-29`・`2100-02-29` を拒否し、`2028-02-29`・`2000-02-29` を受け入れる（2.8 を独自の `refine` なしで満たせる）。`.nullable()` はキーの欠落を拒否する（2.4）。`z.enum` は `"High"` を拒否する（2.5）。`title` は `z.string().regex(/\S/)` なら値を変えずに空白だけを拒否できる（`.trim()` は値を変えるので 2.1 に反する）。2.9 は `z.infer` で満たせる |
| 3 スキーマ違反（3.1〜3.7） | 🆕 | 実測（G-1）: 空のテキスト・途中で切れた JSON・コードフェンス付きの JSON は `cause` が `JSONParseError`、キーの欠落・列挙の違反・余分な項目・空白の `title`・実在しない日付・配列は `cause` が `TypeValidationError`（その `cause` が `ZodError`、`issues[].path` に項目名）。どの場合も生成要求は 1 回。`NoObjectGeneratedError` の `message` は固定の文だが、`text` に生の応答が入る（課題 C3）。3.7 は段 2 の `toCallFailedError`（[basics.ts:103-112](../../src/lib/ai/basics.ts#L103-L112)）と同じ規則だが、この関数は非公開（課題 C2） |
| 4 設定の検証（4.1〜4.4） | 🔧 | 段 2 の `validate` と `CallConfigError`（[basics.ts:46-97](../../src/lib/ai/basics.ts#L46-L97)）が同じ考え方。ただし `CallConfigField` は `prompt` / `temperature` / `maxOutputTokens` / `maxRetries` で、`text` と `referenceDate` を持たない。新しいエラー型にするか、段 2 の型を広げるかは plan で決める。`referenceDate` の検証は抽出スキーマと同じ `z.iso.date()` を使える |
| 5 禁止 API の走査（5.1〜5.5） | 🆕 | 現時点で `src/`・`scripts/`・`tests/` に `generateObject` / `streamObject` は 0 件（grep）。走査の骨組みは段 3 の Ollama の唯一の定義の走査（[chat-contract.test.ts:112-137](../../tests/unit/chat-contract.test.ts#L112-L137)、`readdirSync` の再帰、自身と `tests/fixtures/` の除外）をそのまま流用できる。5.2 の行番号は今の走査に無いので足す。5.3 の fixture は `tests/fixtures/` の下に新しく置く（今は `tests/fixtures/gate/` だけ） |
| 6 抽出スクリプト（6.1〜6.9） | 🔧 | `scripts/hello.ts` が同じ形（[hello.ts:23-50](../../scripts/hello.ts#L23-L50) の `explain`: `APICallError.statusCode` が `undefined` なら接続できない、404 ならモデル未取得）。`mise.toml` の `hello` タスク（`node --conditions=react-server`）を写せる。6.9 の「verify・フック・CI から届かない」検査は `hello-task.test.ts` の形（[hello-task.test.ts:537-576](../../tests/unit/hello-task.test.ts#L537-L576)）を流用できる。`extract-task.ts` は Node の型除去で読まれるので、相対 import に `.ts` を付け、消せる構文だけにする（AGENTS.md）。6.1 の実モデルでの成功は課題 C1 に依存する |
| 7 合格判定テスト（7.1〜7.10） | 🔧 | 基盤はある: Vitest のネットワークガード、`server-only` の alias、実行 0 件で落ちるレポーター、`MockLanguageModelV4` の `doGenerateCalls`、段 2 の再試行のモック（`retry-after-ms: "0"` で待たない、[llm-call-basics.test.ts:51-73](../../tests/unit/llm-call-basics.test.ts#L51-L73)）。1.9 の検査は子プロセスで読み込む形（[llm-call-basics-contract.test.ts:93-122](../../tests/unit/llm-call-basics-contract.test.ts#L93-L122)）を流用できる。1 秒の NFR の強制は課題 C5 |
| 8 解説（8.1〜8.7） | 🆕 | `docs/stages/` は段 1〜3 の 3 本。`docs-structure.test.ts` は命名（`<n>-<slug>.md`）だけを検査する。8.5 の「パスが実在する」検査は段 2・段 3 の解説の検査の形を plan で確かめて流用する |
| 9 依存と統治文書（9.1〜9.6） | 🔧 | `repo-policy.test.ts` は「段 2 の依存 + 段 3 の 3 つ」を固定で検査しており（[repo-policy.test.ts:141](../../tests/unit/repo-policy.test.ts#L141)）、依存を増やさない段 4 では変更不要。9.4 は段 3 の走査がそのまま効く（`createOpenAICompatible(` と `11434` を `ollama.ts` 以外に書かない）。AGENTS.md と steering の状態注記は段 3 の完了時点のまま |

## 統合上の課題

- **C1 Ollama に JSON スキーマが届かない（6.1）**: 偽の `fetch` で `@ai-sdk/openai-compatible` 3.0.96 の要求本文を
  取り出した結果、既定では `response_format: {"type":"json_object"}` だけが送られ、`"JSON response format schema is only
  supported with structuredOutputs"` の警告が出る。`createOpenAICompatible({ ..., supportsStructuredOutputs: true })` に
  すると `{"type":"json_schema","json_schema":{"schema":...}}` が送られ、警告は消える。選択肢:
  - (a) `ollama.ts` に `supportsStructuredOutputs: true` を足す。チャットルートは `output` を使わないので影響しない見込み
    だが、段 3 のファイルを変える。Ollama の OpenAI 互換 API が `json_schema` を受け付けることは実機で確かめる必要がある
    （この調査では localhost への接続が許可されず、未確認）。
  - (b) `ollama.ts` は変えず、system 文で JSON の形を指示し、検証は SDK に任せる。小さなモデルはコードフェンスを付けて
    返しがちで、それは `unparsable` になる（実測: フェンス付きは `JSONParseError`）。
  - どちらでも、生成要求に応答の形式が入ること（1.4）はモックで検証でき、テストの合否は変わらない。
- **C2 段 2 の失敗の正規化の再利用（3.7）**: `toCallFailedError` は `basics.ts` の非公開関数。選択肢は (a) `basics.ts` から
  公開する（`basics.ts` の import は変わらず、契約テストの「import は `server-only` と `ai` だけ」に影響しない）、
  (b) `extract-task.ts` に写す（二重の定義になり、段 2 の規則が変わったときにずれる）。どちらでも、
  `NoObjectGeneratedError` を先に判定してから呼び出し失敗の変換に渡す順序が要る（そうしないとスキーマ違反が
  `not-retryable` の呼び出し失敗になる）。
- **C3 生の応答と余分な項目の名前の漏えい（3.4・3.6）**: `NoObjectGeneratedError.text` は生の応答、`cause` の
  `TypeValidationError` は `value`（モデルが出した値）を持ち、`ZodError` の `unrecognized_keys` の issue は `keys` に余分な
  項目の名前を持つ。抽出失敗エラーが SDK のエラーを `cause` に持つと、`cause` を辿れば 3.6 で禁じた情報に届く。選択肢は
  (a) `cause` を持たない（3.4 の項目名と理由だけ）、(b) 段 2 と同じく `cause` に持ち、型の説明と解説に「表示しない」と
  書く。違反した項目の情報は、issue の `path[0]` が 3 項目のどれかならその名前、`unrecognized_keys` なら「余分な項目」の
  印、根（`path: []`）の型違反（配列など）は別の印が要るかを plan で決める（3.4 は項目名と「余分な項目」の印だけを挙げる）。
- **C4 スキーマの 2 つの役目の見え方（8.2）**: `refine` は JSON スキーマに出ないが、`z.iso.date()` と `regex(/\S/)` は
  `pattern` として出る。`z.iso.date()` を使えば、モデルに渡る形式と SDK の検証が同じ規則になり、解説で 2 つの役目を
  示しやすい。生成要求の `responseFormat.schema` の `$schema` は draft-07（`z.toJSONSchema` の既定は 2020-12）なので、
  テストは `$schema` の値に依存しない形にする。
- **C5 1 秒の NFR の強制（段 3 の act.md Next Actions 5）**: 段 2 のテストは `describe` ごとに `{ timeout: 1000 }` を
  付けている（[llm-call-basics.test.ts:24](../../tests/unit/llm-call-basics.test.ts#L24)）。段 4 で同じ規約にするか、計測値の
  記録だけにするかを plan で決める。E2E を持つタスクは段 4 には無い見込みなので、並列数の決定は「該当なし」で閉じられる。
- **C6 走査がコメントも拾う（5.1）**: 走査はテキストの一致なので、`extract-task.ts` のコメントや他のテストの説明文に
  禁止 API の名前を書くと落ちる。走査テスト自身は除外されるが、禁止 API の名前を文字列として組み立てる必要がある
  テスト（5.3 の対照）はその走査テストの中に置く。
- **C7 抽出スクリプトの基準日（6.2）**: 「実行した環境の今日」を `YYYY-MM-DD` にする方法（ローカル時刻か UTC か）は
  plan で決める。`toISOString()` は UTC なので、日本時間の 0〜9 時には前日になる。

## 実装方針の選択肢

| 方針 | 内容 | 費用 | 危険 |
|------|------|------|------|
| E 既存を拡張 | `basics.ts` の `callModel` に `output` を足す | 小 | 段 2 の設定の 5 項目の契約（1.2・1.3）と結果の形を壊す。段 2 の学習の単位が崩れる |
| N 新規 | `extract-task.ts` に検証・呼び出し・失敗の正規化をすべて書く | 中 | 段 2 の再試行の規則が 2 か所に分かれる（C2） |
| **H 混合（推奨の候補）** | `extract-task.ts` を新規にし、`ModelObject`・`DEFAULT_MAX_RETRIES`・`CallFailedError` と、公開した失敗の正規化を `basics.ts` から使う | 中 | `basics.ts` の公開面が 1 つ増える。段 2 の契約テストの更新が要るかを確かめる |

## plan で深める調査

- R-a: Ollama の OpenAI 互換 API が `response_format: json_schema` を受け付けるか、allowlist の `ollama` のモデルがそのとき
  スキーマに合う JSON を返すか（手動。localhost への接続が要る）。C1 の選択に使う。
- R-b: `NoObjectGeneratedError` が `RetryError` に包まれる経路があるか（`maxRetries` が 1 以上で、1 回目が再試行できる
  失敗、2 回目がスキーマ違反のとき）。3.3 と 3.7 の境界。
- R-c: Zod 4.6 の `.validate()` は `data is input<this>` を返す型ガード（`zod/v4/classic/schemas.d.ts:31`）で、AI SDK は
  これを使わず Standard Schema 経由で検証する。plan §5 の「Zod 4.6 の `.validate()`」の読み方を research.md に記録する（9.2）。
- R-d: `NoObjectGeneratedError` の `usage` を使って、スキーマ違反のときも usage を返すか（spec は返すことを求めていない）。
