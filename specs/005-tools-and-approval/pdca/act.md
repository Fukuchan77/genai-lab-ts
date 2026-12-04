# Act Phase — 005-tools-and-approval

PDCA Act: Check の結果から学びを整理し、再利用できるパターンと防止策にする。
入力は [check.md](check.md)。作成日 2026-12-04。

## Check Phase Summary

要件 12 件・受け入れ基準 93 件をすべてタスクとテストに結びつけ、`mise run gate` はユニット 1123/1123（タスク 8.2 の時点。振り返りの follow-up のあとは 30 ファイル・1130/1130（Codex のレビューの対照を含む））と `@smoke` 2/2、`e2e:all` は
22/22 で、外向きの通信を拒否した状態でも同じ合否だった。変異 279 件の (c) は最終で 0 件、NFR はモックだけの最遅 102.8 ms、
Ollama 停止時の案内 7 秒で目標を下回った。PR #17 は必須の CI に通っている（作成日の時点で未マージ）。
課題は進め方の 4 点で、成果物の欠陥はすべてマージ前に直った:

- タスクをまたぐ主張の PROVE が最後の 8.1 まで無く、wave 7 が NO-GO になったこと
- 等価の判断を契約でなく現状の呼び出しから行い、Codex が 7 件を差し戻したこと
- I/O の偽物が本物の reject を真似ず、Ctrl-D のクラッシュが手動の確認でしか見つからなかったこと
- Codex の全記録の保存が wave 2・3 で再発したこと（段 4 の事故 3）

## Outcome

**Success**（進め方の課題 4 件つき。成果物の残りは無い。(d) 3 件と LOW 1 件は振り返りで閉じた）。

段 4 の Prevention の効き目:

- **前の段階のレビューを analyze の入力に入れる**: 効いた。tasks の analyze は plan のレビュー 4 本を読み、HIGH は 0 件。
  MEDIUM 2 件（5.9 のステップ数の読み方、steering の例のパス）は実装の前に直った。
- **漏えいの検査の形を引き継ぐ**: 効いた。10.8 に入れ、wave 5 の MEDIUM（`retries-exhausted` の結果）もこの形で閉じた。
- **ゲートの範囲と要件の範囲を並べ、外は grep する**: 効いた。本 Check で `specs/005-tools-and-approval/` と `.sdd/steering/` を
  grep し、モデル ID は 0 件。走査の `readdirSync` と `git ls-files` の比較も ADR-9 で決めた（段 4 の Next Actions 5）。
- **Codex の最後のメッセージだけを保存する**: 効かなかった。手順に入らず、wave 2・3 で再発した（事故 4）。
- **記録を書いてからレビューを呼ぶ**: 一部効いた。wave 4 は指摘なし、wave 5 の指摘はテストの中身だった。一方、wave 6 では R-1 の
  記録の追記（pull の行の伏せ字、天井との比較）が、wave 7 では R-3 の分類の根拠が指摘された。

plan の段階の Codex のレビュー（3 回）は、とくに効いた。HIGH（exact-object の引数型）と MEDIUM（承認の往復を静的な検査でしか
確かめない）を設計の段階で直したので、`runAgentSession` を振る舞いでテストでき、4.3 の修正も 3 件のテストで済んだ。

## Success Pattern OR Mistake Record

### If successful — Pattern

- **Problem**: 「verify はオフラインで同じ合否」を確かめるのに、ネットワークを手で切る必要があった。段 4 では切断中の結果を
  失い、ユーザーにもう一度切ってもらった。エージェントだけでは再現できない。
- **Solution**: macOS の `sandbox-exec` で `network-outbound` を拒否し、`localhost` と Unix ソケットだけを許す。外と中で同じ
  `mise run verify` を走らせて比べる。遮断はプローブ（外は TLS まで、中は `EPERM`）で先に確かめる。
- **Implementation**: パターンのファイルにプロファイルとスクリプトを置いた。API キーに見える変数は `env -u` で両方の実行から外し、
  結果はファイルに書く。
- **Benefits**: エージェントだけで何度でも走らせられる。前提の確認と本体が 1 つのスクリプトに入る。
- **Evidence**: タスク 8.2（research.md R-4 (a)）。どちらも終了コード 0、23 秒、1123 件、`@smoke` 2 本。限界（DNS は引ける）も
  記録した。
