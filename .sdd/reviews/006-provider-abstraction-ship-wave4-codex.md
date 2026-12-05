HEAD: 0476b4671479498ef2a50b57af7997def0bd34cd

## Critique
### [MEDIUM] プローブの準備完了を待たずにサーバーを起動するため、短いリクエスト受付期間を見逃せる
**Location**: tests/unit/model-startup.test.ts:552
**Issue**: `next dev` を起動する前に loopback プローブが最初の `GET /` を開始済みである保証がなく、サーバーが短時間だけ応答してから終了してもテストが緑になり得ます。  
**Evidence**: `startCommand(... "probe" ...)`（552–555行）の直後に `next dev` を起動しています（556–559行）が、後から `probed.attempts >= 1` を確かめるだけです（584–586行）。これは「終わるまで loopback の `GET /` を 0.25 秒ごとに試し、成功応答が一度もないこと」を求める plan の C7（specs/006-provider-abstraction/plan.md:165-168）および実プロセスで要求を受け付けずに終わることを求める要件 7.6（specs/006-provider-abstraction/spec.md:321-322）を完全には証明しません。非空虚かつ決定論的なテストを求める .sdd/memory/constitution.md:102-108 にも反します。  
**Confidence**: high  
**Proof**: `loopback-probe.mjs` が最初の `attempt()` の直前に ready 信号を出し、テストがそれを待ってから `next dev` を起動するようにした上で、`register()` の検証を短時間遅延させる変異を入れてください。同期後のテストは、その間の成功した `GET /` で失敗しなければなりません。  
**Fix**: `loopback-probe.mjs` に機械可読な ready 信号を追加し、`model-startup.test.ts` がそれを受信してから `next dev` を開始してください。既存の `stoppedBy`、試行回数、成功数 0 の検証は維持してください。

### [LOW] 子プロセスのネットワーク遮断がなく、未モック通信を検出できない
**Location**: tests/unit/model-choice.test.ts:318
**Issue**: 7.7 の `hello` 子プロセスは親 Vitest のネットワークガードを継承しないため、将来この経路に未モック通信が混入しても当該テストが通信そのものでは失敗しません。  
**Evidence**: 子は `runCommand(argv, { env: { ...isolatedEnv(), ...CHILD_ENV } })` で起動されます（318–323行）が、ネットワーク遮断 preload を渡していません。一方、verify はオフラインであり、未モック通信がテストを失敗させる必要があります（AGENTS.md:118-121、.sdd/memory/constitution.md:102-104）。現在の不正 `AI_PROVIDER` は選択時に停止するため、現行コードが通信する証拠はありません。  
**Confidence**: medium  
**Proof**: 使い捨て worktree で `chooseModel(...)` の前に、エラーを握り潰す `node:http` の loopback 外向けリクエストを一時的に追加し、`pnpm exec vitest run tests/unit/model-choice.test.ts` を実行してください。現在の子プロセス経路では親のガードに記録されず、設定エラーの出力を保てばテストが通ることを確認できます。  
**Fix**: 子プロセス環境の `NODE_OPTIONS` に、`fetch` と socket 接続を失敗させる preload を渡してください。新しい helper を置く場合は、先に task 4.3 の `_Boundary:_` へ追加してください。

### [LOW] task 4.3 と traceability が手動スクリプトの API キー非漏えい要件を追跡していない (prior: traceability claims must match actual coverage)
**Location**: specs/006-provider-abstraction/tasks.md:427
**Issue**: task 4.3 はキー・入力値を出力しない振る舞いを実装・検査しているのに、Requirement 5.5 と REQ-005 をその要件・トレースへ記録していません。  
**Evidence**: plan C5 は手動スクリプトについて「キーの値と渡された値を表示しない（5.5）」を明記しています（specs/006-provider-abstraction/plan.md:142-144）。task 4.3 も「プロンプト・キー・渡された値を含まない」と定めます（specs/006-provider-abstraction/tasks.md:404-409）が、`_Requirements:_` は 5.5 を含まず（427行）、`_Traces:_` は REQ-005 を含みません（428行）。同様に REQ-005 行は T-4.3 と新しいスクリプト漏えい検査を挙げていません（specs/006-provider-abstraction/traceability.md:19）。これは、stage の成果物相互参照を求める AGENTS.md:204-212 に反します。  
**Confidence**: high  
**Proof**: specs/006-provider-abstraction/plan.md:129-145、tasks.md:404-431、traceability.md:19 を比較し、5.5 と REQ-005 が実装・テストの責務にはある一方、task 4.3 の宣言と対応表にだけないことを確認してください。  
**Fix**: task 4.3 の `_Requirements:_` に 5.5、`_Traces:_` に REQ-005 を追加し、REQ-005 の対応表に T-4.3 と該当する静的・子プロセス漏えい検査を記録してください。

