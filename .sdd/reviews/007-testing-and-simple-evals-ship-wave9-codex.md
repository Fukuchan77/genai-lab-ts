HEAD: b458c84bc2abef008871bfa8e4a567178b16097c

## Critique
### [HIGH] 評価ケースの追加例と `FAIL` 出力例が許可されない優先度を示している
**Location**: docs/stages/7-testing-and-simple-evals.md:108,139
**Issue**: ガイドが `normal` を有効な優先度および採点済みタスクの実際の優先度として示しているため、必須の「評価ケースを 1 件足す」課題は検証エラーになり、表示例も実装不能です。
**Evidence**: ガイドは `priority: "normal"` と `actual normal` を示す一方、実装は `export const TASK_PRIORITIES = ["low", "medium", "high"] as const;` と `priority: z.enum(TASK_PRIORITIES)` に固定しています（src/lib/ai/extract-task.ts:23,42-45）。spec 10.5 は評価ケースを 1 件足す課題を要求しています。
**Confidence**: high
**Proof**: `pnpm exec vitest run tests/unit/eval-cases.test.ts -t "an unknown priority"` を実行し、未知の優先度が `expected.priority` の検証失敗になることを確認する。
**Fix**: 追加例の `priority` を `medium` に直し、`FAIL` 表示例の `actual normal` も allowlist 内の値に置き換える。

### [MEDIUM] `FAIL` 行の説明が `not-a-task` の実際の出力経路を欠落させている
**Location**: docs/stages/7-testing-and-simple-evals.md:114
**Issue**: `FAIL` は失敗したルール名だけを表示すると説明していますが、タスクとして抽出できなかったケースでは別形式の失敗を表示します。
**Evidence**: ガイドは「`FAIL` の行は、落ちたルールの名前だけを示す」とする一方、実装は `return \`FAIL ${result.caseId}: not a task (${result.reason}${fields})\`;` を返します（scripts/eval-session.ts:38-44）。
**Confidence**: high
**Proof**: `pnpm exec vitest run tests/unit/eval-session.test.ts` を実行し、`not a task` の表示ケースを確認する。
**Fix**: 採点済みケースでは失敗ルール名を、抽出不能なケースでは `not a task`・reason・field 名を表示すると明記し、入力文・title・生の応答を出さない説明は維持する。

### [LOW] 不正または欠落した ID のエラーラベルを誤って説明している
**Location**: docs/stages/7-testing-and-simple-evals.md:144
**Issue**: エラーが常にケース ID を示すという説明は、不正または欠落した ID では位置ラベルを使う実装と一致しません。
**Evidence**: ガイドは「エラーはケースの ID と欄の名前だけを示す」としますが、実装は `wellFormedId(...) ?? \`#${position}\`` をケースラベルに使います（src/lib/ai/eval-cases.ts:116-124）；テストも欠落 ID を `#1` と期待します（tests/unit/eval-cases.test.ts:151-154,266-273）。
**Confidence**: high
**Proof**: `pnpm exec vitest run tests/unit/eval-cases.test.ts` を実行し、不正 ID のケースが `#<0 始まりの位置>` で報告されることを確認する。
**Fix**: 有効な ID がある場合は ID、ID が不正または欠落している場合は `#<0 始まりの位置>` と欄名だけを示す、と書き換える。

### [LOW] 読む対象のファイル数が表と一致しない
**Location**: docs/stages/7-testing-and-simple-evals.md:17
**Issue**: 「評価の本体 4 ファイル」と書いていますが、直後の表は `eval-cases.ts`、`eval-score.ts`、`eval-run.ts`、`eval.ts`、`eval-session.ts` の 5 ファイルを案内しています。
**Evidence**: 行 21〜24 のリンク先は 3 つの `src/lib/ai/eval-*.ts` と 2 つの `scripts/eval*.ts` です。
**Confidence**: high
**Proof**: `grep -nE 'eval-(cases|score|run)\\.ts|scripts/eval' docs/stages/7-testing-and-simple-evals.md` を実行する。
**Fix**: 「5 ファイル」に直すか、「評価モジュール 3 ファイルと手動スクリプト 2 ファイル」のように分類して数える。

