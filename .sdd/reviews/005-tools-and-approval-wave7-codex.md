HEAD: f88a96f4b019f78ed67f24254e52b003829aedeb

## Critique

### [HIGH] 再開のサンプルが人の確認なしに全件を承認する
**Location**: `docs/stages/5-tools-and-approval.md:139–146`  
**Issue**: 学習者向けの例が、追加・削除を無条件に承認し、承認の往復にも上限を設けていません。  
**Evidence**: 例は全件に `"approve"` を入れますが、`specs/005-tools-and-approval/spec.md:256–259,561` は人の承認を待つことを求め、自動承認への言及を「改造する」に限定しています。`.sdd/memory/constitution.md:144–156` も「読まれずに通る承認」を避けるよう求め、実装は `scripts/agent-session.ts:85–101,149–158` で人の回答と往復上限を使います。  
**Confidence**: high  
**Proof**: `tests/unit/agent-approval.test.ts` の削除承認モックにこの例と同じ決定生成を使うと、人の回答を一度も求めずに削除が実行されます。  
**Fix**: 人が確認した決定を受け取って一度だけ `resume` する例に置き換え、繰り返す場合は上限付きの `runAgentSession` を参照させてください。

### [MEDIUM] R-3 の A82c は指定された実行時間の上限を破る
**Location**: `specs/005-tools-and-approval/research.md:740`  
**Issue**: 実行時間を倍にする変異は、上限の配線が残っていても、指定値をそのまま使う契約に反するため `(b)` には分類できません。  
**Evidence**: `specs/005-tools-and-approval/spec.md:350–351` は「その値を上限として使う」と規定し、`src/lib/ai/agent.ts:451–454` は `timeout: { totalMs: timeoutMs }` を渡します。A82 と A82b が落ちても、50 ms が 100 ms になる A82c の生き残りは `spec.md:478–479` の分類対象です。  
**Confidence**: high  
**Proof**: 使い捨ての作業コピーで A82c を適用し、SDK 呼び出し境界で受け取る `timeout.totalMs` を観測すると、指定値の2倍になります。  
**Fix**: A82c を `(c)` に移し、実時間を比較せず SDK へ渡す値の一致を検査する案として上げてください。

### [MEDIUM] R-3 の R10・R18 は、除外対象ではないファイルを走査から落とす
**Location**: `specs/005-tools-and-approval/research.md:751–752`  
**Issue**: 現在の木に衝突するパスがないことは、部分一致による除外が仕様どおりである証拠にはなりません。  
**Evidence**: `tests/unit/helpers/repo-scan.ts:35–45` は完全一致と `startsWith` を使い、`tests/unit/agent-scans.test.ts:166–176` は許可したパス以外を除外しないことを検査しています。除外範囲は `specs/005-tools-and-approval/spec.md:388–391` と `plan.md:141–145` に定義されています。  
**Confidence**: high  
**Proof**: 一時ツリーに `scripts/examples/tests/fixtures/example.ts` と `tests/unit/examples/tests/unit/agent-scans.test.ts` を置き、現行版・R10・R18 の `scannedFiles` を比較すると、変異版だけが対応するパスを除外します。  
**Fix**: 両変異を `(c)` に移し、先頭以外の接頭辞と末尾だけが一致するパスを除外しない検査を C-8 に追加する案を上げてください。

### [MEDIUM] 環境変数の変異を mise タスクと CI の非空虚性の証拠にしている
**Location**: `specs/005-tools-and-approval/research.md:820–821`  
**Issue**: `process.env` を読む変異は 9.8 の検査しか落とさず、9.9・9.10 の検査が壊れた配線で失敗する証拠にはなりません。  
**Evidence**: `pdca/do.md:87` はその変異で落ちたのは `reads no environment variable (9.8)` だけと記録しています。`tests/unit/agent-script.test.ts:210–215` と `:220–254` は別の検査で、`specs/005-tools-and-approval/spec.md:478–479` は各合格判定テストの非空虚性を記録するよう求めています。  
**Confidence**: high  
**Proof**: 作業コピーで、環境変数読み取り、`agent` タスクのコマンド変更、`verify` から `agent` への参照追加を別々に変異させ、`agent-script.test.ts` の失敗名を比較してください。  
**Fix**: 9.9・9.10 は当該変異では未証明と訂正し、8.1 の境界外で確認する必要があるものとして上げてください。

