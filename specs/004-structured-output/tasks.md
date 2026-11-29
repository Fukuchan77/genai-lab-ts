# 004-structured-output — Implementation Tasks

`/sdd-tasks` が生成した。規則は `~/.claude/sdd/rules/tasks-generation.md` と
`tasks-parallel-analysis.md`。要件は [spec.md](spec.md)、設計は [plan.md](plan.md)、根拠と実装時の記録は
[research.md](research.md)、要件との対応表は [traceability.md](traceability.md)。

## 規約

- `- [ ]` 未着手、`- [x]` 完了、`- [ ]*` 後回し可の任意テスト（本 spec にはない。合格判定テストはすべて必須）。
- `(P)` は、依存がなく、`_Boundary:_` が同じ波のどのタスクとも重ならないタスクだけに付ける。
- すべてのタスク（major と sub）が `_Boundary:_` と `_Depends:_` を持つ。`_Requirements:_` は受け入れ基準の
  番号だけをカンマ区切りで並べる。
- `_Traces:_` の ID: `REQ-00n` は spec.md の Requirement n。`DES-3.n` は plan.md「Components」の C`n`（DES-3.1 =
  C1 BasicsReuse … DES-3.9 = C9 GovernanceSync）。「Interfaces / Contracts」と「Error Handling & Edge Cases」は ID を
  持たず、それを実装する C の ID に含める。
- 括弧に入れた数字（`（1.1）`）は受け入れ基準の番号。タスクを指すときは「タスク 1.1」と書く。
- **タスクごとに RED → GREEN**: 各タスクは、先に失敗するテストを書いて **RED を確認してから**実装し（憲章 原則 4、
  7.8）、gate が緑の状態で終わる。`/sdd-fleet` のワーカーと `/sdd-ship` がタスク単位で gate を求めるため、テストだけを
  先に積む段階は置かない。追加したテストが最初から通るとき（既存の実装で満たされるとき）は、そのタスクの中で対象を
  1 か所わざと壊して失敗を確かめ（PROVE）、戻してから報告に書く（fleet のワーカーは PROVE の証拠がないと却下される）。
  タスク 8.1 はそのうえで段 4 全体の非空虚をまとめて確かめる。
- **PROVE の証拠**: 新しいテストを持たないタスク（5、6、7.1、7.2、8.2）も、各タスクに書いた「PROVE」の行のとおり
  壊して確かめるか、N/A とその理由を報告する。
- **sub-task を持つ major の注記**: major の `_Boundary:_`・`_Depends:_`・`_Requirements:_` は、その sub-task の
  和集合の要約である。波は sub-task と、sub-task を持たない major（1、3、4、5、6）だけから作る。
- **禁止 API の名前を書く場所**: タスク 1 の走査は `src/`・`scripts/`・`tests/` のコメントも含めて
  `generateObject` / `streamObject` の名前を拒否する（5.1、ADR-8）。この 2 つの名前は
  `tests/unit/forbidden-apis.test.ts` と `tests/fixtures/forbidden-apis/` の中にだけ書く。ほかのタスクのテストと
  コードは「`Output.object` を使う」ことだけを確かめ、2 つの名前を書かない（5.5 の「使わない」側は走査が受け持つ）。
  解説・spec・`AGENTS.md`・steering は走査の対象外なので書ける。同じ理由で、段 3 の唯一の定義の 2 つの目印
  （`createOpenAICompatible(` と Ollama のポート番号。`tests/unit/chat-contract.test.ts:116`）は `ollama.ts`・
  `chat-contract.test.ts`・`tests/fixtures/` の中にだけ書く。段 4 のテストは、これらが現れないことを自分で
  確かめず、`chat-contract.test.ts` の走査に任せる。
- **テストの時間**: モックだけを使う `describe` に `{ timeout: 1000 }` を付け、子プロセスと `mise` を呼ぶ `describe`
  は `{ timeout: 120_000 }` にする（ADR-10、NFR）。再試行のモックは `retry-after-ms: "0"` で待たない（段 2 ADR-6）。
  テストを足したタスクは、追加した `describe` の最も遅い 1 件の時間を Implementation Notes に数値で書く（段 3 の
  振り返りの Prevention「NFR の数値は緑と一緒に書く」）。
- **記録の置き場**: research.md に次の R 節を足す。R-1 Ollama の手動確認（タスク 5）、R-2 RED と GREEN（タスク 8.1 が
  まとめる）、R-3 非空虚（タスク 8.1）、R-4 verify・オフライン・実行時間（タスク 8.2）。research.md の
  「Risks & open questions」とは別の番号である。research.md を書くのはタスク 5、8.1、8.2 だけにする（同じ波の
  タスクと境界が重ならないようにするため）。ほかのタスクは、RED の失敗のメッセージと GREEN のコマンドを作業の報告
  （`/sdd-impl` か fleet のワーカーの報告）に残し、オーケストレーターがその major タスクの Implementation Notes に
  1 行で写す。タスク 8.1 がそれを R-2 にまとめる。
- `_Boundary:_` は plan.md「File Structure Plan」の表のファイルだけ。タスク 8.1 で一時的に壊して戻すファイルは
  境界に含める。`specs/004-structured-output/spec.json` は SDD コマンドが更新するため担当タスクを置かない。
  File Structure Plan のうち `specs/004-structured-output/spec.md`（plan 時の Clarifications「Session
  2026-11-29（plan）」）は plan の段階で記録済みなので、担当タスクを置かない。`traceability.md` は `/sdd-tasks` が
  作り、`/sdd-ship` が Test と Commit の列を埋める。`.sdd/reviews/` の敵対的レビューの記録は `/sdd-impl` と
  `/sdd-ship` の手順で作る。
- **ブランチとコミット**: tasks の承認のあと、`/sdd-autopilot` の impl 段が `main` から `feat/004-structured-output` を
  作り、未コミットの `specs/004-structured-output/` を 1 つの `docs(spec)` コミットにする（作業ツリーにほかの変更が
  あると止まる）。各波は `/sdd-ship` がコミットする。段 4 は依存を変えないので `build(deps):` のコミットはない。
- **レビュー**: 各波の敵対的レビューは、作者と別の系統（Codex）が行う。Codex が使えないとき（段 3 の振り返りの
  Next Actions 4、`ICA_OPENAI_API_KEY`）は `sdd-reviewer` に切り替え、その旨をレビューの記録に書く。
- **脅威の範囲**: 3.6・3.7・4.4・6.7 の検査は、通常の実装の回帰（SDK のエラーの本文をそのまま投げる、`cause` に
  SDK のエラーを持たせる、エラーオブジェクトを表示するなどの変更）を防ぐためのもので、テストを意図的にすり抜ける
  書き換えまでは対象にしない（spec「前提」の漏えい防止の脅威モデル）。この範囲を敵対的レビューの依頼文にも書く
  （段 2 の振り返りの Mistake Record）。同じ種類の回避の指摘が 2 回続いたら、範囲をユーザーに確かめる。
- `ollama serve`・`ollama pull` などの Ollama の操作と、Ollama を止める・起動する確認は、auto mode で拒否されたら
  ユーザーに実行を頼み、貼られた出力を記録する（spec 002・003 の実績）。
- 大きくなりやすいタスク（2.1、2.3、4、8.1）は、実装中に 3 時間を超えそうなら次の継ぎ目で分け、番号は振り直さず
  Implementation Notes に記録する。継ぎ目は各タスクの末尾に書く。

## 波と並列化

`/sdd-fleet` は `_Depends:_` の依存グラフから波を作り、境界の重なるタスクを同じ波に入れない
（`tasks-parallel-analysis.md`）。次の表はその規則で作った波で、`/sdd-autopilot` の impl 段はこの順に 1 波ずつ進める。
`src/lib/ai/extract-task.ts` と `tests/unit/extract-task.test.ts`（タスク 2.1 → 2.2 → 2.3 → 2.4）、
`tests/unit/extract-task-contract.test.ts`（タスク 2.1 → 3）、`research.md`（タスク 5 → 8.1 → 8.2）は複数の
タスクが書くため、依存でつないで直列にした。

