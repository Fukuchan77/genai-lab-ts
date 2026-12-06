HEAD: b1edd5591ca3127405fae3401314f9a5939db93f

## Critique
### [MEDIUM] モックだけの評価テスト群に 1 秒上限を適用する設計が不足している
**Location**: specs/007-testing-and-simple-evals/plan.md:164-175
**Issue**: `eval-run.test.ts` を含む複数のモック専用テストに `{ timeout: 1000 }` を付ける計画がなく、要件 8.3 を実装時に強制できません。  
**Evidence**: plan は `eval-score.test.ts` と `eval-session.test.ts` にだけ「`{ timeout: 1000 }`」を明記しています（plan.md:164-165, 173）が、`eval-cases.test.ts`、`eval-run.test.ts`、`eval-contract.test.ts` にはありません（plan.md:166-172）。spec は「段 7 のモックだけのユニットテスト SHALL それぞれ 1 秒以内」と要求し（spec.md:291）、steering も同じ規約を明記しています（.sdd/steering/tech.md:191-197）。現行の `vitest.config.ts` には全体の `testTimeout` 設定もありません（vitest.config.ts:17-27）。  
**Confidence**: high  
**Proof**: `eval-run.test.ts` の `MockLanguageModelV4` の `doGenerate` に 1,100ms の遅延を入れ、`pnpm exec vitest run tests/unit/eval-run.test.ts` を実行する；計画どおりの明示的な timeout が無ければ、Vitest の既定 timeout 内で通り得ます。  
**Fix**: C9 と File Structure Plan に、`eval-cases.test.ts`、`eval-score.test.ts`、`eval-run.test.ts`、`eval-contract.test.ts`、`eval-session.test.ts` の各 `describe` を `{ timeout: 1000 }` にすることを明記し、遅延する mock を使った timeout の非空虚な対照テストも追加してください。

### [MEDIUM] 分岐カバレッジと E2E 予算の「値は 1 か所だけ」を検査する受入テストがない
**Location**: specs/007-testing-and-simple-evals/plan.md:136-158
**Issue**: plan は 90 と 60000 の置き場を宣言するだけで、別の設定や task に同じ有効値が追加されても要件 6.3・7.2 の違反を検出するテストを設計していません。  
**Evidence**: C7 は「しきい値の唯一の置き場」を `vitest.config.ts` とします（plan.md:139-147）、C8 も `mise.toml` の `e2e` だけを値の置き場とします（plan.md:150-157）。しかし C9 が追加する自己検査は、しきい値を高くして失敗することと、timeout を短くして失敗することだけです（plan.md:184-186, 391-396）。Traceability でも 6.3 と 7.2 はそれぞれ C7/C8 と research だけで、テストを持ちません（plan.md:531-535）。spec は両方について「その値は 1 か所の設定にだけ書かれる」と要求しています（spec.md:259-260, 276-277）。これは、非空虚な合格根拠を要求する憲章原則 3（.sdd/memory/constitution.md:107-108）にも不足します。  
**Confidence**: high  
**Proof**: `mise.toml` の `test` に `--coverage.thresholds.branches=90` を追加しても、また `playwright.config.ts` に `globalTimeout: 60000` を追加しても、既定の smoke 実行時間内では計画済みの (g)/(h) と通常の gate は通り得ますが、二重の権威ある設定が生まれます。  
**Fix**: C9 に、設定値を直接ハードコードせずに `taskArgv("test")`・`taskArgv("e2e")` と設定ファイルを検査するテストを追加してください。前者は `--coverage` のみで threshold override を持たず `vitest.config.ts` に branches threshold が 1 件だけあること、後者は `e2e` argv に global timeout が 1 件だけあり `playwright.config.ts` に global timeout が無いことを検証するべきです。

