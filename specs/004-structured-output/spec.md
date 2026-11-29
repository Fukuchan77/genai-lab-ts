# 004-structured-output

## Project Description

spec 004（構造化出力）

段 4「構造化出力」。`generateText` の `output: Output.object({ schema })` と Zod のスキーマで、LLM の出力を型付きの
データにする。スキーマに合わない出力が例外になること、`generateObject` / `streamObject` を使っていないことを、
モックで決定論的に確かめられる形で学ぶ。

- 全体計画: [specs/000-development-plan/plan.md](../000-development-plan/plan.md) の §5 段 4、§7 M3
- 原則: [.sdd/memory/constitution.md](../../.sdd/memory/constitution.md)（特に原則 5 のモデルの注入と
  `Output.object`、原則 7 の LLM の構造化出力を境界として Zod で検証すること、`server-only`）
- 段 4 の合格条件（plan §5）: スキーマ違反が例外になる。`generateObject` の使用はリポジトリ走査で失敗
- 計画上の想定ファイル（plan §5）: `src/lib/ai/extract-task.ts`
- 学ぶこと（plan §5）: `Output.object({ schema })`、Zod 4.6 の検証、スキーマ違反の扱い
- 前段: 段 2（[spec 002](../002-llm-call-basics/spec.md)）の `callModel`（`src/lib/ai/basics.ts`、失敗を
  `CallFailedError` に正規化）、段 3（[spec 003](../003-streaming-ui/spec.md)）の `src/lib/ai/ollama.ts`
  （Ollama の接続先とモデルの唯一の定義）。段 3 の振り返り（[act.md](../003-streaming-ui/pdca/act.md) Next
  Actions 5）は、1 秒の NFR を `timeout` で強制する規約にするかと、E2E を持つタスクの並列数を段 4 の plan で
  決めるよう求めている
- 依存: Zod と `ai` は導入済み。新しい第三者依存は想定しない（追加するなら plan で宣言する、原則 10）

## Clarifications

<!--
Populated by /sdd-init. Each session is recorded as:
### Session YYYY-MM-DD
- Q: <question> → A: <answer>
-->

### Session 2026-11-29

- Q: 段 4 の `extract-task.ts` は、自由文から何を取り出すか？
  → A: **推奨案（タスク 3 項目）**。自由文（例:「金曜までに見積もりを送る、急ぎ」）から 1 件のタスクを取り出す。項目は
  `title`（文字列）、`priority`（`low` / `medium` / `high` の列挙）、`dueDate`（`YYYY-MM-DD` の文字列か `null`）。
  文字列・列挙・null を許す項目の 3 種を 1 つのスキーマで学ぶ。複数件の抽出（`Output.array`）や項目の追加は扱わない。
- Q: 学習者は抽出をどこから動かすか？
  → A: **推奨案（関数 + 手動スクリプト）**。`src/lib/ai/extract-task.ts` の関数と、段 2 の `mise run hello` と同じ形の
  手動スクリプト（mise のタスク 1 つ。ローカルの Ollama が必要で、`verify`・フック・CI では走らない）を作る。
  画面と API ルートは作らない。合格はユニットテスト（`ai/test` のモックモデル）で判定する。
- Q: モデルの出力がスキーマに合わないとき、関数はどう振る舞うか？
  → A: **推奨案（専用の例外・再要求なし）**。JSON として読めない出力と、スキーマに合わない出力は、ラボの専用の例外で
  拒否する。例外は失敗の理由を閉じた語彙で持つ（例: 読めない / スキーマに合わない）。モデルへの自動の再要求はしない。
  例外の文面には、モデルの生の出力、プロンプト、system 文を含めない。API 呼び出しそのものの失敗は、段 2 の
  `CallFailedError` と同じ考え方（再試行の上限、理由の 2 分類）を引き継ぐ。
- Q: ストリーミングでの構造化出力（`streamText` + `partialOutputStream`、`useObject`）を段 4 で扱うか？
  → A: **推奨案（扱わない）**。`generateText` + `Output.object` だけに絞る。途中の部分オブジェクトはスキーマで検証
  できないため、入門段では混乱しやすい。解説の「次に学ぶこと」で触れるだけにする。
