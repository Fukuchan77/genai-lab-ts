# 006-provider-abstraction — Implementation Tasks

`/sdd-tasks` が生成した。規則は `~/.claude/sdd/rules/tasks-generation.md` と
`tasks-parallel-analysis.md`。要件は [spec.md](spec.md)、設計は [plan.md](plan.md)、根拠と実装時の記録は
[research.md](research.md)、要件との対応表は [traceability.md](traceability.md)。

## 規約

- `- [ ]` 未着手、`- [x]` 完了、`- [ ]*` 後回し可の任意テスト（本 spec にはない。合格判定テストはすべて必須）。
- `(P)` は、依存がなく、`_Boundary:_` が同じ波のどのタスクとも重ならないタスクだけに付ける。
- すべてのタスク（major と sub）が `_Boundary:_` と `_Depends:_` を持つ。`_Requirements:_` は受け入れ基準の番号だけを
  カンマ区切りで並べる。
- `_Traces:_` の ID: `REQ-00n` は spec.md の Requirement n。`DES-3.n` は plan.md「Components」の C`n`
  （DES-3.1 = C1 ModelSelection、DES-3.2 = C2 OllamaFactory、DES-3.3 = C3 StartupCheck、DES-3.4 = C4 ChatRoute、
  DES-3.5 = C5 ManualScripts、DES-3.6 = C6 EnvIsolation、DES-3.7 = C7 AcceptanceTests、DES-3.8 = C8 StageGuide、
  DES-3.9 = C9 GovernanceSync）。「Interfaces / Contracts」と「Error Handling & Edge Cases」は ID を持たず、それを実装する
  C の ID に含める。
- 括弧に入れた数字（`（1.1）`）は受け入れ基準の番号。タスクを指すときは「タスク 1.1」と書く。
- **タスクごとに RED → GREEN**（憲章 原則 4、7.10）: 各タスクは、先に失敗するテストを書いて **RED を確認してから**実装し、
  gate が緑の状態で終わる。追加したテストが最初から通るとき（既存の実装で満たされるとき）は、そのタスクの中で対象を 1 か所
  わざと壊して失敗を確かめ、戻してから報告に書く。
- **変異は波ごと**（7.11、段 5 の振り返り）: 各リーフタスクの `_Prove:_` は、`_Done when:_` の主張 1 つにつき変異 1 つを
  持つ。ワーカーはそのタスクの波の中で変異を入れ、テストが赤になることを確かめて戻す。タスクをまたぐ主張は、観察できる後の
  タスクの `_Prove:_` に `(from <id>)` で置き、前のタスクには `deferred to <id>` と書く。生き残った変異は、テストで閉じる・
  契約の文（spec・plan・ADR の引用）を添えて等価または二重の防御と記録する・ユーザーに上げる、のどれかに分ける。契約の文を
  引用できない「等価」は書かない。変異は `_Boundary:_` の外のファイル（走査の対象のソースなど）に一時的に入れてよいが、
  確かめたらすぐ戻し、コミットに含めない（`git diff` が境界の中だけであることを報告に書く）。
- **記録の置き場**: research.md に次の R 節を足す。R-1 手動の確認（タスク 8.1）、R-2 RED と GREEN（タスク 8.2 がまとめる）、
  R-3 非空虚（変異。タスク 8.2 がまとめる）、R-4 verify・オフライン・時間（タスク 8.3）。research.md を書くのはタスク 8.1、
  8.2、8.3 だけにする。ほかのタスクは、RED の失敗のメッセージ、GREEN のコマンド、変異とその結果、計った時間を作業の報告に
  残し、オーケストレーターがその major タスクの Implementation Notes に写す（タスク 8.2 はそこから R-2・R-3 を作る）。
- **テストの時間**: モックだけを使う `describe` に `{ timeout: 1000 }` を付け、子プロセスを起動する `describe` は
  `{ timeout: 120_000 }` にする（NFR、tech.md Testing）。テストを足したタスクは、追加した `describe` の最も遅い 1 件の時間を
  報告に数値で書く。
- **環境の読み書き**: テストのプロセスは `process.env` を読まず、書き換えない（6.3）。値は `read` の偽物で渡すか、子プロセスの
  環境に 5 つの名前（`AI_PROVIDER`・`AI_MODEL`・`OPENAI_API_KEY`・`ANTHROPIC_API_KEY`・`GOOGLE_GENERATIVE_AI_API_KEY`）を
  すべて明示して渡す（`""` を含む。ADR-8）。偽のキーは `changeme`（5.7、research.md I-9）。
- **漏えいの検査の形**: 目印の値（不正な `AI_PROVIDER`・`AI_MODEL` と、キーの `changeme`）を入れ、エラーの全体（`message`、
  `cause` の連なり、列挙できるすべてのプロパティ、`JSON.stringify` の結果）と、子プロセスの標準出力・標準エラーの全体を調べる
  （[leak-check-inspects-the-whole-error](../../.sdd/patterns/leak-check-inspects-the-whole-error.md)、7.5）。
- **5 つの名前を書く場所**: タスク 2.3 の走査（(B)）は、`src/`・`scripts/`・`tests/` で 5 つの名前をプロパティアクセスの名前・
  文字列の添字・分割代入の名前として使うことを `model.ts` のほかで拒否する。テストは `ModelConfigError` の `accepted` と
  `variables` をオブジェクト全体で `toEqual` し、`accepted.AI_PROVIDER` のようには読まない。子プロセスへ値を渡すときは
  オブジェクトリテラルのキー（`{ AI_PROVIDER: "" }`）にする。既存の `tests/unit/extract-task-script.test.ts` の
  `"const key = process.env.OPENAI_API_KEY;"` は文字列リテラルの中なので許される。
- **唯一の定義の目印を書く場所**: `createOpenAI(`・`createAnthropic(`・`createGoogleGenerativeAI(` と、モジュール指定子
  `"@ai-sdk/openai"`・`"@ai-sdk/anthropic"`・`"@ai-sdk/google"` は `src/lib/ai/model.ts`・`tests/unit/model-contract.test.ts`
  （走査テスト自身）・`tests/fixtures/` の中にだけ書く。`tests/unit/model.test.ts` と `tests/unit/helpers/base-url-probe.ts` は
  プロバイダのパッケージを import せず、`selectModel` を通して作る。段 3 の目印（`createOpenAICompatible(` と Ollama のポート
  番号）は、これまでどおり `ollama.ts`・`chat-contract.test.ts`・`tests/fixtures/` の中にだけ書く。モデル ID の文字列は
  `model-allowlist.ts` のほかに書かず、テストは `MODEL_ALLOWLIST` から取る（9.3）。
- `_Boundary:_` は plan.md「File Structure Plan」の表のファイルだけ。`spec.json` は SDD コマンドが更新するため担当タスクを
  置かない。`spec.md`（Clarifications「Session 2026-12-04（plan）」）は plan の段階で記録済みなので担当タスクを置かない。
  `traceability.md` は `/sdd-tasks` が作り、`/sdd-ship` が Test と Commit の列を埋める。`.sdd/reviews/` の敵対的レビューの
  記録は `/sdd-impl` と `/sdd-ship` の手順で作る（`codex exec -o` で最後のメッセージだけを保存する。
  `tests/unit/review-size.test.ts` が 400 行を超えるファイルを拒否する）。
- **ブランチとコミット**: tasks の承認のあと、`/sdd-autopilot` の impl 段が `main` から `feat/006-provider-abstraction` を作り、
  未コミットの `specs/006-provider-abstraction/` と `.sdd/reviews/006-provider-abstraction-plan-*.md` を 1 つの `docs(spec)`
  コミットにする（`.sdd/reviews/.codex-*` の作業ファイルはコミットしない）。各波は `/sdd-ship` がコミットする。タスク 1 は
  `build(deps):` のコミットにし、本文に 3 つのパッケージの release note（npm のページ）を挙げる。
- **レビュー**: 各波の敵対的レビューは、作者と別の系統（Codex）が行う。Codex が使えないときは `sdd-reviewer` に切り替え、
  その旨をレビューの記録に書く。
- **脅威の範囲**: 2.6・3.5・5.2・5.5 の検査は、通常の実装の回帰（エラーに値を入れる、キーを表示する、`process.env` を
  別の場所で読むなどの変更）を防ぐためのもので、テストを意図的にすり抜ける書き換え（変数に入れた名前での添字など）までは
  対象にしない（spec「前提」の漏えい防止の脅威モデル、plan「走査の規則」の「届かない形」）。この範囲を敵対的レビューの依頼文にも
  書く。同じ種類の回避の指摘が 2 回続いたら、範囲をユーザーに確かめる。
- `ollama serve`・`ollama pull`、`.env.local` の作成、`mise run dev` の起動のような学習者の環境の操作は、auto mode で
  拒否されたらユーザーに実行を頼み、`manual-check.sh` の結果のブロックを記録する（タスク 8.1）。
- 大きくなりやすいタスク（2.1、3.2、4.3）は、実装中に 3 時間を超えそうなら各タスクの末尾に書いた継ぎ目で分け、番号は
  振り直さず Implementation Notes に記録する。

## 波と並列化

`/sdd-fleet` は `_Depends:_` の依存グラフから波を作り、境界の重なるタスクを同じ波に入れない。次の表はその規則で作った波で、
`/sdd-autopilot` の impl 段はこの順に 1 波ずつ進める。複数のタスクが書くファイルは依存でつないで直列にした:
`tests/unit/model-contract.test.ts`（1 → 2.1 → 2.3 → 5.2）、`src/lib/ai/model.ts` と `tests/unit/model.test.ts`（2.1 → 2.2）、
`tests/unit/model-startup.test.ts`（3.1 → 3.2）、`tests/unit/model-choice.test.ts`（4.2 → 4.3）、`tests/unit/chat-contract.test.ts`（4.1 → 4.3）、`mise.toml`（4.3 → 4.4）、
`research.md`（8.1 → 8.2 → 8.3）。

| 波 | タスク | 前提 | 境界が重ならない根拠 |
|----|--------|------|----------------------|
| 1 | 1、5.1 | なし | 1 は `package.json`・`pnpm-lock.yaml`・`model-contract.test.ts`、5.1 は `playwright.config.ts`・`repo-policy.test.ts` |
| 2 | 2.1 | 1 | 1 つだけ（`model.ts`・`ollama.ts`・`model.test.ts`・`model-contract.test.ts`） |
| 3 | 2.2、2.3、3.1、4.1、4.2 | 2.1（2.3 は 1 も） | 2.2 は `model.ts`・`model.test.ts`・`helpers/base-url-probe.ts`、2.3 は `model-contract.test.ts`・fixture、3.1 は `model-startup.ts`・`model-startup.test.ts`、4.1 は `route.ts`・`chat-contract.test.ts`、4.2 は `scripts/model-choice.ts`・`model-choice.test.ts` |
| 4 | 3.2、4.3 | 3.1 / 4.2 | 3.2 は `instrumentation.ts`・`helpers/sandbox.ts`・`helpers/loopback-probe.mjs`・`model-startup.test.ts`、4.3 は `hello.ts`・`extract-task.ts`・`mise.toml`・`hello-task.test.ts`・`extract-task-script.test.ts`・`model-choice.test.ts`・`chat-contract.test.ts`（`sandbox.ts` は読むだけ） |
| 5 | 4.4 | 4.3 | 1 つだけ（`agent-session.ts`・`task-agent.ts`・`mise.toml`・`agent-session.test.ts`・`agent-script.test.ts`） |
| 6 | 5.2 | 2.3、3.2、4.1、4.4 | 1 つだけ（`.env.example`・`model-contract.test.ts`・fixture） |
| 7 | 6、7.1、7.2 | 5.2 ほか | 6 は `docs/stages/`、7.1 は `AGENTS.md`・`README.md`、7.2 は steering |
| 8 | 8.1 | 6 | 1 つだけ。ユーザーの環境（Ollama、`.env.local`、`mise run dev`）と操作が要るので `/sdd-impl` で対話しながら行う |
| 9 | 8.2 | 8.1、7.1、7.2 | 1 つだけ（research.md の R-2・R-3。全タスクの記録が揃ってから） |
| 10 | 8.3 | 8.2 | 1 つだけ。すべてのファイルが確定してから verify を行う |

