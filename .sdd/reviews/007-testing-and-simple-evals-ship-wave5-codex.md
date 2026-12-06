HEAD: 09598bd7b74db1457d5aa1df50c4948ea937acab

## Critique
### [MEDIUM] タスク 4.2 が宣言済み Boundary 外の文書を変更している
**Location**: `specs/007-testing-and-simple-evals/traceability.md:18`  
**Issue**: タスク 4.2 の `_Boundary:_` に含まれない `traceability.md` と `pdca/do.md` が、plan の明示的な Boundary 更新なしに変更されています。  
**Evidence**: タスクは `_Boundary:_ scripts/eval.ts, mise.toml, tests/unit/eval-script.test.ts, tests/unit/model-contract.test.ts` と限定しています（`specs/007-testing-and-simple-evals/tasks.md:533`）が、差分には `specs/007-testing-and-simple-evals/traceability.md:18` と `specs/007-testing-and-simple-evals/pdca/do.md:123` の変更があります。これは Zero-Tolerance List の「`_Boundary:_` 外の変更は plan.md の明示的更新なしには不可」（`/Users/k-fukuda/.agents/skills/adversarial-review/SKILL.md:31`）に反します。  
**Confidence**: high  
**Proof**: `git diff --name-only HEAD` を実行し、結果を `tasks.md:533` の Boundary 一覧と比較する。  
**Fix**: これらの記録更新がタスク 4.2 に必要なら、先に plan とタスクの `_Boundary:_` を明示的に拡張する。不要なら、該当する記録更新を Boundary を持つ後続タスクへ移す。  

### [MEDIUM] CI 呼び出し検査が新規ワークフローを走査しない
**Location**: `tests/unit/eval-script.test.ts:23`  
**Issue**: `eval` が CI から呼ばれないことを検査するテストが既存の 2 ワークフローだけをハードコードしており、新たに追加された通常の workflow が `mise run eval` を実行しても検出しません。  
**Evidence**: 実装は `AUTOMATION_FILES` を `ci.yml` と `security-daily.yml` に固定しています（`tests/unit/eval-script.test.ts:23-27`）。一方、タスクは「`.github/workflows/*.yml` のどれも `eval` タスクを呼ばない」と要求しています（`specs/007-testing-and-simple-evals/tasks.md:525-530`）。なお review trigger の `model-contract.test.ts` 変更自体は、`MANUAL_MODEL_TASKS` への `"eval"` 追加を明示したタスク要件（`tasks.md:523-524`）どおりであり、`selectModelFromEnv` と `ollama.ts` 非読込も検査しているため（`tests/unit/model-contract.test.ts:1060-1068`）、この点は問題ありません。  
**Confidence**: high  
**Proof**: `.github/workflows/eval-regression.yml` に `- run: mise run eval` を一時追加して `pnpm exec vitest run tests/unit/eval-script.test.ts` を実行すると、現在のテストは通過します。  
**Fix**: `.github/workflows/` を列挙して `.yml` / `.yaml` の全ファイルを走査し、各ファイルに対して `STARTS_EVAL` がないことを確認する。  

### [LOW] Wave 5 に新規テストの実測時間と測定コマンドが記録されていない (prior: stands)
**Location**: `specs/007-testing-and-simple-evals/pdca/do.md:127`  
**Issue**: Wave 5 の記録は RED/GREEN と変異結果を示しますが、追加した `eval-script.test.ts` の最遅テスト時間およびその測定コマンドを残していません。  
**Evidence**: タスク規約は、テストを足したタスクについて「追加した `describe` の最も遅い 1 件の時間を報告に数値で書く」と要求しています（`specs/007-testing-and-simple-evals/tasks.md:36-39`）。しかし Wave 5 は gate 件数と変異結果のみを記録しています（`specs/007-testing-and-simple-evals/pdca/do.md:127-141`）。これは prior review で standing とされた、再検証可能な性能記録不足と同じ種類の問題です（`.sdd/reviews/007-testing-and-simple-evals-ship-wave4-codex.md:20-26`）。  
**Confidence**: high  
**Proof**: `nl -ba specs/007-testing-and-simple-evals/pdca/do.md | sed -n '123,141p'` と `nl -ba specs/007-testing-and-simple-evals/tasks.md | sed -n '36,39p'` を比較する。  
**Fix**: `pnpm exec vitest run tests/unit/eval-script.test.ts --reporter=verbose` 等で測定し、最遅の追加 `describe` の時間と実行コマンドを task 4.2 の Implementation Notes に追記し、後続の R-2/R-3 集計にも反映する。  

## Verdict
REQUEST_CHANGES
## Adjudication

One review covers the `/sdd-impl` Step 4.5 trigger (`test-modified`) and the `/sdd-ship` Step 5.5 review.

| Finding | Decision | Evidence |
|---------|----------|----------|
| MEDIUM: `pdca/do.md` and `traceability.md` are outside the boundary | dismissed | They are SDD records written by `/sdd-impl` and `/sdd-ship`; the conventions of `tasks.md` give them no owning task. |
| MEDIUM: the CI check does not scan new workflows | stands, fixed | Reproduced: a probe workflow running `mise run eval` left 11 tests passing. Task 4.2 names `.github/workflows/*.yml`. Re-review: `007-testing-and-simple-evals-ship-wave5-fix-codex.md` (APPROVE). |
| LOW: no timing of the new tests recorded | stands, fixed | Added to the task 4.2 note and `pdca/do.md` with the command. |

Caller's verdict: APPROVE_WITH_NOTES.
