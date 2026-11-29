# Adversarial review: 003-streaming-ui task 10.2 (offline verify, all E2E, working tree, R-4)

- Date: 2026-11-29
- Reviewer: Claude (fallback). codex unavailable: missing ICA_OPENAI_API_KEY
- Scope: uncommitted working tree on `feat/003-streaming-ui` at HEAD `d8a1fa7`:
  `specs/003-streaming-ui/research.md` (new R-4, new R-2 subsection 「波 6 のタスク 8、9.1、9.2」),
  `specs/003-streaming-ui/tasks.md` (10.2 checkbox, Implementation Notes line), `specs/003-streaming-ui/pdca/do.md` (Wave 7).
- Inputs: spec.md (7.7, 8.5, 8.6, 8.8, 10.6, NFR), tasks.md (10.1, 10.2, preamble), prior reviews
  (`003-streaming-ui-wave6-review.md`, `003-streaming-ui-10.1-fix-review.md`), stage 2 research.md R-4, the raw logs in the
  session scratchpad (`verify.log`, `e2e-all.log`, `stage3.json`, `offline-verify.log`, `offline-verify.raw`,
  `offline-verify.sh`), and read-only checks of `tests/unit/chat-contract.test.ts`, `tests/unit/setup/network-guard.ts`,
  `scripts/check-model-ids.mjs`, and git history. The test suite was not run.

## Risk trigger: boundary (tasks.md and do.md edited outside `_Boundary:_ research.md`)

Explained away, with evidence.

- tasks.md preamble (lines 26-32) assigns Implementation Notes to the orchestrator: 「オーケストレーターがその major タスクの
  Implementation Notes に 1 行で写す」. The checkbox flip is the same `/sdd-impl` bookkeeping.
- Earlier waves did the same in orchestrator commits outside the task boundaries: `7e28089` ("record wave 6 of 003") changed
  only `pdca/do.md` and `tasks.md`; `ed0a2d4` changed `tasks.md` and `traceability.md` for 10.1.
- The new do.md section copies the structure of the Wave 6 section (Test Evidence, then the gate line) and adds no content
  that is not also in R-4. The tasks.md edit is one checkbox and one Implementation Notes line; no task text or boundary was
  changed. No source, test, or config file is touched (`git diff HEAD --stat` lists the three spec files only).

## Evidence fidelity (figures checked against the raw logs)

| Claim in R-4 / R-2 / do.md | Evidence | Result |
|---|---|---|
| online verify exit 0, 15.5 s | `verify.log` last line `15.481 total`; no failure line | matches (exit code inferred from the log ending normally; the log has no explicit exit line) |
| `Checked 60 files` | `verify.log` | matches |
| `scanned 59 files, 0 findings` | `verify.log`, `offline-verify.log` | matches |
| `82 commits scanned`, `no leaks found` | both logs | matches |
| 18 files, 628 tests | `Test Files 18 passed (18)`, `Tests 628 passed (628)` in both | matches |
| 627 -> 628 by (f-5) | `git show 3e2ec2d` adds one `it("(f-5) ...")` to `gate-self-check.test.ts` (10 tests in the log) | matches |
| 323 at end of stage 2 | `specs/002-llm-call-basics/research.md:695` | matches |
| 132 / 63 / 24 / 4 = 223 | `verify.log` per-file counts; `stage3.json` `numTotalTests: 223` | matches |
| `Running 2 tests using 2 workers`, `2 passed (2.7s)` | `verify.log` | matches |
| `e2e:all` 22 = 2 `@smoke` + 20 `chat.spec.ts` | `e2e-all.log` (tests 3-22 are `chat.spec.ts`), `22 passed (13.0s)`, 3 workers | matches |
| `@smoke` 790 ms / 1.0 s / 740 ms | `verify.log`, `e2e-all.log`, `offline-verify.raw` | matches |
| unit maxima 285.2 / 53.3 / 31.5 / 27.0 ms and the test title | `stage3.json` (run at 12:54:03, separate from verify) | matches the JSON; see F3 for the in-verify values |
| offline: ping `No route to host`, 100% loss, exit 2; DNS timed out, exit 1; verify exit 0; same counts | `offline-verify.log` (13:01:01, HEAD `d8a1fa7`) | matches; see F4 for the quoted block |
| offline `git status --porcelain` = ` M specs/003-streaming-ui/research.md` | `offline-verify.log` | matches |
| first offline attempt (12:58) not used | not in any retained log (log was overwritten, as the task note says) | not verifiable, consistent with the do.md account |
| `lsof ... 11434` empty, `env` grep 0 incl. `OLLAMA_*`, load average 5.1, start 12:53:21, `git status` empty after verify / e2e:all / unit run | no retained log | not verifiable; see F2 |