| 波 | タスク | 前提 | 境界が重ならない根拠 |
|----|--------|------|----------------------|
| 1 | 1、2.1 | なし | 1 は `forbidden-apis.test.ts` と fixture、2.1 は `extract-task.ts`・`extract-task.test.ts`・`extract-task-contract.test.ts` |
| 2 | 2.2、3 | 2.1 | 2.2 は `extract-task.ts`・`extract-task.test.ts`、3 は `ollama.ts`・`extract-task-contract.test.ts` |
| 3 | 2.3 | 2.2 | 1 つだけ（2.2 と同じ 2 ファイルを書く） |
| 4 | 2.4、4 | 2.3、3 | 2.4 は `basics.ts`・`extract-task.ts`・`extract-task.test.ts`、4 は `scripts/extract-task.ts`・`mise.toml`・`extract-task-script.test.ts` |
| 5 | 5 | 2.4、4 | 1 つだけ。ユーザーの環境（Ollama）と操作が要るので `/sdd-impl` で対話しながら行う |
| 6 | 6、7.1、7.2、8.1 | 5 | 6 は解説、7.1 は `AGENTS.md`・`README.md`、7.2 は steering、8.1 は research.md と一時的に壊して戻す実装・テストのファイル（6・7.x はそれらに触れない） |
| 7 | 8.2 | 6、7.1、7.2、8.1 | 1 つだけ。すべてのファイルが確定してから verify を行う |

**同じ波のワーカーの gate（E2E のポート）**: 段 4 は E2E を足さない（ADR-10: E2E の並列数は「該当なし」）。ただし
`mise run verify` の最後の `e2e`（`@smoke`）は、`playwright.config.ts` がポート 3100 に固定し
`reuseExistingServer: false` なので、同じ波で 2 つのワーカーが同時に走らせると、後のほうがタスクと無関係に落ちる
（段 3 の振り返り）。そこで、2 つ以上のタスクを持つ波では、E2E を走らせるワーカーを 1 つに限る（E2E の担当）。
担当は波 1 がタスク 2.1、波 2 がタスク 2.2、波 4 がタスク 2.4、波 6 がタスク 8.1。担当のワーカーは
`mise run verify` を、それ以外のワーカーは `verify` のうち `e2e` を除く 5 つ（`mise run check`、`typecheck`、
`check:model-ids`、`check:secrets`、`test`）を自分の gate にする。各タスクの完了条件の「gate が緑」は、担当でない
ワーカーではこの 5 つを指す。`/sdd-fleet` の統合 gate（Step 6、マージ後の `mise run verify`）が波ごとに `e2e` を
1 回確かめる。各 worktree は最初に `mise trust` と `pnpm install --frozen-lockfile` を行う。

`(P)` は、同じ波のほかのタスクと境界が重ならず、自分のテストで完結するタスクに付けた。タスク 5 はユーザーとの
やりとりが要るので `(P)` を付けない。波 3 と波 7 は 1 タスクなので `(P)` を付けない。

---

## 1. 禁止 API の走査

- [x] 1 (P) fixture で検出を確かめる対照を先に書き、`src`・`scripts`・`tests` のコードから禁止 API の名前を走査する
  - 決定（plan C5、ADR-8）: 走査関数 `findForbiddenApis(root: string, directories: readonly string[],
    excludedPaths: readonly string[], excludedPrefixes: readonly string[]): readonly Finding[]`（`Finding` は
    `{ path: string; line: number; name: string }`）をテストファイルの中に置く。対象は `directories` の下の
    **すべてのファイル（拡張子を問わない）**で、`excludedPaths`（走査テスト自身）と `excludedPrefixes`
    （`tests/fixtures/`）を除く。一致の規則は単語の境界つきの `\b(generateObject|streamObject)\b` で、コメントの中も
    一致する。再帰の走査と除外は `tests/unit/chat-contract.test.ts:112-137` の形を写す。`path` はリポジトリの根からの
    相対パスで、区切りは `/`。
  - RED: `tests/unit/forbidden-apis.test.ts` に、(a) `tests/fixtures/forbidden-apis/` に向けた走査が fixture の
    パスと行番号と名前を返すこと（5.3。期待値は fixture の中身から決めた固定の `Finding` の配列）、(b) リポジトリの
    `src`・`scripts`・`tests` の走査が空であること（5.1）、(c) (b) が失敗したときのメッセージが `path:line name` の
    一覧であること（5.2。見つかった `Finding` の配列から作った文を `expect(..., message)` に渡す）、(d) (b) の走査が
    実際に読んだファイルの一覧が、3 つのディレクトリのそれぞれの既知のファイル（波 1 の時点で `main` にある
    `src/lib/ai/basics.ts`、`scripts/hello.ts`、`tests/unit/llm-call-basics.test.ts`）を含み、3 つのディレクトリの
    ファイルのうち除いたものが走査テスト自身と `tests/fixtures/` の下だけであること（除外の書き間違いによる空振りを
    防ぐ。plan C5 の「走査の到達の検査」）を書く。走査関数は (d) のために、読んだファイルの一覧も返すか、一覧を作る
    関数を別に持つ。先に
    `tests/fixtures/forbidden-apis/uses-forbidden-api.txt` を禁止 API の名前を含まない数行で作っておき、(a) が
    読み込みのエラー（ENOENT）ではなく、期待した `Finding` の配列と空の配列の不一致で失敗することを確かめる。
  - GREEN: fixture の各行のうち 2 行に、2 つの名前をそれぞれ 1 つずつ書く（`.ts` にしない。Biome と `tsc` の対象に
    せず、`ai` を import する本物のコードにしないため。ADR-8）。
  - PROVE: (b) と (c) は既存のコードで最初から通るので、(b) の呼び出しから `tests/fixtures/` の除外を一時的に外し、
    (b) が失敗してメッセージに `tests/fixtures/forbidden-apis/uses-forbidden-api.txt:<行> <名前>` が出ることを
    確かめて戻す（5.2。境界の中で壊すため、`src/` は書き換えない）。
  - 5.4: このテストが `vitest.config.ts` の `include`（`tests/unit/**/*.test.ts`）に入り、`mise run test` の出力に
    `forbidden-apis.test.ts` が現れることを報告に書く。
  - 完了条件: 追加したテストが GREEN。gate が緑（「波と並列化」の E2E の担当の規則に従う）。
  _Boundary:_ `tests/unit/forbidden-apis.test.ts`, `tests/fixtures/forbidden-apis/uses-forbidden-api.txt`
  _Depends:_ none
  _Requirements:_ 5.1, 5.2, 5.3, 5.4, 5.5, 7.8
  _Traces:_ REQ-005, REQ-007, DES-3.5

### Implementation Notes

- RED: クリーンな fixture で (a) が `expected [] to deeply equal [ { …(3) }, { …(3) } ]`（ENOENT ではない）。GREEN: `pnpm exec vitest run tests/unit/forbidden-apis.test.ts`（4 件、最も遅い 1 件 4〜5 ms）。PROVE: `tests/fixtures/` の除外を外すと (b) が `…uses-forbidden-api.txt:5 generateObject` で、`src/` を除くと (d) が落ちる。コミット `cabcab6`（統合 `b63c024`）。
- ship のレビュー（wave 1、MEDIUM）: fixture の名前がコードの行にしかなく、「コメントの中も一致する」が確かめられていなかった。fixture に行コメント・行末のコメント・JSDoc の 3 行（7、8、10 行目）を足した。RED `expected [ { …(3) }, { …(3) } ] to deeply equal [ …(5) ]`。PROVE: コメントを読み飛ばす走査で 7・8・10 行が抜けて落ちる（直す前は同じ変異が緑）。再レビューの LOW を受け、1 行の中の `/* … */`（12 行目）も足した。

---

## 2. 抽出関数

_Boundary:_ `src/lib/ai/extract-task.ts`, `src/lib/ai/basics.ts`, `tests/unit/extract-task.test.ts`, `tests/unit/extract-task-contract.test.ts`
_Depends:_ none
_Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.2, 4.3, 4.4, 5.5, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.8
_Traces:_ REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-007, DES-3.1, DES-3.3, DES-3.4, DES-3.7

