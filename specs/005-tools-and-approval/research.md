# 005-tools-and-approval — Discovery & Research Log

`/sdd-plan` で作成（2026-11-29）。設計の根拠にした調査、決定、危険を記録する。実測はすべて scratchpad の `.mjs` で、
リポジトリの `node_modules` を絶対パスで読み、Node 26 で実行した（ネットワークなし）。gap-analysis の実測 G-1〜G-6 は
[gap-analysis.md](gap-analysis.md) の「実測の記録」にあり、ここでは plan のために足した実測（I-1〜I-9）を記す。

## Discovery type

Extension（light）。段 2〜4 の上に新しいモジュールを足す。新しい第三者依存は無い（`ai` 7.0.183、`zod` 4.6.7）。

## Investigations

### I-1 承認待ちの結果の材料（3.1〜3.6、12.2）

- **Question**: 承認待ちを何で判定し、承認を待つ呼び出しの名前・ID・入力をどこから取るか。
- **Findings**: `generate()` の結果の `stoppedBy` が `"approval"` になる。`content` の `tool-approval-request` が
  `approvalId` と `toolCall`（`toolCallId`、`toolName`、検証済みの `input`）を持つ。`responseMessages` の assistant
  メッセージには、`tool-call` と、`toolCallId` だけを持つ `tool-approval-request` が並ぶ。`approvalId` は SDK が作る
  ランダムな文字列（`aitxt-` で始まる）。
- **Evidence**: gap-analysis G-1。`node_modules/ai/docs/03-agents/06-tool-approvals.mdx`「Handle Manual Approvals」。

### I-2 再開と、再開した実行の履歴（4.1〜4.3、4.6、前提「会話の持ち方」）

- **Question**: 再開に何を渡し、再開した実行の `responseMessages` と `steps` は何を含むか。
- **Findings**: `messages: [user, ...responseMessages, { role: "tool", content: [tool-approval-response...] }]` で再開できる。
  再開した実行の `responseMessages` は、先頭に承認・拒否したツールの結果の tool メッセージを持ち、続いてこの実行の
  assistant と tool のメッセージが並ぶ。`steps` と `totalUsage` はこの実行の分だけ（拒否のあと 2 ステップで `steps.length` 2、
  `inputTokens` 6）。したがって停止条件 3 種は実行ごとに数えられ、spec の前提「上限の数え方」と一致する。
- **Evidence**: 実測 R6（拒否 → `listTasks` → テキスト）: `steps 2`、`usage 6`、`stoppedBy model`、`responseMessages` は
  `[tool(c1 execution-denied), assistant(c2 listTasks), tool(c2 result), assistant(text)]`。
- **未確認**: 2 回目の承認待ちのあとにさらに再開するとき、履歴を「渡したメッセージ + `responseMessages`」で組めば SDK が
  受け付けるか。ADR-6 の組み方を、実装の最初のテスト（2 回続けて承認する筋書き）で確かめる。

### I-3 拒否の理由がモデルに届く形（4.2、4.7）

- **Question**: 承認の応答の `reason` は、モデルにどう届くか。
- **Findings**: `reason` を付けると `{ type: "execution-denied", reason }`、省くと `{ type: "execution-denied" }` が tool
  結果としてモデルに届く。呼び出し側の文字列を通さないには、`reason` をモジュールの固定の文にする。
- **Evidence**: gap-analysis G-2（`reason: "no"` がそのまま届く）、実測 R5（省くと `reason` なし）。

### I-4 応答の欠けと要求していない ID（4.4、4.5）

- **Question**: SDK は応答の欠けと未知の ID をどう扱うか。
- **Findings**: 未知の ID は、ツールもモデルも呼ばずに `InvalidToolApprovalError` を投げる（4.5 を満たす）。応答の欠けは、
  **承認された方を実行してから** `MissingToolResultsError` を投げる（4.4 に反する）。生成関数が SDK を呼ぶ前に、履歴の
  `tool-approval-request` のうち応答のまだ無い ID の集合と、渡された決定の ID の集合が等しいかを確かめる必要がある。
- **Evidence**: gap-analysis G-2。

### I-5 停止の判定と、投げられる停止（5.1〜5.8）