## Completion criteria of 10.2

| Bullet | Status |
|---|---|
| verify online and offline, no API key vars, same result, cut evidence and exit code | met (offline log has ping/DNS failure lines and `verify exit=0`; `API key vars present: 0`). Evidence came from a script log the agent read, not a user paste (F5) |
| `@smoke` exactly 2 (8.6) | met (`Running 2 tests` in all three verify runs; 8.6 itself says 「2 本以下」) |
| `e2e:all` green (8.5) | met |
| `check:model-ids` success (10.6) | met for the task text; scanner scope note in F6 |
| Ollama not contacted (7.7) | met in substance; one sentence misdescribes the contract test (F1) and the `lsof` observation has no retained output (F2) |
| NFR timing, task-report values next to this run | met in form; "no number recorded" is stated honestly; unit column uses a separate run and one timeout claim is wrong (F3) |
| `git status --porcelain` empty after verify, before writing R-4, at the committed state | claimed, no retained output (F2) |
| wave 6 RED/PROVE of 8, 9.1, 9.2 added to R-2 | met; provenance nit (F7) |
| confirmation date | present (2026-11-29) |

## Critique

### [MEDIUM] R-4 says `chat-contract.test.ts` checks that `e2e:all` is called from no workflow, which is false
**Location**: specs/003-streaming-ui/research.md:902-904
**Issue**: The sentence states that the test checks `dev` and `e2e:all` are called from neither verify, lefthook, nor any workflow, but CI's required `verify` job runs `mise run e2e:all` (8.5), and the workflow test checks only `dev`; the sentence also leaves out the `security` task that 7.7 names and the test covers.
**Evidence**: R-4: 「`chat-contract.test.ts` は、`dev` と `e2e:all` が verify・lefthook・どのワークフローからも呼ばれず、CI が開発サーバーを起動しないことを検査する（7.7、8.6）」. Test: `it.each(["verify", "security"])("does not reach dev or e2e:all from the %s task (7.7, 8.6)", ...)` (chat-contract.test.ts:1174-1189); `it("is not started by any workflow: CI never runs the development server (7.7)", () => { taskRun("dev"); ... not.toMatch(/mise run dev\b/) ... })` (1200-1209), with no `e2e:all` assertion. AGENTS.md: CI job `verify` runs `mise run e2e:all`.
**Confidence**: high
**Fix**: Reword to what the tests check: `verify` and `security` reach neither `dev` nor `e2e:all`; `lefthook.yml` calls neither; no workflow runs `dev` or `next dev` (CI runs `e2e:all`, whose E2E never reach the real route because of the `/api/chat` guard).