**同じ波のワーカーの gate（E2E のポート）**: `mise run verify` の最後の `e2e`（`@smoke`）はポート 3100 に固定されるので、
2 つ以上のタスクを持つ波では、E2E を走らせるワーカーを 1 つに限る（E2E の担当）。担当は波 1 がタスク 5.1（`webServer.env` を
変える）、波 3 がタスク 4.1（ルートを変える）、波 4 がタスク 3.2（`instrumentation.ts` が E2E の Web サーバーの起動に入る）、
波 7 がタスク 7.1。担当のワーカーは `mise run verify` を、それ以外のワーカーは `verify` のうち `e2e` を除く 5 つ
（`mise run check`、`typecheck`、`check:model-ids`、`check:secrets`、`test`）を自分の gate にする。`/sdd-fleet` の統合 gate
（マージ後の `mise run verify`）が波ごとに `e2e` を 1 回確かめる。各 worktree は最初に `mise trust` と
`pnpm install --frozen-lockfile` を行う。

**7.6 のテストのポート**: タスク 3.2 の `next dev` の子プロセスは、波 4 からは各ワーカーの `mise run test` の中で同時に走る
（worktree が別なので `next dev` の二重起動の検出には当たらない）。ポートは固定値にせず、テストの開始時に空いているポートを得る
（`loopback-probe.mjs` の補助のモード: 子プロセスが `127.0.0.1` のポート 0 で listen して OS が選んだ番号を JSON で出し、閉じる。
テストのプロセスはソケットを開かず、ネットワークガードを外さない。番号を得てから `next dev` が listen するまでの
隙間で取られたら、`next dev` の「address already in use」を名指しして失敗させる）。

`(P)` は、同じ波のほかのタスクと境界が重ならず、自分のテストで完結するタスクに付けた。1 タスクだけの波（2、5、6、8、9、10）
と、ユーザーとのやりとりが要るタスク 8.1 には付けない。

---

## 1. 依存の追加

- [x] 1 (P) クラウドのプロバイダのパッケージ 3 つを、宣言の検査を先に書いて exact で足す
  - 決定（plan C9、research.md External dependencies、ADR-1）: `@ai-sdk/openai` 4.0.128・`@ai-sdk/anthropic` 4.0.113・
    `@ai-sdk/google` 4.0.130 を `dependencies` に exact で（版は採用時点の値）。足す前に `pnpm view` で 24 時間ルールの下で入ること
    と、3 つの `dependencies` の `@ai-sdk/provider-utils` が、いま入っている `ai` のものと同じ版であることを確かめ直す（違えば
    同じ組の版を選び、選んだ版と理由を報告する）。`ai` と `@ai-sdk/react` の版は変えない。`pnpm-workspace.yaml` は変えない
    （`minimumReleaseAge: 1440`、`minimumReleaseAgeExclude` なし）。
  - RED: `tests/unit/model-contract.test.ts` を作り、`package.json` の `dependencies` が 3 つの名前を持ち、それぞれの版の文字列が
    exact（範囲の記号もタグも持たない）であることを書く。版の番号そのものは検査しない（憲章 原則 9）。パッケージが無い状態で
    この検査が名前を挙げて落ちることを確かめる。
  - GREEN: `pnpm add --save-exact` で 3 つを足す。完了条件: `pnpm install --frozen-lockfile` が通り、
    `pnpm exec vitest run tests/unit/model-contract.test.ts` と gate が緑で、`mise run security` が緑。
  _Boundary:_ `package.json`, `pnpm-lock.yaml`, `tests/unit/model-contract.test.ts`
  _Depends:_ none
  _Requirements:_ 9.1
  _Traces:_ REQ-009, DES-3.7, DES-3.9
  _Done when:_ `package.json` が 3 つのパッケージを宣言し、その版が exact で、ロックファイルが 3 つを解決して
  `pnpm install --frozen-lockfile` が通る
  _Prove:_ 3 つを宣言する → `package.json` から `@ai-sdk/google` の行を消すと宣言の検査が赤; 版が exact → `@ai-sdk/anthropic` の
  版に `^` を付けると宣言の検査（と `repo-policy.test.ts` の exact pin の検査）が赤; ロックファイルが解決する → `pnpm-lock.yaml` を
  `git show HEAD:pnpm-lock.yaml` の内容に戻すと `pnpm install --frozen-lockfile` が失敗する

### Implementation Notes

- 波 1（0665e05）: 3 つとも `@ai-sdk/provider-utils` 5.0.87 に依存し、`ai` 7.0.188 と同じ版なので重複は入らない。版は plan のとおり（openai 4.0.128・anthropic 4.0.113・google 4.0.130）。`model-contract.test.ts` の exact の正規表現は pre-release も拒む。
- tasks に無かった更新: 段 3 の `repo-policy.test.ts`「宣言する依存の名前の集合」（10.2）が 3 つの追加で赤になった。統合のツリーで期待の集合に 3 つを足して直した（c1ee2b0。等式のままで、`@ai-sdk/google` を消すと赤になることを確かめた）。

---

## 2. モデルの選択（`model.ts`）

_Boundary:_ `src/lib/ai/model.ts`, `src/lib/ai/ollama.ts`, `tests/unit/model.test.ts`, `tests/unit/helpers/base-url-probe.ts`, `tests/unit/model-contract.test.ts`, `tests/fixtures/model-scans/uses-provider-and-env.txt`
_Depends:_ 1
_Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.5, 4.3, 5.1, 5.2, 5.3, 5.4, 5.5, 5.7, 6.3, 7.1, 7.2, 7.3, 7.4, 7.5, 7.8
_Traces:_ REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007, DES-3.1, DES-3.2, DES-3.7