### [MEDIUM] 課題1が失敗メッセージと結果を一律に誤案内する
**Location**: `docs/stages/5-tools-and-approval.md:344–353`  
**Issue**: 削除の承認を外した場合に全ケースが同じメッセージで失敗し、実行結果もすべて停止になるという説明は、単独呼び出しと混在呼び出しの両方で不正確です。  
**Evidence**: `tests/unit/agent-approval.test.ts:421–429` は `expect(result.status).toBe("awaiting-approval")` を使い、同 `:242–262` では追加の承認待ちが残るため、削除の実行回数などの検査が落ちます。課題の要件は `specs/005-tools-and-approval/spec.md:499–500` です。  
**Confidence**: high  
**Proof**: 作業コピーで `TOOL_APPROVAL.deleteTask` の行だけを外し、`pnpm exec vitest run tests/unit/agent-approval.test.ts` の失敗メッセージを比較してください。  
**Fix**: 記載のエラーを単独削除の一例とし、混在ケースでは追加の承認待ちが残っても「書き込みは走らない」の検査が落ちると説明してください。

### [MEDIUM] steering の停止分類が設定エラーを `error` に含めている
**Location**: `.sdd/steering/tech.md:117–121`  
**Issue**: 「それ以外」は `error` になるという説明は SDK の承認エラーに当てはまらず、正常に返った SDK 結果の `tool-without-execute` 分岐も説明から抜けています。  
**Evidence**: `src/lib/ai/agent.ts:310–314` は `InvalidToolApprovalError` を `AgentConfigError` として投げ直し、同 `:419–425` は `tool-without-execute` を `error` に変換します。どちらも `specs/005-tools-and-approval/research.md:170–175` に規定され、停止分類は `tasks.md:471–474` の同期対象です。  
**Confidence**: high  
**Proof**: `rg -n 'InvalidToolApprovalError|tool-without-execute' src/lib/ai/agent.ts specs/005-tools-and-approval/research.md .sdd/steering/tech.md` で分岐を照合してください。  
**Fix**: 設定エラーで reject する分岐と、停止結果の `error` を返す分岐を区別し、後者の SDK 結果分岐は現行ツールでは通常到達しないことを添えてください。

### [LOW] R-3 の A95b はモデルへの入力が同じでも公開履歴を変える
**Location**: `specs/005-tools-and-approval/research.md:760`  
**Issue**: 3回目の生成要求が変わらないことだけでは、承認応答に `reason` を追加する変異を等価とは扱えません。  
**Evidence**: `specs/005-tools-and-approval/research.md:270–273` の ADR-12 は「承認の応答には `reason` を付けない」と明記し、`src/lib/ai/agent.ts:400–406,485–497` は再度承認待ちになったとき、その承認応答を含む履歴を返します。  
**Confidence**: high  
**Proof**: 2回続けて追加承認を求めるモックで、一度目を承認した後の `history` を比較し、承認済み `tool-approval-response` 自体に `reason` が付くかを調べてください。  
**Fix**: A95b を `(c)` に移し、C-5 で承認応答に `reason` がないことも確認する案を上げてください。

### [LOW] R-3 の S28 は実行時に等価でも相対 import の規則を破る
**Location**: `specs/005-tools-and-approval/research.md:746`  
**Issue**: 型専用 import が Node の実行前に消えることを理由に、相対 import から `.ts` を外す変異を設計どおりに分類しています。  
**Evidence**: `AGENTS.md:230–233` は Node が直接実行するスクリプトの相対 import に `.ts` を要求し、R-3 の S28 行（`research.md:645`）は実際には `tsc` も通ると記録しています。  
**Confidence**: high  
**Proof**: 作業コピーで `scripts/agent-session.ts` の型専用相対 import から `.ts` を外し、型検査結果と `AGENTS.md:230–233` の要求を照合してください。  
**Fix**: 「実行時に等価だが規則の検査漏れ」と分類し、静的検査を追加するか、型専用 import を規則の対象外にするかをユーザーに上げてください。