plan「Interfaces / Contracts」の `src/lib/ai/extract-task.ts` の宣言が公開面の正本。import は `server-only`、`ai`、
`zod`、`./basics.ts` だけ（C4）。Node が直接読むファイル（タスク 4 のスクリプトが import する）なので、消せる構文だけを
使い、相対 import に `.ts` を付け、型は `import type` で読む（AGENTS.md の Code rules）。`any` と型アサーションを
使わない（`instanceof z.ZodError` などで絞る。憲章 原則 7）。テストは `ai/test` の `MockLanguageModelV4` だけを使い
（7.1）、モックの部品（成功の応答、再試行できる失敗・できない失敗）は `tests/unit/llm-call-basics.test.ts:51-73` の
形を写す（`tests/unit/helpers/` に共通化しない。plan C7 の Owns）。目印の文字列（自由文・余分な項目の名前・モデルが
出した値に入れる、ほかに現れない文字列）で漏えいを確かめる。

- [x] 2.1 (P) 成功の振る舞いと生成要求の内容のテストを先に書き、抽出スキーマと抽出関数の成功の経路を作る
  - RED（`tests/unit/extract-task.test.ts`、モックだけの `describe` に `{ timeout: 1000 }`）:
    - 2.1: スキーマに合う応答（前後に空白を持つ `title` を含む）の `title`・`priority`・`dueDate` が、値を変えずに
      `result.task` に入る。`dueDate: null` もそのまま返る。
    - 2.2: モックの usage の入力・出力のトークン数が `result.usage.inputTokens`・`outputTokens` に同じ数で入り、
      報告されない項目は `undefined`（0 で埋めない）。
    - 2.3: `result` のキーの集合が `["task", "usage"]`、`task` が 3 項目、`usage` が 2 項目だけで、`task` と `usage` が
      素のオブジェクト（プロトタイプが `Object.prototype`）である。
    - 1.4: 生成要求が `doGenerate` に 1 回だけ届き（`doStream` は 0 回）、`tools` が `undefined` で（`toolChoice` は
      SDK が `{ type: "auto" }` を入れるので検査しない。research.md I-2b の補足）、`responseFormat` が
      `{ type: "json", schema }` で、`schema` が 3 項目の `properties`、3 項目すべての `required`、
      `additionalProperties: false`、`priority` の `enum`（`low`・`medium`・`high`）を持つ（research.md I-1 で確かめた形）。
    - 1.5・1.6: 生成要求の `prompt` が system 1 件 → user 1 件の順で、user の内容が自由文と完全に一致し、system が
      基準日の文字列と `title`・`priority`・`dueDate` の 3 語を含み、自由文の目印を含まない。
    - 1.7: `vi.setSystemTime` で時計を 2 つの日付にして同じ設定で呼ぶと、2 つの生成要求が一致する。基準日だけを
      変えると、system 文のうち基準日の部分だけが変わる。
    - 1.2: 型を広げて余分なキー（`temperature`、`instructions` など）を入れた設定で呼んでも、それが生成要求に届かない。
  - RED（`tests/unit/extract-task-contract.test.ts`）:
    - 1.1: `extract-task.ts` の import の集合が `server-only`・`ai`・`zod`・`./basics.ts` と一致し、プロバイダの
      パッケージと `./ollama.ts` を import しない（`llm-call-basics-contract.test.ts:80-82` の import の抜き出しを写す）。
    - 1.3: `@ts-expect-error` で 3 項目以外のキー（1 行に 1 つ）と、`text`・`referenceDate` の欠落を型エラーにする
      （`llm-call-basics-contract.test.ts:31-54` の形）。`maxRetries` を省いた呼び出しは型エラーにならない（1.2）。
    - 1.9: 子プロセスで `react-server` の条件なしに `extract-task.ts` を import すると `server-only` のエラーで失敗する
      （`llm-call-basics-contract.test.ts:93-122` の形、`{ timeout: 120_000 }`）。
    - 2.9: `expectTypeOf<Task>().toEqualTypeOf<z.infer<typeof TASK_SCHEMA>>()` と、本文の `Task` の宣言が
      `z.infer<typeof TASK_SCHEMA>` だけであること（`interface Task` や項目を並べた型を書かない）。`TASK_FIELDS` が
      `Object.keys(TASK_SCHEMA.shape)` と同じ並びで一致すること（plan C3 の「`TASK_FIELDS` とスキーマの一致」）。
    - 5.5: 本文が `Output.object({ schema: TASK_SCHEMA })` を `generateText` の `output` に渡している。禁止 API の名前は
      書かない（「規約」の禁止 API の名前を書く場所）。
  - GREEN: plan C3 の表どおり `TASK_SCHEMA` を `z.strictObject({ title: z.string().regex(/\S/), priority:
    z.enum(TASK_PRIORITIES), dueDate: z.iso.date().nullable() })` で書き、`refine` と `.trim()` を使わない（ADR-2）。
    `TASK_PRIORITIES`・`TASK_FIELDS`・`TaskField`・`Task`・`ExtractConfig`・`ExtractResult` を plan の宣言どおりに
    公開する。`extractTask` は `generateText({ model, instructions: <system 文>, prompt: config.text, output:
    Output.object({ schema: TASK_SCHEMA }), maxRetries: config.maxRetries ?? DEFAULT_MAX_RETRIES })` だけを呼び、ほかの
    設定を渡さない。system 文は英語の固定の文で、非公開の関数が基準日だけを差し込む（plan「system 文」の 5 つの内容）。
    結果は SDK の `output` と `usage` から `{ task: { title, priority, dueDate }, usage: { inputTokens, outputTokens } }`
    を新しく組み立てる。この時点では設定の検証と失敗の分類を持たず、SDK のエラーはそのまま reject する（タスク 2.2〜2.4
    で足す。仮の分岐や TODO のコメントを置かない）。
  - 完了条件: 追加したテストが GREEN。gate が緑（波 1 の E2E の担当）。
  - 継ぎ目: `extract-task.test.ts` の成功の振る舞い ／ `extract-task-contract.test.ts` の契約。
  _Boundary:_ `src/lib/ai/extract-task.ts`, `tests/unit/extract-task.test.ts`, `tests/unit/extract-task-contract.test.ts`
  _Depends:_ none
  _Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9, 2.1, 2.2, 2.3, 2.9, 5.5, 7.1, 7.2, 7.6, 7.8
  _Traces:_ REQ-001, REQ-002, REQ-005, REQ-007, DES-3.3, DES-3.4, DES-3.7
- [x] 2.2 (P) 設定の拒否のテストを先に書き、`ExtractConfigError` と設定の検証を足す
  - RED（`tests/unit/extract-task.test.ts`、`{ timeout: 1000 }`）: 次の各値で `ExtractConfigError` で reject し、
    `field` が該当する項目名で、モックへの生成要求が 0 回（`doGenerateCalls.length === 0`）であること（7.5）。
    - 4.1 `text`: `""`、`" \n\t"`。
    - 4.2 `referenceDate`: `"2026-2-3"`、`"2026-02-30"`、`"2027-02-29"`、`" 2026-12-04"`。`"2028-02-29"` は通る。
    - 4.3 `maxRetries`: `-1`、`1.5`、`NaN`。`0` は通り、そのまま SDK に渡る。
    - 複数が不正なら最初の 1 つ（`text` → `referenceDate` → `maxRetries` の順）の `field` になる。
    - 4.4: メッセージが `<field> must be <requirement>` の形で、`text` の目印も不正だった値も含まない。`name` が
      `"ExtractConfigError"`。
  - GREEN: plan の宣言どおり `ExtractConfigError`（`readonly field: ExtractConfigField`、
    `override readonly name = "ExtractConfigError"` と初期値つき）と `ExtractConfigField` を
    公開し、`generateText` の前に固定の順で検証する。`text` は空白以外の文字を 1 つ以上含むこと、`referenceDate` は
    抽出スキーマと同じ `z.iso.date()` の `.validate()`（research.md I-6、ADR-5）、`maxRetries` は 0 以上の整数。
    段 2 の `validate`（`basics.ts:77-97`）と同じ形で、段 2 の `CallConfigError` と型を共有しない（ADR-5）。
  - 完了条件: 追加したテストが GREEN。タスク 2.1 のテストが緑のまま。gate が緑（波 2 の E2E の担当）。
  _Boundary:_ `src/lib/ai/extract-task.ts`, `tests/unit/extract-task.test.ts`
  _Depends:_ 2.1
  _Requirements:_ 1.2, 4.1, 4.2, 4.3, 4.4, 7.5, 7.8
  _Traces:_ REQ-001, REQ-004, REQ-007, DES-3.4, DES-3.7