- [x] 2.1 検証・設定エラー・4 つのプロバイダの生成を、合格判定テストを先に書いて作る
  - 決定（plan C1・C2、「Interfaces / Contracts」、「Data Model」、ADR-2・ADR-3・ADR-6）:
    - `model.ts` は `import "server-only"` を持ち、`MODEL_ENV_NAMES`、`ModelEnvName`、`EnvReader`
      （`(name: ModelEnvName) => string | undefined`。「返す空の文字列は未設定と同じ。`selectModel` は必要な名前だけを渡して呼ぶ」）、
      `CloudProvider`、`API_KEY_VARIABLES`（openai → `OPENAI_API_KEY`、anthropic → `ANTHROPIC_API_KEY`、google →
      `GOOGLE_GENERATIVE_AI_API_KEY`）、`SelectedModel`（`provider`・`modelId`・`model`。キーを持たない）、`ModelConfigError`、
      `selectModel(read)`、`selectModelFromEnv()`（`(name) => process.env[name]` を渡すだけ）を公開する。
    - 読む変数: 「`selectModel` は `read` で `AI_PROVIDER` と `AI_MODEL` を読み、`AI_PROVIDER` の生の値が `API_KEY_VARIABLES` の
      自身のキー（`openai`・`anthropic`・`google` と完全に一致）のときだけ、そのプロバイダのキーの変数を 1 つ読む。未設定・`ollama`・
      不正な値ではキーの変数を 1 つも読まない」。
    - スキーマ: 「Zod の `z.object` 1 つと `superRefine`」。空の文字列を未設定とみなす前処理、`z.enum(PROVIDERS)` と既定の
      `ollama`、既定のモデルは「各プロバイダの allowlist の最初の要素」。値は前後の空白を取り除かず、大文字・小文字を区別する。
      通った ID は allowlist からの探索で `AllowedModelId<P>` に絞る（型アサーションを使わない）。
    - `ModelConfigError`: `name` は `"ModelConfigError"`、`variables` は「不正だった変数の名前。順は `AI_PROVIDER` → `AI_MODEL` →
      キー。空にならない」、`accepted` は `{ AI_PROVIDER?: readonly Provider[]; AI_MODEL?: readonly string[] }`（`PROVIDERS`、選んだ
      プロバイダの allowlist）、`message` は「`variables` と `accepted` だけから組む固定の文と、`.env.example` と解説の案内」、
      `cause` は「なし。Zod の issue も `ZodError` も持たない」。文は plan の形のとおり、最初の行
      `Invalid model settings (the values you set are not shown):` と最後の行
      `See .env.example and docs/stages/6-provider-abstraction.md.` が常に同じで、`variables` にある行だけが出る。
    - 生成: クラウドは `createOpenAI`・`createAnthropic`・`createGoogleGenerativeAI` に `{ apiKey }` を渡す（`baseURL` の明示は
      タスク 2.2 で足す）。既定のインスタンス（`openai` など）は使わない。Ollama は `createOllamaModel(modelId)`。
      `ollama.ts` の `createOllamaModel` は `(modelId: AllowedModelId<"ollama"> = OLLAMA_MODEL_ID): ModelObject` にし、環境変数を
      読まず、`OLLAMA_BASE_URL`・`OLLAMA_MODEL_ID`・`supportsStructuredOutputs: true` は変えない（段 3 の 7.1〜7.3 の検査を保つ）。
    - `model.ts` の import は `server-only`、`zod`、3 つのプロバイダのパッケージ、`./basics.ts`（型）、`./model-allowlist.ts`、
      `./ollama.ts` だけ。相対の import は `.ts` の拡張子つきで、消せる構文だけを使う（スクリプトから Node が直接読む）。
  - RED: `tests/unit/model.test.ts` に、読んだ名前を記録する `read` の偽物（値はオブジェクトリテラルから返す）を使って、
    既定（未設定と `""` の両方。1.2・1.3・7.3）、4 つのプロバイダのそれぞれの `provider`（`model.provider` の最初の `.` の前）と
    `modelId`（`MODEL_ALLOWLIST` から取った最初と、2 件以上あるプロバイダでは最後の ID。1.4・7.2）、クラウドで読まれる名前が
    `AI_PROVIDER`・`AI_MODEL`・そのキーの 3 つだけであること、`ollama`・未設定・不正な値でキーの名前が 1 つも読まれないこと（1.6）、
    キーの使用（`vi.stubGlobal("fetch", ...)` の偽物で要求のヘッダーに `changeme` が載ること。偽の応答で終え通信しない。1.5）、
    Ollama のモデルで `Output.object` の要求の本文に JSON スキーマが載ること（1.6）、ネットワークガードの下で 4 つを生成できること
    （1.7）、拒否（2.1 は大文字・小文字の違いと前後の空白と未知の値、2.2 はほかのプロバイダの allowlist にある ID、2.3 は未設定と
    `""`、2.4、2.5。7.4）、`variables`・`accepted` を `toEqual` で、文を全体で検査すること（3.5）、`instanceof` で
    `ModelConfigError` と段 2 の `CallFailedError` を区別できること（2.7）、目印の値がエラーの全体に無いこと（2.6・7.5）を書く。
    `describe` は `{ timeout: 1000 }`。`tests/unit/model-contract.test.ts` に、(1) `model.ts` が `server-only` を自分で import し、
    既定の条件では読み込めず `react-server` の条件で読み込めること（子プロセス。`chat-contract.test.ts` の形、5.1）、(2) `model.ts` に
    `MODEL_ALLOWLIST` の値の文字列が無いこと（1.8）、(3) `model.ts` の `z.object(` がちょうど 1 つであること（2.8）を書く。
    `model.ts` が無い状態で import の失敗ではなく、空の `model.ts`（export だけ）に対する期待の不一致で落ちることを確かめる
    （(1) は空の `model.ts` に `server-only` が無いことで、(3) はスキーマが 0 個であることで落ちる）。
  - GREEN: `model.ts` を作り、`ollama.ts` を変える。完了条件: `pnpm exec vitest run tests/unit/model.test.ts
    tests/unit/model-contract.test.ts` と
    `tests/unit/chat-contract.test.ts`・`tests/unit/extract-task-contract.test.ts` が緑で、gate が緑。
  - 継ぎ目: 3 時間を超えそうなら、拒否とエラー（2.1〜2.7、3.5）と、生成（1.4〜1.7）の間で分ける。
  _Boundary:_ `src/lib/ai/model.ts`, `src/lib/ai/ollama.ts`, `tests/unit/model.test.ts`, `tests/unit/model-contract.test.ts`
  _Depends:_ 1
  _Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.5, 4.3, 5.1, 5.4, 5.5, 5.7, 6.3, 7.1, 7.2, 7.3, 7.4, 7.5, 7.8
  _Traces:_ REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-007, DES-3.1, DES-3.2, DES-3.7
  _Done when:_ 未設定と空の文字列で `ollama` を選び、選んだプロバイダの allowlist の最初のモデルを使い、4 つのプロバイダで
  選んだ `provider` と `modelId` のモデルを返し、クラウドでは選んだキーを要求に載せ、選んだキーの変数だけを読み、`ollama` では
  キーの変数を 1 つも読まず、Ollama のモデルが JSON スキーマを届け、生成でネットワークに接続しない。大文字・小文字と空白の違う
  プロバイダ、ほかのプロバイダのモデル、空のキーを拒否し、2.1 と 2.2 が重なると `AI_PROVIDER` だけを、2.2 と 2.3 が重なると
  両方の名前を 1 つのエラーで示し、エラーは決まった文で、値を含まず、`instanceof` で区別できる。`createOllamaModel` は
  渡された ID を使う。`model.ts` は `server-only` を持ち、モデル ID の文字列を持たず、Zod のスキーマを 1 つだけ持つ
  _Prove:_ `ollama` を選ぶ → 既定のプロバイダを `openai` にすると既定の検査が赤; 最初のモデル → 既定を allowlist の最後の要素に
  すると anthropic の既定の検査が赤; 空の文字列を未設定とみなす → 前処理を外すと `""` の検査が赤; 選んだ `modelId` → anthropic の
  分岐で `AI_MODEL` を無視して最初の ID を使うと最後の ID の検査が赤; 選んだ `provider` → google の分岐で `createOpenAI` を使うと
  `provider` の検査が赤; キーを要求に載せる → `apiKey` に固定の文字列を渡すとヘッダーの検査が赤; 選んだキーだけを読む → クラウドで
  3 つのキーをすべて読むと読んだ名前の検査が赤; ollama でキーを読まない → 最初に 5 つの名前をすべて読むと ollama の読んだ名前の
  検査が赤; JSON スキーマを届ける → `ollama.ts` の `supportsStructuredOutputs` を外すと要求の本文の検査が赤; ネットワークに
  接続しない → `selectModel` の中で `fetch` を 1 回呼ぶとネットワークガードで赤; 大文字・小文字と空白 → 比べる前に
  `trim().toLowerCase()` すると 2.1 の検査が赤; ほかのプロバイダのモデル → `AI_MODEL` を全プロバイダの allowlist の和で検査すると
  2.2 の検査が赤; 空のキー → キーの検査を外すと 2.3 の検査が赤; `AI_PROVIDER` だけ → プロバイダが不正でもモデルを検査すると 2.4 の
  `variables` の検査が赤; 両方の名前を 1 つで → 最初の issue だけで投げると 2.5 の検査が赤; 決まった文 → 最後の行を変えると文の
  検査が赤; 値を含まない → 文に `AI_PROVIDER` の値を足すと漏えいの検査が赤; `instanceof` で区別 → `ModelConfigError` を
  `CallFailedError` の派生にすると 2.7 の検査が赤; 渡された ID を使う → `createOllamaModel` が引数を無視して `OLLAMA_MODEL_ID` を
  使う（allowlist の `ollama` は 1 件なので生き残る。ADR-6「allowlist に 2 件目が足されても `AI_MODEL` が効く」を添えて等価と記録する）; `server-only` →
  `model.ts` の `import "server-only"` を消すと (1) が赤; モデル ID の文字列 → `model.ts` に `MODEL_ALLOWLIST.anthropic` の
  1 つ目の値を文字列で書くと (2) が赤; スキーマ 1 つ → `model.ts` に 2 つ目の `z.object(` を足すと (3) が赤
- [x] 2.2 (P) クラウドの要求の送り先を公式の URL に固定し、環境の `*_BASE_URL` を読ませない
  - 決定（plan C1・C7、ADR-1、review R2-1）: `PROVIDER_BASE_URLS`（`{ readonly [P in CloudProvider]: string }`。値はパッケージの
    既定と同じ「OpenAI `https://api.openai.com/v1`、Anthropic `https://api.anthropic.com/v1`、Google
    `https://generativelanguage.googleapis.com/v1beta`」）を公開し、3 つの `create*` に
    `{ apiKey, baseURL: PROVIDER_BASE_URLS[provider] }` だけを渡す。
    `tests/unit/helpers/base-url-probe.ts` は Node が直接読む（`node --conditions=react-server`。消せる構文、`.ts` の拡張子）。
    子の中で `fetch` を偽物に替え、引数の JSON（プロバイダ）から作った `read` の偽物で `selectModel` を呼び、モデルを 1 回呼んで、
    捕まえた URL を JSON で標準出力に出す。`process.env` を読まない（パッケージが読むかどうかを見るのが目的）。
  - RED: `model.test.ts` に、(a) 3 つのクラウドの要求の URL が `PROVIDER_BASE_URLS[provider]` で始まること（テストのプロセス
    の中、`fetch` の偽物）、(b) `OPENAI_BASE_URL` と `ANTHROPIC_BASE_URL` を `http://127.0.0.1:9/hostile` に置いた子プロセスの
    環境で、OpenAI と Anthropic の捕まえた URL が `PROVIDER_BASE_URLS` で始まること（子の環境は 5 つの名前と 2 つの `*_BASE_URL` を
    明示する）、を書き、`baseURL` を渡さない今の実装で (b) が環境の URL を挙げて落ちることを確かめる。(b) の `describe` は
    `{ timeout: 120_000 }`。
  - GREEN: `model.ts` に `PROVIDER_BASE_URLS` を足して渡す。完了条件: `pnpm exec vitest run tests/unit/model.test.ts` と gate が緑。
  _Boundary:_ `src/lib/ai/model.ts`, `tests/unit/model.test.ts`, `tests/unit/helpers/base-url-probe.ts`
  _Depends:_ 2.1
  _Requirements:_ 1.5, 5.5, 6.3, 7.1
  _Traces:_ REQ-001, REQ-005, REQ-006, REQ-007, DES-3.1, DES-3.7
  _Done when:_ 3 つのクラウドの要求が `PROVIDER_BASE_URLS[provider]` へ向かい、OpenAI は `OPENAI_BASE_URL` を、Anthropic は
  `ANTHROPIC_BASE_URL` を無視する
  _Prove:_ `PROVIDER_BASE_URLS[provider]` へ向かう → google の分岐に `PROVIDER_BASE_URLS.openai` を渡すと (a) が赤;
  `OPENAI_BASE_URL` を無視する → openai の分岐から `baseURL` を外すと (b) の OpenAI が赤; `ANTHROPIC_BASE_URL` を無視する →
  anthropic の分岐から `baseURL` を外すと (b) の Anthropic が赤
- [x] 2.3 (P) 環境の読み取りとプロバイダの生成の走査を、fixture の対照つきで書く
  - 決定（plan「走査の規則」、C7）: `model-contract.test.ts` に足す（(1)〜(3) はタスク 2.1 が書いた）。
    (4) 5.3: `createOpenAI(`・`createAnthropic(`・`createGoogleGenerativeAI(` と 3 つのモジュール指定子が `src/`・`scripts/`・
    `tests/` で `model.ts` だけに現れる（`tests/fixtures/` は除く。構文木で見るので走査テスト自身も対象にする。`@ai-sdk/openai-compatible` は別の文字列）。
    (5) 5.2 (A): 構文木で、名前が `env` のプロパティへのアクセス（`process.env`、`import.meta.env`、`Deno.env`、`Bun.env`、
    `globalThis.process.env`、`x["env"]`）と分割代入で `env` を取り出すことを、`src/` と `scripts/` で `src/lib/ai/model.ts` と
    `src/instrumentation.ts` のほかでは拒否し、`instrumentation.ts` の読み取りは `process.env.NEXT_RUNTIME` だけにする。`tests/` には
    当てない。(6) 5.2 (B): `src/`・`scripts/`・`tests/` の全ファイルで、5 つの名前を (a) プロパティアクセスの名前、(b) 文字列
    リテラルの添字、(c) 分割代入のパターンの名前として使うことを `model.ts` のほかでは拒否し、オブジェクトリテラルのキーとほかの
    位置の文字列リテラルは許す。構文木の補助は `chat-contract.test.ts` の `environmentReads` と同じ TypeScript の API を使い、
    共有の補助は `tests/unit/helpers/repo-scan.ts`（読むだけ）。失敗の文は `describeFindings` の形。
    fixture `tests/fixtures/model-scans/uses-provider-and-env.txt`（`.txt`）に、拒否する `process.env.AI_PROVIDER`、
    `const { AI_MODEL } = process.env`、`const e = process.env; void e.OPENAI_API_KEY`、
    `Object.fromEntries(Object.entries(process.env)).ANTHROPIC_API_KEY`、`import.meta.env.AI_PROVIDER`、3 つの `create*(` と
    3 つのモジュール指定子と、許す `spawn(cmd, { env: { ...Object.fromEntries(Object.entries(process.env)), AI_PROVIDER: "" } })`、
    `process.exit(1)`、`process.exitCode = 1` を置く。
  - RED: fixture に向けた走査が fixture から決めた固定の検出の配列を返すことを、走査の関数より先に書く。fixture は先に対照を
    含まない数行で作り、fixture の検査が読み込みのエラーではなく配列の不一致で落ちることを確かめる。リポジトリに向けた (4)〜(6)
    は、リポジトリ全体の回帰を防ぐ見張りで、ここで書く走査の関数の出力を検査する（今のリポジトリでは検出が 0 件なので緑で
    始まる）。そのため下の変異で非空虚を確かめる。
  - GREEN: fixture を書き、走査を整える。完了条件: `pnpm exec vitest run tests/unit/model-contract.test.ts` と gate が緑。
  _Boundary:_ `tests/unit/model-contract.test.ts`, `tests/fixtures/model-scans/uses-provider-and-env.txt`
  _Depends:_ 1, 2.1
  _Requirements:_ 5.2, 5.3, 6.3, 7.8
  _Traces:_ REQ-005, REQ-006, REQ-007, DES-3.1, DES-3.7
  _Done when:_ プロバイダの生成は
  `model.ts` だけにあり、`src/`・`scripts/` で環境のオブジェクトに触れるのは `model.ts` と `instrumentation.ts` の
  `NEXT_RUNTIME` だけで、5 つの名前を読むのは `model.ts` だけである。走査は fixture の拒否する形をすべて検出し、許す形を
  検出しない
  _Prove:_ 生成は `model.ts` だけ → `src/app/api/chat/route.ts` に `createOpenAI(` の行を足すと (4) が赤; 環境のオブジェクト →
  `scripts/hello.ts` に `process.env.HOME` の読み取りを足すと (5) が赤; `instrumentation.ts` は `NEXT_RUNTIME` だけ →
  deferred to 5.2; 5 つの名前は `model.ts` だけ → `tests/unit/model.test.ts` に `const { AI_MODEL } = process.env` を足すと (6) が赤; 拒否する
  形を検出する → 走査から分割代入の扱いを外すと fixture の検査が赤; 許す形を検出しない → オブジェクトリテラルのキーも読み取りと
  数えると fixture の検査が赤

