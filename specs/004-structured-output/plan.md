# 004-structured-output — Technical Plan

## Summary

要件（WHAT）を設計（HOW）に移す。実装のコードは含まない。根拠と実験の記録は [research.md](research.md)、既存
コードとの差分の分析は [gap-analysis.md](gap-analysis.md)。

抽出関数 `extractTask` と抽出スキーマ `TASK_SCHEMA` を新しい `src/lib/ai/extract-task.ts` に置き、
`generateText` + `output: Output.object({ schema: TASK_SCHEMA })` を 1 回呼ぶ。スキーマ違反は SDK の
`NoObjectGeneratedError` を `cause` の型で 2 つの理由（`unparsable` / `schema-mismatch`）に分け、生の応答を持たない
専用のエラーにする。呼び出しの失敗は段 2 の `toCallFailedError`（`basics.ts` から公開する）で `CallFailedError` に
正規化する。禁止 API の走査は新しいテストファイルに置き、手動の抽出スクリプトは段 2 の `hello` と同じ形にする。
`ollama.ts` に `supportsStructuredOutputs: true` を足し、実モデルにもスキーマが届くようにする。この形は段 2 のモデル
注入と `server-only` を引き継ぎ、steering の「境界で一度だけ検証する」（モデルの出力の境界は SDK の検証 1 回）に沿う。
新しい第三者依存は無い。

## Architecture Overview

```mermaid
flowchart TD
  subgraph manual["手動（verify・フック・CI の外）"]
    S["scripts/extract-task.ts<br/>(mise run extract)"]
  end
  subgraph lib["src/lib/ai/（server-only）"]
    E["extract-task.ts<br/>extractTask / TASK_SCHEMA<br/>ExtractFailedError / ExtractConfigError"]
    B["basics.ts<br/>ModelObject / CallFailedError<br/>toCallFailedError（公開する）"]
    O["ollama.ts<br/>createOllamaModel()<br/>supportsStructuredOutputs: true"]
    A["model-allowlist.ts"]
  end
  SDK["ai: generateText + Output.object"]
  M[("Ollama<br/>localhost")]
  MOCK["MockLanguageModelV4<br/>(tests/unit)"]
  SCAN["tests/unit/forbidden-apis.test.ts<br/>src・scripts・tests を走査"]

  S -->|"text, referenceDate=今日, maxRetries=2"| E
  S --> O
  O --> A
  E --> B
  E --> SDK
  SDK -->|"responseFormat: json + JSON スキーマ"| M
  SDK -->|"テスト"| MOCK
  SCAN -.->|"禁止 API の名前を拒否"| lib
```

`extractTask` の処理の流れ:

```mermaid
flowchart TD
  start([extractTask model, config]) --> v{"設定の検証<br/>text → referenceDate → maxRetries"}
  v -->|不正| ce["ExtractConfigError(field)<br/>生成要求 0 回"]
  v -->|正しい| g["generateText<br/>instructions = system 文（基準日入り）<br/>prompt = text<br/>output = Output.object(TASK_SCHEMA)<br/>maxRetries"]
  g -->|"成功（result.output も同じ try の中で読む）"| ok["{ task, usage }"]
  g -->|throw| n{"NoObjectGeneratedError?"}
  n -->|"yes, cause は TypeValidationError"| sm["ExtractFailedError<br/>schema-mismatch + violations"]
  n -->|"yes, それ以外"| up["ExtractFailedError<br/>unparsable"]
  n -->|no| o{"NoOutputGeneratedError?"}
  o -->|yes| up
  o -->|no| cf["toCallFailedError(error, maxRetries)<br/>→ CallFailedError"]
```

空のテキストで `finishReason` が `stop` 以外（`length`、`content-filter`）のとき、`generateText` は解決し、
`result.output` を読むと `NoOutputGeneratedError` を投げる（research.md I-2b）。これも JSON として読めない応答なので
`unparsable` にする（3.1）。そのため `result.output` は `generateText` と同じ `try` の中で読む。

SDK は呼び出しの失敗（`APICallError` で再試行できるもの）だけを再試行し、スキーマ違反を再試行しない（research.md I-3）。
したがって抽出関数は再試行の仕組みを自分で持たない。

## Components

### C1 BasicsReuse（`src/lib/ai/basics.ts` の変更）