- [x] 2.3 スキーマ違反の例外のテストを先に書き、`ExtractFailedError` と違反の分類を足す
  - RED（`tests/unit/extract-task.test.ts`、`{ timeout: 1000 }`）: モックの応答のテキストを変えて、受け入れる応答と
    受け入れない応答の両方を確かめる（7.3）。違反は `ExtractFailedError` で reject し、`reason` と `violations` を
    確かめる。
    - 2.4: `dueDate: null` は通る。`dueDate` のキーがない → `["dueDate"]`。
    - 2.5: `low`・`medium`・`high` は通る。`"High"`、`" high"`、`"urgent"` → `["priority"]`。
    - 2.6: 3 項目に余分なキー（名前は目印の文字列）を足す → `["extra-field"]`。
    - 2.7: `title` が数 → `["title"]`、`"   "` → `["title"]`。
    - 2.8: `"2026/12/04"`、`"2026-2-3"`、`"2026-02-30"`、`"2026-13-01"`、`"2027-02-29"` → `["dueDate"]`。
      `"2028-02-29"` は通る。
    - 3.1: 応答が `""`、途中で切れた JSON、コードフェンス付きの JSON → `reason: "unparsable"`、`violations` は空。
      応答が `""` で `finishReason` が `length` と `content-filter` のとき（SDK は `result.output` で
      `NoOutputGeneratedError`。research.md I-2b）も `unparsable`、生成要求が 1 回。
    - `shape`: 応答が配列・数・文字列の JSON → `schema-mismatch` と `["shape"]`。
    - 3.4: 複数の違反 → `violations` が重複なく `title`・`priority`・`dueDate`・`extra-field`・`shape` の順。
    - 3.3（ADR-6、7.4）: `maxRetries: 1` と `2` で違反の応答 → 生成要求がちょうど 1 回。503（`retry-after-ms: "0"`）の
      あとに違反の応答 → 生成要求が 2 回で、`ExtractFailedError`。
    - 3.6: メッセージと `JSON.stringify(error.violations)` が、自由文の目印・余分な項目の名前・モデルが出した値の
      目印・system 文の文を含まない。`error.cause` が `undefined`（ADR-4）。`name` が `"ExtractFailedError"`。
  - GREEN: plan の宣言どおり `ExtractFailedError`（`readonly reason: ExtractFailureReason`、`readonly violations:
    readonly ExtractViolation[]`、`cause` なし、`override readonly name = "ExtractFailedError"` と初期値つき）、
    `ExtractFailureReason`、`ExtractViolation` を公開する。`result.output` を `generateText` と同じ `try` の中で読む。
    `catch` で `NoObjectGeneratedError.isInstance(error)` なら、`cause` が `TypeValidationError` のとき
    `schema-mismatch`、それ以外は `unparsable`、`NoOutputGeneratedError.isInstance(error)` なら `unparsable` にする
    （ADR-3。メッセージの文面を読まない）。`path[0]` の判定は `isTaskField(key: PropertyKey): key is TaskField` で
    絞り、型アサーションを使わない（plan C3）。`violations` の変換は plan の規則を
    そのまま使う: 「`TypeValidationError.cause` が `z.ZodError` なら各 issue を次の順で写す: `code` が
    `unrecognized_keys` → `extra-field`、`path[0]` が `TASK_FIELDS` の 1 つ → その項目名、それ以外 → `shape`。重複を
    除き、`title`・`priority`・`dueDate`・`extra-field`・`shape` の順に並べる。`ZodError` でない → `["shape"]`。issue の
    `message`・`keys`・`input` は使わない」。メッセージは `reason` と `violations` だけから作る（plan の例文）。
    この 2 つでないエラーは、この時点ではそのまま reject する（タスク 2.4 で正規化する）。
  - 完了条件: 追加したテストが GREEN。タスク 2.1・2.2 のテストが緑のまま。gate が緑（波 3 は 1 タスク）。
  - 継ぎ目: スキーマの各規則（2.4〜2.8）／ 分類と漏えい（3.1〜3.6）。
  _Boundary:_ `src/lib/ai/extract-task.ts`, `tests/unit/extract-task.test.ts`
  _Depends:_ 2.2
  _Requirements:_ 2.4, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2, 3.3, 3.4, 3.6, 7.3, 7.4, 7.8
  _Traces:_ REQ-002, REQ-003, REQ-007, DES-3.3, DES-3.4, DES-3.7
- [x] 2.4 (P) 呼び出しの失敗のテストを先に書き、段 2 の `toCallFailedError` を公開して失敗を正規化する
  - RED（`tests/unit/extract-task.test.ts`、`{ timeout: 1000 }`）:
    - 3.7: 503（`retry-after-ms: "0"`）が `maxRetries + 1` 回 → `CallFailedError` の `reason: "retries-exhausted"`、
      `attempts: maxRetries + 1`、モックへの生成要求が `maxRetries + 1` 回。401 → `reason: "not-retryable"`、
      `attempts: 1`、生成要求が 1 回（7.5: `doGenerateCalls.length` で数える）。どちらもメッセージが自由文の目印と
      system 文の文を含まない。
    - 1.8: `maxRetries` を省いて 503 が続く → 生成要求が 3 回。
    - 3.5: 3 種のエラーのそれぞれが、`ExtractFailedError`・`CallFailedError`・`ExtractConfigError` のうち 1 つだけの
      インスタンスである（`instanceof` の排他）。
  - GREEN: `src/lib/ai/basics.ts` の `toCallFailedError(error: unknown, maxRetries: number): CallFailedError` に
    `export` だけを足す（シグネチャと振る舞いは変えない。C1）。`extractTask` の `catch` で、`NoObjectGeneratedError`
    と `NoOutputGeneratedError` の判定（タスク 2.3）のあとに `toCallFailedError(error, maxRetries)` を投げる（ADR-3 の順）。段 2 の
    `CallFailedError` は `cause` を持つまま（3.7）。
  - 完了条件: 追加したテストが GREEN。タスク 2.1〜2.3 のテストと段 2 のテスト（`llm-call-basics.test.ts`・
    `llm-call-basics-contract.test.ts`）が緑のまま。gate が緑（波 4 の E2E の担当）。
  _Boundary:_ `src/lib/ai/basics.ts`, `src/lib/ai/extract-task.ts`, `tests/unit/extract-task.test.ts`
  _Depends:_ 2.3
  _Requirements:_ 1.8, 3.5, 3.7, 7.5, 7.8
  _Traces:_ REQ-001, REQ-003, REQ-007, DES-3.1, DES-3.4, DES-3.7

### Implementation Notes