### [LOW] 孫プロセスの失敗時 cleanup に PID の check-then-kill race がある
**Location**: tests/unit/model-startup.test.ts:433
**Issue**: `isAlive(grandchild)` と `process.kill(grandchild, "SIGKILL")` の間にプロセスが終了または PID が再利用されると、不要な `ESRCH` 失敗または別プロセスへのシグナル送信が起こり得ます。  
**Evidence**: 2 秒のポーリング自体は非空虚であり、孫が 2 秒間生存し続ければ失敗します（427–432行）。したがって launchd の reaping lag 対応は常時成功化ではありません。しかし cleanup は別々の PID 操作です（433–435行）。テストの決定論性を求める .sdd/memory/constitution.md:104 と、テスト終端で必ず子を止める task 3.2 の決定（specs/006-provider-abstraction/tasks.md:317-318）に対して脆弱です。  
**Confidence**: low  
**Proof**: 並行負荷下で `pnpm exec vitest run tests/unit/model-startup.test.ts -t "ends the process and the processes it started"` を繰り返し、cleanup 時の `ESRCH` を記録してください。`isAlive()` 成功後に `ESRCH` が出れば race が実証されます。  
**Fix**: `ESRCH` を明示的に無害化し、裸の PID への二段階シグナルを避けてください。可能なら `startCommand.stop()` のプロセスグループ cleanup を唯一の停止機構にし、必要なら idempotent な cleanup helper を公開してください。

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| [MEDIUM] The probe may not have started before `next dev` listens | stands (follow-up; changes test code, which ship does not auto-fix) | `tests/unit/model-startup.test.ts:552-559` starts the prober and then the server with no handshake; only `attempts >= 1` is checked afterwards (584-586). Observed runs show the probe's first attempt well before the server answers (e.g. `{"200":22}` under the 5 s mutation, `{}` in the passing run), but nothing enforces the order under load. Fix: a ready line from `loopback-probe.mjs` before its first attempt, awaited before `next dev` starts |
| [LOW] The `hello` child process has no network block of its own | stands (follow-up) | `tests/unit/model-choice.test.ts:318-323` passes no preload; the invalid-setting path ends in `chooseModel` before any call (the worker's PROVE M10 shows the call path would print `The call failed`), so no current traffic, but an unmocked call would not fail the test by itself |
| [LOW] Task 4.3 records omit 5.5 / REQ-005 | stands (follow-up; changes the requirement mapping in tasks.md) | tasks.md 4.3 `_Requirements:_` lacks 5.5 although its RED and the child test check "no value and no key" (model-choice.test.ts "shows no value that was passed and no key"); traceability REQ-005 does not list T-4.3 |
| [LOW] check-then-kill in the grandchild cleanup | stands (follow-up) | `tests/unit/model-startup.test.ts:433-435` `isAlive` then `process.kill(grandchild, "SIGKILL")` can throw `ESRCH` in `finally` if the pid is reaped in between; reached only when the poll has already failed for 2 s. The 2 s poll itself was confirmed non-vacuous (leader-only signal → red) |

Caller verdict: APPROVE_WITH_NOTES. No CRITICAL or HIGH finding stands, so the ship is not blocked. One MEDIUM and three LOW findings stand as follow-ups for the user. Codex's own verdict was REQUEST_CHANGES.