- Q: 「金曜までに」のような相対的な期日と、形は合うが存在しない日付（例: `2026-02-30`）を、どう扱うか？
  → A: **推奨案（基準日を渡す・実在日を検証）**。呼び出し側が基準日（今日、`YYYY-MM-DD`）を引数で渡し、関数はそれを
  モデルへの指示に含める。関数の中で現在時刻を読まないので、テストは決定論的になる。スキーマは `dueDate` の形に加えて
  実在する日付かも Zod で検証し、違反は「スキーマに合わない」の例外にする。

### Session 2026-11-29（plan）

- Q: 呼び出しの失敗（3.7 で再試行する）のあとに、スキーマに合わない応答が来たとき、3.3 の「生成要求をちょうど 1 回」を
  どう読むか？（実測: 503 のあとに違反の応答が来ると、SDK の再試行で生成要求は 2 回になり、投げるのは
  `NoObjectGeneratedError`。[research.md](research.md) I-3）
  → A: **plan の解釈（design の承認で確定）**。3.3 は「違反した応答のあとに、同じ要求の送り直しも修正を求める要求も
  足さない」ことを求める。呼び出しの失敗が起きなかったときの要求はちょうど 1 回、起きたときは「失敗した試行の数 + 1」。
  テストは両方のケースを固定する（[plan.md](plan.md)「spec への追記」、research.md ADR-6）。
- Q: 抽出失敗エラーは SDK のエラーを原因（`cause`）として持つか？（前提「失敗原因の保持」）
  → A: **持たない**。`NoObjectGeneratedError.text` は生の応答、`TypeValidationError.value` はモデルが出した値を持ち、
  `cause` から 3.6 で禁じた情報に届くため（research.md I-4、ADR-4）。呼び出し失敗エラーは段 2 のまま `cause` を持つ。

## Scope

- In scope（Clarifications 2026-11-29 で確定）:
  - `src/lib/ai/extract-task.ts`: モデルを引数で受け取り、自由文と基準日から 1 件のタスク（`title`、`priority`、
    `dueDate`）を `generateText` + `Output.object({ schema })` で取り出す関数と、その Zod スキーマ
  - スキーマ違反（読めない出力、型・列挙・実在日の違反）を専用の例外で拒否すること（理由は閉じた語彙、再要求なし、
    文面に生の出力を含めない）。API 呼び出しの失敗の扱いは段 2 を引き継ぐ
  - `generateObject` / `streamObject` を使っていないことのリポジトリ走査テスト（段 4 の合格条件、原則 5）
  - 手動スクリプト（mise のタスク 1 つ、ローカルの Ollama、`verify` 外）
  - ユニットテスト（`ai/test` のモックモデル）
  - `docs/stages/4-structured-output.md`
- Out of scope（Clarifications 2026-11-29 で確定）: 複数件の抽出（`Output.array`）、`Output.choice` / `Output.json`、
  ストリーミングの構造化出力（`partialOutputStream`、`useObject`）、画面と API ルート、スキーマ違反時の自動の再要求、
  ツールと承認・停止条件 3 種（段 5）、`AI_PROVIDER` による切り替え（段 6）、入力の上限とレート制限（段 8）

### 前提（spec 作成時に置いた仮定。plan で覆す場合は Clarifications に記録する）

- **抽出の指示文**: モデルへ渡す system 文はモジュールに置いた固定の文で、基準日だけを差し込む。自由文は user 役割の
  メッセージとしてだけ渡し、system 文には埋め込まない（1.5、1.6）。
  - 根拠: 段 3 と同じく、指示（サーバー側）とデータ（利用者の入力）を分ける形を先に示す。自由文に「priority は high に
    せよ」と書かれていても、それは抽出の対象のデータであり、段 8（プロンプトインジェクションの基本）で扱う話題の入口になる。
- **余分な項目**: モデルの出力が 3 項目以外のキーを持つ場合も「スキーマに合わない」とする（2.6）。
  - 根拠: 結果の形を 3 項目に固定すると、学習者はスキーマに書いたものだけが返ると信頼できる。黙って捨てる案は、
    スキーマとモデルの出力のずれを隠す。
- **期日の意味の範囲**: `dueDate` は形（`YYYY-MM-DD`）と実在する日付であることだけを検証する。基準日より前の日付は
  拒否しない（期限切れのタスクもありうる）。相対的な期日を正しい日付へ直したかどうかはモデルの質の問題で、テストの
  合否には使わない。
