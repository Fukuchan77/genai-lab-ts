# Act Phase — 004-structured-output

PDCA Act: Check の結果から学びを整理し、再利用できるパターンと防止策にする。
入力は [check.md](check.md)。作成日 2026-11-29。

## Check Phase Summary

要件 9 件・受け入れ基準 66 件をすべてタスクとテストに結びつけ、`mise run gate` はユニット 821/821 と `@smoke` 2/2、`e2e:all` は
22/22 で、切断した状態でも同じ合否だった。plan のリスク（Ollama が `json_schema` を拒む）は実機で起きず、NFR はモックだけの
最遅 18.9 ms、停止時の案内 6 秒で目標を大きく下回った。PR #13 は必須の CI に通ってマージされた。
課題は進め方の 4 点で、うち 1 点はマージ後の成果物に 1 か所残っていた（9.3: `gap-analysis.md:82` のモデル ID。この振り返りの
PR で直した）:

- テスト名と受け入れ基準の主張をケースが縛らず、wave 1・2 が NO-GO になったこと
- plan のレビューの指摘が tasks に持ち越されたこと
- レビューの成果物の扱い（記録の後回し、Codex の全記録の保存）
- 要件の範囲より狭いゲート（`check:model-ids`）に頼ったこと

## Outcome

**Success**（進め方の課題 4 件と、成果物の小さな残り 1 件つき）。段 4 の合格条件は満たし、PR #13 はマージ済み。

段 3 の Prevention は 3 つとも効いた:

- **手動の確認の前提をスクリプトで確かめる**: タスク 5 と 8.2 で、最初から `ABORT` の側を走らせてから本体を走らせた。
  前提の成り立たない実行を証拠に使ったことは 0 回。
- **生き残りを (a)〜(c) に分ける**: タスク 8.1 の完了条件に入れた。114 件中の生き残りは (a) 3 件をテストで閉じ、(b) 4 件を
  理由つきで記録し、(c) は 0 件。段 3 のような差し戻しは無かった。
- **NFR の数値をタスクごとに残す**: do.md のすべてのコードのタスクに「Timing」の行がある。ADR-10 で 1 秒の NFR を
  `{ timeout: 1000 }` で強制した。

## Success Pattern OR Mistake Record

### If successful — Pattern

- **Problem**: 「エラーに自由文を出さない」のテストをメッセージだけで書くと、`cause` や別のプロパティに写す実装の回帰を
  見逃す。段 4 の wave 2 で、設定を `cause` に写す変異が 4.4 のテストを通った。
- **Solution**: 不正な入力ごとに一意の目印を運ばせ、`cause` が `undefined` であることと、
  `inspect(error, { depth: null, showHidden: true, getters: true })` の全体に目印が無いことを確かめる。
- **Implementation**: 目印は、不正な項目とは別の項目に入れる。PROVE は写す先（`cause`、プロパティ、`Map`、入れ子の
  `Error`、シンボルのキー、列挙されないプロパティ、getter）を変えて壊す。
- **Benefits**: 漏れる経路を数え上げなくても、ふつうの実装の回帰をまとめて捕まえる。設定のエラー（4.4）とスキーマ違反の
  エラー（3.6）の両方に同じ形を使えた。段 5 以降のツールのエラーと、段 8 の上限のエラーにも使える。
- **Evidence**: do.md「Task 2.2 fix」（`a0f78e6`）。10 の変異がすべて失敗した。最初の版（自前のプロパティ名 + `JSON.stringify`）は
  `Map`・入れ子の `Error`・シンボルを見逃し、再レビューで `inspect` に変えた。`tests/unit/extract-task.test.ts` の 4.4 と 3.6。
- Saved to: `.sdd/patterns/leak-check-inspects-the-whole-error.md`（新規）。`.sdd/patterns/prove-gates-by-breaking-their-value.md` に
  手順 9（壊し方は主張から選ぶ）と段 4 の Evidence を、`.sdd/patterns/manual-check-proves-its-precondition.md` に段 4 の
  Evidence を追記。

