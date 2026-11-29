# 003-streaming-ui: task-graph sanity review

Reviewer: independent fresh-context review. Date: 2026-11-28.

Mode: `independent` (fresh subagent; did not see the author's reasoning).

Inputs read directly:

- `specs/003-streaming-ui/spec.md`, `plan.md`, `research.md` (I-1..I-13, ADR-1..ADR-12, R1..R5), `tasks.md` (draft, `<!-- status: in-progress -->`), `traceability.md`, `spec.json`
- `~/.claude/sdd/rules/tasks-generation.md` (Task-graph sanity review), `~/.claude/sdd/rules/tasks-parallel-analysis.md`
- `~/.claude/skills/sdd-fleet/SKILL.md` (Steps 1-6), `~/.claude/skills/sdd-autopilot/SKILL.md` (Step 6), `~/.claude/skills/sub-agent-coordination/sub-agent-prompts.md` (Fleet Worker template)
- Repository: `tests/unit/gate-self-check.test.ts`, `tests/unit/repo-policy.test.ts`, `tests/unit/hello-task.test.ts`, `tests/unit/hooks-config.test.ts`, `tests/unit/docs-structure.test.ts`, `tests/unit/verify-offline-contract.test.ts`, `tests/e2e/fixtures.ts`, `tests/e2e/network-guard.smoke.spec.ts`, `tests/e2e/placeholder.smoke.spec.ts`, `tests/fixtures/gate/e2e/*`, `playwright.config.ts`, `mise.toml`, `.github/workflows/ci.yml`, `next.config.ts`, `biome.json`, `src/app/layout.tsx`, `src/app/page.tsx`, `scripts/hello.ts`, `docs/stages/2-llm-call-basics.md`, `AGENTS.md`, `git status`

## Mechanical checks that passed

- All 23 tasks (6 majors with sub-tasks, 13 sub-tasks, 4 standalone majors 2/3/7/8) carry `_Boundary:_`, `_Depends:_`, `_Requirements:_`, `_Traces:_`.
- Every boundary path appears in plan.md "File Structure Plan" (including `tests/fixtures/gate/e2e/unmocked-chat.fixture.ts` and the deleted `tests/e2e/placeholder.smoke.spec.ts`).
- No forward or cyclic `_Depends:_`.
- All 72 acceptance criteria (1.1-10.8) appear in at least one `_Requirements:_`; no unknown IDs (re-verified by script).
- Waves computed with the fleet rule from leaf-level `_Depends:_` match the table exactly: W1 {1.1, 2, 3}, W2 {1.2, 4.1, 6.1}, W3 {4.2, 5.1, 6.2}, W4 {5.2, 6.3}, W5 {7}, W6 {8, 9.1, 9.2, 10.1}, W7 {10.2}.
- No same-wave boundary overlap. Shared files are serialized through Depends: `chat-contract.test.ts` (3 → 4.1 → 5.1 → 5.2), `chat.tsx`/`chat-mock.ts`/`chat.spec.ts` (6.1 → 6.2 → 6.3 → 10.1), `research.md` (1.1 → 1.2 → 7 → 10.1 → 10.2), `repo-policy.test.ts` (1.1 → 6.1), `gate-self-check.test.ts` (2 → 6.1), `chat.ts`/`chat-request.ts` (4.1 → 4.2 → 10.1), `mise.toml`/`ci.yml` (5.1 → 10.1), `fixtures.ts` (2 → 10.1).
- The traceability.md Design column equals the union of `_Traces:_` of the tasks listed per requirement (checked for REQ-001, REQ-007, REQ-010).
- Claims checked against the repository and found true: gate-self-check (d) expects `placeholder.smoke.spec.ts` and `Total: 2 tests in 2 files` (`gate-self-check.test.ts:70-73`); the fixture Playwright config has no `baseURL`; no test checks `lang`; the only `11434`/`createOpenAICompatible(` in `src/`, `scripts/`, `tests/` is `scripts/hello.ts:13,22`; hooks-config's CI checks use `toContain`; verify-offline-contract requires a description on every mise task (5.1 provides them); no stage guide references `placeholder.smoke.spec.ts`; Biome does not lint CSS.

## Findings

### F1 [HIGH] Same-wave workers collide on the fixed E2E port 3100

**Problem**: Every task must end with `mise run verify` green, and `verify` ends with `mise run e2e`, whose Playwright `webServer` starts `next dev` on a fixed port and refuses to reuse a running server. `/sdd-fleet` runs the workers of a wave at the same time, each in its own worktree. When two of them reach the E2E step together, the second fails with "port already used", so its gate goes red for a reason that has nothing to do with the task, and the fleet rejects it (Step 5). Waves 1, 2, 3, 4 and 6 each hold 2-4 workers. Task 10.1 makes this more likely, because it re-runs E2E many times while it breaks code on purpose. Two smaller gaps compound it: each new worktree also needs `pnpm install --frozen-lockfile` (no `node_modules` in a fresh `git worktree add`) and has to trust its mise config before any `mise run` works. The wave table says nothing about either.
**Evidence**: `playwright.config.ts:4` `const PORT = 3100;`, `playwright.config.ts:20-23` `command: \`pnpm exec next dev --hostname 127.0.0.1 --port ${PORT}\`` / `reuseExistingServer: false`; `mise.toml:39` `run = "pnpm exec playwright test --grep @smoke"`; tasks.md:19-21 "各タスクは … `mise run verify` が緑の状態で終わる。`/sdd-fleet` のワーカーと `/sdd-ship` がタスク単位で gate を求める"; sdd-fleet Step 4 "Launch one subagent per task"; plan.md:557 "`playwright.config.ts` … は変えない".
**Confidence**: medium. Whether two runs collide depends on timing, but with 3-4 workers each running a multi-minute `verify`, it is likely in at least one wave.
**Fix** (tasks.md only): add a rule to "波と並列化": "同じ波のワーカーは E2E を同時に走らせない（`playwright.config.ts` がポート 3100 を固定し `reuseExistingServer: false`）。ワーカーは `check`・`typecheck`・`check:model-ids`・`test` と自分の E2E のファイルを順番に（ロックを取って）実行し、`mise run verify` 全体は fleet の Step 6 の統合 gate で 1 回だけ流す。各 worktree は最初に `pnpm install --frozen-lockfile` を行う". If the per-worker gate must stay a full `verify`, say `--max-parallel 1` for the E2E step instead. Making the port configurable would need a plan.md change, because plan.md:557 freezes `playwright.config.ts`.

### F2 [MEDIUM] The autopilot impl segment stops on the uncommitted governance files that tasks.md expects to be committed "before wave 1"

**Problem**: tasks.md says the uncommitted governance edits and plan reviews go into one `docs(spec)` commit before wave 1. It does not say who makes that commit. `/sdd-autopilot` Step 6.1 commits only `specs/<feature>/` and stops on any other uncommitted change. The working tree has exactly such changes outside `specs/003-streaming-ui/`, so the impl segment stops before wave 1, and `/sdd-fleet` also refuses a dirty tree.
**Evidence**: tasks.md:36-40 "spec 文書（`specs/003-streaming-ui/`）と、plan 時に更新した未コミットの統治文書（`.sdd/memory/constitution.md`、`.sdd/steering/tech.md`、`specs/000-development-plan/plan.md`）と plan レビュー（`.sdd/reviews/003-streaming-ui-plan-review*.md`）は、波 1 の前に `docs(spec)` のコミットにする"; autopilot SKILL.md Step 6.1 "Commit uncommitted `specs/<feature>/` artifacts as one `docs(spec)` commit …; any other uncommitted change → stop"; `git status`: ` M .sdd/memory/constitution.md`, ` M .sdd/steering/tech.md`, ` M specs/000-development-plan/plan.md`, `?? .sdd/reviews/003-streaming-ui-plan-review*.md` (and now this report).
**Confidence**: high.
**Fix** (tasks.md only): name the owner and the moment, e.g. "`/sdd-tasks` の承認のあと、impl の前にユーザー（またはこのセッション）が `feat/…` ブランチを作り、上の統治文書・`.sdd/reviews/003-streaming-ui-*.md`・`specs/003-streaming-ui/` を 1 つの `docs(spec)` コミットにする。autopilot は `specs/<feature>/` の外の未コミットの変更があると止まる".

### F3 [MEDIUM] Fleet rejects tasks that have no PROVE evidence (1.2, 8, 9.1, 9.2), and the "defer non-vacuity to 10.1" rule contradicts the fleet

**Problem**: The Fleet Worker template says "PROVE is mandatory", and fleet Step 5 rejects a worker whose PROVE evidence is missing. Task 1.2 says explicitly that it has no automated test. Tasks 8, 9.1 and 9.2 add no test either. All four sit in fleet waves (W2 and W6), so as written they are rejected. The convention that a test which passes from the start "has its non-vacuity checked in task 10.1" has the same problem for any worker that reports no break (6.2 says some of its checks may already pass).
**Evidence**: tasks.md:126 "このタスクの振る舞いは CSS の生成で、自動テストの対象にしない"; tasks.md:21-22 "非空虚はタスク 10.1 で確かめる"; tasks.md:492 "新しいテストは足さない" (task 8); tasks.md:533 "新しいテストは足さず" (task 9); sub-agent-prompts.md Fleet Worker "PROVE is mandatory: a test that survives a broken implementation is vacuous."; sdd-fleet Step 5.1 "Gate red, boundary violated, or PROVE evidence missing → reject."
**Confidence**: medium-high.
**Fix** (tasks.md only): give each test-less task an explicit PROVE line the worker can return:
- 1.2: delete the `turbopack.rules` entry, and the R-6 utility rule disappears from the served CSS.
- 8: the heading-only file fails `docs-structure.test.ts` "links only test paths that exist" (see F4).
- 9.1: temporarily drop `node_modules/next/dist/docs/` from AGENTS.md, and repo-policy fails.
- 9.2: "PROVE: N/A (no automated check; reviewed in `/sdd-ship`)", plus a note that the coordinator accepts it.

For tests that pass from the start, require the worker to apply one break anyway and report it, instead of deferring everything to 10.1.

### F4 [MEDIUM] Task 8 says a heading-only guide keeps `docs-structure.test.ts` green; it does not

**Problem**: `docs-structure.test.ts` requires every stage guide to name at least one `tests/` path. A file with only the four headings fails it. A worker following the step literally hits an "unexpected" red and stops to investigate. This red is actually the useful RED/PROVE for task 8 (see F3). Also, because task 8 runs in the same wave as 10.1, its RED never reaches the R-2 summary that 10.1 writes.
**Evidence**: tasks.md:490-492 "先に 4 節の見出しだけのファイルを置いて `pnpm exec vitest run tests/unit/docs-structure.test.ts` が緑のままであることを確かめてから本文を書く"; `tests/unit/docs-structure.test.ts:107-113` `expect(paths.length, \`${name}: names no tests/ path for its pass conditions\`).toBeGreaterThan(0)`.
**Confidence**: high.
**Fix** (tasks.md only): change it to "見出しだけのファイルは `links only test paths that exist` で失敗する（RED。失敗のメッセージを報告に書く）。本文を書いたあと GREEN". Then add to 10.2: "W6 のタスク 8 の RED を R-2 に足す" (10.2 owns research.md after 10.1).

### F5 [MEDIUM] The 3.8 check sits in a different test file than plan.md says, and plan.md disagrees with itself about where the 8.5 CI check lives

**Problem**: plan.md assigns the "`"use client"` only in `chat.tsx`" check (3.8) to `chat-contract.test.ts` in three places. Task 6.1 puts it only in `repo-policy.test.ts`. The task says so and gives a reason, but plan.md is left stating the opposite. Separately, plan C8 puts "the CI verify job runs `mise run e2e:all` (8.5)" in `chat-contract.test.ts`, while plan.md's File Structure Plan and Traceability put it in `hooks-config.test.ts`. Task 5.1 follows the latter.
**Evidence**: plan.md:202-203 (C8 `chat-contract.test.ts` bullet) "CI の `verify` ジョブが `mise run e2e:all` を実行すること（8.5）、`"use client"` が `chat.tsx` だけにあること（3.8）"; plan.md:535 "`tests/unit/chat-contract.test.ts` | … `"use client"` の置き場の静的な検査"; plan.md:636 "| 3.8 | C6 | `tests/unit/chat-contract.test.ts`、`tests/unit/repo-policy.test.ts` |"; plan.md:540 / :664 (8.5 → `hooks-config.test.ts`); tasks.md:383-387 "plan の Requirements Traceability は 3.8 を `chat-contract.test.ts` にも挙げるが、… 検査はこの節の 1 か所に置く".
**Confidence**: high.
**Fix**: this is a plan.md gap, a wording fix rather than a design change. Edit the plan.md:202-203 bullet (drop 8.5 and 3.8 from chat-contract), row 535 (drop "`"use client"` の置き場") and row 636 (3.8 → `repo-policy.test.ts` only). Alternative without touching plan.md: keep 6.1 as is and also add the 3.8 check to 5.2's `chat-contract.test.ts` RED with `_Depends:_ 4.2, 5.1, 6.1`. The wave is unchanged, but that RED would pass from the start, so its PROVE has to be a deliberate break (F3).

### F6 [MEDIUM] Task 3 makes the stage 2 guide's "change the provider" section inaccurate, and no task owns that file

**Problem**: `docs/stages/2-llm-call-basics.md` tells learners to replace "the one model-creation line and its import" in `scripts/hello.ts` and to take `MODEL_ID` from `MODEL_ALLOWLIST.<provider>[0]`. `hello.ts:21` points to that section. Task 3 replaces hello's connection and model creation with `createOllamaModel()` and `OLLAMA_MODEL_ID`. If `MODEL_ID` disappears from hello, the guide's instructions no longer match the script. `docs/stages/2-llm-call-basics.md` is in no boundary and not in plan.md's File Structure Plan. A related point: task 3 understates how much of `hello-task.test.ts` it has to rewrite, because the allowed names and the snippet fixtures are keyed to `MODEL_ID`.
**Evidence**: `docs/stages/2-llm-call-basics.md:112` "`scripts/hello.ts` の「モデル生成の 1 行」と、その import を差し替えれば"; `:125-126` "`MODEL_ID` は `MODEL_ALLOWLIST.<provider>[0]` のように、allowlist から取る"; `scripts/hello.ts:21` "To use another provider, replace this line and its import (see docs/stages/2-llm-call-basics.md)."; tasks.md:192-194 "`createOllamaModel()` と `OLLAMA_MODEL_ID` を使う"; `hello-task.test.ts:303` `LOG_NAMES = new Set(["MODEL_ID", "result"])`, `:433-436` `SAFE_CONSTANTS = { PULL_COMMAND: ["MODEL_ID"], MODEL_ID: ["MODEL_ALLOWLIST"] }`, `:623-626` and `:800-827` snippet fixtures.
**Confidence**: medium.
**Fix** (tasks.md only): in task 3 GREEN, require hello to keep `const MODEL_ID = OLLAMA_MODEL_ID;` and a single model line `const model = createOllamaModel();` with its comment. Then the stage 2 guide stays accurate, and in hello-task only `SAFE_CONSTANTS.MODEL_ID` changes (to `["OLLAMA_MODEL_ID"]`). If the author prefers to drop `MODEL_ID`, add `docs/stages/2-llm-call-basics.md` to plan.md's File Structure Plan and to task 3's boundary instead (plan gap).

### F7 [LOW] Task 6.3's completion condition uses `mise run e2e:all`, which only task 5.1 creates, and 6.3 does not depend on 5.1

**Problem**: Going by its declared Depends (6.2 → 6.1 → 1.1, 2), 6.3's completion command may not exist. It works only because W3 is merged before W4.
**Evidence**: tasks.md:442 "完了条件: `mise run e2e:all` が全 E2E で緑"; tasks.md:444 `_Depends:_ 6.2`; tasks.md:321-324 (5.1 adds `e2e:all`).
**Confidence**: high.
**Fix**: change 6.3 to `_Depends:_ 5.1, 6.2`. The wave is unchanged (5.1 is in W3, 6.3 in W4), and the wave table "前提" cell for W4 still holds.

### F8 [LOW] Task 2 omits gate self-check (e), and the new checks reuse the existing labels

**Problem**: Task 2's completion keeps "(a)〜(d)" green but omits (e). (e) is the existing check most affected by the guard change: it pins the teardown message format and the rule that only origins are printed. Task 2 now has to name `/api/chat` in that message. The new checks are also labelled (a)(b)(c), which collide with the existing (a)-(e). One detail is left implicit: the new fixture's title must contain `@smoke`, because the self-checks reuse `taskArgv("e2e")`, which passes `--grep @smoke`.
**Evidence**: tasks.md:159-160 "gate の自己検査 (a)〜(d) が緑のまま"; `gate-self-check.test.ts:76-87` `output: /external origin\(s\) without a mock: http:\/\/127\.0\.0\.1:\d+\./` and `not.toContain("not-a-secret")`; `tests/e2e/fixtures.ts:63` "Origins only: a URL's path and query can carry tokens"; `tests/fixtures/gate/e2e/external-request.fixture.ts:12` title `"requests an external origin @smoke"`.
**Confidence**: high.
**Fix**: write "(a)〜(e)", label the new check (f), and add "fixture のタイトルに `@smoke` を付ける。違反の文に出すのは固定のパス `/api/chat` だけで、クエリは出さない".

### F9 [LOW] The meaning of a major task's Depends is not written down

**Problem**: Majors 5 and 10 list the union of their sub-tasks' Depends. A tool or reader that applies a major's Depends to each of its sub-tasks gets different waves: 5.1 moves to W4, 10.1 to W7 and 10.2 to W8, and the table no longer matches. The fleet rule says "build the graph from `_Depends:_`" and does not say whether container majors count as nodes.
**Evidence**: tasks.md:310 `_Depends:_ 4` vs tasks.md:329 (5.1) `_Depends:_ 4.1`; tasks.md:571 `_Depends:_ 7, 8, 9.1, 9.2` vs tasks.md:596 (10.1) `_Depends:_ 7`.
**Confidence**: medium.
**Fix**: add one line to 規約: "sub-task を持つ major の `_Boundary:_`・`_Depends:_` は sub-task の和集合で、波は sub-task と sub-task を持たない major だけから作る".

### F10 [LOW] Task 10.2 asks for an empty `git status --porcelain` but writes research.md in the same task

**Problem**: R-4 is recorded in research.md, so the tree is dirty unless the check runs before the write. The order is not stated.
**Evidence**: tasks.md:608-609 "`mise run verify` のあとに `git status --porcelain` が空 … 完了条件: R-4 に上のすべての結果と確認日がある".
**Confidence**: high.
**Fix**: add "verify と `git status --porcelain` の確認を R-4 を書く前に行う".

### F11 [LOW] Task 1.1's "accept an advisory" path needs files outside the boundary and the File Structure Plan

**Problem**: Accepting an advisory needs an `osv-scanner.toml` `[[IgnoredVulns]]` entry or a `pnpm-workspace.yaml` `audit.ignore` entry with the required comments. Neither file is in the boundary or the File Structure Plan. Without the entry, `mise run security` stays red.
**Evidence**: tasks.md:108-109 "後者は版を変えるか受容の理由を書いてユーザーに確かめる"; `hooks-config.test.ts:125-200` (the exclusion-format rules); plan.md:557 "`pnpm-workspace.yaml` … は変えない".
**Confidence**: medium.
**Fix**: "受容が要るときは STOP し、plan.md の File Structure Plan に除外のファイルを足してから進める".

### F12 [LOW] Task 4.1 applies the 1-second unit-test NFR to `chat-contract.test.ts`

**Problem**: `chat-contract.test.ts` spawns child processes for the `server-only` checks and reads the syntax tree with the TypeScript compiler. The stage 2 equivalents use a 120-second timeout, so these tests will not finish within 1 second. The NFR covers only mock-only unit tests.
**Evidence**: tasks.md:251-252 "`chat-stream.test.ts` と `chat-contract.test.ts` が GREEN で、段 3 のユニットテストは 1 件 1 秒以内"; spec.md NFR "モックだけを使う段 3 のユニットテストは 1 件あたり 1 秒以内"; `llm-call-basics-contract.test.ts:93` `{ timeout: 120_000 }`.
**Confidence**: medium.
**Fix**: "`chat-stream.test.ts` の各テストが 1 秒以内" (and the same wording in 4.2 for `chat-request` / `chat-roundtrip`).

### F13 [LOW] plan.md gives two different signatures for `streamChat`

**Problem**: C4 says `streamChat(...)` returns `Response`. The contract and task 4.1 say `Promise<Response>`. Task 4.1 follows the contract, so the task graph is fine, but plan.md contradicts itself.
**Evidence**: plan.md:133 "`streamChat(model, options): Response`"; plan.md:402 `Promise<Response>`; tasks.md:244.
**Confidence**: high.
**Fix**: plan.md:133 → `Promise<Response>` (plan wording only).

## Verdict

NEEDS_FIXES

F1-F4 and F6-F12 can be fixed in tasks.md alone. F5 and F13 are wording corrections in plan.md (F5 also has a tasks.md-only alternative), so neither needs a return to design.

## Round 2

Reviewer: same independent reviewer, tasks.md re-read from disk. Date: 2026-11-28.

### Fixes verified

- F1: holds. "波と並列化" now names one E2E owner per wave (W1 = 2, W2 = 6.1, W3 = 6.2, W4 = 6.3, W6 = 10.1). The other workers gate on the five non-E2E checks. Worktrees start with `mise trust` and `pnpm install --frozen-lockfile`. The unit suite does not start the port-3100 server: gate-self-check (d) uses `--list`, and the nested fixtures have no `webServer`. So the non-owner gates do not collide.
- F2: holds. The owner and the moment are named, before the impl segment.
- F3: holds. 1.2, 8 and 9.1 have PROVE lines, 9.2 is N/A with a reason, and tests that pass from the start must be broken inside the task.
- F4: holds. Task 8 now expects the RED, and 10.2 adds the RED/PROVE records of wave 6 to R-2.
- F5: holds through the tasks-only route. 5.2 adds a subset check for 3.8. `_Depends:_ 6.1` would be a forward reference, so the subset form is the right call; my earlier suggestion was wrong on that point. 5.1 states that the CI-step check lives in `hooks-config.test.ts` only.
- F6-F12: hold. 6.3 now depends on 5.1, and the waves are unchanged when recomputed. Major 5 is now `4.1, 4.2`. traceability.md REQ-003 now lists T-5.2 and DES-3.5.

### Remaining findings

- **R2-1 [LOW] Completion conditions still require a full `mise run verify` from tasks that do not own E2E.** Tasks 1.1, 3, 5.1 (which also requires `mise run e2e:all`), 5.2 and 8 still say `mise run verify` が緑. The general rule overrides this, but only through "1.1、1.2、3、5.1 など". **Fix**: change those lines to "gate が緑（E2E の担当の規則）", as 1.2, 4.x and 9.x already say.
- **R2-2 [LOW] Task 5.2's PROVE edits `src/app/page.tsx`, which is outside 5.2's boundary.** No same-wave task touches that file, but the fleet treats any edit outside the boundary as a violation. **Fix**: add `"use client"` to `src/app/api/chat/route.ts` temporarily instead. It is inside the boundary and breaks the subset check in the same way.
- **R2-3 [LOW] Major 6's Depends is no longer the union of its sub-tasks.** Major 6 still says `_Depends:_ 1.1, 2`, but 6.3 now depends on 5.1, so the union is `1.1, 2, 5.1`. That contradicts the new 規約 note. Waves are unaffected because they are built from the leaves.
- **R2-4 [LOW] `SAFE_CONSTANTS.MODEL_ID = ["OLLAMA_MODEL_ID"]` makes the stage 2 guide's swap step fail `hello-task.test.ts`.** The guide says "`MODEL_ID` は `MODEL_ALLOWLIST.<provider>[0]`". After this change, writing `MODEL_ID` that way is reported as "constant not safe: MODEL_ID". **Fix**: allow `["OLLAMA_MODEL_ID", "MODEL_ALLOWLIST"]`.
- **R2-5 [LOW] The fleet will not run `mise run e2e:all` in the integration gate by itself.** `/sdd-fleet` Step 6 runs only the gate. "波 3 以降は `mise run e2e:all` も" depends on the coordinator running it. **Fix**: name the coordinator, or `/sdd-ship`, as the one who runs it.
- F13 is carried over (LOW, plan wording only).

### Verdict (round 2)

PASS

No HIGH or MEDIUM finding remains. R2-1 to R2-5 and F13 are LOW.
