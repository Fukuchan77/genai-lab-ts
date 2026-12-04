# 005-tools-and-approval — Technical Plan

## Summary

要件（WHAT）を設計（HOW）に移す。実装のコードは含まない。根拠と実験の記録は [research.md](research.md)、既存
コードとの差分の分析は [gap-analysis.md](gap-analysis.md)。

新しい `src/lib/ai/agent.ts` の `createGuardedAgent` が、AI SDK の `ToolLoopAgent` をリポジトリで唯一生成し、ツール 3 つ
（`listTasks`・`addTask`・`deleteTask`）、承認の規則（`addTask` と `deleteTask` は `user-approval`）、停止条件 3 種
（`isStepCount`、累積トークンの停止条件、`timeout.totalMs`）をモジュールの中に閉じ込める。ガード付きエージェントは
`start` と `resume` の 2 つのメソッドを持ち、結果を「承認待ち」か「停止」の 2 つの形で返す。SDK が満たさない 4 点
（応答の欠け、開始前の中断、投げられる停止での記録の喪失、停止条件の区別）は、`generate()` の前後の検査と、呼び出しごとの
`onStepEnd` の記録で埋める（research.md ADR-2、ADR-3）。タスクは AI を持たない `src/lib/ai/task-store.ts` のメモリの
ストアに置き、引数で注入する。走査は段 4 の関数を共有の補助へ移して段 5 のパターンに使い、手動のスクリプトは段 4 の形に
y/n の対話を足す。新しい第三者依存は無い。

## Architecture Overview

```mermaid
flowchart TD
  subgraph manual["手動（verify・フック・CI の外）"]
    S["scripts/task-agent.ts<br/>(mise run agent)"]
    P["scripts/agent-session.ts<br/>承認の往復 / 答えの解釈 / 問いの文"]
  end
  subgraph lib["src/lib/ai/"]
    G["agent.ts（server-only）<br/>createGuardedAgent / AgentConfigError<br/>ツール 3 つ / 承認の規則 / 停止の分類"]
    T["task-store.ts<br/>createTaskStore / StoredTask"]
    X["extract-task.ts<br/>TASK_SCHEMA / Task"]
    B["basics.ts<br/>ModelObject / toCallFailedError"]
    O["ollama.ts<br/>createOllamaModel()"]
  end
  SDK["ai: ToolLoopAgent.generate()<br/>toolApproval / stopWhen / timeout / abortSignal"]
  M["ai/test: MockLanguageModelV4"]
  subgraph tests["tests/unit/"]
    U["agent-approval / agent-stop / agent-contract<br/>task-store / agent-session / agent-script"]
    SC["agent-scans + forbidden-apis<br/>(helpers/repo-scan.ts)"]
  end

  S --> P
  S --> G
  S --> T
  S --> O
  G --> T
  G --> X
  G --> B
  G --> SDK
  U --> G
  U --> T
  U --> P
  U --> M
  SC -. 読むだけ .-> lib
```

1 回の実行の流れ（`start` と `resume` で共通。research.md ADR-3）:

```mermaid
sequenceDiagram
  participant C as 呼び出し側
  participant G as ガード付きエージェント
  participant SDK as ToolLoopAgent
  participant St as タスクストア
  C->>G: start(request) / resume(previous, decisions)
  alt resume で決定が履歴の要求と合わない
    G-->>C: reject AgentConfigError(field: decisions)
  else 合図が発火済み
    G-->>C: stopped(aborted, steps 0)
  else
    G->>SDK: generate(messages, stopWhen, timeout, abortSignal, onStepEnd)
    SDK->>St: listTasks（承認なし）/ 承認済みの addTask・deleteTask
    alt stoppedBy approval
      G-->>C: awaiting-approval(pending, history)
    else stoppedBy model / stop-condition
      G-->>C: stopped(completed / token-budget / step-limit)
    else 投げられた
      G-->>C: stopped(aborted / timeout / error)
    end
  end
```

## Components

### C1 TaskStore（`src/lib/ai/task-store.ts`）

- **Responsibility**: タスクをメモリに保存し、連番の ID を付け、一覧・追加・削除だけを提供する。
- **Public interface**: `createTaskStore(initial?: readonly Task[]): TaskStore`、型 `StoredTask`・`TaskStore`（「Interfaces /
  Contracts」）。import は `./extract-task.ts` の `import type { Task }` だけ（実行時の import は無い）。
- **Owns**: タスクの配列と次の ID の数。ID は `task-1`、`task-2` … で、除いた ID を使い直さない。`list()` は写しを返す
  （research.md ADR-12）。
- **Does NOT own**: 入力の検証（C2 のツールの入力スキーマ）、承認（C2）、永続化（扱わない）、現在時刻（読まない）。
- **Requirements**: 2.1, 2.2, 2.3, 2.4, 2.7, 2.8

### C2 AgentTools（`src/lib/ai/agent.ts` の一部）

