# Gap Analysis: 006-provider-abstraction

## 分析の要約

- **範囲**: 新規と拡張が半々。`src/lib/ai/model.ts`（検証とモデルの生成）、設定エラー、起動時の検証、走査テスト、解説を新しく
  作る。入口 4 つ（チャットのルートと手動スクリプト 3 本）、`ollama.ts`、`.env.example`、mise のタスク、Playwright の Web
  サーバーの環境、既存の解説 2 本、統治文書を変える。
- **依存の判断が要る（C1）**: OpenAI・Anthropic・Google のプロバイダパッケージは入っていない。公式パッケージ 3 つを足して
  キーを `create*({ apiKey })` で渡す形が、5.2（環境変数を読むのは `model.ts` だけ）と 5.4（段 3 の唯一の定義の走査）を
  そのまま保てる。`@ai-sdk/openai-compatible` で代替すると段 3 の走査が壊れる。
- **最大の不確実さは「サーバーが起動しない」（C2）**: 同梱の文書は `instrumentation.ts` の `register` が要求の前に終わると書くが、
  投げたときにプロセスが終わるかは書いていない。`next.config.ts` での検証も候補。どちらも実測が要り、できなければ spec の
  前提どおりユーザーに上げる。
- **既存のテストが入口の形を固定している（C3）**: 5 つのテストファイルが `createOllamaModel` を名指しで検査する。段 3〜5 の契約の
  一部を段 6 の形に置き換えることになるので、plan に「残す検査・置き換える検査」の一覧が要る。
- **学習者の環境が E2E に漏れる（C6）**: Playwright の Web サーバーは学習者のシェルと `.env.local` を引き継ぐ。`@next/env` と
  Node の `--env-file-if-exists` はどちらもシェルの値（空の文字列を含む）を優先する（G-1、G-2）ので、Web サーバーの環境で
  変数を空にすれば打ち消せる見込み。
- **推奨の候補**: 方針 B（新しい `model.ts` に値を引数で受け取る純粋な関数と、`process.env` を読む薄い入口を置き、`ollama.ts` は
  Ollama の分岐として内側に残す。クラウドは公式パッケージ）。決めるのは plan。

## 要件ごとの分類

凡例: ✅ 既存で満たす / 🔧 既存を拡張 / 🆕 新規。根拠は 2026-12-04 時点の `main`（`9946dc6`）と、scratchpad での実行
（下の「実測の記録」G-1・G-2）。

