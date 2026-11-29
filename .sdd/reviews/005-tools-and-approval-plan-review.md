# Plan review: 005-tools-and-approval

- Date: 2026-11-29
- Target: `specs/005-tools-and-approval/plan.md` (with research.md ADR-1〜12)
- Reviewers: Claude (`/sdd-validate-plan` Step 3) and Codex (cross-family, [005-tools-and-approval-plan-codex.md](005-tools-and-approval-plan-codex.md))

## Review Summary

設計は spec の 93 の受け入れ基準をすべて部品と検証に結びつけ、SDK が満たさない 4 点（応答の欠け、開始前の中断、投げられる
停止での記録の喪失、停止条件の区別）を実測に基づいて埋めている。承認を経ずに `addTask` / `deleteTask` が動く経路は見つから
なかった。ただし、型の拒否の範囲（1.3）、スクリプトの振る舞いの検証、例外で終わった実行の `steps` の意味に穴があり、spec の
9.1 と 9.8 の間に矛盾が 1 つある。

## Critical Issues

### [HIGH] 中間変数を通した余分なキーを型で拒否できない (Codex)
- Where: plan.md「Interfaces / Contracts」`createGuardedAgent`、spec 1.3
- Problem: `options: GuardedAgentOptions` の型では、オブジェクトリテラル以外（変数）に入れた `tools`・`toolApproval`・`system` を
  TypeScript が拒否しない。
- Impact: 1.3 の「書いた場合、型検査が失敗する」が、書き方によって成り立たない。
- Suggested fix: 余分なキーを `never` にする generic のシグネチャにし、リテラルと変数の両方の `@ts-expect-error` を契約テストに
  置く。あわせて、変数経由で `toolApproval` を渡しても承認の要否が変わらないことを実行時のテストで確かめる（3.7）。

### [MEDIUM] スクリプトの振る舞いが文字列の検査でしか確かめられない (Codex)
- Where: plan.md C5・C6、spec 9.3〜9.8
- Problem: 端末でないときの一括の拒否、往復の上限、終了コード、出力の抑止を `agent-script.test.ts` の静的な検査に任せている。
- Impact: 字句を残したまま振る舞いを壊す変更が通る（非空虚でない）。
- Suggested fix: 承認の往復を、エージェント・問い・端末かどうか・出力を引数で受け取る関数（`scripts/agent-session.ts`）に移し、
  振る舞いをユニットテストで確かめる。スクリプト本体は定数と配線だけにする（10.13 は守る）。

### [MEDIUM] spec 9.1 と 9.8 の矛盾: 最後のタスクの一覧の表示 (Codex、要判断)
- Where: spec 9.1、9.8、plan.md C5
- Problem: 9.1 は「最後のタスクの一覧を標準出力に表示」、9.8 は「ツール引数の値を承認の問い以外の表示に出さない」。承認済みの
  `addTask` の題名はツール引数そのもの。
- Impact: どちらかを破らないとスクリプトを書けない。
- Suggested fix: 利用者が決める（`/sdd-remediate` の Decide）。

## Other issues

- [MEDIUM] 例外で終わった実行の `steps` の意味が未定義 (Codex): 「終わったステップの数」と定め、時間切れ・途中の中断・呼び出しの失敗の
  それぞれで `steps` と usage を検証する。
- [MEDIUM] 段 5 の走査テストが自分の説明文に当たる (Claude): `agent-scans.test.ts` は `new ToolLoopAgent` などの語を説明に書くので、
  段 4 と同じく自身を走査から除く。plan C4 に書かれていない。
- [MEDIUM] 1.8 の検証が空振りする (Claude): `vi.setSystemTime` で生成要求が変わらないことは、エージェントが日付を生成要求に入れない
  以上いつも成り立つ。`agent.ts`・`task-store.ts` が `Date` を読まないことの静的な検査にする。
- [LOW] TaskStore の隔離（2.8）に落ちる検査が無い (Codex): `task-store.ts` の import を `import type { Task }` だけに固定し、`process.env`・
  `Date`・`fetch`・`node:` の import を拒否する契約テストを置く。
- [LOW] `onStepFinish` は非推奨 (Codex): `onStepEnd` にする。
- [LOW] `PendingApproval` の組み立てに型の絞り込みが要る (Claude): SDK の `toolCall` は `StaticToolCall | DynamicToolCall`。`dynamic` と
  `toolName` で絞り、型アサーションを使わないと plan に書く。

## Plan Strengths

- SDK の振る舞いを 15 の実測（G-1〜G-6、I-1〜I-9）で確かめ、要件との差をそれぞれ設計で埋めている。
- 承認の要否をモジュールの定数に閉じ、生成関数の引数に出さない（3.7）。
- 時間の停止を「合図まで返らないモック」で決定論的に書ける（ADR-11）。

## Final Assessment

**GO**（CRITICAL なし）。ただし HIGH 1 件と MEDIUM 5 件を `/sdd-remediate`（閾値 medium）で直してから design の承認に進む。
9.1 と 9.8 の矛盾は利用者の判断が要る。

## Remediation (`/sdd-remediate --threshold medium`, 2026-11-29)

| ID | Severity | Before | After | Files | How verified |
|----|----------|--------|-------|-------|--------------|
| R1-1 Exact options type | HIGH | open | fixed | plan.md | Codex r2 resolved; local `tsc --strict` probe |
| R1-2 9.1 vs 9.8 | MEDIUM | open | decided (user: allow the final list) | spec.md 9.8, NFR, Clarifications; plan.md | Codex r2 resolved |
| R1-3 script behavior tests | MEDIUM | open | fixed (`agent-session.ts`) | plan.md, research.md ADR-10 | Codex r2 resolved |
| R1-4 meaning of `steps` | MEDIUM | open | fixed | plan.md, research.md ADR-3 / I-5 | Codex r2 resolved |
| R1-5 scan self-exclusion | MEDIUM | open | fixed | plan.md C4 | Codex r2 resolved |
| R1-6 1.8 vacuous check | MEDIUM | open | fixed | plan.md | Codex r2 resolved |
| R1-7 TaskStore isolation | LOW | open | fixed | plan.md | Codex r2 resolved |
| R1-8 `onStepFinish` deprecated | LOW | open | fixed (`onStepEnd`) | plan.md, research.md | Codex r2 resolved |
| R1-9 `PendingApproval` narrowing | LOW | open | fixed | plan.md C3 | Codex r2 resolved |
| R2-1 `pullCommand` | HIGH | open | fixed | plan.md | Codex r3 resolved |
| R2-2 env var check for 9.8 | MEDIUM | open | fixed | plan.md | Codex r3 resolved |
| R2-3 raw answer marker | MEDIUM | open | fixed | plan.md | Codex r3 resolved |
| R3-1 15 s NFR procedure | LOW | open | fixed (procedure); deadline part dismissed | plan.md C5 | stage 4 research.md:312 |

Rounds: 2 (cap). No finding at or above MEDIUM remains. Final verdict: **GO**.
