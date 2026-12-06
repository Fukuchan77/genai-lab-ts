# 007-testing-and-simple-evals — Implementation Tasks

`/sdd-tasks` が生成した。規則は `~/.claude/sdd/rules/tasks-generation.md` と
`tasks-parallel-analysis.md`。要件は [spec.md](spec.md)、設計は [plan.md](plan.md)、根拠と実装時の記録は
[research.md](research.md)、既存コードとの差分は [gap-analysis.md](gap-analysis.md)、要件との対応表は
[traceability.md](traceability.md)。

## 規約

- `- [ ]` 未着手、`- [x]` 完了、`- [ ]*` 後回し可の任意テスト（本 spec にはない。合格判定テストはすべて必須）。
- `(P)` は、依存がなく、`_Boundary:_` が同じ波のどのタスクとも重ならないタスクだけに付ける。
- すべてのタスク（major と sub）が `_Boundary:_` と `_Depends:_` を持つ。`_Requirements:_` は受け入れ基準の番号だけを
  カンマ区切りで並べる。
- `_Traces:_` の ID: `REQ-00n` / `REQ-01n` は spec.md の Requirement n。`DES-3.n` は plan.md「Components」の C`n`
  （DES-3.1 = C1 EvalCases、DES-3.2 = C2 EvalScore、DES-3.3 = C3 EvalRun、DES-3.4 = C4 EvalScript、DES-3.5 = C5
  ChildNetworkGuard、DES-3.6 = C6 ProcessCleanup、DES-3.7 = C7 CoverageGate、DES-3.8 = C8 E2EBudget、DES-3.9 = C9
  AcceptanceTests、DES-3.10 = C10 StageGuide、DES-3.11 = C11 GovernanceSync）。「Interfaces / Contracts」と
  「Error Handling & Edge Cases」は ID を持たず、それを実装する C の ID に含める。
- 括弧に入れた数字（`（1.1）`）は受け入れ基準の番号。タスクを指すときは「タスク 1.1」と書く。
- **タスクごとに RED → GREEN**（憲章 原則 4）: 各タスクは、先に失敗するテストを書いて **RED を確認してから**実装し、gate が
  緑の状態で終わる。追加したテストが最初から通るとき（既存の実装で満たされるとき）は、そのタスクの中で対象を 1 か所わざと
  壊して失敗を確かめ、戻してから報告に書く。
- **変異は波ごと**（段 5・6 の振り返り）: 各リーフタスクの `_Prove:_` は、`_Done when:_` の主張 1 つにつき変異 1 つを持つ。
  ワーカーはそのタスクの波の中で変異を入れ、テストが赤になることを確かめて戻す。タスクをまたぐ主張は、観察できる後の
  タスクの `_Prove:_` に `(from <id>)` で置き、前のタスクには `deferred to <id>` と書く。生き残った変異は、テストで閉じる・
  契約の文（spec・plan・ADR の引用）を添えて等価または二重の防御と記録する・ユーザーに上げる、のどれかに分ける。契約の文を
  引用できない「等価」は書かない。変異は `_Boundary:_` の外のファイル（走査の対象のソースなど）に一時的に入れてよいが、
  確かめたらすぐ戻し、コミットに含めない（`git diff` が境界の中だけであることを報告に書く）。子プロセスと時間に関わる
  主張（タスク 3.1、3.3、5.1、5.2）は、遅延の変異（相手の起動や終わりを数秒遅らせる）でも空振りしないことを確かめる
  （`.sdd/patterns/process-tests-observe-state-not-assume-it.md`）。
- **記録の置き場**: research.md に次の R 節を足す。R-1 手動の確認（タスク 8.1）、R-2 RED と GREEN（タスク 8.2 がまとめる）、
  R-3 非空虚（変異。タスク 8.2 がまとめる。6.5・7.3・9.6 の記録）、R-4 verify・オフライン・カバレッジ・時間・Node 27
  （タスク 8.3）。research.md を書くのはタスク 8.1、8.2、8.3 だけにする。ほかのタスクは、RED の失敗のメッセージ、GREEN の
  コマンド、変異とその結果、計った時間を作業の報告に残し、オーケストレーターがその major タスクの Implementation Notes に
  写す（タスク 8.2 はそこから R-2・R-3 を作る）。記録の数の横には、その数を出したコマンドを書く（段 6 の予防策）。
- **テストの時間**（8.3、NFR、tech.md Testing）: モックだけを使う `describe` は `{ timeout: 1000 }`、子プロセスを起動する
  `describe` は `{ timeout: 120_000 }` にする。`taskArgv` は `mise tasks ls --json` を子プロセスで読むので、モックだけの
  ファイルで argv が要るときは `beforeAll` で 1 回だけ読み、各テストは 1 秒の上限の中で終わらせる。テストを足したタスクは、
  追加した `describe` の最も遅い 1 件の時間を報告に数値で書く。
- **呼び出しの失敗のモック**（plan C9）: `runEval` は `maxRetries` を渡さず SDK の既定の再試行（待ち時間つき）が効くので、
  呼び出しの失敗のモックは再試行されない失敗（`APICallError` の `isRetryable: false`、たとえば 401）にする。再試行の尽きる経路
  （`retries-exhausted`）は段 2・4 のテストが持つので、段 7 では作らない。
- **ケースごとの応答のモック**（research I-10、ADR-6）: 評価の流れのテストは、`MockLanguageModelV4` の `doGenerate` を関数の形で
  渡し、受け取ったプロンプト（ユーザーのメッセージ）からケースを引いて応答を返す。呼び出しの順に依らない。
- **漏えいの検査の形**（`.sdd/patterns/leak-check-inspects-the-whole-error.md`）: 入力文と `title` とモデルの生の応答に目印の語を
  入れ、結果・エラーの全体（`message`、`cause` の連なり、列挙できるすべてのプロパティ、`JSON.stringify` の結果）、表示の全行、
  子プロセスの標準出力・標準エラーの全体に目印が無いことを調べる。エラーは全体を `toEqual` で比べる。
- **`eval` の直後の `(` を書かない**（research Risks、`tests/unit/agent-scans.test.ts`）: `src/`・`scripts/`・`tests/` では、
  コメントと文字列の中でも `eval` の直後に `(` を置かない（`mise run eval (…)` も当たる）。識別子は `runEval`・`evaluate`・
  `EvalReport` のように、`eval` の後に `(` が来ない形にする。Node の `--eval` 引数は `"--eval",` の形なので当たらない。
  各タスクの gate の `mise run test` で `agent-scans.test.ts` が緑であることを見る。
- **モデル ID を書かない**（2.7、10.7、段 4・6 の再発）: 評価セット・解説・テスト・specs・steering・research にモデル ID の
  文字列を書かない。テストは `MODEL_ALLOWLIST` から取り、記録では `<allowlist の ollama のモデル ID>` と伏せる。`check:model-ids`
  は `specs/` を読まないので、`/sdd-ship` の各波で `specs/007-testing-and-simple-evals/` と `.sdd/steering/` を allowlist の値で
  grep する（`grep -rnF -f <値の一覧>`。0 件を報告に書く）。
- **環境の読み書き**: テストのプロセスは `process.env` を読まず、書き換えない（段 6 の 6.3）。子プロセスへは、5 つの名前
  （`AI_PROVIDER`・`AI_MODEL`・`OPENAI_API_KEY`・`ANTHROPIC_API_KEY`・`GOOGLE_GENERATIVE_AI_API_KEY`）をすべてオブジェクトリテラルの
  キーで明示して渡す（`""` を含む）。偽のキーは `changeme`。
- **Node が直接読むコード**（AGENTS.md Code rules）: `scripts/eval.ts`・`scripts/eval-session.ts` と、それが読む `src/lib/ai/eval-*.ts` は
  消せる構文だけを使い、型は `import type`、相対の import は `.ts` の拡張子つき（`mise run typecheck` と
  `tests/unit/node-run-imports.test.ts`）。
- `_Boundary:_` は plan.md「File Structure Plan」の表のファイルだけ。`spec.json` は SDD コマンドが更新するため担当タスクを
  置かない。`traceability.md` は `/sdd-tasks` が作り、`/sdd-ship` が Test と Commit の列を埋める。`.sdd/reviews/` の敵対的
  レビューの記録は `/sdd-impl` と `/sdd-ship` の手順で作る（`codex exec -o` で最後のメッセージだけを保存する。
  `tests/unit/review-size.test.ts` が 400 行を超えるファイルを拒否する）。
- **ブランチとコミット**: tasks の承認のあと、`/sdd-autopilot` の impl 段が `main` から `feat/007-testing-and-simple-evals` を作り、
  未コミットの `specs/007-testing-and-simple-evals/` と `.sdd/reviews/007-testing-and-simple-evals-plan-*.md` を 1 つの `docs(spec)`
  コミットにする（`.sdd/reviews/.codex-*` の作業ファイルはコミットしない）。各波は `/sdd-ship` がコミットする。タスク 1 は
  `build(deps):` のコミットにし、本文に `@vitest/coverage-v8` 5.1.2 の release note（npm か GitHub のリリースのページ）を挙げる。
- **レビュー**: 各波の敵対的レビューは、作者と別の系統（Codex）が行う。Codex が使えないときは `sdd-reviewer` に切り替え、
  その旨をレビューの記録に書く。
- **脅威の範囲**: 1.9・2.6・3.7・4.6 の漏えいの検査と、5.x の遮断・走査は、通常の実装の回帰（結果に入力文を入れる、エラーに
  `cause` を持たせる、子プロセスを遮断なしで起こすなど）を防ぐためのもので、テストを意図的にすり抜ける書き換えまでは対象に
  しない（spec「前提」の漏えい防止の脅威モデル）。この範囲を敵対的レビューの依頼文にも書く。同じ種類の回避の指摘が 2 回
  続いたら、範囲をユーザーに確かめる。
- `ollama serve`・`ollama pull` のような学習者の環境の操作は、auto mode で拒否されたらユーザーに実行を頼み、`manual-check.sh` の
  結果のブロックを記録する（タスク 8.1）。
- 大きくなりやすいタスク（2.3、3.1、5.1）は、実装中に 3 時間を超えそうなら各タスクの末尾に書いた継ぎ目で分け、番号は
  振り直さず Implementation Notes に記録する。

## 波と並列化

`/sdd-fleet` は `_Depends:_` の依存グラフから波を作り、境界の重なるタスクを同じ波に入れない。次の表はその規則で作った波で、
`/sdd-autopilot` の impl 段はこの順に 1 波ずつ進める。複数のタスクが書くファイルは依存でつないで直列にした:
`tests/unit/helpers/sandbox.ts`（3.1 → 3.3 → 5.1 → 5.2）、`tests/unit/sandbox.test.ts`（3.1 → 5.1 → 5.2）、
`tests/unit/child-network-guard.test.ts`（3.1 → 3.2）、`mise.toml`（4.2 → 5.1 → 5.2）、`tests/unit/gate-self-check.test.ts` と
`tests/unit/verify-offline-contract.test.ts`（5.1 → 5.2）、`research.md`（8.1 → 8.2 → 8.3）。

| 波 | タスク | 前提 | 境界が重ならない根拠 |
|----|--------|------|----------------------|
| 1 | 1、2.1、3.1 | なし | 1 は `package.json`・`pnpm-lock.yaml`・`repo-policy.test.ts`、2.1 は `eval-cases.ts`・`eval-cases.test.ts`、3.1 は `child-network-guard.mjs`・`sandbox.ts`・`child-network-guard.test.ts`・`sandbox.test.ts` |
| 2 | 2.2、3.2、3.3 | 2.1 / 3.1 / 3.1 | 2.2 は `eval-score.ts`・`eval-score.test.ts`、3.2 は `model-choice.test.ts`・`child-network-guard.test.ts`、3.3 は `sandbox.ts`・`model-startup.test.ts` |
| 3 | 2.3 | 2.2 | 1 つだけ（`eval-run.ts`・`eval-run.test.ts`） |
| 4 | 2.4、4.1 | 2.3 | 2.4 は `eval-contract.test.ts`、4.1 は `scripts/eval-session.ts`・`eval-session.test.ts` |
| 5 | 4.2 | 4.1、3.2 | 1 つだけ（`scripts/eval.ts`・`mise.toml`・`eval-script.test.ts`・`model-contract.test.ts`） |
| 6 | 5.1 | 1、2.4、4.2、3.3 | 1 つだけ（`vitest.config.ts`・`mise.toml`・`sandbox.ts`・`sandbox.test.ts`・`gate-self-check.test.ts`・`verify-offline-contract.test.ts`） |
| 7 | 5.2 | 5.1 | 1 つだけ（`mise.toml`・`sandbox.ts`・`sandbox.test.ts`・`gate-self-check.test.ts`・`verify-offline-contract.test.ts`） |
| 8 | 5.3 | 5.2 | 1 つだけ（`gate-values.test.ts`） |
| 9 | 6、7.1、7.2、7.3 | 5.3 | 6 は `docs/stages/`、7.1 は憲章、7.2 は `AGENTS.md`・`README.md`、7.3 は steering の 2 ファイル |
| 10 | 8.1 | 6 | 1 つだけ。ユーザーの環境（Ollama）と操作が要るので `/sdd-impl` で対話しながら行う |
| 11 | 8.2 | 8.1、7.1、7.2、7.3 | 1 つだけ（research.md の R-2・R-3。全タスクの記録が揃ってから） |
| 12 | 8.3 | 8.2 | 1 つだけ。すべてのファイルが確定してから verify を行う |