- **Question**: 6 つの停止理由を、SDK の何から決められるか。
- **Findings**:
  - `stoppedBy`: `"model"`（ツールを呼ばずに終えた）、`"stop-condition"`（停止条件のどれか。どれかは区別しない）、
    `"approval"`、`"tool-without-execute"`（段 5 のツールはすべて `execute` を持つので起きない）。
  - 最後のステップでモデルが答えを終えると、最大ステップ数に達していても `"model"`（前提「優先順位」と一致）。
  - 時間切れは `TimeoutError`、実行の途中の中断は `AbortError` が投げられる。どちらも `DOMException`
    （`instanceof DOMException` が真）。両方が設定され呼び出し側の合図が先に発火すると `AbortError`。
  - 開始時点で発火済みの合図は無視され、モデルが呼ばれる（5.6 は生成関数が先に `signal.aborted` を見て満たす）。
  - モデルの呼び出しの失敗は、再試行しない失敗で `APICallError`、再試行が尽きると `RetryError`（段 2 と同じ）。
  - 投げられた場合、`steps` と `totalUsage` は受け取れない。`generate()` の呼び出しごとの `onStepFinish` は、終わった
    ステップごとに呼ばれる（時間切れの途中のステップでは呼ばれない）。`onStepFinish` は `onStepEnd` の非推奨の別名で
    （`node_modules/ai/dist/index-D1zb0Eh5.d.ts` 6704〜6708 行、plan レビューの Codex の指摘）、設計は `onStepEnd` を使う。始まって
    失敗したステップは `onStepEnd` ではなく `onStepError` で終わる（同 4334 行）ので、`steps` は「終わったステップの数」になる。
- **Evidence**: gap-analysis G-4・G-5、実測 R1（`TimeoutError DOMException=true`、`AbortError DOMException=true`、
  合図と時間切れの両方で `AbortError`）、R4（1 ステップ目のあとに時間切れ → 呼び出しごとの `onStepFinish` は 1 回）。

### I-6 累積トークンの停止条件（5.3、前提「累積トークン」）

- **Question**: 累積トークンの上限をどう書き、報告のない usage をどう数えるか。
- **Findings**: `StopCondition` は `({ steps })` を受け取るので、各ステップの `usage.inputTokens` と `usage.outputTokens` を
  足して上限と比べる。報告のない値は `undefined` で来る（ステップの usage は `{ inputTokenDetails: {}, outputTokenDetails: {} }`）。
  `?? 0` で足せば前提どおり。停止条件はツールの実行のあとに評価されるので、上限を超えたステップの承認の要らないツールは実行
  済みになる（5.3 は「そのステップのあとに生成要求を送らない」なので合う）。
- **Evidence**: gap-analysis G-4、`node_modules/ai/docs/03-agents/04-loop-control.mdx`「Custom Stop Conditions」（`budgetExceeded`）。

### I-7 時間切れとツールの実行（5.4、10.5）

- **Question**: 時間切れのとき、実行中のツールはどうなり、テストを決定論的に書けるか。
- **Findings**: `timeout: { totalMs }` は、進行中の生成要求の `abortSignal` を発火させる。ツールの実行は打ち切られず、次の
  生成要求の前に `TimeoutError` になる（40 ms のツールと上限 100 ms で 126 ms）。したがって 5.4 の「それ以上のツールを実行
  せず」は「時間切れのあとに新しい生成要求を送らず、新しいツールを始めない」と読む（ADR-4）。テストは「生成要求の
  `abortSignal` が発火するまで返らないモック」と短い上限（50 ms）で書ける。合否はモックが返らないことで決まり、実時間の
  揺れで変わらない。単体の Node では SDK のタイマーがイベントループを生かさなかった（`setInterval` を置いて測った）。
  Vitest の中では、テストの Promise が待つので問題にならない見込み。偽のタイマーは使わない（SDK の内部のタイマーに効くかは
  確かめていない。使わないので確かめる必要もない）。
- **Evidence**: gap-analysis G-5、実測 R1。`node_modules/ai/docs/03-agents/07-workflow-agent.mdx` 816 行目（`ToolLoopAgent` は
  `timeout` の値を検査しない）。

### I-8 署名（`experimental_toolApprovalSecret`）（前提「呼び出し側の信頼」）

- **Question**: 改ざんされた履歴を SDK で拒否できるか。
- **Findings**: できる。秘密の値を設定すると、承認の要求に HMAC の `signature` が付き、入力の書き換えと偽の要求が
  `InvalidToolApprovalSignatureError` で拒否される。ただし名前が `experimental_` で、週次の更新で変わりうる。採らない（ADR-7）。