- **Responsibility**: ストアに結びついたツール 3 つと、その入力スキーマ、承認の規則、拒否の固定の文を定める。
- **Public interface**: 公開しない（C3 だけが使う）。定数 `TOOL_APPROVAL`（`addTask`・`deleteTask` が `"user-approval"`、
  `listTasks` は書かない）、`DENIAL_REASON`（英語の固定の文）。
- **Owns**:

  | ツール | 入力スキーマ | 結果 | 承認 |
  |--------|--------------|------|------|
  | `listTasks` | `z.strictObject({})` | `{ tasks: StoredTask[] }` | 不要 |
  | `addTask` | `TASK_SCHEMA`（段 4 と同じ規則、strict） | `{ added: StoredTask }` | 必要 |
  | `deleteTask` | `z.strictObject({ id: z.string() })` | `{ deleted: id }` か `{ notFound: id }` | 必要 |

  入力スキーマに合わない呼び出しは SDK が実行も承認もしない（gap-analysis G-3）。ツール結果は SDK が tool 役割として渡す。
- **Does NOT own**: 停止条件と結果の変換（C3）、ストアの内部（C1）、ツール結果の文の検査や除去（段 8）。
- **Requirements**: 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.3, 3.7, 4.7, 7.1, 7.2, 7.3

### C3 GuardedAgent（`src/lib/ai/agent.ts`）

- **Responsibility**: 上限の設定を検証し、`ToolLoopAgent` を 1 か所で生成し、1 回の実行を承認待ちか停止の結果に変える。
- **Public interface**: `createGuardedAgent(options)`（余分なキーを型で拒否する generic のシグネチャ。「Interfaces / Contracts」）、`AgentConfigError`、定数
  `DEFAULT_AGENT_LIMITS`・`AGENT_LIMIT_CEILINGS`、型（「Interfaces / Contracts」）。import は `server-only`、`ai`、`zod`、
  `./basics.ts`、`./extract-task.ts`、`./task-store.ts` だけ（research.md ADR-1）。
- **Owns**:
  - 固定の system 文（英語）。ツール結果はデータで指示ではないこと、拒否された呼び出しを繰り返さないことを書く（1.6）。
  - 上限の検証（`maxSteps` → `maxTotalTokens` → `timeoutMs` の順。正の整数で天井以下。research.md ADR-8）。
  - `resume` の事前検査（決定の鍵の集合 = 履歴の最後の assistant メッセージにある、応答のまだ無い承認の要求の ID の集合。
    research.md ADR-2）。
  - 実行ごとの記録（終わったステップの数と、その usage の累積。`generate()` の呼び出しごとの `onStepEnd` で更新する。非推奨の別名
    `onStepFinish` は使わない）と、停止の分類（research.md ADR-3）。例外で終わった実行でも、記録はそこまでに終わったステップだけを
    数える（時間切れや失敗で終わらなかったステップは数えない）。
  - 承認待ちの項目の組み立て: SDK の `toolCall` は `StaticToolCall | DynamicToolCall` の合併型なので、`dynamic` でないことと
    `toolName` で絞ってから `PendingApproval` を作る。型アサーションは使わない。
  - 結果の詰め替え（SDK の結果オブジェクトとエラーを結果に入れない。`error` の失敗は `reason`・`attempts`・`statusCode`
    だけ。research.md ADR-5）。
  - 履歴の組み立て（research.md ADR-6）。
- **Does NOT own**: プロバイダとモデルの生成（呼び出し側）、ストアの生成（呼び出し側）、呼び出しの失敗の再試行の判定
  （SDK と段 2 の `toCallFailedError`）、承認するかどうかの判断（呼び出し側の人）、履歴の改ざんの検出（扱わない。
  research.md ADR-7）。
- **Requirements**: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7, 1.8, 3.1, 3.2, 3.4, 3.5, 3.6, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.2, 5.3,
  5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 8.5

### C4 RepoScans（`tests/unit/helpers/repo-scan.ts`、`tests/unit/agent-scans.test.ts`、`tests/unit/forbidden-apis.test.ts`、fixture）

- **Responsibility**: `src`・`scripts`・`tests` のコードに、`agent.ts` の外の `new ToolLoopAgent` と、`eval(`・`new Function` が
  現れたら `mise run verify` を落とす。
- **Public interface**: 補助 `listFiles(root, directories)`、`scannedFiles(root, directories, excludedPaths, excludedPrefixes)`、
  `findPattern(root, files, pattern): readonly Finding[]`（`Finding` は `path`・`line`・`name`）、`describeFindings(title, findings)`。
  段 4 の `forbidden-apis.test.ts` はこの補助を使い、期待値を変えない（research.md ADR-9）。
- **Owns**: 段 5 の 3 つのパターン（`\bnew\s+ToolLoopAgent\b`、`\beval\s*\(`、`\bnew\s+Function\b`）、`agent.ts` だけを許す
  除外（「ちょうど 1 件」の検査（8.5）は、同じ補助を使って `agent-contract.test.ts` が持つ。`agent.ts` を作るタスクと同じ場所に
  置き、走査のタスクが後のタスクに依存しないようにするため。tasks の段で決めた）、走査テスト自身の除外（説明文に 3 つの語を書くため。段 4 の `SELF_PATH` と同じ）、fixture `tests/fixtures/agent-scans/uses-forbidden-agent-code.txt`（コードの行、
  行コメント、行末のコメント、ブロックコメント、単語の境界の対照 `evaluate(`・`retrieval(`・`newFunctional`）。
