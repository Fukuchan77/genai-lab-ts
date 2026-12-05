# Act Phase — 006-provider-abstraction

PDCA Act: Check の結果から学びを整理し、再利用できるパターンと防止策にする。
入力は [check.md](check.md)。作成日 2026-12-05。

## Check Phase Summary

要件 9 件・受け入れ基準 63 件をすべてタスクとテストに結びつけ、`mise run gate` はユニット 1416/1416（35 ファイル）と `@smoke` 2/2 で、
外向きの通信を拒否した状態でも、学習者の不正な値と `changeme` のキーを置いた状態でも同じ合否だった。変異の (3) は 0 件、NFR は
起動時の拒否が `next dev` 658〜743 ms（目標 30 秒）、スクリプト 0.34 秒以内（目標 5 秒）。PR #21 は必須の CI に通り、2026-12-05 に
マージされた（`11bbf1e`）。課題は進め方の 4 点:

- **再発**: 9.3 に反して、Ollama のモデル ID が `specs/006-provider-abstraction/` に 7 か所入ったままマージされた（段 4 の事故 4）。
  本 PR で伏せ字にした
- plan の走査の規則をいまの木に当てずに書き、移行期の分岐を外す担当が無く、wave 3 が NO-GO になった
- 子プロセスのテストが OS の状態の変化を一度で確かめ、準備を観測していなかった（統合の gate と Codex で発見）
- 記録の数と主張を出力から写さず、ship のレビューの指摘の多くが記録の訂正だった

## Outcome

**Success**（進め方の課題 4 件つき。成果物の欠陥は、9.3 の伏せ字を本 PR で直して残り無し。開いた LOW 3 件は Next Actions）。

段 5 の Prevention の効き目:

- **ウェーブごとの変異、タスクをまたぐ主張を後のタスクの PROVE に**: 効いた。またぐ主張 3 件はすべて後のタスクで赤になり、
  R-3 の (3) は 0 件。段 5 のような Convergence のタスクは要らなかった。
- **(b) には契約の文を添える**: 効いた。等価・二重の防御 3 件はどれも ADR-6・spec 2.2・段 3 の plan の判定の表を引用し、差し戻しは 0 件。
- **依存の失敗の形を plan に書き、偽物に再現させる**: 一部効いた。ライブラリ（Zod、`create*`、`fetch`、`next dev` の二重起動、
  `--env-file-if-exists`）の表は実装で使われた。OS のプロセスの時間の振る舞いは表に無く、事故 3 になった。
- **`offline-verify-with-sandbox-exec` で最終の確認**: 効いた（R-4 (a)）。
- **`codex exec -o` で最後のメッセージだけを保存**: 効いた。24 本で最大 95 行。`review-size.test.ts` が緑。

段 4 の予防策「ゲートの範囲の外を grep する」は、段 5 では振り返りの Check で走ったが、段 6 では ship のどの波でも走らず再発した。
人が思い出す手順のままの予防策は、2 段のうち 1 段で抜けた。

## Success Pattern OR Mistake Record

### If successful — Pattern

- **Problem**: 子プロセスを起こすテストが、単独では緑でも、相手の起動が遅れると何も試さずに緑になり（空振り）、並列の負荷の下では
  止めた後の OS の状態がすぐ変わらず赤になる（揺れ）。ワーカーの gate では見えない。
- **Solution**: 状態を仮定せず観測する。相手の準備を出力の合図（最初の試行の後の 1 行）で受けてから本体を始め、止めた後の状態は
  期限つきでポーリングする。PROVE に遅延の変異を入れ、揺れは並列の負荷で再現率を取ってから直す。
- **Implementation**: plan の「依存ごとの失敗の形」に OS のプロセスを 1 行入れる。`startCommand` のような補助は、止めた後の状態も
  確かめる。合図は標準エラー、結果は標準出力に分ける。
- **Benefits**: 空振りの緑と統合・CI だけの揺れを、ワーカーの段階で見つけられる。`sleep` を足すより速く、遅い機械でも壊れない。
- **Evidence**: 2ac7cba（並列 8 本で 14/160 回の再現 → 8/8 緑）、912b7a4・d8c20f3（3 秒遅れの変異で旧テストは空振り、新テストは赤）。
  do.md の wave 4。