- 2.4: RED は新しい 8 件が失敗（`expected AI_RetryError … to be an instance of CallFailedError`、3.5 は `expected [] to strictly equal [ [Function CallFailedError] ]`）、既存 78 件は緑。GREEN は `toCallFailedError` に `export` を足し、`extractTask` の `catch` で `NoObjectGeneratedError`・`NoOutputGeneratedError` のあとに `toCallFailedError(error, maxRetries)` を投げる（`toExtractFailure` を `toExtractError` に改名、`maxRetries` は `try` の前に 1 回だけ決める）。`extract-task.test.ts` 86 件。PROVE は変異 13 件がすべて失敗（2.1 の生き残り `maxRetries ?? 0` を含む。1.8 のテストで閉じた）。最も遅い新規の 1 件 4 ms。コミット `98bd110`（統合 `659401c`）。
- 2.1: RED は 2 ファイルとも `Cannot find package '@/lib/ai/extract-task'`。GREEN 25 件（最も遅いモックだけの 1 件 17 ms、子プロセス 250 ms）。変異 19 件で PROVE。生き残り `z.strictObject` → `z.object`（2.6）は (a): タスク 2.3 の余分なキーのテストで閉じる（Zod は `z.object` にも `additionalProperties: false` を出すので 1.4 では捕まらない）。コミット `b39e65a`（統合 `6f63a66`）。
- 2.1 の生き残り（ship のレビューの LOW で追加）: `.regex(/\S/)` を外す（2.7）、`z.iso.date()` → `z.string()`（2.8）、`maxRetries ?? 0`（1.8）も 2.1 のテストでは生き残る。(a) タスク 2.3（2.7・2.8）と 2.4（1.8）のテストで閉じ、タスク 8.1 の変異の一覧で確かめる。
- 2.2: RED は `ExtractConfigError` が未 export の `instanceof` エラーと `extractTask resolved with {...}`（25 件失敗、既存 18 件は緑）。GREEN は `extract-task.test.ts` 43 件・contract 13 件、verify 緑（688 件、`@smoke` 2）。最も遅い新規の 1 件 2 ms。ワーカーの変異 30 件はすべて検出したが、ship のレビューで、設定を `cause` に載せる変異が生き残った（4.4 の確認がメッセージしか見ていなかった。`.trim() === ""` は等価な変異で (c)）。修正で閉じた（下の 2.2 の修正）。`referenceDate` と `TASK_SCHEMA.dueDate` はモジュールの `CALENDAR_DATE = z.iso.date()` を共有するので、2.1 の生き残り `z.iso.date()` → `z.string()` は共有の定数に対しては 2.2 のテストで捕まる（`dueDate` 側だけの置き換えは引き続きタスク 2.3 で閉じる）。コミット `0098897`（統合 `867fe57`）。
- 2.2 の修正: `cause` が `undefined` で、`util.inspect(error, { depth: null, showHidden: true, getters: true })` が本文の目印を含まないことを確かめるテストを足した（4.4）。いまの実装で最初から緑なので、PROVE は変異 10 件（3 項目の `cause: config`、`referenceDate` の誤りにプロパティ・Map・入れ子の Error・Error の配列・symbol のキー・列挙されないプロパティ・getter で本文を載せる）で、すべて失敗。限界 (b): `text` の行は本文が空白なので、`cause` 以外への写しは空白しか漏れず検出できない。タスク 8.1 の R-3 に設定エラーの `cause` の変異を加える。最も遅い新規の 1 件 4 ms。

---

## 3. Ollama のモデルに JSON スキーマを送らせる

- [x] 3 (P) Ollama のモデルの設定の契約テストを先に書き、`supportsStructuredOutputs: true` を足す
  - RED（`tests/unit/extract-task-contract.test.ts` の新しい `describe`、`{ timeout: 1000 }`）: `createOllamaModel()` が
    返すモデルが `supportsStructuredOutputs` を `true` で持つ（モデルを作るだけで、ネットワークに出ない。ADR-7）。
    `ModelObject` の型にない項目なので、`"supportsStructuredOutputs" in model` で絞ってから読み、`any` と型アサーションを
    使わない。いまの `ollama.ts` では失敗することを確かめる。
  - GREEN: `src/lib/ai/ollama.ts` の `createOpenAICompatible` の引数に `supportsStructuredOutputs: true` だけを足し、
    plan の形 `createOpenAICompatible({ name: "ollama", baseURL: OLLAMA_BASE_URL, supportsStructuredOutputs: true
    })(OLLAMA_MODEL_ID)` にする。公開の名前とシグネチャ、先頭のコメントの趣旨は変えない（コメントに構造化出力の 1 文を
    足してよい）。
  - 9.4: 段 3 の唯一の定義の走査（`tests/unit/chat-contract.test.ts`）と、チャットのテスト（`chat-stream.test.ts`・
    `chat-roundtrip.test.ts`。`output` を使わないので要求本文は変わらない。research.md I-8）が緑のまま。
  - 完了条件: 追加したテストが GREEN。gate が緑（波 2 の E2E の担当でないので `e2e` を除く 5 つ）。Ollama で
    スキーマが受け付けられるかはタスク 5 で確かめる。
  _Boundary:_ `src/lib/ai/ollama.ts`, `tests/unit/extract-task-contract.test.ts`
  _Depends:_ 2.1
  _Requirements:_ 6.1, 9.4, 7.8
  _Traces:_ REQ-006, REQ-007, REQ-009, DES-3.2, DES-3.7

### Implementation Notes

- 3: RED は `expected false to be true`（`createOllamaModel()` の `supportsStructuredOutputs` が既定の `false`）。GREEN は契約テスト 15 件と段 3 のチャットのテスト（`chat-contract`・`chat-stream`・`chat-roundtrip`）を合わせて 175 件が緑（9.4）。最も遅い新規の 1 件 4 ms。PROVE は `false` にする／行を消すの 2 つでどちらも失敗。`@ai-sdk/openai-compatible` のチャットモデルはこの値を読み取り専用のインスタンスのプロパティとして持つので、オフラインで読める。Ollama が `json_schema` を受け付けるかはタスク 5 で確かめる。コミット `765f08f`（統合 `1f92c7c`）。

---

## 4. 抽出スクリプトと mise タスク

- [x] 4 (P) スクリプトと mise タスクの静的な検査を先に書き、`scripts/extract-task.ts` と `mise run extract` を作る
  - 決定（plan C6、ADR-9）: `scripts/hello.ts` と同じ形で、hello と部品を共有しない（スクリプトは上から読む教材）。
    `node --conditions=react-server` で Node の型の除去を通して動くので、消せる構文だけを使い、相対 import に `.ts` を
    付ける。成功時の標準出力は次の 6 行: `model: <OLLAMA_MODEL_ID>`、`title: ...`、`priority: ...`、
    `dueDate: <日付 | none>`、`inputTokens: <数 | unknown>`、`outputTokens: <数 | unknown>`。終了コードは成功 0、失敗 1。
  - RED（`tests/unit/extract-task-script.test.ts`。スクリプトの本文と `mise.toml`・`lefthook.yml`・
    `.github/workflows/` をテキストとして読む。スクリプトを実行しない（7.10）。`describe` を 2 つに分ける:
    スクリプトの本文（コメントを除いたもの。`hello-task.test.ts` の「scripts/hello.ts, read as text only」の形）を
    読むだけの 6.2・6.3・6.6 は `{ timeout: 1000 }`。`mise`・`git` を子プロセスで呼ぶ 6.8・6.9（`taskRun`・
    `repositoryFiles`）と、`console.*` に渡す値を構文木（`typescript/sync`）で調べる 6.7 は `{ timeout: 120_000 }` に
    置く（「規約」のテストの時間、`hello-task.test.ts:537` と同じ）:
    - 6.2: 自由文が 1 つの文字列の定数で、`process.argv` を読まない。基準日を `getFullYear`・`getMonth`・`getDate` から
      `YYYY-MM-DD` に組み立て、`toISOString` を使わない（UTC で日本時間の 0〜9 時に前日になる。ADR-9）。
      `maxRetries: 2` を明示する。
    - 6.3: 名前つきの import が、`../src/lib/ai/ollama.ts` から `createOllamaModel`・`OLLAMA_MODEL_ID`、
      `../src/lib/ai/extract-task.ts` から `extractTask`・`ExtractFailedError`・`ExtractConfigError`、
      `../src/lib/ai/basics.ts` から `CallFailedError` を含む（`expect.arrayContaining`。`APICallError` などを `ai` から
      読んでよい）。接続先とプロバイダの生成がスクリプトにないことは、`chat-contract.test.ts` の唯一の定義の走査が
      `scripts/` も対象にして受け持つので、このテストに 2 つの目印の文字列を書かない（「規約」の目印を書く場所）。
      モデル ID は `check:model-ids` が検査する。
    - 6.6: `ExtractFailedError` のとき、標準エラーに `reason` と、`schema-mismatch` なら `violations` を表示し、終了コード 1。
    - 6.4・6.5 の分岐（表示の文面を固定する）: `CallFailedError` の `cause` が `APICallError` で `statusCode` が
      `undefined` → Ollama の起動方法と `ollama pull ${OLLAMA_MODEL_ID}`、404 → `ollama pull ${OLLAMA_MODEL_ID}`、
      `ExtractConfigError` → `field`、それ以外 → エラーの `name` だけ。どれも終了コード 1。
    - 6.7: `process.env` を読まず、エラーオブジェクト・`error.message`・`error.cause` を表示しない（`console.*` と
      `process.stderr.write` に渡す値を検査する）。
    - 6.8: `extract` タスクの `run` が `node --conditions=react-server scripts/extract-task.ts` の 1 つだけで
      （plan の TOML）、`mise tasks ls --json` で空でない `description` を持つ（`hello-task.test.ts` の
      「hello task」の `describe` の形）。
    - 6.9: `verify`・`security` とその依存のタスク、`lefthook.yml` の全フック、`.github/workflows/` の全ファイルが
      `extract` タスクと `scripts/extract-task.ts` を呼ばない（`tests/unit/hello-task.test.ts:537-576` の形を写す）。
  - GREEN: `scripts/extract-task.ts` と `mise.toml` の `[tasks.extract]` を plan のとおりに足す。自由文は英語の定数
    （例: `"Send the quote to the client by Friday. It's urgent."`）。表示の文面は英語（NFR の言語）。
  - 完了条件: 追加したテストが GREEN。`mise run typecheck` がスクリプトを含めて通る。gate が緑（波 4 の E2E の担当で
    ないので `e2e` を除く 5 つ）。実行の確認はタスク 5 で行う。
  - 継ぎ目: スクリプトの検査（6.2〜6.7）／ mise タスクとフック・CI の検査（6.8、6.9）。
  _Boundary:_ `scripts/extract-task.ts`, `mise.toml`, `tests/unit/extract-task-script.test.ts`
  _Depends:_ 2.3, 3
  _Requirements:_ 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 7.8, 7.10
  _Traces:_ REQ-006, REQ-007, DES-3.6, DES-3.7

