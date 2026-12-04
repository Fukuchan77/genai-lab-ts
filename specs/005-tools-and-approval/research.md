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

## R-2 RED と GREEN（タスク 8.1、2026-12-03）

各 major タスクの Implementation Notes（`tasks.md`）と `pdca/do.md` にある RED の失敗のメッセージ（10.11）と、いまの木
（HEAD `e9efc95`）で GREEN を確かめたコマンド。GREEN の件数は 2026-12-03 にこのタスクで走らせ直した値で、当時の件数
（Notes と do.md に書いたもの）とは、後のタスクが同じファイルへ足した分だけ増えている。

| タスク | RED の失敗のメッセージ | GREEN のコマンドと結果 |
|--------|------------------------|------------------------|
| 1.1 走査を共有の補助へ | 補助が無い状態で `forbidden-apis.test.ts` が import の失敗で落ちる: `Cannot find module './helpers/repo-scan.ts'` | `pnpm exec vitest run tests/unit/forbidden-apis.test.ts` → 1 file、4 passed（テストの名前と期待値は書き換えの前と同じ） |
| 1.2 段 5 の走査と fixture | 語を含まない fixture で、3 つの走査の fixture の検査が `expected [] to deeply equal [ { …(3) }, … ]`（読み込みの ENOENT ではなく、`Finding` の配列の不一致） | `pnpm exec vitest run tests/unit/agent-scans.test.ts` → 1 file、10 passed |
| 2 タスクストア | `Cannot find package '@/lib/ai/task-store'`（モジュールが無い） | `pnpm exec vitest run tests/unit/task-store.test.ts` → 1 file、20 passed |
| 3.1 型・上限の検証・契約 | 2 つの新しいテストファイルとも `Cannot find package '@/lib/ai/agent'`（0 件を収集） | `pnpm exec vitest run tests/unit/agent-contract.test.ts tests/unit/agent-stop.test.ts` → 2 files、133 passed（27 + 106。3.1 の時点は 26 + 61）と、`mise run typecheck`（`@ts-expect-error` の検査）が緑 |
| 3.2 ツール 3 つと承認の規則 | 新しいファイルが 3.1 の仮の実装に対して 33 件中 20 件失敗（system 文が無い、`not implemented`、`onStepEnd` が無い） | `pnpm exec vitest run tests/unit/agent-approval.test.ts` → 1 file、44 passed（3.2 の時点は 34 件。3.3 が 10 件足した現在の総数） |
| 3.3 `resume` の事前検査と再開 | `resume` のテスト 7 件が先に失敗（`not implemented: resume` と `AgentConfigError` の検査）。2.2〜2.4 のストア書き込みの検査は 3.2 でツールができていたので最初から緑で、PROVE の変異（ストアの書き込みを飛ばす）で落ちることを確かめた。2 回続けて承認する筋書き (f) も最初の GREEN で通り、ADR-6 の履歴の組み方を SDK が受け付けた証拠（I-2）になった | 同じ（44 passed） |
| 3.4 6 つの停止理由と優先順位 | `agent-stop.test.ts` の停止の 28 件（token-budget で要求が 8 回、`TimeoutError`・`AI_APICallError`・`AI_RetryError` が投げられたまま、開始前に発火済みでも要求が 1 回、途中の中断が 1 秒のテストの時間まで返らない）と、`agent-contract.test.ts` の 1 件（`toCallFailedError` が型だけの import）。2 件は目印の取り違えというテストの誤りで失敗し、直した | `pnpm exec vitest run tests/unit/agent-stop.test.ts tests/unit/agent-contract.test.ts tests/unit/agent-approval.test.ts` → 3 files、177 passed（106 + 27 + 44） |
| 4.1 承認の往復 | `Cannot find module '../../scripts/agent-session.ts'`。振る舞いを持たない仮の実装では 48 件中 33 件が自分の assertion で失敗 | `pnpm exec vitest run tests/unit/agent-session.test.ts` → 1 file、51 passed（4.1 の時点は 48 件。4.3 が 3 件足した） |
| 4.2 スクリプトと mise タスク | `agent-script.test.ts` を先に書き、14 件中 9 件が失敗（`scripts/task-agent.ts` の ENOENT、`mise.toml` に `agent` タスクが無い）。残る 5 件は最初から満たされていた否定の検査 | `pnpm exec vitest run tests/unit/agent-script.test.ts` → 1 file、14 passed |
| 4.3 入力が終わったとき（Ctrl-D）は拒否 | `agent-session.test.ts` に足した 3 件のうち 2 件が失敗（`2 failed \| 49 passed`）。3 件目（`EIO` の拒否はそのまま reject）は最初から緑で、「すべての拒否を捕まえる」変異（R-3 の S5c・S6d）で落ちる、過剰に捕まえないための検査 | `pnpm exec vitest run tests/unit/agent-session.test.ts` → 1 file、51 passed |
| 5 Ollama での手動の確認 | N/A（コードもテストも変えない手動の確認）。PROVE に当たるのは、前提が成り立たない側で `ABORT`（終了コード 3）になることと、前提を確かめる行（R-1）。Ctrl-D の不一致がタスク 4.3 になった | R-1 の (a)〜(e) と、4.3 のあとの疑似端末での 2 回の確認 |
| 6 解説、7.1 `AGENTS.md`・`README.md`、7.2 steering | この木にはまだ無い（同じ波の別のワーカーが書く）。散文のタスクで、新しいテストを足さない。RED と GREEN の記録はタスク 8.2 の R-4 で確かめる | — |
| 8.1 非空虚（初回） | このタスクはテストを足さない（テストのファイルは境界の外）。RED に当たるのは、下の R-3 の変異のそれぞれが失敗すること。生き残りのうち、テストで閉じる必要があるもの（15 件）は C-1〜C-8 としてユーザーに上げた。C-0（既定値と天井の数値の固定）は任意の提案で、(b) の A6d〜A7c が対象。必要なテストの件数に含めず、ユーザーの判断（2026-12-04）で採らなかった | R-3 のとおり。変異のない木で、上の 8 ファイルの合計 276 件（`forbidden-apis` 4、`agent-scans` 10、`task-store` 20、`agent-contract` 27、`agent-stop` 106、`agent-approval` 44、`agent-session` 51、`agent-script` 14）が全件 GREEN |
| 9.1 エージェントの生き残りの変異を閉じる | 実装を変えないので、足した 17 件（`agent-approval` 11、`agent-stop` 6）は変異のない木で最初から通る。RED は R-3 の変異で作った。A95・A95c・A20b・A55・A55b・A98・A95b・A82c を 1 件ずつ `agent.ts` に入れ、足したテストが落ちた。例: A95 は `the call was not approved, so it did not run: expected 1 to be +0`、A82c は `expected Set{ 1554 } to deeply equal Set{ 777 }` | `pnpm exec vitest run tests/unit/agent-approval.test.ts tests/unit/agent-stop.test.ts` → 2 files、167 passed（55 + 112） |
| 9.2 ストア・スクリプト・走査の生き残りの変異を閉じる | 実装を変えないので、足した 11 件（`task-store` 2、`agent-script` 2、`agent-session` 4、`agent-scans` 3）は最初から通る。RED は R-3 の変異（T6・T7b・W10・W12・S14e・S22b・S23・R2・R3・R7・R7b・R10・R13・R18）と、`mise.toml` の M1〜M9 で作った。M1〜M9 は、既存の 9.9・9.10 のテストが落ちるので、テストは足していない。例: T7b は `the caller cannot choose the ID: expected 'evil' to be 'task-1'` | `pnpm exec vitest run tests/unit/task-store.test.ts tests/unit/agent-script.test.ts tests/unit/agent-session.test.ts tests/unit/agent-scans.test.ts` → 4 files、106 passed（22 + 16 + 55 + 13） |
| 9.3 解説・steering・`AGENTS.md`・`README.md` | 散文のタスクで、新しいテストを足さない。課題 1 の変異は 9.3 では入れ直せなかった（R-3 の「限界と注意」） | `pnpm exec vitest run tests/unit/docs-structure.test.ts` → 1 file、18 passed |
| 9.4 R-2・R-3 の更新（このタスク） | 記録だけで、テストも実装も変えない | R-3 の「9.4 の更新」のとおり |


9.1〜9.3 の行は、2026-12-04 に HEAD `e683fed` で走らせ直した件数。上の行（1.1〜8.1）の件数は 8.1 の時点のままで、9.1・9.2 が足した分
（`agent-approval` 44→55、`agent-stop` 106→112、`task-store` 20→22、`agent-script` 14→16、`agent-session` 51→55、`agent-scans` 10→13）だけ、
いまの木では増えている。8.1 の行の 8 ファイル 276 件は、いまの木では 304 件（`forbidden-apis` 4、`agent-scans` 13、`task-store` 22、
`agent-contract` 27、`agent-stop` 112、`agent-approval` 55、`agent-session` 55、`agent-script` 16）で、全件 GREEN。

## R-3 非空虚（変異、タスク 8.1、2026-12-03。9.4 で 2026-12-04 に直した）

### 9.4 の更新（2026-12-04）

タスク 9.1・9.2 が、8.1 で生き残った変異をテストで閉じた。この節は、その結果を 8.1 の記録に重ねる。下の「変異の結果」の表は 8.1 の
初回の記録として残し、閉じた変異の行の結果欄には「初回、9.x で閉じた」と印を付けた。

- 方法。9.1・9.2 のワーカーが、足したテストが入った木で、R-3 の該当の変異を 1 件ずつ一時的に入れ直した。実装は変えないので、足した
  テストは変異のない木では最初から通り、RED は変異でだけ作れる。変異のたびに、足したテストが落ちること（テストの名前とメッセージ）を
  確かめ、ファイルを戻した（9.1 は `agent.ts`、9.2 は `task-store.ts`・`task-agent.ts`・`agent-session.ts`・`repo-scan.ts`・`mise.toml`）。
  戻ったことは、9.1〜9.3 の前（`23f1d17`）から `e683fed` までの差分に、`src/`・`scripts/`・`tests/unit/helpers/`・`mise.toml` の変更が無いこと
  （変わったのは 6 つのテストのファイルと、解説・steering・`AGENTS.md`・`README.md` だけ）で確かめた。
  9.4 は 9.1・9.2 の報告を写したもので、9.4 では変異を入れ直していない。
- 結果。279 件のうち、単体で失敗 **242** 件（初回 220 + 閉じた 22）、tsc で失敗 11 件、生き残り **26** 件（初回 48 - 22）。生き残り 26 件は、
  (b) 等価・二重の防御・設計どおり **23** 件、(c) テストで閉じる必要があるもの **0** 件、(d) 開いた注（契約が決まっていない。ユーザーの判断が
  要る）**3** 件（T8・S28・A106）。
- (c) の 22 件は、初回の 15 件（C-1〜C-8）と、Codex のウェーブ 7 のレビューで (b) の根拠が足りないとされた 7 件（A82c・R10・R18・A95b・R7・R7b・
  W12）。9.1 が 8 件、9.2 が 14 件を閉じた。内訳と、落ちたテストとメッセージは、下の「(c) 9.1・9.2 のテストで閉じた変異」にある。
- 足した変異（279 件に含めない）。9.1・9.2 が足した 8 件（A82d、T7c、T7d、W24、S14e-404、S22b-resume、R13b、S23b）と、`mise.toml` の
  M1〜M9 の 9 件。全件が、足したテストか既存の 9.9・9.10 のテストで落ちた。W24 は 9.2 の報告では `W13` と呼ばれたが、R-3 の W13（質問に必ず `y` と
  答える）とは別の変異（最後の一覧を読むストアを、エージェントの使うストアとは別にする）なので、W24 とした。
- 9.9・9.10 の非空虚は、`mise.toml` の M1〜M9 で確かめた（下の「`mise.toml` の変異」）。
- 足したテストは 28 件（9.1 が 17 件、9.2 が 11 件）。いちばん遅い 1 件は、9.1 の報告で 1.4 ms、9.2 の報告で 3.7 ms。A82c の 4 件は、実時間を待たず、
  偽のタイマーも使わない（下の「A82c の観測の方法」）。

### 方法

- 起点は HEAD `e9efc95`（このタスクの worktree、ブランチ `fleet/005-tools-and-approval/8.1`）。変異は scratchpad の
  `harness.py`（コミットしない）が 1 件ずつ行った。1 か所以上の文字列を完全一致で置き換え（出現がちょうど 1 回でなければ
  中止）、段階に分けて検査し、`finally` でファイルをバイト単位で戻して sha256 を元と比べた。全件で戻り、最後の
  `git diff --stat` は空（変わったのは research.md だけ）。
- 検査の段階。最初に失敗した段階で止める。① 狭い単体テスト（変異したファイルを読むテストファイルだけを
  `pnpm exec vitest run <ファイル>`）。② `pnpm exec tsc --noEmit`（`mise run typecheck` の 2 つ目のコマンド。`@ts-expect-error`
  と `expectTypeOf` と `erasableSyntaxOnly`・`verbatimModuleSyntax` の検査）。③ `pnpm exec biome check <変異したファイル>`。
  ④ 全体の `pnpm exec vitest run`。**単体で失敗（①）と tsc で失敗（②、型の主張）が kill**。①〜④ がすべて緑なら生き残り。
- 狭い単体テストの範囲。`agent.ts` は `agent-contract`・`agent-stop`・`agent-approval`、`task-store.ts` は `task-store`・
  `agent-contract`、`agent-session.ts` は `agent-session`・`agent-script`、`task-agent.ts` は `agent-script`、`repo-scan.ts` は
  `agent-scans`・`forbidden-apis`・`agent-contract`。
- シーム（tasks.md 8.1）: `agent.ts`・`task-store.ts` の変異（1 回目、155 件）とそれ以外（2 回目、117 件）に分けて走らせ、
  そのあとに書き直しと control と走査（3 回目）を足した。3 回の実行時間は合計約 23 分。
- 書き直した変異。最初の版が、主張の検査ではなく、変異そのものの型エラー・書式・import の並びで落ちた 8 件（T7、K1、A42、
  A43、A43b、A56、A78b、S22）は、表から外し、型と書式を保った書き直し（T7b、K2、A42c、A43c、A43d、A56c、A78c、S22b）に
  置き換えた。A42 と A56 の最初の版は biome だけが失敗し、書き直した版は全体の vitest まで緑。S5d・S15l・S23・W12・R8・R18 は
  最初の走査で biome が書式・未使用・import の並びを指摘したので、biome を外して走らせ直し、全体の vitest まで緑だった
  （表の「生き残り」の注）。型の変異（AT1〜AT7）は、tsc のエラーの出たファイルを記録するために走らせ直した。
- 変異は **279 件**（control の 5 件を除く）で、人が選んだ。8.1 の初回の結果は、**単体で失敗 220 件、tsc で失敗
  11 件、生き残り 48 件**。生き残りのうち、等価・二重の防御・設計どおりが **33 件（(b)）**、
  テストで閉じる必要があるのが **15 件（(c)、C-1〜C-8 にまとめた）**。9.1・9.2 のあとの結果（単体で失敗 242 件、tsc で失敗 11 件、
  生き残り 26 件）は「9.4 の更新」に書いた。
- 「結果」の列の件数は、その変異で失敗したテストの数（`it.each` の全行が落ちるような同じ原因の連鎖を含む）。「最初に落ちた
  テスト」と「メッセージ」は、レポーターが最初に報告した 1 件で、スタックは省き、1 行に縮めた。tsc の行は、エラーの出たファイル。