### [MEDIUM] `eval-cases.ts` の実行時依存を誤って「モデル module を import しない」と説明している
**Location**: AGENTS.md:213-214
**Issue**: `eval-cases.ts` はモデルを呼ばないものの、モデル呼び出しを含む `extract-task.ts` を実行時 import しているため、モデル module を import しないという記述は事実と一致しません。
**Evidence**: AGENTS.md は「`the other two import no clock, environment, file, network, or model module`」としますが、`eval-cases.ts` は `import { TASK_PRIORITIES } from "./extract-task.ts";` を持ち（src/lib/ai/eval-cases.ts:6-7）、そのモジュールは `server-only` と AI SDK を import して `generateText` を呼びます（src/lib/ai/extract-task.ts:6-14,171-185）。
**Confidence**: high
**Proof**: `pnpm exec vitest run tests/unit/eval-contract.test.ts` を実行し、`eval-cases.ts` の許可済み実行時 import に `./extract-task.ts` が含まれることを確認する。
**Fix**: 「モデルを呼ぶのは `eval-run.ts` だけ」と、「`eval-cases.ts` は優先度定数のため `extract-task.ts` を import する」を分けて記載し、「model module を import しない」を削除する。

### [MEDIUM] `model-choice.ts` を共有するスクリプト数と `.env.local` を読む mise タスク数が古い
**Location**: .sdd/steering/structure.md:45
**Issue**: `eval.ts` の追加後も `model-choice.ts` と `.env.local` を読む mise タスクを 3 本と記載しており、実際の 4 本と一致しません。
**Evidence**: steering は「`model-choice.ts`（段 6）は 3 本のスクリプトの共通部分」および「3 本の mise タスク」としますが、`scripts/eval.ts` は `runEvalSession` を呼び（scripts/eval.ts:8-16）、同セッションは `model-choice.ts` の `chooseModel` を import・実行します（scripts/eval-session.ts:15,89-95）；`mise.toml` の `eval` タスクも `.env.local` を読む設定です（mise.toml:89-93）。
**Confidence**: high
**Proof**: `grep -nE 'model-choice|env-file-if-exists' scripts/eval-session.ts mise.toml` を実行する。
**Fix**: `hello.ts`、`extract-task.ts`、`task-agent.ts`、`eval.ts` の 4 本が `model-choice.ts` を共有し、4 本の mise タスクが `.env.local` を読むように更新する。

### [MEDIUM] 子プロセスの新しい AGENTS 規則が既存の必要な未ガード例外と矛盾している
**Location**: AGENTS.md:294-296
**Issue**: 「スクリプトまたは他のすべての子プロセス」を `runScriptTask` または `runGuardedNode` 経由に限定する規則は、loopback を意図的に使う `startCommand` のテストを含む現行実装に適合しません。
**Evidence**: 新規規則は “`A test that runs a script or any other child process starts it through runScriptTask or runGuardedNode`” としますが、`startCommand` は `NODE_OPTIONS` の child guard を注入せずに `spawn` します（tests/unit/helpers/sandbox.ts:392-408）。実際に loopback server と probe は `startCommand` で起動され、接続成功を検査します（tests/unit/model-startup.test.ts:636-659）。これは AGENTS.md:294-296 の規則違反です。
**Confidence**: high
**Proof**: `pnpm exec vitest run tests/unit/model-startup.test.ts` を実行し、loopback server に対する probe の成功ケースを確認する。
**Fix**: 規則を「手動スクリプト task を起動する unit test は `runScriptTask` を使う。任意の Node 子で接続遮断を検査するときは `runGuardedNode` を使う」に限定し、loopback server・gate self-check などの意図的な例外を明記する。

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| HIGH: guide shows the priority `normal` | stands, fixed | `src/lib/ai/extract-task.ts:23` is `["low", "medium", "high"]`. The example case and the `FAIL` sample now use `medium`. |
| MEDIUM: `FAIL` line omits the `not a task` form | stands, fixed | `scripts/eval-session.ts` prints `FAIL <id>: not a task (<reason>: <fields>)`. The guide names both forms. |
| LOW: error label is not always the case ID | stands, fixed | `#<position>` for a missing or malformed ID (`eval-cases.ts`). The guide says so. |
| LOW: "4 files" against a table of 5 | stands, fixed | The guide says 5 files (3 modules and 2 scripts). |
| MEDIUM: AGENTS.md says `eval-cases.ts` imports no model module | stands, fixed | It imports `TASK_PRIORITIES` from `extract-task.ts`. The sentence now says so and keeps the other claims. |
| MEDIUM: structure.md says 3 scripts share `model-choice.ts` | stands, fixed | `eval-session.ts:15` imports it, and `mise.toml:107` reads `.env.local`. Both counts are 4. |
| MEDIUM: the new AGENTS.md rule covers `startCommand` | stands, fixed | `startCommand` runs the loopback test of `model-startup.test.ts` without the guard on purpose. The rule is limited to `runScriptTask` for script tasks and `runGuardedNode` for a Node child that must make no connection, and names the exception. |

Verdict after adjudication: APPROVE_WITH_NOTES (no finding stands after the fixes). Re-run of `mise run gate` after the fixes: 43 files / 1642 tests, Branches 94.11% (256/272), E2E @smoke 2 passed. No re-review of documentation-only fixes.