**カバレッジを入れる位置**: 分岐カバレッジのしきい値（タスク 5.1）は、`src/lib/` に足すコード（タスク 2.1〜2.4）とそのテストが
揃った後の波 6 で入れる。それより前の波の `mise run test` はカバレッジを計測しない。波 6 からは、各ワーカーの `mise run test`
が計測としきい値を含む。

**同じ波のワーカーの gate（E2E のポート）**: `mise run verify` の最後の `e2e`（`@smoke`）はポート 3100 に固定されるので、
2 つ以上のタスクを持つ波では、E2E を走らせるワーカーを 1 つに限る（E2E の担当）。担当は波 1 がタスク 1（依存を足す）、
波 2 がタスク 3.3、波 4 がタスク 4.1、波 9 がタスク 7.2。担当のワーカーは `mise run verify` を、それ以外のワーカーは
`verify` のうち `e2e` を除く 5 つ（`mise run check`、`typecheck`、`check:model-ids`、`check:secrets`、`test`）を自分の gate に
する。`/sdd-fleet` の統合 gate（マージ後の `mise run verify`）が波ごとに `e2e` を 1 回確かめる。各 worktree は最初に
`mise trust` と `pnpm install --frozen-lockfile` を行う。

`(P)` は、同じ波のほかのタスクと境界が重ならず、自分のテストで完結するタスクに付けた。1 タスクだけの波（3、5、6、7、8、
10、11、12）と、ユーザーとのやりとりが要るタスク 8.1 には付けない。

---

## 1. 依存の追加

- [x] 1 (P) `@vitest/coverage-v8` を、宣言の検査を先に書いて exact で足す
  - 決定（plan C7、Constitution Compliance の原則 10、research I-1・I-5、ADR-1）: devDependency `@vitest/coverage-v8` を exact
    `5.1.2` で足す（`vitest` 5.1.2 と同じ版に縛られる）。足す前に `pnpm view @vitest/coverage-v8@5.1.2 time peerDependencies` で、
    公開から 24 時間を過ぎていることと peer の `vitest` がいまの版と合うことを確かめ直す（違えば同じ組の版を選び、選んだ版と
    理由を報告する）。`pnpm-workspace.yaml` は変えない（`minimumReleaseAge: 1440`、`minimumReleaseAgeExclude` なし）。
    このタスクではカバレッジを有効にしない（`vitest.config.ts` と `mise.toml` の `test` はタスク 5.1）。
  - RED: `tests/unit/repo-policy.test.ts` の devDependencies の名前の集合（等式）に `@vitest/coverage-v8` を足し、パッケージが無い
    状態でこの検査が名前を挙げて落ちることを確かめる。版の番号そのものは検査しない（憲章 原則 9）。
  - GREEN: `pnpm add -D -E @vitest/coverage-v8@5.1.2`。gate と `mise run security` が緑。
  _Boundary:_ `package.json`, `pnpm-lock.yaml`, `tests/unit/repo-policy.test.ts`
  _Depends:_ none
  _Requirements:_ 11.1
  _Traces:_ REQ-011, DES-3.7, DES-3.9
  _Done when:_ `package.json` の devDependencies が `@vitest/coverage-v8` を宣言し、その版が exact で、ロックファイルがそれを解決して
  `pnpm install --frozen-lockfile` が通る
  _Prove:_ 宣言する → `package.json` から `@vitest/coverage-v8` の行を消すと `repo-policy.test.ts` の名前の集合の検査が赤; 版が exact →
  版に `^` を付けると `repo-policy.test.ts` の exact pin の検査が赤; ロックファイルが解決する → `pnpm-lock.yaml` を
  `git show HEAD:pnpm-lock.yaml` の内容に戻すと `pnpm install --frozen-lockfile` が失敗する

### Implementation Notes

- タスク 1（コミット 6002e76）: RED は `repo-policy.test.ts` 1 failed / 53 passed（`-   "@vitest/coverage-v8",`）。GREEN は
  `pnpm add -D -E`、`mise run verify`（35 ファイル / 1416 テスト、E2E 2 件）と `mise run security` が緑。変異 3 件はすべて赤
  （行の削除、`^` の付与、ロックファイルを HEAD に戻すと `ERR_PNPM_OUTDATED_LOCKFILE`）。ロックファイルは +106 / -2 で、
  research I-1 の +107 / -2 と 1 行違う。I-1 に無い推移的依存 `ast-v8-to-istanbul`・`js-tokens`・`magicast`・`tinyrainbow` も入った。

---

## 2. 評価セット・採点・評価の流れ（`src/lib/ai/`）

_Boundary:_ `src/lib/ai/eval-cases.ts`, `src/lib/ai/eval-score.ts`, `src/lib/ai/eval-run.ts`, `tests/unit/eval-cases.test.ts`, `tests/unit/eval-score.test.ts`, `tests/unit/eval-run.test.ts`, `tests/unit/eval-contract.test.ts`
_Depends:_ none
_Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 8.2, 8.3, 9.1, 9.2, 9.3, 9.5
_Traces:_ REQ-001, REQ-002, REQ-003, REQ-008, REQ-009, DES-3.1, DES-3.2, DES-3.3, DES-3.9

- [x] 2.1 (P) 評価セットとその検証（`eval-cases.ts`）を、性質と拒否のテストを先に書いて作る
  - 決定（plan C1、「Data Model」、「Interfaces / Contracts」の `eval-cases.ts`、ADR-6）:
    - 公開: `EVAL_CASES: unknown`（「コミットされる生のデータ。型は `unknown` にして検証を飛ばせなくする」）、`EVAL_SET_SCHEMA`、
      `type EvalCase`、`parseEvalSet(raw: unknown): readonly EvalCase[]`、`class EvalSetError`（`name` は `"EvalSetError"`、`cause` なし、
      `issues: readonly EvalSetIssue[]`、message は `The eval set is invalid: <label>:<field>, ...`）、`EvalSetIssue`、`EvalSetField`。
    - フィールドの制約（plan「Data Model」のとおり）: `id` は「`/^[a-z0-9]+(?:-[a-z0-9]+)*$/`（kebab-case）。セットの中で重複しない
      （スキーマの `superRefine` で拒否）」。`text` は「`/\S/`（空白だけを拒否）」。`referenceDate` は「`z.iso.date()`（実在する
      `YYYY-MM-DD`）」。`expected` は「`z.strictObject`」。`expected.priority` は「`z.enum(TASK_PRIORITIES)`」。`expected.dueDate` は
      「`z.iso.date().nullable()`」。`expected.titleWords` は「1 個以上。各語は `/^\S+$/`（空白を含まない 1 語）」。
    - エラー: `EvalSetIssue.caseLabel` は「正しい形の `id` があればその値、無ければ `#<0 から数えた位置>`。セット全体の形の誤りは
      `set`」。`field` は `"id" | "text" | "referenceDate" | "expected.priority" | "expected.dueDate" | "expected.titleWords" | "extra-field" | "shape"`
      で、「未知のキーの名前は持たない」。「`parseEvalSet` は `EVAL_SET_SCHEMA.safeParse` を 1 回呼び、Zod の issue の `path` と `code`
      だけからエラーを組む（`message` と入力の値は読まない）」。「重複した ID は、2 件目以降のケースの `id` として報告する」。
      「issue の順は評価セットの順、同じケースの中は `EvalSetField` の上の順」。plan「Error Handling & Edge Cases」の 1 行目の条件
      （配列でない、空、キーが欠ける・余る、ID の重複、空白だけの文、実在しない日付、未知の `priority`、`titleWords` が空か空白を
      含む語）と 2 行目（不正な形の ID のラベルは `#<位置>`）をすべて拒否する。
    - データ: plan C1 の表の 8 件（ID・期待する `priority`・`dueDate` が日付か `null` か・期日と優先度の言い方）。文は英語、基準日は
      ケースごと、モデル ID を書かない。文・基準日・期待の語はここで決める。
    - 件数と網羅（6〜10 件、3 つの `priority`、日付と `null`、相対日付）は「スキーマには入れない（学習者がケースを足しても壊れない
      ように）」。テストがコミットされたセットの性質として確かめる。
    - import は `zod` と `./extract-task.ts` の `TASK_PRIORITIES` だけ。`server-only` は持たない。
  - RED: `tests/unit/eval-cases.test.ts`（`describe` は `{ timeout: 1000 }`）に、(a) コミットされたセットの性質: `parseEvalSet(EVAL_CASES)` が
    通り、件数が 6〜10、3 つの `priority` がそれぞれ 1 件以上、`dueDate` の日付と `null` がそれぞれ 1 件以上、日付を期待するケースの
    1 件以上の文が相対の言い方（曜日の名前、`tomorrow`、`today` の語の一覧のどれか）を含む、ID が重ならない、基準日が実在する。
    (b) 拒否: plan の Error Handling の 1・2 行目の各条件を 1 つずつ入れた生のセットで `EvalSetError` を投げ、`issues` を全体の
    `toEqual` で比べる。issue の順の検査には、`EvalSetField` の順と名前の辞書順が食い違う 2 つの誤り（同じケースの `text` と
    `referenceDate`）を入れる。(c) 漏えい: 不正なケースの文に目印の語を入れ、エラーの全体（`message`・プロパティ・`JSON.stringify`）に
    目印が無く、`cause` が無いこと。
  - GREEN: `eval-cases.ts` を書く。gate（`check:model-ids` を含む）が緑。
  _Boundary:_ `src/lib/ai/eval-cases.ts`, `tests/unit/eval-cases.test.ts`
  _Depends:_ none
  _Requirements:_ 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 8.3, 9.2, 9.5
  _Traces:_ REQ-002, REQ-008, REQ-009, DES-3.1, DES-3.9
  _Done when:_ コミットされた評価セットが 6〜10 件で、3 つの `priority` と、日付と `null` の `dueDate` と、相対日付の文を網羅し、ID が
  重ならず基準日が実在する; `parseEvalSet` が配列でないセット・空のセット・キーの欠けたケース・ID の重複・空白だけの文・実在しない
  日付・未知の `priority`・空の `titleWords`・空白を含む語・未知のキーを `EvalSetError` で拒否する; 不正な形の ID のケースのラベルは
  `#<位置>` になる; 重複した ID は 2 件目以降のケースとして報告される; issue は評価セットの順、同じケースの中は `EvalSetField` の順に
  並ぶ; エラーがケースのラベルとフィールドの名前だけを持ち、入力文を含まない; 評価セットがモデル ID を書かない
  _Prove:_ 6〜10 件 → `EVAL_CASES` から 3 件を消して 5 件にすると件数の検査が赤; 3 つの `priority` → `low` のケースをすべて `medium` に
  すると網羅の検査が赤; 日付と `null` → `null` を期待するケースの `dueDate` をすべて日付にすると網羅の検査が赤; 相対日付の文 → 相対の
  言い方の文をすべて絶対の日付の文に書き換えると網羅の検査が赤; ID が重ならない → 2 件目の ID を 1 件目と同じにすると性質の検査が赤;
  基準日が実在する → 1 件の基準日を `2026-02-30` にすると性質の検査が赤; 重複の拒否 → `superRefine` の重複の検査を消すと拒否のテストが
  赤; 空白だけの文 → `text` の `/\S/` を外すと拒否のテストが赤; 実在しない日付 → `z.iso.date()` を `YYYY-MM-DD` の正規表現だけに
  替えると拒否のテストが赤; 未知の `priority` → `z.enum(TASK_PRIORITIES)` を `z.string()` にすると拒否のテストが赤; 空の
  `titleWords` → 1 個以上の制約を消すと拒否のテストが赤; 未知のキー → `z.strictObject` を `z.object` にすると拒否のテストが赤;
  配列でないセット → 配列でない入力を 1 要素の配列に包む前処理を足すと、`{}` を渡す拒否のテストの `issues`（`set:shape` の代わりに
  `#0:…` が出る）が赤; 空のセット → セットの 1 件以上の制約を消すと
  拒否のテストが赤; キーの欠けたケース → `referenceDate` を `.optional()` にすると拒否のテストが赤; 空白を含む語 → 語の `/^\S+$/` を
  外すと拒否のテストが赤; `#<位置>` のラベル → ラベルに ID の生の文字列を使うと不正な形の ID のテストが赤; 2 件目以降として報告 →
  重複を 1 件目のケースとして報告すると重複のテストの `issues` が赤; issue の順 → issue を `field` の名前の辞書順に並べ替えると、
  1 つのケースに 2 つの誤りを入れたテストの `issues` が赤;
  ラベルとフィールドの名前だけ → issue に Zod の `message` を足すと `issues` の `toEqual` が赤; 入力文を含まない → エラーの message に
  不正なケースの `text` を足すと漏えいの検査が赤; モデル ID を書かない → 1 件の文に allowlist の値を入れると
  `mise run check:model-ids` が赤

