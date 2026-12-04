HEAD: 9ad4d754b5544cb4764c6b15e471379acda2554f

Codex round 3 (codex-cli 0.172.0, model_reasoning_effort=high), final message only.

## Round 2 status
- Ollama 復旧案内に必要な `pull` コマンドを、分離後の契約から生成できない: resolved — `AgentSessionDeps` に `pullCommand` が追加され、`task-agent.ts` が `OLLAMA_MODEL_ID` から組み立てる契約になった。接続不能・404・その他の失敗と `pullCommand` の表示も `agent-session.test.ts` の対象である。`specs/005-tools-and-approval/plan.md:176,352-367`
- API キー環境変数を読まないという 9.8 を検証する計画がない: resolved — `agent-script.test.ts` が両スクリプトについて `process.env` と `node:process` の `env` を読まない静的検査を持ち、トレーサビリティも 9.8 をその検査へ割り当てている。`specs/005-tools-and-approval/plan.md:177,468`
- 手動スクリプトがモデルの生の応答を出力しないことを、具体的な目印で検証していない: resolved — `completed` の `text` を表示しないことを明記し、stdout・stderr の双方に応答の目印が出ない振る舞いテストを計画している。`specs/005-tools-and-approval/plan.md:176,366-369`

## Critique

### [HIGH] Ollama 未起動時の15秒以内の案内に、期限の設計と検証がない
**Location**: `specs/005-tools-and-approval/plan.md:154-159,176-177,277,366-369,467`

**Issue**: Ollama が停止している場合に15秒以内で復旧案内を出す NFR に対し、接続専用の期限・失敗分類・客観的な測定手順が設計されていない。

**Evidence**: plan は接続失敗後の表示だけを定めている一方、全体実行の既定時間は120秒である。  
> `DEFAULT_AGENT_LIMITS ... // 8 / 20_000 / 120_000 (ADR-8)`  
> `接続できないとき（failure.statusCode が undefined）は起動方法と pullCommand を、404 のときは pullCommand を標準エラーに出す。`  
また、計画されたユニットテストは「偽のエージェント・問い・出力を注入」するもの、スクリプト側は静的検査であり、実際の接続試行が15秒以内に失敗結果へ変換されることを落とせない。`9.7` のトレーサビリティにある手動 R-1 も、停止した Ollama を前提にした15秒以内の測定・合格条件を定義していない。

**Fix**: C5 に接続開始時の15秒以下の専用期限を置く責務を明記し、期限切れを `timeout` や利用者の `aborted` と混同せず、9.7 の接続不能案内・終了コード1へ変換する経路を設計する。スクリプトを自動実行しない 10.13 を保ったまま、期限設定と分類の配線はユニットテストで確認し、R-1 には「Ollama 停止を確認する手順、単調時計での15秒以下の測定、実行コマンドと結果の記録」という手動合格基準を追加する。

## Verdict
REQUEST_CHANGES

## Adjudication

Orchestrating session (Claude), 2026-11-29.

| Finding | Decision | Evidence |
|---------|----------|----------|
| Round 2 findings (3) | resolved | Codex round 2 status above |
| [HIGH] No dedicated deadline for the 15 s NFR when Ollama is down | dismissed in part; the rest stands as LOW | A refused connection to localhost returns at once. Stage 4, with the same retry rule (2 retries), measured 6 s to the guidance message (`specs/004-structured-output/research.md:312`), so the 120 s run limit is never reached and no connect-only deadline is needed. What stands is the missing manual measurement procedure for R-1: added to plan.md C5 (precondition line, elapsed seconds, stderr text, exit code 1) |

Caller's verdict: no finding at or above MEDIUM remains. APPROVE_WITH_NOTES (one LOW, fixed).