### ID の付け方と、各タスクの PROVE との対応

- ID の頭: `T` は `task-store.ts`、`A` は `agent.ts`（`AT` はその型の変異）、`S` は `agent-session.ts`、`W` は `task-agent.ts`（と、
  走査の効きを実ファイルで確かめる W21〜W23）、`R` は `repo-scan.ts`、`K` は control。同じ番号に `b`・`c`・`d` を付けたものは、同じ箇所の
  別の壊し方。
- 各タスクの PROVE の行が挙げた変異は、次の ID で再現した。1.1（行番号を 1 ずらす）は R1、2（ID の使い直し）は T4・T14、
  3.1（`Exact` を外す、構築を 2 か所に、天井の比較）は AT1・A103・A10、3.2（`toolApproval` から `deleteTask` を消す、`pending` の
  `input` を落とす）は A21・A74c・A74d、3.3（ストアの書き込みを飛ばす、`DENIAL_REASON` を空に、事前検査を外す）は A28・A29・A93・A89、
  3.4（`token-budget` と `step-limit` の入れ替え、開始前の確認を消す、`failure` に `cause`）は A76・A81・A59、4.1（端末でないとき承認、
  `out(result.text)`）は S7・S15j、4.2（`process.env` を読む行）は W11、4.3（捕まえる `code` を外す、すべて捕まえる）は S5a・S5b・S5c。
  1.2 の PROVE（fixture の除外を外す、パターンの `\b` を外す）は、走査のテストファイルのパターンと除外を書き換えるので、この
  タスクの 5 ファイルの外にあり、ここでは行っていない（タスク 1.2 で確かめた）。
- 9.1・9.2 が足した変異の ID は、`A82d`、`T7c`、`T7d`、`W24`、`S14e-404`、`S22b-resume`、`R13b`、`S23b`（`-` や `b` を付けたものは、同じ箇所の
  別の壊し方）と、`mise.toml` の `M1`〜`M9`。

### 変異の結果