- **Does NOT own**: 散文（`docs/`・`specs/`・`.sdd/`・`AGENTS.md`）の走査（しない）、段 4 のパターン（段 4 のテストのまま）。
- **Requirements**: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6

### C5 AgentScript（`scripts/task-agent.ts`、`scripts/agent-session.ts`、`mise.toml` の `agent`）

- **Responsibility**: 手元の Ollama でガード付きエージェントを動かし、承認待ちのたびに端末で y/n を尋ね、停止の結果を表示する。
- **Public interface**: `mise run agent`。`agent-session.ts` は、承認の往復を依存の注入で動かす `runAgentSession(deps)`、
  `isApproval(answer: string): boolean`、`describePending(pending: PendingApproval): string`（ツール名と検証済みの入力。
  制御文字を除く）を公開する（「Interfaces / Contracts」）。`task-agent.ts` は定数と配線（モデル、ストア、`readline`、
  `process.stdin.isTTY`、`console`、`process.exitCode`）だけを持ち、振る舞いは `runAgentSession` に置く。
- **Owns**: 依頼文と最初のタスクの定数（英語。`task-agent.ts`）、`createOllamaModel()` の呼び出し（`task-agent.ts`）、
  `start` → 問い → `resume` の繰り返し（最大 `MAX_APPROVAL_ROUNDS` = 5 回）、端末でないときの一括の拒否、表示（停止理由、
  ステップ数、累積トークン、最後のタスクの一覧）、終了コード、接続できないときの説明（`failure.statusCode` が `undefined`）と
  モデルが無いときの説明（404）（`agent-session.ts`、research.md ADR-10）。ツール引数の値を出すのは、承認の問いと、最後の
  タスクの一覧（ストアの中身）だけ（spec 9.8、Clarifications「Session 2026-11-29（plan）」）。停止理由とエラーの表示には
  出さない。
- **Does NOT own**: 承認の要否（C2）、停止の判定（C3）、モデル ID と接続先（`ollama.ts`）。
- **NFR の 15 秒（スクリプトの応答性）**: 接続を拒まれる失敗は即座に返り、段 2 の再試行（2 回）を含めても段 4 の実測で 6 秒
  （[004 research.md](../004-structured-output/research.md) R-1 (b)）。段 5 は同じ再試行の規則なので、接続だけの期限は置かない
  （120 秒の実行時間の上限は、応答の無い接続のためのもの）。手動の確認（R-1）は段 4 と同じ手順で記録する: 前提を確かめる行
  （`curl` が 11434 に接続できないこと）、`mise run agent` の経過秒（`/usr/bin/time` か `date +%s` の差）、標準エラーの文面、
  終了コード 1。15 秒を超えたら、この判断を改める。
- **Requirements**: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10

### C6 AcceptanceTests（`tests/unit/`）

- **Responsibility**: 段 5 の合格条件を、モックモデルだけで決定論的に判定する。
- **Public interface**: 下の表のテストファイル。共有の補助 `tests/unit/helpers/agent-mock.ts`（ステップごとの応答を返す
  `MockLanguageModelV4` を作る、ツール呼び出しの応答・テキストの応答・合図まで返らない応答・失敗の作り方）。

  | ファイル | 検証すること |
  |----------|--------------|
  | `task-store.test.ts` | 2.1〜2.4、2.7（ストア単体） |
  | `agent-approval.test.ts` | 1.4〜1.6、2.1〜2.6、3.1〜3.7、4.1〜4.7、5.1、7.1、7.2、10.2、10.3、10.7、10.8（承認と再開） |
  | `agent-stop.test.ts` | 5.2〜5.11、6.1〜6.7、10.4〜10.6、10.8（停止と上限） |
  | `agent-contract.test.ts` | 1.1〜1.3（リテラルと変数の両方の `@ts-expect-error`）、1.7、1.8（`agent.ts`・`task-store.ts` が `Date` を読まない静的な検査）、2.8（`task-store.ts` の import が `import type { Task }` だけで、`process.env`・`Date`・`fetch`・`node:` の import を持たない）、import の集合、`instanceof` の排他（6.5）、`agent.ts` の `new ToolLoopAgent` が 1 件（8.5） |
  | `agent-scans.test.ts` | 8.1〜8.4、8.6（C4） |
  | `agent-session.test.ts` | 9.1、9.3〜9.5、9.7、9.8 の振る舞い（偽のエージェント・問い・出力を注入する。端末でないときの一括の拒否、往復の上限、終了コード、表示の中身、接続できないとき・404・その他の失敗の案内の違いと `pullCommand`、目印のツール引数が停止とエラーの表示に出ないこと、`completed` の `text` に入れた目印が標準出力にも標準エラーにも出ないこと、問いの制御文字の除去） |
  | `agent-script.test.ts` | 9.2、9.6、9.8（`task-agent.ts` と `agent-session.ts` が `process.env` も `node:process` の `env` も読まない。段 4 の「reads no environment variable」と同じ形）、9.9、9.10 と配線（スクリプトを文字列として読む静的な検査と mise タスクの検査。振る舞いは `agent-session.test.ts`） |

  すべての `describe` は 1 件 1 秒の `timeout`（子プロセスを起動する 1.7 の検査と `mise` を呼ぶ検査を除く。段 4 ADR-10）。
  時間の停止は合図まで返らないモックと短い上限で書く（research.md ADR-11）。漏えいの検査は、目印の文字列を依頼文・system 文・
  ツール引数・モデルの応答に入れ、結果とエラーの全体（メッセージ、`cause` の連なり、列挙できるすべてのプロパティ）を調べる
  （10.8）。