- **入力の上限**: 自由文の長さの上限は段 8 で扱い、段 4 では設けない。
- **失敗原因の保持**: エラーのメッセージは生の出力・自由文・system 文を含まない（3.6）。SDK のエラーを原因として
  持つかどうかは plan で決める。持つ場合、その中に生の出力が入りうることを解説と型の説明に書き、ログには型だけを
  出す（段 2 の `CallFailedError` の `cause` と同じ扱い）。
- **走査の範囲**: 禁止 API の走査はコード（`src/`・`scripts/`・`tests/`）を対象にし、散文（`docs/`・`specs/`・
  `.sdd/`・`AGENTS.md`）は対象にしない。解説は「`generateObject` を使わない」理由を書く必要があるため。コード中の
  コメントに名前を書いても走査は失敗する（4.2）。
- **Zod の検証の呼び方**: plan §5 の「Zod 4.6 の `.validate()`」が指す API（Zod のメソッドか、AI SDK のスキーマの
  検証か）は、plan の research で確かめて記録する。要件は「抽出スキーマで検証する」ことだけを定める。
- **漏えい防止の脅威モデル**: 3.6・6.7 の「含めない」「表示しない」は、通常の実装の回帰（SDK のエラーの本文を
  そのまま投げる変更など）を防ぐための要件で、テストを意図的にすり抜ける書き換えまでは対象にしない（段 2 の振り返り
  の Mistake Record、段 3 の前提と同じ）。

## Glossary

| Term | Definition |
|------|------------|
| 抽出関数 | `src/lib/ai/extract-task.ts` が公開する、自由文から 1 件のタスクを取り出す関数。AI SDK の `generateText` を `output: Output.object({ schema })` 付きで呼ぶ。言語モデルを引数で受け取る。名前と引数の形は plan で決める |
| 抽出設定 | 抽出関数が受け取る 3 項目: `text`（自由文）、`referenceDate`（基準日）、`maxRetries` |
| 自由文 | 利用者が書いた、タスクを含む文。例:「金曜までに見積もりを送る、急ぎ」 |
| 基準日 | 相対的な期日（「金曜」「明日」）の起点になる日付。`YYYY-MM-DD` の文字列で、呼び出し側が渡す |
| タスク | 抽出の結果。`title`、`priority`、`dueDate` の 3 項目だけを持つ |
| 抽出スキーマ | タスクの形を定める Zod のスキーマ。`title` は空白以外の文字を 1 つ以上含む文字列、`priority` は `low` / `medium` / `high` のいずれか、`dueDate` は実在する日付を表す `YYYY-MM-DD` の文字列か `null` |
| 実在する日付 | グレゴリオ暦に存在する年月日。`2026-02-30`、`2026-13-01`、平年の `02-29` は実在しない |
| スキーマ違反 | モデルの応答が、JSON として読めないか、読めても抽出スキーマに合わないこと |
| 抽出失敗エラー | スキーマ違反のときに抽出関数が投げる、ラボの専用のエラー。理由を閉じた語彙（`unparsable`、`schema-mismatch`）の 1 つとして持つ |
| 呼び出し失敗エラー | モデルの呼び出しそのもの（接続、レート制限、認証など）が失敗したときのエラー。段 2 の `CallFailedError` の考え方（理由 `retries-exhausted` / `not-retryable` と試行回数）を引き継ぐ |
| 設定エラー | 抽出設定の値が不正なときに、モデルを呼ぶ前に投げるエラー。不正だった項目の名前を持つ |
| 生成要求 | モデルへの 1 回の要求。モックモデルが内容（メッセージ、応答の形式）を記録できる |
| 応答の形式 | 生成要求に含まれる、モデルに JSON での応答を求める指定。抽出スキーマから作った JSON スキーマを持つ |
| 禁止 API | `generateObject` と `streamObject`（憲章 原則 5） |
| 走査テスト | リポジトリのコードに禁止 API が現れないことを確かめるユニットテスト |
| 抽出スクリプト | `scripts/` に置く、Ollama のモデルで抽出関数を 1 回呼ぶ手動の実行例。名前は plan で決める |
| モックモデル | `ai/test` が提供するモックの言語モデル（`MockLanguageModelV4`）。応答のテキスト・usage・失敗を決められ、生成要求の回数と内容を記録できる |
| allowlist | `src/lib/ai/model-allowlist.ts`。モデル ID の唯一の定義 |
| 解説 | `docs/stages/4-structured-output.md` |
| research.md | `specs/004-structured-output/research.md`。公式ドキュメントと実測による根拠の記録 |
| 非空虚 | 対象のロジックを壊すと、そのテストが失敗することを確認済みであること |