#### src/lib/ai/agent.ts（142 件。初回: 単体で失敗 106、tsc で失敗 7、生き残り 29。9.1 のあと: 単体で失敗 114、tsc で失敗 7、生き残り 21）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| A1 | remove the server-only import | 1.7 | 失敗 2 件（agent-contract） | imports of agent.ts (1.1) imports exactly server-only, ai, zod, ./basics.ts, ./extract-task.ts and . | AssertionError: expected [ './basics.ts', …(4) ] to deeply equal [ './basics.ts', …(5) ] |
| A2 | agent.ts imports ollama.ts | 1.1 | 失敗 2 件（agent-contract） | imports of agent.ts (1.1) imports exactly server-only, ai, zod, ./basics.ts, ./extract-task.ts and . | AssertionError: expected [ './basics.ts', …(6) ] to deeply equal [ './basics.ts', …(5) ] |
| A3 | failures are sorted by a local rule, not toCallFailedError | 5.7 | 失敗 3 件（agent-stop） | error (5.7, ADR-5) returns not-retryable with 1 attempt and the status for an error the SDK does not | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A4 | STOP_REASONS lists timeout and aborted in the other order | 5.9 | 失敗 2 件（agent-contract,agent-stop） | the closed set of stop reasons (5.9, constitution 6) lists the six reasons in a fixed order, and Sto | AssertionError: expected [ 'completed', 'step-limit', …(4) ] to deeply equal [ 'completed', 'step-limit', …(4) ] |
| A5 | STOP_REASONS loses aborted | 5.9 | 失敗 3 件（agent-contract,agent-stop） | the closed set of stop reasons (5.9, constitution 6) lists the six reasons in a fixed order, and Sto | AssertionError: expected [ 'completed', 'step-limit', …(3) ] to deeply equal [ 'completed', 'step-limit', …(4) ] |
| A5b | STOP_REASONS gains a seventh reason | 5.9 | 失敗 2 件（agent-contract,agent-stop） | the closed set of stop reasons (5.9, constitution 6) lists the six reasons in a fixed order, and Sto | AssertionError: expected [ 'completed', 'step-limit', …(5) ] to deeply equal [ 'completed', 'step-limit', …(4) ] |
| A6 | default maxSteps above its ceiling | 6.7 | 失敗 117 件（agent-approval,agent-contract,agent-stop） | what the model is given (1.4, 1.5, 1.6) offers exactly listTasks, addTask and deleteTask (1.4) | AgentConfigError: maxSteps must be an integer from 1 to 20 |
| A6b | default maxTotalTokens above its ceiling | 6.7 | 失敗 109 件（agent-approval,agent-contract,agent-stop） | what the model is given (1.4, 1.5, 1.6) offers exactly listTasks, addTask and deleteTask (1.4) | AgentConfigError: maxTotalTokens must be an integer from 1 to 100000 |
| A6c | default timeoutMs above its ceiling | 6.7 | 失敗 98 件（agent-approval,agent-contract,agent-stop） | what the model is given (1.4, 1.5, 1.6) offers exactly listTasks, addTask and deleteTask (1.4) | AgentConfigError: timeoutMs must be an integer from 1 to 300000 |
| A6d | default maxSteps 8 -> 9 (still valid) | 6.1 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A6e | default maxTotalTokens 20 000 -> 20 001 (still valid) | 6.1 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A6f | default timeoutMs 120 000 -> 120 001 (still valid) | 6.1 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A7 | ceiling of maxSteps 20 -> 21 | 6.4 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A7b | ceiling of maxTotalTokens 100 000 -> 100 001 | 6.4 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A7c | ceiling of timeoutMs 300 000 -> 300 001 | 6.4 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A8 | DEFAULT_AGENT_LIMITS is not frozen | 6.6 | 失敗 1 件（agent-stop） | defaults and ceilings (6.6, 6.7) cannot be changed by a caller that ignores the types (6.6) | AssertionError: expected false to be true // Object.is equality |
| A8b | AGENT_LIMIT_CEILINGS is not frozen | 6.6 | 失敗 1 件（agent-stop） | defaults and ceilings (6.6, 6.7) cannot be changed by a caller that ignores the types (6.6) | AssertionError: expected false to be true // Object.is equality |
| A9 | a limit of 0 is accepted | 6.3 | 失敗 10 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) maxSteps refuses 0 (6.3) | Error: createGuardedAgent accepted { maxSteps: 0 } |
| A9b | negative limits are accepted | 6.3 | 失敗 13 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) maxSteps refuses 0 (6.3) | Error: createGuardedAgent accepted { maxSteps: 0 } |
| A10 | the ceiling itself is refused | 6.4 | 失敗 6 件（agent-stop） | defaults and ceilings (6.6, 6.7) accepts the defaults and the ceilings themselves as limits (they ar | AssertionError: expected [Function] to not throw an error but 'AgentConfigError: maxSteps must be an…' was thrown |
| A11 | one above the ceiling is accepted | 6.4 | 失敗 3 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) maxSteps refuses a value one a | Error: createGuardedAgent accepted { maxSteps: 21 } |
| A12 | fractions and NaN are accepted | 6.3 | 失敗 8 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) maxSteps refuses a fraction (6 | Error: createGuardedAgent accepted { maxSteps: 1.5 } |
| A13 | null falls back to the default (nullish) | 6.3 | 失敗 1 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) refuses values of the wrong ty | Error: createGuardedAgent accepted { maxSteps: null } |
| A14 | 0 falls back to the default (falsy) | 6.3 | 失敗 14 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) maxSteps refuses 0 (6.3) | Error: createGuardedAgent accepted { maxSteps: 0 } |
| A15 | the limit error message holds the refused value | 6.5 | 失敗 4 件（agent-stop） | the message of a limit error (6.5) names maxSteps and says what is required, without the value | AssertionError: expected 'maxSteps must be an integer from 1 to…' not to contain '987654321' |
| A16 | the limit error always names maxSteps | 6.5 | 失敗 26 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) maxTotalTokens refuses 0 (6.3) | AssertionError: expected 'maxSteps' to be 'maxTotalTokens' // Object.is equality |
| A17 | timeoutMs is checked before maxTotalTokens | 6.5 | 失敗 2 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) reports the first invalid item | AssertionError: expected 'timeoutMs' to be 'maxTotalTokens' // Object.is equality |
| A18 | maxTotalTokens is checked before maxSteps | 6.5 | 失敗 2 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) reports the first invalid item | AssertionError: expected 'maxTotalTokens' to be 'maxSteps' // Object.is equality |
| A19 | timeoutMs reads the maxSteps value | 6.2 | 失敗 20 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) timeoutMs refuses 0 (6.3) | Error: createGuardedAgent accepted { timeoutMs: 0 } |
| A19b | a given maxSteps is ignored | 6.2 | 失敗 24 件（agent-stop） | maxSteps given (6.2) makes exactly 1 generation requests when the model never finishes | AssertionError: expected 8 to be 1 // Object.is equality |
| A19c | a given maxTotalTokens is ignored | 6.2 | 失敗 21 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) maxTotalTokens refuses 0 (6.3) | Error: createGuardedAgent accepted { maxTotalTokens: 0 } |
| A19d | a given timeoutMs is ignored | 6.2 | 失敗 20 件（agent-stop） | invalid limits are refused before the model is called (6.3, 6.4, 6.5) timeoutMs refuses 0 (6.3) | Error: createGuardedAgent accepted { timeoutMs: 0 } |
| A20 | every option key is spread into the SDK agent (after the fixed ones) | 1.2, 3.7 | 失敗 1 件（agent-approval） | the approval rules are fixed by the module (3.7, 1.2) ignores toolApproval, tools, system and instru | Error: expected an awaiting-approval result, got { / status: 'stopped', |
| A20b | every option key is spread into the SDK agent (before the fixed ones) | 1.2 | **生き残り**（初回、9.1 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A21 | deleteTask no longer waits for approval | 3.2, 3.7 | 失敗 21 件（agent-approval） | a write waits for approval (3.1, 3.2, 3.4, 10.2) stops before deleteTask runs and describes the call | Error: expected an awaiting-approval result, got { / status: 'stopped', |
| A22 | addTask no longer waits for approval | 3.1, 3.7 | 失敗 13 件（agent-approval,agent-stop） | a write waits for approval (3.1, 3.2, 3.4, 10.2) stops before addTask runs and describes the call (3 | Error: expected an awaiting-approval result, got { / status: 'stopped', |
| A23 | listTasks waits for approval too | 2.1 | 失敗 31 件（agent-approval,agent-stop） | listTasks needs no approval (2.1) runs at once and gives the model every task of the store, leaving  | Error: an approval was requested for a call that is not one of the two writes |
| A23b | toolApproval is not passed to the SDK agent | 3.7 | 失敗 29 件（agent-approval,agent-stop） | a write waits for approval (3.1, 3.2, 3.4, 10.2) stops before addTask runs and describes the call (3 | Error: expected an awaiting-approval result, got { / status: 'stopped', |
| A24 | listTasks accepts extra keys | 2.5, 2.6 | 失敗 1 件（agent-approval） | a call that does not fit its input schema (2.5, 2.6) does not run listTasks when its input has a key | AssertionError: listTasks did not run: expected 1 to be +0 // Object.is equality |
| A25 | addTask accepts extra keys (non-strict object of the same fields) | 2.5, 2.6 | 失敗 2 件（agent-approval） | a call that does not fit its input schema (2.5, 2.6) neither runs nor asks about addTask with an ext | AssertionError: no approval is asked for: expected 'awaiting-approval' to be 'stopped' // Object.is equality |
| A26 | deleteTask accepts extra keys | 2.5, 2.6 | 失敗 1 件（agent-approval） | a call that does not fit its input schema (2.5, 2.6) neither runs nor asks about deleteTask with an  | AssertionError: no approval is asked for: expected 'awaiting-approval' to be 'stopped' // Object.is equality |
| A27 | deleteTask accepts a non-string id | 2.5 | 失敗 2 件（agent-approval） | a call that does not fit its input schema (2.5, 2.6) neither runs nor asks about deleteTask with an  | AssertionError: no approval is asked for: expected 'awaiting-approval' to be 'stopped' // Object.is equality |
| A28 | addTask does not write to the store | 2.2 | 失敗 3 件（agent-approval） | resume continues a paused run (4.1-4.7) runs only the approved calls of a resume that mixes approval | AssertionError: only the approved add ran: expected [ +0, +0 ] to deeply equal [ 1, +0 ] |
| A29 | deleteTask does not remove the task | 2.3 | 失敗 2 件（agent-approval） | resume continues a paused run (4.1-4.7) runs an approved write once, gives its result to the model a | AssertionError: the approved delete ran once: expected +0 to be 1 // Object.is equality |
| A30 | deleteTask results are swapped | 2.3, 2.4 | 失敗 3 件（agent-approval） | resume continues a paused run (4.1-4.7) runs an approved write once, gives its result to the model a | AssertionError: expected { toolCallId: 'c1', …(2) } to match object { toolName: 'deleteTask', …(1) } / (2 matching properties |
| A31 | deleteTask reports deleted for an unknown id | 2.4 | 失敗 1 件（agent-approval） | resume continues a paused run (4.1-4.7) leaves the store as it was when the approved ID is not in it | AssertionError: expected { type: 'json', …(1) } to deeply equal { type: 'json', …(1) } |
| A32 | listTasks returns no tasks | 2.1 | 失敗 6 件（agent-approval,agent-stop） | listTasks needs no approval (2.1) runs at once and gives the model every task of the store, leaving  | AssertionError: listTasks ran once: expected +0 to be 1 // Object.is equality |
| A35 | a fourth tool is offered | 1.4 | 失敗 2 件（agent-approval） | what the model is given (1.4, 1.5, 1.6) offers exactly listTasks, addTask and deleteTask (1.4) | AssertionError: expected [ 'addTask', 'clearTasks', …(2) ] to deeply equal [ Array(3) ] |
| A36 | the system text drops the data-not-instructions sentence | 1.6, 7.2 | 失敗 1 件（agent-approval） | what the model is given (1.4, 1.5, 1.6) states in the system text that tool results are data and tha | AssertionError: tool results are data: expected 'You manage a task list with the tools…' to match /tool results? (?:are¦is) d |
| A37 | the system text drops the do-not-repeat sentence | 1.6 | 失敗 1 件（agent-approval） | what the model is given (1.4, 1.5, 1.6) states in the system text that tool results are data and tha | AssertionError: a refused call is not repeated: expected 'You manage a task list with the tools…' to match /not approved[^.]* |
| A38 | no system text is sent | 1.5, 1.6 | 失敗 6 件（agent-approval,agent-stop） | what the model is given (1.4, 1.5, 1.6) sends one system message and then one user message, which is | AssertionError: expected [ 'user' ] to deeply equal [ 'system', 'user' ] |
| A39 | the request is trimmed before it reaches the model | 1.5 | 失敗 1 件（agent-approval） | what the model is given (1.4, 1.5, 1.6) sends one system message and then one user message, which is | AssertionError: expected { role: 'user', …(2) } to deeply equal { role: 'user', content: [ { …(2) } ] } |
| A39b | text is appended to the request | 1.5 | 失敗 1 件（agent-approval） | what the model is given (1.4, 1.5, 1.6) sends one system message and then one user message, which is | AssertionError: expected { role: 'user', …(2) } to deeply equal { role: 'user', content: [ { …(2) } ] } |
| A41 | the pre-check reads the first assistant message, not the last | 4.6 | 失敗 1 件（agent-approval） | resume continues a paused run (4.1-4.7) pauses again for a second addTask of the resumed run, and ru | AgentConfigError: decisions must be decisions only for pending approvals |
| A44 | answers are never collected | 4.4 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A46 | ended steps are not counted | 5.2, 5.9 | 失敗 13 件（agent-approval,agent-stop） | a run that ends in a text answer (5.1) is completed, with the answer text, the steps that ended and  | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A46b | every step counts twice | 5.2, 5.9 | 失敗 13 件（agent-approval,agent-stop） | a run that ends in a text answer (5.1) is completed, with the answer text, the steps that ended and  | AssertionError: expected { status: 'stopped', steps: 4, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A47 | input tokens are not summed | 5.3 | 失敗 12 件（agent-approval,agent-stop） | a run that ends in a text answer (5.1) is completed, with the answer text, the steps that ended and  | AssertionError: expected { status: 'stopped', steps: 2, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A47b | output tokens are not summed | 5.3 | 失敗 10 件（agent-approval,agent-stop） | a run that ends in a text answer (5.1) is completed, with the answer text, the steps that ended and  | AssertionError: expected { status: 'stopped', steps: 2, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A48 | an unreported input count is not turned into 0 | 5.1 | 失敗 3 件（agent-approval,agent-stop） | a run that ends in a text answer (5.1) counts a token count that the model did not report as 0 | AssertionError: expected { inputTokens: NaN, outputTokens: +0 } to deeply equal { inputTokens: 4, outputTokens: +0 } |
| A49 | an unreported output count is not turned into 0 | 5.1 | 失敗 2 件（agent-approval,agent-stop） | a run that ends in a text answer (5.1) counts a token count that the model did not report as 0 | AssertionError: expected { inputTokens: 4, outputTokens: NaN } to deeply equal { inputTokens: 4, outputTokens: +0 } |
| A50 | stopped usage swaps input and output | 5.9 | 失敗 7 件（agent-approval,agent-stop） | a run that ends in a text answer (5.1) is completed, with the answer text, the steps that ended and  | AssertionError: expected { status: 'stopped', steps: 2, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A52 | one record is shared by every run | 5.9 | 失敗 1 件（agent-stop） | aborted (5.5, 5.6, 5.8) does not call the model when resume gets a signal that has already fired (5. | AssertionError: expected 1 to be +0 // Object.is equality |
| A53 | a thrown stop is never aborted (the caller's signal is not looked at) | 5.5, 5.8 | 失敗 4 件（agent-stop） | aborted (5.5, 5.6, 5.8) stops a run whose signal fires during a request, and sends no more requests | AssertionError: expected { status: 'stopped', steps: 1, …(3) } to deeply equal { status: 'stopped', …(3) } |
| A53b | timeout is looked at before the caller's signal | 5.8 | 失敗 1 件（agent-stop） | aborted (5.5, 5.6, 5.8) returns aborted, not timeout, when the time runs out and the caller aborts t | AssertionError: expected 'timeout' to be 'aborted' // Object.is equality |
| A54 | the time limit is told by the wrong DOMException name | 5.4 | 失敗 4 件（agent-stop） | timeout (5.4, ADR-4, ADR-11) cuts the hanging request, sends no more requests, runs no more tools, a | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(3) } |
| A55 | every DOMException is a timeout | 5.4 | **生き残り**（初回、9.1 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A55b | the timeout check uses Error instead of DOMException | 5.4 | **生き残り**（初回、9.1 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A56b | the setting error made from InvalidToolApprovalError loses the approval ID | 4.5 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A57 | the HTTP status is never kept | 5.7 | 失敗 3 件（agent-stop） | error (5.7, ADR-5) returns not-retryable with 1 attempt and the status for an error the SDK does not | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A57b | the HTTP status is always 500 | 5.7 | 失敗 4 件（agent-stop） | error (5.7, ADR-5) returns not-retryable with 1 attempt and the status for an error the SDK does not | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A59 | the failure carries the SDK error as cause | 5.10, 5.11 | 失敗 4 件（agent-stop） | error (5.7, ADR-5) returns not-retryable with 1 attempt and the status for an error the SDK does not | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A60 | the failure carries the message of CallFailedError | 5.10 | 失敗 3 件（agent-stop） | error (5.7, ADR-5) returns not-retryable with 1 attempt and the status for an error the SDK does not | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A61 | the failure always says 1 attempt | 5.7 | 失敗 1 件（agent-stop） | error (5.7, ADR-5) returns retries-exhausted with every attempt counted when the retries run out | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A62 | the failure is always not-retryable | 5.7 | 失敗 1 件（agent-stop） | error (5.7, ADR-5) returns retries-exhausted with every attempt counted when the retries run out | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A63 | a failed model call is thrown, not returned as a result | 5.7 | 失敗 9 件（agent-stop） | error (5.7, ADR-5) returns not-retryable with 1 attempt and the status for an error the SDK does not | AI_APICallError: unauthorized |
| A63b | the attempts of a failure are counted for no retries | 5.7 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A64 | the token budget stops only above the limit | 5.3 | 失敗 2 件（agent-stop） | token-budget (5.3, 5.8) stops when the tokens are exactly the budget (at or above, not only above) | AssertionError: expected [ { …(16) }, { …(16) }, { …(16) } ] to have a length of 2 but got 3 |
| A65 | the token budget counts input tokens only | 5.3 | 失敗 3 件（agent-stop） | token-budget (5.3, 5.8) stops after the step at which the tokens reach the budget (8 a step, budget  | AssertionError: expected [ { …(16) }, { …(16) }, …(5) ] to have a length of 3 but got 7 |
| A66 | the token budget counts output tokens only | 5.3 | 失敗 4 件（agent-stop） | token-budget (5.3, 5.8) stops after the step at which the tokens reach the budget (8 a step, budget  | AssertionError: expected [ { …(16) }, { …(16) }, …(2) ] to have a length of 3 but got 4 |
| A67 | the token condition is not passed to the SDK | 5.3 | 失敗 5 件（agent-stop） | token-budget (5.3, 5.8) stops after the step at which the tokens reach the budget (8 a step, budget  | AssertionError: expected [ { …(16) }, { …(16) }, …(6) ] to have a length of 3 but got 8 |
| A68 | the step condition is not passed to the SDK | 5.2 | worker が異常終了（1 件、assertion の失敗ではない） | (the file failed to load) | Error: Worker exited unexpectedly with signal SIGABRT while running agent-stop.test.ts |
| A69 | the step limit is one too high | 5.2 | 失敗 12 件（agent-stop） | maxSteps default (6.1) uses the default when no limits are given | AssertionError: expected 9 to be 8 // Object.is equality |
| A70 | the SDK agent does not retry | 5.7 | 失敗 1 件（agent-stop） | error (5.7, ADR-5) returns retries-exhausted with every attempt counted when the retries run out | AssertionError: expected [ { …(16) } ] to have a length of 3 but got 1 |
| A71 | the token count starts at 1 | 5.3 | 失敗 2 件（agent-stop） | token-budget (5.3, 5.8) is never reached by a model that reports no tokens: the step limit stops it, | AssertionError: expected [ { …(16) } ] to have a length of 3 but got 1 |
| A72 | the history drops what the run produced | 3.6, 4.6 | 失敗 14 件（agent-approval,agent-stop） | a write waits for approval (3.1, 3.2, 3.4, 10.2) carries a history that can be handed back: the requ | AssertionError: expected [] to deeply equal [ 'assistant', 'tool' ] |
| A73 | the history drops the messages the run started from | 3.6 | 失敗 2 件（agent-approval） | a write waits for approval (3.1, 3.2, 3.4, 10.2) carries a history that can be handed back: the requ | AssertionError: the request is the first message, unchanged: expected { role: 'assistant', …(1) } to deeply equal { role: 'us |
| A74 | no pending approval is listed | 3.4 | 失敗 24 件（agent-approval,agent-stop） | a write waits for approval (3.1, 3.2, 3.4, 10.2) stops before addTask runs and describes the call (3 | AssertionError: expected [] to have a length of 1 but got +0 |
| A75 | the completed result has no answer text | 5.1 | 失敗 6 件（agent-approval,agent-stop） | a run that ends in a text answer (5.1) is completed, with the answer text, the steps that ended and  | AssertionError: expected { status: 'stopped', steps: 2, …(3) } to deeply equal { status: 'stopped', …(4) } |
| A76 | token-budget and step-limit are swapped | 5.3, 5.8 | 失敗 10 件（agent-stop） | step-limit (5.2) stops after maxSteps requests while the model still calls tools, and records the st | AssertionError: expected { status: 'stopped', steps: 3, …(2) } to deeply equal { status: 'stopped', …(3) } |
| A77 | the reason is token-budget only above the budget | 5.3 | 失敗 2 件（agent-stop） | token-budget (5.3, 5.8) stops when the tokens are exactly the budget (at or above, not only above) | AssertionError: expected 'step-limit' to be 'token-budget' // Object.is equality |
| A77b | the reason counts input tokens only | 5.3 | 失敗 5 件（agent-stop） | token-budget (5.3, 5.8) stops after the step at which the tokens reach the budget (8 a step, budget  | AssertionError: expected { status: 'stopped', steps: 3, …(2) } to deeply equal { status: 'stopped', …(3) } |
| A78 | the tool-without-execute ending gives another failure | 5.7 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A79 | an unknown ending is reported as completed | 5.9 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A81 | a signal that fired before the start does not stop the run | 5.6 | 失敗 2 件（agent-stop） | aborted (5.5, 5.6, 5.8) does not call the model when the signal has already fired at the start (5.6) | AssertionError: expected [ { …(16) } ] to have a length of +0 but got 1 |
| A82 | the time limit is a fixed value | 6.2 | 失敗 6 件（agent-stop） | timeout (5.4, ADR-4, ADR-11) cuts the hanging request, sends no more requests, runs no more tools, a | TestTimeoutError: Test timed out in 1000ms. / If this is a long-running test, pass a timeout value as the last argument or co |
| A82b | no time limit is passed | 5.4 | 失敗 5 件（agent-stop） | timeout (5.4, ADR-4, ADR-11) cuts the hanging request, sends no more requests, runs no more tools, a | AssertionError: expected { status: 'stopped', steps: +0, …(3) } to deeply equal { status: 'stopped', …(3) } |
| A82c | the time limit is doubled | 5.4 | **生き残り**（初回、9.1 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A83 | the caller's signal is not passed to the SDK | 5.5 | 失敗 4 件（agent-stop） | aborted (5.5, 5.6, 5.8) stops a run whose signal fires during a request, and sends no more requests | TestTimeoutError: Test timed out in 1000ms. / If this is a long-running test, pass a timeout value as the last argument or co |
| A86 | the result is built with an empty history | 3.6 | 失敗 2 件（agent-approval） | a write waits for approval (3.1, 3.2, 3.4, 10.2) carries a history that can be handed back: the requ | AssertionError: the request is the first message, unchanged: expected { role: 'assistant', …(1) } to deeply equal { role: 'us |
| A87 | start hands back a history without the request | 3.6 | 失敗 2 件（agent-approval） | a write waits for approval (3.1, 3.2, 3.4, 10.2) carries a history that can be handed back: the requ | AssertionError: the request is the first message, unchanged: expected { role: 'assistant', …(1) } to deeply equal { role: 'us |
| A87b | start hands back a history with an empty request | 3.6 | 失敗 2 件（agent-approval） | a write waits for approval (3.1, 3.2, 3.4, 10.2) carries a history that can be handed back: the requ | AssertionError: the request is the first message, unchanged: expected { role: 'user', content: '' } to deeply equal { role: ' |
| A89 | a missing decision is not refused | 4.4 | 失敗 1 件（agent-approval） | resume continues a paused run (4.1-4.7) refuses decisions that miss a pending approval, before a too | AssertionError: no tool ran: expected [ +0, 1 ] to deeply equal [ +0, +0 ] |
| A90 | an unknown decision is not refused | 4.5 | 失敗 1 件（agent-approval） | resume continues a paused run (4.1-4.7) refuses a decision for an approval ID that the history does  | AssertionError: the approved delete did not run: expected 1 to be +0 // Object.is equality |
| A91 | the missing-decision error names the given IDs | 4.4 | 失敗 1 件（agent-approval） | resume continues a paused run (4.1-4.7) refuses decisions that miss a pending approval, before a too | AssertionError: expected AgentConfigError: decisions must be one d… { …(2) } to match object { field: 'decisions', …(1) } / ( |
| A92 | the unknown-decision error names the asked IDs | 4.5 | 失敗 1 件（agent-approval） | resume continues a paused run (4.1-4.7) refuses a decision for an approval ID that the history does  | AssertionError: expected AgentConfigError: decisions must be decis… { …(2) } to match object { field: 'decisions', …(1) } / ( |
| A93 | the denial reason is empty | 4.2, 4.7 | 失敗 3 件（agent-approval） | resume continues a paused run (4.1-4.7) does not run a denied write, leaves the store as it was and  | AssertionError: expected { Object (type, reason) } to deeply equal { type: 'execution-denied', …(1) } |
| A94 | a denial carries no reason | 4.7 | 失敗 3 件（agent-approval） | resume continues a paused run (4.1-4.7) does not run a denied write, leaves the store as it was and  | AssertionError: expected { type: 'execution-denied', …(1) } to deeply equal { type: 'execution-denied', …(1) } |
| A95 | any decision that is not deny approves | 3.7, 4.2 | **生き残り**（初回、9.1 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A96 | an approval is sent as a denial | 4.1 | 失敗 6 件（agent-approval） | resume continues a paused run (4.1-4.7) runs an approved write once, gives its result to the model a | AssertionError: the approved delete ran once: expected +0 to be 1 // Object.is equality |
| A96b | a denial is sent as an approval | 4.2 | 失敗 3 件（agent-approval） | resume continues a paused run (4.1-4.7) does not run a denied write, leaves the store as it was and  | AssertionError: the denied delete did not run: expected 1 to be +0 // Object.is equality |
| A97 | resume drops the earlier history | 4.1 | 失敗 9 件（agent-approval,agent-stop） | resume continues a paused run (4.1-4.7) runs an approved write once, gives its result to the model a | AgentConfigError: decisions must be decisions only for pending approvals |
| A98 | the history of a resumed run leaves out the approval answers | 4.6 | **生き残り**（初回、9.1 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A99 | resume ignores the caller's signal | 5.6 | 失敗 1 件（agent-stop） | aborted (5.5, 5.6, 5.8) does not call the model when resume gets a signal that has already fired (5. | AssertionError: expected [ { …(16) }, { …(16) } ] to have a length of 1 but got 2 |
| A100 | start ignores the caller's signal | 5.6 | 失敗 6 件（agent-stop） | aborted (5.5, 5.6, 5.8) stops a run whose signal fires during a request, and sends no more requests | TestTimeoutError: Test timed out in 1000ms. / If this is a long-running test, pass a timeout value as the last argument or co |
| A101 | the answers follow the order of the decisions, not the order asked | 4.3 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A101b | the decision keys are read in reverse order | 4.3 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A102 | agent.ts names Date in a comment | 1.8 | 失敗 1 件（agent-contract） | agent.ts and task-store.ts do not read the clock (1.8) contains no Date, in code or in a comment | AssertionError: expected [ { …(3) } ] to deeply equal [] |
| A103 | a second agent constructor in agent.ts | 8.5 | 失敗 1 件（agent-contract） | ToolLoopAgent is created in one place (8.5) has exactly one construction of the SDK agent in agent.t | AssertionError: [{"path":"src/lib/ai/agent.ts","line":345,"name":"new ToolLoopAgent"},{"path":"src/lib/ai/agent.ts","line":35 |
| A104 | the deprecated step callback is used | plan C3 | 失敗 1 件（agent-approval） | the module does not use the deprecated step callback (plan C3) counts steps with onStepEnd and never | AssertionError: expected [ { …(3) } ] to deeply equal [] |
| A105 | AgentConfigError has the name of CallFailedError | 6.5 | 失敗 1 件（agent-contract） | AgentConfigError is its own type (6.5) is an Error that names the item and carries no approval IDs u | AssertionError: expected 'CallFailedError' to be 'AgentConfigError' // Object.is equality |
| A106 | AgentConfigError keeps the caller's array | 4.4 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| A108 | the setting error message does not name the field | 6.5 | 失敗 4 件（agent-contract,agent-stop） | AgentConfigError is its own type (6.5) is an Error that names the item and carries no approval IDs u | AssertionError: expected 'a positive integer' to contain 'maxTotalTokens' |
| AT1 | Exact is dropped from the signature | 1.3 | 単体は緑、**tsc** が失敗 9 件 | tsc: tests/unit/agent-approval.test.ts, tests/unit/agent-contract.test.ts | tests/unit/agent-approval.test.ts(399,5): error TS2578: Unused '@ts-expect-error' directive. |
| AT2 | the model may be a string ID | 1.1 | 単体は緑、**tsc** が失敗 1 件 | tsc: tests/unit/agent-contract.test.ts | tests/unit/agent-contract.test.ts(117,7): error TS2578: Unused '@ts-expect-error' directive. |
| AT3 | limits becomes required | 1.2 | 単体は緑、**tsc** が失敗 45 件 | tsc: scripts/task-agent.ts, tests/unit/agent-approval.test.ts | scripts/task-agent.ts(27,34): error TS2345: Argument of type '{ model: ModelObject; store: TaskStore; }' is not assignable to |
| AT4 | AgentLimits gets a key that could switch a limit off | 6.6 | 単体は緑、**tsc** が失敗 6 件 | tsc: src/lib/ai/agent.ts, tests/unit/agent-contract.test.ts | src/lib/ai/agent.ts(60,14): error TS2741: Property 'unlimited' is missing in type 'Readonly<{ maxSteps: 8; maxTotalTokens: 20 |
| AT5 | AgentConfigField gets a fifth item | 6.5 | 単体は緑、**tsc** が失敗 1 件 | tsc: tests/unit/agent-contract.test.ts | tests/unit/agent-contract.test.ts(336,7): error TS2344: Type '"decisions" ¦ "maxSteps" ¦ "maxTotalTokens" ¦ "timeoutMs"' does |
| AT6 | approvalIds is a mutable array type | 4.4 | 単体は緑、**tsc** が失敗 1 件 | tsc: tests/unit/agent-contract.test.ts | tests/unit/agent-contract.test.ts(338,67): error TS4104: The type 'readonly string[]' is 'readonly' and cannot be assigned to |
| AT7 | the store becomes optional | 1.1 | 単体は緑、**tsc** が失敗 2 件 | tsc: src/lib/ai/agent.ts, tests/unit/agent-contract.test.ts | src/lib/ai/agent.ts(337,29): error TS2345: Argument of type 'TaskStore ¦ undefined' is not assignable to parameter of type 'T |
| A42c | an approval that a later message answers is still asked for | 4.4, 4.5 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| A43c | a history without an assistant message throws in the pre-check | 4.4 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| A43d | an assistant message with plain text content throws in the pre-check | 4.4 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| A56c | the SDK's InvalidToolApprovalError is not turned into a setting error (the imports stay used) | 4.5 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| A74b | the pending approvals are listed in reverse order | 3.4, I-9 | 失敗 3 件（agent-approval） | a write waits for approval (3.1, 3.2, 3.4, 10.2) lists only the writes of a step that also calls lis | AssertionError: in the order of the calls: expected [ 'addTask', 'deleteTask' ] to deeply equal [ 'deleteTask', 'addTask' ] |
| A78c | the tool-without-execute ending reports completed | 5.9 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| A37b | the system text drops the sentence that says the writes need approval | 1.6 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| A37c | the system text drops the first sentence (what the model manages) | 1.6 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| A95b | an approval carries a reason | 4.7, ADR-12 | **生き残り**（初回、9.1 で閉じた。単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| A95c | a decision spelled yes (outside the type) approves | 3.7, 4.2 | **生き残り**（初回、9.1 で閉じた。単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| A74c | the pending addTask item drops the title of its input | 3.4, 10.2 | 失敗 3 件（agent-approval） | a write waits for approval (3.1, 3.2, 3.4, 10.2) stops before addTask runs and describes the call (3 | AssertionError: expected { …(3) } to deeply equal { …(3) } |
| A74d | the pending deleteTask item drops the id of its input | 3.4, 10.2 | 失敗 2 件（agent-approval） | a write waits for approval (3.1, 3.2, 3.4, 10.2) stops before deleteTask runs and describes the call | AssertionError: expected { …(3) } to deeply equal { …(3) } |

#### src/lib/ai/task-store.ts（20 件。初回: 単体で失敗 17、tsc で失敗 0、生き残り 3。9.2 のあと: 単体で失敗 19、tsc で失敗 0、生き残り 1）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| T1 | list() returns the internal array | 2.1 | 失敗 3 件（task-store） | createTaskStore: listing returns a copy: changing the returned array does not change the store (2.1) | AssertionError: expected [] to deeply equal [ { id: 'task-1', …(3) } ] |
| T2 | list() copies the array but returns the stored task objects | 2.1 | 失敗 1 件（task-store） | createTaskStore: listing returns copies of the tasks too: changing a task in the copy does not chang | AssertionError: expected [ { id: 'task-1', …(3) } ] to deeply equal [ { id: 'task-1', …(3) } ] |
| T3 | add never advances the counter | 2.2, 2.7 | 失敗 16 件（task-store） | createTaskStore: listing gives the initial tasks sequential IDs in the order they were passed (2.7) | AssertionError: expected [ { id: 'task-0', …(3) }, …(1) ] to deeply equal [ { id: 'task-1', …(3) }, …(1) ] |
| T4 | the ID is the length plus one, so a removed ID is reused | 2.7 | 失敗 4 件（task-store） | createTaskStore: sequential IDs does not reuse the ID of the last task that was removed (2.7) | AssertionError: expected 'task-2' to be 'task-3' // Object.is equality |
| T5 | the counter advances after the ID is built, so numbering starts at 0 | 2.2, 2.7 | 失敗 16 件（task-store） | createTaskStore: listing gives the initial tasks sequential IDs in the order they were passed (2.7) | AssertionError: expected [ { id: 'task-0', …(3) }, …(1) ] to deeply equal [ { id: 'task-1', …(3) }, …(1) ] |
| T6 | add keeps every key of the given object (the extra keys too) | 2.2 | **生き残り**（初回、9.2 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| T8 | add returns a copy of the stored task | 2.2 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| T9 | an unknown ID removes the last task (splice at -1) | 2.4 | 失敗 4 件（task-store） | createTaskStore: remove returns undefined for an unknown ID and leaves the store unchanged (2.4) | AssertionError: expected { id: 'task-2', …(3) } to be undefined |
| T10 | remove drops every task from the match to the end | 2.3 | 失敗 4 件（task-store） | createTaskStore: remove removes exactly the task with the ID and returns it (2.3) | AssertionError: expected [ { id: 'task-1', …(3) } ] to deeply equal [ { id: 'task-1', …(3) }, …(1) ] |
| T11 | remove matches an ID prefix | 2.3, 2.4 | 失敗 1 件（task-store） | createTaskStore: remove returns undefined for an empty ID and for an ID that only looks like one (2. | AssertionError: expected { id: 'task-1', …(3) } to be undefined |
| T12 | the initial tasks are not added | 2.7 | 失敗 13 件（task-store） | createTaskStore: listing gives the initial tasks sequential IDs in the order they were passed (2.7) | AssertionError: expected [] to deeply equal [ { id: 'task-1', …(3) }, …(1) ] |
| T13 | a remove that finds nothing uses up a number | 2.4, 2.7 | 失敗 2 件（task-store） | createTaskStore: sequential IDs does not use up a number for a remove that found nothing (2.4, 2.7) | AssertionError: expected 'task-3' to be 'task-2' // Object.is equality |
| T14 | remove gives the number back | 2.7 | 失敗 4 件（task-store） | createTaskStore: sequential IDs does not reuse the ID of the last task that was removed (2.7) | AssertionError: expected 'task-2' to be 'task-3' // Object.is equality |
| T15 | the counter is shared by every store | 2.7 | 失敗 15 件（task-store） | createTaskStore: listing returns a copy: changing the returned array does not change the store (2.1) | AssertionError: expected [ { id: 'task-3', …(3) } ] to deeply equal [ { id: 'task-1', …(3) } ] |
| T17 | task-store.ts imports node:fs | 2.8 | 失敗 2 件（agent-contract） | task-store.ts touches nothing outside itself (2.8) has one import, and it is the type of a task | AssertionError: expected [ './extract-task.ts', 'node:fs' ] to deeply equal [ './extract-task.ts' ] |
| T18 | task-store.ts reads the clock | 1.8, 2.8 | 失敗 2 件（agent-contract） | agent.ts and task-store.ts do not read the clock (1.8) contains no Date, in code or in a comment | AssertionError: expected [ { …(3) } ] to deeply equal [] |
| T19 | the one import is no longer the type-only form | 2.8 | 失敗 1 件（agent-contract） | task-store.ts touches nothing outside itself (2.8) has one import, and it is the type of a task | AssertionError: expected '// Stage 5: the in-memory task store.…' to match /^import\s+type\s+\…/extract-task\.ts";$ |
| T20 | task-store.ts names process.env in a comment | 2.8 | 失敗 1 件（agent-contract） | task-store.ts touches nothing outside itself (2.8) does not contain process.env | AssertionError: expected [ { …(3) } ] to deeply equal [] |
| T7b | add lets the caller choose the ID | 2.2, 2.7 | **生き残り**（初回、9.2 で閉じた。単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| W23 | src/lib/ai/task-store.ts names the dynamic function constructor in a comment | 8.2 | 失敗 1 件（agent-scans） | the repository code holds none of the forbidden patterns (8.1, 8.2) finds no new Function in src, sc | AssertionError: new Function found (never run a string as code): / src/lib/ai/task-store.ts:1 new Function: expected [ { …(3) |

#### scripts/agent-session.ts（71 件。初回: 単体で失敗 63、tsc で失敗 2、生き残り 6。9.2 のあと: 単体で失敗 66、tsc で失敗 2、生き残り 3）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| S1 | the round limit is 6 | ADR-10 | 失敗 2 件（agent-session） | the limit on approval rounds (ADR-10) allows five rounds | AssertionError: expected 6 to be 5 // Object.is equality |
| S1b | the round limit is 4 | ADR-10 | 失敗 3 件（agent-session） | the limit on approval rounds (ADR-10) allows five rounds | AssertionError: expected 4 to be 5 // Object.is equality |
| S2 | plain removes only the first control character | 9.3, 9.8 | 失敗 2 件（agent-session） | describePending (9.3) removes control characters, so that the text cannot move the cursor or draw ov | AssertionError: expected 'addTask {"title":"a\u001b[2Jbc\u007fd…' not to match /\p{Cc}/u |
| S2b | plain removes nothing | 9.3 | 失敗 2 件（agent-session） | describePending (9.3) removes control characters, so that the text cannot move the cursor or draw ov | AssertionError: expected 'addTask {"title":"a\u001b[2Jb\u009bc\…' not to match /\p{Cc}/u |
| S2c | plain removes C0 only (not DEL or C1) | 9.3 | 失敗 2 件（agent-session） | describePending (9.3) removes control characters, so that the text cannot move the cursor or draw ov | AssertionError: expected 'addTask {"title":"a\u001b[2Jb\u009bc\…' not to match /\p{Cc}/u |
| S3 | isApproval accepts any answer that starts with y | 9.3 | 失敗 6 件（agent-session） | isApproval (9.3) denies "yeah" | AssertionError: isApproval("yeah"): expected true to be false // Object.is equality |
| S3b | isApproval is case sensitive | 9.3 | 失敗 4 件（agent-session） | isApproval (9.3) approves "Y" | AssertionError: isApproval("Y"): expected false to be true // Object.is equality |
| S3c | isApproval does not trim spaces | 9.3 | 失敗 3 件（agent-session） | isApproval (9.3) approves " yes " | AssertionError: isApproval(" yes "): expected false to be true // Object.is equality |
| S3d | isApproval also accepts ok | 9.3 | 失敗 1 件（agent-session） | isApproval (9.3) denies "ok" | AssertionError: isApproval("ok"): expected true to be false // Object.is equality |
| S3e | isApproval refuses yes | 9.3 | 失敗 4 件（agent-session） | isApproval (9.3) approves " yes " | AssertionError: isApproval(" yes "): expected false to be true // Object.is equality |
| S3f | isApproval accepts an empty line | 9.3 | 失敗 5 件（agent-session） | isApproval (9.3) denies "" | AssertionError: isApproval(""): expected true to be false // Object.is equality |
| S4 | describePending keeps control characters | 9.3 | 失敗 1 件（agent-session） | describePending (9.3) removes control characters, so that the text cannot move the cursor or draw ov | AssertionError: expected 'addTask {"title":"a\u001b[2Jb\u009bc\…' not to match /\p{Cc}/u |
| S4b | describePending leaves out the tool name | 9.3 | 失敗 3 件（agent-session） | describePending (9.3) names the tool and shows the validated input of an addTask call | AssertionError: expected '{"title":"Write the report","priority…' to contain 'addTask' |
| S4c | describePending leaves out the input | 9.3 | 失敗 5 件（agent-session） | describePending (9.3) names the tool and shows the validated input of an addTask call | AssertionError: expected 'addTask' to contain 'Write the report' |
| S5a | Ctrl-D (ABORT_ERR) is no longer an ended input | 9.3, 4.3 | 失敗 2 件（agent-session） | input that ends at the question (9.3, task 4.3) denies the call when Ctrl-D ends the input, and deni | Error: readline rejected the question (ABORT_ERR) |
| S5b | a question after the input closed is no longer an ended input | 9.3, 4.3 | 失敗 1 件（agent-session） | input that ends at the question (9.3, task 4.3) denies the call when Ctrl-D ends the input, and deni | Error: readline rejected the question (ERR_USE_AFTER_CLOSE) |
| S5c | every rejection of the question is an ended input | 9.3, 4.3 | 失敗 1 件（agent-session） | input that ends at the question (9.3, task 4.3) does not swallow any other failure of the question:  | Error: promise resolved "{ exitCode: +0, out: [ …(6) ], …(2) }" instead of rejecting |
| S5d | a plain object with an ended-input code also counts | 4.3 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| S5e | any ERR-prefixed code counts as an ended input | 4.3 | 失敗 2 件（agent-session） | input that ends at the question (9.3, task 4.3) denies the call when Ctrl-D ends the input, and deni | Error: readline rejected the question (ABORT_ERR) |
| S6a | no line says that the input ended | 9.3, 4.3 | 失敗 1 件（agent-session） | input that ends at the question (9.3, task 4.3) denies the call when Ctrl-D ends the input, and deni | AssertionError: the error output says the input ended: expected 0 to be greater than 0 |
| S6b | the line about the ended input shows the question (the tool input) | 9.8 | 失敗 1 件（agent-session） | input that ends at the question (9.3, task 4.3) denies the call when Ctrl-D ends the input, and deni | AssertionError: the tool input stays out of the error output (9.8): expected 'The input ended at the question: Appr…' not to  |
| S6c | an ended input approves the call | 9.3 | 失敗 2 件（agent-session） | input that ends at the question (9.3, task 4.3) denies the call when Ctrl-D ends the input, and deni | AssertionError: expected { a1: 'approve', d1: 'approve' } to deeply equal { a1: 'deny', d1: 'deny' } |
| S6d | every failure of the question is swallowed | 4.3 | 失敗 1 件（agent-session） | input that ends at the question (9.3, task 4.3) does not swallow any other failure of the question:  | Error: promise resolved "{ exitCode: +0, out: [ …(6) ], …(2) }" instead of rejecting |
| S7 | without a terminal every call is approved | 9.4 | 失敗 2 件（agent-session） | no terminal (9.4) denies every pending call without asking, and says so on the error line | AssertionError: expected { a1: 'approve', d1: 'approve' } to deeply equal { a1: 'deny', d1: 'deny' } |
| S8 | without a terminal the person is asked anyway | 9.4 | 失敗 3 件（agent-session） | no terminal (9.4) denies every pending call without asking, and says so on the error line | Error: no answer is scripted for question 1 |
| S9 | the no-terminal line shows the pending calls | 9.8 | 失敗 2 件（agent-session） | no terminal (9.4) denies every pending call without asking, and says so on the error line | AssertionError: the line does not show the tool input: expected 'Standard input is not a terminal: den…' not to contain 'ARG_ |
| S10 | the no-terminal denial is silent | 9.4 | 失敗 2 件（agent-session） | no terminal (9.4) denies every pending call without asking, and says so on the error line | AssertionError: one line on the error output: expected [] to have a length of 1 but got +0 |
| S11a | the answers are swapped | 9.3 | 失敗 5 件（agent-session） | the approval round trip (9.3) asks once per pending call and resumes with each answer as its decisio | AssertionError: expected { a1: 'deny', d1: 'approve' } to deeply equal { a1: 'approve', d1: 'deny' } |
| S11b | everything except n approves | 9.3 | 失敗 3 件（agent-session） | the approval round trip (9.3) denies every answer that is not y or yes | AssertionError: expected { a1: 'approve', a2: 'approve', …(2) } to deeply equal { a1: 'approve', a2: 'deny', …(2) } |
| S11c | every answer denies | 9.3 | 失敗 4 件（agent-session） | the approval round trip (9.3) asks once per pending call and resumes with each answer as its decisio | AssertionError: expected { a1: 'deny', d1: 'deny' } to deeply equal { a1: 'approve', d1: 'deny' } |
| S11d | every answer approves | 9.3 | 失敗 5 件（agent-session） | the approval round trip (9.3) asks once per pending call and resumes with each answer as its decisio | AssertionError: expected { a1: 'approve', d1: 'approve' } to deeply equal { a1: 'approve', d1: 'deny' } |
| S12 | the question does not show the call | 9.3 | 失敗 2 件（agent-session） | the approval round trip (9.3) asks once per pending call and resumes with each answer as its decisio | AssertionError: expected 'Approve this call? [y/N] ' to contain 'addTask' |
| S13 | the decisions are keyed by tool name | 9.3 | 失敗 5 件（agent-session） | the approval round trip (9.3) asks once per pending call and resumes with each answer as its decisio | AssertionError: expected { addTask: 'approve', …(1) } to deeply equal { a1: 'approve', d1: 'deny' } |
| S14a | no response is not told from the others | 9.7 | 失敗 1 件（agent-session） | when the model cannot be reached (9.7) explains how to start Ollama and how to pull the model when t | AssertionError: expected 'Stopped: error\nThe model call failed…' to contain 'ollama serve' |
| S14b | 404 is not told from the others | 9.7 | 失敗 1 件（agent-session） | when the model cannot be reached (9.7) gives only the pull command when Ollama answered 404 (the mod | AssertionError: expected 'Stopped: error\nThe model call failed…' to contain 'ollama pull MODEL_PLACEHOLDER' |
| S14c | the connection message has no pull command | 9.7 | 失敗 1 件（agent-session） | when the model cannot be reached (9.7) explains how to start Ollama and how to pull the model when t | AssertionError: expected 'Stopped: error\nCould not connect to …' to contain 'ollama pull MODEL_PLACEHOLDER' |
| S14d | the general message has no attempts | 9.7 | 失敗 2 件（agent-session） | when the model cannot be reached (9.7) gives only the reason and the attempts for status 503 | AssertionError: expected 'Stopped: error\nThe model call failed…' to contain '3' |
| S14e | the connection branch falls through to the next messages | 9.7 | **生き残り**（初回、9.2 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| S14f | the 404 message has no pull command | 9.7 | 失敗 1 件（agent-session） | when the model cannot be reached (9.7) gives only the pull command when Ollama answered 404 (the mod | AssertionError: expected 'Stopped: error\nOllama is running, bu…' to contain 'ollama pull MODEL_PLACEHOLDER' |
| S14g | the general message has no reason | 9.7 | 失敗 2 件（agent-session） | when the model cannot be reached (9.7) gives only the reason and the attempts for status 503 | AssertionError: expected 'Stopped: error\nThe model call failed…' to contain 'retries-exhausted' |
| S14h | the connection message does not say how to start Ollama | 9.7 | 失敗 1 件（agent-session） | when the model cannot be reached (9.7) explains how to start Ollama and how to pull the model when t | AssertionError: expected 'Stopped: error\nCould not connect to …' to contain 'ollama serve' |
| S15a | the stop reason is not printed | 9.1 | 失敗 2 件（agent-session） | what is shown at the end (9.1) shows the stop reason, the steps, the cumulative tokens and the final | AssertionError: expected [ 'steps: 3', 'inputTokens: 10', …(5) ] to include 'stopReason: completed' |
| S15b | the steps are not printed | 9.1 | 失敗 2 件（agent-session） | what is shown at the end (9.1) shows the stop reason, the steps, the cumulative tokens and the final | AssertionError: expected [ 'stopReason: completed', …(6) ] to include 'steps: 3' |
| S15c | the input tokens are not printed | 9.1 | 失敗 1 件（agent-session） | what is shown at the end (9.1) shows the stop reason, the steps, the cumulative tokens and the final | AssertionError: expected [ 'stopReason: completed', …(6) ] to include 'inputTokens: 10' |
| S15d | the output tokens are not printed | 9.1 | 失敗 1 件（agent-session） | what is shown at the end (9.1) shows the stop reason, the steps, the cumulative tokens and the final | AssertionError: expected [ 'stopReason: completed', …(6) ] to include 'outputTokens: 20' |
| S15e | the total is a difference | 9.1 | 失敗 1 件（agent-session） | what is shown at the end (9.1) shows the stop reason, the steps, the cumulative tokens and the final | AssertionError: expected [ 'stopReason: completed', …(7) ] to include 'totalTokens: 30' |
| S15f | an empty list prints nothing after the header | 9.1 | 失敗 1 件（agent-session） | what is shown at the end (9.1) says that the list is empty when the store holds nothing | AssertionError: expected false to be true // Object.is equality |
| S15g | a missing due date prints null | 9.1 | 失敗 1 件（agent-session） | what is shown at the end (9.1) shows the stop reason, the steps, the cumulative tokens and the final | AssertionError: expected ' task-3 low null Call Bob' to contain 'no due date' |
| S15h | task titles keep control characters | 9.1 | 失敗 1 件（agent-session） | what is shown at the end (9.1) removes control characters from the titles it shows | AssertionError: a line of the standard output: expected ' task-1 low no due date a\u001bb\…' not to match /\p{Cc}/u |
| S15i | the task line has no ID | 9.1 | 失敗 2 件（agent-session） | what is shown at the end (9.1) shows the stop reason, the steps, the cumulative tokens and the final | AssertionError: the line of the first task: expected undefined to be defined |
| S15j | the answer of a completed run is printed on the standard output | 9.8 | 失敗 2 件（agent-session） | what is never shown (9.8) shows the tool input in the question and nowhere else when the run complet | AssertionError: standard output has the model's answer: expected 'stopReason: completed\nsteps: 1\ninpu…' not to contain 'TEX |
| S15k | the answer of a completed run is printed on the standard error | 9.8 | 失敗 6 件（agent-session） | no terminal (9.4) denies every pending call without asking, and says so on the error line | AssertionError: one line on the error output: expected [ …(2) ] to have a length of 1 but got 2 |
| S15l | the task line shows the whole object as well | 9.1 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| S16 | the list is read before the run, not after | 9.1 | 失敗 1 件（agent-session） | what is shown at the end (9.1) reads the list after the run, not before | AssertionError: expected false to be true // Object.is equality |
| S17a | a sixth round is allowed | ADR-10 | 失敗 1 件（agent-session） | the limit on approval rounds (ADR-10) stops with 1 at the sixth pause, without asking or resuming ag | Error: the fake agent has no result for call 7 |
| S17b | every round counts twice | ADR-10 | 失敗 2 件（agent-session） | the limit on approval rounds (ADR-10) finishes when the fifth round ends the run | AssertionError: expected [ { previous: { …(3) }, …(1) }, …(2) ] to have a length of 5 but got 3 |
| S17c | too many rounds exit with 0 | 9.5, ADR-10 | 失敗 1 件（agent-session） | the limit on approval rounds (ADR-10) stops with 1 at the sixth pause, without asking or resuming ag | AssertionError: expected +0 to be 1 // Object.is equality |
| S17d | too many rounds are silent | ADR-10 | 失敗 1 件（agent-session） | the limit on approval rounds (ADR-10) stops with 1 at the sixth pause, without asking or resuming ag | AssertionError: expected '' to match /5/ |
| S18a | a completed run exits with 1 | 9.5 | 失敗 5 件（agent-session） | the approval round trip (9.3) asks once per pending call and resumes with each answer as its decisio | AssertionError: expected 1 to be +0 // Object.is equality |
| S18b | a run that did not complete exits with 0 | 9.5 | 失敗 11 件（agent-session） | exit code and stop reason (9.5) ends with 1 and names the reason on the error output for step-limit | AssertionError: expected +0 to be 1 // Object.is equality |
| S18c | the stop reason is not written to the error output | 9.5 | 失敗 6 件（agent-session） | exit code and stop reason (9.5) ends with 1 and names the reason on the error output for step-limit | AssertionError: expected '' to contain 'step-limit' |
| S19 | a failed model call is not explained | 9.7 | 失敗 4 件（agent-session） | when the model cannot be reached (9.7) explains how to start Ollama and how to pull the model when t | AssertionError: expected 'Stopped: error' to contain 'ollama serve' |
| S20 | resume gets no decisions | 9.3 | 失敗 7 件（agent-session） | the approval round trip (9.3) asks once per pending call and resumes with each answer as its decisio | AssertionError: expected {} to deeply equal { a1: 'approve', d1: 'deny' } |
| S21 | start gets another request | 9.1 | 失敗 1 件（agent-session） | the approval round trip (9.3) asks once per pending call and resumes with each answer as its decisio | AssertionError: the request reaches the agent once, unchanged: expected [ 'hello' ] to deeply equal [ 'Plan my week.' ] |
| S23 | agent-session.ts imports the agent module at run time | ADR-10 | **生き残り**（初回、9.2 で閉じた。単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| S24 | agent-session.ts reads an environment variable | 9.8 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) scripts/agent-session.ts reads no environme | AssertionError: expected '\n\n\n\n\n\nimport type {\n AgentFai…' not to match /\bprocess\.env\b/ |
| S26 | agent-session.ts declares an enum | erasable syntax | 単体は緑、**tsc** が失敗 1 件 | tsc: scripts/agent-session.ts | scripts/agent-session.ts(172,6): error TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled. |
| S27 | a type is imported without `import type` | erasable syntax | 単体は緑、**tsc** が失敗 6 件 | tsc: scripts/agent-session.ts | scripts/agent-session.ts(8,3): error TS1484: 'AgentFailure' is a type and must be imported using a type-only import when 'ver |
| S28 | a relative import loses its .ts extension | ADR-10 | **生き残り**（単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| W22 | scripts/agent-session.ts names the string-evaluation call in a comment | 8.2 | 失敗 1 件（agent-scans） | the repository code holds none of the forbidden patterns (8.1, 8.2) finds no eval( in src, scripts a | AssertionError: eval( found (never run a string as code): / scripts/agent-session.ts:1 eval(: expected [ { …(3) } ] to deeply |
| S22b | a rejection of the agent is swallowed and gives 1 | 9.5 | **生き残り**（初回、9.2 で閉じた。単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |

#### scripts/task-agent.ts（19 件。初回: 単体で失敗 15、tsc で失敗 2、生き残り 2。9.2 のあと: 単体で失敗 17、tsc で失敗 2、生き残り 0）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| W1 | the request is read from the command line | 9.2 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) holds the request as one string constant an | AssertionError: one const REQUEST = '...': Target cannot be null or undefined. |
| W2a | the pull command writes a literal model | 9.6 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) wires the terminal, the console and the pul | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /\bpullCommand:\s*`ollama pull \$\{OLL…/ |
| W2b | the model does not come from createOllamaModel() | 9.6 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) takes the model from createOllamaModel() an | AssertionError: createOllamaModel() must be called once: Target cannot be null or undefined. |
| W3 | no first task is titled as done | 9.2 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) holds the first tasks as one constant, one  | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /title:\s*"[^"\n]*\bdone\b[^"\n]*"/i |
| W4 | the store starts empty | 9.2 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) holds the first tasks as one constant, one  | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /createTaskStore\(\s*INITIAL_TASKS\s*\)/ |
| W5 | the script always thinks it has a terminal | 9.4 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) wires the terminal, the console and the pul | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /\binteractive:\s*process\.stdin\.isTT…/ |
| W5b | the script never thinks it has a terminal | 9.3 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) wires the terminal, the console and the pul | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /\binteractive:\s*process\.stdin\.isTT…/ |
| W6 | the exit code is not set | 9.5 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) builds the agent once and runs runAgentSess | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /process\.exitCode\s*=\s*await runAgen…/ |
| W7 | the terminal is not closed | 9.3 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) wires the terminal, the console and the pul | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /\bterminal\.close\(\)/ |
| W8 | errors go to the standard output | 9.1 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) wires the terminal, the console and the pul | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /\bconsole\.error\(/ |
| W9 | output goes to the standard error | 9.1 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) wires the terminal, the console and the pul | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /\bconsole\.log\(/ |
| W10 | the final list is always empty | 9.1 | **生き残り**（初回、9.2 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| W11 | task-agent.ts reads an environment variable | 9.8 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) scripts/task-agent.ts reads no environment  | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' not to match /\bprocess\.env\b/ |
| W12 | runAgentSession gets another request | 9.2 | **生き残り**（初回、9.2 で閉じた。単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| W13 | every question is answered y without asking | 9.3 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) wires the terminal, the console and the pul | AssertionError: expected '\n\n\n\n\n\n\nimport { createInterfac…' to match /\bterminal\.question\(/ |
| W16 | the session runs twice | 9.5 | 失敗 1 件（agent-script） | scripts/task-agent.ts, read as text only (9.2, 9.6, 9.8) builds the agent once and runs runAgentSess | AssertionError: runAgentSession( once: expected [ 'runAgentSession(', …(1) ] to have a length of 1 but got 2 |
| W18 | task-agent.ts declares an enum | erasable syntax | 単体は緑、**tsc** が失敗 1 件 | tsc: scripts/task-agent.ts | scripts/task-agent.ts(24,6): error TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled. |
| W19 | a type is imported without `import type` | erasable syntax | 単体は緑、**tsc** が失敗 1 件 | tsc: scripts/task-agent.ts | scripts/task-agent.ts(10,10): error TS1484: 'Task' is a type and must be imported using a type-only import when 'verbatimModu |
| W21 | scripts/task-agent.ts names the agent constructor in a comment | 8.1 | 失敗 1 件（agent-scans） | the repository code holds none of the forbidden patterns (8.1, 8.2) finds no new ToolLoopAgent in sr | AssertionError: new ToolLoopAgent found outside src/lib/ai/agent.ts (build every agent with createGuardedAgent): / scripts/ta |

#### tests/unit/helpers/repo-scan.ts（27 件。初回: 単体で失敗 19、tsc で失敗 0、生き残り 8。9.2 のあと: 単体で失敗 26、tsc で失敗 0、生き残り 1）

| ID | 変異 | 要件 | 結果 | 最初に落ちたテスト | メッセージ |
|----|------|------|------|--------------------|------------|
| R1 | line numbers are off by one (2) | 8.3 | 失敗 5 件（agent-contract,agent-scans,forbidden-apis） | the static scans find what they look for (control) finds each forbidden word, in code and in a comme | AssertionError: expected [ 2, 3 ] to deeply equal [ 1, 2 ] |
| R1b | line numbers are 0-based | 8.3 | 失敗 5 件（agent-contract,agent-scans,forbidden-apis） | the static scans find what they look for (control) finds each forbidden word, in code and in a comme | AssertionError: expected [ +0, 1 ] to deeply equal [ 1, 2 ] |
| R2 | the name is always the whole match, not the first capture group | 8.3 | **生き残り**（初回、9.2 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| R2b | the name is only the first capture group | 8.3 | 失敗 3 件（agent-scans） | each scan finds its pattern where one is written (8.4) reports the path, the line and the name of ea | AssertionError: expected [ { …(3) }, { …(3) }, { …(3) }, …(1) ] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(1) ] |
| R3 | only the first match of a line is reported | 8.3 | **生き残り**（初回、9.2 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| R4 | lines are split at CRLF only | 8.3 | 失敗 5 件（agent-contract,agent-scans,forbidden-apis） | the static scans find what they look for (control) finds each forbidden word, in code and in a comme | AssertionError: expected [ 1, 1 ] to deeply equal [ 1, 2 ] |
| R5 | the listing is not recursive | 8.6 | 失敗 4 件（agent-scans,forbidden-apis） | the scans reach the code they are about (8.6) reads a known file in each of src, scripts and tests,  | AssertionError: the scan must reach src: expected [ 'scripts/agent-session.ts', …(5) ] to include 'src/lib/ai/basics.ts' |
| R6 | directories are listed as files | 8.6 | 失敗 4 件（agent-scans,forbidden-apis） | the repository code holds none of the forbidden patterns (8.1, 8.2) finds no new ToolLoopAgent in sr | Error: EISDIR: illegal operation on a directory, read |
| R7 | the listing is not sorted | 8.6 | **生き残り**（初回、9.2 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| R7b | the listing is sorted in reverse | 8.6 | **生き残り**（初回、9.2 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| R8 | path separators are not turned into / | 8.6 | **生き残り**（単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| R9 | excluded paths are not excluded | 8.1, 8.6 | 失敗 8 件（agent-scans,forbidden-apis） | the repository code holds none of the forbidden patterns (8.1, 8.2) finds no new ToolLoopAgent in sr | AssertionError: new ToolLoopAgent found outside src/lib/ai/agent.ts (build every agent with createGuardedAgent): / src/lib/ai |
| R9b | excluded prefixes are not excluded | 8.1, 8.6 | 失敗 8 件（agent-scans,forbidden-apis） | the repository code holds none of the forbidden patterns (8.1, 8.2) finds no new ToolLoopAgent in sr | AssertionError: new ToolLoopAgent found outside src/lib/ai/agent.ts (build every agent with createGuardedAgent): / tests/fixt |
| R10 | a prefix is matched anywhere in the path | 8.6 | **生き残り**（初回、9.2 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| R10b | a file is excluded only when it matches every prefix | 8.6 | 失敗 4 件（agent-scans,forbidden-apis） | each scan finds its pattern where one is written (8.4) reports the path, the line and the name of ea | AssertionError: expected [] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(1) ] |
| R11a | the failure message has no title | 8.3 | 失敗 2 件（agent-scans,forbidden-apis） | the repository code holds none of the forbidden patterns (8.1, 8.2) words the failure as one `path:l | AssertionError: expected 'tests/fixtures/agent-scans/uses-forbi…' to be 'eval( found (never run a string as co…' // Object.is |
| R11b | the failure message is one line | 8.3 | 失敗 2 件（agent-scans,forbidden-apis） | the repository code holds none of the forbidden patterns (8.1, 8.2) words the failure as one `path:l | AssertionError: expected 'eval( found (never run a string as co…' to be 'eval( found (never run a string as co…' // Object.is |
| R11c | the finding line has an extra colon | 8.3 | 失敗 2 件（agent-scans,forbidden-apis） | the repository code holds none of the forbidden patterns (8.1, 8.2) words the failure as one `path:l | AssertionError: expected 'eval( found (never run a string as co…' to be 'eval( found (never run a string as co…' // Object.is |
| R11d | the finding line has no line number | 8.3 | 失敗 2 件（agent-scans,forbidden-apis） | the repository code holds none of the forbidden patterns (8.1, 8.2) words the failure as one `path:l | AssertionError: expected 'eval( found (never run a string as co…' to be 'eval( found (never run a string as co…' // Object.is |
| R11e | the finding line starts with the name | 8.3 | 失敗 2 件（agent-scans,forbidden-apis） | the repository code holds none of the forbidden patterns (8.1, 8.2) words the failure as one `path:l | AssertionError: expected 'eval( found (never run a string as co…' to be 'eval( found (never run a string as co…' // Object.is |
| R12 | only the first directory is listed | 8.6 | 失敗 4 件（agent-scans,forbidden-apis） | the scans reach the code they are about (8.6) reads a known file in each of src, scripts and tests,  | AssertionError: the scan must reach scripts: expected [ 'src/app/api/chat/route.ts', …(11) ] to include 'scripts/hello.ts' |
| R13 | hidden files are not listed | 8.6 | **生き残り**（初回、9.2 で閉じた。単体・tsc・biome・全体の vitest が緑） | （なし） |  |
| R14 | only .ts files are listed | 8.6 | 失敗 8 件（agent-scans,forbidden-apis） | each scan finds its pattern where one is written (8.4) reports the path, the line and the name of ea | AssertionError: expected [] to deeply equal [ { …(3) }, { …(3) }, { …(3) }, …(1) ] |
| R17 | paths are absolute, not relative to the root | 8.6 | 失敗 12 件（agent-scans,forbidden-apis） | each scan finds its pattern where one is written (8.4) reports the path, the line and the name of ea | Error: ENOENT: no such file or directory, open 'Users/Shared/codes/.sdd-fleet/005-tools-and-approval-8.1/tests/f |
| R18 | an excluded path is matched by its suffix | 8.6 | **生き残り**（初回、9.2 で閉じた。単体・tsc・全体の vitest が緑。biome は外した） | （なし） |  |
| R19 | files are lowercased before the scan | 8.3 | 失敗 6 件（agent-contract,agent-scans,forbidden-apis） | the static scans find what they look for (control) finds each forbidden word, in code and in a comme | AssertionError: expected [] to deeply equal [ 1, 2 ] |
| R20 | the first scanned file is skipped | 8.6 | 失敗 7 件（agent-contract,agent-scans,forbidden-apis） | the static scans find what they look for (control) finds each forbidden word, in code and in a comme | AssertionError: expected [] to deeply equal [ 1, 2 ] |

### control

変更しても主張が変わらない、または主張が無い変更。生き残るのが正しく、ハーネスが生き残りを報告できることの確認。

| ID | 変更 | ファイル | 結果 |
|----|------|----------|------|
| S25 | the typed line is lowercased (no observable change expected) | scripts/agent-session.ts | 生き残り（意図どおり） |
| W20 | the script passes its own limits (no claim expected) | scripts/task-agent.ts | 生き残り（意図どおり） |
| K2 | control, equivalent: the removed task is read by index instead of by destructuring | src/lib/ai/task-store.ts | 生き残り（意図どおり） |
| K3 | control, equivalent: maxRetries plus 0 | src/lib/ai/agent.ts | 生き残り（意図どおり） |
| K4 | control, equivalent: the agent constructor is written with two spaces (the one construction still counts) | src/lib/ai/agent.ts | 生き残り（意図どおり） |

### 生き残りの分類

8.1 の初回は、生き残り **48 件**を、(b) 等価・二重の防御・設計どおり（33 件）と、(c) テストで閉じる必要があるもの（15 件）に分け、(c) を C-1〜C-8 に
まとめてユーザーに上げた。そのあと、Codex のウェーブ 7 のレビュー（[.sdd/reviews/005-tools-and-approval-wave7-codex.md](../../.sdd/reviews/005-tools-and-approval-wave7-codex.md)）と、
ユーザーの判断（2026-12-04、タスク 9）で、分類を次のように直した。

- A82c・R10・R18 は (b) に置けない（MEDIUM）ので (c) に移した。A95b・R7・R7b・W12 は、根拠を直すと (b) の等価とは言えない（LOW）ので、(c) の C-5・C-8・C-6 の
  検査に含めた。
- T8・S28・A106 は、等価と言えず、契約も決まっていないので、(d) 開いた注にした。
- C-0 は任意の提案で、採らない（ユーザーの判断）。必要なテストの件数に含めない。
- (c) の 22 件は、9.1・9.2 のテストで全件閉じた。

実測は scratchpad の `evidence.mjs`（`node --conditions=react-server` で worktree の `agent.ts` などを絶対パスで読み、
`ai/test` のモックで動かす。コミットしない）で、元の木と変異の木の両方に同じ手順を走らせて比べた。

#### (c) 9.1・9.2 のテストで閉じた変異（22 件）

「提案」は 8.1 が上げた C-n。Codex が足したものは、その旨を書いた。メッセージは 9.1・9.2 のワーカーの報告から写した。

| ID | 変異（ファイル） | 提案 | 足したテスト（ファイル: 名前） | 落ちるメッセージ |
|----|------------------|------|--------------------------------|------------------|
| A95 | any decision that is not deny approves（agent.ts） | C-1 | `agent-approval.test.ts`: `treats the decision %j, which is neither approve nor deny, as a denial (3.7, 4.2, 4.7)` の 5 行（`"maybe"`・`"yes"`・`"APPROVE"`・`"approved"`・`""`）と、`runs only the call that is approved when the other decision is not one of the two (4.3, 4.2)` | 5 行: `the call was not approved, so it did not run: expected 1 to be +0`。混在: `expected [ 1, 1 ] to deeply equal [ 1, +0 ]` |
| A95c | a decision spelled yes (outside the type) approves（agent.ts） | C-1 | 同じ 5 行のうち `"yes"` の行 | A95 と同じ |
| A20b | every option key is spread into the SDK agent (before the fixed ones)（agent.ts） | C-2 | `agent-approval.test.ts`: `does not hand $name that is given anyway on to the SDK (run time side of 1.3)` の 4 行（`a temperature`・`a limit on the output tokens`・`a seed`・`a top-p value`） | `temperature of the first request: expected 0.9 to be undefined`（ほかの行は `maxOutputTokens`・`seed`・`topP` で同じ形） |
| A55 | every DOMException is a timeout（agent.ts） | C-4 | `agent-stop.test.ts`: `is not a timeout when the model throws $name and neither the time limit nor the caller's signal has fired (5.4)` の `a DOMException named AbortError` の行 | `the stop reason: expected 'timeout' to be 'error'` |
| A55b | the timeout check uses Error instead of DOMException（agent.ts） | C-4 | 同じテストの `a plain Error named TimeoutError` の行 | A55 と同じ |
| A98 | the history of a resumed run leaves out the approval answers（agent.ts） | C-5 | `agent-approval.test.ts`: `hands back, after a second pause, the request, each message of the run in order, and the approval answer without a reason (3.6, ADR-6, 4.7)` | `the order of the messages and of their parts: expected [...(3)] to deeply equal [...(4)]` |
| A95b | an approval carries a reason（agent.ts） | C-5（Codex の LOW で足した） | 同じテスト | `the answer follows what was handed back: expected {content:[{…(4)}]} to deeply equal {content:[{…(3)}]}` |
| A82c | the time limit is doubled（agent.ts） | 新（Codex の MEDIUM で (b) から移った） | `agent-stop.test.ts`: `the time limit is the one the caller gives (6.1, 6.2, ADR-11)` の 4 件。`gives the SDK $name of timeoutMs as the time limit, unchanged (6.2)` の 3 行（`a small value`・`an ordinary value`・`the ceiling`）と、`gives the SDK the default time limit, unchanged, when timeoutMs is left out (6.1)` | 例: `expected Set{ 1554 } to deeply equal Set{ 777 }`（指定が 777 のとき） |
| T6 | add keeps every key of the given object (the extra keys too)（task-store.ts） | C-3 | `task-store.test.ts`: `takes the ID from its own counter and keeps only the four fields, whatever else the given object holds (2.2, 2.7)` | `expected [ 'dueDate', 'extra', 'id', …(2) ] to deeply equal [ Array(4) ]` |
| T7b | add lets the caller choose the ID（task-store.ts） | C-3 | 同じテストと、`gives the initial tasks the same treatment: its own IDs and the four fields only (2.2, 2.7)` | `the caller cannot choose the ID: expected 'evil' to be 'task-1'` |
| W10 | the final list is always empty（task-agent.ts） | C-6 | `agent-script.test.ts`: `passes the REQUEST constant itself as the request, and reads the final list from the store the agent works on (9.1, 9.2)` | `toMatch` の `/^\s*listTasks:\s*\(\)\s*=>\s*store\.list\(\),\s*$/m` が一致しない |
| W12 | runAgentSession gets another request（task-agent.ts） | C-6（Codex の LOW で足した） | 同じテスト | `toMatch` の `/^\s*request:\s*REQUEST,\s*$/m` が一致しない。9.2 で入れた形は `request: REQUEST + " Different task."` で、未使用の変数を作らないので lint は通る（8.1 の形は `REQUEST` が未使用になり、biome が先に落とした） |
| S23 | agent-session.ts imports the agent module at run time（agent-session.ts） | C-6 | `agent-script.test.ts`: `scripts/agent-session.ts loads nothing at run time (ADR-10)` の ``has only `import type` statements, no dynamic import, no require and no re-export`` | `expected 'import { createGuardedAgent } from ".…' to match /^\s*import\s+type\s/` |
| S14e | the connection branch falls through to the next messages（agent-session.ts） | C-7 | `agent-session.test.ts`: `does not add the reason and the attempts of a failed call to the guidance for no response` | `expected 'Stopped: error\nCould not connect to …' not to contain 'retries-exhausted'` |
| S22b | a rejection of the agent is swallowed and gives 1（agent-session.ts） | C-7 | `agent-session.test.ts`: `a rejection of the agent is not a stop (9.5)` の `rejects, with the same error, when start rejects, and never resumes` | `promise resolved "{ exitCode: 1, ... }" instead of rejecting` |
| R2 | the name is always the whole match, not the first capture group（repo-scan.ts） | C-8 | `agent-scans.test.ts`: `the scan helpers on a small tree (8.3, 8.6)` の `reports the first capture group as the name, and each match of a line on its own` | 落ちる（文面は報告に残っていない） |
| R3 | only the first match of a line is reported（repo-scan.ts） | C-8 | 同じテスト | 3 件のはずが 2 件 |
| R13 | hidden files are not listed（repo-scan.ts） | C-8 | 同じ describe の `lists hidden files and the files of hidden directories, sorted whatever order the directories come in` | 落ちる（文面は報告に残っていない） |
| R10 | a prefix is matched anywhere in the path（repo-scan.ts） | C-8（Codex の MEDIUM で (b) から移った） | 同じ describe の `leaves out only the excluded path and the excluded prefix at the start of a path` | `scripts/examples/tests/fixtures/example.ts` が一覧から消える |
| R18 | an excluded path is matched by its suffix（repo-scan.ts） | C-8（Codex の MEDIUM で (b) から移った） | 同じテスト | `tests/unit/examples/tests/unit/agent-scans.test.ts` が一覧から消える |
| R7 | the listing is not sorted（repo-scan.ts） | C-8（Codex の LOW で足した） | 同じ describe の一覧のテスト（`lists hidden files …`）と除外のテスト（`leaves out only …`） | 落ちる（文面は報告に残っていない） |
| R7b | the listing is sorted in reverse（repo-scan.ts） | C-8（Codex の LOW で足した） | R7 と同じ | 同じ |

足した変異のうち、同じテストが落としたもの（279 件に含めない。全件が落ちた）。

- A82d（時間の上限を半分にする）: A82c の 4 件のうち 3 件が落ちる（`expected Set{ 388 } to deeply equal Set{ 777 }`）。値が 1 の行は、
  `Math.max(1, …)` で 1 のままなので通る。
- T7c（`{ id, ...task }`）: T7b と同じメッセージ。T7d（`task-<n>` を信用する）: `the counter goes on, whatever ID the caller gave: expected 'task-1' to be 'task-2'`。
- W24（スクリプトの最後の一覧が、エージェントの使うストアとは別のストアを読む）: W10・W12 と同じテストが落ちる。
- S14e-404（404 の案内が次の案内の行を足す）: `does not add the reason and the attempts of a failed call to the guidance for a 404` が `not to contain 'not-retryable'` で落ちる。
- S22b-resume（`resume` の reject も 1 にする）: `rejects, with the same error, when resume rejects after an answered pause` が S22b と同じ形で落ちる。
- R13b（隠しディレクトリの下を挙げない）: R13 と同じテスト。S23b（`import { type StoredTask }` に変える）: S23 と同じメッセージ。

A82c の観測の方法。SDK は `timeout.totalMs` を `AbortSignal.timeout(ms)` に渡すので、テストは `vi.spyOn(AbortSignal, "timeout")` で、発火しない信号を返し、
渡された数だけを読む。実時間を待たず、偽のタイマーも使わない（ADR-11 のとおり）。W10・W12 の検査は、1 項目を 1 行に書く形に頼る
（正規表現が行頭と行末に固定されている）ので、書式が変わると落ちる。

#### `mise.toml` の変異（9.9・9.10）

9.2 が `mise.toml` に 1 件ずつ一時的に入れ、戻した。既存の `agent-script.test.ts` の 9.9・9.10 のテストが、すべて落とした（テストは足していない）。

| ID | 変異 | 落ちたテスト | メッセージ |
|----|------|--------------|------------|
| M1 | `agent` タスクのコマンドを `node scripts/task-agent.ts` にする | ``runs one command, `node --conditions=react-server scripts/task-agent.ts` (9.9)`` | `expected [ 'node scripts/task-agent.ts' ] to deeply equal [ Array(1) ]` |
| M2 | `agent` タスクに 2 つ目のコマンドを足す | 同じ（9.9） | 同じ形 |
| M3 | `agent` タスクの説明を空にする | `has a description (9.9)` | 落ちる（文面は報告に残っていない） |
| M4 | `verify` に `{ task = "agent" }` を足す | `is not reached from the %s task (9.10)` の `verify` の行 | 落ちる（文面は報告に残っていない） |
| M5 | `verify` に `"mise run agent"` を足す | 同じ（`verify` の行） | 同じ |
| M6 | `agent` への参照を `security` に足す | 同じ it.each の `security` の行（`is not reached from the security task (9.10)`） | 落ちる（文面は報告に残っていない） |
| M7 | `verify` に `depends = ["agent"]` を足す | 同じ（`verify` の行） | 同じ |
| M8 | `task-agent.ts` を呼ぶスクリプトのコマンドを `verify` に足す | 同じ（`verify` の行） | `not to contain 'task-agent'` |
| M9 | `verify` から別のタスク（`preflight`）を経て `agent` に着くようにする | 同じ（`verify` の行） | 同じ |

`lefthook.yml` と CI のワークフローは、9.2 の境界の外なので変異を入れていない。`is not referenced by the git hooks or the CI workflows (9.10)` は、
変異で落ちることを確かめていない。

#### 8.1 が上げた提案と、閉じたタスク

- **C-1（高）** `resume` に `"approve"` 以外の決定（型を外した `"maybe"`・`"yes"`・`"APPROVE"`）を渡すと、ツールは実行されずストアが変わらず、
  モデルへの tool 結果は固定の拒否の文。承認の既定が「拒否」であることの固定（3.7、4.2、4.7）。→ 9.1 で閉じた（A95・A95c）。
- **C-2（中）** 固定のキーが上書きしない SDK のキー（`temperature` など）を型を外して足しても、1 回目の生成要求に届かない（1.2、1.3）。→ 9.1 で閉じた（A20b）。
- **C-3（中〜低）** `add` に `id` と余分なキーを持つオブジェクト（変数に入れて渡す）を渡しても、ID は `task-<n>`、キーは 4 つだけ（2.2、2.7）。→ 9.2 で閉じた（T6・T7b）。
- **C-4（低）** 呼び出し側の合図が発火していないとき、モデルが投げる `DOMException` の `AbortError` と、`name` が `TimeoutError` のプレーンな `Error` は `error`
  （5.4、ADR-3）。→ 9.1 で閉じた（A55・A55b）。
- **C-5（低）** 2 回続く承認の 2 回目の承認待ちの `history` の役割と部品の順（3.6、ADR-6）。Codex の指摘で、承認の応答が `reason` を持たないこと（ADR-12）を足した。
  → 9.1 で閉じた（A98・A95b）。
- **C-6（低）** `task-agent.ts` が `listTasks: () => store.list()` を渡すこと（W10）、`scripts/agent-session.ts` が実行時の import を持たないこと（S23、ADR-10）。
  Codex の指摘で、`request` に定数 `REQUEST` を渡すこと（W12）を足した。→ 9.2 で閉じた（`agent-script.test.ts`）。
- **C-7（低）** 接続できない・404・その他の 3 つの案内が互いの行を出さないこと（S14e、9.7）、`start` が reject したら `runAgentSession` も reject すること（S22b）。
  → 9.2 で閉じた（`agent-session.test.ts`）。
- **C-8（低）** 一時ディレクトリの小さな木で、`findPattern` が捕獲群の違うパターンの `name`（R2）と 1 行の 2 件の一致（R3）を返し、`listFiles` が隠しファイルを挙げること
  （R13）。Codex の指摘で、先頭以外に除外の接頭辞を持つパスと、末尾だけが除外のパスに一致するパスを除外しないこと（R10・R18）、一覧が安定した順であること
  （R7・R7b）を足した。→ 9.2 で閉じた（`agent-scans.test.ts`）。
- **C-0（任意）** 既定値と天井の数値（ADR-8 の 3 組）を固定する 1 件。A6d〜A7c を落とす。tasks.md 3.1「数値を書かない」と NFR「数分を超えない」の読み方を改める判断
  だったので、必要なテスト（C-1〜C-8）とは分け、ユーザーの判断（2026-12-04）で採らなかった。A6d〜A7c は (b) のまま。

#### (b) 等価・二重の防御・設計どおり（23 件）

| ID | 変異 | 分類の理由 |
|----|------|------------|
| A6d | default maxSteps 8 -> 9 (still valid)（src/lib/ai/agent.ts） | 既定値を 1 つ変えても天井以下。tasks.md 3.1「既定値と天井は定数から読み、数値を書かない」の設計で、テストは `DEFAULT_AGENT_LIMITS` を読む。既定値が天井以下であること（6.7）は A6・A6b・A6c が固定する。数値の根拠は ADR-8 と R-1 (d)。数値そのものを固定するかは C-0（任意）に挙げ、ユーザーの判断（2026-12-04）で採らなかった。 |
| A6e | default maxTotalTokens 20 000 -> 20 001 (still valid)（src/lib/ai/agent.ts） | A6d と同じ（`maxTotalTokens` の既定値）。 |
| A6f | default timeoutMs 120 000 -> 120 001 (still valid)（src/lib/ai/agent.ts） | A6d と同じ（`timeoutMs` の既定値）。 |
| A7 | ceiling of maxSteps 20 -> 21（src/lib/ai/agent.ts） | 天井を 1 つ上げても、テストは天井を `AGENT_LIMIT_CEILINGS` から読み、「天井 + 1 を拒む」「天井そのものを受ける」は動いた天井に追従する（A10・A11 が境界の比較を固定）。数値は ADR-8。C-0（任意、採らなかった）。 |
| A7b | ceiling of maxTotalTokens 100 000 -> 100 001（src/lib/ai/agent.ts） | A7 と同じ（`maxTotalTokens` の天井）。 |
| A7c | ceiling of timeoutMs 300 000 -> 300 001（src/lib/ai/agent.ts） | A7 と同じ（`timeoutMs` の天井）。NFR「1 回の実行が数分を超えない」は数値でしか表せない。 |
| A44 | answers are never collected（src/lib/ai/agent.ts） | 応答済みの要求を除く処理（`unansweredApprovalIds` の `answered`）。`agent` が返す承認待ちの `history` では、最後の assistant メッセージの承認の要求に、応答がまだ付いていない。assistant メッセージのあとに `tool` メッセージが続くことはある（`listTasks` と承認待ちが同じステップにある実行は、末尾が `assistant`、`tool` の順になる。`agent-approval.test.ts` の `carries a history that can be handed back: the request, then what the model said (3.6)` が固定する）が、その `tool` メッセージが持つのは先に実行された呼び出しの結果で、`tool-approval-response` ではない。`answered` に入るのは `tool-approval-response` だけなので、返された履歴をそのまま渡す限り、変異との違いは出ない。差が出るのは、最後の assistant メッセージのあとに応答を手で足した履歴だけで、ADR-7（履歴の改ざんは扱わない）の対象外。（8.1 の「承認待ちの履歴は assistant メッセージで終わる」は誤りで、Codex の指摘で直した。） |
| A56b | the setting error made from InvalidToolApprovalError loses the approval ID（src/lib/ai/agent.ts） | SDK の `InvalidToolApprovalError` を設定エラーに変える枝（ADR-2 の二重の防御）の中身。`resume` の事前検査が同じ入力を先に拒むので、この枝は公開の API からは届かない。A56c が枝ごと無効にしても緑なのも同じ理由。 |
| A63b | the attempts of a failure are counted for no retries（src/lib/ai/agent.ts） | `toCallFailedError` の第 2 引数は、`RetryError` に包まれていない再試行できる `APICallError` を `retries-exhausted` に数えるときだけ効く（`basics.ts` 103〜110 行）。agent は `maxRetries` が 2 なので SDK が必ず `RetryError` に包み、その枝は読まれない。 |
| A78 | the tool-without-execute ending gives another failure（src/lib/ai/agent.ts） | `tool-without-execute` の終わり方。agent の 3 つのツールはすべて `execute` を持つので SDK がこの値を返すことは無い。`switch` の網羅は typecheck が守る（コードのコメント）。 |
| A79 | an unknown ending is reported as completed（src/lib/ai/agent.ts） | `stoppedBy` が無いときの枝。`ToolLoopAgent` は必ず値を入れる（3.4 の Notes）。届かない。 |
| A101 | the answers follow the order of the decisions, not the order asked（src/lib/ai/agent.ts） | 応答の並びを、聞いた順から決定のキーの順に変える。実測: 2 件の `addTask` を承認し、決定のキーを逆順に渡しても、追加された順と ID は変わらない（`task-1 First`、`task-2 Second`）。SDK は応答の並びではなく承認 ID で突き合わせる。 |
| A101b | the decision keys are read in reverse order（src/lib/ai/agent.ts） | A101 と同じ。ほかに変わるのは、履歴にない ID が複数あるときの `approvalIds` の並びだけ。 |
| S5d | a plain object with an ended-input code also counts（scripts/agent-session.ts） | プレーンなオブジェクトで `code` を持つものも「入力が終わった」に数える。`readline/promises` が問いを拒否するのは `Error` のインスタンスだけ。 |
| S15l | the task line shows the whole object as well（scripts/agent-session.ts） | 最後の一覧の行に、タスクの JSON も足す。テストは `toContain` で各項目を確かめ、9.1 は行の形を決めていない。ストアの中身は 9.8 が表示を許す。 |
| R8 | path separators are not turned into /（tests/unit/helpers/repo-scan.ts） | 区切りを `/` に直さない。macOS と Linux では区切りが元から `/` で同じ。`sep` の import が余るので biome も失敗する。 |
| A42c | an approval that a later message answers is still asked for（src/lib/ai/agent.ts） | A44 と同じ変異の別の書き方（応答済みを除かない）。分類の根拠も A44 と同じ（返された履歴では、最後の assistant の承認の要求に応答が付いていない）。 |
| A43c | a history without an assistant message throws in the pre-check（src/lib/ai/agent.ts） | 手で組んだ、assistant メッセージを持たない履歴。agent の結果にはこの形が無い。どちらも `resume` は reject してモデルとツールを呼ばず、違いは投げるエラーの種類だけ。 |
| A43d | an assistant message with plain text content throws in the pre-check（src/lib/ai/agent.ts） | 手で組んだ、最後の assistant メッセージの内容が文字列の履歴。agent の結果にはこの形が無い（承認待ちの assistant メッセージは必ず `tool-approval-request` の部品を持つ）。 |
| A56c | the SDK's InvalidToolApprovalError is not turned into a setting error (the imports stay used)（src/lib/ai/agent.ts） | A56b と同じ（枝を無効にする。import は使われたままにして biome に落とされない形）。 |
| A78c | the tool-without-execute ending reports completed（src/lib/ai/agent.ts） | A78 と同じ。 |
| A37b | the system text drops the sentence that says the writes need approval（src/lib/ai/agent.ts） | system 文の 3 文目。1.6 が求めるのは「ツール結果はデータ」と「拒否された呼び出しを繰り返さない」の 2 つの指示で、これを消す A36・A37 は失敗する。承認の要否はコードが決める（3.7）ので、この文は案内にすぎない。 |
| A37c | the system text drops the first sentence (what the model manages)（src/lib/ai/agent.ts） | A37b と同じ（1 文目、何を管理するかの案内）。 |

#### (d) 開いた注（契約が決まっていない。ユーザーの判断が要る、3 件）

**振り返りでの解消（2026-12-04）**: ユーザーの指示で推奨案を採り、3 件とも契約を決めてテストで閉じた（[spec.md](spec.md)
Clarifications「Session 2026-12-04（振り返り）」、[pdca/do.md](pdca/do.md)「Reflection follow-up」）。T8 は実装を写しに変え、
変異前の実装（参照を返す）で新しいテストが落ちる（RED）。S28 は `tests/unit/node-run-imports.test.ts` を足し、`agent-session.ts` と
`task-store.ts` の型だけの import から `.ts` を外す変異で、どちらもそのテストだけが落ち、`tsc` は緑のまま。A106 は写しを外す変異
（`this.approvalIds = approvalIds`）で新しいテストだけが落ちる。生き残りは 23 件（すべて (b)）、(c) 0 件、(d) 0 件。

8.1 は (b) に置いたが、Codex のウェーブ 7 のレビューで、(b) の理由が足りないとされたもの。テストは足していない。

| ID | 変異 | 分類と根拠 | 決めること |
|----|------|------------|------------|
| T8 | add returns a copy of the stored task（src/lib/ai/task-store.ts） | **非等価**。`StoredTask` で `readonly` なのは `id` だけで、`title` などは書き換えられる。`add` の返り値の `title` を書き換えると、現行版ではストアの中身も変わり、T8 では変わらない。8.1 は「観測できる違いは参照の同一性だけ」と書いたが、返り値の編集がストアに伝わるかどうかも違いになる。`list()` は写しを返し、T2 がそれを固定する。`add` の返り値がストアの本体の参照か写しかを決める契約は、9.2 の確認では spec に無い（コードのコメントは `returns the stored task`） | 返り値をストアの本体の参照とする（現行）か、写しとするか。決まれば 1 件のテストで固定できる |
| S28 | a relative import loses its .ts extension（scripts/agent-session.ts） | **実行時は等価、規則の検査が漏れる**。スクリプトの相対 import はすべて `import type` で、Node の型の除去が実行前に消す。tsc（bundler の解決）も拡張子の無い相対 import を受け付ける。一方、`AGENTS.md` は、Node が直接実行するコードの相対 import に `.ts` の拡張子を求め、`mise run typecheck` が強制すると書く。型だけの import では、ゲートが拡張子の有無を見ないので、S28 を捕まえない（実行時の import なら Node が読み込みで失敗する） | 型だけの相対 import の `.ts` を静的な検査で強制するか、型だけの import を `AGENTS.md` の規則の対象外と書くか |
| A106 | AgentConfigError keeps the caller's array（src/lib/ai/agent.ts） | **`resume` 経由に限れば等価**。エラーは `resume` が自分で作った配列だけで作り、その配列を持ち続ける道が無い。ただし `AgentConfigError` は公開のクラスで、コンストラクターは渡された配列を写す（`[...approvalIds]`）。公開コンストラクターに可変配列を渡し、あとで書き換える呼び出し側には、違いが見える。spec・plan は `approvalIds` が `readonly string[]` だと書くだけで、写すことは契約にしていない | 写すことを契約にするなら、1 件のテスト（可変配列を渡し、あとで書き換えても `approvalIds` が変わらない）。しないなら (b) に戻す |

### 限界と注意

- 変異は **279 件**、人が選んだ。網羅ではなく、`tasks.md` 8.1 が挙げた 5 ファイルの主張（コードのコメントと tasks の
  「決定」「PROVE」に書かれたもの）と、各タスクの PROVE の変異（上の対応）を含む。
- 型の主張（`Exact`、`@ts-expect-error`、`expectTypeOf`、`erasableSyntaxOnly`、`verbatimModuleSyntax`）は Vitest では動かず、②（tsc）が
  受け持つので、AT1〜AT7 と S26・S27・W18・W19 は tsc の失敗を kill に数えた。AT1〜AT7 は、テストのファイル
  （`agent-contract.test.ts`、`agent-approval.test.ts`）のエラーを含む（AT4・AT7 は `agent.ts` 自身の型エラーも出る）。
- A68（`stopWhen` から `isStepCount` を外す）は、assertion では落ちず、`agent-stop.test.ts` のテストの worker が
  `SIGABRT` で異常終了した（歯止めの無いモックのループがメモリを使い切る）。kill に数えるが、弱い kill。同じ主張の A69（上限が 1 つ多い）は
  assertion で落ちる。
- `mise.toml` の `agent` タスクの変異（9.9、9.10）は、8.1 の境界のファイルに無いので、8.1 では行わなかった。8.1 は 9.9・9.10 の検査
  （`agent-script.test.ts`）をタスク 4.2 の PROVE（`process.env` の行を足す）が確かめたと書いたが、その変異が落としたのは
  `reads no environment variable (9.8)` だけで（`pdca/do.md`）、9.9・9.10 の証拠にならなかった（Codex、ウェーブ 7）。9.9・9.10 の非空虚は、
  9.2 が `mise.toml` に一時的に入れた M1〜M9 が、既存の 9.9・9.10 のテストを落としたことで確かめた（上の「`mise.toml` の変異」）。
  `lefthook.yml` とワークフローの側の検査は、変異で確かめていない。
- 解説の課題 1（`TOOL_APPROVAL` から `deleteTask` を外す）は、R-3 の A21（失敗 21 件）と同じ種類の変異。9.3 のワーカーは、解説の失敗の文を
  確かめるためにこの変異を入れ直そうとしたが、auto モードの分類器に拒否されて、入れ直せなかった。解説の失敗の文（1 つの例と、混在の筋書きでは
  別の assertion で落ちるという説明）は、テストを読んで書いた。この変異を走らせたのは、タスク 6 のワーカーが先に行った 1 回
  （`agent-approval.test.ts` の 6 つの `describe` が落ち、`tsc` は緑）で、9.3 では再実行していない。
- 走査（8.1、8.2）の実ファイルへの効きは、W21（`scripts/task-agent.ts`）・W22（`scripts/agent-session.ts`）・W23
  （`src/lib/ai/task-store.ts`）のコメントに禁止の語を書く変異で確かめた。いずれも `agent-scans.test.ts` が、path・行・名前を挙げて失敗する。
- 単体テストが緑の変異（生き残り）に対する ③ の biome は、書式・未使用・import の並びの指摘で変異そのものを落とすことがある。そのため
  表の「生き残り」の注に、biome を外した変異を明記した。
- スクラッチ: `harness.py`・`mut_agent.py`・`mut_rest.py`・`mut_fix.py`・`evidence.mjs`（scratchpad、コミットしない）。

## R-4 最終の確認（タスク 8.2、2026-12-04）

- 環境: HEAD `144f6c4`。確認日 2026-12-04。スクリプト（`verify.sh`）とログはスクラッチに置いた（コミットしない）。
- (a) 10.10 のオフライン: ネットワークを切る作業はしなかった。その代わりに、macOS の `sandbox-exec` で外向きの通信を拒否した
  （プロファイルは `(allow default)`、`(deny network-outbound)`。`localhost:*` と Unix ソケットだけは許可。Playwright が起こす
  ポート 3100 のサーバーに届くようにするため）。API キーに見える名前の環境変数（`_API_KEY`・`_TOKEN`・`_SECRET` で終わるもの。
  このシェルでは 2 個）は、`env -u` で外して両方の実行に渡した（値は表示していない）。
  - 遮断の確認: `fetch('https://1.1.1.1')` は、サンドボックスの外では TLS の段階まで進む（`UNABLE_TO_GET_ISSUER_CERT_LOCALLY`。
    つまり接続はできている）。サンドボックスの中では `EPERM`（接続そのものを拒否された）。
  - 外向きを拒否した状態: `mise run verify` が終了コード 0、23 秒。`check:model-ids` は `scanned 80 files, 0 findings`、
    gitleaks は `168 commits scanned`・`no leaks found`、`Test Files 29 passed (29)`、`Tests 1123 passed (1123)`、`@smoke` 2 passed。
  - 接続した状態（キーは同じように外した）の `mise run verify`: 終了コード 0、23 秒、件数も同じ。オフラインでも接続していても
    合否は同じ。
  - 限界: サンドボックスが止めるのは、プロセスが自分で開く外向きの接続。DNS の名前解決は Unix ソケット経由で
    `mDNSResponder` が行うので、サンドボックスの中でも名前は引ける。ネットワークそのものを切ったわけではない。
  - 再現の手順（`verify.sh` の中身。値は出さない）:

    ```
    # deny-net.sb
    (version 1)
    (allow default)
    (deny network-outbound)
    (allow network-outbound (remote ip "localhost:*"))
    (allow network-outbound (remote unix-socket))
    ```

    ```bash
    KEYS=(); while IFS= read -r k; do [ -n "$k" ] && KEYS+=("$k"); done \
      < <(env | cut -d= -f1 | grep -E '(_API_KEY|API_KEY$|_TOKEN$|_SECRET$)' || true)
    UNSET=(); for k in ${KEYS[@]+"${KEYS[@]}"}; do UNSET+=(-u "$k"); done
    # probe (outside, then inside the sandbox)
    node -e "fetch('https://1.1.1.1',{signal:AbortSignal.timeout(5000)}).then(r=>console.log('ONLINE',r.status),e=>console.log('BLOCKED',e.cause?.code??e.name))"
    sandbox-exec -f deny-net.sb node -e "<same>"
    env ${UNSET[@]+"${UNSET[@]}"} mise run verify                          # online
    sandbox-exec -f deny-net.sb env ${UNSET[@]+"${UNSET[@]}"} mise run verify  # outbound denied
    ```
- (b) NFR の実行時間: `pnpm exec vitest run` で段 5 の 7 ファイル（`agent-approval`・`agent-contract`・`agent-scans`・
  `agent-script`・`agent-session`・`agent-stop`・`task-store`）と `forbidden-apis.test.ts` を `--reporter=json` で走らせた。
  終了コード 0、304 件合格。コマンドは `pnpm exec vitest run tests/unit/agent-approval.test.ts tests/unit/agent-contract.test.ts
  tests/unit/agent-scans.test.ts tests/unit/agent-script.test.ts tests/unit/agent-session.test.ts tests/unit/agent-stop.test.ts
  tests/unit/task-store.test.ts tests/unit/forbidden-apis.test.ts --reporter=json --outputFile=timing.json`。時間は
  `timing.json` の `testResults[].assertionResults[].duration` を降順に並べて取った。
  - モックだけのテストで最も遅いもの: 102.8 ms。`agent-stop.test.ts` の `uses a default time limit that is not cut short when
    timeoutMs is left out (6.1)`。次は同じファイルの時間切れの検査で、52〜53 ms（ADR-11 の短い実時間の上限）。ファイルごとの
    最大値は、`agent-approval` 24.1 ms、`agent-scans` 24.8 ms、`forbidden-apis` 15.0 ms、`agent-session` 4.3 ms、`task-store`
    2.4 ms。どれも 1 秒より短い。
  - 子プロセスを起こすテストは別に数える。`agent-contract.test.ts` の 1.7（`node` を起こす）は、既定の条件で 311.0 ms、
    `react-server` の条件で 124.8 ms。`agent-script.test.ts` の 9.9・9.10（`mise tasks ls --json`）は 216.9 ms。
    子プロセスのテストを含めても、1 秒を超えたものは 0 件。
  - 注: 実測はすべて 1 秒未満だが、plan の「すべての `describe` は 1 件 1 秒の `timeout`」は完全には満たしていない。
    `task-store.test.ts` の `describe` に `{ timeout: 1000 }` が無いのは、ウェーブ 7 のレビュー（`.sdd/reviews/005-tools-and-approval-wave7-r2-codex.md`）で
    既存の LOW とされ、follow-up として残っていた。段 5 の振り返り（2026-12-04）で 4 つの `describe` に `{ timeout: 1000 }` を足して閉じた
    （`pdca/do.md`「Reflection follow-up」）。
- (c) 12.1: `git diff --quiet main -- package.json pnpm-lock.yaml` は終了コード 0（差分なし）。段 5 は依存を足していない。
  依存の検査を含む `repo-policy.test.ts`（52 件）は (a) の verify の中で緑。
- (d) 12.2: I-1〜I-9（9 節）と R-1〜R-3 が揃っている。`pnpm ls --depth 0` の結果は `ai@7.0.183`、`zod@4.6.7`、
  `@ai-sdk/openai-compatible@3.0.96`、`@ai-sdk/react@4.0.188`。「External dependencies」に書いた版と同じなので、確かめ直しは要らない。
- (e) 12.3・12.4: `mise run check:model-ids` は (a) のとおり 0 件。唯一の定義を走査する `chat-contract.test.ts`（132 件）は、
  `repo-policy.test.ts`・`docs-structure.test.ts` と一緒に単独で走らせて（`pnpm exec vitest run tests/unit/chat-contract.test.ts
  tests/unit/repo-policy.test.ts tests/unit/docs-structure.test.ts`）、3 ファイル・202 件（132 + 52 + 18）が合格。(a) の verify の中でも緑。
- (f) R-2 の「6・7.1・7.2」の行: 散文のタスク。GREEN は `docs-structure.test.ts`（18 件）が (a) の verify の中で緑であること。
  RED と非空虚は、9.3 の PROVE（壊したリンクで落ち、戻すと通る。`pdca/do.md`）を根拠にする。
- (g) CI と同じ確認（接続した状態）: `mise run e2e:all` は終了コード 0、22 passed（13.0 秒）。
  **`mise run security` は終了コード 1**。osv-scanner は 231 packages を調べ、`cross-spawn@7.0.6` に GHSA-ghv9-86vm-4v8m
  （Critical、CVSS 9.2）と GHSA-m6qr-m48x-3xhh（High、CVSS 8.3）を報告した。どちらも 7.1.0 で直っている。
  `mise run security:audit`（`pnpm audit --audit-level=high`）も同じ 2 件で終了コード 1。経路は
  `@ai-sdk/react@4.0.188 > @ai-sdk/mcp@2.0.106 > cross-spawn@7.0.6`。
  - 振り分け: **段 5 が入れたものではない**。(c) のとおり lockfile は `main` と同じなので、`main` でも同じ結果になる。
    いまの advisory のデータベースでは報告されるが、段 5 の差分が原因ではない（advisory の公開日はここでは確かめていない）。
  - 影響: pre-push フック（`security:osv`）と CI の必須ジョブ `verify`（`mise run security`）が、このままでは落ちる。直すには
    依存の版を上げる必要があり、8.2 の境界（research.md）の外になる。`fix(security):` のコミットで別に直すかどうかはユーザーが決める
    （`AGENTS.md` の「Version bumps」、24 時間ルール）。
  - 解消（2026-12-04、`0070588`）: ユーザーの判断で、lockfile の `cross-spawn` だけを 7.1.2 に上げた
    （`pnpm update cross-spawn --depth Infinity`）。7.1.2 は `@ai-sdk/mcp` が要求する範囲 `^7.0.6` に入り、2026-11-29 公開なので
    24 時間の待ち期間を満たす。`package.json` は変えていない。上げたあとの `mise run security` は終了コード 0
    （osv-scanner `No issues found`、231 packages。`pnpm audit` `No known vulnerabilities found`）。`mise run gate` は 29 files、
    1123 tests、`@smoke` 2 passed で緑。