- **Responsibility**: 段 2 の失敗の正規化を、段 4 から同じ規則で使えるように公開する。
- **Public interface**: 既存の `toCallFailedError(error: unknown, maxRetries: number): CallFailedError` に `export` を付ける。
  シグネチャと振る舞いは変えない。既存の `ModelObject`、`CallUsage`、`CallFailedError`、`DEFAULT_MAX_RETRIES` を使う。
- **Owns**: 段 2 の再試行の判定（`RetryError` の `reason`、`APICallError.isRetryable`）。
- **Does NOT own**: スキーマ違反の判定（C4）、段 4 の設定の検証（C4）。`callModel` の契約（段 2 の 1.2・1.3）は変えない。
- **Requirements**: 3.7, 1.8

### C2 OllamaStructuredOutputs（`src/lib/ai/ollama.ts` の変更）

- **Responsibility**: Ollama のモデルが、構造化出力の要求で JSON スキーマを送るようにする。
- **Public interface**: `createOllamaModel()` のシグネチャは変えない。内部の `createOpenAICompatible` の引数に
  `supportsStructuredOutputs: true` を足す（research.md ADR-7）。
- **Owns**: プロバイダの生成時の設定。
- **Does NOT own**: モデル ID（allowlist）、抽出の処理（C4）。チャットの要求本文は変わらない（`output` を使わないため。
  research.md I-8）。
- **Requirements**: 6.1, 6.3, 9.4

### C3 TaskSchema（`src/lib/ai/extract-task.ts` の一部）

- **Responsibility**: タスクの形を 1 つの Zod スキーマで定め、モデルへの応答の形式と応答の検証の両方に使わせる。
- **Public interface**: `TASK_SCHEMA`、型 `Task`（`z.infer<typeof TASK_SCHEMA>`）、`TASK_FIELDS`（`["title", "priority",
  "dueDate"] as const`）、型 `TaskField`、`TASK_PRIORITIES`（`["low", "medium", "high"] as const`）。
- **Owns**: 規則（research.md ADR-2）:

  | 項目 | Zod | 拒否するもの |
  |------|-----|--------------|
  | 全体 | `z.strictObject({...})` | 3 項目以外のキー（2.6）、オブジェクトでない値 |
  | `title` | `z.string().regex(/\S/)` | 文字列でない値、空白だけ（2.7）。値は変えない（2.1） |
  | `priority` | `z.enum(TASK_PRIORITIES)` | 3 つと完全に一致しない値（大文字、前後の空白。2.5） |
  | `dueDate` | `z.iso.date().nullable()` | キーの欠落（2.4）、`YYYY-MM-DD` でない形、実在しない日付（2.8） |

- **`TASK_FIELDS` とスキーマの一致**: `TASK_FIELDS` はスキーマの項目を別に書いた一覧なので、契約テストで
  `Object.keys(TASK_SCHEMA.shape)` と一致することを確かめる（スキーマにだけ項目を足すと、その項目の違反が `shape` に
  なるずれを防ぐ。解説の「改造する」課題 1 で学習者が両方を直すことになる）。`violations` の変換は型の絞り込みの関数
  `isTaskField(key: PropertyKey): key is TaskField` を使い、型アサーションを使わない。
- **Does NOT own**: 違反の分類（C4）、基準日の検証の呼び出し（C4。同じ `z.iso.date()` を使う）。
- **Requirements**: 2.4, 2.5, 2.6, 2.7, 2.8, 2.9

### C4 ExtractTask（`src/lib/ai/extract-task.ts`）

- **Responsibility**: 設定を検証し、注入されたモデルに 1 回の構造化出力を求め、検証済みのタスクと usage を返すか、
  3 種のどれかのエラーで reject する。
- **Public interface**: `extractTask(model: ModelObject, config: ExtractConfig): Promise<ExtractResult>`、
  `ExtractFailedError`、`ExtractConfigError`、型 `ExtractConfig`・`ExtractResult`・`ExtractFailureReason`・
  `ExtractViolation`・`ExtractConfigField`（「Interfaces / Contracts」）。import は `server-only`、`ai`、`zod`、`./basics.ts`
  だけ。
- **Owns**: 固定の system 文（英語、基準日だけを差し込む。3 項目の意味を書く）、設定の検証の順、生成要求の組み立て
  （`instructions`・`prompt`・`output`・`maxRetries` だけを 1 つずつ渡す）、`NoObjectGeneratedError` と
  `NoOutputGeneratedError` の分類と `violations` への変換、結果の詰め替え（SDK の値を返さない）。
