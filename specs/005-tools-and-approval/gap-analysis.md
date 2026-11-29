# Gap Analysis: 005-tools-and-approval

## 分析の要約

- **範囲**: 新規が中心。エージェント生成関数とタスクストア・ツール 3 つ、承認待ちと停止の 2 つの結果、設定エラー、
  `new ToolLoopAgent`・`eval`・`new Function` の走査、エージェントスクリプト、解説を新しく作る。既存の拡張は、段 4 の
  `TASK_SCHEMA` と段 2 の `toCallFailedError` の再利用、段 4 の走査関数の一般化、mise のタスク、統治文書。新しい第三者依存は
  要らない（`ai` 7.0.183 と `zod` 4.6.7 の `ToolLoopAgent`・`toolApproval`・`stopWhen`・`timeout`・`abortSignal` で足りることを
  実行で確認済み）。
- **SDK は要件の大半をそのまま満たす（実測 G-1〜G-4）**: `toolApproval: { addTask: "user-approval", deleteTask: "user-approval" }`
  で、承認が必要な呼び出しは実行されず `stoppedBy: "approval"` になる。同じステップの `listTasks` は実行される（3.3）。承認・
  拒否の応答を `role: "tool"` のメッセージで渡すと再開でき、拒否は `execution-denied` のツール結果としてモデルに届く（4.2）。
  履歴にない承認 ID は `InvalidToolApprovalError` で、ツールもモデルも呼ばれない（4.5）。入力スキーマに合わない呼び出しは
  承認を求めず実行もされない（2.6）。
- **SDK だけでは満たせない要件が 4 つある（C1〜C4）**: (C1) 承認待ちの一部にしか応答がないと、SDK は**承認された方を実行して
  から** `MissingToolResultsError` を投げる（4.4 に反する）。(C2) 開始時点で発火済みの中断の合図があっても、SDK は**モデルを
  呼んで普通に終わる**（5.6 に反する）。(C3) 時間切れ・中断・呼び出しの失敗は例外として投げられ、そこまでのステップ数と
  usage が結果に残らない（5.9）。(C4) `stoppedBy: "stop-condition"` はどの条件で止まったかを区別しない（5.2 と 5.3）。
  どれもエージェントのモジュール側の小さな処理（事前検査、`onStepFinish` での記録、例外の分類）で埋められる。
- **改ざんされた履歴への備えが SDK にある（C5）**: `experimental_toolApprovalSecret` を設定すると、承認の要求に HMAC の署名が
  付き、入力を書き換えた履歴と、要求ごと作った偽の承認が `InvalidToolApprovalSignatureError` で拒否される。spec の前提は
  「履歴の中身全体の改ざんは扱わない」だが、`experimental_` の API で入門段に足すかは plan で決める。
- **推奨の候補**: 方針 H（新しい `agent.ts` に SDK の `ToolLoopAgent` を 1 つ閉じ込め、C1〜C4 の穴をその前後の検査で埋める。
  ストアとツールは同じファイルか別ファイル）。決めるのは plan。

## 要件ごとの分類

凡例: ✅ 既存で満たす / 🔧 既存を拡張 / 🆕 新規。根拠は 2026-11-29 時点の `main`（`9ad4d75`）と、scratchpad での実行
（`ai` 7.0.183、`zod` 4.6.7、`MockLanguageModelV4`、ネットワークなし）。実測の番号は下の「実測の記録」。

