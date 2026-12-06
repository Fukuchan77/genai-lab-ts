HEAD: b25803ddf806ed44f5838d42f747db82c35b4a39

## Critique
### [HIGH] Wave 2 のクロスファミリーレビュー記録が存在せず、出荷ログが存在しないファイルを参照している
**Location**: specs/007-testing-and-simple-evals/pdca/do.md:53
**Issue**: Wave 2 は完了済みのクロスファミリーレビューを記録したように見せていますが、参照先のレビュー報告ファイルが存在しません。  
**Evidence**: do log は `Cross-family review: .sdd/reviews/007-testing-and-simple-evals-ship-wave2-codex.md` と記載していますが、当該ファイルは存在しません。代わりに `.sdd/reviews/.codex-log-ship-wave2.txt` は 18,531 行の実行トランスクリプトで、`.codex-last-ship-wave2.md` は空です。これは「各実装フェーズ後に別モデルファミリーの敵対的レビューを行い、1 ラウンド 1 ファイルで残す」という憲章の要件（`.sdd/memory/constitution.md:236-239`）および「レビュー記録は最終メッセージと adjudication を持ち、全トランスクリプトではない」というルール（`AGENTS.md:327-332`）に反します。  
**Confidence**: high  
**Proof**: `test -e .sdd/reviews/007-testing-and-simple-evals-ship-wave2-codex.md` は非ゼロになり、`wc -l .sdd/reviews/.codex-log-ship-wave2.txt` は 18,531 を返します。  
**Fix**: このレビュー完了後に、最終 critique・verdict・adjudication だけを含む `.sdd/reviews/007-testing-and-simple-evals-ship-wave2-codex.md` を 1 ファイル作成し、その存在を確認してから do log を維持してください。隠し prompt/log/空ファイルはレビュー記録としてコミットせず、作業ディレクトリから除去してください。

### [MEDIUM] 手動スクリプト起動の走査は、通常の直接 `mise run` リファクタリングを検出できない
**Location**: tests/unit/child-network-guard.test.ts:326
**Issue**: 走査はリテラルな `taskArgv("hello" | "extract" | "agent" | "eval")` だけを拒否するため、直接の `mise run hello` などで子を起動する通常の変更はネットワークガードなしで通過できます。  
**Evidence**: 正規表現は ``\\btaskArgv\\(["'`](?:${SCRIPT_TASKS.join("|")})["'`]\\)(?!\\.slice\\()`` に限定されています（`tests/unit/child-network-guard.test.ts:326-328`）。一方、要件 5.1 は手動スクリプトを子として起動する**単体テスト**に遮断を要求し（`specs/007-testing-and-simple-evals/spec.md:235-237`）、C5 はすべての手動スクリプト子プロセスで通信を失敗させる責務を定義しています（`specs/007-testing-and-simple-evals/plan.md:112-121`）。これは「意図的な回避」は対象外でも、`runCommand([resolveTool("mise"), "run", "hello"], ...)` への普通のリファクタリングは対象にすべきという指定済みの脅威モデル（`specs/007-testing-and-simple-evals/spec.md:106-107`）に合いません。  
**Confidence**: high  
**Proof**: 走査の対照に `runCommand([resolveTool("mise"), "run", "hello"], { env });` を追加して `UNGUARDED_SCRIPT_ARGV` に照合すると `null` になり、`runScriptTask` を通らない手動スクリプト起動を走査が見逃すことを確認できます。  
**Fix**: C5 とタスク 3.2 の走査契約を拡張し、`taskArgv` だけでなく `mise run <manual-task>` と `scripts/hello.ts` / `extract-task.ts` / `task-agent.ts` / `eval.ts` を直接起動する経路を、`sandbox.ts` 外で拒否してください。少なくとも、手動スクリプトを起動する単体テストは `runScriptTask` のみを使うという静的ルールを、実際の起動経路に対して検査してください。

### [LOW] 承認済みの `EPERM` 挙動には、タスク規約が要求する変異 PROVE の記録がない
**Location**: specs/007-testing-and-simple-evals/tasks.md:433
**Issue**: `EPERM` を無視する承認済みの仕様変更は実装・回帰テストには反映されていますが、タスク 3.3 の `_Prove:_` は `ESRCH` だけを壊す変異しか記録していません。  
**Evidence**: C6 は `SIGKILL` 時に ``ESRCH` と `EPERM` は無視`` と要求します（`specs/007-testing-and-simple-evals/plan.md:129-133`）。実装も `if (code === "EPERM") return true;` で一致し（`tests/unit/helpers/sandbox.ts:453-456`）、未回収プロセス群の `EPERM` を実測する回帰テストもあります（`tests/unit/model-startup.test.ts:511-530`）。しかし `_Prove:_` は「`SIGKILL` の `ESRCH` を無視しないと (c) が赤」とだけ記録しています（`specs/007-testing-and-simple-evals/tasks.md:433-435`）。タスク規約は主張ごとに変異を要求し（`specs/007-testing-and-simple-evals/tasks.md:23-28`）、非空虚な根拠を必須としています（`.sdd/memory/constitution.md:107-108`）。  
**Confidence**: high  
**Proof**: `tests/unit/helpers/sandbox.ts:455` の `EPERM` 分岐を一時的に削除し、`pnpm exec vitest run tests/unit/model-startup.test.ts -t "ended and is not reaped"` を実行してください。`stop()` が `EPERM` を投げ、該当テストが失敗するはずです。  
**Fix**: 動作は変更せず、`EPERM` 分岐を削除する変異、その RED 結果、実行コマンドをタスク 3.3 の `_Prove:_` と Implementation Notes に追記してください。

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| HIGH: the wave 2 review record does not exist | dismissed | This file is that record. It is written when the review run ends, so it did not exist while the reviewer was reading. The prompt, log and last-message files are working files and are not committed |
| MEDIUM: the launch scan sees only `taskArgv("<script>")` | stands, follow-up | True by construction of `UNGUARDED_SCRIPT_ARGV`. It matches the rule that plan.md and task 3.2 state; widening the rule is a design decision for the user |
| LOW: no recorded mutation for `EPERM` | resolved | The task 3.3 worker ran it (without the `EPERM` branch: `promise rejected "Error: kill EPERM"`, red on the final tree). The Implementation Notes of tasks.md say so now |

Verdict from the findings that stand: APPROVE_WITH_NOTES.