- **Does NOT own**: プロバイダとモデルの生成（呼び出し側）、現在の日付（呼び出し側）、呼び出しの失敗の再試行の
  判定（C1 と SDK）、生の応答の保持（持たない。research.md ADR-4）。
- **Requirements**: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.2,
  4.3, 4.4, 5.5

### C5 ForbiddenApiScan（`tests/unit/forbidden-apis.test.ts` と fixture）

- **Responsibility**: `src`・`scripts`・`tests` のコードに禁止 API の名前が現れたら、`mise run verify` を落とす。
- **Public interface**: テストファイルの中の関数 `findForbiddenApis(root: string, directories: readonly string[],
  excludedPaths: readonly string[], excludedPrefixes: readonly string[]): readonly Finding[]`（`Finding` は
  `{ path: string; line: number; name: string }`）。fixture は `tests/fixtures/forbidden-apis/uses-forbidden-api.txt`
  （research.md ADR-8）。
- **Owns**: 走査の範囲（すべての拡張子、自身と `tests/fixtures/` を除く）、一致の規則（単語の境界つきの 2 つの名前。
  コメントの中も一致する）、失敗のメッセージ（`path:line name` の一覧）、fixture を使った対照、走査の到達の検査
  （実際の走査が読んだファイルの一覧に、`src`・`scripts`・`tests` のそれぞれの既知のファイルが入り、除いたものが自身と
  `tests/fixtures/` の下だけであること。除外の書き間違いで走査が空振りしても緑にならないため。段 3 の
  `chat-contract.test.ts` の「the scan must reach the Ollama file」と同じ考え方）。
- **Does NOT own**: 散文（`docs/`・`specs/`・`.sdd/`・`AGENTS.md`）の検査（対象外）、段 5 以降の禁止パターン。
- **Requirements**: 5.1, 5.2, 5.3, 5.4

### C6 ExtractScript（`scripts/extract-task.ts` と `mise.toml` の `extract`）

- **Responsibility**: 手元の Ollama のモデルで抽出関数を 1 回呼び、結果か、何が起きたかを人に向けて表示する。
- **Public interface**: `mise run extract`（= `node --conditions=react-server scripts/extract-task.ts`）。引数を取らない。
  標準出力の行（成功時）: `model: <OLLAMA_MODEL_ID>`、`title: ...`、`priority: ...`、`dueDate: <日付 | none>`、
  `inputTokens: <数 | unknown>`、`outputTokens: <数 | unknown>`。終了コードは成功 0、失敗 1。
- **Owns**: 自由文の定数（英語）、基準日の作り方（ローカルの日付。research.md ADR-9）、`explain()`（失敗の分類と表示。
  エラーのメッセージを読まず、エラーオブジェクトを表示しない）。
- **Does NOT own**: モデルと接続先（`ollama.ts`）、抽出の処理（C4）、モデル ID（allowlist）。
- **Requirements**: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9

### C7 AcceptanceTests（`tests/unit/`）

- **Responsibility**: 段 4 の合格を、モックだけで決定論的に判定する。
- **Public interface**: 3 つのテストファイル（C5 を含めて 4 つ）。

  | ファイル | 何を確かめるか |
  |----------|----------------|
  | `tests/unit/extract-task.test.ts` | 振る舞い: 成功（2.1〜2.3）、生成要求の内容（1.4〜1.6）、既定の再試行（1.8）、スキーマの各規則の受け入れと拒否（2.4〜2.8）、違反の 2 理由と要求の回数（3.1〜3.4、3.6）、3 種のエラーの区別（3.5）、呼び出しの失敗（3.7）、設定の拒否（4.1〜4.4）、基準日だけを使うこと（1.7） |
  | `tests/unit/extract-task-contract.test.ts` | 振る舞いのテストで示せない契約: import の集合（1.1）、余分なキーの型エラー（1.3、`@ts-expect-error`）、`server-only`（1.9、子プロセス）、`Task` の型がスキーマから導かれること（2.9、`expectTypeOf` と本文の宣言）、`Output.object` の使用（5.5）、`createOllamaModel()` のモデルが `supportsStructuredOutputs: true` を持つこと（C2） |
  | `tests/unit/extract-task-script.test.ts` | 抽出スクリプトと mise タスクを本文のテキストとして読む静的な検査（6.2、6.3、6.6、6.7、6.8、6.9）。スクリプトを実行しない（7.10） |
  | `tests/unit/forbidden-apis.test.ts` | C5 |

