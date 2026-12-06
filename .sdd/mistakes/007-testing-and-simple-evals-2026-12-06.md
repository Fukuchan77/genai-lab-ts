---
name: 007-testing-and-simple-evals-2026-12-06
description: spec 007 で、遮断の印を終了時に書く設計が止められた子を見逃した件、plan の失敗の形に OS の振る舞い（EPERM・ps）が無かった件、ワーカーの gate と最終の確認で環境が違った件、解説と記録の散文をコードに当てずに書いた件の記録と予防策。
metadata:
  type: feedback
---

# 007: 失敗の形の抜け、環境の違い、散文をコードに当てなかった件（2026-12-06 記録）

成果物の合否は [check.md](../../specs/007-testing-and-simple-evals/pdca/check.md) にある。遮断の手順は [[guard-marks-at-the-attempt-not-at-exit]]、
観測できない環境の扱いは [[unavailable-observation-is-not-empty]] にまとめた。ここでは進め方の 4 件を記録する。

## 事故 1: 遮断の印を終了時に書き、止められた子を見逃した

- **What happened**: wave 1 の ship が NO-GO。子プロセスが接続を試みたあとシグナルで止められると、`CHILD_NETWORK_VIOLATION` の行が出ず、
  `runScriptTask` は落ちない（spec 5.2 に反する）。Codex の HIGH を、6c04f32 で再現した。
- **Root cause**: plan C5 の設計が「終了時に印を書く」で、**子が止められる経路**（時間切れ、シグナル）を失敗の形の表に入れていなかった。
  段 6 の予防策は OS のプロセスを表に入れることだったが、遮断の対象そのもの（止められる子）には当てなかった。
- **Impact**: ship の NO-GO 1 回、ユーザーの判断、plan C5・2 行の改訂、修正のコミット（cc9a3e0）と再レビュー（APPROVE）。成果物はマージ前に直った。
- **Prevention**: 検出の設計は、「検出する側が止められる・落ちる・遅れる」場合の表の行を持つ。印は試みの時点で書く
  （[[guard-marks-at-the-attempt-not-at-exit]]）。

## 事故 2: plan の失敗の形に、OS の振る舞い（`EPERM`、`ps` の起動）が無かった

- **What happened**: (1) wave 2 の ship で、`stop()` が macOS の `EPERM`（回収されていないプロセスだけのグループ）を扱わない spec drift が
  見つかった。(2) 最終の確認 (a) で、`sandbox-exec` の中では `/bin/ps` を起動できず、3.3 のテストが赤になった。
- **Root cause**: 段 6 の予防策（OS のプロセスを失敗の形に入れる）を C6・ADR-9 に入れたが、入れたのは**プロセスの時間**（回収の遅れ）で、
  **OS の権限**（`EPERM`、道具の起動の可否）は入れなかった。ワーカーの gate は外向きを拒否した環境で走らず、(2) は統合のあとの
  最終の確認まで見えなかった。
- **Impact**: spec drift の裁定（ユーザー）、plan C6・ADR-9 の改訂。(2) は修正のコミット（c63f174）、skip の許容の裁定、研究記録の書き直し、
  Codex の HIGH 1 件・MEDIUM 2 件・LOW 1 件。
- **Prevention**:
  - plan の失敗の形の表に、OS のプロセスと道具の行を足す: 「権限で拒否される（`EPERM`）」「道具（`ps`）を起動できない」。
  - 観測の補助は「使えない」を返す（[[unavailable-observation-is-not-empty]]）。
  - `sandbox-exec` の verify は、最終の確認だけでなく、プロセスを扱うタスク（3.3 など）の ship の波でも 1 回走らせる。

## 事故 3: 解説と記録の散文を、コードに当てずに書いた

- **What happened**: (1) wave 9 の Codex の HIGH: ガイドの例が `priority: "normal"` を示すが、スキーマは `low | medium | high`。「評価ケースを 1 件足す」の
  課題が検証エラーになる。ほかに `FAIL` 行の説明、エラーのラベル、ファイル数、AGENTS.md の import の記述（MEDIUM / LOW 5 件）。
  (2) wave 7: 記録を書く前にレビューを呼び、記録の不足を指摘された。(3) wave 10: R-4 が plan C9 の 6 ファイルのうち 4 しか測らず、(a)〜(f) の
  コマンドを書いていなかった。
- **Root cause**: 解説の機械の検査が、見出しの順と `tests/` のパスの実在だけで、**例の値と表示の文**を実装の定数・出力に当てなかった。
  記録は、完了条件（ファイルの一覧、コマンド）と並べて書かなかった。段 6 の予防策（数の横のコマンド）は R-3・R-4 の末尾に入れたが、
  完了条件との突き合わせは人の手順のままだった。
- **Impact**: wave 9 の修正のコミット（d2693de）と再レビュー、wave 10 の R-4 の取り直し。
- **Prevention**:
  - 解説の例（優先度、表示の行、エラーのラベル）を、コードの定数・テストの期待と一致させる検査の候補: ガイドのコードブロックの `priority` を
    `TASK_PRIORITIES` に当てる、`FAIL` の例を `eval-session.test.ts` の出力に当てる。ユーザーの判断。
  - 記録を書くときは、完了条件の一覧と 1 行ずつ並べる。

## 事故 4（小）: 境界の外の記録の指摘が毎回 dismissed になった

- **What happened**: wave 5・6 で「`pdca/do.md` と `traceability.md` は `_Boundary:_` の外」という MEDIUM が繰り返され、そのたびに同じ理由で dismissed。
  wave 10 の「ユーザーが選んだテストの修正が境界の外」は、plan と境界の注を直して閉じた。
- **Root cause**: tasks の規約に、SDD の記録ファイル（do.md・traceability.md・Implementation Notes）は境界の例外、という 1 行が無く、
  レビューは字義どおりに当てた。
- **Impact**: 毎回の裁定の手間。成果物への影響は無い。
- **Prevention**: tasks の規約の 1 行（`/sdd-tasks` のテンプレートの変更のため、ユーザーの承認が要る）。
