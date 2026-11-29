# Check Phase — 004-structured-output

PDCA Check: 実装の結果（[do.md](do.md)）を、計画（[plan.md](../plan.md) の Error Handling と Constitution Compliance、
[research.md](../research.md) の Risks と ADR、[spec.md](../spec.md) の NFR、[tasks.md](../tasks.md) の完了条件）と比べる。
`/sdd-reflect` が作成。作成日 2026-11-29。PR は [#13](https://github.com/Fukuchan77/genai-lab-ts/pull/13)（マージ済み、
マージコミット `86ae5c9`）。

## Expectations vs. Results

| Expectation (from plan) | Result (from do) | Status |
|-------------------------|------------------|--------|
| 段 4 の合格条件: スキーマ違反が例外になる（`ExtractFailedError` の `unparsable` / `schema-mismatch`） | `extract-task.test.ts` 86 件が緑。空の応答・途中で切れた JSON・キーの欠落・列挙の違反・余分な項目・実在しない日付を、モックで 1 つずつ確かめる | ✅ |
| 段 4 の合格条件: 禁止 API（`generateObject`、`streamObject`）を走査で拒む | `forbidden-apis.test.ts` 4 件が緑。fixture は 6 件を報告し、コメントの中の名前（7〜12 行目）も見つける。長い語の一部（13・14 行目）は報告しない | ✅ |
| Risks: Ollama が `response_format: json_schema` を拒むかもしれない（ADR-7） | R-1 (a): `mise run extract` が 1 回目で終了コード 0、6 行の出力。HTTP 400 は無く、ADR-7 は戻さない | ✅ |
| NFR / ADR-10: モックだけのテストは 1 件 1 秒以内、`{ timeout: 1000 }` で強制する | R-4 (b): 最遅 18.9 ms（`extract-task-contract.test.ts`）。子プロセスのテストも最大 271 ms。各タスクの do.md に「Timing」の行がある | ✅ |
| NFR: Ollama が止まっているとき、スクリプトは 15 秒以内に案内を出す（6.4） | R-1 (b): 6 秒、終了コード 1、起動方法と `ollama pull` の案内 | ✅ |
| 7.7 / NFR: verify はオフラインで同じ合否 | R-4 (a): 切断時 15 秒・接続時 21 秒、どちらも終了コード 0、821 件、`@smoke` 2 本。前提を確かめるスクリプトで取った | ✅ |
| 7.9: 非空虚。変異の生き残りを (a)〜(c) に分ける（段 3 の act.md の予防策） | R-3: 114 件を壊して 110 件が失敗。生き残り 4 件は (b)。(a) の P1・P1b・P1c は fixture の 2 行で閉じた。(c) は 0 件 | ✅ |
| 9.1: 新しい依存は無い | `git diff main -- package.json pnpm-lock.yaml` が空。`ai@7.0.183`、`zod@4.6.7`、`@ai-sdk/openai-compatible@3.0.96` | ✅ |
| 9.3: 段 4 で追加・変更するファイルは allowlist 以外にモデル ID を含まない | `check:model-ids` は 66 ファイル 0 件。ただしこの検査は `specs/` を走査しない。wave 6 の Codex が `research.md` の 2 か所を見つけて直した。**`gap-analysis.md:82` に 1 か所残っていた**（本 Check で発見し、この振り返りの PR で直した） | ⚠️ → ✅ |
| 3.6・4.4 / NFR セキュリティ: エラーに自由文・system 文・生の応答を出さない | 3.6 と 4.4 のテストが、メッセージに加えて `cause` と `inspect(error, { showHidden, getters })` の全体を確かめる。wave 2 の ship のあとで 4.4 を強めた | ✅ |

## Test & Quality Outcomes

- Tests: ユニット 821/821（22 ファイル。段 3 の終わりは 628 件、+193）。段 4 の 4 ファイルは 191 件（`extract-task.test.ts` 86、
  `extract-task-contract.test.ts` 15、`extract-task-script.test.ts` 86、`forbidden-apis.test.ts` 4）。残りの 2 件は
  `docs-structure.test.ts` の新しい解説の検査。E2E `@smoke` 2/2、`e2e:all` 22/22。分岐カバレッジは測っていない。
- Lint/type checks: `mise run gate` 終了コード 0（Biome、`next typegen` + `tsc --noEmit`、`check:model-ids` 0 件、gitleaks 検出なし）。
  `mise run security` 終了コード 0（osv-scanner `No issues found`、`pnpm audit` 問題なし）。
- CI（PR #13）: 必須の `verify` は pass（1 分 31 秒）。`verify-node27` は fail（既知の情報用のレーン。`docs/node27/` を参照）。
- Performance vs. targets: モックだけのユニットの最遅は 18.9 ms（目標 1 秒）。スクリプトの停止時の案内は 6 秒（目標 15 秒）。
  verify 全体はオフラインで 15 秒、接続時で 21 秒。

## Requirements Coverage

- Covered: 要件 9/9、受け入れ基準 66/66（100%）。[traceability.md](../traceability.md) の Gaps は None。
- Gaps: なし。ただし 9.3 は、上の表のとおり文言どおりには満たしていない（`gap-analysis.md` の 1 か所）。
  8.2〜8.4・8.6（解説の散文）と 9.5・9.6（統治文書）はレビューで、6.1・6.4・6.5 は手動の確認（R-1）で確かめた（plan のとおり）。

## Deviations from Design

- **ADR-6（3.3 の「ちょうど 1 回」の読み方）と H1（`finishReason` が `stop` 以外の空の応答）**: plan のレビューで見つかった。
  `/sdd-remediate` で spec 3.3・7.4、plan、research（I-2b、ADR-3）、tasks を直してから実装した。実装の途中での変更ではない。
- **禁止 API の fixture**: plan C5 はコードの行の対照だけを想定していた。wave 1 の ship のレビューを受けて、コメントの中の
  名前（7〜12 行目）を足した。タスク 8.1 で、単語の境界の対照（13・14 行目）も足した。
- **4.4 の検査の範囲**: plan はメッセージに入らないことを確かめる形だった。wave 2 の ship のレビューで、設定を `cause` に写す
  変異が生き残ると分かり、`cause` が `undefined` であることと `inspect` の全体の検査を足した（`a0f78e6`）。同じ形を 3.6 にも使った。
- **2.3 の到達できない分岐**: Zod は issue をスキーマの順に出し、余分なキーをまとめて 1 件にするので、SDK を通る応答では
  重複の除去と並べ替えの分岐に届かない。テストでは、作った `NoObjectGeneratedError` をモックから直接投げた（SDK はそのまま
  投げ直す）。
- **残した LOW**: 禁止 API の走査は段 3 の `readdirSync` の形のままで、git が無視するファイルも読む（plan のレビューの LOW。
  `check:model-ids` は `git ls-files` を使う）。コメントの対照は `.txt` の fixture だけにある（ADR-8）。どちらもユーザーの判断を待つ。

## Issues Encountered

| Issue | Root cause | Resolution |
|-------|-----------|------------|
| tasks の `/sdd-analyze` が plan のレビュー（GO の条件つき）を読まずに走り、HIGH 1 件と MEDIUM 4 件が tasks.md に持ち越された | analyze の入力に、前の段階のレビューのファイルが入っていなかった | `/sdd-remediate` で直し、レビューを含めて analyze をやり直した（HIGH 0 / MEDIUM 0） |
| wave 1 の ship が NO-GO: テスト名は「コメントの中も」と言うのに、fixture にコメントの行がなかった（MEDIUM） | PROVE の壊し方を実装の行から選び、テスト名と spec の前提の主張から選ばなかった | fixture の 7〜12 行目を足し、コメントを読み飛ばす変異が失敗することを確かめた |
| wave 2 の ship が NO-GO: 4.4 の検査がメッセージだけで、設定を `cause` に写す変異が生き残った（MEDIUM） | 漏えいの検査を、メッセージという 1 つの経路だけで設計した | `cause` と `inspect` の全体を確かめる。最初の版（自前のプロパティ名 + `JSON.stringify`）は `Map`・入れ子の `Error`・シンボルのキーを見逃し、再レビューで直した |
| 2.3 で、重複の除去と並べ替えの変異が生き残った | SDK を通る経路では、その分岐に届く入力が作れない | 作った SDK のエラーを直接投げるテストを 2 件足した |
| wave 1〜3 で Codex が使えなかった | 環境変数 `ICA_OPENAI_API_KEY` がない（段 3 の Next Actions 4 が未対応のまま始まった） | `sdd-reviewer` に代えて実施。wave 4 から Codex に戻った |
| タスク 4 のワーカーがレート制限で止まった | 長いタスク（56 件の変異）を 1 回の実行で回した | コミット前のワークツリーから再開した |
| wave 4・6・7 の Codex の指摘の半分が記録の漏れだった（do.md の RED/PROVE、チェックボックス、Implementation Notes、18.9 ms と 18.7 ms の取り違え） | 記録を、クロスファミリーのレビューを呼んだあとで書いた。数値は、子プロセスのファイルを落とした一覧から写した | 各 ship の中で直した |
| wave 6 の Codex のレビューのファイルが 14,601 行になった。Codex の実行の全記録（読んだファイルの中身、セッションのメタ情報、プロンプトの判定の雛形の行）が入り、`main` にマージされた。判定の記録（Adjudication）はファイルに無い | `codex exec` の標準出力をそのままファイルに書いた。最後のメッセージだけを残す形にしていなかった | 秘密情報が無いことは本 Check で確かめた。ユーザーの判断で、この振り返りの PR で Codex の最後のメッセージと Adjudication だけ（43 行）に置き換えた。全記録は `916969c` の履歴に残る |
| wave 6 の Codex が、`research.md` のモデル ID を見つけた（MEDIUM） | 9.3 は「段 4 のすべてのファイル」と言うが、`check:model-ids` は `specs/` を走査しない。ゲートの範囲と要件の範囲が合っていなかった | `research.md` は直した。同じ段の `gap-analysis.md:82` は残った（本 Check で発見し、この振り返りの PR で直した） |
| 8.2 の 1 回目のオフラインの実行が失われた | 結果を端末だけに出しており、ネットワークが戻ったあとで読めなかった | 結果をファイルに書くスクリプトに直し、ユーザーが切断して走らせた |
| マージのあとも `AGENTS.md` と steering が「PR は未作成」のまま | 「Current state」をマージ前の ship で書く。段 3 も同じで、別の PR（#12）で直した | この振り返りの PR で直した（段 3 と同じ形） |

## Assessment

計画どおり実装できた。合格条件の 2 つ、Ollama の `json_schema` のリスク、NFR、オフラインで決定的に動くことはすべて確かめられ、
要件のカバレッジは 100%。PR #13 は必須の CI に通ってマージされた。

段 3 の 3 つの予防策（手動の確認の前提のスクリプト、生き残りの分類、タスクごとの実測の数値）は 3 つとも効いた。
課題は成果物の合否ではなく、進め方の 4 点:

1. テスト名や受け入れ基準の主張を、テストのケースが縛っていなかったこと（wave 1・2 の NO-GO。段 3 の F3 と同じ種類）
2. 前の段階のレビューの指摘が、次の段階に引き継がれなかったこと（tasks の analyze）
3. レビューの成果物の扱い（記録をレビューのあとで書く、Codex の全記録をそのまま保存する）
4. 要件の範囲より狭いゲートに頼ったこと（9.3 と `check:model-ids`。1 か所が残っている）