### Implementation Notes

- 4: RED は 86 件中 16 件が失敗（スクリプトの読み込みが `ENOENT`、`mise.toml must define [tasks.extract]`）。残る 70 件は拒否と対照の断片で、本物のスクリプトを読まない。GREEN は `scripts/extract-task.ts`（79 行）と `[tasks.extract]`。`extract-task-script.test.ts` 86 件（テキストだけの `describe` 11 件、子プロセスと構文木の `describe` 75 件）。PROVE は変異 56 件のうち 55 件が失敗。生き残りは無関係な `const TEXT2 = 'x'` の追加で、6.2 の要件（`extractTask` に渡す文が 1 つの定数）は `text: TEXT` の呼び出しの形のテストが固定するため無害（等価）。最も遅い新規の 1 件は、テキストだけの `describe` が 1.5 ms、子プロセスの `describe` が 459 ms。ポート 3100 は使っていない。実行の確認（6.4・6.5 の分岐の実際の動き）はタスク 5。コミット `5be3ceb`（統合 `64c3b3c`）。

---

## 5. Ollama での手動の確認

- [x] 5 Ollama で `mise run extract` の成功・接続できない・モデルがないの 3 つを、前提を確かめるスクリプトで確かめる
  - 形（`.sdd/patterns/manual-check-proves-its-precondition.md`）: 確認ごとにスクラッチパッドにスクリプトを置き、本体の
    前に前提を確かめる行を置く。前提が成り立たなければ `exit 3`（`ABORT`）で止め、本体を走らせない。終了コードは
    `PIPESTATUS` を使わずに取り、前提の出力と本体の出力を同じログに残す。各スクリプトは、まず前提が成り立たない側で
    走らせて `ABORT` になることを確かめる（PROVE）。依頼の文に、成功のときに出る行を書く。Ollama の起動と停止は
    ユーザーに頼んでよい（「規約」）。
  - (a) 6.1 と ADR-7: 前提は `http://localhost:11434/api/tags` が allowlist の `ollama` のモデルを返すこと。本体は
    `mise run extract` で、6 行（「タスク 4」の形）と終了コード 0 を確かめる。最大 3 回まで実行し、各回の結果を残す
    （実モデルが違反の応答を返した回は、6.6 の表示の証拠として残す）。3 回とも成功しなければ STOP してユーザーに上げる。
    **Ollama が `response_format: json_schema` を拒否した場合（HTTP 400 など。research.md Risks）は STOP** し、ADR-7 を
    戻すか（`ollama.ts`、契約テスト、spec の Clarifications、解説はこのタスクの境界の外）をユーザーと決める。
  - (b) 6.4 と NFR の 15 秒: 前提は Ollama のプロセスがなく（`pgrep -x ollama` が空）、11434 番に接続できない
    （`nc -z localhost 11434` が失敗）こと。本体は `mise run extract` の実行時間・標準エラー・終了コードで、15 秒以内に
    起動方法と `ollama pull` を表示して終了コード 1 になることを確かめる。
  - (c) 6.5: モデルを消さない方法で確かめる。通常の Ollama を止め、空のディレクトリを `OLLAMA_MODELS` にした
    `ollama serve` を起動する（ユーザーと手順を決め、終わったら元に戻す）。前提は `/api/tags` のモデルの一覧が空で
    あること。本体は `mise run extract` の標準エラーが `ollama pull` を表示し、終了コード 1 になること。
  - (d) ADR-7 で `ollama.ts` を変えたので、段 3 のチャットも 1 往復確かめる（plan レビュー round 1 の LOW）: Ollama を
    通常どおり起動した状態で `mise run dev` を開き、1 通送って返事が表示されることを確かめる（段 3 の 7.4 と同じ手動の
    確認。ユーザーに頼んでよい）。
  - 記録（R-1）: 各確認のスクリプトの要点、前提の出力、本体の出力の行（モデルの生の応答と system 文は出力に出ない。
    6.7）、終了コード、(b) の秒数、確認日。research.md I-8 の「未確認」を (a) の結果で書き換える（9.2）。research.md は
    `check:model-ids` の対象外だが、解説に写す出力の例ではモデル ID を伏せる（タスク 6）。
  - PROVE: 各スクリプトの `ABORT` 側の実行（上記）。
  - 完了条件: R-1 に (a)〜(d) と (b) の秒数がある。gate が緑（`mise run verify`。research.md だけを変えるので、コードの
    結果は変わらない）。
  _Boundary:_ `specs/004-structured-output/research.md`
  _Depends:_ 2.4, 4
  _Requirements:_ 6.1, 6.4, 6.5, 6.6, 9.2
  _Traces:_ REQ-006, REQ-009, DES-3.2, DES-3.6, DES-3.9

### Implementation Notes

- 手動の確認 (a)〜(d) はすべて合格し、`research.md` の R-1 に前提・出力・終了コード・(b) の 6 秒を残した。Ollama は `json_schema` を拒否せず（ADR-7 は戻さない）、I-8 の「未確認」は書き換えた。確認用のスクリプトは `/tmp/t5/` のスクラッチに置き、前提が成り立たない側（Ollama 起動中の (b)、モデルが空の (a)）で `ABORT`（終了コード 3）になることを確かめた（PROVE）。
- (a) は 1 回目で成功したので、残り 2 回は走らせていない。実モデルが違反の応答を返した回は無く、6.6 の表示の証拠は R-1 に無い（解説の「改造する」は、モックで違反の応答を作る方法で示す）。(d) は `POST /api/chat` を直接叩いてストリームで確かめた。ブラウザの画面は開いていない。
- ハマりどころ: `POST /api/chat` の本体は `id`・`trigger` を持つ（`useChat` の形）。持たないと `invalid-shape` の 400 になる。

---

## 6. 段 4 の解説