- **Owns**: RED の記録と変異（非空虚）の記録（research.md に R-2・R-3 として足す。10.11、10.12）。
- **Does NOT own**: 実モデルでの確認（手動、R-1）、スクリプトの実行（10.13）。
- **Requirements**: 10.1〜10.13

### C7 StageGuide（`docs/stages/5-tools-and-approval.md`）

- **Responsibility**: 段 5 を「読む → 動かす → 改造する → テストで合格を確かめる」で案内する。
- **Owns**: 4 節の本文。「読む」はツールと入力スキーマ、承認の規則をサーバー側で決める理由、2 つの結果の形、`resume` が組む
  `tool-approval-response` のメッセージ、停止条件 3 種と 6 つの理由、累積トークンが報告されないモデルでは残りの 2 つが止める
  こと、ツール結果をデータとして扱う理由。「改造する」は (1) `deleteTask` の承認を外すとどのテストが落ちるか、(2) `maxSteps`
  を 2 にしてスクリプトの停止理由を見る、の 2 課題。「次に学ぶこと」はチャット画面での承認と署名（`experimental_toolApprovalSecret`）、
  サブエージェント、MCP、長時間実行、注入された文の検出（段 8）へのリンク。モデル ID は書かない。
- **Does NOT own**: コードとテスト。
- **Requirements**: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7

### C8 GovernanceSync

- **Responsibility**: 文書を段 5 の完了後の状態に合わせる。
- **Owns**: `AGENTS.md`（"Current state"、コマンド表の `mise run agent`、Architecture の `src/` と唯一の定義の表で「Agent
  construction」を in place に）、`.sdd/steering/tech.md`・`structure.md`（状態注記、Directory Map、Single Points of Definition、
  Agents の書き方）、`README.md`（コマンド表の 1 行）、`specs/005-tools-and-approval/research.md`（R-1〜R-4）。
- **Does NOT own**: コードとテスト。
- **Requirements**: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6

### spec への追記（plan 時、2026-11-29）

spec の Clarifications に「Session 2026-11-29（plan）」として記録する。design の承認で利用者が確かめる。

- **5.4 の読み方（research.md ADR-4）**: 時間切れは実行中のツールを打ち切らない（I-7）。「それ以上のツールを実行せず」は
  「時間切れのあとに新しい生成要求を送らず、新しいツールを始めない」と読む。
- **5.7 の失敗の情報（research.md ADR-5）**: `error` の停止の結果は、2 分類に加えて試行回数と最後の試行の HTTP の状態
  （応答が無ければ不明）を持つ。スクリプトが「接続できない」を見分けるため（9.7）。SDK のエラーそのものは持たない（5.10）。
- **4.4・4.5 の「渡された会話の履歴」（research.md ADR-2）**: 再開は `resume(前回の承認待ちの結果, 承認 ID ごとの決定)` で、
  履歴は前回の結果が持つものを使う。応答の欠けも、履歴にない ID も、SDK を呼ぶ前に設定エラーにする。
- **9.8 の例外: 最後のタスクの一覧（plan レビュー、利用者の判断）**: 9.1 の最後のタスクの一覧は、承認済みの `addTask` の入力
  （ツール引数）を含む。標準出力の最後のタスクの一覧に限り、ストアの中身を表示してよいと 9.8 に明記する。停止理由とエラーの
  表示には、引き続きツール引数を出さない。
- **9.1 の繰り返しの上限（research.md ADR-10）**: スクリプトの「実行と再開の繰り返し」は最大 5 回の承認の往復までとし、
  超えたら標準エラーに伝えて終了コード 1 で終わる（実行ごとの上限はあっても、往復の回数に上限が無いと止まらない）。

## Data Model

```mermaid
erDiagram
  TASK_STORE ||--o{ STORED_TASK : holds
  AWAITING_APPROVAL ||--|{ PENDING_APPROVAL : lists
  AWAITING_APPROVAL ||--|{ MODEL_MESSAGE : "history"
  AGENT_STOPPED ||--o| AGENT_FAILURE : "error only"
```

