# Check Phase — 006-provider-abstraction

PDCA Check: 実装の結果（[do.md](do.md)）を、計画（[plan.md](../plan.md) の Error Handling と Constitution Compliance、
[research.md](../research.md) の Risks と ADR、[spec.md](../spec.md) の NFR、[tasks.md](../tasks.md) の完了条件）と比べる。
`/sdd-reflect` が作成。作成日 2026-12-05。PR は [#21](https://github.com/Fukuchan77/genai-lab-ts/pull/21)（2026-12-05 に
`main` へマージ、マージコミット `11bbf1e`。マージした head `4af6356` で必須の `verify` は pass、1 分 33 秒）。

## Expectations vs. Results

| Expectation (from plan) | Result (from do) | Status |
|-------------------------|------------------|--------|
| 段 6 の合格条件: 環境変数だけでプロバイダとモデルが切り替わる。既定（何も設定しない）は Ollama で、API キーを要しない | `model.test.ts` が緑（既定、選択、読む名前、キーのヘッダー、JSON スキーマ）。タスク 2.1 の変異 24 件のうち 23 件が赤、生き残りは ADR-6 の等価 1 件。R-1 の手動の確認で、既定の `hello`・`extract`・`agent` が Ollama のプロバイダとモデルを表示した | ✅ |
| 段 6 の合格条件: 不正な値は起動時に Zod で拒否する。Web サーバーは要求を受ける前に終わり、スクリプトはモデルを呼ばずに終わる | `model-startup.test.ts` の 7.6（不正な `AI_PROVIDER` の `next dev` は終了コード 1、固定の文と変数の名前、値なし、`GET /` は一度も成功しない）と `model-choice.test.ts` の 7.7 が緑。R-1 のステップ 4 で `.env.local` の不正な値が `register` に届いて `mise run dev` が止まることを確かめ、Risks の未確認の 1 点を閉じた | ✅ |
| 唯一の定義: プロバイダの生成と 5 つの変数の読み取りは `model.ts` だけ。`instrumentation.ts` は `NEXT_RUNTIME` だけ | `model-contract.test.ts` の走査 A〜D が緑。タスク 2.3 の変異 35 件はすべて赤。走査を文字列でなく構文木で行う形は、plan の「走査の規則」と食い違い、wave 3 の ship が NO-GO にしてユーザーの判断で plan を直した | ⚠️ → ✅ |
| クラウドの送り先は公式の URL に固定し、`*_BASE_URL` の環境変数が鍵の送り先を変えない（ADR-1） | タスク 2.2: 子プロセスに敵対的な `OPENAI_BASE_URL`・`ANTHROPIC_BASE_URL` を置いても、偽の `fetch` が捕まえた URL は公式の URL。変異 4 件はすべて赤 | ✅ |
| 設定エラーは変数の名前と allowlist の値だけを持ち、設定された値も `cause` も持たない（段 4 の漏えいの検査の形） | `model.test.ts`・`model-startup.test.ts`・`model-choice.test.ts` の漏えいの検査が緑。メッセージ・`cause`・列挙されないプロパティに値を写す変異はどれも赤。4.2 の検査は最初、表の行（二重の防御）でしか赤にならなかったので、キーを列挙できるプロパティに持つ選択で検査そのものを赤にした | ✅ |
| 段 5 の予防策: 依存ごとの失敗の形を plan の Error Handling に書き、偽物に再現させる | plan に表を置いた（Zod、`create*`、`fetch`、`next dev` の二重起動、`--env-file-if-exists`）。**ただし OS のプロセスの時間の振る舞い**（孫プロセスの回収の遅れ、探り役の起動の遅れ）は表に無く、統合の gate（14/160 回の再現）と wave 4 の Codex の MEDIUM で初めて見つかった | ⚠️ → ✅ |
| 段 5 の予防策: 変異はウェーブごと。タスクをまたぐ主張は後のタスクの `_Prove:_` に `(from <id>)` で置く | 各リーフタスクが自分の `_Prove:_` を通し、またぐ主張 3 件（2.3・3.2 → 5.2、4.1 → 4.3、5.1 → 8.3）はすべて後のタスクで赤になった。R-3 の生き残りは (1) テストで閉じた 16、(2) 等価・二重の防御 3（契約の文を引用）、(3) ユーザーに上げる 0。段 5 のような Convergence のタスクは要らなかった | ✅ |
| NFR: 起動時の拒否は Web サーバー 30 秒以内、スクリプト 5 秒以内 | R-4 (d): 7.6 のテスト全体で 3098.9 ms（タスク 3.2 の報告では起動から終了まで 658〜743 ms）。7.7 の 5 秒の検査は 340.1 ms | ✅ |
| NFR: モックだけのテストは 1 件 1 秒以内（`{ timeout: 1000 }`） | R-4 (d): 段 6 の 4 ファイルで最も遅いのは 42.7 ms（`connectionHelp`、anthropic の 500） | ✅ |
| 6.1・6.2・7.9: verify はオフラインでも、学習者の不正な値とキーがあっても同じ合否 | R-4 (a): `sandbox-exec` で外向きを拒否しても、接続した状態と同じく終了コード 0、35 files・1416 tests、`@smoke` 2。(b): `AI_PROVIDER=bogus` と `changeme` のキー 3 つでも同じ。`webServer.env` から 5 つの名前を外す変異で `mise run e2e` が赤（5.1 → 8.3 の主張） | ✅ |
| 9.1: plan が宣言した依存だけを exact pin で足す | `@ai-sdk/openai`・`@ai-sdk/anthropic`・`@ai-sdk/google` の 3 つ（タスク 1、plan C9）。PR の前の依存の更新（`ai` 7.1.0 と `@ai-sdk/react` 4.0.195 を同じ更新で、pnpm・Node・lefthook）は公開から 24 時間を超えた版だけ。`mise run security` は前後とも緑 | ✅ |
| 9.3: 段 6 で追加・変更するファイルは allowlist 以外にモデル ID を含まない | `check:model-ids` は 93 ファイル 0 件。**しかし本 Check で `specs/006-provider-abstraction/` と `.sdd/steering/` を grep すると、Ollama のモデル ID が 7 か所**（research.md R-1 の 5 か所、tasks.md 1、do.md 1）。`check:model-ids` は `specs/` を走査しない。段 4 の事故 4 の再発で、マージの時点で 9.3 は文言どおりには満たされていなかった。本 PR で `<allowlist の ollama のモデル ID>` に伏せた（grep は 0 件）。`.sdd/reviews/006-provider-abstraction-2.1-codex.md` の 1 か所は、憲章 原則 11（過去のラウンドを上書きしない）により残す | ❌ → ✅ |
| 段 5 の予防策: Codex のレビューは `codex exec -o` で最後のメッセージだけを保存する | 段 6 のレビューのファイル 24 本は最大 95 行、合計 619 行。`review-size.test.ts` が緑 | ✅ |

## Test & Quality Outcomes

- Tests: ユニット 1416/1416（35 ファイル。wave 1 の統合後の 1137 件から +279）。段 6 の新しい 4 ファイル（`model.test.ts`・
  `model-contract.test.ts`・`model-startup.test.ts`・`model-choice.test.ts`）と、段 2〜5 の契約テストの書き換え。E2E `@smoke` 2/2。
  分岐カバレッジは測っていない（カバレッジのプロバイダを宣言していない）。代わりに各タスクの変異の記録（R-3）。
- Lint/type checks: `mise run gate` 終了コード 0（Biome、`next typegen` + `tsc --noEmit`、`check:model-ids` 93 ファイル 0 件、
  gitleaks 234 commits `no leaks found`）。`mise run security` は終了コード 0（osv-scanner No issues found、`pnpm audit` No known
  vulnerabilities found）。
- CI（PR #21）: 必須の `verify` は pass（1 分 33 秒）。`verify-node27` は fail（既知の情報用のレーン）。
- Performance vs. targets: 起動時の拒否は `next dev` 658〜743 ms（目標 30 秒）、スクリプト 0.15〜0.34 秒（目標 5 秒）。モックだけの
  最遅 42.7 ms（目標 1 秒）。verify 全体はオフライン 24 秒、接続 26 秒。

## Requirements Coverage

- Covered: 要件 9/9、受け入れ基準 63/63（100%）。[traceability.md](../traceability.md) の Gaps は None。
- Gaps: なし。ただし 9.3 は本 Check の grep まで文言どおりには満たされていなかった（上の表）。解説と統治文書の散文の主張
  （8.2〜8.4・8.7・9.4・9.5）は、機械の検査ではなく wave 7 の ship のレビューで確かめた。クラウドのプロバイダへの実際の呼び出しは
  spec の範囲外で、R-1 のステップ 8 は「キーなし」のまま。

## Deviations from Design

- **走査 (4) を構文木で行う（タスク 2.3）**: plan の「走査の規則」は「specifier が `model.ts` の外に文字列として現れない」だった。
  `repo-policy.test.ts:143` が依存の一覧としてパッケージ名を書くので、文字列の走査は成り立たなかった。wave 3 の ship で NO-GO、
  ユーザーの判断で plan を構文木の走査に直し、`vi.mock`・`vi.doMock` の specifier も数える対照を足した。
- **hello の検査の段 2〜5 の形の受け付け（タスク 4.1 → 4.3）**: 4.1 の境界では `scripts/hello.ts` を変えられず、移行期の分岐
  （`stage2to5`）を足した。外すタスクが決まっておらず、wave 3 の ship で NO-GO。ユーザーの判断で 4.3 の境界・完了条件に入れた。
- **孫プロセスの検査を、一度の確認から 2 秒のポーリングに（2ac7cba）**: 統合の gate で、launchd がまだ回収していない孫プロセスが
  `kill(pid, 0)` に応えて赤になった。並列の負荷で 14/160 回再現してから直した。
- **探り役の準備の合図（912b7a4、d8c20f3）**: wave 4 の Codex の MEDIUM（探り役が遅れて始まると (f) が空振りする）を受け、
  `loopback-probe.mjs` が最初の試行の後に `probing` を出し、7.6 はそれを待ってから `next dev` を起こす。
- **入口のスクリプトの一覧を mise のタスクの `run` 行から導く（タスク 5.2）**: スクリプトのパスを直接書くと、段 5 の 10.13
  （ほかの unit テストにエージェントのスクリプト名を書かない）に反した。
- **`mise.toml` の `[tasks.dev]` の説明（タスク 8.3、境界の外）**: wave 7 で古いと分かり、ユーザーの指示で最後の波に回して直した。
  plan の「`dev` は変えない」との食い違いは、ユーザーの判断で plan を直した（e41fc4b）。

## Issues Encountered

| Issue | Root cause | Resolution |
|-------|-----------|------------|
| 9.3 に反して、Ollama のモデル ID が `specs/006-provider-abstraction/` の 3 ファイル・7 か所に入ったままマージされた | `check:model-ids` は `specs/` を走査しない。段 4 の事故 4 の予防策（ゲートの範囲の外を grep する）は、段 5 では振り返りの Check で走ったが、段 6 では ship のどの波でも走らなかった。R-1 は `manual-check.sh` の結果のブロックを「そのまま写す」方針で、チェックファイルの期待の文にモデル ID を書いていた | 本 PR で伏せ字にし、R-1 に伏せた旨を書いた。予防策は act.md と mistake record |
| wave 3 の ship が NO-GO（spec drift 2 件） | (1) plan の走査の規則を、いまの木の既存のファイル（`repo-policy.test.ts` の依存の一覧）に当てて確かめずに書いた。(2) タスクの境界が移行期の両対応の分岐を生み、それを外すタスクを tasks が持っていなかった | ユーザーの判断で plan と tasks を直し、対照を足した |
| 統合の gate で `model-startup.test.ts` が赤（孫プロセスが止まった後も見える） | 子プロセスのテストが、OS の状態がすぐ変わると仮定して一度だけ確かめた。ワーカーは単独で走らせ、並列の負荷で走らせていなかった | 2 秒までのポーリング（2ac7cba）。8 本並列で 8/8 緑 |
| wave 4 の Codex の MEDIUM: 探り役の起動が遅れると、7.6 の (f) が要求を一度も試さずに緑になる | 「探り役が動いている」ことを観測せずに `next dev` を起こしていた。遅延の変異を自分では入れていなかった | 準備の合図を足し、3 秒遅れの変異で旧テストが空振りすることを示した。修正の再レビューの MEDIUM（合図が最初の試行の後か）も閉じた |
| ship のレビューの指摘の多くが記録の正確さ（wave 2・7・8・9・10） | 記録の数や主張を、コマンドの出力から写さずに書いた（gitleaks の数え方、`mise` の Node とシェルの Node の版、早すぎる traceability の主張、R-1 を 4.7 の根拠にしたこと） | どれも修正またはユーザーへのエスカレーションで閉じた。予防策は act.md |
| タスク 4.3 の RED・PROVE で、ローカルの Ollama が動いていたため本物の呼び出しに届きうる状態だった | `hello` の子プロセスのテストにネットワークの遮断が無い（wave 4 の LOW、開いたまま） | scratchpad の `NODE_OPTIONS=--import` の preload で `fetch` と 11434 を塞いで走らせた。テストへの遮断の追加は follow-up |
| `mise.toml` の `[tasks.dev]` の説明が古いまま 3 波残った | plan の C9 が、振る舞いが変わる入口の説明文（タスクの `description`）を一覧にしていなかった | ユーザーの指示で 8.3 で直し、plan を直した |
| 統合のマージコミットが commit-msg フックに `merge:` で拒否された（wave 7、以前の波と同じ） | fleet のマージの件名を Conventional Commits の型で書いた | git の既定の `Merge ` の形でやり直した |

## Assessment

計画どおり実装できた。合格条件（環境変数だけの切り替え、起動時の拒否、唯一の定義の走査）、NFR、オフラインと学習者の環境で同じ合否に
なることはすべて確かめられ、要件のカバレッジは 100%、変異の (3) は 0 件。PR #21 は必須の CI に通ってマージされた。

段 5 の予防策は 5 つのうち 4 つが効いた: ウェーブごとの変異とタスクをまたぐ主張の `(from <id>)`（Convergence のタスクが要らなかった）、
(b) に契約の文を添える（差し戻し 0 件）、`sandbox-exec` の最終の確認、`codex exec -o` の保存（最大 95 行）。依存の失敗の形の表は、
ライブラリの失敗には効いたが、OS のプロセスの時間の振る舞いを含めていなかった。

新しい課題は 3 点、再発が 1 点:

1. **再発**: ゲートの走査の外（`specs/`）にモデル ID が入ったままマージされた（段 4 の事故 4）。予防策が「振り返りの grep」に留まり、
   ship の手順に入っていなかった
2. plan の規則を、いまの木に当てて確かめずに書いた。移行期の分岐を外す担当が無かった（wave 3 の NO-GO）
3. 子プロセスのテストが OS の状態の変化を一度で確かめ、準備を観測していなかった（統合の gate と Codex で発見）
4. 記録の数と主張を出力から写さず、ship のレビューの指摘の多くが記録の訂正だった