- [x] 6 (P) `docs/stages/4-structured-output.md` を 4 節で書き、合格判定テストのパスと扱わない話題のリンクを示す
  - 構成（plan C8）: `## 読む` → `## 動かす` → `## 改造する` → `## テストで合格を確かめる` の順（8.1。段 3 の解説と
    同じく、そのあとに `## この段で扱わないこと` を置く）。
    - 読む（8.2）: `Output.object({ schema })`、`TASK_SCHEMA` の 4 つの規則（`z.strictObject`、`regex(/\S/)`、`z.enum`、
      `z.iso.date().nullable()`）、スキーマの 2 つの役目（`responseFormat` としてモデルへ、SDK の検証として受け取りへ。
      `refine` は前者に出ないので使わないこと）、違反の 2 つの理由と `NoObjectGeneratedError` の `cause` の見分け方、
      `ExtractFailedError` が生の応答を持たない理由（ADR-4）、基準日を引数で渡す理由（テストが実行した日付に依存しない）、
      禁止 API を使わない理由（憲章 原則 5。`ai` 7 にまだあるので走査が要る。research.md I-9）。それぞれ
      `src/lib/ai/extract-task.ts` の該当箇所（識別子）を示す。
    - 動かす（8.3）: Ollama の起動、allowlist の `ollama` のモデルの `ollama pull`、`mise run extract`、成功時の 6 行。
      出力の例は research.md R-1 の実際の出力から取り、`model:` の行のモデル ID は伏せて allowlist を指す（8.7）。
    - 改造する（8.4）: 課題 1 は `TASK_SCHEMA` に項目を足す（例: `tags`）か規則を変え、`extract-task.test.ts` のどれが
      落ちるかを見る。課題 2 は自由文の定数を変えて `mise run extract` の出力を比べる。生の応答を調べたいときは、
      テストのモックで応答を作る方法を示す（ADR-4 の Consequences）。
    - テストで合格を確かめる（8.5）: 「スキーマ違反が例外になる」→ `tests/unit/extract-task.test.ts`、「禁止 API の使用が
      走査で失敗する」→ `tests/unit/forbidden-apis.test.ts`、契約 → `tests/unit/extract-task-contract.test.ts`。
      各パスで `pnpm exec vitest run <path>` を示す。
    - この段で扱わないこと（8.6）: ストリーミングの構造化出力と `useObject`、`Output.array`、違反のときの再要求
      （repair）、ツールの入力スキーマ（段 5）。AI SDK の同梱の文書（`node_modules/ai/docs/` の該当ディレクトリ）と
      `from-genai-to-agentic-ai`（段 3 の解説と同じ URL）へのリンクだけを置き、兄弟リポジトリの本文を写さない。
  - 検査: `tests/unit/docs-structure.test.ts` が 4 節の順とテストのパスの実在を検査する（8.1、8.5。段 4 の解説にも
    そのまま効く。research.md「Existing patterns to reuse」）。`mise run check:model-ids` が `docs/` のモデル ID を
    検査する（8.7）。新しいテストは足さない。
  - PROVE: 2 つの見出しの順を一時的に入れ替え、`docs-structure.test.ts` が失敗することを確かめて戻す。テストのパスを
    存在しない名前に一時的に変え、失敗することも確かめて戻す。
  - 完了条件: `docs-structure.test.ts` と `check:model-ids` が緑。gate が緑（波 6 の E2E の担当でないので `e2e` を除く
    5 つ）。
  _Boundary:_ `docs/stages/4-structured-output.md`
  _Depends:_ 5
  _Requirements:_ 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7
  _Traces:_ REQ-008, DES-3.8

### Implementation Notes

- RED は仮のスタブ（見出し 1 行だけの `docs/stages/4-structured-output.md`）で作った。`docs-structure.test.ts` は存在する解説だけを走査するので、ファイルが無い間は緑のままである。スタブで 2 件失敗（節が足りない、`tests/` のパスが無い）、解説を書いて 16/16 緑。
- PROVE: `## 動かす` と `## 改造する` の入れ替えで `sections are out of order`、テストのパスを存在しない名前に変えると `names tests/ paths that do not exist` で失敗。戻して緑。ワーカーの gate は `mise run verify` exit 0（821 件、`@smoke` 2）。
- 解説の例は research.md R-1 の実際の出力を使う。`dueDate: 2026-11-26`（基準日 2026-11-29 の「金曜まで」の正解は 2026-12-04）は、スキーマが値の形を確かめるだけで正しさを確かめないことの教材にした。`ai` 7.0.183 の同梱文書に構造化出力の repair は無く、「扱わないこと」にそう書いた。

---

## 7. 統治文書の同期

_Boundary:_ `AGENTS.md`, `README.md`, `.sdd/steering/tech.md`, `.sdd/steering/structure.md`
_Depends:_ 5
_Requirements:_ 9.5, 9.6
_Traces:_ REQ-009, DES-3.9

- [x] 7.1 (P) `AGENTS.md`（英語）と `README.md`（日本語。既存の文に揃える）を段 4 の実装後の状態に更新する
  - `README.md`（plan C9）: 段の解説の一覧に `docs/stages/4-structured-output.md` へのリンクを、コマンド表に
    `mise run extract` の行を足す（段 2・3 と同じ同期。`hello` と `dev` の行の書き方に揃える）。
    `docs-structure.test.ts` の README の検査（`mise activate` などの 3 つ）が緑のまま。
  - "Current state": 段 4（spec 004）の段落を足す。追加したもの（`extractTask` と `TASK_SCHEMA`、3 種のエラー、
    `toCallFailedError` の公開、`ollama.ts` の `supportsStructuredOutputs`、`mise run extract`、走査テスト）と、
    ブランチと PR の状態（その時点の事実だけを書く。PR がまだなら「not yet opened」）。見出しの日付を更新する。
    段 3 の段落の「Stages 4 and later add the rest of the AI code」を段 5 以降に直す。
  - コマンド表: `mise run extract` の行（Ollama が要る、`verify` の外）。
  - Architecture: `src/lib/ai/extract-task.ts` を `src/` の一覧に足し、`scripts/extract-task.ts` を「実モデルを呼ぶ
    コードは〜だけ」の文に足す。「As of stage 3」を段 4 に直す。
  - Code rules: 構造化出力の行（`Output.object({ schema })`）に、走査テスト `tests/unit/forbidden-apis.test.ts` が
    禁止 API を拒否することを足す。
  - PROVE: N/A（散文で、検査するテストがない）。代わりに、直したあとで古い表記（`As of stage 3`、
    `Stages 4 and later`、段の数）を grep して残りがないことを報告に書く（AGENTS.md の Editing Rules）。
  - 完了条件: `AGENTS.md` の上の 4 か所と `README.md` の 2 か所が段 4 の実物と一致する。gate が緑（`e2e` を除く 5 つ）。
  _Boundary:_ `AGENTS.md`, `README.md`
  _Depends:_ 5
  _Requirements:_ 9.5
  _Traces:_ REQ-009, DES-3.9
- [x] 7.2 (P) steering（`tech.md` と `structure.md`）を段 4 の実装後の状態に更新する（日本語）
  - `tech.md`: 先頭の状態注記に段 4 を足す。Validation の行に「段 4 の `TASK_SCHEMA` がモデルの構造化出力を strict に
    検証する（SDK が一度だけ検証し、内部で再検証しない）」を足す。構造化出力の規約（`generateText` + `Output.object`、
    禁止 API は走査テストで拒否）を該当の節に書く。
  - `structure.md`: 先頭の状態注記と Directory Map に、`src/lib/ai/extract-task.ts`、`scripts/extract-task.ts`、
    段 4 のテスト 4 ファイル、`tests/fixtures/forbidden-apis/`、`docs/stages/4-structured-output.md` を足す。
  - PROVE: N/A（散文で、検査するテストがない）。代わりに、Directory Map に書いたパスがすべて実在することを
    `ls` で確かめて報告に書く。
  - 完了条件: 状態注記と Directory Map が段 4 の実物と一致する。gate が緑（`e2e` を除く 5 つ）。
  _Boundary:_ `.sdd/steering/tech.md`, `.sdd/steering/structure.md`
  _Depends:_ 5
  _Requirements:_ 9.6
  _Traces:_ REQ-009, DES-3.9

### Implementation Notes

- タスク 7.1・7.2 は散文のタスクで、新しいテストは足さない。RED の代わりに古い表記の grep: `AGENTS.md` の `As of stage 3`・`Stages 4 and later` と、`README.md` に `4-structured-output`・`mise run extract` が無いことを確かめ、更新後は 0 件・2 件になった。7.2 は steering を読むテストが無いことを grep で確かめ、名前を挙げたパスの `ls` と主張の grep（`extract-task.ts`・`ollama.ts`・`basics.ts`・`mise.toml`）を行った。
- 新しい記述を `toCallFailedError`（`basics.ts`）、`supportsStructuredOutputs: true`（`ollama.ts`）、`[tasks.extract]`（`mise.toml`）、`forbidden-apis.test.ts` の除外（自分自身と `tests/fixtures/`）に照らして確かめた。`structure.md` の古い「段 3 の時点」2 か所を段 4 に直した。両ワーカーの gate（`e2e` を除く 5 段）は緑、819 件。
- `AGENTS.md` と steering の段 4 の「PR はまだ」という文言は、PR を開いたら直す。

---

## 8. 非空虚・オフライン・実行時間の最終確認

