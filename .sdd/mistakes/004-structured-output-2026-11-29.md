---
name: 004-structured-output-2026-11-29
description: spec 004 で、テスト名と受け入れ基準の主張をケースが縛らず wave 1・2 が NO-GO になった件、前の段階のレビューの指摘が tasks に持ち越された件、Codex の全記録をレビューのファイルに保存した件、要件より狭いゲートに頼った件の記録と予防策。
metadata:
  type: feedback
---

# 004: 主張とケースのずれ、レビューの引き継ぎと成果物、ゲートの範囲（2026-11-29 記録）

成果物の合否は [check.md](../../specs/004-structured-output/pdca/check.md) にある。漏えいの検査の形は、パターン
[[leak-check-inspects-the-whole-error]] にまとめた。ここでは進め方の 4 件を記録する。

## 事故 1: テスト名と受け入れ基準の主張を、テストのケースが縛っていなかった

- **What happened**: wave 1 と wave 2 の ship が、どちらも同じ種類の MEDIUM で NO-GO になった。
  - wave 1: 走査のテスト名は「in code and in comments」で、spec の前提も「コメントに名前を書いても走査は失敗する」と言う。
    しかし fixture にはコードの行しかなく、コメントを読み飛ばす変異が緑のまま通った。
  - wave 2: 4.4 は「設定のエラーは自由文を含まない」と言う。テストはメッセージだけを見ており、設定を `cause` に写す変異が
    緑のまま通った。
- **Root cause**: PROVE の壊し方を、**実装の行**（この `if` を外す、この比較を変える）から選んだ。テスト名と受け入れ基準の
  **主張**（「コメントの中も」「エラーは含まない」）を 1 つずつ取り出して、それだけを破る変異を作っていなかった。段 3 の F3
  （ADR-11 の「前方一致」をどのテストも縛っていない）と同じ種類で、2 段続けて起きた。
- **Impact**: チェックポイントの差し戻しが 2 回。修正の再レビューが 2 回（4.4 の修正は 1 回目の版も `Map`・入れ子の
  `Error`・シンボルを見逃した）。成果物はマージ前に直った。
- **Prevention**:
  - RED を書くときに、テスト名と受け入れ基準の文から**主張の語**（「コメントの中も」「全体に」「どの順でも」）を書き出し、
    語ごとに「それだけを破る変異」を 1 つ決める。PROVE の一覧はこの変異から始め、実装の行からの変異はその後に足す。
  - PROVE のパターンに手順 9 として追記した（[[prove-gates-by-breaking-their-value]]）。

## 事故 2: 前の段階のレビューの指摘が、次の段階に引き継がれなかった

- **What happened**: plan のレビュー（`.sdd/reviews/004-structured-output-plan-review.md`、REQUEST_CHANGES、GO は条件つき）の
  HIGH 1 件（`finishReason` が `stop` 以外の空の応答）と MEDIUM 4 件が plan.md に残ったまま、tasks を生成した。tasks の
  `/sdd-analyze` はそのレビューを読まずに走り、指摘は tasks.md に持ち越された。
- **Root cause**: analyze の入力が spec・plan・tasks だけで、`.sdd/reviews/` にある前の段階のレビューと、その判定の記録を
  読んでいなかった。「条件つきの GO」の条件が、どこにも追跡されていなかった。
- **Impact**: `/sdd-remediate` を 1 回、analyze をもう 1 回。実装の前に直ったので、コードの手戻りはない。
- **Prevention**:
  - analyze と ship は、`.sdd/reviews/{feature}-*.md` のうち未解決の指摘（判定が stands で、まだ直していないもの）を入力に
    含める。条件つきの GO は、その条件を tasks.md の該当タスクか spec の Clarifications に書いてから次に進む。
  - `/sdd-analyze` の入力の一覧に足す候補（グローバルの skill の変更なので、ユーザーの承認が要る）。

## 事故 3: レビューの成果物の扱い

- **What happened**:
  - wave 6 の Codex のレビューのファイル（`.sdd/reviews/004-structured-output-wave6-codex.md`）が 14,601 行になり、そのまま
    `main` にマージされた。中身は `codex exec` の全記録で、読んだファイルの中身、セッション ID とプロバイダの情報、
    プロンプトの判定の雛形の行（`REJECT | REQUEST_CHANGES | …`）が入っている。判定の記録（Adjudication）はファイルに無く、
    do.md にだけあった。秘密情報が入っていないことは、check で確かめた。振り返りの PR で、最後のメッセージと Adjudication
    だけ（43 行）に置き換えた。全記録は `916969c` の履歴に残る。
  - wave 4・6・7 の Codex の指摘のおよそ半分は、記録の漏れだった（do.md の RED/PROVE の欠落、チェックボックスと
    Implementation Notes が未記入、18.9 ms と 18.7 ms の取り違え）。
- **Root cause**: (1) Codex の標準出力をファイルへそのまま書き、最後のメッセージだけを残す形にしていなかった。
  (2) 記録を、クロスファミリーのレビューを呼んだあとで書いた。レビューは、まだ書いていない記録を指摘として数えた。
- **Impact**: レビューのファイルが読めない大きさになり、判定を後から追えない。Codex の指摘の枠を、コードでなく記録に使った。
- **Prevention**:
  - Codex のレビューは、最後のメッセージだけをファイルに書く（`codex exec` の最後のメッセージを出力する方法を使う）。
    そのファイルに Adjudication の節を足してからコミットする。保存の前に行数を確かめ、数百行を超えたら中身を確かめる。
  - クロスファミリーのレビューを呼ぶ前に、do.md の RED/GREEN/PROVE/Timing、チェックボックス、Implementation Notes を書き終える。
  - `codex-review` skill の出力の手順に入れる候補（ユーザーの承認が要る）。

## 事故 4: 要件の範囲より狭いゲートに頼った

- **What happened**: 9.3 は「段 4 で追加・変更するファイルはモデル ID を含まない」と言う。`check:model-ids` は
  `src/`・`scripts/`・`tests/`・`docs/`・`.github/` と一部のルートのファイルだけを走査し、`specs/` を見ない。wave 6 の Codex が
  `research.md` の 2 か所を見つけて直したが、同じ段の `gap-analysis.md:82` は残り、`main` にマージされた。
- **Root cause**: 受け入れ基準が「ゲート X が成功する」と「すべてのファイル」を並べたとき、ゲートの走査の範囲が要件の範囲を
  覆うかを確かめなかった。見つかった 1 か所を直すとき、同じ段のほかのファイルを grep しなかった。
- **Impact**: マージの時点で、9.3 は文言どおりには満たされていなかった（1 か所。振り返りの PR で直した）。ゲートが緑なので、
  レビューがなければ気づかない。
- **Prevention**:
  - 受け入れ基準にゲートの名前があるときは、plan の Traceability で**ゲートの走査の範囲**と要件の範囲を並べて書く。
    覆わない部分は、最終の確認（段 4 なら 8.2）で `git diff --name-only main` のファイルを grep する。
  - 指摘を 1 か所直したら、同じ種類のファイル（同じ段の `specs/` 全体）を grep してから直したと書く。
  - 段 5 の plan で、`check:model-ids` が `specs/` を走査するか、要件の文言を「`check:model-ids` の対象のファイル」に絞るかを
    決める（ゲートの変更なので、ユーザーの判断）。

## Related

- [[prove-gates-by-breaking-their-value]]
- [[leak-check-inspects-the-whole-error]]
- [[manual-check-proves-its-precondition]]
- [[003-streaming-ui-2026-11-29]]
