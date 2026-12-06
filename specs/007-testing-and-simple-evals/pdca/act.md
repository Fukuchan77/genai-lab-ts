# Act Phase — 007-testing-and-simple-evals

PDCA Act: Check の結果から学びを整理し、再利用できるパターンと防止策にする。
入力は [check.md](check.md)。作成日 2026-12-06。

## Check Phase Summary

要件 11 件・受け入れ基準 65 件をすべてタスクとテストに結びつけ、`mise run gate`（HEAD `75cf730`）はユニット 1646/1646（43 ファイル）、
分岐カバレッジ 94.11%（256/272）、`@smoke` 2/2 で、外向きを拒否した `sandbox-exec` でも同じ合否（1643 passed / 3 skipped、理由つき）だった。
変異の (3) は 1 件（5.1 の `passWithNoTests`、ユーザーの判断待ち）。NFR は、モックだけの最長 26 ms（目標 1 秒）、`mise run e2e` 5 秒
（上限 60 秒）、カバレッジで増えた時間は 0〜2 秒。PR #23 は必須の `verify` が SUCCESS で OPEN（マージはユーザーの操作）。課題は進め方の 4 点:

- **遮断の設計**: 終了時に印を書く設計は、止められた子を見逃した（wave 1 NO-GO）
- **plan の失敗の形**: OS の権限（`EPERM`）と道具の起動（`ps`）が表に無く、wave 2 と最終の確認で見つかった
- **環境の違い**: ワーカーの gate は外向きを拒否せず、最終の確認 (a) だけが `ps` の問題を見つけた
- **散文をコードに当てなかった**: ガイドの例と記録が、実装・完了条件と食い違った（wave 7・9・10）

## Outcome

**Success**（進め方の課題 4 件つき。成果物の欠陥は、各波の ship で直して残り無し。開いた判断はユーザーへの 3 件で Next Actions）。

段 6 の Prevention の効き目:

- **ship の各波で `specs/` と `.sdd/steering/` をモデル ID で grep する**: 効いた。波 1〜10 で 0 件、再発 0（段 4・段 6 の再発を止めた）。
- **plan の走査の規則をいまの木に当てる（I-12）**: 効いた。段 6 の wave 3 のような走査の規則の NO-GO は無かった。
- **移行期のコードに `removed by <id>`**: 効いた（`model-choice.test.ts:320` を実装タスクで外した）。ただし plan の側には書かれず、tasks の 1 か所に留まる。
- **OS のプロセスを失敗の形に入れ、PROVE に遅延の変異を入れる**: 一部効いた。遅延の変異は 3.1・3.2 で空振りを止めた。`EPERM` と `ps` の
  起動の可否は表に無く、事故 2 になった。
- **記録の数の横にコマンドを書く**: 一部効いた。R-3・R-4 に入れたが、wave 7（記録の前にレビュー）と wave 10（6 ファイルのうち 4 だけ測った）で
  完了条件との突き合わせが抜けた。

## Success Pattern OR Mistake Record

### If successful — Pattern

- **Problem 1**: 子プロセスの違反を検出する遮断が、終了時に印を書くと、止められた子（時間切れ）の違反を見逃す。
- **Solution 1**: 印を試みの時点で書き、先頭に改行を置き、固有の終了コードを足す。子の起動の補助が preload を必ず付ける。
- **Evidence 1**: cc9a3e0（RED `expected [] to deeply equal [ Array(1) ]`、並列 20 回で失敗 0）。
- **Problem 2**: OS の状態を観測する補助が、道具を起動できない環境で空の結果を返し、テストが環境の失敗を主張の失敗として赤にする。
- **Solution 2**: 補助は `{ available: false, spawnError }` を返し、テストは片付けてから理由つきで skip する。通常の環境の検査は弱めない。
- **Evidence 2**: c63f174（`sandbox-exec` verify exit 0、1643 passed / 3 skipped。通常 1646 passed）。
- **Benefits**: 止められた子の違反を見逃さない。制限された環境で、環境の失敗と主張の失敗を区別できる。
- Saved to: `.sdd/patterns/guard-marks-at-the-attempt-not-at-exit.md`（新規）、`.sdd/patterns/unavailable-observation-is-not-empty.md`（新規）。
  `prove-gates-by-breaking-their-value.md`、`process-tests-observe-state-not-assume-it.md`、`offline-verify-with-sandbox-exec.md` に段 7 の Evidence を追記。

