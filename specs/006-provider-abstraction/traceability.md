# 006-provider-abstraction — Traceability

`/sdd-tasks` が骨格を生成し、`/sdd-ship` がテストとコミットの列を埋める。1 つの要件に 1 行。Task 列が空の行は網羅の欠落である。

ID の規約（`~/.claude/sdd/rules/analysis.md`）: `REQ-###` は spec.md の Requirement 番号、`T-#.#` は tasks.md のタスク番号（サブタスクを
持たない major タスクは `T-1` のように番号だけ）。`DES-3.n` は plan.md「Components」の C`n`（DES-3.1 = C1 ModelSelection、DES-3.2 = C2
OllamaFactory、DES-3.3 = C3 StartupCheck、DES-3.4 = C4 ChatRoute、DES-3.5 = C5 ManualScripts、DES-3.6 = C6 EnvIsolation、DES-3.7 = C7
AcceptanceTests、DES-3.8 = C8 StageGuide、DES-3.9 = C9 GovernanceSync）。

**Design 列の正本は tasks.md の `_Traces:_`**（spec 001〜005 と同じ決定）: その要件を持つタスクが触れる設計の和集合を本表が再掲する。
受け入れ基準（1.1 など）ごとの対応は tasks.md の `_Requirements:_`、検証方法は plan.md の「Requirements Traceability」にある。