### [LOW] R-3 の T8 は参照同一性以外も変える
**Location**: `specs/005-tools-and-approval/research.md:728`  
**Issue**: `add()` の返り値をコピーにすると、返却値の編集がストアに反映されるかどうかも変わります。  
**Evidence**: `src/lib/ai/task-store.ts:6–9,29–40` で `readonly` なのは `id` だけであり、`title` などは `src/lib/ai/extract-task.ts:41–47` の `Task` 型から来ます。現行版の `add()` は `tasks.push(stored)` の直後に `stored` を返します。  
**Confidence**: high  
**Proof**: `const added = store.add(task)` の後に `added.title` を変え、`store.list()[0]?.title` を現行版と T8 で比較してください。  
**Fix**: 非等価と記録し、返却値の変更がストアに伝わることを契約として残すか、コピーを正とするかはユーザー判断にしてください。

### [LOW] R-3 の A44・A42c は到達不能の根拠を誤っている
**Location**: `specs/005-tools-and-approval/research.md:735,753`  
**Issue**: 承認待ちの履歴は必ず assistant メッセージで終わるという前提は、読み取りと承認待ちが同じステップにある通常実行で成り立ちません。  
**Evidence**: `tests/unit/agent-approval.test.ts:282–299` は、`listTasks` と `deleteTask` が混在する場合に、履歴の末尾が `["assistant", "tool"]` になることを検査しています。`src/lib/ai/agent.ts:246–258` が探すのは任意の `tool` メッセージではなく `tool-approval-response` です。  
**Confidence**: high  
**Proof**: `pnpm exec vitest run tests/unit/agent-approval.test.ts -t "carries a history that can be handed back"` で末尾の役割を確認してください。  
**Fix**: 末尾が assistant であるという説明を削除し、通常の返却履歴で最後の assistant の承認要求に対する応答がまだないことを根拠にしてください。履歴改ざんのテストは不要です。

### [LOW] R-3 の R7・R7b は複数ファイルの診断順序を変える
**Location**: `specs/005-tools-and-approval/research.md:748–749`  
**Issue**: 一覧の逆順化は一覧だけでなく診断行の順序も変え、ソートの削除は一覧を安定順で返す補助関数の契約を弱めます。  
**Evidence**: `tests/unit/helpers/repo-scan.ts:20–32` は `stable order` を明記し、同 `:49–66,70–73` は渡されたファイル順を診断行まで保持します。`specs/005-tools-and-approval/plan.md:134–140` はこの補助を共有インターフェースに含めています。  
**Confidence**: high  
**Proof**: 別々の2ファイルに1件ずつ一致を置き、`describeFindings` の出力を現行版と R7b で比較してください。  
**Fix**: 単一 fixture で差が出なかったことと複数ファイルでの挙動を区別し、安定順を契約として扱うなら C-8 に検査案を加えてください。

### [LOW] R-3 の W12 は未使用検査を依頼文の配線検査とみなしている
**Location**: `specs/005-tools-and-approval/research.md:747`  
**Issue**: `REQUEST` が未使用になる特定の変異を lint が落としても、実際に渡される依頼文がその定数であることは検証できません。  
**Evidence**: `tests/unit/agent-script.test.ts:145–153` は `REQUEST` の宣言と CLI 引数を読まないことだけを検査し、`scripts/task-agent.ts:33–36` の `request: REQUEST` は検査していません。`specs/005-tools-and-approval/plan.md:150–156` は定数と配線をスクリプトの責務にしています。  
**Confidence**: high  
**Proof**: 作業コピーで `request: REQUEST` を `request: REQUEST + " Different task."` に変えると、未使用変数を作らず実行する依頼文を変えられます。  
**Fix**: lint が検出した変異の形を限定して記録し、`request` への定数の配線を検査する案を C-6 に加えてください。