- Saved to: `.sdd/patterns/offline-verify-with-sandbox-exec.md`（新規）。`.sdd/patterns/prove-gates-by-breaking-their-value.md` に
  手順 10（等価は契約で判断する）・手順 11（タスクをまたぐ主張）と段 5 の Evidence を、`manual-check-proves-its-precondition.md` と
  `leak-check-inspects-the-whole-error.md` に段 5 の Evidence を追記。

### If challenged — Mistake Record

- **What happened**: (1) wave 7 の ship が、8.1 の変異の (c) 15 件で NO-GO になった（C-1 は `resume` の決定の安全の主張）。
  (2) 8.1 の (b) のうち 7 件を Codex が根拠不足とし、3 件は契約そのものが無かった。(3) Ctrl-D でスクリプトがクラッシュし、
  手動の確認で初めて見つかった。(4) wave 2・3 の Codex のレビューのファイルが全記録（16,172 行・22,771 行）のままコミットされた。
- **Root cause**: (1) PROVE をタスクの境界の中だけで行い、全体の変異は最後の 1 回だった。(2) 等価を今の呼び出し側と今の木で
  判断し、spec・ADR の契約の文と並べなかった。(3) 注入した偽の `ask` が文字列を返すだけで、本物の reject の形を一覧にしなかった。
  (4) 段 4 の予防策が「候補」に留まり、手順にもゲートにもならなかった。
- **Impact**: Convergence のタスク 4 つ（テスト 28 件）とタスク 4.3。ship のレビュー 2 回目。成果物はすべてマージ前に直った。
  wave 2・3 のレビューのファイルは、憲章 原則 11（過去のラウンドを上書きしない）に従い全記録のまま残す。
- **Prevention**:
  - `/sdd-tasks` で、タスクをまたぐ主張を書き出して後のタスクの PROVE に割り当てる。変異はコードのウェーブごとに小さく入れる。
  - (b) と書く前に契約の文を引用する。無ければ (d) としてユーザーに上げる。
  - 依存を注入する関数は、plan の Error Handling に依存ごとの失敗の形を書き、偽物に再現させる。手動の確認には入力の終わりを入れる。
  - レビューのファイルの大きさをゲートにするか、`codex-review` skill の保存の手順を変える（ユーザーの判断）。
- Saved to: `.sdd/mistakes/005-tools-and-approval-2026-12-04.md`

## Learnings → Rules Mapping

| Learning | Candidate rule / steering update |
|----------|----------------------------------|
| タスクをまたぐ主張の PROVE が抜ける（wave 7 の NO-GO） | PROVE パターンの手順 11 に追記した（済）。`/sdd-tasks` の完了条件の書き方に「またぐ主張は後のタスクへ」を足す候補（グローバルの skill の変更なので、ユーザーの承認が要る） |
| 全体の変異が最後の 1 回だけ | 段 6 の tasks で、コードのウェーブごとに小さな変異のタスクを置く（段のタスクの設計なので、段 6 の `/sdd-tasks` で決める） |
| 等価は契約の文で判断する | PROVE パターンの手順 10 に追記した（済） |
| I/O の偽物は本物の失敗の形を再現する | 根拠は 1 件（4.3）。記録に留める。段 6 のプロバイダの選択（環境変数の読み込み）と段 7 以降の I/O で再び要るかを見る。`.sdd/steering/tech.md` の Testing に 1 行足す候補 |
| 手動の確認に入力の終わりを入れる | `manual-check-proves-its-precondition` の Evidence に追記した（済） |
| sandbox-exec でオフラインを確かめる | パターンとして保存した（済）。段 6 以降の最終の確認（8.2 に当たるタスク）で使う |
| Codex の全記録の保存が再発（段 4・段 5 で 2 回） | `.sdd/reviews/*.md` の行数の上限を検査するテスト、または `codex-review` skill の保存の手順の変更（どちらもユーザーの判断）。候補に留まった予防策は次の段の spec の「前の段の振り返り」に書く |
| plan の段階のクロスファミリーのレビューが設計の欠陥を早く捕まえた | 段 4 から続く運用（plan の Codex を MEDIUM が無くなるまで 3 回まで）。根拠は十分なので、運用を続ける |
| 学習者向けの例が、段が教える安全の原則に反していた（wave 7 の HIGH） | 解説の例は、その段の憲章の原則（承認、上限）に照らしてから書く。段 6 以降の解説のタスクの完了条件に 1 行足す候補 |
| マージのあとも「Current state」が古い（段 3・4 で 2 回） | 段 5 も同じ。PR #17 のマージのあとで、`AGENTS.md` の Current state と steering を直す（Next Actions 2） |

## Process Improvements

