---
name: manual-check-proves-its-precondition
description: ネットワークの切断や Ollama の停止など、人が環境を変えて行う確認で、前提が成り立ったことを同じ記録に残し、成り立たないときは本体を走らせないスクリプトにする手順。
metadata:
  type: project
---

# 手動の確認は、前提を自分で確かめてから走る

- **Problem**: 人が環境を変えて行う確認（ネットワークを切る、Ollama を止める）は、前提が成り立ったかを申告に頼りがちである。
  申告が誤っていると、「切断中でも合格」「停止中は失敗」という結論が、前提の成り立たない実行から導かれる。段 1〜3 で
  毎回起きた:
  - 段 2: 貼られた出力に、切断の証拠の行がなかった。
  - 段 3 のタスク 7: アプリを終了しても `ollama serve` が残り、「停止中」の hello が終了コード 0 になった。
  - 段 3 のタスク 10.2: 1 回目の「切断中」の実行で、`ping 1.1.1.1` が応答していた。
- **Solution**: 確認をスクリプトにし、本体の前に**前提を確かめる行**を置く。その出力も、本体の結果と同じファイルに残す。
  前提が成り立たないときは、本体を走らせずに止まる。依頼の文には、成功のときに出る行（`script exit=0`、`verify exit=0`）を
  書いておく。
- **Implementation**:
  1. 前提を、成り立たないと失敗するコマンドで表す。切断なら `ping -c 1 -t 3 1.1.1.1` と `host -W 3 github.com`。
     停止なら `lsof -nP -iTCP:11434 -sTCP:LISTEN` と `pgrep -fl -i ollama`。
  2. 前提が成り立たないときは、本体を走らせない（`exit 3`）。「ABORT: …」の 1 行を残す。
  3. 本体の終了コードは、シェルに依存しない方法で取る。パイプの途中の値（`PIPESTATUS`）は bash にしかなく、zsh では
     未定義になる。本体の出力はいったんファイルに書き、`$?` を取ってから grep する。
  4. 日時、HEAD、関係する環境変数の**数**（値は出さない）、前提の確認、本体の要約、`git status --porcelain` を 1 つのログに書く。
     ログはスクラッチに置き、research.md には抜粋を「どのファイルを合わせ、何を省いたか」とともに写す。
  5. スクリプトはまず自分の環境で、前提が成り立たない側を走らせ、止まることを確かめる。
  6. ユーザーに依頼するときは、`bash <絶対パス>` の形で渡す。終わったらログを読み、前提の行を最初に確かめる。

  ```bash
  ( ping -c 1 -t 3 1.1.1.1; ping_rc=$?
    [ "$ping_rc" -eq 0 ] && { echo "ABORT: network is still up"; exit 3; }
    mise run verify > "$RAW" 2>&1; verify_rc=$?
    grep -E 'Test Files|Tests |passed' "$RAW"; echo "verify exit=$verify_rc"
  ) > "$OUT" 2>&1
  ```

- **Benefits**: 前提の成り立たない実行が、証拠として残らなくなる。ログを読む側は、申告でなく出力の行で判断できる。
  レビューの「前提の証拠がない」という指摘を、先回りして防げる。
- **Evidence**: 段 3 の 10.2（`specs/003-streaming-ui/research.md` R-4）。1 回目は `ping` が応答していたので採用しなかった。
  前提を確かめるスクリプトに直すと、ネットワークがつながっている状態では `ABORT` で止まり、切断した状態では
  `No route to host` の行と `verify exit=0` が同じログに残った。タスク 7（R-5）の Ollama の停止も、`lsof` と `pgrep` が空で
  あることを確かめてから取り直した。
- **Evidence（004-structured-output）**: 最初からこの形で依頼した。タスク 5（`specs/004-structured-output/research.md` R-1）では、
  (b) のスクリプトを Ollama の起動中に走らせて `ABORT: ollama process still running`（終了コード 3）、(a) を空のモデル一覧で
  走らせて `ABORT` になることを確かめてから本体を走らせ、前提の成り立たない実行は 0 回だった。タスク 8.2（R-4）では、
  1 回目の切断の実行で結果を端末にしか出しておらず、ネットワークが戻ったあとで読めなかった。結果をファイルに書く形に
  直してから取り直した（手順 4 の「1 つのログに書く」を、ユーザーが走らせる版でも守る）。
- **Evidence（005-tools-and-approval）**: タスク 5（`specs/005-tools-and-approval/research.md` R-1 (c)）で、`pgrep -x ollama` が空で curl が終了コード 7 になる前提の行を残してから、停止時の案内（7 秒、終了コード 1）を取った。タスク 8.2 では、ネットワークを切る代わりに `sandbox-exec` で外向きの通信を拒否し、プローブ（外は TLS まで、中は `EPERM`）を前提の行にした（[[offline-verify-with-sandbox-exec]]）。同じタスク 5 で、正常の筋書きに加えて入力の終わり（Ctrl-D）を試したことで、ユニットテストが見逃したクラッシュが見つかった（[[005-tools-and-approval-2026-12-04]] 事故 3）。
- **Evidence（006-provider-abstraction）**: タスク 8.1（`specs/006-provider-abstraction/research.md` R-1）。`--preflight` で前提 4/4（`.env.local` が無い、シェルに `AI_PROVIDER`・`AI_MODEL` が無い、Ollama がモデルを持つ、ポート 3000 が空く）を先に確かめた。最初の実行はユーザーが手順に慣れるためにステップ 1 で `ABORT` し、2 回目を記録にした。ステップ 4 で、コードから推論しただけだった「`.env.local` の値が `register` に届く」を閉じた。チェックファイルの期待の文にモデル ID を書いたため、結果のブロックの写しが 9.3 に反した（[[006-provider-abstraction-2026-12-05]] 事故 1）。期待の文には `<allowlist の ollama の ID>` のように書く。
- **Caveats**: 前提の確認は、本体が依存する経路と同じものを見る。DNS だけが切れていても、IP で直接つながることがある。
  そのため `ping`（IP）と `host`（DNS）の両方を見る。スクリプトが前提を確かめても、人が実行の途中で環境を戻せば
  意味がない。ログの時刻と、前提の行の順を見る。
- Related: [[prove-gates-by-breaking-their-value]] [[003-streaming-ui-2026-11-29]] [[002-llm-call-basics-2026-11-28]]