## Requirements

<!--
Generated by /sdd-spec in EARS format. Each requirement heading carries a
leading NUMERIC id only (e.g. "Requirement 1"). Acceptance criteria are
numbered hierarchically (1.1, 1.2). Keywords WHEN / WHILE / IF / THEN /
WHERE / THE / SHALL are kept in English; the rest is Japanese.
-->

### Requirement 1: モデルを注入する抽出関数

学習者として、`generateText` に `Output.object({ schema })` を渡すだけで LLM の出力が型付きのデータになることを、
モデルを差し替えられる 1 つの関数で学びたい（plan §5 段 4、憲章 原則 5・7、Clarifications 2026-11-29）。

**Acceptance Criteria**

1.1 THE 抽出関数 SHALL 言語モデルを引数で受け取り、関数の内部でプロバイダやモデルを生成しない。

1.2 THE 抽出関数 SHALL 抽出設定として `text`、`referenceDate`、`maxRetries` の 3 項目だけを受け取り、`text` と
`referenceDate` を必須、`maxRetries` を省略可能とする。

1.3 IF 呼び出し側が抽出設定に 3 項目以外のキーを書いた場合、THEN THE 型検査（`mise run typecheck`）SHALL 失敗する。

1.4 WHEN 抽出関数を呼んだとき、THE 抽出関数 SHALL ツールを含まない、ストリーミングでない 1 回の生成をモデルへ要求し、
その生成要求に、抽出スキーマから作った JSON スキーマを持つ応答の形式を含める。

1.5 WHEN 抽出関数を呼んだとき、THE 抽出関数 SHALL 自由文を、変えずに user 役割のメッセージ 1 件としてモデルへ渡し、
system 役割のメッセージには含めない。

1.6 WHEN 抽出関数を呼んだとき、THE 抽出関数 SHALL 基準日の文字列と、`title`・`priority`・`dueDate` の 3 項目の意味を
含む system 役割のメッセージを 1 件、user 役割のメッセージより前にモデルへ渡す。

1.7 THE 抽出関数 SHALL 現在の日付や時刻を自分で読まず、相対的な期日の起点として基準日だけを使う。

1.8 WHEN `maxRetries` を省略して呼び出したとき、THE 抽出関数 SHALL 呼び出しの失敗に対する再試行の上限を 2 回とする
（試行は最大 3 回。段 2 の既定値と同じ）。

1.9 THE 抽出関数を含むモジュール SHALL サーバー専用の印（`server-only`）を持つ。

### Requirement 2: 抽出スキーマとタスクの結果

学習者として、スキーマに書いた 3 項目だけが、検証済みの型として返ることを確かめたい（Clarifications 2026-11-29 の
抽出対象と期日の決定、憲章 原則 7）。

**Acceptance Criteria**

2.1 WHEN モデルの応答が抽出スキーマに合うとき、THE 抽出関数 SHALL 応答の `title`、`priority`、`dueDate` を値を変えずに
結果のタスクとして返す。

2.2 WHEN モデルが入力と出力のトークン数を報告したとき、THE 抽出関数 SHALL それぞれを結果の usage の `inputTokens` と
`outputTokens` として同じ数値で返し、報告されなかった項目は 0 で埋めず「不明」を表す値にする（段 2 の 2.2・2.3 と同じ）。

2.3 THE 抽出関数の結果 SHALL タスク（3 項目）と usage（2 項目）だけを持ち、AI SDK の結果オブジェクトや AI SDK が定義する
型の値を含まない。

2.4 THE 抽出スキーマ SHALL `dueDate` が `null` の応答を受け入れ、`dueDate` のキーがない応答を受け入れない。