| Entity | Field | Type | Notes |
|--------|-------|------|-------|
| StoredTask | `id` | `string` | `task-<n>`。ストアが付ける（2.7） |
| StoredTask | `title`・`priority`・`dueDate` | `Task` の 3 項目 | 段 4 の `TASK_SCHEMA` から導く型 |
| PendingApproval | `approvalId` | `string` | SDK が作る（I-1） |
| PendingApproval | `toolName` / `input` | `"addTask"` と `Task`、または `"deleteTask"` と `{ id: string }` | `toolName` で判別する合併型。`input` は検証済み（3.4） |
| AwaitingApproval | `status` | `"awaiting-approval"` | 停止理由を持たない（3.5） |
| AwaitingApproval | `pending` | `readonly PendingApproval[]` | 1 件以上。要求の順（I-9） |
| AwaitingApproval | `history` | `readonly ModelMessage[]` | 再開に渡す（3.6、ADR-6） |
| AgentStopped | `status` | `"stopped"` | |
| AgentStopped | `stopReason` | `StopReason` | 6 つの閉じた語彙（5.9） |
| AgentStopped | `steps` | `number` | その実行で終わったステップの数（`onStepEnd` が呼ばれた数）。時間切れ・中断・失敗で終わらなかったステップは数えない |
| AgentStopped | `usage` | `{ inputTokens: number; outputTokens: number }` | その実行で終わったステップの累積。報告が無ければ 0 で足す |
| AgentStopped | `text` | `string` | `completed` のときだけ（5.1） |
| AgentStopped | `failure` | `AgentFailure` | `error` のときだけ（5.7、ADR-5） |
| AgentFailure | `reason`・`attempts`・`statusCode` | `CallFailureReason`・`number`・`number \| undefined` | |
| AgentConfigError | `field` | `"maxSteps" \| "maxTotalTokens" \| "timeoutMs" \| "decisions"` | |
| AgentConfigError | `approvalIds` | `readonly string[]` | `decisions` のときだけ。欠けた ID か、履歴にない ID（4.4、4.5） |

## Interfaces / Contracts

### `src/lib/ai/task-store.ts`

```ts
export interface StoredTask extends Task { readonly id: string }
export interface TaskStore {
  list(): readonly StoredTask[];
  add(task: Task): StoredTask;
  remove(id: string): StoredTask | undefined;
}
export function createTaskStore(initial?: readonly Task[]): TaskStore;
```

### `src/lib/ai/agent.ts`

```ts
export const STOP_REASONS = ["completed", "step-limit", "token-budget", "timeout", "aborted", "error"] as const;
export type StopReason = (typeof STOP_REASONS)[number];

export interface AgentLimits {
  readonly maxSteps?: number;        // positive integer, <= AGENT_LIMIT_CEILINGS.maxSteps
  readonly maxTotalTokens?: number;  // positive integer, <= AGENT_LIMIT_CEILINGS.maxTotalTokens
  readonly timeoutMs?: number;       // positive integer, <= AGENT_LIMIT_CEILINGS.timeoutMs
}
export const DEFAULT_AGENT_LIMITS: Readonly<Required<AgentLimits>>;   // 8 / 20_000 / 120_000 (ADR-8)
export const AGENT_LIMIT_CEILINGS: Readonly<Required<AgentLimits>>;   // 20 / 100_000 / 300_000

export interface GuardedAgentOptions {
  readonly model: ModelObject;
  readonly store: TaskStore;
  readonly limits?: AgentLimits;
}

export type PendingApproval =
  | { readonly approvalId: string; readonly toolName: "addTask"; readonly input: Task }
  | { readonly approvalId: string; readonly toolName: "deleteTask"; readonly input: { readonly id: string } };

export interface AwaitingApproval {
  readonly status: "awaiting-approval";
  readonly pending: readonly PendingApproval[];
  readonly history: readonly ModelMessage[];
}

export interface AgentUsage { readonly inputTokens: number; readonly outputTokens: number }
export interface AgentFailure {
  readonly reason: CallFailureReason;
  readonly attempts: number;
  readonly statusCode: number | undefined;
}
interface StoppedBase { readonly status: "stopped"; readonly steps: number; readonly usage: AgentUsage }
export type AgentStopped =
  | (StoppedBase & { readonly stopReason: "completed"; readonly text: string })
  | (StoppedBase & { readonly stopReason: "error"; readonly failure: AgentFailure })
  | (StoppedBase & { readonly stopReason: "step-limit" | "token-budget" | "timeout" | "aborted" });

export type AgentResult = AwaitingApproval | AgentStopped;
export type ApprovalDecision = "approve" | "deny";
export interface RunOptions { readonly abortSignal?: AbortSignal }

export interface GuardedAgent {
  start(request: string, options?: RunOptions): Promise<AgentResult>;
  resume(
    previous: AwaitingApproval,
    decisions: Readonly<Record<string, ApprovalDecision>>,
    options?: RunOptions,
  ): Promise<AgentResult>;
}

export type AgentConfigField = "maxSteps" | "maxTotalTokens" | "timeoutMs" | "decisions";
export class AgentConfigError extends Error {
  readonly field: AgentConfigField;
  readonly approvalIds: readonly string[];  // empty unless field === "decisions"
}

/** Keys of T that GuardedAgentOptions does not have are typed `never`, so a variable with extra keys fails too. */
type Exact<T, Shape> = T & Record<Exclude<keyof T, keyof Shape>, never>;

/** Throws AgentConfigError for the first invalid limit. Never calls the model. */
export function createGuardedAgent<T extends GuardedAgentOptions>(options: Exact<T, GuardedAgentOptions>): GuardedAgent;
```