- [x] 2.2 (P) 採点関数（`eval-score.ts`）を、ルールごとの合格と不合格のテストを先に書いて作る
  - 決定（plan C2、「Interfaces / Contracts」の `eval-score.ts`、ADR-7、Error Handling の 3〜5 行目）:
    - 公開: `RULE_NAMES`（`["priority-match", "due-date-match", "title-words"] as const`）、`RuleName`、`RuleResult`、`ScoredCase`、
      `scoreTask(task: Task, evalCase: EvalCase): ScoredCase`。
    - `RuleResult` は plan のとおり: `priority-match` は `passed`・`expected: Priority`・`actual: Priority`、`due-date-match` は `passed`・
      `expected: string | null`・`actual: string | null`、`title-words` は `passed`・`missingWords: number`（「含まれなかった語の数。語と
      `title` は持たない」）。`ScoredCase` は `caseId`・`passed`（「every rule passed」）・`rules`（「in RULE_NAMES order」の 3 件）。
    - 判定: `priority` は期待値との完全一致。`dueDate` は期待値（`YYYY-MM-DD` か `null`）との完全一致で、`null` と日付の取り違えは
      どちらの向きも不合格。`title` は「両方を `toLowerCase()`」して、ケースの挙げる語をすべて含むときだけ合格。
    - import は型だけ（`import type { Task }`、`import type { EvalCase }`）。「同じ入力に同じ結果を返し、入力を変えない」。
  - RED: `tests/unit/eval-score.test.ts`（`describe` は `{ timeout: 1000 }`）に、3 つのルールのそれぞれの合格する入力と不合格になる入力
    （9.1）、`title` の大文字・小文字、`dueDate` の `null` と日付の取り違え（両方向）、1 語欠けたときの `missingWords`、ケースの合否が
    3 つのすべての合格のときだけ `true`、同じ入力の 2 回の呼び出しが `toEqual` で等しく、凍結した入力（`Object.freeze` を深く）で
    投げないこと、結果全体の `toEqual` と、`title` と入力文に入れた目印が `JSON.stringify(result)` に無いこと（1.9、9.5）。
  - GREEN: `eval-score.ts` を書く。
  _Boundary:_ `src/lib/ai/eval-score.ts`, `tests/unit/eval-score.test.ts`
  _Depends:_ 2.1
  _Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 8.3, 9.1, 9.5
  _Traces:_ REQ-001, REQ-008, REQ-009, DES-3.2, DES-3.9
  _Done when:_ `priority` のルールが一致で合格し不一致で不合格になる; `dueDate` のルールが一致で合格し、期待が `null` で実際が日付のとき
  と、期待が日付で実際が `null` のときに不合格になる; `title` のルールが大文字・小文字を区別せずにすべての語を含むときだけ合格し、
  不合格では欠けた語の数を持つ; ケースは 3 つのルールがすべて合格のときだけ合格する; 同じ入力に同じ結果を返し、入力を変えない;
  モデル・時計・ネットワーク・ファイルに触れない; 結果に `title` の値と入力文を含めない
  _Prove:_ `priority` の判定 → 比較を常に `true` にすると不合格の入力のテストが赤; 期待が `null` で実際が日付 → 判定を
  `expected === null || actual === expected` にすると取り違えのテストが赤; 期待が日付で実際が `null` → 判定を
  `actual === null || actual === expected` にすると逆向きの取り違えのテストが赤; 大文字・小文字を区別しない → `toLowerCase()` を外すと
  大文字の `title` のテストが赤; すべての語を含む → `every` を `some` にすると 1 語欠けのテストが赤; 欠けた語の数 → `missingWords` を
  常に `0` にすると 1 語欠けのテストが赤; すべて合格のときだけ → `passed` を `rules.some(...)` にすると合否のテストが赤; 同じ結果 →
  モジュールの数え上げを結果に混ぜると 2 回の呼び出しの `toEqual` が赤; 入力を変えない → `scoreTask` の中で `task.title` を書き換えると
  凍結した入力のテストが赤; モデルに触れない → deferred to 2.4; 時計に触れない → deferred to 2.4; ネットワークとファイルに触れない →
  deferred to 2.4; `title` の値を含めない → 結果に
  `title: task.title` を足すと漏えいの検査が赤; 入力文を含めない → 結果に `evalCase.text` を足すと漏えいの検査が赤

- [x] 2.3 評価の流れ（`eval-run.ts`）を、4 種のモックモデルと不正なセットのテストを先に書いて作る
  - 決定（plan C3、「Interfaces / Contracts」の `eval-run.ts`、「Data Model」の `CaseResult`・`EvalReport`・`EvalCallFailedError`、
    Error Handling の 6〜9 行目、ADR-10）:
    - `import "server-only"`。公開: `EvalUsage`、`CaseResult`（`kind: "scored"` は `ScoredCase` と `usage: CallUsage`、`kind: "not-a-task"` は
      `caseId`・`passed: false`・`reason: ExtractFailureReason`・`violations: readonly ExtractViolation[]`）、`EvalReport`（`results`・`passedCount`・
      `caseCount`・`passRate`・`usage`）、`class EvalCallFailedError`（`name` は `"EvalCallFailedError"`、`cause` なし、`caseId`・`reason`・
      `attempts`・`statusCode: number | undefined`）、`runEval(model: ModelObject, cases?: unknown): Promise<EvalReport>`（`cases` の既定は
      `EVAL_CASES`）。
    - 手順: 「`parseEvalSet(cases)`（`cases` の既定値は引数を省いたときだけ使う。`null` は不正なセット） → ケースごとに `extractTask(model, { text, referenceDate })` を `await`（直列）→ 結果を
      `scoreTask` か `not-a-task` にする → 合計」。`maxRetries` は渡さない。`ExtractFailedError` はそのケースを `not-a-task` にして次へ
      進む。`CallFailedError` は残りのケースを呼ばずに `EvalCallFailedError` にする（`statusCode` は `cause` が `APICallError` のときだけ
      その値。`cause` は持ち越さない。`agent.ts` と同じ形）。メッセージは「`The model call failed at case <caseId> after <n> attempt(s): <why>`」。
      ほかのエラー（`ExtractConfigError` など）は「包まずに投げ直す」。
    - 合計: `passRate` は「`passedCount / caseCount`（0〜1）」、`usage` は「`scored` のケースの `usage` の和。報告されない値は 0 と数える」。
      時計は読まない。
  - RED: `tests/unit/eval-run.test.ts`（`describe` は `{ timeout: 1000 }`）に、プロンプトからケースを引く `MockLanguageModelV4` で (a) 全件
    合格（`passedCount` = `caseCount`、`passRate` 1、`results` の ID の並びが評価セットの順、`usage` の合計）、(b) 1 件の 1 フィールドだけ
    違う（そのケースだけ不合格で、不合格のルールの名前が分かる。合格率）、(c) タスクでない応答（JSON でない文で `unparsable`、
    スキーマに合わない JSON で `schema-mismatch` と合わなかったフィールドの名前。次のケースも処理される。`caseCount` が評価セットの件数の
    ままで、`passRate` が `passedCount / caseCount`）、(d) 呼び出しの失敗
    （k 件目で `isRetryable: false` の 401 の `APICallError`。エラー全体の `toEqual`、モデルの呼び出しがちょうど k 回）、(e) 不正な評価
    セットで `EvalSetError` を投げ、モデルの呼び出しが 0 回、(f) 各呼び出しのプロンプトがそのケースの基準日を含む、(g) usage を報告
    しないモックで合計が 0 と数える、(h) 漏えい: 入力文・`title`・生の応答の目印が結果とエラーの全体に無い（9.5）。
  - GREEN: `eval-run.ts` を書く。
  - 継ぎ目（3 時間を超えそうなとき）: (a)〜(c)・(f)・(g) の通常の流れと、(d)・(e)・(h) の失敗と漏えいに分ける。
  _Boundary:_ `src/lib/ai/eval-run.ts`, `tests/unit/eval-run.test.ts`
  _Depends:_ 2.2
  _Requirements:_ 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 8.2, 8.3, 9.3, 9.5
  _Traces:_ REQ-002, REQ-003, REQ-008, REQ-009, DES-3.3, DES-3.9
  _Done when:_ 評価の流れが引数のモデルで各ケースを 1 回ずつ `extractTask` に通す; ケースを評価セットの順に 1 件ずつ処理し、結果を
  同じ順で返す; 合格数・ケースの数・合格率・トークンの合計（報告されない値は 0）を返す; タスクでない応答のケースを不合格にして理由と
  フィールドの名前を記録し、次のケースへ進む; 呼び出しの失敗で残りのケースを呼ばずに、ケースの ID と段 2 の失敗の種類を持つエラーで
  終わる; 不正な評価セットではモデルを一度も呼ばずに失敗する; 各ケースの基準日を渡す; 時計を読まない; 結果とエラーに入力文・
  `title`・生の応答・SDK のエラーオブジェクトを含めない; モックモデルだけを使う
  _Prove:_ 各ケースを 1 回ずつ → ループを `cases.slice(0, -1)` にすると呼び出しの回数と (a) が赤; 評価セットの順 → ケースを逆順に処理
  すると (a) の並びの検査が赤; 1 件ずつ → 直列の `await` を `Promise.all` にすると (d) の呼び出しの回数（k 回）が赤; 合計 → `passRate` を
  `passedCount / scored の件数` にすると (c) が赤（`not-a-task` のケースがあるときだけ値が変わる）; 報告されない値は 0 → `?? 0` を外すと (g) が赤; 理由とフィールドの名前 → `violations` を
  空にすると (c) が赤; 次のケースへ進む → `ExtractFailedError` を投げ直すと (c) が赤; 残りのケースを呼ばない → `CallFailedError` を
  握って次へ進むと (d) が赤; ケースの ID → `caseId` を最初のケースの ID に固定すると (d) の `toEqual` が赤; 段 2 の失敗の種類 → `reason` を
  定数 `"retries-exhausted"` に固定すると (d) の `toEqual` が赤; モデルを一度も呼ばない →
  `parseEvalSet` を最初の呼び出しの後に移すと (e) が赤; 基準日を渡す → `referenceDate` に固定の日付を渡すと (f) が赤; 時計を読まない →
  deferred to 2.4; SDK のエラーオブジェクトを含めない → `EvalCallFailedError` に `cause` を持たせると (h) が赤; 入力文と `title` を
  含めない → `not-a-task` の結果に入力文を足すと (h) が赤; モックモデルだけ → テストに実モデル（`createOllamaModel`）を渡すと
  ユニットのネットワークガードで赤

- [x] 2.4 (P) 評価のモジュールの契約（import・`server-only`・時計・`extractTask` の呼び出し）を走査で閉じる
  - 決定（plan C9 の `eval-contract.test.ts`、Error Handling の「依存ごとの失敗の形」の時計の行）: `tests/unit/eval-contract.test.ts`
    （`describe` は `{ timeout: 1000 }`。ファイルは `readFileSync` で読む）が次を確かめる:
    - `eval-run.ts` が `import "server-only"` を持つ。
    - `eval-score.ts` と `eval-cases.ts` が時計・環境・ファイル・ネットワークのモジュール（`node:` で始まる指定子、`server-only` 以外の
      副作用の import）を import しない。許す import は plan のとおり（`eval-score.ts` は `./extract-task.ts` と `./eval-cases.ts` の型だけ、
      `eval-cases.ts` は `zod` と `./extract-task.ts`）。
    - 評価の 3 つのファイルが時計を読まない: 「コメントを除いた本文に `Date`・`performance`・`process.hrtime`・`node:perf_hooks`（段 7 のマージ後に `process.uptime`・`Temporal` を足した）が無い
      こと。各パターンを検出できることを文字列の対照で確かめる」。`Date` と `performance` は単語の全体で照合する（`\bDate\b`）。3 つの
      ファイルは `dueDate`・`referenceDate` を持つので、それらを許される形の文字列の対照に入れ、走査が正しいコードで赤にならないことも
      確かめる。
    - 評価の 3 つのファイルの中で `extractTask(` の呼び出しは `eval-run.ts` の 1 か所だけ（段 4 の `scripts/extract-task.ts` の呼び出しは
      この走査の対象の外）。
  - RED: テストを先に書き、評価の 3 つのファイルのうち 1 つにパターンを一時的に入れて赤を確かめる（3 つはタスク 2.1〜2.3 で
    できているので、走査は最初から緑になる。規約の「最初から通るとき」の手順）。
  _Boundary:_ `tests/unit/eval-contract.test.ts`
  _Depends:_ 2.3
  _Requirements:_ 1.8, 3.6, 8.3
  _Traces:_ REQ-001, REQ-003, REQ-008, DES-3.2, DES-3.3, DES-3.9
  _Done when:_ 走査が `eval-run.ts` の `server-only` を確かめる; `eval-score.ts` と `eval-cases.ts` の許されない import を拒否する;
  評価の 3 つのファイルの時計の読み取りを拒否し、4 つのパターンのそれぞれを文字列の対照で検出できる; `dueDate`・`referenceDate` を
  時計の読み取りとみなさない; `extractTask(` の呼び出しが `eval-run.ts` の 1 か所だけであることを確かめる
  _Prove:_ `server-only` → `eval-run.ts` から `import "server-only"` を消すと赤; 許されない import → `eval-cases.ts` に
  `import { readFileSync } from "node:fs"` を足すと赤; 4 つのパターンの検出 → 走査のパターンの一覧から `process.hrtime` を消すと
  文字列の対照が赤; `dueDate` を時計とみなさない → `Date` の照合から単語の境界を外すと許される形の対照が赤; `extractTask(` が 1 か所 →
  `eval-run.ts` に 2 つ目の呼び出しを足すと赤; モデルに触れない (from 2.2) → `eval-score.ts` に `import { generateText } from "ai";` を
  足すと許されない import の検査が赤; 時計に触れない (from 2.2) → `eval-score.ts` に `const now = new Date();` を足すと赤; ネットワークと
  ファイルに触れない (from 2.2) → `eval-score.ts` に `import { request } from "node:http";` を足すと許されない import の検査が赤;
  時計を読まない (from 2.3) → `eval-run.ts` に `void performance.now();` を足すと赤

