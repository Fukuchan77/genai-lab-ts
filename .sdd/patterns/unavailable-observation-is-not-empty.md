---
name: unavailable-observation-is-not-empty
description: テストが OS の状態（ps など）を観測する補助は、観測できないとき空の値でなく「使えない」を返し、テストは理由つきで skip する。制限された環境の最終の確認でだけ見つかる。
metadata:
  type: project
---

# 観測できないことを、空の結果にしない

- **Problem**: 子プロセスのテストが `ps -o stat=` で「止めたあと、回収されていないプロセスの状態が `Z` で始まる」ことを確かめた。
  ネットワークを拒否した `sandbox-exec` の中では `/bin/ps` を起動できず（`EPERM`）、補助は起動の失敗を空の標準出力にして、
  テストは `expected '' to match /^Z/` で赤になった。原因は遮断でなく観測の失敗だが、失敗の文からは区別できない。
  ワーカーの gate は外向きを拒否しておらず、最終の確認 (a)（`sandbox-exec` の verify）で初めて見つかった（007 wave 10）。
- **Solution**: 観測の補助は、起動の失敗を **`{ available: false, spawnError }`** として返し、成功の `{ available: true, state }` と型で分ける。
  テストは `available` が偽なら、片付け（`stop()`）をしてから、理由つきで `context.skip` する。通常の環境では同じ主張を、元のとおり
  検査する。
- **Implementation**:
  1. 観測の補助（`readProcessState(pid, psPath?)`）に、起動の失敗の分岐を 1 つ置く。`psPath` を引数にして、存在しない道具で再現する。
  2. 補助自体のテストを足す（4 件）。道具が要るテストは、道具が使えなければ理由つきで skip する。
  3. PROVE: 起動の失敗を返す行を消す変異（2 件が赤）。テストの `available` のガードを外し、`sandbox-exec` の中で走らせる（赤に戻る）。
  4. skip を許容するときは、skip の件数と名前を最終の記録に書き、「同じ件数」を「総数が同じ、skip は N 件」に直す。ユーザーの裁定を記録する。
- **Benefits**: 制限された環境で、環境の失敗と主張の失敗が区別できる。通常の環境の検査は弱めない（`^Z` と `SIGKILL` を検査したまま）。
- **Evidence**: 007 c63f174（RED `readProcessState is not a function` 4 件。`sandbox-exec` verify exit 0、1643 passed / 3 skipped。通常は
  1646 passed）。`tests/unit/helpers/sandbox.ts`、`tests/unit/model-startup.test.ts`。research R-4 (a)。
- **Caveats**: skip は、その環境で主張を検査していないことを意味する。skip の理由は 1 行で、何が観測できなかったかを書く。
- Related: [[offline-verify-with-sandbox-exec]]、[[process-tests-observe-state-not-assume-it]]、[[007-testing-and-simple-evals-2026-12-06]]
