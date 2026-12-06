HEAD: c63f17442df323c30957825cbadd37fe8981980e

## Critique
### [HIGH] オフライン verify の「同じ結果と件数」は、3 件の skip により満たされていない
**Location**: specs/007-testing-and-simple-evals/research.md:458-463  
**Issue**: `sandbox-exec` 側では 3 件が skip されており、通常実行の 1646 passed と同じテスト結果・実行件数ではありません。  
**Evidence**: R-4 は `sandbox-exec` を「`1643 passed / 3 skipped（1646）`」、通常を「`1646 passed`」と記録したうえで、「同じ件数」は実行済みではなく総数だと再定義しています。これはタスク 8.3 の「同じ結果と件数（ファイル数・テスト数・`@smoke` の件数）」（tasks.md:824-825, 838）および「段 7 で足したテストを含めて通る」（spec.md:287）と一致しません。なお通常環境では `first.available` の後に zombie 状態 `^Z` と `SIGKILL` の両方を依然として検査しているため（model-startup.test.ts:531-541）、stop() の通常経路の主張自体は弱められていません。  
**Confidence**: high  
**Proof**: 通常環境と `sandbox-exec` 環境でそれぞれ `mise run verify` を実行し、Vitest の `passed` と `skipped` を比較する。現在の記録どおり、前者は 1646 passed、後者は 1643 passed / 3 skipped となる。  
**Fix**: `sandbox-exec` でも zombie 前提を観測してテストを実行できるようにプロファイルまたは観測手段を直し、skip なしで両方の verify を通してください。これが不可能なら、要件・plan・task を明示的に変更して環境依存 skip を許容し、「同じ結果と件数」という完了条件を正確なものに改めてください。

### [MEDIUM] 8.3 の 1 秒記録が、plan で指定したモック専用テスト 6 ファイルのうち 4 ファイルしか測定していない
**Location**: specs/007-testing-and-simple-evals/research.md:475-477  
**Issue**: R-4 は 4 ファイルだけの最長時間を記録しており、要件 8.3 の対象全体を裏付けていません。  
**Evidence**: R-4 は `eval-cases`、`eval-score`、`eval-run`、`gate-values` の「4 ファイル」と 104 件だけを実行しています。一方 plan C9 はモックだけの対象として `eval-contract` と `eval-session` も含む 6 ファイルを明記しています（plan.md:165-166）。両ファイルにも各 `describe` の `{ timeout: 1000 }` は存在しますが、R-4 の実測記録には含まれません。要件 8.3 は「段 7 のモックだけのユニットテスト SHALL それぞれ 1 秒以内」と要求します（spec.md:291）。  
**Confidence**: high  
**Proof**: R-4 のコマンドに `tests/unit/eval-contract.test.ts` と `tests/unit/eval-session.test.ts` を追加して verbose 実行し、6 ファイルすべての各テスト時間を記録する。  
**Fix**: R-4 の計測を plan C9 の 6 ファイル全体で取り直し、件数、最長テスト時間、実行コマンドを記録してください。

### [MEDIUM] タスク 8.3 の Boundary 外のテスト変更に plan 更新がない (prior: dismissed)
**Location**: tests/unit/helpers/sandbox.ts:251-263  
**Issue**: ユーザーが修正を選択したことは記録されていますが、task 8.3 の Boundary が `research.md` だけであるのに、3 つのテストファイルを変更するための明示的な plan 更新がありません。  
**Evidence**: task 8.3 は `_Boundary:_ specs/007-testing-and-simple-evals/research.md` と宣言しています（tasks.md:834）が、c63f174 は `tests/unit/helpers/sandbox.ts`、`tests/unit/model-startup.test.ts`、`tests/unit/sandbox.test.ts` を変更しています。Implementation Notes は「境界の外」と明記しています（tasks.md:848-850）。Zero-Tolerance List は「task の `_Boundary:_` 外の変更は明示的な plan.md 更新なしには boundary violation」とします（adversarial-review/SKILL.md:31）。以前の boundary 指摘は pdca/traceability の出荷記録変更を対象に dismissed でしたが、今回は実際のテスト実装を変更しており、その裁定の対象外です。  
**Confidence**: high  
**Proof**: `git diff --name-only 9237d0d` と tasks.md:834 を比較し、3 つの `tests/unit/` ファイルが Boundary に含まれないこと、また plan.md に `readProcessState` またはこの環境依存 skip を追加した差分がないことを確認する。  
**Fix**: task 3.3 を再オープンするか、task 8.3 の Boundary と plan C6/C9 を明示更新して、`readProcessState`、sandbox-exec 時の観測不能条件、および変更対象 3 ファイルを設計・作業範囲として宣言してください。

### [LOW] R-4 が完了条件で求める各実行コマンドを記録していない
**Location**: specs/007-testing-and-simple-evals/research.md:425-488  
**Issue**: R-4 は結果表と一部の補助コマンドを記録していますが、オンライン／sandbox-exec の verify、3 回の test、e2e、Node 27 verify の再現可能な実行コマンドをそれぞれ残していません。  
**Evidence**: task 8.3 の Done when は、R-4 が (a)〜(f) を「それぞれのコマンドとともに持つ」ことを要求します（tasks.md:838-839）。R-4 は `r83/` にスクリプトとログが残ると述べるだけで（research.md:425-427）、(a) の API キー削除・`.env.local` 不在を含む verify コマンドや (b) の3回の実行コマンドを文書内に提示していません。  
**Confidence**: medium  
**Proof**: research.md:425-488 を読み、(a)〜(f) ごとに実行可能な完全コマンドがあるか照合する。  
**Fix**: 秘密値を出さない形で、(a)〜(f) の各コマンドまたは保存済みスクリプトのリポジトリ外絶対パスと内容ハッシュを R-4 に記録してください。

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---|---|---|
| HIGH: "same result and counts" not met (3 skips offline) | escalated, then resolved by the user: skips are accepted, task 8.3 wording updated (same total, skips listed by name) | Spec 8.1 says verify "passes" offline (exit 0 is met: 1643 passed / 3 skipped); task 8.3's "same result and counts" and the 3 skips are a wording and design question the user decides. Confirmed: `sandbox-exec` verify exit 0, 43 files, 1643 passed, 3 skipped; normal 1646 passed |
| MEDIUM: only 4 of 6 mock-only files measured | stands, fixed | R-4 (c) now measures the 6 files of plan C9: 171 tests, slowest 26 ms |
| MEDIUM: test changes outside the 8.3 boundary without a plan update | stands, fixed | plan.md file table rows for `sandbox.ts` and `model-startup.test.ts` and the task 8.3 boundary note updated (the user chose the test fix) |
| LOW: R-4 lacks the executed commands | stands, fixed | R-4 ends with the commands for (a) to (f) |