- Saved to: `.sdd/patterns/process-tests-observe-state-not-assume-it.md`（新規）。`prove-gates-by-breaking-their-value.md`、
  `offline-verify-with-sandbox-exec.md`、`manual-check-proves-its-precondition.md` に段 6 の Evidence を追記。

### If challenged — Mistake Record

- **What happened**: (1) 9.3 に反するモデル ID 7 か所がマージされた（再発）。(2) wave 3 の ship が spec drift 2 件で NO-GO。
  (3) 孫プロセスの回収の遅れで統合の gate が赤、探り役の起動の遅れによる空振りを Codex が指摘。(4) ship のレビュー 5 波の指摘が
  記録の正確さ。
- **Root cause**: (1) 段 4 の予防策が ship の手順にもゲートにも入らず、チェックファイルの期待の文にモデル ID を書いた。(2) plan の
  走査の規則をいまの木に当てず、tasks が移行期のコードを追っていなかった。(3) 失敗の形の表が OS のプロセスを依存として数えて
  いなかった。(4) 数と主張の出どころのコマンドを記録の同じ行に書いていなかった。
- **Impact**: 振り返りの PR での伏せ字、ship の NO-GO 1 回、統合のやり直し 1 回、修正のコミット 3 つと再レビュー、記録の修正と
  再レビュー（wave 9 は上限の 2 回まで）。
- **Prevention**:
  - モデル ID の走査を `specs/` まで広げるか、ship の Validation に grep を必須の 1 行として入れる（ユーザーの判断）。
  - plan の走査・禁止の規則には、いまの木に当てた結果を書く。移行期のコードには `removed by <id>` を付けて外すタスクを決める。
  - plan の失敗の形に OS のプロセスを入れ、PROVE に遅延の変異を入れる。
  - 記録の数と版は、それを出したコマンドと並べて書く。
- Saved to: `.sdd/mistakes/006-provider-abstraction-2026-12-05.md`

## Learnings → Rules Mapping

| Learning | Candidate rule / steering update |
|----------|----------------------------------|
| ゲートの走査の外のモデル ID が 2 回（段 4・段 6）マージされた | `scripts/check-model-ids.mjs` の `SCANNED_DIRS` に `specs/` を足し、導入前のファイルを名指しで除く。または `/sdd-ship` の Validation に grep の 1 行（ユーザーの判断。前者はゲートの変更なので段 7 の plan で宣言するか、別の `chore` の PR） |
| 手動の確認の期待の文にモデル ID を書いた | `manual-check-proves-its-precondition` の Evidence に追記した（済） |
| plan の規則をいまの木に当てずに書いた | plan のレビュー（Codex）の観点に「走査・禁止の規則を、いまの木に grep で当てた結果があるか」を足す候補（`codex-review` skill の変更なので、ユーザーの承認が要る） |
| 移行期のコードを外す担当が無かった | `/sdd-tasks` の書き方に `removed by <id>` を足す候補（グローバルの skill の変更なので、ユーザーの承認が要る）。段 7 の tasks では手で書く |
| 子プロセスのテストの空振りと揺れ | パターンとして保存した（済）。`.sdd/steering/tech.md` の Testing に「子プロセスのテストは準備の合図を待ち、止めた後は期限つきで確かめる」を 1 行足す候補 |
| 記録の数と主張の出どころ | 段 7 の do.md から、数の横にコマンドを書く。根拠は段 5・段 6 の 2 回。`/sdd-impl` の記録の手順に入れる候補（ユーザーの承認が要る） |
| 依存の失敗の形の表は効いた（ライブラリには） | 段 7 以降も plan の Error Handling に置く。OS のプロセス・ファイル・時計も依存として数える |
| またぐ主張の `deferred to` / `(from <id>)` は効いた | 段 5 の候補（`/sdd-tasks` の完了条件）は、段 6 の tasks で手で書いて効いた。skill への反映はユーザーの判断のまま |
| マージのあとの「Current state」の更新 | 本 PR で `AGENTS.md` と steering（product・tech・structure）を PR #21・`11bbf1e` に直した（済）。AGENTS.md の Process どおり |