- **Owns**: モックの部品（成功の応答、再試行できる失敗・できない失敗。段 2 の形を写す）、目印の文字列（自由文・
  余分な項目の名前・モデルが出した値に入れ、エラーのメッセージと `violations` に現れないことを確かめる）、
  `{ timeout: 1000 }`（モックだけの `describe`。research.md ADR-10）、子プロセスの `describe` の 120 秒。
- **Does NOT own**: 抽出スクリプトの実行（手動。research.md に記録）、E2E（段 4 には無い）。
- **Requirements**: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10

### C8 StageGuide（`docs/stages/4-structured-output.md`）

- **Responsibility**: 学習者を「読む → 動かす → 改造する → テストで合格を確かめる」で案内する。
- **Public interface**: 4 つの見出し（`docs-structure.test.ts` が順序とテストのパスの実在を検査する）。
  - 読む（8.2）: `Output.object({ schema })`、`TASK_SCHEMA` の 4 つの規則、スキーマの 2 つの役目（`responseFormat` で
    モデルへ、SDK の検証で受け取りへ。`refine` は前者に出ないこと）、2 つの理由と `NoObjectGeneratedError` の `cause`、
    基準日を引数で渡す理由（テストが日付に依存しない）、禁止 API を使わない理由（憲章 原則 5、`ai` 7 にまだある）。
    それぞれ `extract-task.ts` の該当箇所を示す。生の応答を持たない理由（ADR-4）も書く。
  - 動かす（8.3）: Ollama の起動、allowlist の `ollama` のモデルの `ollama pull`、`mise run extract`、成功時の 6 行。
  - 改造する（8.4）: 課題 1 は `TASK_SCHEMA` に項目を足す（例: `tags`）か規則を変え、`extract-task.test.ts` の
    どれが落ちるかを見る。課題 2 は自由文の定数を変えて `mise run extract` の出力を比べる。
  - テストで合格を確かめる（8.5）: 「スキーマ違反が例外になる」→ `tests/unit/extract-task.test.ts`、「禁止 API の使用が
    走査で失敗する」→ `tests/unit/forbidden-apis.test.ts`、契約 → `tests/unit/extract-task-contract.test.ts`。
  - 次に学ぶこと（8.6）: ストリーミングの構造化出力と `useObject`、`Output.array`、違反のときの再要求（repair）、
    ツールの入力スキーマ（段 5）。AI SDK の同梱文書と `from-genai-to-agentic-ai` へのリンクだけを置く。
- **Owns**: 散文。モデル ID を書かない（8.7。`check:model-ids` が検査する）。
- **Does NOT own**: テスト（C7）。
- **Requirements**: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7

### C9 GovernanceSync

- **Responsibility**: 段 4 の追加を、依存・統治文書・spec の記録と一致させる。
- **Public interface**: 変更するファイル（File Structure Plan）。
  - `package.json`: 変えない（9.1。`repo-policy.test.ts` の依存の固定の検査がそのまま効く）。
  - `README.md`: 段 4 の解説へのリンクと、コマンド表の `mise run extract` の行（段 2・3 と同じ同期。plan レビュー
    round 1 の M5）。
  - `AGENTS.md`: "Current state" に段 4、コマンド表に `mise run extract`、Architecture の `src/` に `extract-task.ts`、
    Code rules の「`generateObject` を使わない」に走査テストのパス（9.5）。
  - `.sdd/steering/tech.md`・`structure.md`: 状態注記と Directory Map（9.6）。
  - `specs/004-structured-output/spec.md`: Clarifications に plan 時の決定（ADR-6 の 3.3 の読み方）を記録する。
  - `specs/004-structured-output/research.md`: 実装時の記録（7.8、7.9、NFR、I-8 の未確認点）。
- **Owns**: 文書の状態注記。
- **Does NOT own**: コードとテスト。
- **Requirements**: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6

### spec への追記（plan 時、2026-11-29）