### Implementation Notes

- タスク 2.1（波 2）: RED は export だけの `model.ts` に対して 56 件が期待の不一致と `not implemented` で落ちた（import の失敗ではない。`model-contract.test.ts` は `server-only` の文 `expected false to be true`、既定の条件の読み込み `expected +0 not to be +0`、スキーマ `expected +0 to be 1`）。GREEN は `model.test.ts` 54 件と `model-contract.test.ts` 9 件、`chat-contract`・`extract-task-contract` も緑。最も遅い 1 件は、モックの `describe` で 20.7 ms（キーのヘッダー）、子プロセスの `describe` で 272.5 ms（`server-only`）。
- 変異 24 件のうち 23 件が赤（`_Prove:_` の全項目と、漏えいの写し先 3 種: 文・`cause`・列挙されないプロパティ）。生き残りは `ollama.ts` 側で引数を無視して `OLLAMA_MODEL_ID` を使う変異だけで、引数の型 `AllowedModelId<"ollama">` が今は `OLLAMA_MODEL_ID` の 1 値しか許さないので等価（ADR-6）。Codex の LOW（`.sdd/reviews/006-provider-abstraction-2.1-codex.md`）を受けて、`model.ts` 側の `createOllamaModel()` の変異は `vi.mock(..., { spy: true })` のテストで閉じた（`expected [ [] ] to deeply equal [ [ '<allowlist の ollama のモデル ID>' ] ]`）。再レビューは APPROVE。
- Zod 4 の `z.preprocess(…, z.enum(PROVIDERS).default("ollama"))` で `AI_PROVIDER` が不正なら `superRefine` は走らず、2.4 が自然に成り立つ（research.md I-4 のとおり）。`accepted.AI_MODEL` は issue から値を取らず、生の `AI_PROVIDER` を `PROVIDERS` で探し直して決める。

---

## 3. 起動時の検証

_Boundary:_ `src/lib/ai/model-startup.ts`, `src/instrumentation.ts`, `tests/unit/model-startup.test.ts`, `tests/unit/helpers/sandbox.ts`, `tests/unit/helpers/loopback-probe.mjs`
_Depends:_ 2.1
_Requirements:_ 3.1, 3.2, 3.5, 3.6, 5.1, 5.5, 7.5, 7.6
_Traces:_ REQ-003, REQ-005, REQ-007, DES-3.3, DES-3.7

- [x] 3.1 (P) 起動時の検査 `checkModelEnvAtStartup` を、偽の依存のテストを先に書いて作る
  - 決定（plan C3、「Interfaces / Contracts」、ADR-4）: `model-startup.ts` は `import "server-only"` を持ち、
    `StartupDeps`（`select: () => unknown`、`err: (text: string) => void`、`exit: (code: number) => void`）と
    `checkModelEnvAtStartup(deps?: Partial<StartupDeps>): void` を公開する。既定は `selectModelFromEnv`・`console.error`・
    `process.exit`。「`ModelConfigError` → `err(error.message)`, `exit(1)`. Any other error is rethrown. Success prints nothing.」
    `model-startup.ts` は `process.env` を読まない。
  - RED: `tests/unit/model-startup.test.ts` に、偽の `select` が `selectModel` の本物の `ModelConfigError`（`read` の偽物に
    目印の値を入れて作る）を投げると `err` が 1 回その文で呼ばれ、`exit` が 1 回 `1` で呼ばれること（3.2）、出力に目印の値が
    無いこと（3.5・7.5）、ほかの例外はそのまま投げて `err`・`exit` を呼ばないこと、成功では `err`・`exit` を呼ばないこと（3.6）を
    書く。`describe` は `{ timeout: 1000 }`。同じファイルの子プロセスの `describe`（`{ timeout: 120_000 }`）に、`model-startup.ts` が
    `server-only` を自分で import し、既定の条件では読み込めず `react-server` の条件で読み込めること（5.1。`chat-contract.test.ts` の
    形）を書く。plan「Requirements Traceability」は 5.1 の検査を `model-contract.test.ts` に置くが、波 3 では同じファイルをタスク
    2.3 が書くので、テストを実装より先に書くため（憲章 原則 4）`model-startup.test.ts` に置く。
  - GREEN: `model-startup.ts` を作る。完了条件: `pnpm exec vitest run tests/unit/model-startup.test.ts` と gate が緑。
  _Boundary:_ `src/lib/ai/model-startup.ts`, `tests/unit/model-startup.test.ts`
  _Depends:_ 2.1
  _Requirements:_ 3.2, 3.5, 3.6, 5.1, 5.5, 7.5
  _Traces:_ REQ-003, REQ-005, REQ-007, DES-3.3, DES-3.7
  _Done when:_ 設定エラーで文を 1 回出して終了コード 1 で終え、ほかの例外は投げ直し、成功では何も出さず終えず、
  `model-startup.ts` は `server-only` を持つ
  _Prove:_ 文を 1 回出す → `err` の呼び出しを消すと `err` の検査が赤; 終了コード 1 → `exit(0)` にすると `exit` の検査が赤;
  投げ直す → `ModelConfigError` 以外も捕まえて黙ると投げ直しの検査が赤; 成功では何も出さない → 成功のときに `err("ok")` を呼ぶと
  成功の検査が赤; `server-only` → `model-startup.ts` の `import "server-only"` を消すと `server-only` の検査が赤
- [x] 3.2 (P) `register` から起動時の検査を呼び、不正な値の `next dev` が要求を受け付けずに終わることを子プロセスで確かめる
  - 決定（plan C3・C7、ADR-4・ADR-9、I-5・I-6）: `src/instrumentation.ts` の `register(): Promise<void>` は
    `process.env.NEXT_RUNTIME === "nodejs"` のときだけ `./lib/ai/model-startup` を動的に import して `checkModelEnvAtStartup()` を
    呼ぶ。読む環境変数は `NEXT_RUNTIME` だけで、`process.exit` を書かない。
    `tests/unit/helpers/sandbox.ts` に、子プロセスを非同期に起動し、標準出力・標準エラーを集め、終了を待てて、テストの終わりに
    必ず止める `startCommand` を足す（既存の `runCommand` の制御された環境と道具の解決を使う。既存の export は変えない）。
    `tests/unit/helpers/loopback-probe.mjs` は `127.0.0.1` の指定のポートだけに接続し、締め切りまで 0.25 秒ごとに `GET /` を試し、
    成功の応答の有無を JSON で標準出力に出す。ポートは固定値にせず、同じファイルの補助のモードで空いているものを得る
    （「波と並列化」の「7.6 のテストのポート」）。
  - RED: `model-startup.test.ts` に、`AI_PROVIDER` だけを不正にした制御された環境（5 つの名前を明示）で `next dev` を起動し、
    ADR-9 の (a) 0 でない終了コード、(b) 出力に固定の文と `AI_PROVIDER` の名前、(c) 渡した値が出力に無いこと、(d) 出力に
    「Another next dev server is already running」が無いこと（あれば原因を名指しして失敗させる）、(e) 30 秒以内に終わること、
    (f) 終わるまで `GET /` に一度も成功の応答が無いこと、を書く（`{ timeout: 120_000 }`）。`instrumentation.ts` が無い状態で
    (a)・(b)・(e)・(f) が落ちることを確かめる。
  - GREEN: `instrumentation.ts` を作る。完了条件: `pnpm exec vitest run tests/unit/model-startup.test.ts` と、E2E の担当として
    `mise run verify`（既定の環境で E2E の Web サーバーが起動する。3.6）が緑。起動から終了までの時間を報告に書く（NFR の 30 秒）。
  - 継ぎ目: 3 時間を超えそうなら、`startCommand` と `loopback-probe.mjs`（補助）と、`instrumentation.ts` と (a)〜(f)（本体）の間で
    分ける。
  _Boundary:_ `src/instrumentation.ts`, `tests/unit/model-startup.test.ts`, `tests/unit/helpers/sandbox.ts`, `tests/unit/helpers/loopback-probe.mjs`
  _Depends:_ 3.1
  _Requirements:_ 3.1, 3.2, 3.5, 3.6, 7.6
  _Traces:_ REQ-003, REQ-007, DES-3.3, DES-3.7
  _Done when:_ 不正な値の `next dev` が 0 でない終了コードで、固定の文と変数の名前を出し、渡した値を出さず、二重起動の空振りを
  拒み、30 秒以内に終わり、終わるまで `GET /` に一度も応答せず、検査は Node.js のランタイムで走り、既定の環境では起動して
  E2E smoke が通る。`instrumentation.ts` は `NEXT_RUNTIME` のほかの環境変数を読まない
  _Prove:_ 0 でない終了コード → `register` が `checkModelEnvAtStartup({ exit: () => {} })` を呼ぶと (a) が赤; 固定の文と名前 →
  `register` が `checkModelEnvAtStartup({ err: () => {} })` を呼ぶと (b) が赤; 値を出さない → `register` が
  `checkModelEnvAtStartup({ err: (text) => console.error(text, process.env.AI_PROVIDER) })` を呼ぶと (c) が赤; 二重起動の空振りを拒む → 同じ worktree で別の `next dev` を先に起動して
  おくとテストが二重起動を名指しして赤; 30 秒以内 → `register` の検査の前に 35 秒待つと (e) が赤; `GET /` に応答しない →
  `register` が検査を待たずに 5 秒後に呼ぶ形にすると (f) が赤; Node.js のランタイムで走る → 条件を `=== "edge"` にすると (a) が赤;
  既定で起動する → `checkModelEnvAtStartup` の既定の `select` を常に `ModelConfigError` を投げる関数にすると E2E smoke が赤;
  `NEXT_RUNTIME` だけ → deferred to 5.2

### Implementation Notes