### Implementation Notes

- タスク 2.1（コミット 3bfce13）: RED はモジュールなしで読み込み失敗、スタブで 48 failed / 6 passed。GREEN は `mise run test`
  36 ファイル / 1471 テスト（`eval-cases.test.ts` 55 件）。`_Prove:_` の変異はすべて赤。最初に生き残った「位置で並べ替えない」は
  テストを 1 件足して閉じた。`superRefine` に `when: Array.isArray(value)` を付けた（別のケースの型違いがあると重複の検査が飛ぶ。
  zod 4.6.7 で実測）。同じケースの同じフィールドは `issues` に 1 回だけ出す。最も遅い新しいテストは 2.82 ms。
- タスク 2.2（コミット 79bcddc）: RED はモジュールなしで読み込み失敗、誤ったスタブで 31 failed。GREEN は `mise run test`
  38 ファイル / 1520 テスト（新規 31 件）。`_Prove:_` の変異はすべて赤、生き残りなし（deferred の 3 件は 2.4）。新しいテストの最も
  遅い 1 件は 1.00 ms。
- タスク 2.3: RED はモジュールなしで読み込み失敗（`Cannot find package '@/lib/ai/eval-run'`）。GREEN は
  `pnpm exec vitest run tests/unit/eval-run.test.ts` で 13 件、`mise run gate` で 39 ファイル / 1551 テスト、E2E @smoke 2 件。
  `_Prove:_` の変異はすべて赤、生き残りなし（deferred の「時計を読まない」は 2.4）。新しいテストの最も遅い 1 件は 19 ms
  （各 `describe` の上限は 1000 ms）。継ぎ目での分割はしていない。
- タスク 2.4（コミット b1ab0e7）: 走査は最初から緑なので、`eval-cases.ts` に `Date.now()` を一時的に入れて RED を確かめた。GREEN は
  `mise run test` 40 ファイル / 1589 テスト（新規 37 件）。`_Prove:_` の変異はすべて赤、生き残りなし。閉じていないテンプレートで
  コメント除去が終わらない欠陥を自己レビューで見つけ、対照のテストを足して直した。最も遅い新しいテストは単独で 3.6 ms、全件実行で
  22.3 ms。走査は文字列も読むので、評価ケースの文に単語の `Date`・`performance` を書くと赤になる。

---

## 3. 子プロセスの遮断と片付け

_Boundary:_ `tests/unit/helpers/child-network-guard.mjs`, `tests/unit/helpers/sandbox.ts`, `tests/unit/child-network-guard.test.ts`, `tests/unit/sandbox.test.ts`, `tests/unit/model-choice.test.ts`, `tests/unit/model-startup.test.ts`
_Depends:_ none
_Requirements:_ 5.1, 5.2, 5.3, 5.4, 5.5, 8.1
_Traces:_ REQ-005, REQ-008, DES-3.5, DES-3.6, DES-3.9

- [x] 3.1 (P) 子プロセスの遮断（preload と `runGuardedNode`・`runScriptTask`）を、効き目と非空虚のテストを先に書いて作る
  - 決定（plan C5、「Interfaces / Contracts」の子プロセスの遮断、Error Handling の 11・12 行目、research I-9、ADR-5）:
    - `tests/unit/helpers/child-network-guard.mjs`（副作用だけ）: 「`net.Socket.prototype.connect` と `globalThis.fetch` を置き換え、接続を塞いだ時点で印
      `CHILD_NETWORK_VIOLATION <kind>:<target>` を標準エラーに 1 行ずつ出し、`exit` で終了コードを 97 にする」。ループバックを含むすべての宛先を
      塞ぐ。宛先は「`host:port` か origin だけ。パス・クエリ・本文・ヘッダは書かない」。`http.get` の経路では `connect` が配列の形の引数
      （`[options, cb]`）で呼ばれるので、宛先の取り出しは引数の正規化に対応させる（research I-9。ユニットの遮断の `socketTarget` と
      同じ考え方で、コードは写さず書く）。スクリプトが例外を握りつぶしても、`process.exit()` で即座に終わっても、後でシグナルで終わっても印が残る
      （印は同期で書く）。
    - `sandbox.ts` に足す: `SCRIPT_TASKS`（`["hello", "extract", "agent", "eval"] as const`）、`CHILD_NETWORK_VIOLATION_EXIT_CODE`（97）、
      `GuardedResult`（`CommandResult` と `networkViolations: readonly string[]`）、`runGuardedNode(argv, { env?, timeoutMs?, guard? })`、
      `runScriptTask(name, { env?, timeoutMs? })`。`runGuardedNode` は「`env`（既定 `isolatedEnv()`）に
      `NODE_OPTIONS=--import=<child-network-guard.mjs の絶対パス>` を入れて（`guard: false` のときだけ入れない）`runCommand` で起動し、
      標準エラーの `CHILD_NETWORK_VIOLATION ` で始まる行を `networkViolations` に集める」。`NODE_OPTIONS` は `--import` の 1 つだけにし、
      渡された `env` の `NODE_OPTIONS` は引き継がない。`env` は `runCommand` の `env` と同じく**置き換え**で、`isolatedEnv()` と混ぜない
      （既定のときだけ `isolatedEnv()`）。呼び出す側は 5 つの名前を足すとき `{ ...isolatedEnv(), ...CHILD_ENV }` の形で渡す（いまの
      `model-choice.test.ts:322` と同じ。`PATH`・`HOME` を失わない）。`runScriptTask` は「`SCRIPT_TASKS` 以外の名前を投げて拒否し、`taskArgv(name)` を
      `runGuardedNode` で起動し、`networkViolations` が空でなければ `expect(…).toEqual([])` で失敗させる」。
    - Vitest の中の遮断（`tests/unit/setup/network-guard.ts`）と E2E の遮断は変えない。`next dev` を起こす子（`model-startup.test.ts`）には
      preload を付けない。
  - RED: `tests/unit/child-network-guard.test.ts`（`{ timeout: 120_000 }`）に、`runGuardedNode` で起こす小さな Node の子（`--input-type=module`
    と `--eval` 引数の本文）で、(a) 子が `127.0.0.1` のポート 0 で自分の HTTP サーバーを立てて `fetch` すると届かずに印が出て終了コード
    97、(b) 同じく `http.get` でも印が出る（宛先が `127.0.0.1:<port>` の形で `undefined` を含まない）、(c) `guard: false` の同じ子はサーバーに
    届く（非空虚の対照。テストのプロセスはソケットを開かず、ユニットのネットワークガードを外さない）、(d) Ollama のポート（`ollama.ts`
    の `OLLAMA_BASE_URL` から取る。番号を書かない）への接続も違反になる、(e) 例外を握りつぶす子と `process.exit(0)` で終わる子でも印と
    97、(f) 印にパスとクエリが入らない、(g) 渡した `env` の `NODE_OPTIONS`（存在しないファイルの `--require`）が子に届かず子が起動する、
    (h) 5 つの名前を `""` にした `runScriptTask("hello", { env: { ...isolatedEnv(), ...<5 つの名前> } })` が既定の Ollama への接続で違反に
    なり、`runScriptTask` が投げる。
    `tests/unit/sandbox.test.ts` に、`SCRIPT_TASKS` 以外の名前（`"test"`）を `runScriptTask` が投げて拒否することを足す。
  - GREEN: preload と `sandbox.ts` の 3 つを書く。
  - 継ぎ目（3 時間を超えそうなとき）: preload と `runGuardedNode`（(a)〜(g)）と、`runScriptTask`（(h) と `sandbox.test.ts`）に分ける。
  _Boundary:_ `tests/unit/helpers/child-network-guard.mjs`, `tests/unit/helpers/sandbox.ts`, `tests/unit/child-network-guard.test.ts`, `tests/unit/sandbox.test.ts`
  _Depends:_ none
  _Requirements:_ 5.1, 5.2, 5.3, 8.1
  _Traces:_ REQ-005, REQ-008, DES-3.5, DES-3.9
  _Done when:_ preload が子の `fetch` を塞ぐ; `http` の接続（配列の形の引数を含む）を塞ぎ宛先を正しく書く; ループバックと Ollama のポートを
  含むすべての宛先を塞ぐ; 違反を印と終了コード 97 で知らせ、例外を握りつぶす子や即座に終わる子でも知らせる; 印に宛先だけを書き
  パスとクエリを書かない; preload が無ければ同じ子が届く（非空虚）; 渡した `NODE_OPTIONS` を子に引き継がない; `runScriptTask` が違反で
  失敗する; `runScriptTask` が `SCRIPT_TASKS` 以外の名前を拒否する
  _Prove:_ `fetch` を塞ぐ → preload から `globalThis.fetch` の置き換えを外すと (a) が赤; `http` の接続 → `connect` の置き換えを外すと (b) が
  赤; 配列の形の引数 → 宛先の取り出しを `args[0]` だけにすると (b) の宛先の検査が赤; ループバックを塞ぐ → `127.0.0.1` を通すと (a) が赤;
  Ollama のポート → `OLLAMA_BASE_URL` のポートを通すと (d) が赤; 印と 97 → `exit` のハンドラで終了コードを変えないと (a) が赤; 握りつぶす
  子と即座に終わる子 → 印を接続の時点ではなく `exit` でまとめて出すと、通信のあとにシグナルで終わる子の検査が赤; 宛先だけ → 印に URL 全体を書くと (f)
  が赤; 非空虚 → `guard: false` でも `NODE_OPTIONS` を入れると (c) が赤; 引き継がない → 渡された `NODE_OPTIONS` の後ろに `--import` を
  つなぐと (g) が赤; 違反で失敗する → `runScriptTask` から `expect(…).toEqual([])` を消すと (h) が赤; 名前の拒否 → `SCRIPT_TASKS` の
  検査を消すと `sandbox.test.ts` が赤

- [x] 3.2 (P) `hello` の子を遮断つきに切り替え、手動スクリプトの起動を走査で閉じる
  - 決定（plan C9 の `model-choice.test.ts` と `child-network-guard.test.ts` の走査、research I-12、段 6 の LOW (a)）:
    - `tests/unit/model-choice.test.ts` の `runHello` を `runScriptTask("hello", { env: { ...isolatedEnv(), ...CHILD_ENV }, timeoutMs: 30_000 })`
      にする（いまの
      `const argv = taskArgv("hello");` と `runCommand` の組。**removed by** このタスク。research I-12 の `model-choice.test.ts:320`）。
      `taskArgv("hello").slice(1)` の静的な読み取り（`:327`）は許される形なので残す。
    - 走査の規則（plan「子プロセスの遮断」）: 「`tests/unit/` の `sandbox.ts` の外で、`taskArgv("hello" | "extract" | "agent" | "eval")` の
      文字列の呼び出しは `.slice(` が続く形だけ」。走査は `tests/unit/child-network-guard.test.ts` に足し（モックだけの `describe`、
      `{ timeout: 1000 }`）、文字列の対照（許される形と許されない形の 2 つ）で両方を判定できることを確かめる。走査は自分のファイル
      （`child-network-guard.test.ts`。許されない形の対照の文字列を持つ）を対象から外す（`agent-scans.test.ts` と同じ扱い）。
  - RED: 走査を先に書き、いまの木で `model-choice.test.ts:320` を名指しして赤になることを確かめる（規則をいまの木に当てる。段 6 の
    予防策）。
  - GREEN: `runHello` を切り替える。`model-choice.test.ts` の既存の主張（終了コード 1、固定の文、値を出さない、モデルを呼ばない、
    5 秒）が緑のまま。
  _Boundary:_ `tests/unit/model-choice.test.ts`, `tests/unit/child-network-guard.test.ts`
  _Depends:_ 3.1
  _Requirements:_ 5.1, 5.2
  _Traces:_ REQ-005, DES-3.5, DES-3.9
  _Done when:_ `hello` の子が遮断つきで起動され、違反が無い; 走査が `sandbox.ts` の外での手動スクリプトのタスクの argv による起動を
  拒否し、`.slice(` が続く静的な読み取りを許す; 走査が自分のファイルの対照の文字列で赤にならない
  _Prove:_ 遮断つきで起動 → `runHello` を `runCommand(taskArgv("hello"), …)` に戻すと走査が `model-choice.test.ts` を名指しして赤; 起動の
  拒否 → 走査の正規表現から `hello` を外すと許されない形の文字列の対照が赤; 静的な読み取りを許す → `.slice(` の除外を外すと許される
  形の文字列の対照が赤; 自分のファイルを外す → 対象から自分のファイルを外す処理を消すと、走査が `child-network-guard.test.ts` を
  名指しして赤