### [LOW] R-3 の A106 は公開コンストラクターから渡す配列を見落としている
**Location**: `specs/005-tools-and-approval/research.md:743`  
**Issue**: 呼び出し側が配列を書き換える道がないという説明は、`resume` 内部には当てはまりますが、公開コンストラクターには当てはまりません。  
**Evidence**: `specs/005-tools-and-approval/plan.md:111–114` は `AgentConfigError` を公開インターフェースに含め、`src/lib/ai/agent.ts:158–168` のコンストラクターは渡された配列をコピーします。  
**Confidence**: high  
**Proof**: 可変配列を `new AgentConfigError(...)` に渡してから元の配列に要素を追加し、A106 と現行版の `approvalIds` を比較してください。  
**Fix**: `resume` 経由に限定した判断だと記録し、公開コンストラクターのスナップショット性も守るならテスト候補にしてください。

### [LOW] R-2 が任意提案 C-0 を必須テストの件数に含めている
**Location**: `specs/005-tools-and-approval/research.md:356`  
**Issue**: R-2 は C-0〜C-8 を「テストで閉じる必要があるもの」としていますが、R-3 では C-0 は任意で対応する変異も `(b)` です。  
**Evidence**: `research.md:729–734,807–808` は数値を固定するかを任意の判断とし、`tasks.md:527–529` と `pdca/do.md:157–159` は要対応の提案を C-1〜C-8 としています。  
**Confidence**: high  
**Proof**: `rg -n 'C-0|C-1〜C-8|C-1\\.\\.C-8' specs/005-tools-and-approval` で分類を照合してください。  
**Fix**: C-1〜C-8 は要対応、C-0 は任意提案として分けて記載してください。

### [LOW] ガイドが承認ガードを被害防止の保証として説明している
**Location**: `docs/stages/5-tools-and-approval.md:231–242,448–449`  
**Issue**: 承認ガードが防ぐのは未承認の書き込みであり、汚染された結果に誘導された呼び出しを人が承認した場合まで被害を防ぐわけではありません。  
**Evidence**: `specs/005-tools-and-approval/spec.md:281–285` は承認した呼び出しの実行と、拒否した呼び出しの不実行を区別し、同 `:563–564` は注入文の検出・除去を段5の対象外としています。`tests/unit/agent-approval.test.ts:471–483` は承認待ちの時点で削除されないことを検査しています。  
**Confidence**: high  
**Proof**: 汚染済み一覧を使うテストのアサーションと、承認後に `store.remove` が呼ばれる `src/lib/ai/agent.ts:227–231` を照合してください。  
**Fix**: 保証の範囲を「人が承認するまでは実行されない」に限定してください。

### [LOW] 走査の対象と除外が文書によって異なる
**Location**: `AGENTS.md:75–77,184`、`.sdd/steering/tech.md:139–140`、`docs/stages/5-tools-and-approval.md:240,407`、`specs/005-tools-and-approval/tasks.md:450`  
**Issue**: 任意の文字列評価を検出する、対象ディレクトリに一致が一切ない、または `docs/` はどの走査にも含まれない、と読める記述があります。  
**Evidence**: `specs/005-tools-and-approval/spec.md:388–399` は対象パターンと例外を指定し、`tests/unit/agent-scans.test.ts:25–35,56–100` はそれを実装しています。一方、モデル ID 検査の `scripts/check-model-ids.mjs:24–33` は `docs/` を含みます。  
**Confidence**: high  
**Proof**: `rg -n 'SCANNED_DIRS|SCANNED_DIRECTORIES|SELF_PATH|EXCLUDED_PREFIXES|exceptionPath:|pattern:' scripts/check-model-ids.mjs tests/unit/agent-scans.test.ts` で走査ごとの範囲を比較してください。  
**Fix**: パターンと例外を明記し、`docs/` が対象外なのはエージェント走査であってモデル ID 検査ではないと書き分けてください。