- **主張の一覧をタスクの外まで広げる**: `/sdd-tasks` で、2 つ以上のタスクが触る主張を書き出す。
- **変異をウェーブごとに入れる**: 最後の 1 回にまとめず、触ったファイルだけに数十件。(c) を次のウェーブの前に閉じる。
- **(b) には契約の文を添える**: 引用できなければ (d)。
- **偽物には失敗の形を持たせる**: 依存の reject の `code` を plan に書き、テストの偽物に 1 つずつ再現させる。
- **振り返りの予防策を、次の段の入力にする**: 段 5 の spec の冒頭には段 4 の Next Actions 5・6 が入り、どちらも効いた。
  「候補」に留まったもの（Codex の保存の形）も同じ場所に書く。

## Next Actions

優先度の高い順。担当はユーザー（判断・操作が必要なもの）と Claude（ファイルの編集）に分ける。

1. **【済み（ユーザーの判断）】wave 2・3 のレビューのファイルは全記録のまま残す**。いったん最後のメッセージだけに置き換えた
   （`2e06f66`）が、振り返りの Codex のレビュー（HIGH）が憲章 原則 11「レビュー記録は 1 ラウンド 1 ファイルとし、過去のラウンドを
   上書きしない」に反すると指摘し、ユーザーの判断で元に戻した。段 4 の wave 6 のファイル（`main` で置き換え済み）も同じ規則に
   触れる。扱いは Next Actions 6 の判断に含める。今後は `codex exec -o` で最後のメッセージだけを最初から保存する（振り返りの
   レビューはこの形で取った）。
2. **【Claude、PR #17 のマージ後】`AGENTS.md` の Current state と steering（`structure.md`）を、段 5 をマージ済み
   （マージコミット）の状態に直す**。段 3・4 と同じ形。PR の番号（#17）はこの PR で先に書いた。
3. **【済み（ユーザーの指示で推奨案、この PR）】R-3 の (d) 3 件の契約を決めてテストで閉じた**: T8 は `add` が写しを返す（実装を変更）、
   S28 は `tests/unit/node-run-imports.test.ts` で型だけの相対 import の `.ts` も確かめる、A106 は `AgentConfigError` が配列を写す。
   spec.md Clarifications「Session 2026-12-04（振り返り）」と research.md R-3 に記録。
4. **【ユーザー】`guard-git` の stash 3 件を確かめる**: `stash@{0}` は 3.3 のワーカーの PROVE の壊れた状態（捨ててよいはず）、
   `stash@{1}` は gate の自己検査の fixture の作業、`stash@{2}` は段 2 の作業。どれも落としていない。
5. **【済み（ユーザーの判断、この PR）】`tests/unit/task-store.test.ts` の 4 つの `describe` に `{ timeout: 1000 }` を足した**
   （wave 7 の再レビューの LOW。d4b75f2 からあった）。PROVE は do.md「Reflection follow-up」。
6. **【ユーザー】Learnings → Rules の候補を判断する**: レビューのファイルの行数の検査、`/sdd-tasks` の「またぐ主張」、
   解説の例を憲章に照らす。段 2〜4 からの候補も未判断のまま残っている。
   2026-12-04（段 6 の前）にユーザーが次を決めた: レビューのファイルの行数の上限を `tests/unit/review-size.test.ts` で
   検査する（400 行。上限の導入前の全記録 8 件は憲章 原則 11 により名指しで除く）。`.sdd/steering/tech.md` の Testing に、
   モックだけのテストの `{ timeout: 1000 }`、エラー全体の `toEqual` による漏えいの検査、偽物が本物の失敗の形を再現すること、
   の 3 行を足した。マージ後の Current state の更新は `/sdd-reflect` の PR に含める（`AGENTS.md` の Process）。
   `/sdd-tasks` の「またぐ主張」と解説の例を憲章に照らす件は未判断のまま。
7. **【段 6 の spec】段 5 の予防策を入力に入れる**: ウェーブごとの変異、依存の失敗の形、`offline-verify-with-sandbox-exec` の
   最終の確認、Codex の保存の形。
8. **【週次】`ai` と `@ai-sdk/react` は同じ更新で上げる**（段 3 の ADR-1）。

段 4 の Next Actions の状況: 1〜3 は段 4 の振り返りの PR で済み。5（ゲートの範囲）は段 5 の ADR-9 と本 Check の grep で、
6（漏えいの検査の引き継ぎ）は 10.8 で済み。4（Rules の候補）は判断の記録が無く、上の 6 に引き継ぐ。
