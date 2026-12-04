# Check Phase — 005-tools-and-approval

PDCA Check: 実装の結果（[do.md](do.md)）を、計画（[plan.md](../plan.md) の Error Handling と Constitution Compliance、
[research.md](../research.md) の Risks と ADR、[spec.md](../spec.md) の NFR、[tasks.md](../tasks.md) の完了条件）と比べる。
`/sdd-reflect` が作成。作成日 2026-12-04。PR は [#17](https://github.com/Fukuchan77/genai-lab-ts/pull/17)（作成日の時点で
未マージ。必須の `verify` は pass、1 分 33 秒）。

## Expectations vs. Results

| Expectation (from plan) | Result (from do) | Status |
|-------------------------|------------------|--------|
| 段 5 の合格条件: 書き込みのツール（`addTask`・`deleteTask`）は承認を待ち、`listTasks` はすぐ走る。承認の要否を呼び出し側が変えられない | `agent-approval.test.ts` が緑。`TOOL_APPROVAL` から `deleteTask` を外す変異（A21）で 21 件が失敗。`@ts-expect-error` の契約が `model`・`store`・`limits` 以外のキーを拒む（plan の Codex レビューの HIGH を受けた exact-object の設計） | ✅ |
| 段 5 の合格条件: 停止理由は閉じた 6 つ（`completed`・`step-limit`・`token-budget`・`timeout`・`aborted`・`error`）で、優先順位どおり | `agent-stop.test.ts` が緑。token-budget と step-limit の入れ替えで 10 件、時間切れと呼び出し側の中断の順を逆にすると 5.8 が失敗（タスク 3.4 の PROVE） | ✅ |
| `resume` は決定の欠落・未知の ID を SDK を呼ぶ前に `AgentConfigError` にする。拒否はラボ固定の理由でモデルに届く | タスク 3.3 の PROVE（事前検査を外すと、承認済みの削除が拒否の前に走って 4.4 が失敗）。`"approve"` 以外の決定を拒否として扱うこと（C-1）は 8.1 の変異で生き残り、9.1 で閉じた | ⚠️ → ✅ |
| 失敗したモデル呼び出しは `error` で止まり、失敗の種類・試行回数・HTTP の状態だけを残す（漏えいの検査は段 4 のパターン） | wave 5 の Codex が `retries-exhausted` の結果を漏えいの検査が見ていない MEDIUM を指摘。結果全体の `toEqual` と目印に直し、`cause` を足す変異が 3 件を落とす | ⚠️ → ✅ |
| 走査: `new ToolLoopAgent` は `agent.ts` だけ、`eval(`・`new Function` はどこにも無い（コメントも、単語の境界つき） | `agent-scans.test.ts` が緑。fixture の除外を外すと 6 件、各 `\b` を外すと対照の行で失敗。実ファイルのコメントに禁止の語を書く変異（W21〜W23）も失敗 | ✅ |
| スクリプト: 端末で y/n を聞き、端末でなければ聞かずに拒否、再開は `MAX_APPROVAL_ROUNDS` まで、完了でだけ終了コード 0 | `agent-session.test.ts` が緑（plan の Codex レビューの MEDIUM を受けて、往復を依存注入の関数 `runAgentSession` に切り出した）。**ただし入力が質問の途中で終わる場合（Ctrl-D）は、タスク 5 の手動の確認で初めて見つかった**（スタックトレースと終了コード 1。spec 9.3 に反する）。タスク 4.3 を足して直した | ⚠️ → ✅ |
| NFR: モックだけのテストは 1 件 1 秒以内（`{ timeout: 1000 }` で強制） | R-4 (b): 最遅 102.8 ms。子プロセスのテストも最大 311.0 ms。`task-store.test.ts` の `describe` に `{ timeout: 1000 }` が無かった（wave 7 の再レビューの LOW。実測は 2.4 ms）。振り返りで 4 つの `describe` に足して閉じた | ⚠️ → ✅ |
| NFR: Ollama が止まっているとき、15 秒以内に案内を出す | R-1 (c): 7 秒、終了コード 1、接続できない旨と起動・pull の案内。前提（`pgrep -x ollama` が空、curl が終了コード 7）をあわせて記録 | ✅ |
| ADR-8 の既定値と天井 | R-1 (d): 観測の最大は 2 ステップ・616 トークン・3.7 秒。既定値は変えない | ✅ |
| 10.10: verify はオフラインで同じ合否 | R-4 (a): `sandbox-exec` で外向きの通信を拒否（中で `EPERM`、外で TLS まで届くことを確かめた）。どちらも終了コード 0、1123 件、`@smoke` 2 本 | ✅ |
| 10.x 非空虚: 変異の生き残りを分類し、(c) を 0 件にする | 8.1: 279 件、単体 220・tsc 11 で失敗、生き残り 48 のうち (c) 15 件（C-1〜C-8）。wave 7 の Codex がさらに 7 件の (b) を根拠不足とした。9.1・9.2 で 22 件を閉じ、最終は単体 242・tsc 11・生き残り 26（(b) 23、(c) 0、(d) 3: T8・S28・A106）。(d) 3 件は振り返りで契約を決めてテストで閉じ、最終の生き残りは (b) 23 件だけ | ⚠️ → ✅ |
| 12.1: 新しい依存は無い | `git diff --quiet main -- package.json pnpm-lock.yaml` が終了コード 0（8.2 の時点）。そのあと `fix(security)` で lockfile の `cross-spawn` だけを 7.1.2 に上げた（`0070588`、段 5 の外の advisory） | ✅ |
| 12.3: 段 5 のファイルは allowlist 以外にモデル ID を含まない | `check:model-ids` 80 ファイル 0 件。段 4 の事故 4 の予防策どおり、`specs/005-tools-and-approval/` と `.sdd/steering/` を本 Check で grep し、0 件（`<allowlist の ollama のモデル ID>` の書き方だけ） | ✅ |

## Test & Quality Outcomes

- Tests: ユニット 1123/1123（29 ファイル。タスク 8.2 の時点。段 4 の終わりは 821 件・22 ファイル、+302）。振り返りの follow-up
  （T8・A106・S28 のテストと `node-run-imports.test.ts`）のあとは 30 ファイル・1130/1130（Codex のレビューの対照を含む）。段 5 の 7 ファイルと
  `forbidden-apis.test.ts` で 304 件。E2E `@smoke` 2/2、`e2e:all` 22/22。分岐カバレッジは測っていない。代わりに変異 279 件
  （R-3）。
- Lint/type checks: `mise run gate` 終了コード 0（Biome、`next typegen` + `tsc --noEmit`、`check:model-ids` 0 件、gitleaks
  `no leaks found`）。`mise run security` は 8.2 で終了コード 1（`cross-spawn@7.0.6`、GHSA-ghv9-86vm-4v8m Critical、
  GHSA-m6qr-m48x-3xhh High。`main` と同じ lockfile）。`0070588` のあと終了コード 0。
- CI（PR #17）: 必須の `verify` は pass（1 分 33 秒）。`verify-node27` は fail（既知の情報用のレーン）。
- Performance vs. targets: モックだけの最遅 102.8 ms（目標 1 秒）。Ollama 停止時の案内 7 秒（目標 15 秒）。verify 全体は
  オフラインでも接続でも 23 秒。

## Requirements Coverage

- Covered: 要件 12/12、受け入れ基準 93/93（100%）。[traceability.md](../traceability.md) の Gaps は None。
- Gaps: なし。9.1・9.3〜9.7 の実機の振る舞いは R-1（手動）で、11.x（解説の散文）は `docs-structure.test.ts` とレビューで確かめた。

## Deviations from Design

- **exact-object の引数型（1.3）**: plan の Codex レビュー（round 1、HIGH）で、中間変数に入れた余分なキーを型が拒めないと分かり、
  plan の段階で設計を直した。実装の途中での変更ではない。
- **承認の往復の切り出し（9.2・9.4〜9.8）**: plan は `agent-script.test.ts` の静的な検査だけだった。plan の Codex レビュー
  （MEDIUM）を受けて `scripts/agent-session.ts` の `runAgentSession` に切り出し、振る舞いをユニットで確かめた。
- **タスク 4.3 の追加**: タスク 5 の手動の確認で Ctrl-D のクラッシュを見つけ、ユーザーの判断で足した（`43f16c4`）。
- **タスク 9.1〜9.4 の追加**: wave 7 の ship が NO-GO（8.1 の生き残り 15 件と、Codex の HIGH 1・MEDIUM 5）。ユーザーの判断で
  Convergence のタスクを足した（2026-12-04）。C-0（既定値そのものを固定する）は採らなかった。
- **オフラインの確認の方法**: 段 4 はネットワークを手で切った。段 5 は `sandbox-exec` の `(deny network-outbound)` に変えた
  （DNS は `mDNSResponder` 経由で引けるという限界を R-4 に記録）。

## Issues Encountered

| Issue | Root cause | Resolution |
|-------|-----------|------------|
| wave 2・3 の Codex のレビューのファイルが、`codex exec` の全記録のまま（16,172 行・22,771 行）コミットされた。セッション ID・プロバイダ名が入り、wave 3 は wave 2 のファイルを読んだ記録まで含む | 段 4 の事故 3 の予防策（最後のメッセージだけを保存する）は「`codex-review` skill に入れる候補（ユーザーの承認が要る）」に留まり、手順に入らなかった。wave 1 の終わりから wave 3 までは、前の段の act.md を読まずに ship を回した | wave 4 から最後のメッセージだけ（8〜235 行）に戻った。wave 2・3 のファイルは、憲章 原則 11 に従い全記録のまま残す（いったん置き換えたが、振り返りのレビューの指摘で戻した。act.md Next Actions 1） |
| Ctrl-D で `question()` が `AbortError` で reject し、スクリプトがスタックトレースで落ちた（spec 9.3 に反する） | `runAgentSession` のテストの偽の `ask` は文字列を返すだけで、本物の `readline/promises` の reject（`ABORT_ERR`・`ERR_USE_AFTER_CLOSE`）を真似ていなかった | タスク 4.3 で `askOrDeny` を足した。過剰に捕まえない対照（`EIO` は reject のまま）も PROVE した |
| wave 7 の ship が NO-GO。8.1 の変異で、テストで閉じる必要がある生き残りが 15 件（C-1 は「`"approve"` 以外の決定は拒否」という安全の主張） | 各タスクの PROVE は手順 9（主張から選ぶ）に沿ったが、**タスクをまたぐ主張**（`resume` の決定の扱い、走査の除外の境界、スクリプトの配線）はどのタスクの PROVE にも入らなかった。全体の変異は最後の 8.1 だけだった | 9.1・9.2 で 22 件を閉じた。最終の (c) は 0 件 |
| 8.1 が (b) 等価とした 7 件を、Codex が根拠不足とした（A82c・R10・R18・A95b など） | 等価の判断を「今の木に衝突するパスが無い」「モデルへの入力は同じ」と**現状の呼び出し**から行い、spec・ADR の**契約**と照らさなかった | (c) に移して閉じた。契約が決まっていない 3 件（T8・S28・A106）は (d) としてユーザーに上げた |
| 学習者向けの解説の `resume` の例が、全件を無条件に承認していた（wave 7 の HIGH） | 解説の例を「動く最小のコード」として書き、段 5 が教える安全の原則（人が確認する承認）に照らさなかった | 9.3 で、人が確かめた決定で 1 回だけ `resume` する例に直し、繰り返すなら `runAgentSession` を参照させた |
| 8.2 で `mise run security` が終了コード 1（`cross-spawn@7.0.6`） | 段 5 の外。8.2 の時点で公開されていた advisory。lockfile は `main` と同じ | ユーザーの判断で `fix(security)`（`0070588`）。lockfile の `cross-spawn` だけを 7.1.2 に上げた |
| 9.3 で解説の課題 1 の変異を入れ直せなかった。タスク 5 で AppleScript の `quit` が拒否された | auto モードの分類器の拒否（環境） | 課題 1 はタスク 6 の 1 回の実行とテストの読解を根拠にした（R-3 の限界に記録）。Ollama はユーザーが止めた |
| `guard-git` の stash が 3 件残っている（`stash@{0}` は 3.3 のワーカーの PROVE の壊れた状態、`stash@{1}` は gate の自己検査の fixture、`stash@{2}` は段 2 の作業） | ワーカーの worktree の切り替えで、フックが退避した | 落とさずにユーザーの確認を待つ（Next Actions） |

## Assessment

計画どおり実装できた。合格条件（承認の規則、6 つの停止理由、走査）、NFR、オフラインで決定的に動くことはすべて確かめられ、
要件のカバレッジは 100%、変異の (c) は 0 件。PR #17 は必須の CI に通っている（作成日の時点で未マージ）。

段 4 の予防策は 4 つのうち 3 つが効いた: plan のレビューを analyze の入力に入れた（tasks の analyze に HIGH は無く、
MEDIUM 2 件は実装の前に直った）、漏えいの検査の形を 10.8 で引き継いだ、モデル ID の grep の範囲を `specs/` まで広げた。
効かなかったのは「Codex の最後のメッセージだけを保存する」で、手順に入らず wave 2・3 で再発した。

新しい課題は 3 点:

1. タスクをまたぐ主張の PROVE が、最後の 8.1 の変異まで無かったこと（wave 7 の NO-GO）
2. 等価の判断を契約でなく現状の呼び出しから行ったこと（Codex が 7 件を差し戻した）
3. I/O の偽物が本物の API の失敗の形（reject）を真似ていなかったこと（Ctrl-D。手動の確認でしか見つからなかった）
