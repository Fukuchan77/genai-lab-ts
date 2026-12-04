HEAD: 9ad4d754b5544cb4764c6b15e471379acda2554f

Codex (codex-cli 0.172.0, model_reasoning_effort=high) final message only; the exec transcript is omitted (same practice as 004 wave 6).

## Critique

### [HIGH] 中間変数に入れた未許可キーを型で拒否できない
**Location**: `specs/005-tools-and-approval/plan.md:269-273, 316-321`  
**Issue**: `GuardedAgentOptions` をそのまま引数型にする公開シグネチャでは、fresh object literal 以外の余分な `tools`・`toolApproval`・`system` キーを TypeScript が拒否できず、1.3 の「決められた項目以外のキー」を満たせない。  
**Evidence**: plan は `createGuardedAgent(options: GuardedAgentOptions)` としつつ、「`GuardedAgentOptions` に決められた 3 項目以外のキーを書くと型検査が落ちる」としている。  
**Confidence**: high  
**Proof**: 実装後に契約テストへ次を加えて `mise run typecheck` を実行する。`const options = { model, store, tools: {} }; createGuardedAgent(options);` は、現在の計画どおりの通常の構造的型付けではエラーにならない。  
**Fix**: extra-property を禁止する generic の exact-object シグネチャを設計し、inline literal だけでなく中間変数・`toolApproval`・`system`・任意の未知キーを含む `@ts-expect-error` 契約テストを追加する。

### [MEDIUM] 最終タスク一覧の表示が、承認問い以外でツール引数を漏えいしうる
**Location**: `specs/005-tools-and-approval/plan.md:143-153, 429-431`  
**Issue**: plan は停止時に「最後のタスクの一覧」を表示する一方で、承認済み `addTask` の `title`・`priority`・`dueDate` はそのままツール引数であり、9.8 の出力禁止を守る表示形式も検証も定義していない。  
**Evidence**: spec 9.1 は「最後のタスクの一覧を標準出力に表示」、9.8 は「ツール引数の値を承認の問い以外の表示に出さない」と要求し、plan C5 は両方を担当するが、一覧の安全な表現を規定していない。  
**Confidence**: medium  
**Proof**: `addTask` の入力に一意な sentinel 値を与えて承認・完了させ、スクリプト出力に sentinel が存在しないことを検査するテストを設計すると、現行 plan には期待する一覧表現を決める根拠がない。  
**Fix**: 要件の解釈を明確化する。9.8 を維持するなら停止時の一覧は ID や件数など引数値を含まない形式に固定し、その形式を C5・stage guide・テストに明記する。タスク内容を表示したいなら、9.8/NFR の例外を spec で明示的に承認する。

### [MEDIUM] エージェントスクリプトの行動要件を静的文字列検査だけにしており、偽陽性になり得る
**Location**: `specs/005-tools-and-approval/plan.md:161-176, 429-431`  
**Issue**: 9.4〜9.8 の実行時の安全動作を `agent-script.test.ts` の「文字列として読む静的な検査」でしか検証しないため、非 TTY での一括拒否、拒否後の再開、終了コード、出力抑止が壊れてもテストが通り得る。  
**Evidence**: plan は `agent-script.test.ts` を「スクリプトを文字列として読む静的な検査」と定義し、traceability でも 9.2・9.4〜9.10 をそのファイルへ割り当てている。  
**Confidence**: high  
**Proof**: `process.stdin.isTTY`、`process.exitCode`、`resume` などの期待される字句を残したまま、非 TTY 分岐で `approve` を返す、または標準エラーへの通知を実行しない壊れたスクリプトに変異させると、字句検査だけでは検出できない。  
**Fix**: スクリプト本体を実行しない 10.13 を守りつつ、入出力・TTY 判定・agent 呼び出しを依存注入できる純粋な orchestration 関数へ抽出し、非 TTY 全拒否、承認往復上限、終了コード、標準出力・標準エラーの漏えい禁止を振る舞いとして unit test する。