### If challenged — Mistake Record

- **What happened**: (1) wave 1・2 の ship が、テスト名と受け入れ基準の主張をケースが縛っていない MEDIUM で NO-GO になった。
  (2) plan のレビューの HIGH 1 件と MEDIUM 4 件が、tasks の analyze に読まれずに tasks.md へ持ち越された。
  (3) wave 6 の Codex のレビューのファイルが、`codex exec` の全記録（14,601 行）のまま `main` にマージされた。Codex の指摘の
  半分は記録の漏れだった。(4) 9.3 を `check:model-ids` で確かめたが、このゲートは `specs/` を走査しない。`gap-analysis.md:82`
  にモデル ID が残った。
- **Root cause**: (1) PROVE の壊し方を実装の行から選び、主張から選ばなかった（段 3 の F3 と同じ種類で、2 段続けて起きた）。
  (2) analyze の入力に、前の段階のレビューが入っていない。(3) Codex の標準出力をそのまま保存した。記録をレビューのあとで
  書いた。(4) ゲートの走査の範囲と要件の範囲を並べて確かめなかった。1 か所を直したとき、同じ段のほかのファイルを grep しなかった。
- **Impact**: チェックポイントの差し戻しが 2 回、`/sdd-remediate` が 1 回。成果物の欠陥は 9.3 の 1 か所だけで、ほかはマージ前に
  直った。レビューのファイルは読めない大きさで、wave 6 の判定はファイルからは追えなかった（振り返りの PR で、最後のメッセージと
Adjudication だけに置き換えた）。
- **Prevention**:
  - RED を書くときに、テスト名と基準の文から主張の語を書き出し、語ごとにそれだけを破る変異を決める（PROVE の手順 9）。
  - analyze と ship は、`.sdd/reviews/{feature}-*.md` の未解決の指摘を入力に含める。条件つきの GO は、条件を tasks か
    Clarifications に書いてから次に進む。
  - Codex のレビューは最後のメッセージだけを保存し、Adjudication を足してからコミットする。レビューを呼ぶ前に記録を書き終える。
  - 受け入れ基準にゲートの名前があるときは、ゲートの範囲と要件の範囲を plan の Traceability に並べる。覆わない部分は
    最終の確認で grep する。
- Saved to: `.sdd/mistakes/004-structured-output-2026-11-29.md`

## Learnings → Rules Mapping

| Learning | Candidate rule / steering update |
|----------|----------------------------------|
| 主張をケースが縛らない（段 3 の F3、段 4 の wave 1・2。2 段で 3 回） | PROVE パターンの手順 9 に追記した（済）。`tdd-enforcement` の RED の手順か `/sdd-tasks` の完了条件の書き方に「主張の語ごとに 1 つの変異」を足す候補（グローバルの skill の変更なので、ユーザーの承認が要る） |
| 漏えいの検査はエラーの全体を見る | パターンとして保存した（済）。段 5（ツールのエラー）と段 8（上限のエラー）の plan で、この形を Error Handling に書く。`.sdd/steering/tech.md` の Testing に 1 行足す候補 |
| 前の段階のレビューの指摘が次の段階に引き継がれない | `/sdd-analyze` と `/sdd-ship` の入力に `.sdd/reviews/{feature}-*.md` の未解決の指摘を足す候補（ユーザーの承認が要る） |
| Codex の全記録をレビューのファイルに保存した | `codex-review` skill の保存の手順を「最後のメッセージだけ + Adjudication」にする候補（ユーザーの承認が要る） |
| Codex の指摘の半分が記録の漏れだった（3 wave で再発） | `/sdd-ship` の Step の順を「記録を書く → クロスファミリーのレビュー」にする候補（ユーザーの承認が要る） |
| 要件の範囲より狭いゲート（9.3 と `check:model-ids`） | 段 5 の plan で、`check:model-ids` が `specs/` を走査するか、要件の文言を絞るかを決める（ゲートの変更なので、ユーザーの判断） |
| SDK を通る経路では届かない分岐は、作った SDK のエラーを直接投げて確かめる | 根拠は 1 件（2.3）。記録に留める。段 5 の `ToolLoopAgent` の停止理由の分類で再び要るかを見る |
| マージのあとも「Current state」が古い（段 3・4 で 2 回） | `/sdd-reflect` の PR で直す運用が 2 回続いた。`/sdd-ship` が書く文を「PR #N を開いた」の形にし、マージ後の更新をこの段の振り返りに含める運用を、段 5 から明記する候補 |
| 長いワーカーのタスクがレート制限で止まった | ワークツリーからの再開は機能した。根拠は 1 件なので、記録に留める |

