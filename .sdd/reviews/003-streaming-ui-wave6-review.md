HEAD: 7e28089cc37d8ad0cb282d9f414de00121d6920d
Reviewer: sdd-reviewer (fallback; codex unavailable: Missing environment variable ICA_OPENAI_API_KEY)

# Adversarial review: 003-streaming-ui wave 6 (tasks 8, 9.1, 9.2, 10.1)

Scope: `git diff 8343651..HEAD` (8 files). Same-family fallback review, so every doc claim below was checked
against the real file, not against the implementers' notes.

## Checks that passed (evidence)

- **Boundary**: the diff touches only `docs/stages/3-streaming-ui.md` (8), `AGENTS.md` and `README.md` (9.1),
  `.sdd/steering/tech.md` and `structure.md` (9.2), `specs/003-streaming-ui/research.md` (10.1), and the
  coordinator-owned `tasks.md` and `pdca/do.md`. No file is outside the declared boundaries.
- **Dependencies, code, tests**: `git diff --stat 8343651..HEAD -- package.json pnpm-lock.yaml tests/ src/ scripts/ mise.toml .github/`
  is empty. No new dependency, no test change, and the files 10.1 broke are unchanged in the diff.
- **Doc tests**: `pnpm exec vitest run tests/unit/docs-structure.test.ts tests/unit/repo-policy.test.ts` gives 66 passed.
- **9.1 section order**: `## 読む`(12), `## 動かす`(146), `## 改造する`(188), `## テストで合格を確かめる`(228), then
  `## この段で扱わないこと`(266).
- **9.7**: `git grep -F "llama3.2" -- docs/ README.md AGENTS.md .sdd/steering` finds nothing.
- **Claims checked against the real files and found true**: the tasks `dev` (`pnpm exec next dev`, port 3000),
  `e2e` (`--grep @smoke`) and `e2e:all` (`pnpm exec playwright test`) in mise.toml; the CI order
  verify -> security -> e2e:all -> git status (ci.yml:40-46); pre-push order osv, audit, test, e2e (lefthook.yml);
  Playwright port 3100 with `reuseExistingServer: false`; PR #10 / `30a0785` merged on 2026-11-28; `@ai-sdk/react`
  4.0.188 depends on `ai` 7.0.183 exactly (node_modules/@ai-sdk/react/package.json:32), which matches package.json;
  ADR-1 is in research.md:241; globals.css is only `@import "tailwindcss";`, `next.config.ts` uses
  `turbopack.rules` with `@tailwindcss/turbopack`, and there is no postcss config; the `"use client"` check
  exists in both repo-policy.test.ts:472 and chat-contract.test.ts:1079; the SSE part order matches
  chat-stream.test.ts; the client ignores `finish-step` (`case "finish-step": break;`, ai dist index.js:3656);
  `regenerate()` slices off the last assistant message and keeps a trailing user message (index.js:18154);
  `stop()` aborts the active response and `status` returns to `ready`; `hello.ts` prints `ollama pull`
  (PULL_COMMAND, line 20).
- **"Modify" exercise 2**: `Generating…` -> `Thinking…`. The smoke spec never looks up `Generating…`, and five
  chat.spec.ts tests assert `generating).toHaveCount(1)`: 3.6 (l.387), 3.7 (l.432/435), 5.1 (l.509/514),
  5.3 (l.615/623) and 6.2 (l.649). That matches the "5 件" in the tasks.md note. `Stop` -> `Cancel` breaks the smoke
  spec (`name: "Stop", exact: true`, l.55-56). No unit test reads these strings.
- **"Modify" exercise 1**: `CHAT_SYSTEM = ""` makes 4 tests fail. This is true by analysis, though nobody ran
  it (see L4). The SDK keeps empty instructions (`prompt.instructions != null`,
  default-stop-condition-CKhd4H3S.js:1187), so the three history tests still match `["system", ""]`. The tests
  that fail are the 1.3 non-empty test, the 6.4 "fixed error text" test, the 6.5 "logs no message text" test and
  the retry test, because `not.toContain("")` always fails. 1 + 3 = 4.
- **Stale wording**: grepping for `placeholder`, `As of stage 2` and `Stages 3 and later` leaves only the
  intended historical mention in AGENTS.md:19.

## Risk trigger: do the R-3 survivors make an acceptance test vacuous?

**Answer: no.** Every survivor is either an unconstrained design detail or a second line of defence. No approved
requirement loses its test.