- [x] 3.3 (P) `startCommand.stop()` をプロセスグループへのシグナルだけの 1 回きりの手順にし、孫のテストの片付けを `stop()` にする
  - 決定（plan C6、Error Handling の 13・14 行目、research ADR-9、段 6 の LOW (b)、
    `.sdd/patterns/process-tests-observe-state-not-assume-it.md`）:
    - 手順は plan のとおり: 「SIGTERM（グループ）→ リーダーの終わりを猶予まで待つ → SIGKILL（グループ、1 回、無条件、`ESRCH` は無視）→
      出力の完了を待つ → グループが空になるのを期限つきで観測する。最初の呼び出しの Promise を覚え、2 回目以降は同じ Promise を返す」。
      生存を確かめてからシグナルを送る手順（check-then-kill）を使わない。実装時の追記: `ESRCH` に加えて `EPERM` も無視する
      （plan C6 の注、research ADR-9）。
    - `tests/unit/model-startup.test.ts` の孫のテストの `finally` は、裸の PID への `kill` をやめて `running.stop()` を呼ぶ。止めた後の孫の
      不在は期限つきのポーリングで観測する。`model-startup.test.ts` のほかのテストの中身は変えない。
  - RED: `tests/unit/model-startup.test.ts` に、(a) 動いているプロセスに `await` の前に `stop()` を 2 回呼ぶと 2 つが同じ Promise（`toBe`）、
    (b) 片付けの後のもう 1 回も同じ Promise を返して失敗しない、(c) 先に終わったプロセスの `stop()` が失敗しない、(d) SIGTERM を無視
    する孫も猶予の後に止まり、`stop()` の後にグループが空になる（期限つきの観測）を書く。いまの `stop()` で (a) が赤になることを
    確かめる。
  - GREEN: `stop()` を書き換え、孫のテストの `finally` を直す。揺れの確認として、`model-startup.test.ts` を並列の負荷の下で繰り返し
    （たとえば 4 本同時に 5 回）走らせ、回数と結果を報告に書く（段 6 の 14/160 回の揺れ）。
  _Boundary:_ `tests/unit/helpers/sandbox.ts`, `tests/unit/model-startup.test.ts`
  _Depends:_ 3.1
  _Requirements:_ 5.4, 5.5
  _Traces:_ REQ-005, DES-3.6, DES-3.9
  _Done when:_ 2 回目以降の `stop()` が最初と同じ Promise を返す; 止めるべきプロセスがすでに終わっていても `stop()` と片付けが失敗しない;
  SIGTERM を無視する孫もグループへの SIGKILL で止まり、`stop()` の後にグループが空になる（孫のテストの `finally` を `running.stop()` に
  する変更は、この主張と ADR-9 の理由による。`startCommand` が `onTestFinished` でも `stop()` を呼び、`stop()` は 1 回きりなので、
  `finally` の呼び出しを消す変異はどのテストも赤にしない。そのため独立の主張にしない）
  _Prove:_ 同じ Promise → Promise を覚えずに毎回手順を走らせると (a) の `toBe` が赤; すでに終わっていても失敗しない → SIGKILL の `ESRCH`
  を無視しないと (c) が赤; SIGTERM を無視する孫 → SIGKILL を「リーダーがまだ生きているときだけ」にする（check-then-kill に戻す）と (d)
  が赤; グループが空になる → SIGKILL をグループではなくリーダーの PID に送ると (d) が赤

### Implementation Notes

- タスク 3.1（コミット 1dd3dd1）: RED は `runGuardedNode is not a function`、遮断なしのスタブで 13 failed / 15 passed。GREEN は
  `mise run test` 36 ファイル / 1433 テスト、並列の繰り返し 20 回で失敗 0。`_Prove:_` の変異 12 件と追加の 6 件はすべて赤、3 秒の
  遅延の変異でも空振りしない。最も遅い新しいテストは 329 ms。
- `NODE_OPTIONS=--import=` の値は絶対パスではなく file URL にした（パスの空白で option が分かれないように）。
- ship の Codex レビュー（HIGH）: 印を `exit` で出す形では、通信のあとにシグナルで終わる子の違反が消えた。印を接続の時点で書く形に
  直し、回帰テストを 1 件足した（RED は `expected [] to deeply equal [ Array(1) ]`）。
- タスク 3.2（コミット 2b5a8e8）: RED は走査が `tests/unit/model-choice.test.ts:320 taskArgv("hello")` を名指し。GREEN は
  `mise run test` 37 ファイル / 1501 テスト（新規 12 件）。`_Prove:_` の 4 件と追加の変異はすべて赤、生き残りなし。遅延の変異
  （3 秒後の接続、6 秒の待ち、接続して終わらない子）も赤。新しい走査の最も遅い 1 件は単独 16 ms、並列 120 ms。
- タスク 3.3（コミット ed740d8）: RED は 2 回目の `stop()` の `toBe`（1 failed / 4 passed）。GREEN は `mise run verify` 37 ファイル /
  1495 テスト、E2E 2 件。変異はすべて赤。「SIGKILL の後にグループを観測しない」は最初に生き残り、テストを 1 件足して閉じた。
  macOS では終了して未回収のプロセスだけのグループへの `kill(-pgid)` が `EPERM` になるため、`ESRCH` に加えて扱う（`EPERM` の分岐を
  消す変異は `promise rejected "Error: kill EPERM …"` で赤）。並列の繰り返し:
  `stop` と `startCommand` の 10 件は 8 並列 × 20 回で 160/160。ファイル全体の 4 並列 × 5 回は 15/20 で、失敗 5 件はすべて
  `next dev` の二重起動の検査。それを除く構成は 20/20。新しい `describe` の最も遅い 1 件は単独 3.08 秒。

---

## 4. 評価スクリプト（`mise run eval`）

_Boundary:_ `scripts/eval-session.ts`, `scripts/eval.ts`, `mise.toml`, `tests/unit/eval-session.test.ts`, `tests/unit/eval-script.test.ts`, `tests/unit/model-contract.test.ts`
_Depends:_ 2, 3.2
_Requirements:_ 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.1, 8.3, 9.4, 9.5
_Traces:_ REQ-004, REQ-005, REQ-008, REQ-009, DES-3.4, DES-3.5, DES-3.9

- [x] 4.1 (P) `runEvalSession`（`scripts/eval-session.ts`）を、偽の依存のテストを先に書いて作る
  - 決定（plan C4、「Interfaces / Contracts」の `scripts/eval-session.ts`、ADR-8）:
    - 公開: `EvalSessionDeps`（`select: () => SelectedModel`、`evaluate: (model: ModelObject) => Promise<EvalReport>`、`out`、`err`）と
      `runEvalSession(deps): Promise<number>`（「the exit code: 0 or 1」）。環境変数を読まない。モデルは段 6 の
      `chooseModel({ select, out, err })` で得る（呼ぶ前にプロバイダとモデル ID の 2 行が出る）。
    - 表示（標準出力。`chooseModel` の 2 行の後）は plan の例の形のとおり: 合格は `PASS <caseId>`。不合格は
      `FAIL <caseId>: <ルール>, <ルール>`（「不合格のルールを `RULE_NAMES` の順に `, ` でつなぐ。`priority-match` と `due-date-match` は期待値と
      実際の値（`null` は `none`）を括弧で添え、`title-words` は名前だけ」）。タスクでないケースは
      `FAIL <caseId>: not a task (<reason>[: <violations>])`。最後に `passed: <passedCount>/<caseCount> (<百分率>%)`、
      `inputTokens: <n>`、`outputTokens: <n>`。百分率は「`Math.round(passRate * 100)`」。「合格率にかかわらず 0 を返す」。
    - 失敗（標準エラー、1 を返す）: 設定の誤り — 「`chooseModel` が固定の文を出して `null` を返す（4.4、`evaluate` を呼ばない）」。
      `EvalSetError` — そのメッセージ（ケースの ID とフィールドの名前だけ）。`EvalCallFailedError` — 「`connectionHelp(selected, error.statusCode)`
      の行があればそれ、無ければ `The call failed at case <caseId>: <reason> after <attempts> attempt(s)`」。そのほか —
      「`Unexpected error: <name>`（エラーの `name` か `typeof`）」。
    - 入力文・`title` の値・モデルの生の応答・API キー・エラーオブジェクトは出さない。`src/lib/ai/eval-run.ts` と `eval-cases.ts` から
      値（エラーのクラス）と型を import する（型は `import type`、`.ts` の拡張子つき）。
  - RED: `tests/unit/eval-session.test.ts`（`describe` は `{ timeout: 1000 }`）に、記録する偽の `select`・`evaluate`・`out`・`err` で、(a) プロバイダと
    モデル ID の行が `evaluate` の呼び出しより前に出る、(b) 合格・ルールの不合格（期待と実際、`none`）・タスクでない（理由と
    フィールドの名前）の各行と合計の 3 行が plan の形のとおり（5/8 のような端数の出る報告で百分率の丸めを確かめる）、(c) 合格率 0 でも
    0 を返す、(d) 設定の誤りで固定の文が出て `evaluate` が呼ばれずに 1、(e) `EvalSetError` で、そのメッセージと 1、(f)
    `EvalCallFailedError` で、`connectionHelp` が行を返すプロバイダ（Ollama の接続の失敗）ではその行、返さないときは一般の文と 1、
    (g) ほかのエラーで `Unexpected error: <name>` と 1、(h) 漏えい: 目印の語を `message` と `cause` に持つエラーを `evaluate` が投げても、
    すべての出力の行に目印が無い（9.5）。
  - GREEN: `scripts/eval-session.ts` を書く。
  _Boundary:_ `scripts/eval-session.ts`, `tests/unit/eval-session.test.ts`
  _Depends:_ 2.3
  _Requirements:_ 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 8.3, 9.4, 9.5
  _Traces:_ REQ-004, REQ-008, REQ-009, DES-3.4, DES-3.9
  _Done when:_ プロバイダとモデル ID を評価より前に表示する; ケースごとに 1 行（ID・合否・不合格のルールの名前と、`priority` と
  `dueDate` の期待値と実際の値、またはタスクでない理由とフィールドの名前）を表示し、`null` は `none` と書く; 最後に合格数・ケースの
  数・丸めた百分率とトークンの使用量を表示する; 合格率にかかわらず 0 を返す; 設定の誤りでは評価を呼ばずに 1 を返す; 不正な評価
  セットではそのメッセージを出して 1 を返す; 呼び出しの失敗では `connectionHelp` の行か一般の文を出して 1 を返す; ほかのエラーでは
  `Unexpected error: <name>` を出して 1 を返す; ほかのエラー（`Unexpected error` の経路）のメッセージと `cause` を表示しない
  _Prove:_ 評価より前に表示 → `chooseModel` を `evaluate` の後に呼ぶと (a) が赤; 期待値と実際の値 → 括弧の部分を消すと (b) が赤;
  タスクでない理由とフィールドの名前 → `violations` を表示しないと (b) が赤; `none` → `null` をそのまま `String(null)` で書くと (b) が赤;
  丸めた百分率 → `Math.round` を `Math.floor` にすると (b) が赤; 合格率にかかわらず 0 → `passRate === 1 ? 0 : 1` を返すと (c) が赤;
  評価を呼ばずに 1 → `chooseModel` が `null` のときも `evaluate` を呼ぶと (d) が赤; 不正な評価セット → `EvalSetError` を `Unexpected error`
  の経路に落とす（`instanceof` の分岐を消す）と (e) が赤; `connectionHelp` の行 → `connectionHelp` を呼ばず常に一般の文を出すと (f) が赤;
  一般の文 → `connectionHelp` が空のときに何も出さないと (f) が赤; `Unexpected error: <name>` → 名前の代わりに `typeof error` を常に
  出すと (g) が赤; メッセージを表示しない → `Unexpected error:` の行に `error.message` を足すと (h) が赤; `cause` を表示しない →
  `Unexpected error:` の行に `String(error.cause)` を足すと (h) が赤（入力文・`title`・生の応答・キーは `EvalReport` に入らないので、
  表示の経路はこの 2 つと 2.3 の漏えいの検査で閉じる）