## Process Improvements

- **PROVE の一覧は主張から始める**: RED を書く時点で、テスト名と基準の主張の語を Implementation Notes に書き出し、語ごとの
  変異を先に置く。
- **前の段階のレビューを読む**: analyze・tasks・ship の前に、`.sdd/reviews/{feature}-*.md` の判定が stands で未対応のものを
  一覧にする。
- **記録を書いてからレビューを呼ぶ**: do.md、チェックボックス、Implementation Notes、数値を書き終えてからクロスファミリーの
  レビューを呼ぶ。数値は元の出力から写し、絞った一覧から写さない。
- **Codex の出力は最後のメッセージだけを保存する**: 保存の前に行数を見る。
- **1 か所を直したら、同じ種類を全部探す**: とくに `check:model-ids` の外（`specs/`、`.sdd/`）のモデル ID。

## Next Actions

優先度の高い順。担当はユーザー（判断・操作が必要なもの）と Claude（ファイルの編集）に分ける。

1. **【Claude・済み（この振り返りの PR）】`specs/004-structured-output/gap-analysis.md:82` のモデル ID を「allowlist の
   `ollama` のモデル」に直した**（9.3。wave 6 の修正と同じ書き方）。
2. **【Claude・済み（この振り返りの PR）】`AGENTS.md` の "Current state" と steering（`tech.md`・`structure.md`）を、段 4 を
   マージ済み（PR #13、`86ae5c9`）の状態に直した**。段 3 の PR #12 と同じ形。
3. **【済み（ユーザーの判断、この振り返りの PR）】`.sdd/reviews/004-structured-output-wave6-codex.md` を、Codex の最後の
   メッセージ（Critique と Verdict）と do.md にある Adjudication だけ（43 行）に置き換えた**。全記録は `916969c` の履歴に残る。
4. **【ユーザー】Learnings → Rules の候補を判断する**: 主張ごとの変異、analyze の入力にレビューを足す、Codex の出力の保存の
   形、記録を書いてからレビュー。段 3 からの候補（手動の確認のスクリプト化、生き残りの分類、ship の NFR の検査）と、段 2 からの
   候補も未判断のまま残っている。
5. **【段 5 の plan】ゲートの範囲を決める**: `check:model-ids` の `specs/` の扱い、禁止 API の走査の `readdirSync`（git が無視する
   ファイルも読む）と `git ls-files` の比較、コメントの対照が `.txt` にしか無い LOW（ADR-8）。
6. **【段 5 の plan】段 4 のパターンを引き継ぐ**: エージェントの停止理由と承認のエラーに、漏えいの検査の形
   （[leak-check-inspects-the-whole-error](../../../.sdd/patterns/leak-check-inspects-the-whole-error.md)）を使う。
7. **【週次】`ai` と `@ai-sdk/react` は同じ更新で上げる**（段 3 の ADR-1）。

段 3 の Next Actions の状況: 1（PR #11 のマージ）と 2（`AGENTS.md` の更新、PR #12）は済み。4（Codex の設定）は wave 4 から
解消した。5（1 秒の NFR を `timeout` で強制）は ADR-10 で採用した。3（Rules の候補）は判断の記録が無く、上の 4 に引き継ぐ。