- タスク 3.1（波 3）: `model-startup.ts` の `server-only` は子プロセスだけでは確かめられない（`model.ts` が自分で `server-only` を持つため、読み込みの失敗はどちらからでも起きる）。構文木で単独の `import "server-only"` 文を見る検査を足した。漏えいの検査は空の出力で空虚に通るので、`err`・`exit` が 1 回ずつ呼ばれたことを先に確かめる。
- タスク 3.2（波 4）: `next dev` の子プロセスのテストは `mise run dev` や Playwright の Web サーバーと同じ worktree では同時に走れないので、二重起動は「Another next dev server is already running」を名指しして赤にする。`startCommand` は `detached: true` で新しいプロセスグループを作り、`stop()` はグループへ SIGTERM、猶予のあと SIGKILL を送る。統合 gate で、殺した孫が launchd に回収されるまで `kill(pid, 0)` に応えるため、一度だけの生死の確認が負荷のもとで赤になった。2 秒まで待つ形に直した（2ac7cba）。

---

## 4. 入口の切り替え

_Boundary:_ `src/app/api/chat/route.ts`, `tests/unit/chat-contract.test.ts`, `scripts/model-choice.ts`, `tests/unit/model-choice.test.ts`, `scripts/hello.ts`, `scripts/extract-task.ts`, `scripts/task-agent.ts`, `scripts/agent-session.ts`, `mise.toml`, `tests/unit/hello-task.test.ts`, `tests/unit/extract-task-script.test.ts`, `tests/unit/agent-script.test.ts`, `tests/unit/agent-session.test.ts`
_Depends:_ 2.1
_Requirements:_ 3.3, 3.4, 3.5, 4.1, 4.2, 4.4, 4.5, 4.6, 4.7, 4.8, 5.4, 5.5, 7.5, 7.7
_Traces:_ REQ-003, REQ-004, REQ-005, REQ-007, DES-3.4, DES-3.5, DES-3.7

- [x] 4.1 (P) チャットのルートが `model.ts` からモデルを得るようにし、ルートの形の検査を先に変える
  - 決定（plan C4、ADR-5）: `route.ts` の本体は `return handleChatRequest(request, selectModelFromEnv().model);` の 1 文。import は
    `@/lib/ai/chat` の `handleChatRequest` と `@/lib/ai/model` の `selectModelFromEnv` だけ。要求ごとに呼び、記憶しない。本文の
    検証（段 3 の `parseChatRequest`。strict で未知のキーは 400）は変えない（4.8）。
  - RED: `tests/unit/chat-contract.test.ts` のルートの形の検査を、上の 1 文と 2 つの import に変える。hello が `ollama.ts` を使う
    検査は `model.ts` を使う形に変え、Ollama の唯一の定義（`createOpenAICompatible(` と `11434` は `ollama.ts` だけ）と 7.3 の検査は
    残す（5.4）。今のルートでこの検査が落ちることを確かめる。
  - GREEN: `route.ts` を変える。完了条件: `pnpm exec vitest run tests/unit/chat-contract.test.ts tests/unit/chat-request.test.ts` と、
    E2E の担当として `mise run verify` が緑。
  _Boundary:_ `src/app/api/chat/route.ts`, `tests/unit/chat-contract.test.ts`
  _Depends:_ 2.1
  _Requirements:_ 4.1, 4.8, 5.4
  _Traces:_ REQ-004, REQ-005, DES-3.4, DES-3.7
  _Done when:_ ルートが `selectModelFromEnv().model` を `handleChatRequest` に渡す 1 文だけで、`ollama.ts` を import せず、本文の
  未知のキー（プロバイダやモデル）は 400 のままで、Ollama の唯一の定義の検査が通る
  _Prove:_ 1 文だけ → ルートで `selectModelFromEnv()` の結果を変数に入れてから渡すと形の検査が赤; `ollama.ts` を import しない →
  ルートに `createOllamaModel` の import を足すと import の検査が赤; 未知のキーは 400 → `parseChatRequest` のスキーマの `strict` を
  外すと `chat-request.test.ts` が赤; Ollama の唯一の定義 → ルートに Ollama のポート番号を書くと `chat-contract.test.ts` の走査が赤
- [x] 4.2 (P) スクリプト共通のモデルの選択と表示（`chooseModel`）と失敗の案内（`connectionHelp`）を、偽の依存のテストを先に書いて作る
  - 決定（plan C5、「Interfaces / Contracts」）: `scripts/model-choice.ts`（消せる構文、`import type`、`.ts` の拡張子）。
    `ChooseModelDeps`（`select: () => SelectedModel`、`out`、`err`）と `chooseModel(deps): SelectedModel | null`: `select()` を呼び、
    `ModelConfigError` なら `err(error.message)` して `null`、通ったら `out("provider: <p>")` と `out("model: <id>")` を出して返す。
    ほかの例外は投げる。`connectionHelp(selected, statusCode): readonly string[]`: Ollama なら段 2〜5 と同じ案内（接続できない →
    起動と `ollama pull <id>`、404 → `ollama pull <id>`）、クラウドなら接続できない → 「Could not connect to <provider>.」、
    401・403 → 「<provider> refused the API key. Check <キーの変数の名前> in .env.local.」、それ以外は空。キーの変数の名前は
    `API_KEY_VARIABLES` から取る。`process.env` を読まない。
  - RED: `tests/unit/model-choice.test.ts` に、`chooseModel` の成功（2 行がこの順で、`err` なし）、設定エラー（`err` に文が 1 回、
    `out` なし、`null`）、ほかの例外の投げ直し、`connectionHelp` の 4 つのプロバイダ × 状態（なし・401・403・404・500）の表、
    クラウドの行に `ollama` の語が無いこと（4.6）、どの行にも目印のキーの値が無いこと（5.5）を書く（`{ timeout: 1000 }`）。
    `select` の偽物は `selectModel` に `read` の偽物を渡して作る。
  - GREEN: `model-choice.ts` を作る。完了条件: `pnpm exec vitest run tests/unit/model-choice.test.ts` と gate が緑。
  _Boundary:_ `scripts/model-choice.ts`, `tests/unit/model-choice.test.ts`
  _Depends:_ 2.1
  _Requirements:_ 3.4, 3.5, 4.5, 4.6, 4.7, 5.5, 7.5
  _Traces:_ REQ-003, REQ-004, REQ-005, REQ-007, DES-3.5, DES-3.7
  _Done when:_ `chooseModel` が成功でプロバイダとモデル ID をこの順で出して返し、設定エラーで文を出して `null` を返し、ほかの例外を
  投げ直す。`connectionHelp` は Ollama で段 2〜5 の案内を、クラウドで Ollama の案内を出さず、401・403 でキーの変数の名前を示し、
  どの行もキーの値を含まない
  _Prove:_ プロバイダとモデル ID をこの順で → 2 行の順を入れ替えると成功の検査が赤; 文を出して `null` → 設定エラーで `err` を
  呼ばずに `null` を返すと設定エラーの検査が赤; 投げ直す → すべての例外を `null` にすると投げ直しの検査が赤; Ollama の案内 →
  404 の `ollama pull` の行を消すと Ollama の表が赤; クラウドで Ollama の案内を出さない → 接続できないときにプロバイダを見ずに
  Ollama の案内を返すとクラウドの表が赤; キーの変数の名前 → 401 の行の名前を `OPENAI_API_KEY` に固定すると anthropic の表が赤;
  キーの値を含まない → 401 の行に `selected` の列挙できる値を足すと漏えいの検査が赤（`SelectedModel` はキーを持たないので
  生き残るなら、`SelectedModel` の「キーを持たない」（plan Data Model）を添えて二重の防御と記録する）
- [x] 4.3 (P) `hello` と `extract` を `chooseModel` に切り替え、不正な値の `hello.ts` がモデルを呼ばずに終わることを子プロセスで確かめる
  - 決定（plan C5、「mise タスク」、ADR-7）: `hello.ts` と `extract-task.ts` は最初に `chooseModel({ select: selectModelFromEnv,
    out: console.log, err: console.error })` を呼び、`null` なら `process.exitCode = 1` にしてモデルを呼ばずに終わる。通ったら
    `selected.model` を段 2・4 の関数に渡し、失敗の案内は `connectionHelp(selected, statusCode)` に任せる（Ollama の固定の案内と
    `OLLAMA_MODEL_ID` の import を消す）。`createOllamaModel` と `ollama.ts` を import しない。表示はプロンプト・キー・渡された値を
    含まない（段 2・4 の検査を保つ）。`mise.toml` の `hello`・`extract` を
    `node --env-file-if-exists=.env.local --conditions=react-server scripts/<name>.ts` にし、説明を「the model chosen by AI_PROVIDER /
    AI_MODEL (Ollama by default)」の趣旨に変える。`dev` は変えない。
  - RED: `hello-task.test.ts`・`extract-task-script.test.ts` のタスクのコマンドと、スクリプトの import・案内・表示の検査を段 6 の形に
    変える（`chooseModel` がモデルの呼び出しより前、`createOllamaModel` と `ollama.ts` の import が無い、案内は `connectionHelp` から）。
    `chat-contract.test.ts` の `helloModelProblems` から、タスク 4.1 が波 3 の移行のために残した段 2〜5 の形（`stage2to5` の分岐。
    `ollama.ts` の `createOllamaModel` と `OLLAMA_MODEL_ID`）を受け付ける分岐を消し、段 6 の形（`model.ts` の `selectModelFromEnv`、
    `ollama.ts` を読まない）だけを受け付ける。段 2〜5 の形を拒否する対照を足し、今の `hello.ts` で hello の検査が落ちることを確かめる。
    `model-choice.test.ts` に、`AI_PROVIDER` だけを不正にした制御された環境（5 つの名前を明示）で `mise run hello` と同じコマンドを
    子プロセスで走らせ、終了コード 1、標準エラーに固定の文と `AI_PROVIDER` の名前、出力のどこにも渡した値が無いこと、`provider:`・
    `reply:` の行と Ollama の案内が無いこと（モデルを呼んでいない）、5 秒以内に終わること、を書く（`{ timeout: 120_000 }`。7.7、
    NFR）。今のスクリプトでこれらが落ちることを確かめる。
  - GREEN: 2 本のスクリプトと `mise.toml` を変える。完了条件: `pnpm exec vitest run tests/unit/hello-task.test.ts
    tests/unit/extract-task-script.test.ts tests/unit/model-choice.test.ts tests/unit/node-run-imports.test.ts` と gate が緑。終了までの
    時間を報告に書く（NFR の 5 秒）。
  - 継ぎ目: 3 時間を超えそうなら、`hello`（と 7.7）と `extract` の間で分ける。
  _Boundary:_ `scripts/hello.ts`, `scripts/extract-task.ts`, `mise.toml`, `tests/unit/hello-task.test.ts`, `tests/unit/extract-task-script.test.ts`, `tests/unit/model-choice.test.ts`, `tests/unit/chat-contract.test.ts`
  _Depends:_ 4.2
  _Requirements:_ 3.3, 3.4, 3.5, 4.2, 4.4, 4.5, 4.6, 4.7, 5.5, 7.7
  _Traces:_ REQ-003, REQ-004, REQ-005, REQ-007, DES-3.5, DES-3.7
  _Done when:_ `hello` と `extract` のタスクが `.env.local` を読むコマンドで、2 本のスクリプトがモデルを `chooseModel` から得て
  呼び出しより前に表示し、失敗の案内を `connectionHelp` から出し、不正な値の `hello` は終了コード 1 で固定の文を出し、値を出さず、
  モデルを呼ばずに 5 秒以内に終わる。`chat-contract.test.ts` の hello の検査は段 6 の形だけを受け付ける
  _Prove:_ `.env.local` を読むコマンド → `hello` のタスクから `--env-file-if-exists=.env.local` を外すとタスクのコマンドの検査が赤;
  `chooseModel` から得る → `extract-task.ts` で `createOllamaModel()` を直接使うと import の検査が赤; 呼び出しより前に表示
  → `hello.ts` で `chooseModel` をモデルの呼び出しのあとへ動かすと順の検査が赤; `connectionHelp` から出す → `hello.ts` に
  Ollama の固定の案内を戻すと案内の検査が赤; 終了コード 1 → `null` のときに `process.exitCode` を設定しないと子プロセスの検査が赤;
  固定の文 → `null` のときに `chooseModel` の `err` を `() => {}` にすると子プロセスの検査が赤; 値を出さない → `model.ts` の
  `ModelConfigError` の文に渡された `AI_PROVIDER` の値を一時的に足すと子プロセスの検査が赤（スクリプトは環境を読まないので、
  値に届く経路は `model.ts` の文だけ）;
  モデルを呼ばない → `null` のときも Ollama の既定のモデルで呼ぶと `reply:` か案内の行が出て赤; 5 秒以内 → `null` のときに
  6 秒待つと時間の検査が赤; hello の検査は段 6 の形だけ → `helloModelProblems` に `stage2to5` の分岐を戻すと段 2〜5 の形を拒否する対照が赤