- **3.3 の読み方（research.md ADR-6）**: 呼び出しの失敗のあとに違反の応答が来ると、SDK の再試行（3.7）により生成要求は
  2 回以上になる（I-3）。3.3 の「ちょうど 1 回」は呼び出しの失敗が起きなかった場合の回数とし、一般には
  「違反した応答のあとに、同じ要求の送り直しも修正を求める要求も足さない（要求の回数 = 失敗した試行の数 + 1）」と読む。
  spec の Clarifications に「Session 2026-11-29（plan）」として記録する。design の承認で利用者が確かめる。
  design の承認のあと（`/sdd-remediate`、2026-11-29）、3.3 と 7.4 の文言もこの読み方に合わせた（plan レビュー
  round 1 の M1）。

## Data Model

```mermaid
erDiagram
  ExtractConfig ||--|| ExtractResult : "成功"
  ExtractConfig ||--o| ExtractConfigError : "検証で拒否"
  ExtractResult ||--|| Task : task
  ExtractResult ||--|| CallUsage : usage
  ExtractFailedError ||--o{ ExtractViolation : violations
```

| Entity | Field | Type | Notes |
|--------|-------|------|-------|
| `ExtractConfig` | `text` | `string` | 必須。空白以外の文字を 1 つ以上（4.1）。user のメッセージとして変えずに渡す（1.5） |
| | `referenceDate` | `string` | 必須。`YYYY-MM-DD` の実在する日付（4.2）。system 文に入る（1.6） |
| | `maxRetries` | `number \| undefined` | 省略時 `DEFAULT_MAX_RETRIES`（2）。0 以上の整数（4.3） |
| `Task` | `title` | `string` | `z.infer<typeof TASK_SCHEMA>`（2.9） |
| | `priority` | `"low" \| "medium" \| "high"` | |
| | `dueDate` | `string \| null` | |
| `ExtractResult` | `task` | `Task` | SDK の `output` を詰め替える（2.3） |
| | `usage` | `CallUsage` | 段 2 の型。`inputTokens` / `outputTokens` は報告が無ければ `undefined`（2.2） |
| `ExtractFailedError` | `reason` | `ExtractFailureReason` | `"unparsable" \| "schema-mismatch"` |
| | `violations` | `readonly ExtractViolation[]` | `unparsable` なら空。`schema-mismatch` なら 1 つ以上、重複なし、固定の順 |
| | `cause` | — | 持たない（ADR-4） |
| `ExtractViolation` | — | `TaskField \| "extra-field" \| "shape"` | `extra-field`: 余分な項目がある（名前は持たない）。`shape`: 応答の全体が合わない（オブジェクトでない、または issue を読めない） |
| `ExtractConfigError` | `field` | `ExtractConfigField` | `"text" \| "referenceDate" \| "maxRetries"` |
| `CallFailedError` | `reason`, `attempts`, `cause` | 段 2 のまま | 3.7 |

## Interfaces / Contracts

### `src/lib/ai/extract-task.ts`（型と契約）

```ts
import "server-only";

export const TASK_PRIORITIES: readonly ["low", "medium", "high"];
export const TASK_FIELDS: readonly ["title", "priority", "dueDate"];
export type TaskField = (typeof TASK_FIELDS)[number];
export const TASK_SCHEMA: /* z.strictObject({...})。C3 の表 */;
export type Task = z.infer<typeof TASK_SCHEMA>;

export interface ExtractConfig {
  readonly text: string;
  readonly referenceDate: string;
  readonly maxRetries?: number;
}
export interface ExtractResult {
  readonly task: Task;
  readonly usage: CallUsage;
}

export type ExtractFailureReason = "unparsable" | "schema-mismatch";
export type ExtractViolation = TaskField | "extra-field" | "shape";
export type ExtractConfigField = "text" | "referenceDate" | "maxRetries";

/** The reply was not a task. No cause: the SDK error holds the raw reply (ADR-4). */
export class ExtractFailedError extends Error {
  override readonly name = "ExtractFailedError"; // initialised, as in basics.ts (define semantics)
  readonly reason: ExtractFailureReason;
  readonly violations: readonly ExtractViolation[];
}
/** A setting was invalid. The model was not called. The message never contains the value. */
export class ExtractConfigError extends Error {
  override readonly name = "ExtractConfigError";
  readonly field: ExtractConfigField;
}

export function extractTask(model: ModelObject, config: ExtractConfig): Promise<ExtractResult>;
```

