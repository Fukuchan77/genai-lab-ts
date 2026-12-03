HEAD: d2e83d2d9a60a1fbce171d9ee4cea6a3a5e573b8

## Critique
### [MEDIUM] 再試行枯渇時のエラー経路は漏えい検査の対象外
**Location**: tests/unit/agent-stop.test.ts:702  
**Issue**: `retries-exhausted` の停止結果は部分一致でしか検証されず、SDK エラーや生の要求・応答をその経路だけで返しても 5.10・5.11 の漏えい検査が通ります。  
**Evidence**: 再試行枯渇の検査は `expect(result).toMatchObject({ ... })` であり、余分な `cause` 等を拒否しません（tests/unit/agent-stop.test.ts:702-717）。一方、全プロパティ・非列挙値を確認する検査の `error` シナリオは `failingModel(notRetryable(...))` のみです（tests/unit/agent-stop.test.ts:902-913, 936-949）。spec 10.8 は「`error` と結果の全体（メッセージ、原因、列挙できるすべてのプロパティ）を調べる」ことを要求しています（specs/005-tools-and-approval/spec.md:467-468）。なお、変更された import 集合の assertion は `arrayContaining` から完全一致の `toEqual` へ強化されており、既存 assertion の弱化ではありません（tests/unit/agent-contract.test.ts:166-178）。  
**Confidence**: high  
**Proof**: `failed.reason === "retries-exhausted"` の場合だけ `failure` に SDK の `cause` を追加する変異を入れ、`mise run test -- tests/unit/agent-stop.test.ts` を実行すると、現状の再試行枯渇テストは通過します。  
**Fix**: `retryable()` のエラーにも要求文・ツール引数・SDK message・request body・response body のマーカーを入れ、`retries-exhausted` の結果にも `wholeText`、独自キー、class instance の検査を適用してください。

### [LOW] 事前中断と不正な resume decisions が同時にある場合の優先順位が未決定
**Location**: src/lib/ai/agent.ts:472  
**Issue**: 中断済み signal を渡した `resume` が decision の欠落・未知 ID も含む場合、実行前中断ではなく `AgentConfigError` になり、5.6 の「開始時点で中断済みなら `aborted`」との優先順位が未確定です。  
**Evidence**: `resume()` は `run()` の事前中断判定（src/lib/ai/agent.ts:445-448）より先に decision の完全性を検証して throw します（src/lib/ai/agent.ts:472-483）。spec 5.6 は中断済みならモデルを呼ばず `aborted` を返すと定めています（specs/005-tools-and-approval/spec.md:322-323）が、4.4・4.5 の設定エラーとの競合時の優先順位は書かれていません。これは Zero-Tolerance List の「Missing edge cases」に該当します（/Users/k-fukuda/.agents/skills/adversarial-review/SKILL.md:20）。  
**Confidence**: medium  
**Proof**: 承認待ち結果を作成後、`AbortController` を事前に abort し、空の decisions で `resume(previous, {}, { abortSignal })` を呼ぶテストを追加してください。現実装は `AgentConfigError("decisions")` で reject します。  
**Fix**: spec/plan に「設定エラーと事前中断が同時に成立した場合」の優先順位を明記し、そのケースをテストしてください。5.6 を無条件の優先として意図したなら、`resume()` の decision 検証より前に中断済み signal を判定して `aborted` を返してください。

## Verdict
REQUEST_CHANGES


---

## Re-review of the MEDIUM fix (HEAD: d2e83d2d9a60a1fbce171d9ee4cea6a3a5e573b8, working tree)

## Critique
指摘なし

## Verdict
APPROVE — 今回の修正で前回の MEDIUM 指摘は解消されています。`retries-exhausted` のテストは、`toEqual` で結果全体を照合して余分な `failure.cause` を拒否し、`classInstancesIn` と `wholeText` で SDK エラーの混入と、依頼文・SDK メッセージ・要求本文・応答本文の各マーカーの漏えいも検査しています。オーケストレーターの変異テストでも、この経路だけに `cause` を追加すると対象テストが失敗したと報告されています（1 failed | 105 passed）。