- [x] 4.4 `agent` を `chooseModel` に切り替え、`runAgentSession` の依存 `pullCommand` を `connectionHelp` に置き換える
  - 決定（plan C5、「Interfaces / Contracts」）: `AgentSessionDeps` は `pullCommand: string` の代わりに
    `connectionHelp: (statusCode: number | undefined) => readonly string[]` を持つ。`explainFailure` は返った行を `err` に出し、空なら
    既存の「The model call failed: <reason> after <n> attempt(s).」を出す。`task-agent.ts` は最初に `chooseModel` を呼び、`null` なら
    `process.exitCode = 1` にしてエージェントを作らずに終わる。通ったら `createGuardedAgent({ model: selected.model, store })` と
    `connectionHelp: (statusCode) => connectionHelp(selected, statusCode)` を渡す。`createOllamaModel`・`OLLAMA_MODEL_ID`・
    `ollama.ts` を import しない。`mise.toml` の `agent` を `node --env-file-if-exists=.env.local --conditions=react-server
    scripts/task-agent.ts` にし、説明を変える。
  - RED: `agent-session.test.ts` の偽の依存を `connectionHelp` の偽物（状態ごとに決まった行を返す）に置き換え、返った行がそのまま
    出ること、空のときに既存の文が出ること、を書く。`agent-script.test.ts` のタスクのコマンドと `task-agent.ts` の import・受け渡しの
    検査を段 6 の形に変える。今の実装でこれらが落ちることを確かめる。
  - GREEN: 2 つのファイルと `mise.toml` を変える。完了条件: `pnpm exec vitest run tests/unit/agent-session.test.ts
    tests/unit/agent-script.test.ts tests/unit/node-run-imports.test.ts` と gate が緑。
  _Boundary:_ `scripts/agent-session.ts`, `scripts/task-agent.ts`, `mise.toml`, `tests/unit/agent-session.test.ts`, `tests/unit/agent-script.test.ts`
  _Depends:_ 4.3
  _Requirements:_ 3.3, 3.4, 4.2, 4.4, 4.5, 4.6, 4.7
  _Traces:_ REQ-003, REQ-004, DES-3.5, DES-3.7
  _Done when:_ `explainFailure` が `connectionHelp` の行を出し、空なら既存の文を出し、`task-agent.ts` がモデルを `chooseModel` から
  得て `connectionHelp` を選んだプロバイダで渡し、`null` でエージェントを作らず終了コード 1 にし、`agent` のタスクが `.env.local` を
  読むコマンドである
  _Prove:_ 行を出す → `explainFailure` が返った行を捨てて既存の文だけを出すと行の検査が赤; 空なら既存の文 → 空のときに何も出さない
  と既存の文の検査が赤; `chooseModel` から得る → `task-agent.ts` で `createOllamaModel()` を直接使うと import の検査が赤; 選んだ
  プロバイダで渡す → `connectionHelp` に Ollama の固定の `SelectedModel` を渡すと受け渡しの検査が赤; `null` で作らない →
  `null` のときも `createGuardedAgent` を呼ぶと形の検査が赤; 終了コード 1 → `null` のときに `process.exitCode` を設定しないと形の
  検査が赤; `.env.local` を読むコマンド → `agent` のタスクから `--env-file-if-exists=.env.local` を外すとコマンドの検査が赤

### Implementation Notes

- タスク 4.1（波 3）: `scripts/hello.ts` は波 4（タスク 4.3）まで `ollama.ts` を使うので、hello の検査は移行のため段 2〜5 の形も受け付けた。分岐を消すのはタスク 4.3（境界に `chat-contract.test.ts` を足した。波 3 の ship で決定）。`chatRequestSchema` の `strict` を外す変異は、`structureError` が未知のキーを先に拒否するので生き残る（二重の防御）。
- タスク 4.2（波 3）: `SelectedModel` はキーを列挙できるプロパティに持たないので、漏えいの検査はキーを列挙できるプロパティに持つ選択で非空虚にした。
- タスク 4.3（波 4）: 子プロセスの検査は `mise.toml` の実際のコマンドを 5 つの名前を明示した環境で走らせる。`--env-file-if-exists` は `""` を含めて定義済みの変数を上書きせず、`.env.local` が無いと標準エラーの先頭に Node の 1 行が付くので、固定の文は `toContain` で見る。手元で Ollama が動いていると旧スクリプトの RED が実モデルを呼ぶので、`fetch` と 11434 を塞ぐ preload 越しに走らせた。
- タスク 4.4（波 5）: `explainFailure` は `connectionHelp` の行をそのまま出し、空なら段 5 の文を出す。Ollama の案内の中身の検査は `model-choice.test.ts` に任せ、`agent-session.test.ts` は偽の `connectionHelp`（状態ごとに決まった行）で受け渡しだけを見る。`agent-script.test.ts` の形の検査は、Codex の指摘で、3 つの呼び出しが `else` のブロックの中にあることと、`connectionHelp` のプロパティが `runAgentSession` に渡すオブジェクトの中にあることを、括弧の対応で確かめる形にした。

---

## 5. 環境の分離と最後の走査

_Boundary:_ `playwright.config.ts`, `tests/unit/repo-policy.test.ts`, `.env.example`, `tests/unit/model-contract.test.ts`, `tests/fixtures/model-scans/uses-provider-and-env.txt`
_Depends:_ 2.3, 3.2, 4.1, 4.4
_Requirements:_ 3.6, 4.1, 4.2, 4.3, 5.2, 5.6, 6.1, 6.2, 7.8
_Traces:_ REQ-003, REQ-004, REQ-005, REQ-006, REQ-007, DES-3.6, DES-3.7

- [x] 5.1 (P) E2E の Web サーバーを、学習者の 5 つの変数に左右されない既定の状態で起動させる
  - 決定（plan C6、ADR-8）: `playwright.config.ts` の `webServer.env` に `AI_PROVIDER`・`AI_MODEL`・`OPENAI_API_KEY`・
    `ANTHROPIC_API_KEY`・`GOOGLE_GENERATIVE_AI_API_KEY` を `""` で置く（オブジェクトリテラルのキー）。既存の
    `NEXT_TELEMETRY_DISABLED: "1"` は残す。
  - RED: `tests/unit/repo-policy.test.ts` に、`webServer.env` が 5 つの名前をすべて `""` で持つことを書き、今の設定で名前を挙げて
    落ちることを確かめる。設定の読み方は `repo-policy.test.ts` の既存の `playwright.config.ts` の検査に合わせる。
  - GREEN: `playwright.config.ts` を変える。完了条件: `pnpm exec vitest run tests/unit/repo-policy.test.ts` と、E2E の担当として
    `mise run verify` が緑。
  _Boundary:_ `playwright.config.ts`, `tests/unit/repo-policy.test.ts`
  _Depends:_ none
  _Requirements:_ 3.6, 6.1, 6.2
  _Traces:_ REQ-003, REQ-006, DES-3.6, DES-3.7
  _Done when:_ `webServer.env` が 5 つの名前をすべて空の文字列で持ち、学習者の環境に不正な値があっても E2E の Web サーバーが
  既定の状態で起動する
  _Prove:_ 5 つの名前を空の文字列で → `GOOGLE_GENERATIVE_AI_API_KEY` の行を消すと設定の検査が赤; 不正な値があっても既定で起動する
  → deferred to 8.3
- [x] 5.2 `.env.example` を実物に合わせ、入口と起動時の検査の唯一の定義を走査で閉じる
  - 決定（plan C6・C7、「走査の規則」）: `.env.example` は 5 つの名前と説明だけを持ち、値を持たず、`OLLAMA_BASE_URL` の行を持たない。
    `AI_PROVIDER` の説明は「空なら `ollama`」、`AI_MODEL` の説明は「選んだプロバイダの allowlist（`src/lib/ai/model-allowlist.ts`）の
    値。空なら既定」（5.6）。`model-contract.test.ts` に足す: (7) `.env.example` の代入の行の名前の集合が 5 つちょうどで、どの行も
    `=` の右が空で、`OLLAMA_BASE_URL` が無く、説明に `src/lib/ai/model-allowlist.ts` がある。(8) `createOllamaModel(` の呼び出しが
    `src/`・`scripts/` で `model.ts` と定義の `ollama.ts` だけに現れる（4.3）。(9) 入口（`route.ts`、`hello.ts`、`extract-task.ts`、
    `task-agent.ts`）が `selectModelFromEnv` を import し、`ollama.ts` を import しない（4.1、4.2）。タスク 2.3 の (5) の
    `instrumentation.ts` の規則は、`instrumentation.ts` ができた今、ここで非空虚を確かめる。fixture には (8) の対照
    （`createOllamaModel(` の呼び出しの行）を足す。
  - RED: (7)〜(9) と fixture の新しい対照を書き、今の `.env.example` で (7) が落ちることを確かめる。(8)・(9) は前のタスクの実装で
    最初から通るので、下の変異で非空虚を確かめる。
  - GREEN: `.env.example` を変える。完了条件: `pnpm exec vitest run tests/unit/model-contract.test.ts` と gate が緑。
  _Boundary:_ `.env.example`, `tests/unit/model-contract.test.ts`, `tests/fixtures/model-scans/uses-provider-and-env.txt`
  _Depends:_ 2.3, 3.2, 4.1, 4.4
  _Requirements:_ 4.1, 4.2, 4.3, 5.2, 5.6, 7.8
  _Traces:_ REQ-004, REQ-005, REQ-007, DES-3.6, DES-3.7
  _Done when:_ `.env.example` が 5 つの名前だけを値なしで持ち、`OLLAMA_BASE_URL` を持たず、`AI_MODEL` の説明が allowlist を指す。
  `createOllamaModel(` は `model.ts` と `ollama.ts` だけにあり、4 つの入口は `selectModelFromEnv` からモデルを得て `ollama.ts` を
  import せず、`instrumentation.ts` は `NEXT_RUNTIME` のほかの環境変数を読まない
  _Prove:_ 5 つの名前だけ → `.env.example` に `OLLAMA_BASE_URL=` を戻すと (7) が赤; 値なし → `AI_PROVIDER=ollama` にすると (7) が赤;
  allowlist を指す → 説明からパスを消すと (7) が赤; `createOllamaModel(` は 2 か所だけ → `scripts/hello.ts` に `createOllamaModel()`
  の行を足すと (8) が赤; 入口は `selectModelFromEnv` から → `route.ts` の import を `@/lib/ai/ollama` に戻すと (9) が赤;
  `instrumentation.ts` は `NEXT_RUNTIME` だけ (from 2.3, from 3.2) → `instrumentation.ts` に `process.env.AI_PROVIDER` の読み取りを
  足すと (5) が赤; 走査が `createOllamaModel(` の対照を検出する → (8) のパターンを引数なしの `createOllamaModel()` だけにすると、fixture の
  引数つきの呼び出しを見落として fixture の検査が赤