- **F3 / F3b** (the guard's prefix match changed to exact match). The approved requirement is 8.3: "THE 段 3 の
  E2E SHALL … `/api/chat` を SSE モック（用語集の 2 つの仕組みのどちらか）で置き換えて、本物のチャットルートと
  モデルを呼ばない". Also relevant are 7.7 ("THE verify タスク、security タスク、lefthook のフック、CI SHALL Ollama に
  接続しない") and 8.8. The app has exactly one chat route, `src/app/api/chat/route.ts`, at pathname `/api/chat`.
  With exact match, the guard still aborts and reports an unmocked `/api/chat`, and an exact pathname comparison
  still catches query strings. F1 and F2 show that this behaviour is tested (both fail when broken). No
  requirement mentions sub-paths: "前方一致" appears only in plan/research ADR-11 and the fixtures.ts comment
  ("this path or below"). So F3 is a design detail that no test constrains, not a vacuous test against 8.3. It is
  reported as L1 because the ADR claims something no test holds it to.
- **P2b / P2c** (strict schema changed to loose). Requirement 2.3 is "未知のキーがある場合 … 400 を返し、モデルを呼ばない".
  That behaviour is tested: P2d, which removes the stage 2-4 key checks, fails 8 tests with `expected 200 to be 400`.
  `strict` is a redundant layer. Only the code comment that credits `strict` is misleading (L2).
- **HE3** (a model ID string in hello). Requirement 10.6 says "allowlist 以外にモデル ID を含まず、`mise run
  check:model-ids` が成功する". `check:model-ids`, a step of `verify`, catches it with exit code 1 (HE3b).
  It is constrained.
- **H5**: this break was ineffective, because the Response was never read. The effective version, H5b, fails 50
  tests. Requirements 2.2-2.7 ("モデルを呼ばない") are constrained.
- **F8 / F8b** (the `data:`/`blob:` exemption): this is stage 1 behaviour, and no stage 3 requirement covers it.

Note that the 10.1 completion condition was still not met as written (M2).

## Critique

### [MEDIUM] README does not link the new stage 3 guide
**Location**: README.md:7-9
**Issue**: The README's on-ramp names only the stage 1 and stage 2 guides. A learner who starts from the README is never pointed at `docs/stages/3-streaming-ui.md`, although task 9.1 updated the README "to the stage 3 state".
**Evidence**: `最初は [段 1: 開発環境とゲート](docs/stages/1-dev-environment-and-gates.md)。続いて [段 2: LLM 呼び出しの基礎](docs/stages/2-llm-call-basics.md)。`
**Confidence**: high
**Proof**: `grep -n "docs/stages" README.md` (only lines 7-9, no `3-streaming-ui`)
**Fix**: Add `続いて [段 3: ストリーミング UI](docs/stages/3-streaming-ui.md)。` after the stage 2 link. 10.7 names only AGENTS.md, so this is a doc-sync defect, not a requirement deviation.

### [MEDIUM] Task 10.1 is checked off although its completion condition is not met, and the F3 follow-up has no owner
**Location**: specs/003-streaming-ui/tasks.md:612-634 (completion condition), research.md R-3 「見つけたこと」 item 4
**Issue**: The completion condition requires that every break fails its target test, but 8 breaks at 5 places stayed green. The task is still `[x]`, and the suggested fix for F3 (one more sub-path request in self-check (f)) is recorded only as prose in R-3, with no task, waiver or Clarification.
**Evidence**: tasks.md: `完了条件: 壊したすべての箇所で対象のテストが失敗し、対照がすべて緑。`; research.md: `**8 回は緑のまま**（F3、F3b、F8、F8b、H5、HE3、P2b、P2c）` and `直すなら、自己検査 (f) に配下のパスの要求を 1 件足す`
**Confidence**: high
**Proof**: `sed -n 612,634p specs/003-streaming-ui/tasks.md`; `grep -n "緑のまま" specs/003-streaming-ui/research.md`
**Fix**: The orchestrator decides. One option is to record, in the 10.1 Implementation Notes, that the survivors are equivalent mutants or second-line defences (as argued above) and amend the condition. The other is to open a follow-up task for the F3 self-check, or narrow ADR-11's wording to exact `/api/chat`. Either way, write the decision down; the user decides if it changes the plan.

### [LOW] ADR-11 and the fixtures.ts comment claim a prefix match that no test holds them to (F3)
**Location**: specs/003-streaming-ui/research.md:404-408 (ADR-11), tests/e2e/fixtures.ts (`CHAT_PATH_PREFIX`, `isChatPath`)
**Issue**: The design says sub-paths of `/api/chat` are guarded, but no self-check sends a sub-path request, so replacing `startsWith` with `===` passes every test. There is no requirement impact today (see the trigger section).
**Evidence**: research.md R-3: `ADR-11 の「パスの前方一致」は、いまのテストでは縛られていない。`; fixtures.ts: `A same-origin request to this path or below must always be mocked.`
**Confidence**: high
**Proof**: R-3 rows F3/F3b (0 failed in gate-self-check 9 + all E2E 22)
**Fix**: Add one `/api/chat/x` request to the self-check fixture (f), or reword ADR-11 and the comment to exact match.

### [LOW] chat-request.ts credits `strict` for rejecting unknown keys, but the hand-written stage 2-4 checks do the work (P2b/P2c)
**Location**: src/lib/ai/chat-request.ts:12 (code from an earlier wave, outside this wave's boundary)
**Issue**: The comment says strictness makes unknown keys fail, but making every schema loose changes no outcome. The unknown-key rejection is the `hasOnlyKeys` pre-check, so a reader of the guide or the code learns the wrong mechanism.
**Evidence**: `// Every object is strict, so a key that is not listed here is refused (2.3).`; R-3: `strict は二重の防御であり、単独では観測できない`
**Confidence**: high
**Proof**: R-3 rows P2b, P2c (0 failed), P2d (8 failed)
**Fix**: Reword the comment (for example, "stages 2-4 refuse unknown keys first; `strict` is a second layer"). The guide's 「strict に検証する。未知のキーは拒否し」 is true about behaviour and can stay.

### [LOW] S15 is counted as a detection, but its target test stayed green and the failure it caused was not investigated
**Location**: specs/003-streaming-ui/research.md R-3 row S15 and 「そのほかに分かったこと」
**Issue**: `tools: {}` is likely an equivalent mutant for 1.6, because the model still receives `tools: undefined`. Yet it is counted among the "95 failed", and the test that did fail (the 4.5 abort-before-text test) failed for a reason that was not looked into. That inflates the detection count and leaves a possible timing sensitivity unexplained.
**Evidence**: `S15（空の tools: {} を足す）は、対象の検査（sends the model no tools (1.6)）が緑のまま … S15 で別のテストが落ちる理由は調べていない。`
**Confidence**: medium
**Proof**: I ran `pnpm exec vitest run tests/unit/chat-stream.test.ts` 5 times on the unmodified tree: 24/24 passed each time, so no flake was seen without the mutation.
**Fix**: Reclassify S15 as an equivalent or unclear mutant (94 + 9, or note it separately), and record why `tools: {}` makes the SDK skip cancelling the model stream, or record it as unexplained in a known-issues line.

### [LOW] The "動かす" section says it matches R-5, but some observations it describes are not in R-5
**Location**: docs/stages/3-streaming-ui.md:158-186
**Issue**: The guide says its results follow R-5, but R-5 records neither the dev-server terminal line `chat stream failed: <種類>` and the absence of body/address in it, nor the log path `~/.ollama/logs/server.log` with the `POST "/v1/chat/completions"` line, nor the `Generating…` wait during retries. These follow from the code, but nobody observed them by hand.
**Evidence**: guide: `ここに書く結果は、手動の確認の記録（research.md の R-5）に合わせてある。` and `` `mise run dev` を動かしているターミナルには、失敗の記録として `chat stream failed: <失敗の種類>` の 1 行が出る。本文や接続先は出ない。 ``; R-5 7.5 row records only the screen text reported by the user.
**Confidence**: medium
**Proof**: `awk '/^### R-5/,/^### R-2/' specs/003-streaming-ui/research.md`
**Fix**: Add these observations to R-5 at the next manual check (10.2 or the ship check), or mark them in the guide as what the code does rather than what R-5 observed.

### [LOW] The guide's unit-test consequence for `CHAT_SYSTEM = ""` has no run evidence
**Location**: docs/stages/3-streaming-ui.md:200-205; tasks.md Implementation Notes for 8
**Issue**: Only the E2E consequences of the modify exercises were run by the orchestrator. The claim "chat-stream.test.ts の 4 件が落ちる" was not run (it is not in R-3; K1 changes the wording, not to empty). My analysis agrees with 4, but a count in a beginner guide should be backed by a run.
**Evidence**: tasks.md: `「改造する」の E2E の結果（…）は統合のあとにオーケストレーターが実行して確かめた。`
**Confidence**: medium (the claim itself is likely correct; the finding is the missing evidence)
**Proof**: default-stop-condition-CKhd4H3S.js:1187 (`prompt.instructions != null`); grep of `CHAT_SYSTEM` in tests/unit/chat-stream.test.ts
**Fix**: In 10.2, run the break once (`CHAT_SYSTEM = ""`, then `pnpm exec vitest run tests/unit/chat-stream.test.ts`, then revert) and record the count in R-2/R-3.

### [LOW] The out-of-scope links send readers to the sibling repository root with no module named
**Location**: docs/stages/3-streaming-ui.md:270-273
**Issue**: 9.8 is met literally, but `の該当モジュールを見る` points at the repository root, so a beginner cannot tell which module covers persistence or resumable streams. Stage 2 has the same pattern.
**Evidence**: `卒業先の [from-genai-to-agentic-ai](https://github.com/Fukuchan77/from-genai-to-agentic-ai) の該当モジュールを見る。`
**Confidence**: medium
**Proof**: `sed -n 266,284p docs/stages/3-streaming-ui.md`
**Fix**: Name the module (title or path) and link to it directly, without copying its text.

### [LOW] The ADR-1 upgrade note sits under the 「この段で扱わないこと」 heading
**Location**: docs/stages/3-streaming-ui.md:279 (`### \`ai\` を上げるとき`)
**Issue**: The note about raising `ai` and `@ai-sdk/react` together is maintenance guidance, not an out-of-scope topic, but it is nested as an H3 under the out-of-scope section.
**Evidence**: `## この段で扱わないこと` … `### \`ai\` を上げるとき`
**Confidence**: low
**Proof**: `grep -n "^##" docs/stages/3-streaming-ui.md`
**Fix**: Make it its own `##` section after the out-of-scope list, or move it next to the dependency notes in "テストで合格を確かめる". docs-structure.test.ts only checks the order of the four required sections.

## Verdict
APPROVE_WITH_NOTES

The wave stays inside its boundaries, changes no code, test or dependency, and almost every factual claim in the
guide, AGENTS.md, README.md and steering matches the real files. The R-3 survivors do not make any stage 3
acceptance test vacuous against an approved requirement. The open items are the missing README link (M1), the
10.1 completion condition being checked off without a recorded decision on the survivors (M2), and several
evidence and wording gaps (LOW).

## Hallucination Signal
forced: false

## Adjudication

Adjudicated by the orchestrating session (`/sdd-autopilot` impl segment, `/sdd-ship` Step 2.5) on 2026-11-29 at HEAD `7e28089`.

| Finding | Decision | Evidence |
|---------|----------|----------|
| [MEDIUM] README does not link the stage 3 guide | stands (mechanical) | `README.md:7-9` lists only `1-dev-environment-and-gates.md` and `2-llm-call-basics.md`. Not applied: a judgment finding is open, so `/sdd-ship` Step 3.5 applies no mechanical fix |
| [MEDIUM] Task 10.1's completion condition is not met but the task is `[x]`; no owner for F3 | escalated | tasks.md 10.1 says "壊したすべての箇所で対象のテストが失敗し"; R-3 records 8 green runs at 5 places. Every *required* target in the task text failed its test. Whether the documented survivors satisfy the condition, and whether F3 gets a test, is the user's decision |
| [LOW] ADR-11 "前方一致" is not constrained by a test (F3) | escalated (same decision as above) | F3/F3b leave `gate-self-check.test.ts` (9) and all 22 E2E green. No approved requirement (8.3, 7.7) names sub-paths; the only route is `/api/chat`. Fixing needs new test code (`tests/fixtures/gate/e2e/`, `gate-self-check.test.ts`), which `/sdd-ship` never auto-fixes |
| [LOW] `chat-request.ts:12` comment credits `strict` for refusing unknown keys | stands | P2b/P2c are green; stages 2–4 refuse unknown keys. Outside this wave's boundary (task 4.2's file); comment-only fix deferred |
| [LOW] S15 is counted as detected though its target 1.6 test stayed green | stands | R-3 row S15: the 1.6 test stays green; a different test fails. Accounting fix in research.md R-3 |
| [LOW] "Run" section says it follows R-5, but two details are not in R-5 | stands (wording) | The `chat stream failed: <kind>` line matches `src/lib/ai/chat.ts`; the Ollama log path was checked on the dev machine by the task 8 worker. Only the "R-5 に合わせてある" attribution overstates |
| [LOW] `CHAT_SYSTEM = ""` → 4 failures is unrecorded | dismissed | The task 8 worker ran it (4 tests fail in `tests/unit/chat-stream.test.ts`) and reported it; the reviewer's SDK analysis agrees on 4 |
| [LOW] 9.8 link points at the repository top only | dismissed | spec.md 9.8 asks for "扱う段（段 5・段 8）または `from-genai-to-agentic-ai` へのリンク"; the guide links the repository, as the stage 2 guide does |
| [LOW] ADR-1 note sits under "この段で扱わないこと" | stands (nit) | `docs/stages/3-streaming-ui.md:279` |

**Caller verdict**: no CRITICAL or HIGH stands → APPROVE_WITH_NOTES from the review. `/sdd-ship` is **NO-GO** because one finding is escalated (judgment class): it needs the user's decision before the wave is approved.