| 要件 | 分類 | 根拠と不足 |
|------|------|------------|
| 1 生成関数（1.1〜1.8） | 🆕 | `src/lib/ai/agent.ts` は無い。`new ToolLoopAgent`・`eval(`・`new Function` は `src/`・`scripts/`・`tests/` に 0 件（grep）。流用できるのは `ModelObject`（[basics.ts:9](../../src/lib/ai/basics.ts#L9)）、`server-only` の付け方、`instructions` で system 文を渡す形（`ToolLoopAgent` の constructor も `instructions` を持つ、G-1）。1.3 は段 2 の `@ts-expect-error` の形（[llm-call-basics-contract.test.ts:31-54](../../tests/unit/llm-call-basics-contract.test.ts#L31-L54)）、1.7 は子プロセスで読み込む形（同 93-122 行）を流用できる |
| 2 ストアとツール（2.1〜2.8） | 🆕 | ストアは無い。`addTask` の入力は段 4 の `TASK_SCHEMA`（[extract-task.ts:41-45](../../src/lib/ai/extract-task.ts#L41-L45)、`z.strictObject`）をそのまま使える（2.5）。実測 G-3: `deleteTask` に `{ id: 5 }` を渡すと、呼び出しは `invalid: true` になり、承認を求めず、実行されず、エラーのツール結果がモデルへ返ってループが続く（2.6）。2.4 の「見つからない」は `execute` の戻り値で表せる |
| 3 承認待ち（3.1〜3.7） | 🆕 | 実測 G-1: `stoppedBy: "approval"`、`content` に `tool-approval-request`（`approvalId`、`toolCall.toolName`、`toolCall.input`、`toolCall.toolCallId`）。`input` は入力スキーマで検証済みの値（3.4）。`approvalId` は SDK が作るランダムな文字列（`aitxt-...`）なので、テストは結果から読む。`responseMessages` が再開用の履歴（3.6）。3.7 は `toolApproval` をモジュールの定数にして、生成関数の引数に出さなければ満たせる（`prepareCall` も使わない） |
| 4 再開（4.1〜4.7） | 🔧 | 4.1〜4.3・4.5・4.6 は SDK が満たす（G-2）。**4.4 は SDK では満たせない**（G-2: 2 件のうち 1 件だけ承認すると、承認した `deleteTask` が実行されてから `MissingToolResultsError`。課題 C1）。4.5 は SDK の `InvalidToolApprovalError` を設定エラーへ変える必要がある。4.7: SDK は応答の `reason` を `execution-denied` の `reason` としてモデルへ渡す（G-2）ので、呼び出し側の文字列を通さず固定の文にする |
| 5 停止条件と停止理由（5.1〜5.11） | 🔧 | 5.1 は `stoppedBy: "model"`。5.2 は `isStepCount(n)`（G-4: 3 ステップでモデル 3 回、ツール 3 回）。5.3 は usage を足す独自の停止条件で書ける（G-4）。ただし `stoppedBy` は両方とも `"stop-condition"`（課題 C4）。5.4 は `timeout: { totalMs }` で `TimeoutError`、5.5 は `abortSignal` で `AbortError`、5.7 は `APICallError`（再試行なし）か `RetryError` が投げられる（G-5）。投げられるとステップ数と usage が残らない（課題 C3）。**5.6 は SDK では満たせない**（G-5: 発火済みの合図でもモックが呼ばれ、`stoppedBy: "model"` で終わる。課題 C2）。5.7 の 2 分類は `toCallFailedError`（[basics.ts:103-112](../../src/lib/ai/basics.ts#L103-L112)、公開済み）で作れる。5.8 の優先順位は前提どおりに組める: 最後のステップでモデルが答えを終えていれば `stoppedBy: "model"` になり（G-4「上限のステップで終える」）、承認が要るステップは上限でも `stoppedBy: "approval"`（G-4） |
| 6 上限の設定（6.1〜6.7） | 🔧 | 段 2 の `validate` と `CallConfigError`（[basics.ts:46-97](../../src/lib/ai/basics.ts#L46-L97)）、段 4 の `ExtractConfigError` が同じ考え方。項目名（`maxSteps` など）と天井の数値は plan で決める。`timeout` は SDK が値を検査しない（`ToolLoopAgent` は検査しないと `node_modules/ai/docs/03-agents/07-workflow-agent.mdx` の 816 行目に書かれている）ので、ラボで検査する |
| 7 データとしての扱い（7.1〜7.3） | 🆕 | 実測 G-1: `listTasks` の結果は `role: "tool"` の `tool-result`（`output.type: "json"`）としてだけ次の生成要求に入り、system 文には入らない（7.2）。7.1 は 3.1 と同じ仕組みで満たせる（承認の要否は入力やツール結果で変わらない） |
| 8 走査（8.1〜8.6） | 🔧 | 段 4 の [forbidden-apis.test.ts](../../tests/unit/forbidden-apis.test.ts) が、一覧（`listFiles`）、除外、行番号つきの検出、fixture による空振りの確認、走査の届き方の確認を持つ。ただし関数はそのファイルの中に閉じていて、パターン（`FORBIDDEN_API_PATTERN`）も固定。8.1 は「`agent.ts` だけは許す」除外が要り、8.5 は逆向きの検査（ちょうど 1 か所）が要る。段 4 の振り返り Next Actions 5（`readdirSync` と `git ls-files`、コメントの対照が `.txt` にしか無い）は plan で決める |
| 9 スクリプト（9.1〜9.10） | 🔧 | [scripts/extract-task.ts](../../scripts/extract-task.ts) が同じ形（接続できない・モデルが無いの説明、`createOllamaModel`、`node --conditions=react-server`）。新しいのは y/n の対話と、端末でないときの扱い（9.3、9.4）。Node の `node:readline/promises` と `process.stdin.isTTY` で書ける（依存は増えない）。9.10 の検査は [extract-task-script.test.ts](../../tests/unit/extract-task-script.test.ts) と [hello-task.test.ts](../../tests/unit/hello-task.test.ts) の形を流用できる |
| 10 合格判定テスト（10.1〜10.13） | 🔧 | 基盤はある（ネットワークガード、`server-only` の alias、実行 0 件で落ちるレポーター、`MockLanguageModelV4` の `doGenerateCalls`、`retry-after-ms: "0"`）。モックでツール呼び出しを返すには、`content` に `{ type: "tool-call", toolCallId, toolName, input: JSON 文字列 }`、`finishReason.unified: "tool-calls"` を置く（G-1）。10.5 は課題 C6。10.8 は段 4 のパターン [leak-check-inspects-the-whole-error](../../.sdd/patterns/leak-check-inspects-the-whole-error.md) |
| 11 解説（11.1〜11.7） | 🆕 | `docs/stages/` は段 1〜4 の 4 本。段 4 の解説の検査の形（パスの実在）を流用できる |
| 12 依存と文書（12.1〜12.6） | 🔧 | 依存は増やさない見込み（上の実測はすべて導入済みのパッケージ）。[repo-policy.test.ts](../../tests/unit/repo-policy.test.ts) の依存の検査は変更不要の見込み。AGENTS.md と steering は段 4 の完了時点のまま |

## 統合上の課題

- **C1 承認の応答が欠けたときに SDK が先に実行する（4.4）**: 2 件の承認待ちのうち 1 件だけ応答を渡すと、SDK は承認された
  `deleteTask` を実行し、そのあと欠けた方で `MissingToolResultsError` を投げる（G-2）。ストアは変わったまま例外になる。
  選択肢:
  - (a) 再開の前に、履歴の最後の assistant メッセージにある `tool-approval-request` の ID の集合と、渡された応答の ID の集合を
    比べる。足りなければ、SDK を呼ばずに設定エラーにする。履歴を読むのはこの検査だけ。
  - (b) 再開の入力を「前回の承認待ちの結果 + ID ごとの決定」に限り、呼び出し側に生の履歴を組ませない。生成関数が履歴に応答を
    足す。欠けた ID を型か実行時の検査で拒否する。呼び出し側の組み立ての誤りも防げる。
  - どちらでも、4.5（要求していない ID）は SDK の `InvalidToolApprovalError` に任せるか、同じ事前検査で先に拒否するかを選べる。
- **C2 発火済みの中断の合図を SDK が無視する（5.6）**: `abortSignal` が実行の前に発火していても、モックは呼ばれ、`stoppedBy:
  "model"` で終わる（G-5、理由を付けた `abort(reason)` でも同じ）。生成関数が SDK を呼ぶ前に `signal.aborted` を確かめて
  `aborted` を返せば満たせる。実行の途中の発火は SDK が `AbortError` を投げる（G-5）。
- **C3 投げられる停止でステップ数と usage が失われる（5.4、5.5、5.7、5.9）**: 時間切れは `TimeoutError`、中断は `AbortError`、
  呼び出しの失敗は `APICallError` か `RetryError` として `generate()` から投げられ、`steps` も `totalUsage` も受け取れない
  （G-5）。`ToolLoopAgent` の `onStepFinish` は各ステップの usage を受け取れる（G-6）ので、生成関数の中でステップ数と usage を
  数えておき、例外を 3 つの停止理由に分類して停止の結果を作る。分類の規則（`TimeoutError` と `AbortError` の見分け方、呼び出し側の
  合図と時間切れのどちらが先か）は plan で決め、実測で固定する。SDK の型名の文字列で分けるか、ラボの側で合図を区別するか
  （呼び出し側の `AbortSignal` の `aborted` を見る）も plan で決める。
- **C4 どの停止条件で止まったかを SDK が区別しない（5.2、5.3、5.8）**: 最大ステップ数でも累積トークンでも `stoppedBy:
  "stop-condition"`（G-4）。停止のあとに、記録した累積トークンが上限以上なら `token-budget`、そうでなければ `step-limit` と
  決めれば、前提の優先順位（`token-budget` が先）と一致する。累積トークンの条件は usage を足す独自の `StopCondition` で書ける。
  報告のない usage は `undefined` で来る（G-4: `inputTokens` と `outputTokens` がどちらも `undefined`）ので、0 として足す
  （spec の前提）。
- **C5 改ざんされた履歴（spec の前提、4.5）**: 署名がないと、呼び出し側が「要求と承認」を両方書いた偽の履歴でも `deleteTask` は
  実行される（G-2「偽の要求と承認」）。`experimental_toolApprovalSecret` を設定すると、偽の要求は `missing signature`、入力を
  書き換えた要求は `invalid signature` で拒否され、ツールは実行されない（G-6）。選択肢:
  - (a) 使わない（spec の前提のまま）。解説で「段 5 の呼び出し側はサーバーのコードなので信頼する」と書き、署名の存在を
    「次に学ぶこと」で示す。
  - (b) 使う。秘密の値をどこから得るか（プロセスごとに作るランダムな値なら環境変数は要らない。スクリプトとテストは同じ
    プロセスの中で再開する）、`experimental_` の API が週次の更新で変わる危険を plan で扱う。spec の前提の改訂が要る。
- **C6 時間に関わるテストの決定論（10.5、NFR のテストの実行時間）**: 生成要求の `abortSignal` が発火するまで返らないモックと、
  `timeout: { totalMs: 50 }` で、`TimeoutError` が約 51 ms で投げられる（G-5）。結果は実時間の揺れに左右されない（モックは
  合図が来るまで返らない）。ただし、ツールの実行は時間切れで打ち切られず、次の生成要求の前に止まる（G-5「ツールが遅い」で
  上限 100 ms に対し 126 ms）。5.4 の「それ以上のツールを実行せず」は「時間切れのあとに新しいツールを始めない」と読むかを
  plan で確かめる。単体の Node で試したとき、SDK のタイマーだけではプロセスが終わってしまった（`setInterval` で生かして測った）。
  SDK のタイマーはイベントループを生かさないと見られる。Vitest の中では問題にならない見込みだが、スクリプトの時間切れで
  確かめる。偽のタイマー（`vi.useFakeTimers`）が SDK の時間切れに効くかは未確認。
- **C7 走査の共有（8.1〜8.5、段 4 の振り返り Next Actions 5）**: 段 4 の走査関数はテストファイルの中にあり、パターンが固定。
  選択肢: (a) `tests/unit/helpers/` に走査関数を移し、段 4 と段 5 の走査テストが共有する（段 4 のテストを書き換える）。(b) 段 4 の
  テストに段 5 のパターンを足す（1 ファイルに 2 段の責務）。(c) 段 5 の新しいテストに同じ関数を書く（二重の定義）。
  `eval(` は `tests/` の中の自分の説明文やほかの単語（`retrieval(` など）に当たらないよう、単語の境界が要る。
  `readdirSync` は git が無視するファイル（`.next/` は対象外だが、`tests/` の下の一時ファイルなど）も読む。`git ls-files` に
  するかは plan で決める。
- **C8 生の SDK の値の漏えい（5.10、5.11、10.8）**: 入力スキーマに合わない呼び出しの `content` には、モデルが出した値（`value:
  {"id":5}`）と `ZodError` の本文が入る（G-3）。`APICallError` は `requestBodyValues`（プロンプトを含みうる）を持つ。
  停止の結果に SDK の値をそのまま入れず、5.7 の 2 分類だけを取り出す。段 2 の `CallFailedError` は `cause` に SDK のエラーを
  持つ（[basics.ts:59-75](../../src/lib/ai/basics.ts#L59-L75)）ので、停止の結果に `CallFailedError` をそのまま入れると 5.10 に
  反する。理由と試行回数だけを持つ形にするかを plan で決める。
- **C9 承認待ちの入力の表示（3.4、9.3、9.8）**: `toolCall.input` は検証済みの値で、`addTask` なら題名、`deleteTask` なら ID を
  持つ（G-1）。スクリプトはこれを承認の問いに出す。題名はモデルが書いた文字列なので、端末の制御文字を含みうる。表示の前に
  制御文字を除くかは plan で決める（段 8 の話題の入口）。

## 方針の候補

| 方針 | 内容 | 合う場合 | コスト | 危険 |
|------|------|----------|--------|------|
| H（推奨の候補） | `agent.ts` に `createGuardedAgent` と承認の規則、停止の分類を置き、SDK の `ToolLoopAgent` を 1 つだけ生成する。ストアとツールは `agent.ts` の中か、隣の 1 ファイル（例: `task-store.ts`）。C1〜C4 は `generate()` の前後の検査で埋める | SDK の振る舞いが要件の大半に合う（G-1〜G-6） | 中 | SDK の `stoppedBy` と例外の型への依存。週次の更新で変わると停止理由がずれる。テストが固定する |
| N | SDK の `ToolLoopAgent` を使わず、`generateText` を 1 ステップずつ呼ぶ自前のループで承認と停止を書く | SDK の穴が多い場合 | 高 | 段 5 の学ぶこと（`ToolLoopAgent`、`toolApproval`）から外れる。憲章 原則 6 の `createGuardedAgent` は `ToolLoopAgent` を前提にしている |
| E | 段 2 の `basics.ts` を広げてエージェントも置く | 共有する型が多い場合 | 低 | 1 概念 1 ファイル（AGENTS.md）に反する。段 2 の契約テスト（import は `server-only` と `ai` だけ）が落ちる |

H のなかで plan が決めること: 再開の入力の形（C1 の a / b）、停止の分類の規則（C3、C4）、署名の採否（C5）、走査の共有の形
（C7）、停止の結果の失敗の形（C8）、上限の項目名・既定値・天井、ストアのファイルの分け方、スクリプトの名前と mise のタスク名。

## plan の research で確かめること

1. `TimeoutError` と `AbortError` の正体（`DOMException` か SDK の型か）と、呼び出し側の合図と時間切れが同時のときの見分け方（C3）。
2. `timeout` の `stepMs` が要るか、`totalMs` だけで 5.4 を満たすか。時間切れの瞬間に実行中のツールがどうなるか（C6）。
3. 偽のタイマーが SDK の時間切れに効くか。効かないなら、短い実時間の上限と「合図まで返らないモック」で 1 秒以内に収める（C6）。
4. `onStepFinish` が、例外で終わるステップ（時間切れの途中のステップ）でも呼ばれるか（C3）。
5. 承認の応答の `reason` を省いたとき、モデルへの `execution-denied` の `reason` がどうなるか（4.7）。
6. 1 回目の承認待ちのあとに再開した実行の `steps` と `totalUsage` が、その実行の分だけか、履歴の分を含むか（前提「上限の数え方」）。
7. `experimental_toolApprovalSecret` を採る場合、秘密の値の長さの要件と、署名が履歴の何を覆うか（C5）。
8. `MockLanguageModelV4` で同じステップに複数のツール呼び出しを返すときの順序と、`toolCallConcurrency` の既定（3.3 のテストの
   決定論）。

## 実測の記録

scratchpad（`exp/`）で、リポジトリの `node_modules` を絶対パスで読む `.mjs` を Node 26 で実行した。ネットワークなし。モックの
ツールは `listTasks`（空の入力）、`addTask`（`{ title }`）、`deleteTask`（`{ id }`）で、`toolApproval` は
`{ addTask: "user-approval", deleteTask: "user-approval" }`。

- **G-1 承認待ちと再開**: 1 ステップ目に `listTasks` と `addTask` を返すモックで `generate({ prompt })` → `stoppedBy: "approval"`、
  `finishReason: "tool-calls"`、ステップ 1、モデル 1 回、実行されたのは `listTasks` だけ。`content` は `tool-call` ×2、`listTasks`
  の `tool-result`、`tool-approval-request`（`approvalId: "aitxt-..."`、`toolCall: { toolCallId: "c2", toolName: "addTask", input:
  { title: "x" } }`）。`responseMessages` は assistant（`tool-call` ×2 と `tool-approval-request`（`toolCallId` だけ））と tool
  （`listTasks` の結果）。`[user, ...responseMessages, { role: "tool", content: [{ type: "tool-approval-response", approvalId,
  approved: true }] }]` で再開 → `addTask` が 1 回実行され、モデル 2 回目の生成要求の末尾は tool 役割の 2 つの `tool-result`、
  `stoppedBy: "model"`。`totalUsage` は `{ inputTokens: 3, outputTokens: 5, totalTokens: 8, ... }`。
- **G-2 拒否・未知の ID・応答の欠け・偽の履歴**: 拒否（`approved: false, reason: "no"`）→ ツールは実行されず、モデルへの tool 結果は
  `{ type: "execution-denied", reason: "no" }`、`stoppedBy: "model"`。未知の ID（`"bogus"`）→ `InvalidToolApprovalError`（"Tool
  approval response references unknown approvalId"）、ツール 0 回、モデルは 1 回目のまま。2 件の承認待ち（`deleteTask` と `addTask`）
  に 1 件だけ承認 → **`deleteTask` が実行されてから** `MissingToolResultsError`（"Tool result is missing for tool call c2."）。
  要求のない履歴に承認だけ → `InvalidToolApprovalError`、ツール 0 回。要求と承認の両方を呼び出し側が書いた履歴 → `deleteTask` が
  実行され、`stoppedBy: "model"`。
- **G-3 入力スキーマに合わない呼び出し**: `deleteTask` に `{ id: 5 }` → 承認待ち 0 件、ツール 0 回、モデル 2 回、`stoppedBy:
  "model"`。`content` の `tool-call` は `invalid: true`、`dynamic: true`、`error` に `AI_InvalidToolInputError`（`cause` に
  `TypeValidationError`、`value: { id: 5 }`、`ZodError` の本文）。
- **G-4 停止条件**: 毎回 `listTasks` を呼ぶモックと `isStepCount(3)` → `stoppedBy: "stop-condition"`、ステップ 3、モデル 3 回、
  ツール 3 回。最後の 3 ステップ目でテキストを返すモック → `stoppedBy: "model"`。usage を足す停止条件（合計 20 以上）と
  `isStepCount(10)`、1 ステップ 8 トークン → 3 ステップで `stoppedBy: "stop-condition"`。usage を報告しないモック →
  `totalUsage.inputTokens` と `outputTokens` が `undefined`、ステップの usage は `{ inputTokenDetails: {}, outputTokenDetails: {} }`。
  `isStepCount(1)` で 1 ステップ目に `deleteTask` → `stoppedBy: "approval"`。
- **G-5 時間切れ・中断・失敗**: 合図まで返らないモックと `timeout: { totalMs: 50 }`（数値の `50` でも同じ）→ 約 51 ms で
  `TimeoutError`（"The operation was aborted due to timeout"）。40 ms かかるツールと `totalMs: 100` → 126 ms で `TimeoutError`、
  モデル 3 回。実行の途中の `abort()` → `AbortError`（"This operation was aborted"）。**開始時点で発火済みの合図 → モックは呼ばれ、
  `stoppedBy: "model"` で正常に終わる**（`abort(new Error("custom"))` でも同じ）。2 ステップ目に再試行なしの `APICallError`（401）
  → `AI_APICallError` がそのまま投げられる。503（`retry-after-ms: "0"`）→ 3 回試して `AI_RetryError`（"Failed after 3 attempts"）。
  単体の Node では、SDK のタイマーだけではイベントループが生きず、`setInterval` を置いて測った。
- **G-6 `onStepFinish` と署名**: constructor の `onStepFinish` は各ステップの usage を受け取る（`[3, 3]`）。
  `experimental_toolApprovalSecret` を設定すると、`tool-approval-request` に `signature` が付き、`responseMessages` の要求にも
  残る。正しい履歴の再開は成功、`tool-call` の入力を書き換えた履歴は `InvalidToolApprovalSignatureError`（invalid signature）、
  呼び出し側が要求ごと作った履歴は同じエラー（missing signature）で、どちらもツール 0 回。