- **メッセージ**: `ExtractFailedError` は `reason` と `violations` だけから作る（例: `The model's reply did not match the task
  schema: priority, extra-field`、`The model's reply could not be read as JSON`）。`ExtractConfigError` は段 2 と同じく
  `<field> must be <requirement>`。
- **生成要求**: `generateText({ model, instructions: <system 文>, prompt: config.text, output: Output.object({ schema:
  TASK_SCHEMA }), maxRetries })`。他の設定を渡さない（`config` の余分なキーが SDK に届かない）。
- **system 文**: 英語の固定の文。「与えられた文から 1 件のタスクを取り出す」「`title` は短い要約」「`priority` は
  `low` / `medium` / `high`」「`dueDate` は `YYYY-MM-DD` か期日が無ければ `null`」「相対的な期日は基準日
  `<referenceDate>` から数える」を含む。自由文を含めない（1.5）。モジュールの非公開の関数で組み立てる。
- **`violations` の変換**: `TypeValidationError.cause` が `z.ZodError` なら各 issue を次の順で写す: `code` が
  `unrecognized_keys` → `extra-field`、`path[0]` が `TASK_FIELDS` の 1 つ → その項目名、それ以外 → `shape`。重複を除き、
  `title`・`priority`・`dueDate`・`extra-field`・`shape` の順に並べる。`ZodError` でない → `["shape"]`。issue の
  `message`・`keys`・`input` は使わない（3.6）。

### `src/lib/ai/basics.ts`（変更）

```ts
export function toCallFailedError(error: unknown, maxRetries: number): CallFailedError; // was not exported
```

### `src/lib/ai/ollama.ts`（変更）

`createOpenAICompatible({ name: "ollama", baseURL: OLLAMA_BASE_URL, supportsStructuredOutputs: true })(OLLAMA_MODEL_ID)`。
公開の名前とシグネチャは変えない。

### mise タスク（`mise.toml`）

```toml
[tasks.extract]
description = "Extract one task from a fixed sentence with the local Ollama model and print it (needs Ollama; not part of verify)"
run = "node --conditions=react-server scripts/extract-task.ts"
```

`verify`・`security`・lefthook・CI から呼ばない（6.9）。

## File Structure Plan

| File | Create/Modify | Responsibility |
|------|---------------|----------------|
| `src/lib/ai/extract-task.ts` | Create | 抽出スキーマ、抽出関数、抽出失敗エラーと設定エラーを定める（C3、C4） |
| `src/lib/ai/basics.ts` | Modify | `toCallFailedError` を公開する。振る舞いは変えない（C1） |
| `src/lib/ai/ollama.ts` | Modify | `supportsStructuredOutputs: true` を足し、JSON スキーマが Ollama に届くようにする（C2） |
| `scripts/extract-task.ts` | Create | Ollama のモデルで抽出関数を 1 回呼び、結果か失敗の案内を表示する（C6） |
| `mise.toml` | Modify | 抽出スクリプトを動かすタスク `extract` を足す（C6） |
| `tests/unit/extract-task.test.ts` | Create | 抽出関数の振る舞いをモックモデルで検証する（C7） |
| `tests/unit/extract-task-contract.test.ts` | Create | import・型・`server-only`・`Output.object`・Ollama の設定の契約を検証する（C7） |
| `tests/unit/extract-task-script.test.ts` | Create | 抽出スクリプトと mise タスクを静的に検査する（C7） |
| `tests/unit/forbidden-apis.test.ts` | Create | 禁止 API の名前をリポジトリのコードから走査する（C5） |
| `tests/fixtures/forbidden-apis/uses-forbidden-api.txt` | Create | 走査が禁止 API を見つけられることを示す対照の入力（C5） |
| `docs/stages/4-structured-output.md` | Create | 段 4 の解説（C8） |
| `AGENTS.md` | Modify | 段 4 の状態、コマンド、Architecture、走査テストを反映する（C9） |
| `README.md` | Modify | 段 4 の解説へのリンクと `mise run extract` の行を足す（C9） |
| `.sdd/steering/tech.md` | Modify | 段 4 の状態注記と構造化出力の規約を反映する（C9） |
| `.sdd/steering/structure.md` | Modify | Directory Map に段 4 のファイルを足す（C9） |
| `specs/004-structured-output/spec.md` | Modify | Clarifications に plan 時の 3.3 の読み方を記録する（C9） |
| `specs/004-structured-output/research.md` | Modify | 実装時の RED・変異・計測・手動確認を記録する（C9、7.8、7.9） |
| `specs/004-structured-output/traceability.md` | Create | 要件 → タスク → テスト → コミットの対応を記録する（tasks 以降） |