### [MEDIUM] Several observations that R-4 relies on have no retained output
**Location**: specs/003-streaming-ui/research.md:872-874 (env grep, `OLLAMA_*`), :878 (start 12:53:21), :899 (`lsof`), :913 (load average 5.1), :923-924 (`git status --porcelain` empty three times); do.md Wave 7 line 2
**Issue**: The `git status` check is an explicit 10.2 completion bullet and the `lsof` result is half of the 7.7 argument, but neither appears in `verify.log`, `e2e-all.log`, or any other retained file, unlike the offline run, whose script captured `git status` in its log.
**Evidence**: `verify.log` ends at the `@smoke` result and the `time` line; `e2e-all.log` ends at `22 passed (13.0s)`; no file in the scratchpad contains `lsof`, `uptime`/load, `env` output, or a `git status` result for the online runs. tasks.md 10.2: 「`mise run verify` のあとに `git status --porcelain` が空（CI の最後の検査と同じ）。この確認は R-4 を書く**前**に、コミット済みの状態で行う。」
**Confidence**: medium (the observations may well have been made; they cannot be checked from the record)
**Fix**: Re-run the online checks with a script that writes `lsof`, the `env` grep count, `uptime`, and `git status --porcelain` to the same log as verify (as `offline-verify.sh` does), or mark these lines in R-4 as orchestrator observations with no saved output. The current tree already has spec edits, so a re-run would need a clean worktree at `d8a1fa7` (`git worktree add`).

### [LOW] Unit timing column reports a separate, lighter run, and calls the chat-contract timeout "default" when it is 120 s
**Location**: specs/003-streaming-ui/research.md:911, :913
**Issue**: The 「この実行の値」 column takes chat-contract's maximum (285.2 ms) from an isolated four-file JSON run. Inside the two real verify runs the same file's slowest test took 414 ms (online) and 391 ms (offline), and the slowest chat-contract groups run under `{ timeout: 120_000 }`, not the default timeout, so nothing holds them to 1 s.
**Evidence**: `verify.log`: `✓ server-only mark of ollama.ts (1.7) ... fails to load under the default conditions, and the output names server-only 414ms`; `offline-verify.raw`: the same test `391ms`; `stage3.json` (12:54:03) has it at 239.6 ms. chat-contract.test.ts:327, :460, :1162 `{ timeout: 120_000 }`. R-4: 「`chat-contract.test.ts` は既定の時間切れ」.
**Confidence**: high
**Fix**: Give the in-verify maxima as well (414 ms / 391 ms, still under 1 s) or label the column as the isolated run. Replace 「既定の時間切れ」 with "the child-process groups (1.7 server-only, the dev / e2e:all tasks) run under a 120 s timeout, so the 1 s NFR is observed, not enforced, for this file".