2.5 THE 抽出スキーマ SHALL `priority` が `low`、`medium`、`high` のいずれかと完全に一致する応答だけを受け入れる
（大文字・小文字の違いや前後の空白を含む値は受け入れない）。

2.6 THE 抽出スキーマ SHALL 3 項目以外のキーを持つ応答を受け入れない。

2.7 THE 抽出スキーマ SHALL `title` が文字列でない応答と、空白以外の文字を 1 つも含まない `title` の応答を受け入れない。

2.8 THE 抽出スキーマ SHALL `dueDate` が `YYYY-MM-DD` の形でない文字列の応答と、形は合うが実在しない日付
（例: `2026-02-30`、`2026-13-01`、`2027-02-29`）の応答を受け入れない。うるう年の `02-29`（例: `2028-02-29`）は受け入れる。

2.9 THE 抽出関数の結果のタスクの型 SHALL 抽出スキーマから導かれ、型の定義をスキーマと別に二重に書かない。

### Requirement 3: スキーマ違反は例外になる

学習者として、モデルが壊れた JSON やスキーマに合わないデータを返したとき、それが黙って通らず、理由の分かる例外に
なることを、モックで確かめたい（段 4 の合格条件「スキーマ違反が例外になる」、Clarifications 2026-11-29 の違反の扱い）。

**Acceptance Criteria**

3.1 IF モデルの応答のテキストが JSON として読めない場合（空のテキスト、途中で切れた JSON を含む）、THEN THE 抽出関数
SHALL 理由 `unparsable` の抽出失敗エラーで reject する。

3.2 IF モデルの応答が JSON として読めるが抽出スキーマに合わない場合（2.4〜2.8 のいずれか）、THEN THE 抽出関数 SHALL
理由 `schema-mismatch` の抽出失敗エラーで reject する。

3.3 WHEN 抽出関数が 3.1 または 3.2 で reject するとき、THE 抽出関数 SHALL `maxRetries` の値によらず、スキーマ違反の
応答のあとに、同じ要求の送り直しも修正を求める追加の要求もしない。生成要求の回数は、呼び出しの失敗（3.7）が起きなかった
ときちょうど 1 回、起きたときは失敗した試行の数 + 1 回とする（Clarifications「Session 2026-11-29（plan）」）。

3.4 THE 理由 `schema-mismatch` の抽出失敗エラー SHALL 違反した項目を、抽出スキーマの項目名（`title`、`priority`、
`dueDate`）と「余分な項目がある」ことを表す印で呼び出し側が判別できる形で持つ。

3.5 THE 抽出失敗エラー SHALL 呼び出し失敗エラーと設定エラーのどちらとも、呼び出し側が型で区別できる。

3.6 THE 抽出失敗エラーのメッセージと、3.4 の違反した項目の情報 SHALL 自由文、system 文、モデルの生の応答、
モデルが出力した値、余分な項目の名前を含まない。

3.7 IF モデルの呼び出しそのものが失敗した場合（接続、レート制限、認証など）、THEN THE 抽出関数 SHALL 段 2 と同じ規則
（[spec 002](../002-llm-call-basics/spec.md) の 4.1〜4.8）で再試行し、呼び出し失敗エラーで reject する。そのエラーの
メッセージは自由文と system 文を含まない。

### Requirement 4: 抽出設定の検証

学習者として、不正な設定がモデルを呼ぶ前に拒否されることを確かめたい（無駄な要求を起こさない。段 2 の
Requirement 3 と同じ考え方）。

**Acceptance Criteria**

4.1 IF `text` が空文字列、または空白文字だけの場合、THEN THE 抽出関数 SHALL モデルへの生成要求を 1 回も行わずに
設定エラーで reject する。

4.2 IF `referenceDate` が `YYYY-MM-DD` の形でないか、実在しない日付の場合、THEN THE 抽出関数 SHALL モデルへの生成要求を
1 回も行わずに設定エラーで reject する。

4.3 IF `maxRetries` が 0 以上の整数でない場合、THEN THE 抽出関数 SHALL モデルへの生成要求を 1 回も行わずに設定エラーで
reject する。

4.4 THE 4.1〜4.3 の設定エラー SHALL 不正だった設定項目の名前を呼び出し側が判別できる情報として持ち、`text` の本文を
含まない。