### [LOW] `Exact` が検査するキーの階層が明記されていない
**Location**: `.sdd/steering/tech.md:106–107`  
**Issue**: 変数経由の余分なキーも `Exact` が拒否するという説明は、`limits` 内の未知キーまで拒否するように読めます。  
**Evidence**: `src/lib/ai/agent.ts:171–176` は `limits` のキーが対象外であることを明記し、`specs/005-tools-and-approval/plan.md:340–345` も入れ子は対象外としています。  
**Confidence**: medium  
**Proof**: `maxSteps` と未知キーを持つ `limits` を一度変数に入れ、その変数を `createGuardedAgent` に渡す型チェックで確認してください。  
**Fix**: `Exact` の対象はトップレベルで、実行時には `limits` の既知の3項目だけを読むと明記してください。

### [LOW] コマンド表が非端末でも承認を尋ねるように読める
**Location**: `README.md:70`、`AGENTS.md:113`  
**Issue**: コマンド表には、標準入力が端末でなければ y/n の問いを出さずに拒否する条件がありません。  
**Evidence**: `specs/005-tools-and-approval/spec.md:416–421` は対話時と非対話時を区別し、`scripts/task-agent.ts:37` と `scripts/agent-session.ts:85–99` がその分岐を実装しています。  
**Confidence**: high  
**Proof**: `tests/unit/agent-session.test.ts` の非対話ケースで、質問が0件で全決定が `"deny"` になるアサーションを確認してください。  
**Fix**: 両方のコマンド表で、端末では確認し、非端末では尋ねず拒否すると短く補足してください。

### [LOW] 終了時の案内が承認往復上限の出力を区別していない
**Location**: `docs/stages/5-tools-and-approval.md:293,322–328`  
**Issue**: `completed` 以外は要約の後に停止理由が出ると読めますが、往復上限で終了する場合は要約を出さず専用の標準エラーだけを出します。  
**Evidence**: `scripts/agent-session.ts:149–165` は `printSummary` より前に `return 1` し、`specs/005-tools-and-approval/spec.md:496–497` は終了時の表示内容を案内するよう求めています。  
**Confidence**: high  
**Proof**: `tests/unit/agent-session.test.ts:358–376` の上限ケースと `printSummary` の呼び出し位置を照合してください。  
**Fix**: 要約と `Stopped: <停止理由>` は `AgentStopped` の場合に限定し、往復上限では別のメッセージになると追記してください。

### [LOW] `step-limit` の実行コマンドと説明対象のケースが一致していない
**Location**: `docs/stages/5-tools-and-approval.md:390–392`  
**Issue**: `-t "step-limit"` は `maxSteps: 3` の説明対象だけでなく、別の上限や `completed` を検査するケースも選びます。  
**Evidence**: `tests/unit/agent-stop.test.ts:398–429` の `step-limit` の `describe` 内に `completed` を期待するケースがあり、同 `:896–901` には `maxSteps: 2` のケースがあります。  
**Confidence**: high  
**Proof**: `pnpm exec vitest list tests/unit/agent-stop.test.ts -t "step-limit"` で対象を列挙してください。  
**Fix**: `-t "stops after maxSteps requests while the model still calls tools"` に絞るか、説明しているのは選ばれるケースの一つだと明記してください。

### [LOW] 型契約を確認する表が Vitest と型検査を区別していない
**Location**: `docs/stages/5-tools-and-approval.md:406`  
**Issue**: 表の Vitest コマンドだけで、余分なオプションや文字列モデル ID が型エラーになることまで検証できるように読めます。  
**Evidence**: `specs/005-tools-and-approval/spec.md:204–205` は 1.3 の検証に `mise run typecheck` を指定し、`research.md:347,814–816` も `@ts-expect-error` の変異を落とすのは Vitest ではなく `tsc` と記録しています。  
**Confidence**: high  
**Proof**: R-3 の AT1・AT2 の結果行を確認すると、どちらも「単体は緑」で `tsc` が失敗しています。  
**Fix**: 実行欄に `mise run typecheck` を追加し、Vitest が確認する静的なソース契約と区別してください。