| 要件 | 分類 | 根拠と不足 |
|------|------|------------|
| 1 環境変数からのモデル設定と既定値（1.1〜1.8） | 🔧 | `src/lib/ai/model.ts` は無い。`PROVIDERS` と `MODEL_ALLOWLIST`（[model-allowlist.ts:6-15](../../src/lib/ai/model-allowlist.ts#L6-L15)）は `as const` で、各プロバイダの最初の要素を既定のモデルに使える（1.3、1.8）。Ollama の分岐は `createOllamaModel()`（[ollama.ts:21-27](../../src/lib/ai/ollama.ts#L21-L27)）をそのまま使えるが、いまは引数を取らず `OLLAMA_MODEL_ID`（allowlist の最初の要素）に固定されている。`ollama` の allowlist は 1 件なので 1.4 は満たせるが、2 件目が足されたときに `AI_MODEL` を効かせるには `createOllamaModel(modelId)` に広げる必要がある（課題 C4）。OpenAI・Anthropic・Google のプロバイダパッケージは入っていない（`node_modules/@ai-sdk/` は `openai-compatible` と `react` だけ）ので、1.4・1.5 のクラウドの分岐は依存の追加か `@ai-sdk/openai-compatible` での代替が要る（課題 C1）。1.1 の「引数で受け取る」は、`process.env` を読む薄い層と、値を受け取る純粋な関数に分ければ満たせる |
| 2 不正な値の拒否（2.1〜2.8） | 🆕 | 設定エラーの前例は `CallConfigError`（[basics.ts](../../src/lib/ai/basics.ts)、`field` を持つ）、`ExtractConfigError`、`AgentConfigError` の 3 つ。いずれも名前だけを持ち値を持たない形で、2.6・2.7 に流用できる。2.4（プロバイダ優先）と 2.5（モデルとキーを 1 つのエラーにまとめる）は、Zod の 1 つのスキーマで `superRefine` か判別共用体を組むか、2 段の検査にするかを plan で決める（2.8 は「スキーマ 1 つ」を求める。課題 C5）。Zod の既定のエラーメッセージは受け取った値を含むことがある（`invalid_value` の `received` など）ので、Zod の issue をそのまま設定エラーに載せると 2.6 に反する（課題 C5） |
| 3 起動時の拒否（3.1〜3.6） | 🆕 | Web サーバーに起動時の処理は無い（`src/instrumentation.ts` は無い）。同梱の文書（`node_modules/next/dist/docs/app/api-reference/file-conventions/instrumentation.md`）は `register` を「新しいサーバーのインスタンスで一度だけ呼ばれ、要求を受け付ける前に終わらなければならない」と書くが、`register` が投げたときに `next dev` / `next start` のプロセスが終わるかは書いていない（課題 C2、要実測）。手動スクリプト 3 本は、いまはモジュールの最上位で `createOllamaModel()` を呼ぶ（[hello.ts:18](../../scripts/hello.ts#L18)、[extract-task.ts:15](../../scripts/extract-task.ts#L15)、[task-agent.ts:27](../../scripts/task-agent.ts#L27)）。同じ位置でモデル選択関数を呼び、設定エラーを捕まえて終了コード 1 にすれば 3.3・3.4 を満たせる |
| 4 入口の切り替え（4.1〜4.8） | 🔧 | 入口 4 つはすべて `createOllamaModel` を直接 import している（[route.ts:5-8](../../src/app/api/chat/route.ts#L5-L8) と 3 本のスクリプト）。切り替え自体は 1 行ずつだが、**それを固定しているテストが 5 ファイルにある**（課題 C3）。4.4 の `.env.local` は、mise のタスクに `node --env-file-if-exists=.env.local` を足せば読める（G-2: シェルの値が優先され、ファイルが無くても続行する）。4.5〜4.7 の案内の出し分けは、`explain()`（[hello.ts:23-50](../../scripts/hello.ts#L23-L50)、extract-task.ts も同じ形）と `runAgentSession` の `pullCommand`（[agent-session.ts:51](../../scripts/agent-session.ts#L51)、107〜114 行）にプロバイダを渡す形に変える必要がある。いまは Ollama の案内が無条件で出る。4.8 は段 3 の `parseChatRequest`（strict の Zod、未知のキーを拒否）がすでに満たす ✅ |
| 5 秘密情報と唯一の定義（5.1〜5.7） | 🔧 | 5.1 の `server-only` の検査は、段 3 の `ollama.ts` と `chat.ts` の検査（[chat-contract.test.ts:327-364](../../tests/unit/chat-contract.test.ts#L327-L364)、子プロセスで既定の条件と `react-server` の条件を比べる）を流用できる。5.2 の「環境変数を読む」走査は、`ollama.ts` 用の `environmentReads`（同 286〜299 行、構文木で `process`・`env`・`import.meta` などを探す）を一般化できる。ただし 5.2 は「`AI_PROVIDER` などを読まない」なので、`process.env` 全体を禁じる既存の検査より対象が狭い。`src/` と `scripts/` で `process.env` を読むのは今のところ 0 件（grep）なので、「`model.ts` と起動時の検証の置き場のほかは `process.env` を読まない」と広く書くほうが単純（plan で決める）。5.3 の走査は段 4 の [forbidden-apis.test.ts](../../tests/unit/forbidden-apis.test.ts) と段 5 の [agent-scans.test.ts](../../tests/unit/agent-scans.test.ts) の形。5.4 の段 3 の走査（`createOpenAICompatible(` と `11434`）は、クラウドの分岐を `@ai-sdk/openai-compatible` で書くと**壊れる**ので、方針 A か B かで影響が変わる（課題 C1）。5.6 は [.env.example](../../.env.example) の 3 か所（`AI_MODEL` の説明「Required」と「`ollama list` の名前」、`OLLAMA_BASE_URL` の 2 行）が spec と食い違う。5.7 は gitleaks の既定の規則が `ANTHROPIC_API_KEY=changeme` のような行を拾うかを実行で確かめる（課題 C7） |
| 6 verify の独立（6.1〜6.3） | 🔧 | `mise.toml` に `[env]` の `_.file` は無く、mise は `.env.local` を読まない。Vitest も `.env.local` を読まない。**Playwright の Web サーバーは学習者の環境を引き継ぐ**: [playwright.config.ts](../../playwright.config.ts) の `webServer.env` は `NEXT_TELEMETRY_DISABLED` だけで、`next dev` はリポジトリの `.env.local` を読む。学習者が `.env.local` に不正な値やクラウドのプロバイダを書くと、段 6 のあとは E2E の Web サーバーが起動しない（3.2）か、既定と違う状態で起動する（6.2 に反する）。G-1: `@next/env` は、起動時のプロセスの環境にある変数（空の文字列を含む）をファイルの値で上書きしない。`webServer.env` に `AI_PROVIDER: ""` などを置けば、シェルと `.env.local` の両方を打ち消せる見込み（課題 C6） |
| 7 合格判定テスト（7.1〜7.11） | 🔧 | 基盤はある（ネットワークガード、`server-only` の alias、実行 0 件で落ちるレポーター、子プロセスの環境を制御する [helpers/sandbox.ts](../../tests/unit/helpers/sandbox.ts) の `runCommand`）。7.2 の「返ったモデルオブジェクトのプロバイダとモデル ID」は、AI SDK の `LanguageModelV4` の `provider` と `modelId` のプロパティで読める見込み（各パッケージで実測が要る）。7.5 は段 4 の [leak-check-inspects-the-whole-error](../../.sdd/patterns/leak-check-inspects-the-whole-error.md)。7.6（実際にサーバーを起動して終わることを確かめる）は前例が無い。段 3 は `next dev` を Playwright の `webServer` でしか起動していない。ユニットテストから `next dev` を起動して終了を待つ形は、ポートの選び方、`.next` の共有（Playwright と同時に走ると衝突しうる）、時間が課題（課題 C2）。7.7 は段 2〜5 のスクリプトのテスト（`taskRun`）の形を流用できる |
| 8 解説（8.1〜8.7） | 🆕 | `docs/stages/` は段 1〜5 の 5 本。[docs-structure.test.ts](../../tests/unit/docs-structure.test.ts) が 4 節の順序とパスの実在を検査する形を流用できる。**既存の解説 2 本が spec と食い違う**: [2-llm-call-basics.md:117-132](../../docs/stages/2-llm-call-basics.md) は `anthropic(MODEL_ID)` のような既定のインスタンス（API キーを自分で環境変数から読む形）を示し、「`OLLAMA_BASE_URL` を含む切り替えは段 6」と書く。[3-streaming-ui.md:277](../../docs/stages/3-streaming-ui.md) も同じく `OLLAMA_BASE_URL` を段 6 に送っている。段 6 の決定（`OLLAMA_BASE_URL` は固定）に合わせて直す必要がある。段 3〜5 の解説はスクリプトが `createOllamaModel` を使うと書いている（grep で 3 本） |
| 9 依存と統治文書（9.1〜9.5） | 🔧 | 依存の検査（[repo-policy.test.ts](../../tests/unit/repo-policy.test.ts)、exact pin）は足した依存にもそのまま効く。9.3 の `check:model-ids` は `docs/` も読むので、解説と research.md にモデル ID を書かない。AGENTS.md の唯一の定義の表は「Provider/model selection」の行が `planned (stage 6)` で、検査の欄が「Zod validation at startup」になっている。steering は段 5 の完了時点のまま |

## 統合上の課題

- **C1 クラウドのプロバイダのモデルをどう作るか（1.4、1.5、5.3、5.4、9.1）**:
  - (a) 公式のプロバイダパッケージ `@ai-sdk/openai`・`@ai-sdk/anthropic`・`@ai-sdk/google` を足す。`createOpenAI({ apiKey })`
    のようにキーを引数で渡し、既定のインスタンス（`anthropic(...)`、キーを環境変数から自分で読む）は使わない。こうすれば 5.2
    の「`model.ts` のほかで環境変数を読まない」をパッケージ側の暗黙の読み取りに頼らずに守れる。依存は 3 つ増える（原則 10 で
    plan に宣言する）。`ai` との版の組み合わせは `@ai-sdk/react` と同じく、`pnpm view @ai-sdk/<name>@<version> dependencies`
    で確かめる必要がある（ADR-1 の教訓）。段 2 の解説がすでにこの 3 つのパッケージを示しているので、学習者の読み方とも合う。
  - (b) 足さずに `@ai-sdk/openai-compatible` で 3 つとも作る。OpenAI は互換 API そのもの、Google と Anthropic にも OpenAI 互換の
    窓口があるが、構造化出力・ツール呼び出し・usage の対応が公式パッケージと違いうる。さらに `createOpenAICompatible(` が
    `model.ts` に現れるので、段 3 の唯一の定義の走査（5.4）が失敗し、その検査を書き換える必要がある。
  - 推奨は (a)。決めるのは plan。
- **C2 「サーバーが起動しない」の実現（3.1、3.2、7.6、非機能の 30 秒）**: 候補は 3 つあり、どれも実測が要る。
  - (a) `src/instrumentation.ts` の `register` で検証して投げる。文書は「要求を受け付ける前に終わらなければならない」と書くが、
    `next dev` が `register` を最初の要求の前に呼ぶのか、起動の時点で呼ぶのか、投げたらプロセスが終わるのか、ログに出るだけで
    要求を受け付け続けるのかは書いていない。`register` の中で `process.exit(1)` を呼ぶ形もありうるが、Edge のランタイムで
    読まれないよう `process.env.NEXT_RUNTIME` で分ける必要がある。
  - (b) `next.config.ts` で検証する。設定ファイルは `next dev` と `next start` の起動のたびに読まれ、投げればプロセスは終わる
    見込み。ただし `.env.local` が設定ファイルより先に読まれているかを確かめる必要がある（読まれていなければ `.env.local` の
    値が検証されない）。`next.config.ts` が `src/lib/ai/model.ts`（`server-only` を import する）を読み込めるかも課題。
  - (c) mise の `dev` タスクで、`next dev` の前に Node で検証のスクリプトを走らせる。確実だが、`pnpm exec next dev` を直接
    起動したとき（Playwright の `webServer` も含む）には効かず、3.1 の「Web サーバーが起動するとき」を満たさない。
  - spec の前提のとおり、実現できない場合は代わりの形を Clarifications に記録してユーザーに上げる。7.6 のテストは、選んだ形で
    `next dev` を別のポートで起動し、終了コードと出力を確かめる。Playwright の Web サーバー（ポート 3100）と `.next` を共有する
    ので、同時に走らない順序か、別の `distDir` が要る。
- **C3 既存のテストが入口の形を固定している（4.1〜4.3、5.4）**: `createOllamaModel` と `OLLAMA_MODEL_ID` を名指しで固定している
  テストが 5 ファイルにある。
  - [chat-contract.test.ts](../../tests/unit/chat-contract.test.ts): ルートの本体が「`return handleChatRequest(request, createOllamaModel());`
    の 1 文」で、import は `createOllamaModel from ollama.ts` だけ、を構文木で検査する（753 行以降）。831 行は
    「`createOllamaModel from src/lib/ai/model.ts`」を**誤りの例**として持つ。167 行は hello スクリプトが `ollama.ts` から
    モデルを取ることを確かめる。
  - [hello-task.test.ts](../../tests/unit/hello-task.test.ts)、[extract-task-script.test.ts](../../tests/unit/extract-task-script.test.ts)、
    [extract-task-contract.test.ts](../../tests/unit/extract-task-contract.test.ts)、[agent-script.test.ts](../../tests/unit/agent-script.test.ts):
    スクリプトの import と、`OLLAMA_MODEL_ID` から作る案内を検査する。
  - これらを段 6 の形（`model.ts` のモデル選択関数）に更新するのは、段 3〜5 の契約を変えることになる。先に失敗するテストを
    書いてから直す（7.10）が、既存のテストのどの検査を残し、どれを段 6 の検査に置き換えるかを plan に一覧で書く必要がある。
    特に段 3 の 7.3（ルートは環境変数を読まない）は、ルートが `model.ts` を呼ぶだけなら保てる。
- **C4 `createOllamaModel` がモデル ID を受け取らない（1.4、1.6）**: `ollama` の allowlist は今は 1 件なので、`AI_MODEL` を検証
  してから `createOllamaModel()` を呼べば結果は同じになる。ただし 2 件目が足されたとき、`AI_MODEL` が無視される。
  `createOllamaModel(modelId: AllowedModelId<"ollama">)` に広げるか、今の形を保って解説で触れるかを plan で決める。広げる場合、
  段 3 の「`OLLAMA_MODEL_ID` は `MODEL_ALLOWLIST.ollama[0]` だけで初期化する」検査（[chat-contract.test.ts:206](../../tests/unit/chat-contract.test.ts#L206)）
  は残せる。
- **C5 Zod の 1 つのスキーマと、値を含めないエラー（2.4〜2.6、2.8）**: Zod 4 の `z.enum(PROVIDERS)` の issue は、受け取った値を
  `message` か issue の中に持つことがある。設定エラーは Zod の issue を持ち越さず、`path` だけを読んで変数の名前に写す必要が
  ある（`cause` に `ZodError` を入れると 2.6 に反する）。2.4 の「プロバイダが不正ならモデルは検証しない」と 2.5 の「モデルと
  キーは両方示す」を 1 つのスキーマで表すには、`AI_PROVIDER` の検証を先にして、通ったときだけ `superRefine` でモデルとキーを
  見る形が候補。Zod 4 の `superRefine` / `check` が前段の失敗のあとに走るかどうか（`abort` の扱い）を実測で確かめる。
- **C6 学習者の環境が E2E と verify に漏れる（6.1、6.2）**: Playwright の `webServer.env` は親の環境を引き継いだうえで足すだけ
  なので、シェルの `AI_PROVIDER` と `.env.local` が E2E の Web サーバーに届く。G-1 のとおり、`@next/env` は起動時の環境にある
  変数（空の文字列を含む）をファイルの値で上書きしないので、`webServer.env` で `AI_PROVIDER`・`AI_MODEL`・3 つのキーを空の文字列に
  すれば打ち消せる見込み。Playwright が `env` の空の文字列をそのまま子に渡すか（消さないか）は実測が要る。7.6 のテストが起動する
  サーバーも、`runCommand` の制御された環境で同じ扱いにする。verify のユニットテストはモデル選択関数に値を引数で渡すので
  （6.3）、プロセスの環境に左右されない。
- **C7 偽のキーとシークレットスキャン（5.7）**: テストと fixture に `OPENAI_API_KEY` などの名前と `changeme` が並ぶ。gitleaks の
  既定の規則（`generic-api-key` はエントロピーの下限を持つ）が拾わないことを、`mise run check:secrets` と pre-commit の
  `gitleaks git --pre-commit --staged` で実測する。拾う場合でも、`.gitleaksignore` や `gitleaks:allow` は使えない
  （`--ignore-gitleaks-allow` を付けている）ので、値の選び方で避ける。
- **C8 スクリプトの案内の出し分け（4.5〜4.7）**: 3 本のスクリプトは、失敗の説明で「Ollama に接続できない」「モデルを pull する」を
  無条件に出す。`runAgentSession` は `pullCommand` を必須の引数に持つ。プロバイダを渡して Ollama のときだけ案内を出す形に
  変える。クラウドのプロバイダで接続できない・401 のときに何を出すか（キーの確認を促す一般的な文、キーの値は出さない）は plan で
  決める。段 5 の `agent-session.test.ts` の案内の検査も合わせて更新が要る。

## 実装方針の候補

| 方針 | 中身 | 費用 | 危険 |
|------|------|------|------|
| **A 既存を拡張する** | `ollama.ts` を広げて 4 つのプロバイダの生成を入れ、名前を変えずに入口を残す | 小 | 唯一の定義の表と食い違う（プロバイダ選択は `model.ts`）。`ollama.ts` の「環境変数を読まない」検査（段 3 の 7.3）と両立しない。クラウドの分岐を `createOpenAICompatible` で書く場合だけ成り立つ（C1 の b） |
| **B 新しい `model.ts` を作り、`ollama.ts` を内側に残す（推奨の候補）** | `model.ts` に、値を引数で受け取る純粋な関数（検証とモデルの生成）と、`process.env` を読む薄い入口の 2 つを置く。Ollama の分岐は `ollama.ts` の `createOllamaModel` を呼ぶ。クラウドの分岐は公式パッケージの `create*({ apiKey })`。入口 4 つは `model.ts` だけを呼ぶ。起動時の検証は C2 の結果で `src/instrumentation.ts` か `next.config.ts` に置き、同じ入口を呼ぶ | 中 | 既存のテスト 5 ファイルの更新（C3）、依存 3 つの追加と版の組み合わせ（C1）、起動時の終了の実現性（C2） |
| **C B に加えて検証だけを別ファイルにする** | `model-config.ts`（Zod のスキーマと設定エラー。プロバイダのパッケージを import しない）と `model.ts`（生成）に分ける | 中〜大 | 唯一の定義が 2 ファイルにまたがる。`next.config.ts` で検証する場合（C2 の b）に、プロバイダのパッケージや `server-only` を読み込まずに済む利点がある |

推奨の候補は B（C2 の実測で `next.config.ts` が要るとなった場合は C）。決めるのは plan。

## plan の research で確かめること

1. **起動時の終了（C2）**: `src/instrumentation.ts` の `register` が投げる・`process.exit(1)` を呼ぶとき、`next dev` と
   `next start` が要求を受け付けずに終わるか。`next.config.ts` で投げたときはどうか、その時点で `.env.local` が読まれているか。
   出力（固定のメッセージが出るか、Next.js がスタックを足すか）と、終わるまでの時間（非機能の 30 秒）。
2. **プロバイダパッケージ（C1）**: `@ai-sdk/openai`・`@ai-sdk/anthropic`・`@ai-sdk/google` の、`ai` 7.0.188 と組み合わせられる版
   （`dependencies` の `@ai-sdk/provider` と `@ai-sdk/provider-utils` の版）、公開から 24 時間以上たった exact の版、`create*({ apiKey })`
   の書き方（`node_modules/ai/docs/` と各パッケージの README）。
3. **生成がネットワークに接続しないこと（1.7）**: 偽のキーで 4 つのモデルオブジェクトを作り、ネットワークガードの下で例外が
   出ないこと。返ったオブジェクトの `provider` と `modelId` の値（7.2 の検査に使う）。`provider` の文字列はパッケージごとに
   違う（`openai.chat`、`anthropic.messages` のような形の見込み）ので、検査は実測した値ではなく接頭辞か別の手段で書く必要が
   あるかもしれない。
4. **Zod 4 のスキーマ 1 つで 2.4・2.5 を表す書き方（C5）**: `superRefine` / `check` が前段の失敗のあとに走るか、issue の
   `message` と `input` に受け取った値が入るか。
5. **E2E の Web サーバーの環境（C6）**: Playwright の `webServer.env` に空の文字列を置いたとき、`next dev` の `.env.local` の値が
   打ち消されること（G-1 の `@next/env` の規則を実際の起動で確かめる）。
6. **gitleaks（C7）**: `OPENAI_API_KEY=changeme` などの行を含むファイルを、`check:secrets` と pre-commit の両方が拾わないこと。
7. **スクリプトの `.env.local`（4.4）**: `node --env-file-if-exists=.env.local --conditions=react-server scripts/hello.ts` の形で、
   ファイルが無いときに Node が出す 1 行（G-2: `... not found. Continuing without it.`）が学習者の出力に混ざること。混ざって困るか、
   解説で触れるだけでよいかを決める。mise の `run` の作業ディレクトリ（リポジトリのルート）で相対パスが解決されることも確かめる。

## 実測の記録

- **G-1 `@next/env` の優先順位**（`node_modules/.pnpm/@next+env@16.5.0-canary.66/node_modules/@next/env/dist/index.js`
  の圧縮済みコードを読んだ）: `.env*` ファイルの値は、`typeof <起動時の環境>[key] === "undefined"` のときだけ代入される。
  シェルの値は空の文字列でもファイルより優先される。spec の前提「シェルの値を使う」と一致する。
- **G-2 Node の `--env-file-if-exists`**（Node v26.14.0、scratchpad の一時ファイル）: ファイルに `X_A=file`・`X_B=file`・
  `X_C=file`、シェルに `X_A=shell`・`X_B=`（空）を置いて起動すると `{"a":"shell","b":"","c":"file"}`。シェルの値が空の文字列でも
  優先される（G-1 と同じ規則）。ファイルが無いときは `<path> not found. Continuing without it.` を出して続行する。
