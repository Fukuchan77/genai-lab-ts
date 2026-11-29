# Check Phase — 003-streaming-ui

PDCA Check: 実装の結果（[do.md](do.md)）を、計画（[plan.md](../plan.md) の NFR と Risks、[tasks.md](../tasks.md) の完了条件）と比べる。
`/sdd-reflect` が作成。作成日 2026-11-29。PR は [#11](https://github.com/Fukuchan77/genai-lab-ts/pull/11)（HEAD `13f6dd7`、未マージ）。

## Expectations vs. Results

| Expectation (from plan) | Result (from do) | Status |
|-------------------------|------------------|--------|
| 段 3 の合格条件: トークン単位で表示され、Stop で中断される（E2E `@smoke`） | `chat-streaming.smoke.spec.ts` が緑。`installStreamingChat` で 1 片ずつ流し、Stop のあとに文字が増えないことと `wasAborted()` を確かめる | ✅ |
| R1 `request.signal` が `next dev` で発火する | R-5: 送信の 2.5 秒後に Stop すると、Ollama のログでもそのリクエストが 2.47 秒で終わった（完走は 8.8〜9.5 秒） | ✅ |
| R2 Ollama のテキスト部品に余分な項目が付いても往復できる | R-5: 2 ターン目と Regenerate がどちらも 200。Clarifications への追記はなし | ✅ |
| R3 Tailwind の CSS が `next dev` で生成される | R-6: `.min-h-screen` の規則が生成される。R-5: 送信ボタンの計算値が一致 | ✅ |
| R4 `@smoke` の 1 本が 10 秒以内 | R-4: 740〜1000 ms。ただし初回の実行では計測しておらず、10.2 で初めて数値を記録した | ⚠️ |
| R5 / NFR 段 3 のユニットテストが 1 件 1 秒以内 | R-4: verify の中の最遅は 414 ms（`chat-contract.test.ts`）。3 ファイルは `timeout: 1000` で縛られるが、`chat-contract.test.ts` の子プロセスのグループは 120 秒 | ✅（強制は一部） |
| verify はオフラインで同じ合否（8.8） | R-4: 切断時（`ping: No route to host`）も終了コード 0、628 件、`@smoke` 2 本 | ✅ |
| 非空虚（8.10）: 壊したすべての箇所で対象のテストが失敗 | R-3: 103 回壊して 95 回失敗。8 回（5 か所）は緑のまま。F3 は wave 6 の判断で (f-5) を足して閉じ、残りは等価な変異か二重の防御として記録 | ⚠️（完了条件の文言どおりではない） |
| Ollama を verify・hook・CI から呼ばない（7.7） | 11434 番で何も待ち受けない状態で verify と `e2e:all` が緑。`chat-contract.test.ts` が `dev` と `e2e:all` の呼び出し元を検査 | ✅ |

## Test & Quality Outcomes

- Tests: ユニット 628/628（18 ファイル。段 2 の終わりは 323 件）、E2E `@smoke` 2/2、`e2e:all` 22/22。分岐カバレッジは測っていない。
- Lint/type checks: `mise run gate` 終了コード 0（Biome、`next typegen` + `tsc --noEmit`、`check:model-ids` 0 件、gitleaks 検出なし）。
  `mise run security` も問題なし（osv-scanner、`pnpm audit --audit-level=high`）。pre-push フックも 2 回とも緑。
- Performance vs. targets: `@smoke`（段 3）は 0.74〜1.0 秒（目標 10 秒）。ユニットの最遅は 0.41 秒（目標 1 秒）。verify 全体は約 15 秒。

## Requirements Coverage

- Covered: 要件 10/10、受け入れ基準 72/72（100%）。[traceability.md](../traceability.md) の Gaps は None。
- Gaps: なし。9.2〜9.5・9.8、10.5・10.7・10.8 は自動テストでなく `/sdd-ship` のレビューで照合した（plan のとおり）。

## Deviations from Design

- **ログの失敗の種類**: plan は `error.name` を記録するとしていたが、プロバイダーが書き換えられる値なので、型から決めた固定の語
  （`FAILURE_KINDS`）に変えた。wave 2 の Codex レビューで判明し、ユーザーの判断で plan・tasks・research を合わせた。
- **E2E のモックの補助**: `StreamingChatControl` に `requestCount()` を足した（plan のインターフェース表にない。6.2）。
- **ガードの配下のパス**: ADR-11 の「前方一致」は当初どのテストにも縛られていなかった（F3）。ユーザーの判断で自己検査 (f-5) を足した。
- **`explain()` を `src/` へ移すこと**（段 2 の Next Actions 5）: 検討の結果、hello に残した（ADR-9）。

## Issues Encountered

| Issue | Root cause | Resolution |
|-------|-----------|------------|
| ログの失敗の種類が `error.name` だった（wave 2、REQUEST_CHANGES） | プロバイダーが決める値を、ラボが決めた値として扱った | 型から固定の語を決める実装に変え、plan を同期（ユーザーの判断） |
| モックした `/api/chat` を通す側の検査がなかった（wave 1、MEDIUM） | ガードの自己検査を、拒む側だけで設計した | 正の対照 (f-4) を追加 |
| E2E のハイドレーションの待ちが React の内部のキー `__reactProps$` を読んでいた（wave 3、LOW） | 公開の振る舞いでなく実装の内部を合図にした | キャンセルできる `submit` を送り、`defaultPrevented` を待つ形に変更 |
| 並行するワーカーの間で 3100 番のポートが衝突（wave 3） | `/sdd-fleet` のワーカーが、同じ固定のポートで Playwright のサーバーを起動する | 各ワーカーが再試行（プロセスは止めていない）。根本の対策は未実施 |
| 10.1 を `[x]` にしたが、完了条件「壊したすべての箇所で失敗」を満たしていなかった（wave 6、NO-GO） | 変異の確認のタスクで、生き残り（等価な変異、二重の防御）の扱いを完了条件に書いていなかった | ユーザーの判断で F3 に (f-5) を足し、残りは R-3 で分類して記録 |
| 負荷平均 8〜21 のとき E2E が 3 回時間切れ（10.1） | `retries: 0` の E2E が、機械の負荷で待ちを超えた | 負荷が下がってから再実行して緑。`retries: 0` は変えない（R-4） |
| ネットワーク切断の 1 回目が、実は切れていなかった（10.2） | 手動の確認の前提（切断）を、スクリプトが自分で確かめていなかった。さらに `PIPESTATUS` が bash 専用で、zsh で動いて終了コードを取れなかった | `ping` が成功したら verify を走らせないスクリプトに直し、取り直した |
| Ollama を止めた確認の 1 回目も、実は止まっていなかった（タスク 7） | アプリを終了しても `ollama serve` が残っていた。前提を実行の前に確かめていなかった | `lsof` と `pgrep` が空であることを確かめてから取り直した |
| NFR の実行時間が、各タスクの報告に数値として残っていなかった | 完了条件の「1 秒以内」「所要時間を報告に書く」が、ship の検査項目になっていなかった | 10.2 でまとめて計測し、R-4 に「数値の記録なし」と明記 |
| 10.2 のレビューで Codex が使えなかった | 環境変数 `ICA_OPENAI_API_KEY` がない | `sdd-reviewer` に代えて実施（APPROVE_WITH_NOTES） |

## Assessment

計画どおり実装できた。合格条件、R1〜R3 のリスク、オフラインで決定的に動くことはすべて確かめられ、要件のカバレッジは 100%。
PR #11 は gate・security・pre-push のすべてで緑で、マージできる状態にある（CI の結果はまだ確認していない）。
課題は成果物の合否ではなく、進め方の 3 点:

1. 手動の確認の前提（切断、停止）を確かめないまま実行したこと（2 回）
2. 変異の確認の完了条件が、生き残りの扱いを書いていなかったこと
3. NFR の数値を各タスクで残さなかったこと