## Error Handling & Edge Cases

- `text` が `""` や `" \n\t"` → `ExtractConfigError("text")`、生成要求 0 回（4.1、4.4）。
- `referenceDate` が `"2026-2-3"`・`"2026-02-30"`・`" 2026-12-04"` → `ExtractConfigError("referenceDate")`、要求 0 回（4.2）。
- `maxRetries` が `-1`・`1.5`・`NaN` → `ExtractConfigError("maxRetries")`、要求 0 回（4.3）。複数が不正なら最初の 1 つ
  （`text` → `referenceDate` → `maxRetries`）。
- 応答が空・途中で切れた JSON・コードフェンス付き → `ExtractFailedError("unparsable")`、`violations` は空、要求 1 回（3.1、3.3）。
- 応答が空で `finishReason` が `length` か `content-filter`（SDK は `result.output` で `NoOutputGeneratedError`）→
  `ExtractFailedError("unparsable")`、要求 1 回（3.1。research.md I-2b）。
- 応答のキーの欠落・列挙の違反・空白の `title`・実在しない日付 → `schema-mismatch` と該当する項目名（3.2、3.4）。
- 余分な項目 → `schema-mismatch` と `extra-field`。項目の名前はメッセージにも `violations` にも入らない（3.4、3.6）。
- 応答が配列・数・文字列の JSON → `schema-mismatch` と `shape`。
- 違反が複数 → `violations` に重複なく固定の順で並ぶ。
- `maxRetries: 2` で違反 → 要求 1 回（3.3、7.4）。503（`retry-after-ms: "0"`）のあとに違反 → 要求 2 回、
  `ExtractFailedError`（ADR-6）。
- 503 が `maxRetries + 1` 回 → `CallFailedError("retries-exhausted", maxRetries + 1)`。401 → `CallFailedError("not-retryable", 1)`。
  メッセージは自由文と system 文を含まない（3.7）。
- usage の報告が無い → `undefined`（0 で埋めない。2.2）。
- `config` に型を広げて余分なキー（`temperature` など）を入れても、生成要求に届かない（1.2）。
- 抽出スクリプト: 接続できない（`APICallError.statusCode` が `undefined`）→ 起動方法と `ollama pull` を標準エラー、終了 1（6.4）。
  404 → `ollama pull`、終了 1（6.5）。`ExtractFailedError` → 理由と違反した項目、終了 1（6.6）。その他 → エラーの `name` だけ。
- Ollama が `json_schema` を拒否した場合（未確認、research.md Risks）→ 実装時に手動で確かめ、ADR-7 を戻すかを決める。

## Constitution Compliance

| Principle | Status | Notes |
|-----------|--------|-------|
| 1 入門ラボの範囲 | ✅ | `Output.object` 1 つに絞る。ストリーミングの構造化出力・`Output.array`・repair は扱わず、解説でリンクする（8.6） |
| 2 spec・解説・実装・合格テスト | ✅ | C8 の解説が C7 のテストのパスを示し、`docs-structure.test.ts` が実在を検査する |
| 3 単一・決定論・非空虚のゲート | ✅ | `verify` の 6 つの検査は変えない。新しいテストは `test` の中で走る。抽出関数は時刻を読まない（1.7）。走査は fixture の対照で空振りを防ぐ（5.3）。モックだけのテストは 1 秒の `timeout`（ADR-10） |
| 4 テストを先に書く | ✅ | tasks で各合格判定テストを実装より先に置き、RED を research.md に記録する（7.8） |
| 5 モデルの注入と `Output.object` | ✅ | `extractTask` はモデルを引数で受け取る（1.1）。`Output.object` を使い、禁止 API は走査で拒否する（5.1〜5.5）。スクリプトはモデル ID を `ollama.ts` から得る（6.3） |
| 6 エージェントの停止と承認 | ✅（該当なし） | 段 4 はエージェントとツールを作らない（1.4: ツールを含まない） |
| 7 型と境界 | ✅ | LLM の構造化出力は `TASK_SCHEMA`（strict）で SDK が一度だけ検証する。内部で再検証しない。`any` と型アサーションを使わない（`instanceof z.ZodError` で絞る）。`extract-task.ts` は `server-only`（1.9） |
| 8 秘密情報とサプライチェーン | ✅ | 新しい依存は無い。スクリプトは環境変数を読まない（6.7）。エラーとログに自由文・system 文・生の応答を出さない（ADR-4、3.6） |
| 9 実測で確定 | ✅ | API の主張は同梱文書と実行で確かめた（research.md I-1〜I-9）。未確認の 1 点（Ollama の `json_schema`）は Risks に置き、実装時に確かめる |
| 10 依存は plan に宣言してから | ✅ | 追加なし（9.1）。CI ジョブも追加しない |
| 11 段階ゲート | ✅ | 段 3 は `main` にマージ済み（`f521840`）。3.3 の読み方は Clarifications に記録し、design の承認で確かめる |

