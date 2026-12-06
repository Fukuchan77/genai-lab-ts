# Check Phase — 007-testing-and-simple-evals

PDCA Check: 実装の結果（[do.md](do.md)）を、計画（[plan.md](../plan.md) の Components と Error Handling、[research.md](../research.md) の
Risks と ADR、[spec.md](../spec.md) の NFR、[tasks.md](../tasks.md) の完了条件）と比べる。`/sdd-reflect` が作成。作成日 2026-12-06。
PR は [#23](https://github.com/Fukuchan77/genai-lab-ts/pull/23)（作成時点で OPEN。2026-12-06 にマージ、マージコミット `35d2055`。必須の `verify` は SUCCESS、`verify-node27` は
FAILURE で既知の情報用のレーン）。この Check の数は、2026-12-06 に HEAD `75cf730` で `mise run gate` を取り直した出力から写した。

## Expectations vs. Results

| Expectation (from plan) | Result (from do) | Status |
|-------------------------|------------------|--------|
| 段 7 の合格条件: 評価セットを 1 コマンドで採点でき、実モデルを呼ぶのは `mise run eval` だけ（verify・フック・CI は呼ばない） | `eval-cases.ts`・`eval-score.ts`・`eval-run.ts`（C1〜C3）と `scripts/eval.ts`・`eval-session.ts`（C4）。`eval-script.test.ts` が、`verify` と `.github/workflows/*.yml` のどれにも `eval` が無いことを、ワークフローを列挙して確かめる（wave 5 の修正）。R-1: 学習者の環境で `mise run eval` が 8 ケースと合格率 4/8 を表示し、終了コード 0 | ✅ |
| 採点は 3 つのルール（`priority-match`・`due-date-match`・`title-words`）で、モデル・時計・ネットワーク・ファイルに触れない | `eval-contract.test.ts`（2.4）が import と時計の読み取りを走査。変異（`server-only` を外す、`node:fs`・`node:http`・`ai` を足す、時計の 4 パターン、単語の境界、`new Date()`、`performance.now()`）はすべて赤。ship のレビューが、時計の走査は 4 つの名前しか知らないと指摘（MEDIUM）、ユーザーに上げて残した | ✅（残り 1、下） |
| 評価は呼び出しの失敗で止まり、エラーはケースの ID と失敗の種類だけを持つ（ADR-10）。入力文・`title`・生の応答は出さない（NFR 秘密情報） | `eval-run.test.ts` 14 件。変異 15 件が赤（`cause` を足す、`text` を足す、`Promise.all`、`ExtractFailedError` の投げ直しほか）。wave 3 の Codex が `runEval(model, null)` が既定の評価セットを走らせると指摘（MEDIUM）、ユーザーの判断で `cases: unknown = EVAL_CASES` に直した（RED は 1 failed） | ⚠️ → ✅ |
| 子プロセスのネットワークの遮断（C5）: 手動スクリプトの子に `NODE_OPTIONS` の `--import` の preload を必ず付け、接続の試みはテストを失敗させる | `child-network-guard.test.ts`・`sandbox.test.ts`。wave 1 の ship が NO-GO（接続を試した後にシグナルで止められた子は、終了時の印を書けず、テストが落ちない）。ユーザーの判断で「試みの時点で印を書く」に直し、plan C5・タスク 3.1 を改訂。並列の繰り返し 20 回で失敗 0 | ⚠️ → ✅ |
| 子プロセスの片付け（C6）: プロセスグループへのシグナルだけで、2 回目以降も同じ結果 | `stop()` が `EPERM` も無視する（macOS で、回収されていないプロセスだけのグループ）。これは plan に無く、wave 2 の ship で見つかった spec drift。ユーザーの判断で plan C6・research ADR-9・タスク 3.3 を直した。「SIGKILL の後にグループを観測しない」変異は最初に生き残り、テストを 1 件足して閉じた | ⚠️ → ✅ |
| 分岐カバレッジをしきい値つきで計測し、下回ると verify が落ちる（6.1〜6.5） | `test` タスクに `--coverage`、`vitest.config.ts` の 1 か所に `thresholds.branches`。`mise run gate` で Branches 94.11%（256/272）。自己検査 (g) が、`--coverage` を消す・`branches: 0`・`lines: 90` の変異で赤。`gate-values.test.ts` が、値の置き場が 1 つであることを 8 変異で確かめた。`passWithNoTests` の変異だけ (a) が赤にならず、ユーザーに上げた（未判断、下） | ✅（残り 1、下） |
| E2E smoke に時間の上限を置く（7.1〜7.3） | `e2e` タスクに `--global-timeout=60000`、自己検査 (h)。`mise run e2e` は壁時計 5 秒（Playwright は 3.7 s）。上限を消す・`--timeout` に替える変異で (h) が赤 | ✅ |
| 段 7 の解説（`docs/stages/7-testing-and-simple-evals.md`）が「読む → 動かす → 改造する → テストを通す」の形を持ち、憲章・AGENTS.md・steering を同期する（10・11） | `docs-structure.test.ts`（見出しの順、`tests/` のパスが実在する）。憲章 1.2.0 で 2 つの TODO を置き換えた。wave 9 の Codex が HIGH 1 件（ガイドの例が許されない優先度 `normal` を示す）と MEDIUM / LOW 5 件を指摘し、すべて 1 つの `docs` コミット（d2693de）で直した | ⚠️ → ✅ |
| 段 6 の予防策: ship の各波で `specs/<feature>/` と `.sdd/steering/` を allowlist の値で grep する | 波 1〜10 の Validation に 1 行ずつ入り、7 つの値で 0 件。ゲートの走査の外のモデル ID が入ったままマージされる再発は、段 7 では起きなかった（PR はまだ OPEN で、最後の grep は R-4 (f) の `9237d0d`） | ✅ |
| 段 6 の予防策: plan の走査の規則をいまの木に当てる（I-12）。移行期のコードに `removed by` を付ける | I-12 に grep の件数と例外の行を書いた（`model-choice.test.ts:320` は「removed by 実装タスク」）。段 6 の wave 3 のような NO-GO は、走査の規則では起きなかった。一方、`removed by` は tasks.md に 1 か所だけで、plan に無い | ✅ |
| 段 6 の予防策: plan の失敗の形に OS のプロセスを入れ、PROVE に遅延の変異を入れる | C5・C6 と ADR-9 に OS のプロセスの失敗の形がある。3.1 は 3 秒の遅延の変異でも空振りせず、3.2 は遅延 3 種を入れた。ただし `ps` が `sandbox-exec` の中で起動できないこと、macOS の `EPERM` は plan に無く、wave 2 の ship と最終の確認 (a) で初めて見つかった | ⚠️ → ✅ |
| 段 6 の予防策: 記録の数は、それを出したコマンドと並べて書く | R-3 は数を出した `grep` を書き、R-4 は末尾に (a)〜(f) の実行したコマンドを書いた。ただし wave 7（記録を書く前にレビューを呼んだ）と wave 10（R-4 が 6 ファイルのうち 4 しか測らず、コマンドが無かった）の指摘は、記録の出どころの不足だった | ⚠️ |
| NFR 決定論・オフライン: verify はネットワーク・API キー・`.env.local` なしで同じ合否 | R-4 (a): ネットワークあり exit 0（1646 passed）、`sandbox-exec` で外向きを拒否しても exit 0（1643 passed / 3 skipped）。1 回目は `ps` を起動できず `model-startup.test.ts` が赤。`readProcessState` を足して、`ps` が使えない環境では理由つきで skip（c63f174）。件数が同じでないことは、ユーザーが「skip を許容する」と裁定し、タスク 8.3 の文を直した | ⚠️ → ✅ |
| NFR 速度: モックだけのテストは 1 件 1 秒以内。カバレッジで増えた verify の時間を記録する | R-4 (c): 6 ファイル 171 件の最長 26 ms。`mise run test` はカバレッジありで 20〜23 秒（なしで約 20 秒、増分は 0〜2 秒）。`mise run gate` の取り直しも exit 0 | ✅ |
| NFR 依存: 新しい依存は plan の宣言のあとに exact pin で足す | タスク 1 が `@vitest/coverage-v8` を足した（6002e76）。`repo-policy.test.ts` の変異 3 件（行の削除、`^`、ロックファイル）が赤 | ✅ |

## Test & Quality Outcomes

- Tests: ユニット 1646/1646（43 ファイル。段 6 の 1416 から +230）。E2E `@smoke` 2/2。分岐カバレッジ 94.11%（256/272）、
  行 96.47%（383/397）。`mise run gate`（HEAD `75cf730`）の終了コード 0。
- 変異: 各リーフタスクが自分の `_Prove:_` を通した（research R-3）。生き残りは (1) テストで閉じた 2、(2) 契約の文を添えた等価・二重の防御 0、
  (3) ユーザーに上げた 1（5.1 の `passWithNoTests`）。
- Lint/type checks: `mise run gate` の中の `check`（Biome）、`typecheck`、`check:model-ids`（108 ファイル 0 件、R-3）、`check:secrets` が緑。
- CI（PR #23）: 必須の `verify` は SUCCESS。`verify-node27` は FAILURE（既知。R-4 (e) の失敗は `e2e` の段の
  `TypeError: rawHeaders.hasOwnProperty is not a function` で、`docs/node27/2026-11-23-initial-lane.md` の記録と同じ種類。`test` の段は 43 files /
  1642 tests 緑、Branches は Node 26 と同じ 94.11%）。
- Performance vs. targets: モックだけの最長 26 ms（目標 1 秒）。`mise run e2e` 5 秒（上限 60 秒）。`mise run test` 20〜23 秒。
- 実モデル（R-1、学習者の環境）: 合格率 4/8（50%）。落ちたのは期限の読み違い 3 件と `dueDate` の形の不一致 1 件。合否にしない設計（Clarifications）どおり。

## Requirements Coverage

- Covered: 要件 11/11、受け入れ基準 65/65（100%）。[traceability.md](../traceability.md) の Gaps は None
  （`validate_tasks.py` → `requirements: 65 total, covered by leaf tasks 65`）。
- Gaps: なし。ただし 10.2〜10.5・10.7（解説の中身）と 11.2〜11.5（統治文書）は機械の検査ではなく、wave 9 の敵対的レビューで確かめた。
  実モデルの合格率は目安で、合否にならない。クラウドのプロバイダでの `mise run eval` は spec の範囲外で、R-1 は既定の Ollama だけ。

## Deviations from Design

- **接続の印を、終了時でなく試みの時点で書く（C5、タスク 3.1）**: wave 1 の ship が NO-GO。ユーザーの判断で plan C5・エラー処理の 2 行・
  タスク 3.1 を改訂（cc9a3e0）。
- **`stop()` が `EPERM` も無視する（C6、ADR-9、タスク 3.3）**: macOS で、回収されていないプロセスだけのグループに `kill(-pgid)` すると `EPERM`。
  wave 2 の ship で見つかり、ユーザーの判断で plan と ADR を直した。
- **`runEval` の引数が `null` なら拒否する（C3、タスク 2.3）**: plan は `??` で既定の評価セットに倒すと書いていた。wave 3 の MEDIUM を受け、
  `cases: unknown = EVAL_CASES` に直した（7b48f55）。
- **ワークフローの名前を書かずに列挙する（タスク 4.2）**: wave 5 の MEDIUM。名前を固定した検査は、新しいワークフローが `mise run eval` を
  起動しても緑のままだった（プローブで再現）。
- **`ps` を使えない環境の扱い（タスク 8.3、境界の外、c63f174）**: `readProcessState` を `sandbox.ts` に足し、`model-startup.test.ts` と `sandbox.test.ts` を
  直した。plan の File Structure Plan の 2 行とタスク 8.3 の境界の注を更新した（wave 10 の MEDIUM）。
- **オフラインの「同じ件数」を、総数が同じ・skip 3 件を名指しに改めた（タスク 8.3）**: ユーザーの裁定。
- **時計の走査は 4 つの名前だけ（タスク 2.4）**: `process.uptime()` などは見逃す。ユーザーに上げ、plan C9 のとおりとした。

## Issues Encountered

| Issue | Root cause | Resolution |
|-------|-----------|------------|
| wave 1 の ship が NO-GO: 接続を試した後にシグナルで止められた子は、`CHILD_NETWORK_VIOLATION` の行を書けず、`runScriptTask` が落ちない | C5 の設計が、印を「終了時に書く」ことに依存していた。遮断が最も必要なのは、止められる子（時間切れ）なのに、その形を失敗の形の表に入れていなかった | 印を試みの時点で書く（cc9a3e0）。RED `expected [] to deeply equal [ Array(1) ]`。遅延と終了コード 97 の変異で PROVE |
| wave 2 の ship: `stop()` が `EPERM` を扱っていない（spec drift） | plan C6 の失敗の形に、macOS の `EPERM`（回収されていないプロセスだけのグループ）が無かった | ユーザーの判断で spec を直した。ADR-9 に追記 |
| wave 3 の MEDIUM: `runEval(model, null)` が既定の評価セットで走る | plan C3 が `cases ?? EVAL_CASES` と書き、`null`（不正な入力）を既定と同じに扱った。`undefined` と `null` の区別を、plan の入力の表に持たなかった | `cases: unknown = EVAL_CASES`（7b48f55）。plan と task を直した |
| wave 5 の MEDIUM: ワークフローの検査が、新しいワークフローを見ない | 検査の対象を、いまある名前の一覧で書いた（走査でなく列挙の固定） | `.github/workflows/` の `.yml`・`.yaml` を列挙し、空でない対照を足した |
| wave 9 の HIGH: ガイドの例が許されない優先度 `normal` を示し、「評価ケースを 1 件足す」の課題が検証エラーになる | 解説の例を、実装の定数（`TASK_PRIORITIES`）から写さず、書いた。機械の検査は見出しとパスだけだった | d2693de で直した。ガイドの例をコードに当てる検査は無いまま（Next Actions） |
| 最終の確認 (a): `sandbox-exec` の中で `/bin/ps` が起動できず、`model-startup.test.ts` が赤 | wave 2〜3 のワーカーの gate は外向きを拒否していなかった。3.3 のテストは `ps` を使えると仮定した。`runCommand` が起動の失敗を空の出力にした | `readProcessState` が `{ available: false }` を返し、テストが理由つきで skip（c63f174）。ユーザーが skip を許容 |
| ship のレビューの MEDIUM / LOW に、記録の不足が多い（wave 7: 記録の前にレビューを呼んだ。wave 10: 6 ファイルのうち 4 だけ測った、コマンドが無い） | 記録を、完了条件（plan C9 のファイルの一覧、(a)〜(f) の各コマンド）と並べて書かなかった | R-4 を 6 ファイルで取り直し、末尾にコマンドを書いた |
| 「境界の外の記録（`pdca/do.md`・`traceability.md`）」の MEDIUM が wave 5・6 で繰り返され、同じ理由で dismissed | tasks の規約が、SDD の記録ファイルを境界の例外と書いていなかった（レビューは skill の規則を字義どおり当てる） | 毎回 dismissed。規約の 1 行で止められる（Next Actions） |
| `mise run verify` の `e2e` が Node 27 alpha で失敗する | `rawHeaders.hasOwnProperty is not a function`（既知） | `continue-on-error` のレーン。段 7 のテストの追加は `test` の段に限られ、失敗の段は変わらない |

## Assessment

計画どおり実装できた。合格条件（評価セットを 1 コマンドで採点、評価は手動だけ、分岐カバレッジとE2E の時間上限をゲートに）、NFR、
オフラインと通常で同じ合否は、すべて確かめられた。要件のカバレッジは 100%、変異の (3) は 1 件（ユーザーの判断待ち）。
`mise run gate` は 43 ファイル・1646 件・分岐 94.11% で緑。PR #23 は必須の `verify` に通っており、マージはユーザーの操作。

段 6 の予防策 5 つの効き目: ship ごとのモデル ID の grep（効いた。再発 0）、plan の規則をいまの木に当てる（効いた）、OS のプロセスを
失敗の形に入れる（一部。`EPERM` と `ps` は表に無く、wave 2 と最終の確認で見つかった）、遅延の変異（効いた）、記録の数の横のコマンド
（一部。wave 7・10 に記録の不足）。

課題の傾向は、**ワーカーの gate と最終の確認で環境が違うこと**（外向きの拒否、`ps`）と、**解説・記録という散文を、コードに当てずに書いたこと**。
遮断の設計（印を試みの時点で書く）は、失敗の形を表に書く段階で見つけられた。