| Requirement | Design | Task | Test | Commit |
|-------------|--------|------|------|--------|
| REQ-001 | DES-3.1, DES-3.2, DES-3.7 | T-2.1, T-2.2 | T-2.1: `model.test.ts` (defaults, choosing, read names, key header, JSON schema, network guard), `model-contract.test.ts` (1.8); T-2.2: `model.test.ts` (official URL, `*_BASE_URL` ignored in a child, 1.5) | 9d5cd5e; 9709bf4 |
| REQ-002 | DES-3.1, DES-3.2, DES-3.7 | T-2.1 | T-2.1: `model.test.ts` (rejections, error text, instanceof, leak), `model-contract.test.ts` (2.8) | 9d5cd5e |
| REQ-003 | DES-3.1, DES-3.2, DES-3.3, DES-3.5, DES-3.6, DES-3.7 | T-2.1, T-3.1, T-3.2, T-4.2, T-4.3, T-4.4, T-5.1, T-8.1 | T-5.1: `repo-policy.test.ts` (Playwright web server environment); T-2.1: `model.test.ts` (error text, 3.5); T-3.1: `model-startup.test.ts` (err once, exit 1, rethrow, silent success, 3.2/3.5/3.6); T-4.2: `model-choice.test.ts` (`chooseModel` error path, 3.4/3.5); T-3.2: `model-startup.test.ts` (invalid `next dev` ends before any request: exit code, sentence and name, no value, no double start, 30 s, no `GET /`, 3.1/3.2/3.5/3.6; `startCommand` and `loopback-probe.mjs` helper tests; E2E @smoke starts with `instrumentation.ts`, 3.6); T-4.3: `hello-task.test.ts`, `extract-task-script.test.ts` (`chooseModel` before the call, 3.3), `model-choice.test.ts` (invalid `hello` child: exit 1, sentence and name, no value, no model call, 5 s, 3.4/3.5); T-4.4: `agent-script.test.ts` (`chooseModel` before the agent, no agent and exit code 1 for `null`, 3.3/3.4) | 1455982; 9d5cd5e; 2a70018; ad56db6; 0907448 + integration fix 2ac7cba + 912b7a4, d8c20f3; d9221d7; 9ef3930 |
| REQ-004 | DES-3.1, DES-3.2, DES-3.3, DES-3.4, DES-3.5, DES-3.6, DES-3.7 | T-2.1, T-4.1, T-4.2, T-4.3, T-4.4, T-5.2, T-8.1 | T-2.1: `model.test.ts` (the Ollama branch passes the validated ID; plan C2 only — 4.3 is covered once T-4.1, T-4.3 and T-4.4 remove the direct calls from the entry points); T-4.1: `chat-contract.test.ts` (route is one statement from `selectModelFromEnv`, no `ollama.ts` import, 4.1/5.4), `chat-request.test.ts` (unknown keys 400, 4.8); T-4.2: `model-choice.test.ts` (provider and model lines, `connectionHelp` table, 4.5–4.7); T-4.3: `hello-task.test.ts`, `extract-task-script.test.ts` (task commands read `.env.local`, model from `chooseModel`, no `ollama.ts` import, help from `connectionHelp`, 4.2/4.4–4.7), `chat-contract.test.ts` (hello check accepts the stage 6 form only, with stage 2–5 controls); T-4.4: `agent-session.test.ts` (`connectionHelp` lines printed as given, the stage 5 sentence when empty, 4.6/4.7), `agent-script.test.ts` (task command reads `.env.local`, model from `chooseModel`, no `ollama.ts`, help bound to the chosen provider, 4.2/4.4–4.7) | 9d5cd5e; 406247f; ad56db6; d9221d7; 9ef3930 |
| REQ-005 | DES-3.1, DES-3.2, DES-3.3, DES-3.4, DES-3.5, DES-3.6, DES-3.7 | T-2.1, T-2.2, T-2.3, T-3.1, T-4.1, T-4.2, T-4.3, T-5.2, T-8.3 | T-2.1: `model-contract.test.ts` (server-only of model.ts, 5.1), `model.test.ts` (leak, 5.5); T-2.2: `model.test.ts` (no environment redirect, 5.5); T-2.3: `model-contract.test.ts` (scans A/B/C with fixture controls, 5.2/5.3); T-3.1: `model-startup.test.ts` (server-only, 5.1; leak, 5.5); T-4.1: `chat-contract.test.ts` (Ollama single definition, 5.4); T-4.2: `model-choice.test.ts` (no key value, 5.5); T-4.3: `model-choice.test.ts` (invalid `hello` child shows no value and no key), `hello-task.test.ts`, `extract-task-script.test.ts` (no prompt, key or value printed, 5.5) | 9d5cd5e; 9709bf4; 50f92e9 + wave 3 ship fix; 2a70018; 406247f; ad56db6; d9221d7 |
| REQ-006 | DES-3.1, DES-3.2, DES-3.3, DES-3.5, DES-3.6, DES-3.7 | T-2.1, T-2.2, T-2.3, T-5.1, T-8.1, T-8.3 | T-5.1: `repo-policy.test.ts` (Playwright web server environment); T-2.1: `model.test.ts` (values through a fake reader, 6.3); T-2.2: `model.test.ts` (child environment fixed, 6.3); T-2.3: `model-contract.test.ts` (scans run offline, 6.3) | 1455982; 9d5cd5e; 9709bf4; 50f92e9 |
| REQ-007 | DES-3.1, DES-3.2, DES-3.3, DES-3.5, DES-3.6, DES-3.7, DES-3.9 | T-2.1, T-2.2, T-2.3, T-3.1, T-3.2, T-4.2, T-4.3, T-5.2, T-8.2, T-8.3 | T-2.1: `model.test.ts`, `model-contract.test.ts` (7.1 to 7.5; of 7.8 only the 5.1 check — the 5.2 and 5.3 scans come with T-2.3); T-2.2: `model.test.ts` (7.1); T-2.3: `model-contract.test.ts` (7.8: 5.2 and 5.3 scans); T-3.1: `model-startup.test.ts` (7.5); T-4.2: `model-choice.test.ts` (7.5); T-3.2: `model-startup.test.ts` (7.6); T-4.3: `model-choice.test.ts` (7.7) | 9d5cd5e; 9709bf4; 50f92e9; 2a70018; ad56db6; 0907448 + 2ac7cba; d9221d7 |
| REQ-008 | DES-3.8 | T-6 | | |
| REQ-009 | DES-3.6, DES-3.7, DES-3.8, DES-3.9 | T-1, T-6, T-7.1, T-7.2, T-8.2, T-8.3 | T-1: `model-contract.test.ts` (provider package declarations), `repo-policy.test.ts` (1.2); wave 1 integration (no task): `repo-policy.test.ts` (10.2) | 0665e05; integration c1ee2b0 |

## Gaps

- 要件のないタスク: なし（すべてのリーフタスクが `_Requirements:_` を持つ）。
- タスクのない要件: なし（受け入れ基準 63 件すべてがいずれかのタスクの `_Requirements:_` に現れる）。
- Test と Commit: 波 5（T-4.4）まで記入。T-3.2 の孫のプロセスの検査は、統合 gate で launchd の回収の遅れによる赤が出たので 2 秒まで待つ形に直した（2ac7cba）。T-2.3 の生成の走査は構文木で見る形（plan「走査の規則」を波 3 の ship で改訂。
  `vi.mock`・`vi.doMock` も数える）。hello の検査の段 2〜5 の形の受け付けは T-4.3 が消した。ほかのタスクは `/sdd-ship` が波ごとに足す。T-6・T-7.1・T-7.2 の散文の主張は Test が「レビュー」になる見込み、T-8.1 は
  手動の確認（research.md R-1）、T-8.2・T-8.3 は research.md の記録（R-2〜R-4）。
