---
name: 006-provider-abstraction-2026-12-05
description: spec 006 で、ゲートの走査の外（specs/）にモデル ID が入ったままマージされた再発、plan の規則をいまの木に当てずに書き移行期の分岐の担当が無く wave 3 が NO-GO になった件、子プロセスのテストが OS の状態を仮定した件、記録の数と主張を出力から写さなかった件の記録と予防策。
metadata:
  type: feedback
---

# 006: ゲートの外のモデル ID の再発、plan の規則と移行期の分岐、子プロセスの時間、記録の正確さ（2026-12-05 記録）

成果物の合否は [check.md](../../specs/006-provider-abstraction/pdca/check.md) にある。子プロセスのテストの手順は、パターン
[[process-tests-observe-state-not-assume-it]] にまとめた。ここでは進め方の 4 件を記録する。

## 事故 1（再発）: ゲートの走査の外に、モデル ID が入ったままマージされた

- **What happened**: spec 006 の 9.3 は「段 6 で追加・変更するファイルは allowlist 以外にモデル ID を含まない」と言う。
  `check:model-ids` は緑（93 ファイル 0 件）だったが、振り返りの Check で `specs/006-provider-abstraction/` を grep すると、Ollama の
  モデル ID が 3 ファイル・7 か所にあった（research.md R-1 の結果のブロック 5 か所、tasks.md の Implementation Notes 1、do.md 1）。
  PR #21 はその状態でマージされた。
- **Root cause**: `check:model-ids` は `specs/` を走査しない。段 4 の事故 4 の予防策（「ゲートの範囲と要件の範囲を並べ、外は
  grep する」）は、段 5 では振り返りの Check で走ったが、**ship のどの波の手順にも入っていなかった**。段 6 は 10 回の ship のどれでも
  この grep を走らせなかった。さらに R-1 は `manual-check.sh` の結果のブロックを「そのまま写す」方針で、チェックファイルの期待の文に
  モデル ID を書いていたので、写しにも入った。
- **Impact**: マージの時点で 9.3 は文言どおりには満たされていなかった（段 4 に続き 2 回目）。振り返りの PR で伏せ字にした。
  `.sdd/reviews/006-provider-abstraction-2.1-codex.md` の 1 か所は、憲章 原則 11 により残す。
- **Prevention**:
  - 人の手順に頼らず、ゲートにする候補: `check:model-ids` の走査に `specs/` を足し、上限の導入前のファイルは名指しで除く
    （`review-size.test.ts` と同じ形）。または、ship の Validation に `grep -rF -f <allowlist の値> specs/<feature>/ .sdd/steering/` を
    必須の 1 行として入れる。どちらもユーザーの判断。
  - チェックファイル（`manual-check.sh`）の期待の文にモデル ID を書かない。「`model: <allowlist の ollama の ID>`」のように書けば、
    結果のブロックを伏せずに写せる。

## 事故 2: plan の規則をいまの木に当てずに書き、移行期の分岐を外す担当が無かった

- **What happened**: wave 3 の ship が spec drift 2 件で NO-GO になった。(1) plan の「走査の規則」は「プロバイダのパッケージの
  specifier は `model.ts` の外に文字列として現れない」だったが、既存の `repo-policy.test.ts:143` が依存の一覧として同じ文字列を
  書いていて、タスク 2.3 は構文木の走査に変えるしかなかった。(2) タスク 4.1 は、境界の外の `scripts/hello.ts` がまだ段 2〜5 の形
  なので、`chat-contract.test.ts` に両方の形を受け付ける分岐（`stage2to5`）を足した。それを外すタスクが tasks に無かった。
- **Root cause**: (1) 走査の規則を、いまの木に grep で当てずに書いた。plan のレビューもこの規則を実物と照らしていなかった。
  (2) tasks の「タスクをまたぐ主張」（段 5 の予防策）は変異の主張だけを追い、**移行期のコード**（両対応の分岐、一時的な例外）を
  追っていなかった。
- **Impact**: ship の NO-GO 1 回とユーザーのエスカレーション。plan と tasks の改訂と、対照 2 件の追加。成果物はマージ前に直った。
- **Prevention**:
  - plan に走査・禁止の規則を書くときは、その規則をいまの木に当てた結果（grep の件数と、例外にする既存の行）を同じ節に書く。
  - tasks で、移行期のコード（「古い形も受け付ける」「後のタスクまで残す」）を足すタスクは、それを外すタスクを `removed by <id>` と
    書き、外すタスクの `_Done when:_` と `_Prove:_` に入れる。`deferred to` と同じ扱い。

## 事故 3: 子プロセスのテストが、OS の状態の変化を一度で確かめ、準備を観測していなかった

- **What happened**: (1) 統合の gate で `model-startup.test.ts` の「止めた後に孫プロセスがいない」が赤になった。ワーカーの単独の
  gate では緑だった。(2) wave 4 の Codex が、探り役が遅れて始まると 7.6 の (f)「`GET /` は一度も成功しない」が何も試さずに緑になる
  ことを指摘した（MEDIUM）。
- **Root cause**: 段 5 の予防策の「依存ごとの失敗の形」の表は、ライブラリ（Zod、`fetch`、`next dev` の二重起動）を並べたが、
  **OS のプロセスの時間の振る舞い**（回収の遅れ、起動の遅れ）を依存として数えていなかった。PROVE も値を壊す変異だけで、時間を
  ずらす変異を入れていなかった。
- **Impact**: 統合のやり直し 1 回、修正のコミット 3 つ（2ac7cba、912b7a4、d8c20f3）と再レビュー 2 回。
- **Prevention**:
  - plan の失敗の形の表に、子プロセスを起こすなら OS のプロセスを 1 行入れる。テストは準備の合図を待ち、止めた後は期限つきで
    ポーリングする。PROVE に遅延の変異を入れ、揺れを疑ったら並列の負荷で再現率を取る（[[process-tests-observe-state-not-assume-it]]）。

## 事故 4: 記録の数と主張を、コマンドの出力から写さなかった

- **What happened**: ship のレビューの指摘のうち、wave 2・7・8・9・10 の指摘は記録の正確さだった。早すぎる traceability の主張
  （4.3・7.8）、R-1 を手順の無い 4.7 の根拠にしたこと、「すべてのコミットが pre-commit の gitleaks を通った」という記録の無い主張、
  gitleaks のコミット数（231）とグラフの数（301）の食い違い、R-4 に `mise` のタスクが使わないシェルの Node の版を書いたこと。
- **Root cause**: 数と主張を、記憶やいまの環境から書いた。どのコマンドがその数を出したかを、記録の同じ行に書いていなかった。
  段 5 の「記録を書いてからレビューを呼ぶ」は記録の**有無**を確かめたが、記録の**出どころ**を確かめなかった。
- **Impact**: 修正のコミットと再レビュー。wave 9 は同じ指摘で 2 回目まで回り、AGENTS.md の上限で止めた。
- **Prevention**:
  - 記録の数と版は、それを出したコマンドと並べて書く（例: 「`git rev-list --count --no-merges HEAD` → 234」、「`mise run runtime` の
    `node -v`」）。コマンドを書けない主張は書かない。
  - traceability の Test 列は、そのタスクのコミットに入ったテストだけを書き、後のタスクが閉じる部分は「T-x.y で閉じる」と書く。

## Related

- [[process-tests-observe-state-not-assume-it]]
- [[prove-gates-by-breaking-their-value]]
- [[offline-verify-with-sandbox-exec]]
- [[005-tools-and-approval-2026-12-04]]
- [[004-structured-output-2026-11-29]]