### Requirement 5: 禁止 API の走査

ラボの保守者として、`generateObject` / `streamObject` を誰かが書いたら、レビューを待たずにゲートが落ちてほしい
（段 4 の合格条件「`generateObject` の使用はリポジトリ走査で失敗」、憲章 原則 5 の検証）。

**Acceptance Criteria**

5.1 THE 走査テスト SHALL `src/`、`scripts/`、`tests/` の下のコードのファイル（走査テスト自身とテスト fixture を除く）を
走査し、禁止 API の名前が 1 つでも現れたら失敗する。

5.2 WHEN 走査テストが禁止 API を見つけたとき、THE 走査テスト SHALL 見つけたファイルのパスと行番号を失敗のメッセージに
含める。

5.3 THE 走査テスト SHALL 禁止 API を含むテスト fixture を検出できることを、同じテストファイルの中で確かめる（走査が
空振りしていないことの証拠）。

5.4 THE 走査テスト SHALL `mise run verify` の中で実行される。

5.5 THE 抽出関数のモジュール SHALL `Output.object` を使い、禁止 API を使わない。

### Requirement 6: Ollama で動かす抽出スクリプト

学習者として、API キーなしに手元の Ollama で本物のモデルに自由文からタスクを取り出させ、型付きの結果を見たい。
モデルがスキーマに合わない応答を返したときも、何が起きたかが分かる表示で止まってほしい（Clarifications 2026-11-29 の
動かし方の決定）。

**Acceptance Criteria**

6.1 WHEN 開発者が Ollama を起動し allowlist の `ollama` のモデルを取得済みの環境で抽出スクリプトを実行したとき、
THE 抽出スクリプト SHALL 抽出関数を通じてそのモデルを呼び、取り出したタスク（3 項目）と usage を標準出力に表示して
終了コード 0 で終わる。

6.2 THE 抽出スクリプト SHALL 自由文を自身の定数として持ち、コマンドライン引数を受け取らない。基準日には、実行した
環境の今日の日付を `YYYY-MM-DD` で渡す。

6.3 THE 抽出スクリプト SHALL モデルを `src/lib/ai/ollama.ts` の生成関数から得て、モデル ID の文字列と Ollama の
接続先を自身に書かない。

6.4 IF 抽出スクリプトが Ollama に接続できない場合、THEN THE 抽出スクリプト SHALL 標準エラーに Ollama の起動方法と、
allowlist の `ollama` のモデルを取得する `ollama pull` コマンドを表示し、終了コード 1 で終わる。

6.5 IF Ollama に接続できたが、allowlist の `ollama` のモデルが取得されていない場合、THEN THE 抽出スクリプト SHALL
標準エラーにそのモデルを取得する `ollama pull` コマンドを表示し、終了コード 1 で終わる。

6.6 IF 抽出関数が抽出失敗エラーで reject した場合、THEN THE 抽出スクリプト SHALL 標準エラーに理由（`unparsable` /
`schema-mismatch`）と、`schema-mismatch` なら違反した項目を表示し、終了コード 1 で終わる。

6.7 THE 抽出スクリプト SHALL モデルの生の応答と system 文を出力せず、API キーを表す環境変数を読まない。

6.8 THE `mise.toml` SHALL 抽出スクリプトを 1 つのコマンドで実行するタスクを持つ。

6.9 THE verify タスク、security タスク、lefthook のフック、CI SHALL 抽出スクリプトを実行しない。

### Requirement 7: 合格判定テスト

学習者とラボの保守者として、段 4 の到達をネットワークも API キーもない環境で、同じ結果になるテストで判定したい
（plan §5 段 4 の合格条件、憲章 原則 3・4・5）。

**Acceptance Criteria**

7.1 THE 合格判定テスト SHALL `tests/unit/` に置き、モックモデルだけを使って抽出関数を検証し、実 LLM、Ollama、
ネットワークに接続しない。

7.2 THE 合格判定テスト SHALL 成功時の結果（2.1〜2.3）と、生成要求の内容（1.4〜1.6: 応答の形式、メッセージの役割と順序、
基準日の受け渡し）を、モックモデルが記録した生成要求で検証する。

7.3 THE 合格判定テスト SHALL 抽出スキーマの各規則（2.4〜2.8）について、受け入れる応答と受け入れない応答の両方を
モックモデルの応答として与えて検証する。