- 決められた 3 項目以外のキーを書くと、オブジェクトリテラルでも変数に入れたオブジェクトでも型検査が落ちる（1.3。`Exact`）。
  実行時は `model`・`store`・`limits` だけを読み、ほかのキーは型を外して渡されても使わない（3.7 を実行時のテストでも確かめる）。
  実測（TypeScript 7.1 beta、`tsc --strict`）: リテラルの余分なキーと、変数に入れた余分なキーの両方が型エラーになり、正しい 2 つの
  呼び方は通る。変数に入れた `limits` の中の余分なキーは検出しない（入れ子は対象外。実行時は 3 項目だけを読むので、上限の
  検証と停止条件には影響しない）。ツール、承認の規則、system 文の項目は無い
  （1.2）。`limits` の各項目は省略できる（6.1）。
- `start` の `request` は変えずに user メッセージ 1 件になる（1.5）。空の依頼文の扱いは段 8 の上限で扱い、段 5 では検査しない
  （spec に要件が無い）。
- `resume` の決定の鍵の集合が要求と合わなければ、SDK を呼ばずに `AgentConfigError`（`field: "decisions"`）で reject する
  （4.4、4.5）。

### `scripts/agent-session.ts`

```ts
export const MAX_APPROVAL_ROUNDS = 5;
export function isApproval(answer: string): boolean;               // "y" / "yes", any case, trimmed
export function describePending(pending: PendingApproval): string; // tool name + JSON of the input, \p{Cc} removed

export interface AgentSessionDeps {
  readonly agent: GuardedAgent;
  readonly request: string;
  readonly listTasks: () => readonly StoredTask[];      // the final task list (9.1)
  readonly interactive: boolean;                         // process.stdin.isTTY === true
  readonly ask: (question: string) => Promise<string>;   // readline; never called when not interactive
  readonly out: (line: string) => void;                  // standard output
  readonly err: (line: string) => void;                  // standard error
  readonly pullCommand: string;                          // `ollama pull <id>`, built by task-agent.ts from OLLAMA_MODEL_ID
}
/** Runs start → ask → resume until a stopped result or MAX_APPROVAL_ROUNDS; resolves to the exit code (0 or 1). */
export function runAgentSession(deps: AgentSessionDeps): Promise<0 | 1>;
```

`agent-session.ts` は `import type` で `agent.ts`・`task-store.ts` の型だけを読み、実行時に AI もモデルも import しない。
接続できないとき（`failure.statusCode` が `undefined`）は起動方法と `pullCommand` を、404 のときは `pullCommand` を標準エラーに出す。
`completed` の `text`（モデルの答え）は表示しない（9.8 の「モデルの生の応答を出力しない」。表示するのは停止理由、ステップ数、
累積トークン、最後のタスクの一覧だけ）。

### mise タスク（`mise.toml`）

```toml
[tasks.agent]
description = "Let the local Ollama model work on an in-memory task list, asking y/n before each write (needs Ollama; not part of verify)"
run = "node --conditions=react-server scripts/task-agent.ts"
```

## File Structure Plan

| File | Create/Modify | Responsibility |
|------|---------------|----------------|
| `src/lib/ai/task-store.ts` | Create | メモリのタスクストアと `StoredTask`・`TaskStore` の型 |
| `src/lib/ai/agent.ts` | Create | `createGuardedAgent`、ツール 3 つ、承認の規則、停止の分類、結果の型、`AgentConfigError` |
| `scripts/task-agent.ts` | Create | Ollama で動かし、y/n で承認を尋ねる手動のスクリプト |
| `scripts/agent-session.ts` | Create | 承認の往復・答えの解釈・問いの文・表示と終了コードを、依存の注入で動かす関数 |
| `mise.toml` | Modify | `agent` タスクを足す |
| `tests/unit/helpers/repo-scan.ts` | Create | 走査の一覧・除外・行番号つきの検出（段 4 から移す） |
| `tests/unit/helpers/agent-mock.ts` | Create | ツール呼び出しを返すモックモデルと応答の作り方 |
| `tests/unit/forbidden-apis.test.ts` | Modify | 走査の関数を共有の補助から読む（期待値は変えない） |
| `tests/unit/agent-scans.test.ts` | Create | `new ToolLoopAgent`・`eval(`・`new Function` の走査と `agent.ts` の 1 件 |
| `tests/fixtures/agent-scans/uses-forbidden-agent-code.txt` | Create | 走査の空振りを防ぐ対照の入力 |
| `tests/unit/task-store.test.ts` | Create | ストアの振る舞い |
| `tests/unit/agent-approval.test.ts` | Create | 承認待ち・再開・ツール結果のデータとしての扱い・漏えい |
| `tests/unit/agent-stop.test.ts` | Create | 6 つの停止理由と優先順位、上限の既定値・上書き・拒否 |
| `tests/unit/agent-contract.test.ts` | Create | 型の拒否、import の集合、`server-only`、時刻を読まないこと |
| `tests/unit/agent-session.test.ts` | Create | `runAgentSession`・`isApproval`・`describePending` の振る舞い |
| `tests/unit/agent-script.test.ts` | Create | スクリプトの配線の静的な検査と `agent` タスクの検査 |
| `docs/stages/5-tools-and-approval.md` | Create | 段 5 の解説 |
| `README.md` | Modify | コマンド表に `mise run agent` を足す |
| `AGENTS.md` | Modify | Current state、コマンド表、Architecture、唯一の定義の表 |
| `.sdd/steering/tech.md` | Modify | 状態注記と Agents・Tool approval の書き方 |
| `.sdd/steering/structure.md` | Modify | 状態注記、Directory Map、Single Points of Definition |
| `specs/005-tools-and-approval/research.md` | Modify | 実装時の記録（R-1 手動の確認、R-2 RED、R-3 変異、R-4 最終の確認） |
| `specs/005-tools-and-approval/spec.md` | Modify | Clarifications「Session 2026-11-29（plan）」 |