### [MEDIUM] 例外で終了した実行の `steps` の意味と検証が未定義
**Location**: `specs/005-tools-and-approval/plan.md:120-122, 155-174, 377-383`  
**Issue**: `onStepFinish` だけでステップ数を記録する設計は timeout・abort・モデル失敗で進行中のステップを数えないが、停止結果の `steps` が「完了ステップ数」なのか「開始した生成要求数」なのかを plan が定義・検証していない。  
**Evidence**: research I-5 は「時間切れの途中のステップでは `onStepFinish` は呼ばれない」と記録し、plan は「`onStepFinish` で更新」して停止結果に「その実行のステップ数」を返す。インストール済み SDK 型も、失敗した開始済みステップでは `onStepEnd` は呼ばれず `onStepError` が呼ばれるとしている。  
**Confidence**: high  
**Proof**: 最初のモデル呼び出しが `abortSignal` 発火まで返らないモックで `timeoutMs: 50` を与え、返る `timeout` 結果の `steps` を検査する。現 plan からは `0` と `1` のどちらが正しいか決められない。  
**Fix**: `steps` を「完了した SDK step 数」などとして契約・解説・data model に明記するか、開始済みステップ数を求めるなら `onStepStart` / constructor-level `onStepError` を含む記録設計へ改める。timeout、途中 abort、API 失敗、再試行尽きの各ケースで `steps` と usage を明示的に検証する。

### [LOW] タスクストアの外部状態非依存に対する検証が具体化されていない
**Location**: `specs/005-tools-and-approval/plan.md:82-90, 421-422`  
**Issue**: 2.8 が禁止するファイル・ネットワーク・環境変数・現在時刻へのアクセスについて、traceability は通常の `task-store.test.ts` だけを挙げており、禁止事項を壊した変更で落ちる検証が計画されていない。  
**Evidence**: C1 は「ファイル、ネットワーク、環境変数、現在時刻に触れない」とするが、verification は `task-store.test.ts` と `agent-approval.test.ts` のみで、import/global-access の契約検査や隔離テストを指定していない。  
**Confidence**: medium  
**Proof**: `task-store.ts` に `process.env`、`new Date()`、または `node:fs` の読み取りを足しても、一覧・追加・削除の振る舞いだけを検査するテストは通り得る。  
**Fix**: `task-store.ts` の許可 import を `import type { Task }` のみに固定し、`process.env`、`Date`、Node I/O import、`fetch` を拒否する契約テストを追加するか、同等の隔離を行う明示的なテスト計画を置く。

### [LOW] 現行 SDK で非推奨の `onStepFinish` を新規設計に採用している
**Location**: `specs/005-tools-and-approval/plan.md:12-13, 120`  
**Issue**: plan は新規の停止記録に `onStepFinish` を採用しているが、インストール済み AI SDK はこれを `onStepEnd` の deprecated alias と明記している。  
**Evidence**: plan は「`onStepFinish` の記録」とする一方、`node_modules/ai/dist/index-D1zb0Eh5.d.ts:6704-6708` は “`@deprecated Use onStepEnd instead.`” としている。  
**Confidence**: high  
**Proof**: `grep -n "onStepFinish" node_modules/ai/dist/index-D1zb0Eh5.d.ts` で deprecated declaration を確認できる。  
**Fix**: 計画・research・テスト名を `onStepEnd` ベースへ更新し、必要なら例外時の `onStepError` との役割分担も前項の step-count 契約に合わせて定義する。

## Verdict
REQUEST_CHANGES

## Adjudication

Orchestrating session (Claude), 2026-11-29. Each finding was checked against plan.md, spec.md and the installed SDK.

| Finding | Decision | Evidence |
|---------|----------|----------|
| [HIGH] Extra keys through an intermediate variable pass the type | stands (HIGH) | TypeScript checks excess properties only on fresh object literals; plan.md declares `createGuardedAgent(options: GuardedAgentOptions)`. Runtime safety (3.7) holds because only three fields are read, but 1.3 asks the type check to fail |
| [MEDIUM] Final task list display leaks tool arguments | escalated (MEDIUM) | spec 9.1 asks to print the final task list; spec 9.8 forbids tool argument values outside the approval prompt. Titles in the store come from `addTask` arguments, so the two criteria conflict. A spec decision |
| [MEDIUM] Script behavior verified only by static text checks | stands (MEDIUM) | plan.md C6 table: `agent-script.test.ts` is "スクリプトを文字列として読む静的な検査" for 9.4〜9.8 |
| [MEDIUM] Meaning of `steps` for a run that ends by an exception | stands (MEDIUM) | research.md I-5 / R4: the step that times out never reaches the step-end callback; plan.md Data Model says only 「その実行のステップ数」 |
| [LOW] TaskStore isolation (2.8) has no failing check | stands (LOW) | plan.md traceability maps 2.8 to behavior tests only |
| [LOW] `onStepFinish` is deprecated | stands (LOW) | `node_modules/ai/dist/index-D1zb0Eh5.d.ts:6707` "@deprecated Use `onStepEnd` instead." |

Caller's verdict from the standing findings: REQUEST_CHANGES (one HIGH). No CRITICAL.