### [LOW] The quoted offline block combines two files and edits them without saying so
**Location**: specs/003-streaming-ui/research.md:931-947
**Issue**: The block reads like one captured output, but `Running 2 tests using 2 workers` and both `✓ ... @smoke (558ms|740ms)` lines are only in `offline-verify.raw` (the script's grep filter drops them from `.log`). Test titles are shortened with `…`, ` (host github.com)` was added to the DNS line, and the `PING 1.1.1.1` header and the `== date`/`== HEAD` lines were dropped. The source files live in the ephemeral scratchpad, so this excerpt is the only lasting record.
**Evidence**: `offline-verify.log` contains `2 passed (2.4s)` but no `Running` or `✓ tests/e2e/...` line; the grep in `offline-verify.sh` is `'^\[|scanned|no leaks|leaks found|Test Files|Tests |passed|failed|✘'`.
**Confidence**: high (all values are accurate)
**Fix**: Add one line before the block: "excerpt of `offline-verify.log` and `offline-verify.raw` (the full verify output); titles shortened, annotation added", or quote the two sources as separate blocks.

### [LOW] Offline evidence came from a script log on a tree that was not clean; R-4 does not say why that is equivalent
**Location**: specs/003-streaming-ui/research.md:926-951; tasks.md 10.2 bullet 1
**Issue**: tasks.md asks for the user to paste the cut evidence and exit code. Here a script wrote them and the agent read the log, which is stronger evidence but differs from the stated procedure. The offline run also ran with `research.md` already modified, so "the same result" compares two different trees at the same HEAD. R-4 notes the dirty file but does not say why it cannot change the result.
**Evidence**: `offline-verify.log`: `== git status --porcelain` / ` M specs/003-streaming-ui/research.md`. `check:model-ids` scans `src/ scripts/ tests/ docs/ .github/` plus root config, `README.md`, `.env.example` (scripts/check-model-ids.mjs:24-28); Biome includes only code/JSON extensions (biome.json `files.includes`); no unit test reads `specs/003-streaming-ui/research.md`. So the difference cannot affect any gate.
**Confidence**: medium
**Fix**: Add one sentence: the user ran the script and the agent read its log (in place of a pasted output), and the only difference from `d8a1fa7` was `research.md`, which no gate step reads.

### [LOW] 10.6 is recorded as the scanner result, but the scanner does not cover `specs/` or `AGENTS.md`
**Location**: specs/003-streaming-ui/research.md:880-881
**Issue**: 10.6 covers every file stage 3 adds or changes, including `specs/003-streaming-ui/research.md`, but `check:model-ids` does not scan `specs/` or `AGENTS.md`, so "0 findings" does not cover them. The scanner scope dates from stage 1, and the 10.2 text asks only for the check to succeed.
**Evidence**: spec 10.6 「THE 段 3 で追加・変更するファイル SHALL allowlist 以外にモデル ID を含まず、`mise run check:model-ids` が成功する。」; `SCANNED_DIRS = ["src/", "scripts/", "tests/", "docs/", ".github/"]`.
**Confidence**: medium
**Fix**: Add the scanner's scope to R-4, or a `git grep` of the allowlist IDs over `specs/003-streaming-ui/` and `AGENTS.md` (wave 6 review did this for `docs/ README.md AGENTS.md .sdd/steering`).

### [LOW] R-2 wave 6 subsection names two sources, but some cells come from the task bodies
**Location**: specs/003-streaming-ui/research.md:629, :633 (GREEN column of task 8), :635 (RED column of 9.1)
**Issue**: The subsection says its sources are the Implementation Notes and do.md Wave 6. The task 8 GREEN command `pnpm exec vitest run tests/unit/docs-structure.test.ts` and 9.1's 「`repo-policy.test.ts` と `docs-structure.test.ts` が緑のまま」 appear in neither; they come from the completion conditions in the task bodies.
**Evidence**: tasks.md:555 (Implementation Notes for 8) and do.md Wave 6 "Task 8" carry no GREEN command; tasks.md task 9.1 「完了条件: `repo-policy.test.ts` と `docs-structure.test.ts` が GREEN」.
**Confidence**: medium
**Fix**: Add "and the completion conditions of tasks 8 and 9.1" to the source sentence, or mark those cells.

### [LOW] The `@smoke` timing NFR asked for measurement at first implementation; it was first measured at 10.2
**Location**: specs/003-streaming-ui/research.md:910; spec NFR 「初回実装時に実測して research.md に記録する」; research.md:438 (Risks R4 「初回の実行で計測し、R 節に記録する」)
**Issue**: R-4 says honestly that no task report carried a number, but it does not say that this misses the NFR's "first implementation" timing. 10.2 now meets it late.
**Evidence**: as quoted; R-4 「数値の記録なし（... 6.1 の報告は「2 本が緑」だけ）」.
**Confidence**: low
**Fix**: One clause in R-4 or pdca (check/act) noting that the first-implementation measurement was missed and recovered at 10.2, so `/sdd-reflect` can pick it up.

### [LOW] The E2E-under-load policy is decided in research.md only
**Location**: specs/003-streaming-ui/research.md:916-920
**Issue**: R-4 settles R-3's open item: keep `retries: 0` and the worker count, and on a loaded machine re-run at lower load and compare the failure. That guidance matters to learners whose E2E time out, but it lives only in research.md, and it was decided without a recorded user decision.
**Evidence**: R-3 (research.md:866-868) 「時間切れの再発に備える方針（ワーカーの数を絞るなど）は、10.2 と波の運用で決める」; R-4 「`retries: 0` とワーカーの数は変えない」.
**Confidence**: low (consistent with the NFR 「E2E は再試行なし」; may be fine as is)
**Fix**: Either confirm with the user or link the guidance from the stage guide's troubleshooting text in a later docs task.

### [LOW] traceability.md has no 10.2 commit yet
**Location**: specs/003-streaming-ui/traceability.md:29-32
**Issue**: T-10.2 is listed on the REQ-007/008/010 rows, but no commit is attached. For wave 6 this was filled in the follow-up commit `ed0a2d4`.
**Evidence**: rows list `T-10.2` with commit columns ending at `6c17fde`, `fc70826`, `288a7a3`.
**Confidence**: low (likely done at commit/ship time)
**Fix**: Add the 10.2 commit when it is made.

## Requirement fidelity

- 8.8: demonstrated. Both runs executed the stage 3 unit files (counts in the logs) and `@smoke`, with no API key variables
  (`env -u` online; `API key vars present: 0` offline) and with the network cut shown by ping/DNS failure in the same log as
  `verify exit=0`. Pass/fail is the same. The script refuses to run verify while ping succeeds, which fixes the stage 2 R-4
  gap (no cut evidence).
- 8.6: demonstrated (`Running 2 tests` in every verify run; 8.6 requires at most 2, the task asks for exactly 2).
- 8.5: demonstrated for "runs green"; the CI wiring is covered by existing tests, not by this record.
- 7.7: the unit guard blocks localhost sockets as well (`net.Socket.prototype.connect` replaced, `afterEach` fails the
  test), and the E2E guard fails unmocked `/api/chat`, so an attempt to reach Ollama would fail the run whether or not Ollama
  is listening. The record is sound in substance apart from F1 and F2.

## Verdict
APPROVE_WITH_NOTES

F1 is a factual error in the deliverable and should be corrected before commit (one sentence). F2 should either be backed by
captured output or labelled as unlogged observation. The rest are wording or provenance notes.

## Hallucination Signal
forced: false

## Adjudication (orchestrating session)

| Finding | Decision | Evidence |
|---------|----------|----------|
| MEDIUM F1: R-4 says no workflow calls `e2e:all`; omits `security` | stands, fixed | `tests/unit/chat-contract.test.ts:1200-1209` checks only `dev` in workflows; `it.each(["verify","security"])` above it. R-4 7.7 bullet rewritten |
| MEDIUM F2: online `git status`, `lsof`, env grep, load average not saved | stands, fixed | Re-captured `lsof`/env/`uptime` to scratchpad `env-evidence.log` at 13:07:59 (`lsof exit=1`, 0 vars, load 2.40). R-4 now says the online `git status` checks were seen in the terminal and not saved, and that the saved evidence is the offline run's porcelain line |
| LOW F3: timing from a separate run; chat-contract timeout claim wrong | stands, fixed | `verify.log:31` 414 ms, `offline-verify.raw` 391 ms; `chat-contract.test.ts:327,460,1162` use `timeout: 120_000`. R-4 table and note corrected |
| LOW: offline block merges two files | stands, fixed | R-4 now says the excerpt merges the summary log and raw output, colour codes stripped |
| LOW: offline run with research.md modified | stands, fixed | `biome.json` `files.includes` has no `.md`; `scripts/check-model-ids.mjs:25` scans no `specs/`; tests reference research.md only in comments. Stated in R-4 |
| LOW: `check:model-ids` does not cover `specs/`, `AGENTS.md` | dismissed for 10.2 | 10.6 is defined by `check:model-ids` succeeding; its scan scope is a stage 1 design, not a 10.2 change |
| LOW: R-2 wave 6 cells from task bodies | no change | Values match tasks.md task text; acceptable source |
| LOW: `@smoke` first measured at 10.2 | no change | Recorded honestly in R-4 ("数値の記録なし") |
| LOW: `retries: 0` policy only in research.md | no change | Not a policy change; existing config kept |
| LOW: traceability has no 10.2 commit | fixed after commit | Filled in a follow-up docs commit, as in earlier waves |

Caller verdict: APPROVE_WITH_NOTES (no CRITICAL/HIGH stands).
