# Act Phase — 003-streaming-ui

PDCA Act: Check の結果から学びを整理し、再利用できるパターンと防止策にする。
入力は [check.md](check.md)。作成日 2026-11-29。

## Check Phase Summary

要件 10 件・受け入れ基準 72 件をすべて満たした。`mise run gate` はユニット 628/628 と `@smoke` 2/2、`e2e:all` は 22/22 で、
切断した状態でも同じ合否だった。plan の R1〜R3（`request.signal` の発火、Ollama の部品の往復、Tailwind の生成）は実機で成り立った。
課題は進め方の 3 点:

- 手動の確認の前提を確かめないまま実行したこと（2 回）
- 変異の確認の完了条件が生き残りを扱わなかったこと（wave 6 の NO-GO）
- NFR の数値を各タスクで残さなかったこと

## Outcome

**Success**（進め方の課題 3 件つき）。段 3 の合格条件は満たし、PR #11 はマージできる状態にある。

段 2 の Prevention のうち、次の 2 つは段 3 で効いた:

- **脅威モデルの 1 行**: plan に書いた（plan「Error Handling」の 2.8・6.4・6.5 の行）。漏えいの検査は、段 2 のような
  往復の膨張を起こさなかった。
- **手動の証拠に出力の行を残す**: これを守ったので、10.2 で前提の成り立たない実行に気づけた。

## Success Pattern OR Mistake Record

### If successful — Pattern

- **Problem**: 人が環境を変えて行う確認（切断、Ollama の停止）は、前提が成り立ったかを申告に頼りがちで、段 1〜3 で毎回
  証拠が弱かった。
- **Solution**: 確認をスクリプトにし、本体の前に前提を確かめる行を置く。前提が成り立たなければ本体を走らせない。前提の出力は、
  本体の結果と同じログに残す。
- **Implementation**: 前提は `ping`/`host`、`lsof`/`pgrep` で確かめ、成り立たなければ `exit 3` で止める。終了コードは
  シェルに依存しない方法で取る（`PIPESTATUS` を使わない）。スクリプトは、まず自分で前提が成り立たない側を走らせて確かめる。
- **Benefits**: 前提の成り立たない実行が、証拠として残らない。レビューが申告でなく出力の行で判断できる。
- **Evidence**: research.md R-4。1 回目は `ping` が応答しており、採用しなかった。直したスクリプトは、つながった状態では `ABORT` で
  止まった。切断した状態では `No route to host` と `verify exit=0` が同じログに残った。R-5 の Ollama の停止も同じ形で取り直した。
- Saved to: `.sdd/patterns/manual-check-proves-its-precondition.md`（新規）。`.sdd/patterns/prove-gates-by-breaking-their-value.md` に
  手順 8（生き残りの分類）と段 3 の Evidence を追記。

### If challenged — Mistake Record

- **What happened**: (1) 10.1 の完了条件「壊したすべての箇所で失敗」を満たさないまま `[x]` にし、wave 6 の ship が NO-GO になった。
  ユーザーの判断で F3 に (f-5) を足し、10.1 をやり直した。(2) `@smoke` の秒数とユニットの 1 秒以内を、どのタスクも数値で
  報告せず、10.2 で初めて計測した。
- **Root cause**: (1) 変異の確認では、等価な変異と二重の防御は生き残って正しい。完了条件は、生き残りの分類を求めていなかった。
  ADR-11 の主張（前方一致）をテストが縛っていないことは、上げるべき種類だったが、実装者がその場で判断した。
  (2) `/sdd-ship` の検査項目が NFR の数値を求めていない。
- **Impact**: チェックポイントの差し戻しが 1 回、10.1 の再実行が 1 回。NFR は最後の 1 回の計測に頼った。成果物の欠陥はない。
- **Prevention**:
  - 変異の確認の完了条件に「生き残りを (a) テストで閉じる (b) 等価・二重の防御として記録 (c) 上げる、に分ける」を入れる。
  - 時間の目安があるタスクは、Implementation Notes に計測した数値を 1 行で書く。