### If challenged — Mistake Record

- **What happened**: (1) 遮断の印を終了時に書き、止められた子を見逃した（wave 1 NO-GO）。(2) OS の権限（`EPERM`）と `ps` の起動の可否が plan に
  無く、wave 2 の spec drift と最終の確認の赤になった。(3) ガイドの例（許されない優先度 `normal`）と記録が、コードと完了条件に当たっていなかった。
  (4) 境界の外の記録の指摘が、毎回同じ理由で dismissed になった。
- **Root cause**: (1) 検出する側が止められる経路を失敗の形に入れなかった。(2) 段 6 の「OS のプロセス」を時間だけに読み、権限と道具に広げなかった。
  ワーカーの gate は制限された環境で走らなかった。(3) 解説の機械の検査が見出しとパスだけだった。(4) tasks の規約に、記録ファイルの例外が無かった。
- **Impact**: ship の NO-GO 1 回、spec drift の裁定 2 回、修正のコミット 5 つ（cc9a3e0、ed740d8、7b48f55、d2693de、c63f174）と再レビュー、
  R-4 の取り直し。成果物はマージ前に直った。
- **Prevention**:
  - 検出の設計は、検出する側が止められる・落ちる・遅れる行を失敗の形の表に持つ。
  - 失敗の形の表の OS の行に、権限（`EPERM`）と道具の起動の可否を足す。プロセスを扱うタスクの ship で、`sandbox-exec` の verify を 1 回走らせる。
  - 解説の例の値と表示の文を、コードの定数・テストの期待に当てる（検査にするかは、ユーザーの判断）。
- Saved to: `.sdd/mistakes/007-testing-and-simple-evals-2026-12-06.md`

## Learnings → Rules Mapping

| Learning | Candidate rule / steering update |
|----------|----------------------------------|
| 検出する側が止められる経路を、失敗の形に入れなかった | パターン `guard-marks-at-the-attempt-not-at-exit` に保存した（済）。plan のレビューの観点に「検出の設計は、検出側が止められる行を持つか」を足す候補（`codex-review` skill の変更なので、ユーザーの承認が要る） |
| 観測できない環境を空の結果にしない | パターン `unavailable-observation-is-not-empty` に保存した（済）。`.sdd/steering/tech.md` の Testing に 1 行足す候補（下の Next Actions） |
| ワーカーの gate は制限された環境で走らない | プロセスを扱うタスクの ship で `sandbox-exec` の verify を 1 回走らせる。`offline-verify-with-sandbox-exec` の Evidence に追記した（済）。`/sdd-ship` の Validation への 1 行は、skill の変更なのでユーザーの承認が要る |
| 解説の例が、実装の定数と食い違った | `docs-structure.test.ts` に、ガイドの優先度の例を `TASK_PRIORITIES` に当てる検査を足した（済。`"normal"` に変える変異で赤を確認: `expected [ 'normal' ] to deeply equal []`。この検査を入れた作業ツリーの `mise run gate` は緑で 43 ファイル・1653 件（ガイド 7 ファイルぶん +7）、分岐 94.11%、`@smoke` 2/2）。tech.md の Testing に「観測できない環境」「解説の例」の 2 行も足した（済） |
| 記録を完了条件と並べずに書いた | `/sdd-impl` の記録の手順に「完了条件の一覧と 1 行ずつ突き合わせる」を足す候補（skill の変更なので、ユーザーの承認が要る） |
| 境界の外の SDD の記録の指摘が、毎回 dismissed | tasks の規約（`/sdd-tasks`）に「`pdca/`・`traceability.md`・Implementation Notes は境界の例外」の 1 行を足す候補（ユーザーの承認が要る）。段 8 の tasks では手で書く |
| 時計の走査が 4 つの名前だけ（`process.uptime()` を見逃す） | ユーザーに上げた MEDIUM。段 8 の限度・レート制限が時計を使うので、走査の範囲を広げるか、plan C9 のとおりとするかを決める |
| `passWithNoTests` の変異だけ (a) が赤にならない | ユーザーに上げた (c)。`AGENTS.md` の「Zero executed tests is a failure」が別に禁じているので、二重の防御と見なしてよいかの判断（契約の文は spec・plan・research に無い） |
| マージのあとの「Current state」の更新 | PR #23 のマージ後に、`AGENTS.md` と steering（product・tech・structure）を、段 7 の PR 番号とマージコミットに直す（Next Actions 1） |