- **Evidence**: gap-analysis G-6、`node_modules/ai/docs/07-reference/05-ai-sdk-errors/ai-invalid-tool-approval-signature-error.mdx`。

### I-9 生成要求に入るもの（1.4〜1.6、7.2）

- **Question**: system 文、依頼文、ツール、ツール結果は生成要求のどこに入るか。
- **Findings**: `instructions` は `{ role: "system" }` 1 件、`prompt` は `{ role: "user", content: [{ type: "text", text }] }`
  として、この順に入る。`tools` はツール名の配列（`listTasks`、`addTask`、`deleteTask`）。ツール結果は `{ role: "tool" }` の
  `tool-result`（`output.type: "json"`）としてだけ入る。同じステップの複数の呼び出しは、`content` の順に承認の要求が並ぶ
  （`c1 listTasks`、`c2 deleteTask`、`c3 addTask` → 要求は `c2`、`c3` の順、実行は `listTasks` だけ）。
- **Evidence**: 実測 R8、R9、gap-analysis G-1。

## Existing patterns to reuse

| Pattern | Location | Why reuse |
|---------|----------|-----------|
| モデルの型 `ModelObject` と `server-only` | [basics.ts:5-9](../../src/lib/ai/basics.ts#L5-L9) | 段 2〜4 と同じ注入の形（1.1、1.7） |
| 呼び出しの失敗の 2 分類 `toCallFailedError` | [basics.ts:103-112](../../src/lib/ai/basics.ts#L103-L112) | 5.7 の 2 分類を段 2 と同じ規則で作る |
| タスクの形 `TASK_SCHEMA`・`Task` | [extract-task.ts:41-46](../../src/lib/ai/extract-task.ts#L41-L46) | 2.5 は段 4 と同じ規則を求める |
| 設定エラーの形（項目名と要件だけの文） | [basics.ts:46-54](../../src/lib/ai/basics.ts#L46-L54)、`ExtractConfigError` | 6.5 の項目名、値を含めない文 |
| 型の拒否 `@ts-expect-error` | [extract-task-contract.test.ts:52-105](../../tests/unit/extract-task-contract.test.ts#L52-L105) | 1.3 |
| `server-only` の子プロセスでの確認 | [extract-task-contract.test.ts:135-170](../../tests/unit/extract-task-contract.test.ts#L135-L170) | 1.7 |
| 走査（一覧、除外、行番号、fixture、届き方） | [forbidden-apis.test.ts](../../tests/unit/forbidden-apis.test.ts) | 8.1〜8.4（ADR-9 で共有の補助へ移す） |
| スクリプトの静的な検査と mise タスクの検査 | [extract-task-script.test.ts:651-829](../../tests/unit/extract-task-script.test.ts#L651-L829) | 9.2、9.5〜9.10 |
| 接続できない・モデルが無いの説明 | [scripts/extract-task.ts:32-58](../../scripts/extract-task.ts#L32-L58) | 9.7 |
| 漏えいの検査はエラーの全体を調べる | [.sdd/patterns/leak-check-inspects-the-whole-error.md](../../.sdd/patterns/leak-check-inspects-the-whole-error.md) | 10.8（段 4 act.md Next Actions 6） |
| 1 秒の NFR を `describe` の `timeout` で強制 | 段 4 ADR-10 | NFR のテストの実行時間 |

## External dependencies

| Dependency | Version | Purpose | Verified |
|------------|---------|---------|----------|
| `ai` | 7.0.183（導入済み） | `ToolLoopAgent`、`tool`、`isStepCount`、`toolApproval`、`APICallError`、`RetryError` | ✅ G-1〜G-6、I-1〜I-9 |
| `ai/test` | 同上 | `MockLanguageModelV4` でツール呼び出しを返す | ✅ G-1 |
| `zod` | 4.6.7（導入済み） | ツールの入力スキーマ | ✅ G-3 |
| `node:readline/promises` | Node 26 の標準 | スクリプトの y/n | 実装時に確かめる（R-1） |

新しい第三者依存は無い（12.1）。

## Architecture decisions

### ADR-1: `agent.ts` と `task-store.ts` の 2 つの新しいモジュール（gap-analysis の方針 H）

- **Context**: 憲章 原則 6 は `createGuardedAgent` を `src/lib/ai/agent.ts` に置くと定める。ストアは AI を呼ばない純粋な
  入れ物で、スクリプトとテストが直接作る。承認の規則は「エージェントのモジュールのコードだけ」が決める（3.7）。
- **Decision**: `src/lib/ai/task-store.ts` に `createTaskStore` と型を置く（`server-only` も AI も import しない）。
  `src/lib/ai/agent.ts` に、ツール 3 つの定義、承認の規則、停止条件、結果の変換、`createGuardedAgent` を置く。
  ツールの定義を `agent.ts` に置くのは、ツールと承認の規則を 1 か所で読めるようにするため。
- **Alternatives**: ストアも `agent.ts` に置く（1 ファイルが大きくなり、ストアだけのテストが AI のモジュールを読む）。
  ツールを `tools.ts` に分ける（承認の規則とツールが別のファイルになり、3.7 の「1 か所」が読みにくい）。
- **Consequences**: `agent.ts` は `server-only`、`ai`、`zod`、`./basics.ts`、`./extract-task.ts`、`./task-store.ts` だけを
  import する。契約テストがこの一覧を固定する。

### ADR-2: ガード付きエージェントは `start` と `resume` の 2 つのメソッドを持つ（gap-analysis C1 の b）

- **Context**: 4.4（応答の欠け）を SDK は満たさない（I-4）。呼び出し側に生の履歴を組ませると、組み立ての誤りも起きる。
- **Decision**: `start(request, options?)` と `resume(previous, decisions, options?)`。`previous` は前回の承認待ちの結果、
  `decisions` は承認 ID から `"approve" | "deny"` への対応。`resume` は SDK を呼ぶ前に、`previous.history` の最後の
  assistant メッセージにある `tool-approval-request` の ID の集合（I-1）と、`decisions` の鍵の集合を比べる。欠けがあれば
  `field: "decisions"` と欠けた ID を持つ設定エラー、履歴にない ID があれば同じ項目とその ID を持つ設定エラーで reject する
  （4.4、4.5）。等しいときだけ、`role: "tool"` のメッセージに応答を並べて SDK に渡す。SDK の `InvalidToolApprovalError` は
  二重の防御として同じ設定エラーに変える。
- **Alternatives**: 生の履歴と応答のメッセージを呼び出し側が組む（gap-analysis C1 の a）。SDK の書き方をそのまま見せられるが、
  4.4 の検査を呼び出し側の組み方に依存させる。
- **Consequences**: 学習者は SDK の `tool-approval-response` を直接書かない。解説の「読む」で、`resume` が組むメッセージの形を
  示す（11.2）。

### ADR-3: 停止の分類は「開始前の中断の確認 → SDK → 結果か例外の分類」

- **Context**: I-5、I-6。SDK は 5.6 を満たさず、`step-limit` と `token-budget` を区別せず、投げられる停止でステップ数と
  usage を失う。
- **Decision**: 1 回の実行ごとに、終わったステップの数とその累積トークンを数える記録を作り、`generate()` の呼び出しごとの
  `onStepEnd` で更新する（非推奨の `onStepFinish` は使わない。plan レビュー）。例外で終わった実行の `steps` と `usage` は、
  そこまでに終わったステップの分だけになる。順序:
  1. `abortSignal?.aborted` なら、SDK を呼ばずに `aborted`（ステップ 0、トークン 0）。
  2. `stopWhen: [isStepCount(maxSteps), 累積トークンの停止条件]`、`timeout: { totalMs: timeoutMs }`、`abortSignal` を渡して
     `generate()`。
  3. 戻ったとき: `stoppedBy` が `"approval"` なら承認待ちの結果。`"model"` なら `completed`。`"stop-condition"` なら、記録した
     累積トークンが上限以上で `token-budget`、そうでなければ `step-limit`。`"tool-without-execute"` は起きないが、型の網羅の
     ために `error`（`not-retryable`、試行 1）として扱う。
  4. 投げられたとき: 呼び出し側の合図が発火していれば `aborted`、そうでなく `DOMException` の `name` が `"TimeoutError"` なら
     `timeout`、SDK の `InvalidToolApprovalError` なら設定エラー（ADR-2）、それ以外は `toCallFailedError` で 2 分類した
     `error`。
- **Alternatives**: SDK の例外の名前だけで `aborted` と `timeout` を分ける（呼び出し側の合図が先でも、時間切れと同時なら
  名前が揺れうる。呼び出し側の `signal.aborted` を先に見る方が確か）。
- **Consequences**: 優先順位は前提どおり `aborted` → `timeout` → `error` → `token-budget` → `step-limit`。`DOMException` の
  `name` を見るのは SDK の型ではなく Web 標準の名前なので、週次の更新に強い。テストが 6 つの理由と組み合わせを固定する。

### ADR-4: 5.4 の「それ以上のツールを実行せず」の読み方

- **Context**: I-7。時間切れはツールの実行を打ち切らない。
- **Decision**: 「時間切れのあとに新しい生成要求を送らず、新しいツールを始めない」と読む。実行中のツールの打ち切りは求めない
  （段 5 のツールはメモリの中で即座に終わる）。spec の Clarifications に plan の解釈として記録し、design の承認で確定する。
- **Consequences**: テストは「時間切れのあとに生成要求が増えない」「ストアが変わらない」で検証する。

### ADR-5: 停止の結果の `error` は理由・試行回数・HTTP の状態だけを持つ（gap-analysis C8）

- **Context**: 5.7 は 2 分類を求め、5.10 は SDK のエラーの値を結果に入れることを禁じる。9.7 のスクリプトは「接続できない」を
  見分ける必要がある（段 4 は `cause` の `APICallError.statusCode` を見た）。
- **Decision**: `error` の停止の結果は `failure: { reason: CallFailureReason; attempts: number; statusCode: number | undefined }`
  を持つ。`toCallFailedError` の結果から `reason` と `attempts` を、その `cause` が `APICallError` なら `statusCode` を取り出し、
  `CallFailedError` そのものは結果に入れない。`statusCode` が `undefined` なら応答が無かった（接続できない）。
- **Alternatives**: `CallFailedError` をそのまま入れる（`cause` に `requestBodyValues` が残り、5.10・5.11 に反する）。
- **Consequences**: spec 5.7 の「2 分類」に、試行回数と HTTP の状態を足す。spec への追記として記録する。

### ADR-6: 履歴は「その実行に渡したメッセージ + `responseMessages`」

- **Context**: I-2。承認待ちの結果は、次の再開に渡す履歴を持つ（3.6）。
- **Decision**: `start` の履歴は `[{ role: "user", content: request }, ...responseMessages]`。`resume` の履歴は
  `[...previous.history, 承認の応答の tool メッセージ, ...responseMessages]`。型は `ai` の `ModelMessage` の読み取り専用の配列。
- **Consequences**: 2 回続けて承認する筋書きのテストが、この組み方を SDK が受け付けることを固定する（I-2 の未確認）。
  受け付けなければ、実装の最初のタスクでこの ADR を改める。

### ADR-7: 承認の署名（`experimental_toolApprovalSecret`）は採らない（gap-analysis C5 の a）

- **Context**: I-8。署名は改ざんされた履歴を拒否できるが、`experimental_` の API で、spec の前提は「呼び出し側はサーバーの
  コードで、履歴の中身全体の改ざんは扱わない」。
- **Decision**: 採らない。解説の「次に学ぶこと」で、ブラウザに履歴を預ける形（チャット画面での承認）では署名が要ることと
  SDK の文書へのリンクを示す（11.6）。
- **Alternatives**: 採る（秘密の値はプロセスごとのランダムな値で足りる）。週次の更新で名前が変わる危険と、入門段で扱う概念が
  増えることを避ける。
- **Consequences**: 偽の要求と承認を両方書いた履歴は SDK が実行する（G-2）。spec の前提が対象外と明記している。

### ADR-8: 上限の項目名・既定値・天井と設定エラー

- **Context**: Clarifications（上限）、6.1〜6.7、NFR「既定の上限の安全性」。SDK の `isStepCount` の既定は 20。
- **Decision**: 項目は `maxSteps`、`maxTotalTokens`、`timeoutMs`。

  | 項目 | 既定値 | 天井 | 根拠 |
  |------|--------|------|------|
  | `maxSteps` | 8 | 20 | 一覧・追加・削除・答えで 4〜5 ステップ。天井は SDK の既定 |
  | `maxTotalTokens` | 20 000 | 100 000 | ツール定義と履歴で 1 ステップ 1〜2 千トークンの見込み |
  | `timeoutMs` | 120 000 | 300 000 | 手元の CPU で 1 ステップ十数秒の見込み。天井 5 分で「数分」 |

  数値は見込みで、手動の確認（R-1）で実測して research.md に記録する。`createGuardedAgent` は同期的に検査し、最初に不正な
  項目で `AgentConfigError`（`field` と、値を含まない要件の文）を投げる。`AgentConfigError` の `field` は
  `"maxSteps" | "maxTotalTokens" | "timeoutMs" | "decisions"`。`decisions` のときだけ、対象の承認 ID の配列を持つ。
- **Consequences**: 停止条件を外す手段は型にも実行時にも無い（6.6）。テストは天井と既定値を定数から読み、数値を書かない。

### ADR-9: 走査は共有の補助に移し、段 5 の走査テストを新しく置く（gap-analysis C7 の a、段 4 act.md Next Actions 5）

- **Context**: 段 4 の走査関数は `forbidden-apis.test.ts` の中にあり、パターンが固定。
- **Decision**: 一覧・除外・行番号つきの検出を `tests/unit/helpers/repo-scan.ts` に移し、パターンを引数にする。段 4 の
  `forbidden-apis.test.ts` はその補助を使うように書き換える（期待値は変えない）。段 5 は `tests/unit/agent-scans.test.ts` と
  fixture `tests/fixtures/agent-scans/uses-forbidden-agent-code.txt` を置く。パターンは `\bnew\s+ToolLoopAgent\b`、
  `\beval\s*\(`、`\bnew\s+Function\b`（コメントの中も当たる。単語の境界で `evaluate(` や `retrieval(` に当たらない）。
  `new ToolLoopAgent` は `src/lib/ai/agent.ts` だけを許し、そのファイルにちょうど 1 件あることも同じテストで確かめる（8.5）。
  一覧は `readdirSync` のまま（`git ls-files` にすると、まだ追跡していない新しいファイルを見落とす。走査する 3 つの
  ディレクトリに git が無視するファイルは無い）。段 4 の LOW（コメントの対照が `.txt` にしか無い）は、段 5 の fixture にも
  行コメント・行末のコメント・ブロックコメントの行を置き、同じ形で閉じる。
- **Alternatives**: 段 4 のテストに段 5 のパターンを足す（1 ファイルに 2 段の責務）。段 5 のテストに同じ関数を写す（二重の定義）。
- **Consequences**: 段 4 のテストファイルを触る。期待値を変えないので、書き換えの前後で同じテストが通ることが回帰の証拠になる。

### ADR-10: エージェントスクリプトは `scripts/task-agent.ts`、mise タスクは `agent`、承認の往復は `scripts/agent-session.ts`

- **Context**: 9.1〜9.10。y/n の解釈（9.3）と端末でないときの扱い（9.4）は、静的な検査より関数のテストで確かめたい。
  エージェントの再開は実行ごとに上限があるが、承認を何度も繰り返すと実行の回数には上限が無い。
- **Decision**: `scripts/agent-session.ts` に、答えの解釈（`y` / `yes`、大文字・小文字を問わない、前後の空白は除く）、承認の
  問いの文（ツール名と検証済みの入力。端末の制御文字 `\p{Cc}` を除く）、`start` → 承認待ちなら問う → `resume` の繰り返しと
  表示と終了コードを、エージェント・問い・端末かどうか・出力を引数で受け取る関数 `runAgentSession` として置き、偽の依存で
  ユニットテストする（plan レビューの Codex の指摘: 文字列の検査だけでは振る舞いを壊す変更が通る）。`scripts/task-agent.ts` は、
  依頼文と最初のタスクの定数、`createOllamaModel()`、`readline` と `process.stdin.isTTY` と `console` の配線だけを持つ。繰り返しは最大 5 回（`MAX_APPROVAL_ROUNDS`）で、超えたら標準エラーに伝えて終了コード 1 で
  終わる。標準入力が端末でないとき（`process.stdin.isTTY` が真でない）は尋ねずにすべて拒否し、標準エラーに伝える。
  `mise.toml` の `agent` タスクは `node --conditions=react-server scripts/task-agent.ts`。
- **Alternatives**: すべてを 1 ファイルにして静的な検査だけで確かめる（段 4 の形。y/n の解釈を文字列の検査で確かめるのは脆い）。
- **Consequences**: spec 9.1 の「停止の結果を得るまで繰り返す」に、繰り返しの上限を足す（spec への追記）。`scripts/` に
  実行しないモジュールが 1 つ増える。`agent-session.ts` は型だけを `import type` で読み、実行時に AI もモデルも import しない。

### ADR-11: 時間の停止のテストは「合図まで返らないモック」と短い実時間の上限（I-7）

- **Decision**: `timeout` のテストは、生成要求の `abortSignal` が発火するまで返らないモックと `timeoutMs: 50`。`aborted` の
  テストは、同じモックと、テストが発火させる `AbortController`（途中）と、開始前に発火済みの合図。偽のタイマーは使わない。
  1 件 1 秒の上限は `describe` の `timeout: 1000` で強制する（段 4 ADR-10）。
- **Consequences**: 合否はモックが返らないことで決まり、実時間の揺れで変わらない（10.5）。

### ADR-12: ツールの結果の形とストアの ID

- **Decision**: `listTasks` → `{ tasks: StoredTask[] }`、`addTask` → `{ added: StoredTask }`、`deleteTask` → 見つかれば
  `{ deleted: id }`、無ければ `{ notFound: id }`（2.4）。ストアの ID は `task-1`、`task-2` … の連番で、除いた ID は使い直さない
  （2.7）。`list()` は内部の配列の写しを返す。拒否の文は `"The user did not approve this tool call. Do not call it again."`
  （英語、D6、4.7）。承認の応答には `reason` を付けない（I-3）。
- **Consequences**: テストは ID を予測できる。モデルへのツール結果に、呼び出し側の文字列は入らない。

## Risks & open questions

- ⚠️ SDK の `stoppedBy` と `DOMException` の名前への依存 — mitigation: 6 つの理由のテストが週次の更新で落ちて知らせる。
- ⚠️ ADR-6 の履歴の組み方を SDK が受け付けない可能性（I-2 の未確認） — mitigation: 実装の最初のタスクで、2 回続けて承認する
  テストを先に書く。
- ⚠️ 既定値と天井は見込み（ADR-8） — mitigation: 手動の確認（R-1）で Ollama の実測を記録し、外れていれば数値を改める。
- ⚠️ 小さなローカルモデルがツールを正しく呼ばない — mitigation: 合否はモックのテストで決め、手動の確認は記録だけにする。
- ✅ `node:readline/promises` の問いが、端末でないときに止まらないか — 止まらない（R-1 の (e)）。端末での Ctrl-D は R-1 の「見つけたこと」。

## R-1 手動の確認（タスク 5、2026-12-03）

- 環境: HEAD `faf372e`、Node v26.13.1、Ollama.app（`ollama serve`）、モデルは allowlist の `ollama` の 1 件（取得済み）。前提は
  `curl http://localhost:11434/api/tags`（モデルが一覧にあること）と `pgrep -x ollama` で確かめた。各確認はスクラッチの
  `t5/*.sh` で行い、前提が成り立たない側では `ABORT`（終了コード 3）で本体を走らせない。
- 端末の再現: 承認の問いは `process.stdin.isTTY` が真のときだけ出るので、(a) は Python の `pty` で疑似端末を作り、出力に
  `[y/N]` が現れたときだけ答えを 1 行書く小さな駆動スクリプトで動かした（入力を閉じない）。
- (a) 承認の往復（9.1、9.3、9.5）: 4 回走らせた。依頼文は固定（追加 1 件と、済んだタスクの削除）。
  - 1 回目（`y`）: `addTask {"title":"Write the report","priority":"high","dueDate":null}` を承認 → `stopReason: completed`、
    `steps: 1`、入力 210 / 出力 65、一覧は `task-1`（既存）と `task-2  high  no due date  Write the report`。終了コード 0、3.6 秒。
  - 2 回目（`n`）: `addTask` を拒否 → `completed`、`steps: 1`、入力 300 / 出力 49、一覧は `task-1` だけ。終了コード 0、3.3 秒。
  - 3・4 回目（`n` → `y`）: `addTask` を拒否したあと、再開した実行で `deleteTask` を求め、それを承認した。モデルが渡した ID は
    `"done"` と `"(ID of the already done task)"` で、どちらも存在しないので一覧は変わらない（`notFound`、ADR-12）。`completed`、
    `steps: 1`、合計 276 / 291 トークン、終了コード 0、3.5 / 3.7 秒。
  - 表示のステップ数と累積トークンは、最後に再開した実行の分だけ（Clarifications の「その実行で終わったステップの分だけ」の
    とおり）。小さなモデルは一覧を見ずに ID を推測した（Risks の「ツールを正しく呼ばない」。合否はモックのテストで決める）。
- (b) 標準入力が端末でない（9.4）: `mise run agent < /dev/null` を 2 回。標準エラーに
  `Standard input is not a terminal: denied 1 pending call(s) without asking.`（2 回目は `2 pending call(s)`）、問いは出ない。
  `completed`、`steps: 2`、合計 599 / 611 トークン、一覧は `task-1` だけ、終了コード 0、3 / 2 秒。
- (c) Ollama が止まっている（9.7、NFR の 15 秒）: 前提を確かめる行は `pgrep -x ollama` が空、`curl http://localhost:11434/api/tags`
  の終了コード 7（接続できない）。Ollama.app はユーザーが手で終了した（AppleScript の `quit` は `User canceled (-128)` で
  拒まれたため）。`mise run agent < /dev/null` は経過 **7 秒**（15 秒以内）、終了コード **1**。標準出力は `stopReason: error`、
  `steps: 0`、トークン 0、一覧は `task-1`。標準エラーは次の 4 行（mise の行を除く）。
  ```
  Stopped: error
  Could not connect to Ollama.
  Start it (open the Ollama app, or run `ollama serve`), then pull the model:
    ollama pull <allowlist の ollama のモデル ID>
  ```
  4 行目は実際には allowlist の `ollama` のモデル ID を含む完全な `ollama pull` コマンドで（`task-agent.ts` が `OLLAMA_MODEL_ID` から
  組む `pullCommand` と一致）、ここでは `check:model-ids` の規則に合わせて ID を伏せた。
  確認後に `open -a Ollama` で起動し直し、2 秒で `/api/tags` が応答した。
- (d) 既定値と天井（ADR-8）: 観測した 1 回の実行は最大 2 ステップ、最大 616 トークン、最長 3.7 秒（起動を含む全体）。既定値
  `maxSteps` 8、`maxTotalTokens` 20 000、`timeoutMs` 120 000 のどれにも届かず、`step-limit`・`token-budget`・`timeout` の停止は
  起きなかった。見込み（1 ステップ 1〜2 千トークン、十数秒）より小さいが、既定値は安全側の上限なので改めない。天井
  （`maxSteps` 20、`maxTotalTokens` 100 000、`timeoutMs` 300 000）は既定値より大きく、観測値は既定値にも届かないので、天井も
  改めない。
- (e) `readline/promises` が端末でないときに止まらないか（Risks の ❓）: 止まらない。`< /dev/null` と
  `printf 'y\n' |`（パイプ。`denied 1 pending call(s)` が 2 回出て `completed`、終了コード 0、3 秒）のどちらでも、問いは呼ばれず
  入力の終わりで待ち続けない。
- **見つけたこと（9.3 との不一致、タスク 5 の境界の外）**: 端末で問いに **Ctrl-D**（入力の終わり）を打つと、
  `terminal.question()` が `AbortError: Aborted with Ctrl+D`（`ABORT_ERR`）で拒否され、`runAgentSession` もスクリプトも捕まえない
  ので、スタックトレースを出して終了コード 1 で落ちる（停止の表示も一覧も出ない）。疑似端末で `\x04` を送って再現した（5.8 秒）。
  最初の試し（`script` に答えをまとめて流した）では、問いより先に届いた行を readline が捨て、入力の終わりで閉じたあとに
  `question()` が `ERR_USE_AFTER_CLOSE` で落ちた（同じ原因の別の形）。9.3 は「`y` / `yes` 以外はすべて拒否」なので、
  タスクの境界の外なのでユーザーの判断に上げ、ユーザーの判断（2026-12-03）でタスク 4.3 を足して直した。`agent-session.ts` の
  `decide` が、`ask` の `ABORT_ERR` と `ERR_USE_AFTER_CLOSE` の拒否をその呼び出しの拒否にし、標準エラーに
  `The input ended at the question: the call is denied.` を出して往復を続ける（ほかの拒否はそのまま投げる）。直したあと、疑似端末で
  Ctrl-D を送る実行を 2 回行い、どちらも上の 1 行を出して `completed`、終了コード 0（6.2 / 3.5 秒）で終わった。
- 日付: 2026-12-03。ログはスクラッチの `t5/` にある。