- [x] 4.2 `mise run eval` の入口とタスクを作り、遮断つきの子プロセスで設定の誤りを確かめる
  - 決定（plan C4、「Interfaces / Contracts」の mise タスクの表、ADR-8）:
    - `scripts/eval.ts` は「`process.exitCode = await runEvalSession({ select: selectModelFromEnv, evaluate: (model) => runEval(model), out: console.log, err: console.error })`
      だけを持つ」（冒頭のコメントは `hello.ts` と同じ形で、読む順と `mise run eval` の使い方を書く。`eval` の直後に `(` を置かない）。
    - `mise.toml` の `eval`: `run` は `node --env-file-if-exists=.env.local --conditions=react-server scripts/eval.ts`。description は「AI_PROVIDER /
      AI_MODEL が選ぶモデル（既定は Ollama）で評価セットを採点し、合格率を表示する。verify の外」を英語で（`hello`・`extract`・`agent` の
      description の形）。`hello`・`extract`・`agent` と同じ形のコメント（手動だけ、react-server の理由、`.env.local` の読み方、spec 007 の
      4.7）。`verify`・`security`・フック・CI から参照しない。
    - `tests/unit/model-contract.test.ts` の `MANUAL_MODEL_TASKS` に `"eval"` を足す（評価スクリプトが `selectModelFromEnv` を `model.ts`
      から得て `ollama.ts` を読まないことが、入口の検査に入る）。
  - RED: `tests/unit/eval-script.test.ts` を作る。静的な部分（モックだけの `describe`、`{ timeout: 1000 }`。argv は `beforeAll` で読む）:
    `taskArgv("eval").slice(1)` が上の引数の並び、`verify`・`security` の `run` を再帰に辿ったタスクと `lefthook.yml`・
    `.github/workflows/*.yml` のどれも `eval` タスクを呼ばない（段 5 の `agent-script.test.ts` と同じ読み方）、`scripts/eval.ts` が
    `selectModelFromEnv`・`runEval`・`runEvalSession` を import し `ollama.ts` を import しない。子プロセスの部分
    （`{ timeout: 120_000 }`）: 5 つの名前を明示して `AI_PROVIDER` に不正な目印の値を入れた `runScriptTask("eval", { env: { ...isolatedEnv(), ...<5 つの名前> } })` が終了コード 1
    と段 6 の固定の文で終わり、目印の値とキーを出さず、遮断の違反が無い。あわせて `MANUAL_MODEL_TASKS` に `eval` を足し、タスクが
    無い状態でこれらが赤になることを確かめる。
  - GREEN: `scripts/eval.ts` と `mise.toml` の `eval` を書く。gate（`agent-scans.test.ts` と `node-run-imports.test.ts` を含む）が緑。
  _Boundary:_ `scripts/eval.ts`, `mise.toml`, `tests/unit/eval-script.test.ts`, `tests/unit/model-contract.test.ts`
  _Depends:_ 4.1, 3.2
  _Requirements:_ 4.1, 4.4, 4.7, 5.1, 9.4
  _Traces:_ REQ-004, REQ-005, REQ-009, DES-3.4, DES-3.5, DES-3.9
  _Done when:_ `eval` タスクが `.env.local` を読み react-server の条件で `scripts/eval.ts` を起動する; `verify`・`security`・フック・CI の
  どれからも呼ばれない; 評価スクリプトがモデルを `model.ts` の `selectModelFromEnv` から得て `ollama.ts` を読まない; 不正な設定の
  子プロセスが固定の文と終了コード 1 で終わる; 評価スクリプトの子プロセスに遮断が効いている（値を出さないことは段 6 の
  `chooseModel` のテストが持ち、ここでは漏えいの検査を回帰の防止として置くだけ）
  _Prove:_ `.env.local` を読む → `run` から `--env-file-if-exists=.env.local` を消すと argv の検査が赤; 呼ばれない → `verify` の `run` に
  `{ task = "eval" }` を足すと不参照の検査が赤（変異は実行せず、走査だけで確かめて戻す）; `model.ts` から得る → `scripts/eval.ts` で
  `createOllamaModel` を import すると `model-contract.test.ts` の入口の検査が赤; 固定の文と 1 → `scripts/eval.ts` で
  `process.exitCode = 0` にすると子プロセスの検査が赤; 遮断が効いている → `scripts/eval.ts` の
  先頭で `await fetch("http://example.invalid/")` を握りつぶして呼ぶと `runScriptTask` の違反の検査が赤

### Implementation Notes

- タスク 4.1（コミット fb585b1）: RED はモジュールなしで読み込み失敗、何も出さず 0 を返すスタブで 30 failed。GREEN は
  `mise run verify` で 40 ファイル / 1582 テスト（新規 30 件）、E2E @smoke 2 件。`_Prove:_` の変異はすべて赤、生き残りなし。
  `chooseModel` は `try` の中に置いたので、設定の誤り以外の `select` の失敗も `Unexpected error: <name>` と 1 になる。新しいテストの
  最も遅い 1 件は 1.57 ms。
- タスク 4.2（コミット d6712ec）: RED は `mise task "eval" does not exist`（`pnpm exec vitest run tests/unit/eval-script.test.ts
  tests/unit/model-contract.test.ts`、3 failed / 86 passed / 10 skipped。静的な部分は `beforeAll` が失敗して skip）。GREEN は
  `mise run gate` で 42 ファイル / 1630 テスト、E2E @smoke 2 件。`_Prove:_` の 5 つの変異はすべて赤、生き残りなし（pdca/do.md の表）。
  `verify` の `run` への `{ task = "eval" }` は走査のテストだけを走らせ、`verify` は実行していない。`model-contract.test.ts` は
  `MANUAL_MODEL_TASKS` に `eval` を足し、入口の数の期待値とテスト名を 4 から 5 に直した。
  レビューの指摘で、呼び出しの走査を `.github/workflows/` の全 `.yml` / `.yaml` にした。新しいテストの最も遅い 1 件は、子プロセスの
  `describe` が 182 ms、静的な `describe` が 2 ms 以下
  （`pnpm exec vitest run tests/unit/eval-script.test.ts --reporter=verbose`）。

---

## 5. ゲートの 2 つの値（分岐カバレッジと E2E の時間上限）

_Boundary:_ `vitest.config.ts`, `mise.toml`, `tests/unit/helpers/sandbox.ts`, `tests/unit/sandbox.test.ts`, `tests/unit/gate-self-check.test.ts`, `tests/unit/verify-offline-contract.test.ts`, `tests/unit/gate-values.test.ts`
_Depends:_ 1, 2, 3, 4
_Requirements:_ 6.1, 6.2, 6.3, 6.4, 6.5, 7.1, 7.2, 7.3, 8.3, 8.4
_Traces:_ REQ-006, REQ-007, REQ-008, DES-3.7, DES-3.8, DES-3.9

- [x] 5.1 分岐カバレッジを `mise run test` に入れ、しきい値で落ちることを入れ子の実行で確かめる
  - 決定（plan C7、「Interfaces / Contracts」の mise タスクの表・`editArgv` の追加・自己検査 (g)、Error Handling の 15・16 行目、
    research I-2〜I-4・I-6、ADR-2・ADR-3）:
    - `vitest.config.ts` の `test.coverage` は「`provider: "v8"`、`include: ["src/lib/**/*.ts"]`、`reporter: ["text-summary"]`、
      `thresholds: { branches: 90 }`。`enabled` は書かない」。ここがしきい値の唯一の置き場。コメントに根拠（research I-2 のベースライン
      93.36%、2026-12-05、`b1edd55`）と、余裕の意味（学習者が `src/lib/` に小さな分岐を足してもすぐ赤にならない幅）を書く。
    - `mise.toml` の `test` の `run` は `pnpm exec vitest run --coverage`。description に分岐カバレッジとしきい値で落ちることを足す。
      1 ファイルだけの実行（`pnpm exec vitest run tests/unit/<file>`）は計測しない（ADR-2）。
    - `sandbox.ts` の `editArgv` に `coverageDir?: string` を足す: 「`--coverage.reportsDirectory` を 1 つにして置く（無ければ足す）」。
    - `tests/unit/gate-self-check.test.ts`: 入れ子の Vitest（(a)・(b)）に一時ディレクトリの `coverageDir` を渡す（親と同じ報告の
      ディレクトリは `already in use by another Vitest process` で拒否される。ADR-3）。新しい自己検査 (g): 「`[...editArgv(taskArgv("test"),
      { coverageDir: <一時> }), "--maxWorkers=1", "tests/unit/task-store.test.ts"]` を入れ子で起動 → 0 以外、出力に
      `does not meet global threshold` と、`Branches` の計測値。テストはしきい値の数値を書かない（正規表現で `\(\d+(\.\d+)?%\)` を見る）」。
      失敗の行は plan の Error Handling の形「`ERROR: Coverage for branches (<値>%) does not meet global threshold (<しきい値>%)`」なので、
      (g) は `Coverage for branches` を含む失敗の行を見る（ほかの指標の失敗と区別する）。
    - `tests/unit/verify-offline-contract.test.ts` は、`test` の葉のコマンドが変わってもネットワークを要する道具を含まないことを保つ
      （期待の文が argv を写しているときだけ合わせる）。
  - RED: `sandbox.test.ts` に `coverageDir` の検査（無いときに足す、あるときに 1 つに置き換える、2 つあっても 1 つにする）を書き、
    `gate-self-check.test.ts` に (g) を書いて、`--coverage` もしきい値も無い状態で (g) が「0 以外で終わらない」で赤になることを確かめる。
  - GREEN: 設定・タスク・`editArgv`・(a)(b) の `coverageDir` を書く。`mise run test` の出力の `Branches` の値を報告に書く（plan C7 の
    「実装の後に実測を記録する」。research への記録はタスク 8.3）。カバレッジで増えた `mise run test` の時間を計り、報告に書く。
  - 継ぎ目（3 時間を超えそうなとき）: 設定・タスク・`editArgv`・(a)(b) と、自己検査 (g) に分ける。
  _Boundary:_ `vitest.config.ts`, `mise.toml`, `tests/unit/helpers/sandbox.ts`, `tests/unit/sandbox.test.ts`, `tests/unit/gate-self-check.test.ts`, `tests/unit/verify-offline-contract.test.ts`
  _Depends:_ 1, 2.4, 4.2, 3.3
  _Requirements:_ 6.1, 6.2, 6.3, 6.5, 8.4
  _Traces:_ REQ-006, REQ-008, DES-3.7, DES-3.9
  _Done when:_ `mise run test` がユニットテストの実行の中で分岐カバレッジを計測する; しきい値を下回ると、計測した値としきい値を
  表示して 0 以外で終わる; しきい値が掛かるのは分岐である; 入れ子の Vitest が親と報告のディレクトリを取り合わない; `editArgv` の
  `coverageDir` が報告のディレクトリの引数を 1 つだけ置く; カバレッジのもとでも実行したテストが 0 件のときに失敗する
  _Prove:_ 計測する → `mise.toml` の `test` から `--coverage` を消すと (g) が赤; しきい値を下回ると表示して 0 以外 → `thresholds.branches` を
  `0` にすると (g) が赤; 分岐に掛かる → `thresholds` の `branches` を `lines` に替えると (g) の `Branches` の行の検査が赤; 取り合わない → (a) の `coverageDir` を外すと (a) が
  `already in use` で期待と違う失敗になり赤（この変異は親がカバレッジを計測しているときだけ現れるので、1 ファイルの実行ではなく
  `mise run test` で確かめる。ADR-2）; 1 つだけ置く → `coverageDir` のときに既存の引数を残して足すと `sandbox.test.ts` が赤;
  0 件で失敗する → `vitest.config.ts` の `reporters` から `./tests/unit/setup/require-executed-tests.ts` を外すと、そのレポーターの
  「実行したテストが 0 件」の文を期待する (b) が赤（`passWithNoTests` の変異は、Vitest がファイル 0 件でもレポーターとカバレッジの
  しきい値を走らせて 0 以外で終わるため、(a) を赤にしない。二重の防御）

- [x] 5.2 E2E smoke の時間上限を `mise run e2e` に入れ、短い上限で落ちることを入れ子の実行で確かめる
  - 決定（plan C8、「Interfaces / Contracts」の mise タスクの表・`editArgv` の追加・自己検査 (h)、Error Handling の 17 行目、
    research I-7・I-8、ADR-4）:
    - `mise.toml` の `e2e` の `run` を `pnpm exec playwright test --grep @smoke --global-timeout=60000` にする。「値はここにだけ書く」。
      description に時間上限で落ちることを足す（値は書かない）。コメントに根拠（research I-7 の実測、ローカル 3.2〜4.5 秒・CI 4.6〜5.6 秒、
      上限は Web サーバーの起動を含む、最大の約 10 倍）を書く。`e2e:all` には掛けない。`playwright.config.ts` は変えない。
    - `sandbox.ts` の `editArgv` に `globalTimeout?: string` を足す: 「`--global-timeout` の値を置き換える（無ければ足さない。`grep` と
      同じ扱い）。`--global-timeout=<値>` と `--global-timeout <値>` の両方の形を扱う（`setFlag` と同じ）」。
    - `tests/unit/sandbox.test.ts` の既存の `taskArgv("e2e")` の検査（`--grep` と `--config` だけを読む）は変えない。`--global-timeout` が
      1 つだけあることはタスク 5.3 の `gate-values.test.ts` が確かめる。
    - 自己検査 (h): 「`editArgv(taskArgv("e2e"), { config: FIXTURE_CONFIG, globalTimeout: "1" })` に一件の fixture を付けて入れ子で起動 →
      0 以外、出力に `Timed out waiting`。対照は既存の (c) の「1 件が通る」実行（同じ fixture、本物の上限）」。
    - `verify-offline-contract.test.ts` は 5.1 と同じ扱い。
  - RED: `sandbox.test.ts` に `globalTimeout` の検査（`=` の形と空白の形の置き換え、無いときに足さない）を、`gate-self-check.test.ts` に
    (h) を書く。上限の無い `e2e` で (h) が「0 以外で終わらない」で赤になることを確かめる。
  - GREEN: タスクと `editArgv` を書く。`mise run e2e` の時間を計って報告に書く。
  _Boundary:_ `mise.toml`, `tests/unit/helpers/sandbox.ts`, `tests/unit/sandbox.test.ts`, `tests/unit/gate-self-check.test.ts`, `tests/unit/verify-offline-contract.test.ts`
  _Depends:_ 5.1
  _Requirements:_ 7.1, 7.2, 7.3
  _Traces:_ REQ-007, DES-3.8, DES-3.9
  _Done when:_ `mise run e2e` の実行時間が上限を超えると、`Timed out waiting` を表示して 0 以外で終わる; 上限は 1 件のテストではなく
  実行の全体に掛かる; `editArgv` の `globalTimeout` が `=` の形と空白の形の両方の値を置き換える; 上限の無い argv には足さない; 上限は
  `e2e:all` に掛からない
  _Prove:_ 上限を超えると表示して 0 以外 → `mise.toml` の `e2e` から `--global-timeout=60000` を消すと (h) が赤（`editArgv` は足さないので
  入れ子が通る）; 実行の全体に掛かる → `--global-timeout=60000` を 1 件ごとの `--timeout=60000` に替えると (h) が赤; 両方の形 → 空白の形を扱わないと `sandbox.test.ts` が赤; 足さない → 無いときに足すと
  `sandbox.test.ts` が赤; `e2e:all` に掛からない → deferred to 5.3