### Implementation Notes

- 5.1（1455982）: `repo-policy.test.ts` に既存の `playwright.config.ts` の検査は無かったので、設定のオブジェクトを import して `webServer.env` の実際の値を調べる形にした（子プロセスなし、型アサーションなし）。5 つの名前は配列の文字列リテラルだけに書く。
- 5.2: 4 つの入口のうち 3 つのスクリプトは、`agent-script.test.ts` の 10.13（ほかの unit テストにスクリプト名を書かない）に触れないよう、`hello`・`extract`・`agent` のタスクの `run` 行から `taskArgv` で導く（タスクは走らせない）。Codex の VDD レビューの LOW 2 件を受け、`.env.example` の検査は既定の文言（`Empty means ollama`、`chosen provider`、`Empty means the default`）と `=` の無い行も見る。

---

## 6. 解説

- [x] 6 (P) 段 6 の解説を 4 節で書き、段 2〜5 の解説の段 6 への言及とモデルの得方を直す
  - 決定（plan C8、spec 8.1〜8.7）: `docs/stages/6-provider-abstraction.md` は「読む」「動かす」「改造する」「テストで合格を確かめる」の
    4 節をこの順で持つ。「読む」は、モデルを引数で注入しているので段 2〜5 の関数を変えずにプロバイダを替えられること、allowlist で
    選べるモデルを限る理由、境界で一度だけ Zod で検証する理由、API キーをサーバー側だけで読む理由を、それぞれ `model.ts` の場所
    （`selectModel`、`API_KEY_VARIABLES`、`PROVIDER_BASE_URLS`、`ModelConfigError`）と結んで説明する（8.2）。`baseURL` を明示する理由
    （環境の `*_BASE_URL` にキーの送り先を変えさせない）、`selectModelFromEnv` を要求ごとに呼ぶので「変えたらサーバーを再起動する」
    こと（ADR-5）、`--env-file-if-exists` が `.env.local` の無いときに出す 1 行（ADR-7）にも触れる。「動かす」は既定（何も書かずに
    Ollama）の手順と、`.env.example` を `.env.local` に写して `AI_PROVIDER`・`AI_MODEL`・キーを書く、キーを持つ学習者だけの任意の
    手順（8.3）。「改造する」は未知のプロバイダ・ほかのプロバイダのモデル・空のキーを書いて起動時の拒否の文を確かめる課題を 1 つ
    以上（8.4）。「テストで合格を確かめる」は合格条件（環境変数だけで切り替わる、不正値は起動時に Zod で拒否）ごとに
    `tests/unit/model.test.ts`・`model-contract.test.ts`・`model-startup.test.ts`・`model-choice.test.ts` のパスと実行のコマンドを示す
    （8.5）。モデル ID の文字列は書かず allowlist を指す（8.6）。プロバイダごとに構造化出力やツール呼び出しの対応が違いうることに
    触れ、`node_modules/ai/docs/` の該当の文書と AI SDK の公式のプロバイダのページへのリンクを示し、兄弟リポジトリの本文は写さない
    （8.7）。段 2 の解説のプロバイダの表を `create*({ apiKey, baseURL })` と段 6 への案内に、段 2・3 の「`OLLAMA_BASE_URL` を含む
    切り替えは段 6」を「接続先は固定のまま（段 3 の 7.3）」に、段 3〜5 の「`createOllamaModel()` からモデルを得る」を「`model.ts` から
    モデルを得る（段 6）」に直す（図、表、コードの抜き出し、テストの説明の行を含む）。
  - RED: 解説のファイルを 4 節の見出しだけで作り、`tests/unit/docs-structure.test.ts` の「テストのパスが実在する」の検査が
    「パスが無い」で落ちることを確かめる（既存の検査が全段を見ているので、`docs-structure.test.ts` は変えない見込み）。
  - GREEN: 本文を書き、段 2〜5 の解説を直す。完了条件: `pnpm exec vitest run tests/unit/docs-structure.test.ts`、
    `mise run check:model-ids`、gate が緑で、`grep` で段 2〜5 の解説に `createOllamaModel()` を入口のモデルの得方として書いた行と
    「`OLLAMA_BASE_URL` を含む」の行が残っていない。
  _Boundary:_ `docs/stages/6-provider-abstraction.md`, `docs/stages/2-llm-call-basics.md`, `docs/stages/3-streaming-ui.md`, `docs/stages/4-structured-output.md`, `docs/stages/5-tools-and-approval.md`, `tests/unit/docs-structure.test.ts`
  _Depends:_ 2.2, 5.1, 5.2
  _Requirements:_ 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 9.3
  _Traces:_ REQ-008, REQ-009, DES-3.8
  _Done when:_ 解説が 4 節をこの順で持ち、示したテストのパスが実在し、モデル ID の文字列を含まず、「読む」「動かす」「改造する」の
  中身が 8.2〜8.4・8.7 を満たし、段 2〜5 の解説が段 6 の決定と食い違わない
  _Prove:_ 4 節をこの順で → 「改造する」と「動かす」の見出しを入れ替えると `docs-structure.test.ts` が赤; パスが実在する →
  `tests/unit/model-startup.test.ts` のパスを 1 文字変えると `docs-structure.test.ts` が赤; モデル ID の文字列を含まない →
  `MODEL_ALLOWLIST.google` の値を 1 つ本文に書くと `mise run check:model-ids` が赤; 8.2〜8.4・8.7 の中身 → none（散文。敵対的
  レビューが spec の文と並べて確かめる）; 段 2〜5 と食い違わない → none（散文。完了条件の `grep` と敵対的レビューで確かめる）

### Implementation Notes

- 6（17ccc6e）: RED は既存の `docs-structure.test.ts` だけで取れた（見出しだけの解説は「names no tests/ path」で赤）。テストは変えていない。段 2〜5 の解説は 3 つの型のほかに、出力の例（`provider:` の行）、Ollama の案内が `ollama` のときだけであること、`chat-contract`・`extract-task-script`・`agent-script` のテストの説明も実物に合わせた。
- 6: 解説は `check:model-ids` の型に当たる文字列を書けない。`node_modules/ai/docs/` の対応表は実在のモデル ID を並べるので、パスと節の名前だけを引く。

---

## 7. 統治文書の同期

_Boundary:_ `AGENTS.md`, `README.md`, `.sdd/steering/tech.md`, `.sdd/steering/structure.md`
_Depends:_ 2.2, 5.1, 5.2
_Requirements:_ 9.3, 9.4, 9.5
_Traces:_ REQ-009, DES-3.9

- [x] 7.1 (P) `AGENTS.md` と `README.md` を段 6 の実物に合わせる
  - 決定（plan C9、spec 9.4）: `AGENTS.md` の "Current state" に段 6 の段落（`model.ts` の `selectModel`・`selectModelFromEnv`・
    `ModelConfigError`・`PROVIDER_BASE_URLS`、起動時の検査 `instrumentation.ts` → `model-startup.ts`、入口 4 つの切り替え、
    `.env.local` を読む 3 つのタスク、3 つの依存、E2E の `webServer.env`）を足す。マージの PR 番号とコミットは `/sdd-reflect` の PR が
    書くので、ここでは「implemented on `feat/006-provider-abstraction`」とだけ書く。Architecture の `src/` の一覧に `model.ts`・
    `model-startup.ts`・`instrumentation.ts` を足し、`scripts/` の記述に `model-choice.ts` を足す。唯一の定義の表のプロバイダ選択の行を
    `in place (stage 6)` にし、検査を `tests/unit/model-contract.test.ts`（走査）と `tests/unit/model-startup.test.ts`（起動時）に、
    定義の場所を `src/lib/ai/model.ts` に合わせる。コマンド表の `hello`・`extract`・`agent` の説明を「`AI_PROVIDER` / `AI_MODEL` で選んだ
    モデル（既定は Ollama）、`.env.local` があれば読む」に直す。"Code rules" に、5 つの変数は `model.ts` だけが環境から読むことを
    足す。`README.md` のコマンド表の 3 つの説明も同じに直す。英語で書く。モデル ID の文字列を書かない。
  - RED: なし（散文）。直す前に `grep -n "createOllamaModel\|planned (stage 6)\|Ollama model" AGENTS.md README.md` の結果を報告に残す。
  - GREEN: 2 つのファイルを直す。完了条件: `mise run check:model-ids` と、E2E の担当として `mise run verify` が緑で、上の `grep` に
    段 6 と食い違う行が残っておらず、`MODEL_ALLOWLIST` のどの値も `grep -F` で `AGENTS.md` に見つからない。
  _Boundary:_ `AGENTS.md`, `README.md`
  _Depends:_ 2.2, 5.1, 5.2
  _Requirements:_ 9.3, 9.4
  _Traces:_ REQ-009, DES-3.9
  _Done when:_ `AGENTS.md` の Current state・Architecture・唯一の定義の表・コマンド表と `README.md` のコマンド表が段 6 の実物と
  一致し、どちらもモデル ID の文字列を含まない
  _Prove:_ 実物と一致する → none（散文。敵対的レビューがファイルの実物と並べて確かめる）; モデル ID の文字列を含まない →
  `README.md` に `MODEL_ALLOWLIST.openai` の値を 1 つ書くと `mise run check:model-ids` が赤（`scripts/check-model-ids.mjs` は
  `README.md` を読み、`AGENTS.md` は読まない。`AGENTS.md` は敵対的レビューと完了条件の `grep` で確かめる）
- [x] 7.2 (P) steering を段 6 の実物に合わせる
  - 決定（plan C9、spec 9.5）: `.sdd/steering/tech.md` の状態注記、Stack の AI の行（3 つのプロバイダのパッケージ）、プロバイダの
    選択の書き方（`AI_PROVIDER`・`AI_MODEL` は `model.ts` が Zod で検証、キーは `create*({ apiKey, baseURL })` に渡す）。
    `.sdd/steering/structure.md` の状態注記、Directory Map（`model.ts`・`model-startup.ts`・`instrumentation.ts`・
    `scripts/model-choice.ts`・`tests/fixtures/model-scans/`・2 つの補助）、Single Points of Definition（プロバイダの選択の行を
    実在に）、Import / Dependency Rules（入口は `model.ts` からモデルを得て `ollama.ts` を import しない、`ollama.ts` を import するのは
    `model.ts` だけ）。日本語で書く。
  - RED: なし（散文）。直す前に 2 つのファイルの段 6 に関わる行を `grep` で報告に残す。
  - GREEN: 2 つのファイルを直す。完了条件: `mise run check:model-ids` と gate が緑で、`MODEL_ALLOWLIST` のどの値も `grep -F` で
    2 つのファイルに見つからない。
  _Boundary:_ `.sdd/steering/tech.md`, `.sdd/steering/structure.md`
  _Depends:_ 2.2, 5.1, 5.2
  _Requirements:_ 9.3, 9.5
  _Traces:_ REQ-009, DES-3.9
  _Done when:_ `tech.md` と `structure.md` の状態注記・Stack・Directory Map・Single Points of Definition・Import / Dependency Rules が
  段 6 のファイルと依存に一致し、モデル ID の文字列を含まない
  _Prove:_ ファイルと依存に一致する → none（散文。敵対的レビューがファイルの実物と並べて確かめる）; モデル ID の文字列を含まない →
  none（`scripts/check-model-ids.mjs` は `.sdd/` を読まない。完了条件に `grep` で `MODEL_ALLOWLIST` の値が 2 つのファイルに無いことを
  足して確かめる）

