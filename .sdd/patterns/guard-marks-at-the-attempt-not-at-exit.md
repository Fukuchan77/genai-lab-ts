---
name: guard-marks-at-the-attempt-not-at-exit
description: 子プロセスの禁止事項（ネットワークへの接続など）を検出する遮断は、終了時でなく試みの時点で印を残す。時間切れやシグナルで止められる子ほど、遮断が必要だから。
metadata:
  type: project
---

# 遮断の印は、試みの時点で書く

- **Problem**: 手動スクリプトを子プロセスとして起こすテストは、子が接続を試みたらテストを落としたい。最初の設計は、preload が接続を
  拒否し、**終了時に**違反の行を書くものだった。接続を試した後にシグナルで止められた子（時間切れ）は終了時の処理を走らせられず、
  違反の行が出ないので、テストは緑のままだった。遮断が最も要るのは、止められる子である（007 wave 1 の ship が NO-GO）。
- **Solution**: 印（標準エラーの 1 行、またはファイル）を、拒否する関数の中で、試みの**その場で**書く。終了時の集計に頼らない。
  読む側は、子の終了の理由（正常、シグナル、時間切れ）によらず、印を探す。
- **Implementation**:
  1. 遮断（`fetch`・`connect` の差し替え）の中で、拒否の前に印を同期で書く。出力が途中で切れた行（改行で終わらない）でも
     読めるよう、印の前に改行を 1 つ置く。
  2. 拒否のあと、子が握りつぶしても、終了コードを固有の値（007 は 97）にして、印と別の経路でも違反を示す。
  3. 子の起動の補助（`runScriptTask`・`runGuardedNode`）が、`NODE_OPTIONS` に preload を**必ず**付ける。テストは補助を使い、
     裸の起動を走査で禁じる。
  4. PROVE: 印を終了時に書く変異（子を時間切れで止めるテストが赤）、先頭の改行を外す変異（途中で切れた行のテストが赤）、
     終了コードを外す変異、`NODE_OPTIONS` を継承しない変異。3 秒遅れの子でも空振りしないことを確かめる。
- **Benefits**: 止められた子の違反を見逃さない。印が試みの時点で出るので、遮断の PROVE を遅延の変異でも行える。
- **Evidence**: 007 の cc9a3e0（RED `expected [] to deeply equal [ Array(1) ]`、並列の繰り返し 20 回で失敗 0）。
  `tests/unit/helpers/child-network-guard.mjs`、`tests/unit/child-network-guard.test.ts`。
- **Caveats**: 印の出力先が子の標準エラーなら、子が標準エラーを閉じる場合は読めない。007 の範囲は手動スクリプトで、これは起きない。
- Related: [[process-tests-observe-state-not-assume-it]]、[[offline-verify-with-sandbox-exec]]、[[007-testing-and-simple-evals-2026-12-06]]