### [LOW] 「時計を読まない」契約の走査が `Date` に限定され、別の時計 API を見逃す
**Location**: specs/007-testing-and-simple-evals/plan.md:170-172
**Issue**: `eval-contract.test.ts` の設計は `new Date` と `Date.now` だけを禁止するため、`performance.now()` 等で時計を読んでも要件 1.8・3.6 のテストが緑になります。  
**Evidence**: plan は「`Date`（`new Date`・`Date.now`）を書かないこと」を検査対象に限定しています（plan.md:170-172）。一方、spec は採点関数について「時計に触れない」（spec.md:154）、評価の流れについて「時計を読まず」（spec.md:200）と限定していません。既存の `agent-contract.test.ts` も `Date` だけを走査します（tests/unit/agent-contract.test.ts:227-233, 276-281）が、これは段 7 のより広い EARS 文言を狭める根拠にはなりません。  
**Confidence**: medium  
**Proof**: `src/lib/ai/eval-run.ts` に結果へ使わない `void performance.now()` を追加し、予定された `eval-contract.test.ts` を実行する；`Date` だけを探す設計なら違反を検出しません。  
**Fix**: `eval-contract.test.ts` の禁止対象を少なくとも `Date`、`performance`、`process.hrtime`、`node:perf_hooks` に広げ、fixture/control で各パターンを検出できることも確認してください。

### [LOW] `stop()` の「同じ Promise を返す」公開契約をテストが証明しない (prior: stands (follow-up))
**Location**: specs/007-testing-and-simple-evals/plan.md:129-131, 181-182
**Issue**: plan は二回目以降に最初の Promise を返すと契約化しながら、予定テストは「同じ結果で失敗しない」だけなので、重複シグナルを送る別 Promise の実装を通し得ます。  
**Evidence**: C6 は「最初の呼び出しの Promise を覚え、2 回目以降は同じ Promise を返す」と定めます（plan.md:129-131）が、C9 は「2 回目の `stop()` が同じ結果を返して失敗しないこと」だけです（plan.md:181-182）。これは、段 6 review の check-then-kill follow-up が求めた、停止機構を一つに集約する修正の検証として弱いです（.sdd/reviews/006-provider-abstraction-ship-wave4-codex.md:28-34, 45）。  
**Confidence**: high  
**Proof**: C6 の停止順序を実装しつつ Promise をキャッシュせず、二回の `stop()` がそれぞれ同じ `FinishedCommand` 値を返すようにすると、結果比較だけの予定テストは通りますが、`expect(running.stop()).toBe(running.stop())` は失敗します。  
**Fix**: 存続中の子プロセスに対して二回の `stop()` を await 前に呼び、両者が参照同一の Promise であることを `toBe` で検査してください。加えて SIGTERM を無視する孫のケースでも、停止要求が一組だけで完結することを観測してください。

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| [MEDIUM] 1-second limit not planned for every mock-only eval test | stands | `grep -n "timeout: 1000" plan.md` → only lines 165 (`eval-score.test.ts`), 173 (`eval-session.test.ts`) and 539; spec 8.3 covers every stage 7 mock-only test. Merged with the caller's own MEDIUM: `runEval` passes no `maxRetries`, so a retryable mock failure would wait for the SDK backoff (`tests/unit/extract-task.test.ts:79` uses `isRetryable: true` only with `maxRetries` set); the failing mock must be non-retryable. The proposed timeout control is not taken: the timeout is Vitest's own option, and tech.md:195 sets the convention without a control |
| [MEDIUM] No test for "the value is written in one place" (6.3, 7.2) | stands | plan C9 (g)(h) only lower/raise the value; Traceability 6.3 / 7.2 cite C7/C8 and research only. A static check of the task argv and the two config files is cheap and needs no copy of the numbers |
| [LOW] Clock scan limited to `Date` | stands | plan C9 `eval-contract.test.ts` names `new Date`・`Date.now` only; spec 1.8 / 3.6 say "時計" without limit |
| [LOW] `stop()` Promise identity not tested (prior: stands (follow-up)) | stands | plan C6 promises the same Promise; C9 only checks "the same result and no failure" |

Caller's own review (Step 3) adds two LOW: (a) self-check (g) should run an existing small test file, not `eval-score.test.ts`, so the gate check does not depend on a stage 7 file; (b) the `eval-contract.test.ts` bullet in C9 has a confusing clause about `extract-task.ts`.

Caller verdict: APPROVE_WITH_NOTES. No CRITICAL or HIGH finding; two MEDIUM and four LOW stand and are fixed in plan.md by `/sdd-remediate` (threshold medium; the LOW ones are small and fixed in the same pass).