### Implementation Notes

- 7.1（bc374d2）: `README.md` のコマンド表は日本語なので日本語で直した（「英語で書く」は `AGENTS.md` に当てた）。`dev` の行の「ローカルの Ollama が要る」も段 4.1 と食い違うので直した。README の段の一覧への段 6 の追加は、段 6 の解説が無い基底で動いたため波 7 の ship で足した。`mise.toml` の `[tasks.dev]` の説明は境界の外なので残した（ship の follow-up）。
- 7.2（f9ba90f）: 「`ollama.ts` を import するのは `model.ts` だけ」は `src/`・`scripts/` で成り立つ（`tests/unit/model.test.ts` と `extract-task-contract.test.ts` も import する）ので、steering はその範囲で書いた。`scripts/check-model-ids.mjs` は `.sdd/` と `AGENTS.md` を読まないので、両方は allowlist の 7 つの値の `grep -F`（対照つき）で確かめた。

---

## 8. 記録と最後の確認

_Boundary:_ `specs/006-provider-abstraction/research.md`
_Depends:_ 6, 7.1, 7.2
_Requirements:_ 3.2, 3.4, 4.4, 4.5, 4.7, 5.7, 6.1, 6.2, 7.9, 7.10, 7.11, 9.2, 9.3
_Traces:_ REQ-003, REQ-004, REQ-005, REQ-006, REQ-007, REQ-009, DES-3.3, DES-3.5, DES-3.6, DES-3.7, DES-3.9

- [x] 8.1 学習者の環境での手動の確認を、`manual-check.sh` のチェックファイルで行い research.md R-1 に記録する
  - 決定（research.md Risks、spec 4.4・3.2、AGENTS.md「Behavioral Defaults」）: チェックファイルを scratchpad に書き、
    `~/.agents/scripts/manual-check.sh --preflight` を自分で走らせてから、ユーザーに 1 つのコマンドを渡す。確かめる項目:
    (a) `.env.local` が無い状態で `mise run hello`・`extract`・`agent` が `provider: ollama` と `model:` の行を出し、段 2・4・5 と
    同じに動く（Ollama が要る。`--env-file-if-exists` の 1 行が出る）。(b) `.env.local` に `AI_PROVIDER=bogus` を書くと
    `mise run dev` が固定の文を出して止まる（`.env.local` の値が `register` に届くこと。Risks の未確認の 1 点）。(c) 同じ
    `.env.local` で `mise run hello` が終了コード 1 で固定の文を出し、シェルで `AI_PROVIDER=ollama` を渡すと動く（シェルの値が優先。
    4.4）。(d) 同じ `.env.local` を置いたまま `mise run verify` が緑（6.1 の `.env.local` の側）。(e) 任意: キーを持つ場合だけ、
    クラウドのプロバイダで `mise run hello` が返事を返し、キーの値が表示に出ない。最後に `.env.local` を消す。
    入力の終わり（Ctrl-D）と `ABORT` の扱いはスクリプトのとおり。キーの値は記録に書かない。
  - 完了条件: `manual-check.sh` の結果のブロックを research.md の R-1 にそのまま写し、(a)〜(d) が合格で、(e) は実施したか
    「キーなし」と書く。不合格の項目があれば、ここで止めて原因とともにユーザーに上げる。
  _Boundary:_ `specs/006-provider-abstraction/research.md`
  _Depends:_ 6
  _Requirements:_ 3.2, 3.4, 4.4, 4.5, 4.7, 6.1
  _Traces:_ REQ-003, REQ-004, REQ-006, DES-3.3, DES-3.5, DES-3.6
  _Done when:_ 既定の 3 本のスクリプトが Ollama で動き、`.env.local` の不正な値で `mise run dev` と `mise run hello` が止まり、
  シェルの値が `.env.local` より優先され、`.env.local` があっても verify が緑であることが、結果のブロックで R-1 に記録されている
  _Prove:_ none（手動の確認。各項目は `manual-check.sh` の結果のブロックで確かめ、前提（Ollama の起動、`.env.local` の中身）を
  チェックファイルの最初の項目で確かめる）
- [x] 8.2 RED と変異の記録を research.md の R-2・R-3 にまとめ、生き残った変異を分ける
  - 決定（spec 7.10・7.11、規約「変異は波ごと」）: R-2 はタスクごとに、RED の失敗のメッセージ（1 行）と GREEN のコマンドを、
    Implementation Notes と `/sdd-ship` の報告から写す。R-3 はタスクごとの `_Prove:_` の変異の結果の表（タスク、主張、壊した箇所、
    赤になったテストと失敗のメッセージ）。`(from <id>)` の主張は、後のタスクで赤になったことを確かめた行にする。生き残った変異は
    (1) テストで閉じた、(2) 等価・二重の防御（spec・plan・ADR の文を引用する。引用できなければ (3)）、(3) ユーザーに上げる、に分け、
    (3) があればここで止めてユーザーに上げる。9.2 の主張（research.md I-1〜I-9）のうち、実装で前提が変わったもの（版の選び直し
    など）を I 節の末尾に日付つきで追記する。
  - 完了条件: R-2 と R-3 がすべてのリーフタスク（8.x を除く）を 1 行以上持ち、`deferred to` の主張がすべて後のタスクの行で赤に
    なっていて、(3) が 0 件か、ユーザーの判断が記録されている。`tests/unit/review-size.test.ts` を含む gate が緑。
  _Boundary:_ `specs/006-provider-abstraction/research.md`
  _Depends:_ 8.1, 7.1, 7.2
  _Requirements:_ 7.10, 7.11, 9.2
  _Traces:_ REQ-007, REQ-009, DES-3.7, DES-3.9
  _Done when:_ R-2 がすべてのリーフタスクの RED と GREEN を、R-3 がすべての変異の結果を持ち、タスクをまたぐ主張がすべて後のタスクで
  赤になり、生き残った変異が 3 つのどれかに分けられている
  _Prove:_ none（記録をまとめるだけで、振る舞いを持たない。変異そのものは各タスクの波で入れた）
- [x] 8.3 オフライン・学習者の環境の有無で verify が同じ合否になることと、時間を確かめて research.md の R-4 に記録する
  - 決定（spec 6.1・7.9、NFR、[offline-verify-with-sandbox-exec](../../.sdd/patterns/offline-verify-with-sandbox-exec.md)）:
    (a) 外と `sandbox-exec`（`network-outbound` を拒否し、`localhost` と Unix ソケットだけを許す）の中で、API キーに見える変数を
    `env -u` で外して `mise run verify` を走らせ、どちらも終了コード 0 で件数が同じであること（7.9）。遮断はプローブで先に確かめる。
    (b) シェルに `AI_PROVIDER=bogus`・`AI_MODEL=bogus`・3 つのキーに `changeme` を置いて `mise run verify` を走らせ、(a) と同じ合否と
    件数であること（6.1、6.2）。(c) `mise run check:model-ids` と `mise run check:secrets` が緑（9.3、5.7）。(d) NFR の時間:
    タスク 3.2・4.3 の報告の値と、この確認での 7.6・7.7 のテストの時間（30 秒・5 秒以内）、モックだけの `describe` の最も遅い 1 件。
    結果はファイルに書いてから R-4 に写す。
  - 完了条件: (a)〜(d) が R-4 にコマンドと結果つきで記録され、すべて合格で、gate が緑。
  _Boundary:_ `specs/006-provider-abstraction/research.md`
  _Depends:_ 8.2
  _Requirements:_ 5.7, 6.1, 6.2, 7.9, 9.3
  _Traces:_ REQ-005, REQ-006, REQ-007, REQ-009, DES-3.6, DES-3.7
  _Done when:_ verify がネットワークの有無で同じ合否と件数になり、学習者の不正な値とキーがあっても同じ合否になり、モデル ID と
  秘密情報の検査が緑で、時間が NFR の範囲に収まる
  _Prove:_ ネットワークの有無で同じ → none（比べる 2 つの実行そのものが証拠。遮断はプローブで確かめる）; 学習者の値があっても同じ
  (from 5.1) → `playwright.config.ts` の `webServer.env` を一時的に `{ NEXT_TELEMETRY_DISABLED: "1" }` だけに戻して (b) を走らせると、
  E2E の Web サーバーが起動時の検査で止まり `e2e` が赤（確かめたら戻す）; モデル ID と秘密情報の検査 → none（ラボのコードの変異では
  なく、検査そのものの結果。`changeme` が gitleaks に検出されないことは `check:secrets` の結果で確かめる）; 時間が NFR の範囲 → none
  （計測。7.6 の 30 秒はタスク 3.2 の (e) の変異で、7.7 の 5 秒はタスク 4.3 の変異で、テストが赤になることを確かめ済み）

### Implementation Notes

<!-- Empty at generation. Implementer appends 1-3 bullet learnings after completing this major task. -->

- 8.1: `manual-check.sh` の 2 回目の実行（2026-12-05 19:42）を R-1 に写した（1 回目は手順の確認のためステップ 1 で `ABORT`）。(a)〜(d) は合格、(e) はキーなし。`.env.local` の値が `register` に届くこと（Risks の未確認の 1 点）はステップ 4 で閉じた。
- 8.2: R-2 は HEAD `3d68c99` でファイルごとの件数を取り直した（35 files、1416 passed）。R-3 の生き残りは (1) 16 件、(2) 3 件（ADR-6 が 2 件、段 3 の plan の判定の表が 1 件）、(3) 0 件。`deferred to` のうち 5.1 → 8.3 だけが 8.3 の `_Prove:_` に残る。I 節の末尾に、版の選び直しが無いことと、実装で確かめた値（I-1、I-3、I-5、I-6、I-8、I-9）と、I-7 のシェルの側が 8.3 に残ることを追記した。
- 8.3: HEAD `ba2f800` で、接続した状態・外向きを拒否した状態・学習者の不正な値と `changeme` のキーを置いた状態の 3 回の `mise run verify` が、どれも終了コード 0、35 files・1416 tests、`@smoke` 2 passed。from 5.1 の変異は `verify` だと `repo-policy.test.ts` が先に赤になるので、`mise run e2e` だけで確かめた（起動時の検査で Web サーバーが止まり赤）。7.6 は 3.1 秒（テスト全体）、7.7 は 0.34 秒、モックだけの最も遅い 1 件は 42.7 ms。境界の外で、波 8 のチェックポイントでユーザーが最後の波に回した follow-up（`pdca/do.md` の波 7・波 8 の ship）として、`mise.toml` の `[tasks.dev]` の `description` だけを段 6 に合わせた。`run` は変えていない（plan の「`dev` は変えない（Next.js が `.env.local` を読む）」は `run` の話）。