## Process Improvements

- **失敗の形の表に、検出する側の行を持つ**: 遮断・走査・ガードは、止められる・落ちる・遅れる場合を行にする。
- **OS の行は、時間・権限・道具の 3 つ**: 回収の遅れ、`EPERM`、`ps` の起動の可否。
- **制限された環境の verify を、プロセスを扱うタスクの ship で 1 回走らせる**: 最終の確認まで待たない。
- **解説の例は、コードの定数に当てる**: 優先度・表示の行・エラーのラベル。機械の検査にできるものは検査にする。
- **記録は、完了条件の一覧と 1 行ずつ並べて書く**: ファイルの一覧（plan C9）、各コマンド（(a)〜(f)）。

## Next Actions

優先度の高い順。担当はユーザー（判断・操作が必要なもの）と Claude（ファイルの編集）に分ける。

1. **【ユーザー、PR #23 のマージ】マージしたあと、Claude が `AGENTS.md` の Current state と steering（product・tech・structure）を、段 7 のマージ済み
   （PR #23、マージコミット）の状態に直す**。この PR の時点では OPEN で、マージコミットが無いので書いていない。AGENTS.md の Process どおり、
   別の docs PR は出さず、`/sdd-reflect` の変更に含める。product.md の「次」は段 8（入力の上限とレート制限）。
2. **【ユーザー】5.1 の `passWithNoTests` を二重の防御と見なしてよいか決める**（research R-3 の (3)）。Vitest はファイル 0 件でも、レポーターと
   カバレッジのしきい値で 0 以外で終わるので、(a) は赤にならない。見なす場合は、`AGENTS.md` の一文を契約の文として引用する。
3. **【ユーザー】時計の走査の範囲を決める**（wave 4 の MEDIUM）。`CLOCK_PATTERNS` は 4 つの名前だけ。段 8 は時計を使うので、段 8 の plan で
   広げるかを決める。
4. **【ユーザー】Learnings → Rules の候補を判断する**: plan のレビューの観点（検出側が止められる行）、`/sdd-ship` の `sandbox-exec` 1 回、
   `/sdd-impl` の記録の突き合わせ、tasks の規約の記録ファイルの例外、（`docs-structure.test.ts` の優先度の検査と tech.md の Testing の 2 行は済）。段 5・6 から残る「解説の例を憲章に照らす」も未判断。
5. **【段 8 の spec】段 7 の予防策を入力に入れる**: 検出側の行、OS の 3 つの行（時間・権限・道具）、プロセスを扱うタスクの `sandbox-exec`、
   解説の例をコードに当てる、記録を完了条件と並べる。段 6 から引き継ぐ「ship の各波のモデル ID の grep」はそのまま。
6. **【ユーザー】段 6 の Next Actions 3（`check:model-ids` を `specs/` に広げるか）は、ship の grep で止まったので、急ぎではない**。
   ゲートにするか、`/sdd-ship` の 1 行にするかは、段 8 の前に決めてよい。
7. **【ユーザー】`guard-git` の stash 3 件を確かめる**（段 5 の Next Actions 4 から。2026-12-06 も `git stash list` に 3 件）。
8. **【任意、キーを持つ人】クラウドのプロバイダでの `mise run eval`**（R-1 は既定の Ollama だけ）。spec の範囲外で、合否に関わらない。
9. **【週次】`ai` と `@ai-sdk/react` は同じ更新で上げる**（段 3 の ADR-1）。

段 6 の Next Actions の状況: 4（開いた LOW 3 件）は、(a)（`hello` の子のネットワークの遮断）を 3.2、(b)（孫プロセスの片付けの順）を 3.3 で閉じ、
(c) は記録だけ。3 は上の 6 に、5（Learnings → Rules）は上の 4 に、6（stash）は上の 7 に引き継ぐ。7（段 7 の spec への予防策）は spec.md に入り、
上の Outcome のとおり 5 つのうち 3 つが効き、2 つが一部効いた。
