---
name: offline-verify-with-sandbox-exec
description: macOS の sandbox-exec で外向きの通信だけを拒否し、verify がオフラインでも同じ合否になることを、ネットワークを切らずに再現できる形で確かめる手順。
metadata:
  type: project
---

# sandbox-exec で外向きの通信を拒否して、オフラインの合否を確かめる

- **Problem**: 「verify はオフラインで同じ合否」（段 4 の 7.7、段 5 の 10.10）を確かめるには、ネットワークを手で切る必要があった。
  段 4 では、切断中の結果を端末にだけ出したため 1 回目の結果が失われ、ユーザーにもう一度切ってもらった。手で切る方法は再現が
  難しく、エージェントだけでは走らせられない。
- **Solution**: `sandbox-exec` のプロファイルで `network-outbound` を拒否し、`localhost` と Unix ソケットだけを許す。同じコマンドを
  サンドボックスの外と中で走らせ、合否と件数を比べる。遮断が効いていることは、外向きの `fetch` の結果（外では接続できる、中では
  `EPERM`）で先に確かめる（[[manual-check-proves-its-precondition]]）。
- **Implementation**:

  ```
  ; deny-net.sb
  (version 1)
  (allow default)
  (deny network-outbound)
  (allow network-outbound (remote ip "localhost:*"))
  (allow network-outbound (remote unix-socket))
  ```

  ```bash
  # API-key-like variables are removed from both runs; values are never printed
  KEYS=(); while IFS= read -r k; do [ -n "$k" ] && KEYS+=("$k"); done \
    < <(env | cut -d= -f1 | grep -E '(_API_KEY|API_KEY$|_TOKEN$|_SECRET$)' || true)
  UNSET=(); for k in ${KEYS[@]+"${KEYS[@]}"}; do UNSET+=(-u "$k"); done
  probe="fetch('https://1.1.1.1',{signal:AbortSignal.timeout(5000)}).then(r=>console.log('ONLINE',r.status),e=>console.log('BLOCKED',e.cause?.code??e.name))"
  node -e "$probe"                                   # outside: reaches TLS
  sandbox-exec -f deny-net.sb node -e "$probe"       # inside: EPERM, otherwise ABORT
  env ${UNSET[@]+"${UNSET[@]}"} mise run verify > online.log 2>&1; echo "online exit $?"
  sandbox-exec -f deny-net.sb env ${UNSET[@]+"${UNSET[@]}"} mise run verify > offline.log 2>&1; echo "offline exit $?"
  ```

  - 結果はファイルに書き、終了コード・テストの件数・`@smoke` の件数を両方のログから写す。
  - `localhost` を許すのは、Playwright が起こすローカルのサーバー（このリポジトリではポート 3100）に届くようにするため。
- **Benefits**: エージェントだけで、何度でも同じ条件で走らせられる。プローブで遮断を先に確かめるので、「切ったつもりで
  切れていない」実行を証拠に使わない。API キーを外すことも同じスクリプトに入る。
- **Limits**: 止めるのはプロセスが自分で開く外向きの接続だけ。DNS の名前解決は Unix ソケット経由で `mDNSResponder` が行うので、
  名前は引ける。ネットワークそのものを切った状態とは同じではない。`sandbox-exec` は macOS のもので、非推奨の表示がある。
  Linux の CI では `unshare -n` などの別の方法になる。
- **Evidence（005-tools-and-approval）**: タスク 8.2（`specs/005-tools-and-approval/research.md` R-4 (a)）。外では TLS の段階まで
  届き（`UNABLE_TO_GET_ISSUER_CERT_LOCALLY`）、中では `EPERM`。どちらの verify も終了コード 0、23 秒、1123 件、`@smoke` 2 本。
- **Evidence（006-provider-abstraction）**: タスク 8.3（`specs/006-provider-abstraction/research.md` R-4 (a)）。プローブは外で `ONLINE 200`、
  中で `BLOCKED EPERM`。どちらの verify も終了コード 0（26 秒・24 秒）、35 files・1416 tests、`@smoke` 2 本。学習者の不正な値と
  `changeme` のキーを置いた (b) も同じ合否。記録する Node の版は `mise run runtime` の出力から取る（プローブを mise の外のシェルの
  `node` で走らせ、その版を書いたのを wave 10 の Codex が指摘した）。
- **Evidence（007-testing-and-simple-evals）**: タスク 8.3（`specs/007-testing-and-simple-evals/research.md` R-4 (a)）。1 回目の `sandbox-exec` の verify は終了コード 1 で、`/bin/ps` が `EPERM` で起動できず、`model-startup.test.ts` の 1 件が赤だった。ワーカーの gate は外向きを拒否しておらず、最終の確認で初めて見つかった。補助が「使えない」を返し、理由つきで skip する形に直し（c63f174）、取り直しは終了コード 0、1643 passed / 3 skipped（通常は 1646 passed）。「同じ件数」は総数が同じで skip 3 件、とユーザーが裁定した（[[unavailable-observation-is-not-empty]]）。
- Related: [[manual-check-proves-its-precondition]], [[004-structured-output-2026-11-29]]