### [LOW] テスト表が承認要否の履歴依存まで直接検査すると述べている
**Location**: `docs/stages/5-tools-and-approval.md:402`  
**Issue**: 承認要否を変えられないことを履歴でも検査しているように読めますが、掲載テストの直接の対照は設定・依頼文・ツール入力です。  
**Evidence**: `tests/unit/agent-approval.test.ts:370–445` はその3種を検査し、同 `:282–299,814–855` の履歴の検査は履歴構造、承認 ID、通常の再開を対象としています。  
**Confidence**: high  
**Proof**: `rg -n 'history|still waits for approval' tests/unit/agent-approval.test.ts` で説明とアサーションを照合してください。  
**Fix**: 表では直接検査したものだけを列挙し、履歴に依存しないことは実装上の規則として別記してください。

### [LOW] 出力のテスト説明が承認の問いと最終一覧の例外を落としている (prior: user allowed the final list)
**Location**: `docs/stages/5-tools-and-approval.md:409`  
**Issue**: 「ツール引数と答えが表示に出ない」は、承認の問いと最終一覧にも引数が表示されないという誤読を招きます。  
**Evidence**: `specs/005-tools-and-approval/spec.md:432–433` はこの2つを明示的に許し、`tests/unit/agent-session.test.ts:554–575` は承認の問いに引数が出ることも確認します。最終一覧の例外は `.sdd/reviews/005-tools-and-approval-plan-codex-r2.md:7` で解決済みです。  
**Confidence**: high  
**Proof**: ガイドの出力例（`:285–286,301–303`）と上記アサーションを比較してください。  
**Fix**: 答えは表示せず、ツール引数は承認の問いと最終一覧以外に表示しないと書き分けてください。

### [LOW] 卒業先の案内が該当モジュールへのリンクになっていない
**Location**: `docs/stages/5-tools-and-approval.md:432–446`  
**Issue**: リポジトリのトップと SDK 同梱文書のパスは示していますが、少なくとも MCP の案内から該当モジュールへ直接進めません。  
**Evidence**: `.sdd/memory/constitution.md:63–66` と `AGENTS.md:249–252` は兄弟リポジトリの該当モジュールへのリンクを求め、`specs/005-tools-and-approval/spec.md:505–507` も対象外の話題にリンクを求めています。ローカルの兄弟リポジトリには `../from-genai-to-agentic-ai/docs/modules/3-1-aci-and-mcp.md:1` が実在します。  
**Confidence**: high  
**Proof**: ガイドのリンク先と、兄弟リポジトリの `docs/modules/3-1-aci-and-mcp.md` の見出しを照合してください。  
**Fix**: MCP の箇条書きに該当モジュールへの直接リンクを足し、他の対象外項目にも対応する参照先があれば同様に示してください。

### [LOW] 承認署名の参照先と保証範囲が曖昧
**Location**: `docs/stages/5-tools-and-approval.md:437–442`  
**Issue**: 「同じ文書の Security Considerations」は直前の UI 文書にはなく、「承認を偽造されない」もサーバー発行の要求と利用者の決定を区別していません。  
**Evidence**: `node_modules/ai/docs/04-ai-sdk-ui/03-chatbot-tool-usage.mdx:572–586` の節は `Securing Approvals for Sensitive Tools` で、`Security Considerations` は `node_modules/ai/docs/03-agents/06-tool-approvals.mdx:291–320` にあります。後者が説明する署名対象は承認要求です。確認基準は `AGENTS.md:234–235` です。  
**Confidence**: high  
**Proof**: `rg -n 'Security Considerations|Securing Approvals|signature binds' node_modules/ai/docs/03-agents/06-tool-approvals.mdx node_modules/ai/docs/04-ai-sdk-ui/03-chatbot-tool-usage.mdx` で照合してください。  
**Fix**: 掲載ファイルと節名を明示し、検証するのは承認要求がサーバー発行で改変されていないことだと説明してください。

