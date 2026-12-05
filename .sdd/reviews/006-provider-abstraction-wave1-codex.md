HEAD: c1ee2b04270c1b30156b3dd5a5c8930d353e8aaf

## Critique
### [MEDIUM] 依存集合テストの統合修正に、宣言済みのタスク所有者がない
**Location**: `tests/unit/repo-policy.test.ts:142-151`
**Issue**: `c1ee2b0` は既存の依存集合テストを正しく更新しているものの、この変更を所有するタスクがなく、現在の traceability はタスク 1 の境界外の変更をタスク 1 に帰属させている。  
**Evidence**: タスク 1 の `_Boundary:_` は ``package.json`, `pnpm-lock.yaml`, `tests/unit/model-contract.test.ts` `` に限られる一方（`specs/006-provider-abstraction/tasks.md:125`）、`c1ee2b0` は `tests/unit/repo-policy.test.ts` を変更している。タスク 5.1 は同ファイルを境界に含むが、目的・要件・RED/GREEN は Playwright の `webServer.env` 分離だけである（`specs/006-provider-abstraction/tasks.md:474-489`）。さらに未コミットの対応表はこの変更を T-1 として記録している（`specs/006-provider-abstraction/traceability.md:23`）。これは「すべてのタスクが `_Boundary:_` と `_Depends:_` を持つ」という規約（`specs/006-provider-abstraction/tasks.md:11-12`）および境界外変更を許さないレビュー規則に反する。なお、コード上の検査強度は低下していない。`toEqual([...STAGE2_DEPENDENCIES, "@ai-sdk/react", ...STAGE6_DEPENDENCIES].sort())` は依然として完全一致であり、追加・削除のどちらも失敗させる。  
**Confidence**: high  
**Proof**: `git show --name-only c1ee2b0` と `git show 2cea21c:specs/006-provider-abstraction/tasks.md | sed -n '112,133p;473,489p'` を比較し、変更ファイルがタスク 1 の境界に存在せず、タスク 5.1 の完了条件にも依存集合の更新がないことを確認する。  
**Fix**: タスク 1 と 5.1 に依存する非並列の統合サブタスクを追加し、`tests/unit/repo-policy.test.ts` をその `_Boundary:_`、9.1 をその `_Requirements:_` に明記する。あわせて plan C9 / File Structure Plan に既存の完全一致依存集合テストの更新責務を明記し、traceability の `c1ee2b0` をその統合タスクへ移す。

### [LOW] frozen lockfile の成功が記録されていない
**Location**: `specs/006-provider-abstraction/pdca/do.md:9-11`
**Issue**: タスク 1 の完了条件で必須の `pnpm install --frozen-lockfile` 成功について、現在の作業記録は成功を示していない。  
**Evidence**: タスク 1 は「`pnpm install --frozen-lockfile` が通る」ことを GREEN と `_Done when:_` に明記する（`specs/006-provider-abstraction/tasks.md:123-130`）。しかし Do log の GREEN は `"pnpm add --save-exact; model-contract.test.ts 2 passed"` だけであり、`pnpm install --frozen-lockfile` は変更前 lockfile での失敗変異としてのみ記録されている（`specs/006-provider-abstraction/pdca/do.md:9-10`）。非空虚な検証根拠を残すことは憲章原則 3 の要件である（`.sdd/memory/constitution.md:107-108`）。  
**Confidence**: high  
**Proof**: クリーンな依存状態で `pnpm install --frozen-lockfile` を実行し、終了コード 0 と `pnpm-lock.yaml` に変更がないことを確認する。  
**Fix**: 成功した `pnpm install --frozen-lockfile` を実行し、コマンド、終了コード、lockfile が未変更だったことを Do log の GREEN に追記する。

## Verdict
REQUEST_CHANGES
---

## Adjudication (orchestrator, Claude)

| Finding | Decision | Evidence |
| --- | --- | --- |
| MEDIUM: the integration fix c1ee2b0 has no task owner | stands (records fixed; the spec change is escalated) | Reproduced: `git show --name-only c1ee2b0` lists only `tests/unit/repo-policy.test.ts`, which is outside task 1's `_Boundary:_` (tasks.md:125), and task 5.1's RED and _Done when:_ cover only `webServer.env`. Codex confirms the check stays an exact equality. Fixed in the records: traceability REQ-009 now lists c1ee2b0 as "wave 1 integration (no task)" instead of T-1, and the tasks.md task 1 notes and do.md "Integration (wave 1)" describe it. Adding an integration task to tasks.md and naming the update in plan C9 is a spec/design change, so it goes to the user, not edited here. Does not block (MEDIUM). |
| LOW: the frozen-lockfile success is not recorded | stands → fixed | Reproduced by reading do.md. Re-ran `pnpm install --frozen-lockfile` on the integration tree: exit 0, "Lockfile is up to date, resolution step is skipped", `git status` shows `package.json` and `pnpm-lock.yaml` unchanged. do.md task 1 GREEN now records it. |

Verdict after adjudication: APPROVE_WITH_NOTES (no CRITICAL or HIGH stands; the MEDIUM is a records/spec follow-up for the user).