- [x] 5.3 しきい値と時間上限の置き場がそれぞれ 1 か所であることを、数値を写さずに確かめる
  - 決定（plan C9 の `gate-values.test.ts`）: `tests/unit/gate-values.test.ts`（モックだけ、`{ timeout: 1000 }`。argv は `beforeAll` で読む）が、
    数値を写さずに置き場の数だけを確かめる: 「`taskArgv("test")` は `--coverage` を 1 つ持ち `--coverage.` で始まる引数（しきい値の上書き）を
    持たない、`vitest.config.ts` の設定オブジェクト（import して読む）の `test.coverage.thresholds` は `branches` の 1 キーだけで正の数、
    `enabled` を持たない。`taskArgv("e2e")` は `--global-timeout` を 1 つだけ持ち値は正の整数、`taskArgv("e2e:all")` は `--global-timeout` を
    持たず、`playwright.config.ts` の本文（コメントを除く）に `globalTimeout` が無い（Vitest の中で `@playwright/test` を読み込まないよう、
    Playwright の設定は文字列として読む）」。
  - RED: テストを先に書き、タスク 5.1・5.2 の後の木で緑になることと、下の変異で赤になることを確かめる（規約の「最初から通るとき」の
    手順）。
  _Boundary:_ `tests/unit/gate-values.test.ts`
  _Depends:_ 5.2
  _Requirements:_ 6.3, 7.2, 8.3
  _Traces:_ REQ-006, REQ-007, REQ-008, DES-3.7, DES-3.8, DES-3.9
  _Done when:_ `test` の argv が `--coverage` を 1 つだけ持ち、しきい値を上書きする引数を持たない; `vitest.config.ts` のしきい値が
  `branches` の 1 キーだけで、`enabled` を持たない; `e2e` の argv が `--global-timeout` を 1 つだけ持ち、値が正の整数;
  `playwright.config.ts` に `globalTimeout` が無い
  _Prove:_ `--coverage` を 1 つだけ → `test` の `run` に `--coverage` をもう 1 つ足すと赤; 上書きを持たない → `test` の `run` に
  `--coverage.thresholds.branches=80` を足すと赤; `branches` の 1 キーだけ → `thresholds` に `lines: 80` を足すと赤; `enabled` を持たない →
  `coverage` に `enabled: true` を足すと赤; `--global-timeout` を 1 つだけ → `e2e` の `run` に `--global-timeout=30000` をもう 1 つ足すと赤;
  正の整数 → 値を `60s` にすると赤; `globalTimeout` が無い → `playwright.config.ts` に `globalTimeout: 60_000,` を足すと赤; 上限は `e2e:all`
  に掛からない (from 5.2) → `e2e:all` の `run` に `--global-timeout=60000` を足すと赤

### Implementation Notes

- タスク 5.1（コミット ffc2ff0）: RED は (g) の `status should be non-zero: expected +0 not to be +0` と、`coverageDir` の 2 件（`expected [] to deeply
  equal [ '/tmp/report' ]`、`expected [ 'old' ] to deeply equal [ 'new' ]`）。GREEN は `mise run gate` で 42 ファイル / 1634 テスト、
  E2E @smoke 2 件。実装後の分岐カバレッジは 94.11%（256/272）。`_Prove:_` の 6 件の変異はすべて赤、生き残りなし（pdca/do.md の表）。
  時間は `pnpm exec vitest run` が 21.9 秒と 20.2 秒、`--coverage` つきが 21.1 秒と 21.0 秒。新しいテストの最も遅い 1 件は (g) の
  596 ms（上限 120 秒の `describe`）、`sandbox.test.ts` の 2 件は 1 ms 未満。継ぎ目での分割はしていない。
- タスク 5.2（コミット 6f7a5ec）: RED は (h) の `status should be non-zero: expected +0 not to be +0` と、`globalTimeout` の 1 件（`expected [
  '60000' ] to deeply equal [ '1' ]`）。GREEN は `mise run gate` で 42 ファイル / 1636 テスト（新規 2 件）、E2E @smoke 2 件、分岐カバレッジ
  94.11%（256/272）。`mise run e2e` の時間は 3.8 秒（Playwright 表示 3.3〜3.5 秒、上限 60 秒の約 1/16）。`_Prove:_` の 4 件の変異はすべて赤、
  生き残りなし（pdca/do.md の表）。`e2e:all` に掛からないことは 5.3 の `gate-values.test.ts` が持つ（deferred to 5.3）。新しいテストの最も遅い
  1 件は (h) の 449 ms（上限 120 秒の `describe`）、`sandbox.test.ts` の 1 件は 1 ms 未満。

- タスク 5.3: テストは `gate-values.test.ts` の 4 件（上限 1 秒の `describe`、argv は `beforeAll`）。タスク 5.1・5.2 の後の木で最初から緑
  だったので、`_Prove:_` の 8 件の変異で赤を確かめた（`--coverage` の重複、`--coverage.thresholds.branches=80`、`lines` のしきい値、
  `enabled: true`、`--global-timeout` の重複、`60s`、`playwright.config.ts` の `globalTimeout`、`e2e:all` の上限）。8 件ともその 1 件のテストだけが
  赤になり、戻したあと `git status` は新しいテストファイルだけ。生き残りなし。GREEN は `mise run gate` で 43 ファイル / 1640 テスト、E2E @smoke
  2 件、分岐カバレッジ 94.11%（256/272）。新しい `describe` の最も遅い 1 件は 4 ms 未満（`beforeAll` の `mise tasks ls` が約 0.4 秒）。

---

## 6. 解説

- [x] 6 (P) 段 7 の解説（`docs/stages/7-testing-and-simple-evals.md`）を 4 節で書く
  - 決定（plan C10）: 見出しは「読む」「動かす」「改造する」「テストで合格を確かめる」（この順。`docs-structure.test.ts` が確かめる）。
    - 読む: `MockLanguageModelV4`（`tests/unit/extract-task.test.ts`、`tests/unit/eval-run.test.ts`）、E2E の SSE モックの 2 つの手段
      （`tests/e2e/helpers/chat-mock.ts` の `routeChat` と `installStreamingChat`、使い分け）、ネットワークの遮断の 3 層（ユニット
      `tests/unit/setup/network-guard.ts`、E2E `tests/e2e/fixtures.ts`、子プロセス `tests/unit/helpers/child-network-guard.mjs` と
      `runScriptTask`）、ルールベース採点（`src/lib/ai/eval-score.ts` の 3 つのルール）、分岐カバレッジと E2E の時間上限（置き場だけ:
      `vitest.config.ts` の `coverage.thresholds.branches`、`mise.toml` の `e2e` の `--global-timeout`。値は書かない）、限界（実モデルの
      結果の揺れ、`title` の完全一致を求めない理由、合格率を合否にしない理由）と卒業先（`from-genai-to-agentic-ai` の評価の
      モジュールへのリンク。本文やコードは写さない）。
    - 動かす: `mise run eval` を既定（Ollama）で動かす手順と表示の読み方、API キーなしで `mise run test` だけで評価の流れを確かめる手順。
    - 改造する: 評価ケースを 1 件足す（`parseEvalSet` が形を確かめ、性質のテストが件数の上限を見る）、ルールを壊してテストが落ちるのを
      見る、モックモデルを使うテストを 1 本書く。
    - テストで合格を確かめる: 合格条件ごとのテストのパスとコマンド（`pnpm exec vitest run tests/unit/<file>.test.ts`、`mise run verify`）。
    - モデル ID を書かない。`eval` の直後に `(` を置く書き方は `docs/` では走査されないが、コードの例では避ける（学習者が写したときに
      `agent-scans.test.ts` が赤になる）。
  - RED: 解説が無い状態で、`docs-structure.test.ts` がこのファイルを読んだときに見出しとパスの検査が働くこと（ファイルを見出し 1 つだけで
    置くと赤）を確かめてから本文を書く。
  _Boundary:_ `docs/stages/7-testing-and-simple-evals.md`
  _Depends:_ 5.3
  _Requirements:_ 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7
  _Traces:_ REQ-010, DES-3.10
  _Done when:_ 解説が 4 つの見出しをこの順で持つ; 本文に書いた `tests/` のパスがすべて実在する; モデル ID を書かない; 「読む」「動かす」
  「改造する」が plan C10 の項目を持ち、限界と卒業先へのリンクを述べ、兄弟リポジトリの本文を写さない
  _Prove:_ 4 つの見出しの順 → 「動かす」と「改造する」を入れ替えると `docs-structure.test.ts` が赤; パスが実在する → 存在しない
  `tests/unit/eval-missing.test.ts` を書くと `docs-structure.test.ts` が赤; モデル ID を書かない → allowlist の値を 1 つ書くと
  `mise run check:model-ids` が赤; plan C10 の項目・限界・卒業先・写さない → none（文の質。テストでは確かめられないので、波 9 の
  `/sdd-ship` の敵対的レビューが plan C10 と spec 10.2〜10.5・10.7 の項目ごとに確かめる）

### Implementation Notes

- タスク 6: RED は、見出し 1 つ（`## 読む`）だけの `docs/stages/7-testing-and-simple-evals.md` で `docs-structure.test.ts` が 2 件赤
  （`missing section among 読む / 動かす / 改造する / テストで合格を確かめる: expected [ +0, -1, -1, -1 ] to not include -1`、`names no tests/ path
  for its pass conditions: expected 0 to be greater than 0`）。本文のあと 22 件が緑。`_Prove:_` の 3 件の変異はすべて赤で、戻したあと
  `git status` は新しい解説だけ: 「動かす」と「改造する」の入れ替え（`sections are out of order: expected [ +0, 2, 1, 3 ] to deeply equal [ +0, 1, 2,
  3 ]`）、存在しない `tests/unit/eval-missing.test.ts`（`names tests/ paths that do not exist`）、allowlist の値 1 つ（`check:model-ids` が `1 model
  ID(s) written outside src/lib/ai/model-allowlist.ts`）。plan C10 の項目・限界・卒業先・写さないは文の質で、`/sdd-ship` の敵対的レビューが確かめる。

---

## 7. 統治文書の同期

_Boundary:_ `.sdd/memory/constitution.md`, `AGENTS.md`, `README.md`, `.sdd/steering/tech.md`, `.sdd/steering/structure.md`
_Depends:_ 5.3
_Requirements:_ 11.2, 11.3, 11.4, 11.5
_Traces:_ REQ-011, DES-3.11

- [x] 7.1 (P) 憲章を 1.2.0 に改正し、未決事項の 2 つの TODO を置き場と根拠への参照で解消する
  - 決定（plan C11）: 「憲章 1.1.1 → **1.2.0**（MINOR。分岐カバレッジのしきい値の決定は未決事項で MINOR と予告済み、E2E は PATCH で、
    まとめて MINOR）。Additional Constraints の「テストのモック」の「時間上限は TODO(E2E_BUDGET)」と「品質目標」の TODO(BRANCH_COVERAGE)
    を、置き場（`mise.toml` の `e2e` の `--global-timeout`、`vitest.config.ts` の `coverage.thresholds.branches`）と根拠（本 spec の research
    I-2・I-7）への参照で置き換える。数値は憲章に書かない（6.3、7.2 の「1 か所」）。Sync Impact Report・改訂履歴・未決事項の節を更新する」。
  _Boundary:_ `.sdd/memory/constitution.md`
  _Depends:_ 5.3
  _Requirements:_ 11.2
  _Traces:_ REQ-011, DES-3.11
  _Done when:_ 憲章の版が 1.2.0 で、2 つの TODO が置き場と research への参照に置き換わり、しきい値と時間上限の数値を書かず、Sync Impact
  Report と改訂履歴と未決事項の節が改正を記録する（`grep -c 'TODO(BRANCH_COVERAGE)\|TODO(E2E_BUDGET)' .sdd/memory/constitution.md` が
  改訂履歴の引用を除いて 0）
  _Prove:_ none（統治文書の文。テストは憲章を読まないので、上の grep の結果を報告に書き、波 9 の `/sdd-ship` の敵対的レビューが
  spec 11.2 と plan C11 に照らして確かめる）