7.4 THE 合格判定テスト SHALL スキーマ違反の例外（3.1〜3.6）、とくに違反の応答のあとに生成要求が足されないこと（3.3。
呼び出しの失敗がなければちょうど 1 回）を、
`maxRetries` に 1 以上を指定した状態で検証する。

7.5 THE 合格判定テスト SHALL 呼び出しの失敗（3.7）と設定の拒否（4.1〜4.4）を、モックモデルへの生成要求の回数を数えて
検証する。

7.6 THE 合格判定テスト SHALL 1.3（3 項目以外のキーで型検査が失敗する）、1.9（サーバー専用の印）、2.9（タスクの型が
スキーマから導かれる）を、`mise run verify` の中で検査する。

7.7 WHEN 開発者が `mise run verify` を実行したとき、THE verify タスク SHALL 段 4 の合格判定テストと走査テストを実行し、
API キーを表す環境変数が 1 つもなくネットワークに接続できない状態でも、接続できる状態と同じ合否を返す。

7.8 THE 段 4 の各合格判定テスト SHALL 実装より先に追加して失敗を確認し、その記録を残す。

7.9 THE 段 4 の各合格判定テスト SHALL 非空虚であることを実装時に確認し、壊した箇所と失敗のメッセージを research.md に
記録する。生き残った変異は、テストで閉じる・等価または二重の防御として記録する・ユーザーに上げる、のいずれかに分ける
（段 3 の振り返りの Prevention）。

7.10 THE 合格判定テスト SHALL 抽出スクリプトを実行の対象にしない。

### Requirement 8: 解説（`docs/stages/4-structured-output.md`）

学習者として、段 4 を「読む → 動かす → 改造する → テストで合格を確かめる」で進め、扱わなかった構造化出力の使い方を
どこで学べるかも知りたい（憲章 原則 2、Clarifications 2026-11-29 のストリーミングの決定）。

**Acceptance Criteria**

8.1 THE 解説 SHALL 「読む」「動かす」「改造する」「テストで合格を確かめる」の 4 節をこの順で持つ。

8.2 THE 解説の「読む」節 SHALL `Output.object({ schema })`、抽出スキーマ（文字列・列挙・`null` を許す項目・実在する
日付の検証）、スキーマが応答の形式としてモデルに渡ることと応答の検証に使われることの 2 つの役目、スキーマ違反の 2 つの
理由、基準日を引数で渡す理由、`generateObject` / `streamObject` を使わない理由を説明し、それぞれが抽出関数のどこに
当たるかを示す。

8.3 THE 解説の「動かす」節 SHALL Ollama の起動、allowlist の `ollama` のモデルの取得、抽出スクリプトを実行する mise
タスク、成功時に表示される内容（タスクの 3 項目と usage）の順に手順を示す。

8.4 THE 解説の「改造する」節 SHALL 抽出スキーマか自由文を書き換えて、抽出スクリプトの出力かテストの結果の違いを
確かめる課題を 1 つ以上持ち、そのうち 1 つは抽出スキーマに項目を足すか規則を変える課題とする。

8.5 THE 解説の「テストで合格を確かめる」節 SHALL 段 4 の合格条件（スキーマ違反が例外になる、禁止 API の使用が走査で
失敗する）ごとに、合格を判定するテストのパスを示し、そのパスはリポジトリに実在する。

8.6 THE 解説 SHALL 段 4 で扱わない話題（ストリーミングの構造化出力と `useObject`、複数件の抽出 `Output.array`、
スキーマ違反のときの再要求、ツール）について、扱う段（段 5）または `from-genai-to-agentic-ai` か AI SDK の文書への
リンクを示し、兄弟リポジトリの本文を写さない。

8.7 THE 解説 SHALL モデル ID の文字列を書かず、allowlist を参照する形でモデルを示す。

### Requirement 9: 依存と統治文書の同期

ラボの保守者として、段 4 を新しい依存なしに入れ、文書と実物を一致させたい（憲章 原則 9・10）。

**Acceptance Criteria**

9.1 THE `package.json` SHALL 段 4 で第三者依存を増やさない。plan が追加を宣言した場合に限り、その依存だけを、既存の
依存で代替できない理由とともに追加する（原則 10）。