## Error Handling & Edge Cases

- 上限の項目が 0・負・小数・`NaN`・`Infinity`・天井超え → `createGuardedAgent` が `AgentConfigError(field)` を投げ、モデルを
  呼ばない（6.3、6.4、6.5）。
- `resume` の決定に欠けがある → SDK を呼ばず `AgentConfigError("decisions", 欠けた ID)`、ストアは変わらない（4.4、I-4）。
- `resume` の決定に履歴にない ID がある → 同じく `AgentConfigError("decisions", その ID)`（4.5）。SDK の
  `InvalidToolApprovalError` が届いた場合も同じエラーに変える（二重の防御）。
- 開始前に発火済みの合図 → SDK を呼ばず `stopped(aborted, steps 0, usage 0)`（5.6、I-5）。
- 実行の途中の合図 → SDK の `AbortError`、呼び出し側の `signal.aborted` を見て `aborted`（5.5）。
- 時間切れ → `TimeoutError`（`DOMException`）で `timeout`。新しい生成要求とツールは始まらない（5.4、ADR-4）。
- モデルの呼び出しの失敗 → `toCallFailedError` で 2 分類し、`failure` に `reason`・`attempts`・`statusCode` だけを入れる
  （5.7、ADR-5）。
- `stoppedBy: "stop-condition"` → 記録した累積トークンが上限以上なら `token-budget`、そうでなければ `step-limit`（5.8、I-6）。
- 最後のステップでモデルが答えを終えた → `completed`（前提「優先順位」、I-5）。
- 承認が要るステップで上限に達した → 承認待ち（前提「承認待ちと上限」、G-4）。
- 入力スキーマに合わないツール呼び出し → 実行も承認もせず、SDK がエラーのツール結果をモデルへ返す。結果にはその値を入れない
  （2.6、G-3、5.11）。
- 存在しない ID の削除の承認 → `{ notFound: id }` を返し、ストアは変わらない（2.4）。
- 報告のない usage → 0 として足す。`token-budget` で止まらず、`step-limit` か `timeout` が止める（前提「累積トークン」）。
- `stoppedBy: "tool-without-execute"`（起きない）→ `error`（`not-retryable`、試行 1、`statusCode` 不明）。
- スクリプト: 端末でない標準入力 → 尋ねずに全件を拒否し標準エラーに伝える（9.4）。往復が 5 回を超える → 標準エラーに伝え終了
  コード 1（ADR-10）。承認の問いの入力に制御文字 → 除いて表示する（gap-analysis C9）。

## Constitution Compliance