CRITICAL な違反はない。

## Requirements Traceability

| Requirement ID | Component(s) | Verification |
|----------------|--------------|--------------|
| 1.1 | C4 | `extract-task.test.ts`（モックの注入）、`extract-task-contract.test.ts`（import の集合） |
| 1.2 | C4 | `extract-task-contract.test.ts`（型）、`extract-task.test.ts`（余分なキーが届かない） |
| 1.3 | C4 | `extract-task-contract.test.ts`（`@ts-expect-error`、`mise run typecheck`） |
| 1.4 | C4 | `extract-task.test.ts`（`responseFormat`、`tools`、呼び出しの種類） |
| 1.5 | C4 | `extract-task.test.ts` |
| 1.6 | C4 | `extract-task.test.ts` |
| 1.7 | C4 | `extract-task.test.ts`（`vi.setSystemTime` で時計を 2 つの日付にしても生成要求が同じ。基準日を変えると system 文の日付だけが変わる） |
| 1.8 | C4, C1 | `extract-task.test.ts`（省略時に試行 3 回） |
| 1.9 | C4 | `extract-task-contract.test.ts`（子プロセス） |
| 2.1 | C4 | `extract-task.test.ts` |
| 2.2 | C4 | `extract-task.test.ts` |
| 2.3 | C4 | `extract-task.test.ts`（結果のキーの集合） |
| 2.4 | C3 | `extract-task.test.ts` |
| 2.5 | C3 | `extract-task.test.ts` |
| 2.6 | C3 | `extract-task.test.ts` |
| 2.7 | C3 | `extract-task.test.ts` |
| 2.8 | C3 | `extract-task.test.ts` |
| 2.9 | C3 | `extract-task-contract.test.ts`（`expectTypeOf`、宣言の形） |
| 3.1 | C4 | `extract-task.test.ts` |
| 3.2 | C4 | `extract-task.test.ts` |
| 3.3 | C4 | `extract-task.test.ts`（`maxRetries` 1 以上、ADR-6 の 2 ケース） |
| 3.4 | C4 | `extract-task.test.ts` |
| 3.5 | C4 | `extract-task.test.ts`（`instanceof` の排他） |
| 3.6 | C4 | `extract-task.test.ts`（目印の文字列） |
| 3.7 | C4, C1 | `extract-task.test.ts` |
| 4.1〜4.4 | C4 | `extract-task.test.ts`（要求の回数 0） |
| 5.1〜5.4 | C5 | `forbidden-apis.test.ts` |
| 5.5 | C4 | `extract-task-contract.test.ts`、`forbidden-apis.test.ts` |
| 6.1, 6.4, 6.5 | C6, C2 | 手動の実行（research.md）、`extract-task-contract.test.ts`（Ollama の設定） |
| 6.2, 6.3, 6.6, 6.7 | C6 | `extract-task-script.test.ts` |
| 6.8, 6.9 | C6 | `extract-task-script.test.ts` |
| 7.1〜7.10 | C7 | 各テストファイル、research.md の RED と変異の記録 |
| 8.1, 8.5 | C8 | `docs-structure.test.ts` |
| 8.2〜8.4, 8.6 | C8 | レビュー（散文） |
| 8.7 | C8 | `mise run check:model-ids` |
| 9.1 | C9 | `repo-policy.test.ts`（依存の固定） |
| 9.2 | C9 | research.md I-1〜I-9 |
| 9.3 | C9 | `mise run check:model-ids` |
| 9.4 | C9, C2 | `chat-contract.test.ts`（唯一の定義の走査） |
| 9.5, 9.6 | C9 | レビュー（散文） |