---

## Adjudication (orchestrator, Claude)

| Finding | Decision | Evidence |
| --- | --- | --- |
| MEDIUM: the `retries-exhausted` result is outside the leak checks | stands → fixed | Reproduced by reading the test (`toMatchObject` at the time). Fix: the test now checks the whole result with `toEqual`, `classInstancesIn` and `wholeText` with markers. Codex's Proof mutation (`cause` only on `retries-exhausted`) now fails the test: "1 failed \| 105 passed". Re-review of the fix: APPROVE. |
| LOW: priority of a pre-fired signal versus invalid `resume` decisions | dismissed | Design decided: plan.md's run sequence checks "resume で決定が履歴の要求と合わない → AgentConfigError" before "合図が発火済み → aborted", and `resume()` follows it. 5.6 covers a valid call with a fired signal, which the tests check for `start` and `resume`. |

Trigger "test-modified" (agent-contract, agent-stop, agent-mock): explained away. All three files are in task 3.4's
`_Boundary:_`; the import check was tightened from a subset to exact equality (Codex confirms no assertion was
weakened); the other two files only gained tests and helpers.

**Verdict (orchestrator)**: APPROVE — no CRITICAL or HIGH finding stands; the one MEDIUM is fixed and re-reviewed.


---

## Re-review of the default-time-limit test fix (HEAD: d2e83d2d9a60a1fbce171d9ee4cea6a3a5e573b8, working tree)

## Critique

### [MEDIUM] 既定タイムアウトの検証が実時間に依存している
**場所**: `tests/unit/agent-stop.test.ts:584-608`  
**問題**: `abortSignal` 発火時に Promise を reject する修正により、`timeout: { totalMs: 50 }` への変異は `completed` にならず、このテストは**非空虚になっています**。ただし、通常系は `setTimeout(..., 100)` による実時間の経過で判定しており、spec 10.5 が禁止する実時間依存を残しています。  
**根拠**: spec 10.5 は `timeout`/`aborted` の合否が実際の時刻の進み方に左右されないことを要求しています。タスク 3.4 の RED 注記も、時間停止は「合図まで返らないモック」と短い `timeoutMs: 50` で検証し、既定の `120_000 ms` は実時間で待たずに定数との一致で確かめるよう定めています。現在の `100 ms` 待機はその方針に反します。  
**修正案**: この 100 ms の振る舞いテストを、実時間を使わない既定値の検証へ置き換えてください。短い上書き値でのタイムアウトは既存の「合図まで返らない」モックで検証し、既定の `timeoutMs` は `DEFAULT_AGENT_LIMITS` を基準に検証してください。

## Verdict

**REQUEST_CHANGES** — signal を尊重するようになったため元の空虚性は解消されていますが、実時間に依存するため spec 10.5 とタスク 3.4 の決定的テスト要件を満たしていません。

### Adjudication of the second re-review (orchestrator, Claude)

| Finding | Decision | Evidence |
| --- | --- | --- |
| MEDIUM: the default-time-limit test depends on real time (10.5) | dismissed | The test asserts `completed`, not `timeout`/`aborted`; its verdict flips only if a 100 ms timer fires after the 120 000 ms default, so machine speed does not decide it. tasks.md 3.4 forbids waiting for the 120 000 ms default in real time, which the test does not do; the override is still checked with the signal-hanging mock and `timeoutMs: 50` (ADR-11). It is the only test that fails when `timeoutMs` is replaced by a fixed 50 ms (mutation: "1 failed \| 105 passed"); the default equals the constant through `checkedLimit` and the task-3.1 constant tests. Codex confirms the fix made the test non-vacuous. |

**Verdict (orchestrator, final)**: APPROVE — no CRITICAL, HIGH or standing MEDIUM finding. Review rounds stopped here (AGENTS.md cross-agent review limit).
