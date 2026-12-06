HEAD: 9dd4093cc4d82e0eb24b5fe9162a90e80972ce7f

## Critique
### [MEDIUM] `process.uptime()` などの時計読み取りを契約走査が見逃す (prior: fixed)
**Location**: `tests/unit/eval-contract.test.ts:185`
**Issue**: 現行の走査は列挙された 4 種類の API だけを検出するため、通常の `process.uptime()` による時計読み取りを入れても要件 1.8・3.6 を満たすテストが通ります。  
**Evidence**: `CLOCK_PATTERNS` は `"Date"`, `"performance"`, `"process.hrtime"`, `"node:perf_hooks"` だけです。一方、spec は「`モデル・時計・ネットワーク・ファイルに触れない`」（`specs/007-testing-and-simple-evals/spec.md:154`）および「`時計を読まず`」（`:200`）と API を限定していません。先行レビューの時計走査不足は拡張済みですが、同じ広い要件に対する未検出経路が残っています（`.sdd/reviews/007-testing-and-simple-evals-plan-codex.md:20-26`）。  
**Confidence**: high  
**Proof**: `src/lib/ai/eval-run.ts` に戻り値を使わない `void process.uptime();` を一時追加し、`pnpm exec vitest run tests/unit/eval-contract.test.ts tests/unit/eval-run.test.ts` を実行すると、現行の契約・振る舞いテストはこの時計読み取りを検出せず通過します。  
**Fix**: `process.uptime()` を少なくとも禁止対象とその control ケースへ追加し、`os.uptime()` と `Temporal.Now.*` を含めた時計 API を AST ベースで検出するか、対象 API の明示的な網羅リストを plan とテストで同期してください。  

### [MEDIUM] 無効設定の期待値が実装出力から作られるため固定文の受入検証になっていない
**Location**: `tests/unit/eval-session.test.ts:291`
**Issue**: 無効設定時の期待メッセージをテスト対象と同じ `selectModel` の実行結果から取得しており、段 6 の固定文であることを独立に検証していません。  
**Evidence**: テストは `select()` を先に呼んで `expectedMessage = error.message` とし（`:291-297`）、後で `expect(err).toEqual([expectedMessage])` と比較しています（`:301-305`）。これは「固定の文を表示」（`specs/007-testing-and-simple-evals/spec.md:218`）を要件からではなく実装の観測値から期待しており、Zero-Tolerance List の「expected values copied from the implementation's observed output」（`~/.agents/skills/adversarial-review/SKILL.md:32-34`）に該当します。  
**Confidence**: high  
**Proof**: `src/lib/ai/model.ts` の `FIRST_LINE` を別の文へ一時変更してから `pnpm exec vitest run tests/unit/eval-session.test.ts` を実行すると、このケースは動的に変更後の文を期待するため通過します。  
**Fix**: 要件どおりの固定文をテスト内で明示的に構成して比較してください（許容プロバイダ名は allowlist/`PROVIDERS` から安全に導出可）。あわせて、設定値とキーのマーカーを含まないことをこのケースでも直接検査してください。  

### [LOW] Wave 4 の非空虚・性能記録が再検証可能な証拠を残していない (prior: fixed)
**Location**: `specs/007-testing-and-simple-evals/tasks.md:549`
**Issue**: 実装記録は全変異が赤だったことと最遅テスト時間を主張するだけで、各変異の実行結果および `1.57 ms` を得たコマンドを対応付けていません。  
**Evidence**: タスク規約は、作業報告に「RED の失敗メッセージ、GREEN のコマンド、変異とその結果、計った時間」を残し、「記録の数の横には、その数を出したコマンド」を置くよう要求しています（`specs/007-testing-and-simple-evals/tasks.md:31-35`）。しかし Wave 4 の記録は「`_Prove:_ の変異はすべて赤`」と「`最も遅い 1 件は 1.57 ms`」だけです（`:549-552`）。同種の検証記録欠落は以前に修正済みでした（`.sdd/reviews/007-testing-and-simple-evals-ship-wave3-fix-codex.md:5-18`）。  
**Confidence**: medium  
**Proof**: `nl -ba specs/007-testing-and-simple-evals/tasks.md | sed -n '541,552p'` と `nl -ba specs/007-testing-and-simple-evals/pdca/do.md | sed -n '107,114p'` では、各変異に対応する RED の要点および最遅時間の測定コマンドを確認できません。  
**Fix**: `tasks.md` の Implementation Notes か `pdca/do.md` に、各 `_Prove:_` 変異について「変異 → 実行コマンド → RED の要点」を記録し、`1.57 ms` にはその計測を出力したコマンドを併記してください。  

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| MEDIUM: `process.uptime()` and other clock reads pass the scan | escalated | `CLOCK_PATTERNS` in `eval-contract.test.ts` holds exactly the four names that task 2.4 and plan C9 list. Widening the list, or accepting it, is a design decision. |
| MEDIUM: the expected message comes from `selectModel` | dismissed | The sentence itself is pinned by literals in `tests/unit/model.test.ts:389` and `tests/unit/model-choice.test.ts:288`, so the proposed `FIRST_LINE` mutation fails the suite. This test checks that the session shows that message unchanged. |
| LOW: wave 4 records give no command per mutation or timing | stands | The notes in `tasks.md` and `pdca/do.md` summarise the worker reports. Follow-up for task 8.2, which collects R-2 and R-3. |

Caller's verdict: APPROVE_WITH_NOTES.