- [x] 7.2 (P) `AGENTS.md` と `README.md` を段 7 の実物に合わせる
  - 決定（plan C11）: `AGENTS.md` の「コマンドの表に `mise run eval`、`test` と `e2e` の説明にカバレッジと時間上限、Architecture に段 7 の
    ファイル、Code rules に子プロセスの遮断（`runScriptTask`）」。`verify` の説明の段落（`check` → … → `e2e`）にカバレッジと時間上限で
    落ちることを足す。単一定義の表は変えない（段 7 は新しい単一定義を足さない）。Current state は `/sdd-reflect` の PR で更新するので
    触れない（AGENTS.md の Process）。`README.md` のコマンドの一覧に `mise run eval`（`docs-structure.test.ts` の README の検査が緑のまま）。
    どちらにもしきい値と時間上限の数値とモデル ID を書かない。
  _Boundary:_ `AGENTS.md`, `README.md`
  _Depends:_ 5.3
  _Requirements:_ 11.3, 11.5
  _Traces:_ REQ-011, DES-3.11
  _Done when:_ `AGENTS.md` のコマンドの表・`test` と `e2e` の説明・Architecture・Code rules が段 7 を反映し、`README.md` のコマンドの一覧が
  `mise run eval` を持ち、どちらもモデル ID を書かない（`mise run check:model-ids` が緑、`AGENTS.md` を allowlist の値で
  `grep -F` して 0 件）
  _Prove:_ none（案内の文。`README.md` の既存の検査は `docs-structure.test.ts` が持ち、内容は波 9 の `/sdd-ship` の敵対的レビューが
  spec 11.3・11.5 に照らして確かめる）

- [x] 7.3 (P) steering（`tech.md`・`structure.md`）を段 7 の実物に合わせる
  - 決定（plan C11）: `.sdd/steering/tech.md` の Testing（子プロセスの遮断と `runScriptTask`、分岐カバレッジ、E2E の時間上限、モックの
    再試行されない失敗）・Conventions・Constraints の未決の 2 件（置き場への参照で解消）。`.sdd/steering/structure.md` の Directory Map と
    Where Things Go に段 7 のファイル（`src/lib/ai/eval-*.ts`、`scripts/eval.ts`・`eval-session.ts`、`tests/unit/helpers/child-network-guard.mjs`、
    新しいテスト）。数値とモデル ID は書かない。
  _Boundary:_ `.sdd/steering/tech.md`, `.sdd/steering/structure.md`
  _Depends:_ 5.3
  _Requirements:_ 11.4
  _Traces:_ REQ-011, DES-3.11
  _Done when:_ 2 つの steering が段 7 のファイル・テストの規約・2 つの値の置き場を反映し、未決の 2 件が残らず、モデル ID を書かない
  （2 つのファイルを allowlist の値で `grep -F` して 0 件）
  _Prove:_ none（steering の文。テストは steering を読まないので、grep の結果を報告に書き、波 9 の `/sdd-ship` の敵対的レビューが
  spec 11.4 に照らして確かめる）

### Implementation Notes

- タスク 7.1: 憲章を 1.2.0 にした（Sync Impact Report、改訂履歴、未決事項、末尾の版と日付）。2 つの TODO は置き場（`vitest.config.ts` の
  `coverage.thresholds.branches`、`mise.toml` の `e2e` の `--global-timeout`）と research I-2・I-7 への参照に置き換え、数値は書いていない。
  `grep -n 'TODO' .sdd/memory/constitution.md` に残るのは、Sync Impact Report と改訂履歴と未決事項の節が TODO の名前を引く行だけ。
- タスク 7.2: `AGENTS.md` のコマンドの表（`verify`・`test`・`e2e` の説明と `mise run eval` の行）、`verify` の段落、Architecture の見出し（段 7）と評価の
  3 ファイル・`scripts/eval.ts`・`eval-session.ts`、子プロセスの遮断（`runScriptTask`）を Architecture と Code rules に足した。`README.md` は
  コマンドの一覧の `test`・`e2e` の説明と `mise run eval` の行。単一定義の表と Current state は変えていない。
- タスク 7.3: `tech.md` の Testing に、再試行されない失敗のモック、子プロセスの遮断、分岐カバレッジ、E2E の時間上限、簡易評価を足し、Constraints の
  未決の 2 件を置き場への参照に置き換えた。`structure.md` は状態の段落、Directory Map（`src/lib/ai/`、`tests/unit/`、`tests/unit/helpers/`、
  `scripts/`、`docs/stages/`）に段 7 のファイルを足した。
- 確認: allowlist の 7 件の値を `grep -rlF` で `AGENTS.md`・`README.md`・`.sdd/steering`・憲章・段 7 の解説・spec 007 に掛けて 0 件。`mise run
  check:model-ids` は 108 ファイルで 0 件。`mise run gate` は 43 ファイル / 1642 テスト、E2E @smoke 2 件、分岐カバレッジ 94.11%（256/272）。

---

## 8. 記録と最後の確認

_Boundary:_ `specs/007-testing-and-simple-evals/research.md`
_Depends:_ 6, 7
_Requirements:_ 4.1, 4.2, 4.3, 6.4, 6.5, 7.3, 8.1, 8.3, 8.4, 9.6, 10.4
_Traces:_ REQ-004, REQ-006, REQ-007, REQ-008, REQ-009, REQ-010, DES-3.4, DES-3.7, DES-3.8, DES-3.9

- [x] 8.1 学習者の環境での `mise run eval` を、`manual-check.sh` のチェックファイルで確かめて research.md R-1 に記録する
  - 内容: 解説「動かす」の手順どおりに、既定（Ollama）で `mise run eval` を動かし、(1) プロバイダとモデル ID の 2 行が最初に出る、(2)
    ケースごとの 1 行と合計の 3 行が出る、(3) 合格率にかかわらず終了コード 0、(4) 入力文と `title` の値が出ない、をユーザーが確かめる。
    チェックファイルはスクラッチに置き、`~/.agents/scripts/manual-check.sh --preflight` を先に走らせてから、ユーザーに 1 つのコマンドを
    渡す（AGENTS.md Behavioral Defaults）。Ollama が動いていることを前提の確認に入れる（`.sdd/patterns/manual-check-proves-its-precondition.md`）。
  - 記録: research.md に R-1 を足し、結果のブロック（言い換えない）と実行した日・コミットを書く。モデル ID は
    `<allowlist の ollama のモデル ID>` と伏せる。合格率は目安として書き、合否にしない。
  _Boundary:_ `specs/007-testing-and-simple-evals/research.md`
  _Depends:_ 6
  _Requirements:_ 4.1, 4.2, 4.3, 10.4
  _Traces:_ REQ-004, REQ-010, DES-3.4, DES-3.10
  _Done when:_ R-1 が `manual-check.sh` の結果のブロックを持ち、(1)〜(4) がそれぞれ確かめられ、モデル ID を書かない
  _Prove:_ none（手動の確認。結果は人の観察で、変異の対象を持たない）

- [x] 8.2 RED と変異の記録を research.md の R-2・R-3 にまとめ、生き残った変異を分ける
  - 内容: 各 major タスクの Implementation Notes から、R-2 にリーフタスクごとの RED の失敗のメッセージと GREEN のコマンドを、R-3 に
    `_Prove:_` の主張ごとの変異と結果をまとめる。タスクをまたぐ主張（2.2 → 2.4、2.3 → 2.4、5.2 → 5.3）は後のタスクの結果を書く。
    6.5（しきい値を下回る変更で verify が落ちる）と 7.3（短い上限で落ちる）の非空虚は、自己検査 (g)・(h) の変異（タスク 5.1・5.2）を
    引いて記録する。生き残った変異は、テストで閉じたもの・契約の文を添えた等価または二重の防御・ユーザーに上げたもの、に分けて数える。
    数の横に、その数を出したコマンドを書く。
  _Boundary:_ `specs/007-testing-and-simple-evals/research.md`
  _Depends:_ 8.1, 7.1, 7.2, 7.3
  _Requirements:_ 6.5, 7.3, 9.6
  _Traces:_ REQ-006, REQ-007, REQ-009, DES-3.9
  _Done when:_ R-2 がすべてのリーフタスクの RED と GREEN を持ち、R-3 がすべての `_Prove:_` の主張の変異と結果を持ち、6.5・7.3・9.6 の
  非空虚の記録があり、生き残った変異が 3 つに分かれて数えられている
  _Prove:_ none（記録をまとめるタスク。変異そのものは各タスクの波で行った）

- [x] 8.3 オフライン・カバレッジの再現・時間・Node 27 を確かめて research.md の R-4 に記録する
  - 内容:
    - (a) `mise run verify` を、ネットワークあり と `sandbox-exec` で外向きの接続を拒否した状態（API キーの変数を外し、`.env.local` 無し）の
      両方で走らせ、同じ結果と件数（ファイル数・テスト数の総数・`@smoke` の件数）になることを記録する。ただし `sandbox-exec` の中では `ps` を起動できないので、
      `ps` を使うテストが理由つきで skip になる。その件数と名前を並べて書く（ユーザーが許容した。R-4 (a)）（8.1、`.sdd/patterns/offline-verify-with-sandbox-exec.md`）。
    - (b) 同一コミットで `mise run test` を 3 回走らせ、分岐カバレッジの値が 3 回とも同じであることと、その値（実装後の実測。plan C7）を
      記録する（6.4）。
    - (c) カバレッジで増えた `mise run test` の時間（research I-6 との比較）、`mise run e2e` の時間、段 7 のモックだけのテストファイルの
      最も遅い 1 件が 1 秒の上限の中であること（8.3、NFR）。
    - (d) 実行したテストが 0 件のときに失敗する振る舞いが、カバレッジのもとで保たれていること（`gate-self-check.test.ts` の (a)・(b) が緑。8.4）。
    - (e) `MISE_ENV=node27 mise run verify` を 1 回走らせ、v8 の計測の結果を記録する（レーンは `continue-on-error` なので合否は変えない。
      research Risks）。
    - (f) `specs/007-testing-and-simple-evals/` と `.sdd/steering/` を allowlist の値で grep して 0 件（段 4・6 の再発の防止）。
  _Boundary:_ `specs/007-testing-and-simple-evals/research.md`（取り直しで見つかった `ps` の問題の修正のため、`tests/unit/helpers/sandbox.ts`・
  `tests/unit/model-startup.test.ts`・`tests/unit/sandbox.test.ts` も変えた。ユーザーが「テストを直す」を選んだ。plan の変更ファイルの表を更新済み）
  _Depends:_ 8.2
  _Requirements:_ 6.4, 8.1, 8.3, 8.4
  _Traces:_ REQ-006, REQ-008, DES-3.7, DES-3.8, DES-3.9
  _Done when:_ R-4 が (a) オフラインとオンラインで同じ verify の結果とテストの総数（`ps` を起動できない環境の skip は件数と名前を記録）、(b) 3 回同じ分岐カバレッジの値、(c) 時間、(d) 0 件の失敗、
  (e) Node 27 のレーンの結果、(f) モデル ID の grep の 0 件を、それぞれのコマンドとともに持つ
  _Prove:_ none（記録のタスク。(d) の 0 件の失敗の変異はタスク 5.1 が持つ）

### Implementation Notes

- タスク 8.1: 3 回目の `manual-check.sh` の結果のブロックは (2) が FAIL。記入が切れていただけで、ユーザーが貼った出力は 8 ケースの行と合計の 3 行を
  持っていたので、R-1 に裁定として PASS を記録した（結果のブロックの FAIL は書き換えていない）。合格率 4/8 は目安。
- タスク 8.2: R-2（リーフタスクごとの RED と GREEN）と R-3（変異、6.5・7.3・9.6）を書いた。生き残った変異は、テストで閉じたもの 2、契約の文を添えた
  等価 0、ユーザーに上げたもの 1（5.1 の `passWithNoTests`。契約の文が無い）。
- タスク 8.3: (a) の 1 回目は `sandbox-exec` の中だけ 1 件が赤（`/bin/ps` が EPERM。3.3 のテスト）。ユーザーが「テストを直す」を選び、
  `readProcessState` を足して `ps` が使えないときは理由つきで skip にした（`c63f174`、境界の外: `tests/unit/helpers/sandbox.ts`、
  `tests/unit/model-startup.test.ts`、`tests/unit/sandbox.test.ts`）。取り直しで `sandbox-exec` と通常の `verify` がどちらも exit 0、43 files / 1646 tests
  （中は 3 skipped）。分岐カバレッジ 3 回とも 94.11%。Node 27 は E2E の段で失敗（記録済みと同種）、モデル ID の grep は 0 件。