9.2 THE research.md SHALL 段 4 が依拠する API の主張（`Output.object` の書き方、応答の形式として生成要求に入る内容、
JSON として読めない場合とスキーマに合わない場合に SDK が投げるエラーとその見分け方、スキーマ違反のときに SDK が
再試行するかどうか、モックモデルで JSON の応答を返す方法、plan §5 の「Zod 4.6 の `.validate()`」が指す API）を、
同梱の文書（`node_modules/ai/docs/`）の確認と実行の結果で記録する。

9.3 THE 段 4 で追加・変更するファイル SHALL allowlist 以外にモデル ID を含まず、`mise run check:model-ids` が成功する。

9.4 THE 段 4 で追加・変更するファイル SHALL `src/lib/ai/ollama.ts` 以外に Ollama の接続先とプロバイダの生成を含まず、
段 3 の唯一の定義の走査（`tests/unit/chat-contract.test.ts`）が成功する。

9.5 THE `AGENTS.md` SHALL "Current state"、コマンド表（抽出スクリプトのタスク）、Architecture の `src/` の記述を段 4
完了後の状態に更新する。

9.6 THE steering（`tech.md` と `structure.md` の状態注記と Directory Map）SHALL 段 4 で足したファイルに合わせて
更新される。

## Non-Functional Requirements

- **オフライン・決定論**: 段 4 の合格判定テストと走査テストは API キーとネットワークを必要とせず、同一コミットで同じ
  合否を返す（7.1、7.7）。抽出関数が現在時刻を読まないので、テストの結果は実行した日付に依存しない（1.7）。Ollama への
  接続は抽出スクリプトの手動実行に限る（6.9）。
- **テストの実行時間**: モックだけを使う合格判定テストは、1 件あたり 1 秒以内に終わる（既定レーンの開発機）。
  子プロセスを起動するテストと `mise` を呼ぶテストは、既存の慣例（120 秒のタイムアウト）に従い対象にしない。
  1 秒をテストのタイムアウトで強制するかは plan で決める（段 3 の振り返りの Next Actions 5）。実装時に計測した数値を
  タスクの記録に残す。
- **抽出スクリプトの応答性**: Ollama が起動していない環境で、抽出スクリプトは実行開始から 15 秒以内に 6.4 の案内を
  表示して終わる。初回実装時に、前提（Ollama が止まっていること）を確かめる行を含むスクリプトで実測し、research.md に
  記録する（段 3 の振り返りのパターン「手動の確認は前提を自分で確かめる」）。
- **セキュリティ**: 抽出関数と抽出スクリプトは、自由文、system 文、モデルの生の応答をエラーのメッセージやログに出さない
  （3.6、3.7、4.4、6.7）。抽出関数のモジュールはクライアントバンドルに入らない（1.9）。
- **版の扱い**: テストと文書は版番号を合否の条件にしない。文書に書く版番号は確認日つきの参考値とする（憲章 原則 9）。
- **言語**: spec、解説、steering の散文は日本語。コード、識別子、コメント、パス、コミットメッセージ、`AGENTS.md` は英語。
  抽出スクリプトの表示の文面と抽出関数の system 文は英語にする（コードの言語の規則 D6）。

## Out of Scope / Future Work

- ストリーミングの構造化出力（`streamText` の `partialOutputStream`、`elementStream`）と `useObject` の画面。
- `Output.array`（複数件の抽出）、`Output.choice`、`Output.json`。
- 抽出の画面と API ルート（境界の HTTP 検証は段 3 で扱った）。
- スキーマ違反のときの自動の再要求や修正（repair）。`from-genai-to-agentic-ai` の該当モジュールへ案内する。
- ツールの入力スキーマと承認（段 5）。
- `AI_PROVIDER` による切り替え（段 6）。
- 自由文の長さの上限、レート制限、プロンプトインジェクション対策（段 8）。
- タイムアウトと中断（`abortSignal`）。段 5 の実行時間の停止条件で扱う。
- 抽出の質の評価（相対的な期日を正しく直したか、優先度の判定が妥当か）。段 7 のルールベース採点の入口。

---

_Initialized: 2026-11-29T04:47:55Z_ | _Requirements generated: 2026-11-29_