_Boundary:_ `specs/004-structured-output/research.md`, `src/lib/ai/extract-task.ts`, `src/lib/ai/basics.ts`, `src/lib/ai/ollama.ts`, `scripts/extract-task.ts`, `mise.toml`, `tests/unit/extract-task.test.ts`, `tests/unit/extract-task-contract.test.ts`, `tests/unit/extract-task-script.test.ts`, `tests/unit/forbidden-apis.test.ts`, `tests/fixtures/forbidden-apis/uses-forbidden-api.txt`
_Depends:_ 5, 6, 7.1, 7.2
_Requirements:_ 7.7, 7.8, 7.9, 9.1, 9.2, 9.3, 9.4
_Traces:_ REQ-007, REQ-009, DES-3.7, DES-3.9

- [x] 8.1 (P) 段 4 の各合格判定テストの非空虚を変異で確かめ、RED と GREEN の記録をまとめる
  - R-2（7.8）: 各 major タスクの Implementation Notes にある RED の失敗のメッセージと GREEN のコマンドを、タスク
    ごとに 1 行で research.md にまとめる。
  - R-3（7.9）: 実装（とスクリプト・設定・fixture）を 1 か所ずつ一時的に壊し、どのテストがどのメッセージで落ちるかを
    記録して戻す。最低限、次の変異を行う:
    - スキーマ: `z.strictObject` → `z.object`（2.6）、`regex(/\S/)` を外す（2.7）、`z.iso.date()` を形だけの正規表現に
      する（2.8）、`.nullable()` → `.nullish()`（2.4）、`z.enum` → `z.string()`（2.5）。
    - 分類: `unparsable` と `schema-mismatch` を入れ替える（3.1、3.2）、`toCallFailedError` を
      `NoObjectGeneratedError` の判定より先にする（ADR-3、3.3 の 503 のあとの違反）、`violations` の重複の除去か並びの
      固定を外す（3.4）、`NoOutputGeneratedError` の判定を外すか `result.output` を `try` の外で読む（3.1、I-2b）。
    - 漏えい: メッセージに `NoObjectGeneratedError.text` か issue の `message` を入れる、`cause` に SDK のエラーを持たせる
      （3.6、ADR-4）。
    - 生成要求: 自由文を system 文に入れる（1.5）、基準日を system 文から外すか `new Date()` を使う（1.6、1.7）、
      `config` を `generateText` に展開する（1.2）、既定の `maxRetries` を 0 にする（1.8）、SDK の結果をそのまま返すか
      usage を 0 で埋める（2.2、2.3）。
    - 設定: 3 項目の検証をそれぞれ 1 つずつ外す（4.1〜4.3）、メッセージに値を入れる（4.4）。
    - 契約: `import "server-only"` を外す（1.9）、`supportsStructuredOutputs` を外す（C2）。
    - スクリプトと設定: `process.env` を読む・`error.message` を表示する（6.7）、`toISOString` を使う（6.2）、
      `verify` の依存に `extract` を足す（6.9）。
    - 走査: 単語の境界を外す、`src` を対象から外す、除く接頭辞を `tests/fixtures/` から `tests/` に広げる（5.1。
      タスク 1 の (d) が落ちること）、fixture を消す（5.3）。
    - 契約: `TASK_FIELDS` から項目を 1 つ外す（plan C3 の一致の検査）。
  - 生き残った変異は、見つけた時点で (a) テストで閉じる、(b) 等価・二重の防御として理由を記録する、(c) ユーザーに上げる、
    に分ける（spec 7.9、段 3 の振り返りの Prevention）。(c) があれば `[x]` にする前に STOP してユーザーに上げる。
    (a) でテストを足したときは、そのテストの RED（変異を戻す前に失敗すること）も R-3 に書く。(a) のテストは既存の
    段 4 のテスト 4 ファイルの中に足し、新しいテストファイルを作らない（境界と、同じ波のタスク 7.2 が書く
    Directory Map を変えないため）。
  - 完了条件: 上の変異がすべて R-3 にあり、生き残りがすべて (a)〜(c) のどれかに分かれ、(c) が 0 件か、ユーザーの判断が
    記録されている。壊したファイルを戻したあと、`git diff --exit-code` が、(a) で足したテスト以外のファイルで 0。
    gate が緑（波 6 の E2E の担当）。
  - 継ぎ目: 抽出関数の変異 ／ スクリプト・走査・Ollama の設定の変異。
  _Boundary:_ `specs/004-structured-output/research.md`, `src/lib/ai/extract-task.ts`, `src/lib/ai/basics.ts`, `src/lib/ai/ollama.ts`, `scripts/extract-task.ts`, `mise.toml`, `tests/unit/extract-task.test.ts`, `tests/unit/extract-task-contract.test.ts`, `tests/unit/extract-task-script.test.ts`, `tests/unit/forbidden-apis.test.ts`, `tests/fixtures/forbidden-apis/uses-forbidden-api.txt`
  _Depends:_ 5
  _Requirements:_ 7.8, 7.9
  _Traces:_ REQ-007, DES-3.7, DES-3.9
- [x] 8.2 すべてのファイルが確定した状態で、verify・オフライン・実行時間・依存を確かめる
  - (a) 7.7 のオフライン: 前提を確かめるスクリプトで行う（「タスク 5」の形）。前提は、ネットワークに出られない
    （`ping -c 1 -t 2 1.1.1.1` と `host example.com` がどちらも失敗する）ことと、API キーを表す環境変数が 1 つもない
    （`env` に `_API_KEY` を含む名前がない。値は表示しない）こと。本体は `mise run verify` の終了コード。切断はユーザーに
    頼む。まず接続した状態でスクリプトが `ABORT` になることを確かめ（PROVE）、接続した状態の `mise run verify` の
    終了コードと並べて、同じ合否であることを記録する。
  - (b) NFR の実行時間: 段 4 の 4 つのテストファイルを Vitest の JSON レポーター（`pnpm exec vitest run <files>
    --reporter=json`）で走らせ、モックだけのテストの最も遅い 1 件が 1 秒以内であることを数値で記録する。子プロセスの
    テスト（1.9）は対象外として分けて書く。
  - (c) 9.1: `git diff main -- package.json pnpm-lock.yaml` が空。`repo-policy.test.ts` の依存の検査が緑。
  - (d) 9.2: research.md I-1〜I-9 と R-1 があり、`pnpm ls ai zod @ai-sdk/openai-compatible` の版が research.md
    「External dependencies」の版と同じであることを書く（違えば、その版で I-1〜I-3 を確かめ直すか STOP してユーザーに上げる）。
  - (e) 9.3・9.4: `mise run check:model-ids` と `tests/unit/chat-contract.test.ts` が緑。
  - (f) CI と同じ確認: 接続した状態で `mise run security` と `mise run e2e:all` を走らせ、結果を記録する。advisory が
    出たら、`main` にもあるものと段 4 で新しく出たものを分ける（段 4 は依存を変えないので、後者は出ない見込み）。
  - 記録（R-4）: (a)〜(f) のコマンド、終了コード、数値、確認日。
  - 完了条件: R-4 に (a)〜(f) がある。接続した状態で `mise run verify` が緑。
  _Boundary:_ `specs/004-structured-output/research.md`
  _Depends:_ 6, 7.1, 7.2, 8.1
  _Requirements:_ 7.7, 9.1, 9.2, 9.3, 9.4
  _Traces:_ REQ-007, REQ-009, DES-3.7, DES-3.9

### Implementation Notes

- タスク 8.1: 変異 114 件のうち 110 件がテストに検出され、生き残った 4 件はすべて (b) 同値または記録済み（Q5d、V1c、X14、V5f）で、(c) は 0 件。結果は `research.md` の R-2 と R-3。
- (a) の穴を 1 件閉じた: 走査の単語境界 `\b` を外してもテストが落ちなかった（P1、P1b、P1c）。fixture に 2 行を足して 10 件・8 件の誤検出で落ちるようにした。新しい `it` は無く、テストは 819 件のまま。変異用のハーネスはコミットしていない。壊したファイルは sha256 で戻りを確かめ、`src`・`scripts`・`mise.toml` と 3 つのテストの差分は 0。
- タスク 8.2: オフライン（ユーザーが切断）と接続の `mise run verify` はどちらも終了コード 0 で、821 件合格。モックだけのテストの最大は 18.9 ms。依存の差分なし、版は research.md と同じ、`security` と `e2e:all` も緑。結果は `research.md` の R-4。