## Process Improvements

- **ゲートの範囲の外の確認を、ship の各波に入れる**: 振り返りでなく、波ごとに `specs/<feature>/` と `.sdd/steering/` を grep する。
- **plan の規則は、いまの木で試してから書く**: grep の件数と例外にする既存の行を、規則の横に書く。
- **移行期のコードに外す担当を付ける**: `removed by <id>`。
- **時間をずらす変異を PROVE に入れる**: 子プロセス・タイマー・ポーリングを持つテストは、値の変異に加えて遅延の変異を入れる。
- **記録の数の横にコマンドを書く**: 出力から写せない数は書かない。

## Next Actions

優先度の高い順。担当はユーザー（判断・操作が必要なもの）と Claude（ファイルの編集）に分ける。

1. **【済み（Claude、この PR）】`AGENTS.md` の Current state と steering（product・tech・structure）を、段 6 がマージ済み
   （PR #21、`11bbf1e`）の状態に直した**。product.md の「次」は段 7（テストと簡易評価）。
2. **【済み（Claude、この PR）】9.3 の違反を直した**: `specs/006-provider-abstraction/` の research.md・tasks.md・do.md の 7 か所を
   `<allowlist の ollama のモデル ID>` に伏せ、R-1 に伏せた旨を書いた。`.sdd/reviews/006-provider-abstraction-2.1-codex.md` の 1 か所は
   憲章 原則 11 により残す。段 1〜4 の `specs/` と `.sdd/reviews/` の既存の出現も、同じ理由と、規則の導入前の記録であることから残す。
3. **【ユーザー】モデル ID の走査を `specs/` に広げるかを決める**: ゲート（`check:model-ids`）の変更か、`/sdd-ship` の手順の 1 行か。
   ゲートにする場合は、既存の出現（段 1・2・6 の `specs/`、段 3・4・6 の `.sdd/reviews/`）の扱いも決める。
4. **【follow-up、段 7 の前か段 7 の中】開いた LOW 3 件**: (a) `hello` の子プロセスのテストにネットワークの遮断が無い（wave 4）、
   (b) 孫プロセスの片付けが「確かめてから止める」の順（wave 4）、(c) タスク 8.1 の `_Requirements:_` に 4.7 が残る（wave 8。記録だけ）。
5. **【ユーザー】Learnings → Rules の候補を判断する**: plan のレビューの観点（規則をいまの木に当てる）、`/sdd-tasks` の `removed by`、
   tech.md の Testing の子プロセスの 1 行、記録の数の横のコマンド。段 5 から残る「解説の例を憲章に照らす」も未判断。
6. **【ユーザー】`guard-git` の stash 3 件を確かめる**（段 5 の Next Actions 4 から。2026-12-05 も `git stash list` に 3 件）。
7. **【段 7 の spec】段 6 の予防策を入力に入れる**: 波ごとのゲートの外の grep、規則をいまの木に当てる、`removed by`、OS のプロセスを
   失敗の形に、遅延の変異、記録の数の横のコマンド。
8. **【任意、キーを持つ人】クラウドのプロバイダへの実際の呼び出し**（R-1 のステップ 8 は「キーなし」）。spec の範囲外で、合否に関わらない。
9. **【週次】`ai` と `@ai-sdk/react` は同じ更新で上げる**（段 3 の ADR-1）。段 6 の PR の前に `ai` 7.1.0 と `@ai-sdk/react` 4.0.195 に上げた。

段 5 の Next Actions の状況: 1・3・5 は段 5 の PR で済み。2（Current state）は段 5 の後の PR #19 で済み。6 のうち、レビューのファイルの
行数の検査と tech.md の Testing の 3 行は段 6 の前（PR #20）に済み、`/sdd-tasks` の「またぐ主張」は段 6 の tasks で手で書いて効いた。
4（stash）は上の 6 に、6 の残り（解説の例と憲章）は上の 5 に引き継ぐ。7（段 6 の spec）は spec.md の Project Description に入り、
上の Outcome のとおり 5 つのうち 4 つが効いた。
