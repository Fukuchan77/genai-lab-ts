HEAD: 6c04f321ba1684435dba3633df2bd72ee701aca1

## Critique
### [HIGH] シグナル終了した子の通信違反を `runScriptTask` が見逃す
**Location**: tests/unit/helpers/child-network-guard.mjs:55
**Issue**: 通信を試みた子がタイムアウト等でシグナル終了すると違反印が残らず、`runScriptTask` が未モック通信なしとして成功扱いにします。
**Evidence**: preload は「`A process that is killed by a signal reports nothing.`」と明記し、違反の出力を `process.on("exit", ...)` にだけ置いています。一方、`runScriptTask` は `result.networkViolations` が空であることしか検査していません（`tests/unit/helpers/sandbox.ts:331-334`）。これは spec 5.2 の「`IF 遮断を有効にした子プロセスが未モックの通信を試みるとき, THEN THE 単体テスト SHALL 失敗する.`」および plan C5 の「違反を親のテストの失敗にする」に反します。依存追加は plan C7 に exact pin で宣言され、`repo-policy.test.ts` の変更もその宣言を検査しているため、このレビュー・トリガー自体は問題ありません。
**Confidence**: high
**Proof**: `tests/unit/child-network-guard.test.ts` に、`fetch("http://127.0.0.1:9")` を catch した後で `setInterval(() => {}, 1000)` を続ける子を `runGuardedNode(..., { timeoutMs: 200 })` で起動するケースを追加します。現実装では子は `SIGTERM` で終わり、`networkViolations` は `[]` のままになります。`runScriptTask` は同じ結果を受けても `toEqual([])` を通過します。
**Fix**: `block()` の時点で違反印を `writeSync(2, ...)` により同期的に出力し、終了時に重複しないよう記録方式を整理してください。加えて `runScriptTask` で `signal !== null` または `spawnError !== null` をテスト失敗にし、通信試行後にタイムアウトする子の回帰テストを追加してください。

## Verdict
REQUEST_CHANGES

## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| HIGH: a child killed by a signal reports no violation | stands | Reproduced on 6c04f32: a guarded child ran `fetch("http://127.0.0.1:9")`, caught the error and was killed by the 2 s timeout: `status: null, signal: "SIGTERM", stdout: "caught\n", stderr: ""`. spec 5.2 requires the unit test to fail |

Verdict: REQUEST_CHANGES (NO-GO for wave 1).