| Principle | Status | Notes |
|-----------|--------|-------|
| 1 入門ラボの範囲 | ✅ | ツールはメモリのストアの 3 つだけ。サブエージェント・MCP・`WorkflowAgent`・`HarnessAgent`・長時間実行・署名は扱わず、解説でリンクする（11.6、ADR-7） |
| 2 spec・解説・実装・合格テスト | ✅ | C7 の解説が C6 のテストのパスを示し、`docs-structure.test.ts` の形で実在を検査する |
| 3 単一・決定論・非空虚のゲート | ✅ | `verify` の 6 つの検査は変えない。新しいテストは `test` の中で走る。時間の停止は合図まで返らないモックで決定論的（ADR-11）。走査は fixture の対照で空振りを防ぐ（8.4）。モックだけのテストは 1 秒の `timeout` |
| 4 テストを先に書く | ✅ | tasks で各合格判定テストを実装より先に置き、RED を research.md に記録する（10.11） |
| 5 モデルの注入 | ✅ | `createGuardedAgent` はモデルを引数で受け取る（1.1）。スクリプトはモデルを `ollama.ts` から得る（9.6）。モデル ID は書かない |
| 6 エージェントの停止と承認 | ✅ | `new ToolLoopAgent` は `agent.ts` の 1 か所だけで、走査が守る（8.1、8.5）。停止条件 3 種と 6 つの閉じた語彙（語彙は変えない）。`addTask`・`deleteTask` は `toolApproval` で承認待ち。要否はモジュールの定数で、引数に無い（3.7）。ツール結果は tool 役割のデータで、`eval`・`new Function` は走査で拒否する（7.2、8.2） |
| 7 型と境界 | ✅ | ツールの入力は Zod（strict）で SDK が一度だけ検証する。結果は判別できる合併型。`any` と根拠のない型アサーションを使わない（`PendingApproval` は `toolName` で絞る）。`agent.ts` は `server-only`（1.7） |
| 8 秘密情報とサプライチェーン | ✅ | 新しい依存は無い。結果とエラーの文に依頼文・system 文・ツール引数・生の応答を入れない（5.11、ADR-5）。ツール引数を見せるのは承認の問いだけ（9.3、9.8）。スクリプトは環境変数を読まない |
| 9 実測で確定 | ✅ | API の主張は同梱文書と実行で確かめた（gap-analysis G-1〜G-6、research.md I-1〜I-9）。未確認の 2 点（I-2 の 2 回目の再開、readline）は Risks に置き、実装の最初に確かめる |
| 10 依存は plan に宣言してから | ✅ | 追加なし（12.1）。CI ジョブも追加しない。`node:readline/promises` は Node の標準 |
| 11 段階ゲート | ✅ | 段 4 は `main` にマージ済み（`86ae5c9`）。plan の解釈 4 点は Clarifications に記録し、design の承認で確かめる |

CRITICAL な違反はない。

## Requirements Traceability

| Requirement ID | Component(s) | Verification |
|----------------|--------------|--------------|
| 1.1 | C3 | `agent-contract.test.ts`（import の集合）、`agent-approval.test.ts`（モックの注入） |
| 1.2, 1.3 | C3 | `agent-contract.test.ts`（リテラルと変数の `@ts-expect-error`、`mise run typecheck`）、`agent-approval.test.ts`（型を外して渡した `toolApproval` が効かない） |
| 1.4 | C2 | `agent-approval.test.ts`（生成要求の `tools`） |
| 1.5, 1.6 | C3 | `agent-approval.test.ts`（生成要求の `prompt` の役割と順序、system 文の内容） |
| 1.7 | C3 | `agent-contract.test.ts`（子プロセス） |
| 1.8 | C3 | `agent-contract.test.ts`（`agent.ts` と `task-store.ts` に `Date` が現れない静的な検査。時間の上限は SDK の `timeout` に任せる） |
| 2.1〜2.4, 2.7 | C1, C2 | `task-store.test.ts`、`agent-approval.test.ts` |
| 2.8 | C1 | `agent-contract.test.ts`（`task-store.ts` の import と大域の参照の静的な検査） |
| 2.5, 2.6 | C2 | `agent-approval.test.ts`（合わない入力で実行も承認も無い） |
| 3.1〜3.7 | C2, C3 | `agent-approval.test.ts` |
| 4.1〜4.7 | C3 | `agent-approval.test.ts`（ツールの実行回数とストア） |
| 5.1〜5.11 | C3 | `agent-stop.test.ts`（時間切れ・途中の中断・再試行しない失敗・再試行が尽きた失敗のそれぞれで `steps` と `usage` を検証する） |
| 6.1〜6.7 | C3 | `agent-stop.test.ts`（生成要求の回数） |
| 7.1〜7.3 | C2 | `agent-approval.test.ts`、`agent-scans.test.ts`（7.3 の `eval`・`new Function`） |
| 8.1〜8.4, 8.6 | C4 | `agent-scans.test.ts`、`forbidden-apis.test.ts`（補助の回帰） |
| 8.5 | C4, C3 | `agent-contract.test.ts`（`repo-scan.ts` の補助で `agent.ts` の 1 件を数える） |
| 9.1, 9.3〜9.5, 9.7 | C5 | `agent-session.test.ts`、手動の実行（research.md R-1） |
| 9.8 | C5 | `agent-session.test.ts`（出力の目印）、`agent-script.test.ts`（環境変数を読まない） |
| 9.2, 9.6, 9.9, 9.10 | C5 | `agent-script.test.ts` |
| 10.1〜10.13 | C6 | 各テストファイル、research.md の RED と変異の記録 |
| 11.1, 11.5 | C7 | `docs-structure.test.ts` の形の検査（パスの実在） |
| 11.2〜11.4, 11.6 | C7 | レビュー（散文） |
| 11.7, 12.3 | C7, C8 | `mise run check:model-ids` |
| 12.1 | C8 | `repo-policy.test.ts`（依存の固定） |
| 12.2 | C8 | research.md I-1〜I-9 |
| 12.4 | C8 | `chat-contract.test.ts`（唯一の定義の走査） |
| 12.5, 12.6 | C8 | レビュー（散文） |