- Saved to: `.sdd/mistakes/003-streaming-ui-2026-11-29.md`

## Learnings → Rules Mapping

| Learning | Candidate rule / steering update |
|----------|----------------------------------|
| 手動の確認は前提を自分で確かめてから走る（段 1〜3 で 3 回目） | パターンとして保存した（済）。3 段続けて起きたので、`sdd-impl` か `test-strategy` に「手動の確認はスクリプトにし、前提の確認と `ABORT` を入れる」を足す候補。グローバルの skill の変更なので、ユーザーの承認が要る |
| 変異の確認の生き残りは 3 つに分ける | PROVE パターンの手順 8 に追記した（済）。`tdd-workflow.md` Phase 3.5 と `/sdd-tasks` の完了条件の書き方に入れる候補（ユーザーの承認が要る） |
| NFR の数値は各タスクで残す | `/sdd-ship` Step 3 の「機械的な指摘」に「時間の目安のあるタスクに計測の行がない」を足す候補（ユーザーの承認が要る） |
| 1 秒の NFR はテストの `timeout` で強制できる | 段 4 以降のテストの規約の候補。`.sdd/steering/tech.md` の Testing に 1 行足すかを段 4 の plan で決める |
| 並行のワーカーで E2E のポートが衝突する（3100） | `/sdd-fleet` で E2E を持つタスクを並べるときは、`--max-parallel` を絞るか、ワーカーごとにポートを変える。根拠は 1 件なので、まず記録に留める |
| E2E の補助が React の内部（`__reactProps$`）を合図にした | テストの合図は公開の振る舞い（`defaultPrevented` など）にする。根拠は 1 件で、Codex が見つけた。記録に留める |
| プロバイダーが決める値（`error.name`）をラボの値として記録しかけた | 段 6（プロバイダーの切り替え）の plan で、ログや応答に出す値の出どころを表にする候補 |
| Codex が環境変数の不足で使えなかった | フォールバックは機能した。PR の前に Codex の設定（`ICA_OPENAI_API_KEY`）を確かめる（ユーザーの環境の操作） |

## Process Improvements

- **手動の確認は、依頼の前にスクリプトを作る**: 段 4 以降で Ollama や切断が関わる確認は、最初からパターンの形で渡す。
  依頼の文に、成功のときに出る行を書く。
- **変異の確認では、生き残りを見つけた時点で分類する**: (c) に当たるものは `[x]` の前にユーザーに上げる。
- **NFR の数値は、緑と一緒に書く**: 「緑」だけで報告しない。
- **E2E を持つタスクを `/sdd-fleet` で並べるときは並列数を絞る**: ポートの衝突と負荷による時間切れを避ける。

## Next Actions

優先度の高い順。担当はユーザー（判断・操作が必要なもの）と Claude（ファイルの編集）に分ける。

1. **【ユーザー】PR #11 の CI（必須の `verify`）を確かめ、レビューしてマージする**。`verify-node27` の E2E の失敗は既知
   （`docs/node27/`）。
2. **【Claude・マージ前か段 4】`AGENTS.md` の "Current state" を直す**。今は「no pull request exists」とあり、PR #11 と合わない。
   マージ後なら段 3 を complete にする。
3. **【ユーザー】Learnings → Rules の候補を判断する**: 手動の確認のスクリプト化（3 段で再発）、生き残りの分類、ship の NFR の検査。
   段 2 からの候補（`/sdd-impl` Step 7 の手前の確認、`sdd-autopilot-state.sh` の警告）も未判断のまま残っている。
4. **【ユーザー】Codex の設定を戻す**（`ICA_OPENAI_API_KEY`）。段 4 のクロスファミリーのレビューの前に必要。
5. **【段 4 の plan】1 秒の NFR を `timeout` で強制する規約にするかを決める**。E2E を持つタスクの並列数も plan で決める。
6. **【週次】`ai` と `@ai-sdk/react` は同じ更新で上げる**（ADR-1）。