### [LOW] 実行間で保持しない状態の範囲が広すぎる
**Location**: `docs/stages/5-tools-and-approval.md:446–447`  
**Issue**: 「実行と実行のあいだに状態を持たない」は会話履歴には当てはまりますが、ツールが共有するインメモリストアには当てはまりません。  
**Evidence**: `src/lib/ai/agent.ts:215–231,332–337` のツールは同じ `store` を捕捉し、`tests/unit/agent-approval.test.ts:832–861` は2回の承認をまたいだ追加結果を確認しています。  
**Confidence**: high  
**Proof**: `pnpm exec vitest run tests/unit/agent-approval.test.ts -t "pauses again for a second addTask"` で、最終ストアに両方の追加が残ることを確認してください。  
**Fix**: 内部に保存しないのは会話履歴であり、注入されたストアは同じエージェントの再開で共有すると明記してください。

## Verdict
REQUEST_CHANGES

## Adjudication

Orchestrator: Claude (author family of the docs is Claude Sonnet workers; reviewer is Codex). Codex ran past the 10-minute
Bash limit, was moved to the background, and completed with exit 0; no fallback was needed.

| Finding | Decision | Evidence |
| --- | --- | --- |
| HIGH resume sample approves every call without a person | **stands** | `docs/stages/5-tools-and-approval.md:139-146` maps every `pending` to `"approve"` in an unbounded loop; constitution.md:156 names "読まれずに通る承認" as what stage 5 teaches against; `scripts/agent-session.ts` asks a person and caps rounds (`MAX_APPROVAL_ROUNDS`). Doc-only fix |
| MEDIUM A82c classified (b) | **stands** → needs a test (c) | research.md:740 justifies (b) only by "wall time is not compared"; the value passed to `timeout.totalMs` is observable at the SDK boundary without timing |
| MEDIUM R10 / R18 classified (b) | **stands** → (c) | `tests/unit/helpers/repo-scan.ts:43` uses `startsWith` / exact match; research.md:751-752 rests only on "no colliding path today" |
| MEDIUM env-var mutant used as proof for 9.9 / 9.10 | **stands** | do.md:87 records that the 4.2 PROVE (`process.env` read) failed only `reads no environment variable (9.8)`; research.md:820-821 cites it for 9.9 and 9.10. Those two remain unproven (mise.toml is outside 8.1's boundary) |
| MEDIUM exercise 1 says every failure has the same message | stands (doc accuracy) | Not reproduced; the guide's claim at :344-353 is stated as uniform, Codex cites mixed-call tests that fail on other assertions. Fix: describe the message as one example |
| MEDIUM steering: "everything else is `error`" | **stands** | `src/lib/ai/agent.ts:310-314` rethrows `InvalidToolApprovalError` as `AgentConfigError`; `.sdd/steering/tech.md:117-118` omits it and the `tool-without-execute` branch |
| LOW A95b, S28, T8, A44/A42c, R7/R7b, W12, A106 classifications | stands as notes for the user's convergence decision | Each concerns the (b)/(c) split in R-3, which the user decides together with C-1..C-8 |
| LOW R-2 counts optional C-0 among required | stands (mechanical) | research.md:356 vs. R-3's optional C-0 |
| LOW guide/AGENTS/README wording (approval guard scope, scan scope vs. model-id scan of `docs/`, `Exact` top level only, non-TTY denial in command tables, round-cap message, `-t "step-limit"` breadth, typecheck vs. vitest in the table, history claim, output exceptions, MCP module link, signature doc section, store shared across resumes) | stands (mechanical doc fixes), not individually reproduced | Cited lines are consistent with the code at HEAD f88a96f; none changes behaviour |

Orchestrator verdict: **REQUEST_CHANGES** (1 HIGH stands). Ship is NO-GO for wave 7 regardless, because task 8.1 escalated
15 (now 18+ with the reclassifications above) surviving mutants that need tests outside its boundary — a judgment finding
the user decides. No mechanical fix was applied (`/sdd-ship` Step 3.5.1).
